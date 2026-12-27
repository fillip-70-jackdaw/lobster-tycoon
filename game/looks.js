/* Lobster Tycoon 2 — how living things and light look: ground, grass, trees, people, reflections and the final picture.
   World hands in its kit of parts; nothing here changes the simulation. */
window.Looks = function (K) {
'use strict';
const { T, G, Kit, C, U, airy, trapModel } = K, { clamp, lerp, smooth, rng } = G, dummy = new T.Object3D();

// ---------- Rounded parts: a kit that keeps smooth normals ----------
// Extra surfaces, painted in the model's own space so they move with it: 10 cloth, 11 skin, 12 boat paint, 13 oilskin, 14 knit, 15 wet deck, 16 to 19 lobster (body, legs, claws, feelers)
class Soft extends Kit {
  constructor() { super(); this.nn = []; }
  add(geo, color, x, y, z, rx, ry, rz) {
    const g = geo.index ? geo.toNonIndexed() : geo, m = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)).setPosition(x || 0, y || 0, z || 0); if (this.m) m.premultiply(this.m);
    if (!g.attributes.normal) g.computeVertexNormals(); const a = g.attributes.position, b = g.attributes.normal, q = new T.Matrix3().getNormalMatrix(m), v = new T.Vector3(), k = C(this.mono || color);
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(b, i).applyMatrix3(q).normalize(); this.nn.push(v.x, v.y, v.z); this.c.push(k.r, k.g, k.b); this.k.push(this.mono ? 0 : this.kind); } return this;
  }
  geo() { const g = new T.BufferGeometry(); for (const [n, a, s] of [['position', this.p, 3], ['color', this.c, 3], ['mk', this.k, 1], ['normal', this.nn, 3]]) g.setAttribute(n, new T.Float32BufferAttribute(a, s)); return g; }
  mesh(shadow) { const m = new T.Mesh(this.geo(), SOFT); m.castShadow = shadow !== false; m.receiveShadow = true; return m; }
  egg(rx, ry, rz, color, x, y, z, a, b, c) { return this.add(new T.SphereGeometry(1, this.lo ? 8 : 14, this.lo ? 5 : 10).scale(rx, ry, rz), color, x, y, z, a, b, c); }
  turn(pts, sx, sz, color, from, len, x, y, z) { return this.add(new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), len ? this.lo ? 3 : 5 : this.lo || 16, from || 0, len || Math.PI * 2).scale(sx, 1, sz), color, x, y, z); }
  // A smooth skin over rows of points. col: a color, or a function of the row
  sheet(P, col, flip) {
    const n = P.length, m = P[0].length, N = [], p = [], q = [], c = [], a = new T.Vector3(), b = new T.Vector3(), V3 = v => new T.Vector3(...v);
    for (let i = 0; i < n; i++) { N.push([]); for (let j = 0; j < m; j++) { a.subVectors(V3(P[i][Math.min(m - 1, j + 1)]), V3(P[i][Math.max(0, j - 1)])); b.subVectors(V3(P[Math.min(n - 1, i + 1)][j]), V3(P[Math.max(0, i - 1)][j])); const w = P.loop && (j === 0 || j === m - 1) ? a.subVectors(V3(P[i][1]), V3(P[i][m - 2])) : a, o = w.cross(b); if (o.lengthSq() < 1e-14) o.set(0, 0, i ? 1 : -1); o.normalize(); if (flip) o.negate(); N[i].push(o.clone()); } }
    for (let i = 0; i < n - 1; i++) { const k = C(typeof col === 'function' ? col(i) : col); for (let j = 0; j < m - 1; j++) for (const [u, v] of flip ? [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]] : [[0, 0], [0, 1], [1, 0], [0, 1], [1, 1], [1, 0]]) { p.push(...P[i + u][j + v]); q.push(...N[i + u][j + v].toArray()); c.push(k.r, k.g, k.b); } }
    const at = this.c.length, g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(q, 3)); this.add(g, '#fff'); if (!this.mono) for (let i = 0; i < c.length; i++) this.c[at + i] = c[i]; return this;
  }
  loft(pts, col, n) { // a tube along a path: [x, y, z, half width, half height]
    n = this.lo ? 5 : n || 12; const V3 = v => new T.Vector3(v[0], v[1], v[2]), P = pts.map((q, i) => { const t = V3(pts[Math.min(pts.length - 1, i + 1)]).sub(V3(pts[Math.max(0, i - 1)])).normalize(), s = new T.Vector3(0, 1, 0).cross(t); if (s.lengthSq() < 1e-4) s.set(1, 0, 0); s.normalize(); const u = t.clone().cross(s); return Array.from({ length: n + 1 }, (_, j) => { const a = -j / n * 6.28319, w = Math.cos(a) * q[3], h = Math.sin(a) * (q[4] === undefined ? q[3] : q[4]); return [q[0] + s.x * w + u.x * h, q[1] + s.y * w + u.y * h, q[2] + s.z * w + u.z * h]; }); }); P.loop = 1; return this.sheet(P, col, true);
  }
  pill(w, h, d, e, color, x, y, z, ry, rx, rz) { // a box with rounded edges
    const n = this.lo ? 2 : 6, g = new T.BoxGeometry(2, 2, 2, n, n, n), a = g.attributes.position, b = g.attributes.normal, H = [w / 2 - e, h / 2 - e, d / 2 - e], v = new T.Vector3(); for (let i = 0; i < a.count; i++) { const q = [a.getX(i), a.getY(i), a.getZ(i)], inn = q.map((c, k) => Math.abs(c) > .5 ? Math.sign(c) * H[k] : c * 2 * H[k]); v.set(...q.map(c => Math.abs(c) > .5 ? Math.sign(c) * (Math.abs(c) - .5) * 2 : 0)); v.normalize(); a.setXYZ(i, inn[0] + v.x * e, inn[1] + v.y * e, inn[2] + v.z * e); b.setXYZ(i, v.x, v.y, v.z); } return this.add(g, color, x, y, z, rx, ry, rz);
  }
  limb(r1, r2, L, color, x, y, z, rx, rz) { return this.turn([[.001, -L - r2 * .7], [r2 * .75, -L - r2 * .4], [r2, -L], [(r1 + r2) / 2 * 1.04, -L / 2], [r1, 0], [r1 * .75, r1 * .6], [.001, r1 * .9]], 1, 1, color, 0, 0, x, y, z); }
}
const SOFT = airy(new T.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: T.DoubleSide }));

