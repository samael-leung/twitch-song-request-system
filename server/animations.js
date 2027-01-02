// server/animations.js
// 🎞️ Animations (the 🔔 Alerts tab, overlay/animation.html): state machines. A machine shows one state at a
// time — a picture / GIF / video from the alert-media folder (or nothing), a sound, words — and moves on along
// its rows: a channel-point reward, a follow / sub / gift / cheer / raid (from an amount up), or "after N seconds"
// (0 = when its sound / video ends). Each machine has its own overlay.
// Alerts and reward effects are two built-in machines (an empty state → an event or a reward → a state that shows
// for a while → empty again), made from alerts.json and reward-effects.json the first time; those files are only
// read, never changed. Everything is kept in animations.json.
//
// What happens to a redemption or an event:
// - the state showing has a row for it: the machine moves. A redemption is done when the state it led to ends
//   (at once if that state stays);
// - no row, and the state showing moves on by itself: it waits its turn. No row in a state that stays: refunded (an
//   event is dropped);
// - paused (here or by a mode), or no overlay of the machine open: it waits; an event that waited 2 minutes is
//   dropped. Turned off: refunded.
// A reward in several machines is done if any of them played it, refunded only if none did. A reward with a main
// use too (🎤 / 🎲 / 👕 / 🎭, reward-uses.js) is left to it: the machines only play.
// A reward no machine can use from where it is now (counting where a timed state settles) is paused on Twitch, and
// turned on again when one can — only rewards the app created and used by animations alone, and only ones it paused
// itself (data.pausedRewards): one paused by hand stays paused. A redemption that slips in while Twitch catches up
// waits or is refunded as above. Only rewards the app
// manages can be marked done or refunded (redemptions.js). After a restart every machine starts at its start state;
// waiting redemptions stay in Twitch's own queue.
// A state can press a VTube Studio hotkey (vtube-studio.js) and put it back after vtsBack seconds. One with only a
// hotkey (nothing to see or hear) is refunded while VTube Studio isn't connected.
// The picture '@reward' is the icon of the reward that led there (/api/animations/icon/:id). The sound '@chime' is
// the overlay's own chime; '@default' is the default sound (one setting for every state that uses it).

const fs = require('fs');
const path = require('path');
const { UserError } = require('./messages');

const FILE = process.env.ANIMATIONS_FILE || path.join(__dirname, '..', 'animations.json');                // tests use temp files
const OLD_ALERTS = process.env.ALERTS_FILE || path.join(__dirname, '..', 'alerts.json');
const OLD_EFFECTS = process.env.REWARD_EFFECTS_FILE || path.join(__dirname, '..', 'reward-effects.json');
const MEDIA_DIR = process.env.ALERT_MEDIA_DIR || path.join(__dirname, '..', 'alert-media');
const MEDIA = /\.(png|gif|jpe?g|webp|apng|mp4|webm|mp3|wav|ogg|m4a)$/i;
const SOUND = /\.(mp3|wav|ogg|m4a)$/i;

const CHIME = '@chime';
const DEFAULT = '@default';
const REWARD_ICON = '@reward';
const KINDS = ['follow', 'sub', 'gift', 'cheer', 'raid'];
const AMOUNT = { sub: 'months', gift: 'count', cheer: 'bits', raid: 'viewers' };   // what "from N up" goes by
const SUB_NOTICES = ['sub', 'resub', 'gift_paid_upgrade', 'prime_paid_upgrade', 'pay_it_forward'];
const PLACES = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right', 'random'];
const WORDS = ['none', 'name', 'alert', 'alertBig'];
const LOOKS = ['scene', 'card'];       // card: a card in the overlay theme (🔔 Alerts' own); frame: false = no outline / background
const TRANSITIONS = ['pop', 'fade', 'slide', 'none'];   // how states come and go (none: an instant swap)
const STATES = ['on', 'paused', 'off'];

const ALERTS_ID = 'alerts';
const EFFECTS_ID = 'effects';
const QUEUE_MAX = 20;
const RECENT_MAX = 20;
const MACHINES_MAX = 30;
const STATES_MAX = 60;
const ROWS_MAX = 40;
const SOUNDS_MAX = 10;
const EVENT_WAIT_MS = 120000;    // an event that waited this long is dropped
const SHOW_SECONDS = 5;          // "when its sound ends" with nothing to hear and no overlay
const FALLBACK_SECONDS = 70;     // the overlay never said it ended

// ── Reading and saving ──────────────────────────────────────────────────────

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

