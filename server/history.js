// server/history.js
// Records song request history to a separate Google Sheet.
// Each row = one song (title + artist: songs with the same title by different artists have a row
// each, shared/song-key.js). Updated on every confirmed request.
//
// Sheet columns:
//   title | artist | total_requests | last_requested_at | last_requester
//   | top1_requester | top1_count | top2_requester | top2_count
//   | top3_requester | top3_count
//
// Writes (R03): each request adds a change ("+1, at this time, by this viewer") to its song's pending change.
// A write reads the sheet as it is now and applies the changes to each song's row there (a new row for a song
// without one), so counts build on what the sheet holds and a row is found wherever it was sorted to (T14).
// The values worked out for a write are kept until the sheet takes them: a write that went in although its
// reply got lost is written again with the same values (not counted twice), and a new row whose append went in
// is found and updated rather than added again.
// History that is off (the sheet can't be read at start (O19), or its first row isn't our headers (N05))
// keeps the changes in memory and looks at the sheet again every minute; they go in once it's back.

const { google } = require('googleapis');
const path = require('path');
const fs = require('fs');

const { songKey, findKey } = require('../shared/song-key');

const CREDENTIALS_PATH = process.env.GOOGLE_CREDENTIALS_FILE || path.join(__dirname, '..', 'google-credentials.json');   // tests use a temp file
const HEADERS = [
  'title', 'artist', 'total_requests',
  'last_requested_at', 'last_requester',
  'top1_requester', 'top1_count',
  'top2_requester', 'top2_count',
  'top3_requester', 'top3_count',
];

// In memory: songKey(title, artist) → record, for the random pick's cooldown and "last sung" (this stream's
// requests included, also while the sheet is off)
let rowData = {};
let startupSnapshot = {};  // the sheet as first read — never updated during session
let sheetsClient = null;
let historySheetId = null; // the sheet writes go to; null while history is off
let loadedId = null;       // the sheet whose rows are in rowData
let wantedId = null;       // the sheet set when init last ran (held changes are for it)
let initialized = false;   // rowData holds the sheet's rows (isReady)
let warnedDisabled = false;
// Why history is off although a sheet is set: 'songSheet' (it's the song list), 'notHistory' (its first row
// isn't our headers: sorted away, renamed, or another sheet; N05) or 'unreachable' (Google couldn't be reached
// at start; O19). The dashboard shows it; changes are held meanwhile.
let problem = null;
let onStatus = () => {};
function setProblem(p) {
  if (p === problem) return;
  problem = p;
  try { onStatus({ problem }); } catch (err) { console.error('[history] Status:', err.message); }
}

// Changes not yet worked out against the sheet: key → { title, artist, n, last_requested_at, last_requester, by }
let pending = {};
// Rows worked out for a write that hasn't gone in yet: key → record (whole row values)
let inflight = {};
// While another sheet is switched to (the old one's last write is still going): requests made meanwhile, for the
// new sheet (S03). null otherwise.
let afterSwitch = null;

// A Google request that gets no answer gives up after this (S01): one that hung kept every later write waiting.
// googleapis tries a timed-out read a few more times on its own, so a dead connection ends within about a minute.
const GOOGLE_TIMEOUT_MS = 20 * 1000;

const RECHECK_MS = 60 * 1000;
let recheckTimer = null;
function recheckLater() {
  clearTimeout(recheckTimer);
  recheckTimer = setTimeout(() => { recheckTimer = null; init(); }, RECHECK_MS);
  recheckTimer?.unref?.();   // never what keeps the process running
}