// ---------- People ----------
const TORSO = [[.17, -.06], [.225, -.02], [.215, .12], [.205, .24], [.222, .42], [.232, .53], [.222, .61], [.19, .68], [.125, .745], [.075, .79]];
const grow = (d, a, b) => TORSO.filter(p => p[1] >= a && p[1] <= b).map(p => [p[0] + d, p[1]]), SX = 1.26, SZ = .86;
function hat(k, id, coat, y, own) {
  const crown = (r, c) => k.turn([[r, -.03], [r * 1.02, .06], [r * .92, .15], [r * .62, .22], [.001, .25]], 1, 1.08, c, 0, 0, 0, y - .06, -.01);
  if (id === 'straw') { k.as(10); k.turn([[.226, -.03], [.224, .06], [.2, .14], [.13, .165], [.001, .17]], 1, 1.08, '#e6cf98', 0, 0, 0, y - .06, -.01).turn([[.23, 0], [.34, -.02], [.43, -.055], [.43, -.063], [.34, -.03], [.23, -.012]], .98, 1.05, '#dcc386', 0, 0, 0, y - .07, -.01).turn([[.23, 0], [.231, .045]], 1, 1.08, '#8a3f3a', 0, 0, 0, y - .07, -.01).as(0); }
  else if (id === 'cap') { const c = own ? coat : '#b3282d', c2 = own ? C(coat).multiplyScalar(.85).getStyle() : '#9c2227'; k.as(10); crown(.232, c); k.add(new T.SphereGeometry(1, 14, 6, 0, 6.3, 0, 1.57).scale(.18, .035, .24), c2, 0, y - .07, .2, .14).as(0).egg(.02, .014, .02, c2, 0, y + .19, -.01); }
  else if (id === 'watch') { k.as(14); crown(.235, '#2b3f55'); k.turn([[.24, -.05], [.262, -.02], [.262, .05], [.236, .08]], 1, 1.08, '#3a546f', 0, 0, 0, y - .07, -.01).egg(.065, .06, .065, '#e9e2d2', 0, y + .22, -.01).as(0); }
  else if (id === 'skipper') k.as(10).turn([[.24, -.05], [.245, .03], [.33, .1], [.32, .145], [.001, .17]], 1, 1.08, '#f8f4ea', 0, 0, 0, y - .05, 0).as(0).turn([[.247, -.055], [.25, .03]], 1, 1.08, '#1d2a3a', 0, 0, 0, y - .05, 0).add(new T.SphereGeometry(1, 14, 6, 0, 6.3, 0, 1.57).scale(.17, .03, .17), '#14181b', 0, y - .11, .19, .3).egg(.045, .04, .015, '#f2c230', 0, y - .01, .275);
  else if (id === 'lobster') { const c = '#d8351f'; k.as(10); crown(.24, c); for (const s of [-1, 1]) { k.egg(.055, .2, .055, c, s * .24, y + .26, 0, 0, 0, -s * .5).egg(.14, .19, .1, c, s * .4, y + .5, 0, 0, 0, -s * .25).egg(.05, .15, .05, c, s * .33, y + .7, 0, 0, 0, s * .15).egg(.05, .13, .05, c, s * .5, y + .68, 0, 0, 0, -s * .35).as(0).egg(.05, .05, .05, '#fff', s * .09, y + .15, .17).egg(.025, .025, .025, '#111', s * .09, y + .15, .215).as(10); } for (let i = 0; i < 3; i++) k.egg(.14 - i * .03, .05, .1, c, 0, y - .04 - i * .05, -.26 - i * .1, -.4); k.as(0); }
  else if (id === 'souwester') { k.as(13); k.turn([[.222, -.03], [.224, .05], [.205, .12], [.14, .172], [.001, .19]], 1, 1.08, coat, 0, 0, 0, y - .06, -.01); k.turn([[.235, 0], [.33, -.035], [.4, -.075], [.405, -.085], [.33, -.05], [.235, -.02]], .95, 1.12, coat, 0, 0, 0, y - .07, -.05).as(0); }
}
// A face: a skull shaped by brow, sockets, nose, cheekbones, lips and chin. Points crowd toward the front, where the shape is.
const bell = (v, m, w) => Math.exp(-(((v - m) / w) ** 2));
function face(u, v, puff) { // u: -1 to 1 around from the back, v: 0 at the crown, 1 under the chin
  const a = Math.PI * (.5 * u + .5 * u ** 3), b = Math.PI * v, q = Math.sin(b); let x = Math.sin(a) * q * .185, y = Math.cos(b) * .232, z = Math.cos(a) * q * .212; const f = smooth(0, .1, z), ax = Math.abs(x);
  x *= 1 - .2 * smooth(-.06, -.22, y) - .05 * bell(y, .05, .05) * f; if (z > 0) z *= 1 - .07 * smooth(.02, -.12, y); if (y < -.17) z += .02 * f; if (z < 0) y += smooth(-.05, -.2, y) * .05 * smooth(0, -.1, z);
  z += f * (.011 * bell(y, .072, .02) * smooth(.13, .09, ax) - .03 * bell(ax, .07, .033) * bell(y, .03, .026) + .012 * bell(ax, .1, .035) * bell(y, -.03, .028) - .009 * bell(ax, .075, .018) * bell(y, -.085, .035)
    + bell(x, 0, .017 + .012 * smooth(.02, -.05, y)) * (.012 + .046 * smooth(.055, -.045, y)) * smooth(-.077, -.052, y) * smooth(.1, .06, y) + .012 * bell(ax, .024, .011) * bell(y, -.055, .014)
    + smooth(.062, .02, ax) * (.011 * bell(y, -.102, .01) - .008 * bell(y, -.115, .005) + .013 * bell(y, -.129, .011) - .006 * bell(y, -.15, .012)) + .016 * bell(x, 0, .05) * bell(y, -.185, .03));
  if (puff) { const n = Math.hypot(x, y, z) || 1, e = 1 + puff(x, y, z, ax) / n; x *= e; y *= e; z *= e; } return [x, y + .3, z + .005];
}
const skull = (k, col, nu, nv, v0, v1, puff) => { const P = []; for (let i = 0; i <= nv; i++) { P.push([]); for (let j = 0; j <= nu; j++) P[i].push(face(j / nu * 2 - 1, lerp(v0, v1, i / nv), puff)); } P.loop = 1; return k.sheet(P, col, false); };
function head(k, o) { // face forward is +z; origin at the base of the neck
  const F = o.fine ? 1 : o.coarse ? .36 : .6, n = v => Math.round(v * F), s = o.skin || '#e3ab8b', d = C(s).multiplyScalar(.86).getStyle(), hr = o.hair || '#6b4a30', y = .3, keep = k.m, brow = C(hr).multiplyScalar(.8).getStyle(), lip = C(s).lerp(C('#a04a40'), .5).getStyle(); k.m = (keep ? keep.clone() : new T.Matrix4()).multiply(new T.Matrix4().makeScale(.7, .72, .7)); k.as(11).limb(.092, .105, .14, s, 0, .11, -.015); skull(k, s, n(44), n(36), .001, .999);
  for (const e of [-1, 1]) { const E = [e * .07, y + .029, .168], ball = (q, c, ...p) => k.add(new T.SphereGeometry(1, n(12), n(8)).scale(...q), c, ...p); // ears, eyes with lids, brows
    k.loft([[e * .178, y + .045, -.03, .012, .008], [e * .196, y + .035, -.034, .016, .024], [e * .196, y - .005, -.026, .013, .026], [e * .182, y - .045, -.01, .012, .012]], d, 8);
    k.as(0); ball([.0265, .0265, .0265], '#e9e3d8', ...E); ball([.0125, .0125, .005], o.eyes || '#4a6a74', E[0] - e * .002, E[1] - .001, E[2] + .0245); ball([.0058, .0058, .003], '#0c0f10', E[0] - e * .002, E[1] - .001, E[2] + .0282); if (o.fine) ball([.0022, .0022, .001], '#fff', E[0] + .004, E[1] + .004, E[2] + .031); k.as(11);
    k.add(new T.SphereGeometry(.0295, n(14), n(6), 0, 6.2832, 0, 1.32), d, ...E, .12).add(new T.SphereGeometry(.029, n(14), n(5), 0, 6.2832, 0, 1.12), s, ...E, Math.PI - .02);
    k.as(14); if (o.coarse) k.box(.075, .014, .012, brow, e * .07, y + .072, .197, 0, 0, -e * .1); else for (let i = 0; i < 5; i++) ball([.013, .0065, .008], brow, e * (.036 + i * .0165), y + .068 + Math.sin(i / 4 * 2.6) * .011, .204 - i * i * .0021, 0, e * i * .16, e * (.5 - i * .24)); k.as(11); }
  k.as(0).loft([[-.045, y - .114, .182, .003], [-.022, y - .1135, .199, .005], [0, y - .115, .204, .0055], [.022, y - .1135, .199, .005], [.045, y - .114, .182, .003]], lip, 6);
  k.as(14); if (o.beard) skull(k, hr, n(44), n(22), .52, .985, (x, y, z, ax) => { const cheek = -.05 + .062 * smooth(.09, .165, ax), m = smooth(cheek + .012, cheek - .03, y) * smooth(-.06, .0, z), mouth = smooth(.052, .034, ax) * bell(y, -.115, .015), lipT = smooth(.066, .05, ax) * bell(y, -.088, .013), nose = smooth(.034, .024, ax) * smooth(-.082, -.074, y); return -.012 + m * (.03 + .018 * smooth(-.1, -.2, y) + .006 * Math.sin(x * 160 + y * 50) * Math.sin(y * 130)) * (1 - mouth) * (1 - nose) + .014 * lipT * (1 - nose); });
  if (o.hat === 'hair') skull(k, hr, n(36), n(18), .001, .62, (x, y, z, ax) => { const line = z > 0 ? .1 + .02 * Math.sin(x * 22) - smooth(.12, .17, ax) * .11 : -.1; return -.012 + smooth(line - .012, line + .03, y) * (.036 + .007 * Math.sin(x * 90 + z * 60 + y * 30)); });
  else skull(k, hr, n(28), n(12), .3, .72, (x, y, z, ax) => -.012 + smooth(.07, .0, z) * smooth(-.15, -.09, y) * .024);
  if (o.shades) { k.as(0); for (const e of [-1, 1]) k.egg(.043, .032, .012, '#16191c', e * .066, y + .026, .2, 0, e * .3); k.box(.05, .008, .008, '#16191c', 0, y + .034, .213); for (const e of [-1, 1]) k.box(.006, .008, .2, '#16191c', e * .183, y + .034, .1); }
  if (o.long) { k.egg(.17, .24, .09, hr, 0, y - .12, -.13); for (const e of [-1, 1]) k.egg(.04, .17, .08, hr, e * .175, y - .07, -.04); } k.as(0); hat(k, o.hat, o.hatc || o.coat, y + (o.hat === 'souwester' ? .188 : .165), !!o.hatc); k.m = keep;
}
function torso(k, o) { // origin at the hips
  const c = o.coat, dk = C(c).multiplyScalar(.72).getStyle(), F = o.oil ? 13 : 10; k.as(F).turn(TORSO, SX, SZ, c).turn([[.2, -.13], [.262, -.12], [.235, .06]], SX, SZ, c).turn([[.1, .715], [.118, .745], [.112, .79], [.09, .785]], 1.12, 1.02, dk); for (const s of [-1, 1]) k.egg(.085, .075, .09, c, s * .222, .615, 0, 0, 0, -s * .5);
  k.turn(grow(.007, -.1, .7), SX, SZ, dk, -.045, .09); k.as(0); for (let i = 0; i < 4; i++) k.egg(.013, .013, .008, '#e8dfc8', 0, .1 + i * .15, (TORSO[2 + i][0] + .012) * SZ);
  for (const s of [-1, 1]) k.as(F).add(new T.BoxGeometry(.13, .11, .02), dk, s * .13, .1, .172, 0, s * .4).as(0);
  if (o.bib) { k.as(13).turn(grow(.014, -.1, .3), SX, SZ, o.bib).turn(grow(.016, .2, .6), SX, SZ, o.bib, -.62, 1.24).turn(grow(.016, .2, .5), SX, SZ, o.bib, 2.5, 1.28); for (const s of [-1, 1]) k.turn(grow(.022, .4, .77), SX, SZ, '#c8801a', s * .42 - .07, .14).turn(grow(.022, .4, .77), SX, SZ, '#c8801a', Math.PI + s * .34 - .07, .14).egg(.017, .017, .007, '#b9b4a4', s * .115, .52, .204); k.as(0); }
}
const upperArm = (k, o) => k.as(o.oil ? 13 : 10).limb(.088, .07, .34, o.coat, 0, .0, 0).as(0);
const foreArm = (k, o, s) => { k.as(o.oil ? 13 : 10).limb(.08, .066, .25, o.coat, 0, 0, 0).turn([[.074, -.24], [.08, -.22], [.074, -.19]], 1, 1, C(o.coat).multiplyScalar(.72).getStyle()).as(o.glove ? 13 : 11); const h = o.glove || o.skin || '#e3ab8b'; k.egg(.034, .056, .05, h, 0, -.335, .004); const f = (r, L, x, y, z, a) => k.add(new T.CapsuleGeometry(r, L, 1, o.fine ? 6 : 4).translate(0, -L / 2, 0), h, x, y, z, a); for (let i = 0; i < 4; i++) { const z = -.032 + i * .022, L = .042 - Math.abs(i - 1.6) * .005; f(.0125, L, 0, -.375, z, 0).as(k.kind); f(.0115, .03, s * -.012, -.375 - L, z, 0); } f(.014, .045, s * -.02, -.325, .05, -.55); k.as(0); };
const thigh = (k, o) => k.as(o.oil ? 13 : 10).limb(.128, .095, .4, o.legs, 0, 0, 0).as(0);
const shin = (k, o) => { const b = o.boots || '#5a4330'; k.as(o.oil ? 13 : 10).limb(.098, .092, .16, o.legs, 0, 0, 0).as(0).turn([[.075, -.4], [.088, -.36], [.09, -.2], [.108, -.09], [.112, -.075], [.095, -.08]], 1, 1, b).egg(.088, .072, .165, b, 0, -.365, .06).egg(.092, .03, .178, '#d8cdb4', 0, -.415, .06); };
const HIP = .84, SH = .67;
const full = o => ({ legs: '#3a4a55', ...o, glove: o.glove, oil: o.oil || false });
function figure(o) { // hips, spine, head, elbows and knees all move
  o = full(o); const g = new T.Group(), part = (f, x, y, z, to, s) => { const k = new Soft(); f(k, o, s); const m = k.mesh(); m.position.set(x, y, z); (to || g).add(m); return m; };
  const body = part(torso, 0, HIP, 0), hd = part(head, 0, .775, 0, body), arms = [-1, 1].map(s => part(upperArm, s * .25, SH - .078, 0, body)), fore = arms.map((a, i) => part(foreArm, 0, -.34, 0, a, i ? 1 : -1)), legs = [-1, 1].map(s => part(thigh, s * .125, HIP, 0)), low = legs.map(l => part(shin, 0, -.41, 0, l));
  arms.forEach((a, i) => a.rotation.z = (i ? 1 : -1) * .13); fore.forEach(f => f.rotation.x = -.3); return { g, body, head: hd, arms, fore, legs, low, t: 0, cheer: 0 };
}
function pose(k, o, x, y, z, ry, p) { // the same person, still, baked into a boat or a statue. p: arm and leg angles
  o = full(o); p = p || {}; const keep = k.m, M = (x, y, z, rx, ry, rz) => new T.Matrix4().makeRotationFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)).setPosition(x, y, z), base = M(x, y, z, 0, ry); if (p.s) base.scale(new T.Vector3(p.s, p.s, p.s)); if (keep) base.premultiply(keep);
  const at = (...L) => { k.m = base.clone(); for (const m of L) k.m.multiply(m); }, B = M(0, HIP, 0, p.lean || 0); at(B); torso(k, o); at(B, M(0, .775, 0, p.nod || 0, p.look || 0)); head(k, o);
  [-1, 1].forEach((s, i) => { const a = M(s * .25, SH - .078, 0, p.arms ? p.arms[i] : -.95, 0, s * .1), l = M(s * .125, HIP, 0, p.legs ? p.legs[i] : 0); at(B, a); upperArm(k, o); at(B, a, M(0, -.34, 0, p.elbow === undefined ? -.5 : p.elbow)); foreArm(k, o, s); at(l); thigh(k, o); at(l, M(0, -.41, 0, p.legs ? .15 : 0)); shin(k, o); }); k.m = keep;
}
function stride(o, spd, dt, cheer, time) {
  o.t += dt * spd * 1.45; const k = Math.min(1, spd / 3), s = Math.sin(o.t), c = Math.cos(o.t), id = time * 1.7 + (o.seed || 0);
  [1, -1].forEach((e, i) => { o.legs[i].rotation.x = (-s * e * .52 - .06) * k; o.low[i].rotation.x = (.14 + .85 * Math.max(0, c * e) ** 1.4) * k; if (cheer) { o.arms[i].rotation.x = -2.75 + Math.sin(time * 15) * .25 * e; o.fore[i].rotation.x = -.25; } else { o.arms[i].rotation.x = s * e * .55 * k - .03 + Math.sin(id) * .02 * (1 - k); o.fore[i].rotation.x = -.22 - (.3 + .22 * Math.max(0, -s * e)) * k; } });
  o.body.position.y = HIP - .025 * k + Math.abs(c) * .045 * k + (cheer ? Math.abs(Math.sin(time * 7.5)) * .06 : 0); o.body.rotation.set(Math.min(.13, spd * .015), s * .1 * k, c * .03 * k + Math.sin(id * .6) * .014 * (1 - k)); o.head.rotation.set(Math.sin(id * .5) * .04 - .05 * k, -s * .08 * k + Math.sin(id * .37) * .38 * (1 - k), 0); o.body.scale.y = 1 + Math.sin(id * 1.2) * .004;
}
// ---------- A crowd: every tourist drawn from one shared set of parts, tinted per person, so a hundred cost about as many draws as three townspeople ----------
const WHO = [ // heads. skin also colors the arms and legs
  { hat: 'straw', hair: '#6b4a30', skin: '#e3ab8b', long: 1 }, { hat: 'cap', hatc: '#2f5f86', hair: '#4a3328', skin: '#e8b596', shades: 1 }, { hat: 'hair', hair: '#d9b36a', skin: '#efbfa0', long: 1 }, { hat: 'lobster', hair: '#6b4a30', skin: '#e6b090' },
  { hat: 'hair', hair: '#1f1c1b', skin: '#8a5a3c' }, { hat: 'straw', hair: '#d8d2c6', skin: '#e9b89c', shades: 1 }, { hat: 'hair', hair: '#22201f', skin: '#d9a87e', long: 1 }, { hat: 'cap', hatc: '#f1ece0', hair: '#b9b2a6', skin: '#e3a486', beard: 1 },
  { hat: 'hair', hair: '#2a1d18', skin: '#5f3d2a', long: 1, shades: 1 }, { hat: 'cap', hatc: '#3f7a4c', hair: '#22201f', skin: '#b07a52' }, { hat: 'hair', hair: '#8a3f22', skin: '#f0c4a8' }, { hat: 'straw', hair: '#22201f', skin: '#a9714b', long: 1 } ];
