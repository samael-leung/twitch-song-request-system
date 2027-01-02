// server/giveaway.js
// 🎁 Giveaways (the 🎁 Giveaway tab). Two kinds, never mixed in one giveaway:
//   - keyword: within one stream; a viewer types the keyword in chat, once each;
//   - tickets: one stream or many (e.g. two weeks); viewers redeem ticket rewards (channel points),
//     each ticket type with its own accepted groups and a limit per viewer over the whole event.
// Viewer groups: follower, t1, t2, t3 (sub tiers), vip, mod — taken literally (a Tier 3 sub isn't in t1),
// checked once, when entering. While open, a ticket can gain groups, and lose one nobody in it has bought yet. A ticket from a viewer outside its groups, over its limit, or after the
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
// 🏆 Tournament (server/giveaway-cup.js has the rules): one run decides every winner of its prize. The map
// appears, Go for it! lets contestants swap places (!換 / !swap, at once on the map; a swap in the last 10 s adds
// 5 s, up to 30 s), then the rounds play one at a time when the streamer presses ▶ Next round. The prizes go by
// place (out in the same round shares one); an earlier winner there is 🍀 LUCKY and skipped. When the prizes run out
// inside a shared place, ▶ Tie breaker has those in it fight again on a map of their own, a round per press.
// A forfeit's place goes to the next in line (Draw), which can also need a tie breaker.
//
// 🧪 Dry run: one prize drawn with the entries as they are now, on a copy of the giveaway, shown only in a preview
// window (overlay/giveaway.html?preview, opened from the 🎁 tab). Nothing is saved or posted, and neither the
// event nor the stream overlay changes. One at a time; it ends when the preview window has been closed a while.
//
// Ticket rewards are made by the app (so it can refund and complete them), buyable only while live:
// paused when the stream ends or the giveaway closes. Several giveaways can be open at once.
// Kept in giveaways.json (written through a temp file); the dashboard gets every change.
// Twitch, chat and the stream state come in through init(deps), so tests use stand-ins.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { UserError } = require('./messages');
const Cup = require('./giveaway-cup');
const strings = require('../shared/i18n-viewer');

const FILE = process.env.GIVEAWAYS_FILE || path.join(__dirname, '..', 'giveaways.json');   // tests use a temp file
const GROUPS = ['follower', 't1', 't2', 't3', 'vip', 'mod'];
const METHODS = ['keyword', 'tickets'];
const GAMES = ['reel', 'wheel', 'tournament'];
const LENGTHS = ['short', 'normal', 'long'];
const LENGTH_MS = { short: 4000, normal: 7000, long: 12000 };   // how long a game takes, by its prize's length
const CUP_SOUNDS = ['hit', 'crit', 'clash', 'ko', 'whoosh', 'slash', 'crack', 'shatter', 'ding', 'dust', 'thud'];   // 🏆 the fights
const SOUNDS = ['tick', 'win', 'lucky', ...CUP_SOUNDS];   // each: built in, none ('') or a file in alert-media; one set for every giveaway
const BUILT_IN = '@built-in';
const WHEEL_AVATARS = 20;       // pictures on the wheel's slices up to this many people
const BOARD_AVATARS = 40;       // pictures on the board (everyone who's in) up to this many people
const NAME_MAX = 45;            // a ticket's name is its reward's title: Twitch's limit
const TEXT_MAX = 200;
const LIMIT_MAX = 1000;
const WINNERS_MAX = 100;
const CONFIRM_MS = 10 * 1000;   // keyword entries are confirmed in chat together, at most this often
const MY_TICKETS_COOLDOWN_MS = 30 * 1000;   // per viewer
const SWAP_WORDS = ['!換', '!swap'];
const LATE_MS = 10 * 1000;      // 🏆 a swap this close to the end of Go for it!…
const EXTEND_MS = 5 * 1000;     // …adds this much…
const EXTEND_MAX_MS = 30 * 1000; // …up to this much in all
const GO_MIN = 30;              // Go for it! at least this long: viewers see the stream seconds late
const BYES_MS = 1500;           // a round's byes move on before its first fight
const TIE_LEAD_MS = 2000;       // 🏆 a tie breaker's map shows this long before its first round
const BGM_VOLUME = 30;          // 🏆 a tournament's YouTube music: its volume until changed (0–100)
const INTRO = { prelim: [800, 25000, 25000], plain: [400, 6000, 12000] };
// 🏆 the entry roll on Start, before the map: everyone with their tickets, rolling up like end credits.
// Up to 32 in one column, more in up to 4; each line takes ROLL.line ms, plus the time to cross the screen
const ROLL = { line: 450, base: 6000, perCol: 32 };
const rollCols = n => Math.min(4, Math.max(1, Math.ceil(n / ROLL.perCol)));
function rollOf(n, at) {
  const cols = rollCols(n);
  return { at, ms: ROLL.base + Math.ceil(n / cols) * ROLL.line, cols, done: false };
}   // 🏆 the players' intro: per card, at least, at most (ms)
// 🏆 The preliminary on stream: a moment first, then 8 fights at a time (a batch each), a pause between its rounds, a moment after
const PRE = { lead: 1500, batch: 8, batchMs: 3000, gap: 2000, tail: 1500 };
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
  toPreview: () => {},                        // (msg) → 🧪 the dry run's preview window
  avatars: async () => ({}),                  // (userIds) → { id: profile picture URL }
  soundFiles: () => [],                       // the sounds in alert-media, for the overlay's sounds
  now: () => Date.now(),
};
let closeTimer = null;
const queues = new Map();       // giveaway id → promise chain (entries handled one at a time: limits hold)
const confirmations = new Map(); // giveaway id → { names: [], timer }
const askedMine = new Map();    // viewer id → when they last asked for their tickets

function blank() {
  return {
    nextId: 1, giveaways: [],
    settings: { myTickets: { on: true, name: '!我的抽獎券' }, tournament: { goSeconds: 60, swapCap: 2, previous: 'join' }, overlay: { volume: 80, sounds: Object.fromEntries(SOUNDS.map(k => [k, BUILT_IN])) } },
  };
}

function load() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const out = { ...blank(), ...saved };
    out.settings = { ...blank().settings, ...(saved.settings || {}) };
    out.settings.myTickets = { ...blank().settings.myTickets, ...(out.settings.myTickets || {}) };
    out.settings.tournament = { ...blank().settings.tournament, ...(out.settings.tournament || {}) };
    out.settings.tournament.goSeconds = Math.max(GO_MIN, out.settings.tournament.goSeconds);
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
  resumeCups();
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

// While open, only the limit and the groups can change: a group can be added any time, and taken out only while
// nobody in it has bought this ticket (nor is one of this ticket's still waiting to be checked)
function updateTicket(id, tid, t = {}) {
  const g = find(id);
  const ticket = g.tickets.find(x => x.id === tid);
  if (!ticket) throw bad('No such ticket.', {}, 'giveawayNotFound');
  if (!editable(g)) {
    if (!collecting(g) || Object.keys(t).some(k => k !== 'limit' && k !== 'groups')) throw locked();
    if (t.groups !== undefined) {
      const gone = ticket.groups.filter(x => !groupsList(t.groups).includes(x));
      if (gone.some(x => usedGroups(g, ticket).includes(x))) throw bad('Someone in that group already has this ticket.', {}, 'giveawayGroupUsed');
      if (gone.length && g.unchecked.some(u => u.ticket === ticket.id)) throw bad('Some of these tickets are still waiting to be checked.', {}, 'giveawayGroupWaiting');
    }
  }
  applyTicket(ticket, t);
  changed();
  return ticket;
}

// The groups the people who bought this ticket were in (when they bought it)
const usedGroups = (g, t) => GROUPS.filter(x => g.entries.some(e => e.ticket === t.id && (e.groups || []).includes(x)));

function removeTicket(id, tid) {
  const g = find(id);
  if (!editable(g)) throw locked();
  g.tickets = g.tickets.filter(x => x.id !== tid);
  for (const p of g.prizes) p.pool = p.pool.filter(x => x !== tid);
  changed();
  return view(g);
}

// Prizes: { name, pool: ticket ids (tickets) or groups (keyword), winners, game, length, bgm, bgmVolume }
// 🏆 bgm: a YouTube link played under the whole tournament on the overlay (looped, at bgmVolume) until it's hidden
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
  if (p.game !== undefined) {
    if (!GAMES.includes(p.game)) throw bad(`game must be one of ${GAMES.join(', ')}`);
    if (p.game !== prize.game && g.cups?.[prize.id]) throw bad('This prize\'s tournament has started.', {}, 'giveawayCupOn');
    prize.game = p.game;
  }
  if (p.length !== undefined) { if (!LENGTHS.includes(p.length)) throw bad(`length must be one of ${LENGTHS.join(', ')}`); prize.length = p.length; }
  if (p.bgm !== undefined) {
    const link = clean(p.bgm, 300);
    if (link && !youtubeId(link)) throw bad('That isn\'t a YouTube video link.', {}, 'giveawayBgmBad');
    prize.bgm = link;
  }
  if (p.bgmVolume !== undefined) prize.bgmVolume = int(p.bgmVolume, 0, 100, 'bgmVolume');
}

