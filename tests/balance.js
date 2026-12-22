// Plays whole seasons with simple bots, to check the economy. Run: node tests/balance.js
const G = require('../game/sim.js');
// A bold player spends the evening before Rick arrives setting on the offshore run, and stays home when a gale is due
function play(seed, skill, days = 10, bold = false) {
  const S = G.newGame({ seed, days }); const log = [];
  const sellAll = p => { for (const o of [...S.orders]) G.fillOrder(S, o.id, p); for (const g of G.GK) G.sell(S, p, g, 1e9); };
  while (S.day <= days) {
    const r = G.rng(seed + S.day * 7 + 1);
    // time budget: real seconds in a day are 14 per hour
    let secs = (20 - S.hour) * 14; const per = (S.gear.hauler ? 3 : 5) + (S.gear.sternman ? 1 : 6) + 60 / G.HULLS[S.hull].speed * 1.3;
    const u = bold && G.runOn(S, S.day), windy = d => G.weatherOn(S, d) === 'gale', trip = u && !u.last && !windy(S.day) && !windy(S.day + 1) ? u : null;
    const away = bold && S.traps.some(t => G.exposure(t.x, t.z) > .3); let reserve = trip ? 95 : (away ? 3.6 : 2) * 600 / G.HULLS[S.hull].speed * (skill > .5 ? .6 : .2);
    for (const t of [...S.traps]) { if (secs < reserve + per / skill) break; secs -= per / skill; S.hour = 20 - secs / 14; const c = G.haulTrap(S, t.id, r() < skill); if (G.lbs(S.hold) < G.HULLS[S.hull].hold - 12) for (const l of c) G.cull(S, l, r() < .85 + .15 * skill ? G.byTheBook(l) : 'keep'); }
    if (trip) for (const t of S.traps.slice()) if (secs > 45) { G.takeAboard(S, t.id); secs -= 1; }
    let n = 0; while (S.aboard && n++ < 3000) { const g = trip ? trip.g : G.GROUNDS[0], x = g.x + (r() - .5) * 260, z = g.z + (r() - .5) * 260; if (trip ? G.expected(S, x, z) > (n > 1500 ? 8 : 16) : G.habitat(x, z, S) > .8 * skill * (n > 1500 ? .3 : 1)) G.setTrap(S, x, z); }
    for (const g of G.GK) G.move(S, g, 1e9);
    const best = Object.keys(G.PORTS).map(p => [G.GK.reduce((s, g) => s + (S.hold[g] > 0 ? G.quote(S, p, g, S.hold[g]) : 0), 0), p]).sort((a, b) => b[0] - a[0])[0][1];
    sellAll(skill > .5 ? best : 'stonington'); G.inspect(S);
    const want = [['trap', 5], ...(days === 10 ? [['trap', 5], ['hull']] : []), ['gear', 'sternman'], ['gear', 'hauler'], ['build', 'tanks'], ['trap', 10], ['crew', 'ben'], ['crew', 'joe'], ['hull'], ['build', 'bait'], ['build', 'shack'], ['build', 'truck'], ['build', 'station'], ['crew', 'jim'], ['crew', 'sarah'], ['build', 'tanks'], ['crew', 'lucy'], ['build', 'shack'], ['build', 'station'], ['build', 'truck'], ['build', 'tanks'], ['hull'], ['build', 'shack'], ['build', 'station']];
    S._w = S._w || 0; while (skill > .3 && S.day < days - 1 && S._w < want.length) { const b = S.cash; S.cash -= 150; const ok = G.buy(S, ...want[S._w]); S.cash += 150; if (!ok) { const [k, i] = want[S._w]; if (k === 'trap' && b > 400) S._w++; else break; } else S._w++; }
    if (skill <= .3 && S.cash > 300) G.buy(S, 'trap', 2);
    for (const c of S.crew) c.ground = G.bestGround(S);
    const R = G.endDay(S); if (R.event) G.resolveEvent(S, R.event, 0);
    if ([1, 2, 3, 5, 7, 9, 10, 15, 20, 25, 30].includes(R.day)) log.push(`d${R.day}:${Math.round(R.worth)}/${Math.round(S.cash)}`);
  }
  return { S, log, worth: Math.round(G.worth(S)) };
}
module.exports = play;
if (require.main === module) for (const days of [10, 30]) for (const [name, k] of [['careless', .3], ['average', .6], ['expert', 1], ['bold', 1]]) {
  const r = Array.from({ length: 12 }, (_, i) => play(100 + i, k, days, name === 'bold')), w = r.map(q => q.worth).sort((a, b) => a - b);
  console.log(String(days).padEnd(3), name.padEnd(9), 'net worth', w[0], w[6], w[11], '| stars', G.starsFor(r[0].S, w[6]), '| Rick', r[0].S.rick.cash, '| hauls', r[0].S.stats.hauls, '\n   ', r[0].log.join(' '));
}
