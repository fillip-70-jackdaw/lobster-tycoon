/* Lobster Tycoon 2 — input, screens and the main loop. */
(function () {
'use strict';
const G = window.Sim, W = window.World, Snd = window.Sound, $ = id => document.getElementById(id), money = G.money, { clamp, lerp } = G;
const SAVE = 'lt2.save', BEST = s => ({ 7: 'lt2.best7', 10: 'lt2.best10' })[G.len(s)] || 'lt2.best', esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
// Anonymous counts of how far players get: no names, no ids of ours. Each step counts once per browser.
const sent = store.get('lt2.sent') || {}; function track(name, data, once) { if (once) { if (sent[name]) return; sent[name] = 1; store.set('lt2.sent', sent); } try { if (window.gtag) window.gtag('event', name, data || {}); } catch (e) { /* blocked */ } }
let S, mode = 'title', port = null, tab = 'market', speed = 0, turn = 0, auto = null, haul = null, queue = [], target = null, act = null, sub = null, heat = true, last = 0, sinceSave = 0, touch = { on: false, x: 0, y: 0 }, bumpT = 0, course = null, rivalMenu = null, shownCash = 0, ashore = false;
const key = {}, HOUR = 14; // real seconds per game hour

// ---------- Starting and saving ----------
const Reel = window.Reel; const q = new URLSearchParams(location.search), rival = q.get('seed') && /^\d+$/.test(q.get('seed')) ? { seed: +q.get('seed'), beat: Math.max(0, +q.get('beat') || 0), days: +q.get('days') || 30 } : null; // links from before the short season meant 30 days
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function save() { if (mode !== 'title' && S && S.tut === undefined) { S.port = mode === 'dock' || ashore ? port : null; store.set(SAVE, S); } }
function title() {
  ashore = false; Shore.hush();  mode = 'title'; show('title'); const s = store.get(SAVE), has = s && s.v === 2, b = [['7 days', store.get('lt2.best7')], ['10 days', store.get('lt2.best10')], ['30 days', store.get('lt2.best')]].filter(q => q[1]).map(q => `${money(q[1])} in ${q[0]}`).join(', ');
  S = has ? G.settle(s) : G.newGame({ seed: 7 }); W.setHeat(S); Reel.start(has ? S : null); $('title').scrollTop = 0; const fresh = isNew();
  $('t-continue').hidden = !has; if (has) { $('tc-t').textContent = `Continue day ${s.day}`; $('tc-s').textContent = `${G.HULLS[S.hull].name}, ${money(S.cash)} in hand`; } $('t-new').className = has ? 'btn' : 'btn primary'; $('t-new').textContent = fresh ? 'Start fishing' : 'New season'; $('t-daily').hidden = !b; $('hero').className = has ? 'back' : ''; const got = found(); $('t-book').hidden = !got; $('t-bookb').textContent = `Catch book: ${got} of ${BOOK.length} found`;
  $('t-rival').hidden = !rival; if (rival) $('t-rival').textContent = `Take the challenge: beat ${money(rival.beat)}`; $('t-best').textContent = b ? `Your best: ${b}` : '';
}
const isNew = () => !store.get(SAVE) && !store.get('lt2.met') && !store.get('lt2.best') && !store.get('lt2.best10') && !store.get('lt2.best7');
// A first season opens beside a trap that's ready to haul: the fun part first, steering second
function alongside() { const t = nearest(S.traps), h = home(), a0 = Math.atan2(h.x - t.x, h.z - t.z); for (let i = 0; i < 24; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .26, x = t.x + Math.sin(a) * 9, z = t.z + Math.cos(a) * 9; if ([0, 4, -4].every(k => G.depth(x + Math.sin(a) * k, z + Math.cos(a) * k) > 3) && G.dist(h, { x, z }) > 14 && !G.afloat(S).some(q => G.dist(q, { x, z }) < 9)) { Object.assign(S.boat, { x, z, a: Math.atan2(t.x - x, t.z - z) }); return true; } } return false; }
function begin(opt) { ashore = false; Snd.race = false;  const first = !!opt.first; S = G.newGame(opt); S.seen.sets = 0; if (first && alongside()) S.first = 1; W.cam.yaw = 0; store.set('lt2.met', 1); track('season_start', { kind: opt.mode, days: G.len(S), first }); speed = 0; auto = null; W.snap(); port = null; sail(); W.setHeat(S); save(); if (S.first) return banner('Stonington, Maine', 'Seven days to the Fourth of July'); toast('Five of your grandfather’s traps are soaking just south.', 5000); banner('Stonington, Maine', `${G.len(S)} days of summer. $1,500. One leaky skiff.`); }
function resume() { W.snap(); if (S.port && asking()) return bigMorning(); if (S.port) openDock(S.port, true); else sail(); Snd.race = !!S.rush; }
function show(id) { for (const e of document.querySelectorAll('.screen')) e.hidden = e.id !== id; 
  if (id !== '') { $('stick').hidden = true; touch = { on: false, x: 0, y: 0 }; for (const k in key) key[k] = 0; } // let go of the helm
  $('hud').hidden = !(id === '' || id === 'cull'); document.body.dataset.mode = mode; }
// Straight to the street: tie up and step off. Out in the bay, the autopilot takes you in to the nearest town first
function stepOff(id) { openDock(id); if (mode === 'dock') goAshore(); }
function toTown() {
  if (mode === 'dock') return goAshore(); if (mode !== 'sail' || S.rush) return; const b = S.boat, p = Object.values(G.PORTS).sort((a, c) => G.dist(a.dock, b) - G.dist(c.dock, b))[0]; if (G.dist(p.dock, b) < 24) return stepOff(p.id);
  const pts = (G.path(b.x, b.z, p.dock.x, p.dock.z) || []).slice(1); if (!pts.length) return stepOff(p.id); auto = { pts, t: p.dock, tries: 0, back: 0, ashore: p.id }; toast(`Taking you in to ${p.name}. Steer to take over.`, 3500);
}
function explore() { track('explore'); const s = store.get(SAVE); if (s && s.v === 2) { resume(); return toTown(); } begin({ mode: 'free', first: isNew() }); S.hour = 9; openDock('stonington', true); goAshore(); }
function goAshore() { port = port || 'stonington'; ashore = true; Shore.enter(S, port); walk(); save(); const first = !S.seen['ashore_' + port]; S.seen['ashore_' + port] = 1; if (Shore.word && first) { banner(...Shore.word); if (S.seen.ashore) toast('Step into a landmark’s gold ring to stamp your passport.', 5000); } if (!S.seen.ashore) { S.seen.ashore = 1; if (!Shore.word) banner('Ashore', 'Follow the gold rings. Mind the gulls.'); toast(matchMedia('(pointer:coarse)').matches ? 'Drag on the left to walk, on the right to look around.' : 'Walk with WASD or the arrows. Drag to look around.', 6000); } }
function walk() { mode = 'walk'; show(''); $('winch').hidden = true; hud(true); }
function aboard() { ashore = false; Shore.hush(); openDock(port || 'stonington', true); }
function sail() { if (ashore) return walk(); mode = 'sail'; haul = null; show(''); hud(true); }

// ---------- Messages ----------
function toast(t, ms, cls) { const d = document.createElement('div'); d.className = 'toast ' + (cls || ''); d.textContent = t; const box = $('toasts'); box.append(d); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 400); }, ms || 3400); }
let banT; function banner(a, b) { $('ban-a').textContent = a; $('ban-b').textContent = b || ''; const e = $('banner'); e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); clearTimeout(banT); document.body.style.setProperty('--ban', Math.round(e.offsetTop + e.offsetHeight + 12) + 'px'); document.body.classList.add('ban'); banT = setTimeout(() => { e.classList.remove('go'); document.body.classList.remove('ban'); }, 4200); }
function pop(text, cls) { const d = document.createElement('div'); d.className = 'pop ' + (cls || ''); d.textContent = text; const p = W.project(S.boat.x, 5, S.boat.z) || { x: innerWidth / 2, y: innerHeight / 2 }; d.style.left = p.x + 'px'; d.style.top = p.y + 'px'; $('pops').append(d); setTimeout(() => d.remove(), 1500); }

// ---------- Goals: teaches the game, then tracks the stars ----------
const nearest = (l, f) => l.filter(f || (() => true)).sort((a, b) => G.dist(a, S.boat) - G.dist(b, S.boat))[0];
const GOALS = [
  { id: 'haul', t: 'Steer to an orange buoy and haul the trap', done: () => S.stats.hauls >= 1, way: () => nearest(S.traps) },
  { id: 'three', t: 'Haul three more traps', done: () => S.stats.hauls >= 4, n: () => [S.stats.hauls - 1, 3], way: () => nearest(S.traps, t => G.soak(S, t) > .3) },
  { id: 'set', t: 'Set three traps on open water', done: () => (S.seen.sets || 0) >= 3, n: () => [S.seen.sets || 0, 3], can: () => S.aboard > 0, way: goodSpot },
  { id: 'sell', t: 'Sell your catch at a wharf', done: () => S.stats.earned > 0, way: () => G.PORTS.stonington.dock },
  { id: 'night', t: 'Turn in for the night at any wharf', done: () => S.day > 1, way: () => G.PORTS.stonington.dock },
  { id: 'boat', t: 'Save up for a real lobster boat', done: () => S.hull > 0, p: () => S.cash / G.costOf(S, 'hull'), s: () => S.cash >= G.costOf(S, 'hull') ? 'You have enough! Boat & gear, at any wharf' : `${money(S.cash)} of ${money(G.costOf(S, 'hull'))}` },
  { id: 'traps', t: 'Own 20 traps', done: () => G.trapsOwned(S) >= 20, n: () => [G.trapsOwned(S), 20] },
  { id: 'jobs', t: 'Serve a Camden supper, or fill a Rockland contract', can: () => known('jobs'), done: () => (S.stats.suppers || 0) + (S.stats.contracts || 0) > 0 },
  { id: 'captain', t: 'Hire a captain to fish for you', can: () => known('crew'), done: () => S.crew.length > 0 },
  { id: 'wharf', t: 'Build something on your wharf', can: () => known('wharf'), done: () => Object.values(S.build).some(Boolean) },
  { id: 'run', t: 'Haul a trap where the lobsters are running offshore', done: () => !!S.seen.run, way: () => { const u = G.runOn(S, S.day); return u && u.g; } },
  { id: 'order', t: 'Fill a chef’s order', can: () => known('orders'), done: () => S.stats.orders > 0 },
  { id: 'ground', t: 'Hold a fishing ground with 5 or more traps', done: () => G.GROUNDS.some(g => G.control(S, g.id).yours) },
];
// In a first season the game opens up a page at a time. After that everything is there from the start.
const OPENS = { jobs: 3, wharf: 4, crew: 5, orders: 6 }, known = k => !S.first || S.day >= (OPENS[k] || 1);
const NEWS = { 2: 'Your boat can steer herself. Tap the round map.', 3: 'Camden buys suppers, and Rockland signs contracts.', 4: 'You can build on your wharf.', 5: 'Captains will fish for you.', 6: 'Chefs are sending orders.' };
// Good water nearby for the next trap, remembered until it's used
let glow = null; function goodSpot(c, r) {
  if (!S.aboard) return null; const key = c ? c.id + S.day : ''; if (glow && glow.key === key && !G.canSet(S, glow.x, glow.z) && (c || G.dist(glow, S.boat) < 95)) return glow; let best = null; const o = c || S.boat, R = c ? c.r * .75 : 62;
  for (let d = c ? 0 : 18; d < R; d += 9) for (let k = 0; k < 14; k++) { const x = o.x + Math.sin(k * .449) * d, z = o.z + Math.cos(k * .449) * d; if (G.canSet(S, x, z) || G.mooredHit(x, z, 12)) continue; const v = G.expected(S, x, z) - G.dist({ x, z }, S.boat) / 30; if (!best || v > best.v) best = { x, z, v, key }; }
  return glow = best;
}
const portNear = () => nearest(Object.values(G.PORTS).map(p => p.dock));
function planGoal() { // what you said you'd do this morning
  const p = S.plan; if (!p || p.done || p.day !== S.day) return null; const have = G.lbs(S.hold), ripe = () => nearest(S.traps, t => G.soak(S, t) > .45);
  if (p.kind === 'run') {
    const g = G.groundOf(p.ground), there = S.traps.filter(t => G.dist(t, g) < g.r), n = nearest(there, t => G.soak(S, t) > .7), s = `${Math.floor(p.got)} of ${p.lb} lb, ${money(p.pay)}`, q = p.got / p.lb;
    if (p.got >= p.lb) return { t: 'Now get it home to any wharf', s: money(p.pay), p: 1, way: portNear() }; if (n) return { t: `Haul off ${g.name}`, s, p: q, way: n };
    if (there.length + S.aboard < 4 && S.traps.length > there.length) return { t: `Pick up traps for ${g.name}`, s: `${S.aboard} of 4 on deck. Tap “Bring this trap aboard”`, p: S.aboard / 4, way: nearest(S.traps, t => !there.includes(t)) };
    if (S.aboard && there.length < 5) return { t: `Set 5 traps off ${g.name}`, s: `${there.length} of 5`, p: there.length / 5, way: goodSpot(g) || g };
    if (there.length) { const t = there.slice().sort((a, b) => G.soak(S, b) - G.soak(S, a))[0]; return { t: `They’re filling off ${g.name}`, s: `Back by ${G.oclock(Math.ceil((t.hour + 2.5) * 2) / 2)}. Haul others meanwhile`, p: q, way: nearest(S.traps, t => G.soak(S, t) > .45 && !there.includes(t)) }; }
    return { t: `Buy traps for ${g.name}`, s, p: q, way: portNear() };
  }
  if (S.hour >= p.by) return null; if (p.kind === 'supper') { const n = S.hold.select; return n + .01 >= p.lb ? { t: `Supper in Camden by ${G.oclock(p.by)}`, s: money(p.plus + p.pay), p: 1, way: G.PORTS.camden.dock } : { t: 'Haul Selects for a Camden supper', s: `${Math.floor(n)} of ${p.lb} lb, ${money(p.plus + p.pay)}`, p: n / p.lb, way: ripe() }; }
  const n = have + p.got; return n >= p.lb ? { t: `Sell in Stonington by ${G.oclock(p.by)}`, s: `${money(p.pay)} extra`, p: 1, way: G.PORTS.stonington.dock } : { t: 'Haul for the Stonington co-op', s: `${Math.floor(n)} of ${p.lb} lb`, p: n / p.lb, way: ripe() };
}
function goal() {
  if (S.tut !== undefined) { const l = LESSONS[S.tut]; return { t: '', way: l && l.way && l.way() }; }
  if (S.work && S.work.on) return { t: `Run the freight to ${G.PORTS[S.work.port].name}`, s: `${money(S.work.pay)} by ${G.oclock(S.work.by)}`, way: G.PORTS[S.work.port].dock };
  if (S.derby) { const you = Math.round(S.today.catch), him = G.derbyRick(S); return { t: you > him ? 'You’re out-fishing Rick!' : 'Out-fish Rick by tonight', s: `You ${you} lb, Rick ${him} lb`, p: clamp(you / S.derby.goal, 0, 1) }; }
  const plan = planGoal(); if (plan) return plan;
  if (G.lbs(S.hold) > G.HULLS[S.hull].hold * .88) { const h = G.HULLS[S.hull + 1]; return { t: 'Your hold is full. Go and sell', s: h ? `A ${h.name.split(' ').slice(0, 2).join(' ')} carries ${h.hold} lb: ${money(G.costOf(S, 'hull'))}` : '', way: portNear() }; }
  const g = nextGoal(); if (g) { const n = g.n && g.n(); return { t: g.t, p: n ? clamp(n[0] / n[1], 0, 1) : g.p ? clamp(g.p(), 0, 1) : null, s: n ? `${Math.min(n[0], n[1])} of ${n[1]}` : g.s ? g.s() : '', way: g.way && g.way() }; }
  const w = G.worth(S), i = G.starsFor(S, w), s = G.stars(S)[i]; return s ? { t: `${'★'.repeat(i + 1)} ${s[1]}: be worth ${money(s[0])}`, p: clamp(w / s[0], 0, 1), s: `${money(w)} now` } : { t: '★★★★★ Lobster legend', s: money(w), p: 1 };
}
// The first thing on the list you haven't done and could do now. Two days on the same one and it makes way for the next.
function nextGoal() {
  const old = !S.got; S.got = S.got || {}; for (const g of GOALS) if (!S.got[g.id] && g.done()) { S.got[g.id] = 1; if (!old && mode !== 'title') { S.rep = Math.min(100, S.rep + 1); Snd.play('good'); } }
  const open = GOALS.filter(g => !S.got[g.id] && (!g.can || g.can())); if (!open.length) return null; S.put = S.put || {}; let g = open.find(q => !S.put[q.id]); if (!g) { S.put = {}; g = open[0]; }
  if (S.on !== g.id) { S.on = g.id; S.onDay = S.day; } else if (S.day - S.onDay >= 2 && open.length > 1) { S.put[g.id] = 1; return nextGoal(); } return g;
}

