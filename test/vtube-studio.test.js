// server/vtube-studio.js against a fake VTube Studio (a WebSocket server speaking its plugin API)
const test = require('node:test');
const assert = require('node:assert');
const { WebSocketServer } = require('ws');

const vts = require('../server/vtube-studio');

let server;
let fake;
const env = {};
const sent = [];

function reset() {
  fake = {
    allow: true, token: 'tok1', got: [],
    model: { id: 'm1', name: 'iRO' },
    models: [{ id: 'm1', name: 'iRO' }, { id: 'm2', name: 'iRO 冬裝' }],
    hotkeys: [
      { hotkeyID: 'hk-blush', name: 'Blush', type: 'ToggleExpression', file: 'blush.exp3.json' },
      { hotkeyID: 'hk-wave', name: 'Wave', type: 'TriggerAnimation', file: 'wave.motion3.json' },
    ],
    expressions: { 'blush.exp3.json': false, 'tears.exp3.json': true },
    clients: new Set(),
  };
}

function reply(ws, msg, messageType, data) {
  ws.send(JSON.stringify({ apiName: 'VTubeStudioPublicAPI', apiVersion: '1.0', timestamp: Date.now(), requestID: msg.requestID, messageType, data }));
}

function handle(ws, msg) {
  fake.got.push(msg.messageType === 'HotkeyTriggerRequest' ? ['hotkey', msg.data.hotkeyID]
    : msg.messageType === 'ExpressionActivationRequest' ? ['expression', msg.data.expressionFile, msg.data.active] : [msg.messageType]);
  const d = msg.data || {};
  switch (msg.messageType) {
    case 'APIStateRequest': return reply(ws, msg, 'APIStateResponse', { active: true, vTubeStudioVersion: '1.28.0', currentSessionAuthenticated: false });
    case 'AuthenticationTokenRequest':
      return fake.allow ? reply(ws, msg, 'AuthenticationTokenResponse', { authenticationToken: fake.token })
        : reply(ws, msg, 'APIError', { errorID: 50, message: 'User has denied API access for your plugin.' });
    case 'AuthenticationRequest':
      return reply(ws, msg, 'AuthenticationResponse', d.authenticationToken === fake.token
        ? { authenticated: true, reason: 'Token valid.' } : { authenticated: false, reason: 'Token invalid.' });
    case 'EventSubscriptionRequest': return reply(ws, msg, 'EventSubscriptionResponse', { subscribedEventCount: 1, subscribedEvents: [d.eventName] });
    case 'HotkeysInCurrentModelRequest':
      return reply(ws, msg, 'HotkeysInCurrentModelResponse', { modelLoaded: true, modelName: fake.model.name, modelID: fake.model.id, availableHotkeys: fake.hotkeys.map(h => ({ ...h, description: '', keyCombination: [], onScreenButtonID: -1 })) });
    case 'AvailableModelsRequest':
      return reply(ws, msg, 'AvailableModelsResponse', { numberOfModels: fake.models.length, availableModels: fake.models.map(m => ({ modelLoaded: m.id === fake.model.id, modelName: m.name, modelID: m.id })) });
    case 'ExpressionStateRequest':
      return reply(ws, msg, 'ExpressionStateResponse', { modelLoaded: true, expressions: Object.entries(fake.expressions).map(([file, active]) => ({ name: file.replace('.exp3.json', ''), file, active })) });
    case 'HotkeyTriggerRequest': {
      const h = fake.hotkeys.find(x => x.hotkeyID === d.hotkeyID);
      if (!h) return reply(ws, msg, 'APIError', { errorID: 202, message: 'Hotkey not found.' });
      if (h.type === 'ToggleExpression') fake.expressions[h.file] = !fake.expressions[h.file];
      return reply(ws, msg, 'HotkeyTriggerResponse', { hotkeyID: d.hotkeyID });
    }
    case 'ExpressionActivationRequest':
      fake.expressions[d.expressionFile] = !!d.active;
      return reply(ws, msg, 'ExpressionActivationResponse', {});
    case 'ModelLoadRequest': {
      const m = fake.models.find(x => x.id === d.modelID);
      fake.model = m;
      reply(ws, msg, 'ModelLoadResponse', { modelID: m.id });
      return ws.send(JSON.stringify({ apiName: 'VTubeStudioPublicAPI', messageType: 'ModelLoadedEvent', data: { modelLoaded: true, modelName: m.name, modelID: m.id } }));
    }
  }
}

test.before(async () => {
  reset();
  server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise(r => server.on('listening', r));
  server.on('connection', (ws) => {
    fake.clients.add(ws);
    ws.on('message', m => handle(ws, JSON.parse(String(m))));
    ws.on('close', () => fake.clients.delete(ws));
  });
  process.env.VTS_PORT = String(server.address().port);
  process.env.VTS_TOKEN = '';
  vts.init({ send: m => sent.push(m), saveEnv: v => Object.assign(env, v) });
});
test.after(() => { vts._reset(); server.close(); });
test.beforeEach(() => {
  vts._reset();
  reset();
  process.env.VTS_TOKEN = '';
  for (const k of Object.keys(env)) delete env[k];
  sent.length = 0;
});

const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out; state: ' + JSON.stringify(vts.status()));
    await new Promise(r => setTimeout(r, 10));
  }
};

