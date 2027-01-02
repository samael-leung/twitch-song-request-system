// server/index.js
require('dotenv').config();
const appLog = require('./app-log');
appLog.start();   // first: this run's log folder gets everything after (app-log.js)
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const { version: APP_VERSION } = require('../package.json');   // YYYY.MM-W, see CHANGELOG.md
const fs = require('fs');
const { isAllowedRequest } = require('./request-guard');

const { startAutoRefresh } = require('./sheets');
const { matchSong } = require('./matcher');
const { registerClient, addSong, addPending, updatePending, acceptPending, skipSong, clearQueue, getState, deleteSong, moveSong, redrawSong, broadcastSettings, broadcastRaw, setRedemptionHook, forgetRedemption } = require('./queue');
const { connect: connectTwitch, setEventHandler, setChatHandler, setModerationHandler, setNoticeHandler, setFollowHandler, setBitsHandler, setRewardHandler, setStreamHandler, setReconnectHandler, replayRedemption, claimRedemption, followStatus, bitsStatus } = require('./twitch');
const { registerCommand, handleChatEvent, prefixes: commandPrefixes } = require('./chat-router');
const bot = require('./bot');
const mood = require('./mood');
const giveaway = require('./giveaway');
const { songKey } = require('../shared/song-key');
const chatLog = require('./chat-log');
const chatBadges = require('./chat-badges');
const songNotes = require('./song-notes');
const look = require('./look');
const songTabs = require('./song-tabs');
const config = require('./config');
const registerShoutout = require('./commands/shoutout');
const registerWatch = require('./commands/watch');
const registerReplay = require('./commands/replay');
const registerStop = require('./commands/stop');
const registerThanks = require('./commands/thanks');
const registerEndingThanks = require('./commands/ending-thanks');
const endingCredits = require('./ending-credits');
const endingRaid = require('./ending-raid');
const raidSuggest = require('./raid-suggest');
const redemptions = require('./redemptions');
const firstChat = require('./first-chat');
const chatSend = require('./chat-send');
const chatMod = require('./chat-mod');
const modes = require('./modes');
const singCheck = require('./sing-check');
const outfits = require('./outfits');
const vtubeStudio = require('./vtube-studio');
const vtsOutfits = require('./vts-outfits');
const animations = require('./animations');
const alerts = require('./alerts');
const rewardEffects = require('./reward-effects');
const weather = require('./weather');
const streamApp = require('./stream-app');
const streamSession = require('./stream-session');
const { generateIfMissing: generateSponsorVoice, voiceUrl: sponsorVoiceUrl } = require('./sponsor-voice');
const sponsorRoll = require('./sponsor-roll');
sponsorRoll.setDeps({ voiceUrl: sponsorVoiceUrl, soundFiles: () => animations.files().filter(f => /.(mp3|wav|ogg|m4a)$/i.test(f)) });
const mediaQueue = require('./media-queue');
const { init: initHistory, recordRequest, getHistory } = require('./history');
const { pickRandom } = require('./random');
const setupRouter = require('./setup-routes');
const leihu = require('./leihu');
const streamWindow = require('./stream-window');
const linkFinder = require('./link-finder');
const { errorBody, message, UserError } = require('./messages');
const { nodeStatus } = require('./node-check');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, verifyClient: ({ req }) => isAllowedRequest(req) });

app.use((req, res, next) => {
  if (isAllowedRequest(req)) return next();
  console.warn(`[guard] Blocked ${req.method} ${req.url} (host=${req.headers.host}, origin=${req.headers.origin})`);
  res.status(403).end();
});

// ── Body parser ───────────────────────────────────────────────────────────────
app.use((req, res, next) => {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => {
    const buf = Buffer.concat(chunks);
    req.rawBody = buf.toString('utf8');
    try { req.body = JSON.parse(buf.toString('utf8')); } catch (_) { req.body = {}; }
    next();
  });
});

// ── Setup API routes (must be before static middleware) ───────────────────────
app.use('/setup/api', setupRouter);

// ── Static files ──────────────────────────────────────────────────────────────
app.use('/overlay', express.static(path.join(__dirname, '..', 'overlay')));
app.use('/dashboard', express.static(path.join(__dirname, '..', 'dashboard')));
app.use('/setup', express.static(path.join(__dirname, '..', 'setup')));
app.use('/clip-player', express.static(path.join(__dirname, '..', 'clip-player')));
app.use('/alert-media', express.static(animations.MEDIA_DIR));   // the animations' pictures and sounds (animations.js)
app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));   // language helper + strings
app.use('/docs', express.static(path.join(__dirname, '..', 'docs')));       // starter guide, song list template

// ── Setup detection: redirect to wizard if not configured ─────────────────────
// Setup is done once Twitch is (setup-state.js); song requests (the 點歌 reward, the sheet) are optional
const setupState = require('./setup-state');
function isSetupComplete() {
  return setupState.twitchReady();
}

app.get('/', (req, res) => {
  // Forward the query string (e.g. ?lang=zh-TW from the startup scripts) so the
  // wizard opens in the right language even on a redirect from here.
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  if (!isSetupComplete()) return res.redirect('/setup' + qs);
  res.redirect('/dashboard' + qs);
});

// Starts the song queue services (sheets, Twitch connection, history) the
// first time configuration becomes complete — either at boot, or mid-run
// when the setup wizard finishes writing .env. Without this, finishing the
// wizard would leave the dashboard open with no song list until restart.
// A song sheet set up later (song requests are optional) is read as soon as it's saved.
//
// initHistory() is called every time (it's a cheap no-op once initialized)
// rather than gated behind the one-time flag below: HISTORY_SHEET_ID comes
// from the wizard's *optional* history-sheet step, which the user can
// complete after the required fields already triggered this function — so
// it may not exist yet on the first pass and needs a later retry.
let coreServicesStarted = false;
let sheetLoaded = null;   // the sheet and columns the song list was last read with
async function activateServiceIfReady() {
  if (!isSetupComplete()) return;
  openDeferredStreamWindow();   // The launcher may have opened setup before Twitch was ready.
  const sheetKey = [process.env.GOOGLE_SHEET_ID, process.env.SHEET_SONG_COLUMN, process.env.SHEET_ARTIST_COLUMN, process.env.SHEET_KEY_COLUMN].join('|');
  if (coreServicesStarted && sheetKey !== sheetLoaded && setupState.sheetReady()) {
    sheetLoaded = sheetKey;
    require('./sheets').fetchSongs().catch(err => console.error('[sheets] Could not read the song sheet:', err.message));
  }
  if (!coreServicesStarted) {
    coreServicesStarted = true;
    sheetLoaded = sheetKey;
    console.log('\n[setup] Configuration complete — starting song queue services...\n');
    await startAutoRefresh();
    // EXCLUDED_TABS (before 2026.11-4) → the practice tab and each reward's tabs, once
    const moved = songTabs.migrate(process.env, require('./sheets').getTabs());
    if (Object.keys(moved).length) {
      setupRouter.writeEnvValues(moved);
      console.log(`[tabs] EXCLUDED_TABS moved: the practice tab is now "${moved.PRACTICE_TAB || '(none)'}"`);
    }
    // Live or not, checked now and then too: a go-live / end event can be missed while reconnecting
    setInterval(() => streamSession.refresh(), 10 * 60 * 1000);
  }
  // Called every time setup is complete — handles both first start and
  // re-auth after token expiry. connect() is idempotent: it no-ops when a
  // socket already exists, so this is safe to call on any config change.
  await connectTwitch();
  await streamSession.refresh();
  // 🎁 tickets bought while the app was closed, ones not checked yet, and closing times that passed
  giveaway.catchUp().then(() => giveaway.setLive()).catch(err => console.error('[giveaway] Catching up:', err.message));
  // Twitch's "first message in the channel" flag, for the Chat tab
  firstChat.start(redemptions.channelLogin, chatLog.markFirst)
    .catch(err => console.error('[first-chat] Could not start:', err.message));
  await initHistory();
}
setupRouter.setConfigChangeCallback(() => activateServiceIfReady().catch(err => {
  console.error('Error starting services after setup:', err);
}));