// The built-in 🔔 Alerts machine from alerts.json (alerts.js's settings): one state per kind (and its big version)
function alertsMachine(saved) {
  saved = saved || {};
  const DEF = { follow: [true, 5, 0, 0], sub: [true, 7, 0, 12], gift: [true, 7, 0, 10], cheer: [true, 7, 1, 1000], raid: [true, 8, 1, 50] };
  const kinds = saved.kinds || {};
  const oldChime = saved.defaultSound === undefined;   // saved before there was a default sound: the chime was it
  const states = [{ ...STATE, id: 'idle', name: '', after: null, rows: [] }];
  const idle = states[0];
  for (const k of KINDS) {
    const [on, seconds, min, bigAt] = DEF[k];
    const c = { on, seconds, min, image: '', sound: DEFAULT, volume: 80, bigAt, bigSeconds: 10, bigImage: '', bigSound: '', ...kinds[k] };
    if (oldChime && c.sound === CHIME) c.sound = DEFAULT;
    const sounds = s => (s ? [s] : []);
    states.push({ ...STATE, id: k, name: '', picture: c.image || '', sounds: sounds(c.sound), words: 'alert', volume: c.volume, after: { seconds: c.seconds, to: 'idle' } });
    const hasBig = !!AMOUNT[k] && c.bigAt > 0;
    if (hasBig) {
      states.push({ ...STATE, id: k + '-big', name: '', picture: c.bigImage || c.image || '', sounds: sounds(c.bigSound || c.sound),
        words: 'alertBig', volume: c.volume, after: { seconds: c.bigSeconds, to: 'idle' } });
      idle.rows.push({ on: !!c.on, event: k, min: Math.max(c.bigAt, c.min || 0), to: k + '-big' });
    }
    idle.rows.push({ on: !!c.on, event: k, min: AMOUNT[k] ? c.min || 0 : 0, to: k });
  }
  return { ...MACHINE, id: ALERTS_ID, builtIn: 'alerts', name: '', look: 'card', modePause: false, volume: 100, start: 'idle', states };
}

// The built-in 🎟️ Reward effects machine from reward-effects.json: one state per reward. "Play together" is gone:
// one after the other.
function effectsMachine(saved) {
  saved = saved || {};
  const idle = { ...STATE, id: 'idle', name: '', after: null, rows: [] };
  const states = [idle];
  for (const e of Array.isArray(saved.effects) ? saved.effects : []) {
    if (!e || !/^[\w-]{1,100}$/.test(String(e.rewardId || ''))) continue;
    const id = 'fx-' + e.rewardId;
    states.push({ ...STATE, id, name: String(e.title || '').slice(0, 60) || e.rewardId, picture: e.image || '',
      sounds: Array.isArray(e.sounds) ? e.sounds : [], words: e.showName ? 'name' : 'none',
      place: e.place || 'center', size: e.size || 25, volume: e.volume ?? 80,
      vts: e.vts || '', vtsName: e.vtsName || '', vtsBack: e.vts ? e.vtsBack || 0 : 0,
      after: { seconds: e.seconds || 0, to: 'idle' } });
    idle.rows.push({ on: e.on === undefined ? true : !!e.on, reward: e.rewardId, title: String(e.title || '').slice(0, 60), to: id });
  }
  return { ...MACHINE, id: EFFECTS_ID, builtIn: 'effects', name: '', look: 'scene',
    state: STATES.includes(saved.state) ? saved.state : 'on',   // "skip the new one" is gone too: new ones wait
    modePause: true, volume: saved.volume ?? 80, start: 'idle', states };
}

const MACHINE = { id: '', builtIn: '', name: '', look: 'scene', frame: true, transition: 'pop', state: 'on', modePause: true, volume: 80, start: '', states: [] };
const STATE = { id: '', name: '', picture: '', sounds: [], words: 'none', place: 'center', size: 25, volume: 80, vts: '', vtsName: '', vtsBack: 0, after: null, rows: [] };

function load() {
  const saved = readJson(FILE);
  if (saved && Array.isArray(saved.machines)) {
    const out = { defaultSound: typeof saved.defaultSound === 'string' ? saved.defaultSound : CHIME, machines: [],
      pausedRewards: Array.isArray(saved.pausedRewards) ? saved.pausedRewards.filter(x => REWARD_ID.test(String(x))) : [] };
    for (const m of saved.machines) {
      try { out.machines.push(checkMachine(m, null, { loading: true })); } catch (err) { console.error(`[animations] Left out "${m && m.name}":`, err.message); }
    }
    ensureBuiltIns(out);
    return { data: out, moved: false };
  }
  // The first time: from the alerts' and reward effects' own files (read only)
  const alerts = readJson(OLD_ALERTS);
  const effects = readJson(OLD_EFFECTS);
  const data = {
    defaultSound: alerts && typeof alerts.defaultSound === 'string' ? alerts.defaultSound : CHIME,
    machines: [alertsMachine(alerts), effectsMachine(effects)],
    pausedRewards: [],
  };
  return { data, moved: !!(alerts || effects) };
}

function ensureBuiltIns(d) {
  if (!d.machines.some(m => m.builtIn === 'alerts')) d.machines.unshift(alertsMachine(null));
  if (!d.machines.some(m => m.builtIn === 'effects')) d.machines.splice(1, 0, effectsMachine(null));
}

function save() {
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 1)); } catch (err) { console.error('[animations] Could not save animations.json:', err.message); }
}

// Picture / GIF / video / sound files in the alert-media folder
function files() {
  try { return fs.readdirSync(MEDIA_DIR).filter(f => MEDIA.test(f) && !f.startsWith('.')).sort(); } catch { return []; }
}

// ── Checking settings ───────────────────────────────────────────────────────

const bad = (message) => new UserError('animBadSetting', {}, message);
const ID = /^[\w-]{1,40}$/;
const REWARD_ID = /^[\w-]{1,100}$/;

