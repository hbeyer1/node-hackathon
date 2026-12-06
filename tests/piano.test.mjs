import test from 'node:test';
import assert from 'node:assert/strict';
import { AcousticPiano, PIANO_SAMPLES, pianoVoicing } from '../room-sound.js';

function fixture() {
  const sources = [], envelopes = [], requested = [];
  const ctx = {
    currentTime: 2,
    decodeAudioData: async data => ({ midi: new Uint8Array(data)[0], duration: 10 }),
    createBiquadFilter: () => ({ frequency: { value: 0 }, Q: { value: 0 }, connect() {}, disconnect() {} }),
    createBufferSource() {
      const source = { playbackRate: { value: 1 }, connect() {},
        start(time) { this.startTime = time; }, stop(time) { this.stopTime = time; },
        disconnect() { this.disconnected = true; } };
      sources.push(source); return source;
    },
    createGain() {
      const envelope = { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} },
        connect() {}, disconnect() { this.disconnected = true; } };
      envelopes.push(envelope); return envelope;
    },
    createOscillator() { throw new Error('Piano must play recordings, not oscillators'); },
  };
  const fetchSample = async url => {
    requested.push(url);
    const key = PIANO_SAMPLES.find(([, file]) => url.pathname.endsWith(`/${file}.mp3`));
    assert.ok(key, `Unknown piano recording: ${url}`);
    return { ok: true, arrayBuffer: async () => Uint8Array.of(key[0]).buffer };
  };
  return { piano: new AcousticPiano(ctx), ctx, sources, envelopes, requested, fetchSample };
}

test('Piano loads each bundled key once before allowing playback', async () => {
  const f = fixture();
  assert.equal(f.piano.note({}, 60, 1), false);
  const first = f.piano.load(f.fetchSample), second = f.piano.load(f.fetchSample);
  assert.equal(first, second);
  await first;
  assert.equal(f.requested.length, PIANO_SAMPLES.length);
  assert.equal(f.piano.buffers.size, PIANO_SAMPLES.length);
  assert.ok(f.requested.every(url => url.pathname.includes('/audio/piano/')));
  await f.piano.load(f.fetchSample);
  assert.equal(f.requested.length, PIANO_SAMPLES.length, 'Loaded keys are reused, not downloaded per gesture');
});

test('A missing key fails explicitly without a synthetic or partial fallback, and can be retried', async () => {
  const f = fixture();
  await assert.rejects(f.piano.load(async url => url.pathname.endsWith('/C4.mp3')
    ? { ok: false, status: 404 } : f.fetchSample(url)), /Piano could not load/);
  assert.equal(f.piano.buffers.size, 0);
  assert.equal(f.piano.note({}, 60, 1), false);
  await f.piano.load(f.fetchSample);
  assert.equal(f.piano.note({}, 60, 1), true);
});

test('Piano plays the harmony as recorded keys at the correct pitch, then releases its audio nodes', async () => {
  const f = fixture(), upper = [62, 66, 69, 73];
  await f.piano.load(f.fetchSample);
  for (const anchor of [43, 67, 79]) {
    const start = f.sources.length;
    f.piano.chord({}, anchor, upper, 0.8);
    const voices = f.sources.slice(start), notes = pianoVoicing(anchor, upper);
    assert.equal(voices.length, 4);
    voices.forEach((source, i) => {
      const playedMidi = source.buffer.midi + 12 * Math.log2(source.playbackRate.value);
      assert.ok(Math.abs(playedMidi - notes[i]) < 1e-8);
      assert.ok(Math.abs(source.buffer.midi - notes[i]) <= 1, 'Nearest minor-third sample avoids large pitch shifts');
      assert.ok(source.stopTime > source.startTime && source.stopTime - source.startTime <= 6 + 1e-8);
      source.onended();
      assert.equal(source.disconnected, true);
      assert.equal(f.envelopes[start + i].disconnected, true);
    });
  }
});
