// server/twitch.js
// EventSub WebSocket transport — connects directly to Twitch, no ngrok needed.
// Uses user access token (from Device Auth flow in setup wizard).

const axios = require('axios');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const TWITCH_API = 'https://api.twitch.tv/helix';
const EVENTSUB_WS_URL = 'wss://eventsub.wss.twitch.tv/ws';
const ENV_PATH = path.join(__dirname, '..', '.env');

let ws = null;
let sessionId = null;
let redemptionHandler = null; // set by index.js via setEventHandler
let chatHandler = null;       // set by index.js via setChatHandler
let moderationHandler = null; // set by index.js via setModerationHandler (deleted / cleared chat)
let noticeHandler = null;     // set by index.js via setNoticeHandler (subs, gifts, raids as chat shows them)
let followHandler = null;     // set by index.js via setFollowHandler
let bitsHandler = null;       // set by index.js via setBitsHandler (Bits used: cheers, Power-ups, combos)
let rewardHandler = null;     // set by index.js via setRewardHandler
let streamHandler = null;     // set by index.js via setStreamHandler (stream went live / ended)
let reconnectHandler = null;  // set by index.js via setReconnectHandler (back after the connection dropped)
let follows = null;           // new followers: 'on' | 'no-permission' (authorized before it was asked) | 'failed'
let bitsUse = null;           // Bits used (for Power-ups): 'on' | 'no-permission' (authorized before bits:read) | 'failed'

// Deduplicate EventSub notifications — Twitch guarantees at-least-once delivery
// so the same message_id can arrive more than once after reconnects.
const SEEN_MAX = 500; // cap memory; old IDs beyond this are evicted FIFO
function seenOnce() {
  const seen = new Set();
  const order = [];
  return (id) => {
    if (seen.has(id)) return true;
    seen.add(id);
    order.push(id);
    if (order.length > SEEN_MAX) seen.delete(order.shift());
    return false;
  };
}
const isDuplicate = seenOnce();
// Redemptions by their ID: one fetched after a drop (replayRedemption) may have come in after all
const isSeenRedemption = seenOnce();

// After a drop: when a fully subscribed session last heard from Twitch (the redemptions since then
// may be missing; a session that failed to subscribe doesn't count), and
// the keepalive watchdog — Twitch sends something every keepalive_timeout_seconds; when nothing
// comes, the connection is gone even though Windows hasn't closed it
let lastMessageAt = 0;
let connectedBefore = false;

// T03: when Twitch was last heard from, kept on disk (at most once a minute), so the first connection after a
// start can fetch the redemptions made while the app was closed. Not after HEARD_MAX_MS: an old backlog stays
// in Twitch's own queue.
const HEARD_PATH = process.env.TWITCH_HEARD_FILE || path.join(__dirname, '..', 'twitch-heard.json');   // tests use a temp file
const HEARD_SAVE_MS = 60 * 1000;
const HEARD_MAX_MS = 6 * 3600 * 1000;
let heardSavedAt = 0;
// N10: while a catch-up hasn't gone through, the file keeps the old time, so a restart still looks back that far
let heardHolds = 0;
function saveHeard(at, force = false) {
  if (heardHolds) return;
  if (!force && at - heardSavedAt < HEARD_SAVE_MS) return;
  heardSavedAt = at;
  fs.writeFile(HEARD_PATH, JSON.stringify({ at }), () => {});
}
function lastHeardBeforeStart() {
  try { return Number(JSON.parse(fs.readFileSync(HEARD_PATH, 'utf8')).at) || 0; } catch { return 0; }
}
let keepaliveTimer = null;
const KEEPALIVE_GRACE_S = 5;

// A request that failed because Twitch couldn't be reached (rather than refused): worth trying again
const unreachable = err => !err.response || err.response.status >= 500 || err.response.status === 429;

// ── Token management ──────────────────────────────────────────────────────────

function setEnvValue(key, value) {
  let content = fs.readFileSync(ENV_PATH, { encoding: 'utf8' });
  if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1); // strip BOM
  content = require('./env-file').setLine(content, key, value);   // quoted when dotenv would cut it (T02)
  require('./safe-write').writeFileSafe(ENV_PATH, content);   // whole or not at all (O18)
  process.env[key] = value;
}

let refreshPromise = null; // serialises concurrent refresh calls

