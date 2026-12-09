// shared/giveaway-sounds.js — the 🎁 giveaway's sounds: built-in ones made here (Web Audio), or a file from alert-media
// (evened out by shared/loudness.js, loaded first). The overlay (overlay/giveaway.html) plays them; the 🎁 tab's ▶ plays
// one for the streamer to hear.
//   GiveawaySounds.play(kind, { sounds, volume }): sounds[kind] is '@built-in' (or missing) | '' (none) | a file name
//   GiveawaySounds.kinds: the built-in ones
(function () {
  let volume = 80;   // 0–100: the overlay's volume, set by each play()
  let actx = null;
  const ac = () => (actx = actx || new (window.AudioContext || window.webkitAudioContext)());
  function tone(freq, start, dur, type = 'sine', gain = 0.3) {
    const c = ac(), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    const v = gain * volume / 100;
    g.gain.setValueAtTime(0, c.currentTime + start);
    g.gain.linearRampToValueAtTime(v, c.currentTime + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    o.connect(g).connect(c.destination);
    o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
  }
  const BUILT_IN = {
    tick: () => tone(1500, 0, 0.04, 'square', 0.12),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.5, 'triangle', 0.35)),
    lucky: () => [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, i * 0.08, 0.6, 'sine', 0.3)),
    // 🏆 the fights (picked by ear, 2026-12-10): each a little different every time (P), levels evened out (fxPlay's trim)
    hit: () => fxPlay(.37, () => { const p = P(.08); fnz({ type: 'bandpass', f0: 1200 * p, q: .8, dur: .06, gain: .9, wet: .15 }); fosc({ f0: 95 * p, f1: 42 * p, dur: .22, gain: .85, drive: 1.5, wet: .15 }); }),   // a solid hit
    crit: () => fxPlay(.39, () => { const p = P(.06); fnz({ type: 'highpass', f0: 3000, dur: .09, gain: .5 }); fosc({ f0: 190 * p, f1: 45 * p, dur: .2, gain: 1, drive: 4 }); fnz({ f0: 900, dur: .12, gain: .6 }); crackle(.01, .14, 7, .25); fosc({ f0: 2093, dur: .35, gain: .08, t: .04, wet: .4 }); fosc({ f0: 3136, dur: .3, gain: .06, t: .07, wet: .4 }); }),   // a crunch and a sparkle
    clash: () => fxPlay(.32, () => { const p = P(.05); fnz({ f0: 6000, f1: 300, dur: .6, gain: .9, attack: .002, wet: .4 }); fosc({ f0: 75 * p, f1: 33 * p, dur: .5, gain: .95, drive: 2.5, wet: .3 }); crackle(.02, .35, 12, .3); }),   // both charge and meet: thunder
    ko: () => fxPlay(.44, () => { const p = P(.04); fnz({ type: 'highpass', f0: 3500, dur: .04, gain: .6 }); fosc({ f0: 140 * p, f1: 28 * p, dur: .7, gain: 1, drive: 5, wet: .5 }); fnz({ f0: 2500, f1: 120, dur: .9, gain: .7, wet: .5 }); crackle(.03, .3, 8, .25); }),   // the final blow: a boom
    whoosh: () => fxPlay(1.5, () => fnz({ type: 'bandpass', f0: 400, f1: 2600, q: 1.5, dur: .2, attack: .12, gain: .55, pan: [-.6, .6] })),   // a miss, knocked out of the overlay
    crack: () => { noise(0, 0.06, 6000, 0.35); noise(0.09, 0.05, 5000, 0.25); },          // 🏆 cracks spreading
    shatter: () => { noise(0, 0.5, 8000, 0.4, 3000); [2600, 3300, 4100, 3700, 2900].forEach((f, i) => tone(f, 0.02 + i * 0.045, 0.25, 'triangle', 0.05)); },   // 🏆 glass
    ding: () => { tone(1568, 0, 0.6, 'sine', 0.22); tone(2349, 0.06, 0.8, 'sine', 0.14); },   // 🏆 a star, far away
    dust: () => noise(0, 1.4, 1400, 0.16, 300),                                        // 🏆 crumbling in the wind
    thud: () => { tone(65, 0, 0.3, 'sine', 0.6); noise(0, 0.18, 500, 0.5); },             // 🏆 stomped
    slash: () => { noise(0, 0.16, 9000, 0.45, 1800); tone(2637, 0.02, 0.9, 'sine', 0.07); tone(3951, 0.02, 0.7, 'sine', 0.04); },   // 🏆 a blade
  };
  // ── 🏆 Fight sounds: layered tones and noise through a small room and a limiter, at the overlay's volume ──
  let fxBus = null, fxRoom = null, fxTrim = 1, fxNoise = null;
  const P = (k) => 1 + (Math.random() * 2 - 1) * k;   // a little different each time
  function fxGraph() {
    const c = ac();
    if (fxBus) return c;
    fxBus = c.createGain();
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 4; lim.attack.value = 0.002; lim.release.value = 0.15;
    fxBus.connect(lim).connect(c.destination);
    fxRoom = c.createConvolver();   // the room: decaying stereo noise
    const len = Math.floor(c.sampleRate * 1.4), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    fxRoom.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.6;
    fxRoom.connect(wet).connect(fxBus);
    fxNoise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = fxNoise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return c;
  }
  function fxPlay(trim, play) { fxGraph(); fxBus.gain.value = volume / 100; fxTrim = trim; try { play(); } finally { fxTrim = 1; } }
  const fxShape = (k) => { const n = 1024, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; a[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return a; };
  function fxOut(node, t, dur, { pan = 0, wet = 0 } = {}) {
    const c = ac(), now = c.currentTime + t, tg = c.createGain(), p = c.createStereoPanner();
    tg.gain.value = fxTrim;
    if (Array.isArray(pan)) { p.pan.setValueAtTime(pan[0], now); p.pan.linearRampToValueAtTime(pan[1], now + dur); } else p.pan.value = pan;
    node.connect(tg).connect(p).connect(fxBus);
    if (wet) { const s = c.createGain(); s.gain.value = wet; p.connect(s).connect(fxRoom); }
  }
  function fxEnv(g, now, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + attack + dur);
  }
  // a tone sliding f0 → f1 (drive: a little distortion)
  function fosc({ type = 'sine', f0, f1, t = 0, dur, gain, attack = 0.002, drive = 0, ...r }) {
    const c = ac(), now = c.currentTime + t, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, now);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, now + attack + dur);
    let n = o;
    if (drive) { const ws = c.createWaveShaper(); ws.curve = fxShape(drive); n.connect(ws); n = ws; }
    n.connect(g); fxEnv(g, now, gain, attack, dur); fxOut(g, t, attack + dur, r);
    o.start(now); o.stop(now + attack + dur + 0.05);
  }
  // filtered noise, the filter sliding f0 → f1
  function fnz({ type = 'lowpass', f0, f1, q = 0.7, t = 0, dur, gain, attack = 0.001, ...r }) {
    const c = ac(), now = c.currentTime + t, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = fxNoise; s.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, now);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, now + attack + dur);
    s.connect(f).connect(g); fxEnv(g, now, gain, attack, dur); fxOut(g, t, attack + dur, r);
    s.start(now, Math.random() * 1.5); s.stop(now + attack + dur + 0.05);
  }
  // tiny crackles, here and there
  function crackle(t, span, n, gain) {
    for (let i = 0; i < n; i++) fnz({ type: 'highpass', f0: 3500 * P(.3), t: t + Math.random() * span, dur: .012, gain: gain * P(.4), pan: Math.random() * 1.2 - .6 });
  }

  // A burst of noise through a low-pass filter (sliding down to `to` Hz, if given)
  function noise(start, dur, freq, gain, to) {
    const c = ac(), len = Math.ceil(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; flt.type = 'lowpass'; flt.frequency.value = freq;
    if (to) flt.frequency.exponentialRampToValueAtTime(to, c.currentTime + start + dur);
    const v = gain * volume / 100;
    g.gain.setValueAtTime(v, c.currentTime + start);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    src.connect(flt).connect(g).connect(c.destination);
    src.start(c.currentTime + start);
  }

  function play(kind, { sounds = {}, volume: v = 80 } = {}) {
    volume = v;
    const pick = kind in sounds ? sounds[kind] : '@built-in';
    if (!pick) return;
    if (pick === '@built-in') { if (BUILT_IN[kind]) BUILT_IN[kind](); return; }
    Loudness.sound('/alert-media/' + encodeURIComponent(pick), v / 100).play();
  }

  window.GiveawaySounds = { play, kinds: Object.keys(BUILT_IN) };
})();
