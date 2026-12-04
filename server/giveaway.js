// server/giveaway.js
// 🎁 Giveaways (the 🎁 Giveaway tab). Two kinds, never mixed in one giveaway:
//   - keyword: within one stream; a viewer types the keyword in chat, once each;
//   - tickets: one stream or many (e.g. two weeks); viewers redeem ticket rewards (channel points),
//     each ticket type with its own accepted groups and a limit per viewer over the whole event.
// Viewer groups: follower, t1, t2, t3 (sub tiers), vip — taken literally (a Tier 3 sub isn't in t1),
// checked once, when entering. A ticket from a viewer outside its groups, over its limit, or after the
// giveaway closed is refunded, and chat says why.
//
// Prizes each draw from a pool: ticket types (or, for a keyword giveaway, groups), with a number of
// winners and the game the overlay plays (part 2). The draw is weighted by tickets. Earlier winners
// stay in the pools: one drawn again is 🍀 LUCKY — shown, not given the prize — and the streamer
// presses Redraw. Tickets wait on Twitch (unfulfilled) until the giveaway is finished (all done) or
// canceled (all refunded), so Twitch keeps a copy of every ticket too.
// A ticket can ask for text (askText: Twitch's text box, e.g. a song to learn): kept on the entry, and the drawn
// ticket's text goes with its winner (dashboard, the card on stream, the chat line). A 🏆 winner: all their texts.
//
// On stream (overlay/giveaway.html): a giveaway's panel while it's open (how to enter, the running total), each
// draw as its prize's game (overlay/giveaway-games/), then the 🎉 / 🍀 card until the streamer presses Next,
// and the winners. The game only acts out the winner picked here. The winner's chat line waits until it's shown.
// A prize's first draw (🎰 / 🎡) shows its board first: everyone in its pool, so they see they're in; Draw again
// (▶ Spin) picks and plays. Later draws of that prize (the next winner, Redraw) spin at once.
//
// Ticket rewards are made by the app (so it can refund and complete them), buyable only while live:
// paused when the stream ends or the giveaway closes. Several giveaways can be open at once.
// Kept in giveaways.json (written through a temp file); the dashboard gets every change.
// Twitch, chat and the stream state come in through init(deps), so tests use stand-ins.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { UserError } = require('./messages');
const strings = require('../shared/i18n-viewer');

const FILE = process.env.GIVEAWAYS_FILE || path.join(__dirname, '..', 'giveaways.json');   // tests use a temp file
const GROUPS = ['follower', 't1', 't2', 't3', 'vip'];
const METHODS = ['keyword', 'tickets'];
const GAMES = ['reel', 'wheel'];
const LENGTHS = ['short', 'normal', 'long'];
const LENGTH_MS = { short: 4000, normal: 7000, long: 12000 };   // how long a game takes, by its prize's length
const SOUNDS = ['tick', 'win', 'lucky'];
const BUILT_IN = '@built-in';
const WHEEL_AVATARS = 20;       // pictures on the wheel's slices up to this many people
const BOARD_AVATARS = 40;       // pictures on the board (everyone who's in) up to this many people
const NAME_MAX = 45;            // a ticket's name is its reward's title: Twitch's limit
const TEXT_MAX = 200;
const LIMIT_MAX = 1000;
const WINNERS_MAX = 100;
const CONFIRM_MS = 10 * 1000;   // keyword entries are confirmed in chat together, at most this often
const MY_TICKETS_COOLDOWN_MS = 30 * 1000;   // per viewer
const BOTS = new Set(['nightbot', 'streamelements', 'moobot', 'fossabot', 'wizebot', 'streamlabs', 'soundalerts',
  'sery_bot', 'botrixoficial', 'kofistreambot', 'commanderroot', 'streamstickers', 'pokemoncommunitygame']);

let data = load();
let deps = {
  groupsOf: async () => new Set(),            // (userId, needed: Set) → the groups among `needed` the viewer is in
  settle: async () => {},                     // (rewardId, redemptionId, 'done' | 'refund')
  createReward: async () => ({ id: '' }),     // ({ title, cost, prompt, paused }) → { id, title }
  setPaused: async () => {},                  // (rewardId, paused)
  deleteReward: async () => {},               // (rewardId)
  unfulfilled: async () => [],                // (rewardId) → waiting redemptions, in EventSub's shape
  say: async () => {},                        // (text) → posted in chat as the streamer
  live: () => false,
  language: () => 'en',                       // chat lines: the overlay language (what viewers see)
  broadcasterId: () => process.env.TWITCH_BROADCASTER_ID || '',
  toDashboards: () => {},
  toOverlays: () => {},                       // (msg) → the giveaway overlays
  avatars: async () => ({}),                  // (userIds) → { id: profile picture URL }
  soundFiles: () => [],                       // the sounds in alert-media, for the overlay's sounds
};
let closeTimer = null;
const queues = new Map();       // giveaway id → promise chain (entries handled one at a time: limits hold)
const confirmations = new Map(); // giveaway id → { names: [], timer }
const askedMine = new Map();    // viewer id → when they last asked for their tickets

function blank() {
  return {
    nextId: 1, giveaways: [],
    settings: { myTickets: { on: true, name: '!我的抽獎券' }, overlay: { volume: 80, sounds: { tick: BUILT_IN, win: BUILT_IN, lucky: BUILT_IN } } },
  };
}

function load() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const out = { ...blank(), ...saved };
    out.settings = { ...blank().settings, ...(saved.settings || {}) };
    out.settings.myTickets = { ...blank().settings.myTickets, ...(out.settings.myTickets || {}) };
    const ov = out.settings.overlay || {};
    out.settings.overlay = { ...blank().settings.overlay, ...ov, sounds: { ...blank().settings.overlay.sounds, ...(ov.sounds || {}) } };
    return out;
  } catch { return blank(); }
}