// An 11-character YouTube video id from a youtu.be / youtube.com (watch, shorts, live, embed) link, or null
// (as leihu.js videoId)
function youtubeId(url) {
  let u;
  try { u = new URL(url.includes('://') ? url : 'https://' + url); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com') {
    const m = u.pathname.match(/^\/(shorts|live|embed)\/([^/]+)/);
    id = m ? m[2] : u.searchParams.get('v');
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
}

// 🏆 What the overlay plays under a tournament: { id, volume }, or null
const bgmOf = (prize) => (prize.bgm && youtubeId(prize.bgm) ? { id: youtubeId(prize.bgm), volume: prize.bgmVolume ?? BGM_VOLUME } : null);

// The pool is fixed once open; the name, winners, game and length can change until it's drawn
function updatePrize(id, pid, p = {}) {
  const g = find(id);
  const prize = g.prizes.find(x => x.id === pid);
  if (!prize) throw bad('No such prize.', {}, 'giveawayNotFound');
  if (['done', 'canceled'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');
  if (!editable(g) && p.pool !== undefined) throw locked();
  applyPrize(g, prize, p);
  changed();
  // its tournament on stream: the music changes now
  if ((p.bgm !== undefined || p.bgmVolume !== undefined) && stage.id === g.id && (stage.cup === pid || stage.round?.bgm)) {
    if (stage.round?.bgm) stage.round.bgm = bgmOf(prize);
    sendStage();
  }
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
async function remove(id) {
  const g = find(id);
  if (!['draft', 'done', 'canceled'].includes(g.state)) throw bad('Cancel or finish the giveaway first.', {}, 'giveawayStillOn');
  if (unsettled(g)) {   // its record is what lets ↻ Try again refund them (N01)
    throw bad('Some tickets aren\'t refunded or marked on Twitch yet: press ↻ Try again first.', {}, 'giveawayUnsettled');
  }
  // S10: ticket rewards still on Twitch may hold tickets the app never saw; without the giveaway nothing would
  // refund them. Checked first, as 🗑 does.
  await takeAllWaiting(g);
  if (unsettled(g)) {
    throw bad('Some tickets aren\'t refunded or marked on Twitch yet: press ↻ Try again first.', {}, 'giveawayUnsettled');
  }
  if (!data.giveaways.includes(g)) return status();   // removed meanwhile (a second click)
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
  if (Object.values(g.cups || {}).some(c => c.phase !== 'done')) throw bad('A tournament is still on.', {}, 'giveawayCupOn');
  g.state = 'done';
  g.endedAt = Date.now();
  if (stage.id === g.id && stage.show === 'panel') stage = { show: 'none', id: null, round: null }, sendStage();
  changed();
  await queues.get(g.id);   // a ticket still being checked sees the end first (O09)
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
  for (const pid of Object.keys(g.cups || {})) stopTimer(g.id + ':' + pid);
  if (stage.id === g.id) stage = { show: 'none', id: null, round: null }, sendStage();
  changed();
  if (g.method === 'tickets') await syncRewards(g);
  await queues.get(g.id);   // a ticket still being checked is refunded, not entered (O09)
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
      if (goneOnTwitch(err)) { e.settled = 'twitch'; continue; }
      failed++;
      console.error('[giveaway] Could not settle a ticket:', err.message);
    }
  }
  const left = [];
  for (const u of g.unchecked) {   // never checked: refunded, whatever the end
    try { await deps.settle(u.rewardId, u.redemptionId, 'refund'); } catch (err) {
      if (goneOnTwitch(err)) continue;
      left.push(u);
      failed++;
    }
  }
  g.unchecked = left;
  g.settleFailed = failed;
  changed();
}

// Nothing left to do on Twitch: done or refunded there already, or its reward was deleted there (N13: ticket
// rewards are always the app's own, and redemptions.js asks Twitch afresh before saying "not manageable")
const goneOnTwitch = (err) => ['redemptionHandled', 'redemptionNotManageable'].includes(err.messageCode);

// T05: what's left to settle on Twitch (a refund or done that failed, or one cut off by a restart: N01);
// tried again on catch-up
const owed = (r) => r.refundFailed || r.refunding;
const unsettled = (g) => g.method === 'tickets'
  && (g.refused.some(owed) || (['done', 'canceled'].includes(g.state) && (g.unchecked.length || g.entries.some(e => !e.settled))));

async function retryRefused(g) {
  for (const r of g.refused.filter(owed)) {
    try { await deps.settle(r.rewardId, r.redemptionId, 'refund'); delete r.refundFailed; delete r.refunding; } catch (err) {
      if (goneOnTwitch(err)) { delete r.refundFailed; delete r.refunding; } else { r.refundFailed = true; delete r.refunding; }
    }
  }
  changed();
}

// The ticket rewards of an ended giveaway, off Twitch
async function deleteRewards(id) {
  const g = find(id);
  if (!['done', 'canceled'].includes(g.state)) throw bad('Finish or cancel the giveaway first.', {}, 'giveawayStillOn');
  if (unsettled(g)) {
    throw bad('Some tickets aren\'t refunded or marked on Twitch yet: press ↻ Try again first.', {}, 'giveawayUnsettled');
  }
  await takeAllWaiting(g);
  if (unsettled(g)) {
    throw bad('Some tickets aren\'t refunded or marked on Twitch yet: press ↻ Try again first.', {}, 'giveawayUnsettled');
  }
  for (const t of g.tickets) {
    if (!t.rewardId) continue;
    try { await deps.deleteReward(t.rewardId); t.rewardId = ''; t.deleted = true; } catch (err) {
      throw bad(`Twitch did not delete "${t.name}": ${err.message}`, { name: t.name, message: err.message }, 'giveawayDeleteFailed');
    }
  }
  changed();
  return view(g);
}

// R01: tickets the app never saw (bought while it was closed), on a giveaway's ticket rewards still on Twitch, go
// through first (refunded, as it has ended); once the reward or the giveaway is gone they can't be. Throws when
// a list can't be read: then nothing is deleted.
async function takeAllWaiting(g) {
  for (const t of g.tickets) {
    if (!t.rewardId) continue;
    try { await takeWaiting(g, t); } catch (err) {
      throw bad(`Couldn't read the waiting "${t.name}" tickets on Twitch: ${err.message}`, { name: t.name, message: err.message }, 'giveawayWaitingUnread');
    }
  }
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
// Every ticket reward, also ones deleted since (their buys are still in the chat log): not "to announce" there
const ticketRewardIds = () => [...new Set(data.giveaways.flatMap(g => [...g.tickets, ...g.entries, ...g.refused, ...g.unchecked]
  .map(x => x.rewardId).filter(Boolean)))];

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

const OLD_TICKET_MS = 24 * 60 * 60 * 1000;
async function takeTicket(g, t, event) {
  if (handled(g, event.id)) return;
  const who = { userId: event.user_id, login: event.user_login, name: event.user_name || event.user_login };
  const at = Date.parse(event.redeemed_at) || Date.now();
  const refuse = async (why, params) => {
    // refunding: saved before Twitch is asked, so a restart in between still owes it (N01)
    g.refused.push({ redemptionId: event.id, rewardId: t.rewardId, ticket: t.id, ...who, at, why, refunding: true });
    changed();
    const r = g.refused.at(-1);
    try { await deps.settle(t.rewardId, event.id, 'refund'); delete r.refunding; } catch (err) {
      delete r.refunding;
      if (!goneOnTwitch(err)) {
        r.refundFailed = true;   // tried again on catch-up (T05); chat isn't told it was refunded
        changed();
        console.error('[giveaway] Could not refund a ticket (tried again later):', err.message);
        return;
      }
    }
    changed();
    // A ticket from long ago on a giveaway that has ended (found by a catch-up, say the first start after an
    // update; S07): refunded without a line in chat out of nowhere
    const old = ['done', 'canceled'].includes(g.state) && Date.now() - at > OLD_TICKET_MS;
    if (!old) post(say('refused.' + why, { name: who.name, ticket: t.name, ...params }));
    console.log(`[giveaway] Refunded "${t.name}" for ${who.name}: ${why}${old ? ' (old: not said in chat)' : ''}`);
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
  const stillIn = collecting(g) || (['closed', 'drawing'].includes(g.state) && g.closedAt && at <= g.closedAt);
  if (!stillIn) return refuse('closed');   // ended while Twitch was asked (O09)
  if (!t.groups.some(x => groups.has(x))) return refuse('groups', { groups: t.groups.map(x => say('group.' + x)).join(say('groupSep')) });
  const text = clean(event.user_input, TEXT_MAX);   // a ticket that asks for text (askText)
  g.entries.push({ id: newId('e'), ...who, ticket: t.id, rewardId: t.rewardId, redemptionId: event.id, groups: [...groups], at, ...(text ? { text } : {}) });
  changed();
}

// Redemptions that came in while the app was closed or Twitch was out of reach, and ones that
// couldn't be checked: on start and after reconnecting
let catchingUp = Promise.resolve();
function catchUp() {
  const run = catchingUp.then(catchUpOnce);
  catchingUp = run.catch(() => {});
  return run;
}

async function catchUpOnce() {
  await autoClose();
  for (const g of data.giveaways.filter(unsettled)) {
    await retryRefused(g);
    if (g.state === 'done') await settleAll(g, 'done');
    else if (g.state === 'canceled') await settleAll(g, 'refund');
  }
  // Every giveaway whose ticket rewards are still on Twitch, ended ones too (R01): a ticket bought while the app
  // was closed is entered if it still can be, refunded if not ("after the close")
  for (const g of data.giveaways) {
    if (g.method !== 'tickets') continue;
    for (const t of g.tickets) {
      if (!t.rewardId) continue;
      try { await takeWaiting(g, t); } catch (err) {
        console.error(`[giveaway] Could not read the waiting "${t.name}" tickets:`, err.message);
        // its unchecked ones stay for the next try (N01)
      }
    }
    changed();
  }
}

// Twitch's waiting list for one ticket reward: the ones not handled yet go through takeTicket, and so do the
// unchecked ones (checked again). Throws when the list can't be read; nothing changes then.
async function takeWaiting(g, t) {
  const retry = g.unchecked.filter(u => u.ticket === t.id).map(u => u.redemptionId);
  const waiting = await deps.unfulfilled(t.rewardId);
  // read: the ones still waiting on Twitch are in `waiting` and checked again below. Only the ones that were
  // unchecked before the read: one that failed its check meanwhile isn't in the list it read (R02).
  g.unchecked = g.unchecked.filter(u => u.ticket !== t.id || !retry.includes(u.redemptionId));
  for (const ev of waiting) {
    if (handled(g, ev.id) && !retry.includes(ev.id)) continue;
    await queued(g, () => takeTicket(g, t, ev));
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
  if (e.redemptionId) {
    // Owed from the start (R08, like a refusal): a catch-up meanwhile, or a restart, doesn't enter it again from
    // Twitch's waiting list. Kept once refunded too (a catch-up may have read the list before the refund went
    // through); not refunded (N01): ↻ Try again / catch-up refunds it.
    const r = { redemptionId: e.redemptionId, rewardId: e.rewardId, ticket: e.ticket, userId: e.userId, login: e.login, name: e.name, at: e.at, why: 'removed', refunding: true };
    g.refused.push(r);
    changed();
    let failed = false;
    try { await deps.settle(e.rewardId, e.redemptionId, 'refund'); } catch (err) {
      if (!goneOnTwitch(err)) {
        failed = true;
        console.error('[giveaway] Could not refund a removed ticket (tried again later):', err.message);
      }
    }
    delete r.refunding;
    if (failed) r.refundFailed = true;
  }
  changed();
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
    if (b.set_id === 'moderator') groups.add('mod');
    if (b.set_id === 'subscriber') {
      const v = Number(b.id) || 0;
      groups.add(v >= 3000 ? 't3' : v >= 2000 ? 't2' : 't1');
    }
  }
  const founder = badges.some(b => b.set_id === 'founder');
  // Asked even when a badge already lets them in: a prize drawn from 追隨者 only must find a subscriber who follows
  // (T08), and a founder who is also a VIP still gets their tier
  const ask = new Set([...needed].filter(x => !groups.has(x) && (x === 'follower' || (founder && ['t1', 't2', 't3'].includes(x)))));
  if (ask.size) {
    try {
      for (const x of await deps.groupsOf(event.chatter_user_id, ask)) groups.add(x);
    } catch (err) {
      // Twitch didn't answer: a badge that already lets them in is enough to enter (N06), without 追隨者
      if (![...needed].some(x => groups.has(x))) throw err;
      console.error('[giveaway] Could not ask Twitch about a chatter (entered by their badges):', err.message);
    }
  }
  return groups;
}

function onChat(event) {
  const text = String(event?.message?.text || '').trim();
  if (!text) return;
  const word = text.split(/\s+/)[0].toLowerCase();
  const who = { userId: event.chatter_user_id, login: event.chatter_user_login, name: event.chatter_user_name || event.chatter_user_login };
  if (!who.userId || who.userId === deps.broadcasterId() || BOTS.has(String(who.login).toLowerCase())) return;
  if (SWAP_WORDS.includes(word)) return onSwap(who);
  const mine = data.settings.myTickets;
  if (mine.on && word === mine.name.toLowerCase()) return myTickets(who);
  for (const g of data.giveaways) {
    if (g.method !== 'keyword' || !collecting(g) || word !== g.keyword.text.toLowerCase()) continue;
    const at = Date.now();   // typed now: counts if before the close, however long the check takes (T07)
    queued(g, () => takeKeyword(g, who, event, at)).catch(err => console.error('[giveaway] A keyword entry:', err.message));
  }
}

const inTime = (g, at) => collecting(g) || (['closed', 'drawing'].includes(g.state) && g.closedAt && at <= g.closedAt);

async function takeKeyword(g, who, event, at = Date.now()) {
  if (!inTime(g, at) || g.entries.some(e => e.userId === who.userId)) return;
  let groups;
  try { groups = await chatGroups(event, new Set(g.keyword.groups)); } catch (err) {
    console.error(`[giveaway] Could not check ${who.name} (keyword):`, err.message);
    return;   // they can type it again
  }
  if (!inTime(g, at) || g.entries.some(e => e.userId === who.userId)) return;   // canceled meanwhile
  if (!g.keyword.groups.some(x => groups.has(x))) return;
  g.entries.push({ id: newId('e'), ...who, ticket: 'keyword', groups: [...groups], at });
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
  if (data.giveaways.some(g => !['done', 'canceled'].includes(g.state) && g.prizes.some(p => p.game === 'tournament'))) words.push(...SWAP_WORDS);
  return words.map(w => w.toLowerCase() + ' ');   // with a space: only the word itself is taken (bot.js reservedBy)
}

function updateSettings(patch = {}) {
  const ov = data.settings.overlay;
  if (patch.tournament) {
    const t = data.settings.tournament;
    if (patch.tournament.goSeconds !== undefined) t.goSeconds = int(patch.tournament.goSeconds, GO_MIN, 600, 'goSeconds');
    if (patch.tournament.previous !== undefined) {
      if (!['join', 'out'].includes(patch.tournament.previous)) throw bad('previous must be join or out');
      t.previous = patch.tournament.previous;
    }
    if (patch.tournament.swapCap !== undefined) t.swapCap = int(patch.tournament.swapCap, 0, 20, 'swapCap');
  }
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
// A draw on its way, per giveaway (T27): a second ▶ (a double click, or while the wheel turns) is refused
const drawing = new Map();   // giveaway id → until (ms); Infinity while the draw itself runs

async function draw(id, prizeId, rand) {
  const g = find(id);
  if (!['closed', 'drawing'].includes(g.state)) throw bad('Close the giveaway first: the pools are fixed then.', {}, 'giveawayNotClosed');
  if ((drawing.get(g.id) || 0) > Date.now()) throw bad('The last draw is still playing.', {}, 'giveawayDrawBusy');
  drawing.set(g.id, Infinity);
  let until = 0;
  try {
    await queues.get(g.id);   // entries typed before the close, still being checked, are in first (T07)
    if (!['closed', 'drawing'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');   // ended meanwhile (N04)
    const out = await drawOnce(g, prizeId, rand);
    if (out && out.round && out.showMs) until = Date.now() + out.showMs;
    if (out) delete out.showMs;
    return out;
  } finally {
    drawing.set(g.id, until);
  }
}

async function drawOnce(g, prizeId, rand) {
  const prize = g.prizes.find(p => p.id === prizeId);
  if (!prize) throw bad('No such prize.', {}, 'giveawayNotFound');
  if (winnersOf(g, prize.id).length >= prize.winners) throw bad(`"${prize.name}" has all its winners.`, { name: prize.name }, 'giveawayPrizeFull');
  if (prize.game === 'tournament') return cupDraw(g, prize, rand);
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
  if (g.state !== 'drawing') {   // canceled or finished while the pictures loaded (N04): no winner, nothing on stream
    g.rounds = g.rounds.filter(r => r !== round);
    changed();
    throw bad('This giveaway is over.', {}, 'giveawayOver');
  }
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
  const showMs = deps.revealDelay ? deps.revealDelay(show.ms) : show.ms + 800;   // the next ▶ waits for this one (T27)
  if (round.lucky) {
    console.log(`[giveaway] 🍀 ${p.name} drawn again for "${prize.name}" (already won "${had ? had.name : '?'}")`);
  } else {
    console.log(`[giveaway] ${p.name} wins "${prize.name}" (${p.tickets} of ${round.of} tickets)`);
    // posted once the overlay shows who it is, so chat doesn't give it away
    const line = winnerLine(g, prize, p.name, round.text);
    const t = setTimeout(() => post(line), showMs);
    t.unref?.();
  }
  return { round, giveaway: view(g), showMs };
}

// Everyone in a prize's pool, on stream (by name, so each finds theirs); pictures when there aren't too many
async function showBoard(g, prize, pool) {
  const pics = pool.length <= BOARD_AVATARS ? await avatarsOf(pool.map(x => x.userId)) : {};
  // canceled or finished while the pictures loaded (N04): nothing on stream
  if (!['closed', 'drawing'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');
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

// ── 🏆 Tournament ──
// A run: { g, prize, cup, test }. The ▶ Test run lives here only: nothing saved, nothing posted.
let testRun = null;
const cupTimers = new Map();   // 'giveaway id:prize id' → the end of Go for it!, or of the round being played
const keyOf = (run) => run.g.id + ':' + run.prize.id;
const now = () => deps.now();
const fightMs = (prize) => deps.fightMs ? deps.fightMs(LENGTH_MS[prize.length]) : LENGTH_MS[prize.length];

function runOf(id, prizeId) {
  if (id === 'dry') {
    if (!dry?.run) throw bad('The dry run is over.', {}, 'giveawayNoDryRun');
    return dry.run;
  }
  if (id === 'test') {
    if (!testRun) throw bad('No such giveaway.', {}, 'giveawayNotFound');
    return testRun;
  }
  const g = find(id);
  const prize = g.prizes.find(p => p.id === prizeId);
  if (!prize) throw bad('No such prize.', {}, 'giveawayNotFound');
  if (prize.game !== 'tournament') throw bad('This prize isn\'t a tournament.', {}, 'giveawayNotCup');
  return { g, prize, cup: g.cups?.[prize.id] || null };
}

function cupNeeded(run) {
  if (!run.cup) throw bad('Start the tournament first.', {}, 'giveawayCupNotStarted');
  return run.cup;
}

function stopTimer(key) {
  clearTimeout(cupTimers.get(key));
  cupTimers.delete(key);
}

function schedule(run) {
  const key = keyOf(run);
  stopTimer(key);
  const c = run.cup;
  let at = null;
  let fn = null;
  if (c.phase === 'map' && c.roll && !c.roll.done) { at = c.roll.at + c.roll.ms; fn = () => rollEnded(run); }
  else if (c.phase === 'go' && !c.warned && c.goEndsAt - now() > LATE_MS) { at = c.goEndsAt - LATE_MS; fn = () => goSoon(run); }
  else if (c.phase === 'go') { at = c.goEndsAt; fn = () => goEnded(run); }
  else if (c.playing) { at = c.playing.endsAt; fn = () => roundShown(run); }
  else if (c.phase === 'fight' && c.prelimShow && !c.prelimShow.done) { at = c.prelimShow.at + c.prelimShow.ms; fn = () => prelimEnded(run); }
  else if (c.phase === 'fight' && c.intro && !c.intro.done) { at = c.intro.at + c.intro.ms; fn = () => introEnded(run); }
  else if (c.tie?.cup?.playing) { at = c.tie.cup.playing.endsAt; fn = () => tieShown(run); }
  if (!fn) return;
  const t = setTimeout(() => {
    cupTimers.delete(key);
    try { fn(); } catch (err) { console.error('[giveaway] Tournament:', err.message); }
  }, deps.timerMs ? deps.timerMs(Math.max(0, at - now())) : Math.max(0, at - now()));   // tests: at once
  t.unref?.();
  cupTimers.set(key, t);
}

// After a restart: Go for it! and a round being played carry on (or end, if their time passed)
function resumeCups() {
  for (const key of [...cupTimers.keys()]) stopTimer(key);
  for (const g of data.giveaways) {
    for (const [pid, cup] of Object.entries(g.cups || {})) {
      const prize = g.prizes.find(p => p.id === pid);
      if (prize && (cup.phase !== 'done' || cup.tie?.cup?.playing)) schedule({ g, prize, cup });
    }
  }
}

// Saved and sent to the dashboard at most twice a second (swaps can come fast); the overlay gets every one
let soonTimer = null;
function soon() {
  if (soonTimer) return;
  soonTimer = setTimeout(() => { soonTimer = null; save(); deps.toDashboards({ type: 'giveaways', status: status() }); }, 500);
  soonTimer.unref?.();
}

function touch(run, quick = false) {
  if (run.dry) return sendDry();
  if (run.test) deps.toDashboards({ type: 'giveaways', status: status() });
  else if (quick) soon();
  else changed();
  if (stage.show === 'cup' && stage.id === run.g.id && stage.cup === run.prize.id) sendStage();
}

function showCup(run) {
  putStage(run, { show: 'cup', id: run.g.id, cup: run.prize.id, round: null });
  if (!run.dry) deps.toDashboards({ type: 'giveaways', status: status() });
}

// Who already won another prize of this giveaway
const earlierOf = (g, prize) => new Set(winnersOf(g).filter(r => r.prize !== prize.id).map(r => r.userId));

async function newCup(run, pool, rand) {
  const { g, prize } = run;
  const earlier = earlierOf(g, prize);
  const { swapCap: cap } = data.settings.tournament;
  const people = Cup.deal(pool).map(p => ({ ...p, swaps: Math.min(p.tickets, cap), lucky: earlier.has(p.userId), avatar: '' }));
  const map = Cup.build(people, rand);   // the whole field: with more than 32, the preliminary is split off at lock()
  const pics = run.test && !run.dry ? {} : await avatarsOf(people.map(p => p.userId));   // also the preliminary's, for the players' intro
  for (const p of people) p.avatar = pics[p.userId] || '';
  return {
    id: run.test ? 'test' + now() : newId('c'), phase: 'map', at: now(), people, ...map,
    of: pool.reduce((n, p) => n + p.tickets, 0), goEndsAt: null, goLimitAt: null, swaps: [],
    rounds: null, shown: 0, playing: null, places: null, tie: null, ties: [],
    roll: rollOf(people.length, now()),   // the entry roll first: everyone can check they're in
  };
}

// 🏆 Start: the map on stream. Started already: shown again.
async function cupStart(id, prizeId, rand = crypto.randomInt) {
  const run = runOf(id, prizeId);
  const { g, prize } = run;
  if (!run.test && !['closed', 'drawing'].includes(g.state)) throw bad('Close the giveaway first: the pools are fixed then.', {}, 'giveawayNotClosed');
  if (!run.cup) {
    let pool = poolOf(g, prize);
    if (data.settings.tournament.previous === 'out') {
      const earlier = earlierOf(g, prize);
      pool = pool.filter(p => !earlier.has(p.userId));
    }
    if (!pool.length) throw bad(`Nobody is left in the pool of "${prize.name}".`, { name: prize.name }, 'giveawayPoolEmpty');
    const cup = await newCup(run, pool, rand);
    // canceled or finished while the pictures loaded (N04): it stays so, nothing on stream
    if (!run.test && !['closed', 'drawing'].includes(g.state)) throw bad('This giveaway is over.', {}, 'giveawayOver');
    run.cup = cup;
    g.cups = g.cups || {};
    g.cups[prize.id] = run.cup;
    g.state = 'drawing';
    changed();
    schedule(run);   // the entry roll's end
    const c = run.cup;
    console.log(`[giveaway] 🏆 "${prize.name}": ${c.people.length} people${c.prelim ? ` (${c.prelim.to} on the map)` : ''}, a map of ${c.size}`);
  }
  showCup(run);
  return run.test ? { ok: true } : view(g);
}

// ▶ Go for it!: swaps for the set time
function cupGo(id, prizeId) {
  const run = runOf(id, prizeId);
  const c = cupNeeded(run);
  if (c.phase !== 'map') throw bad('Go for it! is only before the first fight.', {}, 'giveawayCupStarted');
  if (c.roll) c.roll.done = true;   // pressed during the entry roll: it ends
  c.phase = 'go';
  c.goEndsAt = now() + data.settings.tournament.goSeconds * 1000;
  c.goLimitAt = c.goEndsAt + EXTEND_MAX_MS;
  c.warned = false;
  schedule(run);
  if (!run.test) post(say('cupGoOpen', { prize: run.prize.name, s: data.settings.tournament.goSeconds }));
  touch(run);
  if (run.test) testSwaps(run);
  return run.test ? { ok: true } : view(run.g);
}

// 10 s left: chat hears it before the stream shows it
function goSoon(run) {
  const c = run.cup;
  if (c.phase !== 'go') return;
  c.warned = true;
  if (!run.test) post(say('cupGoSoon', { prize: run.prize.name }));
  schedule(run);
}

function goEnded(run) {
  const c = run.cup;
  if (c.phase !== 'go') return;
  if (now() < c.goEndsAt - 50) return schedule(run);   // extended meanwhile
  lock(run);
  touch(run);
}

// The places are final: every fight's result is known here (and only shown round by round). With more than 32, the
// whole field's early rounds become the preliminary, played on stream now; then the players' intro.
function lock(run) {
  const c = run.cup;
  c.phase = 'fight';
  const all = Cup.play(c.people, c.slots, 1, crypto.randomInt);
  const old = !!c.prelim;   // started before the preliminary came on stream: it was fought off stream at the start
  if (old) c.rounds = all;
  else Object.assign(c, Cup.prelim(c.people, c, all));
  c.shown = 0;
  c.intro = null;
  if (!old && c.prelim) {
    c.prelimShow = { at: now(), ...prelimTimes(c.prelim), done: false };
  } else startIntro(c);
  schedule(run);
}

// When each preliminary fight starts (ms after the start; null for a bye), and how long it all takes
function prelimTimes(pre) {
  let t = PRE.lead;
  const times = pre.rounds.map((r, i) => {
    let n = 0;
    const at = r.matches.map(m => (m.fight ? t + Math.floor(n++ / PRE.batch) * PRE.batchMs : null));
    t += Math.ceil(n / PRE.batch) * PRE.batchMs + (i < pre.rounds.length - 1 ? PRE.gap : 0);
    return at;
  });
  return { times, ms: t + PRE.tail };
}

function startIntro(c) {
  const [per, min, max] = c.prelim ? INTRO.prelim : INTRO.plain;
  c.intro = { at: now(), ms: Math.min(max, Math.max(min, c.slots.filter(Boolean).length * per)), done: false };
}

// The preliminary has been played on stream (or skipped): the players' intro
function prelimEnded(run) {
  const c = run.cup;
  if (!c.prelimShow || c.prelimShow.done) return;
  c.prelimShow.done = true;
  startIntro(c);
  schedule(run);
  touch(run);
}

// The players' intro is over: what the preliminary showed goes on the map
// The entry roll is over: the map
function rollEnded(run) {
  const c = run.cup;
  if (!c.roll || c.roll.done) return;
  c.roll.done = true;
  touch(run);
}

function introEnded(run) {
  const c = run.cup;
  if (!c.intro || c.intro.done) return;
  c.intro.done = true;
  touch(run);
}

function onSwap(who) {
  for (const g of data.giveaways) {
    if (g.state !== 'drawing') continue;
    for (const [pid, cup] of Object.entries(g.cups || {})) {
      if (cup.phase !== 'go') continue;
      const prize = g.prizes.find(p => p.id === pid);
      if (prize) doSwap({ g, prize, cup }, who.userId);
    }
  }
}

// A contestant on the map, with a swap left, before the time is up: to a random place outside their pair
function doSwap(run, userId, rand = crypto.randomInt) {
  const c = run.cup;
  const p = c.people.find(x => x.userId === userId);
  const t = now();
  if (c.phase !== 'go' || !p || p.swaps <= 0 || !c.slots.includes(userId) || t >= c.goEndsAt) return false;
  const s = Cup.swap(c.slots, userId, rand);
  if (!s) return false;
  p.swaps--;
  c.swaps.push({ userId, a: s.a, b: s.b, other: s.other, at: t });
  if (c.goEndsAt - t < LATE_MS) {
    c.goEndsAt = Math.min(c.goEndsAt + EXTEND_MS, c.goLimitAt);
    schedule(run);
  }
  touch(run, true);
  return true;
}

// ▶ Test's Go for it!: made-up viewers swap now and then
function testSwaps(run) {
  const step = () => {
    if ((run.dry ? dry?.run : testRun) !== run || run.cup.phase !== 'go') return;
    const can = run.cup.people.filter(p => p.swaps > 0 && run.cup.slots.includes(p.userId));
    if (can.length) doSwap(run, can[crypto.randomInt(can.length)].userId);
    setTimeout(step, 700 + crypto.randomInt(1500)).unref?.();
  };
  setTimeout(step, 1500).unref?.();
}

// ▶ Next round (Go for it! ends here if it's still on)
function cupNext(id, prizeId) {
  const run = runOf(id, prizeId);
  const c = cupNeeded(run);
  if (c.phase === 'done') throw bad('The tournament is over.', {}, 'giveawayCupDone');
  if (c.playing) throw bad('Wait for this round to finish.', {}, 'giveawayCupBusy');
  if (c.phase !== 'fight') {   // the places are final: the players' intro first
    lock(run);
    touch(run);
    return run.test ? { ok: true } : view(run.g);
  }
  if (c.prelimShow && !c.prelimShow.done) {   // skipped: straight to the players' intro
    prelimEnded(run);
    return run.test ? { ok: true } : view(run.g);
  }
  if (c.intro && !c.intro.done) c.intro.done = true;   // skipped: straight to the first round
  startRound(c, run.prize, now());
  schedule(run);
  touch(run);
  return run.test ? { ok: true } : view(run.g);
}

// The next round of this map (the tournament's, or a tie breaker's), acted out from startedAt
function startRound(c, prize, startedAt) {
  const round = c.rounds[c.shown];
  const fights = round.matches.filter(m => m.fight).length;
  const ms = fightMs(prize);
  c.playing = { round: c.shown, startedAt, ms, byesMs: round.matches.some(m => !m.fight) ? BYES_MS : 0 };
  c.playing.endsAt = startedAt + c.playing.byesMs + fights * ms + 800;
}

function roundShown(run) {
  const c = run.cup;
  if (!c.playing) return;
  c.playing = null;
  c.shown++;
  if (c.shown >= c.rounds.length) finishCup(run);
  touch(run);
}

// One of this tournament on the prize's list: a winner, or 🍀 LUCKY (shown, skipped)
function record(run, uid, place) {
  const { g, prize, cup: c } = run;
  const p = c.people.find(x => x.userId === uid);
  const before = winnersOf(g).find(r => r.userId === uid);
  const round = {
    id: run.test ? 'test' + g.rounds.length : newId('r'), prize: prize.id, userId: uid, login: p.login, name: p.name,
    tickets: p.tickets, of: c.of, people: c.people.length, at: now(),
    lucky: !!before || (!!run.test && p.lucky), luckyWith: before ? before.prize : null,
    forfeit: false, repliedAt: null, avatar: p.avatar, place, cup: c.id,
  };
  const text = run.test && !run.dry ? '' : textsOf(g, prize, uid);
  if (text) round.text = text;
  g.rounds.push(round);
  return round;
}

const luckyIn = (run, uid) => winnersOf(run.g).some(r => r.userId === uid) || (!!run.test && !!run.cup.people.find(x => x.userId === uid)?.lucky);

// Up to n more prizes, place by place, to those with nothing from this prize yet (🍀 ones are listed and skipped).
// A place shared by more than are left: none of them yet, a tie breaker first (c.tie). one: stop at the first listed.
function award(run, n, one = false) {
  const { g, prize, cup: c } = run;
  if (!c.places) c.places = (c.ranking || []).map((id, i) => ({ place: i + 1, ids: [id] }));   // saved before places were shared
  c.tie = null;
  const out = [];
  for (const { place, ids } of c.places) {
    if (n <= 0) break;
    const open = ids.filter(uid => !g.rounds.some(r => r.prize === prize.id && r.userId === uid));
    const lucky = open.filter(uid => luckyIn(run, uid));
    for (const uid of lucky) {
      out.push(record(run, uid, place));
      if (one) return out;
    }
    const rest = open.filter(uid => !lucky.includes(uid));
    if (rest.length > n) {
      c.tie = { place, ids: rest, need: n, cup: null };
      if (!run.test) console.log(`[giveaway] 🏆 "${prize.name}": place ${place} is shared by ${rest.length} for ${n} prize(s), a tie breaker is needed`);
      break;
    }
    for (const uid of rest) {
      out.push(record(run, uid, place));
      n--;
      if (one) return out;
    }
  }
  return out;
}

const left = (run) => run.prize.winners - winnersOf(run.g, run.prize.id).length;

function announce(run, won) {
  const { g, prize } = run;
  if (run.test || !won.length) return;
  console.log(`[giveaway] 🏆 "${prize.name}": ${won.map(r => `${r.place}. ${r.name}`).join(', ')}`);
  if (g.texts.winner || won.length === 1 || won.some(r => r.text)) for (const r of won) post(winnerLine(g, prize, r.name, r.text));
  else post(say('cupWinners', { prize: prize.name, names: won.map(r => '@' + r.name).join(' ') }));
}

// The winner's line: the giveaway's own (with {name} {prize} {text}) or the usual one; the ticket's text after it
function winnerLine(g, prize, name, text = '') {
  const line = g.texts.winner
    ? g.texts.winner.replace(/\{name\}/g, () => '@' + name).replace(/\{prize\}/g, () => prize.name)
    : say('winner', { name, prize: prize.name });
  if (/\{text\}/.test(line)) return line.replace(/\{text\}/g, () => text || '');
  return text ? line + say('winnerText', { text }) : line;
}

// After the final: the prizes go by place. Posted now: the overlay has just shown it.
function finishCup(run) {
  const c = run.cup;
  c.places = Cup.places(c.people, c.slots, c.rounds, c.prelim);
  c.phase = 'done';
  announce(run, award(run, left(run)).filter(r => !r.lucky));
}

// ▶ Tie breaker: those sharing the place fight again (new numbers, a map of their own), a round per press
function cupTie(id, prizeId, rand = crypto.randomInt) {
  const run = runOf(id, prizeId);
  const c = cupNeeded(run);
  if (c.phase !== 'done' || !c.tie) throw bad('No tie breaker is needed.', {}, 'giveawayNoTie');
  const T = c.tie;
  if (T.cup?.playing) throw bad('Wait for this round to finish.', {}, 'giveawayCupBusy');
  let lead = 0;
  if (!T.cup) {
    const byId = new Map(c.people.map(p => [p.userId, p]));
    const people = Cup.deal(T.ids.map(uid => byId.get(uid)))
      .map(p => ({ ...p, swaps: 0, lucky: false, avatar: byId.get(p.userId).avatar }));
    let map = Cup.build(people, rand);
    if (map.size > Cup.MAX) {   // more than 32 tied (a prize for very many): its early rounds are fought off stream
      ({ size: map.size, slots: map.slots, prelim: map.prelim } = Cup.prelim(people, map, Cup.play(people, map.slots, Cup.MAX, rand)));
    }
    T.cup = {
      id: `${c.id}-tie${(c.ties || []).length + 1}`, phase: 'fight', at: now(), people, ...map,
      swaps: [], goEndsAt: null, goLimitAt: null, intro: null, shown: 0, playing: null,
      rounds: Cup.untilClear(people, map, T.need, rand), place: T.place, need: T.need,
    };
    lead = TIE_LEAD_MS;   // the new map shows a moment first
    if (!run.test) console.log(`[giveaway] 🏆 "${run.prize.name}": tie breaker for place ${T.place}, ${people.length} people`);
  }
  startRound(T.cup, run.prize, now() + lead);
  schedule(run);
  touch(run);
  return run.test ? { ok: true } : view(run.g);
}

function tieShown(run) {
  const t = run.cup.tie?.cup;
  if (!t?.playing) return;
  t.playing = null;
  t.shown++;
  if (t.shown >= t.rounds.length) tieEnded(run);
  touch(run);
}

// The tie breaker is over: the shared place splits by it, and the prizes left go on (which can need another)
function tieEnded(run) {
  const c = run.cup;
  const T = c.tie;
  const sub = Cup.places(T.cup.people, T.cup.slots, T.cup.rounds, T.cup.prelim);
  const i = c.places.findIndex(x => x.place === T.place && T.ids.every(id => x.ids.includes(id)));
  const others = c.places[i].ids.filter(id => !T.ids.includes(id));   // 🍀 ones, already listed
  c.places.splice(i, 1, ...(others.length ? [{ place: T.place, ids: others }] : []),
    ...sub.map(s => ({ place: T.place + s.place - 1, ids: s.ids })));
  c.ties = [...(c.ties || []), T.cup];
  announce(run, award(run, left(run)).filter(r => !r.lucky));
}

// Draw on a tournament prize: starts it, or (once it's over) gives the place to the next in line
async function cupDraw(g, prize, run = { g, prize, cup: g.cups?.[prize.id] || null }) {
  if (!run.cup) return { round: null, giveaway: await cupStart(g.id, prize.id) };
  if (run.cup.phase !== 'done') throw bad('The tournament is still on.', {}, 'giveawayCupOn');
  if (run.cup.tie) throw bad('A tie breaker is needed first.', {}, 'giveawayTieFirst');
  const [r] = award(run, 1, true);
  const done = () => (run.dry ? sendDry() : changed());
  if (!r && run.cup.tie) {   // the next place is shared: the dashboard offers ▶ Tie breaker
    done();
    return { round: null, giveaway: run.dry ? null : view(g) };
  }
  if (!r) throw bad(`Nobody is left in the pool of "${prize.name}".`, { name: prize.name }, 'giveawayPoolEmpty');
  done();
  const had = r.lucky ? g.prizes.find(x => x.id === r.luckyWith) : null;
  putStage(run, {
    show: 'round', id: g.id,
    round: {
      id: r.id, giveaway: g.name, prize: prize.name, game: 'tournament', next: true, place: r.place, ms: 0, entries: [],
      winner: r.userId, name: r.name, avatar: r.avatar, lucky: r.lucky, had: had ? had.name : '', text: r.text || '', seed: 0, startedAt: now(), bgm: bgmOf(prize),
    },
  });
  if (run.dry) return { round: r };
  if (!r.lucky) {
    const t = setTimeout(() => post(winnerLine(g, prize, r.name, r.text)), deps.revealDelay ? deps.revealDelay(0) : 800);
    t.unref?.();
  }
  return { round: r, giveaway: view(g) };
}

// Start over (only before it's over): the numbers are dealt again next time
function cupDrop(id, prizeId) {
  const run = runOf(id, prizeId);
  const c = cupNeeded(run);
  if (c.phase === 'done') throw bad('The tournament is over.', {}, 'giveawayCupDone');
  if (run.dry) { dryStop(); return { ok: true }; }
  stopTimer(keyOf(run));
  if (stage.show === 'cup' && stage.id === run.g.id && stage.cup === run.prize.id) {
    stage = { show: 'none', id: null, round: null };
    sendStage();
  }
  if (run.test) {
    testRun = null;
    deps.toDashboards({ type: 'giveaways', status: status() });
    return { ok: true };
  }
  delete run.g.cups[run.prize.id];
  console.log(`[giveaway] 🏆 "${run.prize.name}" started over`);
  changed();
  return view(run.g);
}

// What's been shown. full (the overlay): also the round being played, with its results.
function cupView(run, full) {
  const { g, prize, cup: c } = run;
  if (!c) return null;
  const T = c.tie;
  if (full && T?.cup && T.cup.shown < T.cup.rounds.length) {   // a tie breaker on: its own map, with the place it's for
    return { ...cupView({ g, prize, cup: T.cup }, true), tieFor: { place: T.place, need: T.need } };
  }
  const { out } = Cup.known(c, c.shown);
  const introducing = !!c.intro && !c.intro.done;
  const rolling = c.phase === 'map' && !!c.roll && !c.roll.done;
  const prelimOn = !!c.prelimShow && !c.prelimShow.done;   // the preliminary on stream (the overlay gets it in v.prelimShow)
  const people = c.people.filter(p => out.get(p.userId) !== 'pre').map(p => ({
    id: p.userId, name: p.name, avatar: p.avatar, tickets: p.tickets, swaps: p.swaps, lucky: p.lucky,
    out: out.has(p.userId) ? out.get(p.userId) : null,
  }));
  const v = {
    id: c.id, giveaway: g.name, prize: prize.name, winners: prize.winners, length: prize.length, phase: c.phase, bgm: bgmOf(prize),
    size: c.size, slots: c.slots, people, prelimOn,
    prelim: c.prelim ? { from: c.prelim.from, to: c.prelim.to } : c.size > Cup.MAX ? { from: c.people.length, to: Cup.MAX } : null, now: now(), goEndsAt: c.goEndsAt, goLimitAt: c.goLimitAt,
    swaps: c.swaps.length, lastSwap: c.swaps[c.swaps.length - 1] || null,
    rounds: (c.rounds || []).slice(0, c.shown).map(r => r.matches.map(m => ({ a: m.a, b: m.b, winner: m.winner }))),
    shown: c.shown, total: Math.log2(c.size), introducing, rolling,
    playing: c.playing ? { round: c.playing.round, startedAt: c.playing.startedAt, endsAt: c.playing.endsAt, ms: c.playing.ms, byesMs: c.playing.byesMs } : null,
    results: c.phase === 'done'
      ? [...g.rounds.filter(r => r.cup === c.id).map(r => ({ id: r.userId, name: r.name, avatar: r.avatar || '', place: r.place, lucky: r.lucky, forfeit: r.forfeit })),
        ...(T ? T.ids.map(id => ({ ...nameOf(c, id), place: T.place, tie: true })) : [])].sort((a, b) => a.place - b.place)
      : null,
    tie: c.phase === 'done' && T ? {
      place: T.place, need: T.need, people: T.ids.map(id => nameOf(c, id)),
      shown: T.cup ? T.cup.shown : 0, rounds: T.cup ? T.cup.rounds.length : 0, playing: !!T.cup?.playing,
    } : null,
  };
  if (full && introducing) v.intro = introOf(c);
  if (full && rolling) v.roll = { at: c.roll.at, ms: c.roll.ms, cols: c.roll.cols };
  if (full && prelimOn) v.prelimShow = prelimViewOf(c);
  if (full && c.playing) v.playing.matches = c.rounds[c.playing.round].matches.map(m => ({ a: m.a, b: m.b, winner: m.winner, fight: m.fight }));
  return v;
}

// The preliminary as the overlay plays it: the whole field's grid, and every fight with when it starts
function prelimViewOf(c) {
  const S = c.prelimShow;
  return {
    at: S.at, ms: S.ms, batchMs: PRE.batchMs, size: c.prelim.size, slots: c.prelim.slots,
    people: c.people.map(p => ({ id: p.userId, name: p.name, avatar: p.avatar, tickets: p.tickets, lucky: p.lucky })),
    rounds: c.prelim.rounds.map((r, i) => r.matches.map((m, k) => ({ a: m.a, b: m.b, winner: m.winner, fight: m.fight, at: S.times[i][k] }))),
  };
}

const nameOf = (c, id) => { const p = c.people.find(x => x.userId === id); return { id, name: p.name, avatar: p.avatar || '' }; };

// The players' intro: each one on the map in turn, with their tickets and who they beat in the preliminary
function introOf(c) {
  const byId = new Map(c.people.map(p => [p.userId, p]));
  const beat = new Map();
  for (const r of c.prelim ? c.prelim.rounds : []) for (const m of r.matches) {
    if (!m.fight) continue;
    const loser = byId.get(m.winner === m.a ? m.b : m.a);
    if (!beat.has(m.winner)) beat.set(m.winner, []);
    beat.get(m.winner).push({ name: loser.name, avatar: loser.avatar, tickets: loser.tickets });
  }
  return {
    at: c.intro.at, ms: c.intro.ms, prelim: !!c.prelim,
    cards: c.slots.filter(Boolean).map(id => {
      const p = byId.get(id);
      const b = beat.get(id) || [];
      return { id, name: p.name, avatar: p.avatar, lucky: p.lucky, tickets: p.tickets, beat: b };
    }),
  };
}

function cupsOf(g) {
  const out = {};
  for (const [pid, cup] of Object.entries(g.cups || {})) {
    const prize = g.prizes.find(p => p.id === pid);
    if (prize) out[pid] = cupView({ g, prize, cup }, false);
  }
  return out;
}

// ▶ Test: a made-up tournament of `people` (2–64), with made-up swaps in Go for it! and two of them 🍀
async function testCup({ length = 'normal', people = 20 } = {}) {
  if (testRun) stopTimer(keyOf(testRun));
  const n = int(people ?? 20, 2, 128, 'people');
  const g = { id: 'test', name: say('testGiveaway'), rounds: [], entries: [], texts: { winner: '' }, cups: {} };
  const prize = { id: 'test', name: say('testPrize'), winners: 3, game: 'tournament', length, pool: [] };
  g.prizes = [prize];
  const run = { g, prize, cup: null, test: true };
  const pool = Array.from({ length: n }, (_, i) => ({
    userId: 'test' + i, login: 'test' + i, name: say('testName', { n: String(i + 1).padStart(2, '0') }), tickets: 1 + crypto.randomInt(5),
  }));
  run.cup = await newCup(run, pool, crypto.randomInt);
  if (data.settings.tournament.previous !== 'out') for (const p of Cup.shuffle([...run.cup.people], crypto.randomInt).slice(0, 2)) p.lucky = true;
  g.cups.test = run.cup;
  testRun = run;
  showCup(run);
  schedule(run);   // the entry roll's end
  return { ok: true };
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
    usedGroups: usedGroups(g, t),   // can't be taken out while open
  }));
  const prizes = g.prizes.map(p => {
    const pool = poolOf(g, p);
    return { ...p, poolPeople: pool.length, poolTickets: pool.reduce((n, x) => n + x.tickets, 0), won: winnersOf(g, p.id).length };
  });
  return {
    ...g, tickets, prizes, people: countPeople(g), refusedCount: g.refused.length,
    refundsLeft: g.refused.filter(r => r.refundFailed).length,   // refused tickets Twitch didn't refund yet (T05)
    entries: g.entries, refused: g.refused.slice(-50), rounds: g.rounds, cups: cupsOf(g),
  };
}

function status() {
  return {
    groups: GROUPS, games: GAMES, lengths: LENGTHS, cupSounds: CUP_SOUNDS, live: deps.live(),
    settings: data.settings, soundFiles: deps.soundFiles(),
    stage: { show: stage.show, id: stage.id, cup: stage.cup || null, prize: stage.prize || null },
    test: testRun?.cup ? cupView(testRun, false) : null,
    giveaways: data.giveaways.map(view),
    ticketRewards: ticketRewardIds(),   // for the 💬 chat: a giveaway opened after the dashboard loaded
  };
}

// ── On stream ──
let stage = { show: 'none', id: null, round: null };   // show: none | panel | board | round | summary | cup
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
    groups: g.keyword ? g.keyword.groups : [],   // a keyword giveaway: who may enter
    tickets: g.tickets.map(t => ({ name: t.name, groups: t.groups, limit: t.limit })),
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

// What the overlay shows now (also for an overlay opened mid-draw); s: 🧪 the dry run's preview
function stageView(s = stage) {
  const base = { show: s.show, settings: data.settings.overlay };
  if (s.show === 'round' && s.round) return { ...base, round: s.round };
  if (s.show === 'board' && s.board) return { ...base, board: s.board };
  const g = data.giveaways.find(x => x.id === s.id);
  if (s.show === 'panel' && g) return { ...base, panel: panelOf(g) };
  if (s.show === 'summary' && g) return { ...base, summary: summaryOf(g) };
  if (s.show === 'cup') {
    try { return { ...base, cup: cupView(runOf(s.id, s.cup), true) }; } catch {}
  }
  return { show: 'none', settings: data.settings.overlay };
}

const sendStage = () => deps.toOverlays({ type: 'giveaway-stage', stage: stageView() });

// The stream's stage, or 🧪 the dry run's (its preview window only)
function putStage(run, s) {
  if (run?.dry) { dryStage = s; sendDry(); return; }
  stage = s;
  sendStage();
}

// ── 🧪 Dry run ──
let dry = null;   // { g: a copy of the giveaway, prize: its copy, run: 🏆 its tournament }
let dryStage = { show: 'none', id: null, round: null };
let dryTimer = null;
const DRY_LEFT_MS = 15 * 1000;   // the preview window closed (not just reloaded) this long: the dry run ends

// What the preview window gets: its stage, and where the dry run is (for its buttons)
function previewMessages() {
  return [{ type: 'giveaway-stage', stage: stageView(dryStage) }, { type: 'giveaway-dry', dry: dryStatus() }];
}
function sendDry() { for (const m of previewMessages()) deps.toPreview(m); }

function dryStatus() {
  if (!dry) return { on: false };
  const { g, prize } = dry;
  const pool = poolOf(g, prize);
  return {
    on: true, giveaway: g.name, prize: prize.name, game: prize.game, winners: prize.winners,
    people: pool.length, tickets: pool.reduce((n, p) => n + p.tickets, 0), board: dryStage.show === 'board',
    drawn: g.rounds.filter(r => r.prize === prize.id).map(r => ({ name: r.name, lucky: r.lucky, place: r.place || null })),
    won: winnersOf(g, prize.id).length, cup: dry.run ? cupView(dry.run, false) : null,
    goSeconds: data.settings.tournament.goSeconds,
  };
}

// 🧪 Start: a copy of the giveaway as it is now, this prize not drawn yet; 🎰 / 🎡 show their board, 🏆 its map
async function dryStart(id, prizeId, rand = crypto.randomInt) {
  const real = find(id);
  if (!real.prizes.some(p => p.id === prizeId)) throw bad('No such prize.', {}, 'giveawayNotFound');
  const g = structuredClone({ ...real, cups: {} });
  g.id = 'dry';
  g.rounds = g.rounds.filter(r => r.prize !== prizeId);
  const prize = g.prizes.find(p => p.id === prizeId);
  let pool = poolOf(g, prize);
  if (prize.game === 'tournament' && data.settings.tournament.previous === 'out') {
    const earlier = earlierOf(g, prize);
    pool = pool.filter(p => !earlier.has(p.userId));
  }
  if (!pool.length) throw bad(`Nobody is left in the pool of "${prize.name}".`, { name: prize.name }, 'giveawayPoolEmpty');
  dryStop(false);
  dry = { g, prize, run: null };
  if (prize.game === 'tournament') {
    const run = { g, prize, cup: null, test: true, dry: true };
    run.cup = await newCup(run, pool, rand);
    g.cups[prize.id] = run.cup;
    dry.run = run;
    showCup(run);
    schedule(run);   // the entry roll's end
  } else {
    const pics = pool.length <= BOARD_AVATARS ? await avatarsOf(pool.map(x => x.userId)) : {};
    putStage({ dry: true }, {
      show: 'board', id: 'dry', prize: prize.id, round: null,
      board: boardOf(g.name, prize.name, prize.game, pool.map(x => ({ name: x.name, tickets: x.tickets, avatar: pics[x.userId] || '' }))),
    });
  }
  console.log(`[giveaway] 🧪 Dry run of "${prize.name}" (${pool.length} people), in the preview window only`);
  return dryStatus();
}

// 🧪 The next step: 🎰 / 🎡 a draw (Spin, then Draw again); 🏆 act = go | next | tie | draw (the next in line)
async function dryStep({ act = 'next' } = {}, rand = crypto.randomInt) {
  if (!dry) throw bad('The dry run is over.', {}, 'giveawayNoDryRun');
  const { g, prize } = dry;
  if (dry.run) {
    if (act === 'go') cupGo('dry', prize.id);
    else if (act === 'tie') cupTie('dry', prize.id, rand);
    else if (act === 'draw') {
      if (winnersOf(g, prize.id).length >= prize.winners) throw bad(`"${prize.name}" has all its winners.`, { name: prize.name }, 'giveawayPrizeFull');
      await cupDraw(g, prize, dry.run);
    } else cupNext('dry', prize.id);
    return dryStatus();
  }
  if (winnersOf(g, prize.id).length >= prize.winners) throw bad(`"${prize.name}" has all its winners.`, { name: prize.name }, 'giveawayPrizeFull');
  const pool = poolOf(g, prize);
  if (!pool.length) throw bad(`Nobody is left in the pool of "${prize.name}".`, { name: prize.name }, 'giveawayPoolEmpty');
  const p = pick(pool, rand);
  const mine = g.entries.filter(e => e.userId === p.userId && inPool(g, prize, e));
  const ticket = mine.length > 1 ? mine[crypto.randomInt(mine.length)] : mine[0];
  const before = winnersOf(g).find(r => r.userId === p.userId);
  const round = {
    id: 'dry' + g.rounds.length, prize: prize.id, userId: p.userId, login: p.login, name: p.name, tickets: p.tickets,
    of: pool.reduce((n, x) => n + x.tickets, 0), people: pool.length, at: Date.now(),
    lucky: !!before, luckyWith: before ? before.prize : null, forfeit: false, repliedAt: null, text: ticket?.text || '',
  };
  g.rounds.push(round);
  const had = round.lucky ? g.prizes.find(x => x.id === before.prize) : null;
  const ids = prize.game === 'wheel' && pool.length <= WHEEL_AVATARS ? pool.map(x => x.userId) : [p.userId];
  const pics = await avatarsOf(ids);
  putStage({ dry: true }, {
    show: 'round', id: 'dry',
    round: {
      id: round.id, giveaway: g.name, prize: prize.name, game: prize.game, ms: LENGTH_MS[prize.length],
      entries: pool.map(x => ({ id: x.userId, name: x.name, tickets: x.tickets, avatar: pics[x.userId] || '' })),
      winner: p.userId, name: p.name, avatar: pics[p.userId] || '', lucky: round.lucky, had: had ? had.name : '', text: round.text,
      seed: crypto.randomInt(2 ** 31), startedAt: Date.now(),
    },
  });
  return dryStatus();
}

function dryStop(send = true) {
  clearTimeout(dryTimer);
  dryTimer = null;
  if (dry?.run) stopTimer(keyOf(dry.run));
  if (dry) console.log(`[giveaway] 🧪 Dry run of "${dry.prize.name}" ended`);
  dry = null;
  dryStage = { show: 'none', id: null, round: null };
  if (send) sendDry();
  return { on: false };
}

// How many preview windows are open: none for a while → the dry run ends (a reload comes back in time)
function previewWindows(n) {
  clearTimeout(dryTimer);
  dryTimer = null;
  if (n > 0 || !dry) return;
  dryTimer = setTimeout(() => dryStop(), DRY_LEFT_MS);
  dryTimer.unref?.();
}

// The running total on the panel: at most twice a second
function panelLater() {
  if (panelTimer) return;
  panelTimer = setTimeout(() => { panelTimer = null; if (stage.show === 'panel') sendStage(); }, 500);
  panelTimer.unref?.();
}

// The dashboard: a giveaway's panel or winners on stream, or nothing (Next after a card, Hide)
function setStage(id, show, prizeId) {
  if (!['none', 'panel', 'summary', 'cup'].includes(show)) throw bad('show must be none, panel, summary or cup');
  if (show === 'cup') cupNeeded(runOf(id, prizeId));
  else if (show !== 'none') find(id);
  stage = { show, id: show === 'none' ? null : id, cup: show === 'cup' ? prizeId : null, round: null };
  sendStage();
  deps.toDashboards({ type: 'giveaways', status: status() });
  return status();
}

// ▶ Test: a made-up draw on stream only — nothing saved, nothing posted. 🎰 / 🎡 show their board first;
// { spin: true } plays it (like Draw again)
function test({ game = 'reel', length = 'normal', lucky = false, people, spin = false } = {}) {
  const board = spin && stage.show === 'board' && !stage.id ? testBoard : null;
  if (spin && !board) throw bad('Nothing to spin.', {}, 'giveawayNoBoard');
  if (board) ({ game, length } = board);
  if (!GAMES.includes(game)) throw bad(`game must be one of ${GAMES.join(', ')}`);
  if (!LENGTHS.includes(length)) throw bad(`length must be one of ${LENGTHS.join(', ')}`);
  if (game === 'tournament') return testCup({ length, people });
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
  drawing.clear();
  catchingUp = Promise.resolve();
  for (const c of confirmations.values()) clearTimeout(c.timer);
  confirmations.clear();
  askedMine.clear();
  stage = { show: 'none', id: null, round: null };
  testBoard = null;
  for (const key of [...cupTimers.keys()]) stopTimer(key);
  clearTimeout(soonTimer);
  soonTimer = null;
  testRun = null;
  clearTimeout(dryTimer);
  dryTimer = null;
  dry = null;
  dryStage = { show: 'none', id: null, round: null };
}

module.exports = {
  init, status, create, update, remove, addTicket, updateTicket, removeTicket, addPrize, updatePrize, removePrize,
  open, close, finish, cancel, deleteRewards, setLive, autoClose, catchUp,
  onRedemption, onRedemptionUpdate, onChat, noteReply, removeEntry, isTicketReward, ticketRewardIds, reserved, updateSettings,
  draw, forfeit, poolOf, pick, GROUPS, cupStart, cupGo, cupNext, cupTie, cupDrop, doSwap, setStage, stageView, test, showWheel, LENGTH_MS, _reset, _idle: (id) => queues.get(id) || Promise.resolve(),
  dryStart, dryStep, dryStop: () => dryStop(), dryStatus, previewMessages, previewWindows,
};
