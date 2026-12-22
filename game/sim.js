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
const HX = 35, HZ = -156; // where the real harbor's origin sits in the bay
const ISLES = [
  // x, z, rx, rz, height
  [-850, -140, 300, 560, 24], [-150, -740, 760, 250, 22],          // the mainland
  [62, -290, 185, 160, 13],                                       // Deer Isle
  [165, 185, 52, 92, 48],                                          // Isle au Haut
  [-265, 130, 125, 88, 20], [-285, -45, 100, 38, 14],              // Vinalhaven, North Haven
  [600, -350, 190, 185, 26],                                       // Mount Desert Island
  [395, 70, 72, 52, 18],                                           // Swan's Island
  [-120, 460, 48, 30, 14], [-62, 515, 16, 12, 8],                  // Matinicus and its rock
];
{ // small spruce-topped islets out in the bay; Merchant Row has its real islands
  const r = rng(90210); for (let i = 0; i < 65; i++) r();
  for (let i = 0; i < 24; i++) { const q = [-450 + r() * 1150, -120 + r() * 620, 6 + r() * 17, 6 + r() * 14, 5 + r() * 9]; if (q[0] < -150 || q[0] > 300 || q[1] > 125) ISLES.push(q); }
}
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
const HILLS = [[-650, -350, 110, 75], [-690, -230, 80, 52], [585, -365, 85, 98], [500, -330, 60, 62], [690, -390, 60, 55], [165, 175, 40, 26]];

const PORTS = {
  stonington: { id: 'stonington', name: 'Stonington', x: 55, z: -140, sx: 55, sz: -108, dir: [0, 1], blurb: 'Home. The biggest lobster landing in Maine, and the lowest prices.', price: .86, cap: 260, houses: 0 },
  rockland: { id: 'rockland', name: 'Rockland', x: -590, z: 110, dir: [1, 0], blurb: 'A working harbor that takes volume.', price: 1.0, cap: 620, houses: 44 },
  camden: { id: 'camden', name: 'Camden', x: -590, z: -210, dir: [1, 0], blurb: 'Schooners, inns, and chefs who want Selects.', price: 1.17, cap: 260, houses: 38 },
  barharbor: { id: 'barharbor', name: 'Bar Harbor', x: 575, z: -200, dir: [0, 1], blurb: 'Cruise ships and summer money. The best prices on the coast.', price: 1.32, cap: 330, houses: 46 },
  matinicus: { id: 'matinicus', name: 'Matinicus', x: -120, z: 460, dir: [0, -1], blurb: 'Twenty miles out. Sells bait and gear cheap, pays little.', price: .8, cap: 160, houses: 9 },
};
const GROUNDS = [
  { id: 'merchant', name: 'Merchant Row', x: 120, z: 10, r: 130 },
  { id: 'jericho', name: 'Jericho Bay', x: 300, z: -40, r: 95 },
  { id: 'iah', name: 'Isle au Haut Bay', x: 10, z: 200, r: 120 },
  { id: 'east', name: 'East Penobscot', x: -100, z: -60, r: 95 },
  { id: 'hurricane', name: 'Hurricane Sound', x: -400, z: 130, r: 100 },
  { id: 'frenchman', name: 'Blue Hill Bay', x: 420, z: -110, r: 95 },
  { id: 'matinicus', name: 'Matinicus Ledge', x: -60, z: 420, r: 120 },
  { id: 'outer', name: 'The Outer Fall', x: 330, z: 330, r: 170 },
];