const SHIRTS = ['#e8604c', '#f2ede0', '#3d8fb0', '#f0b93a', '#6fae7a', '#d97ba0', '#2f4f73', '#f4f1e8', '#8a6cc0', '#e98f3f', '#58b3b0', '#c23a3a'], SHORTS = ['#c9b38c', '#51677a', '#e3dccb', '#3a4654', '#8b9a72', '#a8876a'];
function throng(max) {
  const mat = airy(new T.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: T.DoubleSide })), all = [], P = {}, W3 = '#ffffff', col = {}, tint = h => col[h] || (col[h] = C(h).clone());
  const add = (id, n, f) => { const k = new Soft(); k.lo = 9; f(k); const m = new T.InstancedMesh(k.geo(), mat, n); m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.count = 0; m.frustumCulled = false; m.castShadow = /head|shirt|skirt|short|shin/.test(id); m.receiveShadow = true; m.visible = false; all.push(m); P[id] = m; };
  WHO.forEach((o, i) => add('head' + i, max, k => head(k, { ...o, coarse: true })));
  add('shirt', max, k => { k.as(10).turn(TORSO, SX, SZ, W3).turn([[.215, -.15], [.25, -.13], [.236, .06]], SX, SZ, W3).turn([[.1, .715], [.118, .745], [.108, .775]], 1.12, 1.02, '#d8d8d8'); for (const s of [-1, 1]) k.egg(.085, .075, .09, W3, s * .222, .615, 0, 0, 0, -s * .5); });
  add('skirt', max, k => k.as(10).turn([[.225, .02], [.27, -.12], [.31, -.28], [.35, -.45]], SX * .9, SZ * 1.05, W3));
  add('sleeve', max * 2, k => k.as(10).limb(.094, .086, .2, W3, 0, 0, 0)); add('arm', max * 2, k => k.as(11).limb(.058, .054, .34, W3, 0, 0, 0));
  add('fore', max * 2, k => { k.as(11).limb(.055, .04, .25, W3, 0, 0, 0).egg(.032, .075, .046, W3, 0, -.345, .004); });
  add('short', max * 2, k => k.as(10).turn([[.001, .1], [.1, .07], [.128, 0], [.122, -.2], [.128, -.36], [.1, -.35]], 1, 1, W3)); add('shin', max * 2, k => k.as(11).limb(.075, .068, .1, W3, 0, .06, 0).limb(.074, .046, .3, W3, 0, -.04, 0)); add('leg', max * 2, k => k.as(11).limb(.105, .078, .36, W3, 0, 0, 0));
  add('shoe', max * 2, k => k.as(10).turn([[.05, -.33], [.058, -.35], [.06, -.39]], 1, 1, '#f2efe6').as(0).egg(.07, .055, .145, W3, 0, -.38, .05).egg(.075, .026, .155, '#f4f1ea', 0, -.415, .05));
  add('pack', max, k => { k.as(10).pill(.34, .42, .18, .07, W3, 0, .4, -.27).pill(.24, .2, .08, .03, '#d0d0d0', 0, .32, -.38); for (const s of [-1, 1]) k.turn(grow(.02, .3, .72), SX, SZ, '#8d8d8d', s * .45 - .08, .16); });
  add('phone', max, k => k.as(0).pill(.085, .17, .016, .007, '#1d2226', 0, 0, 0).box(.07, .14, .004, '#8fb7c9', 0, 0, -.01)); add('cone', max, k => { k.as(0).add(new T.ConeGeometry(.04, .13, 8), '#c98f4a', 0, -.05, 0, Math.PI).egg(.052, .05, .052, '#f6d9dc', 0, .04, 0).egg(.042, .04, .042, '#6b63a8', 0, .1, 0); });
  // one skeleton, posed for each of them in turn
  const O = (x, y, z, to) => { const o = new T.Object3D(); o.position.set(x, y, z); if (to) to.add(o); return o; }, g = O(0, 0, 0), body = O(0, HIP, 0, g), hd = O(0, .775, 0, body), arms = [-1, 1].map(s => O(s * .25, SH - .078, 0, body)), fore = arms.map(a => O(0, -.34, 0, a)), legs = [-1, 1].map(s => O(s * .125, HIP, 0, g)), low = legs.map(l => O(0, -.41, 0, l)), hand = O(.01, -.4, .02, fore[1]), rig = { g, body, head: hd, arms, fore, legs, low, t: 0 }, pick = [];
  const put = (id, o, c) => { const m = P[id], i = m.count++; m.setMatrixAt(i, o.matrixWorld); if (c) m.setColorAt(i, tint(c)); };
  function draw(list, cam, time, dt, cap, still) {
    for (const m of all) m.count = 0; pick.length = 0; const c = cam.position, F = sp.set(0, 0, -1).transformDirection(cam.matrixWorld);
    for (const p of list) { const x = p.x - c.x, z = p.z - c.z, d = Math.hypot(x, z); if (d > 95 || d < (still ? 7 : 1.1)) continue; if (x * F.x + z * F.z < -9) continue; p.far = d; pick.push(p); } // behind you, only the ones near enough to throw a shadow
    if (pick.length > cap) { pick.sort((a, b) => a.far - b.far); pick.length = cap; }
    for (const p of pick) {
      const w = WHO[p.look], v = still ? 0 : p.v, s = p.size; rig.t = p.t; rig.seed = p.seed; stride(rig, v, dt, false, time); p.t = rig.t; g.position.set(p.x, p.y, p.z); g.rotation.y = p.a; g.scale.setScalar(1.06 * s); hd.scale.setScalar(p.kid ? 1.22 : 1); arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * .13; a.rotation.y = 0; }); hand.rotation.set(0, 0, 0);
      const snap = p.snap > 0 || p.hold === 'phone' && !(p.talk > 0) && v < .2, cone = !snap && p.hold === 'cone', A = arms, E = fore;
      if (snap) { A[0].rotation.x = A[1].rotation.x = -1.02; E[0].rotation.x = E[1].rotation.x = -1.12; A[0].rotation.y = .42; A[1].rotation.y = -.42; A[0].rotation.z = A[1].rotation.z = 0; hd.rotation.x = .06; hd.rotation.y *= .2; hand.rotation.x = 2.14; }
      else if (cone) { const lick = Math.max(0, Math.sin(time * .9 + p.seed)) ** 6; A[1].rotation.x = -.5 - lick * .3; E[1].rotation.x = -1.7 - lick * .3; A[1].rotation.z = .02; hand.rotation.x = 2.2 + lick * .6 - .15; hd.rotation.x += lick * .15; }
      else if (p.talk > 0 && v < .2) { A[1].rotation.x = -.7 + Math.sin(time * 5) * .2; E[1].rotation.x = -.9 + Math.sin(time * 7) * .3; }
      g.updateMatrixWorld(true); const coat = SHIRTS[p.shirt], sk = w.long && p.skirt; put('head' + p.look, hd); put('shirt', body, coat); if (sk) put('skirt', body, coat); if (p.pack) put('pack', body, SHIRTS[(p.shirt + 6) % 12]);
      for (let i = 0; i < 2; i++) { put('sleeve', arms[i], coat); put('arm', arms[i], w.skin); put('fore', fore[i], w.skin); put(sk ? 'leg' : 'short', legs[i], sk ? w.skin : SHORTS[p.legs]); put('shin', low[i], w.skin); put('shoe', low[i], p.shirt % 3 ? '#f1ede3' : SHIRTS[(p.shirt + 3) % 12]); }
      if (snap) put('phone', hand); else if (cone) put('cone', hand);
    }
    for (const m of all) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
  }
  return { all, draw, hide() { for (const m of all) m.visible = false; } };
}
// Put a hand on a point in the world: shoulder and elbow work out the rest. i: 0 or 1, w: how much (0 leaves the arm as it was)
const UP = .34, FO = .37, rq = new T.Quaternion(), rA = new T.Vector3(), rB = new T.Vector3(), rC = new T.Vector3(), rM = new T.Matrix4(), rN = new T.Matrix4();
function reach(o, i, p, w) {
  if (w < .002) return; const a = o.arms[i], f = o.fore[i], d = o.body.worldToLocal(rA.copy(p)).sub(a.position), D = clamp(d.length(), .2, UP + FO - .012); if (d.lengthSq() < 1e-6) return; d.normalize();
  const c = clamp((D * D - UP * UP - FO * FO) / (2 * UP * FO), -1, 1), b = Math.acos(c), hy = -(UP + FO * c) / D, hz = FO * Math.sin(b) / D; // where the hand sits before the shoulder turns
  const e = rB.set(i ? .55 : -.55, -1, -.35); e.addScaledVector(d, -e.dot(d)); if (e.lengthSq() < 1e-4) e.set(0, 0, -1).addScaledVector(d, d.z); e.normalize(); // elbows hang down and a little out
  rM.makeBasis(rC.crossVectors(d, e), d, e); rN.set(1, 0, 0, 0, 0, hy, hz, 0, 0, -hz, hy, 0, 0, 0, 0, 1); // rows: the same frame before turning
  rq.setFromRotationMatrix(rM.multiply(rN)); a.quaternion.slerp(rq, w); f.rotation.x += (-b - f.rotation.x) * w;
}
// Down on one knee, stroking along the dog's back. p: 0 standing, 1 all the way down. Call it after stride.
function kneel(o, p, time) {
  for (const l of o.legs) l.position.y = HIP - .39 * p; if (p < .001) return; const to = (v, k, x) => { v[k] += (x - v[k]) * p; }, s = Math.sin(time * 4.2);
  to(o.body.position, 'y', HIP - .39); to(o.body.rotation, 'x', .46); to(o.body.rotation, 'y', s * .2 - .12); to(o.body.rotation, 'z', 0); to(o.head.rotation, 'x', .1); to(o.head.rotation, 'y', s * .1);
  to(o.legs[0].rotation, 'x', -1.5); to(o.low[0].rotation, 'x', 1.5); to(o.legs[1].rotation, 'x', .12); to(o.low[1].rotation, 'x', 1.42);
  to(o.arms[0].rotation, 'x', -.85); to(o.fore[0].rotation, 'x', -.5); to(o.arms[1].rotation, 'x', -1.62 + Math.cos(time * 4.2) * .06); to(o.fore[1].rotation, 'x', -.12);
}
// Fur: the same skin drawn again and again, each a little farther out, with fewer hairs each time
const HAIR = 8, furry = {}; function fur(len) {
  return furry[len] = furry[len] || airy(new T.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), false, { key: 'fur' + len, vh: 'varying float vLy;', vs: `vLy=(float(gl_InstanceID)+1.)/${HAIR}.;transformed+=(normal*vLy*${len.toFixed(3)}+vec3(0.,-1.,-.7)*vLy*vLy*${(len * .6).toFixed(4)})*mk*2.2;`, top: 'varying float vLy;', bump: '',
    surf: `{vec3 q=vLP*vec3(150.,150.,75.);vec3 g=floor(q);float n=hs(g.xy+g.z*17.3),cl=fb(vLP.xy*vec2(17.,8.)+vLP.z*11.);if(n<vLy*(.62+.5*cl)||length(fract(q)-.5)>.78-vLy*.36)discard;${len === .036 ? 'vec3 e=vec3(abs(vLP.x)-.06,(vLP.y-1.018)*1.25,(vLP.z-.69)*.8);if(length(e)<.03&&vLy>.2)discard;' : ''}diffuseColor.rgb*=mix(.62,1.12,vLy)*(.74+.5*cl)*(.92+.16*n);}` });
}
function coat(m, len) { const s = new T.InstancedMesh(m.geometry, fur(len), HAIR), I = new T.Matrix4(); for (let i = 0; i < HAIR; i++) s.setMatrixAt(i, I); s.frustumCulled = false; s.receiveShadow = true; m.add(s); return s; }
function dog() { // a golden retriever
  const g = new T.Group(), k = new Soft(), c = '#c08a44', p = '#e3bd80', d = '#9c6a30', t = new Soft(), hairs = [];
  k.as(.45).loft([[0, .66, -.5, .02, .02], [0, .655, -.47, .1, .11], [0, .635, -.38, .148, .165], [0, .625, -.24, .15, .17], [0, .625, -.06, .138, .155], [0, .61, .12, .158, .19], [0, .605, .27, .165, .21], [0, .65, .39, .145, .19], [0, .76, .46, .112, .145], [0, .87, .505, .098, .115], [0, .95, .545, .09, .1], [0, .98, .56, .03, .03]], c, 18).as(.5).egg(.11, .15, .1, p, 0, .56, .4).egg(.1, .07, .22, p, 0, .47, .1);
  for (const s of [-1, 1]) k.egg(.06, .15, .12, c, s * .1, .56, .28).egg(.065, .15, .14, c, s * .095, .57, -.33);
  k.as(.1).loft([[0, .985, .44, .03, .03], [0, .985, .47, .1, .092], [0, .99, .56, .122, .115], [0, .98, .65, .105, .1], [0, .945, .71, .062, .066], [0, .925, .8, .052, .052], [0, .92, .87, .044, .042], [0, .92, .895, .015, .015]], c, 16).as(.05).egg(.045, .026, .085, p, 0, .888, .79).as(.12).egg(.05, .03, .04, c, 0, 1.03, .66, .5);
  k.as(.22); for (const s of [-1, 1]) k.loft([[s * .095, 1.05, .53, .02, .03], [s * .135, 1.02, .535, .022, .06], [s * .15, .95, .55, .02, .068], [s * .145, .875, .565, .012, .035], [s * .142, .86, .57, .004, .01]], d, 10);
  const bare = new Soft(); bare.as(0).egg(.024, .018, .018, '#17191b', 0, .94, .895).egg(.03, .004, .06, '#3a2320', 0, .893, .84); for (const s of [-1, 1]) bare.egg(.0235, .0165, .014, '#3a2414', s * .06, 1.018, .688, -.35, s * .6).egg(.0165, .0155, .014, '#1c0f08', s * .0615, 1.018, .6915, -.35, s * .6).egg(.0036, .0036, .003, '#fff', s * .0615 + .004, 1.025, .7045); // set out at the coat, or the fur hides them
  bare.add(new T.LatheGeometry([[.112, -.022], [.124, 0], [.112, .022]].map(q => new T.Vector2(...q)), 18).scale(1, 1, 1.18), '#c23a33', 0, .84, .495, 1.0).egg(.02, .024, .007, '#d8b23f', 0, .765, .605, .6);
  t.as(.45).loft([[0, 0, .02, .03, .035], [0, .02, -.08, .036, .042], [0, .035, -.2, .034, .06], [0, .05, -.32, .028, .062], [0, .075, -.42, .018, .04], [0, .09, -.48, .004, .006]], i => i > 2 ? p : c, 10);
  const part = f => { const q = new Soft(); f(q); return q; }, tail = t.mesh(), body = new T.Group(), hide = k.mesh(); tail.position.set(0, .68, -.46); body.add(hide, bare.mesh(false), tail); g.add(body); hairs.push(coat(hide, .036), coat(tail, .075));
  const up = [part(q => q.as(.3).limb(.062, .038, DL[0], c, 0, 0, 0)), part(q => q.as(.38).limb(.085, .038, DL[0], c, 0, 0, 0))], lo = part(q => q.as(.2).limb(.036, .028, DL[1], c, 0, 0, 0).as(.1).egg(.042, .03, .062, p, 0, -DL[1] - .008, .02));
  const low = [], legs = [[-.1, .3], [.1, .3], [-.1, -.32], [.1, -.32]].map(([x, z], i) => { const q = up[i >> 1].mesh(), w = lo.mesh(); hairs.push(coat(q, .04), coat(w, .02)); q.position.set(x, HIPD, z); w.position.y = -DL[0]; q.add(w); g.add(q); low.push(w); return q; }), o = { g, body, tail, legs, low, hairs, t: 0 }; gait(o, 0, 0); return o;
}
const groom = (o, d, low) => { const n = d > (low ? 12 : 17) ? 0 : low ? 5 : HAIR; if (o.fluffy !== n) { o.fluffy = n; for (const m of o.hairs) { m.visible = n > 0; m.count = n; } } }; // from far off the hair costs more than it shows
// The dog's walk, trot and gallop. Each paw stays put on the ground while it bears weight, then lifts and swings
// forward, so at any speed v (units a second) the feet never slide. Steps get longer and quicker as she speeds up.
const DL = [.23, .215], HIPD = .45, GAITS = [[1.2, [.25, .75, 0, .5]], [3, [.5, 1, 0, .5]], [6.5, [.5, .62, 0, .12]]]; // when each paw lands: front left, front right, back left, back right
function gait(o, v, dt) {
  const f = 1.4 + 2.5 * (1 - Math.exp(-v / 3.4)), C = v / f, duty = clamp(.48 / Math.max(C, .01), .16, .7), S = duty * C, run = clamp((v - 3) / 4, 0, 1), go = Math.min(1, v / .7); o.t = (o.t + dt * f * go) % 1;
  let i = v < GAITS[1][0] ? 0 : 1; const A = GAITS[i], Z = GAITS[i + 1], m = clamp((v - A[0]) / (Z[0] - A[0]), 0, 1), w = Math.PI * 2 * o.t, bob = go * (Math.cos(w * 2) * .016 * (1 - run) + Math.sin(w) * .05 * run);
  o.body.position.y = bob; o.body.rotation.x = go * (Math.sin(w * 2) * .012 * (1 - run) + Math.cos(w) * .09 * run); o.body.rotation.z = Math.sin(w) * .025 * go * (1 - run);
  o.legs.forEach((l, n) => {
    const q = (o.t + 2 - lerp(A[1][n], Z[1][n], m)) % 1, air = q > duty, s = air ? (q - duty) / (1 - duty) : q / duty, z = air ? S * (s * s * (3 - 2 * s) - .5) : S * (.5 - s), h = HIPD - .04 - (air ? Math.sin(s * Math.PI) * (.075 + .075 * run) * go : 0);
    const D = Math.min(.443, Math.hypot(z, h)), a = Math.acos(clamp((DL[0] ** 2 + D * D - DL[1] ** 2) / (2 * DL[0] * D), -1, 1)), b = Math.PI - Math.acos(clamp((DL[0] ** 2 + DL[1] ** 2 - D * D) / (2 * DL[0] * DL[1]), -1, 1)), e = n < 2 ? -1 : 1; // front knees bend forward, hocks bend back
    l.rotation.x = Math.atan2(-z, h) + e * a; o.low[n].rotation.x = -e * b;
  });
}
function gull(k, x, y, z, a) { const keep = k.m; k.m = new T.Matrix4().makeRotationY(a).setPosition(x, y, z); if (keep) k.m.premultiply(keep); k.as(0).egg(.1, .11, .22, '#fbfaf5', 0, .24, 0, -.2).egg(.075, .07, .22, '#a7afb4', .055, .28, -.06, -.12, .1).egg(.075, .07, .22, '#a7afb4', -.055, .28, -.06, -.12, -.1).egg(.03, .02, .1, '#2a3035', 0, .24, -.27, -.05).egg(.055, .09, .06, '#fbfaf5', 0, .36, .15, .3).egg(.058, .056, .068, '#fbfaf5', 0, .45, .19).egg(.016, .018, .055, '#e8a62f', 0, .435, .27).egg(.01, .01, .01, '#111', .045, .465, .22).egg(.01, .01, .01, '#111', -.045, .465, .22).limb(.012, .012, .14, '#d98f7a', .035, .15, .02).limb(.012, .012, .14, '#d98f7a', -.035, .15, .02); k.m = keep; }

