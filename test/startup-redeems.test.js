// N09: redemptions made while the app was closed: song requests are handled, 🎁 tickets are left to the
// giveaway's own catch-up, the rest (effects, outfits, weather…) is refunded. Twitch is faked.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { stubModule } = require('./helpers');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-redeems-'));
process.env.CHAT_LOG_DIR = tmp;
process.env.REWARD_TAKEOVERS_FILE = path.join(tmp, 'reward-takeovers.json');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
stubModule('twitch.js', { ensureFreshToken: async () => {} });
const file = require.resolve('axios', { paths: [path.join(__dirname, '..', 'server')] });
require.cache[file] = { id: file, filename: file, loaded: true, exports: { get: async () => ({ data: { data: [] } }) } };
const redemptions = require('../server/redemptions');

test('song requests are handled, tickets left alone, the rest refunded', () => {
  process.env.TWITCH_REWARD_ID = 'song';
  process.env.TWITCH_RANDOM_REWARDS = JSON.stringify([{ id: 'rand', name: '🎲', tabs: [] }]);
  const ev = (id, reward) => ({ id, reward: { id: reward } });
  const out = redemptions.startupSplit(
    [ev('a', 'song'), ev('b', 'rand'), ev('c', 'mood'), ev('d', 'ticket'), ev('e', 'effect'), ev('f', 'outfit')],
    { isTicket: id => id === 'ticket', isMood: id => id === 'mood' });
  assert.deepStrictEqual(out.handle.map(e => e.id), ['a', 'b', 'c']);
  assert.deepStrictEqual(out.refund.map(e => e.id), ['e', 'f']);
});
