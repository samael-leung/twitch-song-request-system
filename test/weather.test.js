// 🌦️ Weather (server/weather.js): the base weather, a viewer's weather for a while (same one adds time, a different
// one waits), done / refund, the chat line, saving. A fake clock and fake chat / Twitch: nothing real is sent.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createWeather } = require('../server/weather');
const uses = require('../server/reward-uses');

function setup(config) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wx-')), 'weather.json');
  if (config) fs.writeFileSync(file, JSON.stringify(config));
  let clock = 1_000_000;
  const timers = [];
  const sent = [], said = [], settled = [];
  const w = createWeather({
    file, now: () => clock,
    setTimer: (fn, ms) => { const t = { fn, at: clock + ms }; timers.push(t); return t; },
    clearTimer: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
    send: (m) => sent.push(m), say: async (s) => said.push(s), settle: (r, a) => settled.push(`${r.id}:${a}`),
    language: () => 'zh-TW', log: { log() {}, warn() {}, error() {} },
  });
  // Moves the clock on, running the timers that are due
  const advance = (ms) => {
    clock += ms;
    for (let due; (due = timers.find(t => t.at <= clock));) { timers.splice(timers.indexOf(due), 1); due.fn(); }
  };
  return { w, file, sent, said, settled, advance };
}
const ev = (id, rewardId = 'r1', user = 'Viewer') => ({ id, reward: { id: rewardId }, user_name: user });
const isWx = (id) => id.startsWith('r');
const flush = () => new Promise(r => setImmediate(r));

test('🌦️ the base weather shows until a viewer changes it; settings are saved and cleaned', () => {
  const { w, file } = setup();
  assert.deepStrictEqual([w.view().kind, w.view().amount, w.view().front], ['none', 'normal', true]);
  w.update({ base: { kind: 'snow', amount: 'light', wind: 9 }, front: false });
  assert.deepStrictEqual([w.view().kind, w.view().amount, w.view().wind, w.view().front], ['snow', 'light', 2, false]);
  w.update({ base: { kind: 'tornado' } });
  assert.strictEqual(w.view().kind, 'none');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual(saved.base, { kind: 'none', amount: 'light', wind: 2 });
});

test('🌦️ a viewer’s weather: shows at once, done at once, the line in chat; then the base weather again', async () => {
  const { w, said, settled, advance } = setup({ base: { kind: 'none' }, rewards: { r1: { kind: 'snow', amount: 'heavy', seconds: 30 } } });
  assert.strictEqual(w.onRedemption(ev('a', 'x9'), isWx), false);   // not a 🌦️ reward
  assert.strictEqual(w.onRedemption(ev('a'), isWx), true);
  assert.deepStrictEqual([w.view().kind, w.view().amount, w.view().chat.left], ['snow', 'heavy', 30]);
  assert.deepStrictEqual(settled, ['a:done']);
  await flush();
  assert.deepStrictEqual(said, ['下雪了～Viewer 把天空變白了❄️ 冷的話記得多穿一點喔']);
  advance(29_000);
  assert.strictEqual(w.view().kind, 'snow');
  advance(1_000);
  assert.deepStrictEqual([w.view().kind, w.view().chat], ['none', null]);
});

test('🌦️ the same weather again adds time; a different one waits its turn and is done when it starts', () => {
  const { w, settled, advance } = setup({ rewards: { r1: { kind: 'snow', amount: 'heavy', seconds: 30 }, r2: { kind: 'snow', amount: 'light', seconds: 20 } } });
  w.onRedemption(ev('a'), isWx);
  advance(10_000);
  w.onRedemption(ev('b'), isWx);   // same: 20 s left + 30
  assert.strictEqual(w.view().chat.left, 50);
  w.onRedemption(ev('c', 'r2'), isWx);   // different: waits
  w.onRedemption(ev('d', 'r2'), isWx);   // the same as the last waiting one: joins it
  assert.deepStrictEqual(w.view().waiting.map(x => [x.amount, x.seconds]), [['light', 40]]);
  assert.deepStrictEqual(settled, ['a:done', 'b:done']);
  advance(50_000);
  assert.deepStrictEqual([w.view().amount, w.view().chat.left, w.view().waiting.length], ['light', 40, 0]);
  assert.deepStrictEqual(settled, ['a:done', 'b:done', 'c:done', 'd:done']);
});

test('🌦️ heavier snow goes first: the lighter one pauses and comes back after, without a second chat line', async () => {
  const { w, said, settled, advance } = setup({ rewards: { r1: { kind: 'snow', amount: 'heavy', seconds: 30 }, r2: { kind: 'snow', amount: 'light', seconds: 20 } } });
  w.onRedemption(ev('a', 'r2', 'Lite'), isWx);   // light snow, 20 s
  advance(5_000);
  w.onRedemption(ev('b', 'r1', 'Heavy'), isWx);  // heavy snow starts now; light pauses with 15 s left
  assert.deepStrictEqual([w.view().amount, w.view().chat.user, w.view().chat.left], ['heavy', 'Heavy', 30]);
  assert.deepStrictEqual(w.view().waiting.map(x => [x.amount, x.seconds, x.user]), [['light', 15, 'Lite']]);
  w.onRedemption(ev('c', 'r2', 'Lite2'), isWx);  // another light one waits on its own, after the paused one
  assert.deepStrictEqual(w.view().waiting.map(x => [x.seconds, x.user]), [[15, 'Lite'], [20, 'Lite2']]);
  assert.deepStrictEqual(settled, ['a:done', 'b:done']);
  advance(30_000);
  assert.deepStrictEqual([w.view().amount, w.view().chat.user, w.view().chat.left], ['light', 'Lite', 15]);
  advance(15_000);
  assert.deepStrictEqual([w.view().chat.user, w.view().chat.left], ['Lite2', 20]);
  assert.deepStrictEqual(settled, ['a:done', 'b:done', 'c:done']);
  await flush();
  assert.strictEqual(said.length, 3);   // Lite, Heavy, Lite2: the paused one isn't announced twice
});