async function ensureFreshToken() {
  const expiresAt = parseInt(process.env.TWITCH_USER_TOKEN_EXPIRES_AT || '0');
  if (Date.now() < expiresAt - 60000) return; // still valid with 1min buffer

  // If a refresh is already in flight, wait for it instead of starting another.
  // Two parallel refreshes would rotate the refresh token on the first response
  // and invalidate the second, potentially wiping stored tokens permanently.
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refreshToken = process.env.TWITCH_USER_REFRESH_TOKEN;
    // auth: true = only the setup wizard can fix it (connect() doesn't retry those)
    if (!refreshToken) throw Object.assign(new Error('No refresh token — please re-run setup'), { auth: true });

    console.log('[twitch] Refreshing access token...');
    try {
      const res = await axios.post('https://id.twitch.tv/oauth2/token', null, {
        params: {
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: process.env.TWITCH_CLIENT_ID,
        }
      });

      const newExpiry = String(Date.now() + res.data.expires_in * 1000);
      setEnvValue('TWITCH_USER_ACCESS_TOKEN', res.data.access_token);
      setEnvValue('TWITCH_USER_TOKEN_EXPIRES_AT', newExpiry);
      if (res.data.refresh_token) {
        setEnvValue('TWITCH_USER_REFRESH_TOKEN', res.data.refresh_token);
      }
      console.log('[twitch] Token refreshed');
    } catch (err) {
      if (err.response?.status === 400) {
        // Refresh token was rejected (rotated/revoked, or expired from
        // inactivity). Log the actual reason Twitch gave so a recurring
        // failure can be diagnosed instead of just disappearing into a
        // generic "expired" message.
        console.error('[twitch] Refresh token rejected:', JSON.stringify(err.response.data));
        // Clear the stale tokens so isSetupComplete() goes false and the user
        // is routed back to /setup to reauthorize. TWITCH_CLIENT_ID and
        // TWITCH_BROADCASTER_ID are left intact so the wizard can skip
        // straight to the device-auth step instead of starting over.
        setEnvValue('TWITCH_USER_ACCESS_TOKEN', '');
        setEnvValue('TWITCH_USER_REFRESH_TOKEN', '');
        setEnvValue('TWITCH_USER_TOKEN_EXPIRES_AT', '');
        throw Object.assign(new Error('Twitch authorization expired — please re-run setup to reconnect'), { auth: true });
      }
      throw err;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ── EventSub WebSocket ────────────────────────────────────────────────────────

async function subscribeToEvents(sid) {
  await ensureFreshToken();
  const broadcasterId = process.env.TWITCH_BROADCASTER_ID;
  const clientId = process.env.TWITCH_CLIENT_ID;
  const token = process.env.TWITCH_USER_ACCESS_TOKEN;

  const headers = {
    'Client-Id': clientId,
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  // The optional subscriptions below go on without one that fails, unless Twitch couldn't be
  // reached: then the whole session is subscribed again (connectEventSub reconnects)
  let lost = null;
  const note = (err) => { if (unreachable(err)) lost = err; };

  await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
    type: 'channel.channel_points_custom_reward_redemption.add',
    version: '1',
    condition: { broadcaster_user_id: broadcasterId },
    transport: { method: 'websocket', session_id: sid },
  }, { headers });
  console.log('[twitch] Subscribed to Channel Points redemptions');

  await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
    type: 'channel.chat.message',
    version: '1',
    // Both IDs must be set; user_id is the account that owns the token (broadcaster self-sub)
    condition: { broadcaster_user_id: broadcasterId, user_id: broadcasterId },
    transport: { method: 'websocket', session_id: sid },
  }, { headers });
  console.log('[twitch] Subscribed to chat messages');

  // Messages mods delete, and chat cleared by a timeout / ban or /clear: the dashboard's chat
  // log marks them. Same scope as chat messages; a failure here leaves the rest working.
  for (const type of MODERATION_TYPES) {
    try {
      await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
        type, version: '1',
        condition: { broadcaster_user_id: broadcasterId, user_id: broadcasterId },
        transport: { method: 'websocket', session_id: sid },
      }, { headers });
    } catch (err) {
      note(err);
      console.warn(`[twitch] Could not subscribe to ${type}:`, err.response?.data?.message || err.message);
    }
  }

  // Subs, resubs, gifted subs and raids, as chat shows them (for !endingtk). Same scope as chat.
  try {
    await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
      type: 'channel.chat.notification', version: '1',
      condition: { broadcaster_user_id: broadcasterId, user_id: broadcasterId },
      transport: { method: 'websocket', session_id: sid },
    }, { headers });
  } catch (err) {
    note(err);
    console.warn('[twitch] Could not subscribe to channel.chat.notification:', err.response?.data?.message || err.message);
  }

  // Same scope as redemptions; a failure leaves the rest working
  for (const type of REWARD_TYPES) {
    try {
      await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
        type, version: '1',
        condition: { broadcaster_user_id: broadcasterId },
        transport: { method: 'websocket', session_id: sid },
      }, { headers });
    } catch (err) {
      note(err);
      console.warn(`[twitch] Could not subscribe to ${type}:`, err.response?.data?.message || err.message);
    }
  }

  // The stream going live / ending (stream-session.js): no permission needed
  for (const type of STREAM_TYPES) {
    try {
      await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
        type, version: '1',
        condition: { broadcaster_user_id: broadcasterId },
        transport: { method: 'websocket', session_id: sid },
      }, { headers });
    } catch (err) {
      note(err);
      console.warn(`[twitch] Could not subscribe to ${type}:`, err.response?.data?.message || err.message);
    }
  }

  // New followers (not in chat): needs moderator:read:followers. An authorization from before setup
  // asked for it goes on without; the dashboard's Chat settings offer to authorize again.
  try {
    await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
      type: 'channel.follow', version: '2',
      condition: { broadcaster_user_id: broadcasterId, moderator_user_id: broadcasterId },
      transport: { method: 'websocket', session_id: sid },
    }, { headers });
    follows = 'on';
    console.log('[twitch] Subscribed to new followers');
  } catch (err) {
    follows = err.response?.status === 403 ? 'no-permission' : 'failed';
    note(err);
    console.warn('[twitch] Could not subscribe to new followers:', err.response?.data?.message || err.message);
  }

  // Bits spent on Power-ups and combos (no cheer in chat): needs bits:read. Like followers, an
  // authorization from before goes on without; the Chat settings offer to authorize again.
  try {
    await axios.post(`${TWITCH_API}/eventsub/subscriptions`, {
      type: 'channel.bits.use', version: '1',
      condition: { broadcaster_user_id: broadcasterId },
      transport: { method: 'websocket', session_id: sid },
    }, { headers });
    bitsUse = 'on';
    console.log('[twitch] Subscribed to Bits used');
  } catch (err) {
    bitsUse = err.response?.status === 403 ? 'no-permission' : 'failed';
    note(err);
    console.warn('[twitch] Could not subscribe to Bits used:', err.response?.data?.message || err.message);
  }
  if (lost) throw lost;
}