// ── Chat command registration ─────────────────────────────────────────────────
mediaQueue.init(broadcastRaw);
mediaQueue.setWaitingListener(waiting => sendChat({ type: 'media-waiting', waiting }));   // the top bar's "⏸ N waiting"
registerShoutout(registerCommand);
registerWatch(registerCommand);
registerReplay(registerCommand);
registerStop(registerCommand);
registerThanks(registerCommand);
registerEndingThanks(registerCommand);
songNotes.init(broadcastRaw);   // "last sung" notes for songs named in chat go to the song overlay
// 🤖 Chat bot (bot.js): the streamer's own commands and timers, posted as the streamer
bot.init({
  send: text => chatSend.send(text),
  session: () => streamSession.get(),
  language: () => chatLanguage(),   // $(uptime) / $(followage) words: the chat language
  reserved: () => [...commandPrefixes(), ...giveaway.reserved()],   // and 🎁 !我的抽獎券, keywords
  token: () => require('./twitch').ensureFreshToken(),
});
setChatHandler((event) => {
  try { chatLog.addChat(event, songNotes.check); } catch (err) { console.error('[chat-log] Could not log a message:', err.message); }
  if (bot.isOwn(event)) return;   // the bot's own reply or timer: never a command, even if it starts with "!"
  handleChatEvent(event);
  giveaway.noteReply(event);
  giveaway.onChat(event);
  raidSuggest.onChat(event);   // 🚀 chat saying good night opens the raid suggestions
  bot.onChat(event).catch(err => console.error('[bot] Could not answer a command:', err.message));
});
setModerationHandler(chatLog.onModeration);
// Subs, gifts, raids and follows: shown in the Chat tab, thanked by !endingtk (ending-credits.js)
setNoticeHandler((event) => {
  let rec = null;
  try { rec = chatLog.addNotice(event); } catch (err) { console.error('[chat-log] Could not log a chat notice:', err.message); }
  endingRaid.onRecord(rec);   // a raid coming in stops ours with the ending roll
  raidSuggest.onRecord(rec);  // 🚀 kept for raid suggestions (raiding back)
});
setFollowHandler((event) => {
  try { chatLog.addFollow(event); } catch (err) { console.error('[chat-log] Could not log a follow:', err.message); }
});
// Bits spent on Power-ups / combos: thanked with the cheers by !endingtk
setBitsHandler((event) => {
  try { chatLog.addBitsUse(event); } catch (err) { console.error('[chat-log] Could not log Bits used:', err.message); }
});
// Redemptions done or refunded (Chat tab, Twitch's queue, or songs leaving the queue: redemptions.js)
setRewardHandler((type, event) => {
  if (type === 'channel.channel_points_custom_reward.remove') return redemptions.onRewardRemoved(event);
  if (event.status !== 'unfulfilled') forgetRedemption(event.id);
  giveaway.onRedemptionUpdate(event);   // a 🎁 ticket refunded on Twitch by hand leaves its giveaway
  try { chatLog.setRedeemStatus(event.id, event.status, event.redeemed_at); } catch (err) { console.error('[chat-log] Could not log a redemption update:', err.message); }
});
setRedemptionHook(redemptions.settle);
// O02: a refund / done Twitch still didn't take after the retries: the dashboard shows it
redemptions.setFailureHandler(({ action }) => sendChat({ type: 'redeem-failed', action }));
// The stream went live / ended: the Chat tab's "to announce" starts a new session
setStreamHandler(streamSession.onEvent);
// Back after the connection to Twitch dropped: EventSub doesn't send what came meanwhile. Live or
// not (a go-live / end may be missed), and the redemptions made during the gap (a little before
// Twitch was last heard from, in case of clock differences; ones that did come in are skipped)
// startup: the first connection since the app started (T03): what came while it was closed. After a restart the
// in-memory "seen" list is empty, so ones the restored queue or today's chat log already has are skipped.
let chatLogLoaded;
const chatLogReady = new Promise(r => { chatLogLoaded = r; });   // start() reads today's chat log after connecting
// N02: the start's own live check and 🎁 catch-up fail without network, so the first connection runs them too
// (giveaway.catchUp runs one at a time and skips what's done). N09: of what came while the app was closed, only
// song requests count; the rest is refunded.
setReconnectHandler(async ({ since, startup }) => {
  streamSession.refresh();
  if (startup) giveaway.catchUp().then(() => giveaway.setLive()).catch(err => console.error('[giveaway] Catching up:', err.message));
  if (!since) return;
  if (startup) await chatLogReady;
  let missed = await redemptions.missedSince(since - 30000);
  const { nowPlaying, queue, pending } = getState();
  const known = new Set([nowPlaying, ...queue, ...pending].map(e => e && e.redemption && e.redemption.id).filter(Boolean));
  for (const r of chatLog.getRecent().records) if (r.kind === 'redeem') known.add(r.id);
  missed = missed.filter(ev => !known.has(ev.id));
  if (startup) {
    const { handle, refund } = redemptions.startupSplit(missed, {
      isTicket: id => giveaway.isTicketReward(id),
      isMood: id => require('./reward-uses').useOf(id) === 'mood',
    });
    // claimed first: one whose notification came in meanwhile is played, not refunded; one refunded here isn't
    // played when its notification comes late (R05)
    for (const ev of refund) if (claimRedemption(ev)) redemptions.settle({ id: ev.id, rewardId: ev.reward.id }, 'refund');
    if (refund.length) console.log(`[event] ${refund.length} redemption(s) made while the app was closed (not song requests): refunded`);
    missed = handle;
  }
  const handed = missed.filter(replayRedemption);
  if (handed.length) console.log(`[event] ${handed.length} redemption(s) made while ${startup ? 'the app was closed' : 'disconnected'}, handled now`);
  if (!startup) giveaway.catchUp().catch(err => console.error('[giveaway] Catching up:', err.message));   // a start: above
});
streamSession.init((session) => {
  sendChat({ type: 'chat-session', ...session });
  giveaway.setLive().catch(err => console.error('[giveaway] Going live / offline:', err.message));   // 🎁 tickets: buyable only while live
});
singCheck.init(msg => sendChat(msg));   // before modes.init: it tells sing-check the modes
modes.init(msg => sendChat(msg));   // after mediaQueue.init: a mode may hold clips
endingRaid.init(msg => sendChat(msg));
// 🚀 Raid suggestions: our raids from chat-mod, the follows scope, the stream session for "good night"
raidSuggest.init({
  send: msg => sendChat(msg),
  session: () => streamSession.get(),
  helix: chatMod.helix,
  canFollows: async () => (await chatMod.permissions()).follows,
});
chatMod.setRaidListener(raidSuggest.onRaid);
outfits.init({ send: msg => sendChat(msg), saveEnv: values => setupRouter.writeEnvValues(values) });
vtubeStudio.init({ send: msg => sendChat(msg), saveEnv: values => setupRouter.writeEnvValues(values) });
vtsOutfits.init({ send: msg => sendChat(msg), saveEnv: values => setupRouter.writeEnvValues(values) });
// 🌦️ Weather: the overlays and dashboards get what's showing; a viewer's weather is done when it starts, iRO's line in chat
weather.init({ send: msg => sendWeather(msg), say: text => chatSend.send(text), settle: (r, action) => redemptions.settle(r, action), language: () => chatLanguage() });
// 🎞️ Animations: a reward no animation can use from where it is now is paused on Twitch (app-made rewards only)
alerts.init(msg => sendAlerts(msg));
rewardEffects.init({ toOverlays: msg => sendEffects(msg), toDashboards: msg => sendChat(msg) });
animations.init({ preserveLegacy: true, send: msg => sendAnimation(msg), toDashboards: msg => sendChat(msg),
  setPaused: (rewardId, paused) => redemptions.setRewardPaused(rewardId, paused),
  appRewards: async () => new Map([...(await redemptions.manageableRewards())].filter(([id]) => !rewardEffects.hasEffect(id))) });
// 🎁 Giveaways: tickets checked with giveaway-check.js, settled and paused through redemptions.js, lines posted as you
giveaway.init({
  groupsOf: (userId, needed) => require('./giveaway-check').groupsOf(userId, needed),
  settle: (rewardId, id, action) => redemptions.setStatus(rewardId, id, action),
  createReward: (o) => redemptions.createReward(o),
  setPaused: (rewardId, paused) => redemptions.setRewardPaused(rewardId, paused),
  deleteReward: (rewardId) => redemptions.deleteReward(rewardId),
  unfulfilled: (rewardId) => redemptions.unfulfilledOf(rewardId),
  say: (text) => chatSend.send(text),
  live: () => streamSession.get().live,
  language: () => chatLanguage(),   // ticket replies, !我的抽獎券, winners: the chat language
  toDashboards: (msg) => sendChat(msg),
  toOverlays: (msg) => sendGiveaway(msg),
  toPreview: (msg) => sendGiveawayPreview(msg),
  avatars: (ids) => require('./giveaway-check').avatarsOf(ids),
  soundFiles: () => animations.files().filter(f => /\.(mp3|wav|ogg|m4a)$/i.test(f)),
});

// Returns the matching random-reward config object if the given rewardId is
// a configured random reward, or null if it isn't.
function parseRandomReward(rewardId) {
  if (!rewardId) return null;
  const multi = process.env.TWITCH_RANDOM_REWARDS;
  if (!multi) return null;
  try {
    const rewards = JSON.parse(multi);
    return rewards.find(r => r.id === rewardId) || null;
  } catch (_) {
    console.error('[event] TWITCH_RANDOM_REWARDS is not valid JSON — re-run setup to fix it');
    return null;
  }
}

// ── Twitch event handler (called by twitch.js on redemption) ──────────────────
setEventHandler(async (event) => {
  const requestText = event?.user_input?.trim();
  const rewardId = event?.reward?.id;
  const requester = event?.user_name;
  // Sung → done, removed from the queue → refunded (queue.js); only for rewards the app made
  const redemption = event?.id && rewardId ? { id: event.id, rewardId } : null;

  console.log(`[event] Redemption from @${requester}: "${requestText}" (reward: ${rewardId})`);
  try { chatLog.addRedemption(event); } catch (err) { console.error('[chat-log] Could not log a redemption:', err.message); }
  if (giveaway.onRedemption(event)) return;   // 🎁 a giveaway ticket: checked, entered or refunded
  if (outfits.onRedemption(event)) return;   // 👕 waits for the streamer's pick in the dashboard
  if (vtsOutfits.onRedemption(event)) return;   // 👕 VTube Studio: a cloth hotkey (its own, your pick, or a 🎡 wheel)
  if (weather.onRedemption(event, id => require('./reward-uses').useOf(id) === 'weather')) return;   // 🌦️ now, or after the one showing
  if (require('./reward-uses').useOf(rewardId) === 'mood') { startMoodPick({ requester, text: requestText || '', redemption }); return; }

  // Random song reward(s) — each entry in TWITCH_RANDOM_REWARDS can restrict to specific sheet tabs.
  const matchedRandom = parseRandomReward(rewardId);
  if (matchedRandom) {
    const { queue, nowPlaying, playedSongs } = getState();
    const exclude = [...(nowPlaying ? [nowPlaying] : []), ...queue, ...playedSongs];
    const allowedTabs = matchedRandom.tabs || [];
    const picked = pickRandom(exclude, allowedTabs);
    if (picked) {
      addSong({ title: picked.title, artist: picked.artist, key: picked.key || '', requester, isRandom: true, tabs: allowedTabs, redemption });
      const tabInfo = allowedTabs.length > 0 ? ` [${allowedTabs.join('/')}]` : '';
      console.log(`[random] Added "${picked.title}" for @${requester}${tabInfo}`);
    } else if (redemption) {
      redemptions.settle(redemption, 'refund');   // nothing left to draw
    }
    return;
  }

  // Regular song request — only process if this matches the configured reward ID
  const songRewardId = process.env.TWITCH_REWARD_ID;
  if (!songRewardId || rewardId !== songRewardId) {
    console.log(`[event] Ignored — reward ${rewardId} is not the song request reward (TWITCH_REWARD_ID)`);
    return;
  }
  if (!requestText) {
    console.log(`[event] Ignored — song request reward has no text input`);
    return;
  }

  const result = matchSong(requestText);

  if (result.matched && result.confident) {
    addSong({ title: result.song.title, artist: result.song.artist, key: result.song.key || '', requester, redemption });
    console.log(`[queue] Added "${result.song.title}" for @${requester} (${result.confidence}%)`);
  } else if (result.candidates?.length > 1) {
    addPending({ title: '', artist: '', requester, originalRequest: requestText, confidence: result.confidence, candidates: result.candidates, redemption });
    console.log(`[queue] ${result.candidates.length} candidates for "${requestText}" → pending`);
  } else if (result.matched && !result.confident) {
    addPending({ title: result.song.title, artist: result.song.artist, requester, originalRequest: requestText, confidence: result.confidence, redemption });
    console.log(`[queue] Weak match "${result.song.title}" (${result.confidence}%) → pending`);
  } else {
    addPending({ title: '', artist: '', requester, originalRequest: requestText, confidence: null, redemption });
    console.log(`[queue] No match for "${requestText}" → pending`);
  }
});

// 🎭 情境點歌 (mood.js): the redemption waits in Pending Review while Claude picks, then until the streamer
// sends it (queued + the line posted in chat), picks again or refuses it (refunded, like any pending song).
mood.init({
  songs: () => require('./sheets').getSongs().filter(s => songTabs.canRequest(s.tab)),
  lyrics: (title, artist) => leihu.lyricsFor(title, artist),
});
// Picks that were still being made when the app stopped can be picked again
for (const p of getState().pending) {
  if (p.mood && p.mood.state === 'thinking') updatePending(p, { mood: { ...p.mood, state: 'failed', code: 'moodInterrupted', error: 'interrupted' } });
}

function startMoodPick({ requester, text, redemption }) {
  const entry = addPending({ title: '', artist: '', requester, originalRequest: text || '🎭', confidence: null, redemption });
  // id: the pick log's lines for this one request (each pick, then sent or refused)
  updatePending(entry, { mood: { state: 'thinking', text, tried: [], id: require('crypto').randomBytes(4).toString('hex') } });
  console.log(`[mood] @${requester} asked for a song: "${text}"`);
  runMoodPick(entry);
}

const round4 = (usd) => Math.round((usd || 0) * 10000) / 10000;

// Not the songs queued, sung this stream, waiting in Pending Review, or already offered for this request
async function runMoodPick(entry) {
  const { nowPlaying, queue, playedSongs, pending } = getState();
  const exclude = [nowPlaying, ...queue, ...playedSongs, ...pending.filter(p => p !== entry)]
    .filter(s => s && s.title).map(s => songKey(s.title, s.artist)).concat(entry.mood.tried || []);
  try {
    const p = await mood.pick({ text: entry.mood.text, requester: entry.requester, exclude });
    mood.logPick({ id: entry.mood.id, event: 'picked', try: (entry.mood.tried || []).length + 1, requester: entry.requester,
      text: entry.mood.text, title: p.title, artist: p.artist, reason: p.reason, lines: p.lines, usd: round4(p.usd) });
    updatePending(entry, {
      title: p.title, artist: p.artist, key: p.key,
      mood: { ...entry.mood, state: 'picked', lines: p.lines, reason: p.reason, tags: mood.tagsOf(p.title, p.artist), tried: [...(entry.mood.tried || []), p.songKey] },
    });
    console.log(`[mood] Picked "${p.title}" for @${entry.requester}`);
  } catch (err) {
    console.error('[mood] Could not pick a song:', err.message);
    mood.logPick({ id: entry.mood.id, event: 'failed', requester: entry.requester, text: entry.mood.text,
      code: err.messageCode || '', error: err.message, usd: round4(err.usd || 0) });
    updatePending(entry, { mood: { ...entry.mood, state: 'failed', ...errorBody(err) } });
  }
}

