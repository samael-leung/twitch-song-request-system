// server/update.js — 🆕 updates from inside the app.
//
// Check: at start and every 6 hours, the integration branch on GitHub (one public request to this repo, nothing about the
// user sent). A newer one shows in the dashboard (🆕 bar) and the black window.
// Install (click-only, never by itself): the dashboard asks, this writes update-request.json and the server exits;
// start.ps1 / start_zh.ps1 see the file, run server/update.ps1 (download, back up, copy over) and start the app
// again. Started any other way (npm start, node --watch), there's no one to run update.ps1, and a git checkout
// updates with git: the dashboard then links the guide instead.
// After an update: the CHANGELOG's ⚠ Action needed items of every version since the one this copy ran before
// (update-state.json), a checklist in the dashboard until every item is ticked.

const fs = require('fs');
const path = require('path');

const REPO = 'samael-leung/twitch-song-request-system';
const BRANCH = 'macos-upstream';
const DEFAULT_API = `https://api.github.com/repos/${REPO}/commits/${BRANCH}`;
const EVERY_MS = 6 * 3600 * 1000;

// "2026.12-3", "v2026.11-1.1" → [2026, 12, 3, 0] / [2026, 11, 1, 1]; anything else → null
function parseVersion(v) {
  const m = /^v?(\d{4})\.(\d{2})-(\d+)(?:\.(\d+))?$/.exec(String(v || '').trim());
  return m ? [+m[1], +m[2], +m[3], +(m[4] || 0)] : null;
}

