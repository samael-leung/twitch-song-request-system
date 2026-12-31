const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giveaway-'));
process.env.GIVEAWAYS_FILE = path.join(dir, 'giveaways.json');
const gv = require('../server/giveaway');

// Twitch and chat, faked: nothing is created, paused, refunded or posted for real
let fake;
function setup({ live = true, groups = {} } = {}) {
  gv._reset();
  fake = {
    stages: [], preview: [], live, groups, rewards: [], paused: {}, settled: [], said: [], waiting: {}, failCheck: false, nextReward: 1,
  };
  gv.init({
    groupsOf: async (userId, needed) => {
      if (fake.groupsWait) await fake.groupsWait;
      if (fake.failCheck) throw Object.assign(new Error('Twitch is down'), { messageCode: 'giveawayCheckFailed' });
      return new Set((fake.groups[userId] || []).filter(x => needed.has(x)));
    },
    settle: async (rewardId, id, action) => {
      if (fake.settleWait) await fake.settleWait;
      if (fake.settleError) throw Object.assign(new Error(fake.settleError), { messageCode: fake.settleError });
      if (fake.failSettle > 0) { fake.failSettle--; throw new Error('Twitch 503'); }
      fake.settled.push([id, action]);
    },
    createReward: async ({ title, cost, paused, prompt, textRequired }) => { const id = 'rw' + fake.nextReward++; fake.rewards.push({ id, title, cost, prompt, textRequired }); fake.paused[id] = paused; return { id, title }; },
    setPaused: async (id, paused) => { fake.paused[id] = paused; },
    deleteReward: async (id) => { fake.rewards = fake.rewards.filter(r => r.id !== id); },
    unfulfilled: async (id) => { if (fake.waitingWait) await fake.waitingWait; if (fake.failWaiting) throw new Error('Twitch 503'); return fake.waiting[id] || []; },
    avatars: async () => { if (fake.avatarWait) await fake.avatarWait; return {}; },
    say: async (text) => { fake.said.push(text); },
    live: () => fake.live,
    language: () => 'zh-TW',
    broadcasterId: () => 'me',
    toDashboards: () => {},
    toOverlays: (m) => fake.stages.push(m.stage),
    toPreview: (m) => fake.preview.push(m),
    revealDelay: () => 0,   // the winner's line: at once here (on stream, after the game)
  });
}
test.after(() => { gv._reset(); fs.rmSync(dir, { recursive: true, force: true }); });

const redeem = (rewardId, n, user, at = Date.now(), text) => ({
  id: 'red' + n, reward: { id: rewardId }, user_id: user, user_login: user, user_name: user.toUpperCase(), redeemed_at: new Date(at).toISOString(),
  ...(text ? { user_input: text } : {}),
});
// A prize's first draw: everyone who's in goes up first, Draw again spins
async function spin(gid, pid, rand) {
  const b = await gv.draw(gid, pid);
  assert.strictEqual(b.round, null);
  assert.strictEqual(fake.stages.at(-1).show, 'board');
  return gv.draw(gid, pid, rand);
}
const chat = (user, text, badges = []) => ({ chatter_user_id: user, chatter_user_login: user, chatter_user_name: user.toUpperCase(), message: { text }, badges });
const settle = async (g) => { await gv._idle(g.id); await new Promise(r => setImmediate(r)); };
const get = (id) => gv.status().giveaways.find(x => x.id === id);

// The example: 「全體」 for everyone, 「T3／VIP」 for Tier 3 subs and VIPs; prize A from both, B from T3／VIP only
async function ticketGiveaway() {
  const g = gv.create({ name: '生日活動', method: 'tickets' });
  const all = gv.addTicket(g.id, { name: '全體', cost: 100, groups: ['follower', 't1', 't2', 't3', 'vip'], limit: 3 });
  const top = gv.addTicket(g.id, { name: 'T3／VIP', cost: 500, groups: ['t3', 'vip'], limit: 1 });
  const a = gv.addPrize(g.id, { name: 'A', pool: [all.id, top.id], winners: 2 });
  const b = gv.addPrize(g.id, { name: 'B', pool: [top.id], winners: 1, game: 'wheel' });
  await gv.open(g.id);
  const v = get(g.id);
  return { g: v, all: v.tickets[0], top: v.tickets[1], a, b };
}

test('opening makes each ticket a reward, buyable only while live and open', async () => {
  setup({ live: false });
  const { g, all, top } = await ticketGiveaway();
  assert.deepStrictEqual(fake.rewards.map(r => [r.title, r.cost]), [['全體', 100], ['T3／VIP', 500]]);
  assert.strictEqual(fake.paused[all.rewardId], true, 'offline: paused');
  fake.live = true;
  await gv.setLive();
  assert.deepStrictEqual([fake.paused[all.rewardId], fake.paused[top.rewardId]], [false, false]);
  await gv.close(g.id);
  assert.strictEqual(fake.paused[all.rewardId], true, 'closed: paused, even live');
  assert.ok(gv.isTicketReward(all.rewardId) && !gv.isTicketReward('other'));
  assert.throws(() => gv.updatePrize(g.id, g.prizes[0].id, { pool: [] }), { messageCode: 'giveawayLocked' });
});

test('a ticket is checked when it comes in: groups, the limit per viewer, the close', async () => {
  setup({ groups: { amy: ['follower'], ben: ['t3'], cat: [] } });
  const { g, all, top } = await ticketGiveaway();
  for (let i = 1; i <= 4; i++) gv.onRedemption(redeem(all.rewardId, i, 'amy'));   // the 4th is over the limit of 3
  gv.onRedemption(redeem(top.rewardId, 5, 'amy'));   // a follower, not T3 / VIP
  gv.onRedemption(redeem(top.rewardId, 6, 'ben'));
  gv.onRedemption(redeem(all.rewardId, 7, 'cat'));   // in no group
  gv.onRedemption(redeem(all.rewardId, 8, 'me'));    // the broadcaster
  await settle(g);
  const v = get(g.id);
  assert.deepStrictEqual(v.entries.map(e => [e.name, e.ticket]), [['AMY', all.id], ['AMY', all.id], ['AMY', all.id], ['BEN', top.id]]);
  assert.deepStrictEqual(fake.settled, [['red4', 'refund'], ['red5', 'refund'], ['red7', 'refund'], ['red8', 'refund']]);
  assert.match(fake.said[0], /@AMY 「全體」每人最多 3 張/);
  assert.match(fake.said[1], /「T3／VIP」是給T3 訂閱者／VIP的抽獎券/);
  assert.strictEqual(gv.onRedemption(redeem('not-a-ticket', 9, 'amy')), false, 'other rewards are left to their own use');
  gv.onRedemption(redeem(all.rewardId, 1, 'amy'));   // the same redemption again (replayed after a drop): once
  await settle(g);
  assert.strictEqual(get(g.id).entries.length, 4);
  await gv.close(g.id);
  gv.onRedemption(redeem(all.rewardId, 10, 'ben', Date.now() + 1000));   // bought after the close
  await settle(g);
  assert.deepStrictEqual(fake.settled.at(-1), ['red10', 'refund'], 'after the close');
});

