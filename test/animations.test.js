const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'animations-'));
process.env.ANIMATIONS_FILE = path.join(dir, 'animations.json');
process.env.ALERTS_FILE = path.join(dir, 'alerts.json');
process.env.REWARD_EFFECTS_FILE = path.join(dir, 'reward-effects.json');
process.env.ALERT_MEDIA_DIR = path.join(dir, 'media');
fs.mkdirSync(process.env.ALERT_MEDIA_DIR);
for (const f of ['raid.gif', 'horn.mp3', 'boing.wav', 'cat.gif', 'idle.png', 'eat.gif', 'notes.txt']) fs.writeFileSync(path.join(process.env.ALERT_MEDIA_DIR, f), '');
const anim = require('../server/animations');

const sent = [];
const settled = [];
const vts = { on: true, fired: [], connected: () => vts.on, fire: async (id, back) => { vts.fired.push([id, back]); } };
const main = new Set();
anim.init({ send: m => sent.push(m), toDashboards: () => {}, settle: (r, action) => settled.push([r.id, action]), hasMainUse: id => main.has(id), vts });

function fresh({ alerts, effects } = {}) {
  for (const f of [process.env.ANIMATIONS_FILE, process.env.ALERTS_FILE, process.env.REWARD_EFFECTS_FILE]) fs.rmSync(f, { force: true });
  if (alerts) fs.writeFileSync(process.env.ALERTS_FILE, JSON.stringify(alerts));
  if (effects) fs.writeFileSync(process.env.REWARD_EFFECTS_FILE, JSON.stringify(effects));
  anim._reset();
  sent.length = 0; settled.length = 0; vts.on = true; vts.fired = []; main.clear();
}
test.beforeEach(() => fresh());
test.after(() => { anim._reset(); fs.rmSync(dir, { recursive: true, force: true }); });

const user = (name, id = name) => ({ id, login: name.toLowerCase(), name });
const notice = (type, extra = {}) => ({ kind: 'notice', id: 'n-' + type, at: 1, notice: type, user: user('Mika'), text: '', ...extra });
const redeem = (n, rewardId = 'r1') => ({ kind: 'redeem', id: 'red' + n, rewardId, reward: 'Horn', user: { name: 'Viewer' + n }, text: '' });
const shows = (machine) => sent.filter(m => m.type === 'anim-state' && (!machine || m.machine === machine) && !m.resume);
const machine = (id) => anim.status().machines.find(m => m.id === id);
const wait = ms => new Promise(r => setTimeout(r, ms));

// A tiger: idle (stays) —feed→ eating (3 s) → full (stays) —pet→ idle; pet from idle does nothing (refund)
function tiger(extra = {}) {
  const out = anim.saveMachine({ name: '🐯 Tiger', start: 'idle', states: [
    { id: 'idle', name: 'Idle', picture: 'idle.png', rows: [{ reward: 'feed', title: 'Feed', to: 'eat' }] },
    { id: 'eat', name: 'Eating', picture: 'eat.gif', sounds: ['horn.mp3'], after: { seconds: 0.05, to: 'full' }, rows: [] },
    { id: 'full', name: 'Full', picture: 'cat.gif', rows: [{ reward: 'pet', title: 'Pet', to: 'idle' }] },
  ], ...extra });
  anim.setOverlays(out.id, 1);
  return out.id;
}

// ── The built-in alerts machine (was alerts.js) ──