// Is version a newer than b? Not when either isn't a version.
function isNewer(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// CHANGELOG.md → [{ version, zh: { action: [], news: [] }, en: {…} }], newest first. Each item is one top-level
// bullet in Markdown (its wrapped lines joined); news keeps only the bold title a bullet starts with.
function parseChangelog(text) {
  const out = [];
  for (const block of String(text).split(/^## /m).slice(1)) {
    const version = (/^(\S+)/.exec(block) || [])[1];
    if (!parseVersion(version)) continue;
    const entry = { version, zh: { action: [], news: [] }, en: { action: [], news: [] } };
    let lang = null, part = null, item = null;
    for (const line of block.split(/\r?\n/)) {
      if (/^### /.test(line)) { lang = /English/.test(line) ? 'en' : /中文/.test(line) ? 'zh' : null; part = null; item = null; continue; }
      if (/^#### /.test(line)) {
        part = /⚠/.test(line) ? 'action' : /新功能|What's new/.test(line) ? 'news' : null;
        item = null; continue;
      }
      if (!lang || !part) continue;
      if (/^- /.test(line)) { item = { text: line.slice(2).trim() }; entry[lang][part].push(item); continue; }
      if (item && /^ {2}\S/.test(line) && !/^ {2}- /.test(line)) { item.text += (lang === 'en' ? ' ' : '') + line.trim(); continue; }
      item = null;   // a sub-bullet or a blank line ends the bullet
    }
    for (const lg of ['zh', 'en']) {
      entry[lg].action = entry[lg].action.map(i => i.text);
      entry[lg].news = entry[lg].news.map(i => (/^\*\*(.+?)\*\*/.exec(i.text) || [, ''])[1]).filter(Boolean);
    }
    out.push(entry);
  }
  return out;
}

// The versions after `from` up to and including `to`, oldest first
function between(entries, from, to) {
  return entries.filter(e => isNewer(e.version, from) && !isNewer(e.version, to)).reverse();
}

// GitHub's own addresses for this repo's zip, so a changed API answer can't send the download anywhere else
function trustedZip(url) {
  return typeof url === 'string' && (
    url.startsWith(`https://api.github.com/repos/${REPO}/zipball/`) ||
    url.startsWith(`https://github.com/${REPO}/archive/`) ||
    url.startsWith(`https://codeload.github.com/${REPO}/`));
}

// One updater for the app in `root`. api / fetch / launcher are for the tests.
function createUpdater({
  root = path.join(__dirname, '..'),
  version = require('../package.json').version,
  build = require('../package.json').macosDistribution.build,
  api = process.env.UPDATE_API_URL || DEFAULT_API,
  fetch: get = globalThis.fetch,
  launcher = process.env.SONGQUEUE_LAUNCHER || '',
  log = console,
} = {}) {
  const STATE = path.join(root, 'update-state.json');
  const REQUEST = path.join(root, 'update-request.json');
  let latest = null, checkedAt = 0, error = '', told = '', timer = null;

  const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return null; } };
  const writeState = s => fs.writeFileSync(STATE, JSON.stringify(s, null, 2));
  const changelog = () => { try { return parseChangelog(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')); } catch { return []; } };

  async function check() {
    try {
      const res = await get(api, {
        headers: { 'User-Agent': 'song-queue-updater', Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      let j = await res.json();
      let remoteBuild = 0;
      if (api === DEFAULT_API) {
        // Resolve the branch once, then read/package the same commit. Upstream's release
        // archive would remove the macOS platform adapters on the next update.
        const sha = String(j.sha || '');
        if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('invalid integration commit');
        const pkgResponse = await get(`https://raw.githubusercontent.com/${REPO}/${sha}/package.json`, {
          headers: { 'User-Agent': 'song-queue-updater' }, signal: AbortSignal.timeout(15000),
        });
        if (!pkgResponse.ok) throw new Error(`GitHub answered ${pkgResponse.status}`);
        const pkg = await pkgResponse.json();
        if (pkg.name !== 'vtuber-song-queue' || pkg.macosDistribution?.repository !== REPO || pkg.macosDistribution?.branch !== BRANCH || !Number.isInteger(pkg.macosDistribution.build) || pkg.macosDistribution.build < 1)
          throw new Error('not the macOS upstream branch');
        remoteBuild = pkg.macosDistribution.build;
        j = { tag_name: pkg.version, zipball_url: `https://github.com/${REPO}/archive/${sha}.zip`,
          html_url: `https://github.com/${REPO}/tree/${BRANCH}` };
      }
      const v = String(j.tag_name || '').replace(/^v/, '');
      if (!parseVersion(v)) throw new Error(`not a version: ${j.tag_name}`);
      if (!trustedZip(j.zipball_url)) throw new Error(`unexpected download address: ${j.zipball_url}`);
      latest = (isNewer(v, version) || (v === version && remoteBuild > build)) ? { version: v, ...(remoteBuild ? { build: remoteBuild } : {}), zip: j.zipball_url, url: j.html_url || `https://github.com/${REPO}/tree/${BRANCH}` } : null;
      error = '';
      if (latest && told !== v) {
        told = v;
        log.log(`[update] 🆕 ${v} is out (this is ${version}) — 控制台按「立即更新」/ click "Update now" in the dashboard`);
      }
    } catch (err) {
      latest = null;
      error = err.message;
      log.error(`[update] Could not check for a new version: ${err.message}`);
    }
    checkedAt = Date.now();
    return status();
  }

  // After an update (or the first start of a copy that ran before this updater): which versions' ⚠ items to show.
  // A new install (no .env yet) has nothing to do.
  function onStart() {
    try { fs.unlinkSync(REQUEST); } catch {}   // left by an update that didn't run
    const state = readState();
    let from = null;
    if (state && state.seen) from = isNewer(version, state.seen) ? state.seen : null;
    else if (fs.existsSync(path.join(root, '.env'))) {
      const older = changelog().find(e => isNewer(version, e.version));
      from = older ? older.version : null;
    }
    const next = { seen: version, notice: (state && state.notice) || null };
    if (from) next.notice = { from: next.notice ? next.notice.from : from, to: version, ticked: [] };
    if (next.notice && !next.notice.from) next.notice = null;
    writeState(next);
  }

  function noticeOf(n) {
    const versions = between(changelog(), n.from, n.to).map(e => ({ version: e.version, zh: e.zh, en: e.en }));
    return { from: n.from, to: n.to, ticked: n.ticked || [], versions };
  }
  function notice() {
    const n = (readState() || {}).notice;
    return n ? noticeOf(n) : null;
  }

  // Tick or untick one ⚠ item ("<version>#<index>"). Every item ticked clears the notice; with no items,
  // tick() alone does (知道了).
  function tick(key, on) {
    const state = readState();
    if (!state || !state.notice) return null;
    const set = new Set(state.notice.ticked || []);
    if (key) on ? set.add(key) : set.delete(key);
    state.notice.ticked = [...set];
    const keys = noticeOf(state.notice).versions.flatMap(v => v.zh.action.map((_, i) => `${v.version}#${i}`));
    if (keys.every(k => set.has(k))) state.notice = null;
    writeState(state);
    return state.notice ? noticeOf(state.notice) : null;
  }

  function status() {
    return {
      current: version, currentBuild: build, latest, checkedAt, error,
      // A git checkout (a developer's copy) updates with git, never by copying over its work
      canInstall: launcher === 'macos' && process.platform === 'darwin' && !fs.existsSync(path.join(root, '.git')),
    };
  }

  // The dashboard's 立即更新: leave the request for the start script; the caller then exits
  function requestInstall() {
    if (!latest) return { ok: false, code: 'noUpdate' };
    if (!status().canInstall) return { ok: false, code: 'notLauncher' };
    fs.writeFileSync(REQUEST, JSON.stringify({ version: latest.version, build: latest.build, zip: latest.zip, from: version, at: new Date().toISOString() }, null, 2));
    log.log(`[update] Updating ${version} → ${latest.version}: the server stops, the start window downloads and copies it`);
    return { ok: true, version: latest.version };
  }

  function start() {
    setTimeout(check, 5000).unref?.();
    timer = setInterval(check, EVERY_MS);
    timer.unref?.();
  }

  return { check, onStart, notice, tick, status, requestInstall, start };
}

module.exports = { createUpdater, parseVersion, isNewer, parseChangelog, between, trustedZip, REPO, BRANCH, DEFAULT_API };
