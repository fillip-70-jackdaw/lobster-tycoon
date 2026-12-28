// Every dock and wharf in every town joins the land (or another dock that does), and you can walk onto it.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 390, height: 700 } }); let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x || ''); };
  p.on('pageerror', e => ok('no errors', false, e.message)); await p.route(/googletag/, r => r.abort()); await p.goto('file://' + require('path').resolve(__dirname, '../index.html')); await p.waitForFunction('window.Game && document.getElementById("load").hidden', null, { timeout: 60000 });
  await p.evaluate(() => { Game.freeze = true; World.look(6, true); World.update = () => {}; Game.begin({ seed: 5 }); });
  for (const t of ['stonington', 'rockland', 'camden', 'barharbor', 'matinicus']) {
    const r = await p.evaluate(t => {
      Game.S.hour = 12; Game.openDock(t, true); Game.goAshore(); const D = World.shore.decks, on = (d, x, z, m) => { const a = x - d.x, c = z - d.z; return Math.abs(a * d.c - c * d.s) <= d.w + m && Math.abs(a * d.s + c * d.c) <= d.d + m; };
      const pts = d => { const o = []; for (let u = -1; u <= 1.001; u += .5 / d.w) for (let v = -1; v <= 1.001; v += .5 / d.d) o.push([d.x + d.c * d.w * u + d.s * d.d * v, d.z - d.s * d.w * u + d.c * d.d * v]); return o; };
      const P = D.map(pts), land = D.map((d, i) => P[i].some(q => Sim.height(q[0], q[1]) > d.y - .9)), join = land.slice(); for (let k = 0; k < 9; k++) D.forEach((d, i) => { if (!join[i] && D.some((e, j) => join[j] && Math.abs(e.y - d.y) < 1.2 && P[i].some(q => on(e, q[0], q[1], .3)))) join[i] = true; });
      // everywhere you can walk to from your boat
      const s = Shore.start, seen = new Set(), key = (x, z) => x + ',' + z, Q = [[0, 0]]; seen.add('0,0'); while (Q.length && seen.size < 90000) { const [x, z] = Q.pop(); for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = key(x + a, z + c); if (!seen.has(n) && Shore.canReach(s.x + (x + a) * .8, s.z + (z + c) * .8)) { seen.add(n); Q.push([x + a, z + c]); } } }
      const W = [...seen].map(k => k.split(',').map(v => +v * .8)).map(q => [q[0] + s.x, q[1] + s.z]);
      return D.map((d, i) => ({ at: [d.x, d.z].map(Math.round), w: +(d.w * 2).toFixed(1), d: +(d.d * 2).toFixed(1), y: +d.y.toFixed(2), top: +Math.max(...P[i].map(q => Sim.height(q[0], q[1]))).toFixed(2), joined: join[i], walk: W.filter(q => on(d, q[0], q[1], -.3)).length }));
    }, t).then(r => r.filter(d => Math.min(d.w, d.d) > 2.8)); if (process.env.V) r.forEach(d => console.log('   ', JSON.stringify(d)));
    const f = r.filter(d => !d.joined), g = r.filter(d => !d.walk); ok(`${t}: ${r.length} docks, all joined to the shore`, !f.length, JSON.stringify(f)); ok(`${t}: you can walk onto every one`, !g.length, JSON.stringify(g));
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