// Through a temp file: entries collected over two weeks are never left half written
function save() {
  const tmp = FILE + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
    fs.renameSync(tmp, FILE);
  } catch (err) { console.error('[giveaway] Could not save giveaways.json:', err.message); }
}

function changed() {
  save();
  deps.toDashboards({ type: 'giveaways', status: status() });
  if (stage.show === 'panel') panelLater();
}

function init(d) {
  deps = { ...deps, ...d };
  clearInterval(closeTimer);
  closeTimer = setInterval(() => autoClose().catch(err => console.error('[giveaway] Closing:', err.message)), 30 * 1000);
  closeTimer.unref?.();
}

const newId = (prefix) => prefix + (data.nextId++);
const bad = (message, params = {}, code = 'giveawayBad') => new UserError(code, code === 'giveawayBad' ? { message, ...params } : params, message);
const clean = (s, max) => [...String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim()].slice(0, max).join('');

function say(key, params = {}) {
  const table = strings[deps.language()]?.giveaway || strings.en.giveaway;
  const look = (t) => t[key] ?? key.split('.').reduce((o, k) => (o == null ? o : o[k]), t);   // 'refused.limit', or group.t3
  const s = look(table) ?? look(strings.en.giveaway) ?? key;
  if (typeof s === 'function') return s(params);
  return String(s).replace(/\{(\w+)\}/g, (_, k) => params[k] ?? '');
}
const post = (text) => deps.say(text).catch(err => console.error('[giveaway] Could not post in chat:', err.message));

function find(id) {
  const g = data.giveaways.find(x => x.id === id);
  if (!g) throw bad('No such giveaway.', {}, 'giveawayNotFound');
  return g;
}

function groupsList(v) {
  if (!Array.isArray(v)) throw bad('groups must be a list');
  const out = GROUPS.filter(x => v.includes(x));
  if (!out.length) throw bad('Pick at least one group.', {}, 'giveawayNoGroups');
  return out;
}

