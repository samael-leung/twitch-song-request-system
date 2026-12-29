// server/history.js against a fake Google Sheet that the streamer edits while the app runs:
// T14 rows sorted or deleted meanwhile, T15 a new history sheet chosen in the wizard, O01 a sheet that isn't one
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'history-rows-'));
process.env.GOOGLE_CREDENTIALS_FILE = path.join(tmp, 'google-credentials.json');
fs.writeFileSync(process.env.GOOGLE_CREDENTIALS_FILE, '{}');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const HEAD = ['title', 'artist', 'total_requests', 'last_requested_at', 'last_requester', 'top1_requester', 'top1_count', 'top2_requester', 'top2_count', 'top3_requester', 'top3_count'];
const row = (t, a, n) => [t, a, String(n), '2026-11-01 12:00:00', 'x', 'x', String(n), '', '0', '', '0'];
// spreadsheet id → rows (row 1 = headers)
const books = {};
const writes = [];
const rowNo = r => Number(r.match(/A(\d+)/)[1]);
const sheet = { spreadsheets: { values: {
  get: async ({ spreadsheetId }) => ({ data: { values: books[spreadsheetId].map(r => [...r]) } }),
  update: async ({ spreadsheetId, requestBody }) => { books[spreadsheetId][0] = requestBody.values[0]; return {}; },
  batchUpdate: async ({ spreadsheetId, requestBody }) => {
    for (const d of requestBody.data) { writes.push([spreadsheetId, d.range, d.values[0][0]]); books[spreadsheetId][rowNo(d.range) - 1] = d.values[0].map(String); }
    return {};
  },
  append: async ({ spreadsheetId, requestBody }) => {
    books[spreadsheetId].push(requestBody.values[0].map(String));
    writes.push([spreadsheetId, 'append', requestBody.values[0][0]]);
    return { data: { updates: { updatedRange: `Sheet1!A${books[spreadsheetId].length}:K${books[spreadsheetId].length}` } } };
  },
} } };
const googleapis = require.resolve('googleapis', { paths: [path.join(__dirname, '..', 'server')] });
require.cache[googleapis] = { id: googleapis, filename: googleapis, loaded: true, exports: {
  google: { auth: { GoogleAuth: class { async getClient() { return {}; } } }, sheets: () => sheet },
} };
const history = require('../server/history');
const flush = async (t) => { t.mock.timers.tick(1600); for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };

test('O01: the song list itself, or a sheet that isn\'t a history sheet, is refused: nothing is written', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'log', () => {});
  books.songs = [['曲名', '歌手', 'KEY', 'YTLink'], ['小幸運', '田馥甄', '2', 'https://youtu.be/x']];
  process.env.GOOGLE_SHEET_ID = 'songs';
  process.env.HISTORY_SHEET_ID = 'songs';
  await history.init();
  assert.strictEqual(history.isReady(), false);
  books.other = [['曲名', '備註'], ['小幸運', '好聽']];
  process.env.HISTORY_SHEET_ID = 'other';
  await history.init();
  assert.strictEqual(history.isReady(), false);
  assert.deepStrictEqual(writes, []);
  assert.deepStrictEqual(books.other[0], ['曲名', '備註'], 'its first row is left alone');
});

test('T14: rows sorted or deleted while the app runs: the write goes to the song\'s row now', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'log', () => {});
  books.h1 = [HEAD, row('A', 'x', 5), row('B', 'y', 9)];
  process.env.HISTORY_SHEET_ID = 'h1';
  await history.init();
  assert.strictEqual(history.isReady(), true);
  books.h1 = [HEAD, row('B', 'y', 9), row('A', 'x', 5)];     // sorted by count in Sheets
  await history.recordRequest({ title: 'A', artist: 'x', requester: 'v' });
  await flush(t);
  assert.deepStrictEqual(writes.at(-1), ['h1', 'A3:K3', 'A']);
  assert.strictEqual(books.h1[1][0], 'B', 'B\'s row is untouched');
  books.h1 = [HEAD, row('A', 'x', 6)];                        // B's row deleted
  await history.recordRequest({ title: 'B', artist: 'y', requester: 'v' });
  await flush(t);
  assert.deepStrictEqual(writes.at(-1), ['h1', 'append', 'B'], 'added again, not written over A');
  assert.strictEqual(books.h1[1][0], 'A');
});

test('T15: a new history sheet chosen in the wizard is used at once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'log', () => {});
  books.h2 = [];
  process.env.HISTORY_SHEET_ID = 'h2';
  await history.init();
  await history.recordRequest({ title: 'C', artist: 'z', requester: 'v' });
  await flush(t);
  assert.deepStrictEqual(writes.at(-1), ['h2', 'append', 'C']);
  assert.deepStrictEqual(books.h2[0], HEAD);
});
