/* Lobster Tycoon — going ashore: walking, townsfolk, shops and games. main.js owns the screen; this owns the town. */
(function () {
'use strict';
const G = window.Sim, W = window.World, Snd = window.Sound, $ = id => document.getElementById(id), { clamp, lerp } = G, money = G.money, HB = G.HARBOR;
const wrap = a => ((a + 9.42478) % 6.28319) - 3.14159;
let api, S, me = null, people = [], dog, lost = [], reach = null, here = null, say = null, at = null, place = '', game = null, raf = 0;
const START = { x: 47, z: -84 };

// ---------- Where you can walk ----------
function ground(x, z, y) {
  for (const d of W.shore.decks) { const a = x - d.x, b = z - d.z; if (Math.abs(a * d.c - b * d.s) < d.w && Math.abs(a * d.s + b * d.c) < d.d && (y === undefined || d.y - y < 1.75)) return d.y; }
  const h = G.height(x, z); return h > .7 && (y === undefined || h - y < 1.75) ? h : null;
}
const blocked = (x, z, r) => [W.shore.solids, W.shore.wharf].some(L => L.some(q => { const a = x - q.x, b = z - q.z; return Math.abs(a) < q.r && Math.abs(b) < q.r && Math.abs(a * q.c - b * q.s) < q.w + r && Math.abs(a * q.s + b * q.c) < q.d + r; }));
function survey() { // every step you can take from the pier, on a two-foot grid
  if (reach) return reach; reach = new Map(); const id = (i, j) => i * 1000 + j, y0 = ground(START.x, START.z), todo = [[Math.round(START.x), Math.round(START.z), y0]]; reach.set(id(todo[0][0], todo[0][1]), y0);
  while (todo.length) { const [i, j, y] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, z = j + b, k = id(x, z); if (reach.has(k) || x < -115 || x > 205 || z < -255 || z > -60) continue; const h = ground(x, z, y); if (h === null || blocked(x, z, .55)) continue; reach.set(k, h); todo.push([x, z, h]); } }
  return reach;
}
const canReach = (x, z) => survey().has(Math.round(x) * 1000 + Math.round(z));
function closest(x, z, far) { for (let r = 0; r < (far || 14); r += .8) for (let a = 0; a < 6.28; a += r ? Math.min(1, 1 / r) : 7) { const i = Math.round(x + Math.cos(a) * r), j = Math.round(z + Math.sin(a) * r); if (canReach(i, j)) return { x: i, z: j, y: survey().get(i * 1000 + j) }; } return null; }

// ---------- Who lives here ----------
const tomorrow = () => G.WEATHER[G.weatherOn(S.seed, S.day + 1)].name.toLowerCase();
const bestPort = g => Object.keys(G.PORTS).sort((a, b) => G.price(S, b, g) - G.price(S, a, g))[0];
const bestGrounds = () => G.GROUNDS.slice().sort((a, b) => G.groundQuality(S, b.id) - G.groundQuality(S, a.id));
const FOLK = [
  { name: 'Hattie', hat: 'watch', coat: '#8a4f7d', legs: '#3d4a57', hair: '#d8d2c6', lines: [() => `My knee says ${tomorrow()} tomorrow. The knee has never been wrong.`, () => 'I’ve lived here eighty-one years. I’m still from away. My mother was born in Bangor.', () => 'You’ve got your grandfather’s walk. Sort of downhill, both ways.'] },
  { name: 'Wendell', hat: 'cap', coat: '#4c6b4a', legs: '#57503f', hair: '#8d8579', lines: [() => `Selects are fetching $${G.price(S, bestPort('select'), 'select').toFixed(2)} in ${G.PORTS[bestPort('select')].name}. I’d go myself, but the truck’s got a feeling about hills.`, () => 'You can’t get there from here. You’d have to start someplace else.', () => 'Fog so thick last week I shingled the barn and went twelve feet past the roof.'] },
  { name: 'Junie', hat: 'hair', coat: '#e0a02e', legs: '#34566d', hair: '#7a4024', lines: [() => `I heard ${bestGrounds()[0].name} is crawling right now. You didn’t hear it from me.`, () => 'I’m saving for my own skiff. I have eleven dollars and a bucket.', () => 'I did forty-one crates in the crate race. Nobody saw it. But I did.'] },
  { name: 'Father Tim', hat: 'hair', coat: '#2a2e33', legs: '#22272b', hair: '#b9b2a6', lines: [() => 'I bless the fleet every June. Rick asked for a second coat.', () => `Reputation’s like bait, friend. Takes a week to build and one hot day to turn. Yours is ${S.rep > 55 ? 'holding up nicely' : S.rep > 20 ? 'coming along' : 'a work in progress'}.`] },
  { name: 'Dot', hat: 'watch', coat: '#c23a5a', legs: '#4a3b52', hair: '#efe9dc', lines: [() => 'There are painted buoys all over town. Your grandfather hid one every year for his birthday. Never said why.', () => 'Knitting trap heads. Two hundred down, and I’ve only strangled the cat once.'] },
  { name: 'Emmett', hat: 'cap', coat: '#7b7466', legs: '#3f4a55', hair: '#5d4a38', lines: [() => 'Notch the egg-bearing females and throw them back. That’s why there’s still a fishery to complain about.', () => `Quarry’s been blasting on Crotch Island all morning. Shook my ${S.day % 2 ? 'coffee' : 'teeth'} right off the counter.`] },
  { name: 'Priya', hat: 'hair', coat: '#2f7f8a', legs: '#c9b79a', hair: '#22201f', skin: '#a9714b', lines: [() => 'I came for a weekend nine years ago. I’m still looking for a parking space to leave from.', () => 'The Opera House does a tall-tale contest. Read the room, then lie accordingly.'] },
  { name: 'Slick Rick', hat: 'skipper', coat: '#7a3fb0', legs: '#22272b', hair: '#3b2a4a', lines: [() => S.rick.out ? 'Insurance is a growth business. I’m fine. I’m FINE.' : `Look who’s ashore. I’m worth ${money(S.rick.cash)}, in case you were counting. I was.`, () => 'I don’t lose races. I let people arrive first.', () => 'Nice boat. Did it come with the holes?'] },
  { name: 'Ansel', hat: 'watch', coat: '#34566d', legs: '#6b5a45', hair: '#94703f', lines: [() => 'Tap right as the trap breaks the surface. My wife does it by smell.', () => 'Candlepins are the only honest bowling. Skinny pins, a small ball and nobody’s ever been perfect.'] },
  { name: 'Marguerite', hat: 'hair', coat: '#f0ebe0', legs: '#8a5a5f', hair: '#4a3328', skin: '#c98f6a', lines: [() => 'I paint the harbor every morning. Today it was mostly gulls again.', () => 'Six colors of granite in that seawall. Count them. I’ll wait.'] },
];
const SPOTS = [[-103, 6], [-62, 6], [-52, -34], [2, -46], [36, -52], [66, -20], [100, -10], [22, 47], [-46, 30], [-90, 32]]; // grandfather's lost buoys, roughly
function populate() {
  const R = HB.roads.filter(r => r.length > 5 && r.some(p => p[0] > -100 && p[0] < 70 && p[1] > -45)).map(r => r.map(p => ({ x: p[0] + G.HX, z: p[1] + G.HZ })).filter(p => canReach(p.x, p.z) && p.z > -215)).filter(r => r.length > 4), rnd = G.rng(77);
  people = FOLK.map((f, i) => { const road = R[i % R.length], k = Math.floor(rnd() * road.length), p = road[k]; return { ...f, road, k, dir: rnd() < .5 ? 1 : -1, x: p.x, z: p.z, y: 0, a: rnd() * 6, v: 0, wait: rnd() * 5, talk: 0, cheer: 0, n: 0, pace: 1.6 + rnd() * .9 }; });
  // somebody to meet as soon as you're up the pier
  const near = closest(38, -115), j = people.find(p => p.name === 'Junie'); if (near) Object.assign(j, { road: null, x: near.x, z: near.z, a: .6 });
  dog = { x: START.x + 1, z: START.z - 6, y: 2.97, a: 0, v: 0, happy: 0, on: false };
  lost = SPOTS.map(([x, z], i) => { const p = closest(x + G.HX, z + G.HZ, 40); return { i, x: p.x, z: p.z, y: p.y }; });
  for (const p of W.shore.places) { if (!canReach(p.x, p.z)) { const q = closest(p.x, p.z, 9); if (q) { p.x = q.x; p.z = q.z; } } p.y = ground(p.x, p.z) || 2; }
}

// ---------- Walking ----------
function enter(state) { S = G.ashore(state); if (!people.length) populate(); me = { ...START, y: 2.97, a: Math.PI, yaw: Math.PI, v: 0, cheer: 0 }; here = null; W.cam.yaw = 0; W.cam.pitch = 0; for (const q of lost) q.got = S.found.includes(q.i); if (dog.on) { dog.x = me.x + 1.4; dog.z = me.z + 1; } }
function step(dt, right, fwd, steady) {
  const m = Math.hypot(right, fwd), top = 9.4 * (G.perk(S, 'coffee') ? 1.12 : 1); let want = 0;
  if (m > .15) { const a = Math.atan2(Math.sin(me.yaw) * fwd - Math.cos(me.yaw) * right, Math.cos(me.yaw) * fwd + Math.sin(me.yaw) * right); want = top * Math.min(1, m); me.a += wrap(a - me.a) * (1 - Math.exp(-dt * 12)); const da = wrap(a - me.yaw); if (!steady && Math.abs(da) < 2.5) me.yaw += clamp(da, -1, 1) * dt * 1.7; }
  me.v = lerp(me.v, want, 1 - Math.exp(-dt * 9)); me.cheer = Math.max(0, me.cheer - dt);
  if (me.v > .05) {
    const nx = me.x + Math.sin(me.a) * me.v * dt, nz = me.z + Math.cos(me.a) * me.v * dt, stuck = blocked(me.x, me.z, .45), ok = (x, z) => ground(x, z, me.y) !== null && (stuck || !blocked(x, z, .45));
    if (ok(nx, nz)) { me.x = nx; me.z = nz; } else if (ok(nx, me.z)) me.x = nx; else if (ok(me.x, nz)) me.z = nz; else me.v *= .5;
  }
  const g = ground(me.x, me.z, me.y); if (g !== null) me.y = lerp(me.y, g, 1 - Math.exp(-dt * 14));
  for (const p of people) {
    p.talk = Math.max(0, p.talk - dt); const d = Math.hypot(p.x - me.x, p.z - me.z); p.y = ground(p.x, p.z) || p.y || 2;
    if (d < 4.2 || !p.road) { p.v = 0; if (d < 7) p.a += wrap(Math.atan2(me.x - p.x, me.z - p.z) - p.a) * dt * 5; continue; } if (p.wait > 0) { p.wait -= dt; p.v = 0; continue; }
    const t = p.road[p.k], e = Math.hypot(t.x - p.x, t.z - p.z); if (e < .6) { p.k += p.dir; if (p.k < 0 || p.k >= p.road.length) { p.dir *= -1; p.k += p.dir * 2; } if (Math.random() < .06) p.wait = 2 + Math.random() * 5; continue; }
    p.v = p.pace; p.a += wrap(Math.atan2(t.x - p.x, t.z - p.z) - p.a) * dt * 6; p.x += (t.x - p.x) / e * p.v * dt; p.z += (t.z - p.z) / e * p.v * dt;
  }
  { const d = Math.hypot(dog.x - me.x, dog.z - me.z); dog.happy = Math.max(0, dog.happy - dt); if (dog.on && d > 2.4) { dog.v = lerp(dog.v, Math.min(12, 2 + d * 1.5), dt * 5); dog.a += wrap(Math.atan2(me.x - dog.x, me.z - dog.z) - dog.a) * dt * 8; dog.x += (me.x - dog.x) / d * dog.v * dt; dog.z += (me.z - dog.z) / d * dog.v * dt; } else { dog.v = lerp(dog.v, 0, dt * 8); if (d < 6) dog.a += wrap(Math.atan2(me.x - dog.x, me.z - dog.z) - dog.a) * dt * 4; } const h = ground(dog.x, dog.z, dog.y); if (h !== null) dog.y = lerp(dog.y, h, Math.min(1, dt * 12)); }
  for (const q of lost) if (!q.got && Math.hypot(q.x - me.x, q.z - me.z) < 1.9) { q.got = true; G.findBuoy(S, q.i); me.cheer = 1.4; if (S.found.length === G.LOST) { Snd.play('big'); api.banner('All ten buoys', '“For whoever keeps the boat.” Your buoys are gold now.'); } else { Snd.play('cash'); api.toast(`One of grandfather’s buoys! $25 tucked inside. ${S.found.length} of ${G.LOST} found.`, 3800, 'good'); } }
  if (guide && Math.hypot(guide.x - me.x, guide.z - me.z) < 5) guide = null;
  if (say) { say.t -= dt; if (say.t <= 0 || Math.hypot(say.p.x - me.x, say.p.z - me.z) > 11) say = null; }
  bubble();
}
function bubble() { const e = $('say'), p = say && W.project(say.p.x, (say.p.y || 2) + 2.9, say.p.z); e.hidden = !p; if (p) { e.style.left = clamp(p.x, 150, innerWidth - 150) + 'px'; e.style.top = clamp(p.y, 190, innerHeight - 180) + 'px'; } }
function talk(p, text) { say = { p, t: 3 + text.length * .055 }; $('say-n').textContent = p.name; $('say-t').textContent = text; bubble(); }
function context() {
  const d = p => Math.hypot(p.x - me.x, p.z - me.z), q = W.shore.places.filter(p => d(p) < 2.8).sort((a, b) => d(a) - d(b))[0], f = people.filter(p => d(p) < 4).sort((a, b) => d(a) - d(b))[0];
  here = q ? { id: 'place', p: q, t: q.id === 'crates' ? 'Run the crates' : q.id === 'lobster' ? 'Pose with Big Larry' : `Go in ${q.name}` } : f ? { id: 'talk', p: f, t: `Talk to ${f.name}` } : d(dog) < 2.6 && !dog.on ? { id: 'dog', t: 'Pet the dog' } : d(START) < 5 ? { id: 'board', t: 'Back to your boat' } : null; return here;
}
function act() {
  if (!here) return; const h = here;
  if (h.id === 'board') return api.board();
  if (h.id === 'talk') { const l = h.p.lines; h.p.talk = 3; Snd.play('tap'); return talk(h.p, l[h.p.n++ % l.length]()); }
  if (h.id === 'dog') { dog.on = true; dog.happy = 6; dog.name = 'Chowder'; Snd.play('good'); return talk(dog, 'Woof. (Her tag says Chowder. She’s coming with you.)'); }
  if (h.p.id === 'lobster') { me.cheer = 2; Snd.play('big'); if (G.claim(S, 'larry') && !S.seen.larry) { S.seen.larry = 1; S.rep = Math.min(100, S.rep + 1); api.toast('A tourist took your picture. You’re on a postcard now. +1 reputation', 3800, 'good'); } else api.toast('Big Larry remains the world’s third-largest lobster.', 3000); return; }
  open(h.p);
}

// ---------- Inside ----------
const row = (name, desc, right) => `<div class="row"><div><h3>${name}</h3><p>${desc}</p></div><div class="r">${right}</div></div>`;
const btn = (d, t, off, hot) => `<button class="btn ${hot === false ? '' : 'primary'}" data-do="${d}" ${off ? 'disabled' : ''}>${t}</button>`;
function open(p) { at = p; place = p.id; tale = null; say = null; $('say').hidden = true; Snd.play('bell'); api.mode('place'); api.show('place'); draw(); $('p-body').scrollTop = 0; }
const LOG = ['“May 3, 1961. Bought the wharf. Told Ruth it was a small wharf.”', '“July 9, 1968. Hauled ninety. Cold hands, warm engine, good day.”', '“The lobsters go shallow to shed at midsummer. By August’s end they walk back to the deep. Follow them.”', '“If five of your traps sit on a ground and few of anyone else’s, it starts to feel like yours. It fishes that way too.”', '“Never take a short one. The warden is patient, and so is the ocean.”', '“Sept 14, 1979. Blue lobster. Let him go. Told no one. Writing it here.”', '“Hid another buoy today. The youngster is getting quick at finding them.”', '“A trap wants a full night. So do I.”'];
let tale = null, guide = null;
const WHAT = { shop: 'Bait, hats, paint and buoy colors.', diner: 'Coffee, chowder and pie.', lanes: 'Bowl for the jar.', opera: 'The nightly tall-tale contest.', library: 'Logbooks, forecasts and where they’re biting.', crates: 'Run till you’re wet.', lobster: 'Twenty feet of fiberglass.', boat: 'Tied up at the pier.' };
const TALES = [
  ['How big was the one that got away?', ['Big. Fourteen pounds, on my mother’s bathroom scale.', 'So big it had its own mooring.', 'It’s the reason Vinalhaven has a harbor. It sat there.']],
  ['And how thick was the fog?', ['Couldn’t see my own bow. Steered by the smell of the diner.', 'I drove a nail in it and hung up my coat.', 'We cut it in blocks and sold it to California.']],
  ['What did the storm do to your boat?', ['Took the antenna and most of a sandwich.', 'Blew her clean over Isle au Haut. Landed in the same slip.', 'Blew us into last Tuesday. I hauled the same traps twice.']],
  ['How cold was it that winter?', ['Froze the bait solid. Used it as a hammer.', 'Our words froze on deck. In April it got very loud.', 'The lighthouse beam froze. We used it as a footbridge.']],
  ['And your grandfather? Was he a strong man?', ['Hauled by hand till he was seventy-five.', 'He once towed the ferry home. By the rope. In his teeth.', 'He pulled the plug in Penobscot Bay to find his watch. That’s low tide.']],
];
const MOOD = [['A man in the front row folds his arms. “Keep it honest, now.”', 'Somebody’s grandmother narrows her eyes at you.', '“I was THERE that year,” says a voice in the dark.'], ['The crowd leans in. They’ll buy a little stretch.', 'A few smiles. “Go on, then,” somebody says.', 'The piano player gives you a slow nod.'], ['The balcony is stamping its feet. They want blood.', '“BIGGER!” somebody hollers.', 'Half the room is already wiping its eyes.']];
function draw() {
  const el = $('p-body'); let h = ''; const head = (a, b, c) => { $('p-name').textContent = a; $('p-blurb').textContent = b; $('place').style.setProperty('--roof', c); }; $('p-cash').textContent = money(S.cash);
  if (place === 'shop') {
    head('The Trading Post', 'If they don’t have it, you don’t need it.', '#1f7480'); const d = G.DAILY.bait, k = G.KEEPS.oilskins;
    h = row(`${d.name} <b class="px">${money(d.cost)}</b>`, d.blurb, G.perk(S, 'bait') ? '<span class="muted">Aboard</span>' : btn('treat:bait', 'Buy', S.cash < d.cost)) + row(`${k.name} <b class="px">${money(k.cost)}</b>`, k.blurb, S.own.oilskins ? '<span class="muted">Yours</span>' : btn('keep:oilskins', 'Buy', S.cash < k.cost));
    for (const [kind, s] of Object.entries(G.STYLE)) h += `<h4>${s.name}</h4><div class="swatches">${s.list.map(([id, n, c]) => { const own = G.owns(S, kind, id), on = S.style[kind] === id; return `<button class="swatch" data-do="wear:${kind}:${id}" aria-pressed="${on}" ${!own && (c < 0 || S.cash < c) ? 'disabled' : ''}>${id[0] === '#' ? `<i style="background:${id}"></i>` : ''}<b>${n}</b><span>${on ? (kind === 'hat' || kind === 'coat' ? 'On you' : 'In use') : own ? 'Yours' : c < 0 ? `Find all ${G.LOST} lost buoys` : money(c)}</span></button>`; }).join('')}</div>`;
  } else if (place === 'diner') {
    head('The Galley', '“Sit anywhere. Not there. That’s Wendell’s.”', '#b8300f'); for (const id of ['coffee', 'chowder', 'pie']) { const d = G.DAILY[id]; h += row(`${d.name} <b class="px">${money(d.cost)}</b>`, d.blurb, G.perk(S, id) ? '<span class="muted">Had it today</span>' : btn('treat:' + id, 'Order', S.cash < d.cost)); }
    h += `<h4>Overheard at the counter</h4><p class="lead">“${G.PORTS[bestPort('chix')].name}’s paying $${G.price(S, bestPort('chix'), 'chix').toFixed(2)} for chix today. Highway robbery, if you’re the highway.”</p>`;
  } else if (place === 'library') {
    head('Public Library', 'Your grandfather’s logbooks fill a whole shelf.', '#1f6b4c'); const b = bestGrounds(), wx = G.weatherOn(S.seed, S.day + 1), p = bestPort('select');
    h = `<blockquote>${LOG[(S.day - 1) % LOG.length]}</blockquote><h4>From the reading room</h4>` + row('Best bottom right now', `${b[0].name}, then ${b[1].name} and ${b[2].name}.`, '') + row('Tomorrow’s forecast', `${G.WEATHER[wx].name}.${wx === 'gale' ? ' Move your shallow traps deeper tonight.' : wx === 'fog' ? ' Know your headings.' : ''}`, '') + row('Best price for Selects', `${G.PORTS[p].name}, at $${G.price(S, p, 'select').toFixed(2)} a pound today.`, '') + row('Grandfather’s lost buoys', S.found.length >= G.LOST ? 'You found all ten. The librarian cried a little.' : `${S.found.length} of ${G.LOST} found. They’re painted orange, and he liked a view.`, '');
  } else if (place === 'lanes') {
    head('Candlepin Lanes', 'Skinny pins, a small ball, and knocked-down pins stay where they fall.', '#34566d'); const best = S.town.pins || 0;
    h = row('Three boxes, three balls each', `Beat 24 to win ${money(40)}, once a day. Your best: ${best || 'none yet'}.`, btn('bowl', 'Bowl, $5', S.cash < 5)) + '<p class="lead">Tap once to place your ball, then again to pick the angle. Hit just off the front pin.</p>';
  } else if (place === 'crates') {
    head('Lobster-Crate Race', 'A string of floating crates. Run until you’re wet.', '#e0481a'); const best = S.town.crates || 0;
    h = row('How far can you get?', `The first run each day pays ${money(1)} a crate, up to ${money(40)}. Your best: ${best ? best + ' crates' : 'none yet'}.`, btn('crates', 'Run', false)) + '<p class="lead">Tap to hop from crate to crate. It keeps getting faster.</p>';
  } else if (place === 'map') {
    head('Around town', 'Pick a place and follow the light.', '#34566d'); const list = W.shore.places.map(p => ({ id: p.id, name: p.name, d: Math.hypot(p.x - me.x, p.z - me.z) })).concat([{ id: 'boat', name: 'your boat', d: Math.hypot(START.x - me.x, START.z - me.z) }]);
    h = list.sort((a, b) => a.d - b.d).map(p => row(p.name[0].toUpperCase() + p.name.slice(1), `${WHAT[p.id]} About a ${Math.max(1, Math.round(p.d / 9 / 5)) * 5}-second walk.`, btn('guide:' + p.id, 'Show me', false, false))).join('');
  } else {
    head('Opera House', 'Tonight and every night: the Tall-Tale Contest.', '#1f5b4a');
    if (!tale) h = S.town.tale === S.day ? '<p class="lead">You’ve had your turn on stage today. Come back tomorrow with a better story.</p>' : `<p class="lead">Three questions from the crowd. Read the room, then stretch the truth exactly as far as they’ll let you. The winner takes ${money(80)}.</p>` + btn('tale', 'Take the stage');
    else if (tale.end) h = `<p class="big">${tale.end}</p>` + btn('leave', 'Take a bow');
    else { const t = TALES[tale.q[tale.i]]; h = `<p class="mood">${tale.react ? `<b>${tale.react}</b> ` : ''}${MOOD[tale.want[tale.i]][tale.q[tale.i] % 3]}</p><h3 class="ask">“${t[0]}”</h3><div class="stack">${tale.order[tale.i].map(k => btn('say:' + k, t[1][k], false, false)).join('')}</div>`; }
  }
  el.innerHTML = h; $('p-leave').textContent = place === 'map' ? 'Close' : place === 'crates' ? 'Stay dry' : 'Back outside';
}
function click(e) {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; const [k, i, j] = b.dataset.do.split(':');
  if (k === 'treat') { if (G.treat(S, i)) { Snd.play('cash'); api.toast({ bait: 'Fresh herring aboard. You’ll smell it till Thursday.', coffee: 'Hot, black and bottomless.', chowder: 'You can feel your hands again.', pie: 'Wendell got the biggest slice. +1 reputation' }[i], 2800, 'good'); } }
  else if (k === 'keep') { if (G.keep(S, i)) Snd.play('big'); }
  else if (k === 'wear') { const had = G.owns(S, i, j); if (G.wear(S, i, j)) Snd.play(had ? 'tap' : 'cash'); }
  else if (k === 'bowl') { if (S.cash >= 5) { S.cash -= 5; S.today.spent += 5; bowl(); } return; }
  else if (k === 'crates') return crates();
  else if (k === 'leave') return leave();
  else if (k === 'guide') { guide = i === 'boat' ? START : W.shore.places.find(p => p.id === i); return leave(); }
  else if (k === 'tale') { if (!G.claim(S, 'tale')) return draw(); const r = G.rng(G.hash(S.seed, 'tale', S.day)), pick = n => Math.floor(r() * n), q = [0, 1, 2, 3, 4].map(v => [r(), v]).sort((a, c) => a[0] - c[0]).map(v => v[1]).slice(0, 3); tale = { q, want: q.map(() => pick(3)), order: q.map(() => [0, 1, 2].map(v => [r(), v]).sort((a, c) => a[0] - c[0]).map(v => v[1])), i: 0, pts: 0 }; Snd.play('horn'); }
  else if (k === 'say') { const off = +i - tale.want[tale.i], good = !off; tale.pts += good ? 2 : Math.abs(off) === 1 ? 1 : 0; tale.react = good ? 'The whole room roars!' : off > 0 ? 'Too tall. Somebody coughs.' : 'A little dry. Somebody yawns.'; Snd.play(good ? 'good' : 'bad'); if (++tale.i === 3) { const p = tale.pts, [n, rep, t] = p === 6 ? [80, 3, 'A standing ovation! They carry you around the block.'] : p >= 4 ? [40, 1, 'Second place, and a firm handshake from Hattie.'] : [10, 0, 'Polite applause. One tomato. It was a good tomato.']; G.prize(S, n, rep); tale.end = `${t} You win ${money(n)}.`; Snd.play(p >= 4 ? 'big' : 'tap'); } }
  draw(); api.save();
}
function leave() { api.walk(); if (place === 'map') return; if (place === 'shop') me.cheer = .8; me.yaw = at.f; me.a = at.f; }

// ---------- Games. Both draw on one 360 x 480 canvas and need a single button. ----------
function play(g, title) {
  game = g; g.over = false; api.mode('play'); api.show('play'); $('g-title').textContent = title; $('g-again').hidden = true; $('g-quit').textContent = 'Leave'; const c = $('g-canvas'), d = Math.min(2, devicePixelRatio || 1); c.width = 360 * d; c.height = 480 * d; let last = 0; cancelAnimationFrame(raf);
  const tick = t => { if (game !== g) return; const dt = Math.min(.033, (t - last) / 1000 || .016); last = t; g.step(dt); const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); g.draw(x); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick);
}
function done(text, again) { game.over = true; $('g-text').textContent = text; $('g-again').hidden = false; $('g-again').textContent = again; api.save(); }
const quit = () => { game = null; cancelAnimationFrame(raf); api.mode('place'); api.show('place'); draw(); };

