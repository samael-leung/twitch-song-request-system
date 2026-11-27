// overlay/giveaway-games/reel.js — 🎰 Reel: names scroll like a slot machine, slow down and stop with the
// winner in the middle. Works for any number of people; one with more tickets shows up more often.
// The rule for every game: play(box, round, ctx) lands on round.winner (picked by the server) and resolves.
// ctx: random() (seeded: decoration only), tick() (a click per name passing), alive() (false = stopped).
(function () {
  const ROW = 120;      // px per name
  const SHOWN = 5;      // names in the window; the middle one wins

  function weighted(entries, random) {
    const total = entries.reduce((n, e) => n + e.tickets, 0);
    let x = random() * total;
    for (const e of entries) { if (x < e.tickets) return e; x -= e.tickets; }
    return entries[entries.length - 1];
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  GiveawayGames.register({
    id: 'reel',
    maxPeople: Infinity,
    play(box, round, ctx) {
      const winner = round.entries.find(e => e.id === round.winner) || { name: round.name };
      // enough names for the time it spins; the winner near the end, a few more after it
      const count = Math.max(30, Math.round(round.ms / 1000 * 9));
      const target = count - 3;
      const names = Array.from({ length: count }, (_, i) => i === target ? winner : weighted(round.entries, ctx.random));
      box.innerHTML = `<style>
          .reel { position: relative; width: 1100px; height: ${ROW * SHOWN}px; overflow: hidden; border-radius: 18px;
            background: var(--bg-panel); border: 3px solid var(--border); box-shadow: 0 0 40px rgba(var(--glow-rgb), calc(.4 * var(--glow-k))); }
          .reel-strip { position: absolute; left: 0; right: 0; top: 0; will-change: transform; }
          .reel-row { height: ${ROW}px; display: flex; align-items: center; justify-content: center; font-size: 64px; color: var(--text);
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 40px; }
          .reel-row.win { color: var(--title); font-weight: 700; }
          .reel-mark { position: absolute; left: 0; right: 0; top: ${ROW * 2}px; height: ${ROW}px; border-top: 4px solid var(--accent); border-bottom: 4px solid var(--accent);
            background: rgba(var(--accent-rgb), .12); pointer-events: none; }
          .reel-fade { position: absolute; inset: 0; pointer-events: none;
            background: linear-gradient(rgba(var(--panel-rgb), .95), transparent 30%, transparent 70%, rgba(var(--panel-rgb), .95)); }
        </style>
        <div class="reel"><div class="reel-strip">${names.map((n, i) => `<div class="reel-row${i === target ? ' win' : ''}">${esc(n.name)}</div>`).join('')}</div>
        <div class="reel-mark"></div><div class="reel-fade"></div></div>`;
      const strip = box.querySelector('.reel-strip');
      const end = (target - 2) * ROW;   // the winner's row in the middle of the window
      const ease = (p) => 1 - Math.pow(1 - p, 4);   // fast, then slowing down
      return new Promise((resolve) => {
        const start = performance.now();
        let lastRow = 0;
        (function frame(now) {
          if (!ctx.alive()) return resolve();
          const p = Math.min(1, (now - start) / round.ms);
          const y = end * ease(p);
          strip.style.transform = `translateY(${-y}px)`;
          const row = Math.floor(y / ROW);
          if (row !== lastRow) { lastRow = row; ctx.tick(); }
          if (p < 1) return requestAnimationFrame(frame);
          box.dataset.landed = names[Math.round(y / ROW) + 2].id || '';   // the name in the middle (tests check it's the winner)
          resolve();
        })(start);
      });
    },
  });
})();