// ---------- Tutorial: a practice day that is never saved ----------
const touchy = matchMedia('(pointer:coarse)').matches, home = () => G.PORTS.stonington.dock, FIRST = [{ c: 3.7, female: false }, { c: 2.9, female: true }, { c: 3.8, female: true, eggs: true }]; let mark = null; // FIRST: one to keep, one to release, one to notch
const LESSONS = [
  { t: 'Take the helm', s: () => touchy ? 'Put your left thumb on the water and push up to go. Slide it left or right to turn.' : 'Hold W or the up arrow to go. A and D turn the boat.', ok: () => G.dist(S.boat, mark) > 16 },
  { t: 'Look around', s: () => touchy ? 'Drag on the right side of the screen.' : 'Drag with the mouse. Scroll to zoom.', ok: () => Math.abs(W.cam.yaw - mark.yaw) > .35 },
  { t: 'Find your trap', s: () => 'Steer to the tall light. An orange buoy floats over each of your traps, and they’re orange dots on the round map.', way: () => nearest(S.traps), ok: () => mode === 'sail' && act && act.id === 'haul' },
  { t: 'Haul it', s: () => mode === 'haul' ? 'Tap the bar when the needle reaches the green. A clean haul brings up more lobsters.' : touchy ? 'Tap “Haul the trap.”' : 'Press E, or click “Haul the trap.”', way: () => nearest(S.traps), ok: () => S.stats.hauls > 0 && mode !== 'haul' },
  { t: 'Gauge the catch', s: () => 'Marker in the green: keep it. Too short or too big: release it. Carrying eggs: notch her tail. Keeping a bad one can get you fined.', ok: () => mode === 'sail' },
  { t: 'Set a trap', s: () => 'Lobsters gather where the water glows orange and pink. Steer to the light and tap “Set a trap here.” Traps fill overnight.', way: () => ({ x: 18, z: -24 }), ok: () => S.seen.sets > 0 },
  { t: 'Let the boat steer', s: () => mode === 'chart' ? 'Tap Stonington, then “Set course.”' : `Open the chart: tap the round map${touchy ? '' : ' or press M'}.`, way: home, ok: () => auto || mode === 'dock' },
  { t: 'Tie up', s: () => 'You’re headed home. When the button appears, tap “Tie up at Stonington.”', way: home, ok: () => mode === 'dock' },
  { t: 'Sell your catch', s: () => 'Tap an orange “Sell” button. Each harbor pays a different price, and it drops as you sell.', go: () => { if (mode !== 'dock') openDock('stonington', true); }, ok: () => S.stats.earned > 0 || G.lbs(S.hold) < .1 },
  { t: 'Buy a trap', s: () => 'Open “Boat & gear” and tap +1. More traps, more lobsters. Bigger boats are here too.', go: () => { if (mode !== 'dock') openDock('stonington', true); }, ok: () => G.trapsOwned(S) > mark.traps },
  { t: 'Go ashore', s: () => 'Tap “Go ashore and look around town.”', go: () => { if (mode !== 'dock' && !ashore) openDock('stonington', true); }, ok: () => ashore },
  { t: 'Visit the trading post', s: () => `${touchy ? 'Left thumb walks, right thumb looks.' : 'Walk with WASD, drag to look.'} Follow the light and step into the gold ring by the door.`, go: () => { if (!ashore) goAshore(); }, way: () => W.shore.places.find(p => p.id === 'shop'), ok: () => mode === 'place' },
  { t: 'Look over the shelves', s: () => 'Bait, hats and buoy colors. Go back outside when you’re done.', ok: () => mode !== 'place' },
];
function learn() {
  if (mode === 'menu') { mode = ashore ? 'walk' : 'sail'; save(); } ashore = false; Shore.hush(); Snd.race = false; auto = null; speed = 0; offer = null; port = null;
  S = G.newGame({ seed: 5 }); S.tut = -1; S.seen = { sets: 0, ashore: 1 }; S.hour = 8; W.cam.yaw = 0; W.snap(); sail(); W.setHeat(S); lesson();
}
function lesson() { S.tut++; const l = LESSONS[S.tut]; if (!l) return taught(); if (l.go) l.go(); mark = { x: S.boat.x, z: S.boat.z, yaw: W.cam.yaw, traps: G.trapsOwned(S) }; if (S.tut) Snd.play('good'); }
// The first few minutes of a first season: one short card at a time, and only until it's done
let tipT = 0, tipDay = 0; function tip(dt) { // the boat can steer herself: said on the water, for a few seconds a day, until you've tried it
  if (mode !== 'sail' || S.tut !== undefined || S.day < 2 || S.day > 5 || S.rush || auto || act && act.id === 'haul' || store.get('lt2.auto')) return null; if (tipDay !== S.day) { tipDay = S.day; tipT = 0; } tipT += dt || 0; return tipT < 6 || tipT > 22 ? null : ['Let the boat steer', `Tap the round map${touchy ? '' : ' or press M'}, pick a spot, then “Set course.”`];
}
function firstHint() {
  if (!S.first || mode === 'title' || S.stats.hauls > 4) return null; const h = S.stats.hauls;
  if (mode === 'haul' && !h && haul && haul.swing === undefined && haul.hit === null) return ['Tap in the green', 'Your trap is on its way up. Tap the bar as the needle crosses the green, and more lobsters come with it.'];
  if (mode !== 'sail') return null; if (!h) return act && act.id === 'haul' ? ['Your grandfather’s trap', `It’s been soaking all night. ${touchy ? 'Tap “Haul the trap.”' : 'Press E, or click “Haul the trap.”'}`] : ['Find your trap', 'Steer to the tall light.'];
  if (!S.seen.helm) { if (!firstHint.at) firstHint.at = { x: S.boat.x, z: S.boat.z }; if (G.dist(S.boat, firstHint.at) > 16) { S.seen.helm = 1; Snd.play('good'); track('first_steer', null, true); return null; } return ['Take the helm', `${touchy ? 'Left thumb on the water: push up to go, slide to turn.' : 'W to go, A and D to turn.'} Follow the light to the next trap.`]; }
  return null;
}
function coach(dt) { // runs every frame
  const h1 = S.tut === undefined && firstHint(), f = h1 || tip(dt); if (f) { document.body.dataset.tut = 1; $('coach').hidden = false; $('co-skip').hidden = true; for (const [i, t] of [['co-n', h1 ? 'First day' : 'Did you know?'], ['co-t', f[0]], ['co-s', f[1]]]) if ($(i).textContent !== t) $(i).textContent = t; return; } $('co-skip').hidden = false;
  const on = mode !== 'title' && S.tut !== undefined && LESSONS[S.tut], show = !!on && mode !== 'menu'; $('coach').hidden = !show; document.body.dataset.tut = on ? 1 : 0; if (!show) return; if (on.ok()) return lesson();
  const put = (i, t) => { if ($(i).textContent !== t) $(i).textContent = t; }; put('co-n', `Step ${S.tut + 1} of ${LESSONS.length}`); put('co-t', on.t); put('co-s', on.s());
}
function taught() {
  track('tutorial_done', null, true);
  ashore = false; Shore.hush(); auto = null; port = 'stonington'; mode = 'event'; $('coach').hidden = true; document.body.dataset.tut = 0; show('taught'); Snd.play('big'); const s = store.get(SAVE), has = s && s.v === 2; $('ta-go').hidden = !has; if (has) $('ta-go').textContent = `Continue day ${s.day}`; $('ta-new').className = has ? 'btn' : 'btn primary';
}

// ---------- What the action button does here ----------
function context() {
  const b = S.boat; target = null; sub = null; const c = here(); if ((S.bilge || 0) > 40 && G.lbs(S.hold) > 4) sub = { id: 'dump', t: `Dump half the catch (${Math.round(G.lbs(S.hold) / 2)} lb)` }; return c;
}
function here() {
  const b = S.boat;
  if (S.rush) return G.dist(G.PORTS[S.rush.port].dock, b) < 26 ? { id: 'dock', t: S.rush.regatta ? 'Cross the line' : 'Deliver the catch', port: S.rush.port } : null;
  const ripe = nearest(S.traps, t => G.soak(S, t) > .3), mine = ripe && G.dist(ripe, b) < 15 ? ripe : nearest(S.traps); // a fresh trap never blocks a ripe one
  for (const p of Object.values(G.PORTS)) if (G.dist(p.dock, b) < 24 && !(ripe && G.dist(ripe, b) < Math.min(15, G.dist(p.dock, b)))) { if (S.tut === undefined) sub = { id: 'ashore', t: 'Go ashore', port: p.id }; return { id: 'dock', t: `Tie up at ${p.name}`, port: p.id }; }
  if (mine && G.dist(mine, b) < 15) { target = mine; const s = G.soak(S, mine); if (!(S.first && S.stats.hauls < 4)) sub = sub || { id: 'take', t: 'Bring this trap aboard' }; if (s > .05) return { id: 'haul', t: s >= 1 ? 'Haul the trap' : 'Haul early', trap: mine, note: s >= 1 ? '' : 'It has barely soaked. Overnight is better.' }; return { id: '', t: S.aboard ? 'Move on to set another' : 'Soaking. Come back tomorrow' }; }
  const r = nearest(S.rick.traps); if (r && G.dist(r, b) < 13) { target = { x: r.x, z: r.z, bad: 1 }; return { id: 'rick', t: 'Deal with Rick’s trap', trap: r }; }
  if (S.aboard) { const why = G.canSet(S, b.x, b.z); return why ? { id: '', t: why } : { id: 'set', t: 'Set a trap here' }; }
  return null;
}
function action() {
  if (mode === 'walk') return Shore.act();
  if (mode === 'haul') return pull(); if (mode !== 'sail' || !act) return;
  if (act.id === 'dock') openDock(act.port);
  else if (act.id === 'haul') { mode = 'haul'; auto = null; { const odd = S.tut === undefined ? G.oddity(S) : null; haul = { odd, trap: act.trap, t: 0, dur: S.tut !== undefined || S.first && !S.stats.hauls ? 4 : odd === 'snag' ? 3 : S.gear.hauler ? 1.25 : 2.5, x: act.trap.x, z: act.trap.z, hit: null, zone: .5 + Math.random() * .22 }; if (odd === 'snag') { pop('Snagged!'); toast('Caught on a ledge. The green moves, but there’s more down there.', 3200); } } $('w-zone').style.left = haul.zone * 100 + '%'; $('winch').hidden = false; Snd.play('winch'); }
  else if (act.id === 'set') { const r = G.setTrap(S, S.boat.x - Math.sin(S.boat.a) * 5, S.boat.z - Math.cos(S.boat.a) * 5); if (!r.ok) return toast(r.why); S.seen.sets = (S.seen.sets || 0) + 1; track('first_set', null, true); Snd.play('splash'); W.puff(r.trap.x, r.trap.z); pop('Trap set'); }
  else if (act.id === 'rick') { rivalMenu = act.trap; mode = 'rick'; auto = null; $('rk-cut').hidden = false; show('rick'); }
}
function second() { if (mode === 'sail' && sub && sub.id === 'ashore') return stepOff(sub.port); if (mode === 'sail' && sub && sub.id === 'dump') { G.dump(S); Snd.play('splash'); W.puff(S.boat.x, S.boat.z); pop('Overboard'); toast('She’s riding higher. Now get her in.', 2600); return hud(true); } if (mode === 'sail' && sub && target) { G.takeAboard(S, target.id); Snd.play('splash'); W.puff(target.x, target.z); pop('Trap aboard'); } }
// The trap comes up unseen, breaks the surface at the green mark, then swings over the rail.
const surface = h => h.zone + .07;
function pull() { if (!haul || haul.hit !== null || haul.swing !== undefined) return; haul.hit = Math.abs(haul.t - surface(haul)) < (G.perk(S, 'chowder') ? .125 : .085); if (haul.hit) { Snd.play('good'); { const n = (S.clean || 0) + 1; pop(n > 1 ? `Clean haul! ${n} in a row, +${Math.round((G.cleanPay(n) - 1) * 100)}%` : 'Clean haul! More lobsters', 'gold'); } land(); } else { Snd.play('tap'); pop((haul.t < surface(haul) ? 'Too soon' : 'Late') + (S.clean > 2 ? `. That ends ${S.clean} in a row` : '')); } }
function land() { const h = haul; if (G.inRun(S, h.trap.x, h.trap.z)) S.seen.run = 1; h.list = G.haulTrap(S, h.trap.id, !!h.hit, h.odd) || []; if ((S.tut !== undefined || S.first) && S.stats.hauls === 1) h.list = FIRST.concat(S.first ? [{ c: 3.6, female: false }, { c: 4.4, female: true }] : []).map(l => ({ eggs: false, notched: false, color: '', ...l })); track('first_haul', null, true); h.swing = 0; $('winch').hidden = true; Snd.play('burst'); W.burst(h.hit ? 1.5 : .9); W.shake(h.hit ? .5 : .25); }
function finishHaul() {
  const h = haul, list = h.list; strange.hit = !!h.hit; Snd.play('thump'); if (list.length) Snd.play('flap'); W.shake(.3); haul = null; const rare = list.find(l => l.color); strange(list);
  if (rare) { const R = G.RARE[rare.color], fresh = log(rare.color); if (S.tut === undefined) S.seen.rare = rare.color; banner(`${rare.color === 'albino' ? 'An' : 'A'} ${rare.color} lobster!`, `${R.odds}.${fresh ? ' It’s in your catch book.' : ''}`); Snd.play('big'); track('rare_lobster', { color: rare.color }); } else if (list.odd === 'giant') { const fresh = log('giant'); banner('A giant!', `Older than your grandfather. Let it go.${fresh ? ' It’s in your catch book.' : ''}`); Snd.play('big'); } else if (list.length > 5) pop(`${list.length} lobsters!`, 'gold');
  if (!list.length) { if (!list.odd) toast('Empty. Just a crab and an old boot.'); return sail(); }
  if (S.gear.sternman) { let k = 0, lb = 0, n = 0, pay = 0, full = false; for (const l of list) { const d = G.byTheBook(l), r = G.cull(S, l, d, h.trap, true); pay += r.pay || 0; if (r.full) full = true; else if (d === 'keep') { k++; lb += r.lb; } else if (d === 'notch') n++; } pop(`${k} keeper${k === 1 ? '' : 's'}  +${lb.toFixed(1)} lb`, k > 3 ? 'gold' : ''); if (n) pop(`${n} notched`); if (pay) toast(`Sorting bonus: ${money(pay)}`, 2200, 'good'); if (full) toast('The hold is full. Time to sell.'); Snd.play(k ? 'good' : 'tap'); S.best.haul = Math.max(S.best.haul, lb); return after(); }
  queue = list; queue.trap = h.trap; queue.n = list.length; mode = 'cull'; show('cull'); nextLobster();
}

// What else came up with the trap
function strange(list) {
  if (list.odd === 'bottle') { banner('A message in a bottle', ''); toast(list.text, 7000, 'good'); Snd.play('cash'); } else if (list.odd === 'ghost') { banner('A lost trap!', ''); toast(list.text, 5000, 'good'); Snd.play('good'); }
  else if (list.odd === 'seal') { toast('A seal got to the bait first.', 4500); Snd.play('bark'); } else if (list.odd === 'octopus') { toast('An octopus! It walks across the deck and lets itself out.', 5500); Snd.play('splash'); }
  else if (list.odd === 'snag') toast(list.length && haul !== undefined && strange.hit ? 'Free, with two fat ones.' : 'It tore free in the end.', 3600);
}