// ── REST API ──────────────────────────────────────────────────────────────────
app.get('/api/queue', (req, res) => res.json(getState()));
app.post('/api/skip', (req, res) => {
  const { nowPlaying } = getState();
  // addedAt: the song the ✓ was pressed on; a second click finds the next song and does nothing
  const { addedAt } = req.body || {};
  if (addedAt != null && (!nowPlaying || nowPlaying.addedAt !== Number(addedAt))) return res.status(409).json(message('songGone', {}, 'that song has already moved — the list is up to date now'));
  if (nowPlaying) recordRequest({ title: nowPlaying.title, artist: nowPlaying.artist, requester: nowPlaying.requester });
  res.json({ nowPlaying: skipSong() });
});
app.post('/api/clear', (req, res) => { clearQueue(); res.json({ ok: true }); });

app.post('/api/add', (req, res) => {
  const { title, artist, key, requester } = req.body;
  if (!title) return res.status(400).json(message('titleRequired', {}, 'title required'));
  const entry = addSong({ title: title.trim(), artist: artist || '', key: key || '', requester: requester || 'manual' });
  res.json({ ok: true, entry });
});

app.post('/api/delete', (req, res) => {
  const { zone, index, addedAt } = req.body;
  const gone = zone === 'pending' ? getState().pending[index] : null;
  const result = deleteSong(zone, index, addedAt);
  if (!result) return res.status(409).json(message('songGone', {}, 'that song has already moved — the list is up to date now'));
  if (gone && gone.mood) mood.logPick({ id: gone.mood.id, event: 'refused', requester: gone.requester, title: gone.title, artist: gone.artist });
  res.json({ ok: true });
});

app.post('/api/move', (req, res) => {
  const { fromZone, fromIndex, toZone, toIndex, addedAt } = req.body;

  // Record history only when nowPlaying is moved to played (song was actually performed)
  let toRecord = null;
  if (fromZone === 'nowPlaying' && toZone === 'played') {
    const { nowPlaying } = getState();
    if (nowPlaying) toRecord = { title: nowPlaying.title, artist: nowPlaying.artist, requester: nowPlaying.requester };
  }

  const result = moveSong(fromZone, fromIndex, toZone, toIndex, addedAt);
  if (!result) return res.status(409).json(message('songGone', {}, 'that song has already moved — the list is up to date now'));
  if (toRecord) recordRequest(toRecord);
  res.json({ ok: true });
});

// addedAt sent with a click (T01 / N03): the song at that place now isn't the one it was pressed on
const movedOn = (entry, addedAt) => addedAt != null && (!entry || entry.addedAt !== Number(addedAt));

app.post('/api/accept-pending', async (req, res) => {
  const { index, title, artist, candidateIndex } = req.body;
  const ci = candidateIndex != null ? Number(candidateIndex) : null;
  // 🎭: the song Claude picked, and the line the streamer chose (中文 or English, as they left it) posted once it's queued
  const entry = getState().pending[index];
  if (movedOn(entry, req.body.addedAt)) return res.status(409).json(message('songGone', {}, 'that song has already moved — the list is up to date now'));
  const picked = entry && entry.mood;
  if (picked && picked.state !== 'picked') return res.status(400).json(message('moodNotPicked', {}, 'No song picked yet.'));
  const line = picked ? String(req.body.moodLine ?? picked.lines?.zh ?? '').replace(/[\r\n]+/g, ' ').trim() : '';
  const result = picked ? acceptPending(index) : acceptPending(index, title, artist, ci);
  if (!result) return res.status(400).json({ error: 'invalid index' });
  // the pick log: which line went out (中文, English, or changed by the streamer)
  const sent = (posted) => picked && mood.logPick({ id: picked.id, event: 'sent', requester: entry.requester, title: entry.title,
    artist: entry.artist, line, as: line === picked.lines?.zh ? 'zh' : line === picked.lines?.en ? 'en' : line ? 'edited' : 'none', posted });
  if (!line) { sent(false); return res.json({ ok: true }); }
  try {
    await chatSend.send(line);
    sent(true);
    res.json({ ok: true, posted: true });
  } catch (err) {
    sent(false);
    res.json({ ok: true, posted: false, ...errorBody(err) });   // queued all the same
  }
});

// Permissions the Twitch login lacks (authorized before the app asked for them): the dashboard's banner
// says which features wait for them and links to authorizing again. Unknown (Twitch not reachable): none.
app.get('/api/twitch/permissions', async (req, res) => {
  try {
    await require('./twitch').ensureFreshToken();
    const { data } = await axios.get('https://id.twitch.tv/oauth2/validate', {
      headers: { Authorization: `OAuth ${process.env.TWITCH_USER_ACCESS_TOKEN}` }, timeout: 10000,
    });
    const have = new Set(data.scopes || []);
    res.json({ missing: setupRouter.SCOPES.filter(s => !have.has(s)) });
  } catch (err) {
    res.json({ missing: [], unknown: true });
  }
});

// 🎭 情境點歌: status (never the key), the key, tagging the songs by mood, picking again for a request
app.get('/api/mood', (req, res) => res.json(mood.status()));
app.post('/api/mood/key', (req, res) => {
  const key = String(req.body?.key || '').trim();
  if (key && !/^sk-ant-[\w-]{20,}$/.test(key)) return res.status(400).json(message('moodKeyFormat', {}, 'That does not look like an Anthropic API key (sk-ant-…).'));
  setupRouter.writeEnvValues({ ANTHROPIC_API_KEY: key });
  res.json(mood.status());
});
app.post('/api/mood/tag', async (req, res) => {
  try { res.json({ ...(await mood.startTagging()), status: mood.status() }); } catch (err) { res.status(err.messageCode ? 400 : 500).json(errorBody(err)); }
});
app.post('/api/mood/repick', (req, res) => {
  const entry = getState().pending[Number(req.body?.index)];
  if (movedOn(entry, req.body?.addedAt)) return res.status(409).json(message('songGone', {}, 'that song has already moved — the list is up to date now'));
  if (!entry || !entry.mood) return res.status(400).json({ error: 'invalid index' });
  if (entry.mood.state === 'thinking') return res.json({ ok: true });
  updatePending(entry, { title: '', artist: '', mood: { ...entry.mood, state: 'thinking', lines: null, reason: '', code: undefined, error: undefined } });
  runMoodPick(entry);
  res.json({ ok: true });
});

app.post('/api/redraw', (req, res) => {
  const { zone, index } = req.body;
  const state = getState();

  // Get the song being replaced (to preserve its requester)
  let currentSong;
  if (zone === 'nowPlaying') currentSong = state.nowPlaying;
  else if (zone === 'queue') currentSong = state.queue[index];
  else return res.status(400).json({ error: 'invalid zone' });
  if (movedOn(currentSong, req.body.addedAt)) return res.status(409).json(message('songGone', {}, 'that song has already moved — the list is up to date now'));
  if (!currentSong) return res.status(400).json({ error: 'no song at that position' });

  // Exclude everything currently in the queue (including the song being replaced,
  // so it won't be re-drawn on the next pick)
  const exclude = [...(state.nowPlaying ? [state.nowPlaying] : []), ...state.queue, ...state.playedSongs];

  const tabs = currentSong.tabs || [];
  const picked = pickRandom(exclude, tabs);
  if (!picked) return res.status(400).json(message('noRedraw', {}, 'no songs available to redraw'));

  const ok = redrawSong(zone, index, { ...picked, requester: currentSong.requester, tabs, redemption: currentSong.redemption });
  if (!ok) return res.status(400).json(message('redrawFailed', {}, 'redraw failed'));

  console.log(`[random] Redrawn to "${picked.title}" for @${currentSong.requester}`);
  res.json({ ok: true });
});

app.post('/api/refresh-songs', async (req, res) => {
  const { fetchSongs } = require('./sheets');
  const songs = await fetchSongs();
  res.json({ ok: true, count: songs.length });
});

// ── HLS proxy ─────────────────────────────────────────────────────────────────
// HLS.js fetches m3u8 playlists and .ts segments via XHR. When the page is on
// localhost:3000 and the CDN is Twitch's servers, the browser enforces CORS and
// blocks the requests. This proxy makes all HLS traffic go through localhost so
// HLS.js sees only same-origin requests with no CORS issues.
//
// For m3u8 files: rewrites every non-comment URL (segment, key, sub-playlist)
// to point back through this proxy so the chain works recursively.
// For segments (.ts): streams the bytes through as-is.

const axios = require('axios');

function isTwitchHlsUrl(urlStr) {
  try {
    const { protocol, hostname } = new URL(urlStr);
    if (protocol !== 'https:') return false;
    return hostname.endsWith('.twitch.tv')
      || hostname.endsWith('.twitchsvc.net')
      || hostname.endsWith('.twitch.com')
      || hostname.endsWith('.cloudfront.net')   // Twitch uses AWS CloudFront for clip segments
      || hostname === 'clips.twitch.tv';
  } catch { return false; }
}

function hlsProxyUrl(absoluteUrl) {
  return `/api/hls?url=${encodeURIComponent(absoluteUrl)}`;
}

function rewriteM3u8(text, baseUrl) {
  const base = new URL(baseUrl);
  // Rewrite any non-comment, non-empty line that is a URI
  return text.replace(/^(?!#)(\S+)$/gm, (match) => {
    try {
      return hlsProxyUrl(new URL(match, base).toString());
    } catch { return match; }
  });
}

app.get('/api/hls', async (req, res) => {
  const { url } = req.query;
  if (!url || !isTwitchHlsUrl(url)) {
    console.warn('[hls-proxy] Blocked:', url?.slice(0, 120));
    return res.status(403).end();
  }
  try {
    const upstream = await axios.get(url, {
      responseType: 'arraybuffer',
      headers: { 'Accept': '*/*', 'User-Agent': 'Mozilla/5.0' },
    });
    const ct = upstream.headers['content-type'] || '';
    const isPlaylist = ct.includes('mpegurl') || url.split('?')[0].endsWith('.m3u8');
    console.log(`[hls-proxy] ${upstream.status} ${isPlaylist ? 'm3u8' : 'segment'} ${url.slice(0, 80)}`);
    if (isPlaylist) {
      const text = Buffer.from(upstream.data).toString('utf8');
      res.set('Content-Type', 'application/vnd.apple.mpegurl');
      res.set('Access-Control-Allow-Origin', '*');
      res.send(rewriteM3u8(text, url));
    } else {
      res.set('Content-Type', ct || 'video/mp2t');
      res.set('Access-Control-Allow-Origin', '*');
      res.send(Buffer.from(upstream.data));
    }
  } catch (err) {
    const status = err.response?.status;
    console.error(`[hls-proxy] ${status ?? 'ERR'} ${err.message} — ${url?.slice(0, 100)}`);
    if (!res.headersSent) res.status(502).end();
  }
});

