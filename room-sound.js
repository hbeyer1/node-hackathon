// Small Web Audio additions for the room. No samples or external dependencies.
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// Keep the root in F1–E2: deep enough to support the harmony, not a melody.
export function subMidi(midi) {
  while (midi < 29) midi += 12;
  while (midi > 40) midi -= 12;
  return midi;
}

export class SoftSubBass {
  constructor(ctx, destination, { on = true, gain = 0.2, body = 0.85, width = 0.65, attackS = 0.3, releaseS = 0.5 } = {}) {
    this.ctx = ctx; this.level = gain; this.enabled = on; this.attackS = attackS; this.releaseS = releaseS;
    this.body = body; this.width = Math.max(0, Math.min(1, width));
    this.bus = ctx.createGain(); this.bus.gain.value = on ? gain : 0;
    this.bus.connect(destination); this.current = null; this.voices = new Set();
  }
  setEnabled(on) { this.enabled = on; this.bus.gain.setTargetAtTime(on ? this.level : 0, this.ctx.currentTime, 0.15); }
  setLevel(gain) {
    if (!Number.isFinite(gain)) return;
    this.level = Math.max(0, Math.min(1, gain));
    this.setEnabled(this.enabled);
  }
  setChord(midi, t = this.ctx.currentTime) {
    const note = subMidi(midi);
    if (this.current?.note === note) return; // repeated roots need no extra oscillator
    const oscillator = this.ctx.createOscillator(), envelope = this.ctx.createGain(), frequency = hz(note);
    // Keep the chest-weight fundamental dead-centre and free of detuning or FX.
    oscillator.type = 'sine'; oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, t); envelope.gain.setTargetAtTime(1, t, this.attackS);
    envelope.gain.setTargetAtTime(0.84, t + 1.2, 1.8); // a soft bloom, then a held foundation
    oscillator.connect(envelope); envelope.connect(this.bus);
    const sources = [oscillator], nodes = [oscillator, envelope];
    if (this.body > 0) {
      // A rounded octave adds weight around 90–165 Hz instead of the old nasal
      // stack of strong partials. Only the quieter, higher body is spread wide.
      const tone = this.ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.Q.value = 0.5;
      tone.frequency.setValueAtTime(frequency * 3, t);
      tone.frequency.linearRampToValueAtTime(frequency * 6, t + 0.6);
      tone.frequency.setTargetAtTime(frequency * 4.5, t + 0.6, 1.1);
      tone.connect(envelope); nodes.push(tone);
      const add = (ratio, type, level, cents = 0, pan = null) => {
        const source = this.ctx.createOscillator(), gain = this.ctx.createGain();
        source.type = type; source.frequency.value = frequency * ratio; source.detune.value = cents;
        gain.gain.value = this.body * level; source.connect(gain);
        if (pan === null) gain.connect(tone);
        else {
          const panner = this.ctx.createStereoPanner(); panner.pan.value = pan;
          gain.connect(panner); panner.connect(tone); nodes.push(panner);
        }
        sources.push(source); nodes.push(source, gain);
      };
      add(2, 'triangle', 0.76);
      add(4, 'sine', 0.22, -4, -this.width);
      add(4, 'sine', 0.22, 4, this.width);
    }
    const voice = { oscillator, envelope, sources, note };
    this.voices.add(voice);
    oscillator.onended = () => { nodes.forEach(node => node.disconnect()); this.voices.delete(voice); };
    sources.forEach(source => source.start(t));
    if (this.current) {
      this.current.envelope.gain.cancelScheduledValues(t);
      this.current.envelope.gain.setTargetAtTime(0, t, this.releaseS);
      this.current.sources.forEach(source => source.stop(t + this.releaseS * 7));
    }
    this.current = voice;
  }
  dispose() {
    for (const voice of this.voices) voice.sources.forEach(source => source.stop());
    this.voices.clear(); this.current = null; this.bus.disconnect();
  }
}

