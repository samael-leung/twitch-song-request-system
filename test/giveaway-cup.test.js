const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giveaway-cup-'));
process.env.GIVEAWAYS_FILE = path.join(dir, 'giveaways.json');
const Cup = require('../server/giveaway-cup');
const gv = require('../server/giveaway');

const rand = crypto.randomInt;
const people = (n, tickets = () => 1) => Array.from({ length: n }, (_, i) => ({ userId: 'u' + i, login: 'u' + i, name: 'U' + i, tickets: tickets(i) }));
const pairOf = (i) => i >> 1;

// ── The rules ──
test('chances go by the square root of tickets; no hidden numbers', () => {
  const near = (a, b) => Math.abs(a - b) < 0.005;
  assert.ok(near(Cup.chanceOf(4, 1), 2 / 3));
  assert.ok(near(Cup.chanceOf(5, 2), 0.613));
  assert.strictEqual(Cup.chanceOf(3, 3), 0.5);
  assert.ok(near(Cup.chanceOf(5, 1) + Cup.chanceOf(1, 5), 1));
  const p = Cup.deal(people(5, i => 1 + i));
  assert.deepStrictEqual(Object.keys(p[0]).sort(), ['login', 'name', 'tickets', 'userId']);
  // a 5-ticket player against a 1-ticket player: the 1 wins about 31% of the time
  const two = Cup.deal(people(2, i => [5, 1][i]));
  let ones = 0;
  const runs = 6000;
  for (let i = 0; i < runs; i++) if (Cup.play(two, ['u0', 'u1'])[0].matches[0].winner === 'u1') ones++;
  assert.ok(Math.abs(ones / runs - 0.309) < 0.03, `the 1-ticket player won ${ones} of ${runs}`);
});

test('more tickets, more often champion: close to their share of the tickets, whatever the swaps', () => {
  const runs = 4000;
  for (const [tk, lo, hi] of [[[5, 3, 1, 1], 0.36, 0.47], [[5, 1, 1, 1, 1, 1, 1, 1], 0.28, 0.39]]) {
    const pool = people(tk.length, i => tk[i]);
    let first = 0, last = 0;
    for (let i = 0; i < runs; i++) {
      const p = Cup.deal(pool);
      const map = Cup.build(p, rand);
      for (let k = 0; k < 3; k++) Cup.swap(map.slots, 'u' + rand(tk.length), rand);
      const rounds = Cup.play(p, map.slots);
      const w = rounds[rounds.length - 1].matches[0].winner;
      if (w === 'u0') first++;
      if (w === 'u' + (tk.length - 1)) last++;
    }
    assert.ok(first / runs > lo && first / runs < hi, `${tk}: u0 won ${first} of ${runs}`);
    assert.ok(first > last * 1.5, 'more tickets help');
  }
});

test('the map: a power of two, at most one bye per pair, swaps never leave a pair empty', () => {
  for (const n of [1, 2, 3, 5, 9, 17, 31, 32]) {
    const p = Cup.deal(people(n), rand);
    const map = Cup.build(p, rand);
    assert.strictEqual(map.size, Math.max(2, 2 ** Math.ceil(Math.log2(n))));
    assert.strictEqual(map.slots.filter(Boolean).length, n);
    const check = () => {
      for (let i = 0; i < map.size; i += 2) assert.ok(map.slots[i] || map.slots[i + 1], `pair ${i / 2} empty with ${n}`);
    };
    check();
    for (let k = 0; k < 60 && n > 2; k++) {
      const who = 'u' + rand(n);
      const before = map.slots.indexOf(who);
      const s = Cup.swap(map.slots, who, rand);
      assert.notStrictEqual(pairOf(s.b), pairOf(before), 'never within their own pair');
      assert.strictEqual(map.slots[s.b], who);
      check();
    }
  }
});

