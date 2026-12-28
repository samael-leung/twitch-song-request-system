// Transactional code-only updates for the macOS branch. Never installs an upstream Windows archive.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const { once } = require('events');
const yauzl = require('yauzl');
const REPO = 'samael-leung/twitch-song-request-system';
const BRANCH = 'macos-upstream';
const MAX_ZIP = 30 * 1024 * 1024, MAX_TOTAL = 100 * 1024 * 1024;
const ROOT_FILES = new Set(['package.json', 'package-lock.json', '.env.example', '.gitignore', 'CHANGELOG.md',
  'CLAUDE.md', 'SKILL.md', 'LICENSE', 'LICENSE.md', 'README.md', 'README_EN.md', 'README_UPSTREAM.md', 'README_MACOS.md',
  'SETUP.md', 'SETUP_zh_TW.md', 'SETUP_MANUAL.md', 'start.bat', 'start_zh.bat', 'start.ps1', 'start_zh.ps1',
  'Install-Mac.command', 'Start-Mac.command', 'Start-Mac-English.command', 'Repair-Mac.command', 'Update-Mac.command']);
const FOLDERS = new Set(['server', 'shared', 'dashboard', 'setup', 'overlay', 'clip-player', 'docs', 'test', 'tools', '.github']);
const hash = data => crypto.createHash('sha256').update(data).digest('hex');

function allowed(name) {
  const parts = name.split('/');
  if (!name || name.includes('\\') || name.includes('\0') || parts.some(p => !p || p === '..' || p === '.')) return false;
  return parts.length === 1 ? ROOT_FILES.has(name) : FOLDERS.has(parts[0]);
}
function safeTarget(root, name) {
  let current = root;
  for (const part of name.split('/')) {
    current = path.join(current, part);
    try { if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`Refusing a linked destination: ${name}`); }
    catch (err) { if (err.code !== 'ENOENT') throw err; }
  }
  return current;
}

function unpack(data) {
  data = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (data.length > MAX_ZIP) return Promise.reject(new Error('Update ZIP is too large'));
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(data, { lazyEntries: true, validateEntrySizes: true }, (err, zip) => {
      if (err) return reject(err);
      const files = new Map(); let prefix = null, total = 0, count = 0, failed = false;
      const fail = e => { if (!failed) { failed = true; zip.close(); reject(e); } };
      zip.on('error', fail);
      zip.on('end', () => { if (!failed) resolve(files); });
      zip.on('entry', entry => {
        try {
          if (++count > 5000) throw new Error('Too many update entries');
          const name = entry.fileName;
          if (name.includes('\\') || name.startsWith('/') || name.split('/').includes('..')) throw new Error('Unsafe ZIP path');
          const type = (entry.externalFileAttributes >>> 16) & 0o170000;
          if (type && type !== 0o100000 && type !== 0o040000) throw new Error('ZIP links and special files are not supported');
          const slash = name.indexOf('/');
          if (slash < 1) throw new Error('Expected one top-level source folder');
          const top = name.slice(0, slash);
          if (prefix !== null && prefix !== top) throw new Error('Multiple source folders in ZIP');
          prefix = top;
          if (name.endsWith('/')) { zip.readEntry(); return; }
          const rel = name.slice(slash + 1);
          if (!allowed(rel) || files.has(rel)) throw new Error(`Unexpected update file: ${rel}`);
          total += entry.uncompressedSize;
          if (entry.uncompressedSize > 16 * 1024 * 1024 || total > MAX_TOTAL) throw new Error('Expanded ZIP is too large');
          zip.openReadStream(entry, (readErr, stream) => {
            if (readErr) return fail(readErr);
            const chunks = []; let size = 0;
            stream.on('error', fail);
            stream.on('data', chunk => { size += chunk.length; if (size > entry.uncompressedSize) fail(new Error('ZIP size mismatch')); else chunks.push(chunk); });
            stream.on('end', () => {
              if (failed) return;
              files.set(rel, { data: Buffer.concat(chunks), mode: ((entry.externalFileAttributes >>> 16) & 0o777) || 0o644 });
              zip.readEntry();
            });
          });
        } catch (e) { fail(e); }
      });
      zip.readEntry();
    });
  });
}

