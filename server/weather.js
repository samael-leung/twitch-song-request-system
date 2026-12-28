// server/weather.js
// 🌦️ Weather on stream (overlay/weather.html, ?layer=back behind the avatar, ?layer=front a few pieces in front).
// The base weather is what shows normally (🎨 Look & overlays → 🌦️ Weather). A reward with the 🌦️ Weather use
// (reward-uses.js, WEATHER_REWARDS) changes it for a while: the same weather again adds time, a different one waits
// its turn; then the base weather comes back. The redemption is done when its weather starts, refunded when ⏹ Stop
// drops it from the wait list. A line goes in chat when a viewer's weather starts (editable, can be off).
// ⛄ Snow piles up along the bottom while it snows (faster when heavy) and melts slowly after; in front of the avatar
// and / or behind it (pileFront / pileBack). The app keeps the depth, so a scene switch doesn't reset it.
// Saved in weather.json (base, front, piles, rewards' settings, lines); what's showing now and the pile's depth aren't.

const fs = require('fs');
const path = require('path');

const KINDS = ['none', 'snow'];
const AMOUNTS = ['light', 'normal', 'heavy'];
const REWARD_KINDS = KINDS.filter(k => k !== 'none');
const DEFAULT_REWARD = { kind: 'snow', amount: 'heavy', seconds: 60 };
const MAX_SECONDS = 600;
const LINE_MAX = 200;
// ⛄ The pile: 0 (none) … 1 (full height). Grows per second while it snows; full in 30 / 15 / 5 min. Melts in 8 min.
const PILE_GROW = { light: 1 / (30 * 60), normal: 1 / (15 * 60), heavy: 1 / (5 * 60) };
const PILE_MELT = 1 / (8 * 60);
// Its highest point when full, % of the shorter screen side, for each pile (to fit the background)
const PILE_HEIGHT = { min: 3, max: 40, front: 12, back: 15 };

// The line when a viewer's weather starts ({user} = who redeemed it), per weather and chat language. Each streamer
// writes their own in 🌦️ Weather (weather.json `lines`); these are for an empty one.
const DEFAULT_LINES = {
  'zh-TW': { snow: '下雪了～{user} 把天空變白了❄️ 冷的話記得多穿一點喔' },
  en: { snow: "It's snowing~ {user} turned the sky white ❄️ Stay warm, everyone!" },
};

const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const clampInt = (v, lo, hi, fallback) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback; };

function cleanReward(r = {}) {
  return {
    kind: pick(r.kind, REWARD_KINDS, DEFAULT_REWARD.kind),
    amount: pick(r.amount, AMOUNTS, DEFAULT_REWARD.amount),
    seconds: clampInt(r.seconds, 5, MAX_SECONDS, DEFAULT_REWARD.seconds),
  };
}

function cleanConfig(c = {}) {
  const base = c.base || {};
  const rewards = {};
  for (const [id, r] of Object.entries(c.rewards || {})) if (/^[\w-]{1,100}$/.test(id)) rewards[id] = cleanReward(r);
  const lines = {};
  for (const k of REWARD_KINDS) if (typeof c.lines?.[k] === 'string') lines[k] = c.lines[k].slice(0, LINE_MAX);
  return {
    base: { kind: pick(base.kind, KINDS, 'none'), amount: pick(base.amount, AMOUNTS, 'normal'), wind: clampInt(base.wind, -2, 2, 0) },
    front: c.front !== false,
    pileFront: c.pileFront === true,
    pileBack: c.pileBack === true,
    pileHeightFront: clampInt(c.pileHeightFront, PILE_HEIGHT.min, PILE_HEIGHT.max, PILE_HEIGHT.front),
    pileHeightBack: clampInt(c.pileHeightBack, PILE_HEIGHT.min, PILE_HEIGHT.max, PILE_HEIGHT.back),
    lineOn: c.lineOn !== false,
    lines,
    rewards,
  };
}

