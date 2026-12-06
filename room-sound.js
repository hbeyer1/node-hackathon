// Small Web Audio additions for the room. No samples or external dependencies.
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// Keep the root in F1–E2: deep enough to support the harmony, not a melody.
export function subMidi(midi) {
  while (midi < 29) midi += 12;
  while (midi > 40) midi -= 12;
  return midi;
}

export class SoftSubBass {
  constructor(ctx, destination, { on = true, gain = 0.14, body = 0.6, attackS = 0.4, releaseS = 0.35 } = {}) {
    this.ctx = ctx; this.level = gain; this.enabled = on; this.attackS = attackS; this.releaseS = releaseS;
    // Retain the deep sine at its original level. A few rounded upper partials
    // let the same root read on laptop/phone speakers, without a bright saw buzz.
    // body=0 restores the pure sub; disabling normalization preserves its level.
    const partials = [0, 1, 0.4 * body, 0.65 * body, 0.65 * body, 0.35 * body, 0.2 * body, 0, 0.07 * body];
    this.wave = ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials), { disableNormalization: true });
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
    const oscillator = this.ctx.createOscillator(), envelope = this.ctx.createGain();
    oscillator.setPeriodicWave(this.wave); oscillator.frequency.value = hz(note);
    envelope.gain.setValueAtTime(0, t); envelope.gain.setTargetAtTime(1, t, this.attackS);
    oscillator.connect(envelope); envelope.connect(this.bus);
    const voice = { oscillator, envelope, note };
    this.voices.add(voice);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); this.voices.delete(voice); };
    oscillator.start(t);
    if (this.current) {
      this.current.envelope.gain.setTargetAtTime(0, t, this.releaseS);
      this.current.oscillator.stop(t + this.releaseS * 7);
    }
    this.current = voice;
  }
  dispose() {
    for (const voice of this.voices) voice.oscillator.stop();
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

export function feltNote(ctx, destination, noiseBuffer, midi, velocity, t = ctx.currentTime) {
  const frequency = hz(midi), envelope = ctx.createGain(), filter = ctx.createBiquadFilter();
  envelope.gain.setValueAtTime(0, t);
  envelope.gain.linearRampToValueAtTime(0.27 * velocity, t + 0.012);
  envelope.gain.setTargetAtTime(0, t + 0.02, 0.95);
  filter.type = 'lowpass'; filter.frequency.value = 1100 + velocity * 2100; filter.Q.value = 0.45;
  filter.connect(envelope); envelope.connect(destination);
  const sources = [];
  // Two soft, imperfect strings and short-lived upper partials, not an FM bell.
  for (const [ratio, cents, amp, decay] of [[1, -2, 0.33, 2.1], [1, 2, 0.33, 2.1], [2.001, 0, 0.19, 0.7], [3.008, 0, 0.07, 0.35]]) {
    const oscillator = ctx.createOscillator(), partial = ctx.createGain();
    oscillator.frequency.value = frequency * ratio; oscillator.detune.value = cents;
    partial.gain.setValueAtTime(amp, t); partial.gain.setTargetAtTime(0, t + 0.02, decay);
    oscillator.connect(partial); partial.connect(filter);
    oscillator.start(t); oscillator.stop(t + 4.5); sources.push(oscillator);
  }
  const hammer = ctx.createBufferSource(), hammerTone = ctx.createBiquadFilter(), hammerGain = ctx.createGain();
  hammer.buffer = noiseBuffer; hammerTone.type = 'bandpass'; hammerTone.frequency.value = 850; hammerTone.Q.value = 0.6;
  hammerGain.gain.setValueAtTime(0.035 * velocity, t); hammerGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
  hammer.connect(hammerTone); hammerTone.connect(hammerGain); hammerGain.connect(envelope);
  hammer.start(t); hammer.stop(t + 0.08); hammer.onended = () => { hammer.disconnect(); hammerTone.disconnect(); hammerGain.disconnect(); };
  sources.at(-1).onended = () => { filter.disconnect(); envelope.disconnect(); sources.forEach(source => source.disconnect()); };
}

export function feltChord(ctx, destination, noiseBuffer, anchor, upper, velocity, t = ctx.currentTime) {
  const notes = pianoVoicing(anchor, upper);
  notes.forEach((midi, i) => feltNote(ctx, destination, noiseBuffer, midi, velocity / Math.sqrt(notes.length), t + i * 0.012));
}
