// BotArena UI: arena playback, replay stepper, leaderboard, version
// comparison and the developer page (bot interface + JSON log export/import).
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fillBots(sel, value) {
  sel.innerHTML = BOTS.map(b => '<option value="' + b.id + '">' + b.name + ' ' + b.version + ' — ' + b.blurb + '</option>').join('');
  sel.value = value;
}
['botA', 'rBotA'].forEach(id => fillBots($(id), 'taktik'));
['botB', 'rBotB'].forEach(id => fillBots($(id), 'sprint'));
fillBots($('xBot'), 'taktik'); fillBots($('yBot'), 'taktik2');

document.querySelectorAll('#tabs button').forEach(btn => btn.onclick = () => showTab(btn.dataset.tab));
function showTab(name) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + name));
}

// ---------- Arena / live duel ----------
let duel = null, step = 0, timer = null;
function flatRows(log) { return log.leg1.concat(log.leg2); }
function seatNames(log, leg) {
  const a = botById(log.botA), b = botById(log.botB);
  return leg === 1 ? [a, b] : [b, a]; // leg 2: seats swapped
}
function fighterHTML(bot, seat, score, cap, bid, isWinner, total) {
  return '<div class="muted">SEAT ' + seat + (seat === 'A' ? ' · tie priority' : '') + '</div><h2>' + bot.name + ' ' + bot.version + '</h2>' +
    '<div class="muted">' + bot.blurb + '</div><div class="score">' + score + '</div><div class="muted">points this leg · duel total ' + total + '</div>' +
    '<div class="bar"><i style="width:' + (cap / 24 * 100) + '%"></i></div><div>Capacity left <b>' + cap + ' / 24</b></div>' +
    '<div class="bid">' + (bid === null ? 'PASS' : 'bid ' + bid) + (isWinner ? ' 🏆' : '') + '</div>';
}
function renderDuel(prefix, log, at) {
  const rows = flatRows(log), row = rows[Math.max(0, Math.min(at, 60) - 1)], leg = row.leg;
  const [seatA, seatB] = seatNames(log, leg);
  const done = at >= 60;
  const totA = rows.slice(0, at).reduce((s, r) => s + (r.leg === 1 ? (r.winner === 'A' ? r.profit : 0) : (r.winner === 'B' ? r.profit : 0)), 0);
  const totB = rows.slice(0, at).reduce((s, r) => s + (r.leg === 1 ? (r.winner === 'B' ? r.profit : 0) : (r.winner === 'A' ? r.profit : 0)), 0);
  const cur = done ? rows[59] : row;
  const cardA = prefix === '' ? $('cardA') : $('rCardA');
  const cardB = prefix === '' ? $('cardB') : $('rCardB');
  cardA.innerHTML = fighterHTML(seatA, 'A', cur.scoreA, cur.capA, cur.bidA, cur.winner === 'A', totA);
  cardB.innerHTML = fighterHTML(seatB, 'B', cur.scoreB, cur.capB, cur.bidB, cur.winner === 'B', totB);
  cardA.className = 'fighter card ' + (cur.winner === 'A' ? 'win' : cur.winner ? 'lose' : '');
  cardB.className = 'fighter card ' + (cur.winner === 'B' ? 'win' : cur.winner ? 'lose' : '');
  const orderEl = prefix === '' ? $('orderCard') : $('rOrder');
  orderEl.innerHTML = '<div class="muted">LEG ' + leg + ' / 2 · ORDER ' + cur.n + ' / 30' + (done ? ' · DUEL FINISHED' : '') + '</div>' +
    '<div class="big">📦 size ' + cur.size + ' · ceiling ' + cur.ceiling + '</div>' +
    '<p>Cost ' + cur.cost + ' (3/unit) · valid bid ' + (cur.cost + 1) + '–' + cur.ceiling + '<br>' +
    (cur.winner ? 'Winner: <b>Seat ' + cur.winner + '</b> earns <b>+' + cur.profit + '</b> (bid − cost)' : 'No valid bid — nobody wins this order') +
    '<br><span class="muted">' + esc(cur.why) + '</span></p>' +
    '<p class="muted">Duel totals so far — ' + botById(log.botA).name + ' <b>' + totA + '</b> : <b>' + totB + '</b> ' + botById(log.botB).name +
    (done ? '<br><b>' + (log.winner === 'draw' ? 'Draw' : botById(log.winner).name + ' ' + botById(log.winner).version + ' wins the duel') + ' ' + log.totalA + '–' + log.totalB + '</b>' : '') + '</p>';
  return cur;
}
function logTableHTML(log, at) {
  let h = '<tr><th>Leg</th><th>#</th><th>Size</th><th>Ceiling</th><th>Bid A</th><th>Bid B</th><th>Winner</th><th>Profit</th><th>Cap A/B</th><th>Score A–B</th><th>Why</th></tr>';
  flatRows(log).forEach((r, i) => {
    h += '<tr class="' + (i === at - 1 ? 'cur' : '') + '"><td>' + r.leg + '</td><td>' + r.n + '</td><td>' + r.size + '</td><td>' + r.ceiling +
      '</td><td>' + (r.bidA === null ? 'pass' : r.bidA) + '</td><td>' + (r.bidB === null ? 'pass' : r.bidB) + '</td><td>' +
      (r.winner ? 'Seat ' + r.winner : '—') + '</td><td>' + (r.winner ? '+' + r.profit : '0') + '</td><td>' + r.capA + '/' + r.capB +
      '</td><td>' + r.scoreA + '–' + r.scoreB + '</td><td>' + esc(r.why) + '</td></tr>';
  });
  return h;
}
function renderArena() {
  $('seedBig').textContent = duel.seed; $('hashBig').textContent = duel.hash;
  $('progress').textContent = 'Order ' + Math.min(step, 60) + ' / 60 · ' + botById(duel.botA).name + ' ' + duel.totalA + '–' + duel.totalB + ' ' + botById(duel.botB).name;
  renderDuel('', duel, Math.max(1, step));
  $('queue').innerHTML = '<div class="chips">' + flatRows(duel).map((r, i) =>
    '<span class="chip ' + (i < step ? (r.winner === 'A' ? 'a' : r.winner === 'B' ? 'b' : 'none') : '') + (i === step - 1 ? ' cur' : '') +
    '" title="Leg ' + r.leg + ' order ' + r.n + '">' + r.n + '</span>').join('') + '</div>' +
    '<p class="note">Green = Seat A won · purple = Seat B won · grey = no valid bid · outlined = current order. Leg 2 replays the same 30 orders with seats swapped.</p>';
  $('logTable').innerHTML = logTableHTML(duel, step);
}
function newDuel() {
  stopPlay();
  duel = runDuel($('botA').value, $('botB').value, $('seed').value || '42');
  step = 0; renderArena();
}
function stopPlay() { if (timer) { clearInterval(timer); timer = null; $('playBtn').textContent = '▶ Play'; } }
$('newDuel').onclick = newDuel;
$('stepBtn').onclick = () => { stopPlay(); step = Math.min(60, step + 1); renderArena(); };
$('backBtn').onclick = () => { stopPlay(); step = Math.max(0, step - 1); renderArena(); };
$('playBtn').onclick = () => {
  if (timer) return stopPlay();
  if (step >= 60) step = 0;
  $('playBtn').textContent = '⏸ Pause';
  timer = setInterval(() => { step++; renderArena(); if (step >= 60) stopPlay(); }, 650);
};

