// O02: a refund that hits a Twitch hiccup (503, timeout) is tried again; one that keeps failing tells the
// dashboard. Twitch is faked; nothing leaves the machine.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { stubModule } = require('./helpers');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'redemptions-retry-'));
process.env.CHAT_LOG_DIR = tmp;
process.env.REWARD_TAKEOVERS_FILE = path.join(tmp, 'reward-takeovers.json');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
stubModule('twitch.js', { ensureFreshToken: async () => {} });

let getFails = 0, patchFails = [];
const patches = [];
const file = require.resolve('axios', { paths: [path.join(__dirname, '..', 'server')] });
require.cache[file] = { id: file, filename: file, loaded: true, exports: {
  get: async () => {
    if (getFails > 0) { getFails--; throw Object.assign(new Error('timeout of 10000ms exceeded'), { code: 'ECONNABORTED' }); }
    return { data: { data: [{ id: 'song' }] } };
  },
  patch: async (url, body, opts) => {
    patches.push(opts.params.id);
    const status = patchFails.shift();
    if (status) throw Object.assign(new Error('Request failed with status code ' + status), { response: { status, data: {} } });
    return { data: { data: [{ status: body.status }] } };
  },
} };
const redemptions = require('../server/redemptions');
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

test('the first look at the app\'s rewards failing is an error, not "none of them"', async () => {
  getFails = 1;
  await assert.rejects(redemptions.manageableIds(true), err => !err.messageCode);
});

test('a 503 then OK: the refund goes through on the second try', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  patchFails = [503];
  patches.length = 0;
  const done = redemptions.setStatus('song', 'r1', 'refund');
  await settle();
  t.mock.timers.tick(2000);
  assert.deepStrictEqual(await done, { ok: true, status: 'canceled' });
  assert.deepStrictEqual(patches, ['r1', 'r1']);
});

test('still failing after the retries: the dashboard is told', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const failed = [];
  redemptions.setFailureHandler(f => failed.push(f));
  patchFails = [503, 429, 502];
  redemptions.settle({ id: 'r2', rewardId: 'song' }, 'refund');
  await settle(); t.mock.timers.tick(2000);
  await settle(); t.mock.timers.tick(5000);
  await settle();
  assert.deepStrictEqual(failed, [{ id: 'r2', rewardId: 'song', action: 'refund' }]);
});

test('a 400 (not a hiccup) is not tried again', async () => {
  patchFails = [400];
  patches.length = 0;
  await assert.rejects(redemptions.setStatus('song', 'r3', 'refund'));
  assert.deepStrictEqual(patches, ['r3']);
});
