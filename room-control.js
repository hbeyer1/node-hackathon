import { CONFIG } from './config.js?v=27';

const id = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
const VERSION = 1;
const MAX_AGE = 15000;
let mqttReady;
function loadMQTT() {
  if (globalThis.mqtt) return Promise.resolve();
  return mqttReady ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CONFIG.net.mqttLib;
    script.onload = resolve;
    script.onerror = () => { mqttReady = null; reject(new Error('Relay unavailable')); };
    document.head.append(script);
  });
}

// Settings have their own low-rate, acknowledged channel. Camera relay settings
// stay independent: a remote always works without a camera or a WebRTC handshake.
export function controlChannel(room) {
  const topic = `handmusic/${room}/control/v1`;
  const clients = [];
  const local = typeof BroadcastChannel === 'function' ? new BroadcastChannel(topic) : null;
  let closed = false;
  const channel = {
    onmessage: () => {}, onstatus: () => {},
    send(message) {
      if (closed) return;
      const body = JSON.stringify({ ...message, v: VERSION });
      local?.postMessage(body);
      for (const client of clients) if (client.connected && !client.disconnecting) client.publish(topic, body, { qos: 1, retain: false });
    },
    close() {
      closed = true; channel.onmessage = channel.onstatus = () => {};
      local?.close(); clients.forEach(client => client.end(true));
    },
  };
  const receive = body => {
    if (body.length > 16384) return;
    try { const message = JSON.parse(body); if (message?.v === VERSION) channel.onmessage(message); } catch {}
  };
  if (local) local.onmessage = event => receive(event.data);
  loadMQTT().then(() => {
    if (closed) return;
    for (const url of CONFIG.net.relays) {
      const client = globalThis.mqtt.connect(url, {
        reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 20,
        clean: true, queueQoSZero: false,
      });
      clients.push(client);
      client.on('connect', () => client.subscribe(topic, { qos: 1 }, error => {
        if (!error) channel.onstatus('online');
      }));
      client.on('message', (_, payload) => receive(payload.toString()));
      client.on('close', () => channel.onstatus(clients.some(c => c.connected) ? 'online' : 'reconnecting'));
      client.on('error', () => channel.onstatus('reconnecting'));
    }
  }).catch(() => channel.onstatus('relay unavailable'));
  return channel;
}

// Only these settings can be changed over the wire; never assign arbitrary config.
export function validPatch(patch, state) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {};
  const result = {};
  if (typeof patch.bassOn === 'boolean') result.bassOn = patch.bassOn;
  if (typeof patch.silhouetteFilled === 'boolean') result.silhouetteFilled = patch.silhouetteFilled;
  if (typeof patch.bassVolume === 'number' && Number.isFinite(patch.bassVolume)) {
    result.bassVolume = Math.min(100, Math.max(0, Math.round(patch.bassVolume)));
  }
  for (const [key, options] of [['look', state.looks], ['sound', state.sounds]]) {
    if (Number.isInteger(patch[key]) && patch[key] >= 0 && patch[key] < options.length) result[key] = patch[key];
  }
  return result;
}

export class RoomHost {
  constructor(channel, read, apply) {
    this.channel = channel; this.read = read; this.apply = apply;
    this.session = id(); this.revision = 0; this.seen = new Map();
    channel.onmessage = message => this.receive(message);
    channel.onstatus = () => this.broadcast();
    this.timer = setInterval(() => this.broadcast(), 3000);
    this.broadcast();
  }
  broadcast(ack) {
    this.channel.send({ type: 'state', session: this.session, revision: this.revision, time: Date.now(), state: this.read(), ack });
  }
  changed() { this.revision++; this.broadcast(); }
  receive(message) {
    if (message.type === 'hello') return this.broadcast();
    if (message.type !== 'patch' || message.session !== this.session ||
        typeof message.client !== 'string' || message.client.length > 80 ||
        !Number.isSafeInteger(message.seq) || message.seq < 1 ||
        !Number.isFinite(message.at) || Math.abs(Date.now() - message.at) > MAX_AGE) return;
    const previous = this.seen.get(message.client);
    if (!previous || message.seq > previous.seq) {
      const patch = validPatch(message.patch, this.read());
      if (Object.keys(patch).length) { this.apply(patch); this.revision++; }
      this.seen.set(message.client, { seq: message.seq, at: Date.now() });
      for (const [client, entry] of this.seen) if (Date.now() - entry.at > MAX_AGE * 2) this.seen.delete(client);
    }
    this.broadcast({ client: message.client, seq: message.seq });
  }
  close() { clearInterval(this.timer); this.channel.close(); }
}

export class RoomRemote {
  constructor(channel, onState, onStatus) {
    this.channel = channel; this.onState = onState; this.onStatus = onStatus;
    this.client = id(); this.seq = 0; this.lastSeen = 0; this.queue = {};
    channel.onmessage = message => this.receive(message);
    channel.onstatus = () => this.hello();
    this.timer = setInterval(() => this.tick(), 1000);
    this.hello(); this.onStatus('Waiting for room…', false);
  }
  hello() { this.channel.send({ type: 'hello' }); }
  receive(message) {
    if (message.type !== 'state' || typeof message.session !== 'string' || !Number.isSafeInteger(message.revision) ||
        !message.state || !Array.isArray(message.state.looks) || !Array.isArray(message.state.sounds)) return;
    if (this.session === message.session && message.revision < this.revision) return;
    if (this.session && this.session !== message.session) { this.pending = null; this.queue = {}; }
    this.session = message.session; this.revision = message.revision; this.lastSeen = Date.now();
    this.clockOffset = Number.isFinite(message.time) ? message.time - Date.now() : 0;
    if (message.ack?.client === this.client && message.ack.seq === this.pending?.seq) this.pending = null;
    this.state = message.state;
    this.onState({ ...this.state, ...this.pending?.patch, ...this.queue });
    this.flush(); this.status();
  }
  change(patch) {
    if (!this.state || Date.now() - this.lastSeen > 10000) return;
    Object.assign(this.queue, validPatch(patch, this.state));
    this.onState({ ...this.state, ...this.pending?.patch, ...this.queue });
    this.flush(); this.status();
  }
  flush() {
    if (this.pending || !Object.keys(this.queue).length) return;
    this.pendingSince = Date.now();
    this.pending = { type: 'patch', session: this.session, client: this.client, seq: ++this.seq,
      at: Date.now() + this.clockOffset, patch: this.queue };
    this.queue = {}; this.channel.send(this.pending);
  }
  status() {
    const online = Date.now() - this.lastSeen < 10000;
    this.onStatus(online ? (this.pending ? 'Applying…' : 'Connected · changes confirmed') : 'Waiting for room… reconnecting', online);
  }
  tick() {
    if (this.pending && Date.now() - this.pendingSince > 12000) {
      this.pending = null; this.queue = {};
      if (this.state) this.onState(this.state);
      this.onStatus('Change not confirmed · please try again', false); this.hello();
      return;
    }
    if (this.pending) this.channel.send(this.pending);
    else this.hello();
    this.status();
  }
  close() { clearInterval(this.timer); this.channel.close(); }
}
