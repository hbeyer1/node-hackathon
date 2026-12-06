import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { pianoVoicing } from '../room-sound.js';

test('a fully raised hand cannot push Piano into the two-octave bell register', () => {
  assert.deepEqual(pianoVoicing(79, [57, 59, 62, 66]), [69, 71, 74, 78]);
});

test('normal demo and low-hand Piano chords keep their existing register', () => {
  assert.deepEqual(pianoVoicing(66, [57, 59, 62, 66]), [57, 59, 62, 66]);
  assert.deepEqual(pianoVoicing(54, [57, 59, 62, 66]), [45, 47, 50, 54]);
});

test('all reachable harmony voicings stay warm across the complete hand-height range', () => {
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const section = (from, to) => page.slice(page.indexOf(from), page.indexOf(to, page.indexOf(from)));
  const music = vm.runInNewContext(`const clamp01=v=>Math.max(0,Math.min(1,v));
    ${section('const KEY =', '// The next chord:')}
    ${section('const harmony =', '// ---------- instruments')}
    ({CHORDS,NEXT,voiceChord,pickNote,harmony});`);
  const range = JSON.parse(page.match(/piano:\s*\{\s*range:\s*(\[[^\]]*\])/)[1]);
  const seen = new Set(), queue = [{key:'I', voicing:music.voiceChord(music.CHORDS.I, null)}];
  while (queue.length) {
    const {key, voicing} = queue.shift(), id = key + ':' + voicing.upper.join();
    if (seen.has(id)) continue;
    seen.add(id); music.harmony.key = key;
    let previous = null, previousTop = -Infinity;
    for (let step = 0; step <= 100; step++) {
      const anchor = music.pickNote(step / 100, {range}, previous);
      previous = anchor;
      const notes = pianoVoicing(anchor, voicing.upper), shift = notes[0] - voicing.upper[0];
      assert.equal(notes.length, 4);
      assert.ok(Math.max(...notes) <= 79, `${id} at hand height ${step / 100} exceeded G5`);
      assert.ok(Math.max(...notes) >= previousTop, 'raising the hand must not drop the chord');
      assert.ok(notes.every((n, i) => n - voicing.upper[i] === shift && shift % 12 === 0), 'preserve all chord tones and voice leading');
      previousTop = Math.max(...notes);
    }
    for (const next of [...Object.keys(music.NEXT[key]), key])
      queue.push({key:next, voicing:music.voiceChord(music.CHORDS[next], voicing)});
  }
  assert.ok(seen.size >= 100, 'exercise the reachable voice-leading states, not just one chord');
});
