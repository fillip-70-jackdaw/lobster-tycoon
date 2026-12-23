/* Lobster Tycoon 2 — what else is out there: sailboats, the cruise ship, seals, and the Fourth of July.
   world.js calls window.Life(tools) once and then update() every frame. Nothing here touches the rules. */
(function () {
'use strict';
const T = window.THREE, G = window.Sim, { clamp, lerp, smooth, hash, rng } = G;
window.Life = function (t) {
const { scene, Kit, Soft, SOFT, MAT, GLASS, GLOW, U, wave, puff, C } = t, dummy = new T.Object3D(); let time = 0;
const many = (geo, mat, n, shadow) => { const m = new T.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = shadow !== false; m.receiveShadow = true; scene.add(m); return m; };
const put = (m, x, y, z, rx, ry, rz, s) => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.setScalar(s); dummy.updateMatrix(); m.setMatrixAt(m.count++, dummy.matrix); };

// ---------- Under sail ----------
function sloop(up) { // a thirty-foot cruising sloop, bow toward +z
  const k = new Kit(), L = 9.4, n = 12, R = (i, e, u) => { const v = i / n * 2 - 1, w = v < 0 ? .62 + .38 * (1 - v * v) : Math.pow(Math.max(0, 1 - v * v), .75); return [e * 1.45 * w * (u ? 1 : .78), u ? .92 + v * v * (v > 0 ? .34 : .06) : -.4, v * L / 2]; };
  k.as(0); for (let i = 0; i < n; i++) { for (const e of [-1, 1]) { const a = R(i, e, 0), b = R(i + 1, e, 0), c = R(i + 1, e, 1), d = R(i, e, 1), lo = q => [q[0] * 1.012, q[1] - .3, q[2]], hi = q => [q[0] * 1.012, q[1] - .18, q[2]]; k.quad(a, b, c, d, '#f7f5ee').quad(lo(d), lo(c), hi(c), hi(d), '#26465f'); } const dn = q => [q[0] * .97, q[1] - .05, q[2]]; k.quad(dn(R(i, -1, 1)), dn(R(i, 1, 1)), dn(R(i + 1, 1, 1)), dn(R(i + 1, -1, 1)), '#d9cdb4'); }
  k.quad(R(0, 1, 0), R(0, -1, 0), R(0, -1, 1), R(0, 1, 1), '#f7f5ee').box(1.5, .5, 3.1, '#f7f5ee', 0, 1.1, .5).box(1.52, .16, 2.3, '#2b3a42', 0, 1.16, .5).box(1.6, .06, 3.2, '#efeadd', 0, 1.37, .5).box(1.3, .4, 1.9, '#8a6a45', 0, .86, -2.6);
  k.cyl(.07, .09, 12.2, 7, '#e4e2da', 0, 7, 1.1).cyl(.055, .055, 4.4, 6, '#e4e2da', 0, 2.2, -1.1, Math.PI / 2); const H = 12.9, wire = (a, b) => { const A = new T.Vector3(...a), D = new T.Vector3(...b).sub(A), g = new T.CylinderGeometry(.018, .018, D.length(), 4); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), D.clone().normalize())); k.add(g, '#5d6468', ...A.addScaledVector(D, .5).toArray()); };
  wire([0, 1.2, L / 2 - .1], [0, H, 1.1]); wire([0, 1, -L / 2 + .1], [0, H, 1.1]); for (const e of [-1, 1]) wire([e * 1.35, 1, 1], [0, H - 1, 1.1]);
  if (up) { const cloth = (tack, clew, head, belly, col) => { const g = [], N = 7, M = 4, at = (u, v) => { const l = [0, 1, 2].map(i => lerp(tack[i], head[i], u)), e = [0, 1, 2].map(i => lerp(clew[i], head[i], u)); return [lerp(l[0], e[0], v) + Math.sin(v * Math.PI * .85) * belly * (1 - u * .8), lerp(l[1], e[1], v), lerp(l[2], e[2], v)]; }; for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) k.quad(at(i / N, j / M), at(i / N, (j + 1) / M), at((i + 1) / N, (j + 1) / M), at((i + 1) / N, j / M), i % 2 ? col : '#f3efe4'); };
    cloth([0, 2.35, .98], [.5, 2.35, -3.2], [0, H - .3, 1], .5, '#fdfbf4'); cloth([0, 1.35, L / 2 - .25], [.75, 1.75, .7], [0, H - 1.4, 1.25], .6, '#fdfbf4'); }
  else k.as(0).cyl(.2, .16, 4.1, 8, '#2f5f8a', 0, 2.45, -1.1, Math.PI / 2).cyl(.07, .05, 11, 6, '#f3efe4', 0, 6.9, L / 4 + .55, -.31);
  if (up) k.ball(.17, '#d8602e', .35, 1.75, -2.9, 1).box(.36, .55, .28, '#d8602e', .35, 1.35, -2.9); // somebody at the tiller
  return k.geo();
}
const skipper = (o, L) => { const k = new Kit(); window.Harbors.schooner(k, L, 2, o); k.m = null; return k.geo(); };
const fleet = { sloop: { up: many(sloop(true), MAT, 40), down: many(sloop(false), MAT, 60), L: 9.4 }, white: { up: many(skipper({ hull: '#f4f1e8', rail: '#2f5a48', sail: '#fffaf0' }, 23), MAT, 8), down: many(skipper({ hull: '#f4f1e8', rail: '#2f5a48' }, 23), MAT, 8), L: 23 }, dark: { up: many(skipper({ hull: '#22343a', rail: '#c9a24a', sail: '#c4714e' }, 20), MAT, 8), down: many(skipper({ hull: '#22343a', rail: '#c9a24a' }, 20), MAT, 8), L: 20 } };
const riding = many(new T.SphereGeometry(.14, 6, 5), GLOW, 90, false); // anchor lights
const sails = []; { const r = rng(1881);
  for (const p of Object.values(G.PORTS)) { // each harbor has its own short daysail: a loop of marks in deep water
    const marks = []; for (let i = 0; i < 600 && marks.length < 6; i++) { const a = (r() - .5) * 260, b = 70 + r() * 150, [x, z] = G.outward(p, a, b); let lo = 99; for (let k = 0; k < 8; k++) lo = Math.min(lo, G.depth(x + Math.cos(k * .785) * 16, z + Math.sin(k * .785) * 16)); if (Math.abs(x) > 770 || Math.abs(z) > 570 || lo < 5 || marks.some(q => G.dist(q, { x, z }) < 45) || G.mooredHit(x, z, 24) || !G.path(p.dock.x, p.dock.z, x, z)) continue; marks.push({ x, z }); }
    if (marks.length > 1) ['sloop', 'sloop', ...(p.id === 'matinicus' ? [] : [p.id === 'camden' || p.id === 'stonington' ? 'white' : 'dark']), ...(p.id === 'camden' ? ['dark'] : [])].forEach((kind, i) => { const m = marks[i % marks.length]; sails.push({ kind, marks, i, x: m.x, z: m.z, a: r() * 6.28, v: 0, way: [], heel: 0, y: 0, pitch: 0, wait: 0, tack: i }); }); } }