function num(v, [min, max], what, whole = true) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${what} must be from ${min} to ${max}`);
  return whole ? Math.round(n) : Math.round(n * 10) / 10;
}

// One machine, whole. have = the files in alert-media (null: not checked, e.g. while loading)
function checkMachine(m, have, { loading = false } = {}) {
  if (!m || typeof m !== 'object') throw bad('a machine must be an object');
  const out = { ...MACHINE };
  if (!ID.test(String(m.id || ''))) throw bad('id is missing');
  out.id = String(m.id);
  out.builtIn = ['alerts', 'effects'].includes(m.builtIn) ? m.builtIn : '';
  out.name = String(m.name || '').trim().slice(0, 40);
  if (!out.name && !out.builtIn) throw bad('a machine needs a name');   // a built-in one without: the dashboard's own words
  if (m.look !== undefined) { if (!LOOKS.includes(m.look)) throw bad(`look must be one of ${LOOKS.join(', ')}`); out.look = m.look; }
  if (out.builtIn) out.look = out.builtIn === 'alerts' ? 'card' : 'scene';   // the built-in two keep theirs
  if (m.frame !== undefined) out.frame = !!m.frame;
  if (m.transition !== undefined) { if (!TRANSITIONS.includes(m.transition)) throw bad(`transition must be one of ${TRANSITIONS.join(', ')}`); out.transition = m.transition; }
  if (m.state !== undefined) { if (!STATES.includes(m.state)) throw bad(`state must be one of ${STATES.join(', ')}`); out.state = m.state; }
  if (m.modePause !== undefined) out.modePause = !!m.modePause;
  if (m.volume !== undefined) out.volume = num(m.volume, [0, 100], 'volume');
  if (!Array.isArray(m.states) || !m.states.length || m.states.length > STATES_MAX) throw bad(`a machine has 1 to ${STATES_MAX} states`);
  const ids = m.states.map(s => s && String(s.id));
  if (new Set(ids).size !== ids.length) throw bad('two states have the same id');
  const known = new Set(ids);
  out.states = m.states.map(s => checkState(s, known, have, loading));
  out.start = known.has(String(m.start)) ? String(m.start) : out.states[0].id;
  return out;
}

function checkFile(f, have, sound) {
  if (have && !have.includes(f)) throw bad(`${f} is not in the alert-media folder`);
  if (SOUND.test(f) !== sound) throw bad(`${f} is not a ${sound ? 'sound' : 'picture or video'}`);
}

function checkState(s, known, have, loading) {
  if (!s || typeof s !== 'object') throw bad('a state must be an object');
  const out = { ...STATE };
  if (!ID.test(String(s.id || ''))) throw bad('a state id is missing');
  out.id = String(s.id);
  out.name = String(s.name || '').trim().slice(0, 40);   // none: the dashboard names it (built-in states, the empty one)
  if (s.picture === REWARD_ICON) out.picture = REWARD_ICON;
  else if (s.picture) { if (!loading) checkFile(String(s.picture), have, false); out.picture = String(s.picture); }
  const sounds = s.sounds === undefined ? [] : s.sounds;
  if (!Array.isArray(sounds) || sounds.length > SOUNDS_MAX) throw bad(`sounds must be a list of up to ${SOUNDS_MAX}`);
  for (const f of sounds) if (f !== CHIME && f !== DEFAULT && !loading) checkFile(String(f), have, true);
  out.sounds = [...new Set(sounds.map(String))];
  if (s.words !== undefined) { if (!WORDS.includes(s.words)) throw bad(`words must be one of ${WORDS.join(', ')}`); out.words = s.words; }
  if (s.place !== undefined) { if (!PLACES.includes(s.place)) throw bad(`place must be one of ${PLACES.join(', ')}`); out.place = s.place; }
  if (s.size !== undefined) out.size = num(s.size, [5, 100], 'size');
  if (s.volume !== undefined) out.volume = num(s.volume, [0, 100], 'volume');
  if (s.vts) {
    if (!/^[\w.\- ]{1,64}$/.test(String(s.vts))) throw bad('vts must be a VTube Studio hotkey ID');
    out.vts = String(s.vts);
    out.vtsName = String(s.vtsName || '').slice(0, 64);
    out.vtsBack = s.vtsBack === undefined ? 0 : num(s.vtsBack, [0, 600], 'vtsBack');
  }
  if (s.after) {
    if (!known.has(String(s.after.to))) throw bad(`"${out.name || out.id}" moves on to a state that isn't there`);
    out.after = { seconds: num(s.after.seconds || 0, [0, 600], 'seconds', false), to: String(s.after.to) };
  }
  const rows = s.rows === undefined ? [] : s.rows;
  if (!Array.isArray(rows) || rows.length > ROWS_MAX) throw bad(`a state has up to ${ROWS_MAX} rows`);
  out.rows = rows.map(r => {
    if (!r || typeof r !== 'object') throw bad('a row must be an object');
    if (!known.has(String(r.to))) throw bad(`a row in "${out.name || out.id}" goes to a state that isn't there`);
    const row = { on: r.on === undefined ? true : !!r.on, to: String(r.to) };
    if (r.reward !== undefined) {
      if (!REWARD_ID.test(String(r.reward))) throw bad('a row needs a reward');
      row.reward = String(r.reward);
      row.title = String(r.title || '').slice(0, 60);
    } else if (r.event !== undefined) {
      if (!KINDS.includes(r.event)) throw bad(`event must be one of ${KINDS.join(', ')}`);
      row.event = r.event;
      row.min = AMOUNT[r.event] ? num(r.min || 0, [0, 1e6], 'min') : 0;
    } else throw bad('a row needs a reward or an event');
    return row;
  });
  return out;
}

// ── State ───────────────────────────────────────────────────────────────────

