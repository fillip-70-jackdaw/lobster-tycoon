/* Makes room to walk. Run once after tools/bake-harbor.py:  node tools/widen-streets.js
   At the game's scale the buildings are bulkier than their real footprints and stood on the pavement. This bends each street around
   the landmarks that world.js places by hand, sets the ordinary houses back from the curb, and drops a few alleys and houses that can't fit. */
const fs = require('fs'), path = require('path'), file = path.join(__dirname, '../game/harbor.js'), H = require(file), Sim = require('../game/sim.js');
if (H.street) { console.log('Streets are already widened. Bake the harbor again first.'); process.exit(1); }
const HALF = 2.4, base = (x, z) => Sim.height(x + Sim.HX, z + Sim.HZ), hyp = Math.hypot;
// walls of the hand-placed landmarks: x, z, half width, half depth, turn
const LAND = [[-84, -6, 6.2, 4, .32], [-76.4, -6.3, 1.4, 1.9, .32], [-87.1, -18.2, 5.7, 8.8, .32], [-78.5, 14.5, 2.7, 2.3, .3], [-43, -21, 3.5, 4.8, .28], [-47.6, -20.3, 1.4, 1.5, .28], [-32.4, -23, 3.3, 5.5, .22], [-31, -16.9, 3.2, 1, .22], [4.5, -23, 3.2, 4.5, -.1], [5, -17.6, 3.3, 1, -.1], [-23.5, -11.6, 2.5, 3.7, .12], [-17.4, -12.6, 2.7, 3.7, .12], [-11.2, -12.2, 2.5, 3.7, .12], [-104, -26, 4.5, 3.75, .3], [-102.5, -21, 5.4, 1.5, .3], [47, -38, 3.8, 4.5, -.25], [52, -40, 1.8, 2.8, -.25], [103.6, -25.7, 3.5, 7.5, -.35], [27.9, -35.2, 3.3, 6.75, -.15], [15, 18.4, 4.7, 3.7, 1.47], [78, 48.1, 4.5, 8.2, .478]].map(([x, z, w, d, f]) => ({ x, z, w, d, c: Math.cos(f), s: Math.sin(f) }));
const FERRY = q => /Ferry/.test(q[5]);
const LOTS = [[-84, -6, 11], [-89, -20, 11], [-79.5, 13.5, 5], [-43, -21, 8], [-32.4, -23, 8], [4.5, -23, 6.5], [-23.5, -11.6, 6], [-17.4, -12.6, 6], [-11.2, -12.2, 6], [-104, -26, 8], [47, -38, 8], [103.9, -26.4, 9], [28, -36, 9], [15, 18.4, 7]];
// how far a point is from a wall (negative inside), and which way is out
function off(b, x, z) {
  const a = x - b.x, e = z - b.z, u = a * b.c - e * b.s, v = a * b.s + e * b.c, U = Math.abs(u) - b.w, V = Math.abs(v) - b.d; let d, n;
  if (U > 0 && V > 0) { d = hyp(U, V); n = [U / d * Math.sign(u), V / d * Math.sign(v)]; } else if (U > V) { d = U; n = [Math.sign(u) || 1, 0]; } else { d = V; n = [0, Math.sign(v) || 1]; }
  return { d, x: n[0] * b.c + n[1] * b.s, z: -n[0] * b.s + n[1] * b.c };
}
const nearSeg = (x, z, R) => { let best = { d: 1e9 }; for (let i = 0; i < R.length - 1; i++) { const [ax, az] = R[i], [bx, bz] = R[i + 1], l = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)), px = ax + (bx - ax) * t, pz = az + (bz - az) * t, d = hyp(px - x, pz - z); if (d < best.d) best = { d, x: px, z: pz }; } return best; };