async function getClient() {
  if (sheetsClient) return sheetsClient;
  const auth = new google.auth.GoogleAuth({
    keyFile: CREDENTIALS_PATH,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const authClient = await auth.getClient();
  sheetsClient = google.sheets({ version: 'v4', auth: authClient, timeout: GOOGLE_TIMEOUT_MS });
  return sheetsClient;
}

// A history sheet's first row (headers we wrote): a sheet with something else up there isn't one (O01)
const isHistoryHeader = (row) => (row || []).some(c => String(c).trim() === 'total_requests');

// Re-callable: the wizard's history-sheet step is optional and can be completed after the required fields
// already triggered service startup, so HISTORY_SHEET_ID may not exist yet on the first call. Later .env
// changes call it again; while history is on with the same sheet it's a no-op, and the "disabled" warnings
// are only logged once. While history is off for a reason that may clear (O19, N05) it runs every minute.
// One at a time: the minute's check and the wizard may call it together.
let initChain = Promise.resolve();
function init() {
  initChain = initChain.then(initOnce, initOnce);
  return initChain;
}

async function initOnce() {
  const sheetId = process.env.HISTORY_SHEET_ID;
  if (sheetId && sheetId === historySheetId) return;
  clearTimeout(recheckTimer);
  recheckTimer = null;
  if (wantedId && sheetId !== wantedId) {
    // Another sheet chosen in the wizard (T15): what's waiting goes to the old one (if it's on), then the new
    // one is read. Changes the old one didn't take are dropped (N15): they're counts of the old sheet's songs.
    // A write still going is waited for (S03): it's for the old sheet. Requests made meanwhile are for the new one.
    afterSwitch = {};
    clearTimeout(writeTimer);
    if (flushRun) await flushRun;
    if (historySheetId) await flushWrites();
    clearTimeout(writeTimer);
    if (hasWrites()) console.warn('[history] The old history sheet didn\'t take its last changes: dropped');
    pending = afterSwitch; afterSwitch = null; inflight = {};
    startupSnapshot = {};
    rowData = {};   // the new sheet's rows come in below; the requests made meanwhile are known until then
    for (const c of Object.values(pending)) rowData[songKey(c.title, c.artist)] = applyChange(emptyRecord(c.title, c.artist), c);
    loadedId = null;
    initialized = false;
    historySheetId = null;
    if (sheetId) console.log('[history] The history sheet changed: reading the new one');
  }
  wantedId = sheetId || null;
  historySheetId = null;

  if (!sheetId) {
    if (!warnedDisabled) {
      console.warn('[history] HISTORY_SHEET_ID not set — request history disabled');
      warnedDisabled = true;
    }
    pending = {}; inflight = {};
    setProblem(null);
    return;
  }
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    if (!warnedDisabled) {
      console.warn('[history] google-credentials.json not found — history disabled');
      warnedDisabled = true;
    }
    pending = {}; inflight = {};
    setProblem(null);
    return;
  }
  // The song list (or another tab of it) as the history sheet: each request would write over a song's
  // KEY and link (O01). The wizard refuses it too.
  if (sheetId === process.env.GOOGLE_SHEET_ID) {
    console.error('[history] HISTORY_SHEET_ID is the song list itself: history is off. Use a new, blank sheet (setup → history sheet).');
    setProblem('songSheet');
    return;
  }

  let rows;
  try {
    const sheets = await getClient();
    const res = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: 'A:K' });
    rows = res.data.values || [];
    if (rows.length && !isHistoryHeader(rows[0])) {
      console.error('[history] The history sheet\'s first row isn\'t the history headers (sorted or renamed?): history is off so nothing is written over. Looking again every minute.');
      setProblem('notHistory');
      recheckLater();
      return;
    }
    if (rows.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: 'A1',
        valueInputOption: 'RAW',
        requestBody: { values: [HEADERS] },
      });
      console.log('[history] Created header row in history sheet');
    }
  } catch (err) {
    // O19: Google not reachable (network, an outage) — try again every minute rather than stay off all stream
    console.error(`[history] Can't read the history sheet: ${err.message} — trying again in a minute`);
    setProblem('unreachable');
    recheckLater();
    return;
  }

  historySheetId = sheetId;
  if (loadedId !== sheetId) {
    const loaded = {};
    rows.slice(1).forEach((row) => {
      if (!(row[0] || '').trim()) return;
      loaded[songKey(row[0], row[1])] = parseRow(row);
    });
    // Frozen: what the sheet had before this stream's requests
    startupSnapshot = JSON.parse(JSON.stringify(loaded));
    // Requests made before the sheet could be read (O19) are newer than its rows
    for (const s of Object.values(rowData)) {
      const k = findKey(loaded, s.title, s.artist);
      if (!k) { loaded[songKey(s.title, s.artist)] = s; continue; }
      if (timeOf(s.last_requested_at) > timeOf(loaded[k].last_requested_at)) {
        loaded[k].last_requested_at = s.last_requested_at;
        loaded[k].last_requester = s.last_requester;
      }
    }
    rowData = loaded;
    loadedId = sheetId;
    initialized = true;
    if (rows.length) console.log(`[history] Loaded ${rows.length - 1} songs from history sheet`);
  }
  setProblem(null);
  // Changes held while the sheet was off go in now, each on its song's row as the sheet is now
  if (hasWrites()) { clearTimeout(writeTimer); writeTimer = setTimeout(flushWrites, 1500); }
}

