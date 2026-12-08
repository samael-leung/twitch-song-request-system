// server/vtube-studio.js
// Talks to VTube Studio through its plugin API (https://github.com/DenchiSoft/VTubeStudio): a WebSocket on
// localhost (port 8001 unless changed in VTS → Settings → "Start API"). The first ▶ Connect asks VTS for a
// token, and VTS shows a popup where the streamer clicks Allow; the token is kept in .env (VTS_TOKEN), and
// with it the app connects again by itself whenever VTS is running (tried every few seconds). A token VTS no
// longer takes (access revoked in VTS) is dropped: ▶ Connect asks again.
//
// What it does, for the 🐯 Avatars tab (its VTube Studio page) and the 🎟 reward effects (reward-effects.js):
// the current model's hotkeys (press one), its expressions (on / off), the models (load one). The lists are
// read again when VTS says a model loaded or a hotkey was pressed, and now and then (expressions that turn
// themselves off, hotkeys edited in VTS).
// fire(): a reward's hotkey, with "back after N s": an expression hotkey goes back to how it was before (on
// or off); any other hotkey is pressed again. Fired again before then: the time starts over, no second press.

const WebSocket = require('ws');
const { UserError } = require('./messages');

const PLUGIN = { pluginName: 'Song Request System', pluginDeveloper: 'twitch-song-request-system' };
const DEFAULT_PORT = 8001;
const RETRY_MS = 5000;
const POLL_MS = 5000;
const LIST_EVERY = 6;          // hotkeys and models every 6th poll (30 s): edited in VTS
const TIMEOUT_MS = 8000;
const BACK_MAX = 600;

let broadcast = () => {};
let writeEnv = () => {};
let ws = null;
let state = 'off';             // off · connecting · allow (VTS's popup is up) · denied · connected
let error = '';                // why the last try failed: unreachable · revoked · a VTS message
let version = '';
let model = null;              // { id, name }
let models = [];               // [{ id, name, loaded }]
let hotkeys = [];              // [{ id, name, type, file }]
let expressions = [];          // [{ file, name, active }]
let pending = new Map();       // requestID → { ok, no, timer }
let backs = new Map();         // hotkey id → { timer, at, run }
let nextId = 1;
let retry = null;
let poll = null;
let polls = 0;

const port = () => {
  const n = Number(process.env.VTS_PORT);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : DEFAULT_PORT;
};
const token = () => process.env.VTS_TOKEN || '';

function status() {
  return {
    state, error, port: port(), version, model, models, hotkeys, expressions,
    backs: [...backs.entries()].map(([id, b]) => ({ id, at: b.at })),
  };
}

let lastSent = '';
function changed() {
  const s = status();
  const str = JSON.stringify(s);
  if (str === lastSent) return;
  lastSent = str;
  broadcast({ type: 'vts', ...s });
}

// { send, saveEnv } — to the dashboards, and .env (VTS_TOKEN, VTS_PORT)
function init(opts) {
  broadcast = opts.send || broadcast;
  writeEnv = opts.saveEnv || writeEnv;
  if (token()) open();
  if (!retry) {
    retry = setInterval(() => { if (!ws && token()) open(); }, RETRY_MS);
    retry.unref?.();
  }
}

function request(messageType, data) {
  return new Promise((ok, no) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return no(new UserError('vtsNotConnected', {}, 'VTube Studio is not connected'));
    const requestID = 'srs' + nextId++;
    // The token request waits for the streamer's click in VTS: no time limit
    const timer = messageType === 'AuthenticationTokenRequest' ? null
      : setTimeout(() => { pending.delete(requestID); no(new UserError('vtsFailed', { message: 'no answer' }, 'VTube Studio did not answer')); }, TIMEOUT_MS);
    pending.set(requestID, { ok, no, timer });
    ws.send(JSON.stringify({ apiName: 'VTubeStudioPublicAPI', apiVersion: '1.0', requestID, messageType, ...(data ? { data } : {}) }));
  });
}

