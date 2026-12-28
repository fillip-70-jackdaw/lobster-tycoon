/* Lobster Tycoon 2 — going ashore: walking, townsfolk, shops and games. main.js owns the screen; this owns the town. */
(function () {
'use strict';
const G = window.Sim, W = window.World, Snd = window.Sound, $ = id => document.getElementById(id), { clamp, lerp } = G, money = G.money, HB = G.HARBOR;
const wrap = a => ((a + 9.42478) % 6.28319) - 3.14159;
let api, S, me = null, people = [], dog, lost = [], reach = null, here = null, say = null, at = null, place = '', game = null, raf = 0;
const HOME = { x: 47, z: -84, a: Math.PI }; let START = HOME, town = 'stonington', kept = {}; // kept: people and paths of each harbor you've walked

// ---------- Where you can walk ----------
// Streets are laid on top of the ground, and on a hill the low side stands well proud of it. Feet go on the paving
const CELL = 4; function paving(x, z) {
  const s = W.shore; if (!s.tiles) { s.tiles = new Map(); for (const [a, b, c, d] of s.paved) for (const t of [[a, b, c], [a, c, d]]) { const X = t.map(p => p[0]), Z = t.map(p => p[2]); for (let i = Math.floor(Math.min(...X) / CELL); i <= Math.floor(Math.max(...X) / CELL); i++) for (let j = Math.floor(Math.min(...Z) / CELL); j <= Math.floor(Math.max(...Z) / CELL); j++) { const k = i * 1000 + j; s.tiles.has(k) ? s.tiles.get(k).push(t) : s.tiles.set(k, [t]); } } }
  let top = -99; for (const [a, b, c] of s.tiles.get(Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)) || []) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-6) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u > -.001 && v > -.001 && u + v < 1.001) top = Math.max(top, a[1] * u + b[1] * v + c[1] * (1 - u - v)); }
  return top;
}
function ground(x, z, y) {
  for (const d of W.shore.decks) { const a = x - d.x, b = z - d.z; if (Math.abs(a * d.c - b * d.s) < d.w && Math.abs(a * d.s + b * d.c) < d.d && (y === undefined || d.y - y < 2)) return d.y; } // a high enough step that you can't end up underneath
  const h = G.height(x, z); return h > .7 && (y === undefined || h - y < 1.75) ? Math.max(h, paving(x, z)) : null;
}
const blocked = (x, z, r) => [W.shore.solids, W.shore.wharf].some(L => L.some(q => { const a = x - q.x, b = z - q.z; return Math.abs(a) < q.r && Math.abs(b) < q.r && Math.abs(a * q.c - b * q.s) < q.w + r && Math.abs(a * q.s + b * q.c) < q.d + r; }));
const within = (x, z) => { if (town === 'stonington') return x >= -115 && x <= 205 && z >= -255 && z <= -60; if (G.street(town, x, z) < 27) return true; const [a, b] = G.inland(G.PORTS[town], x, z); return Math.abs(a) < 45 && b > -20 && b < 40 || town === 'rockland' && a > 30 && a < 118 && b > 100 && b < 150; }; // the streets, the wharf, and out along the breakwater
function survey() { // every step you can take from the pier, on a two-foot grid
  if (reach) return reach; reach = new Map(); const id = (i, j) => i * 1000 + j, y0 = ground(START.x, START.z), todo = [[Math.round(START.x), Math.round(START.z), y0]]; reach.set(id(todo[0][0], todo[0][1]), y0);
  while (todo.length) { const [i, j, y] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, z = j + b, k = id(x, z); if (reach.has(k) || !within(x, z)) continue; const h = ground(x, z, y); if (h === null || blocked(x, z, .55)) continue; reach.set(k, h); todo.push([x, z, h]); } }
  return reach;
}
const canReach = (x, z) => survey().has(Math.round(x) * 1000 + Math.round(z));
function closest(x, z, far) { for (let r = 0; r < (far || 14); r += .8) for (let a = 0; a < 6.28; a += r ? Math.min(1, 1 / r) : 7) { const i = Math.round(x + Math.cos(a) * r), j = Math.round(z + Math.sin(a) * r); if (canReach(i, j)) return { x: i, z: j, y: survey().get(i * 1000 + j) }; } return null; }