// ---------- Things people leave in their yards. Each is built at the origin, facing +z ----------
const YARD = {
  truck(k, w, r) { // an island pickup, a little rust around the wheels
    const c = ['#8f2f2a', '#2f4f6b', '#d8d4c8', '#3f5a45', '#5a5f63', '#b98a3a'][Math.floor(r() * 6)], dk = '#22272a', ch = '#b9bec0', p = [[-2.35, .55], [-2.35, 1.12], [-2.2, 1.18], [-.2, 1.18], [.02, 1.2], [.25, 1.86], [.42, 1.93], [-.0, 1.93]]; k.as(12).box(1.72, .62, 4.7, c, 0, .84, 0).box(1.66, .16, 1.5, c, 0, 1.2, 1.55).box(1.5, .08, 1.2, c, 0, 1.3, 1.5); // body, hood
    for (const e of [-1, 1]) k.box(.09, .42, 2.05, c, e * .82, 1.3, -1.28); k.box(1.72, .42, .09, c, 0, 1.3, -2.31).as(0).box(1.55, .05, 1.95, '#3a3d3f', 0, 1.16, -1.28);
    const f = [[.74, 1.16, .86], [.62, 1.86, .34], [.62, 1.9, -.12], [.72, 1.16, -.22]], q = (a, b, C2, d, col) => k.quad(a, b, C2, d, col); k.as(12); for (const e of [-1, 1]) q(...f.map(v => [v[0] * e, v[1], v[2]]), c); q([-.62, 1.88, .36], [.62, 1.88, .36], [.62, 1.94, -.14], [-.62, 1.94, -.14], c); q([-.74, 1.16, .86], [.74, 1.16, .86], [.62, 1.88, .36], [-.62, 1.88, .36], dk); q([-.72, 1.16, -.22], [.72, 1.16, -.22], [.62, 1.92, -.13], [-.62, 1.92, -.13], c); k.as(0);
    const g = '#2b3a42'; for (const e of [-1, 1]) q([e * .745, 1.24, .7], [e * .665, 1.78, .33], [e * .665, 1.8, -.06], [e * .735, 1.24, -.12], g); q([-.63, 1.25, .815], [.63, 1.25, .815], [.55, 1.82, .425], [-.55, 1.82, .425], '#3b4d56'); q([-.55, 1.35, -.215], [.55, 1.35, -.215], [.5, 1.8, -.165], [-.5, 1.8, -.165], g);
    k.box(1.78, .16, .16, ch, 0, .62, 2.4).box(1.78, .16, .14, ch, 0, .62, -2.4).box(1.1, .24, .05, dk, 0, .94, 2.36); for (const e of [-1, 1]) { k.box(.26, .2, .05, '#f7efd2', e * .68, .95, 2.37).box(.14, .24, .05, '#a5241d', e * .76, 1.02, -2.37).box(.12, .14, .2, dk, e * .95, 1.32, .62); for (const z of [1.45, -1.42]) k.add(new T.CylinderGeometry(.4, .4, .26, 14), '#1b1d1f', e * .78, .4, z, 0, 0, Math.PI / 2).add(new T.CylinderGeometry(.2, .2, .28, 10), ch, e * .785, .4, z, 0, 0, Math.PI / 2).add(new T.CylinderGeometry(.47, .47, .06, 14), '#121415', e * .845, .5, z, 0, 0, Math.PI / 2); }
    if (r() < .7) for (let i = 0; i < 3; i++) trapModel(k, -.42 + (i % 2) * .86, 1.5 + (i >> 1) * .62, -1.3, ['#e9b824', '#3f9a62', '#d8602e'][Math.floor(r() * 3)]); else k.as(5).box(.7, .5, .7, '#8a6f4e', .3, 1.42, -1.6).as(0).cyl(.24, .22, .6, 10, '#3b6fa0', -.4, 1.45, -1.2);
  },
  traps(k, w, r) { const n = 5 + Math.floor(r() * 6), c = ['#e9b824', '#3f9a62', '#d8602e', '#4a86b8', '#e9b824'][Math.floor(r() * 5)]; for (let i = 0; i < n; i++) trapModel(k, -1 + (i % 3) * .98 + (r() - .5) * .08, .38 + Math.floor(i / 3) * .64, (r() - .5) * .12, r() < .8 ? c : '#e9b824'); for (let i = 0; i < 5; i++) { const b = ['#e0481a', '#f2c230', '#f3ead2', '#2f7f8a'][Math.floor(r() * 4)]; k.cyl(.13, .1, .36, 8, b, -1.2 + i * .5, .14, 1.35 + r() * .3, 1.4 + r() * .3, r()).cyl(.1, .13, .14, 8, '#f8f4ea', -1.2 + i * .5, .2, 1.6 + r() * .2, 1.4); } k.add(new T.TorusGeometry(.3, .05, 5, 14), '#4b8f7a', 1.5, .08, 1, Math.PI / 2).add(new T.TorusGeometry(.24, .05, 5, 14), '#d9c48a', 1.52, .17, 1, Math.PI / 2); },
  laundry(k, w, r) { for (const s of [-2.3, 2.3]) k.as(5).cyl(.05, .06, 2.4, 6, '#8d8272', s, 1.1, 0).box(.06, .06, 1, '#8d8272', s, 2.2, 0).as(0); const S = new Soft(); S.m = k.m; for (const z of [-.4, .4]) { k.box(4.6, .012, .012, '#e8e4d8', 0, 2.2, z); let x = -2; while (x < 1.7) { const kind = r(), W = kind < .3 ? 1 : .42 + r() * .16, H = kind < .3 ? 1.15 : .5 + r() * .3, c = ['#f4f1e8', '#b9cbd6', '#c9504a', '#e6c667', '#5a7d9a', '#d9cdb8', '#6f8f6a'][Math.floor(r() * 7)], g = new T.PlaneGeometry(W, H, 6, 4), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const v = .5 - a.getY(i) / H; a.setZ(i, Math.sin(a.getX(i) * 9 + x * 5) * .07 * v + v * v * .22); } g.computeVertexNormals(); S.as(10).add(g, c, x + W / 2, 2.19 - H / 2, z); if (kind > .3 && kind < .65) for (const e of [-1, 1]) S.add(new T.PlaneGeometry(.15, .28), c, x + W / 2 + e * (W / 2 + .03), 2.0, z + .02, 0, 0, e * .5); for (const e of [.06, W - .06]) k.box(.025, .07, .03, '#c9a66b', x + e, 2.2, z); x += W + .14; } } return S; },
  garden(k, w, r) { for (const x of [-.95, .95]) { k.as(5).box(1.5, .3, 2.4, '#8d7a62', x, .12, 0).as(8).box(1.36, .06, 2.26, '#4a3627', x, .28, 0).as(0); for (let i = 0; i < 12; i++) { const t = r(), X = x - .45 + (i % 3) * .45, Z = -.85 + Math.floor(i / 3) * .56; if (x < 0) k.ball(.16 + r() * .05, t < .5 ? '#6f9a4c' : '#86ab6a', X, .42, Z, 1); else { k.cyl(.015, .02, .9, 4, '#a08a64', X, .7, Z); for (let j = 0; j < 4; j++) k.ball(.13, '#4f7a38', X + (r() - .5) * .16, .5 + j * .2, Z + (r() - .5) * .16, 0); k.ball(.055, '#c93a26', X + .12, .75, Z + .06, 1).ball(.05, '#d9622e', X - .1, .92, Z + .08, 1); } } }
    const f = '#f4f1e8'; for (const [ax, az, bx, bz] of [[-2.1, 1.7, -.5, 1.7], [.5, 1.7, 2.1, 1.7], [-2.1, -1.7, 2.1, -1.7], [-2.1, -1.7, -2.1, 1.7], [2.1, -1.7, 2.1, 1.7]]) { const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / .22), a = Math.atan2(-(bz - az), bx - ax); for (const y of [.25, .62]) k.box(L, .06, .04, f, (ax + bx) / 2, y, (az + bz) / 2, a); for (let i = 0; i <= n; i++) { const X = lerp(ax, bx, i / n), Z = lerp(az, bz, i / n); k.box(.08, .86, .03, f, X, .42, Z, a).add(new T.ConeGeometry(.058, .1, 4), f, X, .9, Z, 0, a + .785); } } },
  dory(k, w, r) { const n = 9, c = ['#e8c84a', '#f4f1e8', '#7fa7b5'][Math.floor(r() * 3)], P = (i, e, u) => { const t = i / n * 2 - 1, b = (1 - t * t) * .8 + .05, h = .14 + t * t * .3; return u ? [e * b, .62 + h, t * 2.1] : [e * b * .6, .12 + h * .5, t * 1.8]; }; k.as(12); for (let i = 0; i < n; i++) { for (const e of [-1, 1]) k.quad(P(i, e, 0), P(i + 1, e, 0), P(i + 1, e, 1), P(i, e, 1), c); k.quad(P(i, -1, 0), P(i, 1, 0), P(i + 1, 1, 0), P(i + 1, -1, 0), '#7a6a55'); } k.as(0); for (let i = 0; i < 34; i++) { const z = (r() - .5) * 3, b = (1 - (z / 2.1) ** 2) * .6; k.ball(.13 + r() * .07, ['#4f7a38', '#6f9a4c', '#c93a5a', '#e6c667', '#f4f1e8', '#8a63c9'][i % 6], (r() - .5) * 2 * b, .62 + r() * .28, z, 1); } k.as(5).box(1.7, .14, .16, '#6b5a45', 0, .06, .9).box(1.7, .14, .16, '#6b5a45', 0, .06, -.9).as(0); },
  wood(k, w, r) { for (let y = 0; y < 5; y++) for (let i = 0; i < 11 - (y > 3 ? 3 : 0); i++) k.add(new T.CylinderGeometry(.11 + r() * .03, .12, .8, 7), ['#a58a66', '#8f7a5c', '#b59a74'][Math.floor(r() * 3)], -1.25 + i * .24 + (y % 2) * .1, .14 + y * .21, (r() - .5) * .08, Math.PI / 2, 0, 0); k.as(5).cyl(.32, .36, .5, 9, '#8d7455', 1.9, .22, .6).as(0).cyl(.02, .025, .8, 5, '#c9a66b', 2.05, .78, .6, 0, -.5).box(.05, .16, .24, '#7b8286', 1.9, .5, .6); },
  chairs(k, w, r) { const c = ['#f4f1e8', '#2f6f7a', '#b8453a'][Math.floor(r() * 3)]; for (const e of [-1, 1]) { const m = k.m; k.m = m.clone().multiply(new T.Matrix4().makeRotationY(-e * .3).setPosition(e * .75, 0, 0)); for (let i = 0; i < 5; i++) k.box(.13, 1.05 - Math.abs(i - 2) * .08, .035, c, -.3 + i * .15, .82, -.42, 0, -.34); for (let i = 0; i < 4; i++) k.box(.74, .035, .14, c, 0, .4 - i * .025 + .03, .3 - i * .16 + .1); for (const s of [-1, 1]) k.box(.17, .04, .86, c, s * .46, .66, .02).box(.05, .66, .12, c, s * .44, .33, .4).box(.05, .1, 1.15, c, s * .36, .25, -.1, 0, .16); k.m = m; } k.box(.4, .04, .4, c, 0, .44, .1).box(.3, .42, .3, c, 0, .21, .1); }
};

