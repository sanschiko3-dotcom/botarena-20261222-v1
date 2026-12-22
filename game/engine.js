// BotArena engine: sealed-bid delivery duels, fully deterministic.
// A bot is a function(state) -> integer bid | null (pass). State shows the
// order size, price ceiling, own remaining capacity, orders left, leg, seat.
'use strict';

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeOrders(seed) {
  const rnd = mulberry32(hashSeed('orders:' + seed));
  const orders = [];
  for (let i = 0; i < 30; i++) {
    const size = 1 + Math.floor(rnd() * 5);            // 1..5 capacity units
    const cost = 3 * size;                             // 3 points per unit
    const ceiling = Math.min(28, Math.max(8, cost + 2 + Math.floor(rnd() * 9)));
    orders.push({ n: i + 1, size, ceiling, cost });
  }
  return orders;
}
function clampBid(state, bid) {
  if (bid === null || bid === undefined) return null;
  bid = Math.round(bid);
  if (state.capacity < state.size) return null;
  if (bid <= state.cost || bid > state.ceiling) return null;
  return bid;
}

// --- Built-in reference bots (deterministic) ---
function botSprint(s) {                                                        // volume: cheap small orders
  if (s.size >= 4 && s.ordersLeft > 8) return null;
  return clampBid(s, s.cost + 1);
}
function botSprint2(s) {                                                       // Sprint v2: guards big orders
  if (s.size >= 5 && s.ordersLeft > 6) return null;
  return clampBid(s, s.cost + (s.size >= 4 ? 2 : 1));
}
function botMarge(s) {                                                         // margin: only fat ceilings
  if (s.ceiling - s.cost < 6 && s.ordersLeft > 6) return null;
  return clampBid(s, s.ceiling - 1);
}
function botTaktik(s) {                                                        // adapts to capacity + orders left
  const pressure = s.capacity / Math.max(1, s.ordersLeft);
  const margin = pressure > 1.2 ? 1 : pressure > 0.7 ? 3 : 5;
  if (s.size >= 4 && s.ceiling - s.cost < 7 && s.ordersLeft > 8) return null;  // big + thin: skip
  if (s.capacity <= 4 && s.size >= 4 && s.ordersLeft > 6) return null;         // save room for better orders
  return clampBid(s, Math.min(s.ceiling - 1, s.cost + margin));
}
function botTaktik2(s) {                                                       // Taktik v2: ceiling-aware endgame
  const pressure = s.capacity / Math.max(1, s.ordersLeft);
  let margin = pressure > 1.4 ? 1 : pressure > 0.9 ? 2 : pressure > 0.55 ? 4 : 6;
  if (s.ordersLeft <= 4) margin = 1;                                           // spend it or lose it
  if (s.ceiling - s.cost <= 3) margin = 1;                                     // thin order: take it cheap or not at all
  if (s.size >= 5 && s.ceiling - s.cost < 8 && s.ordersLeft > 8) return null;
  if (s.capacity <= 3 && s.size >= 4 && s.ordersLeft > 8) return null;
  return clampBid(s, Math.min(s.ceiling - 1, s.cost + margin));
}
function botZufallFix(s) {                                                     // seeded pseudo-random
  const rnd = mulberry32(hashSeed('zufall:' + s.seed + ':' + s.leg + ':' + s.orderN + ':' + s.seat));
  if (rnd() < 0.3) return null;
  return clampBid(s, s.cost + 1 + Math.floor(rnd() * Math.max(1, s.ceiling - s.cost - 1)));
}
const BOTS = [
  { id: 'sprint', name: 'Sprint', version: 'v1', blurb: 'Bids cost+1, wins volume', fn: botSprint },
  { id: 'sprint2', name: 'Sprint', version: 'v2', blurb: 'Cost+1, cost+2 on big orders', fn: botSprint2 },
  { id: 'marge', name: 'Marge', version: 'v1', blurb: 'Bids ceiling-1 for margin', fn: botMarge },
  { id: 'taktik', name: 'Taktik', version: 'v1', blurb: 'Adapts margin to capacity pressure', fn: botTaktik },
  { id: 'taktik2', name: 'Taktik', version: 'v2', blurb: 'Ceiling-aware, endgame sprint', fn: botTaktik2 },
  { id: 'zufall', name: 'Zufall-fix', version: 'v1', blurb: 'Seeded pseudo-random bids', fn: botZufallFix },
];
function botById(id) { return BOTS.find(b => b.id === id) || BOTS[0]; }

