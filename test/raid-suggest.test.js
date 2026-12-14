const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raids-'));
process.env.RAIDS_FILE = path.join(dir, 'raids.json');
process.env.TWITCH_BROADCASTER_ID = '42';
const rs = require('../server/raid-suggest');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const DAY = 86400000;
const NOW = Date.now();

function stream(id, login, viewers = 10) {
  return { user_id: id, user_login: login, user_name: login.toUpperCase(), game_name: 'Singing', title: 't', viewer_count: viewers, started_at: new Date(NOW - 3600000).toISOString(), type: 'live' };
}
function raidRec(recId, id, login, at, viewers = 5) {
  return { kind: 'notice', notice: 'raid', id: recId, at, user: { id, login, name: login.toUpperCase() }, viewers };
}

// Twitch is faked: followed = live channels you follow; live = every live channel
function fakeTwitch({ followed = [], live = [], follows = true } = {}) {
  const calls = [];
  rs.init({
    canFollows: async () => follows,
    helix: async (method, p, { params }) => {
      calls.push([p, params]);
      if (p === '/streams/followed') return { data: followed };
      if (p === '/streams') return { data: live.filter(s => params.user_id.includes(s.user_id)) };
      if (p === '/users') return { data: params.id.map(id => ({ id, profile_image_url: `pic-${id}` })) };
      throw new Error('unexpected ' + p);
    },
  });
  return calls;
}

test('suggests followed channels and past raiders that are live: owed first, then not raided lately', async () => {
  rs._reset();
  // b raided us 2 days ago, c raided us 5 days ago but we raided c back since, d raided us 1 day ago (not followed)
  rs.onRecord(raidRec('r1', '2', 'b', NOW - 2 * DAY, 30));
  rs.onRecord(raidRec('r1', '2', 'b', NOW - 2 * DAY, 30));   // the same record twice: once
  rs.onRecord(raidRec('r2', '3', 'c', NOW - 5 * DAY));
  rs.onRecord(raidRec('r3', '4', 'd', NOW - DAY));
  rs.onRecord(raidRec('r4', '9', 'offline', NOW - DAY));
  rs.onRaid({ type: 'started', id: '3', login: 'c', name: 'C', at: NOW - 4 * DAY });
  rs.onRaid({ type: 'started', id: '5', login: 'e', name: 'E', at: NOW - 10 * DAY });
  const calls = fakeTwitch({
    followed: [stream('2', 'b'), stream('3', 'c'), stream('5', 'e'), stream('6', 'f', 99), stream('42', 'me')],
    live: [stream('4', 'd')],
  });
  const s = await rs.suggestions({ fresh: true });
  assert.strictEqual(s.follows, true);
  assert.deepStrictEqual(s.items.map(i => i.login), ['d', 'b', 'f', 'e', 'c'], 'owed by latest raid; then never raided, oldest raid');
  const b = s.items.find(i => i.login === 'b');
  assert.deepStrictEqual([b.owed, b.follows, b.raidedMe.viewers, b.raidedMe.times, b.lastRaided, b.avatar], [true, true, 30, 1, null, 'pic-2']);
  const c = s.items.find(i => i.login === 'c');
  assert.deepStrictEqual([c.owed, c.lastRaided], [false, NOW - 4 * DAY]);
  assert.strictEqual(s.items.find(i => i.login === 'd').follows, false);
  // past raiders not followed are looked up once, together
  assert.deepStrictEqual(calls.filter(c => c[0] === '/streams').map(c => c[1].user_id), [['4', '9']]);
  // asked again within a minute: no Twitch call
  const n = calls.length;
  await rs.suggestions();
  assert.strictEqual(calls.length, n);
});

