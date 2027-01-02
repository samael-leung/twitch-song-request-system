// server/sheets.js against a fake Google Sheet: N07, a column name saved with a space at the end still finds
// its column (the sheet's headers are trimmed, and so is the saved name)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-columns-'));
process.env.GOOGLE_CREDENTIALS_FILE = path.join(tmp, 'google-credentials.json');
process.env.SONG_CACHE_FILE = path.join(tmp, 'song-cache.json');
fs.writeFileSync(process.env.GOOGLE_CREDENTIALS_FILE, '{}');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const sheet = { spreadsheets: {
  get: async () => ({ data: { sheets: [{ properties: { title: '國語' } }] } }),
  values: { batchGet: async () => ({ data: { valueRanges: [{ values: [['曲名', '歌手', 'KEY'], ['小幸運', '田馥甄', '2'], ['告白氣球', '周杰倫', '0']] }] } }) },
} };
const googleapis = require.resolve('googleapis', { paths: [path.join(__dirname, '..', 'server')] });
require.cache[googleapis] = { id: googleapis, filename: googleapis, loaded: true, exports: {
  google: { auth: { GoogleAuth: class { async getClient() { return {}; } } }, sheets: () => sheet },
} };
const sheets = require('../server/sheets');
const envFile = require('../server/env-file');

test('N07: "曲名 " (a space at the end, kept by .env) still finds the 曲名 column', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  // what a restart reads back from the line the wizard wrote
  const env = envFile.parse(envFile.setLine(envFile.setLine('', 'SHEET_SONG_COLUMN', '曲名 '), 'SHEET_ARTIST_COLUMN', ' 歌手'));
  assert.strictEqual(env.SHEET_SONG_COLUMN, '曲名 ');
  process.env.GOOGLE_SHEET_ID = 'songs';
  process.env.SHEET_SONG_COLUMN = env.SHEET_SONG_COLUMN;
  process.env.SHEET_ARTIST_COLUMN = env.SHEET_ARTIST_COLUMN;
  process.env.SHEET_KEY_COLUMN = 'KEY';
  const songs = await sheets.fetchSongs();
  assert.deepStrictEqual(songs.map(s => [s.title, s.artist]), [['小幸運', '田馥甄'], ['告白氣球', '周杰倫']]);
});