function open() {
  if (ws) return;
  state = 'connecting';
  const sock = new WebSocket(`ws://127.0.0.1:${port()}`);
  ws = sock;
  sock.on('open', () => { sock.opened = true; if (ws === sock) login().catch(() => {}); });
  sock.on('message', (m) => { if (ws === sock) onMessage(m); });
  sock.on('error', () => {});
  sock.on('close', () => {
    if (ws !== sock) return;
    ws = null;
    for (const p of pending.values()) { clearTimeout(p.timer); p.no(new UserError('vtsNotConnected', {}, 'VTube Studio is not connected')); }
    pending.clear();
    stopPoll();
    if (!sock.opened) error = 'unreachable';   // VTS isn't running, or its API is off
    else if (state === 'connected') error = '';
    // ▶ Connect that didn't reach VTS stops there; with a token, it's tried again
    state = state === 'denied' ? 'denied' : token() ? 'connecting' : 'off';
    model = null; hotkeys = []; expressions = []; models = [];
    changed();
  });
  changed();
}

function onMessage(raw) {
  let msg;
  try { msg = JSON.parse(String(raw)); } catch { return; }
  const p = msg.requestID && pending.get(msg.requestID);
  if (p) {
    pending.delete(msg.requestID);
    clearTimeout(p.timer);
    if (msg.messageType === 'APIError') {
      const d = msg.data || {};
      const err = new UserError('vtsFailed', { message: d.message || `error ${d.errorID}` }, `VTube Studio: ${d.message || d.errorID}`);
      err.vtsError = d.errorID;
      p.no(err);
    } else p.ok(msg.data || {});
    return;
  }
  // Events: a model loaded (or unloaded), a hotkey pressed (by hand too)
  if (msg.messageType === 'ModelLoadedEvent') refresh(true).catch(() => {});
  else if (msg.messageType === 'HotkeyTriggeredEvent') refreshExpressions().catch(() => {});
}

// The token (asked for once: VTS shows its Allow popup), then the session
async function login() {
  try {
    const api = await request('APIStateRequest');
    version = api.vTubeStudioVersion || '';
    if (!token()) {
      state = 'allow';
      changed();
      const got = await request('AuthenticationTokenRequest', PLUGIN);
      writeEnv({ VTS_TOKEN: got.authenticationToken });
      process.env.VTS_TOKEN = got.authenticationToken;
    }
    const auth = await request('AuthenticationRequest', { ...PLUGIN, authenticationToken: token() });
    if (!auth.authenticated) {
      // Access taken back in VTS: ▶ Connect asks again
      console.warn('[vts] VTube Studio no longer takes our token:', auth.reason || '');
      writeEnv({ VTS_TOKEN: '' });
      process.env.VTS_TOKEN = '';
      error = 'revoked';
      state = 'off';
      ws.close();
      return;
    }
    state = 'connected';
    error = '';
    console.log(`[vts] Connected to VTube Studio ${version}`);
    await request('EventSubscriptionRequest', { eventName: 'ModelLoadedEvent', subscribe: true, config: {} }).catch(() => {});
    await request('EventSubscriptionRequest', { eventName: 'HotkeyTriggeredEvent', subscribe: true, config: {} }).catch(() => {});
    await refresh(true);
    startPoll();
  } catch (err) {
    if (err.vtsError === 50) {   // the streamer clicked Deny
      state = 'denied';
      error = '';
      changed();
      ws && ws.close();
      return;
    }
    error = err.vtsError ? err.messageParams.message || 'failed' : error;
    changed();
    ws && ws.close();
  }
}

async function refreshExpressions() {
  const ex = await request('ExpressionStateRequest', { details: false });
  expressions = (ex.expressions || []).map(e => ({ file: String(e.file), name: String(e.name || e.file), active: !!e.active }));
  changed();
}

async function refresh(all) {
  if (all) {
    const hk = await request('HotkeysInCurrentModelRequest', {});
    model = hk.modelLoaded ? { id: String(hk.modelID), name: String(hk.modelName) } : null;
    hotkeys = (hk.availableHotkeys || []).map(h => ({ id: String(h.hotkeyID), name: String(h.name || h.hotkeyID), type: String(h.type || ''), file: String(h.file || '') }));
    const av = await request('AvailableModelsRequest');
    models = (av.availableModels || []).map(m => ({ id: String(m.modelID), name: String(m.modelName), loaded: !!m.modelLoaded }));
  }
  await refreshExpressions();
}