// ---------- The catch book: rare finds, kept from season to season ----------
const BOOK = Object.entries(G.RARE).map(([id, r]) => [id, r.name, r.odds]).concat([['giant', 'Giant', 'Up to 100 years old']]);
const finds = () => store.get('lt2.finds') || {}, found = () => BOOK.filter(b => finds()[b[0]]).length;
function log(id) { if (S.tut !== undefined) return false; const f = finds(), first = !f[id]; f[id] = (f[id] || 0) + 1; store.set('lt2.finds', f); return first; }
let bookFrom = null; function book(from) {
  bookFrom = from; show('book'); const f = finds(); $('bk-p').textContent = `${found()} of ${BOOK.length} found. Every haul is a chance, in any season.`;
  $('bk-list').innerHTML = BOOK.map(([id, n, o]) => `<div class="${f[id] ? '' : 'no'}">${lobster({ c: id === 'giant' ? 5.2 : 3.9, color: id === 'giant' ? '' : id }, true)}<b>${n}</b><span>${o}</span><span>${f[id] ? (f[id] > 1 ? `Found ${f[id]} times` : 'Found once') : 'Not found yet'}</span></div>`).join('');
}

// ---------- The rush run ----------
let offer = null;
function after() { // back to the wheel, unless the radio has something to say
  sail(); offer = S.tut === undefined ? G.rushOffer(S) : null; if (!offer) return; mode = 'offer'; auto = null; show('offer'); Snd.play('radio'); const p = G.PORTS[offer.port].name;
  $('o-who').textContent = offer.who; $('o-text').textContent = `“We’re out of lobster in ${p}! ${money(offer.pay)} for ${offer.lb} lb, straight off the boat.” That’s nearly double the market. Rick heard it too, and only the first boat gets paid. The catch loses value every minute, and faster if you hit a ledge.${offer.stake ? ` Rick’s feeling lucky, too. He’ll put ${money(offer.stake)} of his own on it, against ${money(offer.stake)} of yours.` : ''}`; $('o-go').textContent = offer.stake ? `Race him, with ${money(offer.stake)} on it` : 'Race him for it';
}
function race() { G.rushStart(S, offer); offer = null; sail(); Snd.race = true; Snd.play('horn'); banner('Go!', `First boat to ${G.PORTS[S.rush.port].name}`); }
function raceStep(dt) {
  if (G.rushTick(S, dt) !== 'lost') return; const p = G.PORTS[S.rush.port].name, reg = S.rush.regatta; const lost = G.rushLose(S); Snd.race = false; Snd.play('bad'); banner(`Rick got there first${lost ? `, and took your ${money(lost)}` : ''}`, reg ? 'He’ll be polishing that trophy till Christmas.' : `Your catch is still aboard. Sell it in ${p}, or anywhere else.`); hud(true); save();
}
function raceWon() { const w = G.rushWin(S); Snd.race = false; if (!w) return; Snd.play('big'); Snd.play('cash'); if (w.regatta) return banner('You won the races!', `${money(w.pay)}, a trophy, and Rick has nothing to say`); banner(`You beat Rick! +${money(w.pay + w.stake)}`, `${w.stake ? `${money(w.stake)} of it was his. ` : ''}${w.lb.toFixed(0)} lb delivered, ${Math.round(w.fresh * 100)}% fresh`); }
function raceHud() {
  const u = S.rush; $('race').hidden = !u; document.body.dataset.race = u ? 1 : 0; if (!u) return; const f = v => clamp(1 - v / Math.max(u.total, u.yourLen), 0, 1) * 100 + '%', gap = u.rick.left - u.you;
  for (const e of document.querySelectorAll('#rc-f,#race>.bar')) e.hidden = !!u.regatta; $('rc-t').textContent = `To ${G.PORTS[u.port].name}: ${money(u.pay * u.fresh)}`; $('rc-s').textContent = gap > 12 ? 'You’re ahead. Hold your line.' : gap < -12 ? 'Rick’s ahead. Cut the corners he won’t.' : 'Neck and neck'; $('rc-you').style.left = f(u.you); $('rc-rick').style.left = f(u.rick.left); $('rc-fv').textContent = Math.round(u.fresh * 100) + '%'; $('rc-fb').style.width = u.fresh * 100 + '%';
}

// ---------- The gauge ----------
const COAT = { blue: ['#2f66d8', '#5f93f5', '#1d3f94', '#9cc0ff'], red: ['#d23a22', '#f0694a', '#8f1f12', '#ffb09a'], yellow: ['#e3b32a', '#f8db6d', '#a37912', '#fff0b0'], calico: ['#c9702a', '#e79a45', '#5a2f14', '#f6c98a'], albino: ['#ece7dc', '#ffffff', '#b3aa9b', '#ffd9d2'], '': ['#4f5a35', '#76793f', '#353d25', '#c8692f'] };
function lobster(l, bare) { // bare: no gauge, for the catch book
  const I = 62, x0 = 196, y = 96, c = l.c * I, k = l.c / 3.6, e = x0 + c, [body, hi, lo, tip] = COAT[l.color || ''], R = (n) => +n.toFixed(1);
  const claw = s => { const Y = y + s * 44 * k; return `<path d="M${x0 + 26} ${y + s * 20 * k}Q${x0 - 14} ${Y + s * 8} ${x0 - 34 * k} ${Y}" stroke="${lo}" stroke-width="${R(13 * k)}" fill="none" stroke-linecap="round"/><path d="M${R(x0 - 26 * k)} ${R(Y - s * 14 * k)}C${R(x0 - 70 * k)} ${R(Y - s * 32 * k)} ${R(x0 - 118 * k)} ${R(Y - s * 26 * k)} ${R(x0 - 146 * k)} ${R(Y + s * 2 * k)}C${R(x0 - 120 * k)} ${R(Y - s * 4 * k)} ${R(x0 - 104 * k)} ${R(Y - s * 1 * k)} ${R(x0 - 92 * k)} ${R(Y + s * 5 * k)}C${R(x0 - 112 * k)} ${R(Y + s * 8 * k)} ${R(x0 - 128 * k)} ${R(Y + s * 14 * k)} ${R(x0 - 138 * k)} ${R(Y + s * 22 * k)}C${R(x0 - 104 * k)} ${R(Y + s * 34 * k)} ${R(x0 - 50 * k)} ${R(Y + s * 26 * k)} ${R(x0 - 26 * k)} ${R(Y + s * 12 * k)}Z" fill="${body}" stroke="${lo}" stroke-width="2.5"/><path d="M${R(x0 - 40 * k)} ${R(Y - s * 10 * k)}Q${R(x0 - 84 * k)} ${R(Y - s * 22 * k)} ${R(x0 - 122 * k)} ${R(Y - s * 12 * k)}" stroke="${tip}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>`; };
  let legs = '', tail = '', eggs = ''; for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = x0 + c * (.34 + i * .15); legs += `<path d="M${R(x)} ${R(y + s * 26 * k)}q${R(8 + i * 5)} ${R(s * 26 * k)} ${R(-2 + i * 13)} ${R(s * 44 * k)}" stroke="${lo}" stroke-width="5" fill="none" stroke-linecap="round"/>`; }
  const tw = 27 * k, sg = 23 * k; for (let i = 5; i >= 0; i--) { const x = e - 6 + i * sg, w = tw * (1 - i * .055); tail += `<path d="M${R(x)} ${R(y - w)}Q${R(x + sg * 1.35)} ${R(y - w * .9)} ${R(x + sg * 1.25)} ${y}Q${R(x + sg * 1.35)} ${R(y + w * .9)} ${R(x)} ${R(y + w)}Q${R(x + sg * .3)} ${y} ${R(x)} ${R(y - w)}Z" fill="${i % 2 ? body : hi}" stroke="${lo}" stroke-width="2"/>`; }
  const fx = e + sg * 6, fl = (a, n) => `<g transform="translate(${R(fx - 4)} ${y}) rotate(${a})"><path d="${n ? `M0 -8Q${R(26 * k)} ${R(-15 * k)} ${R(45 * k)} ${R(-10 * k)}L${R(50 * k)} ${R(-5 * k)}L${R(33 * k)} 0L${R(50 * k)} ${R(5 * k)}` : `M0 -8Q${R(26 * k)} ${R(-15 * k)} ${R(46 * k)} ${R(-9 * k)}Q${R(54 * k)} 0`} ${R(46 * k)} ${R(9 * k)}Q${R(26 * k)} ${R(15 * k)} 0 8Z" fill="${body}" stroke="${lo}" stroke-width="2.5"/></g>`;
  if (l.eggs) for (let i = 0; i < 54; i++) { const a = i * 2.4, r = Math.sqrt(i / 54); eggs += `<circle cx="${R(e + sg * 2.6 + Math.cos(a) * r * sg * 2.5)}" cy="${R(y + Math.sin(a) * r * tw * 1.28)}" r="${R(4.2 * k)}" fill="${i % 3 ? '#20352c' : '#35594a'}" stroke="#0e1a15"/>`; }
  const min = x0 + G.MIN_CARAPACE * I, max = x0 + G.MAX_CARAPACE * I;
  let spots = ''; if (l.color === 'calico') for (let i = 0; i < 46; i++) { const u = i * .7549 % 1, v = (i * .5698 + .13) % 1 * 1.7 - .85, X = x0 + 16 + u * (c + sg * 5), w = X < e ? 30 * k : tw * .8; spots += `<circle cx="${R(X)}" cy="${R(y + v * w)}" r="${R((2 + i % 4) * k)}" fill="#3b1f0e" opacity=".8"/>`; }
  return `<svg viewBox="${bare ? `0 -30 ${R(fx + 60)} 252` : l.c > 6 ? `${R(x0 - 156 * k)} -40 ${R(fx + 170 * k - x0 + 80)} 280` : `0 0 720 236`}" role="img" aria-label="Lobster on the gauge"><path d="M${x0 + 8} ${y - 6}Q${x0 - 90} ${y - 74} ${x0 - 176} ${y - 88}M${x0 + 8} ${y + 6}Q${x0 - 90} ${y + 66} ${x0 - 180} ${y + 84}" stroke="${tip}" stroke-width="3" fill="none"/>${legs}${claw(-1)}${claw(1)}${fl(-44)}${fl(44)}${fl(-20, l.notched)}${fl(20)}${fl(0)}${tail}${eggs}
  <path d="M${x0} ${y}L${x0 + 22} ${R(y - 17 * k)}Q${R(x0 + c * .5)} ${R(y - 40 * k)} ${R(e)} ${R(y - 29 * k)}Q${R(e - 12)} ${y} ${R(e)} ${R(y + 29 * k)}Q${R(x0 + c * .5)} ${R(y + 40 * k)} ${x0 + 22} ${R(y + 17 * k)}Z" fill="${body}" stroke="${lo}" stroke-width="3"/><path d="M${R(x0 + c * .28)} ${R(y - 23 * k)}Q${R(x0 + c * .6)} ${R(y - 31 * k)} ${R(x0 + c * .86)} ${R(y - 23 * k)}" stroke="${hi}" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M${R(x0 + c * .56)} ${R(y - 30 * k)}Q${R(x0 + c * .47)} ${y} ${R(x0 + c * .56)} ${R(y + 30 * k)}" stroke="${lo}" stroke-width="3" fill="none"/><circle cx="${x0 + 11}" cy="${R(y - 13 * k)}" r="5" fill="#111"/><circle cx="${x0 + 11}" cy="${R(y + 13 * k)}" r="5" fill="${l.color === 'albino' ? '#c9504a' : '#111'}"/>${spots}${bare ? '' : `
  <g><path d="M${x0 - 16} 190H${max + 40}V224H${x0 - 16}Z" fill="#c99a2e"/><path d="M${x0 - 16} 190H${max + 40}V196H${x0 - 16}Z" fill="#f0cf6e"/><rect x="${min}" y="190" width="${max - min}" height="34" fill="#6fae5a"/><rect x="${min}" y="190" width="${max - min}" height="6" fill="#a4d98a"/><path d="M${x0} 128V214" stroke="#fff6df" stroke-width="3"/><path d="M${min} 150V224M${max} 150V224" stroke="#13262c" stroke-width="3"/><path d="M${R(e)} ${R(y + 30 * k)}V180" stroke="#ff5a1f" stroke-width="4" stroke-dasharray="7 5"/><path d="M${R(e - 9)} 175h18l-9 15z" fill="#ff5a1f"/>
  <g font-family="Nunito Sans,sans-serif" font-weight="900" font-size="15" fill="#13262c"><text x="${x0 + 12}" y="214">Short</text><text x="${(min + max) / 2}" y="214" text-anchor="middle">Legal</text></g></g>`}</svg>`;
}
function nextLobster() {
  if (!queue.length) { S.best.haul = Math.max(S.best.haul, queue.lb || 0); return after(); }
  const l = queue[0], tips = S.stats.kept + S.stats.released + S.stats.notched < 9; $('c-art').innerHTML = lobster(l); $('c-art').className = 'in'; $('c-n').textContent = `Lobster ${queue.n - queue.length + 1} of ${queue.n}`; $('c-streak').textContent = S.streak > 1 ? `${S.streak} in a row. ${money(G.sortPay(S.streak - S.streak % 5 + 5))} at ${S.streak - S.streak % 5 + 5}` : '';
  $('c-tip').textContent = l.giant ? 'Way past the gauge. The law says it goes back, and so would your grandfather.' : !tips ? '' : l.eggs ? 'She’s carrying eggs. Notch her tail and let her go.' : l.notched ? 'See the V cut in her tail? Someone marked her as a breeder. Release her.' : l.c < G.MIN_CARAPACE ? 'The marker falls short of the green. Release it.' : l.c > G.MAX_CARAPACE ? 'Past the green. Too big to keep: big ones are breeders.' : 'The marker is in the green, with no eggs and no notch. Keep it.'; busy = false;
}
let busy = false; function decide(what) {
  if (mode !== 'cull' || busy || !queue.length) return; const l = queue[0], r = G.cull(S, l, what, queue.trap); if (r.full) { toast('The hold is full. Everything else goes back.'); queue.length = 0; return nextLobster(); }
  busy = true; queue.shift(); queue.lb = (queue.lb || 0) + r.lb; $('c-art').className = what === 'keep' ? 'keep' : 'toss'; $('c-msg').textContent = r.bonus || r.text; $('c-msg').className = r.good ? 'good' : 'bad'; W.fling(l, what === 'keep'); Snd.play(r.good ? (what === 'keep' ? 'tap' : 'splash') : 'bad'); if (r.pay) { Snd.play('cash'); if (!S.seen.sorted) { S.seen.sorted = 1; toast('Five sorted right in a row pays a bonus.', 5200, 'good'); } } setTimeout(nextLobster, r.good ? 190 : 520);
}