// GET /api/clip-stream?url=<encoded-signed-m3u8-url>
// Downloads all HLS segments server-side and streams them as a single
// concatenated MPEG-TS blob. The clip player uses a plain <video src> tag —
// no HLS.js or MSE needed, works in any Chromium 106+ (OBS/Streamlabs CEF).
// Before sending, ffmpeg measures how loud the clip is (clip-level.js): X-Clip-Level / X-Clip-Gain-Db
// tell the clip player how far to turn it up or down.
async function sendClip(res, url, body, type, ext) {
  const { level, gainDb } = await require('./clip-level').levelFor(url, body, ext);
  res.set('Content-Type', type);
  res.set('Content-Length', body.length);
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Expose-Headers', 'X-Clip-Level, X-Clip-Gain-Db');
  res.set('X-Clip-Level', level);
  res.set('X-Clip-Gain-Db', String(gainDb));
  res.send(body);
}
app.get('/api/clip-stream', async (req, res) => {
  const { url } = req.query;
  if (!url || !isTwitchHlsUrl(url)) return res.status(403).end();

  try {
    const fetchOpts = { responseType: 'text', headers: { 'Accept': '*/*', 'User-Agent': 'Mozilla/5.0' } };

    // Direct MP4 (newer Twitch clips) — proxy the file through as-is
    if (url.split('?')[0].endsWith('.mp4')) {
      const r = await axios.get(url, { responseType: 'arraybuffer', headers: { 'Accept': '*/*', 'User-Agent': 'Mozilla/5.0' } });
      const body = Buffer.from(r.data);
      console.log(`[clip-stream] MP4 ${(body.length / 1024 / 1024).toFixed(1)} MB`);
      return await sendClip(res, url, body, 'video/mp4', 'mp4');
    }

    // HLS playlist — fetch segments and concatenate as MPEG-TS
    let playlistText = (await axios.get(url, fetchOpts)).data;
    let playlistBase = url;

    // If variant playlist (no #EXTINF lines), follow the first quality entry
    if (!playlistText.includes('#EXTINF')) {
      const firstEntry = playlistText.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#'));
      if (!firstEntry) return res.status(502).send('Empty variant playlist');
      const subUrl = new URL(firstEntry, url).toString();
      if (!isTwitchHlsUrl(subUrl)) return res.status(403).end();
      playlistText = (await axios.get(subUrl, fetchOpts)).data;
      playlistBase = subUrl;
    }

    // Parse segment URLs (non-comment, non-empty lines)
    const segmentUrls = [];
    for (const line of playlistText.split('\n')) {
      const t = line.trim();
      if (t && !t.startsWith('#')) {
        try {
          const abs = new URL(t, playlistBase).toString();
          if (isTwitchHlsUrl(abs)) segmentUrls.push(abs);
        } catch {}
      }
    }
    if (!segmentUrls.length) return res.status(502).send('No segments in playlist');

    // Download and concatenate all segments
    const chunks = [];
    for (const seg of segmentUrls) {
      const r = await axios.get(seg, { responseType: 'arraybuffer', headers: { 'Accept': '*/*', 'User-Agent': 'Mozilla/5.0' } });
      chunks.push(Buffer.from(r.data));
    }
    const body = Buffer.concat(chunks);
    console.log(`[clip-stream] ${segmentUrls.length} segments → ${(body.length / 1024 / 1024).toFixed(1)} MB`);
    await sendClip(res, url, body, 'video/mp2t', 'ts');
  } catch (err) {
    console.error('[clip-stream]', err.response?.status ?? 'ERR', err.message);
    if (!res.headersSent) res.status(502).end();
  }
});

// ── Leihu Singsing (backing tracks + lyrics, optional) ───────────────────────
// Leihu Singsing bidirectional selection, alongside the native integration.
require('./leihu-selection-compat')(app);
app.get('/api/leihu/status', (req, res) => res.json(leihu.getStatus()));
app.get('/api/leihu/library', (req, res) => res.json(leihu.getLibrary()));
app.get('/api/sing-check', (req, res) => res.json(singCheck.state()));   // Leihu playing outside a 🎤 mode
// The prompter (dashboard/prompter.html): Leihu's lyrics and position for a tablet behind the mic shield
app.get('/api/prompter', async (req, res) => res.json(await leihu.playback(req.query.ver)));
app.get('/api/prompter/addresses', (req, res) => res.json(lanAddresses().map(ip => `http://${ip}:${server.address().port}/prompter`)));
app.get('/prompter', (req, res) => res.redirect('/dashboard/prompter.html'));

// Manual link for a song imported into Leihu as an audio file. id: null unlinks.
app.post('/api/leihu/link', async (req, res) => {
  const { title, artist, id } = req.body;
  if (!title) return res.status(400).json(message('titleRequired', {}, 'title required'));
  if (id != null && !/^[a-z0-9]{6,16}$/.test(id)) return res.status(400).json({ error: 'invalid id' });
  leihu.setLink(title, artist, id || null);
  res.json({ ok: true });
});

// Import / render the key of one song now, whether or not auto-prepare is on.
app.post('/api/leihu/prepare', async (req, res) => {
  const { title, artist, key } = req.body;
  if (!title) return res.status(400).json(message('titleRequired', {}, 'title required'));
  await leihu.prepare({ title, artist, key }, { retry: true });
  await leihu.refresh();
  res.json({ ok: true });
});

// Open a ready song in Leihu's practice window at its sheet key.
app.post('/api/leihu/open', async (req, res) => {
  const { title, artist, key } = req.body;
  if (!title) return res.status(400).json(message('titleRequired', {}, 'title required'));
  try {
    res.json({ ok: true, key: await leihu.open({ title, artist, key }) });
  } catch (err) {
    res.status(400).json(err.messageCode ? errorBody(err) : { error: err.response?.data?.error || err.message });
  }
});

// Start Leihu without its window (it then shows only in the dashboard's Leihu tab), or close
// it when the song queue started it (leihu-launcher.js)
app.post('/api/leihu/launch', async (req, res) => {
  try {
    if (req.body.action === 'stop') return res.json({ closed: leihu.closeLeihu() });
    res.json(await leihu.launch());
  } catch (err) {
    res.status(400).json(errorBody(err));
  }
});

// The dashboard in a browser window of its own, so OBS can capture the Leihu tab's sound from it
// alone (stream-window.js). The startup scripts open it at the song queue ({ tab: 'queue', lang }); until
// setup is done they open the wizard in the default browser instead.
// From the stream window: setup and Twitch links open in the usual browser, where Twitch is logged in
app.post('/api/open-in-browser', (req, res) => {
  try {
    res.json(streamWindow.openInUsualBrowser(String(req.body.url || ''), PORT));
  } catch (err) {
    res.status(400).json(errorBody(err));
  }
});

let deferredStreamWindow = null;
function openDeferredStreamWindow() {
  if (!deferredStreamWindow || !server.listening || !isSetupComplete()) return false;
  const pending = deferredStreamWindow;
  deferredStreamWindow = null;   // Config changes can be reentrant; open exactly once.
  const lang = ['en', 'zh-TW'].includes(pending.lang) ? `&lang=${pending.lang}` : '';
  const tab = pending.tab === 'queue' ? '' : '#leihu';
  try {
    streamWindow.open(`http://localhost:${server.address().port}/dashboard?window=stream${lang}${tab}`);
    return true;
  } catch (err) {
    deferredStreamWindow = pending;
    console.error('[stream-window] Could not open the dashboard after setup:', err.message);
    return false;
  }
}
app.post('/api/stream-window', (req, res) => {
  if (!isSetupComplete()) {
    deferredStreamWindow = { lang: req.body.lang, tab: req.body.tab };
    console.log('[stream-window] Waiting for setup; the dashboard window will open when Twitch is ready');
    return res.status(409).json({ error: 'setup is not complete', deferred: true });
  }
  const lang = ['en', 'zh-TW'].includes(req.body.lang) ? `&lang=${req.body.lang}` : '';
  const tab = req.body.tab === 'queue' ? '' : '#leihu';
  try {
    res.json(streamWindow.open(`http://localhost:${server.address().port}/dashboard?window=stream${lang}${tab}`));
    deferredStreamWindow = null;
  } catch (err) {
    console.error('[stream-window] Could not open the dashboard window:', err.message);
    res.status(400).json(errorBody(err));
  }
});

// Prepare every sheet song with a YouTube link in Leihu, a few at a time (leihu.js startBulk)
app.post('/api/leihu/bulk', async (req, res) => {
  try {
    res.json(req.body.action === 'stop' ? leihu.stopBulk() : await leihu.startBulk());
  } catch (err) {
    res.status(400).json(err.messageCode ? errorBody(err) : { error: err.response?.data?.error || err.message });
  }
});

// ── YouTube link finder (fills the YTLink column, see link-finder.js) ────────
app.get('/api/links', (req, res) => res.json(linkFinder.getView()));
app.post('/api/links/start', async (req, res) => res.json(await linkFinder.start({ limit: Number(req.body.limit) || 0 })));
app.post('/api/links/stop', (req, res) => res.json(linkFinder.stop()));
app.post('/api/links/accept-confident', (req, res) => res.json({ ok: true, accepted: linkFinder.acceptConfident() }));

// decision: 'accepted' (with videoId: an ID or any YouTube link), 'skipped', or null to undo
app.post('/api/links/decide', (req, res) => {
  const { key, decision, videoId } = req.body;
  if (![null, 'accepted', 'skipped'].includes(decision ?? null)) return res.status(400).json({ error: 'invalid decision' });
  try {
    linkFinder.decide(key, decision ?? null, videoId);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json(errorBody(err));
  }
});

// Can the server edit the song sheet? (a write that changes nothing)
app.post('/api/links/access', async (req, res) => {
  try {
    res.json(await linkFinder.checkAccess());
  } catch (err) {
    res.status(400).json(errorBody(err));
  }
});

app.post('/api/links/save', async (req, res) => {
  try {
    const result = await linkFinder.save();
    if (result.written) require('./sheets').fetchSongs().catch(() => {});
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json(errorBody(err));
  }
});


// ── Songs not on the sheet (Pending Review → 🔍 Find) ────────────────────────
// The pending entry at `index`; `addedAt` (when sent) must match, so a list that changed
// since the page drew it never acts on another request.
function pendingAt(index, addedAt) {
  const entry = getState().pending[Number(index)];
  return entry && (addedAt == null || entry.addedAt === Number(addedAt)) ? entry : null;
}

function youtubeId(link) {
  return leihu.videoId(link) || (/^[A-Za-z0-9_-]{11}$/.test(link || '') ? link : null);
}

// Searches the lyric sites and YouTube for what the viewer typed (or `text`, the card's
// edited title + artist). Answers at once; the result lands on the entry as `found`.
app.post('/api/pending/identify', (req, res) => {
  const entry = pendingAt(req.body.index, req.body.addedAt);
  if (!entry) return res.status(400).json(message('pendingGone', {}, 'this request is no longer pending — reload the page'));
  const text = String(req.body.text || entry.originalRequest || '').trim();
  if (!text) return res.status(400).json(message('titleRequired', {}, 'title required'));
  updatePending(entry, { found: { state: 'searching', text, started: Date.now() } });
  linkFinder.identify(text).then(r => {
    updatePending(entry, {
      title: r.title, artist: r.artist,
      found: { state: 'done', text, ...r, practiceTab: linkFinder.practiceTab() },
    });
    console.log(`[pending] "${text}" → ${r.title} / ${r.artist || '?'} (${r.status}, ${r.candidates.length} videos)`);
  }).catch(err => {
    updatePending(entry, { found: { state: 'failed', text, ...errorBody(err) } });
    console.error(`[pending] Search for "${text}" failed:`, err.message);
  });
  res.json({ ok: true });
});