const MODERATION_TYPES = ['channel.chat.message_delete', 'channel.chat.clear_user_messages', 'channel.chat.clear'];
// A redemption done or refunded (here or on Twitch), and a reward deleted (redemptions.js takeovers)
const REWARD_TYPES = ['channel.channel_points_custom_reward_redemption.update', 'channel.channel_points_custom_reward.remove'];
const STREAM_TYPES = ['stream.online', 'stream.offline'];

// url: Twitch's session_reconnect URL (the subscriptions move with it); none for a new session
function connectEventSub(url) {
  const wsUrl = url || EVENTSUB_WS_URL;
  console.log('[twitch] Connecting to EventSub WebSocket...');
  const sock = ws = new WebSocket(wsUrl);
  clearTimeout(keepaliveTimer);

  ws.on('open', () => {
    console.log('[twitch] EventSub WebSocket connected');
  });

  let keepaliveS = 0;
  let subscribed = false;
  const watch = () => {
    if (ws !== sock) return;   // an old socket (Twitch moved the session) leaves the new one's timer alone
    clearTimeout(keepaliveTimer);
    if (!keepaliveS) return;
    keepaliveTimer = setTimeout(() => {
      console.warn(`[twitch] Nothing from Twitch for ${keepaliveS + KEEPALIVE_GRACE_S}s — the connection is gone, reconnecting`);
      sock.terminate();   // 'close' reconnects
    }, (keepaliveS + KEEPALIVE_GRACE_S) * 1000);
  };

  ws.on('message', async (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch (_) { return; }
    if (subscribed) { lastMessageAt = Date.now(); saveHeard(lastMessageAt); }
    watch();

    const type = msg.metadata?.message_type;

    if (type === 'session_welcome') {
      sessionId = msg.payload.session.id;
      keepaliveS = Number(msg.payload.session.keepalive_timeout_seconds) || 0;
      watch();
      console.log(`[twitch] Session ID: ${sessionId}`);
      try {
        const heardAtStart = connectedBefore ? 0 : lastHeardBeforeStart();
        // Twitch moving the session (a reconnect URL) keeps its subscriptions: asking again could be refused and
        // leave `subscribed` false, so "last heard" would stop moving (N10)
        if (!url) await subscribeToEvents(sessionId);
        const heardBefore = lastMessageAt;
        subscribed = true;
        lastMessageAt = Date.now();
        // Back after a drop (not Twitch moving the session, which keeps its events):
        // what came while the connection was down
        if (connectedBefore && !url && reconnectHandler) {
          catchUpAfter({ since: heardBefore }, 'After reconnecting');
        } else if (!connectedBefore && reconnectHandler) {
          // The first connection since the app started: what came while it was closed (T03; since 0 = not looked
          // for: never heard, or over HEARD_MAX_MS ago). Always called: a start without network couldn't do its
          // own checks (N02)
          const since = heardAtStart && Date.now() - heardAtStart < HEARD_MAX_MS ? heardAtStart : 0;
          catchUpAfter({ since, startup: true }, 'After starting');
        }
        saveHeard(lastMessageAt);
        connectedBefore = true;
      } catch (err) {
        console.error('[twitch] Failed to subscribe:', err.response?.data || err.message);
        if (unreachable(err) && ws === sock) {
          // Twitch couldn't be reached partway (the network is still coming back): a session with
          // only some subscriptions would miss chat or redemptions until a restart
          console.warn('[twitch] Subscribing again on a new connection');
          sock.terminate();   // 'close' reconnects (at once: a closing handshake may never get through)
        } else if (err.response?.status === 401) {
          const expiresAt = parseInt(process.env.TWITCH_USER_TOKEN_EXPIRES_AT || '0');
          const tokenExpired = Date.now() >= expiresAt - 60000;
          if (tokenExpired) {
            // Token is actually expired (or the stored expiry is stale/zero).
            // Force a refresh on the next reconnect. Safe to do: the token is
            // already dead so rotating the refresh token costs nothing here.
            console.warn('[twitch] Token rejected and expired — forcing refresh on next reconnect');
            setEnvValue('TWITCH_USER_TOKEN_EXPIRES_AT', '0');
            ws.removeAllListeners('close');
            ws.close();
            setTimeout(() => connectEventSub(), 5000);
          } else {
            // Token is still valid but Twitch rejected the subscription.
            // This is a scope or permission issue — refreshing won't help and
            // would rotate (burn) the refresh token for no benefit. Log and wait.
            console.warn('[twitch] Subscription rejected (401) despite valid token — check app scopes or re-run setup');
          }
        }
      }
    }

    if (type === 'notification') {
      const msgId = msg.metadata?.message_id;
      if (msgId && isDuplicate(msgId)) {
        console.warn(`[twitch] Duplicate message dropped: ${msgId}`);
        return;
      }
      const subType = msg.metadata?.subscription_type;
      if (subType === 'channel.channel_points_custom_reward_redemption.add') {
        if (msg.payload.event?.id && isSeenRedemption(msg.payload.event.id)) return;
        if (redemptionHandler) redemptionHandler(msg.payload.event);
      } else if (subType === 'channel.chat.message') {
        if (chatHandler) chatHandler(msg.payload.event);
      } else if (MODERATION_TYPES.includes(subType)) {
        if (moderationHandler) moderationHandler(subType, msg.payload.event);
      } else if (subType === 'channel.chat.notification') {
        if (noticeHandler) noticeHandler(msg.payload.event);
      } else if (subType === 'channel.follow') {
        if (followHandler) followHandler(msg.payload.event);
      } else if (subType === 'channel.bits.use') {
        if (bitsHandler) bitsHandler(msg.payload.event);
      } else if (REWARD_TYPES.includes(subType)) {
        if (rewardHandler) rewardHandler(subType, msg.payload.event);
      } else if (STREAM_TYPES.includes(subType)) {
        if (streamHandler) streamHandler(subType, msg.payload.event);
      }
    }

    if (type === 'session_reconnect') {
      console.log('[twitch] Reconnecting to new URL...');
      const reconnectUrl = msg.payload.session.reconnect_url;
      // Remove the close listener before closing so the auto-reconnect logic
      // doesn't fire a second connectEventSub() alongside the intended one.
      ws.removeAllListeners('close');
      ws.close();
      connectEventSub(reconnectUrl);
    }

    // session_keepalive — no action needed
  });

  ws.on('close', (code, reason) => {
    if (ws === sock) clearTimeout(keepaliveTimer);
    console.log(`[twitch] WebSocket closed (${code}${reason?.length ? ` ${reason}` : ''}), reconnecting in 5s...`);
    setTimeout(() => connectEventSub(), 5000);
  });

  ws.on('error', (err) => {
    console.error('[twitch] WebSocket error:', err.message);
  });
}

