// server/history.js against a fake Google Sheet that loses requests or replies:
// writes go again until the sheet takes them, never counted or added twice (R03), changes made while history is
// off are kept and go in once the sheet is back (R03), and a start without Google tries again every minute (O19)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'history-'));
process.env.GOOGLE_CREDENTIALS_FILE = path.join(tmp, 'google-credentials.json');
fs.writeFileSync(process.env.GOOGLE_CREDENTIALS_FILE, '{}');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const HEAD = ['title', 'artist', 'total_requests', 'last_requested_at', 'last_requester', 'top1_requester', 'top1_count', 'top2_requester', 'top2_count', 'top3_requester', 'top3_count'];
const row = (t, a, n, who = 'a') => [t, a, String(n), '2026-11-01 12:00:00', who, who, String(n), '', '0', '', '0'];
const down = () => new Error('getaddrinfo EAI_AGAIN sheets.googleapis.com');
// spreadsheet id → rows; fail.<call> = 'before' (the request never got there) or 'after' (it went in, the reply
// got lost), used once
const books = {};
const fail = {};
const calls = { get: 0, batchUpdate: 0, append: 0 };
const once = (name) => { const f = fail[name]; delete fail[name]; return f; };
const rowNo = r => Number(r.match(/A(\d+)/)[1]);
const sheet = { spreadsheets: { values: {
  get: async ({ spreadsheetId }) => {
    calls.get++;
    if (once('get')) throw down();
    return { data: { values: books[spreadsheetId].map(r => [...r]) } };
  },
  update: async ({ spreadsheetId, requestBody }) => { books[spreadsheetId][0] = requestBody.values[0]; return {}; },
  batchUpdate: async ({ spreadsheetId, requestBody }) => {
    calls.batchUpdate++;
    const f = once('batchUpdate');
    if (f === 'before') throw down();
    for (const d of requestBody.data) books[spreadsheetId][rowNo(d.range) - 1] = d.values[0].map(String);
    if (f === 'after') throw down();
    return {};
  },
  append: async ({ spreadsheetId, requestBody }) => {
    calls.append++;
    const f = once('append');
    if (f === 'before') throw down();
    for (const v of requestBody.values) books[spreadsheetId].push(v.map(String));
    if (f === 'after') throw down();
    return { data: { updates: { updatedRange: `Sheet1!A${books[spreadsheetId].length}:K${books[spreadsheetId].length}` } } };
  },
} } };
const googleapis = require.resolve('googleapis', { paths: [path.join(__dirname, '..', 'server')] });
require.cache[googleapis] = { id: googleapis, filename: googleapis, loaded: true, exports: {
  google: { auth: { GoogleAuth: class { async getClient() { return {}; } } }, sheets: () => sheet },
} };
const history = require('../server/history');

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const tick = async (t, ms) => { t.mock.timers.tick(ms); await settle(); };
const quiet = (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  return t.mock.method(console, 'error', () => {});
};
const find = (id, title) => books[id].find(r => r[0] === title);

test('a write that fails goes again until the sheet takes it, counted once', async (t) => {
  const errors = quiet(t);
  books.s1 = [HEAD, row('我愛他', '孫燕姿', 3)];
  process.env.HISTORY_SHEET_ID = 's1';
  await history.init();

  fail.batchUpdate = 'before';
  await history.recordRequest({ title: '我愛他', artist: '孫燕姿', requester: 'b' });
  await tick(t, 1500);
  assert.match(errors.mock.calls.at(-1).arguments.join(' '), /trying again in 5s/);
  assert.strictEqual(find('s1', '我愛他')[2], '3');
  await tick(t, 5000);
  assert.strictEqual(find('s1', '我愛他')[2], '4', 'the count went up once');
});

test('R03: a write or a new row that went in although its reply got lost isn\'t counted or added twice', async (t) => {
  quiet(t);
  books.s2 = [HEAD, row('A', 'x', 5)];
  process.env.HISTORY_SHEET_ID = 's2';
  await history.init();

  fail.batchUpdate = 'after';
  await history.recordRequest({ title: 'A', artist: 'x', requester: 'b' });
  await tick(t, 1500);
  assert.strictEqual(find('s2', 'A')[2], '6');
  await tick(t, 5000);
  assert.strictEqual(find('s2', 'A')[2], '6', 'written again with the same values, not 7');

  fail.append = 'after';
  await history.recordRequest({ title: '新歌', artist: '', requester: 'c' });
  assert.ok(history.getLastRequestedAt('新歌', ''), 'known before the sheet has it');
  await tick(t, 1500);
  await history.recordRequest({ title: '新歌', artist: '', requester: 'd' });   // again while it waits
  await tick(t, 5000);
  const rows = books.s2.filter(r => r[0] === '新歌');
  assert.strictEqual(rows.length, 1, 'one row, not added again');
  assert.strictEqual(rows[0][2], '2', 'with both requests');
});

