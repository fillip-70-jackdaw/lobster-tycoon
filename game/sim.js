/* Lobster Tycoon 2 — simulation. No DOM, no graphics: everything here also runs in Node (see tests/). */
(function (root) {
'use strict';

// ---------- Random numbers ----------
function rng(seed) {
  let t = seed | 0;
  return () => {
    t = (t + 0x6D2B79F5) | 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(...parts) {
  let h = 2166136261;
  for (const c of parts.join('|')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h | 0;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------- Geography: a compressed Penobscot Bay. x is east, z is south. ----------
const W = { x0: -800, z0: -600, w: 1600, d: 1200, step: 4 };
const NX = W.w / W.step + 1, NZ = W.d / W.step + 1;

function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const h = (a, b) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(h(xi, zi), h(xi + 1, zi), u), lerp(h(xi, zi + 1), h(xi + 1, zi + 1), u), v);
}
function fbm(x, z, o) { let s = 0, a = .5, t = 0; for (let i = 0; i < (o || 4); i++) { s += a * vnoise(x, z); t += a; a *= .5; x = x * 2.03 + 17.1; z = z * 2.03 - 9.7; } return s / t; }

const HARBOR = typeof module !== 'undefined' && typeof require === 'function' ? require('./harbor.js') : root.HARBOR;
const SHORES = typeof module !== 'undefined' && typeof require === 'function' ? require('./shores.js') : root.SHORES;
const BAY = typeof module !== 'undefined' && typeof require === 'function' ? require('./bay.js') : root.BAY;
// The coast from Port Clyde to Schoodic, one byte a cell: above 128 is height, below it is distance offshore (tools/bake-bay.py)
const COAST = (() => { const s = typeof atob === 'function' ? atob(BAY.v) : Buffer.from(BAY.v, 'base64').toString('binary'), f = new Float32Array(NX * NZ); for (let i = 0; i < f.length; i++) { const v = s.charCodeAt(i) - 128; f[i] = v > 0 ? (v / 12) ** 2 : -((v / 11) ** 2); } return f; })();
// The real seabed from NOAA's survey, a byte every eight units, thirds of a meter; past 20 meters it is squeezed, or most of the bay would be out of a trap line's reach. feet() undoes that
const SEACHART = typeof module !== 'undefined' && typeof require === 'function' ? require('./chart.js') : root.SEACHART;
const BED = (() => { const s = typeof atob === 'function' ? atob(SEACHART.floor) : Buffer.from(SEACHART.floor, 'base64').toString('binary'), f = new Float32Array(s.length); for (let i = 0; i < f.length; i++) f[i] = s.charCodeAt(i) / 3; return f; })();
const bed = (x, z) => { const u = clamp((x + 800) / 8, 0, 199.99), v = clamp((z + 600) / 8, 0, 149.99), i = u | 0, j = v | 0, k = j * 201 + i; return lerp(lerp(BED[k], BED[k + 1], u - i), lerp(BED[k + 201], BED[k + 202], u - i), v - j); };
const feet = d => Math.round((d <= 20 ? d : 20 + (d - 20) / .36) * 3.281);
const HX = 35, HZ = -156; // where the real harbor's origin sits in the bay
const NAMED = HARBOR.isles.map(i => ({ ...i, x: i.x + HX, z: i.z + HZ }));
// Signed distance to an island's real outline, positive inside.
function outline(i, x, z) {
  const c = Math.hypot(x - i.x, z - i.z); if (c > i.r * 2 + 45) return i.r - c;
  const px = x - i.x, pz = z - i.z, P = i.p; let d = 1e9, inn = false;
  for (let k = 0, j = P.length - 1; k < P.length; j = k++) {
    const [ax, az] = P[j], [bx, bz] = P[k], ex = bx - ax, ez = bz - az, t = clamp(((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    d = Math.min(d, Math.hypot(px - ax - ex * t, pz - az - ez * t)); if ((az > pz) !== (bz > pz) && px < ex * (pz - az) / ez + ax) inn = !inn;
  }
  return inn ? d : -d;
}
// Lobster boats on their moorings, either side of the channel
const MOORED = [[-88, 66], [-76, 80], [-62, 70], [-48, 84], [-36, 68], [-92, 90], [-66, 96], [-30, 96], [-20, 80], [82, 86], [97, 80], [110, 94], [126, 74], [92, 100]].map(([x, z], i) => ({ x: x + HX, z: z + HZ, a: 2.7 + (i * 7 % 5) * .13, k: i }));

const ROCK = [-112, 564];
const cell = (x, z) => COAST[clamp(Math.round((z - W.z0) / W.step), 0, NZ - 1) * NX + clamp(Math.round((x - W.x0) / W.step), 0, NX - 1)];
const LEDGES = Object.values(BAY.spots).filter(([x, z]) => cell(x, z) < -4 && Math.abs(x) < 780); // lighthouses that stand on a ledge of their own
const PORTS = {
  stonington: { id: 'stonington', name: 'Stonington', x: 55, z: -140, sx: 55, sz: -108, dir: [0, 1], job: 'Home port', blurb: 'Home. The biggest lobster landing in Maine, and a steady market.', price: .9, cap: 260, houses: 0 },
  rockland: { id: 'rockland', name: 'Rockland', sx: -573, sz: 118, dir: SHORES.rockland.dir, job: 'Bulk contracts', blurb: 'A working harbor. The packing plant buys by the ton, fresh or tired.', price: 1.05, cap: 620, houses: 44 },
  camden: { id: 'camden', name: 'Camden', sx: -551, sz: -224, dir: SHORES.camden.dir, job: 'Chefs at suppertime', blurb: 'Schooners and inns. The chefs want a few perfect Selects, and they want them by supper.', price: 1.17, cap: 260, houses: 38 },
  barharbor: { id: 'barharbor', name: 'Bar Harbor', sx: 622, sz: -400, dir: SHORES.barharbor.dir, job: 'Cruise ship days', blurb: 'Summer money. When a cruise ship is in, nobody pays more.', price: 1.32, cap: 330, houses: 46 },
  matinicus: { id: 'matinicus', name: 'Matinicus', sx: -190, sz: 420, dir: SHORES.matinicus.dir, job: 'Offshore base', blurb: 'Twenty miles out, on the best bottom in the bay. Pays little, and it’s a long way home in a blow.', price: .8, cap: 160, houses: 9 },
};
const GROUNDS = [
  { id: 'merchant', name: 'Merchant Row', x: 120, z: 10, r: 130 },
  { id: 'jericho', name: 'Jericho Bay', x: 325, z: -95, r: 90 },
  { id: 'iah', name: 'Isle au Haut Bay', x: -10, z: 185, r: 120 },
  { id: 'east', name: 'East Penobscot', x: -200, z: -215, r: 90 },
  { id: 'hurricane', name: 'West Penobscot', x: -350, z: 105, r: 100 },
  { id: 'frenchman', name: 'Blue Hill Bay', x: 318, z: -215, r: 90 },
  { id: 'matinicus', name: 'Matinicus Ledge', x: -110, z: 400, r: 120 },
  { id: 'outer', name: 'The Outer Fall', x: 315, z: 295, r: 170 },
];

function rawHeight(x, z) {
  const n = fbm(x * .016 + 40, z * .016 + 70, 4) - .5, n2 = fbm(x * .055, z * .055, 3) - .5;
  const land = cell(x, z); let best = land > 0 ? .01 : land, bh = 0;
  { const o = (1 - Math.hypot((x - ROCK[0]) / 16, (z - ROCK[1]) / 12)) * 12 + n2 * 9; if (o > best) { best = o; bh = 8; } }
  for (const q of LEDGES) { const o = 7 - Math.hypot(x - q[0], z - q[1]) + n2 * 3; if (o > best) { best = o; bh = 3.4; } }
  for (const i of NAMED) { const o = outline(i, x, z), sd = (o < 0 ? o * 2 : o) + n2 * 2.4; if (sd > best) { best = sd; bh = i.h; } }
  if (best > 0) {
    if (!bh) return land * (1 + n * .22) + n2 * 1.5 * smooth(2, 7, land);
    const h = bh * (1 - Math.exp(-best / (bh * 1.5))) * (.8 + n * 1.3);
    return Math.max(h, Math.min(best * .35, 1.2)) + n2 * 1.5 * smooth(3, 12, best);
  }
  return Math.min(-.15 + best * .06, -(Math.max(5, bed(x, z)) + n2 * 5) * (1 - Math.exp(best / 14)));
}
const H = new Float32Array(NX * NZ);
// Town maps meet the bay along a ragged line, never a ruled one
const ragged = (x, z) => Math.min(0, (fbm(x * .035 + 9, z * .035 + 31, 3) - .62) * 60);
// Real terrain around Stonington: positive cells are decimeters of hill, negative are distance offshore.
function townHeight(x, z, wild) {
  const Q = HARBOR, lx = x - HX - Q.x0, lz = z - HZ - Q.z0, w = (Q.nx - 1) * 4, d = (Q.nz - 1) * 4; if (lx < 0 || lz < 0 || lx > w || lz > d) return wild;
  const i = Math.min(lx / 4 | 0, Q.nx - 2), j = Math.min(lz / 4 | 0, Q.nz - 2), u = lx / 4 - i, v = lz / 4 - j, k = j * Q.nx + i, f = q => { const h = Q.h[q] / 10; return h > 0 ? h : -Math.min(9, .4 - h * .42); };
  const t = lerp(lerp(f(k), f(k + 1), u), lerp(f(k + Q.nx), f(k + Q.nx + 1), u), v);
  return lerp(wild, t, smooth(0, 34, Math.min(lx, w - lx, lz) + ragged(x, z)) * smooth(0, 14, d - lz));
}
// The other harbors stand on their real shorelines and hills, baked into shores.js. Harbor-local: +b out to sea along the pier, a along the shore.
const inland = (p, x, z) => { const a = Math.atan2(p.dir[0], p.dir[1]), c = Math.cos(a), s = Math.sin(a), u = x - p.sx, v = z - p.sz; return [u * c - v * s, u * s + v * c]; };
const outward = (p, a, b) => { const f = Math.atan2(p.dir[0], p.dir[1]), c = Math.cos(f), s = Math.sin(f); return [p.sx + a * c + b * s, p.sz - a * s + b * c]; };
const BREAKWATER = [[108, 116], [44, 134]], CURTIS = [40, 160]; // Rockland's breakwater, Camden's Curtis Island (both harbor-local), Matinicus Rock
// how far to the nearest street, on a four-unit grid; 99 means nowhere near
const STREETS = {}; for (const id in SHORES) { const Q = SHORES[id], g = new Uint8Array(Q.nx * Q.nz).fill(99); for (const r of Q.roads) for (const [a, b] of r.p) { const [X, Z] = outward(PORTS[id], a, b), x = X - PORTS[id].sx - Q.x0, z = Z - PORTS[id].sz - Q.z0, i = Math.round(x / 4), j = Math.round(z / 4); for (let v = Math.max(0, j - 9); v <= Math.min(Q.nz - 1, j + 9); v++) for (let u = Math.max(0, i - 9); u <= Math.min(Q.nx - 1, i + 9); u++) { const d = Math.hypot(u * 4 - x, v * 4 - z), k = v * Q.nx + u; if (d < g[k]) g[k] = d; } } STREETS[id] = g; }
const street = (id, x, z) => { const Q = SHORES[id], p = PORTS[id], i = Math.round((x - p.sx - Q.x0) / 4), j = Math.round((z - p.sz - Q.z0) / 4); return i < 0 || j < 0 || i >= Q.nx || j >= Q.nz ? 99 : STREETS[id][j * Q.nx + i]; };
const townAt = (x, z) => { for (const id in SHORES) if (street(id, x, z) < 17) return id; return ''; };
function shoreHeight(x, z, wild) {
  for (const id in SHORES) if (wild > 8) { // the mountains stand back from the towns and slope up, instead of rising like a wall
    const p = PORTS[id], out = Math.max(0, Math.hypot(x - p.sx, z - p.sz) - 118 - fbm(x * .02, z * .02, 2) * 40), cap = 13 + out * .4 * (.75 + fbm(x * .02, z * .02, 2) * .5);
    if (wild > cap) wild = cap + (wild - cap) * smooth(60, 300, out);
  }
  const near = []; for (const id in SHORES) { const Q = SHORES[id], p = PORTS[id], rx = x - p.sx - Q.x0, rz = z - p.sz - Q.z0, w = (Q.nx - 1) * 4, d = (Q.nz - 1) * 4, lx = clamp(rx, 0, w), lz = clamp(rz, 0, d), o = Math.hypot(rx - lx, rz - lz); if (o < 60) near.push({ id, Q, p, lx, lz, w, d, o }); }
  for (const { id, Q, p, lx, lz, w, d, o } of near.sort((a, b) => b.o - a.o)) { // a town's hills run on past the edge of its map and fade into the bay's
    const i = Math.min(lx / 4 | 0, Q.nx - 2), j = Math.min(lz / 4 | 0, Q.nz - 2), u = lx / 4 - i, v = lz / 4 - j, k = j * Q.nx + i, f = q => { const h = Q.h[q] / 10; return h > 0 ? h : -Math.min(24, .4 - h * .5); };
    const e = Math.min(lx, lz, w - lx, d - lz), n = (fbm(x * .055, z * .055, 3) - .5) * 1.6 * smooth(17, 34, street(id, x, z)); let t = lerp(lerp(f(k), f(k + 1), u), lerp(f(k + Q.nx), f(k + Q.nx + 1), u), v); if (t > 2) t += n * Math.min(1, t - 2);
    let h = lerp(wild, t, lerp(o ? 0 : Math.max(smooth(0, 60, e + ragged(x, z)), smooth(0, 9, e) * smooth(44, 19, street(id, x, z)), smooth(4, 30, e) * smooth(3, 1.5, t) * smooth(-16, -6, t)), smooth(58, 0, o - ragged(x, z) * .6), smooth(2, 7, Math.min(wild, t)))); if (o) { wild = h; continue; }
    const [a, b] = inland(p, x, z);
    if (id === 'rockland') { const [A, B] = BREAKWATER, ex = B[0] - A[0], ez = B[1] - A[1], s = clamp(((a - A[0]) * ex + (b - A[1]) * ez) / (ex * ex + ez * ez), 0, 1); if (Math.hypot(a - A[0] - ex * s, b - A[1] - ez * s) < (s === 1 ? 7 : 3.6)) h = Math.max(h, 1.9); }
    if (id === 'camden') { const c = Math.hypot(a - CURTIS[0], (b - CURTIS[1]) * 1.25); if (c < 17) h = Math.max(h, 5.5 * (1 - (c / 17) ** 2) - .8); }
    return h;
  }
  return wild;
}
(function build() {
  const at = (i, j) => H[j * NX + i];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = W.x0 + i * W.step, z = W.z0 + j * W.step; H[j * NX + i] = shoreHeight(x, z, townHeight(x, z, rawHeight(x, z))); }
  for (const p of Object.values(PORTS)) p.dock = { x: p.sx + p.dir[0] * 30, z: p.sz + p.dir[1] * 30 };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = W.x0 + i * W.step, z = W.z0 + j * W.step;
    let h = at(i, j);
    { const p = PORTS.stonington, along = z - p.sz, side = Math.abs(x - p.sx) + 12; if (along > 0 && along <= 130 && side < 142) h = lerp(h, Math.min(h, -Math.min(12, 1 + along * .7)), (1 - smooth(28, 60, side)) * (1 - smooth(60, 115, along))); } // the channel off the town pier
    H[j * NX + i] = h;
  }
})();
function height(x, z) {
  const fx = clamp((x - W.x0) / W.step, 0, NX - 1.001), fz = clamp((z - W.z0) / W.step, 0, NZ - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
  return lerp(lerp(H[k], H[k + 1], u), lerp(H[k + NX], H[k + NX + 1], u), v);
}
const depth = (x, z) => -height(x, z);
// The nearest named island, for the chart plotter
const islandNear = (x, z) => { let b = null, bd = 15; for (const i of NAMED) { const d = -outline(i, x, z); if (d < bd) { bd = d; b = i; } } return b; };
// Sailboats lying at anchor off each town, clear of the channel to the pier
const ANCHORED = Object.entries({ stonington: [[123, -18], [-25, -34], [-15, -52], [-45, -48], [-38, 14]], ...Object.fromEntries(Object.entries({ rockland: [[-68, 92], [-62, 46], [-67, 64], [47, 97], [-79, 31], [-42, 44]], camden: [[126, 96], [36, 34], [128, 58], [122, 79], [61, 34], [40, 57]], barharbor: [[61, 47], [87, 72], [116, 53], [58, 84], [-103, 79], [-75, 58]], matinicus: [[-80, 37], [-60, 35], [-115, 43]] }).map(([id, l]) => [id, l.map(q => outward(PORTS[id], ...q))])) }).flatMap(([port, l]) => l.map(([x, z]) => ({ x, z, port }))).map((q, k) => ({ ...q, k, a: 2.3 + k * 7 % 5 * .1, size: .85 + k * 5 % 7 * .06 }));
const SHIP = (() => { const p = PORTS.barharbor, [x, z] = outward(p, 78, 122); return { x, z, a: Math.atan2(p.dir[0], p.dir[1]) + Math.PI / 2, L: 92, B: 13 }; })(); // where the cruise ships lie
const alongShip = [-40, -26, -13, 0, 13, 26, 40].map(d => ({ x: SHIP.x + Math.sin(SHIP.a) * d, z: SHIP.z + Math.cos(SHIP.a) * d }));
const BERTHS = [...MOORED, ...ANCHORED, ...alongShip];
const mooredHit = (x, z, r) => BERTHS.some(b => Math.hypot(b.x - x, b.z - z) < r);
// everything afloat that a boat can run into today
const afloat = S => cruise(S, S.day) ? BERTHS : BERTHS.slice(0, -alongShip.length);
const groundAt = (x, z) => { let b = null, bd = 1e9; for (const g of GROUNDS) { const d = Math.hypot(x - g.x, z - g.z) / g.r; if (d < 1 && d < bd) { bd = d; b = g; } } return b; };

// ---------- Rules and prices ----------
const GRADES = { chix: { name: 'Chix', price: 6.2, lb: 1.15 }, quarter: { name: 'Quarters', price: 7.6, lb: 1.5 }, select: { name: 'Selects', price: 10.4, lb: 2.3 } };
const GK = Object.keys(GRADES);
const MIN_CARAPACE = 3.25, MAX_CARAPACE = 5;
const SHORT = 7, TEN = 10, LONG = 30, DAWN = 5, DUSK = 20;
const len = S => S.len || LONG, short = S => len(S) < LONG; // seasons saved before there was a choice run 30 days; ten-day saves and challenge links still work
const cal = (S, day) => 1 + (day - 1) * LONG / len(S); // every season runs on the same 1 to 30 scale
// The season always ends on the Fourth of July
const dateOf = (S, day) => { const n = 34 - len(S) + day; return day > len(S) ? '' : n > 30 ? `July ${n - 30}` : `June ${n}`; };
const RANKS = ['Dock hand', 'Highliner', 'Established dealer', 'Lobster tycoon', 'Lobster legend'];
const stars = S => (len(S) === SHORT ? [3000, 7000, 11500, 17000, 25000] : short(S) ? [4000, 11000, 19000, 30000, 45000] : [10000, 25000, 60000, 120000, 250000]).map((v, i) => [v, RANKS[i]]);

const HULLS = [
  { name: 'Outboard skiff', cost: 0, speed: 25, hold: 90, sea: 1.7, blurb: 'Sixteen feet of patched fiberglass. She floats.' },
  { name: 'Beals 34 lobster boat', cost: 6000, speed: 32, hold: 260, sea: 2.1, blurb: 'A real wheelhouse, and five traps come with her.', traps: 5 },
  { name: 'Downeaster 42', cost: 21000, speed: 41, hold: 640, sea: 2.5, blurb: 'Bar Harbor and back before lunch.' },
];
const GEAR = {
  hauler: { name: 'Hydraulic hauler', cost: 900, blurb: 'Hauls twice as fast.' },
  sounder: { name: 'Color sounder', cost: 1400, blurb: 'Shows where the lobsters are.' },
  sternman: { name: 'Hire a sternman', cost: 1100, blurb: 'Sorts the catch for you. $60 a day.', wage: 60 },
  radar: { name: 'Radar', cost: 1600, blurb: 'See through fog, and time every storm.' },
  well: { name: 'Live well', cost: 700, blurb: 'Keeps the catch fresh twice as long.' },
  pumps: { name: 'Big bilge pumps', cost: 800, blurb: 'Half the water in heavy seas.' },
};
const BUILD = {
  tanks: { name: 'Holding tanks', cost: [1200, 4500, 14000], blurb: ['Keep 350 lb overnight.', 'Keep 1,200 lb.', 'Keep 4,000 lb.'] },
  bait: { name: 'Bait shed', cost: [900, 3200], blurb: ['Every trap catches 15% more.', 'Every trap catches 30% more.'] },
  station: { name: 'Buying station', cost: [3000, 9000, 22000], blurb: ['Buys 90 lb a day, cheap.', '220 lb a day.', '480 lb a day.'] },
  shack: { name: 'Lobster shack', cost: [5500, 13000, 30000], blurb: ['Lobster rolls: 40 lb a day at double price.', '100 lb a day.', '220 lb a day.'] },
  truck: { name: 'Truck depot', cost: [8000, 20000], blurb: ['Sells 300 lb a day at the best market.', '900 lb a day.'] },
  hatchery: { name: 'Hatchery', cost: [12000], blurb: ['Fishing grounds recover twice as fast.'] },
};
const TANK_CAP = [120, 350, 1200, 4000], TANK_LOSS = [.09, .05, .03, .01];
const STATION_LB = [0, 90, 220, 480], SHACK_LB = [0, 40, 100, 220], TRUCK_LB = [0, 300, 900];
const TRAP_COST = 45, BAIT_COST = 2, TRAP_MAX = [24, 45, 80];

const CAPTAINS = [
  { id: 'joe', name: 'Cap’n Joe', boat: 'Mary Lou', cost: 3500, skill: 1.0, share: .24, trait: 'Steady', line: 'Never missed a day.' },
  { id: 'ben', name: 'Young Ben', boat: 'Second Wind', cost: 2200, skill: .72, share: .2, trait: 'Learning', line: 'Better every day.' },
  { id: 'sarah', name: 'Sarah Mae', boat: 'Downeast Dreamer', cost: 7500, skill: 1.4, share: .28, trait: 'Highliner', line: 'Outfishes everyone.' },
  { id: 'jim', name: 'Iron Jim', boat: 'Misty Morning', cost: 6000, skill: 1.15, share: .25, trait: 'Storm hand', line: 'Fishes in gales.' },
  { id: 'lucy', name: 'Lucky Lucy', boat: 'Lucky Catch', cost: 9000, skill: 1.3, share: .25, trait: 'Lucky', line: 'Some days her catch doubles.' },
  { id: 'junie', name: 'Junie', boat: 'Eleven Dollars', cost: 0, skill: .55, share: .15, trait: 'Friend', line: 'You helped get this skiff in the water.', story: 1 }, // never for hire: see JUNIE
];
const WEATHER = {
  clear: { name: 'Clear', sea: .55, vis: 1, speed: 1 }, hazy: { name: 'Hazy sun', sea: .4, vis: .7, speed: 1 },
  overcast: { name: 'Overcast', sea: .9, vis: .8, speed: 1 }, fog: { name: 'Thick fog', sea: .25, vis: .13, speed: .72 },
  rain: { name: 'Rain', sea: 1.2, vis: .5, speed: .95 }, gale: { name: 'Gale', sea: 2.3, vis: .38, speed: .78 },
};
const seasonOf = (S, day) => ['Summer', 'Fall', 'Winter', 'Spring'][Math.floor((day - 1) / len(S)) % 4];

// ---------- The season's big days ----------
const BIG = { [SHORT]: { 3: 'storm', 5: 'races', 7: 'showdown' }, [TEN]: { 3: 'storm', 5: 'races', 7: 'festival', 9: 'storm', 10: 'showdown' }, [LONG]: { 6: 'storm', 10: 'races', 15: 'festival', 20: 'storm', 25: 'races', 29: 'storm', 30: 'showdown' } };
const BIGNAME = { storm: 'Big storm', races: 'Lobster boat races', festival: 'Fishermen’s Day', showdown: 'The Fourth of July' };
const bigDay = (S, day) => (S.tut === undefined && BIG[len(S)][day]) || '';
function weatherOn(S, day) { // the day's headline; skyNow says what it's doing at this hour
  if (day === 1) return 'clear';
  const b = bigDay(S, day), r = rng(hash(S.seed, 'wx', day))(), s = seasonOf(S, day); if (b) return { storm: 'gale', races: 'clear', festival: 'hazy', showdown: 'clear' }[b];
  const t = day === 2 ? [.6, 1, 1, 1, 1] : s === 'Summer' ? [.42, .6, .75, .87, .96] : s === 'Winter' ? [.25, .32, .58, .64, .8] : [.32, .45, .66, .76, .91];
  return ['clear', 'hazy', 'overcast', 'fog', 'rain', 'gale'][t.findIndex(v => r < v) < 0 ? 5 : t.findIndex(v => r < v)];
}
// Gales and fog arrive partway through the day. `at` is the true hour; the forecast only knows the window.
function front(S, day) {
  const wx = weatherOn(S, day), r = rng(hash(S.seed, 'front', day)); if (wx !== 'gale' && wx !== 'fog') return null;
  const at = wx === 'gale' ? 11.5 + r() * 4 : 10 + r() * 5, a = at - .4 - r() * 2.2; return { wx, at, from: Math.floor(a), to: Math.floor(a) + 4 };
}
function skyNow(S) { const f = front(S, S.day); if (!f) return weatherOn(S, S.day); return S.hour >= f.at ? f.wx : S.hour > f.at - 1.3 ? 'overcast' : 'hazy'; }
const oclock = h => { const m = Math.floor(h % 1 * 60 / 10) * 10, n = Math.floor(h); return `${(n + 11) % 12 + 1}${m ? ':' + m : ''} ${n % 24 < 12 ? 'am' : 'pm'}`; };
function forecast(S, day) {
  const f = front(S, day), b = bigDay(S, day), when = f && (S.gear.radar ? `at ${oclock(f.at)}` : `between ${oclock(f.from)} and ${oclock(f.to)}`);
  if (f) return f.wx === 'gale' ? `Gale coming in ${when}` : `Fog rolling in ${when}`;
  return b === 'festival' ? 'Fishermen’s Day: Stonington pays 60% over market' : b === 'races' ? 'Clear, for the lobster boat races' : b === 'showdown' ? 'Clear for the Fourth: Rick’s showdown, then fireworks' : WEATHER[weatherOn(S, day)].name;
}

// ---------- Offshore: the best fishing, and nowhere to hide ----------
const exposure = (x, z) => smooth(120, 360, z + .12 * Math.max(0, x));
// Every two days the lobsters crawl on one offshore ground. Rick hears about it on the second day.
function runOn(S, day) {
  if (day < 2 || S.tut !== undefined) return null; // practice days are quiet
  const k = Math.floor(day / 2), r = rng(hash(S.seed, 'run', k)), o = ['outer', 'matinicus', 'iah'], gid = o[((hash(S.seed, 'run0') >>> 0) % 3 + k) % 3];
  return { g: GROUNDS.find(q => q.id === gid), last: day % 2 === 1, rick: 10 + r() * 3.5 };
}
const inRun = (S, x, z) => { const u = runOn(S, S.day); return u && Math.hypot(x - u.g.x, z - u.g.z) < u.g.r ? u : null; };
const runGone = (S, u) => u.last && S.hour >= u.rick && !S.rick.out;
// How much more the sea is than this boat can shrug off, right here and now
const strain = S => Math.max(0, WEATHER[skyNow(S)].sea * (.45 + .9 * exposure(S.boat.x, S.boat.z)) - HULLS[S.hull].sea);
function seaTick(S, dt, throttle) { // water in the boat: slowing down helps, shelter helps most
  const k = strain(S); S.bilge = clamp((S.bilge || 0) + (k ? k * 9.6 * (.45 + .55 * clamp(throttle, 0, 1)) * (S.gear.pumps ? .5 : 1) : -9) * dt, 0, 100); return S.bilge >= 100;
}
function dump(S) { for (const g of GK) S.hold[g] *= .5; S.bilge = Math.max(0, (S.bilge || 0) - 45); }

// ---------- The showdown: biggest landing on the last day ----------
const recent = S => { const l = (S.landed || []).slice(-3); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 60; };
const derbyStakes = S => { const m = Math.max(500, Math.round(Math.min(S.rick.cash * .2, Math.max(0, S.cash) * .5) / 250) * 250); return [m, m * 2]; };
function derbyStart(S, stake) { S.derby = { stake, goal: Math.round(clamp(recent(S), 45, HULLS[S.hull].hold * 1.1)) }; }
const derbyRick = S => Math.round(S.derby.goal * smooth(5, 17.5, S.hour)); // he works all day and knocks off at half past five

// Lobsters move inshore to shed in midsummer, then back to deep water.
const bestDepth = (S, day) => 21 - 11 * Math.sin((cal(S, day) - 2) / LONG * Math.PI) * (seasonOf(S, day) === 'Summer' ? 1 : -1.3);
function habitat(x, z, S) {
  const d = depth(x, z);
  if (d < 2.5) return 0;
  const bottom = fbm(x * .03 + 5, z * .03 + 5, 3);
  return (.18 + .82 * Math.exp(-(((d - bestDepth(S, S.day)) / 9) ** 2))) * (.35 + 1.3 * smooth(.35, .68, bottom));
}
const bottomType = (x, z) => { const b = fbm(x * .03 + 5, z * .03 + 5, 3); return b > .56 ? 'Ledge' : b > .46 ? 'Cobble' : 'Mud'; };

// ---------- State ----------
const CELL = 40, CX = W.w / CELL, CZ = W.d / CELL;
const cellOf = (x, z) => clamp(Math.floor((z - W.z0) / CELL), 0, CZ - 1) * CX + clamp(Math.floor((x - W.x0) / CELL), 0, CX - 1);
const bins = () => ({ chix: 0, quarter: 0, select: 0 });
const lbs = b => b.chix + b.quarter + b.select;

function newGame(opt) {
  opt = opt || {};
  const seed = opt.seed === undefined ? (Math.random() * 2 ** 31) | 0 : opt.seed;
  const S = {
    v: 2, len: BIG[opt.days] ? opt.days : SHORT, bilge: 0, landed: [], seed, mode: opt.mode || 'free', rival: opt.rival || null, day: 1, hour: DAWN, cash: 1500, debt: 0, rep: 5, heat: 0,
    hull: 0, gear: {}, build: { tanks: 0, bait: 0, station: 0, shack: 0, truck: 0, hatchery: 0 }, crew: [],
    boat: { x: PORTS.stonington.dock.x, z: PORTS.stonington.dock.z, a: 0 },
    traps: [], aboard: 5, hold: bins(), tank: bins(), fresh: 1, tankFresh: 1, stock: new Array(CX * CZ).fill(1), sold: {}, orders: [], nextId: 1,
    rick: { cash: 9000, traps: [], anger: 0, out: false, warned: 0 },
    today: { catch: 0, hauls: 0, earned: 0, spent: 0, notes: [] }, history: [], best: { day: 0, haul: 0 }, rolls: 0, streak: 0, bestStreak: 0,
    stats: { hauls: 0, kept: 0, lbs: 0, earned: 0, notched: 0, released: 0, illegal: 0, orders: 0, cut: 0 }, seen: {}, step: 0, done: false,
  };
  for (const id in PORTS) S.sold[id] = bins();
  // grandfather's last five traps, already soaked, just outside the harbor
  const r = rng(hash(seed, 'start')); let n = 0;
  for (let i = 0; i < 4000 && n < 5; i++) {
    const x = 5 + r() * 130, z = PORTS.stonington.dock.z + 22 + r() * 55;
    if (depth(x, z) > 5 && !mooredHit(x, z, 12) && !S.traps.some(t => Math.hypot(t.x - x, t.z - z) < 20)) { S.traps.push({ id: S.nextId++, x, z, day: -1, hour: 6, full: 1 }); n++; }
  }
  for (const [g, c] of [['jericho', 7], ['frenchman', 7], ['merchant', 5], ['hurricane', 5]]) rickSet(S, g, c, r);
  S.orders = makeOrders(S); if (short(S)) S.rick.cash = len(S) === SHORT ? 3000 : 3500;
  return ashore(S);
}
const draw = S => rng(hash(S.seed, 'roll', S.rolls++))();

function rickSet(S, gid, count, r) {
  const g = GROUNDS.find(q => q.id === gid);
  for (let i = 0, n = 0; i < 600 && n < count; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * g.r * .9, x = g.x + Math.cos(a) * d, z = g.z + Math.sin(a) * d;
    if (depth(x, z) < 5 || S.rick.traps.some(t => Math.hypot(t.x - x, t.z - z) < 16) || S.traps.some(t => Math.hypot(t.x - x, t.z - z) < 14)) continue;
    S.rick.traps.push({ id: S.nextId++, x, z }); n++;
  }
}
function control(S, gid) {
  const g = GROUNDS.find(q => q.id === gid), inG = t => Math.hypot(t.x - g.x, t.z - g.z) < g.r;
  const you = S.traps.filter(inG).length + S.crew.filter(c => c.ground === gid).length * 8, rick = S.rick.traps.filter(inG).length;
  return { you, rick, share: you + rick ? you / (you + rick) : 0, yours: you >= 5 && you / (you + rick) >= .6 };
}

// ---------- Traps ----------
const trapsOwned = S => S.traps.length + S.aboard;
function canSet(S, x, z) {
  if (S.aboard < 1) return 'No traps aboard. Buy some at any wharf.';
  const d = depth(x, z);
  if (d < 3) return 'Too shallow to set here.';
  if (S.traps.some(t => Math.hypot(t.x - x, t.z - z) < 13)) return 'Too close to your last trap.';
  for (const p of Object.values(PORTS)) if (Math.hypot(p.dock.x - x, p.dock.z - z) < 20) return 'Keep the harbor channel clear.';
  return '';
}
const baitCost = S => [BAIT_COST, 1, 0][S.build.bait];
function setTrap(S, x, z) {
  const why = canSet(S, x, z); if (why) return { ok: false, why };
  const t = { id: S.nextId++, x, z, day: S.day, hour: S.hour };
  S.aboard--; S.traps.push(t); spend(S, Math.min(S.cash, baitCost(S)));
  return { ok: true, trap: t };
}
function soak(S, t) { // nights in the water; a few daylight hours still count for something, and on a run they fill by lunch
  const nights = S.day - t.day, quick = nights <= 0 ? clamp((S.hour - t.hour) / 16, 0, .7) : 0, u = inRun(S, t.x, t.z);
  if (nights <= 0) return u && !runGone(S, u) ? clamp((S.hour - t.hour) / 3.5, 0, 1) : quick;
  return [1, 1, 1.45, 1.7, 1.75][Math.min(nights, 4)];
}
const MATINICUS = GROUNDS.find(g => g.id === 'matinicus');
function expected(S, x, z) {
  let h = habitat(x, z, S); const off = exposure(x, z), u = h && inRun(S, x, z);
  if (h) h += off * .5 * (.35 + 1.3 * smooth(.35, .68, fbm(x * .03 + 5, z * .03 + 5, 3))); if (u) h = runGone(S, u) ? h * .6 : h * 1.5 + .75;
  if (h && dist(MATINICUS, { x, z }) < MATINICUS.r) h *= 1.22; // the best bottom in the bay
  return 8.4 * h * S.stock[cellOf(x, z)] * (1 + .15 * S.build.bait);
}
// Real colors with their real odds. The game is kinder: about one lobster in a hundred.
const RARE = {
  blue: { name: 'Blue', odds: '1 in 2 million', p: .004 }, red: { name: 'Red', odds: '1 in 10 million', p: .0026 }, yellow: { name: 'Yellow', odds: '1 in 30 million', p: .0016 },
  calico: { name: 'Calico', odds: '1 in 30 million', p: .0016 }, albino: { name: 'Albino', odds: '1 in 100 million', p: .0008 },
};
const colorOf = u => { for (const id in RARE) if ((u -= RARE[id].p) < 0) return id; return ''; };
// Now and then a haul brings up more than lobsters. Decided before the haul, on its own dice, so it never changes the rest of the season.
const ODD = [['bottle', 3], ['ghost', 2], ['giant', 3], ['seal', 2], ['snag', 4], ['octopus', 2]];
function oddity(S) {
  const n = S.stats.hauls; if (S.first && n === 2) return 'bottle'; if (n < 3) return null;
  const r = rng(hash(S.seed, 'odd', n)); if (r() > .17) return null; let u = r() * ODD.reduce((a, o) => a + o[1], 0); for (const [id, w] of ODD) if ((u -= w) < 0) return id; return null;
}
const NOTES = ['“If you found this, I owe you a beer. Bert, 1987.”', '“Dear Finder, I am 8 and this is my best rock.” The rock is a silver dollar.', '“Marry me, Linda.” You hope she got a second copy.', '“The good bottom is south of the Rock. Tell no one.”', '“Gone fishing. Back Tuesday.” It is dated 1964.', '“Whoever hauls this: buy the crew a pie.”'];
function roll(S, off) { // offshore lobsters run bigger
  const u = draw(S), berried = draw(S), notch = draw(S);
  let c = u < .27 - .14 * off ? lerp(2.5, 3.18, draw(S)) : u < .96 ? 3.3 + 1.6 * Math.pow(draw(S), 1.7 - .75 * off) : lerp(5.1, 5.9, draw(S));
  c = Math.round(c * 100) / 100;
  const female = berried < .11 || notch < .06 || draw(S) < .5;
  return { c, female, eggs: berried < .11 && c > 3, notched: notch < .06 && c > 3 && berried >= .11, color: colorOf(draw(S)) };
}
const legal = l => l.c >= MIN_CARAPACE && l.c <= MAX_CARAPACE && !l.eggs && !l.notched;
const gradeOf = l => l.c < 3.55 ? 'chix' : l.c < 4.1 ? 'quarter' : 'select';
const weigh = l => Math.round((l.c / 3.25) ** 2.6 * 1.05 * 100) / 100;

const cleanPay = n => 1.2 + .07 * Math.min(5, n - 1); // every clean haul in a row brings up a little more, up to the sixth
function haulTrap(S, id, clean, odd) {
  const t = S.traps.find(q => q.id === id); if (!t) return null;
  const g = groundAt(t.x, t.z), mine = g && control(S, g.id).yours;
  S.clean = clean ? (S.clean || 0) + 1 : 0;
  const mean = expected(S, t.x, t.z) * soak(S, t) * (mine ? 1.15 : 1) * (clean ? cleanPay(S.clean) : .8) * (perk(S, 'bait') ? 1.15 : 1);
  let n = Math.floor(mean * (.55 + .9 * draw(S)) + draw(S));
  const off = exposure(t.x, t.z); n = clamp(n, 0, 9 + Math.round(4 * off));
  let list = Array.from({ length: n }, () => roll(S, off)), text = '';
  if (t.full) { // nobody has touched these since he stopped fishing: a good first morning
    delete t.full; if (S.tut === undefined) { list = list.filter(l => !legal(l)).slice(0, 2); for (let i = clean ? 6 : 4; i > 0; i--) list.splice(Math.floor(draw(S) * (list.length + 1)), 0, { c: Math.round((3.35 + 1.25 * draw(S)) * 100) / 100, female: draw(S) < .5, eggs: false, notched: false, color: '' }); }
  }
  if (odd === 'giant') { list.push({ c: 6.7, female: false, eggs: false, notched: false, color: '', giant: true }); S.stats.giants = (S.stats.giants || 0) + 1; }
  else if (odd === 'snag' && clean) { list.push({ c: 4.2, female: false, eggs: false, notched: false, color: '' }, { c: 3.7, female: true, eggs: false, notched: false, color: '' }); }
  else if (odd === 'seal') list = list.slice(0, Math.ceil(list.length * .6));
  else if (odd === 'ghost') { S.aboard++; text = 'Tangled in the line: a good trap somebody lost. It’s yours now.'; }
  else if (odd === 'bottle') { const r = rng(hash(S.seed, 'note', S.stats.hauls)), c = 30 + Math.floor(r() * 8) * 10; S.cash += c; S.today.earned += c; text = `${NOTES[Math.floor(r() * NOTES.length)]} There’s ${money(c)} rolled up inside.`; }
  const catchList = list; catchList.odd = odd || null; catchList.text = text;
  const c = cellOf(t.x, t.z); S.stock[c] = clamp(S.stock[c] - n * .012, .08, 1);
  t.day = S.day; t.hour = S.hour; S.today.hauls++; S.stats.hauls++;
  spend(S, Math.min(S.cash, baitCost(S)));
  return catchList;
}
function takeAboard(S, id) { const i = S.traps.findIndex(t => t.id === id); if (i >= 0) { S.traps.splice(i, 1); S.aboard++; } }

// ---------- Freshness: a lobster is worth most the hour it comes over the rail ----------
const blend = (a, n, b, m) => n + m > .01 ? (a * n + b * m) / (n + m) : 1;
const spoilRate = S => .02 * ({ clear: 1.25, hazy: 1.15, fog: .75, rain: .75 }[skyNow(S)] || 1) * (S.gear.well ? .4 : 1);
function spoil(S, hours) { S.fresh = lbs(S.hold) < .1 ? 1 : Math.max(.4, (S.fresh === undefined ? 1 : S.fresh) - spoilRate(S) * hours); }
const FRESH = [[.93, 'Just landed'], [.82, 'Fresh'], [.68, 'Tired'], [0, 'Limp']];
const freshWord = f => FRESH.find(q => f >= q[0])[1];

// what: 'keep' | 'toss' | 'notch'
const sortPay = n => Math.min(42, 5 + n); // what the co-op adds for every fifth lobster in a row judged right
function cull(S, l, what, at, crew) { // crew: a sternman did it, for less of the bonus
  const ok = legal(l), out = { good: false, text: '', lb: 0 };
  if (what === 'keep') {
    if (lbs(S.hold) + weigh(l) > HULLS[S.hull].hold) { out.full = true; out.text = 'Hold is full'; return out; }
    const lb = weigh(l); S.fresh = blend(S.fresh, lbs(S.hold), 1, lb); S.hold[gradeOf(l)] += lb; out.lb = lb; S.today.catch += lb; S.stats.kept++; S.stats.lbs += lb;
    { const p = S.plan; if (ok && at && p && p.kind === 'run' && !p.done) { const g = groundOf(p.ground); if (dist(g, at) < g.r) p.got += lb; } }
    if (ok) { out.good = true; out.text = `${GRADES[gradeOf(l)].name}  +${lb.toFixed(1)} lb`; }
    else { S.heat++; S.stats.illegal++; out.text = l.eggs ? 'She had eggs. That’s illegal.' : l.notched ? 'V-notched. That’s illegal.' : l.c < MIN_CARAPACE ? 'Short! That’s illegal.' : 'Oversize! That’s illegal.'; }
  } else if (what === 'notch' && l.eggs) {
    out.good = true; out.text = 'Notched and released'; S.stats.notched++; S.rep = Math.min(100, S.rep + .35);
    if (at) { const c = cellOf(at.x, at.z); S.stock[c] = Math.min(1, S.stock[c] + .03); }
  } else {
    S.stats.released++; out.good = !ok; if (l.giant) { S.rep = Math.min(100, S.rep + 2); out.text = 'Back she goes. Reputation up'; } else out.text = ok ? 'That one was a keeper' : l.eggs ? 'Released. Notch her next time.' : 'Released';
  }
  S.streak = out.good ? S.streak + 1 : 0; S.bestStreak = Math.max(S.bestStreak, S.streak);
  if (S.streak && S.streak % 5 === 0) { out.pay = Math.round(sortPay(S.streak) * (crew ? .3 : 1)); prize(S, out.pay, S.streak % 10 ? 0 : 1); out.bonus = `${S.streak} in a row: +${money(out.pay)}`; }
  return out;
}
const byTheBook = l => l.eggs ? 'notch' : legal(l) ? 'keep' : 'toss';

// ---------- Rick ----------
function warnRick(S, id) { // two half-hitches round the spindle: the old way of saying "move your gear"
  const i = S.rick.traps.findIndex(t => t.id === id); if (i < 0) return '';
  S.rick.warned++; S.rick.anger += .6;
  if (draw(S) < .55) { S.rick.traps.splice(i, 1); return 'moved'; }
  return 'ignored';
}
function cutRick(S, id) {
  const i = S.rick.traps.findIndex(t => t.id === id); if (i < 0) return '';
  S.rick.traps.splice(i, 1); S.rick.anger += 1.6; S.stats.cut++;
  if (draw(S) < .22) { const fine = Math.min(400, Math.max(0, S.cash)); spend(S, fine); S.rep = Math.max(0, S.rep - 8); return 'caught'; }
  return 'cut';
}
const RICK_PRICE = 75000;
function buyOutRick(S) { if (S.cash < RICK_PRICE || S.rick.out) return false; spend(S, RICK_PRICE); S.rick.out = true; S.rick.traps = []; S.rep = Math.min(100, S.rep + 15); return true; }

// ---------- Rush runs: first boat to the buyer gets paid, and the catch is losing freshness all the way ----------
const RUSH = { barharbor: ['The Claremont', 'A cruise ship galley'], camden: ['The Schooner Inn', 'Natalie’s'], rockland: ['Primo', 'The ferry terminal café'] };
const along = pts => { let n = 0; for (let i = 1; i < pts.length; i++) n += dist(pts[i - 1], pts[i]); return n; };
// Race days are few, so each one matters: two in the ten-day season and one about every four days in the long one, besides the regattas
function raceDays(S) {
  const L = len(S) === SHORT ? [[2, 4], [6, 6]] : short(S) ? [[2, 4], [6, 8]] : Array.from({ length: Math.ceil(Math.max(len(S), S.day) / 4) }, (_, i) => [3 + i * 4, 5 + i * 4]);
  return L.map(([a, b], i) => { const D = []; for (let d = a; d <= b; d++) if (!bigDay(S, d) && weatherOn(S, d) !== 'gale') D.push(d); return D.length ? D[Math.floor(rng(hash(S.seed, 'raceday', i))() * D.length)] : 0; }).filter(Boolean);
}
function rushOffer(S) { // checked after each haul; one that was never offered waits for the next good day
  const have = lbs(S.hold);
  if (S.rick.out || S.rush || S.rushDay === S.day || S.hour > 16.5 || S.stats.hauls < 4 || have < (S.stats.rush ? 14 : 5)) return null;
  const due = raceDays(S).filter(d => d <= S.day).length; if (S.raced === undefined) S.raced = S.stats.rush ? Math.max(0, due - 1) : 0; if (S.raced >= due || bigDay(S, S.day)) return null;
  const r = rng(hash(S.seed, 'rush', S.day)); S.rushDay = S.day;
  const all = Object.keys(RUSH).map(id => ({ id, pts: path(S.boat.x, S.boat.z, PORTS[id].dock.x, PORTS[id].dock.z) })).filter(q => q.pts).map(q => ({ id: q.id, len: along(q.pts) })).filter(q => q.len > 260);
  if (!all.length) return null;
  const to = all[Math.floor(r() * all.length)], lb = Math.round(Math.min(have, 30 + S.rep * 1.5)); let val = 0;
  for (const g of GK) val += S.hold[g] / have * lb * price(S, to.id, g);
  S.stats.rush = (S.stats.rush || 0) + 1; S.raced = due; const stake = Math.min(1000, Math.floor(S.cash * .15 / 50) * 50); // his money against yours
  return { port: to.id, who: RUSH[to.id][Math.floor(r() * 2)], lb, stake: Math.max(0, stake), pay: Math.round(val * 1.9), market: Math.round(val), len: to.len };
}
// ---------- Work for a bad day: when the catch or the prices let you down, somebody has freight to move ----------
const FREIGHT = [['The mail boat', 'Our engine’s down, and there are nine sacks of mail for %. Would you run them over?'], ['The island school', 'We’ve a piano for %. It’s a small piano. It only needs to stay dry.'], ['The boatyard', 'There’s a rudder in our shop and a schooner in % that can’t leave without it.'], ['The church', 'Forty folding chairs have to be in % for a supper, and the van has quit.']];
function findWork(S, r, port) { // r: how yesterday went
  if (S.tut !== undefined || S.day > len(S) || bigDay(S, S.day) || weatherOn(S, S.day) === 'gale') return null;
  const past = (S.takings || []).slice(-4), usual = past.length ? past.reduce((a, b) => a + b, 0) / past.length : 260, poor = r.earned < usual * .55, P = Object.keys(PORTS); let v = 0; for (const p of P) for (const g of GK) v += price(S, p, g) / GRADES[g].price / P.length / 3; if (!poor && v > 1.12) return null;
  const q = rng(hash(S.seed, 'work', S.day)), to = ['rockland', 'camden', 'barharbor'].filter(p => p !== port), w = FREIGHT[Math.floor(q() * FREIGHT.length)], id = to[Math.floor(q() * to.length)];
  return { day: S.day, port: id, who: w[0], text: w[1].replace('%', PORTS[id].name), pay: Math.round(Math.min(700, 260 + 35 * S.day) / 10) * 10, by: 14, why: poor ? 'Yesterday was slow. Here’s some work' : 'Prices are low today. Here’s some work', on: 0 };
}
function dropFreight(S, port) { const w = S.work; if (!w || !w.on || w.day !== S.day || w.port !== port) return null; S.work = null; if (S.hour > w.by) return { late: 1 }; earn(S, w.pay); S.rep = Math.min(100, S.rep + 2); S.stats.freight = (S.stats.freight || 0) + 1; return { pay: w.pay }; }

// ---------- One choice a morning: a long shot offshore, or steady work close to home ----------
const groundOf = id => GROUNDS.find(g => g.id === id), PLAN = { run: [26, 60, 110], coop: [30, 60, 110] };
function choices(S) {
  if (S.tut !== undefined || S.day < 2 || S.day > len(S) || ['races', 'showdown'].includes(bigDay(S, S.day))) return null; // those days ask a question of their own
  const u = runOn(S, S.day), f = front(S, S.day), r10 = v => Math.round(v / 10) * 10, base = (short(S) ? 80 + 26 * S.day * TEN / len(S) : 90 + 9 * S.day) * (1 + .25 * S.hull), o = S.day > 2 ? supper(S) : null;
  const bold = { kind: 'run', ground: u.g.id, lb: PLAN.run[S.hull], pay: 0, rick: u.last && !S.rick.out ? Math.floor(u.rick) : 0, gale: f && f.wx === 'gale' ? Math.floor(f.from) : 0 };
  const safe = o && !o.done ? { kind: 'supper', who: o.who, lb: o.lb, pay: r10(base * .2), plus: o.pay, by: o.by } : { kind: 'coop', lb: PLAN.coop[S.hull], pay: r10(base * .8), by: 15 };
  bold.pay = r10(Math.max(base * 1.4, (safe.pay + (safe.plus || 0)) * 1.25)); // the long shot always pays best
  return [bold, safe];
}
function takePlan(S, i) { const c = choices(S); if (!c || S.plan) return null; return S.plan = { ...c[i], day: S.day, got: 0 }; }
function finishPlan(S) { // at any wharf, once the weight is in
  const p = S.plan; if (!p || p.done || p.got + .01 < p.lb) return 0; p.done = 1; earn(S, p.pay); S.rep = Math.min(100, S.rep + (p.kind === 'run' ? 3 : 1)); S.stats.plans = (S.stats.plans || 0) + 1; if (p.kind === 'run') S.stats.bold = (S.stats.bold || 0) + 1; return p.pay;
}

const REGATTA = { port: 'rockland' };
function regatta(S, fee) { // the lobster boat races: Stonington to Rockland, no lobsters aboard to spoil
  const b = S.boat, d = PORTS[REGATTA.port].dock; b.x = PORTS.stonington.dock.x; b.z = PORTS.stonington.dock.z + 6; b.a = 0; spend(S, fee);
  rushStart(S, { port: REGATTA.port, regatta: 1, lb: 0, pay: fee * 5, market: 0, len: along(path(b.x, b.z, d.x, d.z)) });
}
function rushStart(S, o) {
  const b = S.boat; let at = null; // Rick comes up alongside
  for (const d of [26, 34, 44, 20]) for (const a of [1.2, -1.2, 1.7, -1.7, .7, -.7, 2.4, -2.4, 0, 3.1]) { const x = b.x + Math.sin(b.a + a) * d, z = b.z + Math.cos(b.a + a) * d; if (!at && depth(x, z) > 3 && path(x, z, b.x, b.z)) at = { x, z }; }
  at = at || { x: b.x, z: b.z }; const d = PORTS[o.port].dock, pts = path(at.x, at.z, d.x, d.z), len = along(pts);
  S.rush = Object.assign({}, o, { fresh: 1, t: 0, total: len, you: o.len, yourLen: o.len, guide: null, look: 0, rick: { x: at.x, z: at.z, a: b.a, v: 0, left: len, pts: pts.slice(1) } });
}
// A clean line at full speed beats Rick; a sloppy one does not, and he gets sharper every time he loses. He stays close enough to see.
// Where to put the light: well ahead, but never on the far side of a ledge
function steerFor(b, l) {
  const wet = p => { const n = Math.ceil(dist(b, p) / 2.5), w = 3 / (dist(b, p) || 1), sx = (p.z - b.z) * w, sz = (b.x - p.x) * w; for (let i = 1; i <= n; i++) { const x = lerp(b.x, p.x, i / n), z = lerp(b.z, p.z, i / n); if (depth(x, z) < 1.3 || depth(x + sx, z + sz) < 1 || depth(x - sx, z - sz) < 1) return false; } return true; };
  let i = l.findIndex(p => dist(p, b) > 22); if (i < 0) i = l.length - 1; while (i > 0 && !wet(l[i])) i--; while (i < l.length - 1 && dist(l[i], b) < 5) i++; return l[i];
}
function rushTick(S, dt) {
  const u = S.rush, k = u.rick, b = S.boat, wx = WEATHER[skyNow(S)].speed; u.t += dt; if (!u.regatta) u.fresh = Math.max(.3, u.fresh - dt * .0075);
  u.look -= dt; if (u.look <= 0) { u.look = .45; const d = PORTS[u.port].dock, pts = path(b.x, b.z, d.x, d.z); if (pts) { u.you = along(pts); u.guide = steerFor(b, pts.slice(1)) || d; } }
  const lead = k.left - u.you, want = HULLS[S.hull].speed * (S.gear.radar ? Math.max(wx, .92) : wx) * (.95 + Math.min(.05, (S.stats.races || 0) * .006) + clamp(lead / 420, -.16, .09)); k.v = lerp(k.v, u.t < 1.2 ? 0 : want, 1 - Math.exp(-dt * 1.1));
  let go = k.v * dt;
  while (go > 0 && k.pts.length) { const t = k.pts[0], d = dist(k, t); if (d < .01) { k.pts.shift(); continue; } const m = Math.min(d, go), a = Math.atan2(t.x - k.x, t.z - k.z); k.x += (t.x - k.x) / d * m; k.z += (t.z - k.z) / d * m; k.left -= m; go -= m; const da = ((a - k.a + 9.42478) % 6.28319) - 3.14159; k.a += clamp(da, -2.2 * dt, 2.2 * dt); if (m === d) k.pts.shift(); }
  return k.pts.length && k.left > 20 ? '' : 'lost';
}
const rushBump = S => { if (S.rush) S.rush.fresh = Math.max(.3, S.rush.fresh - .1); };
function rushWin(S) {
  const u = S.rush; if (u.regatta) { earn(S, u.pay); S.rep = Math.min(100, S.rep + 6); S.stats.races = (S.stats.races || 0) + 1; S.rush = null; return { pay: u.pay, regatta: 1 }; }
  const have = lbs(S.hold), lb = Math.min(have, u.lb); if (!lb) { S.rush = null; return null; } const pay = Math.round(u.pay * lb / u.lb * u.fresh);
  for (const g of GK) S.hold[g] = Math.max(0, S.hold[g] * (1 - lb / have)); earn(S, pay); S.rep = Math.min(100, S.rep + 4); S.stats.races = (S.stats.races || 0) + 1; const stake = u.stake || 0; prize(S, stake); S.rick.cash = Math.max(0, S.rick.cash - stake); S.rush = null; return { pay, stake, lb, fresh: u.fresh, lead: u.rick.left };
}
function rushLose(S) { const n = Math.min(Math.max(0, S.cash), (S.rush && S.rush.stake) || 0); if (n) spend(S, n); S.rush = null; S.rick.cash += 300 + n; return n; }

// ---------- Money and markets ----------
function spend(S, n) { S.cash -= n; S.today.spent += n; }
function earn(S, n) { S.cash += n; S.today.earned += n; S.stats.earned += n; }
const capOf = (S, port) => PORTS[port].cap * (port === 'stonington' && bigDay(S, S.day) === 'festival' ? 3 : port === 'barharbor' && cruise(S, S.day) ? 2.5 : 1);
function price(S, port, grade, day) {
  const p = PORTS[port], d = day || S.day, r = rng(hash(S.seed, 'px', port, grade, d));
  const swing = 1 + .17 * Math.sin(d * .55 + (hash(S.seed, port) % 60) / 9.5) + (r() - .5) * .16;
  const wk = d % 7 === 6 || d % 7 === 0 ? 1.08 : 1, taste = port === 'camden' && grade === 'select' ? 1.12 : port === 'rockland' && grade === 'chix' ? 1.08 : 1;
  const wx = (weatherOn(S, d) === 'gale' ? 1.18 : 1) * (port === 'stonington' && bigDay(S, d) === 'festival' ? 1.6 : port === 'barharbor' && cruise(S, d) ? 1.45 : 1) * (port === 'barharbor' && friend(S, port) ? 1.08 : 1);
  const glut = d === S.day ? 1 - .5 * clamp(S.sold[port][grade] / capOf(S, port), 0, 1) : 1;
  return GRADES[grade].price * p.price * swing * wk * taste * wx * glut * (1 + S.rep * .0012);
}
// Each pound sold nudges the price down, so big loads are worth splitting between ports.
function quote(S, port, grade, lb, fresh) { // fresh: how lively they are; the boat's hold unless told otherwise
  const p0 = price(S, port, grade), sold = S.sold[port][grade], cap = capOf(S, port);
  const g = s => 1 - .5 * clamp(s / cap, 0, 1), base = p0 / g(sold);
  let tot = 0; const n = Math.max(1, Math.ceil(lb / 5));
  for (let i = 0; i < n; i++) tot += base * g(sold + lb * (i + .5) / n) * lb / n;
  return tot * (fresh === undefined ? S.fresh : fresh);
}
function sell(S, port, grade, lb, from) {
  const bin = from || S.hold; lb = Math.min(lb, bin[grade]); if (lb <= 0) return 0;
  const money = quote(S, port, grade, lb, from === S.tank ? S.tankFresh : S.fresh);
  bin[grade] = Math.max(0, bin[grade] - lb); if (bin[grade] < .05) bin[grade] = 0;
  S.sold[port][grade] += lb; earn(S, money); { const p = S.plan; if (p && p.kind === 'coop' && !p.done && !from && port === 'stonington' && S.hour < p.by) p.got += lb; } return money;
}
const CHEFS = ['Fore Street', 'The White Barn', 'Primo', 'Eventide', 'The Schooner Inn', 'Café Miranda', 'The Claremont', 'Natalie’s', 'Thurston’s', 'The Harbor Gala', 'A cruise ship galley', 'A July wedding'];
function makeOrders(S) {
  const r = rng(hash(S.seed, 'orders', S.day)), keep = S.orders.filter(o => o.due >= S.day && !o.done);
  while (keep.length < 3 + (S.rep > 35 ? 1 : 0)) {
    const port = ['rockland', 'camden', 'barharbor', 'camden', 'barharbor'][Math.floor(r() * 5)], grade = GK[Math.floor(r() * 3)];
    const size = Math.round((14 + r() * 26) * (1 + S.rep / 22) * (grade === 'select' ? .7 : 1)), days = 2 + Math.floor(r() * 4);
    keep.push({ id: S.nextId++, who: CHEFS[Math.floor(r() * CHEFS.length)], port, grade, lb: size, due: S.day + days, pay: Math.round(size * GRADES[grade].price * (1.6 + r() * .55)) });
  }
  return keep;
}
// ---------- What each town is for ----------
// Bar Harbor: a cruise ship drops anchor about every third day, never in a gale or on somebody else's big day
function cruise(S, day) {
  if (S.tut !== undefined || day < 2) return false; const k = Math.floor((day - 2) / 3), start = 2 + k * 3, r = rng(hash(S.seed, 'ship', k))(), free = [0, 1, 2].map(i => start + i).filter(d => !bigDay(S, d) && weatherOn(S, d) !== 'gale');
  return free.length > 0 && free[Math.floor(r * free.length)] === day;
}
const nextShip = S => { for (let d = S.day; d < S.day + 7; d++) if (cruise(S, d)) return d; return 0; };
// Rockland: the packing plant signs for a weight and a date at one flat price. Any grade, any age, no glut.
const CONTRACT = [{ id: 'small', days: 2, k: 1.3, pay: 6.6 }, { id: 'medium', days: 3, k: 2.6, pay: 7 }, { id: 'large', days: 4, k: 4.4, pay: 7.4 }];
function contracts(S) { // what they'd sign today
  const left = len(S) - S.day, size = Math.max(60, Math.min(HULLS[S.hull].hold * .8, 40 + trapsOwned(S) * 9)) + STATION_LB[S.build.station];
  const more = friend(S, 'rockland') ? .5 : 0;
  return CONTRACT.map(c => { const trial = c.id === 'small' && !S.stats.contracts, days = trial ? 3 : c.days, lb = Math.round(size * (trial ? .6 : c.k) / 10) * 10; return { id: c.id, first: trial, days, lb, each: c.pay + more, bonus: Math.round(lb * c.pay * .15 / 10) * 10, fine: Math.round(lb * c.pay * .12 / 10) * 10, ok: S.day > len(S) || days <= left + 1 }; });
}
function signContract(S, id) { const c = contracts(S).find(q => q.id === id); if (!c || !c.ok || S.contract) return false; S.contract = { lb: c.lb, got: 0, each: c.each, bonus: c.bonus, fine: c.fine, due: S.day + c.days - 1 }; return true; }
function deliver(S) { // cheapest grades go first, so Selects are left for the chefs
  const c = S.contract; if (!c) return null; let need = c.lb - c.got, n = 0; for (const g of GK) { const m = Math.min(need, S.hold[g]); S.hold[g] -= m; if (S.hold[g] < .05) S.hold[g] = 0; need -= m; n += m; } if (n < .05) return null;
  c.got += n; let pay = Math.round(n * c.each); const done = c.got > c.lb - .5; if (done) { pay += c.bonus; S.contract = null; S.rep = Math.min(100, S.rep + 5); S.stats.contracts = (S.stats.contracts || 0) + 1; } earn(S, pay); return { lb: n, pay, done };
}
// Camden: one kitchen a night wants a few lively Selects before the first table sits down
const SUPPER = { by: 18.5, fresh: .84, who: ['The Schooner Inn', 'Natalie’s', 'The chowder house', 'A captain’s wedding', 'The Whitehall kitchen'] };
function supper(S) {
  if (S.tut !== undefined) return null; const r = rng(hash(S.seed, 'supper', S.day)), who = SUPPER.who[Math.floor(r() * SUPPER.who.length)]; if (r() > .8) return null;
  const lb = Math.round((6 + r() * 6) * (1 + S.rep / 45)); return { who, lb, pay: Math.round(lb * GRADES.select.price * (2.1 + r() * .4) * (friend(S, 'camden') ? 1.2 : 1) / 5) * 5, by: SUPPER.by, done: S.supper === S.day, late: S.hour >= SUPPER.by };
}
function serve(S) { const o = supper(S); if (!o || o.done || o.late || S.fresh < SUPPER.fresh || S.hold.select + .01 < o.lb) return 0; S.hold.select = Math.max(0, S.hold.select - o.lb); S.supper = S.day; if (S.plan && S.plan.kind === 'supper') S.plan.got = S.plan.lb; S.stats.suppers = (S.stats.suppers || 0) + 1; earn(S, o.pay); S.rep = Math.min(100, S.rep + 2); return o.pay; }

function fillOrder(S, id, port) {
  const o = S.orders.find(q => q.id === id); if (!o || o.port !== port || S.hold[o.grade] + .01 < o.lb) return 0;
  S.hold[o.grade] = Math.max(0, S.hold[o.grade] - o.lb); earn(S, o.pay); S.rep = Math.min(100, S.rep + 3); S.stats.orders++;
  S.orders = S.orders.filter(q => q !== o); return o.pay;
}
function move(S, grade, lb) { // + tank to hold, - hold to tank
  const [a, b, room] = lb > 0 ? [S.tank, S.hold, HULLS[S.hull].hold - lbs(S.hold)] : [S.hold, S.tank, TANK_CAP[S.build.tanks] - lbs(S.tank)];
  const n = clamp(Math.min(Math.abs(lb), a[grade], room), 0, 1e9); 
  if (lb > 0) S.fresh = blend(S.fresh, lbs(S.hold), S.tankFresh, n); else S.tankFresh = blend(S.tankFresh, lbs(S.tank), S.fresh, n);
  a[grade] -= n; b[grade] += n; if (a[grade] < .05) a[grade] = 0; return n;
}
function inspect(S) { // Marine Patrol checks a boat with a reputation for shorts
  if (S.heat <= 0 || draw(S) > .16 + S.heat * .12) return 0;
  const fine = Math.min(Math.max(0, S.cash), 120 * S.heat), n = S.heat; spend(S, fine); S.rep = Math.max(0, S.rep - 2 * n); S.heat = 0; S.streak = 0;
  return { fine, n };
}
// A short season has a third of the days, so what you build costs half as much
const costOf = (S, kind, id) => { const c = kind === 'hull' ? (HULLS[S.hull + 1] || {}).cost : kind === 'gear' ? GEAR[id].cost : kind === 'build' ? BUILD[id].cost[S.build[id]] : kind === 'crew' ? CAPTAINS.find(q => q.id === id).cost : TRAP_COST; return c && Math.round(c * (short(S) && kind !== 'trap' ? .5 : 1)); };
function buy(S, kind, id) {
  const cost = costOf(S, kind, id);
  if (kind === 'trap') { const n = id || 1, room = TRAP_MAX[S.hull] - trapsOwned(S), k = Math.min(n, room, Math.floor(S.cash / TRAP_COST)); if (k <= 0) return false; spend(S, k * TRAP_COST); S.aboard += k; return k; }
  if (kind === 'hull') { if (!cost || S.cash < cost) return false; spend(S, cost); S.today.boat = (S.today.boat || 0) + cost; S.hull++; S.aboard += HULLS[S.hull].traps || 0; return true; }
  if (kind === 'gear') { if (S.gear[id] || S.cash < cost) return false; spend(S, cost); S.gear[id] = true; return true; }
  if (kind === 'build') { if (!cost || S.cash < cost) return false; spend(S, cost); S.build[id]++; return true; }
  if (kind === 'crew') { const c = CAPTAINS.find(q => q.id === id); if (S.crew.some(q => q.id === id) || S.cash < cost) return false; spend(S, cost); S.crew.push({ id, ground: bestGround(S), skill: c.skill, days: 0, last: 0 }); return true; }
  if (kind === 'loan') { if (S.debt) return false; S.debt = 4000; S.cash += 4000; return true; }
  if (kind === 'repay') { const n = Math.min(S.debt, Math.max(0, S.cash)); S.cash -= n; S.debt -= n; return n > 0; }
}
// ---------- Ashore: the shop, the cafe and what they do for you ----------
const DAILY = { // lasts until you turn in
  bait: { name: 'Fresh herring', cost: 45, blurb: 'Every trap you haul today catches 15% more.' },
  coffee: { name: 'Bottomless coffee', cost: 8, blurb: 'Your boat runs 5% faster until tonight. So do you.' },
  chowder: { name: 'Haddock chowder', cost: 14, blurb: 'Steady hands. Clean hauls are easier all day.' },
  pie: { name: 'Wild blueberry pie', cost: 9, blurb: 'You share it with the whole counter. Folks think better of you.' },
};
const KEEPS = { // yours for good
  oilskins: { name: 'Foul-weather gear', cost: 450, blurb: 'Fog, rain and gales slow you half as much.' },
};
const STYLE = {
  hat: { name: 'Hats', list: [['souwester', 'Sou’wester', 0], ['cap', 'Red ball cap', 35], ['watch', 'Knit watch cap', 40], ['skipper', 'Skipper’s cap', 120], ['lobster', 'Lobster hat', 250]] },
  coat: { name: 'Oilskins', list: [['#f3b521', 'Banana yellow', 0], ['#e0602a', 'Safety orange', 60], ['#2f5f86', 'Navy', 60], ['#3f7a4c', 'Spruce green', 60], ['#c23a5a', 'Beach-rose pink', 90]] },
  paint: { name: 'Boat paint', list: [['#f05a28', 'Buoy orange', 0], ['#2f6f8a', 'Harbor blue', 180], ['#2f7a4c', 'Spruce green', 180], ['#b3282d', 'Barn red', 180], ['#22272b', 'Midnight black', 260], ['#e8b63a', 'Goldenrod', 260], ['#dfe9ea', 'Lighthouse white', -2]] },
  buoy: { name: 'Buoy colors', list: [['#f05a28', 'Grandfather’s orange', 0], ['#e6569b', 'Hot pink', 75], ['#35b6a4', 'Sea glass', 75], ['#f2c230', 'Solid gold', -1]] },
};
// The coast passport: a stamp for every landmark in the other four harbors
const SIGHTS = { rockland: ['strand', 'farnsworth', 'cmca', 'breakwater'], camden: ['copera', 'camlib', 'amphi', 'falls', 'camchurch'], barharbor: ['bhinn', 'green', 'criterion', 'saviour', 'jesup', 'balance'], matinicus: ['matchurch', 'school', 'matlib', 'post'] };
const ALLSIGHTS = Object.values(SIGHTS).flat();
function stamp(S, id) { // true when new; finishing a town pays
  ashore(S); if (!ALLSIGHTS.includes(id) || S.stamps.includes(id)) return null; S.stamps.push(id); const t = Object.keys(SIGHTS).find(k => SIGHTS[k].includes(id)), town = SIGHTS[t].every(q => S.stamps.includes(q)), all = S.stamps.length === ALLSIGHTS.length;
  if (town) prize(S, 150, 3); return { town: town && t, all };
}
// One good deal a day for people who bother to go ashore
const STANDS = { rockland: { grade: 'chix', lb: 25, up: 1.5 }, camden: { grade: 'select', lb: 12, up: 1.5 }, barharbor: { grade: 'quarter', lb: 20, up: 1.5 }, matinicus: { traps: 5, each: 25 } };
function stand(S, id) {
  ashore(S); const d = STANDS[id]; if (!d || S.town['stand_' + id] === S.day) return 0;
  if (d.traps) { const n = Math.min(d.traps, TRAP_MAX[S.hull] - trapsOwned(S), Math.floor(S.cash / d.each)); if (n < 1) return 0; claim(S, 'stand_' + id); spend(S, n * d.each); S.aboard += n; return n; }
  const n = Math.min(d.lb, S.hold[d.grade]); if (n < 1) return 0; claim(S, 'stand_' + id); const pay = Math.round(n * price(S, id, d.grade) * d.up * S.fresh); S.hold[d.grade] -= n; earn(S, pay); return pay;
}
const LOST = 10; // grandfather's painted buoys, hidden around town
const perk = (S, k) => !!S.perk && S.perk[k] === S.day;
function ashore(S) { if (S.fresh === undefined) S.fresh = S.tankFresh = 1; S.perk = S.perk || {}; S.own = S.own || {}; S.found = S.found || []; S.stamps = S.stamps || []; S.town = S.town || {}; S.style = S.style || { hat: 'souwester', coat: '#f3b521', paint: '#f05a28', buoy: '#f05a28' }; return S; }
function treat(S, id) { ashore(S); const d = DAILY[id]; if (!d || perk(S, id) || S.cash < d.cost) return false; spend(S, d.cost); S.perk[id] = S.day; if (id === 'pie') S.rep = Math.min(100, S.rep + 1); return true; }
function keep(S, id) { ashore(S); const k = KEEPS[id]; if (!k || S.own[id] || S.cash < k.cost) return false; spend(S, k.cost); S.own[id] = true; return true; }
const owns = (S, kind, id) => { const i = STYLE[kind].list.find(q => q[0] === id); return !!i && (i[2] === 0 || !!S.own[kind + id] || i[2] === -1 && S.found.length >= LOST || i[2] === -2 && (S.stamps || []).length >= ALLSIGHTS.length); };
function wear(S, kind, id) { ashore(S); const i = STYLE[kind].list.find(q => q[0] === id); if (!i) return false; if (!owns(S, kind, id)) { if (i[2] < 0 || S.cash < i[2]) return false; spend(S, i[2]); S.own[kind + id] = true; } S.style[kind] = id; return true; }
function prize(S, n, rep) { S.cash += n; S.today.earned += n; S.rep = clamp(S.rep + (rep || 0), 0, 100); }
// One go at each prize a day. Returns false if it's already been claimed.
function claim(S, what) { ashore(S); if (S.town[what] === S.day) return false; S.town[what] = S.day; return true; }
function findBuoy(S, i) { ashore(S); if (S.found.includes(i)) return false; S.found.push(i); prize(S, 25); if (S.found.length === LOST) { S.rep = Math.min(100, S.rep + 5); S.style.buoy = '#f2c230'; } return true; }

// ---------- People remember: two favors make a friend in any town, and Junie has a longer story ----------
const friend = (S, town) => ((S.pals || {})[town] || 0) >= 2, JUNIE = ['loose', 'hot', 'seek'];
const chapter = S => (S.pals || {}).junie || 0;

// ---------- Favors: one adventure a day in every town, for whoever comes ashore ----------
const FAVOR = { loose: { pay: 140, rep: 2 }, hot: { pay: 130, rep: 2 }, seek: { pay: 120, rep: 3 }, tail: { pay: 180, rep: 2, rick: 300 } };
function favor(S, town) {
  if (S.tut !== undefined) return null; ashore(S); const n = chapter(S), story = town === 'stonington' && n < 3 && S.day % 2 === 1 ? n + 1 : 0, L = town !== 'stonington' ? ['hot', 'seek', 'loose'] : n < 3 ? ['tail', 'tail', 'hot', 'hot', 'seek', 'seek'] : ['loose', 'tail', 'seek', 'hot'], i = Object.keys(PORTS).indexOf(town); let kind = story ? JUNIE[n] : L[(S.day - (n < 3 && !i ? 2 : 1) + i + L.length) % L.length]; if (kind === 'tail' && S.rick.out) kind = 'hot';
  const q = FAVOR[kind], gale = weatherOn(S, S.day) === 'gale'; return { town, kind, story, gale, done: S.town['favor_' + town] === S.day, ...q, pay: q.pay * (gale ? 2 : 1) }; // nobody can fish, and everybody needs a hand
}
function favorDone(S, town, well) { // well: 0 to 1
  const f = favor(S, town); if (!f || f.done) return 0; claim(S, 'favor_' + town); const n = Math.round(f.pay * (.4 + .6 * clamp(well, 0, 1)) / 5) * 5; prize(S, n, f.rep); if (f.rick) S.rick.cash = Math.max(0, S.rick.cash - f.rick); S.stats.favors = (S.stats.favors || 0) + 1;
  S.pals = S.pals || {}; if (f.story) { S.pals.junie = f.story; if (f.story === 3) S.crew.push({ id: 'junie', ground: GROUNDS[0].id, skill: CAPTAINS.find(q => q.id === 'junie').skill, days: 0, last: 0 }); } else if (town !== 'stonington') S.pals[town] = (S.pals[town] || 0) + 1; return n;
}
// The quarry payroll: one hunt a season, from the library around the bay and home again
const HUNT = [['stonington', 'library'], ['camden', 'falls'], ['rockland', 'breakwater'], ['barharbor', 'balance'], ['stonington', 'dig']], HUNTPAY = [0, 100, 150, 200, 1200];
const huntAt = (S, town, place) => { const h = HUNT[S.hunt || 0]; return S.tut === undefined && !!h && h[0] === town && h[1] === place; };
function hunt(S, town, place) { if (!huntAt(S, town, place)) return -1; const n = HUNTPAY[S.hunt || 0]; S.hunt = (S.hunt || 0) + 1; prize(S, n, n > 1000 ? 6 : n ? 1 : 0); return n; }

function groundQuality(S, gid) {
  const g = GROUNDS.find(q => q.id === gid); let s = 0, n = 0;
  for (let a = 0; a < 6.28; a += .7) for (const k of [.25, .55, .85]) { const x = g.x + Math.cos(a) * g.r * k, z = g.z + Math.sin(a) * g.r * k; if (depth(x, z) > 3) { s += habitat(x, z, S) * S.stock[cellOf(x, z)]; n++; } }
  return n ? s / n : 0;
}
const bestGround = S => GROUNDS.map(g => [groundQuality(S, g.id) / (1 + S.crew.filter(c => c.ground === g.id).length), g.id]).sort((a, b) => b[0] - a[0])[0][1];
function drain(S, gid, amt) { const g = GROUNDS.find(q => q.id === gid); for (let z = g.z - g.r; z < g.z + g.r; z += CELL) for (let x = g.x - g.r; x < g.x + g.r; x += CELL) { const c = cellOf(x, z); S.stock[c] = clamp(S.stock[c] - amt, .08, 1); } }
function stash(S, b) { S.tankFresh = blend(S.tankFresh, lbs(S.tank), .96, lbs(b)); let left = TANK_CAP[S.build.tanks] - lbs(S.tank), over = 0; for (const g of ['select', 'quarter', 'chix']) { const n = Math.min(b[g], left); S.tank[g] += n; left -= n; over += b[g] - n; } return over; }
const split = lb => ({ chix: lb * .4, quarter: lb * .38, select: lb * .22 });

// ---------- Night: the wharf, the crew and Rick all take their turn ----------
function endDay(S, opt) {
  opt = opt || {};
  const wx = weatherOn(S, S.day), big = bigDay(S, S.day), N = [], day = S.day; // N: [label, amount or null, text]
  const say = (label, money, text) => N.push({ label, money, text: text || '' });
  if (opt.towed) { const f = Math.min(Math.max(0, S.cash), 180); spend(S, f); say('Towed in after dark', -f); }
  if (opt.swamped) {
    const lb = lbs(S.hold), t = Math.ceil(S.aboard / 2), f = Math.min(Math.max(0, S.cash), 250); S.hold = bins(); S.aboard -= t; spend(S, f); S.today.catch = Math.max(0, S.today.catch - lb);
    say('Swamped', -f, `The Coast Guard got you home. The sea kept ${lb.toFixed(0)} lb of lobster${t ? ` and ${t} trap${t > 1 ? 's' : ''}` : ''}`);
  }
  const out = opt.port === 'matinicus' && !opt.towed && !opt.swamped, blown = out && wx === 'gale' && !friend(S, 'matinicus'); S.bilge = 0; (S.landed = S.landed || []).push(S.today.catch);
  if (S.derby) {
    const you = Math.round(S.today.catch), him = S.derby.goal, won = you > him, m = S.derby.stake; if (won) { earn(S, m); S.rick.cash -= m; S.rep = Math.min(100, S.rep + 8); } else { spend(S, m); S.rick.cash += m; }
    say(won ? 'You beat Rick' : 'Rick wins the bet', won ? m : -m, `You landed ${you} lb. He landed ${him}`); S.derbyWon = won; S.derby = null;
  }
  if (S.gear.sternman) { spend(S, GEAR.sternman.wage); say('Sternman’s wages', -GEAR.sternman.wage); }
  for (const c of S.crew) {
    const d = CAPTAINS.find(q => q.id === c.id);
    if (wx === 'gale' && c.id !== 'jim') { c.last = 0; say(d.name, null, 'Stayed in port. Too rough.'); continue; }
    const ctl = control(S, c.ground); let lb = 150 * c.skill * groundQuality(S, c.ground) / .5 * (.8 + .4 * draw(S)) * (ctl.yours ? 1.2 : .7 + .4 * ctl.share) * (1 + .15 * S.build.bait);
    if (c.id === 'junie') c.skill = Math.min(.8, c.skill + .02); if (c.id === 'lucy' && draw(S) < .22) lb *= 2; if (c.id === 'ben') c.skill = Math.min(1.25, c.skill + .025);
    lb = Math.round(lb); c.last = lb; c.days++; const b = split(lb); let val = 0; for (const g of GK) val += b[g] * GRADES[g].price * .8;
    const pay = Math.round(val * d.share); spend(S, pay); const over = stash(S, b); drain(S, c.ground, lb * .00022);
    const dump = Math.round(over * 3.2); if (dump) earn(S, dump);
    say(d.name, dump - pay, `Landed ${lb} lb${over > 1 ? `. Tank full, so ${Math.round(over)} lb went cheap off the wharf` : ''}`);
  }
  if (S.build.station) {
    const lb = Math.round(STATION_LB[S.build.station] * (wx === 'gale' ? .25 : .8 + .4 * draw(S)) * (1 + S.rep / 300)), room = TANK_CAP[S.build.tanks] - lbs(S.tank), n = Math.min(lb, Math.max(0, room), Math.max(0, S.cash) / 4.9);
    if (n > 1) { const c = Math.round(n * 4.9); spend(S, c); stash(S, split(n)); say('Buying station', -c, `Bought ${Math.round(n)} lb at $4.90`); } else say('Buying station', null, room < 2 ? 'Tank full. Turned boats away.' : 'No cash to buy with.');
  }
  if (S.build.shack) {
    let left = SHACK_LB[S.build.shack] * (wx === 'gale' ? .3 : wx === 'rain' ? .7 : 1) * (seasonOf(S, S.day) === 'Summer' ? 1 : seasonOf(S, S.day) === 'Winter' ? .35 : .7), m = 0, t = 0;
    for (const g of ['chix', 'quarter', 'select']) { const n = Math.min(left, S.tank[g]); S.tank[g] -= n; left -= n; t += n; m += n * Math.max(13.5, GRADES[g].price * 1.7); }
    m = Math.round(m); earn(S, m); say('Lobster shack', m, t > 1 ? `Sold ${Math.round(t)} lb as rolls and dinners` : 'Nothing in the tank to cook');
  }
  if (S.build.truck) {
    let left = TRUCK_LB[S.build.truck], m = 0, t = 0; const to = {};
    while (left > 1 && lbs(S.tank) > 1) {
      let b = null; for (const id in PORTS) if (id !== 'matinicus') for (const g of GK) if (S.tank[g] > .5) { const v = price(S, id, g); if (!b || v / GRADES[g].price > b.r) b = { id, g, r: v / GRADES[g].price }; }
      if (!b) break; const n = Math.min(20, left, S.tank[b.g]); m += sell(S, b.id, b.g, n, S.tank); left -= n; t += n; to[b.id] = 1;
    }
    const fee = t > 1 ? 60 : 0; spend(S, fee); say('Truck depot', Math.round(m - fee), t > 1 ? `Hauled ${Math.round(t)} lb to ${Object.keys(to).map(i => PORTS[i].name).join(' and ')}` : 'Nothing in the tank to haul');
  }
  let dead = 0; for (const g of GK) { const n = S.tank[g] * TANK_LOSS[S.build.tanks], h = S.hold[g] * (out ? .02 : .12); S.tank[g] -= n; S.hold[g] -= h; dead += n + h; }
  if (lbs(S.hold) > .1) S.fresh = Math.max(.4, S.fresh - (out ? .02 : S.gear.well ? .06 : .14)); S.tankFresh = lbs(S.tank) > .1 ? Math.max(.7, S.tankFresh - .01) : 1;
  if (out && lbs(S.hold) > 1) say('Matinicus', null, 'Your catch kept overnight');
  if (blown) { const f = Math.min(Math.max(0, S.cash), short(S) ? 120 : 200); spend(S, f); say('Weathered in at Matinicus', -f, 'You dragged your mooring in the gale. The sea won’t let you out before nine'); }
  if (S.contract && S.day >= S.contract.due) { const c = S.contract, short_ = c.lb - c.got; spend(S, c.fine); S.rep = Math.max(0, S.rep - 4); S.contract = null; say('Rockland contract missed', -c.fine, `You came up ${Math.round(short_)} lb short`); }
  if (dead > .5) say('Lost overnight', null, `${dead.toFixed(dead < 10 ? 1 : 0)} lb didn’t keep`);
  if (S.debt) { const i = Math.ceil(S.debt * .012); S.debt += i; say('Loan interest', -i, `You owe ${money(S.debt)}`); }
  // Rick
  const R = S.rick;
  if (!R.out) {
    const behind = S.tut === undefined && worth(S) > R.cash; // he can't stand being second
    R.cash += Math.round((280 + R.traps.length * 18 * (.7 + .6 * draw(S)) + R.cash * .012) * (len(S) === SHORT ? .8 : short(S) ? .98 : 1) * (behind ? 1.18 : 1) + (behind ? (worth(S) - R.cash) * (short(S) ? .1 : .02) : 0));
    if (behind && !R.stung) { R.stung = 1; say('Slick Rick', null, 'You passed him. He’s fishing harder'); }
    const mine = GROUNDS.map(g => ({ g, c: control(S, g.id) })).filter(q => q.c.you > 2).sort((a, b) => b.c.you - a.c.you);
    const target = mine.length && draw(S) < .3 + R.anger * .08 ? mine[Math.floor(draw(S) * Math.min(3, mine.length))].g : GROUNDS[Math.floor(draw(S) * GROUNDS.length)];
    const add = R.traps.length < 60 ? 1 + Math.floor(draw(S) * 3) + (R.anger > 3 ? 1 : 0) : 0; rickSet(S, target.id, add, rng(hash(S.seed, 'rick', S.day)));
    if (add && mine.some(m => m.g === target)) say('Slick Rick', null, `${add} more trap${add > 1 ? 's' : ''} in ${target.name}, your water`);
    const near = S.traps.filter(t => R.traps.some(q => Math.hypot(q.x - t.x, q.z - t.z) < 45));
    if (cal(S, S.day) > 6 && near.length && draw(S) < Math.min(.6, .05 + R.anger * .11)) { const n = Math.min(near.length, 1 + (R.anger > 4 ? 1 : 0)); for (let i = 0; i < n; i++) { const v = near.splice(Math.floor(draw(S) * near.length), 1)[0]; S.traps = S.traps.filter(t => t !== v); } R.anger = Math.max(0, R.anger - 2); say('Trap war', null, `${n} of your traps ${n > 1 ? 'were' : 'was'} cut loose. Rick says he saw nothing.`); }
    R.anger = Math.max(0, R.anger - .25);
  }
  if (wx === 'gale') { const n0 = S.traps.length; S.traps = S.traps.filter(t => draw(S) > .04 + .42 * exposure(t.x, t.z)); const n = n0 - S.traps.length; if (n) say('Storm damage', null, `The gale took ${n} trap${n > 1 ? 's' : ''}. Open water is hit hardest`); }
  const T = S.today, net = T.earned - T.spent + (T.boat || 0); if (T.boat) N.unshift({ label: 'A new boat!', money: null, text: `${HULLS[S.hull].name}, ${money(T.boat)}` }); // a big day, not a bad one
  S.best.day = Math.max(S.best.day, net);
  const report = { day, net, earned: T.earned, spent: T.spent, catch: T.catch, hauls: T.hauls, lines: N, worth: worth(S), rick: R.cash, weather: wx };
  S.history.push([day, Math.round(worth(S)), R.out ? 0 : R.cash]);
  const regen = .055 * (S.build.hatchery ? 2 : 1); for (let i = 0; i < S.stock.length; i++) S.stock[i] = Math.min(1, S.stock[i] + regen * (1.1 - S.stock[i]));
  for (const id in S.sold) for (const g of GK) S.sold[id][g] *= .5;
  const late = S.orders.filter(o => o.due <= S.day); S.day++; S.hour = blown ? 9 : DAWN; S.rush = null; S.plan = null; S.orders = makeOrders(S);
  if (S.work && S.work.on) { S.rep = Math.max(0, S.rep - 2); report.lines.push({ label: 'Freight undelivered', money: null, text: `${S.work.who} found somebody else` }); }
  S.work = findWork(S, report, opt.port); (S.takings = S.takings || []).push(T.earned); if (S.takings.length > 4) S.takings.shift(); if (S.work) report.lines.unshift({ label: 'Work tomorrow', money: null, text: `Freight to ${PORTS[S.work.port].name}, ${money(S.work.pay)}` });
  if (late.length) report.lines.push({ label: 'Orders lapsed', money: null, text: late.map(o => o.who).join(', ') });
  if (S.tut === undefined && !R.out && worth(S) < R.cash && S.day <= 6 && !S.stats.suppers && !S.stats.contracts && !bigDay(S, S.day) && S.day > 2 && !S.seen.tip) { // how to catch him, once
    S.seen.tip = 1; const o = supper(S), c = contracts(S)[0]; report.lines.unshift(o && S.day % 2 ? { label: 'Catching Rick', money: null, text: `Camden pays ${money(o.pay)} tomorrow for ${o.lb} lb of Selects` } : { label: 'Catching Rick', money: null, text: `Rockland signs for ${c.lb} lb at a flat $${c.each.toFixed(2)}` });
  }
  S.heat = Math.max(0, S.heat - 1); S.today = { catch: 0, hauls: 0, earned: 0, spent: 0, notes: [] };
  report.event = pickEvent(S); report.seasonOver = day === len(S); report.blown = blown; report.next = forecast(S, S.day);
  return report;
}
function worth(S) { // what you'd walk away with if you sold up
  const half = short(S) ? .35 : .7; let v = S.cash - S.debt; for (const g of GK) v += (S.hold[g] + S.tank[g]) * GRADES[g].price * .85;
  for (let i = 1; i <= S.hull; i++) v += HULLS[i].cost * half; for (const k in S.build) for (let i = 0; i < S.build[k]; i++) v += BUILD[k].cost[i] * half;
  return v + trapsOwned(S) * 30;
}
const starsFor = (S, w) => stars(S).filter(s => w >= s[0]).length;
const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');

// ---------- Things that happen ----------
const EVENTS = [
  { id: 'pete', who: 'Old Pete', when: S => cal(S, S.day) >= 3, text: 'My engine’s seized, and I’ve got traps soaking. Could you spare $400? I don’t forget a favor.', a: [
    ['Lend him $400', S => S.cash >= 400, S => { spend(S, 400); S.rep += 6; S.seen.peteOwes = S.day + (short(S) ? 3 : 6); return 'He shakes your hand for a long time.'; }], ['I can’t right now', null, S => { S.rep = Math.max(0, S.rep - 1); return '“Ayuh. Figured I’d ask.”'; }]] },
  { id: 'petepays', who: 'Old Pete', when: S => S.seen.peteOwes && S.day >= S.seen.peteOwes, text: 'Engine’s running sweet. Here’s your money, and eight good traps I’m too old to haul.', a: [['Thank him', null, S => { S.cash += 400; S.aboard += 8; S.rep += 2; return 'You got $400 back, and 8 traps.'; }]] },
  { id: 'tv', who: 'Portland TV crew', when: S => cal(S, S.day) >= 8 && S.rep > 18, text: 'We want to film a day on a real lobster boat. It’ll cost you a morning’s work.', a: [
    ['Take them out', null, S => { S.hour = 9; S.rep += 9; return 'You start at 9 today, and the whole coast knows your name.'; }], ['Too busy', null, () => 'They film Rick instead. He waves too much.']] },
  { id: 'scientist', who: 'Dr. Amara Quinn, marine lab', when: S => cal(S, S.day) >= 6 && S.stats.notched >= 3, text: 'You’ve been notching egg-bearing females. We tag those. The state pays people who help.', a: [['Glad to help', null, S => { earn(S, 60 * S.stats.notched); S.rep += 4; return `A check for ${money(60 * S.stats.notched)}, at $60 a notch.`; }]] },
  { id: 'poach', who: 'Slick Rick', when: S => cal(S, S.day) >= 7 && S.crew.some(c => c.id !== 'junie') && !S.rick.out, text: 'That captain of yours works hard. Be a shame if somebody offered them more.', a: [
    ['Pay a $600 loyalty bonus', S => S.cash >= 600, S => { spend(S, 600); S.crew.find(c => c.id !== 'junie').skill += .1; return 'Your captain stays, and fishes harder for it.'; }],
    ['Call his bluff', null, S => { if (draw(S) < .4) { const c = S.crew.splice(S.crew.findIndex(q => q.id !== 'junie'), 1)[0]; return `He wasn’t bluffing. ${CAPTAINS.find(q => q.id === c.id).name} is gone.`; } S.rep += 3; return 'He was bluffing. Word gets around.'; }]] },
  { id: 'truce', who: 'Slick Rick', when: S => cal(S, S.day) >= 9 && S.rick.anger > 3 && !S.rick.out, text: 'This is costing us both. Leave my gear alone and I’ll pull out of Merchant Row.', a: [
    ['Shake on it', null, S => { S.rick.anger = 0; const g = GROUNDS[0]; S.rick.traps = S.rick.traps.filter(t => Math.hypot(t.x - g.x, t.z - g.z) > g.r); return 'By noon his buoys are gone from Merchant Row.'; }], ['Not a chance', null, S => { S.rick.anger += 2; return '“Then keep an eye on your buoys.”'; }]] },
  { id: 'tourists', who: 'A family from Ohio', when: S => cal(S, S.day) >= 4, text: 'We’d pay to ride along and haul a trap! Is that a thing you do?', a: [['Climb aboard', null, S => { S.hour = 7; earn(S, 350); return '$350, and a very seasick eight-year-old. You start at 7.'; }], ['Not today', null, () => 'They photograph your boat instead.']] },
  { id: 'glut', who: 'Harbor radio', when: S => cal(S, S.day) >= 5, text: 'Canadian landings are down hard this week. Dealers are hunting for Selects.', a: [['Good to know', null, S => { S.orders.push({ id: S.nextId++, who: 'A Boston buyer', port: 'rockland', grade: 'select', lb: 40, due: S.day + 4, pay: 940 }); return 'A Boston buyer in Rockland will pay $940 for 40 lb of Selects.'; }]] },
  { id: 'bluebug', who: 'State aquarium', when: S => RARE[S.seen.rare], text: S => `We heard you hauled ${/^a/i.test(S.seen.rare) ? 'an' : 'a'} ${S.seen.rare} lobster. That’s ${RARE[S.seen.rare].odds}! We’d love to give it a home.`, a: [['Donate it', null, S => { S.rep += 12; return 'It has a tank, a plaque, and your boat’s name on it.'; }], ['Sell it to them', null, S => { const n = short(S) ? 400 : 1200; earn(S, n); return `${money(n)}. It gets a plaque without your name.`; }]] },
  { id: 'fog', who: 'Coast Guard radio', when: S => cal(S, S.day) >= 6 && weatherOn(S, S.day) === 'fog', text: 'A kayaker is missing off Isle au Haut. Can any vessel in the area help search?', a: [['Join the search', null, S => { S.hour = 8.5; S.rep += 10; return 'You find her by nine, cold and very grateful.'; }], ['Leave it to them', null, S => { S.rep = Math.max(0, S.rep - 2); return 'Someone else finds her.'; }]] },
  { id: 'winch', who: 'Your deck', when: S => cal(S, S.day) >= 10 && S.gear.hauler, text: 'The hauler is leaking hydraulic fluid all over the deck.', a: [['Fix it properly ($350)', S => S.cash >= 350, S => { spend(S, 350); return 'Good as new.'; }], ['Tape it up', null, S => { if (draw(S) < .5) { S.gear.hauler = false; return 'The tape held until breakfast. You need a new hauler.'; } return 'The tape holds. Don’t tell anyone.'; }]] },
];
function pickEvent(S) {
  const r = rng(hash(S.seed, 'ev', S.day)); if (S.day < 3 || bigDay(S, S.day)) return null;
  const pool = EVENTS.filter(e => !S.seen[e.id] && e.when(S)); if (!pool.length || r() > .55) return null;
  const e = pool[Math.floor(r() * pool.length)]; S.seen[e.id] = S.day; return e.id;
}
function resolveEvent(S, id, i) { const o = EVENTS.find(e => e.id === id).a[i]; if (o[1] && !o[1](S)) return null; const t = o[2](S); S.rep = clamp(S.rep, 0, 100); return t; }

// ---------- Finding a way through the islands ----------
const PS = 10, PX = W.w / PS, PZ = W.d / PS; let NAV = null;
function nav() {
  if (NAV) return NAV; NAV = new Float32Array(PX * PZ);
  for (let j = 0; j < PZ; j++) for (let i = 0; i < PX; i++) { let m = 99; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) m = Math.min(m, depth(W.x0 + (i + .5 + a * .9) * PS, W.z0 + (j + .5 + b * .9) * PS)); for (const b of BERTHS) if (Math.hypot(W.x0 + (i + .5) * PS - b.x, W.z0 + (j + .5) * PS - b.z) < 9.5) m = 0; NAV[j * PX + i] = m < 1.6 ? 0 : m < 4 ? 3 : 1; }
  return NAV;
}
// Only water you can actually sail to from home; tidal pockets inside the ledges are dropped.
let sea = null;
function openSea() {
  if (sea) return sea;
  const N = nav(), out = new N.constructor(N.length), p = PORTS.stonington.dock, todo = [Math.floor((p.z - W.z0) / PS) * PX + Math.floor((p.x - W.x0) / PS)];
  while (todo.length) { const k = todo.pop(); if (!N[k] || out[k]) continue; out[k] = N[k]; const a = k % PX; if (a) todo.push(k - 1); if (a < PX - 1) todo.push(k + 1); if (k >= PX) todo.push(k - PX); if (k < PX * (PZ - 1)) todo.push(k + PX); }
  return sea = out;
}
// Feeling the way out of a tight harbor, ten feet at a time, when no straight line of deep water leaves it
function creep(X, Z, N, id, to) { // to: a spot close by, or anywhere on the grid
  for (const r of [5, 3.5, 2]) {
    const memo = new Map(), at = (i, j) => ({ x: X + i * 3, z: Z + j * 3 }), wide = (x, z) => { if (depth(x, z) < 1.6 || mooredHit(x, z, r)) return false; for (let a = 0; a < 6.2; a += .785) if (depth(x + Math.sin(a) * r, z + Math.cos(a) * r) < 1.1) return false; return true; };
    const ok = (i, j) => { const k = i * 1000 + j; if (!memo.has(k)) { const p = at(i, j); memo.set(k, wide(p.x, p.z)); } return memo.get(k); }, from = new Map([[0, null]]), todo = [[0, 0]]; let end = null;
    for (let n = 0; n < todo.length && !end; n++) { const [i, j] = todo[n], p = at(i, j); if (to ? dist(p, to) < 3.2 : n && N[id(p.x, p.z)]) { end = [i, j]; break; } for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b, k = u * 1000 + v; if (Math.abs(u) > 60 || Math.abs(v) > 60 || from.has(k) || !ok(u, v)) continue; from.set(k, [i, j]); todo.push([u, v]); } }
    if (!end) continue; const P = []; for (let q = end; q; q = from.get(q[0] * 1000 + q[1])) P.push(at(...q)); P.reverse();
    const clear = (p, q) => { const n = Math.ceil(dist(p, q) / 2); for (let i = 1; i <= n; i++) if (!wide(lerp(p.x, q.x, i / n), lerp(p.z, q.z, i / n))) return false; return true; };
    const out = [P[0]]; for (let i = 0; i < P.length - 1;) { let j = P.length - 1; while (j > i + 1 && !clear(P[i], P[j])) j--; out.push(P[j]); i = j; } return out;
  }
  return null;
}
function path(x0, z0, x1, z1) {
  const N = openSea(), id = (x, z) => clamp(Math.floor((z - W.z0) / PS), 0, PZ - 1) * PX + clamp(Math.floor((x - W.x0) / PS), 0, PX - 1);
  if (Math.hypot(x1 - x0, z1 - z0) < 150 && !(N[id(x0, z0)] && N[id(x1, z1)]) && Object.values(PORTS).some(p => Math.hypot(p.dock.x - x1, p.dock.z - z1) < 4)) { const c = creep(x0, z0, N, id, { x: x1, z: z1 }); if (c) { c.push({ x: x1, z: z1 }); return c; } } // coming in to a harbor, in among its ledges
  // the closest open cell with water all the way to the spot, not the one across a bar from it
  const near = (X, Z) => { const k = id(X, Z); if (N[k]) return k; const a = k % PX, b = (k / PX) | 0, at = q => ({ x: W.x0 + (q % PX + .5) * PS, z: W.z0 + (((q / PX) | 0) + .5) * PS }), L = []; for (let j = -13; j <= 13; j++) for (let i = -13; i <= 13; i++) { const x = a + i, z = b + j; if (x >= 0 && z >= 0 && x < PX && z < PZ && N[z * PX + x]) L.push(z * PX + x); }
    const far = q => { const p = at(q); return Math.hypot(p.x - X, p.z - Z); }, D = L.map(q => [far(q), q]).sort((u, v) => u[0] - v[0]); if (!D.length) return k;
    const wet = q => { const p = at(q), n = Math.ceil(far(q) / 2); for (let i = 0; i < n; i++) if (depth(lerp(X, p.x, i / n), lerp(Z, p.z, i / n)) < 1.6) return false; return true; }; const w = depth(X, Z) >= 1.6 && D.find(q => wet(q[1])); if (w) return w[1]; const c = creep(X, Z, N, id); if (c) { creeps.push([X, Z, c]); const p = c[c.length - 1]; return id(p.x, p.z); } return D[0][1]; };
  const creeps = [], s = near(x0, z0), e = near(x1, z1), ex = e % PX, ez = (e / PX) | 0;
  const G = new Float64Array(PX * PZ).fill(1e9), done = new Uint8Array(PX * PZ), from = new Int32Array(PX * PZ).fill(-1), heap = [[0, s]]; G[s] = 0;
  const push = v => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= v[0]) break; heap[i] = heap[p]; i = p; } heap[i] = v; };
  const pop = () => { const t = heap[0], v = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= v[0]) break; heap[i] = heap[c]; i = c; } heap[i] = v; } return t; };
  while (heap.length) {
    const [, k] = pop(); if (k === e) break; if (done[k]) continue; done[k] = 1; const a = k % PX, b = (k / PX) | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const x = a + i, z = b + j; if (x < 0 || z < 0 || x >= PX || z >= PZ) continue; const q = z * PX + x; if (!N[q] || (i && j && (!N[b * PX + x] || !N[z * PX + a]))) continue; const g = G[k] + Math.hypot(i, j) * N[q]; if (g < G[q]) { G[q] = g; from[q] = k; push([g + Math.hypot(x - ex, z - ez), q]); } }
  }
  if (from[e] < 0 && e !== s) return null;
  const pts = []; for (let k = e; k >= 0; k = from[k]) pts.push({ x: W.x0 + (k % PX + .5) * PS, z: W.z0 + (((k / PX) | 0) + .5) * PS }); pts.reverse();
  const clear = (p, q) => { const n = Math.ceil(dist(p, q) / 5); for (let i = 0; i <= n; i++) if (N[id(lerp(p.x, q.x, i / n), lerp(p.z, q.z, i / n))] !== 1) return false; return true; };
  const out = [pts[0]]; let i = 0; while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 40); while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j; }
  if (depth(x1, z1) > 1.5) { const p = out[out.length - 2], n = p ? Math.ceil(Math.hypot(p.x - x1, p.z - z1) / 3) : 0; let cut = 0; for (let i = 0; i < n; i++) if (depth(lerp(p.x, x1, i / n), lerp(p.z, z1, i / n)) < 1.8) cut = 1; out.splice(out.length - (cut ? 0 : 1), 1, { x: x1, z: z1 }); }
  const lead = creeps.find(c => c[0] === x0 && c[1] === z0), tail = creeps.find(c => c[0] === x1 && c[1] === z1);
  if (tail) { out.pop(); if (e === s && !out.length) out.push({ x: tail[2][tail[2].length - 1].x, z: tail[2][tail[2].length - 1].z }); out.push(...tail[2].slice().reverse()); }
  if (lead) { out.shift(); out.unshift(...lead[2]); } else if (s !== id(x0, z0) && out.length) out.unshift({ x: x0, z: z0 }); // off the grid: head for open water first
  return out;
}