test('Twitch can\'t check: the ticket waits and is checked on the next catch-up, with ones bought while the app was closed', async () => {
  setup({ groups: { amy: ['follower'], ben: ['vip'] } });
  const { g, all, top } = await ticketGiveaway();
  fake.failCheck = true;
  gv.onRedemption(redeem(all.rewardId, 1, 'amy'));
  await settle(g);
  assert.deepStrictEqual([get(g.id).entries.length, get(g.id).unchecked.length, fake.settled.length], [0, 1, 0], 'not refunded for that');
  fake.failCheck = false;
  fake.waiting[all.rewardId] = [redeem(all.rewardId, 1, 'amy')];
  fake.waiting[top.rewardId] = [redeem(top.rewardId, 2, 'ben')];   // came in while the app was closed
  await gv.catchUp();
  assert.deepStrictEqual(get(g.id).entries.map(e => e.name).sort(), ['AMY', 'BEN']);
  assert.strictEqual(get(g.id).unchecked.length, 0);
});

test('a ticket refunded on Twitch by hand leaves the giveaway; the dashboard\'s ✕ refunds one', async () => {
  setup({ groups: { amy: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  gv.onRedemption(redeem(all.rewardId, 1, 'amy'));
  gv.onRedemption(redeem(all.rewardId, 2, 'amy'));
  await settle(g);
  gv.onRedemptionUpdate({ id: 'red1', reward: { id: all.rewardId }, status: 'canceled' });
  assert.deepStrictEqual(get(g.id).entries.map(e => e.redemptionId), ['red2']);
  await gv.removeEntry(g.id, get(g.id).entries[0].id);
  assert.deepStrictEqual([get(g.id).entries.length, fake.settled.at(-1)], [0, ['red2', 'refund']]);
});

test('the draw: weighted by tickets, a winner\'s line in chat, 🍀 LUCKY for someone who already won, full prizes', async () => {
  setup({ groups: { amy: ['follower'], ben: ['t3'], cat: ['follower'] } });
  const { g, all, top, a, b } = await ticketGiveaway();
  for (let i = 1; i <= 3; i++) gv.onRedemption(redeem(all.rewardId, i, 'amy'));
  gv.onRedemption(redeem(top.rewardId, 4, 'ben'));
  gv.onRedemption(redeem(all.rewardId, 5, 'cat'));
  await settle(g);
  await assert.rejects(gv.draw(g.id, a.id), { messageCode: 'giveawayNotClosed' });
  await gv.close(g.id);
  const pool = gv.poolOf(get(g.id), get(g.id).prizes[0]);
  assert.deepStrictEqual(pool.map(p => [p.name, p.tickets]), [['AMY', 3], ['BEN', 1], ['CAT', 1]], 'A: both ticket types, tickets as weight');
  assert.deepStrictEqual(gv.poolOf(get(g.id), get(g.id).prizes[1]).map(p => p.name), ['BEN'], 'B: T3／VIP only');
  // amy holds tickets 0-2 of 5, ben 3, cat 4
  const at = (n) => () => n;
  const first = await spin(g.id, b.id, at(0));
  assert.deepStrictEqual([first.round.name, first.round.lucky], ['BEN', false]);
  await new Promise(r => setTimeout(r, 5));
  assert.match(fake.said.at(-1), /🎉 恭喜 @BEN 抽中「B」！/);
  await assert.rejects(gv.draw(g.id, b.id, at(0)), { messageCode: 'giveawayPrizeFull' });
  const lucky = await spin(g.id, a.id, at(3));   // ben again: already won B
  assert.deepStrictEqual([lucky.round.lucky, lucky.round.luckyWith], [true, b.id]);
  const saidBefore = fake.said.length;
  assert.strictEqual(get(g.id).prizes[0].won, 0, 'LUCKY: not given the prize; nothing posted');
  assert.strictEqual(fake.said.length, saidBefore);
  const second = await gv.draw(g.id, a.id, at(2));   // the streamer pressed Redraw
  assert.strictEqual(second.round.name, 'AMY');
  // amy doesn't answer: forfeited, out of A's pool
  gv.forfeit(g.id, second.round.id);
  assert.deepStrictEqual(gv.poolOf(get(g.id), get(g.id).prizes[0]).map(p => p.name), ['BEN', 'CAT']);
  await gv.draw(g.id, a.id, at(1));
  assert.deepStrictEqual(get(g.id).prizes.map(p => p.won), [1, 1]);
  await gv.finish(g.id);
  assert.deepStrictEqual(fake.settled.map(([id, act]) => act), ['done', 'done', 'done', 'done', 'done'], 'every ticket: done');
  const ids = gv.status().ticketRewards.sort();
  assert.deepStrictEqual(ids, [all.rewardId, top.rewardId].sort(), 'the 💬 chat gets them, not to announce');
  await gv.deleteRewards(g.id);
  assert.deepStrictEqual(fake.rewards, []);
  assert.deepStrictEqual(gv.ticketRewardIds().sort(), ids, 'deleted: their buys in the chat log are still not to announce');
});

test('weighted pick: a viewer with 3 tickets of 4 wins about 3 times in 4', () => {
  const pool = [{ userId: 'a', tickets: 3 }, { userId: 'b', tickets: 1 }];
  const wins = { a: 0, b: 0 };
  for (let i = 0; i < 4000; i++) wins[gv.pick(pool).userId]++;
  assert.ok(wins.a > 2800 && wins.a < 3200, `a won ${wins.a} of 4000`);
});

test('cancel refunds every ticket', async () => {
  setup({ groups: { amy: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  gv.onRedemption(redeem(all.rewardId, 1, 'amy'));
  gv.onRedemption(redeem(all.rewardId, 2, 'amy'));
  await settle(g);
  await gv.cancel(g.id);
  assert.deepStrictEqual(fake.settled, [['red1', 'refund'], ['red2', 'refund']]);
  assert.strictEqual(get(g.id).state, 'canceled');
  assert.strictEqual(fake.paused[all.rewardId], true);
});

test('a keyword giveaway: once per viewer, groups from badges (and Twitch for following), not the broadcaster', async () => {
  setup({ groups: { fol: ['follower'] } });
  const g = gv.create({ name: '快抽', method: 'keyword' });
  gv.update(g.id, { keyword: { text: '+1', groups: ['follower', 't2', 'vip'] } });
  const p = gv.addPrize(g.id, { name: '貼圖', pool: ['t2', 'vip'] });
  await gv.open(g.id);
  gv.onChat(chat('sub2', '+1', [{ set_id: 'subscriber', id: '2012' }]));
  gv.onChat(chat('sub2', '+1', [{ set_id: 'subscriber', id: '2012' }]));   // again: once
  gv.onChat(chat('vip', '+1 hi', [{ set_id: 'vip', id: '1' }]));
  gv.onChat(chat('fol', '+1'));                                           // following: asked of Twitch
  gv.onChat(chat('nobody', '+1'));
  gv.onChat(chat('sub1', '+1', [{ set_id: 'subscriber', id: '12' }]));    // Tier 1: not accepted
  gv.onChat(chat('me', '+1'));
  gv.onChat(chat('vip', 'hello +1'));                                     // not at the start
  await settle(g);
  const v = get(g.id);
  assert.deepStrictEqual(v.entries.map(e => [e.name, e.groups]), [['SUB2', ['t2']], ['VIP', ['vip']], ['FOL', ['follower']]]);
  assert.ok(gv.reserved().includes('+1 '), 'the bot can\'t take the keyword while it\'s open');
  await gv.close(g.id);
  assert.deepStrictEqual(gv.poolOf(get(g.id), get(g.id).prizes[0]).map(x => x.name), ['SUB2', 'VIP'], 'the prize: T2 and VIP only');
  assert.ok(p.id);
});

test('!我的抽獎券 lists a viewer\'s tickets in the open giveaways', async () => {
  setup({ groups: { amy: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  gv.onRedemption(redeem(all.rewardId, 1, 'amy'));
  gv.onRedemption(redeem(all.rewardId, 2, 'amy'));
  await settle(g);
  gv.onChat(chat('amy', '!我的抽獎券'));
  gv.onChat(chat('amy', '!我的抽獎券'));   // within 30 s: once
  gv.onChat(chat('zed', '!我的抽獎券'));
  await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(fake.said, ['@AMY 你有 2 張「全體」', '@ZED 你還沒有抽獎券']);
});

test('closing at its time, and the file is kept', async () => {
  setup({ groups: { amy: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  gv.onRedemption(redeem(all.rewardId, 1, 'amy'));
  await settle(g);
  gv.update(g.id, { closeAt: Date.now() - 1000 });
  await gv.autoClose();
  assert.strictEqual(get(g.id).state, 'closed');
  const saved = JSON.parse(fs.readFileSync(process.env.GIVEAWAYS_FILE, 'utf8'));
  assert.deepStrictEqual([saved.giveaways[0].state, saved.giveaways[0].entries.length], ['closed', 1]);
});

test('on stream: the panel when it opens, each draw as its prize\'s game, the winners; Hide', async () => {
  setup({ groups: { amy: ['follower'], ben: ['t3'] } });
  const { g, all, top, a, b } = await ticketGiveaway();
  let s = fake.stages.at(-1);
  assert.deepStrictEqual([s.show, s.panel.name, s.panel.tickets.map(t => t.name)], ['panel', '生日活動', ['全體', 'T3／VIP']], 'opening shows its panel');
  gv.onRedemption(redeem(all.rewardId, 1, 'amy'));
  gv.onRedemption(redeem(top.rewardId, 2, 'ben'));
  await settle(g);
  await new Promise(r => setTimeout(r, 600));
  assert.deepStrictEqual([fake.stages.at(-1).panel.entries, fake.stages.at(-1).panel.people], [2, 2], 'the running total');
  await gv.close(g.id);
  await gv.draw(g.id, b.id, () => 0);
  s = fake.stages.at(-1);
  assert.deepStrictEqual([s.show, s.board.prize, s.board.people, s.board.tickets], ['board', 'B', [{ name: 'BEN', tickets: 1, avatar: '' }], 1], 'first, everyone who’s in');
  assert.strictEqual(get(g.id).rounds.length, 0, 'nobody drawn yet');
  assert.deepStrictEqual([gv.status().stage.show, gv.status().stage.prize], ['board', b.id]);
  await gv.draw(g.id, b.id, () => 0);   // ▶ Spin
  s = fake.stages.at(-1);
  assert.strictEqual(s.show, 'round');
  assert.deepStrictEqual([s.round.game, s.round.ms, s.round.prize, s.round.name, s.round.lucky], ['wheel', 7000, 'B', 'BEN', false]);
  assert.deepStrictEqual(s.round.entries.map(e => [e.name, e.tickets]), [['BEN', 1]]);
  await spin(g.id, a.id, () => 1);   // ben again, in A's pool: 🍀
  s = fake.stages.at(-1);
  assert.deepStrictEqual([s.round.lucky, s.round.had, s.round.game], [true, 'B', 'reel']);
  gv.setStage(g.id, 'summary');
  s = fake.stages.at(-1);
  assert.deepStrictEqual(s.summary.prizes.map(p => [p.name, p.winners.map(w => w.name)]), [['A', []], ['B', ['BEN']]]);
  assert.deepStrictEqual(s.summary.lucky, [{ name: 'BEN', n: 1 }]);
  gv.setStage(null, 'none');
  assert.strictEqual(fake.stages.at(-1).show, 'none');
  assert.throws(() => gv.test({ spin: true }), { messageCode: 'giveawayNoBoard' });
  gv.test({ game: 'reel', length: 'short' });
  s = fake.stages.at(-1);
  assert.deepStrictEqual([s.show, s.board.people.length], ['board', 30]);
  gv.test({ spin: true });
  s = fake.stages.at(-1);
  assert.deepStrictEqual([s.round.test, s.round.ms, s.round.entries.length, s.round.game], [true, 4000, 30, 'reel']);
  assert.ok(s.round.entries.some(e => e.id === s.round.winner), 'the winner is one of the names');
  gv.test({ game: 'reel', lucky: true });
  assert.strictEqual(fake.stages.at(-1).round.lucky, true, '🍀 test: straight to the spin');
});

test('everyone who’s in: by name, before the first spin only; Redraw and the next winner spin at once', async () => {
  setup({ groups: { amy: ['follower'], ben: ['follower'], cat: ['follower'] } });
  const g = gv.create({ name: '新歌', method: 'tickets' });
  const tk = gv.addTicket(g.id, { name: '點新歌', limit: 3 });
  const p = gv.addPrize(g.id, { name: '練新歌', pool: [tk.id], winners: 2, game: 'wheel' });
  await gv.open(g.id);
  const rw = get(g.id).tickets[0].rewardId;
  gv.onRedemption(redeem(rw, 1, 'cat'));
  gv.onRedemption(redeem(rw, 2, 'amy'));
  gv.onRedemption(redeem(rw, 3, 'amy'));
  gv.onRedemption(redeem(rw, 4, 'ben'));
  await settle(g);
  await gv.close(g.id);
  await gv.draw(g.id, p.id);
  const s = fake.stages.at(-1);
  assert.deepStrictEqual(s.board.people.map(x => [x.name, x.tickets]), [['AMY', 2], ['BEN', 1], ['CAT', 1]], 'by name, with their tickets');
  assert.deepStrictEqual([s.board.tickets, s.board.game, s.board.giveaway], [4, 'wheel', '新歌']);
  await gv.draw(g.id, p.id, () => 0);   // ▶ Spin: amy (tickets 0-1)
  assert.strictEqual(fake.stages.at(-1).show, 'round');
  await gv.draw(g.id, p.id, () => 2);   // the second winner, ben: at once
  assert.strictEqual(fake.stages.at(-1).show, 'round');
  assert.strictEqual(get(g.id).rounds.length, 2);
  // hidden, then a draw for another prize's board doesn't count for this one
  gv.setStage(null, 'none');
  await assert.rejects(gv.draw(g.id, p.id), { messageCode: 'giveawayPrizeFull' });
});

test('a ticket with text: Twitch asks for it, it’s kept, and the drawn ticket’s text goes with its winner', async () => {
  setup({ groups: { amy: ['follower'], ben: ['follower'] } });
  const g = gv.create({ name: '新歌', method: 'tickets' });
  const tk = gv.addTicket(g.id, { name: '點新歌', limit: 3, askText: true, prompt: '輸入歌名和歌手' });
  const plain = gv.addTicket(g.id, { name: '一般' });
  assert.throws(() => gv.updateTicket(g.id, tk.id, { prompt: 'x'.repeat(201) }), { messageCode: 'giveawayPromptLong' });
  const p = gv.addPrize(g.id, { name: '練新歌', pool: [tk.id, plain.id], winners: 1 });
  await gv.open(g.id);
  assert.deepStrictEqual(fake.rewards.map(r => [r.prompt, r.textRequired]), [['輸入歌名和歌手', true], ['「新歌」抽獎的抽獎券', false]]);
  assert.throws(() => gv.updateTicket(g.id, tk.id, { askText: false }), { messageCode: 'giveawayLocked' });
  const [rw] = get(g.id).tickets.map(x => x.rewardId);
  gv.onRedemption(redeem(rw, 1, 'amy', Date.now(), '  晴天 - 周杰倫\n'));
  gv.onRedemption(redeem(rw, 2, 'amy', Date.now(), '告白氣球 - 周杰倫'));
  gv.onRedemption(redeem(rw, 3, 'ben', Date.now(), '小幸運 - 田馥甄'));
  await settle(g);
  assert.deepStrictEqual(get(g.id).entries.map(e => e.text), ['晴天 - 周杰倫', '告白氣球 - 周杰倫', '小幸運 - 田馥甄']);
  await gv.close(g.id);
  fake.said = [];
  const { round } = await spin(g.id, p.id, () => 0);   // amy
  assert.strictEqual(round.name, 'AMY');
  assert.ok(['晴天 - 周杰倫', '告白氣球 - 周杰倫'].includes(round.text), 'one of amy’s own');
  assert.strictEqual(get(g.id).entries.find(e => e.id === round.entry).text, round.text, 'the drawn ticket');
  assert.strictEqual(fake.stages.at(-1).round.text, round.text, 'on the card');
  await new Promise(r => setTimeout(r, 5));
  assert.strictEqual(fake.said.at(-1), `🎉 恭喜 @AMY 抽中「練新歌」！（${round.text}）`);
  // the giveaway's own line, with {text}
  gv.forfeit(g.id, round.id);
  gv.update(g.id, { texts: { winner: '{name} 要學「{text}」' } });
  await gv.draw(g.id, p.id, () => 0);   // ben: after a forfeit, at once
  await new Promise(r => setTimeout(r, 5));
  assert.strictEqual(fake.said.at(-1), '@BEN 要學「小幸運 - 田馥甄」');
});

test('👕 a VTube Studio cloth wheel plays on the overlay only while it shows no giveaway; null takes it down', async () => {
  setup();
  const entries = [{ id: 'hk-a', name: '冬裝' }, { id: 'hk-b', name: '睡衣' }];
  assert.strictEqual(gv.showWheel({ title: '換衣服', subtitle: 'Kuma', entries, winner: 'hk-b', ms: 6000 }), true);
  const s = fake.stages.at(-1);
  assert.deepStrictEqual([s.show, s.round.cloth, s.round.game, s.round.name, s.round.entries.length], ['round', true, 'wheel', '睡衣', 2]);
  assert.strictEqual(gv.showWheel({ title: 'x', entries, winner: 'hk-a', ms: 6000 }), false, 'one at a time');
  gv.showWheel(null);
  assert.strictEqual(fake.stages.at(-1).show, 'none');
  const g = gv.create({ name: '抽獎', method: 'keyword', keyword: '!抽' });
  gv.setStage(g.id, 'panel');
  assert.strictEqual(gv.showWheel({ title: 'x', entries, winner: 'hk-a', ms: 6000 }), false, 'a giveaway on stream');
  gv.showWheel(null);
  assert.strictEqual(fake.stages.at(-1).show, 'panel', 'null leaves a giveaway alone');
});


test('mods: a group of their own; while open a ticket can gain groups, and lose one nobody in it has bought', async () => {
  setup({ groups: { mia: ['mod'], ben: ['t3'], amy: ['follower'] } });
  const { g, all, top } = await ticketGiveaway();
  gv.onRedemption(redeem(top.rewardId, 1, 'mia'));   // T3／VIP: not for mods yet
  await settle(g);
  assert.deepStrictEqual(fake.settled.at(-1), ['red1', 'refund']);
  assert.deepStrictEqual(gv.updateTicket(g.id, top.id, { groups: ['t3', 'vip', 'mod'] }).groups, ['t3', 'vip', 'mod'], 'added while open');
  gv.onRedemption(redeem(top.rewardId, 2, 'mia'));
  gv.onRedemption(redeem(top.rewardId, 3, 'ben'));
  await settle(g);
  assert.deepStrictEqual(get(g.id).entries.map(e => [e.name, e.groups]), [['MIA', ['mod']], ['BEN', ['t3']]]);
  assert.deepStrictEqual(get(g.id).tickets[1].usedGroups, ['t3', 'mod']);
  assert.throws(() => gv.updateTicket(g.id, top.id, { groups: ['vip', 'mod'] }), { messageCode: 'giveawayGroupUsed' }, 'a T3 sub has one');
  assert.throws(() => gv.updateTicket(g.id, top.id, { groups: ['t3', 'vip'] }), { messageCode: 'giveawayGroupUsed' }, 'a mod has one');
  assert.deepStrictEqual(gv.updateTicket(g.id, top.id, { groups: ['t3', 'mod'] }).groups, ['t3', 'mod'], 'no VIP bought it: VIP can go');
  assert.throws(() => gv.updateTicket(g.id, top.id, { cost: 1 }), { messageCode: 'giveawayLocked' }, 'the rest stays locked');
  // One still waiting to be checked (Twitch was out of reach): groups can only be added
  fake.failCheck = true;
  gv.onRedemption(redeem(all.rewardId, 4, 'amy'));
  await settle(g);
  assert.throws(() => gv.updateTicket(g.id, all.id, { groups: ['follower', 't1', 't2', 't3'] }), { messageCode: 'giveawayGroupWaiting' });
  assert.ok(gv.updateTicket(g.id, all.id, { groups: ['follower', 't1', 't2', 't3', 'vip', 'mod'] }).groups.includes('mod'));
  await gv.close(g.id);
  assert.throws(() => gv.updateTicket(g.id, all.id, { groups: ['follower'] }), { messageCode: 'giveawayLocked' }, 'closed: locked');
});

test('a mod\'s badge puts them in the mod group (keyword)', async () => {
  setup();
  const g = gv.create({ name: '快抽', method: 'keyword' });
  gv.update(g.id, { keyword: { text: '+1', groups: ['mod'] } });
  gv.addPrize(g.id, { name: '貼圖', pool: ['mod'] });
  await gv.open(g.id);
  gv.onChat(chat('mia', '+1', [{ set_id: 'moderator', id: '1' }]));
  gv.onChat(chat('vip', '+1', [{ set_id: 'vip', id: '1' }]));
  await settle(g);
  assert.deepStrictEqual(get(g.id).entries.map(e => [e.name, e.groups]), [['MIA', ['mod']]]);
});

test('🧪 dry run: one prize with the entries as they are, in the preview only; the giveaway, the stream and chat stay as they are', async () => {
  setup({ groups: { amy: ['follower'], ben: ['t3'], cat: ['follower'] } });
  const { g, all, top, a, b } = await ticketGiveaway();
  for (let i = 1; i <= 3; i++) gv.onRedemption(redeem(all.rewardId, i, 'amy'));
  gv.onRedemption(redeem(top.rewardId, 4, 'ben'));
  gv.onRedemption(redeem(all.rewardId, 5, 'cat'));
  await settle(g);
  const before = JSON.stringify(get(g.id));
  const file = fs.readFileSync(process.env.GIVEAWAYS_FILE, 'utf8');
  const stages = fake.stages.length;
  const said = fake.said.length;
  const at = (n) => () => n;
  const previewStage = () => fake.preview.filter(m => m.type === 'giveaway-stage').at(-1).stage;
  const dry = () => fake.preview.filter(m => m.type === 'giveaway-dry').at(-1).dry;

  // while it's still open: everyone who's in first, then each press draws one
  const s = await gv.dryStart(g.id, a.id);
  assert.deepStrictEqual([s.on, s.people, s.tickets, s.board, s.winners], [true, 3, 5, true, 2]);
  assert.strictEqual(previewStage().show, 'board');
  assert.deepStrictEqual(previewStage().board.people.map(p => p.name), ['AMY', 'BEN', 'CAT']);
  await gv.dryStep({}, at(0));
  assert.deepStrictEqual([previewStage().show, previewStage().round.name], ['round', 'AMY']);
  await gv.dryStep({}, at(1));   // amy again: 🍀, as in the real draw
  assert.deepStrictEqual(dry().drawn.map(r => [r.name, r.lucky]), [['AMY', false], ['AMY', true]]);
  await gv.dryStep({}, at(3));
  assert.deepStrictEqual([dry().won, dry().board], [2, false]);
  await assert.rejects(gv.dryStep({}, at(0)), { messageCode: 'giveawayPrizeFull' });

  assert.strictEqual(JSON.stringify(get(g.id)), before, 'the giveaway is as it was');
  assert.strictEqual(fs.readFileSync(process.env.GIVEAWAYS_FILE, 'utf8'), file, 'nothing saved');
  assert.strictEqual(fake.stages.length, stages, 'nothing on the stream’s overlay');
  assert.strictEqual(gv.status().stage.show, 'panel');
  assert.strictEqual(fake.said.length, said, 'nothing posted');

  // after a real draw: its winner is 🍀 in a new dry run of another prize; the real one stays drawn
  await gv.close(g.id);
  await spin(g.id, b.id, at(0));   // ben wins B
  await gv.dryStart(g.id, a.id);
  await gv.dryStep({}, at(3));
  assert.deepStrictEqual(dry().drawn.map(r => [r.name, r.lucky]), [['BEN', true]]);
  assert.deepStrictEqual(get(g.id).prizes.map(p => p.won), [0, 1]);
  assert.strictEqual(fake.stages.at(-1).round.name, 'BEN', 'the stream still shows the real winner');

  gv.dryStop();
  assert.deepStrictEqual([dry().on, previewStage().show], [false, 'none']);
  await assert.rejects(gv.dryStep({}), { messageCode: 'giveawayNoDryRun' });
});

// T05: a refund that failed while canceling is tried again later; each ticket is refunded exactly once,
// and the rewards can't be deleted while some are left (deleting a reward completes what's waiting)
test('cancel: refunds that failed are tried again on catch-up, each exactly once', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'], u3: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  for (const [n, u] of [[1, 'u1'], [2, 'u2'], [3, 'u3']]) gv.onRedemption(redeem(all.rewardId, n, u));
  await settle(g);
  fake.failSettle = 1;                     // Twitch fails on the first refund
  await gv.cancel(g.id);
  assert.strictEqual(get(g.id).settleFailed, 1);
  await assert.rejects(gv.deleteRewards(g.id), { messageCode: 'giveawayUnsettled' });
  await gv.catchUp();
  const refunds = fake.settled.filter(([, a]) => a === 'refund').map(([id]) => id).sort();
  assert.deepStrictEqual(refunds, ['red1', 'red2', 'red3']);
  assert.strictEqual(get(g.id).settleFailed, 0);
  await gv.deleteRewards(g.id);
});

test('a refused ticket whose refund failed: no "refunded" line in chat, refunded on catch-up', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, top } = await ticketGiveaway();   // T3／VIP only: u1 is refused
  fake.failSettle = 1;
  gv.onRedemption(redeem(top.rewardId, 1, 'u1'));
  await settle(g);
  assert.strictEqual(fake.said.length, 0, 'not told it was refunded');
  await gv.catchUp();
  assert.deepStrictEqual(fake.settled, [['red1', 'refund']]);
  await gv.catchUp();
  assert.strictEqual(fake.settled.length, 1, 'once');
});

// O09: a ticket still being checked when the giveaway is canceled is refunded, not added to it
test('canceled while a ticket is being checked: that ticket is refunded', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  let go; fake.groupsWait = new Promise(r => { go = r; });
  gv.onRedemption(redeem(all.rewardId, 1, 'u1'));
  await new Promise(r => setImmediate(r));
  const canceling = gv.cancel(g.id);
  go();
  await canceling;
  await settle(g);
  assert.strictEqual(get(g.id).entries.length, 0);
  assert.deepStrictEqual(fake.settled, [['red1', 'refund']]);
});

// T07: a keyword typed before the close counts, even if Twitch's check finishes after it
test('keyword typed in the last second, checked after the close: still in', async () => {
  setup({ groups: { a: ['follower'], b: ['follower'], c: ['follower'] } });
  const g = gv.create({ name: '最後機會', method: 'keyword' });
  gv.update(g.id, { keyword: { text: '+1', groups: ['follower'] } });
  gv.addPrize(g.id, { name: '貼圖', pool: ['follower'] });
  await gv.open(g.id);
  let go; fake.groupsWait = new Promise(r => { go = r; });
  for (const u of ['a', 'b', 'c']) gv.onChat(chat(u, '+1'));
  await gv.close(g.id);
  gv.onChat(chat('late', '+1'));        // after the close: not in
  go();
  await settle(g);
  assert.deepStrictEqual(get(g.id).entries.map(e => e.name), ['A', 'B', 'C']);
});

// T08: a subscriber who follows is in a prize drawn from followers only
test('a subscriber who follows is in the followers\' pool', async () => {
  setup({ groups: { sub: ['follower'] } });
  const g = gv.create({ name: '快抽', method: 'keyword' });
  gv.update(g.id, { keyword: { text: '+1', groups: ['follower', 't1', 't2', 't3', 'vip'] } });
  gv.addPrize(g.id, { name: '追隨者限定', pool: ['follower'] });
  await gv.open(g.id);
  gv.onChat(chat('sub', '+1', [{ set_id: 'subscriber', id: '6' }]));
  await settle(g);
  await gv.close(g.id);
  const v = get(g.id);
  assert.deepStrictEqual(v.entries[0].groups.sort(), ['follower', 't1']);
  assert.deepStrictEqual(gv.poolOf(v, v.prizes[0]).map(x => x.name), ['SUB']);
});

// T27: ▶ twice at once draws one winner, not two
test('two draws at once: one winner, the second is refused', async () => {
  setup({ groups: { a: ['follower'], b: ['follower'], c: ['follower'] } });
  const g = gv.create({ name: '雙人獎', method: 'keyword' });
  gv.update(g.id, { keyword: { text: '+1', groups: ['follower'] } });
  const p = gv.addPrize(g.id, { name: '貼圖', pool: ['follower'], winners: 2 });
  await gv.open(g.id);
  for (const u of ['a', 'b', 'c']) gv.onChat(chat(u, '+1'));
  await settle(g);
  await gv.close(g.id);
  await gv.draw(g.id, p.id);              // the board first
  const both = await Promise.allSettled([gv.draw(g.id, p.id), gv.draw(g.id, p.id)]);
  assert.deepStrictEqual(both.map(x => x.status).sort(), ['fulfilled', 'rejected']);
  assert.strictEqual(both.find(x => x.status === 'rejected').reason.messageCode, 'giveawayDrawBusy');
  assert.strictEqual(get(g.id).rounds.length, 1);
});

// ── Round 2 of the bug review ──

// N04: canceled while ▶ waited for a ticket still being checked: no winner, no board, it stays canceled
test('canceled while a draw waits for the entry queue: the draw stops, the giveaway stays canceled', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'], u9: ['follower'] } });
  const { g, all, a } = await ticketGiveaway();
  for (const [n, u] of [[1, 'u1'], [2, 'u2']]) gv.onRedemption(redeem(all.rewardId, n, u));
  await settle(g);
  await gv.close(g.id);
  let go; fake.groupsWait = new Promise(r => { go = r; });
  gv.onRedemption(redeem(all.rewardId, 9, 'u9', Date.now() - 60000));   // bought before the close, checked now
  await new Promise(r => setImmediate(r));
  const drawing = gv.draw(g.id, a.id);
  const canceling = gv.cancel(g.id);
  const stagesBefore = fake.stages.length;
  go();
  await assert.rejects(drawing, { messageCode: 'giveawayOver' });
  await canceling;
  const v = get(g.id);
  assert.strictEqual(v.state, 'canceled');
  assert.strictEqual(v.rounds.length, 0);
  assert.ok(!fake.stages.slice(stagesBefore).some(s => s.show === 'board' || s.show === 'round'), 'nothing on stream');
});

test('canceled while the winner\'s picture loads: no winner, nothing on stream', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'] } });
  const { g, all, a } = await ticketGiveaway();
  for (const [n, u] of [[1, 'u1'], [2, 'u2']]) gv.onRedemption(redeem(all.rewardId, n, u));
  await settle(g);
  await gv.close(g.id);
  await gv.draw(g.id, a.id);                // the board
  let go; fake.avatarWait = new Promise(r => { go = r; });
  const drawing = gv.draw(g.id, a.id);
  await new Promise(r => setImmediate(r));
  await gv.cancel(g.id);
  const stagesBefore = fake.stages.length;
  go();
  await assert.rejects(drawing, { messageCode: 'giveawayOver' });
  assert.strictEqual(get(g.id).state, 'canceled');
  assert.strictEqual(get(g.id).rounds.length, 0);
  assert.ok(!fake.stages.slice(stagesBefore).some(s => s.show === 'round'));
});

// N06: Twitch doesn't answer: a subscriber's badge still lets them in; someone who'd need the follow check doesn't
test('Twitch down: a subscriber enters by the badge, a plain follower can type it again later', async () => {
  setup({ groups: { sub: ['follower'], fol: ['follower'] } });
  const g = gv.create({ name: '快抽', method: 'keyword' });
  gv.update(g.id, { keyword: { text: '+1', groups: ['follower', 't1'] } });
  gv.addPrize(g.id, { name: '貼圖', pool: ['follower', 't1'] });
  await gv.open(g.id);
  fake.failCheck = true;
  gv.onChat(chat('sub', '+1', [{ set_id: 'subscriber', id: '0' }]));
  gv.onChat(chat('fol', '+1'));
  await settle(g);
  assert.deepStrictEqual(get(g.id).entries.map(e => [e.name, e.groups]), [['SUB', ['t1']]]);
});

// N13: the ticket reward was deleted on Twitch first: its tickets count as handled, the giveaway isn't stuck
test('ticket reward deleted on Twitch: nothing left to refund, the rewards can be deleted', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  for (const [n, u] of [[1, 'u1'], [2, 'u2']]) gv.onRedemption(redeem(all.rewardId, n, u));
  await settle(g);
  fake.settleError = 'redemptionNotManageable';
  await gv.cancel(g.id);
  assert.strictEqual(get(g.id).settleFailed, 0);
  await gv.deleteRewards(g.id);
});

// N01 a: ↻ Check again while Twitch still fails: the unchecked ticket isn't lost, and is refunded at the cancel
test('unchecked ticket, waiting list unreadable on catch-up: kept, refunded at the cancel', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  fake.failCheck = true;
  gv.onRedemption(redeem(all.rewardId, 1, 'u1'));
  await settle(g);
  assert.strictEqual(get(g.id).unchecked.length, 1);
  fake.failWaiting = true;
  await gv.catchUp();
  assert.strictEqual(get(g.id).unchecked.length, 1, 'still there');
  fake.failCheck = false; fake.failWaiting = false;
  await gv.cancel(g.id);
  assert.deepStrictEqual(fake.settled, [['red1', 'refund']]);
});

// N01 b: an entry removed with ↩ whose refund failed is owed: refunded later, never entered again
test('removed entry, refund failed: refunded on catch-up, not entered again from Twitch\'s waiting list', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  const ev = redeem(all.rewardId, 1, 'u1');
  gv.onRedemption(ev);
  await settle(g);
  fake.failSettle = 1;
  await gv.removeEntry(g.id, get(g.id).entries[0].id);
  assert.strictEqual(get(g.id).refundsLeft, 1);
  fake.waiting[all.rewardId] = [ev];        // still waiting on Twitch
  await gv.catchUp();
  await settle(g);
  assert.strictEqual(get(g.id).entries.length, 0, 'not entered again');
  assert.deepStrictEqual(fake.settled, [['red1', 'refund']]);
  assert.strictEqual(get(g.id).refundsLeft, 0);
});

// N01 c: a refusal's refund is saved as owed before Twitch is asked, so a restart in between still refunds it
test('refused ticket: owed while the refund is on its way, and a catch-up then refunds it once', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, top } = await ticketGiveaway();   // T3／VIP only: u1 is refused
  let go; fake.settleWait = new Promise(r => { go = r; });
  gv.onRedemption(redeem(top.rewardId, 1, 'u1'));
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.strictEqual(get(g.id).refused[0].refunding, true);
  go(); fake.settleWait = null;
  await settle(g);
  assert.strictEqual(get(g.id).refused[0].refunding, undefined);
  assert.deepStrictEqual(fake.settled, [['red1', 'refund']]);
});

// N01 d: an ended giveaway with tickets still owed can't be deleted (its record is what refunds them)
test('ended giveaway with tickets not refunded yet: delete is refused until they are', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  gv.onRedemption(redeem(all.rewardId, 1, 'u1'));
  await settle(g);
  fake.failSettle = 1;
  await gv.cancel(g.id);
  await assert.rejects(gv.remove(g.id), { messageCode: 'giveawayUnsettled' });
  await gv.catchUp();
  await gv.remove(g.id);
  assert.strictEqual(get(g.id), undefined);
});

