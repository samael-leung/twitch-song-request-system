// server/vts-outfits.js
// 👕 Outfits in VTube Studio (vtube-studio.js): each cloth is a hotkey the streamer made in VTS ("change to cloth A",
// which turns on and off whatever expressions that cloth needs). The hotkeys that are clothes are ticked in the
// 🐯 Avatars tab (VTS_OUTFIT_CLOTHES: [{ id, name }]; a hotkey is found by its ID, or else by its name on another model).
// Each "👕 Outfit (VTube Studio)" reward (VTS_OUTFIT_REWARDS: [{ id, mode, hotkey }]) does one of:
//   hotkey — presses its own cloth hotkey at once;
//   pick   — waits in the dashboard: a card shows the clothes, the streamer's click presses one;
//   wheel  — a 🎡 wheel on the giveaway overlay (giveaway.js showWheel) picks one of the clothes, pressed when it's shown.
// Pressed → the redemption is marked done (only for rewards the app manages). A hotkey or wheel reward that can't
// go (VTube Studio not connected, no clothes, the giveaway overlay busy with a giveaway) waits on the card instead.
// With VTS_OUTFIT_MINUTES, the ⭐ default cloth's hotkey (VTS_OUTFIT_DEFAULT) is pressed after that long; 0 = it
// stays until the next one. The cloth on now is the last one pressed here (VTS can't tell which hotkey is "on").

const vts = require('./vtube-studio');
const { UserError } = require('./messages');

const MAX_MINUTES = 24 * 60;
const MAX_PENDING = 20;
const MAX_CLOTHES = 50;
const MODES = ['hotkey', 'pick', 'wheel'];
const WHEEL_MS = 6000;
const CARD_MS = 6000;     // the wheel's result card stays this long

let broadcast = () => {};
let writeEnv = () => {};
let settle = (r, action) => require('./redemptions').settle(r, action);
let wheel = (opts) => require('./giveaway').showWheel(opts);
let pending = [];        // [{ id, rewardId, reward, user, at }], oldest first
let revert = null;       // { at, timer }
let worn = '';           // the cloth hotkey pressed last
let spinning = null;     // { timer } while a wheel plays

const json = (v, fallback) => { try { const x = JSON.parse(v || ''); return x; } catch { return fallback; } };

// [{ id, mode, hotkey }] — a plain comma list (an older form) reads as "pick"
function rewardList(env = process.env) {
  const raw = env.VTS_OUTFIT_REWARDS || '';
  const list = json(raw, null);
  if (Array.isArray(list)) return list.filter(r => r && r.id).map(r => ({ id: String(r.id), mode: MODES.includes(r.mode) ? r.mode : 'pick', hotkey: String(r.hotkey || '') }));
  return raw.split(',').map(s => s.trim()).filter(Boolean).map(id => ({ id, mode: 'pick', hotkey: '' }));
}

function settings() {
  const minutes = Number(process.env.VTS_OUTFIT_MINUTES);
  const clothes = json(process.env.VTS_OUTFIT_CLOTHES, []);
  return {
    rewards: rewardList(),
    clothes: Array.isArray(clothes) ? clothes.filter(c => c && c.id).map(c => ({ id: String(c.id), name: String(c.name || c.id) })) : [],
    default: process.env.VTS_OUTFIT_DEFAULT || '',
    minutes: Number.isInteger(minutes) && minutes > 0 ? Math.min(minutes, MAX_MINUTES) : 0,
  };
}

function status() {
  return { ...settings(), worn, pending, revertAt: revert ? revert.at : 0, spinning: !!spinning };
}

const changed = () => broadcast({ type: 'vts-outfits', ...status() });

// { send, saveEnv, settle?, wheel? } — to the dashboards, .env, redemptions.settle and the giveaway overlay's wheel
// (tests pass their own)
function init(opts) {
  broadcast = opts.send || broadcast;
  writeEnv = opts.saveEnv || writeEnv;
  if (opts.settle) settle = opts.settle;
  if (opts.wheel) wheel = opts.wheel;
}