let { data, moved } = load();
let send = () => {};
let toDashboards = () => {};
let settle = (redemption, action) => require('./redemptions').settle(redemption, action);
let hasMainUse = (rewardId) => !!require('./reward-uses').useOf(rewardId);
let vts = require('./vtube-studio');
let modePaused = false;
let followed = new Set();   // a follow moves a machine once per run (unfollow + follow again doesn't)
let nextId = 1;
const live = new Map();     // machine id → { current, run, queue, overlays, recent }

const newId = (p) => `${p}${Date.now().toString(36)}${nextId++}`;
const byId = (id) => data.machines.find(m => m.id === id);
const stateOf = (m, id) => m.states.find(s => s.id === id);
const hotkeyOnly = (s) => !!s.vts && !s.sounds.length && !s.picture && s.words === 'none';

function liveOf(m) {
  if (!live.has(m.id)) live.set(m.id, { current: m.start, run: null, queue: [], overlays: 0, recent: [], last: null });
  const l = live.get(m.id);
  if (!stateOf(m, l.current)) l.current = m.start;
  return l;
}

// { send (to the overlays of a machine and the dashboards: index.js filters), toDashboards, settle?, hasMainUse?, vts? }
function init(opts) {
  if (opts.send) send = opts.send;
  if (opts.toDashboards) toDashboards = opts.toDashboards;
  if (opts.settle) settle = opts.settle;
  if (opts.hasMainUse) hasMainUse = opts.hasMainUse;
  if (opts.vts) vts = opts.vts;
  if (opts.setPaused) setPaused = opts.setPaused;
  if (opts.appRewards) appRewards = opts.appRewards;
  if (opts.preserveLegacy && !fs.existsSync(FILE)) {
    for (const m of data.machines) if (m.builtIn) m.state = "off";
    moved = true;
  }
  if (moved) {
    moved = false;
    save();
    console.log(opts.preserveLegacy ? '[animations] New animation templates are off; existing alerts and reward effects keep their original settings and overlays' : '[animations] Alerts and reward effects are machines now (animations.json); alerts.json and reward-effects.json are left as they were');
  }
  rewardsLater();   // every machine starts at its start state: which rewards it can use now
}

const heldBy = (m) => (m.state === 'paused' ? 'paused' : m.modePause && modePaused ? 'mode' : liveOf(m).overlays === 0 ? 'overlay' : '');

// ── Redemptions: done when every machine that knows the reward is through with it ──

function report(claim, outcome, why, m) {
  if (!claim) return;
  claim.left--;
  if (outcome === 'done') claim.done = true;
  if (outcome === 'refund') console.log(`[animations] ${m ? nameOf(m) + ': ' : ''}not played (${why}): ${claim.redemption.reward || claim.redemption.rewardId} for ${claim.redemption.name}`);
  if (claim.left > 0) return;
  if (hasMainUse(claim.redemption.rewardId)) return;   // its main use decides
  settle(claim.redemption, claim.done ? 'done' : 'refund');
}

// The item is not going to play in this machine
function drop(m, item, why) {
  if (item.claim) report(item.claim, 'refund', why, m);
}

// ── Moving ─────────────────────────────────────────────────────────────────

function matches(row, item) {
  if (!row.on) return false;
  if (item.rewardId) return row.reward === item.rewardId;
  if (!row.event || row.event !== item.event.kind) return false;
  const amount = AMOUNT[row.event] ? Number(item.event[AMOUNT[row.event]]) || 0 : 0;
  return amount >= row.min;
}

const rowFor = (state, item) => state.rows.find(r => matches(r, item));

// Does any row of this machine use this reward / event (turned-on rows only)?
function knows(m, item) {
  return m.states.some(s => s.rows.some(r => r.on && (item.rewardId ? r.reward === item.rewardId : r.event === item.event.kind)));
}

// What the overlay shows for a state: the picture, one of the sounds, the words' details
function payload(m, l, state, item, extra = {}) {
  const ev = item ? item.event : {};
  const sounds = state.sounds.map(s => (s === DEFAULT ? data.defaultSound : s)).filter(Boolean);
  return {
    type: 'anim-state', machine: m.id, look: m.look, frame: m.frame, transition: m.transition, run: l.run ? l.run.id : '',
    state: {
      id: state.id, name: state.name,
      picture: state.picture === REWARD_ICON ? '' : state.picture,
      icon: state.picture === REWARD_ICON && item && item.rewardId ? `/api/animations/icon/${encodeURIComponent(item.rewardId)}` : '',
      sound: sounds.length ? sounds[Math.floor(Math.random() * sounds.length)] : '',
      words: state.words, place: state.place, size: state.size,
      seconds: state.after ? state.after.seconds : 0, timed: !!state.after,
      volume: Math.round(state.volume * m.volume / 100),
    },
    event: { ...ev, reward: item && item.reward || '' },
    test: !!(item && item.test), ...extra,
  };
}

