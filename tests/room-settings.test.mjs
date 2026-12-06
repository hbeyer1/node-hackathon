import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { RoomHost } from '../room-control.js';

// Exercise the page's real handlers without starting audio, graphics, or a public room.
const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function section(from, to) {
  const start = page.indexOf(from), end = page.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `Missing page section: ${from}`);
  return page.slice(start, end);
}
function room(search = '') {
  const context = vm.createContext({ search, URLSearchParams });
  return vm.runInContext(`
    const Q = new URLSearchParams(search), CFG = { subBass: { on: true, gain: 0.2 } };
    ${section('const num =', 'const clamp01 =')}
    let soundMode = 0, lookIdx = 0;
    const subBass = null, played = [], voices = {}, ctx = { currentTime: 1 };
    let pianoReady = true;
    const pluckHarp = () => played.push('Harp'), pluckPianoChord = () => pianoReady && played.push('Piano');
    const pickNote = () => 60, midiHz = note => note;
    ${section('const INST =', 'const BLEND =')}
    const SOUND_MODES = ['Room', ...ZONES.map(zone => zone.name)];
    const band = { w: [0, 0, 0, 1] }, LOOKS = [{ name: 'Sonic' }];
    ${page.match(/^const mixWeights =.*$/m)[0]}
    const update = ({ ${section('  update(height, level, weights, pan) {', '  // the note of the instrument')} }).update;
    const nodes = Object.fromEntries(['soundBtn', 'bassBtn', 'silhouetteBtn'].map(id =>
      [id, { textContent: '', setAttribute() {} }]));
    const $ = id => nodes[id];
    function setLook(i) { lookIdx = i; }
    ${section('function setSound(i)', 'const requestedSound =')}
    ${section('function roomSettings()', 'const remoteURL =')}
    ({ read: roomSettings, apply: applyRoomSettings, select: setSound,
       setBand: weights => { band.w = weights; }, allowPiano: ready => { pianoReady = ready; },
       toggleSilhouette: () => nodes.silhouetteBtn.onclick(),
       play: arm => {
         const voice = voices[arm] ||= { arm, out: {}, parts: ZONES.map(() => ({ note: null })) };
         update.call(voice, 0.5, 1, mixWeights(), 0);
         return played.pop();
       } })
  `, context);
}

test('the fourth Room band always plays Piano, including with old piano query flags', () => {
  for (const search of ['', 'piano=0', 'piano=1']) {
    const screen = room(search);
    assert.equal(screen.read().sound, 0);
    assert.equal(screen.read().sounds.join('|'), 'Room|Strings|Flute|Harp|Piano');
    assert.equal('pianoOn' in screen.read(), false);
    for (const arm of ['Right', 'Left']) assert.equal(screen.play(arm), 'Piano');
  }
});

test('entering the upper band plays a piano chord without requiring a right-hand pitch change', () => {
  for (const arm of ['Right', 'Left']) {
    const screen = room();
    screen.setBand([0, 0, 1, 0]);
    assert.equal(screen.play(arm), 'Harp');
    screen.setBand([0, 0, 0, 1]);
    assert.equal(screen.play(arm), 'Piano');
    assert.equal(screen.play(arm), undefined, 'holding the band does not repeat chords each frame');
  }
});

test('band entry waits for Piano to become dominant and retries after the chord cooldown', () => {
  const screen = room();
  screen.setBand([0, 0, 1, 0]); screen.play('Right');
  screen.setBand([0, 0, 0.8, 0.2]);
  assert.equal(screen.play('Right'), undefined, 'do not trigger a whisper at the start of the crossfade');
  screen.allowPiano(false); screen.setBand([0, 0, 0.4, 0.6]);
  assert.equal(screen.play('Right'), undefined);
  screen.allowPiano(true);
  assert.equal(screen.play('Right'), 'Piano', 'a cooldown must not swallow the band-entry chord');
  assert.equal(screen.play('Right'), undefined);
});

test('Piano is selected and acknowledged as a normal instrument over the remote protocol', t => {
  const screen = room(), wire = { sent: [], send(message) { this.sent.push(message); }, close() {} };
  screen.select(3);
  const host = new RoomHost(wire, screen.read, screen.apply);
  t.after(() => host.close());
  host.receive({ type: 'patch', session: host.session, client: 'phone', seq: 1,
    at: Date.now(), patch: { sound: 4 } });
  const snapshot = wire.sent.at(-1);
  assert.equal(snapshot.state.sounds[snapshot.state.sound], 'Piano');
  assert.equal(snapshot.ack.seq, 1);
  for (const arm of ['Right', 'Left']) assert.equal(screen.play(arm), 'Piano');
  // Other instruments remain selectable as before.
  screen.apply({ sound: 2 });
  assert.equal(screen.read().sounds[screen.read().sound], 'Flute');
});

test('silhouette defaults to Filled and remote changes are acknowledged without changing sound or look', t => {
  const screen = room(), wire = { sent: [], send(message) { this.sent.push(message); }, close() {} };
  assert.equal(screen.read().silhouetteFilled, true);
  assert.equal(room('silhouette=lines').read().silhouetteFilled, false);
  screen.select(4);
  const host = new RoomHost(wire, screen.read, screen.apply);
  t.after(() => host.close());
  for (const [seq, filled] of [[1, false], [2, true]]) {
    host.receive({ type: 'patch', session: host.session, client: 'phone', seq,
      at: Date.now(), patch: { silhouetteFilled: filled } });
    const snapshot = wire.sent.at(-1);
    assert.equal(snapshot.state.silhouetteFilled, filled);
    assert.equal(snapshot.ack.seq, seq);
    assert.equal(snapshot.state.sound, 4);
    assert.equal(snapshot.state.look, 0);
  }
  screen.toggleSilhouette();
  assert.equal(screen.read().silhouetteFilled, false);
});
