/* Lobster Tycoon 2 — the tourists: how many are in town, where they stroll and stand, and what they ask. town.js owns the walk; this owns the visitors. */
(function () {
'use strict';
const G = window.Sim, { clamp, lerp } = G, wrap = a => ((a + 9.42478) % 6.28319) - 3.14159;

// How many are about on a fine day. A cruise ship empties itself into Bar Harbor
const MANY = { stonington: 9, rockland: 12, camden: 15, barharbor: 130, matinicus: 2 }, SHIPDAY = 190, FESTIVAL = 26;
const about = (S, town) => { const h = S.hour, big = G.bigDay(S, S.day), n = town === 'barharbor' && G.cruise(S, S.day) ? SHIPDAY : town === 'stonington' && big === 'festival' ? FESTIVAL : MANY[town]; return Math.max(town === 'matinicus' ? 1 : 3, Math.round(n * (h < 6.5 ? .3 : h < 8 ? .7 : h < 20 ? 1 : h < 22 ? .6 : .25) * (G.weatherOn(S, S.day) === 'gale' ? .4 : 1))); };

const FROM = ['Ohio', 'New Jersey', 'Connecticut', 'Florida', 'Texas', 'Iowa', 'Arizona', 'Pennsylvania', 'Kansas', 'Quebec', 'Nebraska', 'Massachusetts', 'Nevada', 'Michigan'];
// What they ask, and what you say back
const ANY = [
  ['What time do you turn the tide off?', 'About six. Twice a day, if we remember.'],
  ['Have you lived here your whole life?', 'Not yet.'],
  ['Is that the real ocean?', 'It’s a loaner. The real one’s being cleaned.'],
  ['How much does this island weigh?', 'With you folks on it, or in the winter?'],
  ['At what age does a deer turn into a moose?', 'Sixteen. Then it gets its license.'],
  ['Do the lobsters come out red?', 'Only when they’re embarrassed. Or cooked.'],
  ['What do you people do all winter?', 'We talk about you.'],
  ['Which beach has the warm water?', 'Florida.'],
  ['Are those buoys for decoration?', 'Yes. The traps under them are to hold down the ropes.'],
  ['Is the fog included?', 'No charge. It’s when it lifts that we send a bill.'],
  ['Can we get a lobster without the claws? For the kids.', 'You go ahead and ask him.'],
  ['Why did somebody let the water out of the harbor?', 'We’re looking for my keys.'],
  ['Who paints all these rocks to look so natural?', 'My cousin. He’s only got the one shade.'],
  ['Does this road go to Canada?', 'It’s never left, that I’ve seen.'],
  ['Do the seagulls belong to anybody?', 'They’re yours now. No returns.'],
  ['What’s the Wi-Fi password?', 'It’s “talk to each other.” All lowercase.'],
  ['Do you know a fisherman named Bob?', 'I know nine. Is he the one with the boat?'],
  ['Where’s a good place the tourists don’t know about?', 'I’ll tell you in October.'],
  ['Is it always this pretty?', 'No. In the spring there’s mud on it.'],
  ['Are you a real fisherman?', 'Smell the coat.'],
];
const KIDS = [
  ['Are you a pirate?', 'Only on weekends.'], ['Is your dog in charge?', 'She thinks so. Don’t tell her.'], ['Do lobsters have grandmas?', 'Big ones.'], ['Do you know any mermaids?', 'Just the one. She owes me money.'],
  ['Why are you wearing a raincoat? It’s sunny.', 'Give it ten minutes.'], ['Have you ever been bitten by a shark?', 'Pinched by supper. It’s worse.'], ['Can I name a lobster?', 'Name him Butter.'],
];
const HERE = {
  stonington: [
    ['We drove to Stonington for the submarines. Where are they?', 'That’s Stonington, Connecticut. You overshot by about three hundred miles.'],
    ['Is there a mall near here?', 'There’s The Galley. It’s got two kinds of cheese.'],
    ['What’s all that granite for?', 'Holding up the harbor. Please don’t take any.'],
    ['Is the Opera House doing any opera?', 'Wendell sang once. We bought new curtains.'],
    ['Which one of these boats is the ferry back?', 'You drove here. Over the bridge.'] ],
  rockland: [
    ['The sign on that roof says EAT. Do we need a reservation?', 'It’s a sculpture. The food’s down the street.'],
    ['Is there a shuttle to the end of the breakwater?', 'There’s one leaving now. It’s your feet.'],
    ['Is that cooker really the world’s largest?', 'Nobody’s come back with a bigger one.'],
    ['Do they turn the lighthouse off when it’s not in use?', 'It’s a night job. Let it sleep.'] ],
  camden: [
    ['Does the schooner have Wi-Fi?', 'It has wind.'],
    ['Who turns the waterfall on in the morning?', 'The river. It’s a volunteer.'],
    ['Where’s the engine on that sailboat?', 'You’re looking at it. It’s the white flappy part.'],
    ['Can you see the ocean from up on Mount Battie?', 'On a clear day you can see the parking lot, too.'],
    ['Is this the town from the movie?', 'Everybody in it is.'] ],
  barharbor: [
    ['We parked on the sandbar. It’ll be fine, right?', 'What time did you park?'],
    ['Which mountain is the Cadillac? Do they rent them?', 'It’s the one with the parking lot on top.'],
    ['What time is the five o’clock sunrise?', 'A little after you give up and go back to bed.'],
    ['Am I saying it right? “Bah Hahbah”?', 'Perfect. Now try it without the elbows.'],
    ['Where do they keep the park at night?', 'They fold it up and put it in Ellsworth.'],
    ['Does the ship know I’m not on it?', 'It’s about to have a very quiet dinner.'],
    ['What time do they feed the whales?', 'They’re from around here. They cook for themselves.'],
    ['Is lobster ice cream made with real lobster?', 'Yes. And real regret.'],
    ['Can I get the lobster roll without lobster?', 'That’s a hot dog bun. Four dollars.'],
    ['Which bar is Bar Harbor named after?', 'That one, out in the water. It closes at high tide.'] ],
  matinicus: [
    ['When’s the next ferry?', 'Which month?'],
    ['Where’s the gift shop?', 'You’re leaning on it. Traps are twenty-five dollars.'],
    ['We only came for lunch. Is there a restaurant?', 'There’s a pie. Be nice to it.'],
    ['Is there a taxi?', 'There’s a truck. It’s got opinions.'] ],
};

window.Crowd = {
  start(kit) { // kit: town.js's ground, talk bubble and toasts
    let list = [], runs = [], town = '', key = '', deck = [], kids = [], asking = null, cool = 0, r = Math.random; const kept = {};
    const shuffle = L => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
    const line = p => { if (p.kid) { if (!kids.length) kids = shuffle(KIDS.slice()); return kids.pop(); } if (!deck.length) { const own = shuffle(HERE[town].slice()), any = shuffle(ANY.slice()); while (own.length || any.length) { if (any.length) deck.unshift(any.pop()); if (own.length) deck.unshift(own.pop()); } } return deck.pop(); }; // the town's own questions come up first
    const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

    // Stretches of sidewalk you can really walk, one for each side of each street
    function pave(walks) {
      runs = []; for (const R of walks) for (const side of [-1, 1]) { let run = []; const end = () => { if (run.length > 5) runs.push(run); run = []; }; for (const c of R) { const l = Math.hypot(c.sx, c.sz) || 1, nx = c.sx / l * side, nz = c.sz / l * side, x = c.x + c.sx * side, z = c.z + c.sz * side; if (kit.canReach(x, z) && kit.canReach(x + nx * .5, z + nz * .5) && kit.canReach(x - nx * .6, z - nz * .6)) { const q = run[run.length - 1]; if (q && Math.hypot(q.x - x, q.z - z) > 6) end(); run.push({ x, z, nx, nz }); } else end(); } end(); }
    }
    function visitor(o) { const kid = o.kid || false; return { v: 0, a: r() * 6.28, y: 2.7, look: Math.floor(r() * 12), shirt: Math.floor(r() * 12), legs: Math.floor(r() * 6), skirt: r() < .4, pack: !kid && r() < .3, size: kid ? .62 + r() * .14 : .94 + r() * .12, t: r() * 9, seed: r() * 40, talk: 0, snap: 0, hold: '', kid, name: kid ? 'A small tourist' : `A visitor from ${FROM[Math.floor(r() * FROM.length)]}`, ...o }; }
    function gather(S) { // who's in town today
      const { places, start } = kit.now(), n = about(S, town); list = []; asking = null; const add = o => { const p = visitor(o); p.y = kit.level(p.x, p.z) || 2.7; list.push(p); return p; }, clear = (x, z, d) => list.every(p => Math.hypot(p.x - x, p.z - z) > d) && places.every(p => Math.hypot(p.x - x, p.z - z) > 2.3) && Math.hypot(start.x - x, start.z - z) > 3.5, room = m => list.length < n * m;
      // a line for the lobster rolls
      const cart = town === 'barharbor' && places.find(p => p.id === 'stand_barharbor'); if (cart) { let a = cart.f, x = cart.x + Math.cos(cart.f) * 1.9, z = cart.z - Math.sin(cart.f) * 1.9, len = Math.min(13, Math.round(n * .09)); for (let i = 0; i < len; i++) { if (i) { const t = [0, .6, -.6, 1.3, -1.3, 2, -2].map(e => a + e).find(e => { const X = x + Math.sin(e) * 1.25, Z = z + Math.cos(e) * 1.25; return kit.canReach(X, Z) && list.every(p => Math.hypot(p.x - X, p.z - Z) > 1); }); if (t === undefined) break; a = lerp(a, t, .8); x += Math.sin(t) * 1.25; z += Math.cos(t) * 1.25; } add({ x, z, a: i ? a + Math.PI : Math.atan2(cart.bx - x, cart.bz - z), still: 1, line: 1, kid: i % 5 === 3 }); } }
      // people taking pictures of the sights, and out along the landing
      for (let k = 0; k < 4; k++) for (const p of shuffle(places.slice())) { if (!room(.42) || p.id === 'stand_barharbor') continue; if (r() < .35) continue; const e = r() * 6.28, d = 3 + r() * 4, x = p.x + Math.sin(e) * d, z = p.z + Math.cos(e) * d; if (!kit.canReach(x, z) || !clear(x, z, 1.3)) continue; const at = Math.atan2(p.bx - x, p.bz - z), sweet = p.id === 'icecream' || p.id === 'cafe'; add({ x, z, a: at, still: 1, hold: sweet ? 'cone' : r() < .65 ? 'phone' : '', kid: r() < .15 }); }
      for (let i = 0; i < 160 && room(.58); i++) { const e = r() * 6.28, d = 6 + r() * 26, x = start.x + Math.sin(e) * d, z = start.z + Math.cos(e) * d; if (!kit.canReach(x, z) || !clear(x, z, 1.4)) continue; add({ x, z, still: 1, hold: r() < .4 ? 'phone' : r() < .4 ? 'cone' : '', kid: r() < .2 }); }
      // and everybody else, strolling: thickest near the water and the sights
      const main = town === 'barharbor' && places.find(p => p.id === 'green'), busy = c => { if (!main) return 0; const X = main.x - start.x, Z = main.z - start.z, u = clamp(((c.x - start.x) * X + (c.z - start.z) * Z) / (X * X + Z * Z), 0, 1.15); return 2.2 * Math.exp(-(((c.x - start.x - X * u) ** 2 + (c.z - start.z - Z * u) ** 2) / 250)); }; // Main Street, from the pier up to the green
      const spots = runs.flatMap(run => run.map((c, k) => ({ run, k, w: Math.exp(-Math.hypot(c.x - start.x, c.z - start.z) / 60) + .9 * Math.exp(-Math.min(...places.map(q => Math.hypot(c.x - q.x, c.z - q.z))) / 14) + .02 + busy(c) }))), sum = spots.reduce((a, s) => a + s.w, 0);
      while (spots.length && list.length < n) { let u = r() * sum, s = spots[0]; for (const q of spots) { u -= q.w; if (u <= 0) { s = q; break; } } const c = s.run[s.k], dir = r() < .5 ? 1 : -1, lane = main && r() < .38 ? -1.2 - r() * 1.6 : -.3 + r() * .6, pace = 1.1 + r() * .9, p = add({ x: c.x + c.nx * lane, z: c.z + c.nz * lane, run: s.run, k: s.k, home: s.k, dir, lane, pace, wait: r() < .3 ? r() * 6 : 0, hold: r() < .16 ? 'cone' : '' }); const m = r() < .5 ? 1 + (r() < .35) : 0; for (let i = 0; i < m && list.length < n; i++) add({ x: p.x + r() - .5, z: p.z + r() - .5, with: p, off: i ? [-.1, -1.05] : [.85, -.15], kid: i > 0 || r() < .3, hold: r() < .15 ? 'cone' : '' }); }
    }
    function arrive() { // each day brings a new crowd; walking back into town the same hour finds the same one
      const { S, walks } = kit.now(), id = kit.now().town, k = [id, S.seed, S.day, Math.floor(S.hour / 4)].join(); if (id !== town) { town = id; deck = []; if (!kept[id]) { pave(walks); kept[id] = runs; } runs = kept[id]; } if (k !== key) { key = k; r = G.rng(G.hash(S.seed, 'crowd', S.day, id, Math.floor(S.hour / 4))); gather(S); r = Math.random; } asking = null; cool = 3.5;
    }
    const turn = (p, a, dt, s) => { p.a += wrap(a - p.a) * Math.min(1, dt * s); };
    function step(dt) {
      const { S, me, start, places, quiet } = kit.now(); cool = Math.max(0, cool - dt);
      for (const p of list) {
        p.talk = Math.max(0, p.talk - dt); p.snap = Math.max(0, p.snap - dt); const d = near(p, me), y = kit.level(p.x, p.z); if (y) p.y += (y - p.y) * Math.min(1, dt * 8);
        if (d < .95 && d > .01) { const x = me.x + (p.x - me.x) / d, z = me.z + (p.z - me.z) / d; if (kit.canReach(x, z)) { p.x += (x - p.x) * Math.min(1, dt * 9); p.z += (z - p.z) * Math.min(1, dt * 9); } } // they step out of your way
        if (asking && asking.p === p || p.talk > 0 || p.snap > 0) { p.v = 0; turn(p, Math.atan2(me.x - p.x, me.z - p.z), dt, 6); continue; } if (p.still) { if (p.a0 === undefined) p.a0 = p.a; turn(p, p.a0, dt, 3); continue; }
        if (p.with) { const q = p.with, s = Math.sin(q.a), c = Math.cos(q.a), x = q.x + c * p.off[0] + s * p.off[1], z = q.z - s * p.off[0] + c * p.off[1], e = Math.hypot(x - p.x, z - p.z), m = Math.min(e, dt * Math.min(3.4, q.v + e * 1.2)); if (e > .06) { p.x += (x - p.x) / e * m; p.z += (z - p.z) / e * m; } p.v = lerp(p.v, dt > 0 ? m / dt : 0, Math.min(1, dt * 6)); if (p.v > .3) turn(p, e > .7 ? Math.atan2(x - p.x, z - p.z) : q.a, dt, 6); else p.v = 0; continue; }
        if (p.wait > 0) { p.wait -= dt; p.v = 0; continue; } const c = p.run[p.k], x = c.x + c.nx * p.lane, z = c.z + c.nz * p.lane, e = Math.hypot(x - p.x, z - p.z);
        if (e < .7) { p.k += p.dir; if (!p.run[p.k] || Math.abs(p.k - p.home) > 22) { p.dir *= -1; p.k = clamp(p.k + p.dir, 0, p.run.length - 1); } if (Math.random() < .05) p.wait = 2 + Math.random() * 6; continue; }
        const s = Math.sin(p.a), o = Math.cos(p.a); let v = p.pace; for (const q of list) { if (q === p || q.with === p) continue; const X = q.x - p.x, Z = q.z - p.z; if (Math.abs(X) > 1.4 || Math.abs(Z) > 1.4) continue; const f = X * s + Z * o, g = X * o - Z * s; if (f > 0 && f < 1.3 && Math.abs(g) < .55) { if (Math.cos(q.a - p.a) > .3 && q.v > 0) v = Math.min(v, q.v * .9); else { const w = kit.canReach(p.x - o * Math.sign(g || 1) * .8, p.z + s * Math.sign(g || 1) * .8) ? dt * 1.1 : 0; p.x -= o * Math.sign(g || 1) * w; p.z += s * Math.sign(g || 1) * w; } } } // slow behind somebody, sidestep somebody coming
        p.v = v; turn(p, Math.atan2(x - p.x, z - p.z), dt, 5); p.x += (x - p.x) / e * Math.min(e, v * dt); p.z += (z - p.z) / e * Math.min(e, v * dt);
      }
      if (asking) { asking.t -= dt; if (asking.t <= 0 || near(asking.p, me) > 9 || quiet) { asking = null; cool = 9; } }
      else if (!cool && !quiet && near(me, start) > 9 && S.tut === undefined && places.every(p => near(p, me) > 3.4)) { let best = null, m = 5; for (const p of list) { const d = near(p, me); if (d < m && !p.asked && (p.x - me.x) * Math.sin(me.yaw) + (p.z - me.z) * Math.cos(me.yaw) > d * .45) { m = d; best = p; } } if (best) ask(best); else cool = .4; }
    }
    function ask(p) { const [q, a] = line(p); p.asked = true; asking = { p, a, t: 9 }; p.talk = 3; kit.talk(p, q); }
    function answer() { // you, dry as toast
      if (!asking) return; const { p, a } = asking, { S, me } = kit.now(); asking = null; cool = town === 'barharbor' ? 9 : 13; p.snap = 3.2; me.name = 'You'; kit.talk(me, a);
      const T = S.town.guide = S.town.guide && S.town.guide.day === S.day ? S.town.guide : { day: S.day, n: 0 }; if (++T.n === 3) { S.rep = Math.min(100, S.rep + 1); kit.toast('Three tourists answered. You’re in somebody’s vacation slideshow. +1 reputation', 4200, 'good'); kit.track('guide_done'); kit.save(); }
    }
    return {
      arrive, step, answer, ask, get list() { return list; }, get asking() { return asking && asking.p; }, ANY, KIDS, HERE, about,
      hush() { asking = null; cool = Math.max(cool, 4); },
      prompt() { const { me } = kit.now(); return asking && near(asking.p, me) < 7 ? { id: 'answer', p: asking.p, t: 'Answer' } : null; },
      closest() { const { me, quiet } = kit.now(); if (quiet || asking) return null; let b = null, m = 2.2; for (const p of list) { const d = near(p, me); if (d < m && !p.asked) { m = d; b = p; } } return b && { id: 'visitor', p: b, t: b.kid ? 'Talk to the kid' : 'Talk to the tourist' }; },
    };
  },
};
})();