async function download(url, get = globalThis.fetch) {
  if (!new RegExp(`^https://github\\.com/${REPO}/archive/[a-f0-9]{40}\\.zip$`).test(url)) throw new Error('Unexpected macOS update URL');
  const res = await get(url, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'song-queue-macos-updater' } });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  if (Number(res.headers.get('content-length')) > MAX_ZIP) throw new Error('Update ZIP is too large');
  const chunks = []; let total = 0;
  for await (const chunk of res.body) { total += chunk.length; if (total > MAX_ZIP) throw new Error('Update ZIP is too large'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}

async function prepareDependencies(stage) {
  const proc = cp.spawn('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: stage, stdio: 'inherit' });
  const [code] = await once(proc, 'exit');
  if (code !== 0) throw new Error(`npm ci failed (${code}); existing installation was retained`);
}

async function install(root, data, req, { prepare = prepareDependencies, copy = fs.copyFileSync } = {}) {
  root = fs.realpathSync(root);
  if (fs.existsSync(path.join(root, '.git'))) throw new Error('Use git to update a checkout');
  const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (current.name !== 'vtuber-song-queue' || current.macosDistribution?.repository !== REPO || current.macosDistribution?.branch !== BRANCH) throw new Error('Target folder is not this macOS distribution');
  const files = await unpack(data);
  const pkg = JSON.parse(files.get('package.json')?.data.toString() || '{}');
  const dist = pkg.macosDistribution;
  if (pkg.name !== 'vtuber-song-queue' || pkg.version !== req.version || !dist || dist.repository !== REPO || dist.branch !== BRANCH || dist.build !== req.build)
    throw new Error('This is not the requested macOS build');
  for (const name of ['package-lock.json', 'server/index.js', 'server/macos-runtime.js', 'tools/start-mac.js', 'tools/update-mac.js', 'setup/start-mac.sh'])
    if (!files.has(name)) throw new Error(`macOS update is missing ${name}`);
  for (const name of files.keys()) safeTarget(root, name);
  safeTarget(root, 'logs');
  const work = path.join(root, 'logs', `mac-update-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`);
  const stage = path.join(work, 'staged'), backup = path.join(work, 'backup');
  fs.mkdirSync(stage, { recursive: true });
  for (const [name, file] of files) {
    const dest = path.join(stage, name); fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, file.data, { mode: file.mode });
  }
  const changed = [], stateFile = safeTarget(root, '.macos-installed.json');
  let oldModules = false, newModules = false;
  function saveOld(name) {
    const dest = safeTarget(root, name), old = path.join(backup, name);
    fs.mkdirSync(path.dirname(old), { recursive: true });
    const existed = fs.existsSync(dest);
    if (existed) copy(dest, old);
    changed.push({ dest, old, existed, mode: existed ? fs.statSync(dest).mode & 0o777 : 0 });
    return dest;
  }
  try {
    // Download/build dependencies in isolation before touching the current program or its node_modules.
    await prepare(stage);
    if (!fs.existsSync(path.join(stage, 'node_modules'))) throw new Error('Dependencies were not prepared');
    for (const [name, file] of files) {
      const dest = saveOld(name); fs.mkdirSync(path.dirname(dest), { recursive: true });
      copy(path.join(stage, name), dest); fs.chmodSync(dest, file.mode);
    }
    // Only remove an obsolete program file if it still matches the last installed copy.
    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(stateFile, 'utf8')).files || {}; } catch (_) { /* first update */ }
    for (const [name, digest] of Object.entries(previous)) {
      if (!allowed(name) || files.has(name)) continue;
      const dest = safeTarget(root, name);
      if (fs.existsSync(dest) && hash(fs.readFileSync(dest)) === digest) { saveOld(name); fs.unlinkSync(dest); }
    }
    const modules = path.join(root, 'node_modules');
    if (fs.existsSync(modules)) { fs.renameSync(modules, path.join(backup, 'node_modules')); oldModules = true; }
    fs.renameSync(path.join(stage, 'node_modules'), modules); newModules = true;
    const oldState = path.join(backup, '.macos-installed.json');
    const stateExisted = fs.existsSync(stateFile);
    if (stateExisted) fs.copyFileSync(stateFile, oldState);
    changed.push({ dest: stateFile, old: oldState, existed: stateExisted, mode: 0o600 });
    fs.writeFileSync(stateFile, JSON.stringify({ version: pkg.version, build: dist.build,
      files: Object.fromEntries([...files].map(([name, f]) => [name, hash(f.data)])) }, null, 2), { mode: 0o600 });
    console.log(`[update] Installed macOS ${pkg.version} build ${dist.build}; backup: ${backup}`);
    return { version: pkg.version, build: dist.build, backup };
  } catch (err) {
    if (newModules) fs.rmSync(path.join(root, 'node_modules'), { recursive: true, force: true });
    if (oldModules) fs.renameSync(path.join(backup, 'node_modules'), path.join(root, 'node_modules'));
    for (const f of changed.reverse()) {
      if (f.existed) { fs.copyFileSync(f.old, f.dest); fs.chmodSync(f.dest, f.mode); }
      else fs.rmSync(f.dest, { force: true });
    }
    throw err;
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

async function installRequest(root, req, opts = {}) {
  if (!require('../server/update').parseVersion(req.version) || !Number.isInteger(req.build) || req.build < 1) throw new Error('Invalid macOS update request');
  return install(root, await download(req.zip, opts.fetch), req, opts);
}

if (require.main === module && process.platform !== 'darwin') {
  console.error('Update-Mac requires macOS'); process.exitCode = 1;
} else if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
  const stopped = require('./start-mac').request(`http://localhost:${Number(process.env.PORT || 3000)}/api/macos/runtime`)
    .then(r => { if (r.status === 200 && JSON.parse(r.body).root === root) throw new Error('Stop the song queue before updating'); }, () => {});
  stopped.then(() => require('../server/update').createUpdater({ root, launcher: 'macos' }).check()).then(async status => {
    if (!status.latest) { console.log(status.error || 'Already up to date'); return; }
    await installRequest(root, { ...status.latest });
  }).catch(err => { console.error(err.message); process.exitCode = 1; });
}
module.exports = { allowed, unpack, download, install, installRequest };