test('which records are events: follows once, subs, gifts, cheers, raids', () => {
  assert.deepStrictEqual(anim.eventFor({ kind: 'follow', user: user('Kuma') }), { kind: 'follow' });
  assert.strictEqual(anim.eventFor({ kind: 'follow', user: user('Kuma') }), null);   // unfollow + follow again
  assert.deepStrictEqual(anim.eventFor(notice('resub', { months: 12, tier: '1000' })), { kind: 'sub', notice: 'resub', months: 12, tier: '1000' });
  assert.deepStrictEqual(anim.eventFor(notice('sub_gift', { tier: '1000', recipient: user('Tora') })), { kind: 'gift', count: 1, tier: '1000', recipient: 'Tora' });
  assert.strictEqual(anim.eventFor(notice('sub_gift', { communityGift: 'g1', recipient: user('Tora') })), null);
  assert.deepStrictEqual(anim.eventFor(notice('community_sub_gift', { count: 20, tier: '1000' })), { kind: 'gift', count: 20, tier: '1000' });
  assert.deepStrictEqual(anim.eventFor(notice('raid', { viewers: 42 })), { kind: 'raid', viewers: 42, avatar: '' });
  assert.deepStrictEqual(anim.eventFor({ kind: 'chat', user: user('Usagi'), bits: 100, parts: [] }), { kind: 'cheer', bits: 100 });
  assert.strictEqual(anim.eventFor({ kind: 'chat', user: user('Usagi'), parts: [] }), null);
  assert.strictEqual(anim.eventFor(notice('announcement')), null);
});

test('alerts.json becomes the 🔔 Alerts machine: minimums, big versions, sounds; the old file is left alone', () => {
  const old = { defaultSound: 'horn.mp3', kinds: { raid: { min: 5, bigAt: 50, bigSeconds: 12, image: '', bigImage: 'raid.gif', sound: 'boing.wav' }, follow: { on: false }, cheer: { sound: '' } } };
  fresh({ alerts: old });
  anim.init({});   // saves animations.json once
  const m = machine('alerts');
  assert.strictEqual(m.look, 'card');
  assert.strictEqual(anim.status().defaultSound, 'horn.mp3');
  const idle = m.states.find(s => s.id === m.start);
  assert.deepStrictEqual(idle.rows.filter(r => r.event === 'raid').map(r => [r.min, r.to]), [[50, 'raid-big'], [5, 'raid']]);
  assert.deepStrictEqual(m.states.find(s => s.id === 'raid-big').after, { seconds: 12, to: 'idle' });
  assert.strictEqual(m.states.find(s => s.id === 'raid-big').picture, 'raid.gif');
  assert.deepStrictEqual(m.states.find(s => s.id === 'raid-big').sounds, ['boing.wav'], 'big: same sound as the normal one');
  assert.deepStrictEqual(m.states.find(s => s.id === 'sub').sounds, ['@default']);
  assert.deepStrictEqual(m.states.find(s => s.id === 'cheer').sounds, []);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(process.env.ALERTS_FILE, 'utf8')), old);
  assert.ok(fs.existsSync(process.env.ANIMATIONS_FILE));

  anim.setOverlays('alerts', 1);
  assert.strictEqual(anim.fromRecord({ kind: 'follow', user: user('Kuma') }), 0, 'follow alerts are off');
  anim.fromRecord(notice('raid', { viewers: 3 }));
  assert.strictEqual(shows('alerts').length, 0, 'under the minimum');
  anim.fromRecord(notice('raid', { viewers: 60 }));
  const [big] = shows('alerts');
  assert.deepStrictEqual([big.state.id, big.state.words, big.state.seconds, big.state.sound, big.event.viewers, big.event.name], ['raid-big', 'alertBig', 12, 'boing.wav', 60, 'Mika']);
  anim.fromRecord(notice('resub', { months: 2, tier: '1000' }));
  assert.strictEqual(shows('alerts').length, 1, 'waits while the raid shows');
  anim.skip('alerts');
  const sub = shows('alerts').at(-1);
  assert.deepStrictEqual([sub.state.id, sub.state.sound], ['sub', 'horn.mp3'], '@default is the default sound');
});

