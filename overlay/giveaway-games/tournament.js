// overlay/giveaway-games/tournament.js — 🏆 Tournament (server/giveaway-cup.js has the rules). Not a one-draw
// game like the reel and the wheel: it follows the server's whole run, shown by giveaway.html as stage 'cup'.
//   - the map: everyone as their avatar, two halves meeting at the 🏆 in the middle;
//   - Go for it!: the countdown, and each !換 / !swap as two fighters jumping across to trade places;
//   - the players’ intro: big cards going by, right to left: tickets, and who they beat in the preliminary;
//   - with more than 32: Go for it! on a grid of pairs, then the preliminary on it, 8 fights at a time;
//   - a round: each fight alone, zoomed in at the centre: two big avatars tackle each other, and the loser is knocked
//     out of the overlay with their number showing (or, now and then, a samurai standoff: one slash, and the loser
//     falls apart). The knockout itself varies: spun away, shattered, sent up to a star, crumbled to dust or stomped flat.
//     Each fighter's card shows their chance to win (by tickets: √a / (√a + √b)); the smaller chance winning is
//     「爆冷！」;
//   - the results: the champion, and the places that win (🍀 earlier winners skipped). Out in the same round shares a
//     place; one shared across the prizes shows 「同分待決」 until its tie breaker, which plays on a map of its own
//     (v.tieFor: the place it's for) with the same fights.
// The server sends a round's results only while it's played; the timing follows its clock, so an overlay
// opened mid-round picks up at the right fight. show(box, view, ctx); stop(). ctx: sound(kind), confetti(), alive().
(function () {
  const W = 1600, H = 900, TOP = 150, MAP_H = 720;
  const t = (k, p) => I18N.t('giveawayOverlay.' + k, p);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));

  const CSS = `
    .cup { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; transform-origin: 0 0; overflow: hidden; }
    .cup-head { position: absolute; left: 0; right: 0; top: 14px; text-align: center; }
    .cup-title { font-family: var(--font-display); font-size: 54px; color: var(--title); line-height: 1.1;
      text-shadow: 0 0 8px rgba(var(--glow-rgb), calc(.35 * var(--glow-k))), 0 2px 4px rgba(0,0,0,.7); }
    .cup-title small { font-size: 28px; color: var(--text-dim); margin-left: 14px; }
    .cup-status { font-size: 32px; color: var(--text-strong); margin-top: 6px; text-shadow: 0 2px 4px rgba(0,0,0,.8); }
    .cup-status b { color: var(--accent); }
    .cup-status .chip { font-size: 26px; border: 2px solid var(--border); border-radius: 999px; padding: 2px 16px; margin: 0 6px;
      background: rgba(var(--card-rgb), .7); }
    .cup-clock { position: absolute; right: 36px; top: 18px; font-family: var(--font-display); font-size: 96px; color: var(--hot);
      line-height: 1; text-shadow: 0 0 18px rgba(var(--glow-rgb), .5), 0 3px 6px rgba(0,0,0,.8); }
    .cup-clock.late { color: var(--warn); animation: cupPulse .5s ease-in-out infinite alternate; }
    .cup-extra { position: absolute; right: 40px; top: 120px; font-family: var(--font-display); font-size: 48px; color: var(--good);
      animation: cupUp 1.2s ease-out forwards; }
    @keyframes cupUp { from { opacity: 1; translate: 0 0; } to { opacity: 0; translate: 0 -60px; } }
    @keyframes cupPulse { to { scale: 1.08; } }

    .cup-map { position: absolute; inset: 0; transition: opacity .35s; }
    .cup-map.dim, .cup-grid.dim { opacity: .18; }
    .cup-lines { position: absolute; inset: 0; overflow: visible; }
    .cup-lines path { fill: none; stroke: var(--border); stroke-width: 4; stroke-linejoin: round; }
    .cup-lines path.bye { display: none; }
    .cup-lines path.won { stroke: var(--accent); stroke-width: 6; filter: drop-shadow(0 0 4px rgba(var(--glow-rgb), .7)); }
    /* the players’ intro: big cards going by, right to left */
    .cup-intro { position: absolute; left: 0; right: 0; top: 165px; bottom: 20px; overflow: hidden; transition: opacity .4s; }
    .cup-intro.out { opacity: 0; }
    /* the entry roll on Start: everyone and their tickets, rolling up like end credits, over the darkened map */
    .cup-roll { position: absolute; left: 0; right: 0; top: 150px; bottom: 0; overflow: hidden; transition: opacity .4s;
      background: linear-gradient(rgba(var(--card-rgb), .0), rgba(var(--card-rgb), .94) 60px);
      -webkit-mask-image: linear-gradient(transparent, #000 70px, #000 calc(100% - 70px), transparent); }
    .cup-roll.out { opacity: 0; }
    .cr-cols { position: absolute; left: 0; right: 0; top: 0; display: flex; justify-content: center; gap: 40px; will-change: transform; }
    .cr-col { display: flex; flex-direction: column; gap: 10px; width: var(--cw); }
    .cr-row { display: flex; align-items: center; gap: 14px; height: 50px; min-width: 0; }
    .cr-row .nm { flex: 1; min-width: 0; font-size: 28px; font-weight: 700; color: var(--text-strong); white-space: nowrap; overflow: hidden;
      text-overflow: ellipsis; text-shadow: 0 2px 4px rgba(0,0,0,.9); }
    .cr-row .tk { flex: none; font-family: var(--font-display); font-size: 30px; color: var(--hot); }
    .cr-row .tk small { font-family: var(--font-body); font-size: 20px; color: var(--text-dim); margin-left: 4px; }
    .ci-strip { position: absolute; left: 0; top: 0; bottom: 0; display: flex; gap: 24px; align-items: center; will-change: transform; }
    .ci { flex: none; width: 360px; height: 500px; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; gap: 10px;
      padding: 30px 22px; border-radius: 22px; background: rgba(var(--card-rgb), .96); border: 3px solid var(--border);
      box-shadow: 0 10px 30px rgba(0,0,0,.55); }
    .ci.plain { width: 250px; height: 330px; padding: 26px 16px; }
    .ci-name { max-width: 100%; font-size: 36px; font-weight: 700; color: var(--title); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 6px; }
    .ci.plain .ci-name { font-size: 30px; }
    .ci-tk { font-size: 26px; color: var(--text-dim); }
    .ci-beat { width: 100%; display: flex; flex-direction: column; gap: 8px; margin-top: 14px; padding-top: 16px; border-top: 2px solid var(--border); }
    .ci-b { display: flex; align-items: center; gap: 10px; min-width: 0; font-size: 26px; color: var(--text-dim); }
    .ci-b .hd { filter: grayscale(1) brightness(.7); border-color: var(--border); }
    .ci-b span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ci-b s { flex: none; font-family: var(--font-display); font-size: 30px; color: var(--hot); text-decoration-thickness: 3px; }
    .ci-tag { margin-top: auto; font-family: var(--font-display); font-size: 58px; color: var(--accent); line-height: 1; }
    .ci-tag.bye { font-family: var(--font-body); font-size: 30px; color: var(--text-dim); }
    .cup-trophy { position: absolute; font-size: 64px; translate: -50% -50%; filter: drop-shadow(0 0 12px rgba(var(--glow-rgb), .6)); }

    .cf { position: absolute; z-index: 2; display: flex; align-items: center; gap: 6px; translate: -50% -50%; padding: 2px 12px 2px 6px;
      background: rgba(var(--card-rgb), .92); border: 2px solid var(--border); border-radius: 14px;
      transition: left .7s cubic-bezier(.3,.8,.3,1), top .7s cubic-bezier(.3,.8,.3,1), translate .7s cubic-bezier(.3,.8,.3,1); }
    .cf.side-l { translate: 0 -50%; }
    .cf.side-r { flex-direction: row-reverse; text-align: right; padding: 2px 6px 2px 12px; translate: -100% -50%; }
    .cf.side-c { flex-direction: column; text-align: center; }
    .cf-info { display: flex; flex-direction: column; min-width: 0; }
    .cf-top { display: flex; gap: 4px; align-items: baseline; min-width: 0; }
    .cf-name { color: var(--text-strong); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;
      text-shadow: 0 1px 3px rgba(0,0,0,.9); }
    .cf-sw { flex: none; color: var(--good); font-size: .8em; white-space: nowrap; }
    /* the map of 32: the head and the number big enough for a phone, the name small */
    .cup.dense .cf { padding: 1px 6px 1px 3px; gap: 4px; }
    .cup.dense .cf.side-r { padding: 1px 3px 1px 6px; }
    .cup.dense .cf-name { font-size: 13px; }
    .cup.dense .cf-sw { font-size: 11px; }
    .cup.dense .cf-meta { line-height: 1; }
    .cup.dense .cf-tag { font-family: var(--font-display); font-size: 21px; }
    .cf-meta { color: var(--text-dim); white-space: nowrap; text-shadow: 0 1px 3px rgba(0,0,0,.9); }
    .cf-tag { color: var(--hot); font-weight: 700; }
    .cf.champ .cf-tag { color: var(--title); }
    .cf.jump { animation: cupJump .7s ease-out; z-index: 3; }
    @keyframes cupJump { 40% { transform: translateY(-36px) scale(1.4); } }
    .cf-toast { position: absolute; translate: -50% -150%; background: var(--accent); color: var(--bg, #000); font-weight: 700;
      border-radius: 999px; padding: 2px 12px; white-space: nowrap; animation: cupUp 1.6s ease-out forwards; z-index: 4; }
    .cup-ghost { position: absolute; translate: -50% -50%; color: var(--text-dim); white-space: nowrap; display: flex; gap: 6px; align-items: baseline;
      background: rgba(var(--card-rgb), .92); border: 2px dashed var(--border); border-radius: 14px; padding: 2px 12px; opacity: .75; }
    .cup-ghost b { font-family: var(--font-display); color: var(--text-dim); }
    .cup-ghost s { opacity: .8; }

    /* a fighter: their avatar, big and round */
    .hd { position: relative; flex: none; width: var(--s); height: var(--s); border-radius: 50%; overflow: hidden;
      border: calc(3px + var(--s) * .04) solid var(--accent); background: rgba(var(--card-rgb), 1);
      display: flex; align-items: center; justify-content: center; font-size: calc(var(--s) * .45); color: var(--title); font-weight: 700;
      box-shadow: 0 calc(var(--s) * .04) calc(var(--s) * .12) rgba(0,0,0,.55); }
    .hd img { width: 100%; height: 100%; object-fit: cover; }
    /* the outline: tickets, from the fewest in this tournament (grey) to the most (orange-red) */
    .cup { --t0: #9aa3ad; --t1: #4cc96a; --t2: #3d8bff; --t3: #a35cff; --t4: #ff6a2b; }
    .hd.t0 { border-color: var(--t0); } .hd.t1 { border-color: var(--t1); } .hd.t2 { border-color: var(--t2); }
    .hd.t3 { border-color: var(--t3); } .hd.t4 { border-color: var(--t4); }
    /* on the map and the grid (Go for it!) the heads are small: a thick outline, so the colour reads */
    .cf .hd, .pp .hd { box-sizing: border-box; border-width: max(5px, calc(var(--s) * .11)); }
    /* on the map / grid before and during Go for it!: which outline has more tickets */
    .cup-legend { display: inline-flex; align-items: center; gap: 12px; margin-top: 10px; padding: 6px 20px; border-radius: 999px;
      background: rgba(var(--card-rgb), .85); border: 2px solid var(--border); font-size: 26px; color: var(--text-dim); }
    .cup-legend i { width: 30px; height: 30px; border-radius: 50%; border: 8px solid; box-sizing: border-box; }
    .hd.idle { animation: hdBob 1s ease-in-out infinite alternate; }
    @keyframes hdBob { to { translate: 0 calc(var(--s) * -.04); } }
    .hd.hurt { animation: hdHurt .3s ease-out; }
    @keyframes hdHurt { 30% { filter: brightness(2.4) saturate(0); } }
    .hd.win { border-color: var(--title); box-shadow: 0 0 calc(var(--s) * .25) rgba(var(--glow-rgb), .9); }

    /* a fight, zoomed in */
    .cup-arena { position: absolute; inset: 0; opacity: 0; }
    .cup-arena .vs { position: absolute; left: 50%; top: 300px; translate: -50% -50%; font-family: var(--font-display); font-size: 90px;
      color: var(--hot); text-shadow: 0 0 20px rgba(var(--glow-rgb), .6), 0 3px 6px rgba(0,0,0,.8); }
    .cup-arena .floor { position: absolute; left: 200px; right: 200px; top: 812px; height: 4px; border-radius: 4px;
      background: linear-gradient(90deg, transparent, var(--border), transparent); }
    .bf { position: absolute; top: 430px; translate: -50% 0; display: flex; flex-direction: column; align-items: center; }
    .bf-name { font-size: 40px; font-weight: 700; color: var(--title); white-space: nowrap; text-shadow: 0 2px 4px rgba(0,0,0,.9); margin-top: 6px; }
    .bf-meta { font-size: 26px; color: var(--text-dim); }
    /* HP, Pokémon style: for show only (the hidden numbers decide) */
    .bf-hp { width: 260px; height: 18px; margin-top: 12px; border-radius: 999px; border: 2px solid var(--border); background: rgba(0,0,0,.5); overflow: hidden; }
    .bf-hp i { display: block; height: 100%; width: 100%; border-radius: 999px; background: var(--good); transition: width .35s ease-out, background-color .35s; }
    .bf-hp.mid i { background: var(--warn); }
    .bf-hp.low i { background: var(--hot); animation: hpLow .4s ease-in-out infinite alternate; }
    @keyframes hpLow { to { opacity: .45; } }
    .bf-say { position: absolute; top: 410px; translate: -50% 0; font-family: var(--font-display); font-size: 54px; white-space: nowrap; pointer-events: none;
      color: var(--title); text-shadow: 0 0 16px rgba(var(--glow-rgb), .8), 0 3px 6px rgba(0,0,0,.9); }
    .bf-say.crit { color: var(--hot); font-size: 64px; }
    .bf-card { position: absolute; top: -126px; min-width: 150px; padding: 8px 18px; border-radius: 14px; text-align: center;
      background: var(--bg-panel); border: 3px solid var(--border); font-family: var(--font-display); font-size: 56px; color: var(--hot); line-height: 1.1; }
    .bf-card small { display: block; font-family: var(--font-body); font-size: 22px; color: var(--text-dim); }
    .bf-card.shown { border-color: var(--hot); }
    .bf-card.gold { border-color: var(--title); color: var(--title); box-shadow: 0 0 36px rgba(var(--glow-rgb), .8); }
    .bf-num { position: absolute; top: 470px; translate: -50% 0; font-family: var(--font-display); font-size: 96px; color: var(--text-dim);
      text-shadow: 0 3px 6px rgba(0,0,0,.8); }
    .bf-num small { display: block; font-size: 28px; text-align: center; font-family: var(--font-body); }
    /* the one-shot: a standoff in the dark, one flash of a blade, and the loser falls apart */
    .os-dark { position: absolute; inset: 0; pointer-events: none; opacity: 0; background: radial-gradient(ellipse at 50% 62%, transparent 30%, rgba(0,0,0,.72) 75%); }
    .os-leaf { position: absolute; font-size: 44px; pointer-events: none; }
    .os-flash { position: absolute; inset: 0; pointer-events: none; background: #fff; }
    .os-trail { position: absolute; height: 26px; translate: 0 -50%; border-radius: 999px; pointer-events: none;
      background: linear-gradient(90deg, transparent, rgba(255,255,255,.95) 40%, #fff, rgba(255,255,255,.95) 60%, transparent); box-shadow: 0 0 30px rgba(var(--glow-rgb), .9); }
    .os-cut { position: absolute; width: 520px; height: 6px; translate: -50% -50%; border-radius: 6px; pointer-events: none;
      background: linear-gradient(90deg, transparent, #fff 20%, #fff 80%, transparent); box-shadow: 0 0 18px #fff, 0 0 40px rgba(var(--glow-rgb), .9); }
    .os-piece { position: absolute; margin: 0; pointer-events: none; }
    /* finishers */
    .fx-crack { position: absolute; pointer-events: none; overflow: visible; clip-path: circle(50%); filter: drop-shadow(0 0 4px #fff); }
    .fx-crack polyline { fill: none; stroke: #fff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
    .fx-star { position: absolute; translate: -50% -50%; font-size: 90px; line-height: 1; color: #fff; pointer-events: none;
      text-shadow: 0 0 20px rgba(var(--glow-rgb), 1), 0 0 40px #fff; }
    .spark { position: absolute; width: 140px; height: 140px; translate: -50% -50%; border-radius: 50%; pointer-events: none;
      background: radial-gradient(circle, #fff 0 12%, rgba(var(--glow-rgb), .9) 25%, transparent 65%); }

    .cup-results { position: absolute; left: 50%; top: 520px; translate: -50% -50%; display: flex; gap: 56px; align-items: center;
      background: var(--bg-panel); border: 2px solid var(--border); border-left: 8px solid var(--accent); border-radius: 18px;
      padding: 34px 54px; box-shadow: 0 0 40px rgba(var(--glow-rgb), calc(.35 * var(--glow-k))); }
    .cr-champ { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 340px; }
    .cr-champ .tag, .cr-list .row { white-space: nowrap; }
    .cr-champ .tag { font-family: var(--font-display); font-size: 48px; color: var(--title); }
    .cr-champ .who { font-size: 52px; font-weight: 700; color: var(--title); max-width: 460px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cr-champ .num { font-size: 30px; color: var(--text-dim); }
    .cr-list { display: flex; flex-direction: column; gap: 6px; font-size: 34px; min-width: 420px; }
    .cr-list .row { display: flex; gap: 18px; align-items: baseline; }
    .cr-list .n { color: var(--hot); min-width: 4.2em; text-align: right; }
    .cr-list .w { color: var(--text-strong); }
    .cr-list .row.lucky .n, .cr-list .row.lucky .w { color: var(--good); }
    .cr-list .row.lucky small { font-size: 24px; color: var(--text-dim); margin-left: 8px; }
    .cr-list .row.forfeit .w { text-decoration: line-through; opacity: .6; }
    .cr-list .row.tie .w { color: var(--text-dim); }
    .cr-list .row.tie small { font-size: 24px; color: var(--hot); margin-left: 8px; }
    .cr-champ .gone { font-size: 26px; color: var(--text-dim); margin-top: 10px; white-space: nowrap; max-width: 520px; overflow: hidden; text-overflow: ellipsis; }
    .cr-win { display: flex; gap: 22px; margin-top: 6px; }
    .cr-win > div { display: flex; flex-direction: column; align-items: center; gap: 4px; max-width: 150px; }
    .cr-win span { font-size: 34px; font-weight: 700; color: var(--title); max-width: 150px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* more than 32: Go for it! and the preliminary as a grid of pairs, 8 across */
    .cup-grid { position: absolute; inset: 0; transition: opacity .35s; }
    .cup-grid.fade { opacity: 0; }
    .pc { position: absolute; box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; gap: 3px;
      padding: 3px 8px; border-radius: 12px; background: rgba(var(--card-rgb), .92); border: 2px solid var(--border);
      transition: transform .25s, box-shadow .25s, opacity .3s, border-color .25s; }
    .pc.on { transform: scale(1.07); border-color: var(--accent); box-shadow: 0 0 22px rgba(var(--glow-rgb), .8); z-index: 2; }
    .pc.dim { opacity: .5; }
    .pc-vs { height: 0; border-top: 2px dashed var(--border); opacity: .6; }
    .pp { display: flex; align-items: center; gap: 6px; min-width: 0; height: var(--row); transition: opacity .4s, filter .4s; }
    .pp-info { display: flex; flex-direction: column; justify-content: center; min-width: 0; flex: 1; line-height: 1.1; }
    .pp-name { color: var(--text-strong); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 1px 3px rgba(0,0,0,.9); }
    .cup-grid.one .pp-info { flex-direction: row; align-items: center; gap: 6px; }
    .cup-grid.one .pp-name { flex: 1; min-width: 0; }
    .pp-meta { display: flex; gap: 6px; align-items: baseline; white-space: nowrap; min-height: 1em; }
    .pp-tag { font-family: var(--font-display); color: var(--hot); }
    .pp-tag s { color: var(--text-dim); text-decoration-thickness: 2px; }
    .pp-sw { color: var(--good); }
    .pp { position: relative; }
    .pp-up { position: absolute; right: -2px; top: -9px; padding: 1px 8px; border-radius: 999px; background: var(--hot); color: #fff;
      font-family: var(--font-body); font-weight: 700; font-size: 13px; line-height: 1.3; box-shadow: 0 2px 6px rgba(0,0,0,.6); }
    .pp.bye .pp-name { color: var(--text-dim); font-weight: 400; font-style: italic; }
    .pp.lost { opacity: .38; filter: grayscale(1); }
    .pp.flying { z-index: 7; border-radius: 10px; background: rgba(var(--card-rgb), .97); box-shadow: 0 0 22px rgba(var(--glow-rgb), .95); }
  `;

  let box = null, root = null, ctx = null, view = null, offset = 0, cupId = null, mode = '';
  let run = 0, acting = false, playingKey = '', lastSwapAt = 0, lastEnd = 0, clockTimer = null, lastSecond = null;
  let resultsFor = '', fightNo = 0, cheer = false;   // cheer: the final just played a 🍀 champion; the winners get the confetti
  const chips = new Map();   // userId → its element on the map
  let tiers = new Map();     // userId → 0..4, their tickets against the fewest and most in this tournament
  // the outline colours in this tournament, most tickets first: 抽獎券數量 ○ > ○ > ○ (none when everyone has the same)
  function legend() {
    const used = [...new Set(tiers.values())].sort((a, b) => b - a);
    if (used.length < 2) return '';
    return `<div class="cup-legend">${esc(t('cupTicketsLegend'))} ${used.map(k => `<i style="border-color:var(--t${k})"></i>`).join('&gt;')}</div>`;
  }
  function tiersOf(people) {
    const ts = people.map(p => p.tickets), lo = Math.min(...ts), hi = Math.max(...ts);
    return new Map(people.map(p => [p.id, hi > lo ? Math.round((p.tickets - lo) / (hi - lo) * 4) : 0]));
  }
  const serverNow = () => Date.now() + offset;
  // The chance that a viewer with a tickets beats one with b (server/giveaway-cup.js chanceOf), as a whole percent
  const chanceOf = (a, b) => Math.sqrt(a) / (Math.sqrt(a) + Math.sqrt(b));
  const pct = (a, b) => Math.round(chanceOf(a, b) * 100) + '%';
  const until = at => sleep(at - serverNow());

  // ── Shapes ──
  function head(p, size, cls = '') {
    const el = document.createElement('div');
    const k = tiers.get(p.id);
    el.className = `hd ${cls}${k === undefined ? '' : ' t' + k}`;
    el.style.setProperty('--s', size + 'px');
    el.innerHTML = p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc([...String(p.name || '?')][0]);
    return el;
  }

  // Where each place on the map is: level 0 is the outer edge, level L the 🏆 in the middle
  function geo(size) {
    const half = size / 2, L = Math.log2(size);
    const rowH = MAP_H / half;
    const chipH = size >= 32 ? rowH - 3 : Math.max(30, Math.min(110, rowH - 8));
    const chipW = size >= 32 ? 140 : size >= 16 ? 160 : size >= 8 ? 210 : 250;
    const colW = (W / 2 - 24 - chipW / 2) / L;
    const node = (l, k) => {
      if (l === L) return { x: W / 2, y: TOP + MAP_H / 2 - Math.max(chipH, 90) - 30, side: 'c' };
      const count = size >> l, halfCount = count / 2;
      const side = k < halfCount ? 'l' : 'r';
      const j = k % halfCount, span = 2 ** l;
      const y = TOP + rowH * (j * span + span / 2);
      const dx = 24 + chipW / 2 + l * colW;
      return { x: side === 'l' ? dx : W - dx, y, side };
    };
    return { L, rowH, chipH, chipW, colW, node, font: Math.max(14, Math.min(30, chipH * .3)) };
  }

  function roundName(l, total) {
    const left = total - l;
    if (left === 1) return t('roundFinal');
    if (left === 2) return t('roundSemi');
    if (left === 3) return t('roundQuarter');
    return t('roundOf', { n: 2 ** left });
  }

  // Who stands where after these rounds; the places left by the knocked out
  function stateOf(slots, rounds) {
    const at = new Map();
    const ghosts = [];
    slots.forEach((id, k) => { if (id) at.set(id, { l: 0, k }); });
    rounds.forEach((ms, l) => ms.forEach((m, k) => {
      if (!m) return;
      if (m.winner) at.set(m.winner, { l: l + 1, k });
      if (m.a && m.b) {
        const loser = m.winner === m.a ? m.b : m.a;
        at.delete(loser);
        ghosts.push({ l, k: loser === m.a ? 2 * k : 2 * k + 1, id: loser });
      }
    }));
    return { at, ghosts };
  }

  // ── The map ──
  // More than 32: Go for it! and the preliminary are a grid of pairs (gridOn), the map of 32 comes after
  const gridOn = v => !!v.prelimShow || (['map', 'go'].includes(v.phase) && v.size > 32 && !v.tieFor);
  function build(v) {
    introFor = ''; introEl = null;   // built anew: an intro under way starts again where it is
    rollFor = ''; rollEl = null;
    mode = gridOn(v) ? 'grid' : 'map';
    box.innerHTML = `<style>${CSS}</style><div class="cup">`
      + (mode === 'grid' ? '<div class="cup-grid"></div>'
        : `<div class="cup-map"><svg class="cup-lines" viewBox="0 0 ${W} ${H}"></svg><div class="cup-ghosts"></div><div class="cup-chips"></div></div>`)
      + `<div class="cup-head"></div><div class="cup-arena" hidden></div></div>`;
    root = box.querySelector('.cup');
    root.classList.toggle('dense', v.size >= 32);
    fit();
    chips.clear(); gridRows.clear(); flights.clear(); gridKey = '';
    cupId = v.id;
    playingKey = ''; resultsFor = ''; lastSwapAt = v.lastSwap ? v.lastSwap.at : 0; lastEnd = v.goEndsAt || 0; acting = false;
    if (mode === 'grid') return;
    const g = geo(v.size);
    const lines = [];
    for (let l = 0; l < g.L; l++) {
      for (let k = 0; k < (v.size >> l); k++) {
        const a = g.node(l, k), b = g.node(l + 1, k >> 1);
        const d = b.side === 'c' ? `M${a.x},${a.y} H${b.x} V${b.y}` : `M${a.x},${a.y} H${(a.x + b.x) / 2} V${b.y} H${b.x}`;
        lines.push(`<path data-n="${l}-${k}" d="${d}"/>`);
      }
    }
    const c = g.node(g.L, 0);
    root.querySelector('.cup-lines').innerHTML = lines.join('');
    root.querySelector('.cup-map').insertAdjacentHTML('beforeend', `<div class="cup-trophy" style="left:${c.x}px;top:${c.y}px">🏆</div>`);
  }

  function fit() {
    if (!root) return;
    root.style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H)})`;
  }
  addEventListener('resize', fit);

  // Everyone in place (moving there if they were somewhere else), the ghosts, the lines walked so far
  function place(v, rounds) {
    const g = geo(v.size);
    const { at, ghosts } = stateOf(v.slots, rounds);
    const people = new Map(v.people.map(p => [p.id, p]));
    const layer = root.querySelector('.cup-chips');
    const champ = v.phase === 'done' && rounds.length === v.total ? rounds[rounds.length - 1][0]?.winner : null;
    for (const [id, el] of chips) if (!at.has(id)) { el.remove(); chips.delete(id); }
    for (const [id, pos] of at) {
      const p = people.get(id);
      if (!p) continue;
      const n = g.node(pos.l, pos.k);
      let el = chips.get(id);
      const h = n.side === 'c' ? Math.max(g.chipH, 90) : g.chipH;
      // the same box moves, also to the other half (a swap across the map): only the 🏆 place is a new, bigger one
      if (el && el.dataset.side !== n.side && n.side !== 'c' && el.dataset.side !== 'c') {
        el.classList.replace('side-' + el.dataset.side, 'side-' + n.side);
        el.dataset.side = n.side;
      }
      if (!el || el.dataset.side !== n.side || +el.dataset.h !== h) {
        el?.remove();
        el = document.createElement('div');
        el.dataset.side = n.side;
        el.dataset.h = h;
        el.className = `cf side-${n.side}`;
        el.append(head(p, Math.round(h * (v.size >= 32 ? .95 : .9))));
        el.insertAdjacentHTML('beforeend', `<div class="cf-info" style="font-size:${g.font}px"><div class="cf-top" style="max-width:${g.chipW - h}px"><div class="cf-name">${esc(p.name)}</div><span class="cf-sw"></span></div><div class="cf-meta"></div></div>`);
        el.style.left = (n.side === 'l' ? n.x - g.chipW / 2 : n.side === 'r' ? n.x + g.chipW / 2 : n.x) + 'px';
        el.style.top = n.y + 'px';
        layer.append(el);
        chips.set(id, el);
      }
      el.style.left = (n.side === 'l' ? n.x - g.chipW / 2 : n.side === 'r' ? n.x + g.chipW / 2 : n.x) + 'px';
      el.style.top = n.y + 'px';
      el.classList.toggle('champ', id === champ);
      el.querySelector('.cf-meta').innerHTML = `${id === champ ? '🏆' : ''}${p.lucky ? ' 🍀' : ''}`;
      el.querySelector('.cf-sw').textContent = ['map', 'go'].includes(v.phase) && p.swaps > 0 ? '🔄' + p.swaps : '';   // swaps left
    }
    root.querySelector('.cup-ghosts').innerHTML = ghosts.map(x => {
      const p = people.get(x.id);
      const n = g.node(x.l, x.k);
      return `<div class="cup-ghost" style="left:${n.x}px;top:${n.y}px;font-size:${g.font}px"><s>${esc(p ? p.name : '')}</s></div>`;
    }).join('');
    const walked = new Set();
    rounds.forEach((ms, l) => ms.forEach((m, k) => {
      if (!m || !m.winner) return;
      walked.add(`${l}-${m.winner === m.a ? 2 * k : 2 * k + 1}`);
    }));
    for (const path of root.querySelectorAll('.cup-lines path')) {
      path.classList.toggle('won', walked.has(path.dataset.n));
      const [l, k] = path.dataset.n.split('-').map(Number);
      path.classList.toggle('bye', l === 0 && !v.slots[k]);   // nobody starts there: no route
    }
  }

  // ── The header: what's on, and the Go for it! countdown ──
  function header(v) {
    const head = root.querySelector('.cup-head');
    let status = '';
    if (v.phase === 'map' && v.rolling) {
      status = `<b>${esc(t('cupRoll', { n: v.people.length }))}</b>`;
    } else if (v.phase === 'map') {
      status = `${esc(t('cupPeople', { n: v.people.length }))}${v.prelim ? `<span class="chip">${esc(t('cupPrelim', v.prelim))}</span>` : ''} · ${esc(t('cupReady'))}`;
    } else if (v.phase === 'go') {
      const words = ['!換', '!swap'].map(w => `<b>${w}</b>`).join(esc(t('cupOr')));
      status = esc(t('cupGo', { words: '\u0000' })).replace('\u0000', words) + `<span class="chip">${esc(t('cupSwaps', { n: v.swaps }))}</span>`;
    } else if (v.phase === 'fight') {
      const r = v.playing ? v.playing.round : v.shown;
      const fights = v.playing?.matches ? v.playing.matches.filter(m => m.fight).length : 0;
      status = v.introducing && !v.playing ? `<b>${esc(t('cupIntro'))}</b>` : v.playing
        ? `<b>${esc(roundName(r, v.total))}</b>${fights && fightNo ? ` · ${esc(t('cupFight', { k: fightNo, n: fights }))}` : ''}`
        : esc(t('cupNext', { round: roundName(r, v.total) }));
    } else status = `<b>${esc(t('cupChampion'))}</b>`;
    if (v.tieFor) status = `<span class="chip">${esc(t('cupTieOn', { n: v.tieFor.place }))}</span> ${status}`;
    head.innerHTML = `<div class="cup-title">🏆 ${esc(v.prize)}<small>${esc(v.giveaway)}</small></div><div class="cup-status">${status}</div>`
      + (v.phase === 'go' || (v.phase === 'map' && !v.rolling) ? legend() : '');   // from the map on, before Go for it! too
    clearInterval(clockTimer);
    root.querySelector('.cup-clock')?.remove();
    if (v.phase === 'go') {
      const el = document.createElement('div');
      el.className = 'cup-clock';
      root.append(el);
      const tick = () => {
        const left = Math.max(0, Math.ceil((v.goEndsAt - serverNow()) / 1000));
        el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        el.classList.toggle('late', left <= 10);
        if (left <= 5 && left > 0 && left !== lastSecond) ctx.sound('tick');
        lastSecond = left;
      };
      tick();
      clockTimer = setInterval(tick, 200);
    }
  }

  function swapFx(s) {
    for (const id of [s.userId, s.other]) {
      const el = id && chips.get(id);
      if (!el) continue;
      el.classList.remove('jump');
      void el.offsetWidth;
      el.classList.add('jump');
    }
    const el = chips.get(s.userId);
    const p = view.people.find(x => x.id === s.userId);
    if (el && p) {
      const toast = document.createElement('div');
      toast.className = 'cf-toast';
      toast.style.left = el.style.left; toast.style.top = el.style.top;
      toast.style.fontSize = Math.max(18, geo(view.size).font) + 'px';
      toast.textContent = t('cupSwapped', { name: p.name });
      root.querySelector('.cup-map').append(toast);
      setTimeout(() => toast.remove(), 1700);
    }
    ctx.sound('tick');
  }

  // ── A fight ──
  function spark(arena, x, y, big) {
    const s = document.createElement('div');
    s.className = 'spark';
    s.style.left = x + 'px'; s.style.top = y + 'px';
    arena.append(s);
    s.animate([{ scale: .2, opacity: 1 }, { scale: big ? 2.4 : 1.4, opacity: 0 }], { duration: big ? 500 : 320, easing: 'ease-out' }).onfinish = () => s.remove();
  }

  function bigFighter(arena, p, chance) {
    const el = document.createElement('div');
    el.className = 'bf';
    const card = document.createElement('div');
    card.className = 'bf-card';
    card.innerHTML = `${chance}<small>${esc(t('cupChance'))}</small>`;   // their chance to win this fight
    el.append(card, head(p, 280, 'idle'));
    el.insertAdjacentHTML('beforeend', `<div class="bf-hp"><i></i></div><div class="bf-name">${esc(p.name)}</div><div class="bf-meta">${esc(t(p.tickets === 1 ? 'cupTicket' : 'cupTickets', { n: p.tickets }))}${p.lucky ? ' 🍀' : ''}</div>`);
    arena.append(el);
    return { el, card, hd: el.querySelector('.hd'), hp: el.querySelector('.bf-hp') };
  }

  function flip(card, html, cls) {
    card.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }], { duration: 160 }).onfinish = () => {
      card.innerHTML = html;
      if (cls) card.classList.add(cls);
      card.animate([{ transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], { duration: 200 });
    };
  }

  const GAP = 210;   // from the centre to each fighter, facing off
  const OS_GAP = 280;   // the same in a one-shot's standoff

  // ── A fight's script: different every fight, the same on a reload (seeded by the match) ──
  function rng(str) {
    let h = 2166136261;
    for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    let a = h >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  }

  // { type, ko (when the knockout lands, as a share of the fight), slot (ms per move), moves: [{ t, by: 'W' | 'L', kind, toW, toL }] }
  // Types: oneSided (an early knockout), seesaw (trading blows), comeback (the winner nearly loses), clash (a head-on collision),
  // oneShot (a samurai standoff and one slash: mode 'still' when the numbers are far apart, else 'circle': a few steps first).
  // Moves: tackle, crit (會心一擊), miss (dodged), combo (two quick ones), clash (both hit), pause (circling).
  // finish (all but oneShot): spin, shatter, twinkle, dust or stomp; far gaps lean to the big ones, the final always gets one.
  // The loser's HP ends at 0 with the knockout; the winner's ends where the type says (full when never hit).
  // hint (from the winner's chance): upset → a comeback; close → trading blows; far → mostly one-sided
  function scriptOf(seed, ms, final, hint) {
    const r = rng(seed);
    const weighted = (o) => { let x = r() * Object.values(o).reduce((a, b) => a + b, 0); for (const [k, w] of Object.entries(o)) if ((x -= w) < 0) return k; return Object.keys(o)[0]; };
    const type = hint === 'upset' ? 'comeback'
      : final || hint === 'close' ? (r() < .5 ? 'seesaw' : 'comeback')
      : hint === 'far' ? weighted({ oneSided: 45, seesaw: 18, clash: 12, oneShot: 25 })
      : weighted({ oneSided: 22, seesaw: 33, comeback: 17, clash: 13, oneShot: 15 });
    if (type === 'oneShot') {
      const mode = hint === 'far' ? 'still' : 'circle';
      const ko = .55 + r() * .08;
      const moves = mode === 'circle' ? [{ t: .3, by: 'W', kind: 'pause' }, { t: .3 + (ko - .3) * .45, by: 'L', kind: 'pause' }] : [];
      return { type, mode, ko, slot: 600, moves, cut: (r() - .5) * 70, seed: r };
    }
    const finish = final ? (r() < .5 ? 'shatter' : 'twinkle')
      : weighted(hint === 'far' ? { spin: 20, shatter: 25, twinkle: 25, stomp: 15, dust: 15 } : { spin: 30, stomp: 20, dust: 20, shatter: 15, twinkle: 15 });
    const ko = type === 'oneSided' ? .5 + r() * .1 : .64 + r() * .14;
    const slot = Math.min(720, Math.max(420, ms * .08));
    const room = Math.max(1, Math.floor((ko - .3) * ms / slot));
    const n = type === 'oneSided' ? Math.min(room, 1 + Math.floor(r() * 3)) : room;
    const moves = [];
    for (let i = 0; i < n; i++) {
      let by;
      if (type === 'oneSided') by = i === 0 && n > 1 && r() < .3 ? 'L' : 'W';
      else if (type === 'comeback') by = i < Math.ceil(n * .6) ? 'L' : 'W';
      else by = r() < .5 ? 'W' : 'L';
      const x = r();
      let kind = 'tackle';
      if (type === 'clash' && i === Math.floor(n / 2)) kind = 'clash';
      else if (x < .1 && n > 3) kind = 'pause';
      else if (x < .24) kind = 'miss';
      else if (x < .38) kind = 'crit';
      else if (x < .5 && slot >= 480) kind = 'combo';
      moves.push({ t: .3 + (ko - .3 - .04) * i / n + r() * .02, by, kind });
    }
    // Who strikes first is a fair coin, whoever wins: viewers read the first blow as a tell (it was the loser's 80% of
    // the time). The side the story doesn't favour opens lightly (a miss or a small hit), then the type plays out.
    const opener = rng(seed + '|first')() < .5 ? 'W' : 'L';
    let first = moves.find(m => m.kind !== 'pause');
    if (!first) { first = moves[0]; first.kind = 'tackle'; }
    if (type === 'comeback' && opener === 'W' && moves.length === 1) {   // one move only: the winner's miss goes before it
      moves.unshift({ by: 'W', kind: 'miss' });
      first = moves[0];
      moves.forEach((m, i) => { m.t = .3 + (ko - .34) * i / moves.length + r() * .02; });
    } else if (first.kind !== 'clash' && first.by !== opener) {
      first.by = opener;
      if (type === 'comeback' || type === 'oneSided') first.kind = r() < .5 ? 'miss' : 'tackle';
    }
    const landsFor = (m, who) => m.kind === 'clash' || (m.by === who && ['tackle', 'crit', 'combo'].includes(m.kind));
    // the loser must land one: on a later move, so the first strike stays the coin's
    const later = () => moves.find(m => m !== first && m.kind !== 'pause') || moves.find(m => m !== first) || (first.by === 'L' ? first : null);
    if (type === 'seesaw' && n > 1 && !moves.some(m => landsFor(m, 'L'))) Object.assign(later() || {}, { by: 'L', kind: 'tackle' });
    if (type === 'comeback' && !moves.some(m => landsFor(m, 'L'))) Object.assign(later() || {}, { by: 'L', kind: 'crit' });
    const weight = (m) => m.kind === 'crit' ? 2.3 : m.kind === 'combo' ? 1.6 : .8 + r() * .5;
    const share = (who, total, key) => {
      const hits = moves.filter(m => landsFor(m, who));
      const w = hits.map(weight);
      const sum = w.reduce((a, b) => a + b, 0);
      hits.forEach((m, i) => { m[key] = total * w[i] / sum; });
      return hits.length;
    };
    const wEnd = { oneSided: 60 + r() * 35, seesaw: 18 + r() * 35, comeback: 4 + r() * 12, clash: 15 + r() * 45 }[type];
    if (!share('W', 100 - (20 + r() * 25), 'toL')) { /* no hits before it: one hit, and out */ }
    share('L', 100 - wEnd, 'toW');
    return { type, ko, slot, moves, finish };
  }

  function setHp(f, v) {
    v = Math.max(0, v);
    f.hp.firstChild.style.width = v + '%';
    f.hp.classList.toggle('mid', v <= 50 && v > 20);
    f.hp.classList.toggle('low', v <= 20);
  }

  function say(arena, f, text, crit) {
    const el = document.createElement('div');
    el.className = 'bf-say' + (crit ? ' crit' : '');
    el.textContent = text;
    el.style.left = f.el.style.left;
    arena.append(el);
    el.animate([
      { opacity: 0, translate: '-50% 20px', scale: .6 }, { opacity: 1, translate: '-50% -30px', scale: 1.1, offset: .25 },
      { opacity: 1, translate: '-50% -50px', scale: 1, offset: .7 }, { opacity: 0, translate: '-50% -80px' },
    ], { duration: 1100, easing: 'ease-out' }).onfinish = () => el.remove();
  }

  // A tackle: wind up, charge in, bounce back. On a hit they're knocked back with a flash (onHit then); a miss
  // overshoots while they hop out of the way. big: the knockout. crit: a harder one.
  function tackle(arena, hit, got, dir, ms, { big = false, crit = false, miss = false, onHit } = {}) {
    const reach = GAP - 140 + (big || crit ? 40 : 0) + (miss ? 120 : 0);
    hit.hd.animate([
      { transform: 'none' },
      { transform: `translateX(${-dir * (big || crit ? 80 : 45)}px) scale(.9)`, offset: .35 },
      { transform: `translateX(${dir * reach}px) scale(1.1) rotate(${dir * (miss ? 25 : 10)}deg)`, offset: .55 },
      { transform: 'none' },
    ], { duration: ms, easing: 'ease-in-out' });
    setTimeout(() => {
      if (miss) {
        got.hd.animate([{ transform: 'none' }, { transform: 'translateY(-130px) scale(.9)' }, { transform: 'none' }], { duration: ms * .6, easing: 'ease-out' });
        say(arena, got, t('cupMiss'));
        ctx.sound('whoosh');
        return;
      }
      got.hd.classList.remove('hurt'); void got.hd.offsetWidth; got.hd.classList.add('hurt');
      if (!big) got.hd.animate([{ transform: 'none' }, { transform: `translateX(${dir * (crit ? 110 : 70)}px) rotate(${dir * (crit ? 30 : 18)}deg)` }, { transform: 'none' }], { duration: ms * .6, easing: 'ease-out' });
      spark(arena, W / 2 + dir * 10, 570, big || crit);
      const k = big ? 18 : crit ? 14 : 8;
      arena.animate([{ translate: '0 0' }, { translate: `${dir * k}px ${k / 2}px` }, { translate: `${-dir * k / 2}px ${-k / 4}px` }, { translate: '0 0' }], { duration: big || crit ? 320 : 180 });
      ctx.sound(big ? 'ko' : crit ? 'crit' : 'hit');
      if (crit) say(arena, got, t('cupCrit'), true);
      if (onHit) onHit();
    }, ms * .55);
  }

  // Both charge at once and meet in the middle
  function clash(arena, a, b, ms, onHit) {
    for (const [f, dir] of [[a, 1], [b, -1]]) {
      f.hd.animate([
        { transform: 'none' }, { transform: `translateX(${-dir * 60}px) scale(.9)`, offset: .35 },
        { transform: `translateX(${dir * (GAP - 140)}px) scale(1.12)`, offset: .55 },
        { transform: `translateX(${-dir * 60}px) rotate(${-dir * 20}deg)`, offset: .75 }, { transform: 'none' },
      ], { duration: ms * 1.3, easing: 'ease-in-out' });
    }
    setTimeout(() => {
      spark(arena, W / 2, 570, true);
      arena.animate([{ scale: 1 }, { scale: 1.03 }, { scale: 1 }], { duration: 260 });
      for (const f of [a, b]) { f.hd.classList.remove('hurt'); void f.hd.offsetWidth; f.hd.classList.add('hurt'); }
      ctx.sound('clash');
      onHit();
    }, ms * 1.3 * .55);
  }

  // Circling: a few steps each way
  function pause(a, b, ms) {
    for (const [f, dir] of [[a, 1], [b, -1]]) {
      f.hd.animate([{ transform: 'none' }, { transform: `translateX(${-dir * 30}px)` }, { transform: `translateX(${dir * 15}px)` }, { transform: 'none' }], { duration: ms * 1.4, easing: 'ease-in-out' });
    }
  }

  // ── The one-shot ──
  // The standoff: the light goes down and both stop moving (at once when 'still', with a leaf going by; after the steps when 'circle')
  function standoff(arena, a, b, S, start, ms, alive) {
    const dark = document.createElement('div');
    dark.className = 'os-dark';
    arena.prepend(dark);
    const from = serverNow() - start;
    dark.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.max(300, S.ko * ms - from), easing: 'ease-in', fill: 'forwards' });
    const still = () => { if (alive()) for (const f of [a, b]) f.hd.classList.remove('idle'); };
    if (S.mode === 'still') {
      still();
      const leaf = document.createElement('div');
      leaf.className = 'os-leaf';
      leaf.textContent = '🍃';
      arena.append(leaf);
      const y = 300 + S.seed() * 120, d = Math.max(1200, (S.ko - .02) * ms - from);
      leaf.animate([
        { left: W + 40 + 'px', top: y + 'px', rotate: '0deg' }, { left: W * .66 + 'px', top: y + 70 + 'px', rotate: '200deg', offset: .35 },
        { left: W * .36 + 'px', top: y + 40 + 'px', rotate: '380deg', offset: .7 }, { left: '-80px', top: y + 130 + 'px', rotate: '560deg' },
      ], { duration: d, easing: 'linear', fill: 'forwards' }).onfinish = () => leaf.remove();
    } else until(start + ms * (S.ko - .1)).then(still);
  }

  // One way through: the winner flashes across past the loser, a beat of stillness, then the loser falls apart along the cut
  async function slash(arena, win, lose, dir, ms, S, alive, onCut) {
    const r = S.seed;
    const wx = W / 2 - dir * OS_GAP, lx = W / 2 + dir * OS_GAP, to = lx + dir * 360;
    const y = 570;   // the heads' middle
    ctx.sound('slash');
    win.el.animate([{ left: wx + 'px' }, { left: to + 'px' }], { duration: 110, easing: 'ease-in', fill: 'forwards' });
    win.el.style.left = to + 'px';
    win.hd.animate([{ transform: `scaleX(1.25) skewX(${-dir * 12}deg)` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    const trail = document.createElement('div');
    trail.className = 'os-trail';
    Object.assign(trail.style, { left: Math.min(wx, to) + 'px', width: Math.abs(to - wx) + 'px', top: y + 'px' });
    arena.append(trail);
    trail.animate([{ opacity: 1, scale: '1 1' }, { opacity: 0, scale: '1 .1' }], { duration: 420, easing: 'ease-out', fill: 'forwards' }).onfinish = () => trail.remove();
    const flash = document.createElement('div');
    flash.className = 'os-flash';
    arena.append(flash);
    flash.animate([{ opacity: .45 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).onfinish = () => flash.remove();
    arena.querySelector('.os-dark')?.animate([{ opacity: 1 }, { opacity: .55 }], { duration: 300, fill: 'forwards' });
    const cut = document.createElement('div');
    cut.className = 'os-cut';
    Object.assign(cut.style, { left: lx + 'px', top: y + 'px', rotate: S.cut + 'deg' });
    arena.append(cut);
    cut.animate([{ scale: '0 1', opacity: 1 }, { scale: '1 1', opacity: 1, offset: .25 }, { scale: '1.1 .4', opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'forwards' }).onfinish = () => cut.remove();
    // the beat: nobody moves
    await sleep(Math.min(750, Math.max(380, ms * .08)));
    if (!alive()) return false;
    onCut();
    ctx.sound('ko');
    pieces(arena, lose, S.cut, r);
    lose.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
    return true;
  }

  // ── Pieces of a head: where it is, cut into shapes, each a copy of the head clipped to its shape ──
  function boxOf(arena, el) {
    const b = el.getBoundingClientRect(), a = arena.getBoundingClientRect(), k = W / a.width;   // the arena may be scaled to fit
    return { x: (b.left - a.left) * k, y: (b.top - a.top) * k, size: b.width * k };
  }
  // A polygon in 0..1, cut by the line through p with normal n
  function split(poly, p, n) {
    const side = q => (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1];
    const A = [], B = [];
    poly.forEach((q, i) => {
      const nx = poly[(i + 1) % poly.length], s1 = side(q), s2 = side(nx);
      (s1 >= 0 ? A : B).push(q);
      if ((s1 >= 0) !== (s2 >= 0)) { const u = s1 / (s1 - s2); const m = [q[0] + (nx[0] - q[0]) * u, q[1] + (nx[1] - q[1]) * u]; A.push(m); B.push(m); }
    });
    return [A, B].filter(x => x.length >= 3);
  }
  const mid = poly => poly.reduce((s, q) => [s[0] + q[0] / poly.length, s[1] + q[1] / poly.length], [0, 0]);
  const polygon = poly => `polygon(${poly.map(q => `${(q[0] * 100).toFixed(2)}% ${(q[1] * 100).toFixed(2)}%`).join(',')})`;
  function copyOf(arena, hd, box, clip, origin) {
    const el = hd.cloneNode(true);
    el.classList.remove('idle', 'hurt');
    el.classList.add('os-piece');
    Object.assign(el.style, { left: box.x + 'px', top: box.y + 'px', clipPath: clip, transformOrigin: origin ? `${origin[0] * 100}% ${origin[1] * 100}%` : '' });
    arena.append(el);
    return el;
  }

  // The loser's head in pieces: the first cut along the blade, then a few more anywhere; each falls to the floor and fades
  function pieces(arena, f, angle, r) {
    const { x: x0, y: y0, size } = boxOf(arena, f.hd);
    const rad = angle * Math.PI / 180, n0 = [-Math.sin(rad), Math.cos(rad)];
    let polys = split([[0, 0], [1, 0], [1, 1], [0, 1]], [.5, .5], n0).map((poly, i) => ({ poly, up: i === 0 ? -1 : 1 }));
    for (let more = 1 + Math.floor(r() * 3); more > 0; more--) {
      const i = Math.floor(r() * polys.length), a2 = r() * Math.PI;
      const c = polys[i].poly.reduce((s, q) => [s[0] + q[0] / polys[i].poly.length, s[1] + q[1] / polys[i].poly.length], [0, 0]);
      const parts = split(polys[i].poly, [c[0] + (r() - .5) * .15, c[1] + (r() - .5) * .15], [Math.cos(a2), Math.sin(a2)]);
      if (parts.length === 2) polys.splice(i, 1, ...parts.map(poly => ({ poly, up: polys[i].up })));
    }
    for (const { poly, up } of polys) {
      const c = mid(poly);
      const el = copyOf(arena, f.hd, { x: x0, y: y0 }, polygon(poly), c);
      // first a slide along the cut (the top half slips off), then a fall to the floor
      const sx = Math.cos(rad) * 26 * -up + n0[0] * 10 * up, sy = Math.sin(rad) * 26 * -up + n0[1] * 10 * up;
      const out = (c[0] - .5) * 140 + (r() - .5) * 60;
      const land = 806 - (y0 + c[1] * size) - 10 + r() * 14;
      const spin = (r() - .5) * 140;
      el.animate([
        { translate: '0 0', rotate: '0deg', opacity: 1 },
        { translate: `${sx}px ${sy}px`, rotate: '0deg', opacity: 1, offset: .22 },
        { translate: `${sx + out * .5}px ${sy + land * .35}px`, rotate: `${spin * .5}deg`, opacity: 1, offset: .45, easing: 'ease-in' },
        { translate: `${sx + out}px ${land}px`, rotate: `${spin}deg`, opacity: 1, offset: .62 },
        { translate: `${sx + out}px ${land}px`, rotate: `${spin}deg`, opacity: 1, offset: .85 },
        { translate: `${sx + out}px ${land}px`, rotate: `${spin}deg`, opacity: 0 },
      ], { duration: 2200, fill: 'forwards' }).onfinish = () => el.remove();
    }
  }

  // ── Finishers: how the loser goes after the last blow (stomp takes the last blow's place) ──
  function finishOff(kind, arena, lose, lx, dir, ms, r, alive) {
    if (kind === 'shatter') return shatter(arena, lose, dir, r, alive);
    if (kind === 'twinkle') return twinkle(arena, lose, lx, dir, alive);
    if (kind === 'dust') return dust(arena, lose, dir, r, alive);
    ctx.sound('whoosh');   // spin: knocked off the overlay
    lose.el.animate([
      { left: lx + 'px', translate: '-50% 0', rotate: '0deg' },
      { left: (lx + dir * 1300) + 'px', translate: '-50% -720px', rotate: `${dir * 900}deg` },
    ], { duration: ms * .14, easing: 'cubic-bezier(.3,.1,.9,.6)', fill: 'forwards' });
  }

  // Cracks spread out from where it hit, then the head bursts into glass shards
  function shatter(arena, f, dir, r, alive) {
    const box = boxOf(arena, f.hd);
    const c = [.5 - dir * .3, .45 + (r() - .5) * .2];   // the side facing the winner
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('fx-crack');
    Object.assign(svg.style, { left: box.x + 'px', top: box.y + 'px', width: box.size + 'px', height: box.size + 'px' });
    const n = 7 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      let a = (i + r() * .6) / n * Math.PI * 2, x = c[0] * 100, y = c[1] * 100;
      const pts = [[x, y]];
      for (let s = 0; s < 4; s++) { a += (r() - .5) * .7; const len = 10 + r() * 16; x += Math.cos(a) * len; y += Math.sin(a) * len; pts.push([x, y]); }
      const line = document.createElementNS(NS, 'polyline');
      line.setAttribute('points', pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' '));
      line.setAttribute('pathLength', '1');
      svg.append(line);
      line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 260 + r() * 140, delay: r() * 60, easing: 'ease-out', fill: 'forwards' });
    }
    arena.append(svg);
    ctx.sound('crack');
    f.hd.classList.remove('idle');
    f.hd.animate([{ translate: '0 0' }, { translate: '-4px 2px' }, { translate: '4px -2px' }, { translate: '-3px 0' }, { translate: '0 0' }], { duration: 300 });
    setTimeout(() => {
      svg.remove();
      if (!alive()) return;
      ctx.sound('shatter');
      let polys = [[[0, 0], [1, 0], [1, 1], [0, 1]]];
      for (let i = 0; i < 4; i++) {   // lines through where it hit: wedges
        const a = r() * Math.PI, p = [c[0] + (r() - .5) * .08, c[1] + (r() - .5) * .08];
        polys = polys.flatMap(poly => split(poly, p, [Math.cos(a), Math.sin(a)]));
      }
      for (let i = 0; i < 3; i++) {   // and a few broken again
        const k = Math.floor(r() * polys.length), a = r() * Math.PI;
        const parts = split(polys[k], mid(polys[k]), [Math.cos(a), Math.sin(a)]);
        if (parts.length === 2) polys.splice(k, 1, ...parts);
      }
      for (const poly of polys) {
        const m = mid(poly);
        const el = copyOf(arena, f.hd, box, polygon(poly), m);
        const vx = m[0] - c[0], vy = m[1] - c[1], d = Math.hypot(vx, vy) || 1, sp = 260 + r() * 380;
        const dx = vx / d * sp + dir * (120 + r() * 160), dy = vy / d * sp - 60, spin = (r() - .5) * 720;
        el.animate([
          { translate: '0 0', rotate: '0deg', opacity: 1 },
          { translate: `${dx * .6}px ${dy * .6}px`, rotate: `${spin * .6}deg`, opacity: 1, offset: .45 },
          { translate: `${dx}px ${dy + 260}px`, rotate: `${spin}deg`, opacity: 0 },
        ], { duration: 1000 + r() * 300, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' }).onfinish = () => el.remove();
      }
      spark(arena, box.x + c[0] * box.size, box.y + c[1] * box.size, true);
      f.el.style.opacity = 0;
    }, 420);
  }

  // Sent up and away, smaller and smaller, until they're a star that twinkles once
  function twinkle(arena, f, lx, dir, alive) {
    ctx.sound('whoosh');
    f.hd.classList.remove('idle');
    f.el.animate([
      { transform: 'none' },
      { transform: `translate(${dir * 40}px, -120px) rotate(${dir * 30}deg) scale(.85)`, offset: .2 },
      { transform: `translate(${dir * 180}px, -470px) rotate(${dir * 540}deg) scale(.04)` },
    ], { duration: 750, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
    setTimeout(() => {
      if (!alive()) return;
      f.el.style.opacity = 0;
      const s = document.createElement('div');
      s.className = 'fx-star';
      s.textContent = '✦';
      Object.assign(s.style, { left: (lx + dir * 180) + 'px', top: '157px' });   // where they went
      arena.append(s);
      ctx.sound('ding');
      s.animate([{ scale: 0, rotate: '0deg' }, { scale: 1.6, rotate: '90deg', offset: .35 }, { scale: 0, rotate: '180deg' }],
        { duration: 700, easing: 'ease-out', fill: 'forwards' }).onfinish = () => s.remove();
    }, 740);
  }

  // Turns grey, then crumbles away on the wind, starting from the winner's side
  function dust(arena, f, dir, r, alive) {
    f.hd.classList.remove('idle');
    f.hd.animate([{ filter: 'none' }, { filter: 'grayscale(1) brightness(1.3)' }], { duration: 350, fill: 'forwards' });
    setTimeout(() => {
      if (!alive()) return;
      const box = boxOf(arena, f.hd), N = 10;
      ctx.sound('dust');
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const cx = (i + .5) / N, cy = (j + .5) / N;
        if (Math.hypot(cx - .5, cy - .5) > .52) continue;   // only what's inside the circle
        const el = copyOf(arena, f.hd, box, `inset(${j * 10}% ${100 - (i + 1) * 10}% ${100 - (j + 1) * 10}% ${i * 10}%)`, [cx, cy]);
        el.style.filter = 'grayscale(1) brightness(1.3)';
        const order = dir > 0 ? cx : 1 - cx;
        const dx = dir * (160 + r() * 260), dy = -(40 + r() * 160);
        el.animate([
          { translate: '0 0', scale: 1, opacity: 1 },
          { translate: `${dx * .4}px ${dy * .3}px`, scale: .8, opacity: .9, offset: .3 },
          { translate: `${dx}px ${dy}px`, scale: .2, opacity: 0 },
        ], { duration: 900 + r() * 400, delay: order * 700 + r() * 150, easing: 'ease-out', fill: 'both' }).onfinish = () => el.remove();
      }
      f.hd.style.visibility = 'hidden';
      f.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: 'forwards' });
    }, 380);
  }

  // The winner jumps and lands on them: flat as a pancake, a wobble, then off on the wind like paper
  async function stomp(arena, win, lose, lx, dir, ms, alive, onHit) {
    const dx = dir * 2 * GAP, up = Math.min(560, ms * .08), hold = Math.min(450, ms * .06);
    win.hd.classList.remove('idle'); lose.hd.classList.remove('idle');
    win.el.animate([
      { transform: 'none' },
      { transform: `translate(${-dir * 30}px, 20px) scale(1.05, .9)`, offset: .15 },
      { transform: `translate(${dx * .5}px, -380px) rotate(${dir * 20}deg)`, offset: .6 },
      { transform: `translate(${dx}px, -50px)` },
    ], { duration: up, easing: 'ease-in-out', fill: 'forwards' });
    await sleep(up); if (!alive()) return false;
    onHit();
    lose.hd.style.transformOrigin = '50% 100%';
    lose.hd.animate([{ transform: 'none' }, { transform: 'scale(1.55, .18)' }], { duration: 90, easing: 'ease-out', fill: 'forwards' });
    spark(arena, lx, 700, true);
    arena.animate([{ translate: '0 0' }, { translate: '0 16px' }, { translate: '0 -6px' }, { translate: '0 0' }], { duration: 320 });
    ctx.sound('thud');
    for (const x of lose.el.querySelectorAll('.bf-hp, .bf-name, .bf-meta, .bf-card')) x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
    await sleep(hold); if (!alive()) return false;
    win.el.animate([{ transform: `translate(${dx}px, -50px)` }, { transform: `translate(${dx * .5}px, -200px)`, offset: .5 }, { transform: 'none' }],
      { duration: up * .9, easing: 'ease-in-out', fill: 'forwards' });
    lose.hd.animate([
      { transform: 'scale(1.55, .18)' }, { transform: 'scale(1.3, .3)', offset: .12 }, { transform: 'scale(1.6, .14)', offset: .22 }, { transform: 'scale(1.45, .2)', offset: .3 },
      { transform: `translate(${dir * 160}px, -160px) rotate(${dir * 40}deg) scale(1.45, .2)`, offset: .5 },
      { transform: `translate(${dir * 420}px, -60px) rotate(${-dir * 30}deg) scale(1.45, .2)`, offset: .7 },
      { transform: `translate(${dir * 900}px, -320px) rotate(${dir * 80}deg) scale(1.45, .2)` },
    ], { duration: 1700, easing: 'ease-in-out', fill: 'forwards' });
    setTimeout(() => { if (alive()) ctx.sound('whoosh'); }, 500);
    return true;
  }

  async function fight(v, m, start, ms, people, final, alive) {
    const arena = root.querySelector('.cup-arena');
    const map = root.querySelector('.cup-map');
    const at = x => until(start + ms * x);
    const A = people.get(m.a), B = people.get(m.b);
    const winA = m.winner === m.a;
    arena.hidden = false;
    arena.innerHTML = `<div class="floor"></div><div class="vs">VS</div>`;
    const a = bigFighter(arena, A, pct(A.tickets, B.tickets));
    const b = bigFighter(arena, B, pct(B.tickets, A.tickets));
    map.classList.add('dim');
    arena.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms * .08, fill: 'forwards' });
    const enter = (f, from, to) => f.el.animate([{ left: from + 'px' }, { left: to + 'px' }], { duration: ms * .12, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    enter(a, -250, W / 2 - 420);
    enter(b, W + 250, W / 2 + 420);
    await at(.16); if (!alive()) return;
    // the fight, as its script says
    const W_ = winA ? A : B, L_ = winA ? B : A, pw = chanceOf(W_.tickets, L_.tickets);
    const hint = W_.tickets < L_.tickets ? 'upset' : pw <= .55 ? 'close' : pw >= .65 ? 'far' : null;
    const S = scriptOf(`${m.a}|${m.b}|${start}`, ms, final, hint);
    const gap = S.type === 'oneShot' ? OS_GAP : GAP;   // a samurai standoff keeps its distance
    // face off
    const dash = (f, from, to) => f.el.animate([{ left: from + 'px' }, { left: to + 'px' }], { duration: ms * .09, easing: 'ease-in', fill: 'forwards' });
    dash(a, W / 2 - 420, W / 2 - gap);
    dash(b, W / 2 + 420, W / 2 + gap);
    a.el.style.left = (W / 2 - gap) + 'px';
    b.el.style.left = (W / 2 + gap) + 'px';
    arena.querySelector('.vs').animate([{ opacity: 1 }, { opacity: 0, scale: 2 }], { duration: ms * .09, fill: 'forwards' });
    const side = { W: winA ? a : b, L: winA ? b : a };
    const dirOf = { W: winA ? 1 : -1, L: winA ? -1 : 1 };
    const hp = { W: 100, L: 100 };
    const hurt = (who, d) => { hp[who] -= d || 0; setHp(side[who], hp[who]); };
    const each = Math.min(650, S.slot * .9);
    if (S.type === 'oneShot') standoff(arena, a, b, S, start, ms, alive);
    for (const mv of S.moves) {
      await at(mv.t); if (!alive()) return;
      const other = mv.by === 'W' ? 'L' : 'W';
      const dmg = mv.by === 'W' ? mv.toL : mv.toW;
      if (mv.kind === 'pause') pause(a, b, each);
      else if (mv.kind === 'clash') clash(arena, a, b, each, () => { hurt('W', mv.toW); hurt('L', mv.toL); });
      else if (mv.kind === 'combo') {
        tackle(arena, side[mv.by], side[other], dirOf[mv.by], each * .55, { onHit: () => hurt(other, dmg * .5) });
        setTimeout(() => { if (alive()) tackle(arena, side[mv.by], side[other], dirOf[mv.by], each * .55, { onHit: () => hurt(other, dmg * .5) }); }, each * .5);
      } else tackle(arena, side[mv.by], side[other], dirOf[mv.by], each, { crit: mv.kind === 'crit', miss: mv.kind === 'miss', onHit: () => hurt(other, dmg) });
    }
    // the knockout
    await at(S.ko); if (!alive()) return;
    const [win, lose] = [side.W, side.L];
    const loser = winA ? B : A;
    const dir = dirOf.W;
    const lx = W / 2 + dir * gap;
    if (S.type === 'oneShot') {
      if (!await slash(arena, win, lose, dir, ms, S, alive, () => hurt('L', 100))) return;
    } else if (S.finish === 'stomp') {
      if (!await stomp(arena, win, lose, lx, dir, ms, alive, () => hurt('L', 100))) return;
    } else {
      const blow = Math.min(800, ms * .1);
      tackle(arena, win, lose, dir, blow, { big: true, onHit: () => hurt('L', 100) });
      await sleep(blow * .55); if (!alive()) return;
      finishOff(S.finish, arena, lose, lx, dir, ms, rng(`${m.a}|${m.b}|${start}|fx`), alive);
    }
    const num = document.createElement('div');
    num.className = 'bf-num';
    num.style.left = lx + 'px';
    if (S.type === 'oneShot' || !['spin', 'twinkle'].includes(S.finish)) num.style.top = '290px';   // above what's still there
    num.innerHTML = `<s>${pct(L_.tickets, W_.tickets)}</s><small>${esc(loser.name)}</small>`;
    arena.append(num);
    num.animate([{ opacity: 0, scale: .4 }, { opacity: 1, scale: 1.15 }, { opacity: 1, scale: 1 }], { duration: 420, easing: 'ease-out' });
    // the winner goes on
    await at(Math.min(.86, S.ko + (S.type === 'oneShot' || S.finish === 'stomp' ? .2 : .12))); if (!alive()) return;
    win.hd.classList.add('win');
    win.el.animate([{ translate: '-50% 0' }, { translate: '-50% -40px' }, { translate: '-50% 0' }, { translate: '-50% -24px' }, { translate: '-50% 0' }], { duration: ms * .12 });
    if (hint === 'upset') say(arena, win, t('cupUpset'), true);
    if (final && people.get(m.winner).lucky) {   // 🍀 already won: the prize goes on down the line
      flip(win.card, `🍀<small>${esc(t('cupChampLucky'))}</small>`, 'gold');
      ctx.sound('lucky');
      cheer = true;
    } else if (final) {   // a tie breaker's final: the place it was for
      flip(win.card, `🏆<small>${esc(v.tieFor ? t('cupPlace', { n: v.tieFor.place }) : t('cupChampion'))}</small>`, 'gold');
      ctx.sound('win');
      ctx.confetti();
    } else win.card.classList.add('shown');
    await at(.93); if (!alive()) return;
    arena.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms * .07, fill: 'forwards' });
    map.classList.remove('dim');
    await at(1); if (!alive()) return;
    arena.hidden = true;
    arena.innerHTML = '';
  }

  // A round, as the server plays it: byes move on, then each fight in turn
  async function playRound(v) {
    const my = ++run;
    acting = true;
    const alive = () => my === run && ctx.alive();
    const P = v.playing;
    const people = new Map(v.people.map(p => [p.id, { ...p }]));
    const vv = { ...v, people: [...people.values()] };
    const rounds = v.rounds.map(r => r.slice());
    const cur = [];
    rounds.push(cur);
    fightNo = 0;
    P.matches.forEach((m, k) => { if (!m.fight) cur[k] = m; });
    place(vv, rounds);
    const fights = P.matches.map((m, k) => ({ m, k })).filter(x => x.m.fight);
    const last = P.round === v.total - 1;
    const resolve = ({ m, k }) => {
      cur[k] = m;
    };
    await until(P.startedAt + P.byesMs);
    for (let i = 0; i < fights.length; i++) {
      if (!alive()) return;
      const start = P.startedAt + P.byesMs + i * P.ms;
      fightNo = i + 1;
      header({ ...v, playing: P });
      if (serverNow() > start + P.ms - 400) { resolve(fights[i]); continue; }   // opened late: already fought
      await until(start);
      if (!alive()) return;
      await fight(vv, fights[i].m, start, P.ms, people, last && i === fights.length - 1, alive);
      if (!alive()) return;
      resolve(fights[i]);
      if (last && i === fights.length - 1) vv.phase = 'done';
      place(vv, rounds);
    }
    place(vv, rounds);
    acting = false;
    if (view && view.id === v.id && !view.playing) settle(view);
  }

  // ── The entry roll on Start: everyone with their tickets, most first, rolling up; then the map ──
  let rollFor = '', rollEl = null;
  function roll(v) {
    const R = v.roll, my = run;
    rollFor = v.id + ':' + R.at;
    const people = [...v.people].sort((a, b) => b.tickets - a.tickets || String(a.name).localeCompare(String(b.name)));
    const el = document.createElement('div');
    el.className = 'cup-roll';
    const cols = document.createElement('div');
    cols.className = 'cr-cols';
    cols.style.setProperty('--cw', Math.min(440, Math.floor((W - 80 - (R.cols - 1) * 40) / R.cols)) + 'px');
    for (let c = 0; c < R.cols; c++) {   // most first, across each line: left, right, left, right…
      const col = document.createElement('div');
      col.className = 'cr-col';
      for (const p of people.filter((_, i) => i % R.cols === c)) {
        const row = document.createElement('div');
        row.className = 'cr-row';
        row.append(head(p, 42));
        row.insertAdjacentHTML('beforeend', `<span class="nm">${esc(p.name)}${p.lucky ? ' 🍀' : ''}</span>`
          + `<span class="tk">${p.tickets}<small>${esc(t('cupRollTickets'))}</small></span>`);
        col.append(row);
      }
      cols.append(col);
    }
    el.append(cols);
    root.append(el);
    rollEl = el;
    root.querySelector('.cup-map, .cup-grid')?.classList.add('dim');
    const viewH = H - 150;
    const anim = cols.animate([{ transform: `translateY(${viewH}px)` }, { transform: `translateY(${-cols.scrollHeight}px)` }],
      { duration: R.ms, easing: 'linear', fill: 'forwards' });
    anim.currentTime = Math.max(0, Math.min(R.ms, serverNow() - R.at));   // opened mid-way: where it is now
    anim.finished.then(() => { if (my === run && rollEl === el) endRoll(); }, () => {});
  }

  function endRoll() {
    const el = rollEl;
    rollEl = null;
    if (!el) return;
    el.classList.add('out');
    root?.querySelector('.cup-map, .cup-grid')?.classList.remove('dim');
    setTimeout(() => el.remove(), 400);
  }

  // ── The players’ intro: everyone on the map in turn, as big cards going by; then the map shows what it showed ──
  let introFor = '', introEl = null;
  function intro(v) {
    const I = v.intro, my = run;
    introFor = v.id;
    root.querySelector('.cup-map').classList.add('dim');
    const el = document.createElement('div');
    el.className = 'cup-intro';
    const strip = document.createElement('div');
    strip.className = 'ci-strip';
    for (const c of I.cards) {
      const x = document.createElement('div');
      x.className = 'ci' + (I.prelim ? '' : ' plain');
      x.append(head(c, I.prelim ? 150 : 110));
      x.insertAdjacentHTML('beforeend', `<div class="ci-name">${esc(c.name)}${c.lucky ? ' 🍀' : ''}</div>`
        + `<div class="ci-tk">${esc(t(c.tickets === 1 ? 'cupTicket' : 'cupTickets', { n: c.tickets }))}</div>`);
      if (I.prelim) {
        if (c.beat.length) {
          const list = document.createElement('div');
          list.className = 'ci-beat';
          for (const b of c.beat) {
            const row = document.createElement('div');
            row.className = 'ci-b';
            row.append(head(b, 44));
            row.insertAdjacentHTML('beforeend', `<span>${esc(b.name)}</span>`);
            list.append(row);
          }
          x.append(list);
        }
        if (!c.beat.length) x.insertAdjacentHTML('beforeend', `<div class="ci-tag bye">${esc(t('cupBye'))}</div>`);
      }
      strip.append(x);
    }
    el.append(strip);
    root.append(el);
    introEl = el;
    const width = strip.scrollWidth;
    const anim = strip.animate([{ transform: `translateX(${W}px)` }, { transform: `translateX(${-width}px)` }],
      { duration: I.ms, easing: 'linear', fill: 'forwards' });
    anim.currentTime = Math.max(0, Math.min(I.ms, serverNow() - I.at));   // opened mid-way: where it is now
    if (serverNow() < I.at + 600) ctx.sound('whoosh');
    anim.finished.then(() => { if (my === run && introEl === el) endIntro(); }, () => {});
  }

  function endIntro() {
    const el = introEl;
    introEl = null;
    if (!el) return;
    el.classList.add('out');
    if (!view || view.phase !== 'done') root?.querySelector('.cup-map')?.classList.remove('dim');
    setTimeout(() => el.remove(), 400);
  }

  // ── More than 32: the grid of pairs (Go for it! on the whole field), and the preliminary played on it ──
  const gridRows = new Map();   // userId → their row in the grid
  let gridSlots = [];           // the rows, place by place (byes too)
  const flights = new Map();    // userId → { dx, dy, at }: a swap's flight under way
  let gridKey = '';
  function gridGeo(pairs) {
    const cols = 8, rows = Math.ceil(pairs / cols), gx = 12, gy = rows > 4 ? 6 : 14, top = 200;   // under the header and its legend
    const w = (W - 40 - (cols - 1) * gx) / cols, h = (H - top - 14 - (rows - 1) * gy) / rows;
    const row = Math.floor((h - 12) / 2);
    const one = row < 50;   // 64 pairs: name and number on one line, so both can be bigger
    return { w, h, row, one, name: one ? Math.round(row * .5) : Math.min(24, Math.round(row * .3)), tag: one ? Math.round(row * .55) : Math.min(30, Math.round(row * .36)),
      at: i => ({ x: 20 + (i % cols) * (w + gx), y: top + Math.floor(i / cols) * (h + gy) }) };
  }
  // line: the places of this round (a pair per card); people: id → { name, avatar, lucky }
  function gridBuild(line, people) {
    const layer = root.querySelector('.cup-grid');
    layer.innerHTML = '';
    gridRows.clear();
    const g = gridGeo(line.length / 2);
    layer.classList.toggle('one', g.one);
    const cards = [];
    for (let i = 0; i < line.length / 2; i++) {
      const { x, y } = g.at(i);
      const c = document.createElement('div');
      c.className = 'pc';
      c.style.cssText = `left:${x}px;top:${y}px;width:${g.w}px;height:${g.h}px;--row:${g.row}px`;
      for (const side of [0, 1]) {
        if (side) c.insertAdjacentHTML('beforeend', '<div class="pc-vs"></div>');
        const id = line[2 * i + side];
        const p = id && people.get(id);
        const r = document.createElement('div');
        r.className = 'pp' + (p ? '' : ' bye');
        if (p) {
          r.append(head(p, Math.round(g.row * .88)));
          gridRows.set(id, r);
        }
        r.dataset.slot = 2 * i + side;
        r.insertAdjacentHTML('beforeend', `<div class="pp-info"><div class="pp-name" style="font-size:${g.name}px">${esc(p ? p.name : t('cupBye'))}${p && p.lucky ? ' 🍀' : ''}</div>`
          + `<div class="pp-meta" style="font-size:${g.tag}px"></div></div>`);
        c.append(r);
      }
      layer.append(c);
      cards.push(c);
    }
    gridSlots = [...layer.querySelectorAll('.pp')];
    return cards;
  }
  const gridMeta = (id, html) => { const r = gridRows.get(id); if (r) r.querySelector('.pp-meta').innerHTML = html; };

  // Go for it! on the whole field: everyone where they are, with their swaps left. After a swap, the ones who moved
  // fly from their old place to the new one (the grid is built anew, then each row starts where it was)
  function gridSettle(v) {
    const key = v.slots.join(',');
    if (key !== gridKey) {
      // where each one was: their place before (the layout, not where an animation shows them now)
      const was = gridKey ? new Map(gridKey.split(',').map((id, i) => [id, i]).filter(([id]) => id)) : null;
      gridKey = key;
      gridBuild(v.slots, new Map(v.people.map(p => [p.id, p])));
      const now = performance.now();
      if (was) for (const [id, r] of gridRows) {
        const from = was.get(id), to = +r.dataset.slot;
        const f = flights.get(id);
        if (from !== undefined && from !== to) {   // moved: fly from the old place
          const a = posOf(gridSlots[from]), b = posOf(r);
          flights.set(id, { dx: a.x - b.x, dy: a.y - b.y, at: now });
          flyRow(r, a.x - b.x, a.y - b.y, 0);
        } else if (f && now - f.at < FLY_MS) flyRow(r, f.dx, f.dy, now - f.at);   // still in the air: carry on
        else flights.delete(id);
      }
    }
    for (const p of v.people) gridMeta(p.id, ['map', 'go'].includes(v.phase) && p.swaps > 0 ? `<span class="pp-sw">🔄${p.swaps}</span>` : '');
  }

  // A place's top-left in the grid, by the layout (offset*: transforms don't count)
  const posOf = r => ({ x: r.offsetParent.offsetLeft + r.offsetLeft, y: r.offsetParent.offsetTop + r.offsetTop });
  // A row flying in from (dx, dy) away: lifted and bigger halfway, landing in its new place. elapsed: picked up
  // part way (the grid was built again while it flew)
  const FLY_MS = 1100;
  function flyRow(r, dx, dy, elapsed = 0) {
    const card = r.closest('.pc');
    card.style.zIndex = 6;
    r.classList.add('flying');
    const lift = -Math.min(90, 30 + Math.hypot(dx, dy) * .08);
    const anim = r.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(1)` },
      { transform: `translate(${dx / 2}px, ${dy / 2 + lift}px) scale(1.4)`, offset: .5 },
      { transform: 'translate(0, 0) scale(1)' },
    ], { duration: FLY_MS, easing: 'cubic-bezier(.45, 0, .25, 1)' });
    anim.currentTime = elapsed;
    anim.onfinish = () => { r.classList.remove('flying'); card.style.zIndex = ''; };
  }

  function gridSwapFx(s) {
    const r = gridRows.get(s.userId);
    const p = view.people.find(x => x.id === s.userId);
    if (r && p) {
      const card = r.closest('.pc'), at = r.getBoundingClientRect(), base = root.getBoundingClientRect(), k = base.width / W;
      const toast = document.createElement('div');
      toast.className = 'cf-toast';
      toast.style.left = ((at.left + at.width / 2 - base.left) / k) + 'px';
      toast.style.top = ((at.top - base.top) / k + 10) + 'px';
      toast.style.fontSize = '20px';
      toast.textContent = t('cupSwapped', { name: p.name });
      toast.style.animationDelay = (FLY_MS * .8) + 'ms';   // where they land, as they land
      toast.style.opacity = 0;
      root.append(toast);
      setTimeout(() => { toast.style.opacity = ''; card.classList.add('on'); }, FLY_MS * .8);
      setTimeout(() => { toast.remove(); card.classList.remove('on'); }, FLY_MS * .8 + 1700);
    }
    ctx.sound('whoosh');
    setTimeout(() => ctx.sound('tick'), FLY_MS * .9);
  }

  // The preliminary, as the server times it: 8 fights at a time, a short tackle each. Each row shows its chance; the loser
  // greys out with theirs struck through, and 「爆冷！」 when the one with fewer tickets wins
  async function playPrelim(v) {
    const my = ++run;
    acting = true;
    const alive = () => my === run && ctx.alive();
    const P = v.prelimShow;
    const people = new Map(P.people.map(p => [p.id, p]));
    const total = Math.log2(P.size);
    const tk = id => people.get(id).tickets;
    const decide = (m, card, still) => {
      const loser = m.winner === m.a ? m.b : m.a;
      gridMeta(loser, `<span class="pp-tag"><s>${pct(tk(loser), tk(m.winner))}</s></span>`);
      if (tk(m.winner) < tk(loser)) gridRows.get(m.winner)?.insertAdjacentHTML('beforeend', `<span class="pp-up">${esc(t('cupUpset'))}</span>`);
      const lr = gridRows.get(loser);
      if (lr) {
        if (!still) lr.animate([{ translate: '0 0' }, { translate: '-6px 0' }, { translate: '6px 0' }, { translate: '0 0' }], { duration: 260 });
        lr.classList.add('lost');
      }
      if (still) card.classList.remove('on');
    };
    let line = P.slots;
    for (let r = 0; r < P.rounds.length; r++) {
      const ms = P.rounds[r];
      const fights = ms.map((m, k) => ({ m, k })).filter(x => x.m.fight);
      const end = P.at + Math.max(...fights.map(x => x.m.at)) + P.batchMs;
      if (r < P.rounds.length - 1 && serverNow() > end) {   // opened late: this round is over already
        line = ms.map(m => m.winner);
        continue;
      }
      const cards = gridBuild(line, people);
      prelimHeader(v, r, total);
      ms.forEach((m, k) => {
        if (!m.fight) {
          cards[k].classList.add('dim');   // a bye: on to the next round
          return gridMeta(m.winner, `<span class="pp-sw">${esc(t('cupBye'))}</span>`);
        }
        gridMeta(m.a, `<span class="pp-tag">${pct(tk(m.a), tk(m.b))}</span>`);   // each one's chance in this fight
        gridMeta(m.b, `<span class="pp-tag">${pct(tk(m.b), tk(m.a))}</span>`);
      });
      if (r) {
        const grid = root.querySelector('.cup-grid');
        grid.classList.add('fade');
        void grid.offsetWidth;
        grid.classList.remove('fade');
      }
      const batches = [...new Set(fights.map(x => x.m.at))];
      for (const at of batches) {
        const list = fights.filter(x => x.m.at === at);
        if (serverNow() > P.at + at + P.batchMs - 300) { list.forEach(x => decide(x.m, cards[x.k], true)); continue; }
        await until(P.at + at);
        if (!alive()) return;
        list.forEach((x, i) => gridFight(cards[x.k], x.m, i * 110, alive, decide));
        setTimeout(() => { if (alive()) ctx.sound('hit'); }, 850);
        await until(P.at + at + P.batchMs);
        if (!alive()) return;
      }
      line = ms.map(m => m.winner);
      if (r < P.rounds.length - 1) {
        root.querySelector('.cup-grid').classList.add('fade');
        await sleep(450);
        if (!alive()) return;
        ctx.sound('whoosh');
      }
    }
    acting = false;
  }

  async function gridFight(card, m, delay, alive, decide) {
    await sleep(delay);
    if (!alive()) return;
    const [ra, rb] = card.querySelectorAll('.pp');
    card.classList.add('on');
    const tackle = d => [{ translate: '0 0' }, { translate: `0 ${d}px` }, { translate: '0 0' }, { translate: `0 ${d * 1.6}px` }, { translate: '0 0' }];
    ra.animate(tackle(6), { duration: 760, delay: 120, easing: 'ease-in-out' });
    rb.animate(tackle(-6), { duration: 760, delay: 120, easing: 'ease-in-out' });
    await sleep(760);
    if (!alive()) return;
    spark(card, card.offsetWidth / 2, card.offsetHeight / 2, false);
    decide(m, card, false);
    await sleep(1500);
    card.classList.remove('on');
  }

  function prelimHeader(v, r, total) {
    clearInterval(clockTimer);
    root.querySelector('.cup-clock')?.remove();
    root.querySelector('.cup-head').innerHTML = `<div class="cup-title">🏆 ${esc(v.prize)}<small>${esc(v.giveaway)}</small></div>`
      + `<div class="cup-status"><span class="chip">${esc(t('cupPrelim', v.prelim))}</span> <b>${esc(roundName(r, total))}</b></div>`;
  }

  // ── The results ──
  const rowsOf = v => v.results.map(r => `<div class="row${r.lucky ? ' lucky' : ''}${r.forfeit ? ' forfeit' : ''}${r.tie ? ' tie' : ''}"><span class="n">${esc(t('cupPlace', { n: r.place }))}</span>`
    + `<span class="w">${esc(r.name)}${r.lucky ? `<small>${esc(t('cupSkipped'))}</small>` : r.tie ? `<small>${esc(t('cupTieWait'))}</small>` : ''}</span></div>`).join('');
  function results(v) {
    const key = v.id + JSON.stringify(v.results);   // again when it changes (a tie settled, a forfeit)
    if (resultsFor === key) return;
    const again = !!resultsFor;
    resultsFor = key;
    root.querySelector('.cup-results')?.remove();
    const champ = v.people.find(p => p.id === v.results[0]?.id) || {};
    const el = document.createElement('div');
    el.className = 'cup-results';
    if (v.results[0]?.lucky) return luckyResults(v, champ, el, again);
    el.innerHTML = `<div class="cr-champ"><div class="tag">${esc(t('cupChampion'))}</div></div><div class="cr-list">${rowsOf(v)}</div>`;
    const c = el.querySelector('.cr-champ');
    c.append(head(champ, 200, 'win idle'));
    c.insertAdjacentHTML('beforeend', `<div class="who">${esc(champ.name || '')}</div><div class="num">${champ.tickets ? esc(t(champ.tickets === 1 ? 'cupTicket' : 'cupTickets', { n: champ.tickets })) : ''}</div>`);
    root.append(el);
    root.querySelector('.cup-map').classList.add('dim');
    if (!again) el.animate([{ opacity: 0, scale: .85 }, { opacity: 1, scale: 1 }], { duration: 500, easing: 'cubic-bezier(.2,.9,.25,1.2)' });
  }

  // The champion already won: the ones the prize goes to, in front
  function luckyResults(v, champ, el, again) {
    const won = v.results.filter(r => !r.lucky && !r.forfeit && !r.tie).slice(0, v.winners);
    el.innerHTML = `<div class="cr-champ"><div class="tag">${esc(t('cupPrizeTo'))}</div><div class="cr-win"></div>`
      + `<div class="gone">🍀 ${esc(t('cupChampLucky'))}: ${esc(champ.name || '')}</div></div><div class="cr-list">${rowsOf(v)}</div>`;
    const row = el.querySelector('.cr-win');
    for (const r of won) {
      const x = document.createElement('div');
      x.append(head(r, won.length > 2 ? 110 : 150, 'win idle'));
      x.insertAdjacentHTML('beforeend', `<span>${esc(r.name)}</span>`);
      row.append(x);
    }
    root.append(el);
    root.querySelector('.cup-map').classList.add('dim');
    if (!again) el.animate([{ opacity: 0, scale: .85 }, { opacity: 1, scale: 1 }], { duration: 500, easing: 'cubic-bezier(.2,.9,.25,1.2)' });
    if (cheer) { cheer = false; ctx.sound('win'); ctx.confetti(); }
  }

  // Not playing a round: everything as the server says it is
  function settle(v) {
    if (mode === 'grid') return gridSettle(v);
    place(v, v.rounds);
    if (v.phase === 'done' && v.results) results(v);
  }

  function show(b, v, c) {
    box = b; ctx = c; offset = v.now - Date.now();
    const fresh = !root || cupId !== v.id || !box.contains(root) || mode !== (gridOn(v) ? 'grid' : 'map');
    tiers = tiersOf(v.prelimShow ? v.prelimShow.people : v.people);
    if (fresh) { run++; build(v); }   // another map (a tie breaker's, or back from it): what the old one was acting out stops
    const prevView = view;
    view = v;
    if (v.phase === 'go' && lastEnd && v.goEndsAt > lastEnd && !fresh) {
      const x = document.createElement('div');
      x.className = 'cup-extra';
      x.textContent = t('cupExtra');
      root.append(x);
      setTimeout(() => x.remove(), 1300);
    }
    lastEnd = v.goEndsAt || 0;
    if (v.prelimShow) {   // the preliminary on stream: it plays by the server's clock to its end
      const key = v.id + ':pre:' + v.prelimShow.at;
      if (key !== playingKey) { playingKey = key; playPrelim(v); }
      return;
    }
    if (v.roll && rollFor !== v.id + ':' + v.roll.at) roll(v);
    else if (!v.rolling && rollEl) endRoll();   // over, or Go for it! / skipped
    if (v.intro && introFor !== v.id) intro(v);
    else if (!v.introducing && introEl) endIntro();   // over, or skipped
    if (v.playing && v.playing.matches) {
      const key = v.id + ':' + v.playing.round + ':' + v.playing.startedAt;
      header(v);
      if (key !== playingKey) { playingKey = key; playRound(v); }
      return;
    }
    header(v);
    if (acting) return;   // the round's last fight is still on: it settles when done
    settle(v);
    if (v.lastSwap && v.lastSwap.at !== lastSwapAt) {
      if (!fresh && prevView) (mode === 'grid' ? gridSwapFx : swapFx)(v.lastSwap);
      lastSwapAt = v.lastSwap.at;
    }
  }

  function stop() {
    run++;
    acting = false;
    clearInterval(clockTimer);
    cupId = null; view = null; root = null; introFor = ''; introEl = null; rollFor = ''; rollEl = null; mode = '';
    chips.clear(); gridRows.clear(); gridKey = '';
    if (box) box.innerHTML = '';
  }

  window.GiveawayCup = { show, stop };
})();
