// 🆕 Updates (server/update.js): versions, the CHANGELOG's ⚠ steps, the GitHub check (a fake fetch, nothing
// real is asked), the install request, and the checklist after an update.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const U = require('../server/update');

const CHANGELOG = `# Changelog

---

## 2026.12-4 — unreleased

### 繁體中文

#### ⚠ 需要動手

- **重新啟動**程式，
  並重新整理控制台。
- 在 OBS 裡重新整理。

#### 新功能

- **🆕 一鍵更新**：說明
  - 子項目不算
- **第二個**：說明

### English

#### ⚠ Action needed

- **Restart** the app and
  refresh the dashboard.
- Refresh OBS.

#### What's new

- **🆕 One-click update**: words
- **Second**: words

---

## 2026.12-3 — 2026-12-19

### 繁體中文

#### ⚠ 需要動手

- 換位改成 2。

#### 修正

- 不是步驟。

### English

#### ⚠ Action needed

- Set swaps to 2.

#### Fixed

- Not a step.

---

## 2026.12-2 — 2026-12-14

### 繁體中文

#### 新功能

- **舊的**

### English

#### What's new

- **Old**
`;

function tempApp({ env = true, state } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), CHANGELOG);
  if (env) fs.writeFileSync(path.join(dir, '.env'), 'X=1\n');
  if (state) fs.writeFileSync(path.join(dir, 'update-state.json'), JSON.stringify(state));
  return dir;
}
const RELEASE_API = `https://api.github.com/repos/${U.REPO}/releases/latest`;
const quiet = { log() {}, error() {} };
const fakeFetch = (body, status = 200) => async () => ({ ok: status < 300, status, json: async () => body });
const readState = dir => JSON.parse(fs.readFileSync(path.join(dir, 'update-state.json'), 'utf8'));

test('🆕 versions: YYYY.MM-W with an optional hotfix .N, compared as numbers', () => {
  assert.deepStrictEqual(U.parseVersion('v2026.11-1.1'), [2026, 11, 1, 1]);
  assert.strictEqual(U.parseVersion('2026.1-1'), null);
  assert.ok(U.isNewer('2026.12-10', '2026.12-9'));
  assert.ok(U.isNewer('2026.11-1.1', '2026.11-1'));
  assert.ok(U.isNewer('2027.01-1', '2026.12-4'));
  assert.ok(!U.isNewer('2026.12-3', '2026.12-3'));
  assert.ok(!U.isNewer('master', '2026.12-3'));
});

test('🆕 CHANGELOG: ⚠ steps (wrapped lines joined) and the bold titles of what’s new, per language', () => {
  const [e4, e3, e2] = U.parseChangelog(CHANGELOG);
  assert.strictEqual(e4.version, '2026.12-4');
  assert.deepStrictEqual(e4.zh.action, ['**重新啟動**程式，並重新整理控制台。', '在 OBS 裡重新整理。']);
  assert.deepStrictEqual(e4.en.action, ['**Restart** the app and refresh the dashboard.', 'Refresh OBS.']);
  assert.deepStrictEqual(e4.zh.news, ['🆕 一鍵更新', '第二個']);
  assert.deepStrictEqual(e3.zh.action, ['換位改成 2。']);
  assert.deepStrictEqual(e3.en.news, []);
  assert.deepStrictEqual(e2.en.action, []);
  assert.deepStrictEqual(U.between([e4, e3, e2], '2026.12-2', '2026.12-4').map(e => e.version), ['2026.12-3', '2026.12-4']);
});