// --- Duel: 30 orders played twice, seats swapped. Seat A wins ties (fixed). ---
function playLeg(orders, seatA, seatB, seed, leg) {
  const cap = { A: 24, B: 24 }, score = { A: 0, B: 0 }, rows = [];
  orders.forEach((o, i) => {
    const mk = (seat, bot) => bot.fn({
      seed, leg, seat, orderN: o.n, size: o.size, ceiling: o.ceiling, cost: o.cost,
      capacity: cap[seat], ordersLeft: 30 - i, score: score[seat],
    });
    const bidA = clampBid({ capacity: cap.A, size: o.size, cost: o.cost, ceiling: o.ceiling }, mk('A', seatA));
    const bidB = clampBid({ capacity: cap.B, size: o.size, cost: o.cost, ceiling: o.ceiling }, mk('B', seatB));
    let winner = null, why = '';
    if (bidA !== null && bidB !== null) {
      if (bidA < bidB) { winner = 'A'; why = 'lower bid (' + bidA + ' < ' + bidB + ')'; }
      else if (bidB < bidA) { winner = 'B'; why = 'lower bid (' + bidB + ' < ' + bidA + ')'; }
      else { winner = 'A'; why = 'equal bids ' + bidA + ' — fixed seat priority: Seat A'; }
    } else if (bidA !== null) { winner = 'A'; why = 'only valid bid (Seat B passed / no capacity)'; }
    else if (bidB !== null) { winner = 'B'; why = 'only valid bid (Seat A passed / no capacity)'; }
    else why = 'no valid bid — order goes to nobody';
    let profit = 0;
    if (winner) {
      const bid = winner === 'A' ? bidA : bidB;
      profit = bid - o.cost;
      cap[winner] -= o.size; score[winner] += profit;
    }
    rows.push({ leg, n: o.n, size: o.size, ceiling: o.ceiling, cost: o.cost, bidA, bidB, winner, why, profit,
      capA: cap.A, capB: cap.B, scoreA: score.A, scoreB: score.B });
  });
  return { rows, scoreA: score.A, scoreB: score.B, capA: cap.A, capB: cap.B };
}
function runDuel(botAId, botBId, seed) {
  const a = botById(botAId), b = botById(botBId), orders = makeOrders(seed);
  const leg1 = playLeg(orders, a, b, seed, 1);   // A in Seat A
  const leg2 = playLeg(orders, b, a, seed, 2);   // seats swapped: B in Seat A
  const totalA = leg1.scoreA + leg2.scoreB, totalB = leg1.scoreB + leg2.scoreA;
  const log = { app: 'BotArena', version: 1, seed: String(seed), botA: a.id, botB: b.id,
    seatPriority: 'Seat A wins equal bids', orders, leg1: leg1.rows, leg2: leg2.rows,
    totalA, totalB, winner: totalA > totalB ? a.id : totalB > totalA ? b.id : 'draw' };
  log.hash = duelLogHash(log);
  return log;
}
function duelLogHash(log) {
  const core = JSON.stringify([log.seed, log.botA, log.botB, log.leg1, log.leg2, log.totalA, log.totalB]);
  let h1 = hashSeed(core), h2 = hashSeed(core + ':2');
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 12);
}
function exportDuelLog(log) { return JSON.stringify(log, null, 2); }
function importDuelLog(text) {
  const log = JSON.parse(text);
  if (log.app !== 'BotArena' || !Array.isArray(log.leg1) || !Array.isArray(log.leg2)) throw new Error('Not a BotArena duel log');
  const check = duelLogHash(log);
  if (log.hash && log.hash !== check) throw new Error('Hash mismatch: log was altered (expected ' + check + ')');
  return log;
}
// --- Leaderboard: round-robin, each pair both seat orders, 3/1/0 points ---
function runLeaderboard(seed) {
  const table = {};
  BOTS.forEach(b => table[b.id] = { id: b.id, name: b.name + ' ' + b.version, w: 0, d: 0, l: 0, pts: 0, score: 0, games: 0 });
  for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) {
    const log = runDuel(BOTS[i].id, BOTS[j].id, seed + '-' + BOTS[i].id + '-' + BOTS[j].id);
    const A = table[BOTS[i].id], B = table[BOTS[j].id];
    A.games++; B.games++; A.score += log.totalA; B.score += log.totalB;
    if (log.totalA > log.totalB) { A.w++; B.l++; A.pts += 3; }
    else if (log.totalB > log.totalA) { B.w++; A.l++; B.pts += 3; }
    else { A.d++; B.d++; A.pts++; B.pts++; }
  }
  return Object.values(table).sort((x, y) => y.pts - x.pts || y.score - x.score)
    .map(r => ({ ...r, avg: (r.score / r.games).toFixed(1) }));
}
// --- Version comparison: X and Y vs same 3 opponents, same seeds ---
function compareVersions(xId, yId, seed) {
  const opponents = BOTS.filter(b => b.id !== xId && b.id !== yId).slice(0, 3);
  const rows = [], changed = [];
  let xTotal = 0, yTotal = 0;
  opponents.forEach(opp => {
    const s = seed + '-vs-' + opp.id;
    const lx = runDuel(xId, opp.id, s), ly = runDuel(yId, opp.id, s);
    xTotal += lx.totalA; yTotal += ly.totalA;
    rows.push({ opponent: opp.name + ' ' + opp.version, seed: s, xScore: lx.totalA, xOpp: lx.totalB, yScore: ly.totalA, yOpp: ly.totalB, diff: ly.totalA - lx.totalA });
    [1, 2].forEach(leg => {
      for (let i = 0; i < 30; i++) {
        const rx = (leg === 1 ? lx.leg1 : lx.leg2)[i], ry = (leg === 1 ? ly.leg1 : ly.leg2)[i];
        const wx = leg === 1 ? rx.winner : (rx.winner === 'A' ? 'B' : rx.winner === 'B' ? 'A' : null);
        const wy = leg === 1 ? ry.winner : (ry.winner === 'A' ? 'B' : ry.winner === 'B' ? 'A' : null);
        if (wx !== wy || rx.profit !== ry.profit) changed.push({ opponent: opp.name, leg, n: rx.n, size: rx.size, ceiling: rx.ceiling, x: wx ? 'won +' + rx.profit : 'lost/pass', y: wy ? 'won +' + ry.profit : 'lost/pass' });
      }
    });
  });
  return { rows, changed, xTotal, yTotal, diff: yTotal - xTotal };
}
if (typeof module !== 'undefined') module.exports = { BOTS, botById, makeOrders, runDuel, duelLogHash, exportDuelLog, importDuelLog, runLeaderboard, compareVersions };