// ---------- Replay ----------
let replay = null, rStep = 0;
function renderReplay() {
  $('rSeedBig').textContent = replay.seed; $('rHashBig').textContent = replay.hash;
  $('rSlider').value = rStep;
  const cur = renderDuel('r', replay, Math.max(1, rStep));
  const [seatA, seatB] = seatNames(replay, cur.leg);
  $('rWhere').textContent = 'leg ' + cur.leg + ', order ' + cur.n + ' of 30 (' + Math.max(1, rStep) + ' / 60)';
  $('rWhy').innerHTML = 'Leg ' + cur.leg + ' order ' + cur.n + ': size ' + cur.size + ', ceiling ' + cur.ceiling + ', cost ' + cur.cost +
    '. ' + seatA.name + ' (Seat A) bid <b>' + (cur.bidA === null ? 'pass' : cur.bidA) + '</b>, ' + seatB.name + ' (Seat B) bid <b>' +
    (cur.bidB === null ? 'pass' : cur.bidB) + '</b>. Result: <b>' + esc(cur.why) + '</b>' +
    (cur.winner ? ' — Seat ' + cur.winner + ' spends ' + cur.size + ' capacity and earns +' + cur.profit + '.' : '.') +
    ' Same seed and bots always reproduce hash <b>' + replay.hash + '</b>.';
  $('rTable').innerHTML = logTableHTML(replay, rStep);
}
function loadReplay(log) { replay = log; rStep = Math.min(60, Math.max(1, rStep || 1)); renderReplay(); }
$('rLoad').onclick = () => { rStep = 1; loadReplay(runDuel($('rBotA').value, $('rBotB').value, $('rSeed').value || '42')); };
$('rStep').onclick = () => { rStep = Math.min(60, rStep + 1); renderReplay(); };
$('rBack').onclick = () => { rStep = Math.max(1, rStep - 1); renderReplay(); };
$('rSlider').oninput = e => { rStep = Math.max(1, Number(e.target.value)); renderReplay(); };