const cloth = (id) => settings().clothes.find(c => c.id === id);
// The clothes the model on now has (by ID, or else by name)
const clothesHere = () => settings().clothes.filter(c => vts.hotkey(c.id, c.name));

// Presses a cloth's hotkey
async function press(id) {
  const c = cloth(id);
  if (!c) throw new UserError('vtsOutfitNotFound', {}, 'That is not a cloth');
  if (!vts.connected()) throw new UserError('vtsNotConnected', {}, 'VTube Studio is not connected');
  if (!vts.hotkey(c.id, c.name)) throw new UserError('vtsOutfitNotFound', {}, 'The model on now has no such hotkey');
  await vts.fire(c.id, 0, c.name);
  worn = c.id;
}

function clearRevert() {
  if (revert) clearTimeout(revert.timer);
  revert = null;
}

function startRevert() {
  clearRevert();
  const { minutes, default: def } = settings();
  if (!minutes || !def) return;
  const ms = minutes * 60000;
  revert = {
    at: Date.now() + ms,
    timer: setTimeout(() => {
      revert = null;
      press(def)
        .then(() => console.log('[vts-outfits] Time\'s up: back to the default cloth'))
        .catch(err => console.warn('[vts-outfits] Time\'s up, but the default cloth could not be put on:', err.message))
        .finally(changed);
    }, ms),
  };
}

// A cloth went on for a redemption: done, and the time limit (none for the default)
function wornFor(p, id) {
  settle({ id: p.id, rewardId: p.rewardId }, 'done');
  if (id === settings().default) clearRevert(); else startRevert();
  console.log(`[vts-outfits] Cloth: ${(cloth(id) || {}).name || id} (for ${p.user})`);
}

function wait(p, why) {
  pending.push(p);
  pending = pending.slice(-MAX_PENDING);
  console.log(`[vts-outfits] ${p.user} redeemed ${p.reward}: waiting for a pick${why ? ` (${why})` : ''}`);
}

// 🎡 Spins the giveaway overlay's wheel over the clothes (the one on now and the ⭐ default left out while others are
// left), presses the one it lands on when it's shown, then hides the card
function spin(p) {
  let list = clothesHere();
  for (const skip of [worn, settings().default]) if (list.some(c => c.id !== skip) && list.length > 1) list = list.filter(c => c.id !== skip);
  const won = list[Math.floor(Math.random() * list.length)];
  const ok = wheel({ title: p.reward, subtitle: p.user, entries: list.map(c => ({ id: c.id, name: c.name })), winner: won.id, ms: WHEEL_MS });
  if (!ok) return false;
  spinning = {
    timer: setTimeout(async () => {
      try { await press(won.id); wornFor(p, won.id); } catch (err) {
        console.warn('[vts-outfits] The wheel\'s cloth could not be put on:', err.message);
        wait(p, err.message);
      }
      spinning.timer = setTimeout(() => { spinning = null; wheel(null); changed(); }, CARD_MS);
      changed();
    }, WHEEL_MS + 800),
  };
  console.log(`[vts-outfits] ${p.user} redeemed ${p.reward}: 🎡 spinning`);
  return true;
}

// From the Twitch redemption handler: true when it was a VTube Studio outfit reward
function onRedemption(event) {
  const rewardId = event?.reward?.id;
  const r = rewardId && settings().rewards.find(x => x.id === rewardId);
  if (!r) return false;
  const p = { id: event.id, rewardId, reward: event.reward.title || '', user: event.user_name || event.user_login || '', at: Date.now() };
  if (r.mode === 'hotkey' && r.hotkey && cloth(r.hotkey) && vts.connected()) {
    press(r.hotkey).then(() => wornFor(p, r.hotkey)).catch(err => wait(p, err.message)).finally(changed);
    return true;
  }
  if (r.mode === 'wheel' && vts.connected() && !spinning && clothesHere().length && spin(p)) { changed(); return true; }
  const why = r.mode === 'pick' ? '' : !vts.connected() ? 'VTube Studio not connected'
    : r.mode === 'hotkey' ? 'no cloth set for this reward' : spinning ? 'a wheel is playing' : clothesHere().length ? 'the giveaway overlay is busy' : 'no clothes';
  wait(p, why);
  changed();
  return true;
}

