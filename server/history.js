// server/history.js
// Records song request history to a separate Google Sheet.
// Each row = one song (title + artist: songs with the same title by different artists have a row
// each, shared/song-key.js). Updated on every confirmed request.
//
// Sheet columns:
//   title | artist | total_requests | last_requested_at | last_requester
//   | top1_requester | top1_count | top2_requester | top2_count
//   | top3_requester | top3_count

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

// In-memory store: songKey(title, artist) → row number / record
let rowMap = {};
let rowData = {};
let startupSnapshot = {};  // frozen at startup — never updated during session
let sheetsClient = null;
let historySheetId = null;
let initialized = false;
let warnedDisabled = false;
// Why history is off although a sheet is set (N05): 'songSheet' (it's the song list) or 'notHistory' (its first
// row isn't our headers: sorted away, renamed, or another sheet). The dashboard shows it; nothing is written then.
let problem = null;
let onStatus = () => {};
function setProblem(p) {
  if (p === problem) return;
  problem = p;
  try { onStatus({ problem }); } catch (err) { console.error('[history] Status:', err.message); }
}

async function getClient() {
  if (sheetsClient) return sheetsClient;
  const auth = new google.auth.GoogleAuth({
    keyFile: CREDENTIALS_PATH,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const authClient = await auth.getClient();
  sheetsClient = google.sheets({ version: 'v4', auth: authClient });
  return sheetsClient;
}

// Re-callable: the wizard's history-sheet step is optional and can be
// completed after the required fields already triggered service startup, so
// HISTORY_SHEET_ID may not exist yet on the first call. Subsequent .env
// changes re-invoke this — once `initialized` is true it's a no-op, and the
// "disabled" warnings are only logged once to avoid spamming the console.
// A history sheet's first row (headers we wrote): a sheet with something else up there isn't one (O01)
const isHistoryHeader = (row) => (row || []).some(c => String(c).trim() === 'total_requests');

async function init() {
  const sheetId = process.env.HISTORY_SHEET_ID;
  if (initialized && sheetId === historySheetId) return;
  if (initialized) {
    // Another sheet chosen in the wizard (T15): what's waiting goes to the old one, then the new one is read
    clearTimeout(writeTimer);
    await flushWrites();
    rowMap = {}; rowData = {}; startupSnapshot = {};
    initialized = false;
    historySheetId = null;
    console.log('[history] The history sheet changed: reading the new one');
  }

  if (!sheetId) {
    if (!warnedDisabled) {
      console.warn('[history] HISTORY_SHEET_ID not set — request history disabled');
      warnedDisabled = true;
    }
    return;
  }
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    if (!warnedDisabled) {
      console.warn('[history] google-credentials.json not found — history disabled');
      warnedDisabled = true;
    }
    return;
  }
  // The song list (or another tab of it) as the history sheet: each request would write over a song's
  // KEY and link (O01). The wizard refuses it too.
  if (sheetId === process.env.GOOGLE_SHEET_ID) {
    console.error('[history] HISTORY_SHEET_ID is the song list itself: history is off. Use a new, blank sheet (setup → history sheet).');
    setProblem('songSheet');
    return;
  }

  try {
    const sheets = await getClient();

    // Read existing data
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: 'A:K',
    });

    const rows = res.data.values || [];
    if (rows.length && !isHistoryHeader(rows[0])) {
      console.error('[history] The history sheet\'s first row isn\'t the history headers (sorted or renamed?): history is off so nothing is written over.');
      setProblem('notHistory');
      return;
    }
    historySheetId = sheetId;

    // If sheet is empty, write headers
    if (rows.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: historySheetId,
        range: 'A1',
        valueInputOption: 'RAW',
        requestBody: { values: [HEADERS] },
      });
      console.log('[history] Created header row in history sheet');
    } else {
      // Load existing rows into memory
      const dataRows = rows.slice(1);
      dataRows.forEach((row, i) => {
        if (!(row[0] || '').trim()) return;
        const key = songKey(row[0], row[1]);
        rowMap[key] = i + 2;
        rowData[key] = parseRow(row);
      });
      // Freeze a snapshot of what was in the sheet at startup
      startupSnapshot = JSON.parse(JSON.stringify(rowData));
      console.log(`[history] Loaded ${dataRows.length} songs from history sheet`);
    }

    initialized = true;
    setProblem(null);
    // writes held while the sheet was off (N05) go in now, each on its song's row as the sheet is now
    if (writeQueue.length) { clearTimeout(writeTimer); writeTimer = setTimeout(flushWrites, 1500); }
  } catch (err) {
    console.error('[history] Init error:', err.message);
  }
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