test('more than 32: the whole field until Go for it! is over, then its early rounds are the preliminary', () => {
  for (const n of [33, 40, 64, 100, 120]) {
    const p = Cup.deal(people(n), rand);
    const field = Cup.build(p, rand);
    assert.deepStrictEqual([field.size, field.prelim], [n > 64 ? 128 : 64, null], 'everyone on the map for Go for it!');
    assert.strictEqual(field.slots.filter(Boolean).length, n);
    for (let i = 0; i < field.size; i += 2) assert.ok(field.slots[i] || field.slots[i + 1], 'at most one bye per pair');
    const map = Cup.prelim(p, field, Cup.play(p, field.slots));
    assert.strictEqual(map.size, 32);
    assert.deepStrictEqual([map.prelim.from, map.prelim.to, map.prelim.size, map.prelim.slots], [n, 32, field.size, field.slots]);
    assert.strictEqual(map.rounds.length, 5, 'the map of 32 plays on from there');
    assert.strictEqual(map.slots.filter(Boolean).length, 32, 'the map is full');
    const fights = map.prelim.rounds.flatMap(r => r.matches).filter(m => m.fight).length;
    assert.strictEqual(fights, n - 32, 'one fight for each one out');
    if (n > 64) assert.strictEqual(map.prelim.rounds[1].matches.filter(m => m.fight).length, 32, 'the round of 64: all fights');
    for (const r of map.prelim.rounds) for (const m of r.matches) {
      assert.ok(m.a || m.b, 'never two byes');
      if (m.fight) assert.ok([m.a, m.b].includes(m.winner));
    }
    const k = Cup.known({ people: p, slots: map.slots, prelim: map.prelim, rounds: [] }, 0);
    assert.strictEqual([...k.out.values()].filter(x => x === 'pre').length, n - 32);
    // ranking: out in an earlier round, lower
    const order = Cup.ranking(p, map.slots, map.rounds, map.prelim);
    assert.strictEqual(order[0], map.rounds[4].matches[0].winner);
    const outAt = new Map();
    map.prelim.rounds.forEach((r, i) => r.matches.forEach(m => { if (m.fight) outAt.set(m.winner === m.a ? m.b : m.a, i); }));
    const pre = order.filter(id => outAt.has(id));
    assert.deepStrictEqual(order.slice(-pre.length), pre, 'the preliminary’s out come last');
    for (let i = 1; i < pre.length; i++) assert.ok(outAt.get(pre[i - 1]) >= outAt.get(pre[i]));
  }
  const p = Cup.deal(people(20), rand);
  const small = Cup.build(p, rand);
  assert.strictEqual(Cup.prelim(p, small, Cup.play(p, small.slots)).prelim, null, '32 or fewer: no preliminary');
});

test('play and rank: by the round reached, then more tickets; only those out are known', () => {
  const p = Cup.deal(people(8, i => 1 + (i % 4)));
  const map = Cup.build(p, rand);
  const rounds = Cup.play(p, map.slots);
  assert.strictEqual(rounds.length, 3);
  const tk = new Map(p.map(x => [x.userId, x.tickets]));
  const order = Cup.ranking(p, map.slots, rounds);
  assert.strictEqual(order[0], rounds[2].matches[0].winner);
  const finalLoser = [rounds[2].matches[0].a, rounds[2].matches[0].b].find(x => x !== order[0]);
  assert.strictEqual(order[1], finalLoser);
  const semis = rounds[1].matches.map(m => (m.winner === m.a ? m.b : m.a));
  assert.deepStrictEqual(new Set(order.slice(2, 4)), new Set(semis));
  assert.ok(tk.get(order[2]) >= tk.get(order[3]), 'more tickets first inside a place');
  const k = Cup.known({ people: p, slots: map.slots, prelim: null, rounds }, 1);
  assert.strictEqual(k.out.size, 4, 'four went out in round 1');
});

test('places: out in the same round shares one; a tie breaker plays only the rounds that settle the cut', () => {
  const p = Cup.deal(people(8), rand);
  const map = Cup.build(p, rand);
  const rounds = Cup.play(p, map.slots);
  const ps = Cup.places(p, map.slots, rounds);
  assert.deepStrictEqual(ps.map(x => [x.place, x.ids.length]), [[1, 1], [2, 1], [3, 2], [5, 4]]);
  assert.deepStrictEqual(ps.flatMap(x => x.ids), [...Cup.ranking(p, map.slots, rounds)], 'the same order, more tickets first inside a place');
  // 4 sharing a place: how many rounds for how many prizes
  const four = Cup.deal(people(4), rand);
  const m4 = Cup.build(four, rand);
  assert.strictEqual(Cup.untilClear(four, m4, 1).length, 2, '1 prize: the final decides it');
  assert.strictEqual(Cup.untilClear(four, m4, 2).length, 1, '2 prizes: the two semi-final winners');
  const r3 = Cup.untilClear(four, m4, 3);
  assert.strictEqual(r3.length, 2, '3 prizes: all of it…');
  assert.deepStrictEqual(Cup.places(four, m4.slots, r3).map(x => x.ids.length), [1, 1, 2], '…and the two semi-final losers still share a place');
  // with byes: 3 sharing a place, 1 prize
  const three = Cup.deal(people(3), rand);
  const m3 = Cup.build(three, rand);
  const r = Cup.untilClear(three, m3, 1);
  assert.strictEqual(Cup.places(three, m3.slots, r)[0].ids.length, 1);
});

test('🏆 tickets with text: a winner takes all their texts in the prize’s pool, posted with them', async () => {
  setup();
  const g = gv.create({ name: '新歌', method: 'tickets' });
  const tk = gv.addTicket(g.id, { name: '點新歌', limit: 2, askText: true });
  const p = gv.addPrize(g.id, { name: '練新歌', pool: [tk.id], winners: 1, game: 'tournament', length: 'short' });
  await gv.open(g.id);
  const rw = get(g.id).tickets[0].rewardId;
  const red = (n, user, text) => ({ id: 'red' + n, reward: { id: rw }, user_id: user, user_login: user, user_name: user.toUpperCase(), redeemed_at: new Date().toISOString(), user_input: text });
  gv.onRedemption(red(1, 'amy', '晴天'));
  gv.onRedemption(red(2, 'amy', '稻香'));
  gv.onRedemption(red(3, 'ben', '小幸運'));
  await gv._idle(g.id);
  await gv.close(g.id);
  await gv.cupStart(g.id, p.id);
  fake.instant = true;
  await tick();
  gv.cupNext(g.id, p.id);   // the intro
  await tick();
  gv.cupNext(g.id, p.id);   // the final
  await tick();
  const won = get(g.id).rounds.filter(r => !r.lucky);
  assert.strictEqual(won.length, 1);
  assert.strictEqual(won[0].text, won[0].name === 'AMY' ? '晴天 / 稻香' : '小幸運');
  assert.ok(fake.said.at(-1).endsWith(`（${won[0].text}）`), fake.said.at(-1));
});

