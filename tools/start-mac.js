#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const http = require('http');
const cp = require('child_process');
const { once } = require('events');

function request(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, body }));
    });
    req.setTimeout(1500, () => req.destroy(new Error('local server timeout')));
    req.on('error', reject);
  });
}

// Called after readiness and again when setup completes. Only one setup tab and one dashboard are opened.
function createWindowPoll({ base, lang, get = request, openUrl, openDashboard }) {
  let setupOpened = false, dashboardOpened = false, busy = false;
  return async function poll() {
    if (dashboardOpened) return 'dashboard';
    if (busy) return;
    busy = true;
    try {
      const r = await get(`${base}/?lang=${lang}`);
      if (r.location?.startsWith('/setup')) {
        if (!setupOpened) { await openUrl(`${base}/setup?lang=${lang}`); setupOpened = true; }
      } else if (r.location?.startsWith('/dashboard')) {
        await openDashboard(`${base}/dashboard?window=stream&lang=${lang}`);
        dashboardOpened = true;
      }
      return dashboardOpened ? 'dashboard' : 'setup';
    } finally { busy = false; }
  };
}

// Read only launcher settings. Do not load tokens into the parent environment: each
// restarted server must read the current .env after setup or Twitch token rotation.
function readPort(root, env = process.env) {
  let config = {};
  try { config = require('../server/env-file').parse(fs.readFileSync(path.join(root, '.env'), 'utf8')); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  const port = Number(env.PORT || config.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  return port;
}

async function main({ root = path.resolve(__dirname, '..'), platform = process.platform } = {}) {
  if (platform !== 'darwin') throw new Error('Start-Mac requires macOS');
  root = fs.realpathSync(root);
  const lang = process.argv.includes('--en') ? 'en' : 'zh-TW';
  const port = readPort(root);
  const base = `http://localhost:${port}`;
  const runtime = require('../server/macos-runtime');
  const poll = createWindowPoll({ base, lang, openUrl: runtime.openUrl, openDashboard: runtime.openDashboard });
  // Reuse only this exact source folder; another app on the port is left alone.
  let existing = null;
  try { const r = await request(`${base}/api/macos/runtime`); if (r.status === 200) existing = JSON.parse(r.body); }
  catch (_) { /* no matching running server */ }
  if (existing?.root === root) {
    while (true) {
      try { if (await poll() === 'dashboard') return; } catch (err) { console.error('[stream-window]', err.message); }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  let child = null, stopping = false;
  const stop = () => { stopping = true; child?.kill('SIGTERM'); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  try {
    do {
      child = cp.spawn(process.execPath, [path.join(root, 'server/index.js')], {
        cwd: root, stdio: 'inherit', env: { ...process.env, SONGQUEUE_LAUNCHER: 'macos' },
      });
      let ready = false;
      const timer = setInterval(async () => {
        try { await poll(); ready = true; } catch (_) { /* server is still starting */ }
      }, 500);
      const timeout = setTimeout(() => { if (!ready) { console.error('[macos] Server did not become ready'); stop(); } }, 90000);
      let code;
      try { [code] = await once(child, 'exit'); } finally { clearInterval(timer); clearTimeout(timeout); child = null; }
      if (stopping) return;
      const reqFile = path.join(root, 'update-request.json');
      if (!fs.existsSync(reqFile)) {
        if (code) throw new Error(`Server stopped (${code}). Check the output above; port ${port} may already be in use.`);
        return;
      }
      try {
        const req = JSON.parse(fs.readFileSync(reqFile, 'utf8'));
        fs.unlinkSync(reqFile);
        await require('./update-mac').installRequest(root, req);
      } catch (err) {
        console.error('[update] macOS update failed; starting the existing version:', err.message);
        fs.rmSync(reqFile, { force: true });
      }
    } while (!stopping);
  } finally {
    stop(); process.off('SIGINT', stop); process.off('SIGTERM', stop);
  }
}

if (require.main === module) main().catch(err => { console.error(err.message); process.exitCode = 1; });
module.exports = { request, createWindowPoll, readPort, main };
