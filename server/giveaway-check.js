// server/giveaway-check.js
// 🎁 Which giveaway groups a viewer is in, from Twitch (giveaway.js asks only for the groups a ticket
// accepts): follower (moderator:read:followers), Sub Tier 1 / 2 / 3 (channel:read:subscriptions), VIP
// (channel:read:vips), mod (moderation:read). Taken literally: a Tier 3 sub is in t3 only. Kept for 5 minutes per viewer, so
// someone buying several tickets is asked about once. A missing permission or Twitch out of reach
// throws: the ticket then waits and is checked again later (never refunded for that).

const axios = require('axios');
const { ensureFreshToken } = require('./twitch');
const { UserError } = require('./messages');

const API = 'https://api.twitch.tv/helix';
const KEEP_MS = 5 * 60 * 1000;
const TIERS = { 1000: 't1', 2000: 't2', 3000: 't3' };
const cache = new Map();   // `${userId}:${what}` → { value, at }

async function helix(path, params) {
  await ensureFreshToken();
  try {
    const { data } = await axios.get(API + path, {
      params,
      headers: { 'Client-Id': process.env.TWITCH_CLIENT_ID, 'Authorization': `Bearer ${process.env.TWITCH_USER_ACCESS_TOKEN}` },
      timeout: 10000,
    });
    return data;
  } catch (err) {
    const status = err.response?.status;
    if (status === 401 || status === 403) {
      throw new UserError('giveawayNoPermission', {}, 'The app can\'t check subs / VIPs / mods yet — authorize again.');
    }
    throw new UserError('giveawayCheckFailed', { message: err.response?.data?.message || err.message }, `Twitch could not check this viewer: ${err.response?.data?.message || err.message}`);
  }
}

async function cached(userId, what, fn) {
  const key = `${userId}:${what}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.value;
  const value = await fn();
  cache.set(key, { value, at: Date.now() });
  return value;
}

const me = () => process.env.TWITCH_BROADCASTER_ID;

// (userId, needed: Set of groups) → Set of the groups among `needed` the viewer is in
async function groupsOf(userId, needed) {
  const out = new Set();
  if (needed.has('follower')) {
    const follows = await cached(userId, 'follow', async () =>
      ((await helix('/channels/followers', { broadcaster_id: me(), user_id: userId })).data || []).length > 0);
    if (follows) out.add('follower');
  }
  if (['t1', 't2', 't3'].some(x => needed.has(x))) {
    const tier = await cached(userId, 'sub', async () =>
      TIERS[((await helix('/subscriptions', { broadcaster_id: me(), user_id: userId })).data || [])[0]?.tier] || '');
    if (tier && needed.has(tier)) out.add(tier);
  }
  if (needed.has('vip')) {
    const vip = await cached(userId, 'vip', async () =>
      ((await helix('/channels/vips', { broadcaster_id: me(), user_id: userId })).data || []).length > 0);
    if (vip) out.add('vip');
  }
  if (needed.has('mod')) {
    const mod = await cached(userId, 'mod', async () =>
      ((await helix('/moderation/moderators', { broadcaster_id: me(), user_id: userId })).data || []).length > 0);
    if (mod) out.add('mod');
  }
  return out;
}

// Profile pictures for the overlay (the winner card, the wheel's slices): { userId: url }, 100 a call
async function avatarsOf(ids) {
  const out = {};
  const todo = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < todo.length; i += 100) {
    await ensureFreshToken();
    const { data } = await axios.get(API + '/users', {
      params: { id: todo.slice(i, i + 100) },
      paramsSerializer: { indexes: null },   // id=1&id=2, as Twitch wants
      headers: { 'Client-Id': process.env.TWITCH_CLIENT_ID, 'Authorization': `Bearer ${process.env.TWITCH_USER_ACCESS_TOKEN}` },
      timeout: 5000,
    });
    for (const u of data.data || []) out[u.id] = u.profile_image_url || '';
  }
  return out;
}

module.exports = { groupsOf, avatarsOf, _cache: cache };