// ── In a giveaway ──
let fake;
let clock;
function setup() {
  gv._reset();
  clock = 1_000_000_000_000;
  fake = { stages: [], preview: [], said: [], instant: false, rewards: 0 };
  gv.init({
    groupsOf: async (userId, needed) => new Set([...needed]),
    say: async (text) => { fake.said.push(text); },
    live: () => true,
    language: () => 'zh-TW',
    broadcasterId: () => 'me',
    toOverlays: (m) => fake.stages.push(m.stage),
    toPreview: (m) => fake.preview.push(m),
    revealDelay: () => 0,
    now: () => clock,
    timerMs: (ms) => (fake.instant === 'once' ? ((fake.instant = false), 0) : fake.instant ? 0 : ms),
    createReward: async () => ({ id: 'rw' + (++fake.rewards) }),
    settle: async () => {},
    avatars: async () => { if (fake.avatarWait) await fake.avatarWait; return {}; },
  });
  gv.updateSettings({ tournament: { upsets: 'off' } });   // the tests below expect the larger number to win; upsets are tested on their own
}
test.after(() => { gv._reset(); fs.rmSync(dir, { recursive: true, force: true }); });

const chat = (user, text) => ({ chatter_user_id: user, chatter_user_login: user, chatter_user_name: user.toUpperCase(), message: { text }, badges: [] });
const get = (id) => gv.status().giveaways.find(x => x.id === id);
const tick = () => new Promise(r => setTimeout(r, 5));

// ▶ Tie breaker until no place is shared across the prizes: how many presses it took
async function settleTies(gid, pid) {
  let presses = 0;
  const cupOf = () => (gid === 'test' ? gv.status().test : get(gid).cups[pid]);
  while (cupOf().tie) {
    const tie = cupOf().tie;
    gv.cupTie(gid, pid);
    presses++;
    const st = fake.stages[fake.stages.length - 1].cup;
    assert.strictEqual(st.tieFor.place, tie.place, 'the stage shows the tie breaker’s map');
    assert.strictEqual(st.people.length, tie.people.length);
    assert.throws(() => gv.cupTie(gid, pid), { messageCode: 'giveawayCupBusy' });
    await tick();
    assert.ok(presses < 20);
  }
  return presses;
}

async function keywordCup(n, winners = 3) {
  const g = gv.create({ name: '淘汰賽', method: 'keyword' });
  const p = gv.addPrize(g.id, { name: '大獎', winners, game: 'tournament', length: 'short' });
  await gv.open(g.id);
  for (let i = 0; i < n; i++) gv.onChat(chat('v' + i, '!抽獎'));
  await gv._idle(g.id);
  await gv.close(g.id);
  return { g, p };
}

test('🏆 Draw starts the map on stream', async () => {
  setup();
  const { g, p } = await keywordCup(6);
  await gv.draw(g.id, p.id);
  const stage = fake.stages[fake.stages.length - 1];
  assert.strictEqual(stage.show, 'cup');
  assert.strictEqual(stage.cup.size, 8);
  assert.strictEqual(stage.cup.people.length, 6);
  assert.ok(stage.cup.people.every(x => x.tickets === 1 && x.out === null));
  assert.strictEqual(get(g.id).state, 'drawing');
  assert.ok(gv.reserved().includes('!換 ') && gv.reserved().includes('!swap '));
  await assert.rejects(gv.draw(g.id, p.id), { messageCode: 'giveawayCupOn' });
  assert.throws(() => gv.updatePrize(g.id, p.id, { game: 'reel' }), { messageCode: 'giveawayCupOn' });
});