// ---------- Harbor ----------
function openDock(id, quiet) {
  port = id; mode = 'dock'; auto = null; course = null; speed = 0; S.seen['port_' + id] = 1; const p = G.PORTS[id]; S.boat.x = p.dock.x; S.boat.z = p.dock.z; if (!quiet) { Snd.play('bell'); const f = G.inspect(S); if (f) { banner('Marine Patrol', `${f.n} illegal lobster${f.n > 1 ? 's' : ''} found. Fined ${money(f.fine)}.`); Snd.play('bad'); } }
  if (S.rush && S.rush.port === id) raceWon(); else if (S.rush) { const n = G.rushLose(S); Snd.race = false; toast(`You pulled out. Rick made the delivery${n ? `, and kept your ${money(n)}` : ''}.`); }
  { const w = G.dropFreight(S, id); if (w) { if (w.pay) { Snd.play('cash'); banner(`Freight delivered! ${money(w.pay)}`, 'And word gets around'); } else toast('Too late. They’d found somebody else.', 3500, 'bad'); } }
  planned(); tab = 'market'; show('dock'); dock(); save();
}
function planned() { const p = S.plan, m = G.finishPlan(S); if (m) { Snd.play('big'); banner(p.kind === 'run' ? `Home from the run! ${money(m)}` : `Promise kept. ${money(m)}`, p.kind === 'run' ? 'Nobody else went out there' : ''); track('plan_' + p.kind, null, true); } }
const bar = v => `<i class="bar"><b style="width:${clamp(v, 0, 1) * 100}%"></b></i>`;
function trend(p, g) { const a = G.price(S, p, g, S.day - 1 || 1), b = G.price(S, p, g); return b > a * 1.03 ? '<span class="up">▲</span>' : b < a * .97 ? '<span class="down">▼</span>' : ''; }
const ready = () => S.tut === undefined && S.hull < 2 && S.cash >= G.costOf(S, 'hull'); // enough for the next boat
function dock() {
  if (ready() && S.seen.ready !== S.hull + 1) { S.seen.ready = S.hull + 1; toast(`You can buy the ${G.HULLS[S.hull + 1].name.split(' ').slice(0, 2).join(' ')}! See Boat & gear.`, 6000, 'good'); Snd.play('big'); }
  const p = G.PORTS[port], home = port === 'stonington'; $('d-name').textContent = p.name; $('d-blurb').textContent = p.blurb; $('d-cash').textContent = money(S.cash); $('d-time').textContent = `${G.dateOf(S, S.day) || 'Day ' + S.day}, ${clock()}`;
  const tabs = [['today', 'Today'], ['market', 'Market'], ['gear', 'Boat & gear'], ['wharf', 'Your wharf'], ['crew', 'Captains'], ['orders', 'Orders']].filter(([t]) => known(t) && (home || t !== 'wharf' && t !== 'crew')); if (!tabs.some(t => t[0] === tab)) tab = 'market';
  $('d-tabs').innerHTML = tabs.map(([i, t]) => `<button data-tab="${i}" aria-pressed="${tab === i}">${t}${i === 'gear' && ready() ? '<i class="new">Ready</i>' : S.first && OPENS[i] === S.day ? '<i class="new">New</i>' : ''}</button>`).join('');
  const row = (name, desc, right, cls) => `<div class="row ${cls || ''}"><div><h3>${name}</h3><p>${desc}</p></div><div class="r">${right}</div></div>`, buyb = (k, i, c, t) => `<button class="btn ${S.cash >= c ? 'primary' : ''}" data-buy="${k}:${i}" ${S.cash < c ? 'disabled' : ''}>${t || money(c)}</button>`; let h = '';
  if (tab === 'today') h = outlook(row);
  else if (tab === 'market') {
    const last = port === 'rockland' && !S.contract, work = job(row); h = `${last ? '' : work}<p class="lead">Hold ${G.lbs(S.hold).toFixed(0)} of ${G.HULLS[S.hull].hold} lb${home && G.lbs(S.tank) > .1 ? `, tank ${G.lbs(S.tank).toFixed(0)} of ${G.TANK_CAP[S.build.tanks]} lb` : ''}</p>${G.lbs(S.hold) < .1 ? '' : `<p class="lead fresh ${freshCls(S.fresh)}"><b>${pct(S.fresh)} fresh</b> ${bar(S.fresh)} <span>${S.fresh > .98 ? 'Full price' : `${pct(S.fresh)} of the price`}</span></p>`}`;
    for (const g of G.GK) { const n = S.hold[g], v = G.quote(S, port, g, n); h += row(`${G.GRADES[g].name} <b class="px">$${G.price(S, port, g).toFixed(2)}</b> ${trend(port, g)}`, `${n.toFixed(1)} lb${home && S.tank[g] > .5 ? `, ${S.tank[g].toFixed(0)} in the tank` : ''}`, `<button class="btn" data-sell="${g}:.5" ${n < 1 ? 'disabled' : ''}>Half</button><button class="btn primary" data-sell="${g}:1" ${n < .05 ? 'disabled' : ''}>Sell ${n >= .05 ? money(v) : 'all'}</button>`); }
    if (last) h += work;
    if (home && (S.build.tanks || G.lbs(S.tank) > .1)) h += `<div class="pair"><button class="btn" data-move="-1" ${G.lbs(S.hold) < .1 ? 'disabled' : ''}>Hold to tank</button><button class="btn" data-move="1" ${G.lbs(S.tank) < .1 ? 'disabled' : ''}>Tank to hold</button></div>`;
    h += `<h4>Prices today</h4><table><tr><th></th>${G.GK.map(g => `<th>${G.GRADES[g].name}</th>`).join('')}</tr>${Object.values(G.PORTS).map(o => { return `<tr class="${o.id === port ? 'here' : ''}"><td>${o.name}${o.id === 'barharbor' && G.cruise(S, S.day) ? ' <span class="up">ship in</span>' : ''}</td>${G.GK.map(g => { const v = G.price(S, o.id, g), top = Object.keys(G.PORTS).every(k => G.price(S, k, g) <= v + .001); return `<td class="${top ? 'top' : ''}">$${v.toFixed(2)}</td>`; }).join('')}</tr>`; }).join('')}</table>`;
  } else if (tab === 'orders') {
    h = '<p class="lead">The full weight, on time.</p>';
    for (const o of S.orders) { const here = o.port === port, ok = here && S.hold[o.grade] + .01 >= o.lb, d = o.due - S.day; h += row(`${esc(o.who)} <b class="px">${money(o.pay)}</b>`, `${o.lb} lb of ${G.GRADES[o.grade].name}, ${G.PORTS[o.port].name}. ${d > 0 ? `${d} day${d > 1 ? 's' : ''}` : 'Today'} ${bar(S.hold[o.grade] / o.lb)}`, here ? `<button class="btn primary" data-order="${o.id}" ${ok ? '' : 'disabled'}>Deliver</button>` : `<span class="muted">${S.hold[o.grade].toFixed(0)} of ${o.lb}</span>`); }
  } else if (tab === 'gear') {
    const own = G.trapsOwned(S), max = G.TRAP_MAX[S.hull], n = G.HULLS[S.hull + 1], c = n && G.costOf(S, 'hull');
    if (n) h += `<div class="boat"><h3>${n.name}</h3><p>${n.blurb} Holds ${n.hold} lb, not ${G.HULLS[S.hull].hold}. Works ${G.TRAP_MAX[S.hull + 1]} traps, not ${max}.</p>${S.cash < c ? `<p class="lead">${money(c - S.cash)} to go ${bar(S.cash / c)}</p>` : ''}${buyb('hull', 0, c, S.cash < c ? money(c) : `Buy her for ${money(c)}`)}</div>`;
    h += row(`Traps <b class="px">${own} of ${max}</b>`, `${money(G.TRAP_COST)} each`, [1, 5, 10].map(n => `<button class="btn ${S.cash >= n * G.TRAP_COST ? 'primary' : ''}" data-buy="trap:${n}" ${S.cash < n * G.TRAP_COST || own + n > max ? 'disabled' : ''}>+${n}</button>`).join(''));
    if (!S.first || S.day > 1) for (const [i, g] of Object.entries(G.GEAR)) h += row(g.name, g.blurb, S.gear[i] ? '<span class="muted">Aboard</span>' : buyb('gear', i, G.costOf(S, 'gear', i)));
    if (S.debt) h += row('Bank loan', `You owe ${money(S.debt)}, plus 1.2% a night`, `<button class="btn" data-buy="repay:0" ${S.cash < 1 ? 'disabled' : ''}>Repay ${money(Math.min(S.debt, Math.max(0, S.cash)))}</button>`); else if (S.cash < 500 || !G.short(S)) h += row('Bank loan', '$4,000 at 1.2% a night', '<button class="btn" data-buy="loan:0">Borrow</button>');
    if (home && !S.rick.out && S.cash > G.RICK_PRICE * .2) h += row('Buy out Slick Rick', 'Everyone has a price.', buyb('rick', 0, G.RICK_PRICE));
  } else if (tab === 'wharf') {
    h = '<p class="lead">Earns while you’re at sea.</p>'; for (const [i, b] of Object.entries(G.BUILD)) { const l = S.build[i], m = b.cost.length; h += row(`${b.name} <span class="pips">${b.cost.map((_, k) => `<i class="${k < l ? 'on' : ''}"></i>`).join('')}</span>`, l < m ? (l ? 'Next: ' : '') + b.blurb[l] : b.blurb[m - 1], l < m ? buyb('build', i, G.costOf(S, 'build', i)) : '<span class="muted">Finished</span>'); }
  } else {
    h = '<p class="lead">They fish for you and fill your tank.</p>';
    for (const c of G.CAPTAINS) { const m = S.crew.find(q => q.id === c.id); if (c.story && !m) continue; const d = `${c.line} Takes ${Math.round(c.share * 100)}%.`; h += row(c.name, m ? `Landed ${m.last || 0} lb ${bar(G.groundQuality(S, m.ground) / .8)}` : d, m ? `<select data-ground="${c.id}" aria-label="Fishing ground for ${c.name}">${G.GROUNDS.map(g => `<option value="${g.id}" ${g.id === m.ground ? 'selected' : ''}>${g.name}</option>`).join('')}</select>` : buyb('crew', c.id, G.costOf(S, 'crew', c.id), `Hire ${money(G.costOf(S, 'crew', c.id))}`)); }
  }
  $('d-body').innerHTML = h; const sel = $('d-tabs').querySelector('[aria-pressed=true]'); $('d-tabs').scrollLeft = Math.max(0, sel.offsetLeft - $('d-tabs').offsetLeft + sel.offsetWidth + 70 - $('d-tabs').clientWidth); $('d-ashore').hidden = !!S.rush; { const f = G.favor(S, port); $('d-ashore').innerHTML = `${home ? 'Go ashore and look around town' : `Go ashore in ${p.name}`}${f && !f.done ? `<small>${Favors.tease(f)}</small>` : ''}`; } $('d-sleep').hidden = S.tut !== undefined; { const am = S.hour < 12; $('d-sleep').textContent = am ? 'Call it a day early' : 'Turn in for the night'; $('d-sleep').classList.toggle('primary', !am); $('d-leave').classList.toggle('primary', am); $('dock').classList.toggle('am', am); } goal();
}
const pct = v => Math.round(v * 100) + '%', freshCls = f => f >= .82 ? '' : f >= .68 ? 'warm' : 'bad';
// What this town is for, at the top of its market
function job(row) {
  if (S.tut !== undefined) return ''; let h = '';
  if (!known('jobs') && port !== 'matinicus') return ''; if (port === 'rockland') {
    const c = S.contract; h = '<h4>The packing plant</h4>';
    if (c) { const due = c.due - S.day, n = Math.min(G.lbs(S.hold), c.lb - c.got); h += row(`${c.lb} lb at $${c.each.toFixed(2)} <b class="px">${Math.round(c.got)} in</b>`, `${due > 0 ? `Due ${G.dateOf(S, c.due) || 'day ' + c.due}` : 'Due tonight'}. ${money(c.bonus)} bonus, ${money(c.fine)} fine ${bar(c.got / c.lb)}`, `<button class="btn primary" data-job="deliver" ${n < .1 ? 'disabled' : ''}>Unload ${n >= .1 ? Math.round(n) + ' lb' : ''}</button>`); }
    else h += '<p class="lead">One flat price for any lobster.</p>' + G.contracts(S).map(c => row(`${c.lb} lb in ${c.days} days <b class="px">$${c.each.toFixed(2)}</b>`, c.ok ? `${money(c.bonus)} bonus, ${money(c.fine)} fine if you’re short` : 'Not enough days left', `<button class="btn" data-job="sign:${c.id}" ${c.ok ? '' : 'disabled'}>Sign</button>`)).join('');
  } else if (port === 'camden') {
    const o = G.supper(S); h = '<h4>Tonight’s supper</h4>'; if (!o) return h + '<p class="lead">Nobody’s short tonight.</p>'; const lively = S.fresh >= G.SUPPER.fresh, ok = !o.done && !o.late && lively && S.hold.select + .01 >= o.lb;
    h += row(`${esc(o.who)} <b class="px">${money(o.pay)}</b>`, o.done ? 'Served.' : o.late ? 'Too late tonight.' : `${o.lb} lb of Selects, ${pct(G.SUPPER.fresh)} fresh, by ${G.oclock(o.by)}. You have ${S.hold.select.toFixed(0)}${S.hold.select > .1 ? ` at ${pct(S.fresh)}` : ''}.`, `<button class="btn primary" data-job="serve" ${ok ? '' : 'disabled'}>Serve</button>`);
  } else if (port === 'barharbor') {
    const d = G.nextShip(S); h = `<h4>${G.cruise(S, S.day) ? 'A cruise ship is in!' : 'No ship today'}</h4><p class="lead">${G.cruise(S, S.day) ? 'Prices are up by nearly half.' : d ? `Next one ${d === S.day + 1 ? 'tomorrow' : `on ${G.dateOf(S, d) || 'day ' + d}`}, and prices jump.` : 'None this week.'}</p>`;
  } else if (port === 'matinicus') h = '<h4>Your offshore base</h4><p class="lead">Sleep here and wake up on the best bottom in the bay. A gale can hold you till nine.</p>';
  return h;
}
const FRIENDS = { rockland: 'Gloria: contracts pay 50¢ more.', camden: 'Winnie: suppers pay a fifth more.', barharbor: 'Beatrice: Bar Harbor pays 8% more.', matinicus: 'Vera: no gale holds you there.' };
// The morning page: one choice, then only what matters today
function choice(row) {
  const p = S.plan, go = i => `<button class="btn primary" data-plan="${i}">Go</button>`; if (p) return `<h4>Today’s plan</h4>` + row(p.kind === 'run' ? G.groundOf(p.ground).name : p.kind === 'supper' ? 'Camden supper' : 'Stonington co-op', p.done ? 'Done, and paid.' : `${Math.floor(p.got)} of ${p.lb} lb`, `<b class="px">${money(p.pay + (p.plus || 0))}</b>`);
  const c = G.choices(S); if (!c || S.hour > 9.5) return ''; const [a, b] = c, by = [a.rick && `Rick’s there by ${G.oclock(a.rick)}`, a.gale && `gale from ${G.oclock(a.gale)}`].filter(Boolean).join(', '), card = (cls, tag, name, pay, text, btn) => `<div class="pick ${cls}"><div><i>${tag}</i><b>${money(pay)}</b></div><h3>${name}</h3><p>${text}</p>${btn}</div>`;
  const w = S.work && !S.work.on && S.hour <= S.work.by - 2 ? S.work : null;
  return `<h4>${w ? S.work.why : 'Pick your day'}</h4><div class="picks">${card('bold', 'Bold', `Off ${G.groundOf(a.ground).name}`, a.pay, `Land ${a.lb} lb. ${by ? by[0].toUpperCase() + by.slice(1) + '.' : 'Big lobsters, rough water.'}`, go(0))}${w ? card('safe', 'Safe', `Freight to ${G.PORTS[w.port].name}`, w.pay, `“${esc(w.text)}” By ${G.oclock(w.by)}.`, '<button class="btn primary" data-work="1">Go</button>')
    : b.kind === 'supper' ? card('safe', 'Safe', 'Supper in Camden', b.pay + b.plus, `${b.lb} lb of Selects by ${G.oclock(b.by)}.`, go(1)) : card('safe', 'Safe', 'The co-op at home', b.pay, `Sell ${b.lb} lb here by ${G.oclock(b.by)}, on top of the price.`, go(1))}</div>`;
}
function outlook(row) {
  const f = G.front(S, S.day), end = G.len(S), open = S.traps.filter(t => G.exposure(t.x, t.z) > .3).length, c = S.contract, w = S.work; let h = ''; const line = (t, b) => { h += `<p class="lead day">${t}${b || ''}</p>`; }, chart = (id, t) => `<button class="btn" data-run="${id}">${t || 'Chart'}</button>`;
  if (S.tut !== undefined) return row(G.forecast(S, S.day), 'Good water everywhere.', '');
  if (w && w.on) h += '<h4>Freight aboard</h4>' + row(`${esc(w.who)} <b class="px">${money(w.pay)}</b>`, `${G.PORTS[w.port].name} by ${G.oclock(w.by)}`, chart(w.port)); else { const pick = choice(row); h += pick; if (!pick && w) h += `<h4>${w.why}</h4>` + row(`${esc(w.who)} <b class="px">${money(w.pay)}</b>`, `“${esc(w.text)}” By ${G.oclock(w.by)}.`, `<button class="btn primary" data-work="1" ${S.hour > w.by - 2 ? 'disabled' : ''}>Take it</button>`); }
  if (S.first && NEWS[S.day]) line(`<b class="new">New</b> ${NEWS[S.day]}`);
  if (c) h += row('Rockland contract', `${Math.round(c.lb - c.got)} lb to go, due ${c.due === S.day ? 'tonight' : G.dateOf(S, c.due) || 'day ' + c.due} ${bar(c.got / c.lb)}`, port === 'rockland' ? '' : chart('rockland'));
  if (known('jobs') && G.cruise(S, S.day)) h += row('Cruise ship in Bar Harbor', 'Prices are up by nearly half.', port === 'barharbor' ? '' : chart('barharbor'));
  const pals = Object.keys(G.PORTS).filter(p => G.friend(S, p)); if (pals.length) line(`<b>Friends</b> ${pals.map(p => FRIENDS[p]).join(' ')}`);
  line(`<b>Today</b> ${G.forecast(S, S.day)}${f && f.wx === 'gale' ? '. Stay inside the islands' : ''}`);
  if (S.day < end) line(`<b>Tomorrow</b> ${G.forecast(S, S.day + 1)}${open && [S.day, S.day + 1].some(d => G.weatherOn(S, d) === 'gale') ? `. ${open} trap${open > 1 ? 's' : ''} in open water` : ''}`); return h;
}
function dockClick(e) {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  if (d.run) { openChart(); const p = G.PORTS[d.run]; if (p) { const q = chartSpot(p.sx, p.sz, p.id); moved = 0; chartClick({ clientX: q.x, clientY: q.y }); } return; } if (d.tab) { tab = d.tab; Snd.play('tap'); $('d-body').scrollTop = 0; return dock(); }
  if (d.sell) { const [g, f] = d.sell.split(':'), m = G.sell(S, port, g, S.hold[g] * f); if (m) { toast(`Sold ${G.GRADES[g].name} for ${money(m)}`, 2200, 'good'); Snd.play('cash'); } planned(); }
  else if (d.plan) { const p = G.takePlan(S, +d.plan); if (p) { Snd.play('good'); save(); leave(); return banner(p.kind === 'run' ? `Bound for ${G.groundOf(p.ground).name}` : p.kind === 'supper' ? 'Supper for Camden' : 'Fishing for the co-op', 'Follow the light'); } }
  else if (d.move) { let n = 0; for (const g of G.GK) n += G.move(S, g, d.move * 1e9); toast(n > .1 ? `Moved ${n.toFixed(0)} lb` : 'No room'); Snd.play('tap'); }
  else if (d.work && S.work) { S.work.on = 1; Snd.play('good'); banner('Freight aboard', `${G.PORTS[S.work.port].name} by ${G.oclock(S.work.by)}`); }
  else if (d.job) { const [k, i] = d.job.split(':');
    if (k === 'sign' && G.signContract(S, i)) { banner('Signed', `${S.contract.lb} lb to Rockland by ${G.dateOf(S, S.contract.due) || 'day ' + S.contract.due}`); Snd.play('good'); }
    if (k === 'deliver') { const v = G.deliver(S); if (v) { Snd.play(v.done ? 'big' : 'cash'); v.done ? banner('Contract filled', `${money(v.pay)} with the bonus`) : toast(`${Math.round(v.lb)} lb landed for ${money(v.pay)}`, 2600, 'good'); } }
    if (k === 'serve') { const m = G.serve(S); if (m) { banner('Supper is served', `${money(m)}, and the chef wants your name`); Snd.play('big'); planned(); } } }
  else if (d.order) { const m = G.fillOrder(S, +d.order, port); if (m) { banner('Order filled', `${money(m)}, and your name travels.`); Snd.play('big'); } }
  else if (d.buy) { const [k, i] = d.buy.split(':'), ok = k === 'rick' ? G.buyOutRick(S) : G.buy(S, k, k === 'trap' ? +i : i); if (ok) { Snd.play(k === 'trap' || k === 'repay' ? 'cash' : 'big'); if (k === 'rick') banner('The bay is yours', 'Slick Rick is selling insurance in Bangor.'); if (k === 'hull') { save(); return launch(); } if (k === 'build') toast(`${G.BUILD[i].name}: built. Look down the pier.`); if (k === 'crew') { const c = G.CAPTAINS.find(q => q.id === i); toast(`${c.name} is fishing for you now.`); } } }
  dock(); save();
}
function leave() { ashore = false; const p = G.PORTS[port]; S.boat.x = p.dock.x + p.dir[0] * 4; S.boat.z = p.dock.z + p.dir[1] * 4; S.boat.a = Math.atan2(p.dir[0], p.dir[1]); Snd.play('horn'); sail(); }