test('an old alerts.json without a default sound keeps the chime; a cheer\'s words leave out the cheermotes', () => {
  fresh({ alerts: { kinds: { follow: { sound: '@chime' }, sub: { sound: 'horn.mp3' } } } });
  const m = machine('alerts');
  assert.strictEqual(anim.status().defaultSound, '@chime');
  assert.deepStrictEqual([m.states.find(s => s.id === 'follow').sounds, m.states.find(s => s.id === 'sub').sounds], [['@default'], ['horn.mp3']]);
  anim.setOverlays('alerts', 1);
  anim.fromRecord({ kind: 'chat', user: user('Usagi'), bits: 100, text: 'Cheer100 加油', parts: [{ t: 'cheer', text: 'Cheer100', bits: 100 }, { t: 'text', text: ' 加油' }] });
  const [c] = shows('alerts');
  assert.deepStrictEqual([c.event.kind, c.event.bits, c.event.text, c.state.sound], ['cheer', 100, '加油', '@chime']);
});

test('events wait while no overlay is open', () => {
  anim.fromRecord(notice('resub', { months: 2, tier: '1000' }));
  assert.strictEqual(shows().length, 0);
  assert.strictEqual(machine('alerts').live.queue.length, 1);
  anim.setOverlays('alerts', 1);
  assert.strictEqual(shows('alerts').length, 1);
});

// ── The built-in reward effects machine (was reward-effects.js) ──

const horn = (extra = {}) => ({ rewardId: 'r1', title: 'Horn', sounds: ['horn.mp3'], ...extra });

test('reward-effects.json becomes the 🎟️ Reward effects machine; "play together" and "skip" become one after the other', () => {
  fresh({ effects: { state: 'paused', together: 'overlap', volume: 50, effects: [horn({ image: 'cat.gif', place: 'top-right', showName: true, seconds: 4 }), { rewardId: 'r2', title: 'Quiet', on: false }] } });
  const m = machine('effects');
  assert.deepStrictEqual([m.state, m.busy, m.volume, m.look, m.modePause], ['paused', undefined, 50, 'scene', true]);
  const s = m.states.find(x => x.id === 'fx-r1');
  assert.deepStrictEqual([s.picture, s.place, s.words, s.after.seconds, s.sounds], ['cat.gif', 'top-right', 'name', 4, ['horn.mp3']]);
  assert.deepStrictEqual(m.states[0].rows.map(r => [r.reward, r.on]), [['r1', true], ['r2', false]]);
  assert.ok(anim.hasEffect('r1'));
});

test('a redemption plays; it is done when its state ends', () => {
  fresh({ effects: { effects: [horn({ image: 'cat.gif', showName: true })] } });
  anim.setOverlays('effects', 1);
  assert.strictEqual(anim.fromRecord(redeem(1, 'other')), 0, 'no machine uses that reward');
  assert.strictEqual(anim.fromRecord(redeem(1)), 1);
  const [p] = shows('effects');
  assert.deepStrictEqual([p.state.sound, p.state.picture, p.event.name, p.test, p.state.volume], ['horn.mp3', 'cat.gif', 'Viewer1', false, 64]);
  assert.deepStrictEqual(settled, []);
  anim.ended('effects', 'not-this-one');
  assert.deepStrictEqual(settled, []);
  anim.ended('effects', p.run);
  assert.deepStrictEqual(settled, [['red1', 'done']]);
  assert.strictEqual(shows('effects').at(-1).state.id, 'idle');
});

test('one at a time: a new one waits its turn, even from an old "skip the new one" setting', () => {
  fresh({ effects: { effects: [horn()] } });
  anim.setOverlays('effects', 1);
  anim.fromRecord(redeem(1)); anim.fromRecord(redeem(2));
  assert.strictEqual(shows('effects').length, 1);
  assert.strictEqual(machine('effects').live.queue.length, 1);
  anim.ended('effects', shows('effects')[0].run);
  assert.deepStrictEqual(shows('effects').map(p => p.state.id), ['fx-r1', 'idle', 'fx-r1'], 'the waiting one starts');

  fresh({ effects: { together: 'skip', effects: [horn()] } });
  anim.setOverlays('effects', 1);
  anim.fromRecord(redeem(1)); anim.fromRecord(redeem(2));
  assert.strictEqual(machine('effects').live.queue.length, 1);
  assert.deepStrictEqual(settled, []);
});