function startPoll() {
  stopPoll();
  polls = 0;
  poll = setInterval(() => { refresh(++polls % LIST_EVERY === 0).catch(() => {}); }, POLL_MS);
  poll.unref?.();
}
function stopPoll() { clearInterval(poll); poll = null; }

// ▶ Connect: with no token, VTS shows its Allow popup
function connect() {
  if (ws && state !== 'denied') return status();
  if (ws) { const old = ws; ws = null; old.terminate(); }
  error = '';
  state = 'connecting';
  open();
  return status();
}

// ✕ Disconnect: the token is forgotten (▶ Connect asks VTS again); VTS keeps the plugin in its list
function forget() {
  writeEnv({ VTS_TOKEN: '' });
  process.env.VTS_TOKEN = '';
  error = '';
  for (const b of backs.values()) clearTimeout(b.timer);
  backs.clear();
  state = 'off';
  if (ws) { const old = ws; ws = null; old.terminate(); stopPoll(); model = null; hotkeys = []; expressions = []; models = []; }
  changed();
  return status();
}

function setPort(n) {
  const p = Number(n);
  if (!Number.isInteger(p) || p < 1 || p > 65535) throw new UserError('vtsBadSetting', {}, 'the port must be a whole number from 1 to 65535');
  writeEnv({ VTS_PORT: String(p) });
  process.env.VTS_PORT = String(p);
  if (ws) { const old = ws; ws = null; old.terminate(); stopPoll(); }
  state = token() ? 'connecting' : 'off';
  if (token()) open();
  changed();
  return status();
}

const connected = () => state === 'connected';
// A hotkey of the current model by its ID, or else by its name: each model (an outfit) has its own IDs, so a
// reward's hotkey set on one model is found on another by the same name
const hotkey = (id, name = '') => hotkeys.find(h => h.id === id) || (name ? hotkeys.find(h => h.name === name) : undefined);

async function trigger(id) {
  await request('HotkeyTriggerRequest', { hotkeyID: String(id) });
  refreshExpressions().catch(() => {});
}

async function setExpression(file, active) {
  if (!/\.exp3\.json$/i.test(String(file))) throw new UserError('vtsBadSetting', {}, 'not an expression file');
  await request('ExpressionActivationRequest', { expressionFile: String(file), active: !!active });
  await refreshExpressions().catch(() => {});
}

async function loadModel(id) {
  await request('ModelLoadRequest', { modelID: String(id) });
  refresh(true).catch(() => {});
}

// A reward's hotkey, and with back > 0 seconds, how it was before after that long (see the top)
async function fire(id, back = 0, name = '') {
  back = Math.max(0, Math.min(BACK_MAX, Math.round(Number(back) || 0)));
  const found = hotkey(id, name);
  if (found) id = found.id;
  const old = backs.get(id);
  if (old && back) {   // still on from the last one: the time starts over
    clearTimeout(old.timer);
    old.at = Date.now() + back * 1000;
    old.timer = setTimeout(old.run, back * 1000);
    changed();
    return 'extended';
  }
  const h = hotkey(id);
  const ex = h && h.type === 'ToggleExpression' && h.file && expressions.find(e => e.file === h.file);
  const before = ex ? ex.active : null;
  await trigger(id);
  if (back) {
    const b = { at: Date.now() + back * 1000 };
    b.run = () => {
      if (backs.get(id) !== b) return;
      backs.delete(id);
      changed();
      if (!connected()) return;
      const undo = before !== null ? setExpression(h.file, before) : trigger(id);
      undo.catch(err => console.warn(`[vts] Could not put "${h ? h.name : id}" back:`, err.message));
    };
    b.timer = setTimeout(b.run, back * 1000);
    backs.set(id, b);
    changed();
  }
  return 'fired';
}

function _reset() {
  for (const b of backs.values()) clearTimeout(b.timer);
  backs.clear();
  clearInterval(retry); retry = null;
  stopPoll();
  if (ws) { const old = ws; ws = null; old.terminate(); }
  pending.clear();
  state = 'off'; error = ''; version = ''; model = null; models = []; hotkeys = []; expressions = []; lastSent = '';
}

module.exports = { init, status, connect, forget, setPort, connected, hotkey, trigger, setExpression, loadModel, fire, BACK_MAX, _reset };