function int(v, min, max, name) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${name} must be from ${min} to ${max}`);
  return n;
}

const editable = (g) => g.state === 'draft';
const collecting = (g) => g.state === 'open';

// ── Making a giveaway ──
function create({ name, method } = {}) {
  if (!METHODS.includes(method)) throw bad('method must be keyword or tickets');
  const g = {
    id: newId('g'), name: clean(name, 60) || 'Giveaway', method, state: 'draft',
    createdAt: Date.now(), openedAt: null, closedAt: null, closeAt: null, endedAt: null,
    keyword: method === 'keyword' ? { text: '!抽獎', groups: [...GROUPS], confirm: false } : null,
    tickets: [], prizes: [], entries: [], rounds: [], refused: [], unchecked: [],
    replySeconds: 0, texts: { winner: '' },
  };
  data.giveaways.push(g);
  changed();
  return view(g);
}

// { name, closeAt (ms or null), replySeconds, texts: { winner }, keyword: { text, groups, confirm } }
function update(id, patch = {}) {
  const g = find(id);
  if (['done', 'canceled'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');
  if (patch.name !== undefined) g.name = clean(patch.name, 60) || g.name;
  if (patch.closeAt !== undefined) {
    if (patch.closeAt === null || patch.closeAt === '') g.closeAt = null;
    else {
      const at = Number(patch.closeAt);
      if (!Number.isFinite(at)) throw bad('closeAt must be a time');
      g.closeAt = at;
    }
  }
  if (patch.replySeconds !== undefined) g.replySeconds = int(patch.replySeconds, 0, 600, 'replySeconds');
  if (patch.texts && patch.texts.winner !== undefined) g.texts.winner = clean(patch.texts.winner, TEXT_MAX);
  if (patch.keyword && g.method === 'keyword') {
    const k = patch.keyword;
    if (k.text !== undefined) {
      const text = clean(k.text, 25);
      if (!text || /\s/.test(text)) throw bad('The keyword is one word.', {}, 'giveawayKeywordBad');
      g.keyword.text = text;
    }
    if (k.groups !== undefined) { if (!editable(g)) throw locked(); g.keyword.groups = groupsList(k.groups); }
    if (k.confirm !== undefined) g.keyword.confirm = !!k.confirm;
  }
  changed();
  return view(g);
}

const locked = () => bad('Once a giveaway is open, who may enter and the pools stay as they are.', {}, 'giveawayLocked');

// Ticket types: { name, cost, groups, limit }. The reward itself is made when the giveaway opens.
function addTicket(id, t = {}) {
  const g = find(id);
  if (g.method !== 'tickets') throw bad('A keyword giveaway has no tickets.');
  if (!editable(g)) throw locked();
  const ticket = { id: newId('t'), name: '', cost: 100, groups: [...GROUPS], limit: 1, askText: false, prompt: '', rewardId: '' };
  applyTicket(ticket, { name: t.name ?? `抽獎券 ${g.tickets.length + 1}`, ...t });
  g.tickets.push(ticket);
  changed();
  return ticket;
}

function applyTicket(ticket, t) {
  if (t.name !== undefined) {
    const name = clean(t.name, 100);
    if (!name) throw bad('A ticket needs a name.', {}, 'giveawayTicketName');
    if ([...name].length > NAME_MAX) throw bad(`Ticket names are at most ${NAME_MAX} characters.`, { max: NAME_MAX }, 'giveawayTicketNameLong');
    ticket.name = name;
  }
  if (t.cost !== undefined) ticket.cost = int(t.cost, 1, 10000000, 'cost');
  if (t.groups !== undefined) ticket.groups = groupsList(t.groups);
  if (t.limit !== undefined) ticket.limit = int(t.limit, 1, LIMIT_MAX, 'limit');
  if (t.askText !== undefined) ticket.askText = !!t.askText;
  if (t.prompt !== undefined) {   // the reward's description on Twitch ('' = the usual one)
    const prompt = clean(t.prompt, TEXT_MAX + 100);
    if ([...prompt].length > TEXT_MAX) throw bad(`The description is at most ${TEXT_MAX} characters.`, { max: TEXT_MAX }, 'giveawayPromptLong');
    ticket.prompt = prompt;
  }
}

// While open, only the limit (and the name, before its reward exists) can change
function updateTicket(id, tid, t = {}) {
  const g = find(id);
  const ticket = g.tickets.find(x => x.id === tid);
  if (!ticket) throw bad('No such ticket.', {}, 'giveawayNotFound');
  if (!editable(g)) {
    if (!collecting(g) || Object.keys(t).some(k => k !== 'limit')) throw locked();
  }
  applyTicket(ticket, t);
  changed();
  return ticket;
}

function removeTicket(id, tid) {
  const g = find(id);
  if (!editable(g)) throw locked();
  g.tickets = g.tickets.filter(x => x.id !== tid);
  for (const p of g.prizes) p.pool = p.pool.filter(x => x !== tid);
  changed();
  return view(g);
}

// Prizes: { name, pool: ticket ids (tickets) or groups (keyword), winners, game, length }
function addPrize(id, p = {}) {
  const g = find(id);
  if (!editable(g)) throw locked();
  const prize = { id: newId('p'), name: '', pool: g.method === 'tickets' ? g.tickets.map(x => x.id) : [...g.keyword.groups], winners: 1, game: 'reel', length: 'normal' };
  applyPrize(g, prize, { name: p.name ?? `獎品 ${g.prizes.length + 1}`, ...p });
  g.prizes.push(prize);
  changed();
  return prize;
}

function applyPrize(g, prize, p) {
  if (p.name !== undefined) prize.name = clean(p.name, 60) || prize.name || 'Prize';
  if (p.pool !== undefined) {
    if (!Array.isArray(p.pool)) throw bad('pool must be a list');
    prize.pool = g.method === 'tickets' ? g.tickets.map(x => x.id).filter(x => p.pool.includes(x)) : GROUPS.filter(x => p.pool.includes(x));
  }
  if (p.winners !== undefined) prize.winners = int(p.winners, 1, WINNERS_MAX, 'winners');
  if (p.game !== undefined) { if (!GAMES.includes(p.game)) throw bad(`game must be one of ${GAMES.join(', ')}`); prize.game = p.game; }
  if (p.length !== undefined) { if (!LENGTHS.includes(p.length)) throw bad(`length must be one of ${LENGTHS.join(', ')}`); prize.length = p.length; }
}

// The pool is fixed once open; the name, winners, game and length can change until it's drawn
function updatePrize(id, pid, p = {}) {
  const g = find(id);
  const prize = g.prizes.find(x => x.id === pid);
  if (!prize) throw bad('No such prize.', {}, 'giveawayNotFound');
  if (['done', 'canceled'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');
  if (!editable(g) && p.pool !== undefined) throw locked();
  applyPrize(g, prize, p);
  changed();
  return prize;
}

function removePrize(id, pid) {
  const g = find(id);
  if (!editable(g)) throw locked();
  g.prizes = g.prizes.filter(x => x.id !== pid);
  changed();
  return view(g);
}

// A draft (nothing collected) or an ended one leaves the list; the rest must be canceled first
function remove(id) {
  const g = find(id);
  if (!['draft', 'done', 'canceled'].includes(g.state)) throw bad('Cancel or finish the giveaway first.', {}, 'giveawayStillOn');
  data.giveaways = data.giveaways.filter(x => x !== g);
  changed();
  return status();
}

// ── Opening, closing, ending ──
async function open(id) {
  const g = find(id);
  if (!editable(g)) throw bad('This giveaway is already open.', {}, 'giveawayNotDraft');
  if (g.method === 'tickets' && !g.tickets.length) throw bad('Add a ticket first.', {}, 'giveawayNoTickets');
  if (!g.prizes.length) throw bad('Add a prize first.', {}, 'giveawayNoPrizes');
  const empty = g.prizes.find(p => !p.pool.length);
  if (empty) throw bad(`"${empty.name}" has no tickets in its pool.`, { name: empty.name }, 'giveawayEmptyPool');
  if (g.method === 'keyword') {
    const clash = data.giveaways.find(x => x !== g && x.method === 'keyword' && x.state === 'open' && x.keyword.text.toLowerCase() === g.keyword.text.toLowerCase());
    if (clash) throw bad(`"${clash.name}" is open with the same keyword.`, { name: clash.name }, 'giveawayKeywordTaken');
  }
  // Ticket rewards: made now, paused unless live. One already made stays (opening again after a failure).
  for (const t of g.tickets) {
    if (t.rewardId) continue;
    const r = await deps.createReward({
      title: t.name, cost: t.cost, prompt: t.prompt || say('ticketPrompt', { name: g.name }), textRequired: !!t.askText, paused: !deps.live(),
    });
    t.rewardId = r.id;
    save();
  }
  g.state = 'open';
  g.openedAt = Date.now();
  changed();
  if (g.method === 'tickets') await syncRewards(g);
  console.log(`[giveaway] Opened "${g.name}" (${g.method})`);
  if (stage.show === 'none') setStage(g.id, 'panel');
  return view(g);
}

// Ticket rewards buyable only while open and live
async function syncRewards(g) {
  const paused = !(collecting(g) && deps.live());
  for (const t of g.tickets) {
    if (!t.rewardId) continue;
    try { await deps.setPaused(t.rewardId, paused); } catch (err) { console.error(`[giveaway] Could not ${paused ? 'pause' : 'turn on'} "${t.name}":`, err.message); }
  }
}

// The stream went live / ended
async function setLive() {
  for (const g of data.giveaways) if (g.method === 'tickets' && (collecting(g) || g.state === 'closed')) await syncRewards(g);
}

async function close(id, why = 'by hand') {
  const g = find(id);
  if (!collecting(g)) throw bad('This giveaway isn\'t open.', {}, 'giveawayNotOpen');
  g.state = 'closed';
  g.closedAt = Date.now();
  changed();
  if (g.method === 'tickets') await syncRewards(g);
  console.log(`[giveaway] Closed "${g.name}" (${why}): ${countPeople(g)} people, ${g.entries.length} entries`);
  return view(g);
}

// Closing at the set time; also on start, before anything else, if that time passed while the app was closed
async function autoClose() {
  for (const g of data.giveaways) {
    if (collecting(g) && g.closeAt && Date.now() >= g.closeAt) await close(g.id, 'its closing time');
  }
}

// Every ticket is done (the points are spent); the giveaway joins the history
async function finish(id) {
  const g = find(id);
  if (!['closed', 'drawing'].includes(g.state)) throw bad('Close the giveaway and draw first.', {}, 'giveawayNotClosed');
  g.state = 'done';
  g.endedAt = Date.now();
  if (stage.id === g.id && stage.show === 'panel') stage = { show: 'none', id: null, round: null }, sendStage();
  changed();
  await settleAll(g, 'done');
  console.log(`[giveaway] Finished "${g.name}": ${winnersOf(g).length} winners`);
  return view(g);
}

// Every ticket is refunded
async function cancel(id) {
  const g = find(id);
  if (['done', 'canceled'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');
  g.state = 'canceled';
  g.endedAt = Date.now();
  if (stage.id === g.id) stage = { show: 'none', id: null, round: null }, sendStage();
  changed();
  if (g.method === 'tickets') await syncRewards(g);
  await settleAll(g, 'refund');
  console.log(`[giveaway] Canceled "${g.name}": ${g.entries.length} entries refunded`);
  return view(g);
}

async function settleAll(g, action) {
  if (g.method !== 'tickets') return;
  let failed = 0;
  for (const e of g.entries) {
    if (e.settled) continue;
    try { await deps.settle(e.rewardId, e.redemptionId, action); e.settled = action; } catch (err) {
      if (err.messageCode === 'redemptionHandled') { e.settled = 'twitch'; continue; }
      failed++;
      console.error('[giveaway] Could not settle a ticket:', err.message);
    }
  }
  for (const u of g.unchecked) {   // never checked: refunded, whatever the end
    try { await deps.settle(u.rewardId, u.redemptionId, 'refund'); } catch {}
  }
  g.unchecked = [];
  g.settleFailed = failed;
  changed();
}

// The ticket rewards of an ended giveaway, off Twitch
async function deleteRewards(id) {
  const g = find(id);
  if (!['done', 'canceled'].includes(g.state)) throw bad('Finish or cancel the giveaway first.', {}, 'giveawayStillOn');
  for (const t of g.tickets) {
    if (!t.rewardId) continue;
    try { await deps.deleteReward(t.rewardId); t.rewardId = ''; t.deleted = true; } catch (err) {
      throw bad(`Twitch did not delete "${t.name}": ${err.message}`, { name: t.name, message: err.message }, 'giveawayDeleteFailed');
    }
  }
  changed();
  return view(g);
}

// ── Entries: tickets ──
const ticketOf = (rewardId) => {
  for (const g of data.giveaways) {
    const t = g.tickets.find(x => x.rewardId && x.rewardId === rewardId);
    if (t) return { g, t };
  }
  return null;
};
const isTicketReward = (rewardId) => !!rewardId && !!ticketOf(rewardId);
const ticketRewardIds = () => data.giveaways.flatMap(g => g.tickets.map(t => t.rewardId).filter(Boolean));

const handled = (g, redemptionId) => g.entries.some(e => e.redemptionId === redemptionId)
  || g.refused.some(r => r.redemptionId === redemptionId) || g.unchecked.some(u => u.redemptionId === redemptionId);

// One at a time per giveaway, so two quick tickets can't both pass the limit
function queued(g, fn) {
  const before = queues.get(g.id) || Promise.resolve();
  const next = before.then(fn, fn);
  queues.set(g.id, next.catch(() => {}));
  return next;
}

// From index.js, before the reward's other uses: true when it's a ticket (handled here)
function onRedemption(event) {
  const found = ticketOf(event?.reward?.id);
  if (!found) return false;
  queued(found.g, () => takeTicket(found.g, found.t, event)).catch(err => console.error('[giveaway] A ticket:', err.message));
  return true;
}

async function takeTicket(g, t, event) {
  if (handled(g, event.id)) return;
  const who = { userId: event.user_id, login: event.user_login, name: event.user_name || event.user_login };
  const at = Date.parse(event.redeemed_at) || Date.now();
  const refuse = async (why, params) => {
    g.refused.push({ redemptionId: event.id, rewardId: t.rewardId, ticket: t.id, ...who, at, why });
    changed();
    try { await deps.settle(t.rewardId, event.id, 'refund'); } catch (err) { console.error('[giveaway] Could not refund a ticket:', err.message); }
    post(say('refused.' + why, { name: who.name, ticket: t.name, ...params }));
    console.log(`[giveaway] Refunded "${t.name}" for ${who.name}: ${why}`);
  };
  // Bought after the close (or in another state): no entry
  const before = ['closed', 'drawing'].includes(g.state) && g.closedAt && at <= g.closedAt;   // bought in time, seen late
  if (!collecting(g) && !before) return refuse('closed');
  if (who.userId === deps.broadcasterId()) return refuse('self');
  const count = g.entries.filter(e => e.ticket === t.id && e.userId === who.userId).length;
  if (count >= t.limit) return refuse('limit', { limit: t.limit });
  let groups;
  try {
    groups = await deps.groupsOf(who.userId, new Set(t.groups));
  } catch (err) {
    // Twitch couldn't say: the ticket waits (on Twitch, and here), tried again on the next catch-up
    g.unchecked.push({ redemptionId: event.id, rewardId: t.rewardId, ticket: t.id, ...who, at, error: err.messageCode || err.message });
    changed();
    console.error(`[giveaway] Could not check ${who.name}'s ticket (tried again later):`, err.message);
    return;
  }
  if (!t.groups.some(x => groups.has(x))) return refuse('groups', { groups: t.groups.map(x => say('group.' + x)).join(say('groupSep')) });
  const text = clean(event.user_input, TEXT_MAX);   // a ticket that asks for text (askText)
  g.entries.push({ id: newId('e'), ...who, ticket: t.id, rewardId: t.rewardId, redemptionId: event.id, groups: [...groups], at, ...(text ? { text } : {}) });
  changed();
}