// Queue the request as `title` / `artist` and prepare `videoId` in Leihu. The song is
// queued even when Leihu can't take it; the reply then carries Leihu's error.
app.post('/api/pending/queue-found', async (req, res) => {
  const { index, addedAt, videoId } = req.body;
  const title = String(req.body.title || '').trim();
  const artist = String(req.body.artist || '').trim();
  if (!pendingAt(index, addedAt)) return res.status(400).json(message('pendingGone', {}, 'this request is no longer pending — reload the page'));
  if (!title) return res.status(400).json(message('titleRequired', {}, 'title required'));
  const vid = youtubeId(videoId);
  if (!vid) return res.status(400).json(message('notYouTube', {}, 'not a YouTube video link'));
  acceptPending(Number(index), title, artist);
  try {
    await leihu.importForSong(vid, { title, artist }, linkFinder.guessTab(`${title} ${artist}`));
    res.json({ ok: true, leihu: true });
  } catch (err) {
    res.json({ ok: true, leihu: false, ...errorBody(err) });
  }
});

// Add the request to the practice tab (song-tabs.js) with its YouTube link.
// The request stays pending, marked addedTo, so it can still be queued or dismissed.
app.post('/api/pending/add-to-sheet', async (req, res) => {
  const { index, addedAt, videoId } = req.body;
  const title = String(req.body.title || '').trim();
  const artist = String(req.body.artist || '').trim();
  const entry = pendingAt(index, addedAt);
  if (!entry) return res.status(400).json(message('pendingGone', {}, 'this request is no longer pending — reload the page'));
  if (!title) return res.status(400).json(message('titleRequired', {}, 'title required'));
  const vid = videoId ? youtubeId(videoId) : null;
  if (videoId && !vid) return res.status(400).json(message('notYouTube', {}, 'not a YouTube video link'));
  try {
    const r = await linkFinder.addToSheet({ title, artist, videoId: vid });
    updatePending(entry, { title, artist, addedTo: r.tab });
    res.json({ ok: true, ...r });
  } catch (err) {
    res.status(400).json(errorBody(err));
  }
});

app.get('/api/history', (req, res) => res.json(getHistory()));
// N05: history off because of the sheet itself (the song list, or its header row moved): a dashboard banner
app.get('/api/history/status', (req, res) => res.json(require('./history').status()));
require('./history').setStatusHandler(s => sendChat({ type: 'history-status', ...s }));
app.get('/api/node-status', (req, res) => res.json(nodeStatus()));
app.get('/api/version', (req, res) => res.json({ version: APP_VERSION }));

// 🆕 Updates (server/update.js): is a newer release out, install it (click-only), and after an update its ⚠ steps
const updater = require('./update').createUpdater();
app.get('/api/update', (req, res) => res.json({ ...updater.status(), notice: updater.notice() }));
app.post('/api/update/check', async (req, res) => res.json(await updater.check()));
app.post('/api/update/install', (req, res) => {
  const r = updater.requestInstall();
  if (!r.ok) return res.status(400).json(r);
  res.json(r);
  // After the history sheet's 1.5 s write delay; then the start window takes over: download, copy, start again
  setTimeout(() => process.exit(0), 3000);
});
app.post('/api/update/notice', (req, res) => {
  const { key, on } = req.body || {};
  res.json({ notice: updater.tick(typeof key === 'string' ? key : null, on !== false) });
});
// This run's log folder (app-log.js): where it is, and open it in File Explorer for a bug report
app.get('/api/logs', (req, res) => res.json({ folder: appLog.current() }));
app.post('/api/logs/open', (req, res) => {
  const folder = appLog.current();
  if (!folder) return res.status(404).json({ error: 'No log folder this run' });
  const opener = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  require('child_process').spawn(opener, [folder], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  res.json({ ok: true, folder });
});
app.get('/api/songs', (req, res) => {
  const { getSongs } = require('./sheets');
  res.json(getSongs());
});

// ── Settings (dashboard-adjustable behaviour) ─────────────────────────────────
const RANDOM_COOLDOWN_MAX_DAYS = 60; // ~2 months
const RANDOM_COOLDOWN_DEFAULT_DAYS = 7;
const PANEL_BG_ALPHA_DEFAULT = 0.92;
const TEXT_BRIGHTNESS_DEFAULT = 1;
const TEXT_BRIGHTNESS_MIN = 0.5;
const TEXT_BRIGHTNESS_MAX = 2;
const OVERLAY_LANGUAGES = ['en', 'zh-TW'];   // what viewers see on the overlay and clip player (and in chat)

// The on-stream chat (overlay/chat.html): how many messages it shows, text size (%), and what it
// shows besides chat. Each is a .env value; a missing or broken one is its default.
const CHAT_OVERLAY = {
  max: { env: 'CHAT_OVERLAY_MAX', min: 1, max: 50, def: 10 },
  size: { env: 'CHAT_OVERLAY_SIZE', min: 60, max: 200, def: 100 },
  bots: { env: 'CHAT_OVERLAY_BOTS', def: false },
  commands: { env: 'CHAT_OVERLAY_COMMANDS', def: false },
  redeems: { env: 'CHAT_OVERLAY_REDEEMS', def: true },
  events: { env: 'CHAT_OVERLAY_EVENTS', def: true },
};

function chatOverlaySettings() {
  const out = {};
  for (const [key, s] of Object.entries(CHAT_OVERLAY)) {
    const raw = process.env[s.env];
    if (typeof s.def === 'boolean') out[key] = raw === '1' ? true : raw === '0' ? false : s.def;
    else {
      const n = Number(raw);
      out[key] = raw != null && raw !== '' && Number.isInteger(n) && n >= s.min && n <= s.max ? n : s.def;
    }
  }
  return out;
}

function overlayLanguage() {
  return OVERLAY_LANGUAGES.includes(process.env.OVERLAY_LANGUAGE) ? process.env.OVERLAY_LANGUAGE : 'en';
}
// The app's own lines in chat (🎁 giveaway replies, the 🤖 bot's $(uptime) / $(followage) words): 中文 unless set
function chatLanguage() {
  return OVERLAY_LANGUAGES.includes(process.env.CHAT_LANGUAGE) ? process.env.CHAT_LANGUAGE : 'zh-TW';
}

app.get('/api/settings', (req, res) => {
  const rawDays = process.env.RANDOM_COOLDOWN_DAYS;
  const days = rawDays == null || rawDays === '' ? RANDOM_COOLDOWN_DEFAULT_DAYS : parseFloat(rawDays);

  const rawAlpha = process.env.OVERLAY_PANEL_BG_ALPHA;
  const alpha = rawAlpha == null || rawAlpha === '' ? PANEL_BG_ALPHA_DEFAULT : parseFloat(rawAlpha);

  const rawBrightness = process.env.OVERLAY_TEXT_BRIGHTNESS;
  const brightness = rawBrightness == null || rawBrightness === '' ? TEXT_BRIGHTNESS_DEFAULT : parseFloat(rawBrightness);

  res.json({
    randomCooldownDays: Number.isFinite(days) && days >= 0 ? days : RANDOM_COOLDOWN_DEFAULT_DAYS,
    panelBgAlpha: Number.isFinite(alpha) && alpha >= 0 && alpha <= 1 ? alpha : PANEL_BG_ALPHA_DEFAULT,
    textBrightness: Number.isFinite(brightness) && brightness >= TEXT_BRIGHTNESS_MIN && brightness <= TEXT_BRIGHTNESS_MAX ? brightness : TEXT_BRIGHTNESS_DEFAULT,
    leihuAutoPrepare: process.env.LEIHU_AUTO_PREPARE === '1',
    leihuAutoStart: process.env.LEIHU_AUTOSTART === '1',
    songNotes: songNotes.enabled(),
    overlayLanguage: overlayLanguage(),
    chatLanguage: chatLanguage(),
    chatOverlay: chatOverlaySettings(),
    randomPickMode: songTabs.pickMode(),
    shoutoutClips: require('./newest-clips').clipPool(),
    clipLevel: require('./clip-level').enabled(),
    practiceTab: songTabs.practiceTab(),
    sheetTabs: require('./sheets').getTabs(),
    ...look.read(),   // themes and text sizes (look.js)
  });
});

app.post('/api/settings', async (req, res) => {
  const updates = {};

  if (req.body.randomCooldownDays !== undefined) {
    const days = Number(req.body.randomCooldownDays);
    if (!Number.isFinite(days) || days < 0 || days > RANDOM_COOLDOWN_MAX_DAYS) {
      return res.status(400).json({ error: `randomCooldownDays must be between 0 and ${RANDOM_COOLDOWN_MAX_DAYS}` });
    }
    updates.randomCooldownDays = days;
    setupRouter.writeEnvValues({ RANDOM_COOLDOWN_DAYS: String(days) });
  }

  if (req.body.randomPickMode !== undefined) {
    try { updates.randomPickMode = songTabs.parsePickMode(req.body.randomPickMode); } catch (err) { return res.status(400).json(errorBody(err)); }
    setupRouter.writeEnvValues({ RANDOM_PICK_MODE: updates.randomPickMode });
  }

  // Which clips !so picks from (newest-clips.js)
  if (req.body.shoutoutClips !== undefined) {
    const { CLIP_POOLS } = require('./newest-clips');
    if (!CLIP_POOLS.includes(req.body.shoutoutClips)) return res.status(400).json({ error: `shoutoutClips must be one of ${CLIP_POOLS.join(', ')}` });
    updates.shoutoutClips = req.body.shoutoutClips;
    setupRouter.writeEnvValues({ SHOUTOUT_CLIPS: updates.shoutoutClips });
  }

  // The practice tab (song-tabs.js): where Pending's "＋ Add to" puts songs; never requested or drawn
  if (req.body.practiceTab !== undefined) {
    try { updates.practiceTab = songTabs.parsePracticeTab(req.body.practiceTab, require('./sheets').getTabs()); } catch (err) { return res.status(400).json(errorBody(err)); }
    setupRouter.writeEnvValues({ PRACTICE_TAB: updates.practiceTab });
    sendChat({ type: 'rewards-changed' });   // the 🎟️ tab's tab ticks leave it out
  }

  if (req.body.panelBgAlpha !== undefined) {
    const alpha = Number(req.body.panelBgAlpha);
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
      return res.status(400).json({ error: 'panelBgAlpha must be between 0 and 1' });
    }
    updates.panelBgAlpha = alpha;
    setupRouter.writeEnvValues({ OVERLAY_PANEL_BG_ALPHA: String(alpha) });
    broadcastSettings({ panelBgAlpha: alpha });
  }

  if (req.body.textBrightness !== undefined) {
    const brightness = Number(req.body.textBrightness);
    if (!Number.isFinite(brightness) || brightness < TEXT_BRIGHTNESS_MIN || brightness > TEXT_BRIGHTNESS_MAX) {
      return res.status(400).json({ error: `textBrightness must be between ${TEXT_BRIGHTNESS_MIN} and ${TEXT_BRIGHTNESS_MAX}` });
    }
    updates.textBrightness = brightness;
    setupRouter.writeEnvValues({ OVERLAY_TEXT_BRIGHTNESS: String(brightness) });
    broadcastSettings({ textBrightness: brightness });
  }

  if (req.body.overlayLanguage !== undefined) {
    if (!OVERLAY_LANGUAGES.includes(req.body.overlayLanguage)) {
      return res.status(400).json({ error: `overlayLanguage must be one of ${OVERLAY_LANGUAGES.join(', ')}` });
    }
    updates.overlayLanguage = req.body.overlayLanguage;
    setupRouter.writeEnvValues({ OVERLAY_LANGUAGE: updates.overlayLanguage });
    broadcastSettings({ overlayLanguage: updates.overlayLanguage });
  }

  if (req.body.chatLanguage !== undefined) {
    if (!OVERLAY_LANGUAGES.includes(req.body.chatLanguage)) {
      return res.status(400).json({ error: `chatLanguage must be one of ${OVERLAY_LANGUAGES.join(', ')}` });
    }
    updates.chatLanguage = req.body.chatLanguage;
    setupRouter.writeEnvValues({ CHAT_LANGUAGE: updates.chatLanguage });
  }

  if (req.body.chatOverlay && typeof req.body.chatOverlay === 'object') {
    const values = {};
    for (const [key, value] of Object.entries(req.body.chatOverlay)) {
      const s = CHAT_OVERLAY[key];
      if (!s) continue;
      if (typeof s.def === 'boolean') values[s.env] = value ? '1' : '0';
      else {
        const n = Number(value);
        if (!Number.isInteger(n) || n < s.min || n > s.max) {
          return res.status(400).json({ error: `chatOverlay.${key} must be a whole number from ${s.min} to ${s.max}` });
        }
        values[s.env] = String(n);
      }
    }
    setupRouter.writeEnvValues(values);
    updates.chatOverlay = chatOverlaySettings();
    broadcastSettings({ chatOverlay: updates.chatOverlay });
  }

  if (req.body.leihuAutoPrepare !== undefined) {
    updates.leihuAutoPrepare = !!req.body.leihuAutoPrepare;
    setupRouter.writeEnvValues({ LEIHU_AUTO_PREPARE: updates.leihuAutoPrepare ? '1' : '0' });
  }

  // Clips' volume evened out (clip-level.js); off: they play as they are
  if (req.body.clipLevel !== undefined) {
    updates.clipLevel = !!req.body.clipLevel;
    setupRouter.writeEnvValues({ CLIP_LEVEL: updates.clipLevel ? '1' : '0' });
  }

  if (req.body.songNotes !== undefined) {
    updates.songNotes = !!req.body.songNotes;
    setupRouter.writeEnvValues({ SONG_NOTES: updates.songNotes ? '1' : '0' });
  }

  if (req.body.leihuAutoStart !== undefined) {
    updates.leihuAutoStart = !!req.body.leihuAutoStart;
    setupRouter.writeEnvValues({ LEIHU_AUTOSTART: updates.leihuAutoStart ? '1' : '0' });
  }

  // Themes and text sizes: { look: { dashboardTheme?, overlayTheme?, …TextScale? } }; every page follows at once
  if (req.body.look !== undefined) {
    let parsed;
    try { parsed = look.parse(req.body.look); } catch (err) { return res.status(400).json(errorBody(err)); }
    setupRouter.writeEnvValues(parsed.env);
    Object.assign(updates, parsed.values);
    broadcastSettings(parsed.values);
  }

  res.json({ ok: true, ...updates });
});