test('▶ Connect asks VTube Studio once (Allow), keeps the token, and reads the model, hotkeys, expressions and models', async () => {
  assert.strictEqual(vts.status().state, 'off');
  vts.connect();
  await until(() => vts.connected());
  assert.strictEqual(env.VTS_TOKEN, 'tok1', 'kept in .env');
  assert.deepStrictEqual(fake.got.slice(0, 3).map(x => x[0]), ['APIStateRequest', 'AuthenticationTokenRequest', 'AuthenticationRequest']);
  await until(() => vts.status().expressions.length);
  const st = vts.status();
  assert.deepStrictEqual([st.version, st.model, st.hotkeys.map(h => h.name), st.models.map(m => [m.name, m.loaded])],
    ['1.28.0', { id: 'm1', name: 'iRO' }, ['Blush', 'Wave'], [['iRO', true], ['iRO 冬裝', false]]]);
  assert.deepStrictEqual(st.expressions, [{ file: 'blush.exp3.json', name: 'blush', active: false }, { file: 'tears.exp3.json', name: 'tears', active: true }]);
  assert.ok(sent.some(m => m.type === 'vts' && m.state === 'connected'), 'the dashboards hear of it');
  // the next time: the token, no popup
  vts._reset(); fake.got = [];
  vts.init({ send: m => sent.push(m), saveEnv: v => Object.assign(env, v) });
  await until(() => vts.connected());
  assert.ok(!fake.got.some(x => x[0] === 'AuthenticationTokenRequest'));
});

test('Deny in VTube Studio: no token, and nothing tried again until ▶ Connect', async () => {
  fake.allow = false;
  vts.connect();
  await until(() => vts.status().state === 'denied');
  assert.strictEqual(env.VTS_TOKEN, undefined);
  await new Promise(r => setTimeout(r, 50));
  assert.strictEqual(vts.status().state, 'denied');
});

test('a token VTube Studio no longer takes is dropped (▶ Connect asks again)', async () => {
  process.env.VTS_TOKEN = 'old';
  vts.init({ send: m => sent.push(m), saveEnv: v => Object.assign(env, v) });
  await until(() => vts.status().error === 'revoked');
  assert.deepStrictEqual([vts.status().state, env.VTS_TOKEN, process.env.VTS_TOKEN], ['off', '', '']);
});

test('not running: said so; ✕ Disconnect forgets the token', async () => {
  process.env.VTS_PORT = '1';   // nothing there
  vts.connect();
  await until(() => vts.status().error === 'unreachable');
  assert.strictEqual(vts.status().state, 'off');
  process.env.VTS_PORT = String(server.address().port);
  vts.connect();
  await until(() => vts.connected());
  vts.forget();
  assert.deepStrictEqual([vts.status().state, env.VTS_TOKEN], ['off', '']);
  await assert.rejects(vts.trigger('hk-wave'), { messageCode: 'vtsNotConnected' });
});

test('hotkeys, expressions and models from the dashboard; a VTS error is a message', async () => {
  vts.connect();
  await until(() => vts.status().expressions.length);
  await vts.trigger('hk-blush');
  await until(() => vts.status().expressions[0].active);
  await vts.setExpression('tears.exp3.json', false);
  assert.strictEqual(vts.status().expressions[1].active, false);
  await assert.rejects(vts.setExpression('tears.png', true), { messageCode: 'vtsBadSetting' });
  await assert.rejects(vts.trigger('nope'), { messageCode: 'vtsFailed', messageParams: { message: 'Hotkey not found.' } });
  await vts.loadModel('m2');
  await until(() => vts.status().model.id === 'm2');
});

test('fire with "back after": an expression goes back to how it was; others are pressed again; again in time starts the time over', async () => {
  vts.connect();
  await until(() => vts.status().hotkeys.length && vts.status().expressions.length);
  fake.got = [];
  // blush was off: on now, off again after 1 s (set, not toggled)
  assert.strictEqual(await vts.fire('hk-blush', 1), 'fired');
  assert.strictEqual(fake.expressions['blush.exp3.json'], true);
  assert.deepStrictEqual(vts.status().backs.map(b => b.id), ['hk-blush']);
  await new Promise(r => setTimeout(r, 500));
  assert.strictEqual(await vts.fire('hk-blush', 1), 'extended', 'still on: the time starts over');
  await new Promise(r => setTimeout(r, 700));
  assert.strictEqual(fake.expressions['blush.exp3.json'], true, 'not yet: 1 s from the second one');
  await until(() => fake.expressions['blush.exp3.json'] === false);
  assert.deepStrictEqual(fake.got.filter(x => x[0] === 'hotkey' || x[0] === 'expression'), [['hotkey', 'hk-blush'], ['expression', 'blush.exp3.json', false]]);
  // an animation: pressed again
  fake.got = [];
  await vts.fire('hk-wave', 1);
  await until(() => fake.got.filter(x => x[0] === 'hotkey').length === 2, 2500);
  // 0: just pressed
  fake.got = [];
  await vts.fire('hk-wave', 0);
  assert.deepStrictEqual(vts.status().backs, []);
  // set on another model (an outfit): its ID isn't here, the same name is
  fake.got = [];
  await vts.fire('other-model-wave', 0, 'Wave');
  assert.deepStrictEqual(fake.got.filter(x => x[0] === 'hotkey'), [['hotkey', 'hk-wave']]);
});
