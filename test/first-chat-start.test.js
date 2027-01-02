// T04: when the channel name can't be fetched at start (no network yet), first-chat asks again later
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { EventEmitter } = require('events');

const opened = [];
class FakeSocket extends EventEmitter {
  constructor(url) { super(); opened.push(url); }
  send() {} close() {}
}
const file = require.resolve('ws', { paths: [path.join(__dirname, '..', 'server')] });
require.cache[file] = { id: file, filename: file, loaded: true, exports: FakeSocket };
const firstChat = require('../server/first-chat');
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };

test('no channel name yet: tries again, then joins', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const getLogin = async () => (++calls < 3 ? (calls === 1 ? '' : Promise.reject(new Error('ENOTFOUND'))) : 'Chan');
  await firstChat.start(getLogin, () => {});
  assert.strictEqual(opened.length, 0);
  t.mock.timers.tick(2000); await settle();
  assert.strictEqual(calls, 2);
  t.mock.timers.tick(4000); await settle();
  assert.strictEqual(calls, 3);
  assert.strictEqual(opened.length, 1, 'joined the chat once the name came');
});