// N02: a start and the first connection can both ask for a catch-up: one at a time, each ticket refunded once
test('two catch-ups at once: each ticket is refunded exactly once', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  for (const [n, u] of [[1, 'u1'], [2, 'u2']]) gv.onRedemption(redeem(all.rewardId, n, u));
  await settle(g);
  fake.failSettle = 2;
  await gv.cancel(g.id);
  let go; fake.settleWait = new Promise(r => { go = r; });
  const both = Promise.all([gv.catchUp(), gv.catchUp()]);
  go(); fake.settleWait = null;
  await both;
  assert.deepStrictEqual(fake.settled.map(([id]) => id).sort(), ['red1', 'red2']);
});

// R01: a ticket bought while the app was closed, seen only after the giveaway was canceled: refunded exactly once
test('canceled giveaway, a ticket the app never saw: catch-up refunds it once', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  gv.onRedemption(redeem(all.rewardId, 1, 'u1'));
  await settle(g);
  await gv.cancel(g.id);
  fake.waiting[all.rewardId] = [redeem(all.rewardId, 2, 'u2')];   // bought while the app was closed
  await gv.catchUp();
  await gv.catchUp();                                             // Twitch still lists it (the fake): not again
  assert.deepStrictEqual(fake.settled.filter(([id]) => id === 'red2'), [['red2', 'refund']]);
  assert.strictEqual(get(g.id).entries.filter(e => e.redemptionId === 'red2').length, 0, 'not entered');
});

