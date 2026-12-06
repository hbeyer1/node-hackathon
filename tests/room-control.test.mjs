import test from 'node:test';
import assert from 'node:assert/strict';
import { controlChannel, RoomHost, RoomRemote, validPatch } from '../room-control.js';
import { SoftSubBass } from '../room-sound.js';

const state = () => ({ looks: ['Sonic', 'Water'], sounds: ['Room', 'Piano'], look: 0, sound: 0,
  bassOn: true, bassVolume: 100 });
const channel = () => ({ sent: [], send(message) { this.sent.push(structuredClone(message)); }, close() {} });

test('settings are allowlisted, bounded, and reject malformed values', () => {
  assert.deepEqual(validPatch({ bassVolume: 500, look: 1, sound: -1, pianoOn: false, bassOn: 'no', admin: true }, state()),
    { bassVolume: 100, look: 1 });
  assert.deepEqual(validPatch({ bassVolume: NaN, look: 0.5, sound: Infinity }, state()), {});
  assert.deepEqual(validPatch(null, state()), {});
  assert.deepEqual(validPatch({ silhouetteFilled: false }, state()), { silhouetteFilled: false });
  assert.deepEqual(validPatch({ silhouetteFilled: 'false' }, state()), {});
  assert.deepEqual(validPatch({ silhouetteFilled: 1 }, state()), {});
});

test('host deduplicates two relay copies and ignores reordered/expired/wrong-session commands', t => {
  const wire = channel(), current = state(); let applied = 0;
  const host = new RoomHost(wire, () => current, patch => { applied++; Object.assign(current, patch); });
  t.after(() => host.close());
  const command = { type: 'patch', session: host.session, client: 'phone', seq: 2, at: Date.now(), patch: { look: 1 } };
  host.receive(command); host.receive(command);
  host.receive({ ...command, seq: 1, patch: { look: 0 } });
  host.receive({ ...command, seq: 3, at: Date.now() - 20000 });
  host.receive({ ...command, seq: 4, session: 'old-screen' });
  assert.equal(applied, 1); assert.equal(current.look, 1);
  assert.equal(wire.sent.at(-1).ack.seq, 1);
});

test('remote retries until acknowledged, coalesces edits, and accepts local screen changes', t => {
  const wire = channel(); let shown, status;
  const remote = new RoomRemote(wire, value => { shown = value; }, value => { status = value; });
  t.after(() => remote.close());
  const snapshot = { type: 'state', session: 'screen', revision: 0, time: Date.now(), state: state() };
  remote.receive(snapshot);
  remote.change({ bassVolume: 40 }); remote.change({ look: 1 }); remote.change({ bassVolume: 20 });
  assert.equal(wire.sent.filter(m => m.type === 'patch').length, 1);
  remote.tick();
  assert.equal(wire.sent.at(-1).seq, 1);
  remote.receive({ ...snapshot, revision: 1, state: { ...state(), bassVolume: 40 }, ack: { client: remote.client, seq: 1 } });
  assert.deepEqual(wire.sent.at(-1).patch, { look: 1, bassVolume: 20 });
  remote.receive({ ...snapshot, revision: 2, state: { ...state(), bassVolume: 20, look: 1 }, ack: { client: remote.client, seq: 2 } });
  assert.equal(remote.pending, null); assert.match(status, /confirmed/);
  remote.receive({ ...snapshot, revision: 3, state: { ...state(), bassOn: false } });
  assert.equal(shown.bassOn, false);
  remote.receive(snapshot); assert.equal(shown.bassOn, false);
});

test('reload discards pending edits and offline remote cannot queue stale changes', t => {
  const wire = channel(); let enabled;
  const remote = new RoomRemote(wire, () => {}, (_, value) => { enabled = value; });
  t.after(() => remote.close());
  const snapshot = { type: 'state', session: 'old', revision: 0, state: state() };
  remote.receive(snapshot); remote.change({ bassVolume: 5 });
  remote.receive({ ...snapshot, session: 'new' });
  assert.equal(remote.pending, null); assert.deepEqual(remote.queue, {});
  remote.lastSeen = Date.now() - 11000; remote.tick();
  assert.equal(enabled, false);
  const count = wire.sent.length; remote.change({ look: 1 }); assert.equal(wire.sent.length, count);
});

test('missing confirmation times out instead of replaying edits indefinitely', t => {
  const wire = channel(); let shown, status;
  const remote = new RoomRemote(wire, value => { shown = value; }, value => { status = value; });
  t.after(() => remote.close());
  remote.receive({ type: 'state', session: 'screen', revision: 0, state: state() });
  remote.change({ bassVolume: 10 }); remote.pendingSince -= 13000; remote.tick();
  assert.equal(remote.pending, null); assert.equal(shown.bassVolume, 100); assert.match(status, /not confirmed/);
});

test('bass volume glides and remains silent when disabled', () => {
  const changes = [];
  const ctx = { currentTime: 10, createGain: () => ({
    gain: { value: 0, setTargetAtTime: (...args) => changes.push(args) }, connect() {},
  }) };
  const bass = new SoftSubBass(ctx, {});
  assert.equal(bass.level, 0.2); assert.equal(bass.body, 0.85); assert.equal(bass.width, 0.65);
  bass.setLevel(0.07); assert.deepEqual(changes.at(-1), [0.07, 10, 0.15]);
  bass.setEnabled(false); bass.setLevel(0.14); assert.equal(changes.at(-1)[0], 0);
  bass.setEnabled(true); assert.equal(changes.at(-1)[0], 0.14);
  const muted = new SoftSubBass(ctx, {}, { on: false });
  muted.setLevel(0.1); assert.equal(changes.at(-1)[0], 0);
  muted.setEnabled(true); assert.equal(changes.at(-1)[0], 0.1);
});

test('closing the network channel never publishes from disconnect callbacks', async t => {
  const previousMQTT = globalThis.mqtt, previousLocal = globalThis.BroadcastChannel;
  const clients = [];
  globalThis.BroadcastChannel = undefined;
  globalThis.mqtt = { connect() {
    const handlers = {};
    const client = { connected: true, disconnecting: false,
      on(event, handler) { handlers[event] = handler; },
      publish() { assert.fail('must not send during close'); },
      end() { this.disconnecting = true; handlers.error?.(); handlers.close?.(); },
    };
    clients.push(client); return client;
  } };
  t.after(() => { globalThis.mqtt = previousMQTT; globalThis.BroadcastChannel = previousLocal; });
  const wire = controlChannel('cleanup-test');
  wire.onstatus = () => wire.send({ type: 'hello' });
  await Promise.resolve();
  assert.equal(clients.length, 2);
  wire.close(); wire.send({ type: 'hello' });
});