function newPins() { const p = []; for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) p.push({ x: 180 + (i - r / 2) * 42, y: 128 - r * 34, vx: 0, vy: 0, r: 7, down: false, a: 0 }); return p; }
function bowl() {
  const g = { box: 0, ball: 0, score: 0, boxes: [], pins: newPins(), phase: 'place', t: 0, x: 180, a: 0, b: null, wait: 0, note: '' };
  g.tap = () => { if (g.over) return; if (g.phase === 'place') { g.phase = 'aim'; g.t = 0; Snd.play('tap'); } else if (g.phase === 'aim') { g.phase = 'roll'; g.b = { x: g.x, y: 440, vx: Math.sin(g.a) * 520, vy: -Math.cos(g.a) * 520, r: 11 }; Snd.play('thump'); } };
  g.step = dt => {
    g.t += dt; if (g.phase === 'place') g.x = 180 + Math.sin(g.t * 2.1) * 96; if (g.phase === 'aim') g.a = Math.sin(g.t * 2.4) * .27; $('g-text').textContent = g.over ? $('g-text').textContent : g.phase === 'place' ? 'Tap to place the ball' : g.phase === 'aim' ? 'Tap to roll' : g.note || 'There she goes';
    if (g.phase === 'roll') {
      for (let n = 0; n < 4; n++) { const h = dt / 4, all = [g.b, ...g.pins]; for (const o of all) { if (!o || o.gone) continue; o.x += o.vx * h; o.y += o.vy * h; const f = Math.exp(-h * (o === g.b ? .12 : 1.9)); o.vx *= f; o.vy *= f; o.a = (o.a || 0) + (Math.abs(o.vx) + Math.abs(o.vy)) * h * .02; if (o.x < 74 || o.x > 286 || o.y < 4) { o.gone = true; if (o !== g.b) o.down = true; } }
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j]; if (a.gone || b.gone) continue; const ra = a.down ? 10 : a.r, rb = b.down ? 10 : b.r, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01; if (d > ra + rb) continue; const ma = i === 0 ? 2.2 : 1, nx = dx / d, ny = dy / d, v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny; const o = (ra + rb - d) / 2; if (i) { a.x -= nx * o; a.y -= ny * o; } b.x += nx * o * (i ? 1 : 2); b.y += ny * o * (i ? 1 : 2); if (v <= 0) continue; const k = 1.72 * v / (ma + 1); a.vx -= k * nx; a.vy -= k * ny; b.vx += k * ma * nx; b.vy += k * ma * ny; if (v > 16) { if (i && !a.down) a.down = true; if (!b.down) { b.down = true; if (Math.random() < .5) Snd.play('tap'); } } } }
      g.wait += dt; if (g.wait > 2.3 || g.b.gone && g.wait > .9 && g.pins.every(p => p.gone || Math.hypot(p.vx, p.vy) < 9)) finish();
    }
    if (g.phase === 'show' && (g.wait += dt) > 1.15) { g.wait = 0; g.note = ''; if (g.box >= 3) { const best = S.town.pins || 0; S.town.pins = Math.max(best, g.score); let t = `${g.score} pins.`; if (g.score > 24 && G.claim(S, 'bowlwin')) { G.prize(S, 40, 1); t += ' That wins the jar: $40.'; Snd.play('big'); } else t += g.score > 24 ? ' Fine bowling.' : g.score > best ? ' Your best yet.' : ' The pins are smirking.'; g.phase = 'end'; done(t, 'Bowl again, $5'); } else { g.phase = 'place'; g.t = Math.random() * 6; } }
  };
  const finish = () => { const n = g.pins.filter(p => p.down).length - (g.before || 0); g.before = (g.before || 0) + n; g.ball++; g.score += n; g.wait = 0; g.phase = 'show'; g.note = n ? `${n} down` : 'Clean miss'; for (const p of g.pins) { p.vx = p.vy = 0; } if (g.before === 10) { const bonus = g.ball === 1 ? 10 : g.ball === 2 ? 5 : 0; g.score += bonus; g.note = g.ball === 1 ? 'Strike! +10' : g.ball === 2 ? 'Spare! +5' : 'All ten down'; Snd.play('big'); } else if (n > 4) Snd.play('good'); if (g.ball === 3 || g.before === 10) { g.boxes.push(g.before); g.box++; g.ball = 0; g.before = 0; g.reset = true; } };
  g.draw = x => {
    if (g.reset && g.phase !== 'show') { g.pins = newPins(); g.reset = false; }
    x.fillStyle = '#34566d'; x.fillRect(0, 0, 360, 480); x.fillStyle = '#22272b'; x.fillRect(58, 0, 244, 480); x.fillStyle = '#e2b878'; x.fillRect(74, 0, 212, 480); x.strokeStyle = '#c99a58'; x.lineWidth = 1.5; for (let i = 1; i < 10; i++) { x.beginPath(); x.moveTo(74 + i * 21.2, 0); x.lineTo(74 + i * 21.2, 480); x.stroke(); } x.fillStyle = '#b3282d'; x.fillRect(74, 400, 212, 3); x.fillStyle = '#7a4f28'; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(180 + i * 32, 300 + Math.abs(i) * 12); x.lineTo(174 + i * 32, 318 + Math.abs(i) * 12); x.lineTo(186 + i * 32, 318 + Math.abs(i) * 12); x.fill(); }
    for (const p of g.pins) { if (p.gone) continue; x.save(); x.translate(p.x, p.y); if (p.down) { x.rotate(p.a); x.fillStyle = '#0003'; x.fillRect(-16, -2, 34, 9); x.fillStyle = '#f0e6d2'; x.beginPath(); x.roundRect(-17, -5, 34, 10, 5); x.fill(); x.fillStyle = '#c23a33'; x.fillRect(5, -5, 3, 10); } else { x.fillStyle = '#0003'; x.beginPath(); x.ellipse(3, 4, 9, 8, 0, 0, 7); x.fill(); x.fillStyle = '#fbf6ea'; x.beginPath(); x.arc(0, 0, 8, 0, 7); x.fill(); x.lineWidth = 2; x.strokeStyle = '#c23a33'; x.beginPath(); x.arc(0, 0, 4.5, 0, 7); x.stroke(); } x.restore(); }
    const B = g.b && (g.phase === 'roll') ? g.b : { x: g.x, y: 440 }; if (g.phase === 'aim') { x.strokeStyle = '#e0481a'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(B.x + Math.sin(g.a) * 20, 440 - Math.cos(g.a) * 20); x.lineTo(B.x + Math.sin(g.a) * 120, 440 - Math.cos(g.a) * 120); x.stroke(); } if (!B.gone && g.phase !== 'show' && g.phase !== 'end') { x.fillStyle = '#0004'; x.beginPath(); x.arc(B.x + 3, B.y + 4, 12, 0, 7); x.fill(); x.fillStyle = '#2b2f36'; x.beginPath(); x.arc(B.x, B.y, 12, 0, 7); x.fill(); x.fillStyle = '#ffffff55'; x.beginPath(); x.arc(B.x - 4, B.y - 4, 3.5, 0, 7); x.fill(); }
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '900 13px "Nunito Sans",sans-serif'; x.fillText('Score', 30, 30); x.fillText('Box', 330, 30); x.font = '700 32px "Passion One",Impact,sans-serif'; x.fillText(g.score, 30, 60); x.fillText(Math.min(3, g.box + 1), 330, 60); for (let i = 0; i < 3 - g.ball; i++) { x.fillStyle = '#22272b'; x.beginPath(); x.arc(330, 90 + i * 26, 9, 0, 7); x.fill(); }
    if (g.note && g.phase === 'show') { x.fillStyle = '#13262cd9'; x.fillRect(74, 210, 212, 62); x.fillStyle = '#fff'; x.font = '700 34px "Passion One",Impact,sans-serif'; x.fillText(g.note, 180, 252); }
  };
  play(g, 'Candlepins');
}
function crates() {
  const JUMP = 330, GRAV = 1150, AIR = 2 * JUMP / GRAV, deck = 330, g = { v: 125, x: 60, y: deck, vy: 0, air: false, n: 0, t: 0, list: [], wet: 0, cam: 0, started: false }; const style = S.style;
  const add = () => { const L = g.list, p = L[L.length - 1], reachIt = (125 + L.length * 3.1) * AIR; if (!p) return L.push({ x: 20, w: 190, dip: 0 }); const f = .86 - Math.min(.5, L.length * .0085), gap = reachIt * (Math.max(.3, 1.03 - f) + Math.random() * .15), w = reachIt * f; // narrower and narrower, but wherever you land, the next one can be reached
    L.push({ x: p.x + p.w + gap, w, dip: 0 }); }; for (let i = 0; i < 8; i++) add();
  g.tap = () => { if (g.over || g.wet) return; if (!g.started) { g.started = true; Snd.play('horn'); return; } if (!g.air) { g.air = true; g.vy = -JUMP; Snd.play('tap'); } else g.buf = .12; };
  g.step = dt => {
    g.t += dt; $('g-text').textContent = g.over ? $('g-text').textContent : g.started ? 'Tap to hop' : 'Tap to start running'; while (g.list[g.list.length - 1].x < g.x + 900) add(); for (const c of g.list) c.dip = lerp(c.dip, 0, dt * 3);
    if (!g.started) return; if (g.wet) { g.wet += dt; g.y += 90 * dt; if (g.wet > 1 && !g.over) { const best = S.town.crates || 0, n = g.n; S.town.crates = Math.max(best, n); let t = `${n} crate${n === 1 ? '' : 's'}.`; if (n && G.claim(S, 'cratewin')) { const pay = Math.min(40, n); G.prize(S, pay, n >= 25 ? 1 : 0); t += ` The crowd passes the hat: ${money(pay)}.`; Snd.play('cash'); } else t += n > best ? ' Your best yet!' : ' The water is 54 degrees.'; done(t, 'Run again'); } return; }
    g.buf = Math.max(0, (g.buf || 0) - dt); g.x += g.v * dt; const i = g.list.findIndex(c => g.x > c.x - 5 && g.x < c.x + c.w + 5), c = g.list[i];
    if (g.air) { g.vy += GRAV * dt; g.y += g.vy * dt; if (g.y >= deck && g.vy > 0) { if (c) { g.air = false; g.y = deck; c.dip = 9; if (i > g.n) { g.n = i; g.v = 125 + g.n * 3.1; if (g.n % 10 === 0) Snd.play('good'); } if (g.buf) g.tap(); } else fall(); } } else if (!c) fall(); else { c.dip = Math.min(14, c.dip + dt * 26); }
  };
  const fall = () => { g.wet = .01; Snd.play('splash'); };
  g.draw = x => {
    const X = q => q - g.x + 96; x.fillStyle = '#bfe0ea'; x.fillRect(0, 0, 360, 480); x.fillStyle = '#fff3d0'; x.beginPath(); x.arc(290, 70, 26, 0, 7); x.fill(); const far = -(g.x * .12) % 240; x.fillStyle = '#86a694'; for (let i = -1; i < 3; i++) { x.beginPath(); x.ellipse(far + i * 240 + 90, 268, 120, 46, 0, Math.PI, 0); x.fill(); }
    const mid = -(g.x * .3) % 420; for (let i = -1; i < 3; i++) for (const [a, w, h, c] of [[0, 44, 40, '#f7f3ea'], [54, 36, 52, '#a63d33'], [100, 60, 70, '#1f5b4a'], [172, 40, 38, '#d9c489'], [222, 50, 46, '#f7f3ea'], [286, 38, 58, '#8fa3a8'], [336, 48, 40, '#e9b949']]) { const l = mid + i * 420 + a; x.fillStyle = c; x.fillRect(l, 268 - h, w, h); x.fillStyle = '#4c5156'; x.beginPath(); x.moveTo(l - 3, 268 - h); x.lineTo(l + w / 2, 268 - h - 15); x.lineTo(l + w + 3, 268 - h); x.fill(); }
    x.fillStyle = '#8a7a66'; x.fillRect(0, 266, 360, 12); x.fillStyle = '#2f7f92'; x.fillRect(0, 278, 360, 202); x.fillStyle = '#6bb0ba'; for (let i = 0; i < 14; i++) { const a = ((i * 97 - g.x * (.5 + i % 3 * .25)) % 420 + 420) % 420 - 30; x.fillRect(a, 296 + i * 13, 30 + i % 4 * 9, 2.5); }
    g.list.forEach((c, i) => { const l = X(c.x); if (l > 380 || l + c.w < -20) return; const y = deck + c.dip + Math.sin(g.t * 2 + i) * 2; if (i) { const p = g.list[i - 1]; x.strokeStyle = '#e8c04a'; x.lineWidth = 3; x.beginPath(); x.moveTo(X(p.x + p.w), deck + 12); x.quadraticCurveTo((X(p.x + p.w) + l) / 2, deck + 24, l, deck + 12); x.stroke(); } x.fillStyle = i ? '#8a9a4c' : '#94846e'; x.fillRect(l, y, c.w, 26); x.fillStyle = i ? '#6f7c3a' : '#7b6c58'; for (let q = 6; q < c.w - 4; q += 14) x.fillRect(l + q, y + 4, 6, 18); x.fillStyle = '#ffffff40'; x.fillRect(l, y, c.w, 3); if (i && i % 10 === 0) { x.fillStyle = '#e0481a'; x.fillRect(l + c.w - 8, y - 34, 3, 34); x.fillRect(l + c.w - 5, y - 34, 24, 15); x.fillStyle = '#fff'; x.font = '900 11px "Nunito Sans"'; x.textAlign = 'center'; x.fillText(i, l + c.w + 7, y - 22); } });
    const c = g.list.find(c => g.x > c.x - 5 && g.x < c.x + c.w + 5), y = g.y + (!g.air && c && !g.wet ? c.dip : 0), run = g.started && !g.air && !g.wet ? Math.sin(g.t * 17) : g.air ? .9 : 0; x.save(); x.beginPath(); x.rect(0, 0, 360, g.wet ? 342 : 480); x.clip(); x.translate(96, y); x.lineCap = 'round'; const L = (a, b, e, f, w, k) => { x.strokeStyle = k; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(e, f); x.stroke(); }; const hop = Math.abs(run) * -2; L(0, -20 + hop, run * 11, -2, 7, '#26313a'); L(0, -20 + hop, -run * 11, -2, 7, '#26313a'); L(0, -24 + hop, 3, -40 + hop, 17, style.coat); L(2, -38 + hop, g.air || g.wet ? 16 : 2 - run * 12, g.air || g.wet ? -54 : -26, 6, style.coat); x.fillStyle = '#e0a883'; x.beginPath(); x.arc(5, -54 + hop, 8, 0, 7); x.fill(); x.fillStyle = style.hat === 'lobster' ? '#d8351f' : style.hat === 'cap' ? '#b3282d' : style.hat === 'watch' ? '#2b3f55' : style.hat === 'skipper' ? '#f8f4ea' : style.coat; x.fillRect(-6, -63 + hop, 22, 5); x.fillRect(-1, -69 + hop, 13, 8); x.restore();
    if (g.wet && g.wet < .7) { x.fillStyle = '#ffffffcc'; for (let i = 0; i < 12; i++) { const a = i / 12 * 3.14, r = g.wet * 130; x.beginPath(); x.arc(96 - Math.cos(a) * r * .7, 340 - Math.sin(a) * r + g.wet * g.wet * 160, 5 - g.wet * 5 + 1, 0, 7); x.fill(); } } x.fillStyle = '#13262c'; x.textAlign = 'left'; x.font = '700 54px "Passion One",Impact,sans-serif'; x.fillText(g.n, 18, 56); x.font = '900 13px "Nunito Sans",sans-serif'; x.fillText(S.town.crates ? `Best ${S.town.crates}` : 'crates', 20, 76);
  };
  play(g, 'Crate race');
}

window.Shore = {
  init(a) { api = a; $('p-body').addEventListener('click', click); $('p-leave').addEventListener('click', leave); $('g-quit').addEventListener('click', quit); $('g-again').addEventListener('click', () => { if (place === 'crates') crates(); else if (S.cash >= 5) { S.cash -= 5; S.today.spent += 5; bowl(); } else quit(); }); $('g-canvas').addEventListener('pointerdown', e => { e.preventDefault(); if (game) game.tap(); }); },
  enter, step, context, act, leave, quit, canReach, ground,
  tap() { if (game) game.over ? $('g-again').click() : game.tap(); },
  map() { place = 'map'; $('say').hidden = true; api.mode('place'); api.show('place'); draw(); $('p-body').scrollTop = 0; }, get inside() { return place !== 'map'; }, get guide() { return guide; },
  hush() { guide = null; say = null; $('say').hidden = true; },
  view: () => me && { x: me.x, y: me.y, z: me.z, a: me.a, yaw: me.yaw, speed: me.v, cheer: me.cheer, people, dog, lost, at },
  get me() { return me; }, get people() { return people; }, get lost() { return lost; }, get game() { return game; }, turn(d) { if (me) me.yaw += d; },
};
})();
