// server/raid-suggest.js
// 🚀 Raid suggestions (Chat tab → 🚀 揪團建議): live channels to raid, from the channels the streamer follows
// (Helix /streams/followed, user:read:follows) and the channels that raided them before. Order:
//   1. owed: they raided you, and you haven't raided them since (latest raid first);
//   2. the rest, by when you last raided them (never first, then longest ago).
// Raids both ways are kept in raids.json (chat logs are deleted after CHAT_LOG_DAYS):
//   { in: [{ at, id, login, name, viewers, rec }], out: [{ at, id, login, name }], refused: [id], seeded }
// in: raids coming in (from the chat log's raid notices, read once from the old logs too); out: our raids,
// written when Twitch starts one and taken back when it's canceled within the countdown; refused: channels
// that don't accept our raids (left out).
// "Good night" in chat (晚安, gn, 掰掰, おやすみ…) from GOODNIGHT.people viewers within GOODNIGHT.windowMs, while
// live and past GOODNIGHT.afterLiveMs, pops the suggestions up on the dashboards (never on stream or in chat,
// never a raid by itself); then quiet for GOODNIGHT.quietMs.

const fs = require('fs');
const path = require('path');

const FILE = process.env.RAIDS_FILE || path.join(__dirname, '..', 'raids.json');   // tests use a temp file
const KEEP = 500;                       // raids kept each way
const CANCEL_MS = 100 * 1000;           // a raid canceled this soon after it started never went
const CACHE_MS = 60 * 1000;             // suggestions asked again within this are the same
const FOLLOW_PAGES = 5;                 // 100 live followed channels a page
const GOODNIGHT = { people: 3, windowMs: 2 * 60 * 1000, afterLiveMs: 30 * 60 * 1000, quietMs: 15 * 60 * 1000 };

// 晚安 / 掰掰 / 下次見 / おやすみ … anywhere; gn, 88, bye, good night as words of their own
const GOODNIGHT_RE = /晚安|掰掰|拜拜|下次見|下次见|明天見|明天见|先睡|去睡|睡覺去|おやすみ|オヤスミ|バイバイ|(?:^|[^a-z0-9])(?:gn+|gnight|good ?night|goodnite|nite|night night|bye+|bai+|88+1?|oyasumi)(?=$|[^a-z0-9])/i;

let state = load();
let deps = {
  send: () => {},
  session: () => ({ live: false, startedAt: null }),
  helix: null,                                  // chat-mod.helix
  canFollows: async () => false,                // the token has user:read:follows
  me: () => String(process.env.TWITCH_BROADCASTER_ID || ''),
};
let cache = null;   // { at, value }
let heard = new Map();   // login → when they last said good night
let quietUntil = 0;

function load() {
  try {
    const s = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return { in: s.in || [], out: s.out || [], refused: s.refused || [], seeded: !!s.seeded };
  } catch {
    return { in: [], out: [], refused: [], seeded: false };
  }
}

let writing = Promise.resolve();
function save() {
  const text = JSON.stringify(state, null, 1);
  writing = writing
    .then(() => fs.promises.writeFile(FILE + '.tmp', text, 'utf8'))
    .then(() => fs.promises.rename(FILE + '.tmp', FILE))
    .catch(err => console.error('[raid-suggest] Could not save raids.json:', err.message));
  return writing;
}

function init(opts = {}) {
  deps = { ...deps, ...opts };
}

// A raid notice from the chat log → kept (once per record)
function addIn(rec) {
  if (!rec || rec.kind !== 'notice' || rec.notice !== 'raid' || !rec.user || !rec.user.id) return false;
  if (state.in.some(r => r.rec === rec.id)) return false;
  state.in.push({ at: rec.at, id: String(rec.user.id), login: rec.user.login || '', name: rec.user.name || rec.user.login || '', viewers: rec.viewers || 0, rec: rec.id });
  state.in.sort((a, b) => a.at - b.at);
  if (state.in.length > KEEP) state.in = state.in.slice(-KEEP);
  cache = null;
  return true;
}

// A record the chat log just kept (index.js's notice handler)
function onRecord(rec) {
  if (addIn(rec)) save();
}

// The raids already in the chat logs, read once
async function seed(chatLog) {
  if (state.seeded) return 0;
  let n = 0;
  for (const day of await chatLog.days()) {
    for (const rec of await chatLog.load(day)) if (addIn(rec)) n++;
  }
  state.seeded = true;
  await save();
  if (n) console.log(`[raid-suggest] ${n} raid(s) read from the chat logs`);
  return n;
}

// chat-mod.js: a raid Twitch started / canceled / refused
function onRaid(ev) {
  if (ev.type === 'started') {
    state.out.push({ at: ev.at || Date.now(), id: String(ev.id), login: ev.login || '', name: ev.name || '' });
    if (state.out.length > KEEP) state.out = state.out.slice(-KEEP);
  } else if (ev.type === 'canceled') {
    const last = state.out[state.out.length - 1];
    if (!last || (ev.at || Date.now()) - last.at > CANCEL_MS) return;
    state.out.pop();
  } else if (ev.type === 'refused') {
    if (state.refused.includes(String(ev.id))) return;
    state.refused.push(String(ev.id));
  } else return;
  cache = null;
  save();
}