// Preserve the harmony engine's four-note voice leading, only moving the whole
// voicing by octaves to sit near the hand's chosen register.
export function pianoVoicing(anchor, upper) {
  const centre = upper.reduce((sum, midi) => sum + midi, 0) / upper.length;
  const shift = 12 * Math.round((anchor - centre) / 12);
  return upper.map(midi => midi + shift);
}

// Recorded Yamaha C5 keys: Salamander Grand Piano by Alexander Holm (CC BY 3.0).
// The files ship with the app, so playback never depends on a sample CDN.
export const PIANO_SAMPLES = [
  [36, 'C2'], [39, 'Ds2'], [42, 'Fs2'], [45, 'A2'],
  [48, 'C3'], [51, 'Ds3'], [54, 'Fs3'], [57, 'A3'],
  [60, 'C4'], [63, 'Ds4'], [66, 'Fs4'], [69, 'A4'],
  [72, 'C5'], [75, 'Ds5'], [78, 'Fs5'], [81, 'A5'],
  [84, 'C6'], [87, 'Ds6'], [90, 'Fs6'], [93, 'A6'], [96, 'C7'],
];

export class AcousticPiano {
  constructor(ctx) { this.ctx = ctx; this.buffers = new Map(); this.loading = null; }

  load(fetchSample = fetch) {
    if (this.loading) return this.loading;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 15000);
    this.loading = Promise.all(PIANO_SAMPLES.map(async ([midi, file]) => {
      const response = await fetchSample(new URL(`./audio/piano/${file}.mp3`, import.meta.url), { signal: controller.signal });
      if (!response.ok) throw new Error(`Piano sample: HTTP ${response.status}`);
      return [midi, await this.ctx.decodeAudioData(await response.arrayBuffer())];
    })).then(entries => {
      this.buffers = new Map(entries); // Do not start with a partially loaded keyboard.
      return this;
    }).catch(error => {
      controller.abort(); this.loading = null; // A failed download can be retried from Start.
      throw new Error('Piano could not load. Check your connection and try again.', { cause: error });
    }).finally(() => clearTimeout(timeout));
    return this.loading;
  }

  note(destination, midi, velocity, t = this.ctx.currentTime) {
    if (!this.buffers.size || velocity <= 0) return false;
    const key = [...this.buffers.keys()].reduce((best, candidate) =>
      Math.abs(candidate - midi) < Math.abs(best - midi) ? candidate : best);
    const source = this.ctx.createBufferSource(), envelope = this.ctx.createGain(), filter = this.ctx.createBiquadFilter();
    source.buffer = this.buffers.get(key);
    source.playbackRate.value = 2 ** ((midi - key) / 12);
    const duration = Math.min(4.5, source.buffer.duration / source.playbackRate.value);
    const level = 0.55 * Math.min(1, velocity), end = t + duration;
    // Match the original soft-piano preview's muted hammer and warm, low-pass body.
    filter.type = 'lowpass'; filter.frequency.value = 1100 + velocity * 2100; filter.Q.value = 0.45;
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(level, t + 0.012);
    envelope.gain.setTargetAtTime(0, t + 0.02, 0.95);
    const fade = Math.min(0.05, duration / 4), fadeLevel = level * Math.exp(-(duration - fade - 0.02) / 0.95);
    envelope.gain.setValueAtTime(fadeLevel, end - fade);
    envelope.gain.linearRampToValueAtTime(0, end);
    source.connect(filter); filter.connect(envelope); envelope.connect(destination);
    source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
    source.start(t); source.stop(end);
    return true;
  }

  chord(destination, anchor, upper, velocity, t = this.ctx.currentTime) {
    const notes = pianoVoicing(anchor, upper);
    notes.forEach((midi, i) => this.note(destination, midi, velocity / Math.sqrt(notes.length), t + i * 0.012));
  }
}