// ---------- The land ----------
const pal = { grass: C('#7f9a45'), dry: C('#9c9550'), forest: C('#3a5730'), bald: C('#c0a08e') };
const lineAt = (x, z) => { const a = x - G.HX, b = z - G.HZ, t = smooth(150, 115, Math.abs(a)) * smooth(52, 24, b) * smooth(-150, -115, b), n = G.fbm(x * .07, z * .07, 3); return lerp(2.1 + n * 2.2, 1.55 + n * .75, G.townAt(x, z) ? 1 : t); }; // height where ledge gives way to turf
function turf(x, z, h, v) { const n = G.fbm(x * .07, z * .07, 3); v.copy(pal.grass).lerp(pal.dry, smooth(.5, .72, G.fbm(x * .035 + 50, z * .035, 2)) * .7).lerp(pal.forest, smooth(.42, .66, n + h * .006)); if (h > 58) v.lerp(pal.bald, smooth(58, 80, h + n * 22 - 8)); return v; }
const GROUND = `{vec3 nn=normalize(vNW);vec2 q=vWP.xz;float y=vWP.y,px=length(fwidth(q)),fine=1.-smoothstep(.06,.7,px),sl=1.-nn.y,a=fb(q*.31),b=fb(q*1.6+9.);
vec3 tf=diffuseColor.rgb*(.66+.42*b+.26*a);tf=mix(tf,tf*vec3(1.16,1.05,.72),smoothstep(.45,.7,fb(q*.85+40.))*.7);tf*=1.-.22*fine*ns(q*vec2(9.,6.));
vec3 rk=mix(vec3(.40,.375,.35),vec3(.52,.375,.31),smoothstep(.36,.62,fb(q*.05+3.)));rk*=.8+.36*b;rk*=mix(1.,.8+.4*ns(q*26.),fine);rk=mix(rk,rk*vec3(.6,.58,.57),smoothstep(.66,.74,ns(q*17.+4.))*fine*.6);
float j=abs(ns(vec2(q.x*.42+q.y*.2,q.y*.17-q.x*.06)+a*.8)-.5),j2=abs(ns(vec2(q.x*.13,q.y*.5)+a+20.)-.5);rk*=1.-.42*(1.-smoothstep(0.,.012+px*.05,j))-.3*(1.-smoothstep(0.,.022+px*.06,j2));
float li=fb(q*2.1+31.);rk=mix(rk,vec3(.42,.42,.33),smoothstep(.55,.68,li)*.32*smoothstep(1.4,2.6,y));rk=mix(rk,vec3(.5,.34,.12),smoothstep(.66,.74,li+.1*(a-.5))*.6*smoothstep(1.3,1.9,y)*(1.-smoothstep(3.5,6.,y)));
gWet=(1.-smoothstep(-.05,.16,y-(.42+.3*uSwell+swash(q)*.75+(b-.5)*.35)))*smoothstep(-.6,.0,y);float w=(a-.5)*1.1+(b-.5)*.7;rk=mix(rk,rk*vec3(.27,.27,.28),smoothstep(1.55,1.15,y+w)); // the black band above the tide
vec3 wd=mix(vec3(.13,.1,.03),vec3(.29,.21,.055),fb(q*vec2(3.1,2.3)+5.))*(.7+.6*ns(q*7.));rk=mix(rk,wd,smoothstep(.95,.5,y+w)); // rockweed
vec3 sd=mix(vec3(.26,.25,.16),vec3(.016,.055,.05),smoothstep(-.5,-10.,y));rk=mix(rk,sd*(.8+.4*b),smoothstep(0.,-.9,y+w*.5));
gTurf=smoothstep(-.3,.4,y-vMk+(a-.5)*2.4+(b-.5)*1.1)*(1.-smoothstep(.24,.44,sl+(b-.5)*.2));if(y<1.4)gTurf=0.;rk*=1.-.42*gWet;diffuseColor.rgb=mix(rk,tf,gTurf);}`;
const GROUND_BUMP = `{vec2 q=vWP.xz;float px=length(fwidth(q)),am=(1.-smoothstep(.05,.45,px))*mix(.42,.3,gTurf);if(am>.01){
#define BH(p) (ns((p)*.9)*.55+ns((p)*2.6+3.)*.26+ns((p)*7.+8.)*.1)
float e=.09,h0=BH(q);vec2 d=vec2(BH(q+vec2(e,0.))-h0,BH(q+vec2(0.,e))-h0)/e;normal=normalize(normal-(viewMatrix*vec4(d.x,0.,d.y,0.)).xyz*am);}}`;
function land(scene) { // split into tiles so the camera only draws what it sees
  const mat = airy(new T.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), false, { key: 'land', top: 'float gTurf=0.,gWet=0.;', surf: GROUND, bump: GROUND_BUMP, rough: 'roughnessFactor=mix(roughnessFactor,.2,gWet);' }), s = G.W.step, TL = 40, v = new T.Color(), H = (i, j) => G.H[clamp(j, 0, G.NZ - 1) * G.NX + clamp(i, 0, G.NX - 1)], out = [];
  for (let tz = 0; tz < G.NZ - 1; tz += TL) for (let tx = 0; tx < G.NX - 1; tx += TL) {
    const p = [], c = [], n = [], k = [], ix = [], id = {}; let top = -99;
    const vert = (i, j) => { const q = j * G.NX + i; if (id[q] !== undefined) return id[q]; const x = G.W.x0 + i * s, z = G.W.z0 + j * s, h = H(i, j), a = H(i - 1, j) - H(i + 1, j), b = H(i, j - 1) - H(i, j + 1), L = Math.hypot(a, 2 * s, b); p.push(x, h, z); n.push(a / L, 2 * s / L, b / L); turf(x, z, h, v); c.push(v.r, v.g, v.b); k.push(lineAt(x, z)); return id[q] = p.length / 3 - 1; };
    for (let j = tz; j < Math.min(tz + TL, G.NZ - 1); j++) for (let i = tx; i < Math.min(tx + TL, G.NX - 1); i++) { const m = Math.max(H(i, j), H(i + 1, j), H(i, j + 1), H(i + 1, j + 1)); if (m < -13) continue; top = Math.max(top, m); const A = vert(i, j), B = vert(i + 1, j), D = vert(i, j + 1), E = vert(i + 1, j + 1); if ((i + j) & 1) ix.push(A, D, B, B, D, E); else ix.push(A, D, E, A, E, B); }
    if (!ix.length) continue; const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setAttribute('mk', new T.Float32BufferAttribute(k, 1)); g.setIndex(ix);
    const m = new T.Mesh(g, mat); m.receiveShadow = true; m.castShadow = top > 4; scene.add(m); out.push(m);
  } return out;
}