function parseRow(row) {
  return {
    title:              row[0]  || '',
    artist:             row[1]  || '',
    total_requests:     parseInt(row[2]) || 0,
    last_requested_at:  row[3]  || '',
    last_requester:     row[4]  || '',
    top1_requester:     row[5]  || '',
    top1_count:         parseInt(row[6]) || 0,
    top2_requester:     row[7]  || '',
    top2_count:         parseInt(row[8]) || 0,
    top3_requester:     row[9]  || '',
    top3_count:         parseInt(row[10]) || 0,
  };
}

function recordToRow(r) {
  return [
    r.title, r.artist, r.total_requests,
    r.last_requested_at, r.last_requester,
    r.top1_requester, r.top1_count,
    r.top2_requester, r.top2_count,
    r.top3_requester, r.top3_count,
  ];
}

// A record's top 3 after adding requests: by = { requester: how many more }
function addTopRequesters(record, by) {
  const counts = {};
  if (record.top1_requester) counts[record.top1_requester] = record.top1_count;
  if (record.top2_requester) counts[record.top2_requester] = record.top2_count;
  if (record.top3_requester) counts[record.top3_requester] = record.top3_count;
  for (const [who, n] of Object.entries(by)) counts[who] = (counts[who] || 0) + n;

  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  record.top1_requester = sorted[0]?.[0] || '';
  record.top1_count     = sorted[0]?.[1] || 0;
  record.top2_requester = sorted[1]?.[0] || '';
  record.top2_count     = sorted[1]?.[1] || 0;
  record.top3_requester = sorted[2]?.[0] || '';
  record.top3_count     = sorted[2]?.[1] || 0;
}

// A "last requested at" as a time, for comparing (S05): ours are "2026-11-01 12:00:00", but Google turns a cell
// someone edited into "2026/11/1 12:00:00". One that can't be read counts as older than any other.
function timeOf(s) {
  const m = String(s || '').trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return -Infinity;
  return Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}

// A record with a change applied (a new object)
function applyChange(base, c) {
  const r = { ...base };
  if (!r.title) r.title = c.title;
  if (!r.artist && c.artist) r.artist = c.artist;
  r.total_requests = (r.total_requests || 0) + c.n;
  if (timeOf(c.last_requested_at) >= timeOf(r.last_requested_at)) {
    r.last_requested_at = c.last_requested_at;
    r.last_requester = c.last_requester;
  }
  addTopRequesters(r, c.by);
  return r;
}
const emptyRecord = (title, artist) => ({
  title, artist, total_requests: 0, last_requested_at: '', last_requester: '',
  top1_requester: '', top1_count: 0, top2_requester: '', top2_count: 0, top3_requester: '', top3_count: 0,
});

let writeTimer = null;
let flushRun = null;   // the write going now
// A write that fails (the network is down) goes again: after 5 s, then twice as long each time, up to 5 min
const RETRY_FIRST_MS = 5000;
const RETRY_MAX_MS = 5 * 60 * 1000;
let retryMs = RETRY_FIRST_MS;
const hasWrites = () => Object.keys(pending).length > 0 || Object.keys(inflight).length > 0;

// One at a time; a call while one is going comes back later (and gets the one going, for init to wait on)
function flushWrites() {
  if (flushRun) { clearTimeout(writeTimer); writeTimer = setTimeout(flushWrites, 1500); return flushRun; }
  if (!hasWrites() || !historySheetId) return Promise.resolve();
  flushRun = flushOnce().finally(() => { flushRun = null; });
  return flushRun;
}

