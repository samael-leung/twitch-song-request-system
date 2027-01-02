const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const { zipSync, strToU8 } = require('fflate');
const M = require('../tools/update-mac');
const dist = { repository: 'samael-leung/twitch-song-request-system', branch: 'macos-upstream', build: 2 };
const pkg = { name: 'vtuber-song-queue', version: '2026.12-4', macosDistribution: dist };
const req = { version: pkg.version, build: 2 };
function archive(extra = {}, packageData = pkg) {
  const source = { 'package.json': JSON.stringify(packageData), 'package-lock.json': '{}', 'server/index.js': '// new server',
    'server/macos-runtime.js': '// runtime', 'tools/start-mac.js': '// launcher', 'tools/update-mac.js': '// updater',
    'setup/start-mac.sh': '#!/bin/bash\n', 'Start-Mac.command': '#!/bin/bash\n', ...extra };
  return zipSync(Object.fromEntries(Object.entries(source).map(([name, data]) => ['repo/' + name,
    [strToU8(data), { os: 3, attrs: (name.endsWith('.command') || name.endsWith('.sh') ? 0o100755 : 0o100644) << 16 }]])));
}
function root(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-update-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'server')); fs.mkdirSync(path.join(dir, 'node_modules'));
  fs.writeFileSync(path.join(dir, 'node_modules', 'keep'), 'old dependencies');
  fs.writeFileSync(path.join(dir, 'server/index.js'), '// old server');
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ ...pkg, macosDistribution: { ...dist, build: 1 } }));
  for (const name of ['.env', 'config.local.json', 'queue-state.json', 'weather.json', 'animations.json', 'sponsor-roll.json']) fs.writeFileSync(path.join(dir, name), 'personal');
  fs.mkdirSync(path.join(dir, 'alert-media')); fs.writeFileSync(path.join(dir, 'alert-media/voice.wav'), 'personal recording');
  return dir;
}
const prepare = async stage => { fs.mkdirSync(path.join(stage, 'node_modules')); fs.writeFileSync(path.join(stage, 'node_modules/ready'), 'new dependencies'); };
test('Mac update installs code and executable commands, retains settings/media, and backs up old code', async t => {
  const dir = root(t), out = await M.install(dir, archive(), req, { prepare });
  assert.equal(fs.readFileSync(path.join(dir, 'server/index.js'), 'utf8'), '// new server');
  assert.equal(fs.readFileSync(path.join(out.backup, 'server/index.js'), 'utf8'), '// old server');
  assert.equal(fs.readFileSync(path.join(out.backup, 'node_modules/keep'), 'utf8'), 'old dependencies');
  assert.ok(fs.existsSync(path.join(dir, 'node_modules/ready')));
  assert.ok(fs.statSync(path.join(dir, 'Start-Mac.command')).mode & 0o100);
  for (const name of ['.env', 'config.local.json', 'queue-state.json', 'weather.json', 'animations.json', 'sponsor-roll.json']) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), 'personal');
  assert.equal(fs.readFileSync(path.join(dir, 'alert-media/voice.wav'), 'utf8'), 'personal recording');
});
test('dependency preparation failure leaves the installation untouched', async t => {
  const dir = root(t);
  await assert.rejects(M.install(dir, archive(), req, { prepare: async () => { throw new Error('offline'); } }), /offline/);
  assert.equal(fs.readFileSync(path.join(dir, 'server/index.js'), 'utf8'), '// old server');
  assert.equal(fs.readFileSync(path.join(dir, 'node_modules/keep'), 'utf8'), 'old dependencies');
  assert.ok(!fs.existsSync(path.join(dir, 'Start-Mac.command')));
});
test('a copy failure rolls program files back without touching settings or dependencies', async t => {
  const dir = root(t); let copied = 0;
  const copy = (from, to) => { if (from.includes('/staged/') && ++copied === 4) throw new Error('disk full'); fs.copyFileSync(from, to); };
  await assert.rejects(M.install(dir, archive(), req, { prepare, copy }), /disk full/);
  assert.equal(fs.readFileSync(path.join(dir, 'server/index.js'), 'utf8'), '// old server');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'))).macosDistribution.build, 1);
  assert.ok(fs.existsSync(path.join(dir, 'node_modules/keep'))); assert.equal(fs.readFileSync(path.join(dir, '.env'), 'utf8'), 'personal');
});
test('wrong branch/build, personal files in a ZIP, links and linked destinations are rejected before copying', async t => {
  const dir = root(t);
  for (const bad of [archive({}, { ...pkg, macosDistribution: { ...dist, branch: 'leihu-song-request-sync' } }), archive({ '.env': 'replace' }), archive({ 'alert-media/voice.wav': 'replace' })])
    await assert.rejects(M.install(dir, bad, req, { prepare }));
  await assert.rejects(M.install(dir, archive(), { ...req, build: 3 }, { prepare }), /not the requested/);
  const symlink = zipSync({ 'repo/link': [strToU8('elsewhere'), { os: 3, attrs: 0o120777 << 16 }] });
  await assert.rejects(M.unpack(symlink), /links and special files/);
  const elsewhere = path.join(dir, 'elsewhere'); fs.mkdirSync(elsewhere); fs.renameSync(path.join(dir, 'server'), path.join(dir, 'old-server')); fs.symlinkSync(elsewhere, path.join(dir, 'server'));
  await assert.rejects(M.install(dir, archive(), req, { prepare }), /linked destination/);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
});
test('obsolete installed code is backed up, while a user-edited obsolete file is retained', async t => {
  const dir = root(t); await M.install(dir, archive({ 'server/old.js': 'installed', 'server/custom.js': 'installed' }), req, { prepare });
  fs.writeFileSync(path.join(dir, 'server/custom.js'), 'user edit');
  const out = await M.install(dir, archive(), req, { prepare });
  assert.ok(!fs.existsSync(path.join(dir, 'server/old.js'))); assert.equal(fs.readFileSync(path.join(out.backup, 'server/old.js'), 'utf8'), 'installed');
  assert.equal(fs.readFileSync(path.join(dir, 'server/custom.js'), 'utf8'), 'user edit');
});
test('download accepts only immutable commits of this fork; network failure does not write any program files', async () => {
  let called = false;
  for (const url of ['https://example.test/x.zip', 'https://github.com/sheng7337/twitch-song-request-system/archive/' + 'a'.repeat(40) + '.zip'])
    await assert.rejects(M.download(url, async () => { called = true; }), /Unexpected/);
  assert.equal(called, false);
});
