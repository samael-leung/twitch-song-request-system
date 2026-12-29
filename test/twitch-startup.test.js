// T04: started without network (token expired, refresh fails with ENOTFOUND): server/twitch.js tries again
// instead of giving up until the next restart. A rejected refresh token (needs the wizard) is not retried.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { EventEmitter } = require('events');

// When Twitch was last heard from (T03) goes to a temp file, never the real twitch-heard.json
const heardDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'twitch-heard-'));
test.after(() => require('fs').rmSync(heardDir, { recursive: true, force: true }));
Object.assign(process.env, {
  TWITCH_HEARD_FILE: require('path').join(heardDir, 'twitch-heard.json'),
  TWITCH_CLIENT_ID: 'client', TWITCH_USER_ACCESS_TOKEN: 'token', TWITCH_BROADCASTER_ID: '1',
  TWITCH_USER_REFRESH_TOKEN: 'refresh', TWITCH_USER_TOKEN_EXPIRES_AT: '0',
});

const sockets = [];
class FakeSocket extends EventEmitter {
  constructor(url) { super(); sockets.push(this); }
  close() {} terminate() {} send() {}
}
let refreshes = 0;
const fake = (name, exports) => {
  const file = require.resolve(name, { paths: [path.join(__dirname, '..', 'server')] });
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
fake('ws', FakeSocket);
fake('axios', {
  post: async (url) => {
    if (String(url).includes('oauth2/token')) {
      refreshes++;
      throw Object.assign(new Error('getaddrinfo ENOTFOUND id.twitch.tv'), { code: 'ENOTFOUND' });
    }
    return { data: {} };
  },
  get: async () => ({ data: { data: [] } }),
});
const twitch = require('../server/twitch');
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

test('a refresh that fails for lack of network is tried again, then the connection opens', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await twitch.connect();
  await settle();
  assert.strictEqual(refreshes, 1);
  assert.strictEqual(sockets.length, 0, 'no connection yet');

  t.mock.timers.tick(5000);   // still offline
  await settle();
  assert.strictEqual(refreshes, 2, 'tried again after 5 s');

  // The network is back and the token got refreshed (set here, so the test never writes the real .env)
  process.env.TWITCH_USER_TOKEN_EXPIRES_AT = String(Date.now() + 3600000);
  t.mock.timers.tick(5000);
  await settle();
  assert.strictEqual(sockets.length, 1, 'the EventSub connection opened');
});