function rawHeight(x, z) {
  const n = fbm(x * .016 + 40, z * .016 + 70, 4) - .5, n2 = fbm(x * .055, z * .055, 3) - .5;
  let best = -1e9, bh = 0;
  for (const [cx, cz, rx, rz, h] of ISLES) {
    const m = Math.min(rx, rz);
    const sd = (1 - Math.hypot((x - cx) / rx, (z - cz) / rz)) * m + n * Math.min(70, m * 1.2) + n2 * Math.min(22, m * .8);
    if (sd > best) { best = sd; bh = h; }
  }
  for (const i of NAMED) { const o = outline(i, x, z), sd = (o < 0 ? o * 2 : o) + n2 * 2.4; if (sd > best) { best = sd; bh = i.h; } }
  if (best > 0) {
    let h = bh * (1 - Math.exp(-best / (bh * 1.5))) * (.8 + n * 1.3);
    for (const [cx, cz, r, hh] of HILLS) h += hh * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r)) * (.85 + n * 1.2) * smooth(4, 40, best);
    return Math.max(h, Math.min(best * .35, 1.2)) + n2 * 1.5 * smooth(3, 12, best);
  }
  const floor = 20 + 42 * smooth(-200, 480, z) + 16 * smooth(150, 700, x);
  const ridge = (fbm(x * .011 - 20, z * .011 + 9, 3) - .5) * 30 + n2 * 9;
  const k = 1 - Math.exp(best / 42);
  return Math.min(-.15 + best * .06, -(floor + ridge) * k);
}
const H = new Float32Array(NX * NZ);
// Real terrain around Stonington: positive cells are decimeters of hill, negative are distance offshore.
function townHeight(x, z, wild) {
  const Q = HARBOR, lx = x - HX - Q.x0, lz = z - HZ - Q.z0, w = (Q.nx - 1) * 4, d = (Q.nz - 1) * 4; if (lx < 0 || lz < 0 || lx > w || lz > d) return wild;
  const i = Math.min(lx / 4 | 0, Q.nx - 2), j = Math.min(lz / 4 | 0, Q.nz - 2), u = lx / 4 - i, v = lz / 4 - j, k = j * Q.nx + i, f = q => { const h = Q.h[q] / 10; return h > 0 ? h : -Math.min(9, .4 - h * .42); };
  const t = lerp(lerp(f(k), f(k + 1), u), lerp(f(k + Q.nx), f(k + Q.nx + 1), u), v);
  return lerp(wild, t, smooth(0, 34, Math.min(lx, w - lx, lz)) * smooth(0, 14, d - lz));
}
(function build() {
  const at = (i, j) => H[j * NX + i];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = W.x0 + i * W.step, z = W.z0 + j * W.step; H[j * NX + i] = townHeight(x, z, rawHeight(x, z)); }
  for (const p of Object.values(PORTS)) {
    // walk from the town to the shore; that's where the wharf goes
    if (p.sx) { p.dock = { x: p.sx, z: p.sz + 30 }; continue; }
    let x = p.x, z = p.z, n = 0;
    while (rawHeight(x, z) > .3 && n++ < 400) { x += p.dir[0]; z += p.dir[1]; }
    p.sx = x; p.sz = z;
    p.dock = { x: x + p.dir[0] * 30, z: z + p.dir[1] * 30 };
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = W.x0 + i * W.step, z = W.z0 + j * W.step;
    let h = at(i, j);
    for (const p of Object.values(PORTS)) {
      const dx = x - p.sx, dz = z - p.sz;
      if (Math.abs(dx) > 130 || Math.abs(dz) > 130) continue;
      const along = dx * p.dir[0] + dz * p.dir[1], side = Math.abs(dx * p.dir[1] - dz * p.dir[0]) + (p.houses ? 0 : 12);
      if (along > 0) { const k = (1 - smooth(28, 60, side)) * (1 - smooth(60, 115, along)); h = lerp(h, Math.min(h, -Math.min(12, 1 + along * .7)), k); }
      else if (p.houses) { const k = (1 - smooth(40, 75, side)) * (1 - smooth(25, 95, -along)); h = lerp(h, 2.4 + Math.min(10, -along * .09), k); }
    }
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
const mooredHit = (x, z, r) => MOORED.some(b => Math.hypot(b.x - x, b.z - z) < r);
const groundAt = (x, z) => { let b = null, bd = 1e9; for (const g of GROUNDS) { const d = Math.hypot(x - g.x, z - g.z) / g.r; if (d < 1 && d < bd) { bd = d; b = g; } } return b; };

// ---------- Rules and prices ----------
const GRADES = { chix: { name: 'Chix', price: 6.2, lb: 1.15 }, quarter: { name: 'Quarters', price: 7.6, lb: 1.5 }, select: { name: 'Selects', price: 10.4, lb: 2.3 } };
const GK = Object.keys(GRADES);
const MIN_CARAPACE = 3.25, MAX_CARAPACE = 5;
const SEASON = 30, DAWN = 5, DUSK = 20;
const STARS = [[10000, 'Dock hand'], [25000, 'Highliner'], [60000, 'Established dealer'], [120000, 'Lobster tycoon'], [250000, 'Lobster legend']];

const HULLS = [
  { name: 'Outboard skiff', cost: 0, speed: 25, hold: 90, blurb: 'Sixteen feet of patched fiberglass. She floats.' },
  { name: 'Beals 34 lobster boat', cost: 5200, speed: 32, hold: 260, blurb: 'A proper wheelhouse and room for a day’s work.' },
  { name: 'Downeaster 42', cost: 21000, speed: 41, hold: 640, blurb: 'Fast enough to make Bar Harbor and back before lunch.' },
];
const GEAR = {
  hauler: { name: 'Hydraulic hauler', cost: 900, blurb: 'Traps come up twice as fast.' },
  sounder: { name: 'Color sounder', cost: 1400, blurb: 'Shades the water by how many lobsters are on the bottom.' },
  sternman: { name: 'Hire a sternman', cost: 1100, blurb: 'Gauges and bands the whole catch for you, by the book. $60 a day.', wage: 60 },
  radar: { name: 'Radar', cost: 1600, blurb: 'Fog and dark barely slow you down.' },
};
const BUILD = {
  tanks: { name: 'Holding tanks', cost: [1200, 4500, 14000], blurb: ['Hold 350 lb. Lose 5% a night.', 'Hold 1,200 lb. Lose 3% a night.', 'Hold 4,000 lb. Lose 1% a night.'] },
  bait: { name: 'Bait shed', cost: [900, 3200], blurb: ['Bait at half price, and every trap fishes 15% better.', 'Free bait, and every trap fishes 30% better.'] },
  station: { name: 'Buying station', cost: [3000, 9000, 22000], blurb: ['Local boats sell you about 90 lb a day, below market.', 'About 220 lb a day.', 'About 480 lb a day.'] },
  shack: { name: 'Lobster shack', cost: [5500, 13000, 30000], blurb: ['Sells up to 40 lb a day as lobster rolls, at double price.', 'Up to 100 lb a day.', 'Up to 220 lb a day. There is a line down the road.'] },
  truck: { name: 'Truck depot', cost: [8000, 20000], blurb: ['Trucks up to 300 lb a day to the best market while you fish.', 'Up to 900 lb a day.'] },
  hatchery: { name: 'Hatchery', cost: [12000], blurb: ['Every ground on the bay recovers twice as fast.'] },
};
const TANK_CAP = [120, 350, 1200, 4000], TANK_LOSS = [.09, .05, .03, .01];
const STATION_LB = [0, 90, 220, 480], SHACK_LB = [0, 40, 100, 220], TRUCK_LB = [0, 300, 900];
const TRAP_COST = 45, BAIT_COST = 2, TRAP_MAX = [24, 45, 80];

const CAPTAINS = [
  { id: 'joe', name: 'Cap’n Joe', boat: 'Mary Lou', cost: 3500, skill: 1.0, share: .24, trait: 'Steady', line: 'Never missed a day. Never said much either.' },
  { id: 'ben', name: 'Young Ben', boat: 'Second Wind', cost: 2200, skill: .72, share: .2, trait: 'Learning', line: 'Gets a little better every day he fishes.' },
  { id: 'sarah', name: 'Sarah Mae', boat: 'Downeast Dreamer', cost: 7500, skill: 1.4, share: .28, trait: 'Highliner', line: 'Outfishes everyone, and knows it.' },
  { id: 'jim', name: 'Iron Jim', boat: 'Misty Morning', cost: 6000, skill: 1.15, share: .25, trait: 'Storm hand', line: 'Fishes in gales when nobody else will.' },
  { id: 'lucy', name: 'Lucky Lucy', boat: 'Lucky Catch', cost: 9000, skill: 1.3, share: .25, trait: 'Lucky', line: 'Some days her catch doubles. Nobody can explain it.' },
];
const WEATHER = {
  clear: { name: 'Clear', sea: .55, vis: 1, speed: 1 }, hazy: { name: 'Hazy sun', sea: .4, vis: .7, speed: 1 },
  overcast: { name: 'Overcast', sea: .9, vis: .8, speed: 1 }, fog: { name: 'Thick fog', sea: .25, vis: .13, speed: .72 },
  rain: { name: 'Rain', sea: 1.2, vis: .5, speed: .95 }, gale: { name: 'Gale', sea: 2.3, vis: .38, speed: .78 },
};
const seasonOf = day => ['Summer', 'Fall', 'Winter', 'Spring'][Math.floor((day - 1) / SEASON) % 4];

function weatherOn(seed, day) {
  if (day === 1) return 'clear';
  const r = rng(hash(seed, 'wx', day))(), s = seasonOf(day);
  const t = s === 'Summer' ? [.42, .6, .75, .87, .96] : s === 'Winter' ? [.25, .32, .58, .64, .8] : [.32, .45, .66, .76, .91];
  return ['clear', 'hazy', 'overcast', 'fog', 'rain', 'gale'][t.findIndex(v => r < v) < 0 ? 5 : t.findIndex(v => r < v)];
}
// Lobsters move inshore to shed in midsummer, then back to deep water.
const bestDepth = day => 21 - 11 * Math.sin((day - 2) / SEASON * Math.PI) * (seasonOf(day) === 'Summer' ? 1 : -1.3);
function habitat(x, z, day) {
  const d = depth(x, z);
  if (d < 2.5) return 0;
  const bottom = fbm(x * .03 + 5, z * .03 + 5, 3);
  return (.18 + .82 * Math.exp(-(((d - bestDepth(day)) / 9) ** 2))) * (.35 + 1.3 * smooth(.35, .68, bottom));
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
    v: 2, seed, mode: opt.mode || 'free', rival: opt.rival || null, day: 1, hour: DAWN, cash: 1500, debt: 0, rep: 5, heat: 0,
    hull: 0, gear: {}, build: { tanks: 0, bait: 0, station: 0, shack: 0, truck: 0, hatchery: 0 }, crew: [],
    boat: { x: PORTS.stonington.dock.x, z: PORTS.stonington.dock.z, a: 0 },
    traps: [], aboard: 5, hold: bins(), tank: bins(), stock: new Array(CX * CZ).fill(1), sold: {}, orders: [], nextId: 1,
    rick: { cash: 9000, traps: [], anger: 0, out: false, warned: 0 },
    today: { catch: 0, hauls: 0, earned: 0, spent: 0, notes: [] }, history: [], best: { day: 0, haul: 0 }, rolls: 0, streak: 0, bestStreak: 0,
    stats: { hauls: 0, kept: 0, lbs: 0, earned: 0, notched: 0, released: 0, illegal: 0, orders: 0, cut: 0 }, seen: {}, step: 0, done: false,
  };
  for (const id in PORTS) S.sold[id] = bins();
  // grandfather's last five traps, already soaked, just outside the harbor
  const r = rng(hash(seed, 'start')); let n = 0;
  for (let i = 0; i < 4000 && n < 5; i++) {
    const x = 5 + r() * 130, z = PORTS.stonington.dock.z + 22 + r() * 55;
    if (depth(x, z) > 5 && !mooredHit(x, z, 12) && !S.traps.some(t => Math.hypot(t.x - x, t.z - z) < 20)) { S.traps.push({ id: S.nextId++, x, z, day: -1, hour: 6 }); n++; }
  }
  for (const [g, c] of [['jericho', 7], ['frenchman', 7], ['merchant', 5], ['hurricane', 5]]) rickSet(S, g, c, r);
  S.orders = makeOrders(S);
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
function soak(S, t) { // nights in the water; a few daylight hours still count for something
  const nights = S.day - t.day;
  return nights <= 0 ? clamp((S.hour - t.hour) / 16, 0, .7) : [1, 1, 1.45, 1.7, 1.75][Math.min(nights, 4)];
}
function expected(S, x, z) { return 8.4 * habitat(x, z, S.day) * S.stock[cellOf(x, z)] * (1 + .15 * S.build.bait); }
function roll(S) {
  const u = draw(S), berried = draw(S), notch = draw(S);
  let c = u < .27 ? lerp(2.5, 3.18, draw(S)) : u < .96 ? 3.3 + 1.6 * Math.pow(draw(S), 1.7) : lerp(5.1, 5.9, draw(S));
  c = Math.round(c * 100) / 100;
  const female = berried < .11 || notch < .06 || draw(S) < .5;
  return { c, female, eggs: berried < .11 && c > 3, notched: notch < .06 && c > 3 && berried >= .11, blue: draw(S) < .004 };
}
const legal = l => l.c >= MIN_CARAPACE && l.c <= MAX_CARAPACE && !l.eggs && !l.notched;
const gradeOf = l => l.c < 3.55 ? 'chix' : l.c < 4.1 ? 'quarter' : 'select';
const weigh = l => Math.round((l.c / 3.25) ** 2.6 * 1.05 * 100) / 100;

function haulTrap(S, id, clean) {
  const t = S.traps.find(q => q.id === id); if (!t) return null;
  const g = groundAt(t.x, t.z), mine = g && control(S, g.id).yours;
  const mean = expected(S, t.x, t.z) * soak(S, t) * (mine ? 1.15 : 1) * (clean ? 1.15 : 1) * (perk(S, 'bait') ? 1.15 : 1);
  let n = Math.floor(mean * (.55 + .9 * draw(S)) + draw(S));
  n = clamp(n, 0, 9);
  const catchList = Array.from({ length: n }, () => roll(S));
  const c = cellOf(t.x, t.z); S.stock[c] = clamp(S.stock[c] - n * .012, .08, 1);
  t.day = S.day; t.hour = S.hour; S.today.hauls++; S.stats.hauls++;
  spend(S, Math.min(S.cash, baitCost(S)));
  return catchList;
}
function takeAboard(S, id) { const i = S.traps.findIndex(t => t.id === id); if (i >= 0) { S.traps.splice(i, 1); S.aboard++; } }

// what: 'keep' | 'toss' | 'notch'
function cull(S, l, what, at) {
  const ok = legal(l), out = { good: false, text: '', lb: 0 };
  if (what === 'keep') {
    if (lbs(S.hold) + weigh(l) > HULLS[S.hull].hold) { out.full = true; out.text = 'Hold is full'; return out; }
    const lb = weigh(l); S.hold[gradeOf(l)] += lb; out.lb = lb; S.today.catch += lb; S.stats.kept++; S.stats.lbs += lb;
    if (ok) { out.good = true; out.text = `${GRADES[gradeOf(l)].name}  +${lb.toFixed(1)} lb`; }
    else { S.heat++; S.stats.illegal++; out.text = l.eggs ? 'She had eggs. That’s illegal.' : l.notched ? 'V-notched. That’s illegal.' : l.c < MIN_CARAPACE ? 'Short! That’s illegal.' : 'Oversize! That’s illegal.'; }
  } else if (what === 'notch' && l.eggs) {
    out.good = true; out.text = 'Notched and released'; S.stats.notched++; S.rep = Math.min(100, S.rep + .35);
    if (at) { const c = cellOf(at.x, at.z); S.stock[c] = Math.min(1, S.stock[c] + .03); }
  } else {
    S.stats.released++; out.good = !ok; out.text = ok ? 'That one was a keeper' : l.eggs ? 'Released. Notch her next time.' : 'Released';
  }
  S.streak = out.good ? S.streak + 1 : 0; S.bestStreak = Math.max(S.bestStreak, S.streak);
  if (S.streak && S.streak % 10 === 0) { S.rep = Math.min(100, S.rep + 1); out.bonus = `${S.streak} in a row: reputation up`; }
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
function rushOffer(S) { // checked after each haul; at most one a day
  const have = lbs(S.hold);
  if (S.rick.out || S.rush || S.rushDay === S.day || S.hour > 16.5 || S.stats.hauls < 4 || have < (S.stats.rush ? 14 : 5)) return null;
  const first = !S.stats.rush, r = rng(hash(S.seed, 'rush', S.day)); S.rushDay = S.day; if (!first && r() > .7) return null;
  const all = Object.keys(RUSH).map(id => ({ id, pts: path(S.boat.x, S.boat.z, PORTS[id].dock.x, PORTS[id].dock.z) })).filter(q => q.pts).map(q => ({ id: q.id, len: along(q.pts) })).filter(q => q.len > 260);
  if (!all.length) return null;
  const to = all[Math.floor(r() * all.length)], lb = Math.round(Math.min(have, 30 + S.rep * 1.5)); let val = 0;
  for (const g of GK) val += S.hold[g] / have * lb * price(S, to.id, g);
  S.stats.rush = (S.stats.rush || 0) + 1;
  return { port: to.id, who: RUSH[to.id][Math.floor(r() * 2)], lb, pay: Math.round(val * 1.9), market: Math.round(val), len: to.len };
}
function rushStart(S, o) {
  const b = S.boat; let at = null; // Rick comes up alongside
  for (const d of [26, 34, 44, 20]) for (const a of [1.2, -1.2, 1.7, -1.7, .7, -.7, 2.4, -2.4, 0, 3.1]) { const x = b.x + Math.sin(b.a + a) * d, z = b.z + Math.cos(b.a + a) * d; if (!at && depth(x, z) > 3 && path(x, z, b.x, b.z)) at = { x, z }; }
  at = at || { x: b.x, z: b.z }; const d = PORTS[o.port].dock, pts = path(at.x, at.z, d.x, d.z), len = along(pts);
  S.rush = Object.assign({}, o, { fresh: 1, t: 0, total: len, you: o.len, yourLen: o.len, guide: null, look: 0, rick: { x: at.x, z: at.z, a: b.a, v: 0, left: len, pts: pts.slice(1) } });
}
// A clean line at full speed beats Rick; a sloppy one does not, and he gets sharper every time he loses. He stays close enough to see.
function rushTick(S, dt) {
  const u = S.rush, k = u.rick, b = S.boat, wx = WEATHER[weatherOn(S.seed, S.day)].speed; u.t += dt; u.fresh = Math.max(.3, u.fresh - dt * .0075);
  u.look -= dt; if (u.look <= 0) { u.look = .7; const d = PORTS[u.port].dock, pts = path(b.x, b.z, d.x, d.z); if (pts) { u.you = along(pts); u.guide = pts.slice(1).find((p, i, l) => dist(p, b) > 22 || i === l.length - 1) || d; } }
  const lead = k.left - u.you, want = HULLS[S.hull].speed * (S.gear.radar ? Math.max(wx, .92) : wx) * (.97 + Math.min(.05, (S.stats.races || 0) * .006) + clamp(lead / 420, -.16, .09)); k.v = lerp(k.v, u.t < 1.2 ? 0 : want, 1 - Math.exp(-dt * 1.1));
  let go = k.v * dt;
  while (go > 0 && k.pts.length) { const t = k.pts[0], d = dist(k, t); if (d < .01) { k.pts.shift(); continue; } const m = Math.min(d, go), a = Math.atan2(t.x - k.x, t.z - k.z); k.x += (t.x - k.x) / d * m; k.z += (t.z - k.z) / d * m; k.left -= m; go -= m; const da = ((a - k.a + 9.42478) % 6.28319) - 3.14159; k.a += clamp(da, -2.2 * dt, 2.2 * dt); if (m === d) k.pts.shift(); }
  return k.pts.length && k.left > 20 ? '' : 'lost';
}
const rushBump = S => { if (S.rush) S.rush.fresh = Math.max(.3, S.rush.fresh - .1); };
function rushWin(S) {
  const u = S.rush, have = lbs(S.hold), lb = Math.min(have, u.lb); if (!lb) { S.rush = null; return null; } const pay = Math.round(u.pay * lb / u.lb * u.fresh);
  for (const g of GK) S.hold[g] = Math.max(0, S.hold[g] * (1 - lb / have)); earn(S, pay); S.rep = Math.min(100, S.rep + 4); S.stats.races = (S.stats.races || 0) + 1; S.rush = null; return { pay, lb, fresh: u.fresh, lead: u.rick.left };
}
function rushLose(S) { S.rush = null; S.rick.cash += 300; }

// ---------- Money and markets ----------
function spend(S, n) { S.cash -= n; S.today.spent += n; }
function earn(S, n) { S.cash += n; S.today.earned += n; S.stats.earned += n; }
function price(S, port, grade, day) {
  const p = PORTS[port], d = day || S.day, r = rng(hash(S.seed, 'px', port, grade, d));
  const swing = 1 + .17 * Math.sin(d * .55 + (hash(S.seed, port) % 60) / 9.5) + (r() - .5) * .16;
  const wk = d % 7 === 6 || d % 7 === 0 ? 1.08 : 1, taste = port === 'camden' && grade === 'select' ? 1.12 : port === 'rockland' && grade === 'chix' ? 1.08 : 1;
  const wx = weatherOn(S.seed, d) === 'gale' ? 1.18 : 1;
  const glut = d === S.day ? 1 - .5 * clamp(S.sold[port][grade] / p.cap, 0, 1) : 1;
  return GRADES[grade].price * p.price * swing * wk * taste * wx * glut * (1 + S.rep * .0012);
}
// Each pound sold nudges the price down, so big loads are worth splitting between ports.
function quote(S, port, grade, lb) {
  const p0 = price(S, port, grade), sold = S.sold[port][grade], cap = PORTS[port].cap;
  const g = s => 1 - .5 * clamp(s / cap, 0, 1), base = p0 / g(sold);
  let tot = 0; const n = Math.max(1, Math.ceil(lb / 5));
  for (let i = 0; i < n; i++) tot += base * g(sold + lb * (i + .5) / n) * lb / n;
  return tot;
}
function sell(S, port, grade, lb, from) {
  const bin = from || S.hold; lb = Math.min(lb, bin[grade]); if (lb <= 0) return 0;
  const money = quote(S, port, grade, lb);
  bin[grade] = Math.max(0, bin[grade] - lb); if (bin[grade] < .05) bin[grade] = 0;
  S.sold[port][grade] += lb; earn(S, money); return money;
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
function fillOrder(S, id, port) {
  const o = S.orders.find(q => q.id === id); if (!o || o.port !== port || S.hold[o.grade] + .01 < o.lb) return 0;
  S.hold[o.grade] = Math.max(0, S.hold[o.grade] - o.lb); earn(S, o.pay); S.rep = Math.min(100, S.rep + 3); S.stats.orders++;
  S.orders = S.orders.filter(q => q !== o); return o.pay;
}
function move(S, grade, lb) { // + tank to hold, - hold to tank
  const [a, b, room] = lb > 0 ? [S.tank, S.hold, HULLS[S.hull].hold - lbs(S.hold)] : [S.hold, S.tank, TANK_CAP[S.build.tanks] - lbs(S.tank)];
  const n = clamp(Math.min(Math.abs(lb), a[grade], room), 0, 1e9); a[grade] -= n; b[grade] += n; if (a[grade] < .05) a[grade] = 0; return n;
}
function inspect(S) { // Marine Patrol checks a boat with a reputation for shorts
  if (S.heat <= 0 || draw(S) > .16 + S.heat * .12) return 0;
  const fine = Math.min(Math.max(0, S.cash), 120 * S.heat), n = S.heat; spend(S, fine); S.rep = Math.max(0, S.rep - 2 * n); S.heat = 0; S.streak = 0;
  return { fine, n };
}
function buy(S, kind, id) {
  let cost;
  if (kind === 'trap') { const n = id || 1, room = TRAP_MAX[S.hull] - trapsOwned(S), k = Math.min(n, room, Math.floor(S.cash / TRAP_COST)); if (k <= 0) return false; spend(S, k * TRAP_COST); S.aboard += k; return k; }
  if (kind === 'hull') { cost = HULLS[S.hull + 1] && HULLS[S.hull + 1].cost; if (!cost || S.cash < cost) return false; spend(S, cost); S.hull++; return true; }
  if (kind === 'gear') { cost = GEAR[id].cost; if (S.gear[id] || S.cash < cost) return false; spend(S, cost); S.gear[id] = true; return true; }
  if (kind === 'build') { cost = BUILD[id].cost[S.build[id]]; if (!cost || S.cash < cost) return false; spend(S, cost); S.build[id]++; return true; }
  if (kind === 'crew') { const c = CAPTAINS.find(q => q.id === id); if (S.crew.some(q => q.id === id) || S.cash < c.cost) return false; spend(S, c.cost); S.crew.push({ id, ground: bestGround(S), skill: c.skill, days: 0, last: 0 }); return true; }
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
  paint: { name: 'Boat paint', list: [['#f05a28', 'Buoy orange', 0], ['#2f6f8a', 'Harbor blue', 180], ['#2f7a4c', 'Spruce green', 180], ['#b3282d', 'Barn red', 180], ['#22272b', 'Midnight black', 260], ['#e8b63a', 'Goldenrod', 260]] },
  buoy: { name: 'Buoy colors', list: [['#f05a28', 'Grandfather’s orange', 0], ['#e6569b', 'Hot pink', 75], ['#35b6a4', 'Sea glass', 75], ['#f2c230', 'Solid gold', -1]] },
};
const LOST = 10; // grandfather's painted buoys, hidden around town
const perk = (S, k) => !!S.perk && S.perk[k] === S.day;
function ashore(S) { S.perk = S.perk || {}; S.own = S.own || {}; S.found = S.found || []; S.town = S.town || {}; S.style = S.style || { hat: 'souwester', coat: '#f3b521', paint: '#f05a28', buoy: '#f05a28' }; return S; }
function treat(S, id) { ashore(S); const d = DAILY[id]; if (!d || perk(S, id) || S.cash < d.cost) return false; spend(S, d.cost); S.perk[id] = S.day; if (id === 'pie') S.rep = Math.min(100, S.rep + 1); return true; }
function keep(S, id) { ashore(S); const k = KEEPS[id]; if (!k || S.own[id] || S.cash < k.cost) return false; spend(S, k.cost); S.own[id] = true; return true; }
const owns = (S, kind, id) => { const i = STYLE[kind].list.find(q => q[0] === id); return !!i && (i[2] === 0 || !!S.own[kind + id] || i[2] < 0 && S.found.length >= LOST); };
function wear(S, kind, id) { ashore(S); const i = STYLE[kind].list.find(q => q[0] === id); if (!i) return false; if (!owns(S, kind, id)) { if (i[2] < 0 || S.cash < i[2]) return false; spend(S, i[2]); S.own[kind + id] = true; } S.style[kind] = id; return true; }
function prize(S, n, rep) { S.cash += n; S.today.earned += n; S.rep = clamp(S.rep + (rep || 0), 0, 100); }
// One go at each prize a day. Returns false if it's already been claimed.
function claim(S, what) { ashore(S); if (S.town[what] === S.day) return false; S.town[what] = S.day; return true; }
function findBuoy(S, i) { ashore(S); if (S.found.includes(i)) return false; S.found.push(i); prize(S, 25); if (S.found.length === LOST) { S.rep = Math.min(100, S.rep + 5); S.style.buoy = '#f2c230'; } return true; }

function groundQuality(S, gid) {
  const g = GROUNDS.find(q => q.id === gid); let s = 0, n = 0;
  for (let a = 0; a < 6.28; a += .7) for (const k of [.25, .55, .85]) { const x = g.x + Math.cos(a) * g.r * k, z = g.z + Math.sin(a) * g.r * k; if (depth(x, z) > 3) { s += habitat(x, z, S.day) * S.stock[cellOf(x, z)]; n++; } }
  return n ? s / n : 0;
}
const bestGround = S => GROUNDS.map(g => [groundQuality(S, g.id) / (1 + S.crew.filter(c => c.ground === g.id).length), g.id]).sort((a, b) => b[0] - a[0])[0][1];
function drain(S, gid, amt) { const g = GROUNDS.find(q => q.id === gid); for (let z = g.z - g.r; z < g.z + g.r; z += CELL) for (let x = g.x - g.r; x < g.x + g.r; x += CELL) { const c = cellOf(x, z); S.stock[c] = clamp(S.stock[c] - amt, .08, 1); } }
function stash(S, b) { let left = TANK_CAP[S.build.tanks] - lbs(S.tank), over = 0; for (const g of ['select', 'quarter', 'chix']) { const n = Math.min(b[g], left); S.tank[g] += n; left -= n; over += b[g] - n; } return over; }
const split = lb => ({ chix: lb * .4, quarter: lb * .38, select: lb * .22 });

// ---------- Night: the wharf, the crew and Rick all take their turn ----------
function endDay(S, opt) {
  opt = opt || {};
  const wx = weatherOn(S.seed, S.day), N = [], day = S.day; // N: [label, amount or null, text]
  const say = (label, money, text) => N.push({ label, money, text: text || '' });
  if (opt.towed) { const f = Math.min(Math.max(0, S.cash), 180); spend(S, f); say('Towed in after dark', -f); }
  if (S.gear.sternman) { spend(S, GEAR.sternman.wage); say('Sternman’s wages', -GEAR.sternman.wage); }
  for (const c of S.crew) {
    const d = CAPTAINS.find(q => q.id === c.id);
    if (wx === 'gale' && c.id !== 'jim') { c.last = 0; say(d.name, null, 'Stayed in port. Too rough.'); continue; }
    const ctl = control(S, c.ground); let lb = 150 * c.skill * groundQuality(S, c.ground) / .5 * (.8 + .4 * draw(S)) * (ctl.yours ? 1.2 : .7 + .4 * ctl.share) * (1 + .15 * S.build.bait);
    if (c.id === 'lucy' && draw(S) < .22) lb *= 2; if (c.id === 'ben') c.skill = Math.min(1.25, c.skill + .025);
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
    let left = SHACK_LB[S.build.shack] * (wx === 'gale' ? .3 : wx === 'rain' ? .7 : 1) * (seasonOf(S.day) === 'Summer' ? 1 : seasonOf(S.day) === 'Winter' ? .35 : .7), m = 0, t = 0;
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
  let dead = 0; for (const g of GK) { const n = S.tank[g] * TANK_LOSS[S.build.tanks], h = S.hold[g] * .12; S.tank[g] -= n; S.hold[g] -= h; dead += n + h; }
  if (dead > .5) say('Lost overnight', null, `${dead.toFixed(dead < 10 ? 1 : 0)} lb didn’t keep`);
  if (S.debt) { const i = Math.ceil(S.debt * .012); S.debt += i; say('Loan interest', -i, `You owe ${money(S.debt)}`); }
  // Rick
  const R = S.rick;
  if (!R.out) {
    R.cash += Math.round(280 + R.traps.length * 18 * (.7 + .6 * draw(S)) + R.cash * .012);
    const mine = GROUNDS.map(g => ({ g, c: control(S, g.id) })).filter(q => q.c.you > 2).sort((a, b) => b.c.you - a.c.you);
    const target = mine.length && draw(S) < .3 + R.anger * .08 ? mine[Math.floor(draw(S) * Math.min(3, mine.length))].g : GROUNDS[Math.floor(draw(S) * GROUNDS.length)];
    const add = R.traps.length < 60 ? 1 + Math.floor(draw(S) * 3) + (R.anger > 3 ? 1 : 0) : 0; rickSet(S, target.id, add, rng(hash(S.seed, 'rick', S.day)));
    if (add && mine.some(m => m.g === target)) say('Slick Rick', null, `Set ${add} more trap${add > 1 ? 's' : ''} in ${target.name}. Your water.`);
    const near = S.traps.filter(t => R.traps.some(q => Math.hypot(q.x - t.x, q.z - t.z) < 45));
    if (S.day > 5 && near.length && draw(S) < Math.min(.6, .05 + R.anger * .11)) { const n = Math.min(near.length, 1 + (R.anger > 4 ? 1 : 0)); for (let i = 0; i < n; i++) { const v = near.splice(Math.floor(draw(S) * near.length), 1)[0]; S.traps = S.traps.filter(t => t !== v); } R.anger = Math.max(0, R.anger - 2); say('Trap war', null, `${n} of your traps ${n > 1 ? 'were' : 'was'} cut loose. Rick says he saw nothing.`); }
    R.anger = Math.max(0, R.anger - .25);
  }
  if (wx === 'gale') { const deep = S.traps.filter(t => depth(t.x, t.z) < 9), n = Math.floor(deep.length * .2 * draw(S) + .5); for (let i = 0; i < n; i++) { const v = deep.splice(Math.floor(draw(S) * deep.length), 1)[0]; S.traps = S.traps.filter(t => t !== v); } if (n) say('Storm damage', null, `The gale smashed ${n} trap${n > 1 ? 's' : ''} in shallow water`); }
  const T = S.today, net = T.earned - T.spent; S.best.day = Math.max(S.best.day, net);
  const report = { day, net, earned: T.earned, spent: T.spent, catch: T.catch, hauls: T.hauls, lines: N, worth: worth(S), rick: R.cash, weather: wx };
  S.history.push([day, Math.round(worth(S)), R.out ? 0 : R.cash]);
  const regen = .055 * (S.build.hatchery ? 2 : 1); for (let i = 0; i < S.stock.length; i++) S.stock[i] = Math.min(1, S.stock[i] + regen * (1.1 - S.stock[i]));
  for (const id in S.sold) for (const g of GK) S.sold[id][g] *= .5;
  const late = S.orders.filter(o => o.due <= S.day); S.day++; S.hour = DAWN; S.rush = null; S.orders = makeOrders(S);
  if (late.length) report.lines.push({ label: 'Orders lapsed', money: null, text: late.map(o => o.who).join(', ') });
  S.heat = Math.max(0, S.heat - 1); S.today = { catch: 0, hauls: 0, earned: 0, spent: 0, notes: [] };
  report.event = pickEvent(S); report.seasonOver = day === SEASON; report.next = weatherOn(S.seed, S.day);
  return report;
}
function worth(S) { // what you'd walk away with if you sold up
  let v = S.cash - S.debt; for (const g of GK) v += (S.hold[g] + S.tank[g]) * GRADES[g].price * .85;
  for (let i = 1; i <= S.hull; i++) v += HULLS[i].cost * .7; for (const k in S.build) for (let i = 0; i < S.build[k]; i++) v += BUILD[k].cost[i] * .7;
  return v + trapsOwned(S) * 30;
}
const starsFor = w => STARS.filter(s => w >= s[0]).length;
const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');

// ---------- Things that happen ----------
const EVENTS = [
  { id: 'pete', who: 'Old Pete', when: S => S.day >= 3, text: 'My engine’s seized, and I’ve got traps soaking. Could you spare $400? I don’t forget a favor.', a: [
    ['Lend him $400', S => S.cash >= 400, S => { spend(S, 400); S.rep += 6; S.seen.peteOwes = S.day + 6; return 'He shakes your hand for a long time.'; }], ['I can’t right now', null, S => { S.rep = Math.max(0, S.rep - 1); return '“Ayuh. Figured I’d ask.”'; }]] },
  { id: 'petepays', who: 'Old Pete', when: S => S.seen.peteOwes && S.day >= S.seen.peteOwes, text: 'Engine’s running sweet. Here’s your money, and eight good traps I’m too old to haul.', a: [['Thank him', null, S => { S.cash += 400; S.aboard += 8; S.rep += 2; return 'You got $400 back, and 8 traps.'; }]] },
  { id: 'tv', who: 'Portland TV crew', when: S => S.day >= 8 && S.rep > 18, text: 'We want to film a day on a real lobster boat. It’ll cost you a morning’s work.', a: [
    ['Take them out', null, S => { S.hour = 9; S.rep += 9; return 'You start at 9 today, and the whole coast knows your name.'; }], ['Too busy', null, () => 'They film Rick instead. He waves too much.']] },
  { id: 'scientist', who: 'Dr. Amara Quinn, marine lab', when: S => S.day >= 6 && S.stats.notched >= 3, text: 'You’ve been notching egg-bearing females. We tag those. The state pays people who help.', a: [['Glad to help', null, S => { earn(S, 60 * S.stats.notched); S.rep += 4; return `A check for ${money(60 * S.stats.notched)}, at $60 a notch.`; }]] },
  { id: 'poach', who: 'Slick Rick', when: S => S.day >= 7 && S.crew.length > 0 && !S.rick.out, text: 'That captain of yours works hard. Be a shame if somebody offered them more.', a: [
    ['Pay a $600 loyalty bonus', S => S.cash >= 600, S => { spend(S, 600); S.crew[0].skill += .1; return 'Your captain stays, and fishes harder for it.'; }],
    ['Call his bluff', null, S => { if (draw(S) < .4) { const c = S.crew.shift(); return `He wasn’t bluffing. ${CAPTAINS.find(q => q.id === c.id).name} is gone.`; } S.rep += 3; return 'He was bluffing. Word gets around.'; }]] },
  { id: 'truce', who: 'Slick Rick', when: S => S.day >= 9 && S.rick.anger > 3 && !S.rick.out, text: 'This is costing us both. Leave my gear alone and I’ll pull out of Merchant Row.', a: [
    ['Shake on it', null, S => { S.rick.anger = 0; const g = GROUNDS[0]; S.rick.traps = S.rick.traps.filter(t => Math.hypot(t.x - g.x, t.z - g.z) > g.r); return 'By noon his buoys are gone from Merchant Row.'; }], ['Not a chance', null, S => { S.rick.anger += 2; return '“Then keep an eye on your buoys.”'; }]] },
  { id: 'tourists', who: 'A family from Ohio', when: S => S.day >= 4, text: 'We’d pay to ride along and haul a trap! Is that a thing you do?', a: [['Climb aboard', null, S => { S.hour = 7; earn(S, 350); return '$350, and a very seasick eight-year-old. You start at 7.'; }], ['Not today', null, () => 'They photograph your boat instead.']] },
  { id: 'glut', who: 'Harbor radio', when: S => S.day >= 5, text: 'Canadian landings are down hard this week. Dealers are hunting for Selects.', a: [['Good to know', null, S => { S.orders.push({ id: S.nextId++, who: 'A Boston buyer', port: 'rockland', grade: 'select', lb: 40, due: S.day + 4, pay: 940 }); return 'A Boston buyer in Rockland will pay $940 for 40 lb of Selects.'; }]] },
  { id: 'bluebug', who: 'State aquarium', when: S => S.seen.blue, text: 'We heard you hauled a blue lobster. One in two million! We’d love to give it a home.', a: [['Donate it', null, S => { S.rep += 12; return 'It has a tank, a plaque, and your boat’s name on it.'; }], ['Sell it to them for $1,200', null, S => { earn(S, 1200); return '$1,200. It gets a plaque without your name.'; }]] },
  { id: 'fog', who: 'Coast Guard radio', when: S => S.day >= 6 && weatherOn(S.seed, S.day) === 'fog', text: 'A kayaker is missing off Isle au Haut. Can any vessel in the area help search?', a: [['Join the search', null, S => { S.hour = 8.5; S.rep += 10; return 'You find her by nine, cold and very grateful.'; }], ['Leave it to them', null, S => { S.rep = Math.max(0, S.rep - 2); return 'Someone else finds her.'; }]] },
  { id: 'winch', who: 'Your deck', when: S => S.day >= 10 && S.gear.hauler, text: 'The hauler is leaking hydraulic fluid all over the deck.', a: [['Fix it properly ($350)', S => S.cash >= 350, S => { spend(S, 350); return 'Good as new.'; }], ['Tape it up', null, S => { if (draw(S) < .5) { S.gear.hauler = false; return 'The tape held until breakfast. You need a new hauler.'; } return 'The tape holds. Don’t tell anyone.'; }]] },
];
function pickEvent(S) {
  const r = rng(hash(S.seed, 'ev', S.day)); if (S.day < 3) return null;
  const pool = EVENTS.filter(e => !S.seen[e.id] && e.when(S)); if (!pool.length || r() > .55) return null;
  const e = pool[Math.floor(r() * pool.length)]; S.seen[e.id] = S.day; return e.id;
}
function resolveEvent(S, id, i) { const o = EVENTS.find(e => e.id === id).a[i]; if (o[1] && !o[1](S)) return null; const t = o[2](S); S.rep = clamp(S.rep, 0, 100); return t; }

// ---------- Finding a way through the islands ----------
const PS = 10, PX = W.w / PS, PZ = W.d / PS; let NAV = null;
function nav() {
  if (NAV) return NAV; NAV = new Float32Array(PX * PZ);
  for (let j = 0; j < PZ; j++) for (let i = 0; i < PX; i++) { let m = 99; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) m = Math.min(m, depth(W.x0 + (i + .5 + a * .9) * PS, W.z0 + (j + .5 + b * .9) * PS)); for (const b of MOORED) if (Math.hypot(W.x0 + (i + .5) * PS - b.x, W.z0 + (j + .5) * PS - b.z) < 9.5) m = 0; NAV[j * PX + i] = m < 1.6 ? 0 : m < 4 ? 3 : 1; }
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
function path(x0, z0, x1, z1) {
  const N = openSea(), id = (x, z) => clamp(Math.floor((z - W.z0) / PS), 0, PZ - 1) * PX + clamp(Math.floor((x - W.x0) / PS), 0, PX - 1);
  const near = k => { if (N[k]) return k; const a = k % PX, b = (k / PX) | 0; for (let r = 1; r < 14; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const x = a + i, z = b + j; if (x >= 0 && z >= 0 && x < PX && z < PZ && N[z * PX + x]) return z * PX + x; } return k; };
  const s = near(id(x0, z0)), e = near(id(x1, z1)), ex = e % PX, ez = (e / PX) | 0;
  const G = new Float32Array(PX * PZ).fill(1e9), from = new Int32Array(PX * PZ).fill(-1), heap = [[0, s]]; G[s] = 0;
  const push = v => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= v[0]) break; heap[i] = heap[p]; i = p; } heap[i] = v; };
  const pop = () => { const t = heap[0], v = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= v[0]) break; heap[i] = heap[c]; i = c; } heap[i] = v; } return t; };
  while (heap.length) {
    const [, k] = pop(); if (k === e) break; const a = k % PX, b = (k / PX) | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const x = a + i, z = b + j; if (x < 0 || z < 0 || x >= PX || z >= PZ) continue; const q = z * PX + x; if (!N[q] || (i && j && (!N[b * PX + x] || !N[z * PX + a]))) continue; const g = G[k] + Math.hypot(i, j) * N[q]; if (g < G[q]) { G[q] = g; from[q] = k; push([g + Math.hypot(x - ex, z - ez), q]); } }
  }
  if (from[e] < 0 && e !== s) return null;
  const pts = []; for (let k = e; k >= 0; k = from[k]) pts.push({ x: W.x0 + (k % PX + .5) * PS, z: W.z0 + (((k / PX) | 0) + .5) * PS }); pts.reverse();
  const clear = (p, q) => { const n = Math.ceil(dist(p, q) / 5); for (let i = 0; i <= n; i++) if (N[id(lerp(p.x, q.x, i / n), lerp(p.z, q.z, i / n))] !== 1) return false; return true; };
  const out = [pts[0]]; let i = 0; while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 40); while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j; }
  if (depth(x1, z1) > 1.5) out[out.length - 1] = { x: x1, z: z1 };
  if (s !== id(x0, z0) && out.length) out.unshift({ x: x0, z: z0 }); // off the grid: head for open water first
  return out;
}