// The machine shows `stateId` now, because of `item` (null: no one; carried: the one before's, for its words)
function enter(m, stateId, item) {
  const l = liveOf(m);
  const state = stateOf(m, stateId) || stateOf(m, m.start);
  if (l.run) { clearTimeout(l.run.timer); finishClaims(m, l.run); }
  l.current = state.id;
  l.run = { id: newId('r'), item, claims: item && item.claim ? [item.claim] : [], timer: null, state: state.id };
  if (state.vts) {
    vts.fire(state.vts, state.vtsBack, state.vtsName).catch(err => console.warn(`[animations] VTube Studio hotkey "${state.vtsName || state.vts}" did not play:`, err.message));
  }
  const p = payload(m, l, state, item);
  l.last = p;
  if (!hotkeyOnly(state)) send(p);
  rewardsLater();
  if (!state.after) finishClaims(m, l.run);                  // a state that stays: done now
  else {
    const run = l.run;
    let ms;
    if (state.after.seconds > 0) ms = state.after.seconds * 1000;
    else if (hotkeyOnly(state)) ms = 0;                        // nothing to wait for
    else if (l.overlays === 0) ms = SHOW_SECONDS * 1000;
    else ms = FALLBACK_SECONDS * 1000;                         // the overlay says when its sound ended
    // The machine as saved by then (byId): a save (⏸ Pause, new times) replaces the object, and the old one
    // would play on as if nothing changed (T06)
    run.timer = setTimeout(() => { const now = byId(m.id); if (now) leave(now, run.id); }, ms);
  }
}

function finishClaims(m, run) {
  for (const c of run.claims) report(c, 'done', '', m);
  run.claims = [];
}

// The state showing is over (its time, or the overlay said its sound ended): on to the next
function leave(m, runId) {
  const l = liveOf(m);
  if (!l.run || l.run.id !== runId) return;
  const state = stateOf(m, l.current);
  if (!state || !state.after) return;
  const item = l.run.item ? { ...l.run.item, claim: null, carried: true } : null;
  enter(m, state.after.to, item);
  pump(m);
  changed();
}

// Waiting ones whose turn it is
function pump(m) {
  const l = liveOf(m);
  while (l.queue.length && !heldBy(m)) {
    const item = l.queue[0];
    if (!item.claim && Date.now() - item.at > EVENT_WAIT_MS) { l.queue.shift(); continue; }
    const state = stateOf(m, l.current);
    const row = rowFor(state, item);
    if (row) { l.queue.shift(); move(m, row, item); continue; }
    if (state.after) break;                      // it moves on by itself: wait
    l.queue.shift();
    drop(m, item, 'no way from ' + stateName(state));
  }
}

function move(m, row, item) {
  const target = stateOf(m, row.to);
  if (hotkeyOnly(target) && !vts.connected()) { drop(m, item, 'VTube Studio is not connected'); return; }
  const l = liveOf(m);
  l.recent = [{ id: newId('h'), at: Date.now(), state: target.id, item: { ...item, claim: null } }, ...l.recent].slice(0, RECENT_MAX);
  console.log(`[animations] ${nameOf(m)}: ${item.test ? 'test ' : ''}${label(item)}${item.event.name ? ' (' + item.event.name + ')' : ''} → ${stateName(target)}`);
  enter(m, target.id, item);
}

const nameOf = (m) => m.name || (m.builtIn === 'alerts' ? 'Alerts' : 'Reward effects');
const stateName = (s) => s.name || s.id;
const label = (item) => (item.rewardId ? `🎟️ ${item.reward || item.rewardId}` : item.event.kind);

// A redemption or an event reaches one machine
function trigger(m, item) {
  const l = liveOf(m);
  if (m.state === 'off') { drop(m, item, 'turned off'); return; }
  const full = () => l.queue.length >= QUEUE_MAX;
  if (heldBy(m)) { if (full()) drop(m, item, 'the queue is full'); else l.queue.push(item); return; }
  const state = stateOf(m, l.current);
  const busy = !!state.after || l.queue.length > 0;
  const row = l.queue.length ? null : rowFor(state, item);
  if (row) { move(m, row, item); pump(m); return; }
  if (!busy) { drop(m, item, 'no way from ' + stateName(state)); return; }
  if (full()) { drop(m, item, 'the queue is full'); return; }
  l.queue.push(item);
}

// ── From the chat log ───────────────────────────────────────────────────────

// The event for a chat-log record (follows, subs, gifts, cheers, raids), or null
function eventFor(rec) {
  if (!rec) return null;
  if (rec.kind === 'follow') {
    const who = rec.user.id || rec.user.login;
    if (followed.has(who)) return null;
    followed.add(who);
    return { kind: 'follow' };
  }
  if (rec.kind === 'chat' && rec.bits) return { kind: 'cheer', bits: rec.bits };
  if (rec.kind !== 'notice') return null;
  if (SUB_NOTICES.includes(rec.notice)) return { kind: 'sub', notice: rec.notice, months: rec.months || 0, tier: rec.tier || '' };
  if (rec.notice === 'sub_gift' && !rec.communityGift) return { kind: 'gift', count: 1, tier: rec.tier || '', recipient: rec.recipient ? rec.recipient.name : '' };
  if (rec.notice === 'community_sub_gift') return { kind: 'gift', count: rec.count || 1, tier: rec.tier || '' };
  if (rec.notice === 'raid') return { kind: 'raid', viewers: rec.viewers || 0, avatar: rec.avatar || '' };
  return null;
}

// Who and what they said, for the words (cheers without their cheermotes)
function who(rec) {
  const chat = rec.kind === 'chat';
  const parts = chat ? (rec.parts || []).filter(p => p.t !== 'cheer') : rec.parts || null;
  return {
    name: rec.anonymous ? '' : rec.user ? rec.user.name : '', anonymous: !!rec.anonymous,
    text: chat ? (parts || []).map(p => p.text).join('').trim() : rec.text || '', parts,
  };
}

