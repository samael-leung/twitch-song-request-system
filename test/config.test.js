// T38: the streamer's own values live in config.local.json (an update replaces server/config.js, never that file)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-'));
process.env.CONFIG_LOCAL_FILE = path.join(dir, 'none.json');   // the real config.local.json is never read here
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const config = require('../server/config');
const base = { MATCH_THRESHOLD: 0.4, LEIHU_TAB_LANGUAGES: { '國語': 'zh' }, YT_LINK_HEADER: 'YTLink' };

test('values in config.local.json win; wrong kinds and unknown names are ignored', (t) => {
  t.mock.method(console, 'warn', () => {});
  const f = path.join(dir, 'config.local.json');
  fs.writeFileSync(f, '﻿' + JSON.stringify({ MATCH_THRESHOLD: 0.5, LEIHU_TAB_LANGUAGES: { '日語': 'ja' }, YT_LINK_HEADER: 5, NOPE: 1 }));
  assert.deepStrictEqual(config.withLocal(base, f), { MATCH_THRESHOLD: 0.5, LEIHU_TAB_LANGUAGES: { '日語': 'ja' }, YT_LINK_HEADER: 'YTLink' });
  assert.strictEqual(console.warn.mock.callCount(), 2);
});

test('no file, or a broken one: the defaults', (t) => {
  t.mock.method(console, 'warn', () => {});
  assert.deepStrictEqual(config.withLocal(base, path.join(dir, 'missing.json')), base);
  const f = path.join(dir, 'broken.json');
  fs.writeFileSync(f, '{ MATCH_THRESHOLD: 0.5 ');
  assert.deepStrictEqual(config.withLocal(base, f), base);
  assert.strictEqual(config.MATCH_THRESHOLD, 0.4, 'this test run uses the defaults');
});