// Seasons saved before the harbor was redrawn may have gear on what is now land
function settle(S) {
  const wet = p => { for (let r = 0; r < 160; r += 4) for (let a = 0; a < 6.28; a += .5) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (depth(x, z) > 4 && !mooredHit(x, z, 9)) { p.x = x; p.z = z; return; } } };
  for (const p of [S.boat, ...S.traps, ...S.rick.traps]) if (depth(p.x, p.z) < 2.5 || mooredHit(p.x, p.z, 5)) wet(p);
  return ashore(S);
}
const Sim = { rushOffer, rushStart, rushTick, rushBump, rushWin, rushLose, rng, hash, clamp, lerp, smooth, dist, fbm, vnoise, W, NX, NZ, H, height, depth, HARBOR, HX, HZ, NAMED, MOORED, islandNear, mooredHit, PORTS, GROUNDS, groundAt, GRADES, GK, MIN_CARAPACE, MAX_CARAPACE, SEASON, DAWN, DUSK, STARS, HULLS, GEAR, BUILD, TANK_CAP, TRAP_COST, TRAP_MAX, CAPTAINS, WEATHER, seasonOf, weatherOn, bestDepth, habitat, bottomType, cellOf, lbs, newGame, control, trapsOwned, canSet, setTrap, soak, expected, haulTrap, takeAboard, cull, byTheBook, legal, gradeOf, weigh, warnRick, cutRick, RICK_PRICE, buyOutRick, price, quote, sell, fillOrder, move, inspect, buy, groundQuality, bestGround, endDay, worth, starsFor, money, EVENTS, resolveEvent, path, settle, DAILY, KEEPS, STYLE, LOST, perk, ashore, treat, keep, owns, wear, prize, claim, findBuoy };
if (typeof module !== 'undefined') module.exports = Sim; else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
