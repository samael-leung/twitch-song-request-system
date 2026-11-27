// overlay/giveaway-games/wheel.js — 🎡 Wheel: one slice per person, sized by their tickets, so everyone sees
// their odds. It spins and stops at a random point inside the winner's slice (not always its middle).
// Readable up to 40 people (the dashboard suggests the reel above that); pictures on the slices when the
// server sent them (up to 20 people).
// The rule for every game: play(box, round, ctx) lands on round.winner (picked by the server) and resolves.
(function () {
  const SIZE = 640;     // px, the wheel's diameter (with the title, it fits the 900 px overlay)
  const TAU = Math.PI * 2;
  const POINTER = -Math.PI / 2;   // the pointer is at the top

  function loadImage(src) {
    return new Promise((ok) => {
      if (!src) return ok(null);
      const img = new Image();
      img.onload = () => ok(img); img.onerror = () => ok(null);
      img.src = src;
      setTimeout(() => ok(null), 1500);
    });
  }

  GiveawayGames.register({
    id: 'wheel',
    maxPeople: 40,
    async play(box, round, ctx) {
      const css = getComputedStyle(document.documentElement);
      const colors = ['--accent', '--hot', '--good', '--info', '--warn', '--vip'].map(v => css.getPropertyValue(v).trim()).filter(Boolean);
      const text = css.getPropertyValue('--text-strong').trim() || '#fff';
      const font = css.getPropertyValue('--font-body').trim() || 'sans-serif';
      // the slices, in a shuffled order (decoration), each as wide as its tickets
      const people = round.entries.slice();
      for (let i = people.length - 1; i > 0; i--) { const j = Math.floor(ctx.random() * (i + 1)); [people[i], people[j]] = [people[j], people[i]]; }
      const total = people.reduce((n, e) => n + e.tickets, 0);
      let a = 0;
      const slices = people.map((p, i) => {
        const s = { ...p, from: a, to: a + p.tickets / total * TAU, color: colors[i % colors.length] };
        a = s.to;
        return s;
      });
      if (slices.length > 1 && slices[0].color === slices[slices.length - 1].color) slices[slices.length - 1].color = colors[(colors.length > 2 ? 2 : 1) % colors.length];
      const pics = slices.length <= 20 ? await Promise.all(slices.map(s => loadImage(s.avatar))) : slices.map(() => null);
      if (!ctx.alive()) return;

      box.innerHTML = `<style>
          .wheel { position: relative; width: ${SIZE}px; height: ${SIZE}px; }
          .wheel canvas { width: ${SIZE}px; height: ${SIZE}px; filter: drop-shadow(0 0 24px rgba(var(--glow-rgb), calc(.5 * var(--glow-k)))); }
          .wheel-pointer { position: absolute; left: 50%; top: -22px; translate: -50% 0; width: 0; height: 0;
            border-left: 30px solid transparent; border-right: 30px solid transparent; border-top: 58px solid var(--title);
            filter: drop-shadow(0 4px 6px rgba(0,0,0,.6)); }
          .wheel-hub { position: absolute; left: 50%; top: 50%; translate: -50% -50%; width: 90px; height: 90px; border-radius: 50%;
            background: var(--bg-panel); border: 6px solid var(--title); }
        </style><div class="wheel"><canvas></canvas><div class="wheel-pointer"></div><div class="wheel-hub"></div></div>`;
      const canvas = box.querySelector('canvas');
      const dpr = 2;
      canvas.width = canvas.height = SIZE * dpr;
      const c = canvas.getContext('2d');
      const R = SIZE / 2;

      function draw(rot) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.clearRect(0, 0, SIZE, SIZE);
        c.translate(R, R);
        c.rotate(rot);
        for (let i = 0; i < slices.length; i++) {
          const s = slices[i];
          c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R - 4, s.from, s.to); c.closePath();
          c.fillStyle = s.color; c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1;
          c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 3; c.stroke();
          const mid = (s.from + s.to) / 2, span = s.to - s.from;
          c.save(); c.rotate(mid);
          if (pics[i] && span > 0.18) {
            const r = Math.min(34, span * (R - 60) / 2);
            c.save(); c.beginPath(); c.arc(R - 50, 0, r, 0, TAU); c.clip();
            c.drawImage(pics[i], R - 50 - r, -r, r * 2, r * 2); c.restore();
          }
          if (span > 0.09) {
            const size = Math.max(16, Math.min(34, span * 120));
            c.fillStyle = text; c.font = `700 ${size}px ${font}`; c.textAlign = 'right'; c.textBaseline = 'middle';
            c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 4;
            const max = pics[i] && span > 0.18 ? R - 140 : R - 70;
            let name = s.name;
            while (c.measureText(name).width > max - 60 && name.length > 2) name = name.slice(0, -1);
            if (name !== s.name) name += '…';
            c.fillText(name, (pics[i] && span > 0.18 ? R - 96 : R - 24), 0);
            c.shadowBlur = 0;
          }
          c.restore();
        }
        c.setTransform(1, 0, 0, 1, 0, 0);
      }

      // where it stops: a random point inside the winner's slice, brought under the pointer
      const w = slices.find(s => s.id === round.winner) || slices[0];
      const point = w.from + (w.to - w.from) * (0.15 + 0.7 * ctx.random());
      const start0 = ctx.random() * TAU;
      const turns = 3 + Math.round(round.ms / 2500);
      let end = POINTER - point;
      while (end < start0 + turns * TAU) end += TAU;
      const ease = (p) => 1 - Math.pow(1 - p, 5);
      const under = (rot) => {   // the slice under the pointer
        const at = (((POINTER - rot) % TAU) + TAU) % TAU;
        return slices.findIndex(s => at >= s.from && at < s.to);
      };
      return new Promise((resolve) => {
        const t0 = performance.now();
        let last = -1;
        (function frame(now) {
          if (!ctx.alive()) return resolve();
          const p = Math.min(1, (now - t0) / round.ms);
          const rot = start0 + (end - start0) * ease(p);
          draw(rot);
          const i = under(rot);
          if (i !== last) { last = i; ctx.tick(); }
          if (p < 1) return requestAnimationFrame(frame);
          box.dataset.landed = (slices[under(rot)] || {}).id || '';   // the slice under the pointer (tests check it's the winner)
          resolve();
        })(t0);
      });
    },
  });
})();