// deps: { file, send(msg) to overlays + dashboards, say(text) in chat, settle(redemption, 'done' | 'refund'),
//         language() of the chat, now(), setTimer(fn, ms), clearTimer(t), log }
function createWeather(deps = {}) {
  const file = deps.file || process.env.WEATHER_FILE || path.join(__dirname, '..', 'weather.json');   // tests use a temp file
  const now = deps.now || Date.now;
  const setTimer = deps.setTimer || setTimeout;
  const clearTimer = deps.clearTimer || clearTimeout;
  const log = deps.log || console;
  let send = deps.send || (() => {});
  let say = deps.say || (async () => {});
  let settle = deps.settle || (() => {});
  let language = deps.language || (() => 'zh-TW');

  let config = load();
  let chat = null;    // { kind, amount, until, user, rewardId }
  let waiting = [];   // [{ kind, amount, seconds, user, rewardId, redemptions: [] }]
  let timer = null;
  let pile = { level: 0, at: now(), rate: 0 };   // level at `at`, changing by `rate` per second
  pile.rate = pileRate();

  function load() {
    try { return cleanConfig(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (err) {
      if (err.code !== 'ENOENT') log.error('[weather] weather.json is not readable, using the defaults:', err.message);
      return cleanConfig();
    }
  }
  function save() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2));
    fs.renameSync(tmp, file);
  }

  function pileRate() {
    const on = chat || config.base;
    return on.kind === 'snow' ? PILE_GROW[on.amount] : -PILE_MELT;
  }
  const pileLevel = () => Math.min(1, Math.max(0, pile.level + pile.rate * (now() - pile.at) / 1000));
  // The weather changed (every change broadcasts): the depth so far at the old rate, from now at the new one
  function pileTick() { pile = { level: pileLevel(), at: now(), rate: pileRate() }; }

  // What the overlays draw now, and what the dashboard shows
  function view() {
    const on = chat || config.base;
    return {
      type: 'weather',
      kind: on.kind, amount: on.amount, wind: config.base.wind, front: config.front,
      chat: chat ? { kind: chat.kind, amount: chat.amount, until: chat.until, user: chat.user, left: Math.max(0, Math.ceil((chat.until - now()) / 1000)) } : null,
      waiting: waiting.map(w => ({ kind: w.kind, amount: w.amount, seconds: w.seconds, user: w.user })),
      pile: { level: Math.round(pileLevel() * 10000) / 10000, rate: pile.rate, front: config.pileFront, back: config.pileBack, heightFront: config.pileHeightFront, heightBack: config.pileHeightBack },
    };
  }
  const broadcast = () => { pileTick(); send(view()); };

  function lineFor(kind, user) {
    const custom = config.lines[kind];
    const lang = language() === 'en' ? 'en' : 'zh-TW';
    const text = (custom && custom.trim()) || DEFAULT_LINES[lang][kind] || '';
    return text.replace(/\{user\}/g, user || '');
  }
  function sayLine(kind, user) {
    if (!config.lineOn) return;
    const text = lineFor(kind, user);
    if (text) Promise.resolve().then(() => say(text)).catch(err => log.warn('[weather] Could not post the line in chat:', err.message));
  }

  function arm() {
    if (timer) clearTimer(timer);
    timer = chat ? setTimer(end, Math.max(0, chat.until - now())) : null;
  }
  function begin(w) {
    chat = { kind: w.kind, amount: w.amount, until: now() + w.seconds * 1000, user: w.user, rewardId: w.rewardId };
    for (const r of w.redemptions) settle(r, 'done');
    log.log(`[weather] ${w.kind} (${w.amount}) for ${w.seconds} s from @${w.user}`);
    if (!w.resumed) sayLine(w.kind, w.user);   // a paused weather coming back isn't announced again
    arm();
    broadcast();
  }
  function end() {
    timer = null;
    chat = null;
    const next = waiting.shift();
    if (next) begin(next);
    else { log.log('[weather] Back to the base weather'); broadcast(); }
  }

  // A redemption: true when the reward has the 🌦️ Weather use (then it's handled here)
  function onRedemption(event, isWeather) {
    const rewardId = event?.reward?.id;
    if (!rewardId || !isWeather(rewardId)) return false;
    const s = config.rewards[rewardId] || cleanReward();
    const user = event.user_name || event.user_login || '';
    const redemption = event.id ? { id: event.id, rewardId } : null;
    const same = (x) => x.kind === s.kind && x.amount === s.amount;
    if (chat && same(chat)) {
      chat.until += s.seconds * 1000;
      if (redemption) settle(redemption, 'done');
      log.log(`[weather] @${user} added ${s.seconds} s of ${s.kind}`);
      sayLine(s.kind, user);
      arm();
      broadcast();
    } else if (chat && chat.kind === s.kind && AMOUNTS.indexOf(s.amount) > AMOUNTS.indexOf(chat.amount)) {
      // Heavier than what's running (e.g. heavy snow over light snow): it starts now; the lighter one's time left
      // pauses and plays right after
      const left = Math.ceil((chat.until - now()) / 1000);
      if (left > 0) waiting.unshift({ kind: chat.kind, amount: chat.amount, seconds: left, user: chat.user, rewardId: chat.rewardId, redemptions: [], resumed: true });
      log.log(`[weather] @${user}'s ${s.amount} ${s.kind} goes first; ${chat.amount} pauses (${left} s left)`);
      begin({ ...s, user, rewardId, redemptions: redemption ? [redemption] : [] });
    } else if (chat) {
      const last = waiting[waiting.length - 1];
      if (last && same(last) && !last.resumed) { last.seconds = Math.min(last.seconds + s.seconds, MAX_SECONDS * 10); if (redemption) last.redemptions.push(redemption); }
      else waiting.push({ ...s, user, rewardId, redemptions: redemption ? [redemption] : [] });
      log.log(`[weather] @${user}'s ${s.kind} waits (${waiting.length} waiting)`);
      broadcast();
    } else {
      begin({ ...s, user, rewardId, redemptions: redemption ? [redemption] : [] });
    }
    return true;
  }

  // ⏹ Stop: the viewer's weather ends now, the waiting ones are refunded, the base weather shows
  function stop() {
    for (const w of waiting) for (const r of w.redemptions) settle(r, 'refund');
    waiting = [];
    chat = null;
    arm();
    broadcast();
    return view();
  }

  // From the dashboard: { base: { kind, amount, wind }, front, pileFront, pileBack, pileHeightFront, pileHeightBack, lineOn, lines: { snow }, rewards: { id: { kind, amount, seconds } } }
  function update(changes = {}) {
    const rewards = { ...config.rewards };
    for (const [id, r] of Object.entries(changes.rewards || {})) rewards[id] = { ...(rewards[id] || DEFAULT_REWARD), ...r };
    const next = { ...config, base: { ...config.base, ...(changes.base || {}) }, lines: { ...config.lines, ...(changes.lines || {}) }, rewards };
    if (changes.front !== undefined) next.front = !!changes.front;
    if (changes.pileFront !== undefined) next.pileFront = !!changes.pileFront;
    if (changes.pileBack !== undefined) next.pileBack = !!changes.pileBack;
    for (const k of ['pileHeightFront', 'pileHeightBack']) if (changes[k] !== undefined) next[k] = changes[k];
    if (changes.lineOn !== undefined) next.lineOn = !!changes.lineOn;
    config = cleanConfig(next);
    save();
    broadcast();
    return status();
  }

  // A taken-over reward's copy keeps its weather (redemptions.js)
  function moveReward(oldId, newId) {
    if (!config.rewards[oldId]) return;
    config.rewards[newId] = config.rewards[oldId];
    delete config.rewards[oldId];
    save();
  }

  const status = () => ({ ...view(), config, defaultLines: DEFAULT_LINES[language() === 'en' ? 'en' : 'zh-TW'], kinds: KINDS, amounts: AMOUNTS });
  const rewardSettings = (id) => config.rewards[id] || cleanReward();
  function init(d = {}) {
    if (d.send) send = d.send;
    if (d.say) say = d.say;
    if (d.settle) settle = d.settle;
    if (d.language) language = d.language;
  }

  return { init, view, status, onRedemption, stop, update, moveReward, rewardSettings, lineFor };
}

let shared = null;
const instance = () => (shared ||= createWeather());

module.exports = {
  createWeather, KINDS, AMOUNTS, DEFAULT_LINES, PILE_GROW, PILE_MELT, PILE_HEIGHT,
  init: (d) => instance().init(d),
  view: () => instance().view(),
  status: () => instance().status(),
  onRedemption: (e, isWeather) => instance().onRedemption(e, isWeather),
  stop: () => instance().stop(),
  update: (c) => instance().update(c),
  moveReward: (a, b) => instance().moveReward(a, b),
  rewardSettings: (id) => instance().rewardSettings(id),
};