// Presses a cloth. For a waiting redemption (id): done, and the time limit starts (none for the default); by hand: no
// time limit (a running one stops). One that didn't go on leaves the redemption waiting.
async function pick(id, redemptionId) {
  const p = redemptionId ? pending.find(x => x.id === redemptionId) : null;
  if (redemptionId && !p) throw new UserError('redemptionHandled', {}, 'This redemption was already done or refunded');
  await press(id);
  if (p) {
    pending = pending.filter(x => x !== p);
    wornFor(p, id);
  } else {
    clearRevert();
  }
  changed();
}

// Refund (only for rewards the app manages), or just take it off the list
function drop(id, refund) {
  const p = pending.find(x => x.id === id);
  if (!p) return;
  pending = pending.filter(x => x !== p);
  if (refund) settle({ id: p.id, rewardId: p.rewardId }, 'refund');
  changed();
}

function keep() {
  clearRevert();
  changed();
}

// { clothes?: [{ id, name }], default?: cloth id or '', minutes?: n, reward?: { id, mode, hotkey? } }
// (which rewards are outfits is set in the 🎟️ Rewards tab, reward-uses.js)
function save(updates) {
  const values = {};
  const bad = (m) => new UserError('outfitBadSetting', {}, m);
  let clothes = settings().clothes;
  if (updates.clothes !== undefined) {
    if (!Array.isArray(updates.clothes) || updates.clothes.length > MAX_CLOTHES) throw bad(`clothes must be a list of up to ${MAX_CLOTHES}`);
    clothes = [];
    for (const c of updates.clothes) {
      if (!c || !/^[\w.\- ]{1,64}$/.test(String(c.id || ''))) throw bad('a cloth must be a hotkey ID');
      if (!clothes.some(x => x.id === String(c.id))) clothes.push({ id: String(c.id), name: String(c.name || c.id).slice(0, 64) });
    }
    values.VTS_OUTFIT_CLOTHES = JSON.stringify(clothes);
  }
  const def = updates.default !== undefined ? String(updates.default || '') : settings().default;
  if (def && !clothes.some(c => c.id === def)) {
    if (updates.default !== undefined) throw bad('the default must be one of the clothes');
    values.VTS_OUTFIT_DEFAULT = '';   // no longer a cloth
  } else if (updates.default !== undefined) values.VTS_OUTFIT_DEFAULT = def;
  if (updates.minutes !== undefined) {
    const n = Number(updates.minutes);
    if (!Number.isInteger(n) || n < 0 || n > MAX_MINUTES) throw bad(`minutes must be a whole number from 0 to ${MAX_MINUTES}`);
    values.VTS_OUTFIT_MINUTES = String(n);
  }
  if (updates.reward !== undefined) {
    const u = updates.reward || {};
    const list = rewardList();
    const r = list.find(x => x.id === String(u.id));
    if (!r) throw bad('that reward is not a 👕 Outfit (VTube Studio) reward');
    if (u.mode !== undefined) {
      if (!MODES.includes(u.mode)) throw bad(`mode must be one of ${MODES.join(', ')}`);
      r.mode = u.mode;
    }
    if (u.hotkey !== undefined) {
      if (u.hotkey && !clothes.some(c => c.id === String(u.hotkey))) throw bad('the hotkey must be one of the clothes');
      r.hotkey = String(u.hotkey || '');
    }
    values.VTS_OUTFIT_REWARDS = JSON.stringify(list);
  }
  writeEnv(values);
  Object.assign(process.env, values);
  if (values.VTS_OUTFIT_MINUTES === '0') clearRevert();
  changed();
  return status();
}

function _reset() {
  pending = []; worn = ''; clearRevert();
  if (spinning) clearTimeout(spinning.timer);
  spinning = null;
}

module.exports = { init, status, settings, rewardList, onRedemption, pick, drop, keep, save, MODES, _reset };
