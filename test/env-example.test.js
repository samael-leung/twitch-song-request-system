// .env.example stays pure ASCII: the setup copies and edits .env with tools that can mangle other characters on
// Windows (see CLAUDE.md: Set-Content / Get-Content without an encoding corrupts Chinese).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('.env.example is pure ASCII', () => {
  const lines = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8').split(/\r?\n/);
  const bad = lines.map((l, i) => [i + 1, l]).filter(([, l]) => /[^\x09\x20-\x7e]/.test(l));
  assert.deepStrictEqual(bad.map(([n, l]) => `${n}: ${l}`), []);
});