test('without the follows permission: past raiders only; a refused channel and a canceled raid are left out', async () => {
  rs._reset();
  rs.onRecord(raidRec('r1', '2', 'b', NOW - DAY));
  rs.onRecord(raidRec('r2', '3', 'c', NOW - DAY));
  rs.onRaid({ type: 'refused', id: '3' });
  rs.onRaid({ type: 'started', id: '2', login: 'b', name: 'B', at: NOW - 1000 });
  rs.onRaid({ type: 'canceled', at: NOW });   // within the countdown: never went
  const calls = fakeTwitch({ follows: false, live: [stream('2', 'b'), stream('3', 'c')] });
  const s = await rs.suggestions({ fresh: true });
  assert.strictEqual(s.follows, false);
  assert.deepStrictEqual(s.items.map(i => [i.login, i.owed, i.lastRaided]), [['b', true, null]]);
  assert.ok(!calls.some(c => c[0] === '/streams/followed'));
  await rs.flush();
  const saved = JSON.parse(fs.readFileSync(process.env.RAIDS_FILE, 'utf8'));
  assert.deepStrictEqual([saved.in.length, saved.out.length, saved.refused], [2, 0, ['3']]);
});

test('the raids already in the chat logs are read once', async () => {
  rs._reset();
  const logs = { '2026-12-01': [raidRec('x1', '7', 'g', NOW - 6 * DAY), { kind: 'chat', id: 'm', at: NOW }], '2026-12-02': [raidRec('x2', '8', 'h', NOW - 5 * DAY)] };
  const chatLog = { days: async () => Object.keys(logs), load: async (d) => logs[d] };
  assert.strictEqual(await rs.seed(chatLog), 2);
  assert.strictEqual(await rs.seed(chatLog), 0, 'once');
  assert.deepStrictEqual(rs._state().in.map(r => r.login), ['g', 'h']);
});

test('"good night" from 3 viewers in 2 minutes, while live past 30 minutes, opens the suggestions once', () => {
  rs._reset();
  const sent = [];
  let session = { live: true, startedAt: NOW - 3600000 };
  rs.init({ send: m => sent.push(m), session: () => session });
  const say = (login, text, at = NOW) => rs.onChat({ chatter_user_id: login === 'me' ? '42' : '1' + login, chatter_user_login: login, chatter_user_name: login, message: { text } }, at);
  for (const t of ['晚安～', '掰掰', 'gn all', 'GOOD NIGHT', '88', 'おやすみ', 'bye bye', '今天先睡了']) assert.ok(rs.GOODNIGHT_RE.test(t), t);
  for (const t of ['安安', 'gnome', '1988年的歌', 'goodbye my love 這首', 'sign']) assert.ok(!rs.GOODNIGHT_RE.test(t), t);
  assert.strictEqual(say('a', '晚安'), false);
  assert.strictEqual(say('a', '晚安晚安'), false, 'the same viewer twice is one');
  assert.strictEqual(say('me', '晚安大家'), false, 'the streamer is not counted');
  assert.strictEqual(say('b', 'gn', NOW + 3 * 60000), false, 'a is too long ago');
  assert.strictEqual(say('c', '掰掰', NOW + 3 * 60000), false);
  assert.strictEqual(say('d', 'おやすみ', NOW + 4 * 60000), true);
  assert.deepStrictEqual(sent, [{ type: 'raid-suggest', reason: 'goodnight', names: ['b', 'c', 'd'] }]);
  // quiet for 15 minutes
  for (const x of ['e', 'f', 'g']) say(x, '晚安', NOW + 10 * 60000);
  assert.strictEqual(sent.length, 1);
  for (const x of ['e', 'f', 'g']) say(x, '晚安', NOW + 20 * 60000);
  assert.strictEqual(sent.length, 2);
  // not live, or just started: never
  rs._reset();
  session = { live: false, startedAt: NOW - 3600000 };
  for (const x of ['a', 'b', 'c']) say(x, '晚安');
  session = { live: true, startedAt: NOW - 10 * 60000 };
  for (const x of ['a', 'b', 'c']) say(x, '晚安');
  assert.strictEqual(sent.length, 2);
});