// ---------- Leaves and needles, painted onto cards ----------
function paint(w, h, draw, fill) { // see-through pixels keep a leaf color, so edges never go black in the distance
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); draw(g); const d = g.getImageData(0, 0, w, h).data, o = new Uint8Array(d), f = fill; for (let i = 0; i < o.length; i += 4) if (o[i + 3] < 40) { o[i] = f[0]; o[i + 1] = f[1]; o[i + 2] = f[2]; }
  const t = new T.DataTexture(o, w, h); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const bough = () => paint(256, 128, g => { // a spruce branch, trunk end at the left
  const r = rng(77); g.lineCap = 'round'; const needles = (x, y, a, L, dark) => { for (let i = 0; i < L; i += 2.1) { const px = x + Math.cos(a) * i, py = y + Math.sin(a) * i, s = 11 * (1 - i / L * .45); for (const e of [-1, 1]) { const b = a + e * (.75 + r() * .3), l = 96 + r() * 70 - dark; g.strokeStyle = `rgb(${l * .62},${l * .86},${l * .52})`; g.lineWidth = 1.7; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * s, py + Math.sin(b) * s); g.stroke(); } } };
  g.strokeStyle = '#4b3a2a'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 64); g.lineTo(225, 64); g.stroke(); for (let i = 0; i < 13; i++) { const x = 6 + i * 16.5, L = 60 * Math.sin(Math.min(1, (i + 3) / 7) * 1.57) * (1 - i / 15); for (const e of [-1, 1]) needles(x, 64, e * (.85 - i * .025), L + r() * 8, 26 * (1 - i / 13)); } needles(150, 64, 0, 96, 0);
}, [62, 88, 52]);
const leaves = () => paint(512, 256, g => { // left: a spray of leaves. right: a flower
  const r = rng(31); for (let i = 0; i < 230; i++) { const a = r() * 6.28, d = 108 * Math.sqrt(r()), x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * .94, l = 130 + r() * 118, s = 11 + r() * 7; g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = `rgb(${l},${l},${l * .9})`; g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * .75, s, 0); g.quadraticCurveTo(0, s * .75, -s, 0); g.fill(); g.strokeStyle = `rgba(60,60,50,.35)`; g.lineWidth = 1; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke(); g.restore(); }
  for (let i = 0; i < 6; i++) { g.save(); g.translate(384, 128); g.rotate(i * 1.047); g.fillStyle = i % 2 ? '#fff' : '#e8e4e4'; g.beginPath(); g.ellipse(58, 0, 56, 42, 0, 0, 6.3); g.fill(); g.restore(); } g.fillStyle = '#ffe25a'; g.beginPath(); g.arc(384, 128, 24, 0, 6.3); g.fill();
}, [190, 190, 170]);
const SWAY = `{vec4 ip=vec4(0.,0.,0.,1.);
#ifdef USE_INSTANCING
ip=instanceMatrix*ip;
#endif
float gs=sin(uT*1.1+ip.x*.13+ip.z*.17)*.5+sin(uT*2.7+ip.x*.5+transformed.y)*.25;float am=SWAYK;transformed.x+=am*(gs+.35)*(.4+uSea*.9);transformed.z+=am*gs*.6;}`;
const card = (map, k, key) => { const m = airy(new T.MeshStandardMaterial({ vertexColors: true, map, alphaTest: .36, roughness: .9, side: T.DoubleSide }), false, { key, vs: SWAY.replace('SWAYK', k), top: 'uniform vec4 uMe;', un: ['uMe'], surf: 'if(uMe.w>.5){vec3 a=uMe.xyz-cameraPosition,p=vWP-cameraPosition;float t=dot(p,a)/dot(a,a);if(t<1.04){float d=length(p-a*clamp(t,0.,1.));if(fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))>smoothstep(.9,2.3,d)+.06)discard;}}', bump: 'normal=normalize(vNormal);' }); return m; };
class Cards { // position, normal, color, uv
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  v(p, n, c, u, w) { this.p.push(...p); const L = Math.hypot(...n) || 1; this.n.push(n[0] / L, n[1] / L, n[2] / L); this.c.push(c.r, c.g, c.b); this.u.push(u, w); }
  quad(P, N, c, U) { for (const i of [0, 1, 2, 0, 2, 3]) this.v(P[i], N[i] || N[0], c[i] || c, U[i][0], U[i][1]); }
  geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2)); return g; }
}
const g3 = (r, v) => new T.Color(v * r[0], v * r[1], v * r[2]);
function spruceNear(seed) {
  const k = new Cards(), r = rng(seed), W = [1, 1, 1]; let a0 = 0; const N = 19;
  for (let l = 0; l < N; l++) { const t = l / (N - 1), y = .75 + 5.05 * Math.pow(t, .92), R = lerp(2.05, .3, Math.pow(t, .95)) * (.86 + r() * .28), n = Math.round(lerp(9, 5, t)); a0 += .7; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283 + (r() - .5) * .5, c = Math.cos(a), s = Math.sin(a), q = R * (.82 + r() * .36), w = q * .36 + .2, dr = lerp(.62, -.5, t) * q * .55, tl = (r() - .5) * 1.1, U = lerp(.98, 1.25, t);
    const at = (d, e, h) => [c * d - s * e * Math.cos(tl), y + h + e * Math.sin(tl), s * d + c * e * Math.cos(tl)], nI = [c * .55, .75, s * .55], nO = [c, .55, s], cI = g3(W, .42 * U), cM = g3(W, .85 * U), cO = g3(W, 1.25 * U), m = q * .5;
    k.quad([at(0, -w, 0), at(m, -w, -dr * .35), at(m, w, -dr * .35), at(0, w, 0)], [nI, nO, nO, nI], [cI, cM, cM, cI], [[0, 0], [.5, 0], [.5, 1], [0, 1]]); k.quad([at(m, -w, -dr * .35), at(q, -w, -dr), at(q, w, -dr), at(m, w, -dr * .35)], [nO, nO, nO, nO], [cM, cO, cO, cM], [[.5, 0], [1, 0], [1, 1], [.5, 1]]); } }
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, b = a + .9, d = g3([1, 1, 1], .2); k.v([0, 5.5, 0], [0, 1, 0], d, .3, .5); k.v([Math.cos(b) * .62, 1, Math.sin(b) * .62], [Math.cos(b), .3, Math.sin(b)], d, .3, .5); k.v([Math.cos(a) * .62, 1, Math.sin(a) * .62], [Math.cos(a), .3, Math.sin(a)], d, .3, .5); }
  for (let i = 0; i < 3; i++) { const a = i * 2.09, c = Math.cos(a) * .2, s = Math.sin(a) * .2, u = g3(W, 1.2); k.quad([[-c, 5.35, -s], [-c, 6.3, -s], [c, 6.3, s], [c, 5.35, s]], [[-s, .5, c]], u, [[.45, 0], [1, 0], [1, 1], [.45, 1]]); }
  return k.geo();
}
function spruceFar() { // ragged skirts, dark underneath
  const k = new Cards(), r = rng(9), B = C('#4a3a2c'); for (let i = 0; i < 4; i++) { const a = i * 1.571, b = a + 1.571, p = (q, y) => [Math.cos(q) * .16, y, Math.sin(q) * .16]; k.quad([p(a, -.3), p(b, -.3), p(b, 1.5), p(a, 1.5)], [[Math.cos(a), 0, Math.sin(a)]], B, [[0, 0], [0, 0], [0, 0], [0, 0]]); }
  for (let l = 0; l < 6; l++) { const t = l / 5, y = .75 + l * .84, R = lerp(1.85, .5, t), top = Math.min(6.2, y + 1.9 - t * .2), m = 11, P = []; for (let i = 0; i < m; i++) { const a = (i + l * .37) / m * 6.283, q = R * (i % 2 ? .66 : 1.02) * (.88 + r() * .24); P.push([Math.cos(a) * q, y - (i % 2 ? -.12 : .22) * R * .5, Math.sin(a) * q]); }
    const dk = C('#1f3522').multiplyScalar(.9), li = C('#466b3c').lerp(C('#54783f'), t), md = C('#2f4e2e'); for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % m]; k.v([0, top, 0], [a[0], .9, a[2]], dk, 0, 0); k.v(b, [b[0], .55, b[2]], i % 2 ? li : md, 0, 0); k.v(a, [a[0], .55, a[2]], i % 2 ? md : li, 0, 0); } } return k.geo();
}
const blobs = [[0, 3.5, 0, 1.35], [.95, 2.95, .4, .95], [-.85, 3.05, -.35, 1], [.15, 4.45, -.2, .9], [-.3, 2.75, .85, .8]];
function crown(k, r, list, n, size, base, cy) { for (const [x, y, z, R] of list) for (let i = 0; i < n * R; i++) { const u = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - u * u), d = [Math.cos(a) * q, u, Math.sin(a) * q], e = R * (.62 + r() * .38), c = [x + d[0] * e, y + d[1] * e * .88, z + d[2] * e], s = size * (.75 + r() * .5), X = new T.Vector3(r() - .5, r() - .5, r() - .5).normalize(), D = new T.Vector3(...d), Y = X.clone().cross(D).normalize(), Z = Y.clone().cross(new T.Vector3(...d).lerp(X, .25).normalize()).normalize(), N = [c[0] * .6 + d[0], (c[1] - cy) * .5 + d[1] + .35, c[2] * .6 + d[2]], g = base.clone().multiplyScalar(.5 + .32 * (d[1] + 1) + .2 * (e / R)); const P = (i, j) => [c[0] + (Y.x * i + Z.x * j) * s, c[1] + (Y.y * i + Z.y * j) * s, c[2] + (Y.z * i + Z.z * j) * s]; k.quad([P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], [N], g, [[.01, .01], [.49, .01], [.49, .99], [.01, .99]]); } }
function broadNear() { const k = new Cards(); crown(k, rng(12), blobs, 17, .62, C('#ffffff'), 3.2); return k.geo(); }
function trunk() { const k = new Soft(); k.as(5).turn([[.2, -.4], [.13, .3], [.1, 1.6], [.07, 3], [.03, 4.2]], 1, 1, '#d8d2c4'); for (const [a, y, L] of [[.4, 1.7, 1.4], [2.6, 1.9, 1.3], [4.4, 1.6, 1.2]]) k.add(new T.CylinderGeometry(.025, .055, L, 5).translate(0, L / 2, 0).rotateZ(-.75).rotateY(a), '#cfc8b8', 0, y, 0); return k.geo(); }
function pole() { const k = new Soft(); k.as(5).turn([[.2, -.4], [.15, .4], [.1, 3], [.03, 5.6]], 1, 1, '#5b4838'); return k.geo(); }
function broadFar() { const k = new Soft(); k.turn([[.16, -.3], [.1, 2.4]], 1, 1, '#b9b0a0'); const r = rng(8); for (const [x, y, z, R] of blobs) { const g = new T.IcosahedronGeometry(R * 1.05, R > 1.2 ? 1 : 0), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const q = 1 + (G.vnoise(a.getX(i) * 3 + 9, a.getY(i) * 3 + a.getZ(i) * 2 + 9) - .5) * .5; a.setXYZ(i, a.getX(i) * q, a.getY(i) * q * .88, a.getZ(i) * q); } g.computeVertexNormals(); k.add(g, '#e9e9e0', x, y, z); } return k.geo(); }
function rock() { const g = new T.IcosahedronGeometry(1, 1), a = g.attributes.position, k = new Kit(); for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), q = .78 + .5 * G.vnoise(x * 1.3 + 5, z * 1.3 + y * 1.7 + 5); a.setXYZ(i, x * q * 1.15, clamp(y * q, -.8, .72), z * q); } k.as(8).add(g, '#fff'); return k.geo(); }

// White pine: long bare trunk, plumes on level limbs that all stream away from the wind
function pineNear(seed) {
  const k = new Cards(), w = new Soft(), r = rng(seed); w.as(5).turn([[.2, -.4], [.16, .4], [.11, 3.4], [.03, 6.5]], 1, 1, '#66564a');
  for (let l = 0; l < 10; l++) { const t = l / 9, y = 2.3 + 4 * t, n = 3 + (l % 2); for (let i = 0; i < n; i++) { const a = l * 1.9 + i / n * 6.283 + (r() - .5) * .7, c = Math.cos(a), z = Math.sin(a), R = lerp(2.3, .7, t ** 1.4) * (.7 + r() * .45) * (1 + c * .28), up = .1 + t * .35; w.loft([[0, y, 0, .035], [c * R * .5, y + up * R * .3, z * R * .5, .024], [c * R * .92, y + up * R * .8, z * R * .92, .008]], '#5b4b3f', 4);
    for (let q = 0; q < 10; q++) { const d = R * (.4 + q * .068), A = a + (r() - .5) * .75, p = [Math.cos(A) * d, y + up * d * .8 + r() * .16, Math.sin(A) * d], S = .34 + r() * .2, b = A + (r() - .5) * 1.2, X = [Math.cos(b), .16, Math.sin(b)], Y = q % 2 ? [-Math.sin(b) * .55, .5, Math.cos(b) * .55] : [-Math.sin(b), .05, Math.cos(b)], P = (i, j) => [0, 1, 2].map(e => p[e] + X[e] * i * S * 1.25 + Y[e] * j * S * .72), g = g3([.94, 1.06, 1.02], .55 + .62 * (d / R) + r() * .15); k.quad([P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], [[c * .4, 1, z * .4]], g, [[.05, 0], [1, 0], [1, 1], [.05, 1]]); } } } return [k.geo(), w.geo()];
}
function snag(seed, far) { // dead and silver, most of the limbs snapped off
  const k = new Soft(), r = rng(seed); k.as(5).loft([[0, -.4, 0, .19], [.02, .6, 0, .13], [.05, 2.4, .03, .1], [.0, 4.2, .06, .06], [.05, 4.9, .04, .025]].map(q => [...q, q[3]]), '#a8a197', far ? 4 : 8); for (let i = 0; i < 17; i += far ? 3 : 1) { const y = 1.1 + i * .215, a = i * 2.4 + r(), L = (.35 + r() * 1.05) * (1 - i / 26), c = Math.cos(a), z = Math.sin(a); k.loft([[.03, y, .03, .032], [c * L * .55, y - .03, z * L * .55, .02], [c * L, y - .16 * L, z * L, .006]], i % 3 ? '#9a938a' : '#b5afa4', far ? 3 : 4); } return k.geo();
}
function pineFar() { const k = new Soft(); k.loft([[0, -.4, 0, .19], [.02, 6, 0, .04]], '#5d4e42', 5); const r = rng(21); for (let l = 0; l < 9; l++) { const t = l / 8, a = l * 2.2, R = lerp(1.15, .5, t), d = lerp(.95, .1, t), g = new T.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = .72 + .56 * G.vnoise(p.getX(i) * 2.3 + l * 3 + 9, p.getZ(i) * 2.3 + p.getY(i) + 9); p.setXYZ(i, p.getX(i) * q * R * 1.15, p.getY(i) * q * .34, p.getZ(i) * q * R); } g.computeVertexNormals(); k.add(g, C('#33522f').lerp(C('#567a45'), t * .7 + r() * .3), Math.cos(a) * d + .15, 2.5 + 3.9 * t, Math.sin(a) * d); } return k.geo(); }
// Paper birch: slim, leaning, two or three stems, small quick leaves
const birchBlobs = [[.1, 4.75, 0, .8], [.55, 4.0, .35, .9], [-.6, 3.8, -.2, .85], [.15, 3.2, -.7, .8], [-.85, 2.9, .5, .7], [1.05, 3.0, -.1, .72], [.0, 5.45, .1, .5], [.1, 2.7, .8, .6]];
function birchNear() { const k = new Cards(); crown(k, rng(23), birchBlobs, 19, .42, C('#dfe6c4'), 3.6); return k.geo(); }
function birchTrunk() { const k = new Soft(), r = rng(5); for (const [x, z, h, b] of [[.12, 0, 5.4, .1], [-.5, .3, 4.3, .075], [.62, -.25, 4.1, .07]]) { const at = t => [x * (.25 + t * .8), -.3 + h * t, z * (.25 + t * .8), b * (1.15 - t)]; k.as(0).loft([0, .2, .4, .6, .8, 1].map(at), '#ece8dd', 8); for (let i = 0; i < 13; i++) { const q = at(.06 + r() * .7), a = r() * 6.28; k.egg(q[3] * .75, .018 + r() * .02, q[3] * .5, '#39342f', q[0] + Math.cos(a) * q[3] * .55, q[1], q[2] + Math.sin(a) * q[3] * .55, 0, -a + 1.57); } } return k.geo(); }

