const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const { EventEmitter } = require('events');
const { createRuntime } = require('../server/macos-runtime');
const { createWindowPoll, readPort } = require('../tools/start-mac');
const U = require('../server/update');

function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'song-mac-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root;
}
test('launcher reads the configured port without caching credentials in the parent process', t => {
  const root = folder(t), hadToken = Object.hasOwn(process.env, 'MACOS_TEST_TOKEN');
  fs.writeFileSync(path.join(root, '.env'), '\ufeffPORT=3101\nMACOS_TEST_TOKEN=first-fixture-token\n');
  assert.equal(readPort(root, {}), 3101);
  fs.writeFileSync(path.join(root, '.env'), 'PORT=3102\nMACOS_TEST_TOKEN=second-fixture-token\n');
  assert.equal(readPort(root, {}), 3102);
  assert.equal(readPort(root, { PORT: '3200' }), 3200);
  assert.equal(Object.hasOwn(process.env, 'MACOS_TEST_TOKEN'), hadToken);
});
test('Mac browser app mode uses argument arrays and an independent per-user profile, including spaces', async t => {
  const home = path.join(folder(t), 'user name'); fs.mkdirSync(home);
  let call;
  const runtime = createRuntime({ platform: 'darwin', home, exists: p => p === '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    spawn: (file, args, opts) => { call = { file, args, opts }; const p = new EventEmitter(); p.unref = () => {}; queueMicrotask(() => p.emit('spawn')); return p; } });
  const url = 'http://localhost:3123/dashboard?window=stream&lang=zh-TW';
  assert.equal((await runtime.openDashboard(url)).separate, true);
  assert.equal(call.file, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  assert.ok(call.args.includes('--app=' + url)); assert.ok(call.args.some(a => a.includes('user name/Library/Application Support/')));
  assert.equal(call.opts.shell, false);
});
test('Mac fallback uses the default browser, and a failed browser launch is reported rather than successful', async t => {
  const home = folder(t), calls = [];
  const spawn = (file, args) => { calls.push([file, args]); const p = new EventEmitter(); p.unref = () => {}; queueMicrotask(() => p.emit('spawn')); return p; };
  assert.equal((await createRuntime({ platform: 'darwin', home, exists: () => false, spawn }).openDashboard('http://localhost:3000/')).separate, false);
  assert.deepEqual(calls[0], ['/usr/bin/open', ['http://localhost:3000/']]);
  const fail = () => { const p = new EventEmitter(); queueMicrotask(() => p.emit('error', new Error('EACCES'))); return p; };
  await assert.rejects(createRuntime({ platform: 'darwin', home, exists: () => true, spawn: fail }).openDashboard('http://localhost:3000/'), /EACCES/);
});
test('Mac startup opens setup once, then the independent dashboard after setup completes, and retries a failed open', async () => {
  const opened = []; let configured = false, fail = true;
  const poll = createWindowPoll({ base: 'http://localhost:3010', lang: 'en', get: async () => ({ location: configured ? '/dashboard' : '/setup' }),
    openUrl: async url => opened.push(url), openDashboard: async url => { if (fail) { fail = false; throw new Error('try again'); } opened.push(url); } });
  await poll(); await poll(); assert.equal(opened.length, 1); assert.match(opened[0], /setup\?lang=en/);
  configured = true; await assert.rejects(poll(), /try again/); await poll(); await poll();
  assert.deepEqual(opened, ['http://localhost:3010/setup?lang=en', 'http://localhost:3010/dashboard?window=stream&lang=en']);
});
test('Mac runtime locates native Leihu environments and never chooses Windows Python when a copied folder also contains it', t => {
  const root = folder(t); for (const name of ['python/python.exe', '.venv/bin/python']) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, ''); }
  const source = fs.readFileSync(path.join(__dirname, '../server/leihu-launcher.js'), 'utf8');
  const fakeProcess = { platform: 'darwin', env: {}, pid: process.pid };
  const context = { require: require('module').createRequire(path.join(__dirname, '../server/leihu-launcher.js')), process: fakeProcess, __dirname: path.join(__dirname, '../server'), module: { exports: {} }, console, setTimeout };
  vm.runInNewContext(source, context);
  assert.equal(context.module.exports.findPython(root), path.join(root, '.venv/bin/python'));
  assert.deepEqual(Object.keys(context.module.exports.gpuEnv('1')), []);
});
test('Mac updater pins Mac metadata and detects a newer build of the same upstream version', async t => {
  const root = folder(t), sha = 'b'.repeat(40), calls = [];
  const pkg = { name: 'vtuber-song-queue', version: '2026.12-4', macosDistribution: { repository: U.REPO, branch: U.BRANCH, build: 2 } };
  const fetch = async url => { calls.push(url); return { ok: true, json: async () => url === U.DEFAULT_API ? { sha } : pkg }; };
  const up = U.createUpdater({ root, version: '2026.12-4', build: 1, fetch, log: { log() {}, error() {} } });
  const s = await up.check(); assert.equal(s.error, ''); assert.equal(s.latest.build, 2);
  assert.equal(s.latest.zip, `https://github.com/${U.REPO}/archive/${sha}.zip`);
  assert.equal(calls[1], `https://raw.githubusercontent.com/${U.REPO}/${sha}/package.json`);
  pkg.macosDistribution.branch = 'leihu-song-request-sync'; assert.equal((await up.check()).latest, null);
  pkg.macosDistribution.branch = U.BRANCH; pkg.macosDistribution.build = 1; assert.equal((await up.check()).latest, null);
});
test('only Mac launchers in non-git installations may request in-app installation', async t => {
  const root = folder(t), platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'darwin' }); t.after(() => Object.defineProperty(process, 'platform', platform));
  assert.equal(U.createUpdater({ root, launcher: 'macos' }).status().canInstall, true);
  assert.equal(U.createUpdater({ root, launcher: 'start_zh' }).status().canInstall, false);
  fs.writeFileSync(path.join(root, '.git'), 'gitdir: elsewhere'); assert.equal(U.createUpdater({ root, launcher: 'macos' }).status().canInstall, false);
});