// Every new chat-log record: a redemption or an event moves the machines that use it
function fromRecord(rec, { legacyReward = false } = {}) {
  if (!rec) return 0;
  let base;
  if (rec.kind === 'redeem') {
    base = { rewardId: rec.rewardId, reward: rec.reward || '', event: { kind: 'redeem', ...who(rec) },
      redemption: { id: rec.id, rewardId: rec.rewardId, reward: rec.reward || '', name: rec.user ? rec.user.name : '', text: rec.text || '' } };
  } else {
    const ev = eventFor(rec);
    if (!ev) return 0;
    base = { event: { ...ev, ...who(rec) } };
  }
  const machines = data.machines.filter(m => knows(m, base) && !(legacyReward && m.builtIn === 'effects'));
  if (!machines.length) return 0;
  const claim = base.redemption ? { redemption: base.redemption, left: machines.length, done: false } : null;
  for (const m of machines) trigger(m, { ...base, id: newId('i'), at: Date.now(), claim });
  changed();
  return machines.length;
}

// ── The dashboard ───────────────────────────────────────────────────────────

function liveView(m) {
  const l = liveOf(m);
  return {
    current: l.current, overlays: l.overlays, held: heldBy(m),
    queue: l.queue.map(q => ({ id: q.id, label: label(q), name: q.event.name || '' })),
    recent: l.recent.map(r => ({ id: r.id, at: r.at, state: r.state, label: label(r.item), kind: r.item.event.kind,
      name: r.item.event.name || '', anonymous: !!r.item.event.anonymous, amount: amountOf(r.item), test: !!r.item.test })),
  };
}

const amountOf = (item) => (AMOUNT[item.event.kind] ? Number(item.event[AMOUNT[item.event.kind]]) || 0 : 0);

function status() {
  const have = files();
  return {
    defaultSound: data.defaultSound, folder: MEDIA_DIR, modePaused,
    sounds: have.filter(f => SOUND.test(f)), pictures: have.filter(f => !SOUND.test(f)),
    machines: data.machines.map(m => ({ ...m, live: liveView(m) })),
    pausedRewards: data.pausedRewards,   // paused on Twitch by the app: no animation can use them now
    canPause: setPaused ? [...canPause] : null,   // app-made rewards (null: not known)
  };
}

function changed() {
  toDashboards({ type: 'animations', status: status() });
  rewardsLater();
}

// ── Rewards no machine can use now: paused on Twitch ─────────────────────────

let setPaused = null;                  // (rewardId, paused) → Promise; null: not wired (tests, test pages): Twitch untouched
let appRewards = async () => new Map(); // the rewards the app made, fresh: id → { paused }
let rewardTimer = null;
let rewardQueue = Promise.resolve();
let canPause = new Set();               // app-made rewards (from the last look): the dashboard warns about the rest
const REWARD_SYNC_MS = 300;             // changes close together go to Twitch once

// Where a machine settles: the state showing, or where a timed one's ⏱ leads (a few steps at most)
function settlesIn(m) {
  let s = stateOf(m, liveOf(m).current);
  for (let i = 0; s && s.after && i < 10; i++) s = stateOf(m, s.after.to);
  return s;
}

// Every reward in a machine → whether a machine (not off) can use it now or once its timed state is over
function rewardsWanted() {
  const out = new Map();
  for (const m of data.machines) for (const s of m.states) for (const r of s.rows) if (r.reward && !out.has(r.reward)) out.set(r.reward, false);
  for (const m of data.machines) {
    if (m.state === 'off') continue;
    for (const s of [stateOf(m, liveOf(m).current), settlesIn(m)]) {
      if (s) for (const r of s.rows) if (r.on && r.reward) out.set(r.reward, true);
    }
  }
  return out;
}

function rewardsLater() {
  if (!setPaused) return;
  clearTimeout(rewardTimer);
  rewardTimer = setTimeout(() => { rewardQueue = rewardQueue.then(syncRewards); }, REWARD_SYNC_MS);
  if (rewardTimer.unref) rewardTimer.unref();
}

async function syncRewards() {
  const want = rewardsWanted();
  const mine = new Set(data.pausedRewards);
  const ours = (id) => !hasMainUse(id);   // a 🎤 / 🎲 / 👕 / 🎭 / 🎁 reward is its own feature's
  const toPause = [...want].filter(([id, ok]) => !ok && ours(id) && !mine.has(id)).map(([id]) => id);
  // back on: usable again, or no longer in any machine, or another feature's now
  const toResume = [...mine].filter(id => want.get(id) || !want.has(id) || !ours(id));
  if (!toPause.length && !toResume.length) return;
  let twitch;
  try { twitch = await appRewards(); } catch (err) { console.warn('[animations] Could not check the rewards on Twitch:', err.message); return; }
  canPause = new Set(twitch.keys());
  let edited = false;
  for (const id of toPause) {
    const r = twitch.get(id);
    if (!r || r.paused) continue;   // not the app's to change, or paused by hand: left as it is
    try { await setPaused(id, true); mine.add(id); edited = true; console.log(`[animations] Paused ${id} on Twitch: no animation can use it now`); }
    catch (err) { console.warn(`[animations] Could not pause ${id}:`, err.message); }
  }
  for (const id of toResume) {
    const r = twitch.get(id);
    if (r && r.paused) {
      try { await setPaused(id, false); console.log(`[animations] Turned ${id} on again on Twitch`); }
      catch (err) { console.warn(`[animations] Could not turn ${id} on again:`, err.message); continue; }
    }
    mine.delete(id); edited = true;
  }
  if (!edited) return;
  data.pausedRewards = [...mine];
  save();
  toDashboards({ type: 'animations', status: status() });
}

