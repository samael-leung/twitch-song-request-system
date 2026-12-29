// server/sheets.js
// Reads your song list from ALL tabs in Google Sheets (except excluded ones)
// and caches it locally.

const { google } = require('googleapis');
const config = require('./config');
const path = require('path');
const fs = require('fs');

// tests use temp files
const CREDENTIALS_PATH = process.env.GOOGLE_CREDENTIALS_FILE || path.join(__dirname, '..', 'google-credentials.json');
const CACHE_PATH = process.env.SONG_CACHE_FILE || path.join(__dirname, '..', 'song-cache.json');

let songCache = [];
let sheetTabs = [];   // every tab's name, left-out ones too (Song Queue ⚙ → Sheet tabs)

async function getAuthClient() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      'google-credentials.json not found.\n' +
      'See SETUP.md → Step 2 to create a Google Service Account and download credentials.'
    );
  }
  const auth = new google.auth.GoogleAuth({
    keyFile: CREDENTIALS_PATH,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  return auth.getClient();
}

let noSheetSaid = false;

async function fetchSongs() {
  const sheetId = process.env.GOOGLE_SHEET_ID;
  // trimmed like the sheet's headers: a name saved with a space at the end is kept as is in .env (N07)
  const songCol = (process.env.SHEET_SONG_COLUMN || 'title').trim();
  const artistCol = (process.env.SHEET_ARTIST_COLUMN || 'artist').trim();
  const keyCol = process.env.SHEET_KEY_COLUMN || 'key';
  const urlCol = config.YT_LINK_HEADER;   // filled by the link finder

  if (!sheetId) {
    // Song requests not set up (optional): said once, not at every refresh
    if (!noSheetSaid) console.warn('[sheets] No song sheet set up (GOOGLE_SHEET_ID) — the song list is empty');
    noSheetSaid = true;
    return [];
  }
  noSheetSaid = false;

  try {
    const auth = await getAuthClient();
    const sheets = google.sheets({ version: 'v4', auth });

    // Step 1: get all sheet/tab names
    const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId });
    sheetTabs = meta.data.sheets.map(s => s.properties.title);
    const tabs = sheetTabs;   // every tab: which ones requests and random picks take is song-tabs.js

    // Step 2: fetch all tabs in one batchGet call
    const batchRes = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: sheetId,
      // A1 notation: quote the tab name and double any apostrophe inside it.
      ranges: tabs.map(tab => `'${tab.replace(/'/g, "''")}'!A:Z`),
    });

    const allSongs = [];
    const rejectedKeys = [];

    // valueRanges come back in the same order as the requested tabs.
    for (const [i, valueRange] of batchRes.data.valueRanges.entries()) {
      const tabName = tabs[i];
      const rows = valueRange.values;
      if (!rows || rows.length < 2) continue;

      const headers = rows[0].map(h => h.toLowerCase().trim());
      const titleIdx = headers.indexOf(songCol.toLowerCase());
      const artistIdx = headers.indexOf(artistCol.toLowerCase());
      const keyIdx = headers.indexOf(keyCol.toLowerCase().trim());
      const urlIdx = headers.indexOf(urlCol.toLowerCase().trim());

      if (titleIdx === -1) {
        console.warn(
          `[sheets] Tab "${tabName}" has no "${songCol}" column — skipping. ` +
          `Found headers: ${headers.join(', ')}`
        );
        continue;
      }

      const songs = rows.slice(1)
        .filter(row => row[titleIdx]?.trim())
        .map(row => {
          const rawKey = keyIdx !== -1 ? String(row[keyIdx] ?? '').trim() : '';
          const key = /^-?\d+(\.\d+)?$/.test(rawKey) ? rawKey : '';
          if (rawKey && !key) rejectedKeys.push(rawKey);
          return {
            title: row[titleIdx].trim(),
            artist: artistIdx !== -1 ? (row[artistIdx] || '').trim() : '',
            key,
            url: urlIdx !== -1 ? String(row[urlIdx] ?? '').trim() : '',
            tab: tabName,
          };
        });

      allSongs.push(...songs);
    }

    // Deduplicate by title+artist (case-insensitive) — songs with the same
    // title but different artists are different songs and must both be kept
    const seen = new Set();
    const deduped = allSongs.filter(s => {
      const key = `${s.title.toLowerCase()}|${s.artist.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const withKey = deduped.filter(s => s.key).length;
    console.log(`[sheets] Loaded ${deduped.length} songs from ${tabs.join(', ')} (${withKey} with key)`);
    if (rejectedKeys.length) {
      const examples = [...new Set(rejectedKeys)].slice(0, 3).map(k => `"${k}"`).join(', ');
      console.log(`[sheets] Ignored ${rejectedKeys.length} non-numeric key value(s), e.g. ${examples}`);
    }

    // The fresh cache, whole or not at all (O18)
    require('./safe-write').writeFileSafe(CACHE_PATH, JSON.stringify(deduped, null, 2));
    songCache = deduped;
    return deduped;

  } catch (err) {
    console.error('[sheets] Error fetching songs:', err.message);
    if (fs.existsSync(CACHE_PATH)) {
      console.log('[sheets] Using cached song list from disk');
      // A damaged cache (and no Google) must not stop the app from starting: an empty list until Google answers
      try { songCache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')); } catch (e) { console.error('[sheets] song-cache.json is damaged:', e.message); }
    }
    return songCache;
  }
}

function getSongs() {
  return songCache;
}

// The sheet's tabs in its order; before the sheet has been read, the cached songs' tabs
function getTabs() {
  return sheetTabs.length ? sheetTabs : [...new Set(songCache.map(s => s.tab).filter(Boolean))];
}

async function startAutoRefresh() {
  await fetchSongs();
  setInterval(fetchSongs, config.SHEET_REFRESH_INTERVAL_MS);
}

module.exports = { fetchSongs, getSongs, getTabs, startAutoRefresh };