const near = { trees: [], R: 80, x: 1e9, z: 1e9, caps: [420, 110] };
const WOOD = {}; const wood = (k, key) => WOOD[key] = WOOD[key] || airy(new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: T.DoubleSide }), false, { key, vs: SWAY.replace('SWAYK', k) }); // trunks and far trees bend with the same gusts
function forest(scene) { // detailed trees stand in for the simple ones around you
  const bend = 'max(0.,transformed.y-1.)*.02', B = card(bough(), bend + '+length(position.xz)*.026*(1.+.6*sin(uT*3.3+position.x*3.+position.z*2.))', 'bough'), L = card(leaves(), bend + '+.02*sin(uT*4.1+position.x*5.+position.y*7.)', 'leaf'), W = wood(bend, 'wood'), I = (g, m, n) => { const q = new T.InstancedMesh(g, m, n); q.castShadow = q.receiveShadow = true; q.count = 0; q.frustumCulled = false; scene.add(q); return q; };
  near.leafMat = L; const [wp, wt] = pineNear(6), bare = I(snag(4), W, 40); near.sets = { pine: [[I(spruceNear(3), B, 230), I(pole(), W, 230)], [I(spruceNear(14), B, 230), I(pole(), W, 230)]], leaf: [[I(broadNear(), L, 80), I(trunk(), W, 80)], [I(birchNear(), L, 80), I(birchTrunk(), W, 80)]], white: [[I(wp, B, 70), I(wt, W, 70)]], snag: [[bare]] };
}
const m0 = new T.Matrix4(), zero = new T.Matrix4().makeScale(0, 0, 0), col = new T.Color();
function plant(x, z, h, s, t) { dummy.position.set(x, h - .1, z); dummy.rotation.set(0, t * 6.28, (t - .5) * .08); dummy.scale.set(s, s * (.9 + t * .35), s); dummy.updateMatrix(); return dummy.matrix; }
function focus(x, z, force) {
  if (!force && Math.hypot(x - near.x, z - near.z) < 9) return; near.x = x; near.z = z; const R = near.R, pick = { pine: [], leaf: [], white: [], snag: [] }, touched = new Set();
  for (const t of near.trees) { const d = Math.hypot(t.x - x, t.z - z); if (d < R) pick[t.k].push([d, t]); if (t.on) { t.on = false; t.mesh.setMatrixAt(t.i, plant(t.x, t.z, t.h, t.s, t.t)); touched.add(t.mesh); } }
  for (const k in pick) { const S = near.sets[k], cap = k === 'pine' ? near.caps[0] : k === 'leaf' ? near.caps[1] : k === 'white' ? near.caps[1] * .6 : 40, P = pick[k].sort((a, b) => a[0] - b[0]).slice(0, cap), n = S.map(() => 0); for (const [, t] of P) { const j = S.length > 1 && t.t > .5 ? 1 : 0; if (n[j] >= S[j][0].instanceMatrix.count) continue; m0.copy(plant(t.x, t.z, t.h, t.s, t.t)); for (const q of S[j]) q.setMatrixAt(n[j], m0); t.mesh.getColorAt(t.i, col); if (k === 'leaf') col.multiplyScalar(1.5); S[j][0].setColorAt(n[j]++, col); t.on = true; t.mesh.setMatrixAt(t.i, zero); touched.add(t.mesh); }
    S.forEach((s, j) => s.forEach(q => { q.count = n[j]; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; })); }
  for (const m of touched) m.instanceMatrix.needsUpdate = true;
}

// ---------- Grass and wildflowers, only around someone on foot ----------
const lawn = { N: 72, S: .62, cells: null }; let busy = null; // busy: ground taken by streets, walls and decks
function turfMap(solids, roads, box) { // 1 where nothing may grow
  const [x0, z0, w, h] = box || [G.HX - 160, G.HZ - 170, 380, 260], S = .5, W = w / S, H = h / S, a = new Uint8Array(W * H); const mark = (x, z, r) => { for (let j = Math.floor((z - r - z0) / S); j <= (z + r - z0) / S; j++) for (let i = Math.floor((x - r - x0) / S); i <= (x + r - x0) / S; i++) if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(x0 + i * S - x, z0 + j * S - z) <= r) a[j * W + i] = 1; };
  for (const [x, z, r] of roads) mark(x, z, r); for (const q of solids) for (let u = -q.w - .1; u <= q.w + .1; u += .5) for (let v = -q.d - .1; v <= q.d + .1; v += .5) mark(q.x + u * q.c + v * q.s, q.z - u * q.s + v * q.c, .45);
  busy = (x, z) => { const i = Math.round((x - x0) / S), j = Math.round((z - z0) / S); return i < 0 || j < 0 || i >= W || j >= H ? 0 : a[j * W + i]; };
}
function grass(scene) {
  const k = new Cards(), r = rng(4); for (let i = 0; i < 15; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * .42, x = Math.cos(a) * d, z = Math.sin(a) * d, b = r() * 6.28, w = .011 + r() * .009, h = .26 + r() * .4, l = (.1 + r() * .24) * h, c = Math.cos(b), s = Math.sin(b), N = [c * .25, 1, s * .25], lo = g3([1, 1, 1], .74), mi = g3([1, 1, 1], .96), hi = g3([1.1, 1.04, .8], 1.16), p = (e, y, o) => [x - s * e + c * o, y, z + c * e + s * o];
    k.quad([p(-w, 0, 0), p(w, 0, 0), p(w * .75, h * .55, l * .35), p(-w * .75, h * .55, l * .35)], [N], [lo, lo, mi, mi], [[0, 0], [0, 0], [0, 0], [0, 0]]); k.v(p(-w * .75, h * .55, l * .35), N, mi, 0, 0); k.v(p(w * .75, h * .55, l * .35), N, mi, 0, 0); k.v(p(0, h, l), N, hi, 0, 0); }
  const m = airy(new T.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: T.DoubleSide }), false, { key: 'grass', vs: SWAY.replace('SWAYK', 'position.y*position.y*.32'), surf: '', bump: 'normal=normalize(vNormal);' }), n = lawn.N * lawn.N, q = new T.InstancedMesh(k.geo(), m, n); q.receiveShadow = true; q.castShadow = false; q.frustumCulled = false; q.setColorAt(0, col); q.visible = false; scene.add(q); lawn.mesh = q; lawn.cells = new Int32Array(n * 2).fill(1e6); lawn.live = lawn.N;
}
const j2 = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
function mow(x, z, on) {
  const q = lawn.mesh; q.visible = on; if (!on) return; const N = lawn.live, S = lawn.S, ci = Math.round(x / S), cj = Math.round(z / S), half = N >> 1; let ch = 0;
  for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const i = ci - half + ((a - ci + half) % N + N) % N, j = cj - half + ((b - cj + half) % N + N) % N, s = b * N + a; if (lawn.cells[s * 2] === i && lawn.cells[s * 2 + 1] === j) continue; lawn.cells[s * 2] = i; lawn.cells[s * 2 + 1] = j; ch++;
    const X = (i + j2(i, j, 1)) * S, Z = (j + j2(i, j, 2)) * S, h = G.height(X, Z), sl = Math.hypot(G.height(X + .8, Z) - h, G.height(X, Z + .8) - h) / .8; if (h < lineAt(X, Z) + .35 || h < 2 || sl > .62 || busy && busy(X, Z)) { q.setMatrixAt(s, zero); continue; }
    const wild = smooth(.42, .62, G.fbm(X * .06 + 9, Z * .06, 2)), sc = lerp(.5, 1.15, wild) * (.75 + j2(i, j, 3) * .5); dummy.position.set(X, h - .03, Z); dummy.rotation.set(0, j2(i, j, 4) * 6.28, 0); dummy.scale.set(1.15, sc, 1.15); dummy.updateMatrix(); q.setMatrixAt(s, dummy.matrix); turf(X, Z, h, col).multiplyScalar(.92 + j2(i, j, 5) * .3); q.setColorAt(s, col); }
  if (ch) { q.instanceMatrix.needsUpdate = true; q.instanceColor.needsUpdate = true; } q.count = N * N;
}
let wild = null; const wildMats = [];
function garden(scene, clear) { // lupines, daisies, beach roses and bayberry
  wild = new T.Group(); scene.add(wild); const r = rng(606), L = near.leafMat, sets = { lupine: [], daisy: [], rose: [], bay: [], fern: [] };
  for (let i = 0; i < 26000; i++) { const x = G.HX - 150 + r() * 350, z = G.HZ - 160 + r() * 230, h = G.height(x, z), e = h - lineAt(x, z); if (e < -.1 || h < 2 || busy(x, z) || busy(x + .9, z) || busy(x - .9, z) || busy(x, z + .9) || busy(x, z - .9)) continue; const n = G.fbm(x * .055 + 80, z * .055, 2), q = r();
    if (e < 1.6 && q < .1 && sets.rose.length < 260 && clear(x, z, 1.5)) sets.rose.push([x, z, h, .7 + r() * .7, r()]); else if (n > .55 && e > .5 && q < .55 && sets.lupine.length < 520) sets.lupine.push([x, z, h, .75 + r() * .5, r()]); else if (n < .42 && e > .5 && q < .2 && sets.daisy.length < 380) sets.daisy.push([x, z, h, .8 + r() * .5, r()]); else if (e > .8 && q > .982 && sets.bay.length < 240 && clear(x, z, 1.5)) sets.bay.push([x, z, h, .6 + r() * .8, r()]); else if (h > 9 && q > .93 && sets.fern.length < 300) sets.fern.push([x, z, h, .7 + r() * .6, r()]); }
  const F = (k, x, y, z, s, c, n) => { const N = n || [x, 1, z]; const a = new T.Vector3(...N).normalize(), X = new T.Vector3(1, 0, .2).cross(a).normalize(), Y = a.clone().cross(X), P = (i, j) => [x + (X.x * i + Y.x * j) * s, y + (X.y * i + Y.y * j) * s, z + (X.z * i + Y.z * j) * s]; k.quad([P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], [N], C(c), [[.52, .02], [.98, .02], [.98, .98], [.52, .98]]); };
  const geo = { lupine() { const k = new Cards(), q = rng(2); crown(k, q, [[0, .2, 0, .34]], 16, .2, C('#7d9a55'), 0); for (let i = 0; i < 6; i++) { const a = i * 1.05, d = .12 + q() * .22, x = Math.cos(a) * d, z = Math.sin(a) * d, c = ['#6b52b8', '#8a63c9', '#c77fb8', '#5a4aa8', '#7a5cc4', '#e6d9ee'][i], top = .75 + q() * .35; for (let j = 0; j < 7; j++) for (const e of [0, 1]) { const b = j * 2.1 + e * 3.1, t = j / 6; F(k, x + Math.cos(b) * .035 * (1 - t), lerp(.42, top, t), z + Math.sin(b) * .035 * (1 - t), lerp(.075, .03, t), c, [Math.cos(b), .4, Math.sin(b)]); } } return k.geo(); },
    daisy() { const k = new Cards(), q = rng(3); crown(k, q, [[0, .12, 0, .26]], 12, .15, C('#7f9a4d'), 0); for (let i = 0; i < 9; i++) { const a = i * .7, d = .08 + q() * .3; F(k, Math.cos(a) * d, .38 + q() * .2, Math.sin(a) * d, .065, '#ffffff', [Math.cos(a) * .4, 1, Math.sin(a) * .4 + .3]); } return k.geo(); },
    rose() { const k = new Cards(), q = rng(5); crown(k, q, [[0, .4, 0, .75], [.6, .3, .2, .55], [-.5, .32, -.2, .6]], 24, .3, C('#4f7436'), 0); for (let i = 0; i < 17; i++) { const a = i * 2.4, d = .25 + q() * .85, y = Math.sqrt(Math.max(.1, 1 - d * d * .6)) * .98 + .08; F(k, Math.cos(a) * d, y, Math.sin(a) * d * .85, .1, i % 5 ? '#d8518f' : '#f6d3e2', [Math.cos(a) * d, 1, Math.sin(a) * d]); } return k.geo(); },
    bay() { const k = new Cards(); crown(k, rng(6), [[0, .5, 0, .8], [.45, .35, .4, .55]], 30, .3, C('#5b7a40'), 0); return k.geo(); },
    fern() { const k = new Cards(), q = rng(7); for (let i = 0; i < 9; i++) { const a = i * .7 + q() * .3, c = Math.cos(a), s = Math.sin(a), w = .13, p = (d, y, e) => [c * d - s * e, y, s * d + c * e], n = [c * .4, 1, s * .4], A = C('#5d7f38'), B = C('#86a850'); k.quad([p(0, .02, -.03), p(.4, .5, -w), p(.4, .5, w), p(0, .02, .03)], [n], [A, B, B, A], [[.1, .5], [.25, .1], [.25, .9], [.1, .5]]); k.quad([p(.4, .5, -w), p(.85, .36, -.02), p(.85, .36, .02), p(.4, .5, w)], [n], B, [[.25, .1], [.45, .5], [.45, .5], [.25, .9]]); } return k.geo(); } };
  for (const id in sets) { const A = sets[id]; if (!A.length) continue; const m = new T.InstancedMesh(geo[id](), L, A.length); A.forEach(([x, z, h, s, t], i) => { dummy.position.set(x, h - .06, z); dummy.rotation.set(0, t * 6.28, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, col.setHSL(.2, .1, .9 + t * .1)); }); m.receiveShadow = true; m.castShadow = id === 'rose' || id === 'bay'; m.frustumCulled = false; m.userData.id = id; wild.add(m); }
}

