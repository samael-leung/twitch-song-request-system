// T37: the wizard's random step adds 🎲 rewards; the ones already set stay (it used to drop them)
const test = require('node:test');
const assert = require('node:assert');
const { mergeRandomRewards } = require('../server/setup-routes');

test('existing [all, jp] + saved [tw]: all three; one sent again is updated, not doubled', () => {
  const all = { id: 'r-all', name: '隨機點歌', tabs: [] };
  const jp = { id: 'r-jp', name: '隨機日文', tabs: ['日語'] };
  const tw = { id: 'r-tw', name: '隨機台語', tabs: ['台語'] };
  assert.deepStrictEqual(mergeRandomRewards([all, jp], [tw]), [all, jp, tw]);
  const jp2 = { ...jp, tabs: ['日語', '動畫'] };
  assert.deepStrictEqual(mergeRandomRewards([all, jp], [jp2]), [all, jp2]);
  assert.deepStrictEqual(mergeRandomRewards('broken', [tw]), [tw]);
});
