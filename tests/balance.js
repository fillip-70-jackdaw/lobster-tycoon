// Plays whole seasons with simple bots, to check the economy. Run: node tests/balance.js
const G = require('../game/sim.js');
function play(seed, skill, days = 30) {
  const S = G.newGame({ seed }); const log = [];
  const sellAll = p => { for (const o of [...S.orders]) G.fillOrder(S, o.id, p); for (const g of G.GK) G.sell(S, p, g, 1e9); };
  while (S.day <= days) {
    const r = G.rng(seed + S.day * 7 + 1);
    // time budget: real seconds in a day are 14 per hour
    let secs = (20 - S.hour) * 14; const per = (S.gear.hauler ? 3 : 5) + (S.gear.sternman ? 1 : 6) + 60 / G.HULLS[S.hull].speed * 1.3;
    let reserve = 2 * 600 / G.HULLS[S.hull].speed * (skill > .5 ? .6 : .2);
    for (const t of [...S.traps]) { if (secs < reserve + per / skill) break; secs -= per / skill; S.hour = 20 - secs / 14; const c = G.haulTrap(S, t.id, r() < skill); if (G.lbs(S.hold) < G.HULLS[S.hull].hold - 12) for (const l of c) G.cull(S, l, r() < .85 + .15 * skill ? G.byTheBook(l) : 'keep'); }
    let n = 0; while (S.aboard && n++ < 3000) { const g = G.GROUNDS[0], x = g.x + (r() - .5) * 260, z = g.z + (r() - .5) * 260; if (G.habitat(x, z, S.day) > .8 * skill * (n > 1500 ? .3 : 1)) G.setTrap(S, x, z); }
    for (const g of G.GK) G.move(S, g, 1e9);
    const best = Object.keys(G.PORTS).map(p => [G.GK.reduce((s, g) => s + (S.hold[g] > 0 ? G.quote(S, p, g, S.hold[g]) : 0), 0), p]).sort((a, b) => b[0] - a[0])[0][1];
    sellAll(skill > .5 ? best : 'stonington'); G.inspect(S);
    const want = [['trap', 5], ['gear', 'sternman'], ['gear', 'hauler'], ['build', 'tanks'], ['trap', 10], ['crew', 'ben'], ['crew', 'joe'], ['hull'], ['build', 'bait'], ['build', 'shack'], ['build', 'truck'], ['build', 'station'], ['crew', 'jim'], ['crew', 'sarah'], ['build', 'tanks'], ['crew', 'lucy'], ['build', 'shack'], ['build', 'station'], ['build', 'truck'], ['build', 'tanks'], ['hull'], ['build', 'shack'], ['build', 'station']];
    S._w = S._w || 0; while (skill > .3 && S.day < 26 && S._w < want.length) { const b = S.cash; S.cash -= 150; const ok = G.buy(S, ...want[S._w]); S.cash += 150; if (!ok) { const [k, i] = want[S._w]; if (k === 'trap' && b > 400) S._w++; else break; } else S._w++; }
    if (skill <= .3 && S.cash > 300) G.buy(S, 'trap', 2);
    for (const c of S.crew) c.ground = G.bestGround(S);
    const R = G.endDay(S); if (R.event) G.resolveEvent(S, R.event, 0);
    if ([1, 3, 5, 10, 15, 20, 25, 30].includes(R.day)) log.push(`d${R.day}:${Math.round(R.worth)}/${Math.round(S.cash)}`);
  }
  return { S, log, worth: Math.round(G.worth(S)) };
}
module.exports = play;
if (require.main === module) for (const [name, k] of [['careless', .3], ['average', .6], ['expert', 1]]) {
  const r = Array.from({ length: 12 }, (_, i) => play(100 + i, k)), w = r.map(q => q.worth).sort((a, b) => a - b);
  console.log(name.padEnd(9), 'net worth', w[0], w[6], w[11], '| stars', G.starsFor(w[6]), '| Rick', r[0].S.rick.cash, '| hauls', r[0].S.stats.hauls, '\n   ', r[0].log.join(' '));
}
