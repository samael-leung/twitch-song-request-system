// Native boundaries only; upstream song/chat/reward/animation engines remain unchanged.
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

function createRuntime({ platform = process.platform, home = os.homedir(), exists = fs.existsSync, spawn = cp.spawn } = {}) {
  const apps = [
    ['Google Chrome', 'Google Chrome.app/Contents/MacOS/Google Chrome'],
    ['Microsoft Edge', 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
    ['Brave Browser', 'Brave Browser.app/Contents/MacOS/Brave Browser'],
  ];
  function browser() {
    for (const [name, suffix] of apps) for (const base of ['/Applications', path.join(home, 'Applications')]) {
      const file = path.join(base, suffix);
      if (exists(file)) return { name, file };
    }
    return null;
  }
  function detached(file, args) {
    return new Promise((resolve, reject) => {
      const proc = spawn(file, args, { detached: true, stdio: 'ignore', shell: false });
      proc.once('error', reject);
      proc.once('spawn', () => { proc.unref(); resolve(); });
    });
  }
  async function openUrl(url) {
    if (platform !== 'darwin') throw new Error('This launcher requires macOS');
    await detached('/usr/bin/open', [url]);
    return { ok: true };
  }
  async function openDashboard(url) {
    if (platform !== 'darwin') throw new Error('This launcher requires macOS');
    const app = browser();
    if (!app) {
      await openUrl(url);
      console.log('[stream-window] Opened the dashboard in the default browser');
      return { browser: 'default', separate: false };
    }
    const profile = path.join(home, 'Library', 'Application Support', 'SongRequestDashboard', 'stream-window');
    fs.mkdirSync(profile, { recursive: true });
    await detached(app.file, [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', `--app=${url}`]);
    console.log(`[stream-window] Opened the dashboard in its own window (${app.name})`);
    return { browser: app.name, separate: true };
  }
  function leihuRoots() {
    return [path.join(home, 'Applications', 'LeihuLiantai'), path.join(home, 'Applications', 'LeihuLiantai-macOS'),
      path.join(home, 'Applications', 'Leihu-singsing'), path.join(home, 'Leihu-singsing')];
  }
  return { browser, openDashboard, openUrl, leihuRoots };
}

module.exports = { ...createRuntime(), createRuntime };
