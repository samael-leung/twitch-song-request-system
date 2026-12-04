// server/vts-outfits.js: 👕 VTube Studio clothes as hotkeys — its own cloth, your pick, or a 🎡 wheel (vtube-studio.js faked)
const test = require('node:test');
const assert = require('node:assert');

const vts = require('../server/vtube-studio');
const vo = require('../server/vts-outfits');
const uses = require('../server/reward-uses');

const fake = { on: true, keys: [], pressed: [], fail: false, wheels: [], busy: false };
vts.connected = () => fake.on;
vts.hotkey = (id, name) => fake.keys.find(h => h.id === id) || (name ? fake.keys.find(h => h.name === name) : undefined);
vts.fire = async (id, back, name) => {
  if (fake.fail) throw Object.assign(new Error('VTS error'), { messageCode: 'vtsFailed' });
  fake.pressed.push((vts.hotkey(id, name) || { id }).id);
};
const settled = [];
const env = {};
vo.init({
  send: () => {}, saveEnv: v => Object.assign(env, v), settle: (r, a) => settled.push([r.id, a]),
  wheel: (o) => { if (o && fake.busy) return false; fake.wheels.push(o); return true; },
});

const CLOTHES = [{ id: 'hk-winter', name: '換冬裝' }, { id: 'hk-pajama', name: '換睡衣' }, { id: 'hk-base', name: '換回基本' }];
test.beforeEach(() => {
  vo._reset();
  Object.assign(fake, { on: true, pressed: [], fail: false, wheels: [], busy: false, keys: CLOTHES.map(c => ({ ...c, type: 'ToggleExpression' })).concat([{ id: 'hk-wave', name: '揮手' }]) });
  settled.length = 0;
  process.env.VTS_OUTFIT_CLOTHES = JSON.stringify(CLOTHES);
  process.env.VTS_OUTFIT_REWARDS = JSON.stringify([
    { id: 'rw-winter', mode: 'hotkey', hotkey: 'hk-winter' }, { id: 'rw-pick', mode: 'pick' }, { id: 'rw-wheel', mode: 'wheel' },
  ]);
  process.env.VTS_OUTFIT_DEFAULT = 'hk-base';
  process.env.VTS_OUTFIT_MINUTES = '0';
});
test.after(() => vo._reset());

const redeem = (n, rewardId) => ({ id: 'red' + n, reward: { id: rewardId, title: '換衣服' }, user_name: 'Kuma' });
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('its own cloth: pressed at once and done; VTube Studio away → it waits for a pick', async () => {
  assert.strictEqual(vo.onRedemption(redeem(1, 'other')), false);
  assert.strictEqual(vo.onRedemption(redeem(1, 'rw-winter')), true);
  await flush();
  assert.deepStrictEqual([fake.pressed, settled, vo.status().worn], [['hk-winter'], [['red1', 'done']], 'hk-winter']);
  fake.on = false;
  vo.onRedemption(redeem(2, 'rw-winter'));
  assert.deepStrictEqual(vo.status().pending.map(p => p.id), ['red2']);
});

test('I pick: it waits; the pick presses the cloth and marks it done; a hotkey that isn\'t a cloth is refused; ↩ refunds', async () => {
  vo.onRedemption(redeem(1, 'rw-pick'));
  vo.onRedemption(redeem(2, 'rw-pick'));
  assert.deepStrictEqual([fake.pressed, vo.status().pending.length], [[], 2]);
  await assert.rejects(vo.pick('hk-wave', 'red1'), { messageCode: 'vtsOutfitNotFound' });
  fake.fail = true;
  await assert.rejects(vo.pick('hk-pajama', 'red1'));
  assert.strictEqual(vo.status().pending.length, 2, 'not on: still waiting');
  fake.fail = false;
  await vo.pick('hk-pajama', 'red1');
  assert.deepStrictEqual([fake.pressed, settled], [['hk-pajama'], [['red1', 'done']]]);
  await assert.rejects(vo.pick('hk-winter', 'red1'), { messageCode: 'redemptionHandled' });
  vo.drop('red2', true);
  assert.deepStrictEqual(settled.at(-1), ['red2', 'refund']);
});

test('a cloth hotkey is found by name on another model', async () => {
  fake.keys = [{ id: 'other-model-id', name: '換冬裝' }];
  vo.onRedemption(redeem(1, 'rw-winter'));
  await flush();
  assert.deepStrictEqual(fake.pressed, ['other-model-id']);
});

