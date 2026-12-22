// Walks ashore in the other four harbors and opens every door. Run: node tests/towns.js [rockland|camden|barharbor|matinicus]   (needs Playwright)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x === undefined ? '' : x); };
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => { bad++; console.log('ERROR', e.message); }); await p.route(/googletag/, r => r.abort());
  const open = async () => { await p.goto('file://' + path.resolve(__dirname, '../index.html')); await p.waitForFunction('window.Game && document.getElementById("load").hidden'); }, mode = () => p.evaluate(() => Game.mode), steps = n => p.evaluate(n => { for (let i = 0; i < n; i++) Game.step(.05); }, n);
  await open(); await p.evaluate(() => { World.update = () => {}; Game.begin({ seed: 5 }); Game.S.cash = 3000; Game.openDock('stonington'); }); // no drawing: this checks the rules
  const towns = process.argv[2] ? [process.argv[2]] : ['rockland', 'camden', 'barharbor', 'matinicus'];
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('p-body').scrollWidth <= document.getElementById('p-body').clientWidth);
  const visit = async id => { await p.evaluate(id => { const q = World.shore.places.find(p => p.id === id); Object.assign(Shore.me, { x: q.x, z: q.z, y: q.y, v: 0 }); }, id); await steps(4); await p.tap('#act'); };
  // the other four harbors: every door can be walked to, every landmark stamps, nobody ends up in the water
  for (const id of towns) {
    await p.evaluate(id => { Game.S.hour = 9; Object.assign(Game.S.hold, { chix: 5, quarter: 5, select: 5 }); Game.S.cash = 2000; Game.openDock(id); }, id); await p.tap('#d-ashore');
    ok(`${id}: ashore, and every place can be reached`, await mode() === 'walk' && await p.evaluate(id => Shore.town === id && World.shore.places.every(q => Shore.canReach(q.x, q.z)) && Sim.SIGHTS[id].every(s => World.shore.places.some(q => q.id === s)), id));
    ok(`${id}: wandering stays dry`, await p.evaluate(() => { const r = Sim.rng(4); let n = 0; for (let i = 0; i < 6000; i++) { if (i % 30 === 0) n = r() * 6.28; Shore.step(.05, Math.sin(n), Math.cos(n)); const m = Shore.me; if (Shore.ground(m.x, m.z, m.y) === null || !isFinite(m.x + m.y + m.z)) return false; } return true; }));
    ok(`${id}: locals talk`, await p.evaluate(() => Shore.people.length > 2 && Shore.people.every(q => q.lines.every(l => l() && !/undefined|NaN/.test(l())))));
    const list = await p.evaluate(() => World.shore.places.map(q => q.id)), c0 = await p.evaluate(() => Game.S.cash); let good = true;
    for (const q of list) { await visit(q); good = good && await mode() === 'place' && await fits() && await p.evaluate(() => !/undefined|NaN/.test(document.getElementById('place').textContent)); const d = p.locator('#p-body [data-do=fun], #p-body [data-do=stand]'); if (await d.count()) await d.first().tap(); await p.tap('#p-leave'); }
    ok(`${id}: all ${list.length} doors open`, good); ok(`${id}: stamped, paid, and the stand dealt once`, await p.evaluate(([id, c0]) => Sim.SIGHTS[id].every(q => Game.S.stamps.includes(q)) && Game.S.cash !== c0 && Sim.stand(Game.S, id) === 0, [id, c0]));
    await p.evaluate(() => { Object.assign(Shore.me, { x: Shore.start.x, z: Shore.start.z, y: 2.97, v: 0 }); }); await steps(2); await p.tap('#act'); ok(`${id}: back aboard here`, await mode() === 'dock' && (await p.textContent('#d-name')) === await p.evaluate(id => Sim.PORTS[id].name, id));
  }
  ok('full passport unlocks the paint', await p.evaluate(() => { const S = Game.S, before = Sim.owns(S, 'paint', '#dfe9ea'), n = S.stamps.length; for (const q of Sim.ALLSIGHTS) Sim.stamp(S, q); return (n === Sim.ALLSIGHTS.length || !before) && Sim.owns(S, 'paint', '#dfe9ea') && !Sim.stamp(S, 'strand'); }));
  await b.close(); process.exit(bad ? 1 : 0);
})();
