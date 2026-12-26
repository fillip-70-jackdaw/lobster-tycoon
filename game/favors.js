/* Lobster Tycoon 2 — adventures ashore: one favor a day in every town, and the hunt for the quarry payroll.
   Pay and which favor falls on which day are in sim.js (FAVOR, HUNT). town.js owns the town and calls in here. */
(function () {
'use strict';
const G = window.Sim, Snd = window.Sound, money = G.money, { clamp } = G;

// Who asks, and what they say. Each town has its own errands.
const ASK = {
  stonington: {
    loose: ['Dot', 'Lobsters loose downtown', 'I set the crate down to find my glasses, and it tipped. There’s eight of Mrs. Eaton’s supper walking up the hill, and they’re faster than they look!', 'Mrs. Eaton counted her supper twice.'],
    hot: ['Wendell', 'Chowder run', 'There’s a pot of haddock chowder on the cafe counter for the crate race crew. They’ve been wet since breakfast, and my knee’s gone on strike. It’s no good cold. Run it over, and don’t bounce it off anything.', 'They ate it standing up, dripping.', { from: 'cafe', to: 'crates', what: 'chowder', cold: 'The chowder went cold.' }],
    seek: ['Marguerite', 'The missing paintbrush', 'My best sable brush! I set it down to look at a gull. Give your dog a sniff of this paint rag. She’ll know more than I do.', 'She painted Chowder a small portrait on the spot.', { what: 'the paintbrush' }],
    tail: ['Hattie', 'Follow Slick Rick', 'Rick’s in his good hat, and he keeps looking over his shoulder. Follow him. When he stops, you stop. Don’t let him out of your sight.', ''],
  },
  rockland: {
    loose: ['Gloria', 'Lobsters loose on Main Street', 'Somebody left the lid off the festival tank. Eight of them, headed for the art museum. I’d chase them, but I’d enjoy it too much.', 'Gloria put a brick on the lid.'],
    hot: ['Gloria', 'Butter for the cooker', 'Four hundred lobsters coming out of the cooker in Harbor Park, and not a drop of butter. The diner’s melted a bucket of it. Fetch it over while it’s hot!', 'You got the first claw. Extra butter.', { from: 'diner', to: 'stand_rockland', what: 'the butter', cold: 'The butter set solid.' }],
    seek: ['Gloria', 'Lost keys', 'My keys, dear. House, car and the parade float. Let the dog smell my glove and see what she makes of it.', 'The parade is back on.', { what: 'the keys' }],
  },
  camden: {
    loose: ['Winnie', 'Lobsters loose on the landing', 'The schooner’s supper got out of its crate! Eight of them, going every which way between the tourists.', 'The passengers gave you a round of applause.'],
    hot: ['Winnie', 'The wedding cake', 'There’s a wedding up at the church, and the cake is still at the Chowder House, in the sun. It’s mostly buttercream. Quick and gentle, now.', 'The bride cried. The good kind.', { from: 'chowder', to: 'camchurch', what: 'the cake', cold: 'The cake slid off its plate.' }],
    seek: ['Winnie', 'The wedding ring', 'It was my mother’s ring, and it was on this finger at breakfast. That dog of yours has an honest face. Would she try?', 'Winnie isn’t taking it off again.', { what: 'the ring' }],
  },
  barharbor: {
    loose: ['Beatrice', 'Lobsters loose by the green', 'Ollie’s cart hit a curb, and his lunch special got up and left. Eight of them. A child is naming them, so hurry.', 'Ollie saved you a roll. You didn’t ask which one.'],
    hot: ['Beatrice', 'Ice cream emergency', 'My grandson’s in line at the lobster roll cart, and I promised him three scoops of blueberry from the parlor. In this heat! Run like you mean it.', 'He said thank you with his whole face.', { from: 'icecream', to: 'stand_barharbor', what: 'the ice cream', cold: 'It’s soup in a cone.' }],
    seek: ['Beatrice', 'The lost binoculars', 'My good binoculars! I had an eagle in them, and then I had a muffin. Would your dog have a sniff of the case?', 'The eagle was still there.', { what: 'the binoculars' }],
  },
  matinicus: {
    loose: ['Vera', 'Lobsters loose on the road', 'Tuck’s crate fell off the truck. We’ve one road, and eight lobsters are on it. That counts as traffic.', 'Tuck owes you one. He said so out loud.'],
    hot: ['Vera', 'Pie for the school', 'It’s a birthday at the school, and Tuck has the pie, hot, out at the trap pile. Don’t ask me why. All five of them are waiting. Don’t dawdle.', 'You got a fifth of a slice, which was fair.', { from: 'stand_matinicus', to: 'school', what: 'the pie', cold: 'It’s cold pie now.' }],
    seek: ['Vera', 'The post office key', 'There’s one key to the post office, and I haven’t got it. The mail’s in there, looking at me. Would your dog help?', 'The mail got through.', { what: 'the key' }],
  },
};
// Junie's skiff, in three parts
const JUNIE = [
  ['Junie', 'Lobsters loose downtown', 'I tripped. The crate didn’t make it. There’s eight of Mrs. Eaton’s supper walking up the hill, and they’re faster than they look! She’s paying me for that crate, and I’m saving for a skiff.', 'Mrs. Eaton paid Junie. That makes eleven dollars.'],
  ['Junie', 'Paint for Junie’s skiff', 'I got one! Eleven dollars, and she’s seventy years old, and she’s mine. The Trading Post mixed me some paint, but it skins over in this sun. Could you run it down to the crate race wharf? I’ll hold the brush.', 'She’s orange now. So is Junie.', { from: 'shop', to: 'crates', what: 'the paint', cold: 'The paint skinned over.' }],
  ['Junie', 'The missing oarlock', 'She’s ready. She’s painted. And I’ve lost an oarlock, a brass one, and you can’t row a boat in circles all the way home. Would Chowder smell the other one and have a look?', '', { what: 'the oarlock' }],
];
const sheet = f => f.story ? JUNIE[f.story - 1] : ASK[f.town][f.kind];
const FRIEND = { rockland: ['Gloria', 'had a word at the packing plant. Your contracts pay 50 cents a pound more from now on.'], camden: ['Winnie', 'told every kitchen in Camden about you. Suppers pay a fifth more from now on.'], barharbor: ['Beatrice', 'told the whole pier about you. Bar Harbor pays 8% more from now on.'], matinicus: ['Vera', 'saved you a sheltered mooring. A gale can’t hold you on Matinicus any more.'] };
// The hunt. A made-up story, but every clue leads to a real place.
const TALE = [
  ['The quarry payroll', 'Tucked in a ledger is a letter from 1902: “The granite cutters’ payroll never made the boat. I told them it was robbers. It was me. I couldn’t spend it, and I couldn’t give it back. Follow me, if you’ve got the legs.”', 'Read the letter'],
  ['A tin box behind the falls', 'Wedged in the rocks, just where the letter said: a rusty tin with some old silver dollars and a page in the same hand.', 'Reach behind the water'],
  ['Scratched into the granite', 'Low on the lighthouse wall, where only somebody tying a shoe would see it: an arrow, a date and a few more coins in the crack.', 'Look for the mark'],
  ['Under the boulder', 'You lie flat on the ledge and reach in to the shoulder. There’s an oilcloth packet, dry as the day it went in.', 'Reach underneath'],
  ['The paymaster’s coat', 'The last page is wrapped around a scrap of wool from his coat. Chowder is very interested in it.', 'Let Chowder smell it'],
];
const CLUE = ['Somebody at the Stonington library found an old letter.', 'First clue: “Where a river falls straight into the harbor, underneath the shops.”', 'Second clue: “Walk out on the water, most of a mile, on the same stone my men cut. Knock at the light.”', 'Third clue: “The ice carried it here and forgot it. A thousand people a day lean on it, and none of them look under.”', 'Last clue: “It never left home. Go back to the door where you began, and bring a good nose.”'];

window.Favors = {
  tease(f) { return `${sheet(f)[0]} needs a hand: ${sheet(f)[1][0].toLowerCase() + sheet(f)[1].slice(1)}${f.gale ? '. Double pay in this gale' : ''}`.replace('slick rick', 'Slick Rick').replace('main street', 'Main Street'); },
  start(kit) { // kit: town.js's ground, walls, people and screens
    let job = null, asker = null, moved = [], rnd = Math.random;
    const at = () => kit.now(), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const today = () => { const f = G.favor(at().S, at().town); return f && !f.done ? f : null; };

    // ---------- Finding a way on foot ----------
    const cell = p => { const q = kit.closest(p.x, p.z, 9); return q && [q.x, q.z]; };
    function flood(p) { // how far every reachable spot is, on foot
      const s = cell(p), id = (i, j) => i * 1000 + j, D = new Map(); if (!s) return null; D.set(id(...s), 0); let edge = [s];
      while (edge.length) { const next = []; for (const [i, j] of edge) { const d = D.get(id(i, j)); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, z = j + b, k = id(x, z); if (D.has(k) || !kit.canReach(x, z)) continue; D.set(k, d + 1); next.push([x, z]); } } edge = next; }
      return { D, id, s };
    }
    const open = (x, z, r) => kit.canReach(x, z) && !kit.blocked(x, z, r || .7);
    const clear = (a, b, r) => { const n = Math.ceil(far(a, b) / .5); for (let i = 0; i <= n; i++) if (!open(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n, r)) return false; return true; };
    function route(from, to) { // a smooth walk, corners rounded, one point every half step
      const F = flood(from), e = cell(to); if (!F || !e || !F.D.has(F.id(...e))) return null; const P = [{ x: e[0], z: e[1] }]; let [i, j] = e;
      while (F.D.get(F.id(i, j)) > 0) { const d = F.D.get(F.id(i, j)), n = [[1, 0], [0, 1], [-1, 0], [0, -1]].find(([a, b]) => F.D.get(F.id(i + a, j + b)) === d - 1); i += n[0]; j += n[1]; P.push({ x: i, z: j }); } P.reverse();
      const S = [P[0]]; for (let a = 0; a < P.length - 1;) { let b = Math.min(P.length - 1, a + 45); while (b > a + 1 && !clear(P[a], P[b])) b--; S.push(P[b]); a = b; }
      let R = S; for (let k = 0; k < 3; k++) { const Q = [R[0]]; for (let a = 1; a < R.length - 1; a++) { const m = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }), u = m(R[a], R[a - 1], .24), v = m(R[a], R[a + 1], .24); clear(u, v, .56) ? Q.push(u, v) : Q.push(R[a]); } Q.push(R[R.length - 1]); R = Q; } // never round a corner through a wall
      const out = [], L = R.slice(1).reduce((n, p, k) => n + far(p, R[k]), 0); let left = 0; for (let a = 0; a < R.length - 1; a++) { const d = far(R[a], R[a + 1]); for (; left < d; left += .5) out.push({ x: R[a].x + (R[a + 1].x - R[a].x) * left / d, z: R[a].z + (R[a + 1].z - R[a].z) * left / d }); left -= d; } out.push(R[R.length - 1]); out.len = L; return out;
    }
    function spotAt(from, lo, hi) { // somewhere open, that many steps away
      const F = flood(from), L = []; if (!F) return null; for (const [k, d] of F.D) if (d >= lo && d <= hi) { const x = Math.round((k - F.s[1]) / 1000), z = k - x * 1000; if ([[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].every(([a, b]) => open(x + a, z + b)) && !kit.places().some(p => far(p, { x, z }) < 4)) L.push({ x, z }); }
      return L.length ? L[Math.floor(rnd() * L.length)] : hi < 400 ? spotAt(from, lo * .5, hi * 1.6 + 5) : null;
    }

    // ---------- The four favors ----------
    const KIND = {
      loose() { // eight lobsters, short legs, no plan
        const bugs = []; for (let i = 0; i < 8; i++) { const p = spotAt(asker, 7 + i * 3, 16 + i * 5); if (p) bugs.push({ x: p.x, z: p.z, a: rnd() * 6.28, y: 2, v: 0, go: 0, rest: rnd(), kind: 'bug', n: i }); } const all = bugs.length; let t = 75;
        return { marks: () => bugs, way: () => bugs.slice().sort((a, b) => far(a, at().me) - far(b, at().me))[0], hud: () => ({ t: 'Catch the lobsters', s: `${all - bugs.length} of ${all}. ${Math.ceil(t)} seconds`, p: t / 75 }), step(dt) {
          t -= dt; const me = at().me;
          for (let i = bugs.length - 1; i >= 0; i--) { const b = bugs[i], d = far(b, me);
            if (d < 1.7) { bugs.splice(i, 1); me.cheer = .45; Snd.play('flap'); Snd.play('good'); if (bugs.length) kit.toast(['Got one!', 'Mind the claws.', 'Into the bucket.', 'Not so fast.'][i % 4], 1100, 'good'); continue; }
            const scared = d < 8 && b.rest <= 0; if (scared && b.go <= 0) { b.go = 1.5; b.a = Math.atan2(b.x - me.x, b.z - me.z) + (rnd() - .5) * 1.5; } b.go -= dt; b.rest -= dt; if (b.go <= 0 && b.go > -dt * 1.5 && b.v > 2) b.rest = 1.3; // a dash, then a breather
            const want = b.go > 0 ? 5.6 : b.rest > 0 ? 0 : 1.1; b.v += (want - b.v) * (1 - Math.exp(-dt * 8)); if (b.go <= 0) b.a += Math.sin(t * 1.7 + b.n * 2) * dt * 1.3; const x = b.x + Math.sin(b.a) * b.v * dt, z = b.z + Math.cos(b.a) * b.v * dt; if (open(x, z)) { b.x = x; b.z = z; } else b.a += (b.n % 2 ? 1 : -1) * (1 + rnd()); const g = kit.ground(b.x, b.z); if (g !== null) b.y = g; }
          if (!bugs.length) return finish(1, `All ${all}, with ${Math.ceil(t)} seconds to spare`); if (t <= 0) all - bugs.length >= 3 ? finish((all - bugs.length) / all * .8, `You got ${all - bugs.length} of ${all}. The rest made it to the water`) : fail('They made it back to the water.'); } };
      },
      hot(q) { // against the clock, and don't hit the walls
        const find = id => kit.places().find(p => p.id === id), to = find(q.to), from = find(q.from), R = to && from && route(from, to); if (!R) return null; const limit = Math.max(10, R.len / 9.4 * 1.8 + 4), what = q.what === 'chowder' ? 'the chowder' : q.what; let left = 1, got = false;
        return { marks: () => [], way: () => got ? to : from, len: R.len, hud: () => !got ? { t: `Pick up ${what}`, s: `At ${from.name}. The clock starts when you have it`, p: null } : ({ t: `Get ${what} to ${to.name}`, s: left > .6 ? 'Going fine. Keep moving' : left > .3 ? 'Hurry!' : 'Nearly too late!', p: left }), step(dt, bump) {
          if (!got) { if (far(from, at().me) < 2.7) { got = true; Snd.play('horn'); kit.toast(`You have ${what}. Go!`, 1800, 'good'); } return; } left -= dt / limit; if (bump) { left -= .06; Snd.play('bump'); kit.toast('Careful! You spilled some.', 1300, 'bad'); } if (far(to, at().me) < 2.7) return finish(clamp(left * 1.9 + .1, 0, 1), left > .5 ? 'Delivered in perfect shape' : 'Delivered, just about in one piece'); if (left <= 0) fail(q.cold); } };
      },
      seek(q) { // Chowder leads to the right corner of town, then you search
        const { me, dog } = at(), item = q.spot || spotAt(me, 45, 105); if (!item) return null; const g = kit.ground(item.x, item.z); item.y = g === null ? 2 : g; const near = spotAt(item, 9, 15) || item, lead = route(dog, near); if (!lead) return null; let nosing = false, tick = 0, t = 0;
        return { marks: () => [], lead: () => nosing ? null : lead, way: () => t > 40 ? item : null, hud: () => { const d = far(item, at().me); return nosing ? { t: `Search for ${q.what}`, s: d < 5 ? 'Hot! It’s right here somewhere' : d < 9 ? 'Warm. Her tail’s going' : d < 16 ? 'Cool. Try another way' : 'Cold. You’ve wandered off', p: clamp(1 - d / 20, 0, 1) } : { t: 'Follow Chowder', s: far(dog, at().me) > 9 ? 'She’s waiting for you' : 'She’s got the scent', p: null }; }, step(dt) {
          const d = far(item, at().me); if (!nosing) { if (lead.length < 3 && far(dog, at().me) < 5) { nosing = true; Snd.play('woof'); kit.talk(dog, '(She’s lost it, but it’s close. Look around.)'); } return; }
          if (t < 40 && t + dt >= 40) { Snd.play('woof'); kit.talk(dog, 'Woof! (She’s found it for you.)'); } t += dt; tick -= dt; if (d < 9) dog.happy = Math.max(dog.happy, .3); if (tick < 0 && d < 16) { tick = .25 + d * .09; Snd.play('tap'); } if (d < 1.9) { at().me.cheer = 1.6; dog.happy = 6; finish(1, `You found ${q.what}`); } } };
      },
      tail() { // red light, green light, with a man in a skipper's hat
        const rick = at().people.find(p => p.name === 'Slick Rick'), s = rick && spotAt(asker, 11, 17), e = s && spotAt(s, 85, 120), R = e && route(s, e); if (!R) return null; if (rick.road) moved.push({ p: rick, road: rick.road }); Object.assign(rick, { led: true, road: null, x: s.x, z: s.z, v: 0 }); R.shift(); const all = R.length; let t = 4.5, look = 0, seen = 0, lost = 0;
        return { marks: () => look ? [{ x: rick.x, z: rick.z, y: rick.y, kind: 'eye' }] : [], way: () => null, end() { Object.assign(rick, { led: false, v: 0 }); }, hud: () => ({ t: look ? 'Freeze!' : 'Follow Rick', s: lost > 0 ? 'You’re losing him!' : `${seen ? `He’s noticed you ${seen === 1 ? 'once' : 'twice'}. ` : ''}Stop when he stops`, p: 1 - R.length / all }), step(dt) {
          const me = at().me, d = far(rick, me); t -= dt; const y = kit.ground(rick.x, rick.z); if (y !== null) rick.y = y; const turn = (a, k) => { const q = ((a - rick.a + 9.42478) % 6.28319) - 3.14159; rick.a += clamp(q * (1 - Math.exp(-dt * k)), -dt * 7, dt * 7); };
          if (look) { rick.v = 0; look += dt; if (look > .75) turn(Math.atan2(me.x - rick.x, me.z - rick.z), 7); if (look > 1.15 && !rick.saw && (me.v > 1.6 || d < 5)) { rick.saw = 1; seen++; Snd.play('bad'); if (seen > 2) return fail('“Lost, are we?” Rick tips his hat and goes home the long way.'); kit.talk(rick, seen === 1 ? 'Somebody there? …Must be a gull.' : 'That’s a very large gull.'); } if (look > 2.9) { look = 0; rick.saw = 0; t = 3.2 + rnd() * 3.5; } return; }
          if (t < 0 && R.length > 12) { look = .01; Snd.play('creak'); return; }
          let go = 4.1 * dt; rick.v = 3.4; while (go > 0 && R.length) { const p = R[0], q = far(p, rick), m = Math.min(q, go); if (q > .001) { rick.x += (p.x - rick.x) / q * m; rick.z += (p.z - rick.z) / q * m; } go -= m; if (m >= q - .001) R.shift(); else break; } const h = R[Math.min(3, R.length - 1)]; if (h) turn(Math.atan2(h.x - rick.x, h.z - rick.z), 6);
          lost = d > 27 ? lost + dt : 0; if (lost > 5) return fail('You lost him in the side streets.'); if (!R.length) finish(1 - seen * .25, 'He was meeting a dealer, to sell him your spot on the wharf. You got to the dealer first'); } };
      },
    };
    function finish(q, text) {
      const j = job, { S, town } = at(); stop(); kit.quiet(); if (j.dig) { const n = G.hunt(S, town, 'dig'); Snd.play('big'); kit.banner(`The payroll! ${money(n)}`, 'Gold pieces, in a paymaster’s satchel, under everybody’s feet'); kit.track('hunt_done'); return kit.save(); }
      const f = G.favor(S, town), a = sheet(f), was = G.friend(S, town), n = G.favorDone(S, town, q); Snd.play('big'); if (f.story === 3) { kit.banner('Junie’s boat is in the water', `${money(n)}, and a friend on the bay`); kit.toast('The Eleven Dollars fishes for you now. Pick Junie’s ground on the Captains page.', 6500, 'good'); kit.track('junie_done'); } else kit.banner(`${money(n)}, and a good name`, text + '.'); if (!was && G.friend(S, town)) kit.toast(`${FRIEND[town][0]} ${FRIEND[town][1]}`, 6500, 'good'); else if (town !== 'stonington' && !was) kit.toast(`Help ${FRIEND[town][0]} once more and you’ll have a friend here.`, 4200); if (a[3]) kit.toast(a[3], 4200, 'good'); if (j.kind === 'tail') kit.toast(`The deal fell through. Rick’s out ${money(f.rick)}.`, 4200, 'good'); kit.track('favor_done', { kind: j.kind }); kit.save();
    }
    function fail(text) { const k = job.dig ? 'the hunt' : 'it'; stop(); kit.quiet(); Snd.play('bad'); kit.toast(`${text} You can try ${k} again.`, 4500, 'bad'); }
    function stop() { if (job && job.end) job.end(); if (job && job.lead) kit.heel(); job = null; }
    function begin(kind, q) { stop(); const { S, town } = at(); rnd = G.rng(G.hash(S.seed, 'favor', S.day, town, kind, S.rolls)); job = KIND[kind](q || {}); if (!job) return kit.toast('Not a good time for it. Ask again tomorrow.', 3000); job.kind = kind; Snd.play('horn'); }

    return {
      get job() { return job; }, stop, route,
      hud: () => job ? job.hud() : today() && asker ? { t: `${asker.name} needs a hand`, s: sheet(today())[1], p: null } : null,
      way: () => job ? job.way() : today() && asker ? asker : null,
      lead: () => job && job.lead ? job.lead() : null,
      marks: () => job ? job.marks() : today() && asker ? [{ x: asker.x, z: asker.z, y: asker.y, kind: 'ask' }] : [],
      step(dt, bump) { if (job) job.step(dt, bump); },
      arrive() { // whoever needs a hand waits near the pier
        stop(); for (const { p, road } of moved) { const c = road && road[p.k]; Object.assign(p, { road, v: 0 }, c ? { x: c.x + c.sx * p.dir, z: c.z + c.sz * p.dir } : {}); } moved = []; asker = null; const f = today(), { people, town, start } = at(); if (!f) return; asker = people.find(p => p.name === sheet(f)[0]) || people[0];
        if (town === 'stonington' && asker.road) { const q = kit.closest(38, -115, 9); if (q) { const by = [[2.5, 1], [-2.5, 1], [0, 3], [3, -2], [-3, -2]].map(([a, b]) => kit.closest(q.x + a, q.z + b, 3)).find(s => s && people.every(p => p === asker || far(p, s) > 1.8)) || q; moved.push({ p: asker, road: asker.road }); Object.assign(asker, { road: null, x: by.x, z: by.z, v: 0 }); } }
      },
      prompt() { const f = !job && today(); return f && asker && far(asker, at().me) < 4 ? { id: 'favor', p: asker, t: `Help ${asker.name}` } : null; },
      draw() { const f = today(); if (!f) return null; const a = sheet(f); return { n: a[1], b: `${a[0]} needs a hand. Up to ${money(f.pay)}${f.gale ? ', double in this gale' : ''}.`, h: `<blockquote>“${a[2]}”</blockquote>${kit.button('favor', 'I’ll do it')}` }; },
      go() { const f = today(); if (f) { begin(f.kind, sheet(f)[4]); if (job) kit.track('favor_start', { kind: f.kind }); } },
      list(row, btn) { // for the map
        const { S, town } = at(), f = today(), i = S.hunt || 0; let h = ''; if (S.tut !== undefined) return h; if (f && asker) h += row(sheet(f)[1], `${asker.name} is near the pier. Up to ${money(f.pay)}.`, btn('guide:favor', 'Show me', false, true));
        if (i < G.HUNT.length) h += row('The quarry payroll', CLUE[i], i ? `<span class="muted">${i} of ${G.HUNT.length}</span>` : ''); else h += row('The quarry payroll', 'Found, after all these years.', ''); if (town === 'stonington') h += row('Junie’s skiff', ['Junie is saving up for a boat. Helping out would get it there sooner.', 'Junie found a skiff. It needs work, and so does Junie’s painting.', 'Painted, patched and nearly ready to launch.', 'Launched! The Eleven Dollars fishes for you.'][G.chapter(S)], `<span class="muted">${G.chapter(S)} of 3</span>`); return h ? '<h4>Adventures</h4>' + h + '<h4>Places</h4>' : '';
      },
      hunt(place) { const { S, town } = at(), i = S.hunt || 0; if (!(G.huntAt(S, town, place) || i === 4 && town === 'stonington' && place === 'library')) return ''; const t = TALE[i]; return `<h4>${t[0]}</h4><p class="lead">${t[1]}</p>${kit.button('hunt', t[2])}`; },
      dig(place) { const { S, town } = at(); if ((S.hunt || 0) === 4) { begin('seek', { what: 'the payroll' }); if (job) job.dig = true; return null; } const n = G.hunt(S, town, place); if (n < 0) return null; Snd.play(n ? 'cash' : 'good'); if (!n) kit.track('hunt_start'); return `${n ? `<b>${money(n)} in old silver.</b> ` : ''}${CLUE[S.hunt]}`; },
      get asker() { return asker; },
    };
  },
};
})();