test('paused, by a mode or with no overlay open, redemptions wait; turned off, they are refunded', () => {
  fresh({ effects: { effects: [horn()] } });
  anim.fromRecord(redeem(1));   // no overlay yet
  assert.strictEqual(shows('effects').length, 0);
  anim.setModePause(true);
  anim.setOverlays('effects', 1);
  assert.strictEqual(shows('effects').length, 0);
  anim.setModePause(false);
  assert.strictEqual(shows('effects').length, 1);

  anim.saveMachine({ id: 'effects', state: 'paused' });
  anim.fromRecord(redeem(2));
  assert.strictEqual(machine('effects').live.queue.length, 1);
  anim.saveMachine({ id: 'effects', state: 'off' });   // the waiting one is refunded, and new ones too
  anim.fromRecord(redeem(3));
  assert.deepStrictEqual(settled, [['red2', 'refund'], ['red3', 'refund']]);
});

test('the queue holds 20; Clear refunds the waiting ones; a turned-off row is left alone', () => {
  fresh({ effects: { state: 'paused', effects: [horn(), { rewardId: 'r2', title: 'Quiet', on: false }] } });
  anim.setOverlays('effects', 1);
  for (let i = 1; i <= 21; i++) anim.fromRecord(redeem(i));
  assert.deepStrictEqual(settled, [['red21', 'refund']]);
  anim.clear('effects');
  assert.strictEqual(settled.length, 21);
  assert.strictEqual(anim.fromRecord(redeem(30, 'r2')), 0);
  assert.strictEqual(settled.length, 21);
});

test('a test plays at once, even while paused, and touches no redemption', () => {
  fresh({ effects: { state: 'paused', effects: [horn({ sounds: ['horn.mp3', 'boing.wav'] })] } });
  const p = anim.test('effects', 'fx-r1');
  assert.ok(['horn.mp3', 'boing.wav'].includes(p.state.sound));
  assert.deepStrictEqual([p.test, p.event.name, p.event.reward], [true, 'TestViewer', 'Horn']);
  anim.ended('effects', p.run);
  assert.deepStrictEqual(settled, []);
  assert.throws(() => anim.test('effects', 'nope'), { messageCode: 'animBadSetting' });
  const alert = anim.test('alerts', 'gift-big');
  assert.deepStrictEqual([alert.event.kind, alert.event.count, alert.state.words], ['gift', 10, 'alertBig']);
  assert.ok(anim.replay('alerts', machine('alerts').live.recent[0].id).event.count === 10);
});

test('a reward with a main use too: the machine plays but leaves done / refund to it', () => {
  fresh({ effects: { effects: [horn(), horn({ rewardId: 'r2', title: 'Song' })] } });
  main.add('r2');
  anim.setOverlays('effects', 1);
  anim.fromRecord(redeem(1, 'r2'));
  anim.fromRecord(redeem(2, 'r2'));
  anim.ended('effects', shows('effects')[0].run);
  anim.ended('effects', shows('effects').at(-1).run);   // both played: not marked done here
  assert.deepStrictEqual(settled, []);
  anim.saveMachine({ id: 'effects', state: 'off' });
  anim.fromRecord(redeem(9, 'r2'));                     // off: not refunded here either
  assert.deepStrictEqual(settled, []);
  anim.saveMachine({ id: 'effects', state: 'on' });
  anim.fromRecord(redeem(3, 'r1'));
  anim.ended('effects', shows('effects').at(-1).run);
  assert.deepStrictEqual(settled, [['red3', 'done']]);
});