test('🏆 Go for it!: contestants swap, one per ticket; late swaps add time up to 30 s', async () => {
  setup();
  const { g, p } = await keywordCup(8);
  await gv.cupStart(g.id, p.id);
  gv.onChat(chat('v0', '!換'));
  assert.strictEqual(get(g.id).cups[p.id].swaps, 0, 'not before Go for it!');
  gv.cupGo(g.id, p.id);
  const end = get(g.id).cups[p.id].goEndsAt;
  assert.strictEqual(end, clock + 60 * 1000);
  const slotsBefore = [...fake.stages[fake.stages.length - 1].cup.slots];
  gv.onChat(chat('v0', '!換'));
  let cup = fake.stages[fake.stages.length - 1].cup;
  assert.strictEqual(cup.swaps, 1);
  assert.notDeepStrictEqual(cup.slots, slotsBefore);
  assert.strictEqual(cup.lastSwap.userId, 'v0');
  gv.onChat(chat('v0', '!swap'));
  gv.onChat(chat('stranger', '!換'));
  gv.onChat(chat('me', '!換'));
  cup = fake.stages[fake.stages.length - 1].cup;
  assert.strictEqual(cup.swaps, 1, 'one ticket, one swap; strangers and the streamer do nothing');
  assert.strictEqual(cup.goEndsAt, end, 'early: no extra time');
  const ends = [];
  for (let i = 1; i < 8; i++) {
    clock = fake.stages[fake.stages.length - 1].cup.goEndsAt - 1000;   // 1 s left
    gv.onChat(chat('v' + i, '!換'));
    ends.push(fake.stages[fake.stages.length - 1].cup.goEndsAt - end);
  }
  assert.deepStrictEqual(ends, [5, 10, 15, 20, 25, 30, 30].map(s => s * 1000), 'each late swap adds 5 s, up to 30 s');
  clock = end + 15 * 1000;
  gv.onChat(chat('v1', '!換'));   // no swaps left (one ticket)
  assert.strictEqual(fake.stages[fake.stages.length - 1].cup.swaps, 8);
});

test('🏆 rounds one at a time; an earlier winner is 🍀 and skipped; next in line after a forfeit', async () => {
  setup();
  const g = gv.create({ name: '雙獎', method: 'keyword' });
  const first = gv.addPrize(g.id, { name: '小獎', winners: 1, game: 'reel' });
  const cup = gv.addPrize(g.id, { name: '大獎', winners: 3, game: 'tournament', length: 'short' });
  await gv.open(g.id);
  for (let i = 0; i < 5; i++) gv.onChat(chat('v' + i, '!抽獎'));
  await gv._idle(g.id);
  await gv.close(g.id);
  await gv.draw(g.id, first.id);   // its board (everyone who’s in)…
  const { round } = await gv.draw(g.id, first.id);   // …and the spin
  await gv.cupStart(g.id, cup.id);
  fake.instant = true;
  await tick();
  fake.said = [];
  gv.cupNext(g.id, cup.id);   // the places are final: the players' intro first
  assert.strictEqual(fake.stages[fake.stages.length - 1].cup.playing, null);
  assert.strictEqual(fake.stages[fake.stages.length - 1].cup.intro.cards.length, 5);
  await tick();
  assert.strictEqual(get(g.id).cups[cup.id].introducing, false, 'over (at once here)');
  for (let r = 0; r < 3; r++) {
    gv.cupNext(g.id, cup.id);
    const playing = fake.stages[fake.stages.length - 1].cup.playing;
    assert.strictEqual(playing.round, r);
    assert.ok(playing.matches.length, 'the overlay gets the round it acts out');
    assert.throws(() => gv.cupNext(g.id, cup.id), { messageCode: 'giveawayCupBusy' });
    const dash = get(g.id).cups[cup.id].playing;
    assert.ok(dash && !dash.matches, 'the dashboard doesn’t get the results early');
    await tick();
    assert.strictEqual(get(g.id).cups[cup.id].shown, r + 1);
  }
  let v = get(g.id).cups[cup.id];
  assert.strictEqual(v.phase, 'done');
  const early = v.results.filter(x => !x.lucky && !x.tie);
  if (v.tie) {   // a place shared across the prizes: listed, nobody gets it yet
    assert.strictEqual(early.length + v.tie.need, 3);
    assert.ok(v.tie.people.length > v.tie.need);
    assert.deepStrictEqual(v.results.filter(x => x.tie).map(x => x.place), v.tie.people.map(() => v.tie.place));
    await assert.rejects(gv.draw(g.id, cup.id), { messageCode: 'giveawayTieFirst' });
  }
  assert.strictEqual(fake.said.length, early.length ? 1 : 0);
  if (early.length) assert.ok(fake.said[0].startsWith('🏆') && early.every(x => fake.said[0].includes('@' + x.name)));
  await settleTies(g.id, cup.id);
  v = get(g.id).cups[cup.id];
  const won = v.results.filter(x => !x.lucky);
  assert.strictEqual(won.length, 3);
  assert.ok(v.results.every(x => !x.tie) && !v.tie);
  assert.ok(!won.some(x => x.id === round.userId), 'the 小獎 winner can’t take 大獎');
  const lucky = v.results.find(x => x.lucky);
  if (lucky) assert.strictEqual(lucky.id, round.userId);
  const places = v.results.map(x => x.place);
  assert.deepStrictEqual(places, [...places].sort((a, b) => a - b), 'in place order');
  assert.strictEqual(places[0], 1);
  // The second place doesn't answer: the next in line gets it (after a tie breaker, if that place is shared)
  const second = get(g.id).rounds.find(r => r.prize === cup.id && r.userId === won[1].id);
  gv.forfeit(g.id, second.id);
  let next = await gv.draw(g.id, cup.id);
  if (next.round?.lucky) next = await gv.draw(g.id, cup.id);   // the 小獎 winner was next: 🍀, skipped
  if (!next.round) {
    assert.ok(get(g.id).cups[cup.id].tie);
    await settleTies(g.id, cup.id);
  }
  const after = get(g.id).cups[cup.id].results.filter(x => !x.lucky && !x.forfeit);
  assert.strictEqual(after.length, 3);
  assert.ok(!after.some(x => x.id === won[1].id));
  assert.ok(after.some(x => x.place >= won[2].place && !won.some(w => w.id === x.id)), 'from further down');
  assert.throws(() => gv.cupNext(g.id, cup.id), { messageCode: 'giveawayCupDone' });
  assert.throws(() => gv.cupTie(g.id, cup.id), { messageCode: 'giveawayNoTie' });
  await gv.finish(g.id);
});