// Redemptions that came in while the app was closed or Twitch was out of reach, and ones that
// couldn't be checked: on start and after reconnecting
async function catchUp() {
  await autoClose();
  for (const g of data.giveaways) {
    if (g.method !== 'tickets' || !['open', 'closed', 'drawing'].includes(g.state)) continue;
    const retry = g.unchecked.map(u => u.redemptionId);
    g.unchecked = [];
    for (const t of g.tickets) {
      if (!t.rewardId) continue;
      let waiting = [];
      try { waiting = await deps.unfulfilled(t.rewardId); } catch (err) {
        console.error(`[giveaway] Could not read the waiting "${t.name}" tickets:`, err.message);
        continue;
      }
      for (const ev of waiting) {
        if (handled(g, ev.id) && !retry.includes(ev.id)) continue;
        await queued(g, () => takeTicket(g, t, ev));
      }
    }
    changed();
  }
}

// Done or refunded on Twitch by hand: a refunded ticket leaves the giveaway
function onRedemptionUpdate(event) {
  const found = ticketOf(event?.reward?.id);
  if (!found || event.status !== 'canceled') return;
  const e = found.g.entries.find(x => x.redemptionId === event.id);
  if (!e || e.settled) return;
  found.g.entries = found.g.entries.filter(x => x !== e);
  console.log(`[giveaway] ${e.name}'s "${found.t.name}" was refunded on Twitch: no longer entered`);
  changed();
}