// Seasons saved before the harbor was redrawn may have gear on what is now land
function settle(S) {
  const wet = p => { for (let r = 0; r < 160; r += 4) for (let a = 0; a < 6.28; a += .5) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (depth(x, z) > 4 && !mooredHit(x, z, 9)) { p.x = x; p.z = z; return; } } };
  for (const p of [S.boat, ...S.traps, ...S.rick.traps]) if (depth(p.x, p.z) < 2.5 || mooredHit(p.x, p.z, 5)) wet(p);
  return ashore(S);
}
const Sim = { choices, takePlan, finishPlan, groundOf, cleanPay, friend, chapter, raceDays, findWork, dropFreight, favor, favorDone, HUNT, HUNTPAY, huntAt, hunt, sortPay, feet, RARE, oddity, ANCHORED, SHIP, afloat, dateOf, spoil, freshWord, cruise, nextShip, contracts, signContract, deliver, SUPPER, supper, serve, SHORES, street, ROCK, inland, outward, townAt, BREAKWATER, CURTIS, SIGHTS, ALLSIGHTS, stamp, STANDS, stand, len, short, SHORT, LONG, stars, BIG, BIGNAME, bigDay, front, skyNow, forecast, oclock, exposure, runOn, inRun, runGone, strain, seaTick, dump, recent, derbyStakes, derbyStart, derbyRick, regatta, capOf, costOf, rushOffer, rushStart, rushTick, rushBump, rushWin, rushLose, rng, hash, clamp, lerp, smooth, dist, fbm, vnoise, W, NX, NZ, H, height, depth, HARBOR, HX, HZ, NAMED, BAY, MOORED, islandNear, mooredHit, PORTS, GROUNDS, groundAt, GRADES, GK, MIN_CARAPACE, MAX_CARAPACE, DAWN, DUSK, HULLS, GEAR, BUILD, TANK_CAP, TRAP_COST, TRAP_MAX, CAPTAINS, WEATHER, seasonOf, weatherOn, bestDepth, habitat, bottomType, cellOf, lbs, newGame, control, trapsOwned, canSet, setTrap, soak, expected, haulTrap, takeAboard, cull, byTheBook, legal, gradeOf, weigh, warnRick, cutRick, RICK_PRICE, buyOutRick, price, quote, sell, fillOrder, move, inspect, buy, groundQuality, bestGround, endDay, worth, starsFor, money, EVENTS, resolveEvent, path, settle, DAILY, KEEPS, STYLE, LOST, perk, ashore, treat, keep, owns, wear, prize, claim, findBuoy };
if (typeof module !== 'undefined') module.exports = Sim; else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