test('🏆 both semi-final losers are 3rd: with 3 prizes they fight a tie breaker for it', async () => {
  setup();
  const { g, p } = await keywordCup(4, 3);
  await gv.cupStart(g.id, p.id);
  fake.instant = true;
  await tick();
  fake.said = [];   // the giveaway's own lines
  gv.cupNext(g.id, p.id);   // the intro
  await tick();
  for (let r = 0; r < 2; r++) { gv.cupNext(g.id, p.id); await tick(); }
  let v = get(g.id).cups[p.id];
  assert.deepStrictEqual(v.results.map(x => [x.place, !!x.tie]), [[1, false], [2, false], [3, true], [3, true]]);
  assert.deepStrictEqual([v.tie.place, v.tie.need, v.tie.people.length, v.tie.rounds], [3, 1, 2, 0]);
  assert.strictEqual(fake.said.length, 1, 'the first two are posted at once');
  const last = fake.stages[fake.stages.length - 1].cup;
  assert.strictEqual(last.phase, 'done', 'the results stay on until ▶ Tie breaker');
  clock += 1000;
  gv.cupTie(g.id, p.id);
  const st = fake.stages[fake.stages.length - 1].cup;
  assert.deepStrictEqual([st.tieFor.place, st.size, st.people.length, st.phase], [3, 2, 2, 'fight']);
  assert.notStrictEqual(st.id, last.id);
  assert.strictEqual(st.playing.startedAt, clock + 2000, 'its map shows a moment first');
  assert.strictEqual(st.playing.matches.length, 1);
  assert.ok(!JSON.stringify(st).includes('"best"'));
  await tick();
  v = get(g.id).cups[p.id];
  assert.strictEqual(v.tie, null);
  assert.deepStrictEqual(v.results.map(x => x.place), [1, 2, 3]);
  const third = v.results[2];
  assert.strictEqual(third.id, st.playing.matches[0].winner, 'the tie breaker’s winner is 3rd');
  assert.strictEqual(fake.said.length, 2);
  assert.ok(fake.said[1].includes('@' + third.name));
  assert.strictEqual(fake.stages[fake.stages.length - 1].cup.id, last.id, 'back to the results');
});

test('🏆 Go for it! tells chat when it opens and at 10 s left; at least 30 s', async () => {
  setup();
  assert.throws(() => gv.updateSettings({ tournament: { goSeconds: 10 } }));
  assert.throws(() => gv.updateSettings({ tournament: { previous: 'maybe' } }));
  const { g, p } = await keywordCup(4, 1);
  await gv.cupStart(g.id, p.id);
  await tick();   // a line left from the test before
  fake.said = [];
  fake.instant = 'once';   // the 10 s warning comes at once, the end doesn't
  gv.cupGo(g.id, p.id);
  assert.deepStrictEqual(fake.said, ['🏆「大獎」開放換位 60 秒：在聊天室打 !換 或 !swap，隨機換到別的位置！']);
  await tick();
  assert.deepStrictEqual(fake.said.slice(1), ['⏰「大獎」換位剩 10 秒！']);
  assert.strictEqual(get(g.id).cups[p.id].phase, 'go');
  gv.cupDrop(g.id, p.id);
});

test('🏆 a round tells the overlay who won each fight, and nothing more', async () => {
  setup();
  const { g, p } = await keywordCup(8);
  await gv.cupStart(g.id, p.id);
  fake.instant = true;
  gv.cupNext(g.id, p.id);   // the intro
  await tick();
  gv.cupNext(g.id, p.id);
  const playing = fake.stages[fake.stages.length - 1].cup.playing;
  assert.ok(playing.matches.every(m => Object.keys(m).sort().join() === 'a,b,fight,winner'));
  await tick();
  const v = get(g.id).cups[p.id];
  assert.strictEqual(v.people.filter(x => x.out === null).length, 4);
  assert.strictEqual(v.people.filter(x => x.out === 0).length, 4);
});