const mustFind = (id) => { const m = byId(id); if (!m) throw bad('no such machine'); return m; };

// { defaultSound? }
function settings(updates) {
  if (updates.defaultSound !== undefined) {
    const v = String(updates.defaultSound || '');
    if (v && v !== CHIME) checkFile(v, files(), true);
    data.defaultSound = v;
  }
  save();
  changed();
  return status();
}

// 🔔 Alerts and 🎟️ Reward effects keep their shape: the same states, rows and look. Only how each state looks and
// sounds, how long it shows (not where it goes), and each row's on / "from" can change; their states come and go
// only by the 🎟️ Rewards tab (attach / detach).
const LOOK_FIELDS = ['name', 'picture', 'sounds', 'words', 'place', 'size', 'volume', 'vts', 'vtsName', 'vtsBack'];
function fixedShape(old, changes) {
  const out = { ...old };
  for (const k of ['name', 'state', 'modePause', 'volume', 'transition', 'frame']) if (changes[k] !== undefined) out[k] = changes[k];
  if (!Array.isArray(changes.states)) return out;
  out.states = old.states.map(s => {
    const c = changes.states.find(x => x && x.id === s.id);
    if (!c) return s;
    const n = { ...s };
    for (const k of LOOK_FIELDS) if (c[k] !== undefined) n[k] = c[k];
    if (s.after && c.after && c.after.seconds !== undefined) n.after = { ...s.after, seconds: c.after.seconds };
    n.rows = s.rows.map((r, i) => {
      const cr = Array.isArray(c.rows) ? c.rows[i] : null;
      if (!cr || cr.to !== r.to || cr.reward !== r.reward || cr.event !== r.event) return r;
      return { ...r, on: cr.on === undefined ? r.on : !!cr.on, ...(r.event ? { min: cr.min ?? r.min } : {}) };
    });
    return n;
  });
  return out;
}

// A machine's settings, whole or in part ({ id, name?, transition?, state?, modePause?, volume?, start?, states? });
// without an id, a new machine
function saveMachine(changes) {
  if (!changes || typeof changes !== 'object') throw bad('nothing to save');
  const old = changes.id ? mustFind(String(changes.id)) : null;
  if (!old && data.machines.length >= MACHINES_MAX) throw bad(`up to ${MACHINES_MAX} machines`);
  const base = old || { ...MACHINE, id: newId('m'), name: 'New animation', start: 'idle', states: [{ ...STATE, id: 'idle', name: 'Idle' }] };
  const next = checkMachine(base.builtIn ? fixedShape(base, changes) : { ...base, ...changes, id: base.id, builtIn: base.builtIn }, files());
  if (old) data.machines[data.machines.indexOf(old)] = next; else data.machines.push(next);
  save();
  const was = live.get(next.id);
  const gone = !was || !stateOf(next, was.current);   // new, or the state showing was taken out
  const l = liveOf(next);
  if (next.state === 'off') clear(next.id);
  if (gone) enter(next, next.start, null);
  else if (l.last) {   // the state showing may have changed: show it as it is now (without its sound again)
    const p = payload(next, l, stateOf(next, l.current), l.run && l.run.item, { resume: true });
    p.state.sound = '';
    l.last = p;
    send(p);
  }
  pump(next);
  changed();
  return { ...status(), id: next.id };
}

function deleteMachine(id) {
  const m = mustFind(id);
  if (m.builtIn) throw bad('the built-in machines stay (turn them off instead)');
  clear(id);
  const l = liveOf(m);
  if (l.run) { clearTimeout(l.run.timer); finishClaims(m, l.run); }
  live.delete(id);
  send({ type: 'anim-gone', machine: id });   // its overlays go blank
  data.machines = data.machines.filter(x => x !== m);
  save();
  changed();
  return status();
}

// A made-up redemption / event for a row or a state, on stream only (nothing goes to Twitch): the machine shows
// it now, past the queue and the pause
function madeUp(m, stateId) {
  let row = null;
  for (const s of m.states) { row = s.rows.find(r => r.to === stateId); if (row) break; }
  const name = 'TestViewer';
  if (row && row.reward) return { rewardId: row.reward, reward: row.title, event: { kind: 'redeem', name, text: '', parts: [] } };
  const kind = row ? row.event : m.look === 'card' ? 'follow' : 'redeem';
  const amount = row && AMOUNT[kind] ? Math.max(row.min, { sub: 3, gift: 1, cheer: 100, raid: 12 }[kind]) : 0;
  const ev = { kind, name, text: '', parts: [] };
  if (AMOUNT[kind]) ev[AMOUNT[kind]] = amount;
  if (kind === 'sub') Object.assign(ev, { notice: amount > 1 ? 'resub' : 'sub', tier: '1000', text: 'love the stream!' });
  if (kind === 'gift') ev.tier = '1000';
  if (kind === 'cheer') ev.text = 'Cheer!';
  if (ev.text) ev.parts = [{ t: 'text', text: ev.text }];
  return { event: ev };
}