// R01: deleting an ended giveaway's rewards reads Twitch's waiting list first: unreadable, nothing deleted;
// a ticket the app never saw is refunded before the reward goes
test('delete rewards: waiting list unreadable → refused; a ticket never seen → refunded, then deleted', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  await gv.cancel(g.id);
  fake.failWaiting = true;
  await assert.rejects(gv.deleteRewards(g.id), { messageCode: 'giveawayWaitingUnread' });
  assert.strictEqual(fake.rewards.length, 2, 'nothing deleted');
  fake.failWaiting = false;
  fake.waiting[all.rewardId] = [redeem(all.rewardId, 3, 'u1')];
  await gv.deleteRewards(g.id);
  assert.deepStrictEqual(fake.settled, [['red3', 'refund']]);
  assert.strictEqual(fake.rewards.length, 0);
});

// R02: a ticket whose check fails while catch-up waits for Twitch's list (which doesn't have it yet) stays unchecked
test('catch-up keeps a ticket that failed its check while the waiting list was being read', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  let go; fake.waitingWait = new Promise(r => { go = r; });
  const running = gv.catchUp();
  await new Promise(r => setImmediate(r));
  fake.failCheck = true;
  gv.onRedemption(redeem(all.rewardId, 4, 'u1'));
  await settle(g);
  assert.strictEqual(get(g.id).unchecked.length, 1);
  go(); fake.waitingWait = null;
  await running;
  assert.deepStrictEqual(get(g.id).unchecked.map(u => u.redemptionId), ['red4'], 'still there');
  fake.failCheck = false;
  await gv.cancel(g.id);
  assert.deepStrictEqual(fake.settled, [['red4', 'refund']], 'refunded at the cancel');
});