// A new boat is the biggest thing that happens to you, so everybody stops to look
const LAUNCH = 9; let launchT = 0, slip = null;
function launch() {
  const p = G.PORTS[port], h = G.HULLS[S.hull], o = G.HULLS[S.hull - 1], a = Math.atan2(p.dir[0], p.dir[1]); mode = 'launch'; launchT = 0; slip = { x: p.dock.x, z: p.dock.z, a, side: 1 }; Object.assign(S.boat, { x: p.dock.x + p.dir[0] * 10, z: p.dock.z + p.dir[1] * 10, a });
  const wet = s => [16, 30, 44].reduce((n, d) => n + (G.depth(slip.x + p.dir[0] * d + Math.cos(a) * 12 * s, slip.z + p.dir[1] * d - Math.sin(a) * 12 * s) > 1 ? 1 : 0), 0); slip.side = wet(1) >= wet(-1) ? 1 : -1;
  show('launch'); $('la-n').textContent = h.name; $('la-s').innerHTML = [[`${h.hold} lb`, `hold, was ${o.hold}`], [G.TRAP_MAX[S.hull], `traps, was ${G.TRAP_MAX[S.hull - 1]}`], [`+${Math.round((h.speed / o.speed - 1) * 100)}%`, 'speed']].map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join(''); $('la-p').textContent = S.hull === 1 ? 'Five traps came with her. Offshore is yours now.' : 'The finest boat on the bay.'; W.snap(); Snd.play('horn'); Snd.play('big'); track('new_boat', { hull: S.hull, day: S.day });
}
function launched() { if (mode !== 'launch') return; const p = G.PORTS[port]; S.boat.x = p.dock.x; S.boat.z = p.dock.z; mode = 'dock'; tab = 'gear'; show('dock'); W.snap(); dock(); save(); }
function launching(dt) { const h0 = launchT; launchT += dt; const v = 5 * clamp(launchT / 2, 0, 1) * clamp((LAUNCH - launchT) / 2, 0, 1), b = S.boat; b.x += Math.sin(b.a) * v * dt; b.z += Math.cos(b.a) * v * dt; if (h0 < 2.6 && launchT >= 2.6) Snd.play('horn'); return v; }
const launchShot = () => { const b = S.boat, t = clamp(launchT / LAUNCH, 0, 1), up = innerWidth < innerHeight ? 1.25 : 1, r = (15 + 5 * t) * up, q = b.a + slip.side * (.62 + t * .75), low = innerWidth < innerHeight ? -2.6 : .4; return [b.x + Math.sin(q) * r, 3.4 + t * 1.6, b.z + Math.cos(q) * r, b.x, 1.5 + low, b.z]; };

// ---------- Night, events, end of season ----------
let rep = null; function night(towed) { // true: towed in after dark, 'swamp': went under
  auto = null; course = null; Snd.race = false; if (towed) { const p = G.PORTS.stonington; port = 'stonington'; S.boat.x = p.dock.x; S.boat.z = p.dock.z; }
  if (S.stats.earned > 0) track('first_sale', null, true); track(`day_${S.day}_done`, null, true); rep = G.endDay(S, { towed: towed === true, swamped: towed === 'swamp', port }); W.setHeat(S); mode = 'report'; show('report'); $('banner').classList.remove('go'); const one = !!S.first && rep.day === 1; $('report').classList.toggle('one', one); Snd.play(one ? 'big' : 'bell');
  $('r-title').textContent = towed === 'swamp' ? 'Swamped!' : `Day ${rep.day} of ${Math.max(rep.day, G.len(S))}`; $('r-net').textContent = (rep.net >= 0 ? '+' : '') + money(rep.net); $('r-net').className = rep.net >= 0 ? 'good' : 'bad'; $('r-sub').textContent = `${rep.hauls} trap${rep.hauls === 1 ? '' : 's'} hauled, ${rep.catch.toFixed(0)} lb landed`;
  $('r-lines').innerHTML = rep.lines.filter(l => known('orders') || l.label !== 'Orders lapsed').map(l => `<li><b>${esc(l.label)}</b><span>${esc(l.text)}</span><em class="${l.money > 0 ? 'good' : l.money < 0 ? 'bad' : ''}">${l.money === null ? '' : (l.money > 0 ? '+' : '') + money(l.money)}</em></li>`).join('') || '<li><b>A quiet night</b><span>All quiet.</span><em></em></li>';
  $('r-chart').innerHTML = chartWorth(); $('r-next').textContent = rep.seasonOver ? '' : `Tomorrow: ${rep.next}.`; $('r-go').textContent = rep.seasonOver ? 'Watch the fireworks' : `Start day ${S.day}`; S.port = port; store.set(SAVE, S);
  if (one) firstNight(towed);
}
// The first night of a first season gets its own card: you did it, here's what you did, come back tomorrow
function firstNight(towed) {
  const n = [[rep.hauls, rep.hauls === 1 ? 'trap hauled' : 'traps hauled'], [Math.round(rep.catch), 'lb of lobster'], [money(S.stats.earned), 'earned']];
  $('r-title').textContent = 'You made it!'; $('r-net').textContent = ''; $('r-sub').textContent = 'Your first day as a lobsterman is done.'; $('r-chart').innerHTML = '';
  $('r-lines').innerHTML = n.map(q => `<li><b>${q[0]}</b><span>${q[1]}</span></li>`).join('');
  $('r-next').innerHTML = (towed ? '“Everybody gets towed once. Your traps are filling while you sleep.”' : '“Your grandfather would be proud. Your traps are filling while you sleep.”') + '<small>Hattie, on the wharf</small>';
}
function chartWorth() {
  const H = S.history.slice(-60), w = 560, h = 120, all = H.flatMap(p => [p[1], p[2]]), top = Math.max(...all, 5000), low = Math.min(0, ...all), X = i => H.length < 2 ? w / 2 : 8 + i / (H.length - 1) * (w - 190), Y = v => h - 10 - (v - low) / (top - low) * (h - 26), ln = k => H.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join(''), z = H[H.length - 1]; let ya = Y(z[1]), yb = Y(z[2]); if (Math.abs(ya - yb) < 32) { const m = clamp((ya + yb) / 2, 24, h - 22), s = ya <= yb ? 1 : -1; ya = m - 16 * s; yb = m + 16 * s; } const e = X(H.length - 1);
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Your worth against Rick’s"><path d="M0 ${Y(0)}H${w - 180}" stroke="#13262c33"/>${S.rick.out ? '' : `<path d="${ln(2)}" fill="none" stroke="#7a3fb0" stroke-width="3"/><circle cx="${e}" cy="${Y(z[2])}" r="4.5" fill="#7a3fb0"/><text x="${e + 10}" y="${yb + 5}" fill="#5d2b8c">Rick ${money(z[2])}</text>`}<path d="${ln(1)}" fill="none" stroke="#e0481a" stroke-width="4"/><circle cx="${e}" cy="${Y(z[1])}" r="5.5" fill="#e0481a"/><text x="${e + 10}" y="${ya + 5}" fill="#b8360f">You ${money(z[1])}</text></svg>`;
}
// Two of the big days start with a question: enter the races, bet on the showdown
const asking = () => ['races', 'showdown'].includes(G.bigDay(S, S.day)) && S.asked !== S.day && !S.rick.out && !S.rush;
function bigMorning() {
  const what = G.bigDay(S, S.day), race = what === 'races', fee = Math.max(100, Math.round(clamp(S.cash * .08, 100, 1000) / 50) * 50), st = G.derbyStakes(S); mode = 'event'; show('event'); Snd.play(race ? 'horn' : 'radio');
  $('e-who').textContent = race ? 'The lobster boat races' : 'Slick Rick, on the Fourth'; $('e-out').textContent = '';
  $('e-text').textContent = race ? 'Every engine in the harbor is running. It’s Stonington to Rockland, flat out, and the only other name on the sheet is Rick’s. The winner takes five times the entry.' : `“Last day, and I’m tired of hearing about you. Biggest landing by tonight takes the money. I’m good for about ${Math.round(clamp(G.recent(S), 45, G.HULLS[S.hull].hold * 1.1) / 10) * 10} pounds. You?”`;
  const opt = race ? [[`Enter for ${money(fee)}`, S.cash >= fee, () => { G.regatta(S, fee); port = null; W.snap(); sail(); Snd.race = true; Snd.play('horn'); banner('Go!', 'First boat to Rockland'); }], ['Watch from the wharf', true, morning]]
    : [[`Bet ${money(st[0])}`, S.cash >= st[0], () => { G.derbyStart(S, st[0]); morning(); }], [`Make it ${money(st[1])}`, S.cash >= st[1], () => { G.derbyStart(S, st[1]); morning(); }], ['No bet', true, morning]];
  $('e-choices').innerHTML = opt.map((o, i) => `<button class="btn ${i ? '' : 'primary'}" data-i="${i}" ${o[1] ? '' : 'disabled'}>${o[0]}</button>`).join('');
  $('e-choices').onclick = v => { const b = v.target.closest('button'); if (!b || b.disabled) return; S.asked = S.day; opt[+b.dataset.i][2](); save(); };
}
// The Fourth of July, off the end of the town pier. Skippable, and it runs on behind the results.
let showT = 0; const SHOW = 36;
function fireworks() { port = 'stonington'; const d = G.PORTS.stonington.dock; S.boat.x = d.x; S.boat.z = d.z; S.boat.a = Math.PI; showT = 0; mode = 'show'; ashore = true; Shore.watch(S); show('show'); W.snap(); banner('The Fourth of July', 'The whole island is out on the pier'); }
function endShow() { if (mode !== 'show') return; ashore = false; Shore.hush(); season(); }
function afterReport() { if (rep.seasonOver) return fireworks(); if (asking()) return bigMorning(); if (rep.event) return event(rep.event); morning(); }
function event(id) { const e = G.EVENTS.find(q => q.id === id); mode = 'event'; show('event'); $('e-who').textContent = e.who; $('e-text').textContent = `“${typeof e.text === 'function' ? e.text(S) : e.text}”`.replace('““', '“'); if (e.who === 'Your deck') $('e-text').textContent = e.text; $('e-out').textContent = ''; $('e-choices').innerHTML = e.a.map((a, i) => `<button class="btn ${i ? '' : 'primary'}" data-i="${i}" ${a[1] && !a[1](S) ? 'disabled' : ''}>${esc(a[0])}</button>`).join(''); $('e-choices').onclick = v => { const b = v.target.closest('button'); if (!b || b.disabled) return; if (b.dataset.i === 'go') return morning(); const t = G.resolveEvent(S, id, +b.dataset.i); if (t === null) return; Snd.play('good'); $('e-out').textContent = t; $('e-choices').innerHTML = '<button class="btn primary" data-i="go">Head for the dock</button>'; }; }
function morning() { const blown = rep && rep.blown; rep = null; openDock(port || 'stonington', true); tab = 'today'; dock(); const n = G.len(S) - S.day, big = G.bigDay(S, S.day); const date = G.dateOf(S, S.day); banner(big ? G.BIGNAME[big] : `Day ${S.day}`, blown ? 'Weathered in until nine' : n > 0 ? `${date}. ${n} day${n > 1 ? 's' : ''} to the Fourth` : n === 0 ? 'Last day of the season. Fireworks at nine' : G.seasonOf(S, S.day)); }
function season() {
  mode = 'season'; show('season'); const w = Math.round(G.worth(S)), n = G.starsFor(S, w), b = store.get(BEST(S)) || 0, rick = S.history[S.history.length - 1][2]; if (w > b) store.set(BEST(S), w); Snd.play('big'); track('season_end', { kind: S.mode, days: G.len(S), stars: n });
  $('s-stars').textContent = '★'.repeat(n) + '☆'.repeat(5 - n); $('s-rank').textContent = n ? G.stars(S)[n - 1][1] : 'Greenhorn'; $('s-worth').textContent = money(w); const lines = [S.rick.out ? 'You bought out Slick Rick.' : w > rick ? `You beat Slick Rick by ${money(w - rick)}.` : `Slick Rick beat you by ${money(rick - w)}.`]; if (S.rival) lines.unshift(w > S.rival ? `Challenge won! You beat ${money(S.rival)}.` : `Challenge lost: you needed ${money(S.rival)}.`); if (w > b && b) lines.push(`A new personal best, up from ${money(b)}.`); $('s-line').textContent = lines.join(' ');
  $('s-stats').innerHTML = [['Traps hauled', S.stats.hauls], ['Landed by you', Math.round(S.stats.lbs).toLocaleString() + ' lb'], ['Best day', money(S.best.day)], ['Longest cull streak', S.bestStreak], ['Contracts and suppers', (S.stats.contracts || 0) + (S.stats.suppers || 0)], ['Orders filled', S.stats.orders], ['Favors ashore', S.stats.favors || 0], ['Landmarks stamped', S.stamps.length], ['Races won', S.stats.races || 0]].map(([a, v]) => `<div><b>${v}</b><span>${a}</span></div>`).join('');
}
function challenge() { const t = `I finished ${G.len(S)} days on the Maine coast worth ${money(G.worth(S))} in Lobster Tycoon 2. Same weather, same prices: can you beat me? https://lobstertycoon.com/?seed=${S.seed}&beat=${Math.round(G.worth(S))}&days=${G.len(S)}`, b = $('s-share'), said = w => { b.textContent = w; setTimeout(() => { b.textContent = 'Challenge a friend'; }, 2600); }; track('challenge_sent'); if (navigator.share && touchy) return navigator.share({ title: 'Lobster Tycoon 2', text: t }).then(() => said('Sent'), () => {}); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => said('Copied. Paste it to a friend'), () => { $('s-line').textContent = t; }); }

