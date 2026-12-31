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

let getFails = 0, patchFails = [], getStatus = [];
let onTwitch = ['song'];   // the app's rewards, as Twitch lists them
const patches = [];
const file = require.resolve('axios', { paths: [path.join(__dirname, '..', 'server')] });
require.cache[file] = { id: file, filename: file, loaded: true, exports: {
  get: async () => {
    if (getFails > 0) { getFails--; throw Object.assign(new Error('timeout of 10000ms exceeded'), { code: 'ECONNABORTED' }); }
    const status = getStatus.shift();
    if (status) throw Object.assign(new Error('Request failed with status code ' + status), { response: { status, data: {} } });
    return { data: { data: onTwitch.map(id => ({ id })) } };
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

// N13: giveaway.js takes "not manageable" as "its reward was deleted", so it's said only after asking Twitch afresh
test('a reward made after the last look is asked about again, not called "not manageable"', async () => {
  await redemptions.manageableIds(true);     // the list without it
  onTwitch = ['song', 'ticket'];
  patchFails = [];
  assert.deepStrictEqual(await redemptions.setStatus('ticket', 'r3', 'refund'), { ok: true, status: 'canceled' });
});

test('a reward gone from Twitch is "not manageable"; Twitch not answering that look is not', async (t) => {
  onTwitch = ['song'];
  await assert.rejects(redemptions.setStatus('gone', 'r4', 'refund'), { messageCode: 'redemptionNotManageable' });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  getFails = 3;                                 // the fresh look fails, and so do both tries again
  const out = redemptions.setStatus('gone2', 'r5', 'refund').then(() => 'ok', err => err.messageCode || 'network');
  await settle(); t.mock.timers.tick(2000);
  await settle(); t.mock.timers.tick(5000);
  await settle();
  assert.strictEqual(await out, 'network');
  getFails = 0;
});

// N10: the missed-redemptions check with Twitch out of reach is an error (tried again), not "nothing missed"
test('missed redemptions: Twitch out of reach is an error, not an empty list', async () => {
  getFails = 1;
  await assert.rejects(redemptions.missedSince(0));
});

// S02: a ticket reward deleted on Twitch first has no waiting tickets (Twitch says 404), so 🗑 can go on; any
// other error is still "couldn't read"
test('waiting redemptions of a reward deleted on Twitch: none, not an error', async () => {
  getStatus = [404];
  assert.deepStrictEqual(await redemptions.unfulfilledOf('gone'), []);
  getStatus = [503];
  await assert.rejects(redemptions.unfulfilledOf('song'));
  getStatus = [];
});