// ── Chat log (dashboard Chat tab, chat-log.js) ───────────────────────────────
app.get('/api/chat/recent', (req, res) => res.json(chatLog.getRecent()));
app.get('/api/chat/badges', async (req, res) => res.json(await chatBadges.get()));   // the on-stream chat's badge pictures
app.get('/api/chat/days', async (req, res) => res.json(await chatLog.days()));
app.get('/api/chat/log', async (req, res) => res.json(await chatLog.load(String(req.query.day || ''))));
// "To announce" (Chat tab): this stream session's records (stream-session.js; the last 12 hours until
// a go-live has been seen), and ✓ marks { items: [{ id, at }], done }
app.get('/api/chat/session', async (req, res) => {
  const session = streamSession.get();
  const since = session.startedAt || Date.now() - 12 * 3600000;
  res.json({ ...session, since, records: await chatLog.loadSince(since) });
});
app.post('/api/chat/announced', (req, res) => {
  const items = (Array.isArray(req.body.items) ? req.body.items : [])
    .filter(i => i && i.id).map(i => ({ id: String(i.id), at: Number(i.at) || Date.now() }));
  if (!items.length) return res.status(400).json({ error: 'items [{ id, at }] are needed' });
  chatLog.setAnnounced(items, req.body.done !== false);
  res.json({ ok: true });
});
// Posting to chat (chat-send.js): GET → whether the app may (user:write:chat); POST { text, replyTo? }
app.get('/api/chat/send', async (req, res) => res.json({ canSend: await chatSend.canSend(), max: chatSend.MAX_LENGTH }));
app.post('/api/chat/send', async (req, res) => {
  try {
    res.json(await chatSend.send(req.body.text, req.body.replyTo));
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
// Moderation buttons (chat-mod.js): GET → { can: { ban, shoutout, raid, pin, follows }, pinned }. Each POST answers
// what Twitch did, or a translated refusal (400).
function modRoute(fn) {
  return async (req, res) => {
    try {
      res.json(await fn(req.body || {}, req));
    } catch (err) {
      res.status(err.messageCode ? 400 : 500).json(errorBody(err));
    }
  };
}
app.get('/api/chat/mod', async (req, res) => {
  const can = await chatMod.permissions();
  res.json({ can, pinned: can.pin ? await chatMod.pinned() : null, endingRaid: endingRaid.status() });
});
app.get('/api/chat/mod/channel', modRoute((b, req) => chatMod.channel(req.query.login)));
app.post('/api/chat/mod/ban', modRoute(b => chatMod.ban(b.login, { seconds: b.seconds, reason: b.reason })));
app.post('/api/chat/mod/unban', modRoute(b => chatMod.unban(b.login)));
app.post('/api/chat/mod/shoutout', modRoute(b => registerShoutout.shoutout(b.login)));   // Twitch's Shoutout + the !so clip
app.post('/api/chat/mod/raid', modRoute(b => chatMod.raid(b.login)));
app.post('/api/chat/mod/raid/cancel', modRoute(() => endingRaid.active() ? endingRaid.stop('canceled') : chatMod.cancelRaid()));
// Raid with the ending roll (ending-raid.js): GET → the channel and when the roll and the raid would go; POST starts it
app.get('/api/chat/mod/raid/roll', modRoute((b, req) => endingRaid.plan(req.query.login)));
app.post('/api/chat/mod/raid/roll', modRoute(b => endingRaid.start(b.login)));
// 🚀 Raid suggestions (raid-suggest.js): ?fresh=1 asks Twitch again
app.get('/api/raid-suggest', modRoute((b, req) => raidSuggest.suggestions({ fresh: req.query.fresh === '1' })));
app.post('/api/chat/mod/pin', modRoute(b => chatMod.pin(b.id, b.seconds)));
app.post('/api/chat/mod/unpin', modRoute(b => chatMod.unpin(b.id)));

// ── Modes (modes.js, stream-app.js) ───────────────────────────────────────────
// GET → { modes, active, held, connection, live, issues }; live = what Streamlabs / OBS shows now.
// ?live=0 leaves the streaming app alone. Refusals come back translated (400).
app.get('/api/modes', async (req, res) => res.json(await modes.view({ live: req.query.live !== '0' })));
// Clips waiting while a mode holds them (top bar): GET the list; ▶ play one now; ✕ drop one
app.get('/api/media/waiting', (req, res) => res.json({ waiting: mediaQueue.waiting() }));
app.post('/api/media/waiting/play', (req, res) => res.json({ ok: mediaQueue.playQueued(Number(req.body.id)) }));
app.post('/api/media/waiting/drop', (req, res) => res.json({ ok: mediaQueue.dropQueued(Number(req.body.id)) }));
app.post('/api/modes/switch', modRoute(b => modes.apply(b.id)));
app.post('/api/modes/new', modRoute(b => modes.create(b)));
app.post('/api/modes/save', modRoute(b => modes.update(b.mode)));
app.post('/api/modes/recapture', modRoute(b => modes.recapture(b.id)));
app.post('/api/modes/delete', modRoute(b => { modes.remove(b.id); return { ok: true }; }));
app.post('/api/modes/order', modRoute(b => { modes.reorder(b.ids); return { ok: true }; }));
// { app: 'streamlabs' | 'obs' | '', port?, secret? } — secret left out keeps the saved one
app.post('/api/modes/connection', modRoute(async (b) => {
  const app = streamApp.APPS[b.app] ? b.app : '';
  const values = { STREAM_APP: app };
  if (app) {
    const port = Number(b.port);
    if (b.port != null && b.port !== '') {
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new UserError('streamAppBadPort', {}, 'The port is a number from 1 to 65535.');
      values[app === 'obs' ? 'OBS_WS_PORT' : 'STREAMLABS_PORT'] = String(port);
    }
    if (typeof b.secret === 'string') values[app === 'obs' ? 'OBS_WS_PASSWORD' : 'STREAMLABS_TOKEN'] = b.secret.trim();
  }
  setupRouter.writeEnvValues(values);
  streamApp.close();
  return modes.view();
}));

// !endingtk: whether new followers come in (needs moderator:read:followers), and who it would thank now
app.get('/api/credits', async (req, res) => {
  const groups = await endingCredits.gather();
  res.json({ follows: followStatus(), bits: bitsStatus(), lastAt: endingCredits.lastRunAt() || null,
    groups: groups.map(g => ({ key: g.key, count: g.people.length, names: g.people.map(p => p.displayName || p.login) })) });
});

// 📺 Sponsor roll (sponsor-roll.js): music / voice per roll, timing, backgrounds; who the next !tk thanks
app.get('/api/sponsor-roll', (req, res) => res.json({ ...sponsorRoll.status(), tk: require('./shoutout-history').peek() }));
app.post('/api/sponsor-roll', (req, res) => {
  try { res.json({ ...sponsorRoll.update(req.body || {}), tk: require('./shoutout-history').peek() }); }
  catch (err) { res.status(err.status || 500).json(errorBody(err)); }
});
// ▶ Test: a short roll with sample names on the clip player (waits like any clip; nothing is taken off the lists)
app.post('/api/sponsor-roll/test', (req, res) => {
  const roll = req.body && req.body.roll === 'ending' ? 'ending' : 'tk';
  const people = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ login: `sample${from + i}`, displayName: `Sample ${from + i}` }));
  const payload = { type: 'media', kind: 'sponsor-card', title: `🧪 Test ${roll === 'ending' ? '!endingtk' : '!tk'}`, bgUrl: sponsorRoll.pickBg(), roll: sponsorRoll.playback(roll) };
  if (roll === 'ending') payload.groups = [{ key: 'raiders', people: people(2) }, { key: 'followers', people: people(5, 3) }];
  else payload.broadcasters = people(6);
  mediaQueue.enqueue(payload);
  res.json({ ok: true, held: mediaQueue.isHeld() });
});