test('attach / detach from the Rewards tab; a taken-over reward\'s copy keeps its rows', () => {
  anim.attach('r9', 'Jingle');
  anim.attach('r9', 'Jingle');   // once
  const m = machine('effects');
  assert.deepStrictEqual(m.states.slice(1).map(s => [s.name, s.picture, s.size, s.after]), [['Jingle', '@reward', 10, { seconds: 0, to: 'idle' }]]);
  anim.setOverlays('effects', 1);
  anim.fromRecord(redeem(1, 'r9'));
  assert.strictEqual(shows('effects')[0].state.icon, '/api/animations/icon/r9');
  assert.ok(anim.hasEffect('r9'));
  anim.moveReward('r9', 'copy9');
  assert.ok(!anim.hasEffect('r9') && anim.hasEffect('copy9'));
  assert.deepStrictEqual(anim.machinesFor('copy9'), [{ id: 'effects', name: '', builtIn: 'effects' }]);
  anim.detach('copy9');
  assert.deepStrictEqual(machine('effects').states.map(s => s.id), ['idle'], 'its state goes too');
  assert.throws(() => anim.attach('bad id!', 'x'), { messageCode: 'animBadSetting' });
});

test('🎥 a state can press a VTube Studio hotkey; one with only a hotkey skips the overlay, and is refunded while VTS is away', async () => {
  fresh({ effects: { effects: [horn({ vts: 'hk-wave', vtsName: 'Wave', vtsBack: 30 }), { rewardId: 'r2', title: 'Blush', vts: 'hk-blush', vtsName: 'Blush', vtsBack: 10 }] } });
  anim.setOverlays('effects', 1);
  anim.fromRecord(redeem(1));
  assert.deepStrictEqual(vts.fired, [['hk-wave', 30]]);
  anim.ended('effects', shows('effects')[0].run);
  const before = shows('effects').length;
  anim.fromRecord(redeem(2, 'r2'));
  assert.deepStrictEqual(vts.fired.at(-1), ['hk-blush', 10]);
  assert.strictEqual(shows('effects').length, before, 'only a hotkey: nothing on the overlay');
  await wait(10);
  assert.deepStrictEqual(settled.at(-1), ['red2', 'done'], 'and over at once');
  vts.on = false;
  anim.fromRecord(redeem(3, 'r2'));
  assert.deepStrictEqual(settled.at(-1), ['red3', 'refund']);
});

// ── Your own machines ──

test('per state: a reward moves only from where it has a row; a timed state moves on by itself', async () => {
  const id = tiger();
  assert.strictEqual(shows(id).at(-1).state.id, 'idle', 'a new machine shows its start state');
  anim.fromRecord(redeem(1, 'pet'));
  assert.deepStrictEqual(settled, [['red1', 'refund']], 'no way from Idle: refunded');
  anim.fromRecord(redeem(2, 'feed'));
  assert.strictEqual(shows(id).at(-1).state.id, 'eat');
  assert.deepStrictEqual(settled.length, 1, 'done when Eating ends, not before');
  anim.fromRecord(redeem(3, 'pet'));
  assert.strictEqual(machine(id).live.queue.length, 1, 'Eating moves on by itself: pet waits');
  await wait(120);
  assert.deepStrictEqual(shows(id).slice(-2).map(p => p.state.id), ['full', 'idle'], 'eat → 0.05 s → full; the waiting pet: full → idle');
  assert.deepStrictEqual(settled.slice(1), [['red2', 'done'], ['red3', 'done']], 'pet led to a state that stays: done at once');
  assert.strictEqual(shows(id).find(p => p.state.id === 'full').event.name, 'Viewer2', 'the next state still knows who fed it');
});

test('a reward in two machines is done if one played it, refunded only if none did', () => {
  fresh({ effects: { effects: [{ rewardId: 'pet', title: 'Pet', sounds: ['horn.mp3'] }] } });
  anim.setOverlays('effects', 1);
  tiger();
  anim.fromRecord(redeem(1, 'pet'));   // the tiger refuses (idle), effects plays
  anim.ended('effects', shows('effects')[0].run);
  assert.deepStrictEqual(settled, [['red1', 'done']]);
  anim.saveMachine({ id: 'effects', state: 'off' });
  anim.fromRecord(redeem(2, 'pet'));
  assert.deepStrictEqual(settled.at(-1), ['red2', 'refund']);
});