// N04: canceled while the first draw's board loads its pictures: nothing on stream, it stays canceled
test('canceled while the board pictures load: no board on stream', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'] } });
  const { g, all, a } = await ticketGiveaway();
  for (const [n, u] of [[1, 'u1'], [2, 'u2']]) gv.onRedemption(redeem(all.rewardId, n, u));
  await settle(g);
  await gv.close(g.id);
  let go; fake.avatarWait = new Promise(r => { go = r; });
  const drawing = gv.draw(g.id, a.id);
  await new Promise(r => setImmediate(r));
  await gv.cancel(g.id);
  const stagesBefore = fake.stages.length;
  go();
  await assert.rejects(drawing, { messageCode: 'giveawayOver' });
  assert.strictEqual(get(g.id).state, 'canceled');
  assert.ok(!fake.stages.slice(stagesBefore).some(s => s.show === 'board'));
});

// R08: a catch-up while ↩'s refund is on its way doesn't enter the ticket again (its record stays, not owed)
test('removed entry: a catch-up during the refund doesn\'t enter it again', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  const ev = redeem(all.rewardId, 1, 'u1');
  gv.onRedemption(ev);
  await settle(g);
  let go; fake.settleWait = new Promise(r => { go = r; });
  const removing = gv.removeEntry(g.id, get(g.id).entries[0].id);
  await new Promise(r => setImmediate(r));
  fake.waiting[all.rewardId] = [ev];        // Twitch still lists it until the refund is through
  const catching = gv.catchUp();
  await new Promise(r => setImmediate(r));
  go(); fake.settleWait = null;
  await removing; await catching; await settle(g);
  assert.strictEqual(get(g.id).entries.length, 0, 'not entered again');
  assert.strictEqual(get(g.id).refundsLeft, 0);
  assert.deepStrictEqual(get(g.id).refused.map(r => [r.why, !!r.refundFailed, !!r.refunding]), [['removed', false, false]], 'kept, not owed');
});

