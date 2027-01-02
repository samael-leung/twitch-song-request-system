// T03: redemptions made while the app was closed. The first connection after a start asks for what came since
// Twitch was last heard from (kept in twitch-heard.json), unless that was over 6 hours ago.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'twitch-heard-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const HEARD = path.join(dir, 'twitch-heard.json');
Object.assign(process.env, {
  TWITCH_HEARD_FILE: HEARD,
  TWITCH_CLIENT_ID: 'client', TWITCH_USER_ACCESS_TOKEN: 'token', TWITCH_BROADCASTER_ID: '1',
  TWITCH_USER_TOKEN_EXPIRES_AT: String(Date.now() + 24 * 3600000),
});

const sockets = [];
class FakeSocket extends EventEmitter {
  constructor(url) { super(); this.url = url; sockets.push(this); }
  terminate() { this.emit('close', 1006, Buffer.alloc(0)); }
  close() { this.emit('close', 1000, Buffer.alloc(0)); }
  send() {}
  say(type, payload = {}, metadata = {}) { this.emit('message', JSON.stringify({ metadata: { message_type: type, ...metadata }, payload })); }
}
const fake = (name, exports) => {
  const file = require.resolve(name, { paths: [path.join(__dirname, '..', 'server')] });
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
fake('ws', FakeSocket);
let posts = 0;
fake('axios', { post: async () => { posts++; return { data: {} }; }, get: async () => ({ data: { data: [] } }) });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const welcome = sock => sock.say('session_welcome', { session: { id: 's' + sockets.indexOf(sock), keepalive_timeout_seconds: 10 } });

test('the first connection after a start fetches what came since Twitch was last heard from', async () => {
  for (const level of ['log', 'warn', 'error']) test.mock.method(console, level, () => {});
  const lastHeard = Date.now() - 10 * 60 * 1000;   // closed 10 minutes ago
  fs.writeFileSync(HEARD, JSON.stringify({ at: lastHeard }));
  const twitch = require('../server/twitch');
  const backs = [];
  twitch.setReconnectHandler(info => backs.push(info));
  await twitch.connect();
  welcome(sockets[0]);
  await settle();
  assert.deepStrictEqual(backs, [{ since: lastHeard, startup: true }]);
  assert.ok(JSON.parse(fs.readFileSync(HEARD, 'utf8')).at > lastHeard, 'the new time is kept');
});

test('closed for over 6 hours: an old backlog is left in Twitch\'s queue', async () => {
  fs.writeFileSync(HEARD, JSON.stringify({ at: Date.now() - 7 * 3600 * 1000 }));
  delete require.cache[require.resolve('../server/twitch')];
  sockets.length = 0;
  const twitch = require('../server/twitch');
  const backs = [];
  twitch.setReconnectHandler(info => backs.push(info));
  await twitch.connect();
  welcome(sockets[0]);
  await settle();
  // no backlog asked for, but the handler still runs the start's own checks (N02)
  assert.deepStrictEqual(backs, [{ since: 0, startup: true }]);
});

const fresh = () => {
  delete require.cache[require.resolve('../server/twitch')];
  sockets.length = 0;
  return require('../server/twitch');
};

// N10: a catch-up that fails (Twitch's list couldn't be read) goes again, and until it has gone through the file
// keeps the old time, so a restart in between still looks back that far
test('a failed catch-up at start goes again; the old "last heard" is kept until it goes through', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const lastHeard = Date.now() - 10 * 60 * 1000;
  fs.writeFileSync(HEARD, JSON.stringify({ at: lastHeard }));
  const twitch = fresh();
  const backs = [];
  twitch.setReconnectHandler(async (info) => { backs.push(info); if (backs.length === 1) throw new Error('Twitch 503'); });
  await twitch.connect();
  welcome(sockets[0]);
  await settle();
  sockets[0].say('session_keepalive');
  await settle();
  assert.strictEqual(backs.length, 1);
  assert.strictEqual(JSON.parse(fs.readFileSync(HEARD, 'utf8')).at, lastHeard, 'still the old time');
  t.mock.timers.tick(10000);
  await settle();
  assert.deepStrictEqual(backs, [{ since: lastHeard, startup: true }, { since: lastHeard, startup: true }]);
  t.mock.timers.reset();   // the file is written in the background: wait for it in real time
  const heardAt = () => { try { return JSON.parse(fs.readFileSync(HEARD, 'utf8')).at; } catch { return lastHeard; } };   // mid-write: not yet
  for (let i = 0; i < 100 && heardAt() === lastHeard; i++) await new Promise(r => setTimeout(r, 20));
  assert.ok(heardAt() > lastHeard, 'saved once it went through');
});

// N10: Twitch moving the session (a reconnect URL) keeps its subscriptions: nothing is subscribed again
test('session moved by Twitch: no new subscriptions, and no catch-up', async () => {
  const twitch = fresh();
  const backs = [];
  twitch.setReconnectHandler(info => backs.push(info));
  await twitch.connect();
  welcome(sockets[0]);
  await settle();
  const before = posts;
  assert.ok(before > 0, 'the first connection subscribes');
  sockets[0].say('session_reconnect', { session: { reconnect_url: 'wss://moved' } });
  await settle();
  welcome(sockets[1]);
  await settle();
  assert.strictEqual(posts, before, 'nothing asked again');
  assert.strictEqual(backs.length, 1, 'only the start');
});

// R05: a redemption refunded at start (claimed) isn't played when its notification comes late; one that came in
// first can't be claimed (it's being played, so it isn't refunded)
test('claimRedemption: claimed → the late notification is dropped; seen first → not claimable', async () => {
  const twitch = fresh();
  const played = [];
  twitch.setEventHandler(ev => played.push(ev.id));
  twitch.setReconnectHandler(() => {});
  await twitch.connect();
  welcome(sockets[0]);
  await settle();
  const note = (id) => sockets[0].say('notification', { event: { id, reward: { id: 'w' } } }, { message_id: 'm' + id, subscription_type: 'channel.channel_points_custom_reward_redemption.add' });
  assert.strictEqual(twitch.claimRedemption({ id: 'a' }), true);
  note('a');
  note('b');
  await settle();
  assert.deepStrictEqual(played, ['b'], 'the claimed one isn’t played');
  assert.strictEqual(twitch.claimRedemption({ id: 'b' }), false);
});