test('🏆 previous winners can be kept out', async () => {
  setup();
  gv.updateSettings({ tournament: { previous: 'out' } });
  const g = gv.create({ name: '雙獎', method: 'keyword' });
  const first = gv.addPrize(g.id, { name: '小獎', winners: 1, game: 'reel' });
  const cup = gv.addPrize(g.id, { name: '大獎', winners: 1, game: 'tournament', length: 'short' });
  await gv.open(g.id);
  for (let i = 0; i < 5; i++) gv.onChat(chat('v' + i, '!抽獎'));
  await gv._idle(g.id);
  await gv.close(g.id);
  await gv.draw(g.id, first.id);   // its board (everyone who’s in)…
  const { round } = await gv.draw(g.id, first.id);   // …and the spin
  await gv.cupStart(g.id, cup.id);
  const v = get(g.id).cups[cup.id];
  assert.strictEqual(v.people.length, 4);
  assert.ok(!v.people.some(x => x.id === round.userId));
});

test('🏆 the entry roll: on Start, everyone with their tickets; it ends by itself or with Go for it!', async () => {
  setup();
  const { g, p } = await keywordCup(8);
  await gv.cupStart(g.id, p.id);
  let v = get(g.id).cups[p.id];
  assert.deepStrictEqual([v.phase, v.rolling], ['map', true]);
  const roll = fake.stages[fake.stages.length - 1].cup.roll;
  assert.deepStrictEqual([roll.cols, roll.ms], [1, 6000 + 8 * 450], '8 people: one column');
  gv.cupGo(g.id, p.id);   // pressed during the roll: it ends
  v = get(g.id).cups[p.id];
  assert.deepStrictEqual([v.phase, v.rolling], ['go', false]);
  assert.strictEqual(fake.stages[fake.stages.length - 1].cup.roll, undefined);
  gv.cupDrop(g.id, p.id);
  // left alone: it ends by itself
  const again = await keywordCup(4);
  fake.instant = true;
  await gv.cupStart(again.g.id, again.p.id);
  await tick();
  assert.strictEqual(get(again.g.id).cups[again.p.id].rolling, false);
});

test('🏆 the players’ intro: ▶ Next skips it; after a preliminary, who each one beat', async () => {
  setup();
  const { g, p } = await keywordCup(8);
  await gv.cupStart(g.id, p.id);
  gv.cupGo(g.id, p.id);
  gv.cupNext(g.id, p.id);   // ends Go for it!: the intro
  let v = get(g.id).cups[p.id];
  assert.deepStrictEqual([v.phase, v.introducing, v.playing], ['fight', true, null]);
  assert.strictEqual(fake.stages[fake.stages.length - 1].cup.intro.ms, 6000, '8 players, no preliminary: the short one');
  gv.cupNext(g.id, p.id);   // skips it
  v = get(g.id).cups[p.id];
  assert.strictEqual(v.introducing, false);
  assert.strictEqual(v.playing.round, 0);
  gv.cupDrop(g.id, p.id);

  setup();
  fake.instant = true;
  await gv.test({ game: 'tournament', people: 40, length: 'short' });
  gv.cupNext('test', 'test');   // ends Go for it!: the preliminary on stream
  gv.cupNext('test', 'test');   // skips it: the intro
  const cards = fake.stages[fake.stages.length - 1].cup.intro.cards;
  assert.strictEqual(cards.reduce((n, c) => n + c.beat.length, 0), 8, '40 → 32: 8 beaten');
  assert.ok(cards.every(c => c.beat.every(b => b.name && b.tickets >= 1)));
});

test('🏆 a restart carries on, and Start over deals again', async () => {
  setup();
  const { g, p } = await keywordCup(4, 1);
  await gv.cupStart(g.id, p.id);
  gv.cupGo(g.id, p.id);
  await assert.rejects(gv.finish(g.id), { messageCode: 'giveawayCupOn' });
  clock = get(g.id).cups[p.id].goEndsAt + 1;
  fake.instant = true;
  gv.init({});   // as after a restart: Go for it! ends (its time is up, here at once)
  await tick();
  assert.strictEqual(get(g.id).cups[p.id].phase, 'fight');
  gv.cupDrop(g.id, p.id);
  assert.deepStrictEqual(get(g.id).cups, {});
  await gv.cupStart(g.id, p.id);
  assert.strictEqual(get(g.id).cups[p.id].phase, 'map');
});