// ---------- Who lives here ----------
const tomorrow = () => G.WEATHER[G.weatherOn(S, S.day + 1)].name.toLowerCase();
const bestPort = g => Object.keys(G.PORTS).sort((a, b) => G.price(S, b, g) - G.price(S, a, g))[0];
const bestGrounds = () => G.GROUNDS.slice().sort((a, b) => G.groundQuality(S, b.id) - G.groundQuality(S, a.id));
const FOLK = [
  { name: 'Hattie', long: 1, hat: 'watch', coat: '#8a4f7d', legs: '#3d4a57', hair: '#d8d2c6', lines: [() => `My knee says ${tomorrow()} tomorrow. The knee has never been wrong.`, () => 'I’ve lived here eighty-one years. I’m still from away. My mother was born in Bangor.', () => 'You’ve got your grandfather’s walk. Sort of downhill, both ways.'] },
  { name: 'Wendell', beard: 1, hat: 'cap', coat: '#4c6b4a', legs: '#57503f', hair: '#8d8579', lines: [() => `Selects are fetching $${G.price(S, bestPort('select'), 'select').toFixed(2)} in ${G.PORTS[bestPort('select')].name}. I’d go myself, but the truck’s got a feeling about hills.`, () => 'You can’t get there from here. You’d have to start someplace else.', () => 'Fog so thick last week I shingled the barn and went twelve feet past the roof.'] },
  { name: 'Junie', long: 1, hat: 'hair', coat: '#e0a02e', legs: '#34566d', hair: '#7a4024', lines: [() => `I heard ${bestGrounds()[0].name} is crawling right now. You didn’t hear it from me.`, () => G.chapter(S) > 2 ? 'The Eleven Dollars floats! Mostly. I bail in the mornings.' : G.chapter(S) > 1 ? 'She’s painted. All she needs now is a way to row her home when the motor quits.' : G.chapter(S) ? 'I found a skiff! She’s seventy years old, and only two of the holes are big.' : 'I’m saving for my own skiff. I have eleven dollars and a bucket.', () => 'I did forty-one crates in the crate race. Nobody saw it. But I did.'] },
  { name: 'Father Tim', hat: 'hair', coat: '#2a2e33', legs: '#22272b', hair: '#b9b2a6', lines: [() => 'I bless the fleet every June. Rick asked for a second coat.', () => `Reputation’s like bait, friend. Takes a week to build and one hot day to turn. Yours is ${S.rep > 55 ? 'holding up nicely' : S.rep > 20 ? 'coming along' : 'a work in progress'}.`] },
  { name: 'Dot', long: 1, hat: 'watch', coat: '#c23a5a', legs: '#4a3b52', hair: '#efe9dc', lines: [() => 'There are painted buoys all over town. Your grandfather hid one every year for his birthday. Never said why.', () => 'Knitting trap heads. Two hundred down, and I’ve only strangled the cat once.'] },
  { name: 'Emmett', beard: 1, hat: 'cap', coat: '#7b7466', legs: '#3f4a55', hair: '#5d4a38', lines: [() => 'Notch the egg-bearing females and throw them back. That’s why there’s still a fishery to complain about.', () => `Quarry’s been blasting on Crotch Island all morning. Shook my ${S.day % 2 ? 'coffee' : 'teeth'} right off the counter.`] },
  { name: 'Priya', long: 1, hat: 'hair', coat: '#2f7f8a', legs: '#c9b79a', hair: '#22201f', skin: '#a9714b', lines: [() => 'I came for a weekend nine years ago. I’m still looking for a parking space to leave from.', () => 'The Opera House does a tall-tale contest. Read the room, then lie accordingly.'] },
  { name: 'Slick Rick', hat: 'skipper', coat: '#7a3fb0', legs: '#22272b', hair: '#3b2a4a', lines: [() => S.rick.out ? 'Insurance is a growth business. I’m fine. I’m FINE.' : `Look who’s ashore. I’m worth ${money(S.rick.cash)}, in case you were counting. I was.`, () => 'I don’t lose races. I let people arrive first.', () => 'Nice boat. Did it come with the holes?'] },
  { name: 'Ansel', beard: 1, hat: 'watch', coat: '#34566d', legs: '#6b5a45', hair: '#94703f', lines: [() => 'Tap right as the trap breaks the surface. My wife does it by smell.', () => 'My great-grandfather boarded over the cafe when it was all quarrymen. Twenty rooms and one good chair.'] },
  { name: 'Marguerite', long: 1, hat: 'hair', coat: '#f0ebe0', legs: '#8a5a5f', hair: '#4a3328', skin: '#c98f6a', lines: [() => 'I paint the harbor every morning. Today it was mostly gulls again.', () => 'Six colors of granite in that seawall. Count them. I’ll wait.'] },
];
const SPOTS = [[-103, 6], [-62, 6], [-52, -34], [2, -46], [36, -52], [66, -20], [100, -10], [22, 47], [-46, 30], [-90, 32]]; // grandfather's lost buoys, roughly
// The other four harbors have their own regulars. Nobody here knows your grandfather's buoys, but they know things.
const F = (name, hat, coat, legs, hair, lines, o) => ({ name, hat, coat, legs, hair, lines, ...o }), LADY = { long: 1 }, BEARD = { beard: 1 };
const paying = (id, g) => `$${G.price(S, id, g).toFixed(2)}`;
const FOLKS = { rockland: [
  F('Gloria', 'watch', '#a5352b', '#34566d', '#d8d2c6', [() => 'Twenty thousand pounds of lobster in five days, every August. The cooker’s the size of a school bus. Smells better, too.', () => `Chix are ${paying('rockland', 'chix')} here today. The cooker by the water pays half again.`], LADY),
  F('Capt. Merle', 'skipper', '#2f5f86', '#22272b', '#b9b2a6', [() => 'Walk the breakwater. It’s near a mile of granite in life, and they started piling it in 1881.', () => `Out past the light today? ${G.forecast(S, S.day)}. That’s all I’ll say.`], BEARD),
  F('Noor', 'hair', '#e0a02e', '#2b3438', '#22201f', [() => 'I sell popcorn at the Strand. Same marquee since 1923, different popcorn.', () => 'The big sign on the Farnsworth says EAT. It’s art. It’s also good advice.'], { long: 1, skin: '#b07a52' }),
  F('Dell', 'cap', '#4c6b4a', '#57503f', '#5d4a38', [() => 'We used to ship lime out of here by the schooner. If the hold got wet, the lime caught fire. Exciting line of work.', () => `I hear ${bestGrounds()[0].name} is fishing well.`], BEARD) ],
camden: [
  F('Winnie', 'hair', '#2f7f8a', '#f0ebe0', '#efe9dc', [() => 'The whole block burned in 1892. They had a new opera house up in two years, and in brick this time.', () => `A chef on Main Street would pay ${paying('camden', 'select')} for a Select. The schooner’s cook pays more.`], LADY),
  F('Abel', 'skipper', '#22405a', '#3f4a55', '#8d8579', [() => 'She’s all wood, all sail and no engine. If the wind quits, we sing at it.', () => 'Six knots, a woodstove and no telephone. People pay extra for the no telephone.'], BEARD),
  F('June Ellen', 'hair', '#c23a5a', '#4a3b52', '#7a4024', [() => 'There’s a stone tower on top of Mount Battie. You can see it from the wharf. You can see everything from it.', () => 'I got married in the amphitheatre behind the library. So did everyone else I know.'], LADY),
  F('Tomás', 'cap', '#e0602a', '#34566d', '#22201f', [() => 'The river falls right into the harbor under the shops. It ran the mills first. Now it runs the postcards.', () => 'Curtis Island’s out there past the moorings. Leave it to starboard and wave.'], { skin: '#b98258' }) ],
barharbor: [
  F('Beatrice', 'watch', '#8a63c9', '#34566d', '#efe9dc', [() => 'That boulder on the Shore Path rode in on a glacier and never left. Same as my husband’s family.', () => 'A ship came in this morning with more people on it than the town.'], LADY),
  F('Ollie', 'cap', '#c2321f', '#c9b79a', '#94703f', [() => `Lobster rolls! I need Quarters, and I pay over the ${paying('barharbor', 'quarter')} they give on the pier.`, () => 'Butter or mayo? Careful. Friendships have ended at this cart.'], {}),
  F('Miss Alder', 'hair', '#3f7a4c', '#5b2329', '#b9b2a6', [() => 'The Criterion opened in 1932, in the middle of the Depression. Best-dressed building on Cottage Street.', () => 'Most of the big summer cottages burned in ’47. The village was luckier.'], LADY),
  F('Kenji', 'hair', '#2f5f86', '#2b3438', '#22201f', [() => 'I came up to see the sunrise. It’s at five in the morning. Nobody warned me.', () => 'Is it true the blue ones are one in two million?'], { skin: '#d9a87e' }),
  F('Hod', 'watch', '#7b7466', '#3f4a55', '#8d8579', [() => 'Used to be you could tie up here without somebody taking your picture. Smile, there’s one now.', () => `Tomorrow: ${tomorrow()}. The tour boats go anyway.`], BEARD) ],
matinicus: [
  F('Vera', 'watch', '#4a86b8', '#57503f', '#d8d2c6', [() => 'No restaurant, no bar, no store to speak of. There’s pie, and there’s minding your own business.', () => 'Mail plane comes when the fog lets it. So, some day.'], LADY),
  F('Tuck', 'cap', '#c9503a', '#3d4a57', '#5d4a38', [() => 'Five traps, twenty-five apiece. They’re used. So am I.', () => `You came twenty miles over open water in a ${G.HULLS[S.hull].name.toLowerCase()}? Huh. All right, then.`], BEARD),
  F('Miss Ames', 'hair', '#3f7a4c', '#8a5a5f', '#4a3328', [() => 'One room, all grades. Some years I have five students. Some years I have a very quiet room.', () => 'The library’s smaller than my kitchen, and it never closes.'], LADY) ] };