test('a new overlay is told what shows now, without its sound; editing the machine updates it', () => {
  const id = tiger();
  anim.fromRecord(redeem(1, 'feed'));
  const now = anim.setOverlays(id, 2);
  assert.deepStrictEqual([now.state.id, now.state.sound, now.resume], ['eat', '', true]);
  const m = machine(id);
  anim.saveMachine({ id, states: m.states.map(s => (s.id === 'eat' ? { ...s, picture: 'raid.gif' } : s)) });
  assert.deepStrictEqual([sent.at(-1).state.picture, sent.at(-1).resume], ['raid.gif', true]);
  anim.saveMachine({ id, start: 'idle', states: m.states.filter(s => s.id === 'idle').map(s => ({ ...s, rows: [] })) });
  assert.strictEqual(machine(id).live.current, 'idle', 'the state showing was taken out: back to the start');
  anim.deleteMachine(id);
  assert.deepStrictEqual(sent.at(-1), { type: 'anim-gone', machine: id });
  assert.throws(() => anim.deleteMachine('alerts'), { messageCode: 'animBadSetting' });
});

test('machines are checked: files, rows to states that exist, ranges; saved and read back', () => {
  const bad = (m) => assert.throws(() => anim.saveMachine(m), { messageCode: 'animBadSetting' });
  const s = (extra) => ({ name: 'X', states: [{ id: 'a', ...extra }] });
  bad(s({ picture: 'missing.png' }));
  bad(s({ picture: 'horn.mp3' }));
  bad(s({ sounds: ['cat.gif'] }));
  bad(s({ rows: [{ reward: 'r1', to: 'nowhere' }] }));
  bad(s({ rows: [{ event: 'hug', to: 'a' }] }));
  bad(s({ rows: [{ to: 'a' }] }));
  bad(s({ after: { seconds: 5, to: 'b' } }));
  bad(s({ after: { seconds: 9999, to: 'a' } }));
  bad(s({ size: 200 }));
  bad(s({ place: 'middle' }));
  bad({ name: '', states: [{ id: 'a' }] });
  bad({ name: 'X', states: [{ id: 'a' }, { id: 'a' }] });
  bad({ name: 'X', state: 'loud', states: [{ id: 'a' }] });
  const out = anim.saveMachine({ name: 'Ok', states: [{ id: 'a', after: { seconds: 2.25, to: 'a' }, rows: [{ event: 'raid', min: 10, to: 'a' }] }] });
  const m = out.machines.find(x => x.id === out.id);
  assert.deepStrictEqual([m.start, m.states[0].after.seconds, m.states[0].rows[0].min, m.look], ['a', 2.3, 10, 'scene']);
  anim._reset();
  assert.ok(machine(out.id), 'read back from animations.json');
  assert.deepStrictEqual(anim.files(), ['boing.wav', 'cat.gif', 'eat.gif', 'horn.mp3', 'idle.png', 'raid.gif']);
  assert.throws(() => anim.settings({ defaultSound: 'cat.gif' }), { messageCode: 'animBadSetting' });
  assert.strictEqual(anim.settings({ defaultSound: 'horn.mp3' }).defaultSound, 'horn.mp3');
});

test('the built-in two keep their shape: no new states or rows, same targets and look; looks, times and on / from change', () => {
  fresh({ effects: { effects: [horn()] } });
  const m = machine('alerts');
  const states = JSON.parse(JSON.stringify(m.states));
  states.push({ id: 'extra', name: 'Extra' });
  const idle = states.find(s => s.id === 'idle');
  idle.rows.find(r => r.to === 'raid').min = 7;
  idle.rows.find(r => r.to === 'follow').on = false;
  idle.rows.find(r => r.to === 'sub').to = 'raid';            // retargeted: ignored
  idle.rows.push({ reward: 'r1', to: 'raid' });              // a new row: ignored
  const raid = states.find(s => s.id === 'raid');
  raid.picture = 'raid.gif'; raid.after = { seconds: 9, to: 'sub' };
  anim.saveMachine({ id: 'alerts', look: 'scene', start: 'raid', states });
  const out = machine('alerts');
  assert.deepStrictEqual([out.look, out.start, out.states.length], ['card', 'idle', m.states.length]);
  const rows = out.states.find(s => s.id === 'idle').rows;
  assert.deepStrictEqual([rows.length, rows.find(r => r.to === 'raid').min, rows.find(r => r.to === 'follow').on, rows.some(r => r.event === 'sub' && r.to === 'sub')], [m.states[0].rows.length, 7, false, true]);
  assert.deepStrictEqual([out.states.find(s => s.id === 'raid').picture, out.states.find(s => s.id === 'raid').after], ['raid.gif', { seconds: 9, to: 'idle' }]);
  anim.saveMachine({ id: 'effects', states: [] });
  assert.ok(anim.hasEffect('r1'), 'states are not taken away either');
});