test('R03: a held change builds on the sheet\'s count at the time it goes in', async (t) => {
  quiet(t);
  books.s3 = [HEAD, row('B', 'y', 9)];
  process.env.HISTORY_SHEET_ID = 's3';
  await history.init();
  fail.get = true;
  await history.recordRequest({ title: 'B', artist: 'y', requester: 'v' });
  await tick(t, 1500);                                         // couldn't read the sheet: waits
  books.s3 = [HEAD, row('B', 'y', 20)];                        // the sheet changed meanwhile
  await tick(t, 5000);
  assert.strictEqual(find('s3', 'B')[2], '21');
  assert.strictEqual(find('s3', 'B')[4], 'v', 'last requester');
});

test('R03: songs sung while the header row is broken are kept and go in once it\'s fixed, without a restart', async (t) => {
  quiet(t);
  const told = [];
  history.setStatusHandler(s => told.push(s.problem));
  books.s4 = [HEAD, row('D', 'w', 3)];
  process.env.HISTORY_SHEET_ID = 's4';
  await history.init();
  books.s4 = [row('D', 'w', 3), HEAD];                         // sorted with the header row
  await history.recordRequest({ title: 'D', artist: 'w', requester: 'v' });
  await tick(t, 1500);
  assert.strictEqual(history.status().problem, 'notHistory');
  await history.recordRequest({ title: 'D', artist: 'w', requester: 'u' });   // sung while off
  await history.recordRequest({ title: 'E', artist: 'z', requester: 'u' });
  await tick(t, 60000);
  assert.strictEqual(books.s4.length, 2, 'still off: nothing written');
  books.s4 = [HEAD, row('D', 'w', 3)];                         // undone in Google Sheets
  await tick(t, 60000);
  assert.strictEqual(history.status().problem, null);
  await tick(t, 1500);
  assert.strictEqual(find('s4', 'D')[2], '5', 'both requests');
  assert.strictEqual(find('s4', 'E')[2], '1');
  assert.deepStrictEqual(told, ['notHistory', null]);
  history.setStatusHandler(() => {});
});

test('O19: Google can\'t be reached at start: says so, keeps requests, and turns on by itself when it can', async (t) => {
  quiet(t);
  const told = [];
  history.setStatusHandler(s => told.push(s.problem));
  books.s5 = [HEAD, row('F', 'u', 2), row('G', 't', 1)];
  process.env.HISTORY_SHEET_ID = 's5';
  fail.get = true;
  await history.init();
  assert.strictEqual(history.status().problem, 'unreachable');
  assert.strictEqual(history.isReady(), false);
  await history.recordRequest({ title: 'F', artist: 'u', requester: 'v' });
  assert.ok(history.getLastRequestedAt('F', 'u'), 'this stream\'s request is known meanwhile');
  await tick(t, 60000);
  assert.strictEqual(history.status().problem, null);
  assert.strictEqual(history.isReady(), true);
  assert.strictEqual(history.getHistory()['f|u'].total_requests, 2, 'the snapshot is the sheet as it was');
  assert.ok(history.getLastRequestedAt('F', 'u') > '2026-11-01 12:00:00', 'this stream\'s request kept');
  assert.strictEqual(history.getLastRequestedAt('G', 't'), '2026-11-01 12:00:00');
  await tick(t, 1500);
  assert.strictEqual(find('s5', 'F')[2], '3');
  assert.deepStrictEqual(told, ['unreachable', null]);
});

// N15: a new history sheet chosen while the old one couldn't take its last changes: they're dropped, not written
// into the new sheet
test('N15: changes the old sheet didn\'t take don\'t go into a newly chosen sheet', async (t) => {
  quiet(t);
  books.s6 = [HEAD, row('H', 'q', 4)];
  books.s7 = [HEAD];
  process.env.HISTORY_SHEET_ID = 's6';
  await history.init();
  fail.get = true;
  await history.recordRequest({ title: 'H', artist: 'q', requester: 'v' });
  await tick(t, 1500);                                         // the old sheet couldn't be reached
  process.env.HISTORY_SHEET_ID = 's7';
  fail.get = true;                                             // still out of reach for the last try
  await history.init();
  await tick(t, 60000);
  assert.deepStrictEqual(books.s7, [HEAD], 'nothing of the old sheet in the new one');
  await history.recordRequest({ title: 'I', artist: 'p', requester: 'v' });
  await tick(t, 1500);
  assert.deepStrictEqual(books.s7.map(r => r[0]), ['title', 'I']);
});
