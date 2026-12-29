// O18: settings files are replaced whole (temp file, then rename); no .tmp is left behind
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeFileSafe } = require('../server/safe-write');

test('the new text replaces the file; a failed write leaves the old one whole', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'safe-write-'));
  const f = path.join(dir, 'bot.json');
  fs.writeFileSync(f, '{"old":true}');
  writeFileSafe(f, '{"new":true}');
  assert.strictEqual(fs.readFileSync(f, 'utf8'), '{"new":true}');
  assert.deepStrictEqual(fs.readdirSync(dir), ['bot.json']);
  fs.mkdirSync(f + '.tmp');                       // the temp file can't be written (as if the disk failed)
  assert.throws(() => writeFileSafe(f, '{"half":'));
  assert.strictEqual(fs.readFileSync(f, 'utf8'), '{"new":true}', 'the last complete copy stays');
  fs.rmSync(dir, { recursive: true, force: true });
});