const wrap = a => ((a + 9.42478) % 6.28319) - 3.14159, WIND = .75; // the wind blows toward the northeast, as it does most summer afternoons
function sailing(S, dt, wx, boat) {
  for (const k in fleet) for (const m of [fleet[k].up, fleet[k].down]) if (m) m.count = 0; riding.count = 0; const dark = S.hour > 19.8 || S.hour < 5.6, blow = wx === 'gale', dim = U.uDark.value > .45;
  for (const s of sails) {
    const F = fleet[s.kind], out = S.hour > 6 && S.hour < 19.6 && !blow, top = (s.kind === 'sloop' ? 5.6 : 6.4) * (wx === 'fog' ? .5 : 1);
    if (!s.way.length && (s.wait -= dt) < 0) { s.i++; const m = s.marks[s.i % s.marks.length]; s.way = (G.path(s.x, s.z, m.x, m.z) || []).slice(1); s.wait = 3; }
    const q = s.way[0]; let turn = 0; if (q && out) { const da = wrap(Math.atan2(q.x - s.x, q.z - s.z) - s.a); turn = clamp(da * 1.2, -1, 1) * (s.kind === 'sloop' ? .5 : .3); s.a += turn * dt; if (Math.hypot(q.x - s.x, q.z - s.z) < 13) s.way.shift(); }
    s.v = lerp(s.v, q && out ? top * (Math.abs(turn) > .28 ? .6 : 1) : 0, 1 - Math.exp(-dt * .5)); let nx = s.x + Math.sin(s.a) * s.v * dt, nz = s.z + Math.cos(s.a) * s.v * dt;
    if (G.depth(nx + Math.sin(s.a) * F.L * .5, nz + Math.cos(s.a) * F.L * .5) < 1.6) { s.v *= .9; s.a += dt * .6; } else { s.x = nx; s.z = nz; }
    { const d = Math.hypot(s.x - boat.x, s.z - boat.z), e = F.L * .55 + 15, shove = Math.min(11, (e - d) * 2); if (d < e && d > .1) { nx = s.x + (s.x - boat.x) / d * dt * shove; nz = s.z + (s.z - boat.z) / d * dt * shove; if (G.depth(nx, nz) > 2) { s.x = nx; s.z = nz; } } } // steer clear of you, and of the camera while you haul
    const off = Math.sin(WIND - s.a); s.heel = lerp(s.heel, -off * .2 * clamp(s.v / 5, 0, 1), 1 - Math.exp(-dt)); const y = wave(s.x, s.z), near = Math.hypot(s.x - t.cam.position.x, s.z - t.cam.position.z) < 620; if (!near) continue;
    const up = s.v > .7 || out; put(up ? F.up : F.down, s.x, y * .7 - .05, s.z, Math.sin(time * .9 + s.i) * .022, s.a, s.heel + Math.sin(time * .7 + s.a) * .025, 1); if (dim || dark) put(riding, s.x, y * .7 + (s.kind === 'sloop' ? 13.1 : 17.6), s.z, 0, 0, 0, 1);
    if (s.v > 4 && Math.random() < dt * 5 && near) puff(s.x + Math.sin(s.a) * F.L * .46, y + .2, s.z + Math.cos(s.a) * F.L * .46, 1, .25, .35);
  }
  for (const b of G.ANCHORED) { if (Math.hypot(b.x - t.cam.position.x, b.z - t.cam.position.z) > 460) continue; const y = wave(b.x, b.z) * .75; put(fleet.sloop.down, b.x, y - .05, b.z, Math.sin(time * 1.05 + b.k * 2) * .028, b.a + Math.sin(time * .1 + b.k) * .2, Math.sin(time * .85 + b.k) * .05, b.size); if (dim || dark) put(riding, b.x, y + 13.1 * b.size, b.z, 0, 0, 0, 1); }
  for (const m of [fleet.sloop.up, fleet.sloop.down, fleet.white.up, fleet.white.down, fleet.dark.up, fleet.dark.down, riding]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
}

// ---------- The cruise ship: only built the first time one is seen ----------
let liner = null; function cruiseShip(on) {
  if (!on) { if (liner) liner.visible = false; return; } if (liner) { liner.visible = true; liner.position.y = -.1 + Math.sin(time * .4) * .08; return; }
  const k = new Kit(), w = new Kit(1), { L, B } = G.SHIP, n = 18, wh = '#f5f6f4', hw = B / 2, W = (v, u) => hw * (v > .45 ? Math.pow(Math.max(0, 1 - ((v - .45) / .55) ** 2), u ? .6 : .9) : v < -.86 ? 1 - (-v - .86) * 1.6 : 1), P = (i, e, u) => { const v = i / n * 2 - 1; return [e * W(v, u) * (u ? 1 : .86), u ? 6.4 + Math.max(0, v - .4) * 3.4 : -.8, v * L / 2 + (u ? Math.max(0, v - .6) * 7 : 0)]; };
  k.as(0); for (let i = 0; i < n; i++) { for (const e of [-1, 1]) { const a = P(i, e, 0), b = P(i + 1, e, 0), c = P(i + 1, e, 1), d = P(i, e, 1), m = (p, q, f) => p.map((v, j) => lerp(v, q[j], f)); k.quad(a, b, m(b, c, .52), m(a, d, .52), '#1d3654').quad(m(a, d, .52), m(b, c, .52), m(b, c, .58), m(a, d, .58), '#c9a24a').quad(m(a, d, .58), m(b, c, .58), c, d, wh); } k.quad(P(i, -1, 1), P(i, 1, 1), P(i + 1, 1, 1), P(i + 1, -1, 1), '#b99c72'); }
  k.quad(P(0, 1, 0), P(0, -1, 0), P(0, -1, 1), P(0, 1, 1), wh); const tiers = [[-41, 27], [-40, 25], [-39, 24], [-37, 22.5], [-33, 21]]; tiers.forEach(([a, b], i) => { const y = 6.4 + i * 2.35, wd = B - .5 - i * .35; k.box(wd, 2.2, b - a, wh, 0, y + 1.1, (a + b) / 2).box(wd + .7, .16, b - a + .8, '#e4e6e4', 0, y + 2.28, (a + b) / 2); for (const e of [-1, 1]) for (let z = a + 2; z < b - 1; z += 2.7) w.win(e * (wd / 2 + .04), y + 1.15, z, e * Math.PI / 2, 1.7, 1.15, 2, (Math.sin(z * 12.9 + i * 78 + e) * 43758 % 1 + 1) % 1); });
  for (const e of [-1, 1]) { for (let z = -30; z < 18; z += 7.6) k.as(0).add(new T.CapsuleGeometry(.75, 3.2, 3, 8), '#e5762e', e * (hw + .5), 8.3, z, Math.PI / 2).box(.12, 1.9, .12, '#d5d8d6', e * (hw + .2), 9.4, z - 1.6).box(.12, 1.9, .12, '#d5d8d6', e * (hw + .2), 9.4, z + 1.6); for (let i = 0; i < 26; i++) w.win(e * (W(i / 26 * 1.66 - .88, 1) * .975 + .06), 4.55, (i / 26 * 1.66 - .88) * L / 2, e * Math.PI / 2, .7, .7, 1, i % 3 / 3); }
  k.box(B + 2.6, 2, 4.2, wh, 0, 19.2, 18.5); w.win(0, 19.4, 20.66, 0, B + 2, 1.1, 2, .4); k.box(6.4, 1.6, 26, wh, 0, 18.9, -14).add(new T.CylinderGeometry(1.7, 2.5, 6.4, 14), '#1d3654', 0, 22.4, -22, -.16).add(new T.CylinderGeometry(1.76, 1.95, 1.4, 14), '#c9a24a', 0, 23.6, -22.2, -.16).cyl(.14, .2, 7, 6, '#e8eae8', 0, 23, 13).box(3, .12, .3, '#e8eae8', 0, 25, 13).ball(.9, '#e8eae8', 2.4, 21.2, 9, 1).box(4.4, .3, 9, '#58b4c4', 0, 18.3, -31);
  liner = new T.Group(); liner.add(k.mesh(), w.mesh(GLASS, false)); liner.position.set(G.SHIP.x, 0, G.SHIP.z); liner.rotation.y = G.SHIP.a; scene.add(liner);
}

// ---------- Seals ----------
const dot = (k, n, x, y, z, col, ...at) => k.add(new T.IcosahedronGeometry(1, n).scale(x, y, z), col, ...at); // cheaper than an egg, for small parts
function sealGeo() { // harbor seal hauled out in a banana: head and tail both up off the cold rock
  const k = new Soft(), pts = [[-1.12, .5, .045, .04], [-1, .4, .075, .065], [-.8, .29, .15, .13], [-.5, .25, .25, .21], [-.15, .28, .34, .28], [.2, .31, .35, .29], [.5, .4, .28, .26], [.72, .54, .2, .2], [.88, .66, .185, .175], [1.03, .69, .165, .15], [1.15, .67, .1, .09], [1.22, .66, .03, .03]], N = 12, P = []; k.as(0);
  for (const [z, y, a, b] of pts) for (let i = 0; i < N; i++) { const q = i / N * 6.2832; P.push(Math.sin(q) * a, y + Math.cos(q) * b * (Math.cos(q) < 0 ? .85 : 1), z); }
  const face = (from, to) => { const I = []; for (let j = 0; j < pts.length - 1; j++) for (let i = from; i < to; i++) { const a = j * N + i % N, b = j * N + (i + 1) % N, c = a + N, d = b + N; I.push(a, b, c, b, d, c); } return I; }, whole = new T.BufferGeometry(); whole.setAttribute('position', new T.Float32BufferAttribute(P, 3)); whole.setIndex(face(0, N)); whole.computeVertexNormals();
  for (const [a, b, col] of [[-3 + N, 3 + N, '#7d776b'], [3, N - 3, '#b4ab99']]) { const g = whole.clone(); g.setIndex(face(a, b)); k.add(g, col); }
  for (const e of [-1, 1]) { dot(k, 1, .03, .036, .03, '#15181a', e * .105, .76, 1.09); dot(k, 1, .045, .15, .24, '#68625a', e * .36, .15, .36, .2, 0, e * .9); dot(k, 1, .045, .04, .22, '#68625a', e * .08, .55, -1.24, .55, e * .35); for (let i = 0; i < 6; i++) dot(k, 0, .028, .012, .036, '#4f4a42', e * (.09 + i % 3 * .075), [.42, .5, .56, .58, .6, .64][i] - i % 3 * .035, -.62 + i * .2, 0, 0, -e * i % 3 * .3); } dot(k, 1, .034, .024, .02, '#15181a', 0, .69, 1.225); return k.geo();
}
function headGeo() { const k = new Soft(), c = '#5b574f'; k.as(0).egg(.24, .23, .27, c, 0, .16, 0); dot(k, 1, .15, .12, .15, '#837c6f', 0, .12, .23); dot(k, 1, .3, .2, .42, c, 0, -.12, -.12); for (const e of [-1, 1]) { dot(k, 1, .045, .05, .035, '#0f1213', e * .125, .23, .19); dot(k, 0, .02, .02, .02, '#f4f6f6', e * .115, .25, .222); } dot(k, 1, .045, .03, .025, '#0f1213', 0, .165, .375); return k.geo(); }
const seals = many(sealGeo(), SOFT, 46), heads = many(headGeo(), SOFT, 6), ledges = [];
{ // low granite out in the bay, where the water shoals but nobody can land
  const k = new Kit(), r = rng(77); k.as(8); for (let x = -780; x <= 780; x += 6) for (let z = -580; z <= 580; z += 6) {
    const h = G.height(x, z); if (h < -1 || h > .3 || ledges.some(q => Math.hypot(q.x - x, q.z - z) < 45) || G.mooredHit(x, z, 14) || Object.values(G.PORTS).some(p => G.dist(p.dock, { x, z }) < 55)) continue; let deep = 0, wet = 0; for (let i = 0; i < 12; i++) { const a = i * .5236; if (G.depth(x + Math.cos(a) * 15, z + Math.sin(a) * 15) > 2.5) deep++; if (G.depth(x + Math.cos(a) * 7, z + Math.sin(a) * 7) > .7) wet++; } if (deep < 9 || wet < 6) continue;
    const l = { x, z, seals: [], scare: 0 }; ledges.push(l); const f = r() * 6.28, slab = (dx, dz, rx, ry, rz, col) => { const g = new T.IcosahedronGeometry(1, 3), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const X = P.getX(i), Y = P.getY(i), Z = P.getZ(i), n = 1 + (G.fbm(X * 1.9 + x, Z * 1.9 + Y + z, 4) - .5) * .8; P.setXYZ(i, X * n, Math.min(Y * n, .74), Z * n); } g.scale(rx, ry, rz); k.add(g, col, x + dx, h < -.3 ? -.5 : -.2, z + dz, 0, f + dx); };
    slab(0, 0, 4.9, 1.6, 3.4, '#8f8578'); slab(Math.cos(f) * 4.4, Math.sin(f) * 4.4, 3, 1.15, 2.4, '#857b70'); slab(-Math.cos(f) * 4.2, -Math.sin(f) * 3.6, 2.6, .95, 2.2, '#6f675d'); const top = (h < -.3 ? -.5 : -.2) + 1.6 * .72, n = 4 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r() * .5, d = 1 + r() * .9; l.seals.push({ x: x + Math.cos(a) * d * 1.35, z: z + Math.sin(a) * d, y: top - .06, a: r() * 6.28, s: .85 + r() * .4, p: r() * 6.28, out: Math.atan2(Math.cos(a), Math.sin(a)), t: 0, d: i * .22 }); }
  }
  if (ledges.length) scene.add(k.mesh());
}
const bobs = Array.from({ length: 5 }, (_, i) => ({ t: i * -2.5, up: 0, x: 0, z: 0, a: 0, live: false })); let quiet = 6;
function sealing(dt, x, z, fast, v) { // x, z: you, on foot or afloat
  seals.count = heads.count = 0; quiet -= dt; let close = null;
  for (const l of ledges) {
    const d = Math.hypot(l.x - x, l.z - z), c = Math.hypot(l.x - t.cam.position.x, l.z - t.cam.position.z); if (d < 95 && (!close || d < close.d)) close = { d, l }; if (d < 17 + fast * .5) l.scare = 26; else if (d > 48) l.scare -= dt; if (c > 210) continue;
    for (const s of l.seals) { const was = s.t; s.t = clamp(s.t + (l.scare > 0 ? dt * .8 : -dt * .35), -s.d, 1); const u = clamp(s.t, 0, 1); if (u >= 1) { if (was < 1) puff(s.x + Math.sin(s.out) * 4.6, .2, s.z + Math.cos(s.out) * 4.6, 12, .5, 1.1); continue; } if (seals.count >= 46) continue; const e = u * u; put(seals, s.x + Math.sin(s.out) * 4.6 * e, s.y - e * 1.7 + Math.abs(Math.sin(u * 16)) * .12 * (u > 0 ? 1 : 0), s.z + Math.cos(s.out) * 4.6 * e, u * .5 + Math.sin(time * .5 + s.p) * .02, u > 0 ? lerp(s.a, s.a + wrap(s.out - s.a), Math.min(1, u * 4)) : s.a + Math.sin(time * .23 + s.p) * .05, Math.sin(time * .37 + s.p) * .05, s.s); }
  }
  if (close && quiet < 0 && close.l.scare <= 0) { quiet = 9 + Math.random() * 10; v.bark && v.bark(); }
  for (const b of bobs) { // curious ones, watching you from the water
    b.t -= dt; if (!b.live) { if (b.t > 0) continue; b.t = .6; for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28, d = 17 + Math.random() * 34, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d, D = G.depth(X, Z); if (D < 2 || D > 17 || G.mooredHit(X, Z, 7)) continue; Object.assign(b, { x: X, z: Z, live: true, t: 5 + Math.random() * 8, up: 0 }); break; } continue; }
    const d = Math.hypot(b.x - x, b.z - z); if (b.t > 0 && d < 9 + fast * .35) { b.t = 0; puff(b.x, .15, b.z, 6, .35, .8); } b.up = clamp(b.up + (b.t > 0 ? dt * 1.4 : -dt * 2.2), 0, 1); if (b.t <= 0 && b.up <= 0) { b.live = false; b.t = 5 + Math.random() * 14; continue; }
    b.a += wrap(Math.atan2(x - b.x, z - b.z) - b.a) * dt * 2; put(heads, b.x, wave(b.x, b.z) - .62 + b.up * .62 + Math.sin(time * 1.6 + b.x) * .04, b.z, -.12 * b.up, b.a, 0, 1.15);
  }
  for (const m of [seals, heads]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
}