test('a transition and a look per animation go to the overlay; a card can drop its outline and background', () => {
  const out = anim.saveMachine({ name: 'Sprite', look: 'card', transition: 'none', states: [{ id: 'a', picture: 'idle.png' }] });
  anim.setOverlays(out.id, 1);
  const m = machine(out.id);
  assert.deepStrictEqual([m.look, m.frame, m.transition], ['card', true, 'none']);
  anim.saveMachine({ id: out.id, frame: false });
  const now = sent.filter(x => x.type === 'anim-state' && x.machine === out.id).at(-1);   // shown again as it is now
  assert.deepStrictEqual([now.resume, now.look, now.frame, now.transition], [true, 'card', false, 'none']);
  assert.throws(() => anim.saveMachine({ id: out.id, transition: 'spin' }), { messageCode: 'animBadSetting' });
  assert.throws(() => anim.saveMachine({ id: out.id, look: 'tv' }), { messageCode: 'animBadSetting' });
  assert.strictEqual(machine('alerts').transition, 'pop', 'the built-in two keep theirs');
  anim.saveMachine({ id: 'alerts', transition: 'fade', frame: false, look: 'scene' });
  assert.deepStrictEqual([machine('alerts').transition, machine('alerts').frame, machine('alerts').look], ['fade', false, 'card']);
  anim.saveMachine({ id: 'effects', look: 'card' });
  assert.strictEqual(machine('effects').look, 'scene');
});

// ── Rewards no machine can use now are paused on Twitch ──

// A fake Twitch: the rewards the app made, with their paused state; every pause / unpause the engine asks for
function fakeTwitch(ids) {
  const tw = { rewards: new Map(ids.map(id => [id, { paused: false }])), calls: [] };
  anim.init({
    setPaused: async (id, paused) => { tw.calls.push([id, paused]); tw.rewards.get(id).paused = paused; },
    appRewards: async () => new Map([...tw.rewards].map(([id, r]) => [id, { ...r }])),
  });
  return tw;
}
const synced = () => wait(450);   // changes go to Twitch together, 300 ms after the last

test('a reward no machine can use from where it is now is paused on Twitch, and turned on when one can', async () => {
  const tw = fakeTwitch(['feed', 'pet']);
  const id = tiger();
  await synced();
  assert.deepStrictEqual(tw.calls, [['pet', true]], 'idle: only Feed works');
  assert.deepStrictEqual(anim.status().pausedRewards, ['pet']);
  tw.calls.length = 0;
  anim.fromRecord(redeem(1, 'feed'));   // → eating (timed) → full
  await synced();
  assert.strictEqual(machine(id).live.current, 'full');
  assert.deepStrictEqual(tw.calls.sort(), [['feed', true], ['pet', false]], 'full: only Pet works');
  tw.calls.length = 0;
  anim.fromRecord(redeem(2, 'pet'));    // → idle
  await synced();
  assert.deepStrictEqual(tw.calls.sort(), [['feed', false], ['pet', true]]);
  assert.deepStrictEqual(settled, [['red1', 'done'], ['red2', 'done']], 'nothing refunded');
});