// What each landmark is, in a few true lines. d: what the map says. fun: something harmless to do there.
const SIGHT = {
  strand: { n: 'The Strand Theatre', c: '#a5352b', d: 'A 1923 movie house, still showing.', b: '345 Main Street, since 1923.', t: ['It opened in 1923 to replace a row of buildings lost to a fire, and it has been the town’s picture house ever since.', 'It’s on the National Register of Historic Places. The marquee still sticks out over the sidewalk, and it still lights up.'], fun: ['Sit through the previews', ['You laughed, you cried, you lost a mitten.', 'A picture about a giant lobster. You found it unrealistic.', 'The projectionist waved. You waved back. Two stars.']] },
  farnsworth: { n: 'Farnsworth Art Museum', c: '#9c5140', d: 'Wyeths inside, EAT on the roof.', b: 'Maine’s own painters, three generations of Wyeths included.', t: ['Lucy Farnsworth left her money to found a museum and a library in her father’s memory. It opened in 1948, next door to the family’s Greek Revival homestead.', 'The round metal letters on the roof are Robert Indiana’s electric EAT, made for the 1964 World’s Fair. He lived on Vinalhaven, just across the bay.'], fun: ['Look at a painting', ['A house on a hill, and someone in the grass. You stayed longer than you meant to.', 'It’s a harbor at dawn. They got the gulls right.', 'You leaned in. A guard leaned in too.']] },
  cmca: { n: 'Center for Maine Contemporary Art', c: '#4f6f7f', d: 'New art under a sawtooth roof.', b: 'New work by people with Maine in them somewhere.', t: ['The glass building with the sawtooth roof opened in 2016. The teeth face north, so the galleries fill with even daylight.', 'The architect, Toshiko Mori, has a house on North Haven, out in the bay.'], fun: ['Consider the art', ['It’s a pile of rope. You know that rope. You priced it.', 'You nodded slowly. Somebody nodded back.', 'You’re fairly sure that one was a radiator.']] },
  breakwater: { n: 'Rockland Breakwater Light', c: '#34566d', d: 'At the end of the long granite walk.', b: 'Seven-eighths of a mile out, on foot.', t: ['The real breakwater is 4,346 feet of granite, begun in 1881 and finished in 1900. The light was built on the end of it in 1902.', 'The brick house held the fog signal and the keepers. It’s on the National Register now, and volunteers look after it.'], sky: 1 },
  copera: { n: 'Camden Opera House', c: '#8a4435', d: 'Three stories of 1894 brick.', b: 'Elm Street, since 1894.', t: ['A fire took most of downtown Camden in 1892. The town answered with a brick opera house, and it opened in 1894.', 'The auditorium is upstairs, with shops and the town office underneath it.'], fun: ['Try the acoustics', ['You sang one note. It came back better.', 'An usher asked if you were with the show. You are now.', '“Hello?” you said. “Hello,” said the balcony.']] },
  camlib: { n: 'Camden Public Library', c: '#a05a45', d: 'On the hill above the harbor.', b: 'The best view of any reading room in Maine.', t: ['It opened in 1928, at the top of the hill where Main Street meets the harbor.', 'The amphitheatre and Harbor Park next to it are a National Historic Landmark.'], read: 1 },
  amphi: { n: 'The amphitheatre', c: '#6f8069', d: 'Stone tiers facing the sea.', b: 'Seats of granite, a stage of grass, and the harbor for a backdrop.', t: ['Fletcher Steele designed it, and it was built between 1928 and 1931 out of local stone, with boulders left where they lay.', 'Historians call it one of the first modern landscapes in the country. Camden calls it a good place for a wedding.'], fun: ['Sit a minute', ['The halyards are ringing. Somebody’s bread is done.', 'A schooner came about. You clapped, by yourself.', 'You sat. It was a good minute.']] },
  falls: { n: 'Megunticook Falls', c: '#4f8794', d: 'The river drops into the harbor.', b: 'A short river, and then all at once.', t: ['The Megunticook River runs down from the lake, under the Main Street shops, and falls straight into the head of the harbor.', 'It used to turn the wheels of woolen mills the whole way down.'], fun: ['Toss in a penny', ['Wish granted. Probably. These things take a while.', 'It bounced. That’s luck, or it’s physics.', 'A duck looked at it, then at you.']] },
  camchurch: { n: 'First Congregational Church', c: '#50565b', d: 'White clapboard and a tall steeple, 1834.', b: 'Elm and Free Streets, since 1834.', t: ['It has stood here since 1834, a few steps up from the harbor.', 'Sailors have used it to find the harbor ever since. So have brides.'], fun: ['Listen for the bell', ['Nothing. Then, very faintly, a gull.', 'Four bells. It’s ten past two.', 'It rang once, as if it had remembered something.']] },
  bhinn: { n: 'Bar Harbor Inn', c: '#5a4f48', d: 'The old Reading Room, 1887.', b: 'A gentlemen’s reading room where not much was read.', t: ['It was built in 1887 as the Mount Desert Reading Room, a summer men’s club. William Ralph Emerson designed it, all shingles and curves.', 'The big rounded dining room still looks out over the pier and the islands.'], fun: ['Sit in the lobby', ['A bellhop offered to take your bait bucket.', 'You read a whole newspaper. That’s more than the founders did.', 'Someone asked if you were “the lobsterman.” You are.']] },
  green: { n: 'The Village Green', c: '#4d6b5a', d: 'A bandstand, a clock and good shade.', b: 'The town band plays here on summer nights.', t: ['The green is the middle of everything: Main Street on one side, the library and St. Saviour’s a block off.', 'The bandstand gets a brass band all summer.'], fun: ['Request a tune', ['“The Maine Stein Song,” again. The tuba is having a lovely time.', 'They played it slowly, for you.', 'You were handed a triangle. You did well.']] },
  criterion: { n: 'The Criterion Theatre', c: '#1f5b52', d: 'Art Deco on Cottage Street, 1932.', b: '35 Cottage Street, since 1932.', t: ['It opened in 1932 and kept its Art Deco insides: the painted walls, the great hanging lamp and a floating balcony.', 'It’s on the National Register of Historic Places, and it still runs movies and shows.'], fun: ['Take a balcony seat', ['Best seat in the house. You put your feet up. You took them down.', 'The lamp alone was worth the ticket.', 'Double feature. You missed high tide.']] },
  saviour: { n: 'St. Saviour’s Church', c: '#4a4641', d: 'Granite, shingles and Tiffany glass.', b: 'Begun in 1877, and added to by the summer people.', t: ['It started small in 1877 and grew into a cross, with a square tower where the arms meet.', 'There are Tiffany windows inside. The old village burying ground is right beside it.'], fun: ['Look at the windows', ['The blue one put a stripe across your boots.', 'The sun came out just then. The whole floor lit up.', 'You took off your hat without thinking about it.']] },
  jesup: { n: 'Jesup Memorial Library', c: '#9c4f3d', d: 'Brick, limestone and quiet, 1911.', b: 'A gift to the town in 1911.', t: ['Maria DeWitt Jesup gave the building in memory of her husband, Morris, who had summered here.', 'One tall story of brick, a slate roof, and a door set deep in a limestone arch.'], read: 1 },
  balance: { n: 'Balance Rock', c: '#8d857e', d: 'A boulder the glacier forgot.', b: 'Parked here by the ice, some thousands of years back.', t: ['A glacier carried it here from somewhere inland and set it down on the ledge when the ice melted.', 'The Shore Path has run past it since the 1880s, and people have leaned on it for a picture the whole time.'], fun: ['Give it a push', ['Nope.', 'It moved. No, that was you.', 'A child told you to use your legs.']] },
  matchurch: { n: 'The island church', c: '#50565b', d: 'White clapboard, 1906.', b: 'Built by islanders in 1906.', t: ['It’s the island’s church, and also where the news gets passed around.', 'Ministers come out by boat, when the weather lets them.'], fun: ['Sit in the back pew', ['You can hear the ocean from in here. You can hear it from everywhere.', 'Somebody left a hymnbook open to the one about the sea.', 'Your pew creaked. It’s allowed.']] },
  school: { n: 'The one-room school', c: '#a5352b', d: 'All the grades, all at once.', b: 'One teacher, one room, every grade up to eight.', t: ['Maine still has a handful of one-room schools, nearly all of them on islands. This is one.', 'For high school, island kids move to the mainland.'], fun: ['Help with the spelling', ['“Matinicus.” They got it. You didn’t.', 'A second-grader explained tides to you, correctly.', 'You were given a gold star. You’re keeping it.']] },
  matlib: { n: 'The tiny library', c: '#5f828a', d: 'About the size of a bait shed.', b: 'Take one, bring one, latch the door.', t: ['Islanders opened it in 2016 in a building about the size of a garden shed.', 'Nobody sits at a desk. You write down what you took.'], read: 1 },
  post: { n: 'Matinicus Post Office', c: '#28406b', d: 'The mail, weather permitting.', b: 'Zip code 04851. Twenty miles out.', t: ['The mail comes out by small plane, and so do the groceries.', 'When the fog sits down, nothing comes at all, and nobody is very surprised.'], fun: ['Ask for your mail', ['One letter. It’s from Rick. It’s a brochure.', 'A postcard of you, with Big Larry. You look good.', '“Plane didn’t come.” It’s a beautiful day. “Didn’t come.”']] },
};
const WOOF = ['Woof. (His tag says Chowder. He goes where you go.)', '(He leans on your leg.)', '(He has found a stick. It’s a lobster claw.)', '(Tail going like a bait paddle.)', 'Woof! (There may be a gull.)'];
const FOOD = { cafe: { n: 'Harbor Cafe', b: '“Sit anywhere. Not there. That’s Wendell’s.”', c: '#b8300f', eat: ['coffee', 'chowder', 'pie'] }, diner: { n: 'Main Street Diner', b: '“The coffee’s hot and so’s the gossip.”', c: '#a5352b', eat: ['coffee', 'pie'], d: 'Coffee and pie.' }, chowder: { n: 'The Chowder House', b: 'On the landing, under the bowsprits.', c: '#22405a', eat: ['chowder', 'coffee'], d: 'Chowder and coffee.' }, icecream: { n: 'The ice cream parlor', b: 'Yes, there’s a lobster flavor. No, you don’t have to.', c: '#3f6f7f', eat: ['pie', 'coffee'], d: 'Pie, with ice cream on it.' }, pie: { n: 'The pie table', b: 'Money in the jar, please. We know your boat.', c: '#5b2f25', eat: ['pie'], d: 'Pie, on the honor system.' } };
const DEAL = { rockland: { n: 'The Harbor Park cooker', c: '#c2321f', b: 'The world’s greatest lobster cooker, they say, and nobody has argued.', q: 'Sell chix to the cooker', d: 'Pays extra for chix, once a day.', yes: 'Into the steam they go.' }, camden: { n: 'The windjammer’s cook', c: '#1f3b4d', b: 'Thirty passengers, one woodstove, and they were promised lobster.', q: 'Sell Selects to the schooner', d: 'Pays extra for Selects, once a day.', yes: 'The cook kissed the biggest one.' }, barharbor: { n: 'The lobster roll cart', c: '#c2321f', b: 'The line goes around the park. He’s running low.', q: 'Sell Quarters to the cart', d: 'Pays extra for Quarters, once a day.', yes: 'Butter’s already melting.' }, matinicus: { n: 'The trap pile', c: '#5b2f25', b: 'Good traps, seldom wet, twenty-five dollars.', q: 'Buy used traps', d: 'Cheap traps, once a day.', yes: 'He helped you load them. That’s high praise out here.' } };
const TOWNWORD = { rockland: ['Rockland', 'Brick blocks, a neon EAT, and the longest walk to a lighthouse in Maine.'], camden: ['Camden', 'Windjammers, a waterfall and a very fine hill.'], barharbor: ['Bar Harbor', 'Main Street climbs from the pier. Mind the ice cream.'], matinicus: ['Matinicus', 'One dirt road. Everybody already knows you’re here.'] };
function settle() { // the first time you walk into one of the other harbors
  const R = W.shore.walks.map(r => r.filter(p => canReach(p.x + p.sx, p.z + p.sz) && canReach(p.x - p.sx, p.z - p.sz))).filter(r => r.length > 4), rnd = G.rng(G.hash(town, 'folk'));
  people = FOLKS[town].map((f, i) => { const road = R[i % R.length], k = Math.floor(rnd() * road.length), p = road[k], dir = rnd() < .5 ? 1 : -1; return { ...f, road, k, dir, x: p.x + p.sx * dir, z: p.z + p.sz * dir, y: 0, a: rnd() * 6, v: 0, wait: rnd() * 5, talk: 0, cheer: 0, n: 0, pace: 1.6 + rnd() * .9 }; });
  { const q = closest(...G.outward(G.PORTS[town], -5.4, -11), 9); if (q) Object.assign(people[0], { road: null, x: q.x, z: q.z }); } // somebody at the head of the pier
  lost = []; doorsteps();
}
function doorsteps() { for (const p of W.shore.places) { if (!canReach(p.x, p.z)) { const q = closest(p.x, p.z, 9); if (q) { p.x = q.x; p.z = q.z; } } p.y = survey().get(Math.round(p.x) * 1000 + Math.round(p.z)) || ground(p.x, p.z) || 2; } }
function arrive(id) { // change towns: swap in its people, paths and pier
  id = id || 'stonington'; if (id === town && people.length) { W.goTown(id); return; } if (people.length) kept[town] = { people, lost, reach }; town = id; W.goTown(id); START = id === 'stonington' ? HOME : W.shore.start; guide = say = here = null;
  const k = kept[id]; if (k) ({ people, lost, reach } = k); else { reach = null; id === 'stonington' ? populate() : settle(); } if (!dog) dog = { x: 0, z: 0, y: 3, a: 0, v: 0, happy: 0 };
}
let strolls = []; function populate() {
  strolls = HB.roads.filter(r => r.length > 5).map(r => r.map((p, i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = HB.street - .1; return { x: p[0] + G.HX, z: p[1] + G.HZ, sx: -(b[1] - a[1]) / l * w, sz: (b[0] - a[0]) / l * w }; }));
  const R = HB.roads.filter(r => r.length > 5 && r.some(p => p[0] > -100 && p[0] < 70 && p[1] > -45)).map(r => r.map((p, i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = HB.street - .7; return { x: p[0] + G.HX, z: p[1] + G.HZ, sx: -(b[1] - a[1]) / l * w, sz: (b[0] - a[0]) / l * w }; }).filter(p => canReach(p.x, p.z) && p.z > -215)).filter(r => r.length > 4), rnd = G.rng(77);
  people = FOLK.map((f, i) => { const road = R[i % R.length], k = Math.floor(rnd() * road.length), p = road[k]; return { ...f, road, k, dir: rnd() < .5 ? 1 : -1, x: p.x, z: p.z, y: 0, a: rnd() * 6, v: 0, wait: rnd() * 5, talk: 0, cheer: 0, n: 0, pace: 1.6 + rnd() * .9 }; });
  // somebody to meet as soon as you're up the pier
  const near = closest(38, -115), j = people.find(p => p.name === 'Junie'); if (near) Object.assign(j, { road: null, x: near.x, z: near.z, a: .6 });
  if (!dog) dog = { x: START.x + 1, z: START.z - 6, y: 2.97, a: 0, v: 0, happy: 0 };
  lost = SPOTS.map(([x, z], i) => { const p = closest(x + G.HX, z + G.HZ, 40); return { i, x: p.x, z: p.z, y: p.y }; });
  doorsteps();
}

