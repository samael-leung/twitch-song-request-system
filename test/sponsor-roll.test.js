// 📺 Sponsor roll settings (server/sponsor-roll.js): defaults, each roll's music and voice, checks, timing, backgrounds.
// A temp settings file and a temp background folder; no sound is played, nothing is sent.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSponsorRoll } = require('../server/sponsor-roll');

function setup(saved) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roll-'));
  const file = path.join(dir, 'sponsor-roll.json');
  const bgDir = path.join(dir, 'bgs');
  fs.mkdirSync(bgDir);
  for (const f of ['a.png', 'b 1.jpg', 'notes.txt']) fs.writeFileSync(path.join(bgDir, f), 'x');
  if (saved) fs.writeFileSync(file, JSON.stringify(saved));
  const roll = createSponsorRoll({
    file, bgDir, log: { log() {}, error() {} },
    soundFiles: () => ['calm.mp3', 'hype.ogg', 'my-voice.wav'],
    voiceUrl: (k) => (k === 'ja' || k === 'bye' ? `/clip-player/voices/${k}.mp3` : ''),
  });
  return { roll, file };
}

test('📺 defaults: no music, the Japanese voice, 5 s a page and 10 s the last; every picture used', () => {
  const { roll } = setup();
  assert.deepStrictEqual(roll.playback('tk'), { music: '', musicVolume: 0.4, voice: '/clip-player/voices/ja.mp3', voiceVolume: 1, pageMs: 5000, lastMs: 10000 });
  assert.deepStrictEqual(roll.backgrounds().map(b => [b.file, b.url, b.on]), [['a.png', '/clip-player/sponsor-bgs/a.png', true], ['b 1.jpg', '/clip-player/sponsor-bgs/b%201.jpg', true]]);
  assert.deepStrictEqual(roll.status().voices.map(v => [v.key, v.ready]), [['ja', true], ['zh', false], ['en', false], ['thanks', false], ['bye', true]]);
});

test('📺 each roll has its own music and voice; voice volume and timing are shared and kept in range; saved', () => {
  const { roll, file } = setup();
  roll.update({ rolls: { ending: { music: 'calm.mp3', musicVolume: 70, voice: '@bye' } }, voiceVolume: 150, pageSeconds: 1, lastSeconds: 12 });
  assert.deepStrictEqual(roll.playback('ending'), { music: '/alert-media/calm.mp3', musicVolume: 0.7, voice: '/clip-player/voices/bye.mp3', voiceVolume: 1, pageMs: 2000, lastMs: 12000 });
  assert.strictEqual(roll.playback('tk').music, '');
  roll.update({ rolls: { tk: { voice: 'my-voice.wav' } } });
  assert.strictEqual(roll.playback('tk').voice, '/alert-media/my-voice.wav');
  roll.update({ rolls: { tk: { voice: '' } } });
  assert.strictEqual(roll.playback('tk').voice, '');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual([saved.rolls.ending.music, saved.voiceVolume, saved.pageSeconds], ['calm.mp3', 100, 2]);
  // a built-in voice not made yet plays nothing (rather than failing)
  roll.update({ rolls: { tk: { voice: '@zh' } } });
  assert.strictEqual(roll.playback('tk').voice, '');
});

test('📺 refused: a sound not in alert-media, an unknown voice; a file that left the folder stays chosen but is silent', () => {
  const { roll } = setup({ rolls: { tk: { music: 'gone.mp3' } } });
  assert.throws(() => roll.update({ rolls: { tk: { music: '../secret.mp3' } } }), /not a sound/);
  assert.throws(() => roll.update({ rolls: { tk: { voice: '@robot' } } }), /not a voice/);
  assert.strictEqual(roll.status().config.rolls.tk.music, 'gone.mp3');
  assert.strictEqual(roll.playback('tk').music, '');
});

test('📺 backgrounds: turned-off pictures are never picked; all off = dark', () => {
  const { roll } = setup();
  roll.update({ bgsOff: ['a.png'] });
  for (let i = 0; i < 20; i++) assert.strictEqual(roll.pickBg(), '/clip-player/sponsor-bgs/b%201.jpg');
  roll.update({ bgsOff: ['a.png', 'b 1.jpg'] });
  assert.strictEqual(roll.pickBg(), '');
});
