// Is it worth going offshore, and what does it cost to stay too long? Run: node tests/storm.js
const G = require('../game/sim.js'), DT = .1, HOUR = 14; let bad = 0;
const ok = (n, v) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n); }, avg = l => l.reduce((a, b) => a + b, 0) / l.length;
// 1. Run for home from the middle of a ground, leaving some seconds before or after the gale hits
function flee(gid, hull, late, throttle, dump) {
  const g = G.GROUNDS.find(q => q.id === gid), S = G.newGame({ seed: 4 }); S.day = 3; S.hull = hull; S.hold.quarter = 60; const f = G.front(S, 3); S.hour = f.at + late / HOUR; S.boat.x = g.x; S.boat.z = g.z;
  let top = 0; for (const p of G.path(g.x, g.z, G.PORTS.stonington.dock.x, G.PORTS.stonington.dock.z).slice(1)) while (G.dist(p, S.boat) > 3) {
    const v = G.HULLS[hull].speed * G.WEATHER[G.skyNow(S)].speed * throttle, d = G.dist(p, S.boat); S.boat.x += (p.x - S.boat.x) / d * v * DT; S.boat.z += (p.z - S.boat.z) / d * v * DT; S.hour += DT / HOUR;
    if (G.seaTick(S, DT, throttle)) return { sunk: true, top: 100 }; top = Math.max(top, S.bilge); if (dump && S.bilge > 60) { G.dump(S); dump = false; } } return { sunk: false, top: Math.round(top) };
}
const show = r => r.sunk ? 'swamped' : r.top + '%';
for (const gid of ['iah', 'matinicus', 'outer']) for (const h of [0, 1, 2]) console.log(gid.padEnd(10), G.HULLS[h].name.padEnd(22), 'leave 20s early', show(flee(gid, h, -20, 1)), '| as it hits', show(flee(gid, h, 0, 1)), '| and dumps half', show(flee(gid, h, 0, 1, true)));
ok('leaving early is safe in a skiff', !flee('outer', 0, -20, 1).sunk && flee('outer', 0, -20, 1).top < 45); ok('a skiff caught far out at full load is in real trouble', flee('outer', 0, 0, 1).top > 70); ok('dumping half the catch saves it', !flee('outer', 0, 0, 1, true).sunk); ok('a big boat has room to gamble', !flee('outer', 2, 8, 1).sunk);
function sit(x, z, hull) { const S = G.newGame({ seed: 4 }); S.day = 3; S.hull = hull; S.hour = 17; S.boat.x = x; S.boat.z = z; let t = 0; while (t < 60 && !G.seaTick(S, DT, 0)) t += DT; return t; }
const so = sit(330, 330, 0), si = sit(120, 10, 0); console.log(`skiff sitting in a gale: offshore ${so.toFixed(0)}s, Merchant Row ${si >= 60 ? 'fine' : si.toFixed(0) + 's'}`); ok('home waters are safe in any weather', si >= 60); ok('there is time to react offshore', so > 9);
// 2. What a trap brings up on the best tenth of each ground
const top = (S, g) => { const v = []; for (let a = 0; a < 6.28; a += .25) for (const k of [.2, .4, .6, .8]) { const x = g.x + Math.cos(a) * g.r * k, z = g.z + Math.sin(a) * g.r * k; if (G.depth(x, z) > 3) v.push(G.expected(S, x, z)); } v.sort((a, b) => b - a); return avg(v.slice(0, v.length / 5)); };
const inn = [], off = [], late = []; for (let s = 1; s < 25; s++) for (const d of [2, 4, 6, 8]) { const S = G.newGame({ seed: s }); S.day = d; const u = G.runOn(S, d); inn.push(top(S, G.GROUNDS[0])); off.push(top(S, u.g)); S.day = d + 1; S.hour = 15; late.push(top(S, u.g)); }
console.log(`good spots: Merchant Row ${avg(inn).toFixed(1)} a trap, on a run ${avg(off).toFixed(1)}, once Rick has been through ${avg(late).toFixed(1)}`); ok('a run pays well over home water', avg(off) > avg(inn) * 1.35); ok('but not after Rick', avg(late) < avg(off) * .65);
// 3. The calendar and the forecast
for (const days of [7, 10, 30]) for (let s = 0; s < 40; s++) { const S = G.newGame({ seed: s, days }); for (let d = 2; d <= days; d++) { const f = G.front(S, d); if (f && !(f.at > f.from && f.at < f.to)) { bad++; console.log('FAIL forecast misses', s, d, f); } } if (G.weatherOn(S, 2) === 'gale') bad++; } ok('the storm always lands inside the forecast', true);
// 4. The showdown pays out both ways
for (const [lb, w] of [[500, true], [5, false]]) { const S = G.newGame({ seed: 2 }); S.day = G.len(S); G.derbyStart(S, 500); S.today.catch = lb; const c = S.cash, r = G.endDay(S); ok(`showdown ${w ? 'won' : 'lost'}`, S.derbyWon === w && Math.round(S.cash - c) === (w ? 500 : -500) && r.seasonOver); }
{ const S = G.newGame({ seed: 2 }); S.hold.quarter = 40; S.aboard = 5; G.endDay(S, { swamped: true }); ok('a swamping costs the catch and half the deck', G.lbs(S.hold) === 0 && S.aboard === 2); }
process.exit(bad ? 1 : 0);
