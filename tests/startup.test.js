const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const WebSocket = require('ws');

test('merged server preserves setup, dashboard, new upstream routes and Leihu selection', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'song-server-'));
  const child = spawn(process.execPath, [path.resolve(__dirname, '../server/index.js')], {
    cwd: dir, env: { ...process.env, PORT: '0', TWITCH_TRANSPORT: 'websocket',
      TWITCH_CLIENT_ID: 'startup-test-client', TWITCH_USER_ACCESS_TOKEN: '',
      GOOGLE_SHEET_ID: '', HISTORY_SHEET_ID: '', LEIHU_AUTOSTART: '0',
      APP_LOG_DIR: path.join(dir, 'logs'), ALERTS_FILE: path.join(dir, 'alerts.json'),
      REWARD_EFFECTS_FILE: path.join(dir, 'reward-effects.json'), ALERT_MEDIA_DIR: path.join(dir, 'alert-media'),
      BOT_FILE: path.join(dir, 'bot.json'), MOOD_TAGS_FILE: path.join(dir, 'mood-tags.json'),
      MOOD_PICKS_FILE: path.join(dir, 'mood-picks.jsonl'), ANTHROPIC_API_KEY: '',
      GIVEAWAYS_FILE: path.join(dir, 'giveaways.json'),
      LEIHU_LINKS_FILE: path.join(dir, 'song-links.json'), QUEUE_STATE_FILE: path.join(dir, 'queue-state.json'),
      CHAT_LOG_DIR: path.join(dir, 'chat-logs'), LEIHU_HOME_FILE: path.join(dir, 'leihu-home.json') }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let ws;
  t.after(async () => {
    ws?.terminate();
    if (child.exitCode === null) { const exited = once(child, 'exit'); child.kill('SIGTERM'); await exited; }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const port = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Server startup timed out')), 10000);
    child.stdout.on('data', value => {
      output += value;
      const match = output.match(/Song Queue .* running at http:\/\/localhost:(\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(`Server exited: ${code}`)); });
  });
  const base = `http://127.0.0.1:${port}`;
  assert.match(await (await fetch(base + '/dashboard/')).text(), /Song Queue Dashboard/);
  const root = await fetch(base + '/?lang=zh-TW', { redirect: 'manual' });
  assert.equal(root.headers.get('location'), '/setup?lang=zh-TW');
  assert.equal((await fetch(base + '/setup/')).status, 200);
  assert.equal((await fetch(base + '/clip-player/')).status, 200);
  const settings = await (await fetch(base + '/api/settings')).json();
  assert.equal(settings.randomCooldownDays, 7);
  assert.equal((await fetch(base + '/overlay/index.html')).status, 200);
  for (const page of ['alerts', 'reward-effects']) assert.equal((await fetch(base + `/overlay/${page}.html`)).status, 200);
  for (const api of ['alerts', 'reward-effects']) assert.equal((await fetch(base + `/api/${api}`)).status, 200);
  for (const page of ['/dashboard/prompter.html', '/dashboard/i18n-prompter.js', '/docs/tabs/bot_zh_TW.md', '/docs/tabs/rewards.md']) {
    assert.equal((await fetch(base + page)).status, 200, page);
  }
  assert.equal((await fetch(base + '/prompter', { redirect: 'manual' })).headers.get('location'), '/dashboard/prompter.html');
  const addresses = await (await fetch(base + '/api/prompter/addresses')).json();
  assert.ok(addresses.length > 0);
  assert.ok(addresses.every(url => new URL(url).port === String(port)));
  for (const api of ['bot', 'mood', 'sing-check']) assert.equal((await fetch(base + `/api/${api}`)).status, 200, api);
  for (const api of ['giveaways', 'giveaways/dry', 'vts', 'vts/outfits']) assert.equal((await fetch(base + `/api/${api}`)).status, 200, api);
  for (const page of ['/overlay/giveaway.html', '/overlay/giveaway-games/reel.js', '/overlay/giveaway-games/wheel.js', '/overlay/giveaway-games/tournament.js', '/shared/giveaway-sounds.js', '/dashboard/giveaway-dry-run.html', '/docs/tabs/giveaway_zh_TW.md']) {
    assert.equal((await fetch(base + page)).status, 200, page);
  }
  const giveaway = await (await fetch(base + '/api/giveaways', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Startup fixture', method: 'keyword' }),
  })).json();
  assert.equal(giveaway.name, 'Startup fixture');
  assert.ok((await (await fetch(base + '/api/giveaways')).json()).giveaways.some(g => g.id === giveaway.id));
  assert.equal((await fetch(base + '/api/mood')).status, 200);
  assert.ok((await (await fetch(base + '/api/logs')).json()).folder.startsWith(dir));
  const status = await (await fetch(base + '/setup/api/status')).json();
  assert.equal(typeof status.configured.twitch, 'boolean');
  assert.equal(Object.hasOwn(status, 'access_token'), false);
  assert.deepEqual((await (await fetch(base + '/api/queue')).json()).queue, []);
  ws = new WebSocket(base.replace('http:', 'ws:'));
  const [raw] = await once(ws, 'message');
  assert.equal(JSON.parse(raw).type, 'state');
  const selection = await (await fetch(base + '/api/integrations/leihu/selection')).json();
  assert.equal((await fetch(base + '/api/leihu/status')).status, 200);
  const broadcast = once(ws, 'message');
  const response = await fetch(base + '/api/integrations/leihu/selection', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision: selection.revision, song: { id: 'local', title: '本機雙向同步' } }),
  });
  assert.equal(response.status, 200);
  assert.equal(JSON.parse((await broadcast)[0]).nowPlaying.title, '本機雙向同步');
  assert.equal((await (await fetch(base + '/api/queue')).json()).nowPlaying.leihuId, 'local');
  assert.equal((await fetch(base + '/twitch/webhook', { method: 'POST' })).status, 404);
});
