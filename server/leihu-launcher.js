// server/leihu-launcher.js
// Starts Leihu Singsing without its own window, so it shows only in the dashboard's Leihu tab.
// It runs Leihu's app.py the way Leihu's desktop.py does (--no-browser, log in Leihu's
// logs/app.log, and also in this run's log folder: app-log.js), with --parent-pid of this process:
// Leihu closes when the song queue closes.
// Leihu's own shortcut still works alongside: its desktop.py reuses a running server.
//
// Leihu's folder: LEIHU_ROOT in .env, else the folder Leihu reported last time it ran
// (leihu.js calls remember(), kept in leihu-home.json), else Leihu's default install folder.
//
// Which graphics card: Leihu always uses CUDA card 0. LEIHU_GPU in .env (a GPU UUID like
// GPU-ef3c…, or an nvidia-smi index) is passed as CUDA_VISIBLE_DEVICES, with the cards numbered
// as nvidia-smi does (CUDA_DEVICE_ORDER=PCI_BUS_ID), so that card becomes Leihu's card 0.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const axios = require('axios');
const { UserError } = require('./messages');
const appLog = require('./app-log');

const HOME_PATH = process.env.LEIHU_HOME_FILE || path.join(__dirname, '..', 'leihu-home.json');   // tests use a temp file
const START_TIMEOUT_MS = 120000;   // first start loads the AI models' libraries

let child = null;      // Leihu's server, when this process started it
let starting = null;   // promise of a start in progress

function savedRoot() {
  try { return JSON.parse(fs.readFileSync(HOME_PATH, 'utf8')).root || null; } catch { return null; }
}

// Leihu's /api/status reports its folder; keep it for the next start.
function remember(root) {
  if (!root || root === savedRoot()) return;
  try { fs.writeFileSync(HOME_PATH, JSON.stringify({ root }, null, 2)); } catch (err) {
    console.error('[leihu] Could not save Leihu\'s folder:', err.message);
  }
}

function findRoot() {
  const local = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'LeihuLiantai');
  return [(process.env.LEIHU_ROOT || '').trim(), savedRoot(), local, ...(process.platform === 'darwin' ? require('./macos-runtime').leihuRoots() : [])]
    .find(r => r && fs.existsSync(path.join(r, 'app.py'))) || null;
}

// python.exe, like Leihu's own desktop.py since 1.6.7: started hidden (windowsHide), it has a console
// nobody sees, and the ffmpeg / pip runs Leihu starts share it. Under pythonw each of them would
// flash a black window of its own. Packaged Leihu ships python\; a source install runs from .venv or venv.
function findPython(root) {
  const override = (process.env.LEIHU_PYTHON || '').trim();
  if (override) return fs.existsSync(override) ? override : null;
  const candidates = process.platform === 'win32'
    ? ['python\\python.exe', '.venv\\Scripts\\python.exe', 'venv\\Scripts\\python.exe',
      'python\\pythonw.exe', '.venv\\Scripts\\pythonw.exe', 'venv\\Scripts\\pythonw.exe']
    : ['.venv/bin/python', '.venv/bin/python3', 'venv/bin/python', 'venv/bin/python3'];
  return candidates.map(p => path.join(root, p)).find(p => fs.existsSync(p)) || null;
}

// LEIHU_GPU → the environment that points Leihu at that card ({} when unset or not a UUID / index)
function gpuEnv(value = process.env.LEIHU_GPU) {
  if (process.platform === 'darwin') return {};
  const gpu = String(value || '').trim();
  if (!gpu) return {};
  if (!/^(\d{1,2}|GPU-[0-9a-f-]{8,64})$/i.test(gpu)) {
    console.warn(`[leihu] LEIHU_GPU "${gpu}" is not a GPU UUID (GPU-…) or an nvidia-smi number: Leihu picks its own card`);
    return {};
  }
  return { CUDA_VISIBLE_DEVICES: gpu, CUDA_DEVICE_ORDER: 'PCI_BUS_ID' };
}

async function reachable(baseUrl) {
  try {
    await axios.get(`${baseUrl}/api/songs`, { timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

// Starts Leihu unless it already runs. Resolves when Leihu answers.
async function start(baseUrl) {
  if (starting) return starting;
  if (await reachable(baseUrl)) return { started: false };
  starting = launch(baseUrl).finally(() => { starting = null; });
  return starting;
}

async function launch(baseUrl) {
  const root = findRoot();
  if (!root) throw new UserError('leihuNotFound', {}, 'Leihu Singsing was not found — open it once from its own shortcut, or set LEIHU_ROOT in .env');
  const python = findPython(root);
  if (!python) throw new UserError('leihuPythonMissing', { root }, `Leihu Singsing's Python was not found in ${root}`);
  const port = new URL(baseUrl).port || '8765';
  fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
  // Leihu's output goes to Leihu's logs/app.log as always, and to this run's leihu.log
  const logs = [path.join(root, 'logs', 'app.log'), appLog.leihuLogPath()].filter(Boolean)
    .map(p => fs.createWriteStream(p, { flags: 'a' }).on('error', () => {}));
  child = spawn(python, [path.join(root, 'app.py'), '--no-browser', '--parent-pid', String(process.pid)], {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...gpuEnv(), LIANTAI_PORT: port, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
  });
  const proc = child;
  for (const out of [proc.stdout, proc.stderr]) out.on('data', chunk => logs.forEach(l => l.write(chunk)));
  const closeLogs = () => logs.forEach(l => l.end());
  let exited = false;
  proc.on('exit', () => { exited = true; if (child === proc) child = null; });
  proc.on('error', () => { exited = true; if (child === proc) child = null; closeLogs(); });
  proc.on('close', closeLogs);
  const gpu = gpuEnv().CUDA_VISIBLE_DEVICES;
  console.log(`[leihu] Starting Leihu Singsing without its window (${root})${gpu ? `, on graphics card ${gpu}` : ''}`);
  const end = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < end) {
    if (exited) break;
    if (await reachable(baseUrl)) return { started: true };
    await new Promise(r => setTimeout(r, 1000));
  }
  if (!exited) proc.kill();
  throw new UserError('leihuStartFailed', { root }, `Leihu Singsing did not start — see logs\\app.log in ${root}`);
}

// Closes Leihu, only when this process started it.
function stop() {
  if (!child) return false;
  child.kill();
  child = null;
  console.log('[leihu] Closed Leihu Singsing');
  return true;
}

// For the dashboard: { launched } — this process started Leihu (and can close it); { starting }.
function status() {
  return { launched: !!child, starting: !!starting };
}

module.exports = { start, stop, status, remember, findRoot, findPython, gpuEnv };