test('a timed state counts where it settles: its rewards don\'t blink off and on', async () => {
  const tw = fakeTwitch(['feed', 'pet']);
  tiger({ states: [
    { id: 'idle', name: 'Idle', picture: 'idle.png', rows: [{ reward: 'feed', title: 'Feed', to: 'eat' }, { reward: 'pet', title: 'Pet', to: 'idle' }] },
    { id: 'eat', name: 'Eating', picture: 'eat.gif', after: { seconds: 0.6, to: 'idle' }, rows: [] },
  ] });
  await synced();
  anim.fromRecord(redeem(1, 'feed'));   // eating for 0.6 s, back to idle: Feed and Pet stay on all along
  await synced();
  assert.deepStrictEqual(tw.calls, []);
});

test('only the app\'s own rewards it paused itself: one paused by hand stays paused, another feature\'s is left alone', async () => {
  const tw = fakeTwitch(['feed', 'pet', 'song']);
  tw.rewards.get('feed').paused = true;   // paused by hand on Twitch
  main.add('song');                        // 🎤 song requests' reward, with an effect too
  const id = tiger({ states: [
    { id: 'idle', name: 'Idle', picture: 'idle.png', rows: [{ reward: 'pet', title: 'Pet', to: 'idle' }] },
    { id: 'sleep', name: 'Sleep', picture: 'cat.gif', rows: [{ reward: 'feed', title: 'Feed', to: 'idle' }, { reward: 'song', title: 'Song', to: 'idle' }, { reward: 'made-elsewhere', title: 'X', to: 'idle' }] },
  ] });
  await synced();
  assert.deepStrictEqual(tw.calls, [], 'Feed was paused by hand; Song is the song request\'s; the third isn\'t the app\'s');
  assert.deepStrictEqual(anim.status().pausedRewards, []);
  assert.ok(!anim.status().canPause.includes('made-elsewhere'), 'the dashboard can warn about it');
  anim.saveMachine({ id, start: 'sleep' }); anim.test(id, 'sleep');   // asleep: Feed works now…
  await synced();
  assert.deepStrictEqual(tw.calls, [['pet', true]], '…but it was paused by hand: not turned on');
});

test('turned off, every reward of the machine is paused; deleted, the ones it paused come back', async () => {
  const tw = fakeTwitch(['feed', 'pet']);
  const id = tiger();
  await synced();
  anim.saveMachine({ id, state: 'off' });
  await synced();
  assert.deepStrictEqual(anim.status().pausedRewards.sort(), ['feed', 'pet']);
  anim.deleteMachine(id);
  await synced();
  assert.deepStrictEqual(anim.status().pausedRewards, []);
  assert.deepStrictEqual([...tw.rewards.values()].map(r => r.paused), [false, false]);
});

test('Twitch out of reach: nothing is changed, and it tries again on the next change', async () => {
  const tw = fakeTwitch(['feed', 'pet']);
  let down = true;
  anim.init({ appRewards: async () => { if (down) throw new Error('Twitch is down'); return new Map([...tw.rewards].map(([id, r]) => [id, { ...r }])); } });
  const id = tiger();
  await synced();
  assert.deepStrictEqual(tw.calls, []);
  down = false;
  anim.test(id, 'idle');
  await synced();
  assert.deepStrictEqual(tw.calls, [['pet', true]]);
});

// T06: ⏸ Pause while a timed effect plays: the one playing ends, the waiting ones stay (and aren't settled).
// The timer used to hold the machine as it was before the save, so it played the whole queue anyway.
test('paused while a timed effect plays: it ends, the queue waits', async () => {
  fresh({ effects: { effects: [horn({ seconds: 0.05 })] } });
  anim.setOverlays('effects', 1);
  for (const n of [1, 2, 3, 4]) anim.fromRecord(redeem(n));
  assert.strictEqual(shows('effects').length, 1);
  anim.saveMachine({ id: 'effects', state: 'paused' });
  await wait(150);
  assert.deepStrictEqual(shows('effects').map(p => p.state.id), ['fx-r1', 'idle'], 'the first one ended; no other started');
  assert.deepStrictEqual(settled, [['red1', 'done']]);
  assert.strictEqual(machine('effects').live.queue.length, 3);
});
