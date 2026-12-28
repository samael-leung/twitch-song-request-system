// server/sponsor-roll.js — how the !tk / !endingtk sponsor roll plays (💬 Chat → ⚙ → 📺 Sponsor roll):
// each roll's music (looped, faded out at the end) and voice, the voice volume, the seconds a page shows, and which
// background pictures (clip-player/sponsor-bgs/) are used. Saved in sponsor-roll.json.
// Voices: five built in (made on first start by sponsor-voice.js), none, or a sound from the alert-media folder.
// Music: none or a sound from alert-media.

const fs = require('fs');
const path = require('path');

const ROLLS = ['tk', 'ending'];
const BUILT_IN_VOICES = ['ja', 'zh', 'en', 'thanks', 'bye'];   // sponsor-voice.js VOICES
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif']);
const PAGE = { min: 2, max: 30, def: 5 };    // seconds a page shows
const LAST = { min: 2, max: 60, def: 10 };   // the last page (time to read before it's gone)

const clampInt = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

// deps: { file, bgDir, voiceUrl(key) → url or '' (not made yet), soundFiles() → names in alert-media, log }
function createSponsorRoll(deps = {}) {
  const file = deps.file || process.env.SPONSOR_ROLL_FILE || path.join(__dirname, '..', 'sponsor-roll.json');   // tests use a temp file
  const bgDir = deps.bgDir || path.join(__dirname, '..', 'clip-player', 'sponsor-bgs');
  const log = deps.log || console;
  let soundFiles = deps.soundFiles || (() => []);
  let voiceUrl = deps.voiceUrl || (() => '');

  const okSound = (v) => typeof v === 'string' && v !== '' && soundFiles().includes(v);
  const okVoice = (v) => v === '' || (typeof v === 'string' && v.startsWith('@') && BUILT_IN_VOICES.includes(v.slice(1))) || okSound(v);

  function clean(c = {}) {
    const rolls = {};
    for (const r of ROLLS) {
      const x = (c.rolls && c.rolls[r]) || {};
      rolls[r] = {
        // a file that left the folder is kept: it plays again when it's back (the dashboard marks it missing)
        music: typeof x.music === 'string' ? x.music : '',
        musicVolume: clampInt(x.musicVolume, 0, 100, 40),
        voice: typeof x.voice === 'string' ? x.voice : '@ja',
      };
    }
    return {
      rolls,
      voiceVolume: clampInt(c.voiceVolume, 0, 100, 100),
      pageSeconds: clampInt(c.pageSeconds, PAGE.min, PAGE.max, PAGE.def),
      lastSeconds: clampInt(c.lastSeconds, LAST.min, LAST.max, LAST.def),
      bgsOff: Array.isArray(c.bgsOff) ? [...new Set(c.bgsOff.filter(f => typeof f === 'string'))] : [],
    };
  }

  let config = load();
  function load() {
    try { return clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (err) {
      if (err.code !== 'ENOENT') log.error('[sponsor-roll] sponsor-roll.json is not readable, using the defaults:', err.message);
      return clean();
    }
  }
  function save() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2));
    fs.renameSync(tmp, file);
  }

  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

  // From the dashboard, any part: { rolls: { tk: { music, musicVolume, voice } }, voiceVolume, pageSeconds, lastSeconds, bgsOff }
  function update(body = {}) {
    const next = JSON.parse(JSON.stringify(config));
    for (const r of ROLLS) {
      const x = body.rolls && body.rolls[r];
      if (!x) continue;
      if (x.music !== undefined) {
        if (x.music !== '' && !okSound(x.music)) throw bad(`${x.music} is not a sound in the alert-media folder`);
        next.rolls[r].music = x.music;
      }
      if (x.musicVolume !== undefined) next.rolls[r].musicVolume = x.musicVolume;
      if (x.voice !== undefined) {
        if (!okVoice(x.voice)) throw bad(`${x.voice} is not a voice`);
        next.rolls[r].voice = x.voice;
      }
    }
    for (const k of ['voiceVolume', 'pageSeconds', 'lastSeconds', 'bgsOff']) if (body[k] !== undefined) next[k] = body[k];
    config = clean(next);
    save();
    return status();
  }

  // The pictures in sponsor-bgs, and whether each is used
  function backgrounds() {
    let files = [];
    try { files = fs.readdirSync(bgDir).filter(f => IMAGE_EXTS.has(path.extname(f).toLowerCase())).sort(); } catch (_) {}
    return files.map(f => ({ file: f, url: `/clip-player/sponsor-bgs/${encodeURIComponent(f)}`, on: !config.bgsOff.includes(f) }));
  }

  // A random picture of the ones turned on ('' = none: a dark background)
  function pickBg() {
    const on = backgrounds().filter(b => b.on);
    if (!on.length) return '';
    const b = on[Math.floor(Math.random() * on.length)];
    log.log(`[sponsor-roll] Background: ${b.file} (pool: ${on.length})`);
    return b.url;   // relative: the clip player is served by this same server
  }

  const soundUrl = (f) => `/alert-media/${encodeURIComponent(f)}`;
  function voiceOf(v) {
    if (!v) return '';
    if (v.startsWith('@')) return voiceUrl(v.slice(1));
    return okSound(v) ? soundUrl(v) : '';
  }

  // What the clip player needs for one roll ('tk' | 'ending')
  function playback(roll) {
    const r = config.rolls[roll] || config.rolls.tk;
    return {
      music: okSound(r.music) ? soundUrl(r.music) : '',
      musicVolume: r.musicVolume / 100,
      voice: voiceOf(r.voice),
      voiceVolume: config.voiceVolume / 100,
      pageMs: config.pageSeconds * 1000,
      lastMs: config.lastSeconds * 1000,
    };
  }

  function status() {
    return {
      config, backgrounds: backgrounds(), soundFiles: soundFiles(),
      voices: BUILT_IN_VOICES.map(k => ({ key: k, ready: !!voiceUrl(k) })),
      limits: { page: PAGE, last: LAST },
    };
  }

  return {
    update, status, playback, pickBg, backgrounds,
    timing: () => ({ pageMs: config.pageSeconds * 1000, lastMs: config.lastSeconds * 1000 }),
    setDeps(d) { if (d.soundFiles) soundFiles = d.soundFiles; if (d.voiceUrl) voiceUrl = d.voiceUrl; },
  };
}

const main = createSponsorRoll();
module.exports = main;
module.exports.createSponsorRoll = createSponsorRoll;
module.exports.ROLLS = ROLLS;
module.exports.BUILT_IN_VOICES = BUILT_IN_VOICES;
