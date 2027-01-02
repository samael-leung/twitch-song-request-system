const test = require('node:test');
const assert = require('node:assert');
const { envLine, setLine, parse } = require('../server/env-file');

// T02: what we write must come back the same after a restart (dotenv reads .env)
test('values with #, quotes, edge spaces or JSON read back unchanged', () => {
  const values = {
    PLAIN: 'abc123',
    HASH_TAB: '隨機點歌 #1',
    KEY_COL: 'KEY(#/b)',
    PASS: 'p#ss w0rd',
    SINGLE: "iRO's song",
    DOUBLE: 'say "hi"',
    EDGE: '  spaced  ',
    WIDE: '日語　',
    JSON: JSON.stringify([{ id: 'r1', title: "隨機 #2 iRO's", tabs: ['催熟區 #3'] }]),
    EMPTY: '',
    DOLLAR: 'a$1b$&c',
  };
  let content = '# comment\nPLAIN=old\n';
  for (const [k, v] of Object.entries(values)) content = setLine(content, k, v);
  assert.deepStrictEqual(parse(content), values);
  assert.match(content, /^PLAIN=abc123$/m, 'plain values stay unquoted');
  assert.strictEqual(content.match(/^PLAIN=/gm).length, 1, 'replaced, not added again');
});

test('a value holding every quote is refused, and line breaks too', () => {
  assert.throws(() => envLine('X', `a'b"c\`d`));
  assert.throws(() => envLine('X', 'a\nb'));
});

test('a BOM at the start does not hide the first key', () => {
  assert.deepStrictEqual(parse('﻿A=1\nB=2'), { A: '1', B: '2' });
});