// ── Channel-point redemptions (redemptions.js) ─────────────────────────────────
// Which rewards' redemptions the Chat tab can mark done / refund, and the channel for Twitch's own queue
app.get('/api/redemptions/manageable', async (req, res) => {
  res.json({ ids: [...await redemptions.manageableIds().catch(() => new Set())], channel: await redemptions.channelLogin(), songRewards: [...redemptions.songRewardIds()], ticketRewards: giveaway.ticketRewardIds() });
});
// { id, rewardId, action: 'done' | 'refund' }
app.post('/api/redemptions/status', async (req, res) => {
  const { id, rewardId, action } = req.body;
  if (!id || !rewardId || !['done', 'refund'].includes(action)) return res.status(400).json({ error: 'id, rewardId and action (done | refund) are needed' });
  if (giveaway.isTicketReward(String(rewardId))) return res.status(400).json(message('redemptionIsTicket', {}, 'This is a giveaway ticket: it\'s done or refunded with its giveaway (🎁 Giveaway tab).'));
  try {
    const result = await redemptions.setStatus(String(rewardId), String(id), action);
    forgetRedemption(String(id));
    res.json(result);
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
// 🎁 Giveaways (server/giveaway.js): every giveaway with its tickets, prizes, entries and draws; each change
// also goes to the dashboards ({ type: 'giveaways' })
const gvRoute = (fn) => async (req, res) => {
  try { res.json(await fn(req.body || {}, req.params)); } catch (err) { res.status(err.messageCode ? 400 : 500).json(errorBody(err)); }
};
app.get('/api/giveaways', (req, res) => res.json(giveaway.status()));
app.post('/api/giveaways', gvRoute(b => giveaway.create(b)));
app.post('/api/giveaways/settings', gvRoute(b => giveaway.updateSettings(b)));
app.get('/api/giveaways/stage', (req, res) => res.json(giveaway.stageView()));
app.post('/api/giveaways/stage', gvRoute(b => giveaway.setStage(b.id || null, String(b.show || 'none'), b.prize ? String(b.prize) : null)));
app.post('/api/giveaways/test', gvRoute(b => giveaway.test(b)));
app.get('/api/giveaways/dry', (req, res) => res.json(giveaway.dryStatus()));
app.post('/api/giveaways/dry/step', gvRoute(b => giveaway.dryStep(b)));
app.post('/api/giveaways/dry/stop', gvRoute(() => giveaway.dryStop()));
app.post('/api/giveaways/:id', gvRoute((b, p) => giveaway.update(p.id, b)));
app.delete('/api/giveaways/:id', gvRoute((b, p) => giveaway.remove(p.id)));
for (const act of ['open', 'close', 'finish', 'cancel']) app.post(`/api/giveaways/:id/${act}`, gvRoute((b, p) => giveaway[act](p.id)));
app.post('/api/giveaways/:id/delete-rewards', gvRoute((b, p) => giveaway.deleteRewards(p.id)));
app.post('/api/giveaways/:id/catch-up', gvRoute(async () => { await giveaway.catchUp(); return giveaway.status(); }));
app.post('/api/giveaways/:id/tickets', gvRoute((b, p) => giveaway.addTicket(p.id, b)));
app.post('/api/giveaways/:id/tickets/:tid', gvRoute((b, p) => giveaway.updateTicket(p.id, p.tid, b)));
app.delete('/api/giveaways/:id/tickets/:tid', gvRoute((b, p) => giveaway.removeTicket(p.id, p.tid)));
app.post('/api/giveaways/:id/prizes', gvRoute((b, p) => giveaway.addPrize(p.id, b)));
app.post('/api/giveaways/:id/prizes/:pid', gvRoute((b, p) => giveaway.updatePrize(p.id, p.pid, b)));
app.delete('/api/giveaways/:id/prizes/:pid', gvRoute((b, p) => giveaway.removePrize(p.id, p.pid)));
app.post('/api/giveaways/:id/prizes/:pid/draw', gvRoute((b, p) => giveaway.draw(p.id, p.pid)));
app.post('/api/giveaways/:id/prizes/:pid/dry', gvRoute((b, p) => giveaway.dryStart(p.id, p.pid)));
// 🏆 Tournament: start (the map on stream), ▶ Go for it!, ▶ Next round, ▶ Tie breaker, start over. The ▶ Test one is test/test.
app.post('/api/giveaways/:id/prizes/:pid/cup', gvRoute((b, p) => giveaway.cupStart(p.id, p.pid)));
app.post('/api/giveaways/:id/prizes/:pid/cup/go', gvRoute((b, p) => giveaway.cupGo(p.id, p.pid)));
app.post('/api/giveaways/:id/prizes/:pid/cup/next', gvRoute((b, p) => giveaway.cupNext(p.id, p.pid)));
app.post('/api/giveaways/:id/prizes/:pid/cup/tie', gvRoute((b, p) => giveaway.cupTie(p.id, p.pid)));
app.delete('/api/giveaways/:id/prizes/:pid/cup', gvRoute((b, p) => giveaway.cupDrop(p.id, p.pid)));
app.post('/api/giveaways/:id/rounds/:rid/forfeit', gvRoute((b, p) => giveaway.forfeit(p.id, p.rid)));
app.delete('/api/giveaways/:id/entries/:eid', gvRoute((b, p) => giveaway.removeEntry(p.id, p.eid)));

// 👕 Outfits (server/outfits.js): veadotube's avatar states, the redemptions waiting for a pick, the settings
app.get('/api/outfits', (req, res) => res.json(outfits.status()));
app.get('/api/outfits/thumb', async (req, res) => {
  const png = await outfits.thumb(String(req.query.window || ''), String(req.query.state || ''));
  if (!png) return res.status(404).end();
  res.set('Cache-Control', 'max-age=300').type('png').send(png);
});
app.post('/api/outfits/pick', (req, res) => {
  if (!req.body.state) return res.status(400).json({ error: 'state is needed' });
  try {
    outfits.pick(String(req.body.state), req.body.id ? String(req.body.id) : '', req.body.window ? String(req.body.window) : '');
    res.json(outfits.status());
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
app.post('/api/outfits/drop', (req, res) => {
  outfits.drop(String(req.body.id || ''), !!req.body.refund);
  res.json(outfits.status());
});
app.post('/api/outfits/keep', (req, res) => {
  outfits.keep();
  res.json(outfits.status());
});
app.post('/api/outfits/settings', (req, res) => {
  try {
    res.json(outfits.save(req.body || {}));
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});

// 🐯 VTube Studio (server/vtube-studio.js): connect (VTS asks to Allow once), the model's hotkeys, its
// expressions, the models
const vtsRoute = fn => async (req, res) => {
  try { res.json((await fn(req.body || {})) || vtubeStudio.status()); } catch (err) { res.status(err.messageCode ? 400 : 500).json(errorBody(err)); }
};
app.get('/api/vts', (req, res) => res.json(vtubeStudio.status()));
app.post('/api/vts/connect', vtsRoute(() => vtubeStudio.connect()));
app.post('/api/vts/forget', vtsRoute(() => vtubeStudio.forget()));
app.post('/api/vts/settings', vtsRoute(b => vtubeStudio.setPort(b.port)));
app.post('/api/vts/hotkey', vtsRoute(async b => { await vtubeStudio.trigger(String(b.id || '')); }));
app.post('/api/vts/expression', vtsRoute(async b => { await vtubeStudio.setExpression(String(b.file || ''), !!b.active); }));
app.post('/api/vts/model', vtsRoute(async b => { await vtubeStudio.loadModel(String(b.id || '')); }));
// 👕 VTube Studio outfits (server/vts-outfits.js): cloth hotkeys, each reward's way (hotkey / pick / wheel), the
// redemptions waiting for a pick, ☆ default cloth, minutes
const vtsOutfitRoute = fn => async (req, res) => {
  try { await fn(req.body || {}); res.json(vtsOutfits.status()); } catch (err) { res.status(err.messageCode ? 400 : 500).json(errorBody(err)); }
};
app.get('/api/vts/outfits', (req, res) => res.json(vtsOutfits.status()));
app.post('/api/vts/outfits/pick', vtsOutfitRoute(b => vtsOutfits.pick(String(b.hotkey || ''), b.id ? String(b.id) : '')));
app.post('/api/vts/outfits/drop', vtsOutfitRoute(b => vtsOutfits.drop(String(b.id || ''), !!b.refund)));
app.post('/api/vts/outfits/keep', vtsOutfitRoute(() => vtsOutfits.keep()));
app.post('/api/vts/outfits/settings', vtsOutfitRoute(b => vtsOutfits.save(b)));

// 🤖 Chat bot (server/bot.js): commands and timers; "Try" fills a reply in without posting it
const botRoute = fn => async (req, res) => {
  try { res.json(await fn(req)); } catch (err) { res.status(err.messageCode ? 400 : 500).json(errorBody(err)); }
};
app.get('/api/bot', botRoute(async () => ({ ...bot.status(), canSend: await chatSend.canSend() })));
app.post('/api/bot/commands', botRoute(req => bot.addCommand(req.body || {})));
app.post('/api/bot/commands/:id', botRoute(req => bot.updateCommand(req.params.id, req.body || {})));
app.post('/api/bot/timers', botRoute(req => bot.addTimer(req.body || {})));
app.post('/api/bot/timers/:id', botRoute(req => bot.updateTimer(req.params.id, req.body || {})));
app.post('/api/bot/timers/:id/post', botRoute(async req => ({ message: await bot.postNow(req.params.id) })));
app.delete('/api/bot/:id', botRoute(req => { bot.remove(req.params.id); return { ok: true }; }));
app.post('/api/bot/preview', botRoute(async req => ({ text: await bot.preview({
  text: String(req.body?.text || ''), id: String(req.body?.id || ''), query: String(req.body?.query || ''),
}) })));

// 🔔 Alerts (server/alerts.js): settings, the alert-media files, the latest alerts; test, replay, skip
app.get('/api/alerts', (req, res) => res.json(alerts.status()));
app.post('/api/alerts/settings', (req, res) => {
  try {
    res.json(alerts.update(req.body || {}));
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
app.post('/api/alerts/test', (req, res) => {
  try {
    res.json({ ok: true, alert: alerts.test(String(req.body.kind || ''), !!req.body.big) });
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
app.post('/api/alerts/replay', (req, res) => res.json({ ok: !!alerts.replay(String(req.body.id || '')) }));
app.post('/api/alerts/skip', (req, res) => { alerts.skip(); res.json({ ok: true }); });

// 🎟 Reward effects (server/reward-effects.js): settings, the queue; test, skip, clear
app.get('/api/reward-effects', (req, res) => res.json(rewardEffects.status()));
app.post('/api/reward-effects/settings', (req, res) => {
  try {
    res.json(rewardEffects.update(req.body || {}));
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
app.post('/api/reward-effects/test', (req, res) => {
  try {
    res.json({ ok: true, effect: rewardEffects.test(String(req.body.rewardId || '')) });
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});

// 🎞️ Animations (server/animations.js): machines (alerts and reward effects are two of them), the alert-media files;
// test a state, replay a recent one, skip, clear the waiting ones
const animRoute = (fn) => (req, res) => {
  try {
    res.json(fn(req.body || {}));
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
};
app.get('/api/animations', (req, res) => res.json(animations.status()));
app.post('/api/animations/settings', animRoute(b => animations.settings(b)));
app.post('/api/animations/machine', animRoute(b => animations.saveMachine(b)));
app.post('/api/animations/delete', animRoute(b => animations.deleteMachine(String(b.id || ''))));
app.post('/api/animations/test', animRoute(b => ({ ok: true, shown: animations.test(String(b.id || ''), String(b.state || '')) })));
app.post('/api/animations/replay', animRoute(b => ({ ok: !!animations.replay(String(b.id || ''), String(b.recent || '')) })));
app.post('/api/animations/skip', animRoute(b => animations.skip(String(b.id || ''))));
app.post('/api/animations/clear', animRoute(b => animations.clear(String(b.id || ''))));
// '@reward': the reward's icon on Twitch, fetched once (Twitch's image server only) and kept
const rewardIcons = new Map();   // icon URL → { type, body }
let rewardIconUrls = new Map();  // reward ID → icon URL, from the latest rewards list
async function rewardIconUrl(id, fresh = false) {
  if (fresh || !rewardIconUrls.has(id)) {
    const { rewards } = await redemptions.listRewards();
    rewardIconUrls = new Map(rewards.map(r => [r.id, r.icon]));
  }
  return rewardIconUrls.get(id) || '';
}
app.get(['/api/animations/icon/:id', '/api/reward-effects/icon/:id'], async (req, res) => {
  try {
    const url = await rewardIconUrl(req.params.id);
    if (!/^https:\/\/static-cdn\.jtvnw\.net\//.test(url)) return res.status(404).end();
    if (!rewardIcons.has(url)) {
      const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 10000 });
      rewardIcons.set(url, { type: r.headers['content-type'] || 'image/png', body: Buffer.from(r.data) });
    }
    const icon = rewardIcons.get(url);
    res.set('Content-Type', icon.type).set('Cache-Control', 'no-cache').send(icon.body);
  } catch (err) {
    console.error('[animations] Could not get a reward icon:', err.message);
    res.status(404).end();
  }
});

app.post('/api/reward-effects/skip', (req, res) => { rewardEffects.skip(); res.json(rewardEffects.status()); });
app.post('/api/reward-effects/clear', (req, res) => { rewardEffects.clear(); res.json(rewardEffects.status()); });

// 🎟️ Rewards tab: every reward (with its main use and whether it has an effect), what each is for
// (reward-uses.js), its effect, and taking over one made on Twitch ({ id, action: 'start' | 'finish' | 'cancel' })
app.get('/api/rewards', async (req, res) => {
  try {
    const list = await redemptions.listRewards();
    rewardIconUrls = new Map(list.rewards.map(r => [r.id, r.icon]));   // a changed icon on Twitch: the new one from now
    res.json({ ...list, rewards: list.rewards.map(r => ({ ...r, effect: animations.hasEffect(r.id) || rewardEffects.hasEffect(r.id), animationEffect: animations.hasEffect(r.id), legacyEffect: rewardEffects.hasEffect(r.id), machines: animations.machinesFor(r.id), ...(r.role === 'weather' ? { weather: weather.rewardSettings(r.id) } : {}) })) });
  } catch (err) {
    res.status(500).json(errorBody(err));
  }
});
// 🌦️ Weather (weather.js): what's showing, the base weather, the front layer, iRO's lines, each 🌦️ reward's weather
app.get('/api/weather', (req, res) => res.json(weather.status()));
app.post('/api/weather', (req, res) => {
  try { res.json(weather.update(req.body || {})); } catch (err) { res.status(500).json(errorBody(err)); }
});
app.post('/api/weather/stop', (req, res) => res.json(weather.stop()));

// { id, title, use: '' | 'song' | 'random' | 'outfit' | 'vtsOutfit' | 'mood' | 'weather', tabs?: [sheet tab] (🎲) }
app.post('/api/rewards/use', (req, res) => {
  try {
    const { id, title, use, tabs } = req.body || {};
    const values = require('./reward-uses').change(String(id || ''), title, String(use ?? ''), tabs);
    if (Object.keys(values).length) setupRouter.writeEnvValues(values);
    sendChat({ type: 'rewards-changed' });
    res.json({ ok: true });
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
// { id, title, on }: the reward gets a 🎟️ effect (set up in the Alerts tab) or loses it
app.post('/api/rewards/effect', (req, res) => {
  try {
    const { id, title, on } = req.body || {};
    const engine = req.body.engine === 'animation' ? animations : rewardEffects;
    res.json(on ? engine.attach(String(id || ''), title) : engine.detach(String(id || '')));
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
// A new reward made by the app (so it manages it), with its main use: { title, cost, prompt, textRequired, use }
app.post('/api/rewards/create', async (req, res) => {
  try {
    const { use = '' } = req.body || {};
    if (!require('./reward-uses').USES.includes(use)) throw new UserError('rewardUseBad', {}, 'use is not valid');
    const r = await redemptions.createReward(req.body || {});
    const values = use ? require('./reward-uses').change(r.id, r.title, use) : {};
    if (Object.keys(values).length) setupRouter.writeEnvValues(values);
    sendChat({ type: 'rewards-changed' });
    res.json({ ok: true, ...r });
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
// ✏️ { id, title, cost, prompt, color, enabled, paused, textRequired, skipQueue, maxPerStream, maxPerUser, cooldown }:
// a reward the app made, changed on Twitch (same id, so its use, effect and weather stay)
app.post('/api/rewards/edit', async (req, res) => {
  try {
    const id = String(req.body?.id || '');
    const r = await redemptions.editReward(id, req.body || {});
    const uses = require('./reward-uses');
    if (uses.useOf(id) === 'random') {   // 🎲 keeps its name in .env
      const values = uses.change(id, r.title, 'random');
      if (Object.keys(values).length) setupRouter.writeEnvValues(values);
    }
    sendChat({ type: 'rewards-changed' });
    res.json({ ok: true, ...r });
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json(errorBody(err));
  }
});
app.post('/api/rewards/takeover', async (req, res) => {
  const fn = { start: redemptions.startTakeover, finish: redemptions.finishTakeover, cancel: redemptions.cancelTakeover }[req.body.action];
  if (!fn || !req.body.id) return res.status(400).json({ error: 'id and action (start | finish | cancel) are needed' });
  try {
    res.json(await fn(String(req.body.id)));
  } catch (err) {
    res.status(err.messageCode ? 400 : 500).json({ ...errorBody(err), error: err.response?.data?.message || err.message });
  }
});

// New chat goes only to pages that asked for it: dashboards and the on-stream chat (overlay/chat.html)
function sendChat(msg) {
  const str = JSON.stringify(msg);
  for (const client of wss.clients) {
    if (client.wantsChat && client.readyState === 1) client.send(str);
  }
}

// An animation machine's states go to its overlays (overlay/animation.html?m=); dashboards get the machines' status
function sendAnimation(msg) {
  const str = JSON.stringify(msg);
  for (const client of wss.clients) {
    if (client.animMachine === msg.machine && client.readyState === 1) client.send(str);
  }
}
function sendEffects(msg) {
  const str = JSON.stringify(msg);
  for (const client of wss.clients) if (client.wantsEffects && client.readyState === 1) client.send(str);
}

// 🌦️ What's showing goes to the weather overlays (overlay/weather.html) and the dashboards
function sendWeather(msg) {
  const str = JSON.stringify(msg);
  for (const client of wss.clients) if ((client.wantsWeather || client.wantsChat) && client.readyState === 1) client.send(str);
}
// 🎁 Giveaway draws go to the giveaway overlays (overlay/giveaway.html)
function sendGiveaway(msg) {
  const str = JSON.stringify(msg);
  for (const client of wss.clients) if (client.wantsGiveaway && client.readyState === 1) client.send(str);
}
// 🧪 A giveaway dry run's preview window only (never the stream's overlay)
function sendGiveawayPreview(msg) {
  const str = JSON.stringify(msg);
  for (const client of wss.clients) if (client.wantsGiveawayPreview && client.readyState === 1) client.send(str);
}
const countGiveawayPreviews = () => giveaway.previewWindows([...wss.clients].filter(c => c.wantsGiveawayPreview && c.readyState === 1).length);
const countAnimOverlays = (id) => animations.setOverlays(id, [...wss.clients].filter(c => c.animMachine === id && c.readyState === 1).length);

const countEffectOverlays = () => rewardEffects.setOverlays([...wss.clients].filter(c => c.wantsEffects && c.readyState === 1).length);

function sendAlerts(msg) {
  const str = JSON.stringify(msg);
  for (const client of wss.clients) {
    if ((client.wantsAlerts || client.wantsChat) && client.readyState === 1) client.send(str);
  }
}


// ── WebSocket (overlay + clip-player + dashboard) ────────────────────────────
wss.on('connection', (ws, req) => {
  console.log(`[ws] Client connected from ${req.socket.remoteAddress}`);
  registerClient(ws);
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'media-ended') mediaQueue.onEnded(msg.mediaId);
      if (msg.type === 'chat-subscribe') ws.wantsChat = true;
      if (msg.type === 'alerts-subscribe') ws.wantsAlerts = true;
      if (msg.type === 'reward-effects-subscribe') { ws.wantsEffects = true; countEffectOverlays(); }
      if (msg.type === 'reward-effect-ended') rewardEffects.ended(String(msg.id || ''));
      if (msg.type === 'weather-subscribe') { ws.wantsWeather = true; ws.send(JSON.stringify(weather.view())); }
      if (msg.type === 'anim-subscribe' && typeof msg.machine === 'string') {
        ws.animMachine = msg.machine;
        const now = countAnimOverlays(msg.machine);   // what it shows now
        if (now) ws.send(JSON.stringify(now));
      }
      if (msg.type === 'giveaway-subscribe' && msg.preview) {   // 🧪 the dry run's preview window: its own stage
        ws.wantsGiveawayPreview = true;
        countGiveawayPreviews();
        for (const m of giveaway.previewMessages()) ws.send(JSON.stringify(m));
      } else if (msg.type === 'giveaway-subscribe') { ws.wantsGiveaway = true; ws.send(JSON.stringify({ type: 'giveaway-stage', stage: giveaway.stageView() })); }
      if (msg.type === 'anim-ended') animations.ended(String(msg.machine || ''), String(msg.run || ''));
    } catch {}
  });
  ws.on('close', () => { if (ws.wantsEffects) countEffectOverlays(); if (ws.animMachine) countAnimOverlays(ws.animMachine); if (ws.wantsGiveawayPreview) countGiveawayPreviews(); });
});

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;

// This PC's addresses another device on the network can open (IPv4, not loopback or a link-local one)
function lanAddresses() {
  const out = [];
  for (const list of Object.values(require('os').networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  return out;
}

async function start() {
  console.log('\n🎵 VTuber Song Queue starting...\n');
  const node = nodeStatus();
  if (node.outdated) console.warn(`[node] Node.js ${node.version} is missing security fixes — install ${node.minimum} or newer from https://nodejs.org\n`);

  if (isSetupComplete()) {
    await activateServiceIfReady();
  } else {
    console.log('[setup] Configuration incomplete.');
    console.log('[setup] Please open http://localhost:' + PORT + '/setup to configure.');
  }

  generateSponsorVoice();
  // Every new chat-log record may move an animation (a follow, sub, gift, cheer, raid, a reward it uses)
  const sendChatAndAlert = (msg) => {
    sendChat(msg);
    if (msg.type !== 'chat') return;
    try { alerts.fromRecord(msg.record); } catch (err) { console.error('[alerts] Could not make an alert:', err.message); }
    try { rewardEffects.fromRecord(msg.record); } catch (err) { console.error('[reward-effects] Could not start an effect:', err.message); }
    try { animations.fromRecord(msg.record, { legacyReward: msg.record.kind === 'redeem' && rewardEffects.hasEffect(msg.record.rewardId) }); } catch (err) { console.error('[animations] Could not move a machine:', err.message); }
  };
  await chatLog.init(sendChatAndAlert).catch(err => console.error('[chat-log] Could not read the chat log:', err.message));
  chatLogLoaded();
  await raidSuggest.seed(chatLog).catch(err => console.error('[raid-suggest] Could not read raids from the chat logs:', err.message));
  fs.mkdirSync(animations.MEDIA_DIR, { recursive: true });
  leihu.start();
  try { updater.onStart(); } catch (err) { console.error('[update] Could not read update-state.json:', err.message); }
  updater.start();

  server.listen(PORT, () => {
    const listeningPort = server.address().port;
    console.log(`\n✅ Song Queue ${APP_VERSION} running at http://localhost:${listeningPort}`);
    if (isSetupComplete()) {
      console.log(`   Dashboard:  http://localhost:${listeningPort}/dashboard`);
      console.log(`   Overlay:    http://localhost:${listeningPort}/overlay/index.html`);
    } else {
      console.log(`   Setup:      http://localhost:${listeningPort}/setup`);
    }
    console.log('');
    openDeferredStreamWindow();
  });
}

start().catch(err => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
