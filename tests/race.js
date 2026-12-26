// How beatable is Rick? Races him from many spots at three skill levels. Run: node tests/race.js   (needs Playwright)
const { chromium } = require('playwright'), path = require('path');
function run() {
  World.update = () => {}; window.requestAnimationFrame = () => 0; window.setTimeout = f => { f(); return 0; };
  for (const f of ['drawImage', 'fill', 'stroke', 'fillText', 'strokeText']) CanvasRenderingContext2D.prototype[f] = () => {};
  const out = [];
  for (const wins of [0, 4, 9]) for (const [skill, cut, wobble] of [['sharp', 1.3, 0], ['decent', .6, .25], ['sloppy', .3, .55]]) {
    let won = 0, n = 0, secs = 0, fresh = 0, margin = 0;
    for (let i = 0; i < 18; i++) {
      Game.begin({ seed: 500 + i }); const S = Game.S; S.day = Sim.raceDays(S)[0]; S.stats.hauls = 9; S.stats.races = wins; S.hour = 8; S.hull = i % 3; S.hold = { chix: 12, quarter: 12, select: 8 };
      const r = Sim.rng(i * 7 + 1); for (let k = 0; k < 400; k++) { const x = 20 + r() * 260, z = -80 + r() * 200; if (Sim.depth(x, z) > 6) { S.boat.x = x; S.boat.z = z; break; } } S.boat.a = r() * 6.28;
      const o = Sim.rushOffer(S); if (!o) continue; Sim.rushStart(S, o); Game.sail(); n++; let f = 1, m = 0, px = S.boat.x, pz = S.boat.z;
      for (let q = 0; S.rush && Game.mode === 'sail' && q < 5000; q++) {
        const b = S.boat, g = S.rush.guide || Sim.PORTS[o.port].dock, da = ((Math.atan2(g.x - b.x, g.z - b.z) + wobble * Math.sin(q * .05) - b.a + 9.42478) % 6.28319) - 3.14159;
        const crawl = q > 20 && Math.hypot(b.x - px, b.z - pz) < .3; px = b.x; pz = b.z; Game.key.w = Math.abs(da) < cut || crawl ? 1 : 0; // keep enough way on to turn
        Game.key.a = da > .07 ? 1 : 0; Game.key.d = da < -.07 ? 1 : 0; f = S.rush.fresh; m = S.rush.rick.left; Game.step(.05); secs += .05;
        if (Game.act && Game.act.id === 'dock') Game.action();
      }
      Game.key.w = Game.key.a = Game.key.d = 0; if ((S.stats.races || 0) > wins) { won++; fresh += f; margin += m; }
    }
    out.push(`${skill.padEnd(7)} after ${wins} wins: won ${won} of ${n}, ${(secs / n).toFixed(0)}s each, ${Math.round(fresh / (won || 1) * 100)}% fresh, winning margin ${Math.round(margin / (won || 1))}`);
  }
  return out;
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); p.on('pageerror', e => console.log('ERROR', e.message)); await p.route(/googletag/, r => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../index.html')); await p.waitForFunction('window.Game'); console.log((await p.evaluate(run)).join('\n')); await b.close();
})();