// ---------- Adventures: favors.js ----------
const fav = window.Favors.start({ now: () => ({ S, me, dog, people, town, start: START }), ground, blocked, canReach, closest, talk: (p, t) => talk(p, t), places: () => W.shore.places, toast: (...a) => api.toast(...a), banner: (...a) => api.banner(...a), save: () => api.save(), track: (...a) => api.track(...a), heel: () => { trail = []; }, quiet: () => { say = null; $('say').hidden = true; }, button: (d, t) => btn(d, t) }); let note = '';
const crowd = window.Crowd.start({ now: () => ({ S, me, town, start: START, places: W.shore.places, walks: W.shore.walks || strolls, quiet: !!fav.job || me.pet > 0 || !!say && say.p !== crowd.asking }), canReach, level: (x, z) => { const v = survey().get(Math.round(x) * 1000 + Math.round(z)), g = v === undefined ? null : ground(x, z, v); return g === null ? v : g; }, talk: (p, t) => talk(p, t), toast: (...a) => api.toast(...a), save: () => api.save(), track: (...a) => api.track(...a) }); // the tourists: crowd.js

// ---------- Walking ----------
function enter(state, id) { S = G.ashore(state); arrive(id); me = { x: START.x, z: START.z, y: 2.97, a: START.a, yaw: START.a, v: 0, cheer: 0 }; here = null; W.cam.yaw = 0; W.cam.pitch = 0; for (const q of lost) q.got = S.found.includes(q.i); watching = null; heel(); fav.arrive(); crowd.arrive(); }
let trail = [], watching = null, hit = 0; function heel() { trail = []; for (const [a, b] of [[1.3, .4], [-1.3, .4], [0, -1.5], [0, 0]]) { const x = me.x + a, z = me.z + b, y = ground(x, z, me.y); if (y !== null && !blocked(x, z, .3)) { Object.assign(dog, { x, z, y, a: me.a, v: 0, s: 0, go: false, name: 'Chowder' }); return; } } }
// Everybody comes down to the end of the pier for the fireworks
function watch(state) {
  enter(state, 'stonington'); const p = G.PORTS.stonington; Object.assign(me, { x: p.sx - 8.3, z: p.sz + 28.4, a: 0, yaw: 0, cheer: 1.5 }); Object.assign(dog, { x: me.x + 1.1, z: me.z + .2, y: 2.97, a: 0, happy: 60 }); fav.stop();
  watching = [[-10.1, 28.7], [-6, 27.9], [-9.8, 27.1], [-5.9, 26.3], [-10.2, 25.6], [-6.6, 25.2], [-10.1, 14], [-6.4, 14]].map(([x, z], i) => ({ ...people[i % people.length], road: null, x: p.sx + x, z: p.sz + z, y: 2.97, a: (i % 3 - 1) * .16, v: 0, talk: 0, cheer: 0 }));
}
function step(dt, right, fwd, steady) {
  const m = Math.hypot(right, fwd), top = 9.4 * (G.perk(S, 'coffee') ? 1.12 : 1); let want = 0;
  if (m > .15) { me.pet = 0; const a = Math.atan2(Math.sin(me.yaw) * fwd - Math.cos(me.yaw) * right, Math.cos(me.yaw) * fwd + Math.sin(me.yaw) * right); want = top * Math.min(1, m); me.a += wrap(a - me.a) * (1 - Math.exp(-dt * 12)); const da = wrap(a - me.yaw); if (!steady && Math.abs(da) < 2.5) me.yaw += clamp(da, -1, 1) * dt * .85 * Math.min(1, m); } // the view comes round slowly, so holding a side doesn't spin you in circles
  if (me.pet > 0) { me.pet -= dt; if (me.pet <= 0) trail = []; else if (!steady) me.yaw += wrap(me.a + 1.15 - me.yaw) * (1 - Math.exp(-dt * 3)); } // swing round to see it
  let bump = false; hit = Math.max(0, hit - dt); me.v = lerp(me.v, want, 1 - Math.exp(-dt * 9)); me.cheer = Math.max(0, me.cheer - dt);
  if (me.v > .05) { const X = me.x, Z = me.z;
    const nx = me.x + Math.sin(me.a) * me.v * dt, nz = me.z + Math.cos(me.a) * me.v * dt, stuck = blocked(me.x, me.z, .45), ok = (x, z) => ground(x, z, me.y) !== null && (stuck || !blocked(x, z, .45));
    if (ok(nx, nz)) { me.x = nx; me.z = nz; } else if (ok(nx, me.z)) me.x = nx; else if (ok(me.x, nz)) me.z = nz; 
    if (Math.hypot(me.x - X, me.z - Z) < me.v * dt * .3) { if (me.v > 5.5 && !hit) { bump = true; hit = 1.2; } me.v *= .5; } // up against something
  }
  const g = ground(me.x, me.z, me.y); if (g !== null) me.y = lerp(me.y, g, 1 - Math.exp(-dt * 14));
  fav.step(dt, bump); if (!watching) crowd.step(dt); for (const p of people) {
    p.talk = Math.max(0, p.talk - dt); const d = Math.hypot(p.x - me.x, p.z - me.z); p.y = ground(p.x, p.z) || p.y || 2; if (p.led) continue;
    if (d < 4.2 || !p.road) { p.v = 0; if (d < 7) p.a += wrap(Math.atan2(me.x - p.x, me.z - p.z) - p.a) * dt * 5; continue; } if (p.wait > 0) { p.wait -= dt; p.v = 0; continue; }
    const c = p.road[p.k], t = { x: c.x + c.sx * p.dir, z: c.z + c.sz * p.dir }, e = Math.hypot(t.x - p.x, t.z - p.z); // keep to the side, out of your way
    if (e < .8) { p.k += p.dir; if (p.k < 0 || p.k >= p.road.length) { p.dir *= -1; p.k += p.dir * 2; } if (Math.random() < .06) p.wait = 2 + Math.random() * 5; continue; }
    p.v = p.pace; p.a += wrap(Math.atan2(t.x - p.x, t.z - p.z) - p.a) * dt * 6; p.x += (t.x - p.x) / e * p.v * dt; p.z += (t.z - p.z) / e * p.v * dt;
  }
  { // Chowder walks where you walked, so he never cuts through a house
    const lead = fav.lead(); if (lead) trail = lead; const end = trail[trail.length - 1] || dog, ox = dog.x, oz = dog.z, oa = dog.a; if (!lead && Math.hypot(me.x - end.x, me.z - end.z) > .25) trail.push({ x: me.x, z: me.z }); let left = 0, q = dog, look = null;
    for (const t of lead ? trail : trail.concat(me)) { left += Math.hypot(t.x - q.x, t.z - q.z); q = t; if (!look && left > .7) look = t; } // look: a little way ahead, so he takes corners smoothly
    dog.happy = Math.max(0, dog.happy - dt); dog.go = lead ? left > .3 && Math.hypot(me.x - dog.x, me.z - dog.z) < (dog.go ? 9 : 5.5) : left > (dog.go ? 1.75 : 2.5); dog.s = lerp(dog.s || 0, dog.go && !(me.pet > 0) ? lead ? Math.min(7.6, 2 + left) : clamp(me.v + (left - 2.3) * 2.2, .9, 14) : 0, 1 - Math.exp(-dt * 6));
    if (me.pet > 0) { if (!lead) trail = []; const X = me.sit.x - dog.x, Z = me.sit.z - dog.z, D = Math.hypot(X, Z), m = Math.min(D, dt * Math.min(3.2, .4 + D * 5)); if (D > .001) { dog.x += X / D * m; dog.z += Z / D * m; } dog.a += wrap(me.a + 1.57 - dog.a) * (1 - Math.exp(-dt * 6)); }
    else {
      let go = Math.min(dog.s * dt, Math.max(0, left - (lead ? 0 : 1.5))); while (go > 0 && trail.length) { const t = trail[0], d = Math.hypot(t.x - dog.x, t.z - dog.z); if (d < .02) { trail.shift(); continue; } const m = Math.min(d, go); dog.x += (t.x - dog.x) / d * m; dog.z += (t.z - dog.z) / d * m; go -= m; if (m === d) trail.shift(); }
      const to = dog.s > .4 && look ? look : me, turn = wrap(Math.atan2(to.x - dog.x, to.z - dog.z) - dog.a); if (dog.s > .4 || Math.abs(turn) > .35 || dog.turning) { dog.turning = Math.abs(turn) > .06; dog.a += clamp(turn * (1 - Math.exp(-dt * 9)), -dt * 7, dt * 7); }
    }
    if (dt > 0) dog.v = lerp(dog.v, Math.min(14, Math.hypot(dog.x - ox, dog.z - oz) / dt + Math.abs(wrap(dog.a - oa)) / dt * .22), 1 - Math.exp(-dt * 14)); // how fast he really moved, for his legs
    const h = ground(dog.x, dog.z, dog.y), sx = Math.sin(dog.a) * .4, sz = Math.cos(dog.a) * .4, f = ground(dog.x + sx, dog.z + sz, dog.y), r = ground(dog.x - sx, dog.z - sz, dog.y); if (h !== null) dog.y = lerp(dog.y, h, 1 - Math.exp(-dt * 16));
    dog.tilt = lerp(dog.tilt || 0, f !== null && r !== null ? clamp(Math.atan2(f - r, .8), -.4, .4) : 0, 1 - Math.exp(-dt * 8));
  }
  for (const q of lost) if (!q.got && Math.hypot(q.x - me.x, q.z - me.z) < 1.9) { q.got = true; G.findBuoy(S, q.i); me.cheer = 1.4; if (S.found.length === G.LOST) { Snd.play('big'); api.banner('All ten buoys', '“For whoever keeps the boat.” Your buoys are gold now.'); } else { Snd.play('cash'); api.toast(`One of grandfather’s buoys! $25 tucked inside. ${S.found.length} of ${G.LOST} found.`, 3800, 'good'); } }
  if (guide && Math.hypot(guide.x - me.x, guide.z - me.z) < 5) guide = null;
  if (say) { say.t -= dt; if (say.t <= 0 || Math.hypot(say.p.x - me.x, say.p.z - me.z) > 11) say = null; }
  bubble();
}
function bubble() { const e = $('say'), p = say && W.project(say.p.x, (say.p.y || 2) + 2.9, say.p.z); e.hidden = !p; if (p) { e.style.left = clamp(p.x, 150, innerWidth - 150) + 'px'; e.style.top = clamp(p.y, 190, innerHeight - 180) + 'px'; } }
function talk(p, text) { say = { p, t: 3 + text.length * .055 }; $('say-n').textContent = p.name; $('say-t').textContent = text; bubble(); }
function context() {
  const d = p => Math.hypot(p.x - me.x, p.z - me.z), q = W.shore.places.filter(p => d(p) < 2.8).sort((a, b) => d(a) - d(b))[0], f = people.filter(p => d(p) < 4).sort((a, b) => d(a) - d(b))[0];
  const near = f && d(f), A = watching ? null : crowd.prompt(); here = fav.prompt() || (A && !(q && d(q) < d(A.p)) && !(near < d(A.p)) ? A : q ? { id: 'place', p: q, t: q.id === 'crates' ? 'Run the crates' : q.id === 'lobster' ? 'Pose with Big Larry' : /^stand_|^(pie|green|amphi|falls|balance)$/.test(q.id) ? `Stop at ${q.name}` : `Go in ${q.name}` } : f ? { id: 'talk', p: f, t: `Talk to ${f.name}` } : d(START) < 5 ? { id: 'board', t: 'Back to your boat' } : !watching && crowd.closest() || (d(dog) < 3 && me.v < .4 && !dog.happy ? { id: 'dog', t: 'Pet Chowder' } : null)); return here;
}
function act() {
  if (!here) return; const h = here;
  if (h.id === 'board') return api.board();
  if (h.id === 'favor') { h.p.talk = 3; const p = h.p, f = Math.atan2(me.x - p.x, me.z - p.z), seen = a => [2, 3.5, 5, 6.4].every(d => !blocked(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, .6)), a = [1.2, -1.2, .9, -.9, 1.6, -1.6, .6, -.6, 2.1, -2.1].map(t => f + t).find(seen); return open({ id: 'favor', x: p.x, z: p.z, bx: p.x, bz: p.z, f: a === undefined ? f + .6 : a, y: p.y, person: 1 }); } // seen from a side with no house in the way
  if (h.id === 'answer') { Snd.play('tap'); return crowd.answer(); } if (h.id === 'visitor') { Snd.play('tap'); return crowd.ask(h.p); }
  if (h.id === 'talk') { const l = h.p.lines; h.p.talk = 3; Snd.play('tap'); return talk(h.p, l[h.p.n++ % l.length]()); }
  if (h.id === 'dog') { // kneel facing him, wherever there's room for him to stand side-on
    const a0 = Math.atan2(dog.x - me.x, dog.z - me.z); for (const t of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) { const a = a0 + t, x = me.x + Math.sin(a) * .86, z = me.z + Math.cos(a) * .86, y = ground(x, z, me.y); me.sit = { x, z }; me.a = a; if (y !== null && Math.abs(y - me.y) < .35 && !blocked(x, z, .5)) break; }
    me.pet = 4.2; me.v = 0; dog.happy = 8; me.cheer = 0; Snd.play('woof'); const n = dog.n = (dog.n || 0) + 1; return talk(dog, WOOF[(n - 1) % WOOF.length]); }
  if (h.p.id === 'lobster') { me.cheer = 2; Snd.play('big'); if (G.claim(S, 'larry') && !S.seen.larry) { S.seen.larry = 1; S.rep = Math.min(100, S.rep + 1); api.toast('A tourist took your picture. You’re on a postcard now. +1 reputation', 3800, 'good'); } else api.toast('Big Larry remains the world’s third-largest lobster.', 3000); return; }
  open(h.p);
}