// ---------- Chart ----------
let base; function chartBase() {
  if (base) return base; const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d'), im = x.createImageData(1600, 1200), D = im.data;
  for (let j = 0; j < 1200; j++) for (let i = 0; i < 1600; i++) { const h = G.height(i - 800 + .5, j - 600 + .5), k = (j * 1600 + i) * 4; let r, g, b; if (h > 0) { const s = clamp((h - G.height(i - 797, j - 597)) * .035, -.11, .11), t = 1 + s, u = clamp(h / 70, 0, 1); [r, g, b] = [238 - 34 * u, 216 - 42 * u, 164 - 52 * u]; r *= t; g *= t; b *= t; } else { const d = -h; [r, g, b] = d < 6 ? [124, 190, 204] : d < 14 ? [160, 210, 218] : d < 28 ? [194, 226, 228] : [224, 240, 238]; const n = -G.height(i - 799, j - 600), m = -G.height(i - 800, j - 599); for (const q of [6, 14, 28, 45]) if ((d < q) !== (n < q) || (d < q) !== (m < q)) { r *= .84; g *= .88; b *= .9; } } if ((h > 0) !== (G.height(i - 799, j - 600) > 0) || (h > 0) !== (G.height(i - 800, j - 598.5) > 0)) r = 58, g = 52, b = 44; D[k] = r; D[k + 1] = g; D[k + 2] = b; D[k + 3] = 255; }
  x.putImageData(im, 0, 0); return base = c;
}
// The chart is true to life (navchart.js); the world is squeezed. Everything afloat is moved onto it by Chart.at.
const view = { k: 0, z: 1.7, x: 800, y: 600 }; let paper = null, paperKey = '', paperView = null, pins = [], fingers = new Map(), pinch = 0, moved = 0, chartRaf = 0;
function chartSize() { const c = $('m-canvas'), b = $('m-box'), u = Math.min(2, devicePixelRatio || 1), W = Math.max(200, b.clientWidth), H = Math.max(200, b.clientHeight); if (c.width !== Math.round(W * u) || c.height !== Math.round(H * u)) { c.width = Math.round(W * u); c.height = Math.round(H * u); } view.z = clamp(view.z, Math.max(W / 1600, H / 1200), 14); view.k = view.z * u; const a = c.width / 2 / view.k, d = c.height / 2 / view.k; view.x = clamp(view.x, a, 1600 - a); view.y = clamp(view.y, d, 1200 - d); return u; }
function openChart() { if (ashore) { if (mode === 'walk') Shore.map(); return; } if (mode !== 'sail' && mode !== 'dock') return; openChart.from = mode; mode = 'chart'; show('chart'); Snd.play('tap'); course = null; $('m-info').innerHTML = '<h3>Where to?</h3><p>Tap a harbor, a fishing ground or any open water.</p>'; $('m-go').disabled = true; [view.x, view.y] = Chart.at(S.boat.x, S.boat.z); fingers.clear(); drawChart(); }
function closeChart() { if (openChart.from === 'dock') { mode = 'dock'; show('dock'); dock(); } else sail(); }
function drawChart(rough) {
  const u = chartSize(), c = $('m-canvas'), x = c.getContext('2d'), W = c.width, H = c.height, k = view.k, key = [k, view.x, view.y, W, H].join();
  if (!rough && key !== paperKey) { paper = paper || document.createElement('canvas'); if (paper.width !== W || paper.height !== H) { paper.width = W; paper.height = H; } pins = Chart.sheet(paper.getContext('2d'), W, H, view, u); paperKey = key; paperView = { ...view }; }
  x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#e8f3f6'; x.fillRect(0, 0, W, H); { const v = paperView, q = k / v.k; x.drawImage(paper, W / 2 + (v.x - view.x) * k - W / 2 * q, H / 2 + (v.y - view.y) * k - H / 2 * q, W * q, H * q); }
  const on = ([a, b]) => [(a - view.x) * k + W / 2, (b - view.y) * k + H / 2], P = p => on(Chart.at(p.x, p.z)), L = (a, b) => on(Chart.lay(a, b)); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const label = (t, a, b, s, col, f) => { x.font = `${f || 700} ${s * u}px "Nunito Sans",sans-serif`; x.strokeStyle = '#fffaf0'; x.lineWidth = 3.5 * u; x.strokeText(t, a, b); x.fillStyle = col; x.fillText(t, a, b); };
  if (S.tut === undefined) { x.beginPath(); for (let i = -800; i <= 800; i += 40) x.lineTo(...L(i, i < 0 ? 215 : 215 - i * .12)); x.strokeStyle = '#13262c90'; x.lineWidth = 1.5 * u; x.setLineDash([2 * u, 5 * u]); x.stroke(); x.setLineDash([]); const [a, b] = L(-330, 262); label('No shelter in a gale south of this line', clamp(a, 130 * u, W - 130 * u), b, 11, '#13262c', 700); }
  const run = G.runOn(S, S.day);
  for (const g of G.GROUNDS) { const K = G.control(S, g.id), col = K.yours ? '#e0481a' : K.rick >= 5 && K.share < .4 ? '#7a3fb0' : '#3a6a78', [a, b] = L(g.x + (g.id === 'matinicus' ? 55 : 0), g.z + (g.id === 'matinicus' ? -45 : 0)), ring = () => { x.beginPath(); for (let i = 0; i < 48; i++) { const t = i / 48 * 6.28318; x.lineTo(...L(clamp(g.x + Math.cos(t) * g.r, -800, 800), clamp(g.z + Math.sin(t) * g.r, -600, 600))); } x.closePath(); }; let gone = false; ring(); if (run && run.g === g) { gone = G.runGone(S, run); x.fillStyle = gone ? '#7a3fb03a' : '#ff8a1f66'; x.fill(); } x.fillStyle = col + (K.yours || col === '#7a3fb0' ? '20' : '00'); x.fill(); x.setLineDash([6 * u, 5 * u]); x.strokeStyle = col; x.lineWidth = 1.7 * u; x.stroke(); x.setLineDash([]); if (view.z < .75) { label(g.name, a, b, 11, col, 900); continue; } label(g.name, a, b - 8 * u, 13, col, 900); label(run && run.g === g ? (gone ? 'Rick’s been through' : 'They’re running!') : K.you + K.rick ? `You ${K.you}, Rick ${K.rick}` : 'Open water', a, b + 7 * u, 11, run && run.g === g && !gone ? '#b8300f' : col); }
  const dots = (T, col, r) => { for (const t of T) { const [a, b] = P(t); x.beginPath(); x.arc(a, b, r * u, 0, 7); x.fillStyle = col; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = u; x.stroke(); } }; dots(S.rick.traps, '#7a3fb0', 3); dots(S.traps, '#ff5a1f', 4.2);
  if (course) { x.beginPath(); course.pts.forEach((p, i, A) => { if (i) { const o = A[i - 1], n = Math.ceil(G.dist(o, p) / 12); for (let e = 1; e <= n; e++) x.lineTo(...P({ x: lerp(o.x, p.x, e / n), z: lerp(o.z, p.z, e / n) })); } else x.moveTo(...P(p)); }); x.strokeStyle = '#e0481a'; x.lineWidth = 3 * u; x.setLineDash([8 * u, 5 * u]); x.stroke(); x.setLineDash([]); }
  for (const p of Object.values(G.PORTS)) { const [a, b] = on(Chart.HAVEN(p.id)); if (a < 0 || b < 0 || a > W || b > H) continue; const o = S.orders.some(q => q.port === p.id); x.fillStyle = '#13262c'; x.fillRect(a - 4.5 * u, b - 4.5 * u, 9 * u, 9 * u); x.strokeStyle = '#fff'; x.lineWidth = u; x.strokeRect(a - 4.5 * u, b - 4.5 * u, 9 * u, 9 * u); label(p.name + (o ? ' ◆' : ''), clamp(a, 48 * u, W - 48 * u), b - 15 * u, 16, '#13262c', 900); }
  const [a, b] = P(S.boat); x.save(); x.translate(a, b); x.rotate(Math.PI - S.boat.a); x.beginPath(); x.moveTo(0, -12 * u); x.lineTo(7.5 * u, 9 * u); x.lineTo(0, 4.5 * u); x.lineTo(-7.5 * u, 9 * u); x.closePath(); x.fillStyle = '#e0481a'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2 * u; x.stroke(); x.restore();
}
function chartSoon() { if (!chartRaf) chartRaf = requestAnimationFrame(() => { chartRaf = 0; if (mode === 'chart') drawChart(true); }); clearTimeout(chartSoon.t); chartSoon.t = setTimeout(() => { if (mode === 'chart' && !fingers.size) drawChart(); }, 140); }
function zoomChart(f, cx, cy) { const r = $('m-canvas').getBoundingClientRect(), a = (cx === undefined ? r.width / 2 : cx - r.left) - r.width / 2, b = (cy === undefined ? r.height / 2 : cy - r.top) - r.height / 2, z0 = view.z; view.z *= f; chartSize(); view.x += a / z0 - a / view.z; view.y += b / z0 - b / view.z; chartSoon(); }
function chartDrag(e) {
  if (e.type === 'pointerdown') { fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) moved = 0; pinch = 0; try { e.target.setPointerCapture(e.pointerId); } catch (q) { /* a made-up pointer */ } return; }
  if (e.type !== 'pointermove') { fingers.delete(e.pointerId); pinch = 0; if (moved > 7) chartSoon(); return; }
  const o = fingers.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY], dx = n[0] - o[0], dy = n[1] - o[1]; fingers.set(e.pointerId, n); moved += Math.hypot(dx, dy); if (moved < 7) return; view.x -= dx / view.z / fingers.size; view.y -= dy / view.z / fingers.size;
  if (fingers.size === 2) { const [p, q] = [...fingers.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (pinch) zoomChart(d / pinch, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); pinch = d; } chartSoon();
}
// where a spot in the world is on the screen, moving the chart so it shows
function chartSpot(x, z, id) { const p = id ? Chart.HAVEN(id) : Chart.at(x, z); [view.x, view.y] = p; drawChart(); const r = $('m-canvas').getBoundingClientRect(); return { x: r.left + r.width / 2 + (p[0] - view.x) * view.z, y: r.top + r.height / 2 + (p[1] - view.y) * view.z }; }
function chartClick(e) {
  if (moved > 7) { moved = 0; return; } const r = $('m-canvas').getBoundingClientRect(), a = view.x + (e.clientX - r.left - r.width / 2) / view.z, b = view.y + (e.clientY - r.top - r.height / 2) / view.z, off = p => { const h = Chart.HAVEN(p.id); return Math.hypot(h[0] - a, h[1] - b - 0) * view.z; }; const near = S.traps.map(q => [q, Chart.at(q.x, q.z)]).map(([q, p]) => [q, Math.hypot(p[0] - a, p[1] - b) * view.z]).sort((p, q) => p[1] - q[1])[0], mine = near && near[1] < 11; let t, h; const best = Object.values(G.PORTS).filter(p => off(p) < 24 && !(mine && near[1] < off(p))).sort((p, q) => off(p) - off(q))[0];
  if (best) { t = best.dock; const o = S.orders.filter(q => q.port === best.id); h = `<h3>${best.name}</h3><p>${G.GK.map(g => `${G.GRADES[g].name} $${G.price(S, best.id, g).toFixed(2)}`).join(', ')}. ${o.length ? 'Wanted: ' + o.map(q => `${q.lb} lb ${G.GRADES[q.grade].name} for ${money(q.pay)}`).join('; ') + '.' : best.blurb}</p>`; }
  else { if (!mine && Chart.dry(a, b)) { $('m-info').innerHTML = '<h3>That’s dry land</h3><p>Tap somewhere wet.</p>'; $('m-go').disabled = true; course = null; return drawChart(); } t = mine ? { x: near[0].x, z: near[0].z } : Chart.world(a, b); const { x, z } = t, g = G.groundAt(x, z), d = G.depth(x, z), k = g && G.control(S, g.id), v = G.expected(S, x, z); h = `<h3>${mine ? 'Your trap' : (i => i ? 'Off ' + i.n : g ? g.name : 'Open water')(G.islandNear(x, z))}</h3><p>${G.feet(d)} feet, ${G.bottomType(x, z).toLowerCase()}. Lobster sign: ${sign(v)}. ${k && k.yours ? 'You hold this ground: every trap here fishes 15% better.' : g ? 'Keep 5 traps here, and outnumber Rick, to hold it.' : ''}${G.exposure(x, z) > .3 && S.tut === undefined ? ' No shelter out here in a gale.' : ''}</p>`; }
  const pts = G.path(S.boat.x, S.boat.z, t.x, t.z); if (!pts) { h += '<p>There’s no way through from here.</p>'; course = null; } else { let n = 0; for (let i = 1; i < pts.length; i++) n += G.dist(pts[i - 1], pts[i]); const nm = Chart.miles(pts); h += `<p class="muted">${nm < 1 ? 'Under a mile' : `${nm.toFixed(nm < 10 ? 1 : 0)} nautical miles`}, about ${Math.max(1, Math.round(n / G.HULLS[S.hull].speed / HOUR * 60 / 5) * 5)} minutes</p>`; course = { pts, t }; } $('m-info').innerHTML = h; $('m-go').disabled = !course; drawChart();
}
const sign = v => v > 6.5 ? 'heavy' : v > 4.4 ? 'good' : v > 2.4 ? 'fair' : 'poor';
function setCourse() { const c = course; if (!c) return; if (S.rush) { sail(); return toast('No autopilot in a race. Follow the light.'); } if (openChart.from === 'dock') leave(); else sail(); const pts = (G.path(S.boat.x, S.boat.z, c.t.x, c.t.z) || []).slice(1); course = null; if (!pts.length) return toast('You’re already there.'); auto = { pts, t: c.t, tries: 0, back: 0 }; store.set('lt2.auto', 1); toast('On autopilot. Steer to take over.'); fast = !!store.get('lt2.fast') && calm(); }
// Nothing to do but ride along: run the clock four times as fast. It drops back by itself when something needs you.
let fast = false; const calm = () => G.strain(S) <= 0 && !(S.bilge > 1) && !S.rush; function hurry() { if (!auto) return; if (!fast && !calm()) return toast('Not in this sea.'); fast = !fast; store.set('lt2.fast', fast ? 1 : 0); Snd.play('tap'); hud(true); }