// S07: the first start after an update can find tickets from a giveaway that ended long ago: refunded, but no line
// in chat out of nowhere. A recent one is still said.
test('ended giveaway, a ticket from days ago found by a catch-up: refunded without a chat line', async () => {
  setup({ groups: { u1: ['follower'], u2: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  await gv.cancel(g.id);
  fake.said.length = 0;
  const day = 24 * 60 * 60 * 1000;
  fake.waiting[all.rewardId] = [redeem(all.rewardId, 1, 'u1', Date.now() - 30 * day), redeem(all.rewardId, 2, 'u2', Date.now() - 60000)];
  await gv.catchUp();
  await settle(g);
  assert.deepStrictEqual(fake.settled, [['red1', 'refund'], ['red2', 'refund']], 'both refunded');
  assert.strictEqual(fake.said.length, 1, 'only the recent one is said');
  assert.match(fake.said[0], /U2/);
});

// S10: deleting a whole ended giveaway checks Twitch first, as 🗑 does: a ticket never seen is refunded before the
// record that could refund it goes; an unreadable list keeps the giveaway
test('delete an ended giveaway: a ticket never seen is refunded first; unreadable → not deleted', async () => {
  setup({ groups: { u1: ['follower'] } });
  const { g, all } = await ticketGiveaway();
  await gv.cancel(g.id);
  fake.waiting[all.rewardId] = [redeem(all.rewardId, 4, 'u1')];
  fake.failWaiting = true;
  await assert.rejects(gv.remove(g.id), { messageCode: 'giveawayWaitingUnread' });
  assert.ok(get(g.id), 'still there');
  fake.failWaiting = false;
  await gv.remove(g.id);
  assert.deepStrictEqual(fake.settled, [['red4', 'refund']]);
  assert.strictEqual(get(g.id), undefined);
});