async function flushOnce() {
  const sheetId = historySheetId;
  try {
    const sheets = await getClient();
    const res = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: 'A:K' });
    // Another sheet chosen, or history turned off, while it was read (S03): the changes wait, the status is
    // the new sheet's
    if (historySheetId !== sheetId) return;
    const rows = res.data.values || [];
    if (rows.length && !isHistoryHeader(rows[0])) {
      // The header row was sorted away or renamed while the app ran (N05): stop rather than add duplicate rows.
      // Changes wait; the sheet is looked at again every minute.
      console.error('[history] The history sheet\'s first row isn\'t the history headers anymore (sorted or renamed?): history is off. Looking again every minute.');
      historySheetId = null;
      setProblem('notHistory');
      recheckLater();
      return;
    }
    // The sheet as it is now: key → { record, row }
    const now = {};
    rows.slice(1).forEach((r, i) => {
      if ((r[0] || '').trim()) now[songKey(r[0], r[1])] = { ...parseRow(r), row: i + 2 };
    });
    // Work the new changes out against the sheet (or against values still waiting to go in). A row taken by one
    // song holds that song from then on (S04): a row without an artist matches any artist, and two songs with
    // the same title would otherwise both land on it, the second writing over the first.
    for (const [key, c] of Object.entries(pending)) {
      if (inflight[key]) { inflight[key] = applyChange(inflight[key], c); continue; }
      const k = findKey(now, c.title, c.artist);
      const { row, ...base } = k ? now[k] : emptyRecord(c.title, c.artist);
      inflight[key] = applyChange(base, c);
      if (k) now[k] = { ...inflight[key], row };
    }
    pending = {};

    const data = [];
    const fresh = [];
    const taken = new Set();
    for (const r of Object.values(inflight)) {
      const k = findKey(now, r.title, r.artist);
      if (k && !taken.has(now[k].row)) {
        taken.add(now[k].row);
        data.push({ range: `A${now[k].row}:K${now[k].row}`, values: [recordToRow(r)] });
        now[k] = { ...r, row: now[k].row };
      } else fresh.push(recordToRow(r));
    }
    if (data.length) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: sheetId,
        requestBody: { valueInputOption: 'RAW', data },
      });
      console.log(`[history] Wrote ${data.length} record(s) to history sheet`);
    }
    if (fresh.length) {
      await sheets.spreadsheets.values.append({
        spreadsheetId: sheetId,
        range: 'A:K',
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: fresh },
      });
      console.log(`[history] Added ${fresh.length} new song(s) to history sheet`);
    }
    inflight = {};
    retryMs = RETRY_FIRST_MS;
  } catch (err) {
    // inflight stays as worked out; changes made meanwhile are in pending. Both go again later.
    console.error(`[history] Write error: ${err.message} — trying again in ${Math.round(retryMs / 1000)}s`);
    clearTimeout(writeTimer);
    writeTimer = setTimeout(flushWrites, retryMs);
    retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
  }
}

function scheduleWrite() {
  if (!historySheetId) return;   // off: held until the sheet is back (init schedules it)
  clearTimeout(writeTimer);
  writeTimer = setTimeout(flushWrites, 1500); // debounce 1.5s
}

async function recordRequest({ title, artist, requester }) {
  if (!process.env.HISTORY_SHEET_ID || !fs.existsSync(CREDENTIALS_PATH)) return;   // no history set up

  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

  // Memory (known at once: the random pick's cooldown), whether or not the sheet can be reached now
  const found = findKey(rowData, title, artist);
  const key = found || songKey(title, artist);
  const record = found ? rowData[key] : (rowData[key] = emptyRecord(title, artist));
  if (!record.artist && artist) record.artist = artist;
  record.total_requests += 1;
  record.last_requested_at = now;
  record.last_requester = requester;
  addTopRequesters(record, { [requester]: 1 });

  // The change for the sheet (while another sheet is being switched to, for that one: S03)
  const into = afterSwitch || pending;
  const pk = findKey(into, title, artist) || (afterSwitch ? null : findKey(inflight, title, artist)) || key;
  const c = into[pk] || (into[pk] = { title, artist, n: 0, last_requested_at: '', last_requester: '', by: {} });
  if (!c.artist && artist) c.artist = artist;
  c.n += 1;
  c.last_requested_at = now;
  c.last_requester = requester;
  c.by[requester] = (c.by[requester] || 0) + 1;
  if (!afterSwitch) scheduleWrite();   // switching: init schedules it once the new sheet is read
}

// Live lookup (unlike getHistory(), which returns the frozen startup snapshot) —
// used by the random picker's cooldown check, which must see requests made
// earlier in the current session too.
function getLastRequestedAt(title, artist) {
  const key = findKey(rowData, title, artist);
  return key ? rowData[key].last_requested_at : null;
}

// The history sheet is loaded: getLastRequestedAt() null then means "never requested", not "unknown"
function isReady() {
  return initialized;
}

module.exports = {
  init, recordRequest, getHistory: () => startupSnapshot, getLastRequestedAt, isReady,
  status: () => ({ problem }), setStatusHandler: (fn) => { onStatus = fn; },
};