function setEventHandler(fn) {
  redemptionHandler = fn;
}

function setChatHandler(fn) {
  chatHandler = fn;
}

function setModerationHandler(fn) {
  moderationHandler = fn;
}

function setNoticeHandler(fn) {
  noticeHandler = fn;
}

function setFollowHandler(fn) {
  followHandler = fn;
}

function setBitsHandler(fn) {
  bitsHandler = fn;
}

function setRewardHandler(fn) {
  rewardHandler = fn;
}

function setStreamHandler(fn) {
  streamHandler = fn;
}

// `fn({ since })` runs when the connection is back after a drop: since = when Twitch was last heard from
function setReconnectHandler(fn) {
  reconnectHandler = fn;
}

// Runs the reconnect handler; when it fails (Twitch's list couldn't be read: N10) it goes again after 10 s, then
// twice as long each time up to 5 min. Until it has gone through, "last heard" isn't saved.
const CATCHUP_RETRY_FIRST_MS = 10 * 1000;
const CATCHUP_RETRY_MAX_MS = 5 * 60 * 1000;
function catchUpAfter(info, label, wait = CATCHUP_RETRY_FIRST_MS) {
  heardHolds++;
  Promise.resolve().then(() => reconnectHandler(info)).then(() => {
    heardHolds--;
    saveHeard(Date.now(), true);
  }, (err) => {
    heardHolds--;
    console.error(`[twitch] ${label}: ${err.message} — trying again in ${Math.round(wait / 1000)}s`);
    heardHolds++;   // held until the retry has gone through
    const t = setTimeout(() => { heardHolds--; catchUpAfter(info, label, Math.min(wait * 2, CATCHUP_RETRY_MAX_MS)); }, wait);
    t.unref?.();
  });
}

