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
fake('axios', { post: async () => ({ data: {} }), get: async () => ({ data: { data: [] } }) });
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
