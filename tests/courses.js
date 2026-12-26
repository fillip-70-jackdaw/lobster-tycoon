// The autopilot gets from every harbor to every other one, and out to the home grounds: node tests/courses.js
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); let bad = 0;
  p.on('pageerror', e => { bad++; console.log('FAIL', e.message); }); await p.route(/googletag/, r => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../index.html')); await p.waitForFunction('window.Game && document.getElementById("load").hidden', null, { timeout: 45000 });
  const R = await p.evaluate(() => {
    World.update = () => {}; Game.freeze = true; const $ = i => document.getElementById(i), out = [], P = Object.values(Sim.PORTS), spots = P.map(q => ({ n: q.id, x: q.dock.x, z: q.dock.z, id: q.id })).concat([{ n: 'home ground', x: 30, z: 51 }]);
    for (const a of P) for (const t of spots) {
      if (t.id === a.id) continue; Game.begin({ seed: 12, days: 30 }); const S = Game.S; S.hour = 6; Game.openDock(a.id, true); $('d-leave').click(); Game.openChart();
      const q = Game.chartSpot(t.x, t.z, t.id); $('m-canvas').dispatchEvent(new MouseEvent('click', { clientX: q.x, clientY: q.y, bubbles: true })); if ($('m-go').disabled) { out.push([a.id, t.n, 'no course', 0]); continue; } $('m-go').click();
      let n = 0, tries = 0; while (Game.mode === 'sail' && Game.auto && n++ < 6000) { S.hour = Math.min(S.hour, 12); tries = Game.auto.tries; Game.step(.05); } out.push([a.id, t.n, Math.round(Sim.dist(t, S.boat)), tries]);
    } return out;
  });
  for (const [a, t, d, n] of R) { const ok = typeof d === 'number' && d < 25; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', `${a} to ${t}: stops ${d} away${n ? `, ${n} bumps` : ''}`); }
  await b.close(); process.exit(bad ? 1 : 0);
})();
