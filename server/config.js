// server/config.js
// ─────────────────────────────────────────────────────────────────────────────
// All non-secret tuneable options in one place.
// Credentials and IDs stay in .env — this file is for behaviour settings.
//
// Don't change values here: an update replaces this file. Put the ones you want different in
// config.local.json next to .env (the update never touches it), e.g. { "MATCH_THRESHOLD": 0.5 },
// then restart. A value of the wrong kind (text for a number…) is ignored with a warning.
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

const defaults = {

  // ── Google Sheets ──────────────────────────────────────────────────────────

  // Which tabs each use takes (the practice tab, 🎤 requests, 🎲 random): song-tabs.js

  // Header of the YouTube link column. It isn't set up by hand: the link finder
  // (dashboard → 🔗 links) creates it in a tab the first time it saves links
  // there, and fills it. Leihu Singsing matches songs to backing tracks by it.
  YT_LINK_HEADER: 'YTLink',

  // The link finder marks a pick "confident" when it's an official upload of the
  // right length — or a fan upload (e.g. a lyric video) of the right length with
  // at least this many views. Lower = fewer songs to review, more fan uploads.
  LINK_CONFIDENT_FAN_VIEWS: 1000000,

  // How often to refresh the song list from Google Sheets (milliseconds)
  SHEET_REFRESH_INTERVAL_MS: 5 * 60 * 1000, // 5 minutes


  // ── Song Matching ──────────────────────────────────────────────────────────

  // Confidence % at or above which a match goes straight to queue.
  // Below this threshold → sent to Pending for manual review.
  AUTO_ACCEPT_THRESHOLD: 80,

  // Fuse.js fuzzy match settings
  // threshold: 0 = exact match only, 1 = match anything (0.4 is a good balance)
  // distance: how far apart characters can be and still match
  MATCH_THRESHOLD: 0.4,
  MATCH_DISTANCE: 100,
  MATCH_MIN_CHARS: 2,

  // How much title vs artist name contributes to the match score (must sum to 1.0)
  MATCH_TITLE_WEIGHT:  0.8,
  MATCH_ARTIST_WEIGHT: 0.2,


  // ── Random Song Pick ───────────────────────────────────────────────────────

  // Weight given to songs that have never been requested (higher = more likely)
  RANDOM_NEVER_REQUESTED_WEIGHT: 365,

  // Maximum weight for songs based on days since last request
  RANDOM_MAX_DAYS_WEIGHT: 180,


  // ── Leihu Singsing ─────────────────────────────────────────────────────────

  // Lyrics recognition language Leihu uses for songs imported from each sheet tab
  // (zh, ja, en, ko, yue). Tabs not listed use Leihu's automatic detection —
  // e.g. 台語, which no recognition language fits. Needs Leihu 1.4.7+.
  LEIHU_TAB_LANGUAGES: { '國語': 'zh', '日語': 'ja' },

  // Overlay colours and fonts: shared/themes.css and 🎨 Look & overlays; the song list's height, see-through and
  // scroll speed: the OBS source's Custom CSS (docs/features/overlays.md).

};

// config.local.json: the streamer's own values over the defaults (T38: an update used to undo edits here)
const LOCAL_PATH = process.env.CONFIG_LOCAL_FILE || path.join(__dirname, '..', 'config.local.json');   // tests use a temp file

function withLocal(base, file = LOCAL_PATH) {
  let local;
  try { local = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`[config] ${path.basename(file)} could not be read (${err.message}): using the defaults`);
    return { ...base };
  }
  const out = { ...base };
  const kind = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  for (const [k, v] of Object.entries(local && typeof local === 'object' ? local : {})) {
    if (!(k in base)) { console.warn(`[config] ${path.basename(file)}: unknown setting "${k}" (ignored)`); continue; }
    if (kind(v) !== kind(base[k])) { console.warn(`[config] ${path.basename(file)}: "${k}" should be a ${kind(base[k])} (ignored)`); continue; }
    out[k] = v;
  }
  return out;
}

module.exports = withLocal(defaults);
module.exports.withLocal = withLocal;   // for tests