// ---------- Inside ----------
const row = (name, desc, right) => `<div class="row"><div><h3>${name}</h3><p>${desc}</p></div><div class="r">${right}</div></div>`;
const btn = (d, t, off, hot) => `<button class="btn ${hot === false ? '' : 'primary'}" data-do="${d}" ${off ? 'disabled' : ''}>${t}</button>`;
// Where to stand to see the front of a building without somebody else's house in the way
function sight(p) {
  if (p.person || p.shot) return; const own = q => { const a = p.bx - q.x, b = p.bz - q.z; return Math.abs(a * q.c - b * q.s) < q.w + .3 && Math.abs(a * q.s + b * q.c) < q.d + .3; }, L = W.shore.solids.concat(W.shore.wharf).filter(q => !own(q)), f = p.view === undefined ? p.f : p.view;
  const hit = (x, z) => L.some(q => { const a = x - q.x, b = z - q.z; return Math.abs(a * q.c - b * q.s) < q.w + 1 && Math.abs(a * q.s + b * q.c) < q.d + 1; }), far = Math.hypot(p.x - p.bx, p.z - p.bz) + (innerWidth > 900 ? 13 : 17), door = Math.hypot(p.x - p.bx, p.z - p.bz) / far; let best = null;
  for (const t of [0, .3, -.3, .6, -.6, .9, -.9]) for (const k of [1, .85, .7, .55]) { const a = f + t, o = far * k; let n = 0; for (const s of [1, 3, 5]) { const x = p.bx + Math.sin(a) * o + Math.cos(a) * s, z = p.bz + Math.cos(a) * o - Math.sin(a) * s; for (let i = 0; i <= 14; i++) { const u = i / 14; if (u * k > door * .9 && hit(p.bx + (x - p.bx) * u, p.bz + (z - p.bz) * u)) { n++; break; } } } const cost = n * 10 + Math.abs(t) * 1.2 + (1 - k) * 2 + (k < .6 ? .15 : 0); if (!best || cost < best.cost) best = { cost, a, k, n }; }
  p.shot = best;
}
function open(p) { sight(p); at = p; place = p.id; tale = null; fun = note = ''; say = null; $('say').hidden = true; Snd.play('bell'); api.mode('place'); api.show('place'); draw(); $('p-body').scrollTop = 0; stampIt(p.id); }
function stampIt(id) {
  const r = G.stamp(S, id); if (!r) return; const L = G.SIGHTS[town], n = L.filter(q => S.stamps.includes(q)).length, name = G.PORTS[town].name; api.save();
  if (r.all) { Snd.play('big'); api.toast(`The whole coast, stamped. ${money(150)}, and Lighthouse white paint is waiting at the Trading Post.`, 6000, 'good'); } else if (r.town) { Snd.play('big'); api.toast(`You’ve seen all of ${name}. ${money(150)} from the chamber of commerce, and +3 reputation.`, 5000, 'good'); } else api.toast(`Passport stamped: ${n} of ${L.length} in ${name}`, 3000, 'good');
}
const LOG = ['“May 3, 1961. Bought the wharf. Told Ruth it was a small wharf.”', '“July 9, 1968. Hauled ninety. Cold hands, warm engine, good day.”', '“The lobsters go shallow to shed at midsummer. By August’s end they walk back to the deep. Follow them.”', '“If five of your traps sit on a ground and few of anyone else’s, it starts to feel like yours. It fishes that way too.”', '“Never take a short one. The warden is patient, and so is the ocean.”', '“Sept 14, 1979. Blue lobster. Let him go. Told no one. Writing it here.”', '“Hid another buoy today. The youngster is getting quick at finding them.”', '“A trap wants a full night. So do I.”'];
let tale = null, guide = null, fun = '';
const WHAT = { shop: 'Bait, hats, paint and buoy colors.', cafe: 'Coffee, chowder and pie.', opera: 'The nightly tall-tale contest.', library: 'Logbooks, forecasts and where they’re biting.', crates: 'Run till you’re wet.', lobster: 'Twenty feet of fiberglass.', boat: 'Tied up at the pier.' };
const TALES = [
  ['How big was the one that got away?', ['Big. Fourteen pounds, on my mother’s bathroom scale.', 'So big it had its own mooring.', 'It’s the reason Vinalhaven has a harbor. It sat there.']],
  ['And how thick was the fog?', ['Couldn’t see my own bow. Steered by the smell of the cafe.', 'I drove a nail in it and hung up my coat.', 'We cut it in blocks and sold it to California.']],
  ['What did the storm do to your boat?', ['Took the antenna and most of a sandwich.', 'Blew her clean over Isle au Haut. Landed in the same slip.', 'Blew us into last Tuesday. I hauled the same traps twice.']],
  ['How cold was it that winter?', ['Froze the bait solid. Used it as a hammer.', 'Our words froze on deck. In April it got very loud.', 'The lighthouse beam froze. We used it as a footbridge.']],
  ['And your grandfather? Was he a strong man?', ['Hauled by hand till he was seventy-five.', 'He once towed the ferry home. By the rope. In his teeth.', 'He pulled the plug in Penobscot Bay to find his watch. That’s low tide.']],
];
const MOOD = [['A man in the front row folds his arms. “Keep it honest, now.”', 'Somebody’s grandmother narrows her eyes at you.', '“I was THERE that year,” says a voice in the dark.'], ['The crowd leans in. They’ll buy a little stretch.', 'A few smiles. “Go on, then,” somebody says.', 'The piano player gives you a slow nod.'], ['The balcony is stamping its feet. They want blood.', '“BIGGER!” somebody hollers.', 'Half the room is already wiping its eyes.']];
function draw() {
  const el = $('p-body'); let h = ''; const head = (a, b, c) => { $('p-name').textContent = a; $('p-blurb').textContent = b; $('place').style.setProperty('--roof', c); }; $('p-cash').textContent = money(S.cash);
  if (place === 'favor') { const q = fav.draw(); if (!q) return leave(); head(q.n, q.b, '#7a4a24'); h = q.h; }
  else if (place === 'shop') {
    head('The Trading Post', 'If they don’t have it, you don’t need it.', '#1f7480'); const d = G.DAILY.bait, k = G.KEEPS.oilskins;
    h = row(`${d.name} <b class="px">${money(d.cost)}</b>`, d.blurb, G.perk(S, 'bait') ? '<span class="muted">Aboard</span>' : btn('treat:bait', 'Buy', S.cash < d.cost)) + row(`${k.name} <b class="px">${money(k.cost)}</b>`, k.blurb, S.own.oilskins ? '<span class="muted">Yours</span>' : btn('keep:oilskins', 'Buy', S.cash < k.cost));
    for (const [kind, s] of Object.entries(G.STYLE)) h += `<h4>${s.name}</h4><div class="swatches">${s.list.map(([id, n, c]) => { const own = G.owns(S, kind, id), on = S.style[kind] === id; return `<button class="swatch" data-do="wear:${kind}:${id}" aria-pressed="${on}" ${!own && (c < 0 || S.cash < c) ? 'disabled' : ''}>${id[0] === '#' ? `<i style="background:${id}"></i>` : ''}<b>${n}</b><span>${on ? (kind === 'hat' || kind === 'coat' ? 'On you' : 'In use') : own ? 'Yours' : c < 0 ? (c === -2 ? `Stamp all ${G.ALLSIGHTS.length} landmarks` : `Find all ${G.LOST} lost buoys`) : money(c)}</span></button>`; }).join('')}</div>`;
  } else if (FOOD[place]) {
    const f = FOOD[place]; head(f.n, f.b, f.c); for (const id of f.eat) { const d = G.DAILY[id]; h += row(`${d.name} <b class="px">${money(d.cost)}</b>`, d.blurb, G.perk(S, id) ? '<span class="muted">Had it today</span>' : btn('treat:' + id, 'Order', S.cash < d.cost)); }
    if (place === 'cafe' || place === 'diner') h += `<h4>Overheard at the counter</h4><p class="lead">“${G.PORTS[bestPort('chix')].name}’s paying $${G.price(S, bestPort('chix'), 'chix').toFixed(2)} for chix today. Highway robbery, if you’re the highway.”</p>`;
  } else if (place === 'library') {
    head('Public Library', 'Your grandfather’s logbooks fill a whole shelf.', '#1f6b4c'); const b = bestGrounds(), wx = G.weatherOn(S, S.day + 1), run = G.runOn(S, S.day + 1), p = bestPort('select');
    h = `<blockquote>${LOG[(S.day - 1) % LOG.length]}</blockquote><h4>From the reading room</h4>` + row('Best bottom right now', `${b[0].name}, then ${b[1].name} and ${b[2].name}.`, '') + row('Tomorrow’s forecast', `${G.forecast(S, S.day + 1)}.${wx === 'gale' ? ' Bring in any traps you have in open water.' : wx === 'fog' ? ' Know your headings.' : ''}`, '') + (run ? row('Where they’re running', `${run.g.name}, tomorrow${run.last ? ' until Rick gets there' : ' and the day after'}. Offshore, so watch the sky.`, '') : '') + row('Best price for Selects', `${G.PORTS[p].name}, at $${G.price(S, p, 'select').toFixed(2)} a pound today.`, '') + row('Grandfather’s lost buoys', S.found.length >= G.LOST ? 'You found all ten. The librarian cried a little.' : `${S.found.length} of ${G.LOST} found. They’re painted orange, and he liked a view.`, '');
  } else if (place === 'crates') {
    head('Lobster-Crate Race', 'A string of floating crates. Run until you’re wet.', '#e0481a'); const best = S.town.crates || 0;
    h = row('How far can you get?', `The first run each day pays ${money(1)} a crate, up to ${money(40)}. Your best: ${best ? best + ' crates' : 'none yet'}.`, btn('crates', 'Run', false)) + '<p class="lead">Tap to hop from crate to crate. It keeps getting faster.</p>';
  } else if (place === 'map') {
    head(town === 'stonington' ? 'Around town' : 'Around ' + G.PORTS[town].name, 'Pick a place and follow the light.', '#34566d'); const list = W.shore.places.map(p => ({ id: p.id, name: p.name, d: Math.hypot(p.x - me.x, p.z - me.z) })).concat([{ id: 'boat', name: 'your boat', d: Math.hypot(START.x - me.x, START.z - me.z) }]);
    h = fav.list(row, btn) + list.sort((a, b) => a.d - b.d).map(p => row(p.name[0].toUpperCase() + p.name.slice(1), `${WHAT[p.id] || (SIGHT[p.id] || FOOD[p.id] || DEAL[town]).d}${S.stamps.includes(p.id) ? ' <b>Stamped.</b>' : ''} About a ${Math.max(1, Math.round(p.d / 9 / 5)) * 5}-second walk.`, btn('guide:' + p.id, 'Show me', false, false))).join('') + `<h4>Coast passport</h4><p class="lead">${Object.entries(G.SIGHTS).map(([t, L]) => `${G.PORTS[t].name} ${L.filter(q => S.stamps.includes(q)).length} of ${L.length}`).join(' · ')}. Finish a town for ${money(150)}.</p>`;
  } else if (SIGHT[place]) {
    const q = SIGHT[place]; head(q.n, q.b, q.c); h = q.t.map(t => `<p class="lead">${t}</p>`).join('');
    if (q.fun) h += fun ? `<p class="mood">${fun}</p>` : btn('fun', q.fun[0], false, false);
    if (q.sky) { const f = G.front(S, S.day), n = G.front(S, S.day + 1), say = (f, d) => !f ? `No gale or fog all ${d}.` : `${f.wx === 'gale' ? 'A gale' : 'Fog'} at ${G.oclock(f.at)}, on the dot.`; h += '<h4>In the keeper’s logbook</h4>' + row('Today', say(f, 'day'), '') + (S.day < G.len(S) ? row('Tomorrow', say(n, 'day'), '') : ''); }
    if (q.read) { const b = bestGrounds(), g = ['chix', 'quarter', 'select'].map(g => `${G.GRADES[g].name}: ${G.PORTS[bestPort(g)].name}, $${G.price(S, bestPort(g), g).toFixed(2)}`); h += '<h4>From the reading room</h4>' + row('Best bottom right now', `${b[0].name}, then ${b[1].name}.`, '') + row('Best prices today', g.join('. ') + '.', ''); }
  } else if (place.startsWith('stand_')) {
    const q = DEAL[town], d = G.STANDS[town], gone = S.town[place] === S.day; head(q.n, q.b, q.c);
    if (d.traps) { const n = Math.min(d.traps, G.TRAP_MAX[S.hull] - G.trapsOwned(S), Math.floor(S.cash / d.each)); h = row(`${q.q} <b class="px">${money(d.each)} each</b>`, gone ? 'That’s all he’ll part with today.' : n < 1 ? (S.cash < d.each ? 'You’re short of cash.' : 'You already own as many traps as your boat can tend.') : `${n} of them, stacked and ready. A new one costs ${money(G.costOf(S, 'trap', 1, 'stonington'))} at home.`, gone ? '<span class="muted">Done for today</span>' : btn('stand', `Buy ${n > 0 ? n : ''}`, n < 1)); }
    else { const n = Math.min(d.lb, S.hold[d.grade]), p = G.price(S, town, d.grade); h = row(`${q.q} <b class="px">$${(p * d.up).toFixed(2)}/lb</b>`, gone ? 'All set until tomorrow.' : n < 1 ? `Bring some in your hold. They’ll take up to ${d.lb} lb a day.` : `The pier pays $${p.toFixed(2)}. They’ll take ${n < 10 ? n.toFixed(1) : Math.round(n)} lb of yours.`, gone ? '<span class="muted">Done for today</span>' : btn('stand', 'Sell', n < 1)); }
    h += fun ? `<p class="mood">${fun}</p>` : '';
  } else {
    head('Opera House', 'Tonight and every night: the Tall-Tale Contest.', '#1f5b4a');
    if (!tale) h = S.town.tale === S.day ? '<p class="lead">You’ve had your turn on stage today. Come back tomorrow with a better story.</p>' : `<p class="lead">Three questions from the crowd. Read the room, then stretch the truth exactly as far as they’ll let you. The winner takes ${money(80)}.</p>` + btn('tale', 'Take the stage');
    else if (tale.end) h = `<p class="big">${tale.end}</p>` + btn('leave', 'Take a bow');
    else { const t = TALES[tale.q[tale.i]]; h = `<p class="mood">${tale.react ? `<b>${tale.react}</b> ` : ''}${MOOD[tale.want[tale.i]][tale.q[tale.i] % 3]}</p><h3 class="ask">“${t[0]}”</h3><div class="stack">${tale.order[tale.i].map(k => btn('say:' + k, t[1][k], false, false)).join('')}</div>`; }
  }
  if (place !== 'map' && place !== 'favor') h = (note ? `<h4>The quarry payroll</h4><blockquote>${note}</blockquote>` : fav.hunt(place)) + h;
  el.innerHTML = h; $('p-leave').textContent = place === 'favor' ? 'Not right now' : place === 'map' ? 'Close' : place === 'crates' ? 'Stay dry' : 'Back outside';
}
function click(e) {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; const [k, i, j] = b.dataset.do.split(':');
  if (k === 'favor') { leave(); return fav.go(); } if (k === 'hunt') { const n = fav.dig(place); if (n === null) return leave(); note = n; draw(); $('p-body').scrollTop = 0; return api.save(); }
  if (k === 'treat') { if (G.treat(S, i)) { Snd.play('cash'); api.toast({ bait: 'Fresh herring aboard. You’ll smell it till Thursday.', coffee: 'Hot, black and bottomless.', chowder: 'You can feel your hands again.', pie: 'Wendell got the biggest slice. +1 reputation' }[i], 2800, 'good'); } }
  else if (k === 'fun') { const L = SIGHT[place].fun[1]; fun = L[(S.day + place.length) % L.length]; Snd.play('good'); }
  else if (k === 'stand') { const n = G.stand(S, town); if (n) { Snd.play('cash'); fun = DEAL[town].yes; api.toast(G.STANDS[town].traps ? `${n} trap${n > 1 ? 's' : ''} aboard` : `Sold for ${money(n)}`, 2600, 'good'); } }
  else if (k === 'keep') { if (G.keep(S, i)) Snd.play('big'); }
  else if (k === 'wear') { const had = G.owns(S, i, j); if (G.wear(S, i, j)) Snd.play(had ? 'tap' : 'cash'); }
  else if (k === 'crates') return crates();
  else if (k === 'leave') return leave();
  else if (k === 'guide') { guide = i === 'favor' ? fav.asker : i === 'boat' ? START : W.shore.places.find(p => p.id === i); return leave(); }
  else if (k === 'tale') { if (!G.claim(S, 'tale')) return draw(); const r = G.rng(G.hash(S.seed, 'tale', S.day)), pick = n => Math.floor(r() * n), q = [0, 1, 2, 3, 4].map(v => [r(), v]).sort((a, c) => a[0] - c[0]).map(v => v[1]).slice(0, 3); tale = { q, want: q.map(() => pick(3)), order: q.map(() => [0, 1, 2].map(v => [r(), v]).sort((a, c) => a[0] - c[0]).map(v => v[1])), i: 0, pts: 0 }; Snd.play('horn'); }
  else if (k === 'say') { const off = +i - tale.want[tale.i], good = !off; tale.pts += good ? 2 : Math.abs(off) === 1 ? 1 : 0; tale.react = good ? 'The whole room roars!' : off > 0 ? 'Too tall. Somebody coughs.' : 'A little dry. Somebody yawns.'; Snd.play(good ? 'good' : 'bad'); if (++tale.i === 3) { const p = tale.pts, [n, rep, t] = p === 6 ? [80, 3, 'A standing ovation! They carry you around the block.'] : p >= 4 ? [40, 1, 'Second place, and a firm handshake from Hattie.'] : [10, 0, 'Polite applause. One tomato. It was a good tomato.']; G.prize(S, n, rep); tale.end = `${t} You win ${money(n)}.`; Snd.play(p >= 4 ? 'big' : 'tap'); } }
  draw(); api.save();
}
function leave() { api.walk(); if (place === 'map' || place === 'favor') return; if (place === 'shop') me.cheer = .8; me.yaw = at.f; me.a = at.f; }

