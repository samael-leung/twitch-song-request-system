// server/giveaway-cup.js
// 🏆 Tournament, a giveaway game (server/giveaway.js runs it; overlay/giveaway-games/tournament.js shows it).
// The rules only, with no Twitch and no saving, so the tests can play whole tournaments.
//
// Every fight is a chance by tickets: a viewer with a tickets beats one with b with chance √a / (√a + √b)
// (4 vs 1 → 67%, 5 vs 2 → 61%, equal → 50%). The square root keeps a run of fights from piling the advantage up:
// the champion comes out about as likely as their share of the tickets, like the reel and the wheel. Each fight's
// chance is shown before it; the one with fewer tickets winning is an upset (「爆冷！」).
// The map holds up to 32. With more, everyone is placed on a bigger map (64, 128…): Go for it! is on the whole field
// (shown as a grid of pairs), and its early rounds are the preliminary ("預賽 120 → 32"), played on stream 8 fights
// at a time (prelim() splits them off once the places are final).
// Places are random; empty places are byes, at most one per pair (swaps keep it so). During Go for it! a contestant's
// !換 / !swap trades their place with a random place outside their own pair (one swap per ticket, up to a cap):
// it changes who they meet.
// Places: by the round reached; out in the same round is the same place (both semi-final losers are 3rd).
// When the prizes run out inside a shared place, those in it fight a tie breaker: a map of their own, only the
// rounds needed to settle who gets the prizes (it can need another one).

const MAX = 32;

// The chance that someone with a tickets beats someone with b
function chanceOf(a, b) {
  const x = Math.sqrt(a), y = Math.sqrt(b);
  return x / (x + y);
}

// pool: [{ userId, login, name, tickets }] → the contestants
function deal(pool) {
  return pool.map(p => ({ userId: p.userId, login: p.login, name: p.name, tickets: p.tickets }));
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Places on a map of `size`: random, empty places are byes, at most one per pair
function placesOf(ids, size, rand) {
  ids = shuffle([...ids], rand);
  const pairs = size / 2;
  const byes = new Set(shuffle([...Array(pairs).keys()], rand).slice(0, size - ids.length));   // pairs with one person
  const slots = [];
  for (let i = 0; i < pairs; i++) {
    if (byes.has(i)) {
      const one = ids.pop();
      slots.push(...(rand(2) ? [one, null] : [null, one]));
    } else slots.push(ids.pop(), ids.pop());
  }
  return slots;
}

// The map: { size, slots: [userId | null], prelim: null }, the whole field (64 or 128 places with more than MAX)
function build(people, rand) {
  let size = 2;
  while (size < people.length) size *= 2;
  return { size, slots: placesOf(people.map(p => p.userId), size, rand), prelim: null };
}

// Every round of the whole field, once Go for it! is over, as the map of `max` and its preliminary before it:
// { size, slots, rounds, prelim: null | { from, to, size, slots, rounds } }
function prelim(people, map, rounds, max = MAX) {
  if (map.size <= max) return { size: map.size, slots: map.slots, rounds, prelim: null };
  const k = Math.log2(map.size / max);
  const pre = rounds.slice(0, k);
  return {
    size: max, slots: pre[k - 1].matches.map(m => m.winner), rounds: rounds.slice(k),
    prelim: { from: people.length, to: max, size: map.size, slots: map.slots, rounds: pre },
  };
}

// A random place outside their own pair. Someone with a bye as their partner can only trade with a person,
// so no pair is ever left empty.
function swap(slots, userId, rand) {
  const a = slots.indexOf(userId);
  if (a < 0) return null;
  const alone = slots[a ^ 1] == null;
  const others = [...slots.keys()].filter(i => (i >> 1) !== (a >> 1) && (!alone || slots[i] != null));
  if (!others.length) return null;
  const b = others[rand(others.length)];
  const other = slots[b];
  slots[b] = userId;
  slots[a] = other;
  return { a, b, other };
}

// Every round, from the map after Go for it! (or until `until` are left): [{ matches: [{ a, b, winner, fight }] }]
function play(people, slots, until = 1, rand = require('crypto').randomInt) {
  const tickets = new Map(people.map(p => [p.userId, p.tickets]));
  const beats = (a, b) => rand(1_000_000) < chanceOf(tickets.get(a), tickets.get(b)) * 1_000_000;
  const rounds = [];
  let line = slots.slice();
  while (line.length > until) {
    const matches = [];
    const next = [];
    for (let i = 0; i < line.length; i += 2) {
      const a = line[i] ?? null;
      const b = line[i + 1] ?? null;
      const winner = a == null ? b : b == null ? a : (beats(a, b) ? a : b);
      matches.push({ a, b, winner, fight: a != null && b != null });
      next.push(winner);
    }
    rounds.push({ matches });
    line = next;
  }
  return rounds;
}

// Everyone, best first: the round reached (the preliminary's out last), then more tickets
function ranking(people, slots, rounds, prelim = null) {
  const reached = new Map(people.map(p => [p.userId, 0]));
  if (prelim) {   // out in the preliminary: lower the earlier they went
    const k = prelim.rounds.length;
    for (const id of prelim.slots) if (id) reached.set(id, -k);
    prelim.rounds.forEach((r, i) => r.matches.forEach(m => { if (m.winner) reached.set(m.winner, -k + i + 1); }));
  }
  for (const id of slots) if (id) reached.set(id, 0);
  rounds.forEach((r, i) => r.matches.forEach(m => { if (m.winner) reached.set(m.winner, i + 1); }));
  const order = [...people].sort((x, y) => reached.get(y.userId) - reached.get(x.userId) || y.tickets - x.tickets).map(p => p.userId);
  return Object.assign(order, { reached });
}

// The places, best first: [{ place, ids }]. Out in the same round shares a place (more tickets first, for the order shown).
function places(people, slots, rounds, prelim = null) {
  const order = ranking(people, slots, rounds, prelim);
  const out = [];
  order.forEach((id, i) => {
    const last = out[out.length - 1];
    if (last && order.reached.get(last.ids[0]) === order.reached.get(id)) last.ids.push(id);
    else out.push({ place: i + 1, ids: [id] });
  });
  return out;
}

// A tie breaker's rounds: the fewest that settle who the `need` prizes go to; all of them if none do
// (then a place is still shared across the cut, and that takes another tie breaker)
function untilClear(people, map, need, rand) {
  const all = play(people, map.slots, 1, rand);
  for (let r = 1; r < all.length; r++) {
    let sum = 0;
    if (places(people, map.slots, all.slice(0, r), map.prelim).some(p => (sum += p.ids.length) === need)) return all.slice(0, r);
  }
  return all;
}

// What has been shown after `shown` rounds: the round each one went out in ('pre': in the preliminary)
function known(cup, shown) {
  const out = new Map();
  for (const r of cup.prelim ? cup.prelim.rounds : []) {
    for (const m of r.matches) if (m.fight) out.set(m.winner === m.a ? m.b : m.a, 'pre');
  }
  (cup.rounds || []).slice(0, shown).forEach((r, i) => {
    for (const m of r.matches) if (m.fight) out.set(m.winner === m.a ? m.b : m.a, i);
  });
  return { out };
}

module.exports = { MAX, chanceOf, deal, build, prelim, placesOf, swap, play, ranking, places, untilClear, known, shuffle };