// ---------- HUD ----------
// north, west and northeast of the chart it is all Maine
function offChart(x, cx, cz, R, s) { x.fillStyle = '#ebd4a0'; x.fillRect(0, 0, 2 * R * s, (R - 599 - cz) * s); x.fillRect(0, 0, (R - 799 - cx) * s, 2 * R * s); x.fillRect((R + 799 - cx) * s, 0, 2 * R * s, Math.max(0, (R - 230 - cz) * s)); }
const clock = () => { const h = Math.floor(S.hour), m = Math.floor((S.hour % 1) * 6) * 10; return `${(h + 11) % 12 + 1}:${String(m).padStart(2, '0')} ${h % 24 < 12 ? 'am' : 'pm'}`; }; let hudT = 0, mini, wayPt = null;
function hud(force) {
  if (!force && hudT < .12) return; hudT = 0; const b = S.boat, d = G.depth(b.x, b.z), v = G.expected(S, b.x, b.z), wx = G.skyNow(S), g = goal(), gr = G.groundAt(b.x, b.z), set = (i, t) => { const e = $(i); if (e.textContent !== t) e.textContent = t; };
  set('h-day', `Day ${S.day}`); { const f = G.front(S, S.day), e = $('h-front'); e.hidden = !f; if (f) { const X = h => clamp((h - 5) / 15, 0, 1) * 100, a = S.gear.radar || S.hour >= f.at ? f.at : f.from, z = S.hour >= f.at ? 20 : S.gear.radar ? f.at + .5 : f.to; e.style.left = X(a) + '%'; e.style.width = X(z) - X(a) + '%'; e.className = f.wx; } } { const k = mode === 'walk' ? 0 : G.strain(S), v = S.bilge || 0; $('bilge').hidden = !(k > 0 || v > 1); $('bi-b').style.width = v + '%'; set('bi-t', k > 0 ? v > 60 ? 'She’s going under!' : 'Taking on water' : 'Pumping her out'); set('bi-s', k > 0 ? 'Head for the islands. Slowing down helps.' : 'You’re in the lee now.'); $('bilge').classList.toggle('hot', k > 0 && v > 60); } set('h-clock', clock()); set('h-wx', G.WEATHER[wx].name); $('h-sun').style.left = clamp((S.hour - 5) / 15, 0, 1) * 100 + '%'; $('h-time').classList.toggle('late', S.hour > 18.8); shownCash = Math.abs(S.cash - shownCash) < 2 ? S.cash : lerp(shownCash, S.cash, .35); set('h-cash', money(shownCash)); set('h-rep', `Reputation ${Math.floor(S.rep)}`);
  set('g-text', g.t); set('g-sub', g.s || ''); $('g-bar').hidden = g.p === null || g.p === undefined; $('g-fill').style.width = (g.p || 0) * 100 + '%'; wayPt = S.rush ? S.rush.guide : g.way; raceHud(); if (mode === 'walk') return walkHud(set); $('street').hidden = true; onStreet.x = 1e9;
  set('i-hold', `${G.lbs(S.hold).toFixed(0)}/${G.HULLS[S.hull].hold} lb`); set('i-fresh', G.lbs(S.hold) > .1 ? `${pct(S.fresh)} fresh` : 'Hold'); $('i-hold-b').style.width = G.lbs(S.hold) / G.HULLS[S.hull].hold * 100 + '%'; set('i-traps', `${S.aboard} aboard, ${S.traps.length} set`); set('i-depth', d > 0 ? `${G.feet(d)} ft` : 'Aground'); set('i-bottom', G.bottomType(b.x, b.z)); set('i-sign', sign(v)); $('i-sign-b').style.width = clamp(v / 9.5, 0, 1) * 100 + '%'; const k = gr && G.control(S, gr.id); const isle = b.z < -52 && b.x > -70 && b.x < 165 ? { n: 'Stonington Harbor' } : G.islandNear(b.x, b.z); set('i-ground', isle || gr ? (isle ? isle.n : gr.name) + (!k ? '' : k.yours ? ', yours' : k.rick >= 5 && k.share < .4 ? ', Rick’s' : '') : 'Open water');
  act = mode === 'sail' ? context() : null; const A = $('act'); A.hidden = !act; if (act) { set('act-t', act.t); A.classList.toggle('off', !act.id); } $('act2').hidden = !sub || mode !== 'sail'; $('act2').classList.toggle('gold', !!sub && sub.id === 'ashore'); if (sub) set('act2-t', sub.t); $('auto').hidden = !auto; $('auto').setAttribute('aria-pressed', fast); set('auto-t', fast ? 'Autopilot, 4x speed' : 'Autopilot: speed up');
  const c = $('mini'), x = c.getContext('2d'), R = 150, s = c.width / (2 * R); x.save(); x.beginPath(); x.arc(c.width / 2, c.width / 2, c.width / 2, 0, 7); x.clip(); x.fillStyle = '#e0f0ee'; x.fillRect(0, 0, c.width, c.width); offChart(x, b.x, b.z, R, s); x.drawImage(chartBase(), b.x + 800 - R, b.z + 600 - R, 2 * R, 2 * R, 0, 0, c.width, c.width); const pt = (p, col, r) => { x.beginPath(); x.arc((p.x - b.x + R) * s, (p.z - b.z + R) * s, r, 0, 7); x.fillStyle = col; x.fill(); }; S.rick.traps.forEach(t => pt(t, '#7a3fb0', 4)); S.traps.forEach(t => pt(t, G.soak(S, t) >= 1 ? '#ff5a1f' : '#c99a80', 5)); for (const p of Object.values(G.PORTS)) pt({ x: p.sx, z: p.sz }, '#13262c', 8); if (wayPt) { const a = Math.atan2(wayPt.x - b.x, wayPt.z - b.z), e = Math.min(R - 14, G.dist(wayPt, b)); pt({ x: b.x + Math.sin(a) * e, z: b.z + Math.cos(a) * e }, '#e0481a', 9); } x.translate(c.width / 2, c.width / 2); x.rotate(Math.PI - b.a); x.beginPath(); x.moveTo(0, -15); x.lineTo(9, 11); x.lineTo(-9, 11); x.closePath(); x.fillStyle = '#e0481a'; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke(); x.restore();
}

// the sign for the street you are standing on
const onStreet = { x: 1e9, z: 0 };
function nameStreet(m) {
  onStreet.x = m.x; onStreet.z = m.z; let n = '', d = 5.5; const see = (p, N) => { const e = Math.hypot(p[0] - m.x, p[1] - m.z); if (e < d) { d = e; n = N; } };
  if (Shore.town === 'stonington') G.HARBOR.roads.forEach((r, i) => r.forEach(p => see([p[0] + G.HX, p[1] + G.HZ], (G.HARBOR.names || [])[i])));
  else for (const r of G.SHORES[Shore.town].roads) for (const p of r.p) see(G.outward(G.PORTS[Shore.town], ...p), r.n);
  $('street').hidden = !n; $('street').textContent = n || '';
}
function walkHud(set) {
  const m = Shore.me, n = S.found.length; act = Shore.context(); $('act').hidden = !act; if (act) { set('act-t', act.t); $('act').classList.remove('off'); } $('act2').hidden = $('auto').hidden = true; const J = Shore.job;
  if (J) { set('g-text', J.t); set('g-sub', J.s); $('g-bar').hidden = J.p === null; $('g-fill').style.width = clamp(J.p || 0, 0, 1) * 100 + '%'; } else if (Shore.town !== 'stonington') { const L = G.SIGHTS[Shore.town], k = L.filter(q => S.stamps.includes(q)).length; set('g-text', k >= L.length ? `You’ve seen all of ${G.PORTS[Shore.town].name}` : `See the sights of ${G.PORTS[Shore.town].name}`); set('g-sub', `${k} of ${L.length} stamped`); $('g-bar').hidden = false; $('g-fill').style.width = k / L.length * 100 + '%'; } else {
  set('g-text', n >= G.LOST ? 'The whole town knows you now' : 'Find grandfather’s painted buoys'); set('g-sub', `${n} of ${G.LOST}`); $('g-bar').hidden = false; $('g-fill').style.width = n / G.LOST * 100 + '%'; }
  if (Math.hypot(m.x - onStreet.x, m.z - onStreet.z) > 1.5) nameStreet(m);
  const c = $('mini'), x = c.getContext('2d'), R = 62, s = c.width / (2 * R), P = p => [(p.x - m.x + R) * s, (p.z - m.z + R) * s]; x.save(); x.beginPath(); x.arc(c.width / 2, c.width / 2, c.width / 2, 0, 7); x.clip(); x.fillStyle = '#e0f0ee'; x.fillRect(0, 0, c.width, c.width); offChart(x, m.x, m.z, R, s); x.drawImage(chartBase(), m.x + 800 - R, m.z + 600 - R, 2 * R, 2 * R, 0, 0, c.width, c.width);
  x.strokeStyle = '#fffaf0'; x.lineWidth = 2 * G.HARBOR.street * s * .85; x.lineCap = x.lineJoin = 'round'; for (const r of W.shore.lines || G.HARBOR.roads.map(r => r.map(p => [p[0] + G.HX, p[1] + G.HZ]))) { x.beginPath(); r.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...P({ x: p[0], z: p[1] }))); x.stroke(); }
  const dot = (p, col, r, t) => { let [a, b] = P(p); const d = Math.hypot(a - c.width / 2, b - c.width / 2), e = c.width / 2 - 20; if (d > e) { if (!t) return; a = c.width / 2 + (a - c.width / 2) / d * e; b = c.width / 2 + (b - c.width / 2) / d * e; } x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = col; x.fill(); if (t) { x.fillStyle = '#fff'; x.font = '900 19px "Nunito Sans",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, a, b + 1); } };
  for (const p of Shore.people) dot(p, '#13262c80', 5); for (const q of Shore.marks) dot(q, q.kind === 'bug' ? '#ff5a1f' : '#e89a0c', q.kind === 'bug' ? 8 : 15, q.kind === 'bug' ? '' : '!'); for (const p of W.shore.places) dot(p, S.stamps.includes(p.id) ? '#3f7a4c' : '#b8300f', 14, p.mark || { shop: 'S', cafe: 'H', opera: 'O', library: 'L', crates: 'R', lobster: 'B' }[p.id]); dot(Shore.start, '#1f7480', 14, '⚓'); x.translate(c.width / 2, c.width / 2); x.rotate(Math.PI - m.a); x.beginPath(); x.moveTo(0, -15); x.lineTo(9, 11); x.lineTo(-9, 11); x.closePath(); x.fillStyle = '#e0481a'; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke(); x.restore();
}
// What the thumb means, not what it does: a dead spot in the middle, a wide "straight ahead," and no jitter. a is the angle off straight up, m is how hard.
function thumb(dt) {
  const k = 1 - Math.exp(-dt * 14); touch.sx = lerp(touch.sx || 0, touch.x, k); touch.sy = lerp(touch.sy || 0, touch.y, k); const m = clamp((Math.hypot(touch.sx, touch.sy) - .18) / .62, 0, 1), a = Math.atan2(touch.sx, -touch.sy), A = Math.abs(a), s = .11;
  return { m: m * (2 - m), a: A < s ? 0 : Math.sign(a) * (A - s) * (A < 1.2 ? 1 : 1 + (A - 1.2) / 1.94 * s / (Math.PI - s)) };
}
function stroll(dt) {
  let f = 0, r = 0; if (key.w || key.arrowup) f += 1; if (key.s || key.arrowdown) f -= 1; if (key.d || key.arrowright) r += 1; if (key.a || key.arrowleft) r -= 1; if (touch.on) { const q = thumb(dt); r = Math.sin(q.a) * q.m; f = Math.cos(q.a) * q.m; } Shore.step(dt, r, f, drag.on);
}

// ---------- Driving ----------
let landing = null; function drive(dt) {
  const b = S.boat, H = G.HULLS[S.hull], wx = G.WEATHER[G.skyNow(S)], ws = S.own.oilskins ? (1 + wx.speed) / 2 : wx.speed, mx = H.speed * (G.perk(S, 'coffee') ? 1.05 : 1) * (S.gear.radar ? Math.max(ws, .92) : S.hour > 20 ? ws * .75 : ws) * (S.rush ? 1.1 : 1); let th = 0, st = 0;
  if (key.w || key.arrowup) th += 1; if (key.s || key.arrowdown) th -= 1; if (key.a || key.arrowleft) st += 1; if (key.d || key.arrowright) st -= 1; if (touch.on) { const q = thumb(dt), A = Math.abs(q.a); touch.back = q.m > 0 && A > (touch.back ? 2.3 : 2.75); if (touch.back) { th = -.6 * q.m; st = Math.sin(q.a) * -.4; } else if (q.m > 0) { st = -Math.sign(q.a) * Math.min(1, A / 1.15) * q.m; th = q.m * (1 - .6 * clamp((A - .6) / .8, 0, 1)); } /* ease off to come round tight */ }
  if ((th || st) && auto) { auto = null; toast('You have the helm', 1400); }
  if (auto && auto.back > 0) { auto.back -= dt; th = -1; } // backing off a ledge
  else if (auto) { const t = auto.pts[0], da = ((Math.atan2(t.x - b.x, t.z - b.z) - b.a + 9.42478) % 6.28319) - 3.14159, r = G.dist(t, b); st = clamp(da * 2.6, -1, 1); th = Math.abs(da) > .9 ? .3 : auto.pts.length === 1 ? clamp(r / 40, .22, 1) : 1; if (r < (auto.pts.length === 1 ? 7 : 13)) { auto.pts.shift(); if (!auto.pts.length) { landing = auto.ashore || null; auto = null; if (!landing) toast('You’re there', 1600); } } }
  speed += (th * (th < 0 ? mx * .35 : mx) - speed) * (1 - Math.exp(-dt * (th ? .95 : .75))); turn = lerp(turn, st, 1 - Math.exp(-dt * (touch.on ? 4 : 6))); b.a += turn * dt * ((touch.on ? .65 : .35) + (touch.on ? .55 : .95) * clamp(Math.abs(speed) / 12, 0, 1)) * (S.hull === 2 ? .92 : 1.08) * (speed < -1 ? -1 : 1);
  if (Math.random() < dt * .28) for (const f of window.SEACHART.float) if (f[4] && Math.hypot(f[0] - b.x, f[1] - b.z) < 70) { Snd.play({ b: 'toll', g: 'gong', w: 'whistle' }[f[4]]); break; } // the buoys ring as they roll
  let min; const nx = b.x + Math.sin(b.a) * speed * dt, nz = b.z + Math.cos(b.a) * speed * dt, L = 3.4 + S.hull, s = Math.sign(speed) || 1; min = Math.min(G.depth(nx + Math.sin(b.a) * L * s, nz + Math.cos(b.a) * L * s), G.depth(nx, nz)); for (const q of G.afloat(S).concat(W.life.ledges)) { const d = Math.hypot(b.x - q.x, b.z - q.z), n = Math.hypot(nx - q.x, nz - q.z), r = (q.seals ? 5.4 : 3.6) + L * .5; if (d < r) { b.x += (b.x - q.x) / (d + .01) * dt * 9; b.z += (b.z - q.z) / (d + .01) * dt * 9; if (n < d) min = 0; } } bumpT -= dt;
  if (min < .9) { if (Math.abs(speed) > 5 && bumpT < 0) { Snd.play('bump'); W.shake(.8); G.rushBump(S); if (Math.abs(speed) > 17 && !auto) { const c = Math.min(Math.max(0, S.cash), Math.round(speed * 1.6)); S.cash -= c; S.today.spent += c; toast(`You hit the ledge. ${money(c)} of fiberglass.`, 3000, 'bad'); } bumpT = 1.2; } speed *= -.25; if (auto && auto.tries++ < 6) { const pts = (G.path(b.x, b.z, auto.t.x, auto.t.z) || []).slice(1); auto = pts.length ? Object.assign(auto, { pts, back: .7 + auto.tries * .3 }) : null; } else auto = null; let gx = G.height(b.x + 3, b.z) - G.height(b.x - 3, b.z), gz = G.height(b.x, b.z + 3) - G.height(b.x, b.z - 3), m = Math.hypot(gx, gz) || 1; if (G.depth(b.x, b.z) < 1.6) { b.x -= gx / m * dt * 9; b.z -= gz / m * dt * 9; } }
  else { b.x = clamp(nx, -780, 785); b.z = clamp(nz, -585, 585); if (nx > 785 || nz > 585 || nx < -780) { speed *= .9; if (bumpT < 0) { toast('Open Atlantic. Better turn back.'); bumpT = 4; } } }
}
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; if (document.hidden || gone) return; const go = window.Game.freeze ? 0 : dt; if (fast && go) for (let i = 0; i < 3 && fast && auto && mode === 'sail'; i++) step(go, true); step(go);
}
let slap = 0; function sky(h0) { // what the weather and Rick do while you're out
  if (S.tut !== undefined) return false; const f = G.front(S, S.day), u = G.runOn(S, S.day), hit = h => h0 < h && S.hour >= h, off = G.exposure(S.boat.x, S.boat.z) > .3;
  if (f && hit(f.at - 1.3)) { toast(f.wx === 'gale' ? `The sky’s gone dark to the south. ${off ? 'Time to think about home.' : 'It’s coming.'}` : 'Fog on the horizon, and moving.', 6000, f.wx === 'gale' ? 'bad' : ''); Snd.play('horn'); }
  if (f && hit(f.at)) { if (f.wx === 'gale') { banner('Gale!', off ? 'Get in behind the islands' : 'Stay inside the islands'); Snd.play('horn'); W.shake(.8); } else toast('Here’s the fog. Use the chart.', 5000); }
  if (u && u.last && !S.rick.out && hit(u.rick)) { W.setHeat(S); toast(`Rick’s boats are all over ${u.g.name}. The run is done.`, 5000); }
  if (G.seaTick(S, step.dt, Math.abs(speed) / G.HULLS[S.hull].speed)) { Snd.play('horn'); haul = null; queue = []; S.rush = null; night('swamp'); return true; }
  slap -= step.dt; const k = G.strain(S); if (k > 0 && slap < 0) { slap = .8 + Math.random() * .9; W.shake(.25 + k * .2); Snd.play('splash'); } return false;
}
let shown = null; function showreel(dt) { // the title: a few moments from the game, played by the game (reel.js)
  const v = Reel.step(dt, !$('title').hidden); $('t-shade').style.opacity = v.shade; if (v.card !== shown) { shown = v.card; $('t-catch').className = shown ? 'on' : ''; if (shown) { $('tk-art').innerHTML = lobster(shown); $('tk-t').textContent = shown.what === 'keep' ? 'A keeper' : 'Too small, back she goes'; } }
  W.update(dt, Reel.S, { speed: 0, turn: 0, heat: false, target: null, haul: null, cull: null, race: null, way: null, panel: false, fire: 0, ship: null, wx: 'clear', reel: true, bark() {}, boom() {}, ...v });
}
let played = 0; function step(dt, quiet) { // quiet: move time along without drawing
  if (fast && (!auto || mode !== 'sail' || !calm())) { fast = false; if (auto) toast('Back to normal speed. The sea’s getting up.', 3000); }
  step.dt = mode === 'cull' ? dt * .25 : dt;
  if (mode !== 'title' && mode !== 'menu' && !sent.first_minute && (played += dt) > 60) track('first_minute', null, true);
  coach(dt); if (S.tut !== undefined && S.hour > 11) S.hour = 11;
  if (mode === 'sail' || mode === 'haul' || mode === 'cull') {
    const h0 = S.hour; S.hour += dt / HOUR * (mode === 'cull' ? .25 : 1); if (mode === 'sail') { drive(dt); if (S.rush) raceStep(dt); if (landing) { const id = landing; landing = null; if (mode === 'sail') stepOff(id); } } else { speed *= Math.exp(-dt * 2.4); turn *= .9; }
    if (S.tut === undefined) G.spoil(S, S.hour - h0); if (sky(h0)) return;
    if (h0 < 18.8 && S.hour >= 18.8) { toast('The sun’s going down. Find a wharf and tie up.', 5000); Snd.play('horn'); } if (h0 < 21 && S.hour >= 21) toast('It’s dark. The Coast Guard tows strays in at 10.', 5000, 'bad'); if (S.hour >= 22 && mode === 'sail') return night(true);
    if (haul) { if (haul.swing === undefined) { haul.t += dt / haul.dur; if (haul.odd === 'snag' && haul.hit === null) { haul.base = haul.base || haul.zone; haul.zone = clamp(haul.base + Math.sin(haul.t * 15) * .1, .3, .78); $('w-zone').style.left = haul.zone * 100 + '%'; } haul.creak = (haul.creak || 0) - dt; if (haul.creak < 0) { haul.creak = .22 + Math.random() * .2; Snd.play('creak'); } } else haul.swing += dt / .6; $('w-needle').style.left = Math.min(1, haul.t) * 100 + '%'; const t = haul.trap, b = S.boat, d = G.dist(t, b); if (d > 5) { b.x += (t.x - b.x) / d * dt * 3; b.z += (t.z - b.z) / d * dt * 3; } if (haul.swing === undefined && haul.t >= 1) land(); else if (haul.swing >= 1) finishHaul(); }
    hudT += dt; hud(); sinceSave += dt; if (sinceSave > 15) { sinceSave = 0; if (mode === 'sail') save(); }
  }
  if (mode === 'walk') { const h0 = S.hour; S.hour += dt / HOUR * .35; G.spoil(S, S.hour - h0); stroll(dt); if (h0 < 21 && S.hour >= 21) toast('It’s getting late. Your boat’s at the pier.', 4000); if (S.hour >= 22) { ashore = false; Shore.hush(); return night(false); } hudT += dt; hud(); }
  if (mode === 'show') { showT += dt; if (showT > SHOW) endShow(); }
  if (quiet) return; if (!drag.on) { W.cam.yaw *= Math.exp(-dt * (Math.abs(speed) > 4 ? .9 : 0)); }
  Snd.update(Math.abs(speed), G.WEATHER[G.skyNow(S)].sea, mode === 'sail' || mode === 'haul' || mode === 'cull');
  const m = mode === 'title' ? 'title' : mode === 'show' || mode === 'season' ? 'show' : ashore && Shore.inside && (mode === 'place' || mode === 'play') ? 'place' : ashore ? 'walk' : ['dock', 'report', 'event', 'season'].includes(mode) || (mode === 'chart' && openChart.from === 'dock') ? 'dock' : mode === 'haul' || mode === 'cull' ? 'haul' : 'sail';
  const late = mode === 'report' || mode === 'season' || mode === 'show', hr = S.hour, dy = S.day; if (late) S.hour = mode === 'report' ? 21 : 21.7; if (late && dy > 1) S.day--; if (mode === 'title') return showreel(dt); if (mode === 'launch') return W.update(dt, S, { mode: 'reel', speed: launching(dt), shot: launchShot(), walk: null, turn: 0, bark: () => Snd.play('bark'), boom: () => {} }); W.update(dt, S, { mode: m, walk: ashore ? Shore.view() : null, speed: Math.abs(speed), turn, heat: heat && mode === 'sail' && !S.rush && (S.gear.sounder || S.day <= 2), target: mode === 'sail' ? target : null, haul: haul && { t: haul.t, top: surface(haul), swing: haul.swing, id: haul.trap.id, n: haul.list ? haul.list.length : 0, list: haul.list }, cull: mode === 'cull' ? queue : null, race: S.rush && mode !== 'title' ? S.rush.rick : null, way: mode === 'walk' ? Shore.way || (S.tut !== undefined ? wayPt : null) : mode === 'sail' && !auto ? wayPt : null, wx: mode === 'title' || mode === 'show' || mode === 'season' ? 'clear' : null, panel: mode === 'dock', fire: mode === 'show' ? showT : mode === 'season' ? 5 : S.hour > 20.7 && mode !== 'report' && G.bigDay(S, S.day) === 'showdown' ? 12 : 0, ship: G.cruise(S, S.day), bark: () => Snd.play('bark'), boom: k => Snd.play(k) }); S.hour = hr; S.day = dy;
}