function lastOf(list, id) {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].id === id) return list[i];
  return null;
}

// The order: owed first (latest raid in first), then by our last raid to them (never, then oldest)
function rank(items) {
  return items.sort((a, b) => (b.owed - a.owed)
    || (a.owed ? b.raidedMe.at - a.raidedMe.at : (a.lastRaided ?? -Infinity) - (b.lastRaided ?? -Infinity))
    || b.viewers - a.viewers
    || a.name.localeCompare(b.name));
}

// One live channel from Helix /streams (followed or not) → a suggestion, with why
function itemOf(s, follows) {
  const id = String(s.user_id);
  const ins = state.in.filter(r => r.id === id);
  const lastIn = ins[ins.length - 1] || null;
  const out = lastOf(state.out, id);
  return {
    id, login: s.user_login, name: s.user_name || s.user_login, avatar: '',
    game: s.game_name || '', title: s.title || '', viewers: s.viewer_count || 0,
    startedAt: s.started_at ? Date.parse(s.started_at) : null,
    follows,
    raidedMe: lastIn ? { at: lastIn.at, viewers: lastIn.viewers, times: ins.length } : null,
    lastRaided: out ? out.at : null,
    owed: !!lastIn && (!out || out.at < lastIn.at),
  };
}

async function followedLive() {
  const out = [];
  let after;
  for (let page = 0; page < FOLLOW_PAGES; page++) {
    const data = await deps.helix('get', '/streams/followed', { params: { user_id: deps.me(), first: 100, ...(after ? { after } : {}) } });
    out.push(...(data.data || []));
    after = data.pagination && data.pagination.cursor;
    if (!after || !(data.data || []).length) break;
  }
  return out;
}

async function liveOf(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const data = await deps.helix('get', '/streams', { params: { user_id: ids.slice(i, i + 100), first: 100 } });
    out.push(...(data.data || []));
  }
  return out;
}

async function avatars(items) {
  const ids = items.map(i => i.id);
  for (let i = 0; i < ids.length; i += 100) {
    const data = await deps.helix('get', '/users', { params: { id: ids.slice(i, i + 100) } });
    for (const u of data.data || []) {
      const item = items.find(x => x.id === String(u.id));
      if (item) item.avatar = u.profile_image_url || '';
    }
  }
}

// → { at, follows (could read them), items: [{ id, login, name, avatar, game, title, viewers, startedAt, follows,
//      raidedMe: null | { at, viewers, times }, lastRaided: ms | null, owed }] }
async function suggestions({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const me = deps.me();
  const follows = await deps.canFollows();
  const followed = follows ? await followedLive() : [];
  const followedIds = new Set(followed.map(s => String(s.user_id)));
  const raiders = [...new Set(state.in.map(r => r.id))].filter(id => !followedIds.has(id));
  const streams = [...followed, ...(raiders.length ? await liveOf(raiders) : [])];
  const seen = new Set();
  const items = [];
  for (const s of streams) {
    const id = String(s.user_id);
    if (id === me || seen.has(id) || state.refused.includes(id)) continue;
    if (s.type && s.type !== 'live') continue;
    seen.add(id);
    items.push(itemOf(s, followedIds.has(id)));
  }
  rank(items);
  if (items.length) await avatars(items).catch(err => console.error('[raid-suggest] Could not read the pictures:', err.reason || err.message));
  const value = { at: Date.now(), follows, items };
  cache = { at: Date.now(), value };
  return value;
}

// A chat message: enough viewers saying good night → the dashboards open the suggestions
function onChat(event, now = Date.now()) {
  const text = event && event.message && event.message.text;
  const login = event && event.chatter_user_login;
  if (!text || !login || String(event.chatter_user_id) === deps.me()) return false;
  if (!GOODNIGHT_RE.test(text)) return false;
  const s = deps.session();
  if (!s.live || !s.startedAt || now - s.startedAt < GOODNIGHT.afterLiveMs || now < quietUntil) return false;
  heard.set(login, { at: now, name: event.chatter_user_name || login });
  for (const [k, v] of heard) if (now - v.at > GOODNIGHT.windowMs) heard.delete(k);
  if (heard.size < GOODNIGHT.people) return false;
  const names = [...heard.values()].map(v => v.name);
  heard = new Map();
  quietUntil = now + GOODNIGHT.quietMs;
  console.log(`[raid-suggest] Chat is saying good night (${names.join(', ')}): suggestions shown`);
  deps.send({ type: 'raid-suggest', reason: 'goodnight', names });
  return true;
}

function _reset() {
  state = { in: [], out: [], refused: [], seeded: false };
  cache = null;
  heard = new Map();
  quietUntil = 0;
}

function flush() { return writing; }

module.exports = { GOODNIGHT, GOODNIGHT_RE, init, seed, onRecord, onRaid, onChat, suggestions, rank, flush, _reset, _state: () => state };