function test(id, stateId) {
  const m = mustFind(id);
  const state = stateOf(m, String(stateId || ''));
  if (!state) throw bad('no such state');
  const item = { ...madeUp(m, state.id), id: newId('i'), at: Date.now(), claim: null, test: true };
  move(m, { to: state.id }, item);
  pump(m);
  changed();
  return liveOf(m).last;
}

// ↻ A recent one again (as a test: nothing on Twitch)
function replay(id, recentId) {
  const m = mustFind(id);
  const r = liveOf(m).recent.find(x => x.id === recentId) || liveOf(m).recent[0];
  if (!r || !stateOf(m, r.state)) return null;
  move(m, { to: r.state }, { ...r.item, id: newId('i'), at: Date.now(), claim: null, test: true, replay: true });
  pump(m);
  changed();
  return liveOf(m).last;
}

// ⏭ The state showing ends now (if it moves on by itself); its redemption is done: it played
function skip(id) {
  const m = mustFind(id);
  const l = liveOf(m);
  if (l.run && stateOf(m, l.current).after) leave(m, l.run.id);
  return status();
}

// From an overlay: the sound / video of this run ended ("when its sound ends")
function ended(id, runId) {
  const m = byId(id);
  if (!m) return;
  const l = liveOf(m);
  const state = stateOf(m, l.current);
  if (l.run && l.run.id === runId && state.after && !state.after.seconds) leave(m, runId);
}

// 🗑 The waiting ones are refunded (events dropped)
function clear(id) {
  const m = mustFind(id);
  const l = liveOf(m);
  const waiting = l.queue;
  l.queue = [];
  for (const item of waiting) drop(m, item, 'cleared');
  changed();
  return status();
}

// A mode's ⏸ (modes.js): machines that follow it hold; the waiting ones play when it's off
function setModePause(on) {
  modePaused = !!on;
  for (const m of data.machines) pump(m);
  changed();
}

// How many overlays of a machine are open (index.js); with none, it holds. Returns what a new overlay shows now.
function setOverlays(id, n) {
  const m = byId(id);
  if (!m) return null;
  const l = liveOf(m);
  l.overlays = Math.max(0, n);
  pump(m);
  changed();
  return l.last ? { ...l.last, resume: true, state: { ...l.last.state, sound: '' } } : payload(m, l, stateOf(m, l.current), null, { resume: true });
}

// ── 🎟️ Rewards tab ──────────────────────────────────────────────────────────

const effects = () => data.machines.find(m => m.builtIn === 'effects');

// The reward gets a 🎟️ effect: a state in Reward effects, reached from its start (the reward's icon, small: it's
// 112 px and blurs when larger), or loses it
function attach(rewardId, title) {
  if (!REWARD_ID.test(String(rewardId || ''))) throw bad('rewardId is missing');
  const m = effects();
  const start = stateOf(m, m.start);
  if (!start.rows.some(r => r.reward === rewardId)) {
    let sid = 'fx-' + rewardId;
    while (stateOf(m, sid)) sid += '_';
    const name = String(title || '').slice(0, 40) || rewardId;
    m.states.push({ ...STATE, id: sid, name, picture: REWARD_ICON, size: 10, after: { seconds: 0, to: m.start } });
    start.rows.push({ on: true, reward: String(rewardId), title: String(title || '').slice(0, 60), to: sid });
  }
  save();
  changed();
  return status();
}

// Its rows in Reward effects go, and the states only they led to
function detach(rewardId) {
  const m = effects();
  const gone = new Set();
  for (const s of m.states) s.rows = s.rows.filter(r => { if (r.reward === rewardId) { gone.add(r.to); return false; } return true; });
  for (const sid of gone) {
    const used = sid === m.start || m.states.some(s => s.rows.some(r => r.to === sid) || (s.after && s.after.to === sid && s.id !== sid));
    if (!used) m.states = m.states.filter(s => s.id !== sid);
  }
  const l = liveOf(m);
  if (!stateOf(m, l.current)) enter(m, m.start, null);
  save();
  changed();
  return status();
}

// The machines using a reward (🎟️ Rewards tab: { id, name, builtIn }); hasEffect: in Reward effects
const machinesFor = (rewardId) => data.machines.filter(m => m.states.some(s => s.rows.some(r => r.reward === rewardId))).map(m => ({ id: m.id, name: m.name, builtIn: m.builtIn }));
const hasEffect = (rewardId) => stateOf(effects(), effects().start).rows.some(r => r.reward === rewardId);

// A taken-over reward's copy (redemptions.js) keeps its rows
function moveReward(oldId, newId_) {
  let n = 0;
  for (const m of data.machines) for (const s of m.states) for (const r of s.rows) if (r.reward === oldId) { r.reward = newId_; n++; }
  data.pausedRewards = data.pausedRewards.filter(x => x !== oldId);   // the old one is gone (taken over by a copy)
  if (n) { save(); changed(); }
}

function _reset() {
  for (const l of live.values()) if (l.run) clearTimeout(l.run.timer);
  live.clear();
  ({ data, moved } = load());
  modePaused = false;
  followed = new Set();
  clearTimeout(rewardTimer);
  setPaused = null;
  appRewards = async () => new Map();
  canPause = new Set();
}

module.exports = {
  init, status, settings, saveMachine, deleteMachine, fromRecord, eventFor, test, replay, skip, ended, clear, syncRewards,
  setModePause, setOverlays, attach, detach, hasEffect, machinesFor, moveReward, files,
  MEDIA_DIR, KINDS, PLACES, ALERTS_ID, EFFECTS_ID, _reset,
};