// ---------- The Fourth of July ----------
const GR = 'uniform float uT;', PX = () => (t.high() * .5) / Math.tan(t.cam.fov * Math.PI / 360);
function shape(kind) { // where the stars fly: a ball, a ring, a drooping willow, and one big lobster
  const D = []; const r = rng(hash('sky', kind));
  if (kind === 'lobster') { const line = (p, n) => { let len = 0; for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); for (let i = 1; i < p.length; i++) { const m = Math.max(1, Math.round(n * Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / len)); for (let j = 0; j < m; j++) D.push([lerp(p[i - 1][0], p[i][0], j / m), lerp(p[i - 1][1], p[i][1], j / m), (r() - .5) * .06]); } }, oval = (x, y, a, b, n, f) => { for (let i = 0; i < n; i++) { const q = i / n * 6.283, X = Math.cos(q) * a, Y = Math.sin(q) * b; D.push([x + X * Math.cos(f) - Y * Math.sin(f), y + X * Math.sin(f) + Y * Math.cos(f), (r() - .5) * .06]); } };
    oval(0, .12, .2, .34, 46, 0); for (let i = 0; i < 5; i++) oval(0, -.28 - i * .115, .17 - i * .017, .06, 18, 0); for (const e of [-1, 1]) { line([[e * .1, -.82], [e * .3, -1.02], [e * .1, -1.04], [0, -.86]], 20); line([[e * .13, .4], [e * .36, .52], [e * .42, .68]], 12); oval(e * .47, .92, .15, .26, 34, e * -.25); line([[e * .4, .84], [e * .33, 1.06], [e * .4, 1.16]], 9); line([[e * .06, .46], [e * .16, .95], [e * .08, 1.4]], 14); for (let i = 0; i < 4; i++) line([[e * .19, .28 - i * .12], [e * .4, .3 - i * .17], [e * .5, .16 - i * .19]], 11); } }
  else for (let i = 0, n = kind === 'ring' ? 110 : 330; i < n; i++) { const y = 1 - 2 * (i + .5) / n, a = i * 2.39996, q = Math.sqrt(1 - y * y), s = kind === 'willow' ? .55 + r() * .45 : kind === 'ring' ? 1 : .92 + r() * .12; const f = i / n * 6.2832; D.push(kind === 'ring' ? [Math.cos(f), Math.sin(f) * .72, Math.sin(f) * .7] : [Math.cos(a) * q * s, y * s, Math.sin(a) * q * s]); }
  const tail = kind === 'willow' ? 7 : kind === 'lobster' ? 3 : 6, p = [], q = []; D.forEach((d, i) => { for (let j = 0; j < tail; j++) { p.push(...d); q.push(j / tail, (i * .618) % 1); } }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('q', new T.Float32BufferAttribute(q, 2)); return g;
}
const shapes = {}, shells = []; let glint, flash = 0, show = null, tube;
const FIRE = { vertexShader: `attribute vec2 q;uniform float t,size,drop,life,px,flat_;uniform vec3 at;varying float a;varying float h;void main(){float s=max(0.,t-q.x*(drop>4.?.62:.3)*smoothstep(0.,.5,t));float e=(1.-exp(-3.1*s))*size;vec3 p=at+position*e;p.y-=drop*s*s*.5*(1.-flat_*.7);vec4 m=viewMatrix*vec4(p,1.);float f=1.-smoothstep(life*.45,life,t+q.y*life*.22);float tw=t>life*.5?step(.35,fract(q.y*7.+t*9.)):1.;a=f*(1.-q.x)*(1.-q.x*.4)*mix(1.,tw,.75);h=q.x+t*.18;gl_PointSize=max(1.4,px*(flat_>.5?.95:.85)*(1.-q.x*.55)/-m.z);gl_Position=projectionMatrix*m;}`,
  fragmentShader: `uniform vec3 c1,c2;varying float a;varying float h;void main(){float d=length(gl_PointCoord-.5);float k=smoothstep(.5,0.,d);vec3 c=mix(c1,c2,clamp(h,0.,1.));gl_FragColor=vec4((c*2.6+vec3(1.)*smoothstep(.8,1.,k)*.4)*a*k*k,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` };