// A redemption fetched after a drop (redemptions.missedSince) goes on like one EventSub sent,
// unless it came in after all. → whether it was handed on
function replayRedemption(event) {
  if (!event?.id || isSeenRedemption(event.id)) return false;
  if (redemptionHandler) redemptionHandler(event);
  return true;
}

// A redemption fetched at start that the app refunds instead (N09): its notification, if one comes late, is
// dropped (R05). → false when it came in already (it's being handled; don't refund it)
function claimRedemption(event) {
  return !!event?.id && !isSeenRedemption(event.id);
}

function followStatus() {
  return follows;
}

function bitsStatus() {
  return bitsUse;
}

// After setup authorizes again: the close handler reconnects, and the new session subscribes
// with the new token (and its new permissions)
function reconnect() {
  if (ws) ws.close();
}

let connectRetry = null;   // T04: a start-up refresh that failed for network reasons tries again

async function connect() {
  clearTimeout(connectRetry);
  connectRetry = null;
  const clientId = process.env.TWITCH_CLIENT_ID;
  const token = process.env.TWITCH_USER_ACCESS_TOKEN;
  const broadcasterId = process.env.TWITCH_BROADCASTER_ID;

  if (!clientId || !token || !broadcasterId) {
    console.warn('[twitch] Missing credentials — run setup at http://localhost:3000/setup');
    return;
  }

  // Socket already exists (open, connecting, or closed-but-reconnecting via
  // the close handler). Don't open a second connection — let existing
  // machinery handle it. Only proceed when ws is null, which happens when
  // the server started with an expired token and never got to connectEventSub().
  if (ws !== null) return;

  try {
    await ensureFreshToken();
  } catch (err) {
    console.warn('[twitch] Token refresh failed:', err.message);
    if (err.auth) { console.warn('[twitch] Re-run setup at http://localhost:3000/setup'); return; }
    // No network yet (or Twitch down): try again, like a dropped connection does
    if (ws === null) connectRetry = setTimeout(connect, 5000);
    return;
  }

  connectEventSub();
}

module.exports = { connect, reconnect, setEventHandler, setChatHandler, setModerationHandler, setNoticeHandler, setFollowHandler, setBitsHandler, setRewardHandler, setStreamHandler, setReconnectHandler, replayRedemption, claimRedemption, followStatus, bitsStatus, ensureFreshToken, setEnvValue };