test('🏆 ▶ Test: a made-up tournament, nothing saved or posted; over 32, the preliminary plays on stream', async () => {
  setup();
  await gv.test({ game: 'tournament', people: 40, length: 'short' });
  let t = gv.status().test;
  assert.deepStrictEqual([t.size, t.slots.length, t.prelim], [64, 64, { from: 40, to: 32 }], 'Go for it! on the whole field');
  assert.strictEqual(t.people.length, 40);
  assert.strictEqual(t.people.filter(x => x.lucky).length <= 2, true);
  assert.ok(t.people.every(x => x.out === null), 'nothing fought yet');
  gv.cupNext('test', 'test');   // the places are final: the preliminary
  let st = fake.stages[fake.stages.length - 1].cup;
  assert.deepStrictEqual([st.phase, st.prelimOn, st.introducing, st.size], ['fight', true, false, 32]);
  const P = st.prelimShow;
  assert.deepStrictEqual([P.size, P.slots.length, P.people.length, P.rounds.length], [64, 64, 40, 1]);
  const fights = P.rounds[0].filter(m => m.fight);
  assert.strictEqual(fights.length, 8, '40 → 32: 8 fights');
  assert.deepStrictEqual(fights.map(m => m.at), [1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500], '8 at a time: one batch');
  assert.strictEqual(P.ms, 1500 + 3000 + 1500);
  assert.ok(P.people.every(x => x.tickets >= 1), 'each one’s tickets: the overlay shows the chances');
  assert.strictEqual(gv.status().test.prelimShow, undefined, 'the dashboard doesn’t need it');
  assert.strictEqual(gv.status().test.prelimOn, true);
  gv.cupNext('test', 'test');   // ▶ skips the preliminary: the intro
  st = fake.stages[fake.stages.length - 1].cup;
  assert.deepStrictEqual([st.prelimOn, st.introducing], [false, true]);
  assert.strictEqual(st.intro.ms, 25000);
  assert.strictEqual(st.intro.cards.length, 32);
  assert.strictEqual(st.intro.cards.reduce((n, c) => n + c.beat.length, 0), 8);
  fake.instant = true;
  gv.cupNext('test', 'test');   // skips the intro: the first round
  await tick();
  for (let r = 0; r < 5; r++) { if (gv.status().test.phase !== 'done') gv.cupNext('test', 'test'); await tick(); }
  t = gv.status().test;
  assert.strictEqual(t.phase, 'done');
  await settleTies('test', 'test');
  t = gv.status().test;
  assert.strictEqual(t.results.filter(x => !x.lucky).length, 3);
  assert.deepStrictEqual(fake.said, []);
  assert.deepStrictEqual(gv.status().giveaways, []);
});

test('🏆 the preliminary’s timing: 8 fights a batch, a pause between its rounds; it ends by itself', async () => {
  setup();
  await gv.test({ game: 'tournament', people: 100, length: 'short' });
  assert.strictEqual(gv.status().test.size, 128);
  gv.cupNext('test', 'test');
  const P = fake.stages[fake.stages.length - 1].cup.prelimShow;
  const r0 = P.rounds[0].filter(m => m.fight), r1 = P.rounds[1].filter(m => m.fight);
  assert.deepStrictEqual([r0.length, r1.length], [36, 32]);
  const batches = (r) => [...new Set(r.map(m => m.at))];
  assert.deepStrictEqual(batches(r0), [1500, 4500, 7500, 10500, 13500]);
  assert.deepStrictEqual(batches(r1), [18500, 21500, 24500, 27500], 'after a 2 s pause');
  assert.strictEqual(P.ms, 27500 + 3000 + 1500);
  fake.instant = true;
  gv.cupNext('test', 'test');   // (ends it at once here; on its own it ends after P.ms)
  await tick();
  assert.strictEqual(gv.status().test.prelimOn, false);
});

test('🧪 🏆 a dry run of a tournament plays in the preview only: no cup, no winners, nothing posted', async () => {
  setup();
  const { g, p } = await keywordCup(6, 2);
  gv.setStage(null, 'none');   // the panel's running total would still come in
  await new Promise(r => setTimeout(r, 600));
  const before = JSON.stringify(get(g.id));
  const stages = fake.stages.length;
  const said = fake.said.length;
  const dry = () => fake.preview.filter(m => m.type === 'giveaway-dry').at(-1).dry;
  await gv.dryStart(g.id, p.id);
  assert.strictEqual(fake.preview.filter(m => m.type === 'giveaway-stage').at(-1).stage.show, 'cup');
  assert.strictEqual(dry().cup.phase, 'map');
  assert.throws(() => gv.cupGo(g.id, p.id), { messageCode: 'giveawayCupNotStarted' }, 'the real prize has no tournament');
  fake.instant = true;
  for (let i = 0; i < 20 && dry().cup.phase !== 'done'; i++) {
    if (!dry().cup.playing) await gv.dryStep({ act: 'next' });
    await tick();
  }
  assert.strictEqual(dry().cup.phase, 'done');
  assert.deepStrictEqual(dry().drawn.map(r => r.place), [1, 2]);
  assert.strictEqual(JSON.stringify(get(g.id)), before, 'the giveaway is as it was');
  assert.strictEqual(fake.stages.length, stages, 'nothing on the stream’s overlay');
  assert.strictEqual(fake.said.length, said, 'nothing posted');
  gv.dryStop();
});