test('🌦️ ⏹ Stop: back to the base weather now, the waiting ones refunded', () => {
  const { w, settled } = setup({ base: { kind: 'snow', amount: 'light' }, rewards: { r2: { kind: 'snow', amount: 'normal' } } });
  w.onRedemption(ev('a'), isWx);    // r1: the default, heavy snow
  w.onRedemption(ev('b', 'r2'), isWx);
  w.stop();
  assert.deepStrictEqual([w.view().amount, w.view().chat, w.view().waiting], ['light', null, []]);
  assert.deepStrictEqual(settled, ['a:done', 'b:refund']);
});

test('🌦️ the chat line: the streamer’s own, {user} filled in, or none when turned off', async () => {
  const { w, said } = setup({ lines: { snow: '❄️ {user} 讓老虎冷到了' } });
  w.onRedemption(ev('a'), isWx);
  await flush();
  assert.deepStrictEqual(said, ['❄️ Viewer 讓老虎冷到了']);
  w.stop();
  w.update({ lineOn: false });
  w.onRedemption(ev('b'), isWx);
  await flush();
  assert.strictEqual(said.length, 1);
});

test('🌦️ a reward’s settings: kept per reward, merged on change, moved with a taken-over reward', () => {
  const { w } = setup();
  assert.deepStrictEqual(w.rewardSettings('r1'), { kind: 'snow', amount: 'heavy', seconds: 60 });
  w.update({ rewards: { r1: { seconds: 9999 } } });
  assert.deepStrictEqual(w.rewardSettings('r1'), { kind: 'snow', amount: 'heavy', seconds: 600 });
  w.update({ rewards: { r1: { amount: 'light' } } });
  w.moveReward('r1', 'r1-copy');
  assert.deepStrictEqual(w.rewardSettings('r1-copy'), { kind: 'snow', amount: 'light', seconds: 600 });
});

test('🌦️ reward use: WEATHER_REWARDS in .env, out of it when the use changes, moved on a takeover', () => {
  const env = { TWITCH_REWARD_ID: 'song1' };
  const on = uses.change('w1', 'Snow', 'weather', undefined, env);
  assert.deepStrictEqual(on, { WEATHER_REWARDS: 'w1' });
  const env2 = { ...env, ...on };
  assert.strictEqual(uses.useOf('w1', env2), 'weather');
  assert.deepStrictEqual(uses.change('w1', 'Snow', 'mood', undefined, env2), { WEATHER_REWARDS: '', MOOD_REWARDS: 'w1' });
  assert.deepStrictEqual(uses.moved('w1', 'w2', env2), { WEATHER_REWARDS: 'w2' });
});

test('⛄ the pile grows while it snows (faster when heavy), melts after; the switches are saved', () => {
  const { w, file, advance } = setup({ base: { kind: 'snow', amount: 'normal' }, rewards: { r1: { kind: 'snow', amount: 'heavy', seconds: 60 } } });
  const { PILE_GROW, PILE_MELT } = require('../server/weather');
  assert.deepStrictEqual([w.view().pile.level, w.view().pile.front, w.view().pile.back], [0, false, false]);
  advance(150_000);   // 2.5 min of normal snow
  const afterNormal = 150 * PILE_GROW.normal;
  assert.ok(Math.abs(w.view().pile.level - afterNormal) < 1e-3);
  w.onRedemption(ev('a'), isWx);   // a 60 s blizzard grows it faster
  assert.strictEqual(w.view().pile.rate, PILE_GROW.heavy);
  advance(60_000);                 // ends; back to normal snow
  const afterHeavy = afterNormal + 60 * PILE_GROW.heavy;
  assert.ok(Math.abs(w.view().pile.level - afterHeavy) < 1e-3);
  assert.strictEqual(w.view().pile.rate, PILE_GROW.normal);
  w.update({ base: { kind: 'none' }, pileFront: true });   // it stops: melts
  assert.strictEqual(w.view().pile.rate, -PILE_MELT);
  advance(30_000);
  assert.ok(Math.abs(w.view().pile.level - (afterHeavy - 30 * PILE_MELT)) < 1e-3);
  advance(3_600_000);
  assert.strictEqual(w.view().pile.level, 0);              // never below 0
  w.update({ base: { kind: 'snow', amount: 'heavy' } });
  advance(3_600_000);
  assert.strictEqual(w.view().pile.level, 1);              // never above full
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual([saved.pileFront, saved.pileBack, w.view().pile.front], [true, false, true]);
  const heights = () => [w.view().pile.heightFront, w.view().pile.heightBack];
  assert.deepStrictEqual(heights(), [12, 15]);              // each pile's highest point: defaults, kept in 3…40
  w.update({ pileHeightFront: 25 }); assert.deepStrictEqual(heights(), [25, 15]);
  w.update({ pileHeightBack: 99 }); assert.deepStrictEqual(heights(), [25, 40]);
  w.update({ pileHeightFront: 1 }); assert.deepStrictEqual(heights(), [3, 40]);
  const s2 = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual([s2.pileHeightFront, s2.pileHeightBack], [3, 40]);
});