// ---------- Leaderboard ----------
function renderLeague() {
  const rows = runLeaderboard($('lSeed').value || '42');
  $('leagueTable').innerHTML = '<tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League points</th><th>Average score</th><th>Total score</th></tr>' +
    rows.map((r, i) => '<tr><td>' + (i === 0 ? '🥇' : i + 1) + '</td><td><b>' + r.name + '</b></td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l +
      '</td><td><b>' + r.pts + '</b></td><td>' + r.avg + '</td><td>' + r.score + '</td></tr>').join('');
}
$('lRun').onclick = renderLeague;

// ---------- Version comparison ----------
function renderCompare() {
  const x = botById($('xBot').value), y = botById($('yBot').value);
  const c = compareVersions(x.id, y.id, $('cSeed').value || '42');
  $('compareOut').innerHTML = '<p><b>' + x.name + ' ' + x.version + '</b> total ' + c.xTotal + ' vs <b>' + y.name + ' ' + y.version +
    '</b> total ' + c.yTotal + ' — difference <span class="' + (c.diff >= 0 ? 'diffpos' : 'diffneg') + '">' + (c.diff >= 0 ? '+' : '') + c.diff +
    ' for ' + y.name + ' ' + y.version + '</span> over the same 3 opponents on identical seeds.</p>' +
    '<table><tr><th>Opponent</th><th>Seed</th><th>' + x.name + ' ' + x.version + '</th><th>' + y.name + ' ' + y.version + '</th><th>Difference (Y−X)</th></tr>' +
    c.rows.map(r => '<tr><td>' + r.opponent + '</td><td>' + esc(r.seed) + '</td><td>' + r.xScore + '–' + r.xOpp + '</td><td>' + r.yScore + '–' + r.yOpp +
      '</td><td class="' + (r.diff >= 0 ? 'diffpos' : 'diffneg') + '">' + (r.diff >= 0 ? '+' : '') + r.diff + '</td></tr>').join('') + '</table>';
  $('changedTable').innerHTML = '<tr><th>Opponent</th><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th><th>' + x.name + ' ' + x.version + '</th><th>' + y.name + ' ' + y.version + '</th></tr>' +
    c.changed.slice(0, 40).map(r => '<tr><td>' + r.opponent + '</td><td>' + r.leg + '</td><td>' + r.n + '</td><td>' + r.size + '</td><td>' + r.ceiling +
      '</td><td>' + r.x + '</td><td>' + r.y + '</td></tr>').join('') +
    (c.changed.length > 40 ? '<tr><td colspan="7">…and ' + (c.changed.length - 40) + ' more changed orders</td></tr>' : '');
}
$('cRun').onclick = renderCompare;

// ---------- Developer: export / import ----------
$('exportBtn').onclick = () => {
  $('logJson').value = exportDuelLog(duel);
  $('devMsg').textContent = 'Exported seed ' + duel.seed + ' · hash ' + duel.hash;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([$('logJson').value], { type: 'application/json' }));
  a.download = 'botarena-duel-' + duel.seed + '-' + duel.hash + '.json'; a.click();
};
$('importBtn').onclick = () => {
  try {
    const log = importDuelLog($('logJson').value);
    $('rBotA').value = log.botA; $('rBotB').value = log.botB; $('rSeed').value = log.seed;
    rStep = 1; loadReplay(log); showTab('replay');
    $('devMsg').textContent = 'Imported + hash verified: ' + log.hash;
  } catch (e) { $('devMsg').textContent = 'Import failed: ' + e.message; }
};

// ---------- Boot + screenshot states (?shot=arena|replay|league|compare) ----------
newDuel(); step = 17; renderArena();
rStep = 23; loadReplay(runDuel('taktik', 'sprint', '42'));
renderLeague(); renderCompare();
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'replay') showTab('replay');
else if (shot === 'league') showTab('league');
else if (shot === 'compare') showTab('compare');
else showTab('arena');