// ---------- Streets ----------
const DROP = [1, 2, 10, 23]; // alleys behind the cafe and two stubs, narrower than the houses beside them
const roads = H.roads.map((r, i) => { if (DROP.includes(i)) return null; const P = []; for (let j = 0; j < r.length - 1; j++) { const [a, b] = [r[j], r[j + 1]], n = Math.max(1, Math.round(hyp(b[0] - a[0], b[1] - a[1]) / 2)); for (let k = 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } P.push(r[r.length - 1].slice()); if (i === 15) for (const p of P) if (p[1] > -47 && p[1] < -25) p[0] = Math.max(p[0], 35); return P; }).filter(Boolean); // the hill road goes east of the Methodist church
const home = roads.map(R => R.map(p => p.slice())), tie = roads.map((R, i) => [0, 1].map(e => { const p = R[e ? R.length - 1 : 0]; let b = null, bd = 6; roads.forEach((Q, j) => { if (j === i) return; Q.forEach((q, k) => { const d = hyp(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; b = [j, k]; } }); }); return b; }));
for (let it = 0; it < 900; it++) {
  roads.forEach((R, i) => {
    const N = R.map((p, k) => { const h = home[i][k], a = R[k - 1], b = R[k + 1]; let x = p[0] + (h[0] - p[0]) * .015, z = p[1] + (h[1] - p[1]) * .015; if (a && b) { x += ((a[0] + b[0]) / 2 - p[0]) * .3; z += ((a[1] + b[1]) / 2 - p[1]) * .3; }
      for (const o of LAND) { const q = off(o, x, z), need = HALF + .7; if (q.d < need) { const m = Math.min(1, (need - q.d) * .5); x += q.x * m; z += q.z * m; } }
      if (base(h[0], h[1]) > 1.2) for (let t = 0; t < 6.2; t += .785) { const y = base(x + Math.cos(t) * HALF, z + Math.sin(t) * HALF); if (y < .9) { x -= Math.cos(t) * .12; z -= Math.sin(t) * .12; } } return [x, z]; });
    R.forEach((p, k) => { p[0] = N[k][0]; p[1] = N[k][1]; });
  });
  roads.forEach((R, i) => tie[i].forEach((t, e) => { if (!t) return; const a = R[e ? R.length - 1 : 0], b = roads[t[0]][t[1]], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; a[0] = b[0] = x; a[1] = b[1] = z; }));
}
const street = (x, z) => { let m = { d: 1e9 }; for (const R of roads) { const q = nearSeg(x, z, R); if (q.d < m.d) m = q; } return m; };

// ---------- Houses ----------
const box = (x, z, a, b, t, n) => { const long = a > b, sm = /Ferry/.test(n) ? .72 : 1, f = long ? -t + Math.PI / 2 : -t; return { x, z, w: Math.max(3.6, Math.min(a, b) * 1.15) * sm / 2, d: Math.max(4.6, Math.max(a, b) * 1.1) * sm / 2, c: Math.cos(f), s: Math.sin(f) }; }; // the same size world.js builds
const rim = b => { const o = []; for (const u of [-1, -.5, 0, .5, 1]) for (const v of [-1, -.5, 0, .5, 1]) o.push([b.x + u * b.w * b.c + v * b.d * b.s, b.z - u * b.w * b.s + v * b.d * b.c]); return o; };
const BACK = HALF + 1.2, houses = H.buildings.map(q => ({ q, b: box(...q), x0: q[0], z0: q[1], skip: q[1] > 28 && q[0] > -18 && q[0] < 68 || LOTS.some(l => hyp(l[0] - q[0], l[1] - q[1]) < l[2] - 1.5) })).filter(h => !h.skip && !FERRY(h.q));
for (let it = 0; it < 500; it++) for (const h of houses) { const b = h.b; let dx = (h.x0 - b.x) * .01, dz = (h.z0 - b.z) * .01;
  for (const [x, z] of rim(b)) { const r = street(x, z); if (r.d < BACK) { const m = .12 * (BACK - r.d) / (r.d + .01); dx += (x - r.x) * m; dz += (z - r.z) * m; } for (const o of LAND) { const q = off(o, x, z); if (q.d < 1) { dx += q.x * .15; dz += q.z * .15; } } for (const o of houses) if (o !== h) { const q = off(o.b, x, z); if (q.d < .7) { dx += q.x * .1; dz += q.z * .1; } } if (Math.abs(b.x) < 125 && base(x, z) < .5) { dx += (b.x - x) * .04; dz += (b.z - z) * .04; } }
  const m = hyp(dx, dz), k = m > .3 ? .3 / m : 1; b.x += dx * k; b.z += dz * k; }
const kept = []; let gone = 0; for (const h of houses) { const P = rim(h.b), why = P.some(p => street(...p).d < HALF + .6) ? 'street' : P.some(p => LAND.some(o => off(o, ...p).d < 0) || kept.some(o => off(o.b, ...p).d < -.05)) ? 'wall' : hyp(h.b.x - h.x0, h.b.z - h.z0) > 9 ? 'far' : ''; if (why) { gone++; console.log('left out', why, h.q.slice(0, 2)); continue; } kept.push(h); }
const r1 = v => Math.round(v * 10) / 10; H.buildings = H.buildings.filter(FERRY).concat(kept.map(h => [r1(h.b.x), r1(h.b.z), ...h.q.slice(2)])); H.roads = roads.map(R => R.map(p => p.map(r1))); H.street = HALF;
console.log('houses kept', kept.length, 'left out', gone, 'furthest move', Math.max(...kept.map(h => hyp(h.b.x - h.x0, h.b.z - h.z0))).toFixed(1));
let tight = 0; for (const R of roads) for (const p of R) if (LAND.some(o => off(o, p[0], p[1]).d < HALF)) tight++; console.log('street points against a landmark:', tight);
const src = fs.readFileSync(file, 'utf8'), a = src.indexOf('const HARBOR = ') + 15, z = src.lastIndexOf(';\nif (typeof module'); fs.writeFileSync(file, src.slice(0, a) + JSON.stringify(H) + src.slice(z));