// ---------- The picture: soft corner shadows, glow, sun haze, and reflections on the water ----------
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (fs, un) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 u;' + fs, uniforms: un, depthTest: false, depthWrite: false });
const V = v => ({ value: v }); let px = null, flat = null;
function picture(R) {
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; flat = new T.Scene(); flat.add(quad); const oc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), I = V(new T.Matrix4()), S = V(new T.Vector2()), half = { type: T.HalfFloatType, depthBuffer: false };
  const D = `uniform sampler2D tD;uniform mat4 uI;vec3 at(vec2 p){vec4 q=uI*vec4(p*2.-1.,texture2D(tD,p).r*2.-1.,1.);return q.xyz/q.w;}`;
  const ao = pass(`uniform vec2 uS;uniform float uP;uniform vec4 uY;${D}void main(){float z0=texture2D(tD,u).r;vec3 p=at(u);float wy=dot(uY,vec4(p,1.));if(z0>.99999||-p.z>150.||wy<.35){gl_FragColor=vec4(1.);return;}
    vec2 e=1./uS;vec3 a=at(u+vec2(e.x,0.))-p,b=p-at(u-vec2(e.x,0.)),c=at(u+vec2(0.,e.y))-p,d=p-at(u-vec2(0.,e.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
    float r=1.25,sr=clamp(r*uP/-p.z,2.*e.y,.16),o=0.,w=fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))));
    for(int i=0;i<10;i++){float f=(float(i)+.5+w*.5)/10.,t=(float(i)*2.4)+w*6.283;vec2 q=vec2(cos(t)*uS.y/uS.x,sin(t))*sr*f;vec3 v=at(u+q)-p;float L=length(v);o+=max(0.,dot(v,n)/(L+.001)-.12-.004*-p.z)*(1.-smoothstep(r*.6,r*1.7,L));}
    gl_FragColor=vec4(clamp(1.-o*.21*smoothstep(.35,1.1,wy),0.,1.),0.,0.,1.);}`, { tD: V(null), uI: I, uS: S, uP: V(1), uY: V(new T.Vector4()) });
  const soft = pass(`uniform sampler2D tA,tD;uniform vec2 uS;uniform vec2 uNF;float ln(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}void main(){vec2 e=1./uS;float z=ln(texture2D(tD,u).r),s=texture2D(tA,u).r*.05,w=.05;for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec2 p=u+(vec2(float(i),float(j))-1.5)*e;float k=exp(-abs(ln(texture2D(tD,p).r)-z)*2.5/(1.+z*.04));s+=texture2D(tA,p).r*k;w+=k;}gl_FragColor=vec4(s/max(w,.001),0.,0.,1.);}`, { tA: V(null), tD: V(null), uS: S, uNF: V(new T.Vector2(.5, 2600)) });
  const bright = pass(`uniform sampler2D tC,tD;uniform vec2 uE;uniform float uTh;void main(){vec3 s=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.)*uE;vec3 c=min(texture2D(tC,u+o).rgb,vec3(12.));if(any(isnan(c)))c=vec3(0.);float l=max(c.r,max(c.g,c.b));s+=c*smoothstep(uTh,uTh*1.8,l);}gl_FragColor=vec4(s*.25,step(.99999,texture2D(tD,u).r));}`, { tC: V(null), tD: V(null), uE: V(new T.Vector2()), uTh: V(1) });
  const blur = pass(`uniform sampler2D tC;uniform vec2 uE;void main(){vec4 s=texture2D(tC,u)*.227;s+=(texture2D(tC,u+uE*1.385)+texture2D(tC,u-uE*1.385))*.316;s+=(texture2D(tC,u+uE*3.23)+texture2D(tC,u-uE*3.23))*.0703;gl_FragColor=s;}`, { tC: V(null), uE: V(new T.Vector2()) });
  const rays = pass(`uniform sampler2D tC;uniform vec2 uSp;uniform float uK,uAs;void main(){float s=0.,w=fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))));vec2 d=(uSp-u)*.86/18.;vec2 p=u+d*w;for(int i=0;i<18;i++){vec2 q=(p-uSp)*vec2(uAs,1.);s+=texture2D(tC,p).a*exp(-dot(q,q)*7.)*(1.-float(i)/26.);p+=d;}gl_FragColor=vec4(s/18.*uK);}`, { tC: V(null), uSp: V(new T.Vector2()), uK: V(0), uAs: V(1) });
  const last = pass(`uniform sampler2D tC,tA,tB,tW,tR;uniform vec3 uSunC;uniform float uB,uAO;void main(){vec3 c=texture2D(tC,u).rgb;if(any(isnan(c)))c=texture2D(tC,u+.004).rgb;float a=mix(1.,texture2D(tA,u).r,uAO);c*=mix(vec3(a),vec3(1.),vec3(.0,.02,.05)*(1.-a));c+=(texture2D(tB,u).rgb*.55+texture2D(tW,u).rgb*.75)*uB;c+=uSunC*texture2D(tR,u).r;gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 g=gl_FragColor.rgb;g=mix(vec3(dot(g,vec3(.3,.59,.11))),g,1.07);g=mix(g,g*g*(3.-2.*g),.16);vec2 v=u-.5;g*=1.-dot(v,v)*.26;g+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;gl_FragColor.rgb=g;}`, { tC: V(null), tA: V(null), tB: V(null), tW: V(null), tR: V(null), uSunC: U.uSunC, uB: V(.3), uAO: V(1) });
  px = { R, quad, oc, ao, soft, bright, blur, rays, last, S, I, half, rt: null };
}
function size(w, h) {
  if (!px) return; if (px.rt) for (const k of Object.values(px.rt)) { if (k.depthTexture) k.depthTexture.dispose(); k.dispose(); } const rt = (a, b, o) => new T.WebGLRenderTarget(Math.max(2, a >> 0), Math.max(2, b >> 0), o || px.half), d = new T.DepthTexture(Math.max(2, w), Math.max(2, h));
  px.rt = { main: rt(w, h, { type: T.HalfFloatType, samples: 4, depthTexture: d }), a: rt(w / 2, h / 2), b: rt(w / 2, h / 2), q1: rt(w / 4, h / 4), q2: rt(w / 4, h / 4), r: rt(w / 4, h / 4), s1: rt(w / 14, h / 14), s2: rt(w / 14, h / 14) }; px.w = w; px.h = h;
}
const ref = { cam: null, rt: null, up: new T.Vector3(), f: new T.Vector3(), sz: new T.Vector2() };
function mirror(R, scene, cam, hide, share) { // the harbor upside down, seen from under the surface
  if (!ref.cam) { ref.cam = new T.PerspectiveCamera(); ref.rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }); U.uRef.value = ref.rt.texture; } R.getDrawingBufferSize(ref.sz); const w = Math.round(ref.sz.x * share), h = Math.round(ref.sz.y * share); if (ref.rt.width !== w || ref.rt.height !== h) ref.rt.setSize(w, h);
  const c = ref.cam; cam.updateMatrixWorld(); c.position.copy(cam.position); c.position.y *= -1; ref.up.set(0, 1, 0).transformDirection(cam.matrixWorld); ref.f.set(0, 0, -1).transformDirection(cam.matrixWorld); c.up.set(ref.up.x, -ref.up.y, ref.up.z).multiplyScalar(-1); ref.f.y *= -1; c.lookAt(c.position.x + ref.f.x, c.position.y + ref.f.y, c.position.z + ref.f.z); c.near = .5; c.far = 600; c.fov = cam.fov; c.aspect = cam.aspect; c.updateProjectionMatrix(); c.projectionMatrix.elements[8] = cam.projectionMatrix.elements[8]; c.projectionMatrix.elements[9] = -cam.projectionMatrix.elements[9]; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
  U.uRefM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  const was = hide.map(o => o && o.visible); hide.forEach(o => o && (o.visible = false)); U.uClip.value = 1; const keep = R.getRenderTarget(), al = R.getClearAlpha(); R.setClearAlpha(0); R.setRenderTarget(ref.rt); R.clear(); R.render(scene, c); R.setRenderTarget(keep); R.setClearAlpha(al); U.uClip.value = 0; hide.forEach((o, i) => o && (o.visible = was[i])); R.shadowMap.autoUpdate = false;
}
const sp = new T.Vector3();
function draw(R, scene, cam, o) { // o: ao, sun haze strength, bloom threshold and strength
  const t = px.rt, go = (m, to) => { px.quad.material = m; R.setRenderTarget(to); R.render(flat, px.oc); }; R.setRenderTarget(t.main); R.clear(); R.render(scene, cam); const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; px.I.value.copy(cam.projectionMatrixInverse); const D = t.main.depthTexture, u = px.last.uniforms;
  if (o.ao) { px.S.value.set(t.a.width, t.a.height); px.ao.uniforms.tD.value = px.soft.uniforms.tD.value = D; { const e = cam.matrixWorld.elements; px.ao.uniforms.uY.value.set(e[1], e[5], e[9], e[13]); } px.ao.uniforms.uP.value = cam.projectionMatrix.elements[5] * .5; go(px.ao, t.a); px.soft.uniforms.tA.value = t.a.texture; px.soft.uniforms.uNF.value.set(cam.near, cam.far); go(px.soft, t.b); }
  const b = px.bright.uniforms; b.tC.value = t.main.texture; b.tD.value = D; b.uE.value.set(1 / px.w, 1 / px.h); b.uTh.value = o.th; go(px.bright, t.q1); sp.copy(U.uSun.value).multiplyScalar(1000).add(cam.position).project(cam); const inF = sp.z < 1 ? clamp(1.7 - Math.max(Math.abs(sp.x), Math.abs(sp.y)), 0, 1) : 0, r = px.rays.uniforms; r.tC.value = t.q1.texture; r.uSp.value.set(sp.x * .5 + .5, sp.y * .5 + .5); r.uK.value = o.rays * inF; r.uAs.value = px.w / px.h; go(px.rays, t.r);
  const bl = (src, a, b2, w, h) => { const q = px.blur.uniforms; q.tC.value = src.texture; q.uE.value.set(1 / w, 0); go(px.blur, b2); q.tC.value = b2.texture; q.uE.value.set(0, 1 / h); go(px.blur, a); }; bl(t.q1, t.q1, t.q2, t.q1.width, t.q1.height); bl(t.q1, t.s1, t.s2, t.s1.width, t.s1.height); bl(t.s1, t.s1, t.s2, t.s1.width * .6, t.s1.height * .6);
  u.tC.value = t.main.texture; u.tA.value = t.b.texture; u.tB.value = t.q1.texture; u.tW.value = t.s1.texture; u.tR.value = t.r.texture; u.uB.value = o.glow; u.uAO.value = o.ao ? 1 : 0; go(px.last, null); R.shadowMap.autoUpdate = sh;
}
return { wood, snag, pineFar, groom, YARD, Soft, SOFT, figure, pose, stride, throng, kneel, reach, dog, gait, gull, land, forest, focus, near, spruceFar, broadFar, rock, turfMap, grass, mow, lawn, garden, get wild() { return wild; }, picture, size, draw, mirror };
};