test('🏆 🎵 a tournament prize’s YouTube BGM goes with its stage: the map, the fights, its winner’s card; a dry run too', async () => {
  setup();
  const { g, p } = await keywordCup(4, 1);
  assert.throws(() => gv.updatePrize(g.id, p.id, { bgm: 'https://example.com/song.mp3' }), { messageCode: 'giveawayBgmBad' });
  assert.throws(() => gv.updatePrize(g.id, p.id, { bgmVolume: 101 }));
  gv.updatePrize(g.id, p.id, { bgm: 'https://youtu.be/dQw4w9WgXcQ?si=abc' });
  await gv.cupStart(g.id, p.id);
  assert.deepStrictEqual(fake.stages.at(-1).cup.bgm, { id: 'dQw4w9WgXcQ', volume: 30 });
  gv.updatePrize(g.id, p.id, { bgm: 'www.youtube.com/watch?v=abcdefghijk&t=10', bgmVolume: 55 });   // on stream: sent at once
  assert.deepStrictEqual(fake.stages.at(-1).cup.bgm, { id: 'abcdefghijk', volume: 55 });
  await gv.dryStart(g.id, p.id);
  assert.deepStrictEqual(fake.preview.filter(m => m.type === 'giveaway-stage').at(-1).stage.cup.bgm, { id: 'abcdefghijk', volume: 55 });
  gv.dryStop();
  gv.updatePrize(g.id, p.id, { bgm: '' });
  assert.strictEqual(fake.stages.at(-1).cup.bgm, null, 'no link: no music');
});

test('🏆 🔊 every fight sound can be built in, none or a file in alert-media — one set for every giveaway', async () => {
  setup();
  gv.init({ soundFiles: () => ['punch.mp3'] });
  const s = gv.status();
  assert.deepStrictEqual(s.cupSounds, ['hit', 'crit', 'clash', 'ko', 'whoosh', 'slash', 'crack', 'shatter', 'ding', 'dust', 'thud']);
  assert.ok(s.cupSounds.every(k => s.settings.overlay.sounds[k] === '@built-in'), 'built in until changed');
  gv.updateSettings({ overlay: { sounds: { clash: 'punch.mp3', whoosh: '' } } });
  assert.deepStrictEqual([gv.stageView().settings.sounds.clash, gv.stageView().settings.sounds.whoosh], ['punch.mp3', '']);
  assert.throws(() => gv.updateSettings({ overlay: { sounds: { ko: 'nope.mp3' } } }));
});

// The overlay's fight scripts (overlay/giveaway-games/tournament.js scriptOf, cut out of the page's code)
test('🏆 the first blow is no tell: the winner strikes first about half the time, for every kind of fight', () => {
  const src = fs.readFileSync(path.join(__dirname, '../overlay/giveaway-games/tournament.js'), 'utf8');
  const cut = (a, b) => { const i = src.indexOf(a); return src.slice(i, src.indexOf(b, i)); };
  const { scriptOf } = new Function(cut('  function rng(str)', '  // { type, ko') + cut('  function scriptOf(', '  function setHp(') + '; return { scriptOf };')();
  for (const [hint, final] of [['close', false], ['upset', false], ['far', false], [null, false], ['close', true]]) {
    let winner = 0, n = 0;
    for (let i = 0; i < 4000; i++) {
      const S = scriptOf(`a${i}|b|${hint}${final}`, 7000, final, hint);
      if (S.type === 'oneShot') continue;   // one strike, the winner's: it shows the result anyway
      const first = S.moves.find(m => m.kind !== 'pause');
      if (!first || first.kind === 'clash') continue;
      n++;
      if (first.by === 'W') winner++;
      if (S.type === 'seesaw' && S.moves.length > 1 || S.type === 'comeback') {
        assert.ok(S.moves.some(m => m.by === 'L' && ['tackle', 'crit', 'combo'].includes(m.kind)), `${S.type}: the loser lands one`);
      }
    }
    const share = winner / n;
    assert.ok(share > .44 && share < .56, `${hint}${final ? ' final' : ''}: the winner first ${Math.round(share * 100)}%`);
  }
});

// N04: canceled while 🏆 Start loads the pictures: it stays canceled, no cup on stream
test('🏆 canceled while Start loads the pictures: stays canceled, nothing on stream', async () => {
  setup();
  const g = gv.create({ name: '盃', method: 'tickets' });
  const tk = gv.addTicket(g.id, { name: '券', limit: 1 });
  const p = gv.addPrize(g.id, { name: '獎', pool: [tk.id], winners: 1, game: 'tournament', length: 'short' });
  await gv.open(g.id);
  const rw = get(g.id).tickets[0].rewardId;
  for (const [n, u] of [[1, 'amy'], [2, 'ben']]) gv.onRedemption({ id: 'red' + n, reward: { id: rw }, user_id: u, user_login: u, user_name: u.toUpperCase(), redeemed_at: new Date().toISOString() });
  await gv._idle(g.id);
  await gv.close(g.id);
  let go; fake.avatarWait = new Promise(r => { go = r; });
  const starting = gv.cupStart(g.id, p.id);
  await new Promise(r => setImmediate(r));
  await gv.cancel(g.id);
  const before = fake.stages.length;
  go(); fake.avatarWait = null;
  await assert.rejects(starting, { messageCode: 'giveawayOver' });
  assert.strictEqual(get(g.id).state, 'canceled');
  assert.ok(!fake.stages.slice(before).some(s => s && s.show === 'cup'));
});