// ---------- The crate race, on a 360 x 480 canvas with a single button ----------
function play(g, title) {
  game = g; g.over = false; api.mode('play'); api.show('play'); $('g-title').textContent = title; $('g-again').hidden = true; $('g-quit').textContent = 'Leave'; const c = $('g-canvas'), d = Math.min(2, devicePixelRatio || 1); c.width = 360 * d; c.height = 480 * d; let last = 0; cancelAnimationFrame(raf);
  const tick = t => { if (game !== g) return; const dt = Math.min(.033, (t - last) / 1000 || .016); last = t; g.step(dt); const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); g.draw(x); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick);
}
function done(text, again) { game.over = true; $('g-text').textContent = text; $('g-again').hidden = false; $('g-again').textContent = again; api.save(); }
const quit = () => { game = null; cancelAnimationFrame(raf); api.mode('place'); api.show('place'); draw(); };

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
  init(a) { api = a; $('p-body').addEventListener('click', click); $('p-leave').addEventListener('click', leave); $('g-quit').addEventListener('click', quit); $('g-again').addEventListener('click', () => { crates(); }); $('g-canvas').addEventListener('pointerdown', e => { e.preventDefault(); if (game) game.tap(); }); },
  enter, watch, step, context, act, leave, quit, canReach, ground,
  tap() { if (game) game.over ? $('g-again').click() : game.tap(); },
  map() { place = 'map'; $('say').hidden = true; api.mode('place'); api.show('place'); draw(); $('p-body').scrollTop = 0; }, get inside() { return place !== 'map'; }, get town() { return town; }, get start() { return START; }, get word() { return town === 'barharbor' && G.cruise(S, S.day) ? ['Bar Harbor', 'A cruise ship is in, and so is everybody on it.'] : TOWNWORD[town]; }, survey, get guide() { return guide; }, get way() { return guide || fav.way(); }, get job() { return fav.hud(); }, get marks() { return fav.marks(); }, favors: fav, tourists: crowd,
  hush() { fav.stop(); crowd.hush(); guide = null; say = null; $('say').hidden = true; },
  view: () => me && { x: me.x, y: me.y, z: me.z, a: me.a, yaw: me.yaw, speed: me.v, cheer: me.cheer, pet: me.pet > 0, people: watching || people, crowd: watching ? [] : crowd.list, dog, lost, at, marks: watching ? [] : fav.marks() },
  get me() { return me; }, get people() { return people; }, get lost() { return lost; }, get game() { return game; }, turn(d) { if (me) me.yaw += d; },
};
})();