// ---------- Input ----------
const drag = { on: false }, cv = $('sea');
addEventListener('keydown', e => { if (e.target.tagName === 'SELECT') return; const k = e.key.toLowerCase(); Snd.start(); if (e.repeat && ![' '].includes(k)) { key[k] = 1; return; } key[k] = 1;
  if (mode === 'cull') { if (k === 'arrowright' || k === 'd') decide('keep'); else if (k === 'arrowleft' || k === 'a') decide('toss'); else if (k === 'arrowup' || k === 'w') decide('notch'); else return; return e.preventDefault(); }
  if (mode === 'play') { if (k === ' ' || k === 'e' || k === 'enter') { e.preventDefault(); if (!e.repeat) Shore.tap(); } else if (k === 'escape') Shore.quit(); return; } if (mode === 'place') { if (k === 'escape') Shore.leave(); return; }
  if ((k === 'e' || k === ' ') && !e.repeat && (mode === 'sail' || mode === 'haul' || mode === 'walk')) { e.preventDefault(); action(); } else if (k === 'q') second(); else if (k === 'm') mode === 'chart' ? closeChart() : openChart(); else if (k === 'h') heat = !heat; else if (k === 'escape') { if (mode === 'chart') closeChart(); else if (mode === 'rick' || mode === 'menu') sail(); else if (mode === 'sail' || mode === 'walk') menu(); else if (mode === 'dock') leave(); } if (k.startsWith('arrow') && (mode === 'sail' || mode === 'walk')) e.preventDefault(); });
addEventListener('keyup', e => { key[e.key.toLowerCase()] = 0; }); addEventListener('blur', () => { for (const k in key) key[k] = 0; });
cv.addEventListener('pointerdown', e => { Snd.start(); if (mode !== 'sail' && mode !== 'walk') return; cv.setPointerCapture(e.pointerId); if (e.pointerType === 'touch' && e.clientX < innerWidth * .6 && !touch.on) { touch = { on: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }; const s = $('stick'); s.hidden = false; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; $('knob').style.transform = ''; } else { drag.on = true; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; } });
cv.addEventListener('pointermove', e => { if (touch.on && e.pointerId === touch.id) { const R = 60; let x = e.clientX - touch.ox, y = e.clientY - touch.oy; const d = Math.hypot(x, y), far = d - R * 1.3; if (far > 0) { touch.ox += x / d * far; touch.oy += y / d * far; x -= x / d * far; y -= y / d * far; $('stick').style.left = touch.ox + 'px'; $('stick').style.top = touch.oy + 'px'; } /* the circle trails a thumb that wanders off */ const m = Math.max(R, Math.hypot(x, y)); touch.x = x / m; touch.y = y / m; $('knob').style.transform = `translate(${touch.x * 44}px,${touch.y * 44}px)`; } else if (drag.on && e.pointerId === drag.id) { if (ashore) Shore.turn(-(e.clientX - drag.x) * .006); else W.cam.yaw -= (e.clientX - drag.x) * .006; W.cam.pitch = clamp(W.cam.pitch + (e.clientY - drag.y) * .004, -.3, .85); drag.x = e.clientX; drag.y = e.clientY; } });
const up = e => { if (touch.on && e.pointerId === touch.id) { touch = { on: false, x: 0, y: 0 }; $('stick').hidden = true; } if (e.pointerId === drag.id) drag.on = false; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { if (mode === 'sail' || mode === 'walk') { W.cam.zoom = clamp(W.cam.zoom * (1 + e.deltaY * .001), .6, 2.4); e.preventDefault(); } }, { passive: false }); cv.addEventListener('contextmenu', e => e.preventDefault());
function menu() { mode = 'menu'; show('menu'); $('mn-sound').textContent = Snd.on ? 'Sound: on' : 'Sound: off'; const t = S.tut !== undefined; $('mn-tut').hidden = t || !!S.rush; $('mn-ashore').hidden = t || ashore || !!S.rush; $('mn-quit').textContent = t ? 'Leave the tutorial' : 'Save and quit to title'; }
const on = (i, f) => $(i).addEventListener('click', () => { Snd.start(); f(); });
const pick = () => { mode = 'title'; show('length'); const s = store.get(SAVE); $('l-note').hidden = !(s && s.v === 2); };
on('t-continue', resume); on('t-walk', explore); on('mn-ashore', () => { sail(); toTown(); }); on('t-new', () => isNew() ? begin({ mode: 'free', first: true }) : pick()); on('l-short', () => begin({ mode: 'free' })); on('l-long', () => begin({ mode: 'free', days: 30 })); on('l-back', title); on('t-daily', () => begin({ mode: 'daily', seed: Math.abs(G.hash('daily', today())) })); on('t-rival', () => begin({ mode: 'challenge', seed: rival.seed, rival: rival.beat, days: rival.days }));
on('t-learn', learn); on('t-bookb', () => book('title')); on('mn-book', () => book('menu')); on('s-book', () => book('season')); on('bk-back', () => bookFrom === 'title' ? title() : show(bookFrom)); on('mn-tut', learn); on('co-skip', () => lesson()); on('ta-new', pick); on('ta-go', () => { title(); resume(); }); on('ta-home', title);
on('auto', hurry); on('act', action); on('act2', second); on('b-chart', openChart); on('mini', openChart); on('b-menu', menu); on('winch', pull); on('c-keep', () => decide('keep')); on('c-toss', () => decide('toss')); on('c-notch', () => decide('notch'));
on('d-ashore', goAshore); on('d-leave', leave); on('d-chart', openChart); on('d-sleep', () => night(false)); $('d-tabs').addEventListener('click', dockClick); $('d-body').addEventListener('click', dockClick); $('d-body').addEventListener('change', e => { const c = S.crew.find(q => q.id === e.target.dataset.ground); if (c) { c.ground = e.target.value; dock(); save(); } });
on('o-go', race); on('o-no', () => { offer = null; sail(); toast('Rick waves as he goes by.'); }); on('m-close', closeChart); on('m-go', setCourse); $('m-canvas').addEventListener('click', chartClick); for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) $('m-canvas').addEventListener(t, chartDrag); $('m-canvas').addEventListener('wheel', e => { e.preventDefault(); zoomChart(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false }); on('m-in', () => zoomChart(1.7)); on('m-out', () => zoomChart(1 / 1.7)); on('m-me', () => { [view.x, view.y] = Chart.at(S.boat.x, S.boat.z); drawChart(); }); addEventListener('resize', () => { if (mode === 'chart') drawChart(); }); on('r-go', afterReport); on('sh-skip', endShow); on('la-go', launched); on('s-more', () => { if (rep && rep.event) return event(rep.event); morning(); }); on('s-new', pick); on('s-share', challenge); on('mn-back', () => sail()); on('mn-sound', () => { $('mn-sound').textContent = Snd.toggle() ? 'Sound: on' : 'Sound: off'; }); on('mn-quit', () => { mode = ashore ? 'walk' : 'sail'; save(); Snd.race = false; title(); });
on('rk-warn', () => { const r = G.warnRick(S, rivalMenu.id); toast(r === 'moved' ? 'Two half-hitches on his spindle. He took the hint and moved the trap.' : 'You left the knot. He ignored it.', 4000); sail(); }); on('rk-cut', () => { const r = G.cutRick(S, rivalMenu.id); Snd.play('splash'); W.puff(rivalMenu.x, rivalMenu.z); toast(r === 'caught' ? 'Marine Patrol saw that. Fined $400, and people are talking.' : 'Cut loose. He’ll know it was you.', 4500, 'bad'); sail(); }); on('rk-leave', () => sail());
const keep = () => { if (['sail', 'dock', 'walk', 'menu'].includes(mode)) save(); };
// Phones can take the 3D picture away when memory runs short. Save, lighten the load, and come back where you were.
const alive = v => { try { v ? localStorage.setItem('lt2.alive', '1') : localStorage.removeItem('lt2.alive'); } catch (e) { /* private mode */ } }, again = () => { alive(0); try { sessionStorage.setItem('lt2.back', '1'); } catch (e) { /* private mode */ } location.reload(); };
let gone = false, goneT; addEventListener('pagehide', () => { keep(); alive(0); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { keep(); alive(0); } else alive(1); });
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); keep(); gone = true; track('picture_lost'); $('lost').hidden = false; $('lo-go').hidden = true; $('lo-p').textContent = 'Your season is safe. One moment…'; clearTimeout(goneT); goneT = setTimeout(() => { $('lo-p').textContent = 'Your device ran short of memory. Your season is saved.'; $('lo-go').hidden = false; }, 2500); });
cv.addEventListener('webglcontextrestored', () => { clearTimeout(goneT); gone = false; $('lost').hidden = true; W.ease(2); track('picture_back'); }); $('lo-go').addEventListener('click', again);

setTimeout(() => { // let the loading picture paint first
try { W.init(cv); } catch (e) { console.error(e); $('fail').hidden = false; $('load').hidden = true; return; }
Shore.init({ track, toast, banner, show, save, board: aboard, walk, mode: m => { mode = m; } });
{ // the page died last time while it was on screen: start with a lighter picture
  let died = false, back = false; try { died = localStorage.getItem('lt2.alive') === '1'; back = sessionStorage.getItem('lt2.back') === '1'; sessionStorage.removeItem('lt2.back'); } catch (e) { /* private mode */ } if (died || back) W.ease(2); if (died) track('page_died'); alive(1);
  title(); if (back && store.get(SAVE)) resume(); } requestAnimationFrame(t => { last = t; frame(t); $('load').hidden = true; });
window.Game = { get goal() { return goal(); }, chartSpot, view, get S() { return S; }, set S(v) { S = v; }, get mode() { return mode; }, get act() { return act; }, get queue() { return queue; }, get auto() { return auto; }, get speed() { return speed; }, step, goAshore, openDock, leave, night, openChart, sail, begin, title, setTab(t) { tab = t; dock(); }, action, decide, key };
}, 60);
$('lo-bar').style.cssText = 'transform:scaleX(.96);transition-duration:7s';
$('t-more').addEventListener('click', () => $('about').scrollIntoView({ behavior: 'smooth' })); $('ab-go').addEventListener('click', () => ($('t-continue').hidden ? $('t-new') : $('t-continue')).click());
})();
