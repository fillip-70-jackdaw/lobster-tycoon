// What plays behind the title: the harbor, a trap coming up, a race with Rick, a lighthouse after dark.
// It runs on a season of its own, so nothing here touches the player's save.
(function () {
'use strict';
const G = window.Sim, W = window.World, still = matchMedia('(prefers-reduced-motion:reduce)');
const FADE = .55, CATCH = [{ c: 3.6, female: false, what: 'keep' }, { c: 2.9, female: true, what: 'toss' }, { c: 3.9, female: false, what: 'keep' }].map(l => ({ eggs: false, notched: false, color: '', ...l }));
let D = null, at = 0, t = 0, k = 0, done = 0, burst = false, card = null, spot = null;
const place = (x, z, a) => Object.assign(D.boat, { x, z, a });
const SHOTS = [
  { len: 9, hour: 19.05, set() { innerWidth < innerHeight ? place(-8, -94, 1.7) : place(-3, -71, 2.4); }, run: () => ({ mode: 'title' }) },
  { len: 10.4, hour: 9.2, set() { place(spot.x, spot.z, spot.a); done = 0; burst = false; }, run() {
    const tr = spot.trap, top = .75, u = t / 3.3; if (u < top) return { mode: 'haul', haul: { t: u, top, id: tr.id, n: 0 } };
    if (!burst) { burst = true; W.burst(1.4); } const sw = (t - 3.3 * top) / .6; if (sw < 1) return { mode: 'haul', haul: { t: top, top, swing: sw, id: tr.id, n: 3, list: CATCH } };
    const n = Math.min(CATCH.length, Math.floor((t - 3.3 * top - .6) / 1.9)); while (done < n) { const l = CATCH[done++]; W.fling(l, l.what === 'keep'); } const left = CATCH.slice(done); left.trap = tr; card = left[0] || null; return { mode: 'haul', cull: left };
  } },
  { len: 8, hour: 10.5, set() { place(60, 52, 0); }, run(dt) {
    const b = D.boat, v = 15; b.z += v * dt; b.x = 60 + Math.sin(t * .5) * 1.5; const rz = b.z - 7 + t * .75;
    return { mode: 'reel', speed: v, shot: [b.x + 13, 4.6, b.z + 20 - t * .8, b.x - 4, 2.2, b.z - 6], race: { x: 49, z: rz, a: 0, v } };
  } },
  { len: 9, hour: 20.45, set() { place(-92, 196, 1.75); }, run(dt) {
    const b = D.boat, v = 6; b.x += Math.sin(b.a) * v * dt; b.z += Math.cos(b.a) * v * dt; return { mode: 'reel', speed: v, shot: [-60 + t * .5, 5.5, 232, -56, 8, 174] };
  } },
];
function start(S) {
  D = G.newGame({ seed: 7 }); if (S) { D.hull = S.hull; D.style = S.style; D.build = S.build; D.day = Math.min(S.day, 9); }
  const h = G.PORTS.stonington.dock; spot = null; // alongside a trap, bow on, with room to swing
  for (const tr of D.traps) for (let i = 0; i < 16 && !spot; i++) { const a = i * .393, x = tr.x + Math.sin(a) * 6, z = tr.z + Math.cos(a) * 6; if (G.dist(h, tr) > 45 && [0, 5, -5].every(q => G.depth(x + Math.sin(a) * q, z + Math.cos(a) * q) > 4)) spot = { x, z, a: a + Math.PI, trap: tr }; }
  k = 0; cut(false);
}
function cut(snap) { t = 0; card = null; SHOTS[k].set(); at = SHOTS[k].len; if (snap) W.snap(); }
// moving: false holds on the harbor, for when another panel is up
function step(dt, moving) {
  moving = moving && !still.matches; if (!moving && k) { k = 0; cut(true); } t += dt;
  if (moving && t >= at) { k = (k + 1) % SHOTS.length; if (k === 1 && !spot) k = 2; cut(true); }
  D.hour = SHOTS[k].hour; const v = SHOTS[k].run(dt); v.shade = moving ? Math.max(0, 1 - (at - t) / FADE, k || step.round ? 1 - t / FADE : 0) : 0; if (k) step.round = 1; v.card = card; return v;
}
window.Reel = { start, step, get S() { return D; }, go(n) { k = n; cut(true); } };
})();