test('🆕 the real CHANGELOG: TC and EN list as many ⚠ steps for each version (the checklist ticks by number)', () => {
  const entries = U.parseChangelog(fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8'));
  assert.ok(entries.length > 3);
  for (const e of entries) assert.strictEqual(e.zh.action.length, e.en.action.length, e.version);
});

test('🆕 check: a newer release on GitHub is offered; the same or an older one isn’t', async () => {
  const zip = `https://api.github.com/repos/${U.REPO}/zipball/v2026.12-4`;
  const up = U.createUpdater({ root: tempApp(), version: '2026.12-3', log: quiet, api: RELEASE_API, launcher: 'start_zh',
    fetch: fakeFetch({ tag_name: 'v2026.12-4', zipball_url: zip, html_url: 'https://github.com/x/releases/tag/v2026.12-4' }) });
  const st = await up.check();
  assert.deepStrictEqual(st.latest, { version: '2026.12-4', zip, url: 'https://github.com/x/releases/tag/v2026.12-4' });
  assert.strictEqual(st.error, '');

  const same = U.createUpdater({ root: tempApp(), version: '2026.12-4', log: quiet, api: RELEASE_API,
    fetch: fakeFetch({ tag_name: 'v2026.12-4', zipball_url: zip }) });
  assert.strictEqual((await same.check()).latest, null);
});

test('🆕 check: a download address outside this repo on GitHub, or a failed answer, offers nothing', async () => {
  const evil = U.createUpdater({ root: tempApp(), version: '2026.12-3', log: quiet, api: RELEASE_API,
    fetch: fakeFetch({ tag_name: 'v2026.12-4', zipball_url: 'https://example.com/x.zip' }) });
  const st = await evil.check();
  assert.strictEqual(st.latest, null);
  assert.match(st.error, /unexpected download address/);

  const down = U.createUpdater({ root: tempApp(), version: '2026.12-3', log: quiet, fetch: fakeFetch({}, 503) });
  assert.match((await down.check()).error, /503/);
});

test('🆕 install: only with a newer release and a start window to run update.ps1; leaves update-request.json', async () => {
  const dir = tempApp();
  const zip = `https://api.github.com/repos/${U.REPO}/zipball/v2026.12-4`;
  const make = launcher => U.createUpdater({ root: dir, version: '2026.12-3', log: quiet, api: RELEASE_API, launcher,
    fetch: fakeFetch({ tag_name: 'v2026.12-4', zipball_url: zip }) });

  const none = make('start_zh');
  assert.deepStrictEqual(none.requestInstall(), { ok: false, code: 'noUpdate' });

  const bare = make('');
  await bare.check();
  assert.strictEqual(bare.status().canInstall, false);
  assert.deepStrictEqual(bare.requestInstall(), { ok: false, code: 'notLauncher' });

  if (process.platform !== 'win32') return;
  const up = make('start_zh');
  await up.check();
  assert.deepStrictEqual(up.requestInstall(), { ok: true, version: '2026.12-4' });
  const req = JSON.parse(fs.readFileSync(path.join(dir, 'update-request.json'), 'utf8'));
  assert.deepStrictEqual([req.version, req.zip, req.from], ['2026.12-4', zip, '2026.12-3']);
  up.onStart();   // a request left over at the next start is dropped
  assert.ok(!fs.existsSync(path.join(dir, 'update-request.json')));
});

test('🆕 after an update: the ⚠ steps of every version since the last run, until each one is ticked', () => {
  const dir = tempApp({ state: { seen: '2026.12-2' } });
  const up = U.createUpdater({ root: dir, version: '2026.12-4', log: quiet, fetch: fakeFetch({}) });
  up.onStart();
  let n = up.notice();
  assert.deepStrictEqual([n.from, n.to, n.versions.map(v => v.version)], ['2026.12-2', '2026.12-4', ['2026.12-3', '2026.12-4']]);
  assert.strictEqual(readState(dir).seen, '2026.12-4');

  n = up.tick('2026.12-3#0', true);
  n = up.tick('2026.12-4#0', true);
  assert.deepStrictEqual(n.ticked, ['2026.12-3#0', '2026.12-4#0']);
  up.onStart();   // a restart before it's done keeps the ticks
  assert.deepStrictEqual(up.notice().ticked, ['2026.12-3#0', '2026.12-4#0']);
  assert.strictEqual(up.tick('2026.12-4#1', true), null);   // the last one: gone
  assert.strictEqual(up.notice(), null);
});

test('🆕 after an update: an update on top of an unfinished checklist keeps the older steps too', () => {
  const dir = tempApp({ state: { seen: '2026.12-3', notice: { from: '2026.12-2', to: '2026.12-3', ticked: [] } } });
  const up = U.createUpdater({ root: dir, version: '2026.12-4', log: quiet, fetch: fakeFetch({}) });
  up.onStart();
  assert.deepStrictEqual(up.notice().versions.map(v => v.version), ['2026.12-3', '2026.12-4']);
});

test('🆕 first start with the updater: an existing copy sees this version’s steps; a new install sees nothing', () => {
  const old = tempApp();
  const a = U.createUpdater({ root: old, version: '2026.12-4', log: quiet, fetch: fakeFetch({}) });
  a.onStart();
  assert.deepStrictEqual(a.notice().versions.map(v => v.version), ['2026.12-4']);

  const fresh = tempApp({ env: false });
  const b = U.createUpdater({ root: fresh, version: '2026.12-4', log: quiet, fetch: fakeFetch({}) });
  b.onStart();
  assert.strictEqual(b.notice(), null);
  assert.strictEqual(readState(fresh).seen, '2026.12-4');
});

test('🆕 a version with no ⚠ steps: 知道了 (tick with no key) clears it', () => {
  const dir = tempApp({ state: { seen: '2026.12-1' } });
  const up = U.createUpdater({ root: dir, version: '2026.12-2', log: quiet, fetch: fakeFetch({}) });
  up.onStart();
  assert.deepStrictEqual(up.notice().versions.map(v => v.version), ['2026.12-2']);
  assert.strictEqual(up.tick(null), null);
});