test('🎡 wheel: spins over the clothes (not the one on now, nor the default), presses the one it lands on when shown, then hides', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  await vo.pick('hk-winter');   // on now
  fake.pressed = [];
  vo.onRedemption(redeem(1, 'rw-wheel'));
  const [w] = fake.wheels;
  assert.deepStrictEqual(w.entries.map(e => e.id), ['hk-pajama'], 'the one on now and the ⭐ default left out');
  assert.ok(w.entries.some(e => e.id === w.winner));
  assert.strictEqual(vo.status().spinning, true);
  vo.onRedemption(redeem(2, 'rw-wheel'));
  assert.deepStrictEqual(vo.status().pending.map(p => p.id), ['red2'], 'one wheel at a time: the next waits for a pick');
  assert.deepStrictEqual(fake.pressed, [], 'not before it\'s shown');
  t.mock.timers.tick(6800);
  await flush();
  assert.deepStrictEqual([fake.pressed, settled], [[w.winner], [['red1', 'done']]]);
  t.mock.timers.tick(6000);
  assert.deepStrictEqual([fake.wheels.at(-1), vo.status().spinning], [null, false], 'the card taken down');
  // the giveaway overlay busy with a giveaway: it waits for a pick
  fake.busy = true;
  vo.onRedemption(redeem(3, 'rw-wheel'));
  assert.ok(vo.status().pending.some(p => p.id === 'red3'));
});

test('the time limit presses the ⭐ default cloth; the default itself and a pick by hand stop it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  vo.save({ minutes: 5 });
  vo.onRedemption(redeem(1, 'rw-winter'));
  await flush();
  assert.ok(vo.status().revertAt > 0);
  t.mock.timers.tick(5 * 60000);
  await flush();
  assert.deepStrictEqual(fake.pressed, ['hk-winter', 'hk-base']);
  vo.onRedemption(redeem(2, 'rw-pick'));
  await vo.pick('hk-base', 'red2');
  assert.strictEqual(vo.status().revertAt, 0, 'the default: no time limit');
  vo.onRedemption(redeem(3, 'rw-winter'));
  await flush();
  assert.ok(vo.status().revertAt > 0);
  await vo.pick('hk-pajama');
  assert.strictEqual(vo.status().revertAt, 0, 'by hand: stops');
});

test('settings: clothes, the default (one of them), each reward\'s way and its own cloth', () => {
  assert.throws(() => vo.save({ default: 'hk-wave' }), { messageCode: 'outfitBadSetting' });
  assert.throws(() => vo.save({ reward: { id: 'rw-pick', mode: 'dance' } }), { messageCode: 'outfitBadSetting' });
  assert.throws(() => vo.save({ reward: { id: 'rw-pick', hotkey: 'hk-wave' } }), { messageCode: 'outfitBadSetting' });
  assert.throws(() => vo.save({ reward: { id: 'nope', mode: 'pick' } }), { messageCode: 'outfitBadSetting' });
  vo.save({ reward: { id: 'rw-pick', mode: 'hotkey', hotkey: 'hk-pajama' } });
  assert.deepStrictEqual(vo.settings().rewards.find(r => r.id === 'rw-pick'), { id: 'rw-pick', mode: 'hotkey', hotkey: 'hk-pajama' });
  vo.save({ clothes: [{ id: 'hk-winter', name: '換冬裝' }] });
  assert.deepStrictEqual([JSON.parse(env.VTS_OUTFIT_CLOTHES).length, env.VTS_OUTFIT_DEFAULT], [1, ''], 'the default no longer a cloth');
});

test('🎟️ Rewards: "👕 Outfit (VTube Studio)" is a use of its own; a new one starts as "I pick"', () => {
  const e = { TWITCH_REWARD_ID: 'song1', OUTFIT_REWARDS: 'o1' };
  const v = uses.change('o1', 'x', 'vtsOutfit', undefined, e);
  assert.deepStrictEqual([v.OUTFIT_REWARDS, JSON.parse(v.VTS_OUTFIT_REWARDS)], ['', [{ id: 'o1', mode: 'pick', hotkey: '' }]]);
  const e2 = { ...e, ...v };
  assert.deepStrictEqual([uses.useOf('o1', e2), uses.useOf('o1', e)], ['vtsOutfit', 'outfit']);
  assert.deepStrictEqual(uses.change('o1', 'x', '', undefined, e2), { VTS_OUTFIT_REWARDS: '[]' });
  assert.deepStrictEqual(JSON.parse(uses.moved('o1', 'o9', e2).VTS_OUTFIT_REWARDS), [{ id: 'o9', mode: 'pick', hotkey: '' }]);
  assert.deepStrictEqual(vo.rewardList({ VTS_OUTFIT_REWARDS: 'a,b' }).map(r => [r.id, r.mode]), [['a', 'pick'], ['b', 'pick']], 'the older comma list');
});