function updateTopRequesters(record, requester) {
  // Rebuild counts map from current top3
  const counts = {};
  if (record.top1_requester) counts[record.top1_requester] = record.top1_count;
  if (record.top2_requester) counts[record.top2_requester] = record.top2_count;
  if (record.top3_requester) counts[record.top3_requester] = record.top3_count;

  // Increment this requester
  counts[requester] = (counts[requester] || 0) + 1;

  // Sort descending and take top 3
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

// Queue of pending writes to avoid hammering the API
let writeQueue = [];
let writeTimer = null;
// A write that fails (the network is down) goes again: after 5 s, then twice as long each time, up to 5 min
const RETRY_FIRST_MS = 5000;
const RETRY_MAX_MS = 5 * 60 * 1000;
let retryMs = RETRY_FIRST_MS;

// Each write finds its song's row in the sheet as it is now: the streamer may have sorted the sheet or deleted
// rows while the app runs, and a remembered row number would write over another song (T14). A song whose row
// is gone gets a new one.
async function flushWrites() {
  if (writeQueue.length === 0 || !historySheetId) return;
  const toWrite = [...writeQueue];
  writeQueue = [];

  try {
    const sheets = await getClient();
    const res = await sheets.spreadsheets.values.get({ spreadsheetId: historySheetId, range: 'A:C' });
    if ((res.data.values || []).length && !isHistoryHeader(res.data.values[0])) {
      // The header row was sorted away or renamed while the app ran (N05): stop rather than add duplicate rows.
      // Writes wait; running the wizard's history step again (or a restart) reads the sheet afresh.
      console.error('[history] The history sheet\'s first row isn\'t the history headers anymore (sorted or renamed?): history is off.');
      writeQueue.push(...toWrite.filter(w => !writeQueue.some(q => q.key === w.key)));
      historySheetId = null;
      setProblem('notHistory');
      return;
    }
    const now = {};
    (res.data.values || []).slice(1).forEach((r, i) => {
      if ((r[0] || '').trim()) now[songKey(r[0], r[1])] = { title: r[0], artist: r[1] || '', row: i + 2 };
    });
    const data = [];
    const gone = [];
    for (const w of toWrite) {
      const k = findKey(now, w.record.title, w.record.artist);
      if (!k) { gone.push(w); continue; }
      rowMap[w.key] = now[k].row;
      data.push({ range: `A${now[k].row}:K${now[k].row}`, values: [recordToRow(w.record)] });
    }

    if (data.length) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: historySheetId,
        requestBody: { valueInputOption: 'RAW', data },
      });
      console.log(`[history] Wrote ${data.length} record(s) to history sheet`);
    }
    for (const w of gone) { delete rowMap[w.key]; await appendRow(w.key, w.record); }
    retryMs = RETRY_FIRST_MS;
  } catch (err) {
    // Back in the queue (a write for the same song queued since has the same record) and again later
    for (const w of toWrite) if (!writeQueue.some(q => q.key === w.key)) writeQueue.push(w);
    console.error(`[history] Write error: ${err.message} — trying again in ${Math.round(retryMs / 1000)}s`);
    clearTimeout(writeTimer);
    writeTimer = setTimeout(flushWrites, retryMs);
    retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
  }
}

function scheduleWrite(key, record) {
  // Replace any existing queued write for this song
  writeQueue = writeQueue.filter(w => w.key !== key);
  writeQueue.push({ key, record });

  clearTimeout(writeTimer);
  writeTimer = setTimeout(flushWrites, 1500); // debounce 1.5s
}

async function recordRequest({ title, artist, requester }) {
  if (!initialized || !historySheetId) return;

  const found = findKey(rowData, title, artist);
  const key = found || songKey(title, artist);
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

  if (found) {
    // Update existing row (a row without an artist gets this one)
    const record = rowData[key];
    if (!record.artist && artist) record.artist = artist;
    record.total_requests += 1;
    record.last_requested_at = now;
    record.last_requester = requester;
    updateTopRequesters(record, requester);
    if (rowMap[key]) scheduleWrite(key, record);   // else its new row is still being added, with this record

  } else {
    // New song — append a row
    const record = {
      title, artist,
      total_requests: 1,
      last_requested_at: now,
      last_requester: requester,
      top1_requester: requester, top1_count: 1,
      top2_requester: '', top2_count: 0,
      top3_requester: '', top3_count: 0,
    };
    // Known at once (the random picker's cooldown), whether or not the sheet can be reached now.
    // Don't add to startupSnapshot — first ever request has no prior history
    rowData[key] = record;
    await appendRow(key, record);
  }
}

// A new song's row; when the sheet can't be reached it goes again, like the writes
async function appendRow(key, record, wait = RETRY_FIRST_MS) {
  const sent = record.total_requests;
  try {
    const sheets = await getClient();
    const res = await sheets.spreadsheets.values.append({
      spreadsheetId: historySheetId,
      range: 'A:K',
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [recordToRow(record)] },
    });

    // Get the row index from the response
    const updatedRange = res.data.updates?.updatedRange || '';
    const match = updatedRange.match(/A(\d+)/);
    const newRow = match ? parseInt(match[1]) : null;

    if (newRow) {
      rowMap[key] = newRow;
      console.log(`[history] New song "${record.title}" added at row ${newRow}`);
      if (record.total_requests !== sent) scheduleWrite(key, record);   // requested again while it was added
    }
  } catch (err) {
    console.error(`[history] Append error: ${err.message} — trying again in ${Math.round(wait / 1000)}s`);
    setTimeout(() => appendRow(key, record, Math.min(wait * 2, RETRY_MAX_MS)), wait);
  }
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
