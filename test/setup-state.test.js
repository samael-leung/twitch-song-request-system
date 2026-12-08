const test = require('node:test');
const assert = require('node:assert');
const { twitchReady, sheetReady, songsReady } = require('../server/setup-state');

const TWITCH = { TWITCH_CLIENT_ID: 'abc', TWITCH_BROADCASTER_ID: '42', TWITCH_USER_ACCESS_TOKEN: 'tok' };
const SONGS = { TWITCH_REWARD_ID: 'r1', GOOGLE_SHEET_ID: 'sheet', SHEET_SONG_COLUMN: '歌名' };

test('setup is done with Twitch alone; song requests are optional', () => {
  assert.strictEqual(twitchReady({}), false);
  assert.strictEqual(twitchReady({ ...TWITCH, TWITCH_USER_ACCESS_TOKEN: '' }), false, 'no login yet');
  assert.strictEqual(twitchReady({ ...TWITCH, TWITCH_CLIENT_ID: 'your_client_id' }), false, 'the .env.example placeholder');
  assert.strictEqual(twitchReady(TWITCH), true, 'no sheet, no 點歌 reward: done all the same');
  assert.strictEqual(songsReady(TWITCH), false);
});

test('song requests need the 點歌 reward and the song sheet', () => {
  assert.strictEqual(sheetReady({ GOOGLE_SHEET_ID: 'sheet' }), false, 'which column holds the titles');
  assert.strictEqual(sheetReady(SONGS), true);
  assert.strictEqual(songsReady({ ...SONGS, TWITCH_REWARD_ID: '' }), false, 'a sheet without the reward');
  assert.strictEqual(songsReady({ ...SONGS, GOOGLE_SHEET_ID: '' }), false, 'a reward without the sheet');
  assert.strictEqual(songsReady({ ...TWITCH, ...SONGS }), true);
});