// The dashboard's ✕ on one entry (a ticket is refunded)
async function removeEntry(id, eid) {
  const g = find(id);
  if (['done', 'canceled'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');
  const e = g.entries.find(x => x.id === eid);
  if (!e) throw bad('No such entry.', {}, 'giveawayNotFound');
  g.entries = g.entries.filter(x => x !== e);
  changed();
  if (e.redemptionId) {
    try { await deps.settle(e.rewardId, e.redemptionId, 'refund'); } catch (err) { console.error('[giveaway] Could not refund a ticket:', err.message); }
  }
  return view(g);
}

// ── Entries: keyword, and !我的抽獎券 ──
// A chatter's groups from their chat badges: subscriber/2xxx = Tier 2, 3xxx = Tier 3; a founder's tier
// isn't in the badge, nor is following: those ask Twitch
async function chatGroups(event, needed) {
  const badges = event.badges || [];
  const groups = new Set();
  for (const b of badges) {
    if (b.set_id === 'vip') groups.add('vip');
    if (b.set_id === 'subscriber') {
      const v = Number(b.id) || 0;
      groups.add(v >= 3000 ? 't3' : v >= 2000 ? 't2' : 't1');
    }
  }
  const founder = badges.some(b => b.set_id === 'founder');
  const ask = new Set([...needed].filter(x => x === 'follower' || (founder && ['t1', 't2', 't3'].includes(x))));
  if (ask.size && ![...needed].some(x => groups.has(x))) {
    for (const x of await deps.groupsOf(event.chatter_user_id, ask)) groups.add(x);
  }
  return groups;
}

function onChat(event) {
  const text = String(event?.message?.text || '').trim();
  if (!text) return;
  const word = text.split(/\s+/)[0].toLowerCase();
  const who = { userId: event.chatter_user_id, login: event.chatter_user_login, name: event.chatter_user_name || event.chatter_user_login };
  if (!who.userId || who.userId === deps.broadcasterId() || BOTS.has(String(who.login).toLowerCase())) return;
  const mine = data.settings.myTickets;
  if (mine.on && word === mine.name.toLowerCase()) return myTickets(who);
  for (const g of data.giveaways) {
    if (g.method !== 'keyword' || !collecting(g) || word !== g.keyword.text.toLowerCase()) continue;
    queued(g, () => takeKeyword(g, who, event)).catch(err => console.error('[giveaway] A keyword entry:', err.message));
  }
}

async function takeKeyword(g, who, event) {
  if (!collecting(g) || g.entries.some(e => e.userId === who.userId)) return;
  let groups;
  try { groups = await chatGroups(event, new Set(g.keyword.groups)); } catch (err) {
    console.error(`[giveaway] Could not check ${who.name} (keyword):`, err.message);
    return;   // they can type it again
  }
  if (!g.keyword.groups.some(x => groups.has(x))) return;
  g.entries.push({ id: newId('e'), ...who, ticket: 'keyword', groups: [...groups], at: Date.now() });
  changed();
  if (g.keyword.confirm) confirmLater(g, who.name);
}

function confirmLater(g, name) {
  let c = confirmations.get(g.id);
  if (!c) {
    c = { names: [], timer: null };
    confirmations.set(g.id, c);
  }
  c.names.push(name);
  if (c.timer) return;
  c.timer = setTimeout(() => {
    confirmations.delete(g.id);
    post(say('entered', { names: c.names.map(n => '@' + n).join(' '), n: countPeople(g) }));
  }, CONFIRM_MS);
  c.timer.unref?.();
}

function myTickets(who) {
  const last = askedMine.get(who.userId) || 0;
  if (Date.now() - last < MY_TICKETS_COOLDOWN_MS) return;
  askedMine.set(who.userId, Date.now());
  const parts = [];
  for (const g of data.giveaways) {
    if (g.method !== 'tickets' || !['open', 'closed', 'drawing'].includes(g.state)) continue;
    for (const t of g.tickets) {
      const n = g.entries.filter(e => e.ticket === t.id && e.userId === who.userId).length;
      if (n) parts.push(say('myTicket', { n, ticket: t.name }));
    }
  }
  post(parts.length ? say('myTickets', { name: who.name, list: parts.join(say('listSep')) }) : say('myTicketsNone', { name: who.name }));
}

// The command name and the keywords: the 🤖 bot's commands can't take them
function reserved() {
  const words = [data.settings.myTickets.name];
  for (const g of data.giveaways) if (g.method === 'keyword' && ['draft', 'open'].includes(g.state)) words.push(g.keyword.text);
  return words.map(w => w.toLowerCase() + ' ');   // with a space: only the word itself is taken (bot.js reservedBy)
}

function updateSettings(patch = {}) {
  const ov = data.settings.overlay;
  if (patch.overlay) {
    if (patch.overlay.volume !== undefined) ov.volume = int(patch.overlay.volume, 0, 100, 'volume');
    for (const k of SOUNDS) {
      const v = patch.overlay.sounds?.[k];
      if (v === undefined) continue;
      if (v !== BUILT_IN && v !== '' && !deps.soundFiles().includes(v)) throw bad(`${v} is not a sound in the alert-media folder`);
      ov.sounds[k] = v;
    }
    sendStage();
  }
  const m = data.settings.myTickets;
  if (patch.myTickets) {
    if (patch.myTickets.on !== undefined) m.on = !!patch.myTickets.on;
    if (patch.myTickets.name !== undefined) {
      const name = clean(patch.myTickets.name, 25);
      if (!name || /\s/.test(name)) throw bad('The command is one word.', {}, 'giveawayKeywordBad');
      m.name = name;
    }
  }
  changed();
  return status();
}

// ── The draw ──
// Each viewer in a prize's pool, with their weight: tickets of the pool's types, or (keyword) 1
const inPool = (g, prize, e) => g.method === 'tickets' ? prize.pool.includes(e.ticket) : e.groups.some(x => prize.pool.includes(x));

function poolOf(g, prize) {
  const forfeited = new Set(g.rounds.filter(r => r.prize === prize.id && r.forfeit).map(r => r.userId));
  const people = new Map();
  for (const e of g.entries) {
    if (!inPool(g, prize, e) || forfeited.has(e.userId)) continue;
    const p = people.get(e.userId) || { userId: e.userId, login: e.login, name: e.name, tickets: 0 };
    p.tickets++;
    people.set(e.userId, p);
  }
  return [...people.values()];
}

// A 🏆 winner's texts in this prize's pool (a draw's winner has the drawn ticket's own)
const textsOf = (g, prize, uid) => [...new Set(g.entries.filter(e => e.userId === uid && e.text && inPool(g, prize, e)).map(e => e.text))].join(' / ');

// The winners so far (not 🍀 LUCKY rounds, not forfeited)
const winnersOf = (g, prizeId) => g.rounds.filter(r => !r.lucky && !r.forfeit && (!prizeId || r.prize === prizeId));

function pick(pool, rand = crypto.randomInt) {
  const total = pool.reduce((n, p) => n + p.tickets, 0);
  let x = rand(total);
  for (const p of pool) { if (x < p.tickets) return p; x -= p.tickets; }
  return pool[pool.length - 1];
}

// One draw for a prize: a winner, or 🍀 LUCKY (someone who already won something here: shown, not
// given it; the streamer draws again when ready)
async function draw(id, prizeId, rand) {
  const g = find(id);
  if (!['closed', 'drawing'].includes(g.state)) throw bad('Close the giveaway first: the pools are fixed then.', {}, 'giveawayNotClosed');
  const prize = g.prizes.find(p => p.id === prizeId);
  if (!prize) throw bad('No such prize.', {}, 'giveawayNotFound');
  if (winnersOf(g, prize.id).length >= prize.winners) throw bad(`"${prize.name}" has all its winners.`, { name: prize.name }, 'giveawayPrizeFull');
  const pool = poolOf(g, prize);
  if (!pool.length) throw bad(`Nobody is left in the pool of "${prize.name}".`, { name: prize.name }, 'giveawayPoolEmpty');
  // its first draw: everyone who's in goes up first; Draw again (▶ Spin) plays it
  const onBoard = stage.show === 'board' && stage.id === g.id && stage.prize === prize.id;
  if (!onBoard && !g.rounds.some(r => r.prize === prize.id)) return showBoard(g, prize, pool);
  const p = pick(pool, rand);
  // the drawn ticket: one of theirs (each as likely), for its text
  const mine = g.entries.filter(e => e.userId === p.userId && inPool(g, prize, e));
  const ticket = mine.length > 1 ? mine[crypto.randomInt(mine.length)] : mine[0];
  const before = winnersOf(g).find(r => r.userId === p.userId);
  const round = {
    id: newId('r'), prize: prize.id, userId: p.userId, login: p.login, name: p.name, tickets: p.tickets,
    of: pool.reduce((n, x) => n + x.tickets, 0), people: pool.length, at: Date.now(),
    lucky: !!before, luckyWith: before ? before.prize : null, forfeit: false, repliedAt: null,
    ...(ticket?.text ? { text: ticket.text, entry: ticket.id } : {}),
  };
  g.rounds.push(round);
  g.state = 'drawing';
  changed();
  const had = round.lucky ? g.prizes.find(x => x.id === before.prize) : null;
  // pictures: the winner's, and the wheel's slices when they fit
  const ids = prize.game === 'wheel' && pool.length <= WHEEL_AVATARS ? pool.map(x => x.userId) : [p.userId];
  const pics = await avatarsOf(ids);
  round.avatar = pics[p.userId] || '';
  const show = {
    id: round.id, giveaway: g.name, prize: prize.name, game: prize.game, ms: LENGTH_MS[prize.length],
    entries: pool.map(x => ({ id: x.userId, name: x.name, tickets: x.tickets, avatar: pics[x.userId] || '' })),
    winner: p.userId, name: p.name, avatar: round.avatar, lucky: round.lucky, had: had ? had.name : '', text: round.text || '',
    seed: crypto.randomInt(2 ** 31), startedAt: Date.now(),
  };
  stage = { show: 'round', id: g.id, round: show };
  sendStage();
  save();
  if (round.lucky) {
    console.log(`[giveaway] 🍀 ${p.name} drawn again for "${prize.name}" (already won "${had ? had.name : '?'}")`);
  } else {
    console.log(`[giveaway] ${p.name} wins "${prize.name}" (${p.tickets} of ${round.of} tickets)`);
    // posted once the overlay shows who it is, so chat doesn't give it away
    const line = winnerLine(g, prize, p.name, round.text);
    const t = setTimeout(() => post(line), deps.revealDelay ? deps.revealDelay(show.ms) : show.ms + 800);
    t.unref?.();
  }
  return { round, giveaway: view(g) };
}

// Everyone in a prize's pool, on stream (by name, so each finds theirs); pictures when there aren't too many
async function showBoard(g, prize, pool) {
  const pics = pool.length <= BOARD_AVATARS ? await avatarsOf(pool.map(x => x.userId)) : {};
  stage = {
    show: 'board', id: g.id, prize: prize.id, round: null,
    board: boardOf(g.name, prize.name, prize.game, pool.map(x => ({ name: x.name, tickets: x.tickets, avatar: pics[x.userId] || '' }))),
  };
  sendStage();
  deps.toDashboards({ type: 'giveaways', status: status() });
  return { round: null, board: true, giveaway: view(g) };
}

const boardOf = (giveaway, prize, game, people) => ({
  giveaway, prize, game, people: people.sort((a, b) => a.name.localeCompare(b.name)), tickets: people.reduce((n, x) => n + x.tickets, 0),
});

// The winner's line: the giveaway's own (with {name} {prize} {text}) or the usual one; the ticket's text after it
function winnerLine(g, prize, name, text = '') {
  const line = g.texts.winner
    ? g.texts.winner.replace(/\{name\}/g, () => '@' + name).replace(/\{prize\}/g, () => prize.name)
    : say('winner', { name, prize: prize.name });
  if (/\{text\}/.test(line)) return line.replace(/\{text\}/g, () => text || '');
  return text ? line + say('winnerText', { text }) : line;
}
// The winner didn't answer in time: out of this prize's pool, and the prize gets another draw
function forfeit(id, roundId) {
  const g = find(id);
  const r = g.rounds.find(x => x.id === roundId);
  if (!r || r.lucky) throw bad('No such winner.', {}, 'giveawayNotFound');
  if (g.state !== 'drawing') throw bad('This giveaway is over.', {}, 'giveawayOver');
  r.forfeit = true;
  changed();
  return view(g);
}

// A winner said something in chat after being drawn: the reply check
function noteReply(event) {
  const uid = event?.chatter_user_id;
  if (!uid) return;
  let hit = false;
  for (const g of data.giveaways) {
    if (g.state !== 'drawing' || !g.replySeconds) continue;
    for (const r of g.rounds) if (r.userId === uid && !r.lucky && !r.forfeit && !r.repliedAt) { r.repliedAt = Date.now(); hit = true; }
  }
  if (hit) changed();
}

// ── For the dashboard ──
const countPeople = (g) => new Set(g.entries.map(e => e.userId)).size;

function view(g) {
  const tickets = g.tickets.map(t => ({
    ...t, entries: g.entries.filter(e => e.ticket === t.id).length,
    people: new Set(g.entries.filter(e => e.ticket === t.id).map(e => e.userId)).size,
  }));
  const prizes = g.prizes.map(p => {
    const pool = poolOf(g, p);
    return { ...p, poolPeople: pool.length, poolTickets: pool.reduce((n, x) => n + x.tickets, 0), won: winnersOf(g, p.id).length };
  });
  return {
    ...g, tickets, prizes, people: countPeople(g), refusedCount: g.refused.length,
    entries: g.entries, refused: g.refused.slice(-50), rounds: g.rounds,
  };
}

function status() {
  return {
    groups: GROUPS, games: GAMES, lengths: LENGTHS, live: deps.live(),
    settings: data.settings, soundFiles: deps.soundFiles(),
    stage: { show: stage.show, id: stage.id, prize: stage.prize || null },
    giveaways: data.giveaways.map(view),
  };
}

// ── On stream ──
let stage = { show: 'none', id: null, round: null };   // show: none | panel | board | round | summary
let testBoard = null;   // ▶ Test 🎰 / 🎡: the made-up people on its board, for ▶ Spin
let panelTimer = null;

async function avatarsOf(ids) {
  try {
    return await Promise.race([deps.avatars(ids), new Promise(r => setTimeout(() => r({}), 3000))]) || {};
  } catch { return {}; }
}

function panelOf(g) {
  return {
    name: g.name, method: g.method, state: g.state, keyword: g.keyword ? g.keyword.text : '',
    tickets: g.tickets.map(t => ({ name: t.name, cost: t.cost })),
    prizes: g.prizes.map(p => ({ name: p.name, winners: p.winners })),
    entries: g.entries.length, people: countPeople(g), closeAt: g.closeAt,
  };
}

function summaryOf(g) {
  const lucky = new Map();
  for (const r of g.rounds) if (r.lucky) lucky.set(r.userId, { name: r.name, n: (lucky.get(r.userId)?.n || 0) + 1 });
  return {
    name: g.name,
    prizes: g.prizes.map(p => ({ name: p.name, winners: winnersOf(g, p.id).map(r => ({ name: r.name, avatar: r.avatar || '' })) })),
    lucky: [...lucky.values()],
  };
}

// What the overlay shows now (also for an overlay opened mid-draw)
function stageView() {
  const base = { show: stage.show, settings: data.settings.overlay };
  if (stage.show === 'round' && stage.round) return { ...base, round: stage.round };
  if (stage.show === 'board' && stage.board) return { ...base, board: stage.board };
  const g = data.giveaways.find(x => x.id === stage.id);
  if (stage.show === 'panel' && g) return { ...base, panel: panelOf(g) };
  if (stage.show === 'summary' && g) return { ...base, summary: summaryOf(g) };
  return { show: 'none', settings: data.settings.overlay };
}

const sendStage = () => deps.toOverlays({ type: 'giveaway-stage', stage: stageView() });

// The running total on the panel: at most twice a second
function panelLater() {
  if (panelTimer) return;
  panelTimer = setTimeout(() => { panelTimer = null; if (stage.show === 'panel') sendStage(); }, 500);
  panelTimer.unref?.();
}

// The dashboard: a giveaway's panel or winners on stream, or nothing (Next after a card, Hide)
function setStage(id, show) {
  if (!['none', 'panel', 'summary'].includes(show)) throw bad('show must be none, panel or summary');
  if (show !== 'none') find(id);
  stage = { show, id: show === 'none' ? null : id, round: null };
  sendStage();
  deps.toDashboards({ type: 'giveaways', status: status() });
  return status();
}

// ▶ Test: a made-up draw on stream only — nothing saved, nothing posted. 🎰 / 🎡 show their board first;
// { spin: true } plays it (like Draw again)
function test({ game = 'reel', length = 'normal', lucky = false, spin = false } = {}) {
  const board = spin && stage.show === 'board' && !stage.id ? testBoard : null;
  if (spin && !board) throw bad('Nothing to spin.', {}, 'giveawayNoBoard');
  if (board) ({ game, length } = board);
  if (!GAMES.includes(game)) throw bad(`game must be one of ${GAMES.join(', ')}`);
  if (!LENGTHS.includes(length)) throw bad(`length must be one of ${LENGTHS.join(', ')}`);
  const entries = board ? board.entries : Array.from({ length: game === 'wheel' ? 12 : 30 }, (_, i) => ({
    id: 'test' + i, name: say('testName', { n: String(i + 1).padStart(2, '0') }), tickets: 1 + crypto.randomInt(5), avatar: '',
  }));
  if (!board && !lucky) {
    testBoard = { game, length, entries };
    stage = {
      show: 'board', id: null, prize: null, round: null,
      board: boardOf(say('testGiveaway'), say('testPrize'), game, entries.map(e => ({ name: e.name, tickets: e.tickets, avatar: '' }))),
    };
    sendStage();
    deps.toDashboards({ type: 'giveaways', status: status() });
    return { ok: true, board: true };
  }
  testBoard = null;
  const w = pick(entries.map(e => ({ ...e, userId: e.id })));
  stage = {
    show: 'round', id: null,
    round: {
      id: 'test' + Date.now(), test: true, giveaway: say('testGiveaway'), prize: say('testPrize'), game, ms: LENGTH_MS[length], entries,
      winner: w.id, name: w.name, avatar: '', lucky: !!lucky, had: lucky ? say('testPrize') : '',
      seed: crypto.randomInt(2 ** 31), startedAt: Date.now(),
    },
  };
  sendStage();
  deps.toDashboards({ type: 'giveaways', status: status() });
  return { ok: true };
}

// 👕 A VTube Studio cloth wheel (vts-outfits.js): { title, subtitle, entries: [{ id, name }], winner, ms } plays a 🎡 wheel
// and its card on this overlay; null takes it down. Only while the overlay shows nothing of a giveaway: false then.
function showWheel(opts) {
  if (!opts) {
    if (stage.show === 'round' && stage.round && stage.round.cloth) { stage = { show: 'none', id: null, round: null }; sendStage(); }
    return true;
  }
  if (stage.show !== 'none') return false;
  const w = opts.entries.find(e => e.id === opts.winner);
  stage = {
    show: 'round', id: null,
    round: {
      id: 'cloth' + Date.now(), cloth: true, giveaway: opts.subtitle || '', prize: opts.title || '', game: 'wheel', ms: opts.ms,
      entries: opts.entries.map(e => ({ id: e.id, name: e.name, tickets: 1, avatar: '' })),
      winner: opts.winner, name: w ? w.name : '', avatar: '', lucky: false, had: '',
      seed: crypto.randomInt(2 ** 31), startedAt: Date.now(),
    },
  };
  sendStage();
  return true;
}

function _reset() {
  data = blank();
  queues.clear();
  for (const c of confirmations.values()) clearTimeout(c.timer);
  confirmations.clear();
  askedMine.clear();
  stage = { show: 'none', id: null, round: null };
  testBoard = null;
}

module.exports = {
  init, status, create, update, remove, addTicket, updateTicket, removeTicket, addPrize, updatePrize, removePrize,
  open, close, finish, cancel, deleteRewards, setLive, autoClose, catchUp,
  onRedemption, onRedemptionUpdate, onChat, noteReply, removeEntry, isTicketReward, ticketRewardIds, reserved, updateSettings,
  draw, forfeit, poolOf, pick, GROUPS, setStage, stageView, test, showWheel, LENGTH_MS, _reset, _idle: (id) => queues.get(id) || Promise.resolve(),
};