function ready() { // built the first time the fuse is lit
  for (const k of ['ball', 'ring', 'willow', 'lobster']) shapes[k] = shape(k);
  for (let i = 0; i < 9; i++) { const m = new T.Points(shapes.ball, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, size: { value: 18 }, drop: { value: 3 }, life: { value: 2.4 }, px: { value: 600 }, flat_: { value: 0 }, at: { value: new T.Vector3() }, c1: { value: C('#fff') }, c2: { value: C('#fff') } }, ...FIRE })); m.frustumCulled = false; m.visible = false; m.renderOrder = 6; scene.add(m); shells.push({ m, t: 9, fuse: 0, busy: false }); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(9 * 8 * 3).fill(-999), 3)); tube = new T.Points(g, new T.PointsMaterial({ color: '#ffd9a0', size: .7, transparent: true, opacity: .85, blending: T.AdditiveBlending, depthWrite: false, fog: false })); tube.frustumCulled = false; tube.renderOrder = 6; scene.add(tube);
  glint = new T.Mesh(new T.PlaneGeometry(150, 200).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: U.uT, c: { value: new T.Color() } }, vertexShader: 'varying vec2 v;varying vec3 w;void main(){v=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: GR + 'uniform vec3 c;varying vec2 v;varying vec3 w;float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}void main(){float n=ns(vec2(w.x*.42+uT*.35,w.z*1.5-uT*1.3))*.6+ns(vec2(w.x*.9-uT*.5,w.z*3.1+uT*1.6))*.4;n=smoothstep(.5,.85,n);float x=abs(v.x-.5)*2.;float f=exp(-x*x*9.)*smoothstep(0.,.2,v.y)*smoothstep(1.,.65,v.y);gl_FragColor=vec4(c*f*(.05+n*.62),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); glint.renderOrder = 3; glint.frustumCulled = false; scene.add(glint);
  const b = new Kit(); b.box(12, 1.2, 6, '#4a4540', 0, .5, 0); for (let i = 0; i < 12; i++) b.cyl(.24, .24, 1.3, 7, '#2b2724', -4.5 + i % 6 * 1.8, 1.6, i < 6 ? -1.2 : 1.2); show = { next: .8, n: 0, barge: b.mesh() }; show.barge.position.set(SKY.x, 0, SKY.z); scene.add(show.barge);
}
const SKY = { x: 45, z: 22 }, HUES = [['#ff4a3a', '#ffb06a'], ['#4a7bff', '#bcd4ff'], ['#ffffff', '#9fc4ff'], ['#ffd257', '#ff7a2a'], ['#53e08a', '#e8ffd0'], ['#c96bff', '#ffd0f4']];
function fourth(dt, at, v) { // at: seconds into the show, 0 for no show
  if (!at && !show) { flash = 0; return 0; } if (!show) ready(); show.barge.visible = at > 0; show.next -= dt; const big = at > 27 && at < 34;
  if (at > 0 && at < 34.5 && show.next < 0) {
    let mark = 0; const s = shells.find(q => !q.busy); if (s) { const n = show.n++, tall = innerWidth < innerHeight; mark = at > 11 && !show.a ? show.a = 1 : at > 32.6 && show.a === 1 && at < 36 ? show.a = 2 : 0; const kind = mark ? 'lobster' : n % 7 === 3 ? 'willow' : n % 5 === 2 ? 'ring' : 'ball', hue = mark ? ['#ff3a1c', '#ff8a4a'] : kind === 'willow' ? HUES[3] : big ? HUES[n % 3] : HUES[Math.floor(Math.random() * 6)], u = s.m.material.uniforms;
      s.busy = true; s.kind = kind; s.fuse = s.rise = mark ? 1.3 : 1 + Math.random() * .25; s.t = 0; s.m.geometry = shapes[kind]; u.at.value.set(SKY.x + (mark ? 0 : (Math.random() - .5) * (tall ? 38 : 84)), mark ? 52 : 38 + Math.random() * 26, SKY.z + (mark ? -6 : (Math.random() - .5) * 26)); u.size.value = mark ? 24 : (kind === 'willow' ? 17 : 13) + Math.random() * 6; u.drop.value = kind === 'willow' ? 6.5 : mark ? .8 : 2.6; u.life.value = kind === 'willow' ? 4 : mark ? 4.2 : 2.5; u.flat_.value = mark ? 1 : 0; u.c1.value.set(hue[0]); u.c2.value.set(hue[1]); s.x0 = SKY.x + (Math.random() - .5) * 8; v.boom && v.boom('launch'); }
    show.next = mark ? 2.6 : at < 26 ? .75 + Math.random() * .75 : big ? .2 + Math.random() * .14 : .8; }
  const P = tube.geometry.attributes.position; let glow = 0; const g = glint.material.uniforms.c.value.setRGB(0, 0, 0); let gx = 0, gw = 0;
  shells.forEach((s, i) => { const u = s.m.material.uniforms; for (let j = 0; j < 8; j++) { const f = s.busy && s.fuse > 0 ? 1 - s.fuse / s.rise - j * .035 : -1, e = 1 - (1 - f) ** 2; f > 0 ? P.setXYZ(i * 8 + j, lerp(s.x0, u.at.value.x, e) + Math.sin(f * 40 + j) * .12, lerp(2, u.at.value.y, e), lerp(SKY.z, u.at.value.z, e)) : P.setXYZ(i * 8 + j, 0, -999, 0); }
    if (!s.busy) return; if (s.fuse > 0) { s.fuse -= dt; if (s.fuse <= 0) { v.boom && v.boom('boom'); if (s.kind === 'willow' || s.kind === 'lobster') v.boom && v.boom('crackle'); } return; } s.t += dt; u.t.value = s.t; u.px.value = PX(); s.m.visible = s.t < u.life.value; if (!s.m.visible) { s.busy = false; return; }
    const k = Math.exp(-s.t * 1.7) * smooth(0, .07, s.t); glow += k; g.r += u.c1.value.r * k; g.g += u.c1.value.g * k; g.b += u.c1.value.b * k; gx += u.at.value.x * k; gw += k; });
  P.needsUpdate = true; g.multiplyScalar(.5); glint.visible = gw > .01; if (gw > .01) glint.position.set(lerp(t.cam.position.x, gx / gw, .6), .55, SKY.z - 62); flash = glow; if (!at && !shells.some(s => s.busy)) { show.a = 0; } return clamp(glow, 0, 2.2);
}

return { ledges, sails, get flash() { return flash; }, SKY,
  update(dt, S, v, wx) { time += dt; const w = v.walk, b = S.boat; sailing(S, dt, wx, b); cruiseShip(!!v.ship && v.mode !== 'title'); sealing(dt, w ? w.x : b.x, w ? w.z : b.z, w ? 0 : v.speed || 0, v); return fourth(dt, v.fire || 0, v); } };
};
})();
