// Plays every adventure ashore, in every town, with real walking. Run: node tests/favors.js [town]   (needs Playwright)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x)); };
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => { bad++; console.log('ERROR', e.message); }); await p.route(/googletag/, r => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../index.html')); await p.waitForFunction('window.Game && document.getElementById("load").hidden', null, { timeout: 45000 });
  await p.evaluate(() => {
    World.update = () => {}; Game.freeze = true; Game.begin({ seed: 5, days: 30 });
    // Walk toward a spot the way a person would: along the streets, at full stride, by the stick
    window.trip = (target, until, max) => { let R = null, t = 0, k = 0; while (t < max && !until()) { const m = Shore.me, g = target(); if (!g) { Shore.step(.05, 0, 0); t += .05; continue; } if (!R || k++ % 14 === 0) { R = Shore.favors.route(m, g) || [g]; } while (R.length > 1 && Math.hypot(R[0].x - m.x, R[0].z - m.z) < .7) R.shift(); const q = R[0].x === undefined ? g : R[0], a = Math.atan2(q.x - m.x, q.z - m.z) - m.yaw, s = g.slow === undefined ? 1 : g.slow; Shore.step(.05, -Math.sin(a) * s, Math.cos(a) * s, true); t += .05; } return +t.toFixed(1); };
    window.ashore = (town, kind) => { const S = Game.S; S.hour = 8; for (S.day = 1; S.day < 13 && Sim.favor(S, town).kind !== kind; S.day++); if (Sim.favor(S, town).kind !== kind) return false; delete S.town['favor_' + town]; Shore.hush(); Game.openDock(town, true); Game.goAshore(); return true; };
  });
  const towns = process.argv[2] ? [process.argv[2]] : ['stonington', 'rockland', 'camden', 'barharbor', 'matinicus'];
  for (const t of towns) for (const kind of t === 'stonington' ? ['loose', 'hot', 'seek', 'tail'] : ['loose', 'hot', 'seek']) {
    const r = await p.evaluate(([t, kind]) => {
      if (!ashore(t, kind)) return { no: 1 }; const S = Game.S, F = Shore.favors, near = Math.hypot(F.asker.x - Shore.start.x, F.asker.z - Shore.start.z); trip(() => F.asker, () => Math.hypot(F.asker.x - Shore.me.x, F.asker.z - Shore.me.z) < 3, 40); for (let i = 0; i < 5; i++) Game.step(.05);
      const cta = Game.act && Game.act.t; Game.action(); const text = document.getElementById('p-body').textContent; document.querySelector('[data-do=favor]').click(); if (!F.job) return { cta, text, near, start: false };
      const cash = S.cash, rick = S.rick.cash; let turn = 0, last = null, off = 0; const dog = Shore.view().dog, W = World.shore, inside = p => W.solids.concat(W.wharf).some(q => { const a = p.x - q.x, b = p.z - q.z; return Math.abs(a * q.c - b * q.s) < q.w && Math.abs(a * q.s + b * q.c) < q.d; });
      const t0 = trip(() => { if (kind === 'seek') { if (F.job.lead()) { if (last !== null) { const q = Math.abs(((dog.a - last + 9.42478) % 6.28319) - 3.14159); turn = Math.max(turn, q); } last = dog.a; if (Shore.ground(dog.x, dog.z) === null || inside(dog)) off++; return { x: dog.x, z: dog.z, slow: Math.hypot(dog.x - Shore.me.x, dog.z - Shore.me.z) > 3 ? 1 : 0 }; }
          // hot and cold: keep going while it gets warmer, turn when it doesn't
          const p = F.hud().p; const m = Shore.me; if (F.way()) return F.way(); window.hn = (window.hn || 0) + 1; if (window.h === undefined) window.h = 0; if (hn % 8 === 0) { if (!(p > window.hp + .005)) window.h += 2 + Math.random(); window.hp = p; } return { x: m.x + Math.sin(h) * 3, z: m.z + Math.cos(h) * 3 }; }
        if (kind === 'tail') { const k = Shore.people.find(p => p.name === 'Slick Rick'); if (inside(k)) off++; const d = Math.hypot(k.x - Shore.me.x, k.z - Shore.me.z); return { x: k.x, z: k.z, slow: Shore.marks.length || d < 9 ? 0 : 1 }; } return F.way(); }, () => !F.job, 200);
      return { cta, near: Math.round(near), secs: t0, paid: Math.round(S.cash - cash), rick: Math.round(S.rick.cash - rick), done: Sim.favor(S, t).done, turn: +turn.toFixed(2), off };
    }, [t, kind]);
    ok(`${t}: ${kind}`, r.done && r.paid > 40 && /^Help /.test(r.cta) && r.near < 60 && (kind !== 'tail' || r.rick < 0) && !(r.turn > .45) && !r.off, r);
  }
  if (!process.argv[2] || process.argv[2] === 'stonington') {
    const talk = await p.evaluate(() => { ashore('stonington', 'loose'); document.getElementById('mini').click(); const h = document.getElementById('p-body').textContent; Shore.leave(); return h; }); ok('the map lists the adventures', /Lobsters loose/.test(talk) && /quarry payroll/i.test(talk));
    const f = await p.evaluate(() => { ashore('stonington', 'loose'); Shore.favors.go(); for (let i = 0; i < 1700 && Shore.favors.job; i++) Shore.step(.05, 0, 0); return [!!Shore.favors.job, Sim.favor(Game.S, 'stonington').done, !!Shore.favors.prompt || 1]; }); ok('running out of time lets you try again', !f[0] && !f[1], f);
    const h = await p.evaluate(() => { const S = Game.S, out = []; S.day = 2; S.cash = 1000; for (const [t, place] of Sim.HUNT) { S.hour = 8; Game.openDock(t, true); Game.goAshore(); const id = place === 'dig' ? 'library' : place, q = World.shore.places.find(p => p.id === id); Object.assign(Shore.me, { x: q.x, z: q.z, y: q.y, v: 0 }); for (let i = 0; i < 5; i++) Game.step(.05); Game.action(); const e = document.querySelector('[data-do=hunt]'); if (!e) return ['no button at ' + id, Game.mode, Game.act && Game.act.t]; e.click(); if (place === 'dig') { const j = Shore.favors.job; if (!j) return 'no dig'; let n = 0; while (Shore.favors.job && n++ < 3000) { const d = Shore.view().dog; if (Shore.favors.job.lead()) Object.assign(Shore.me, { x: d.x + 1, z: d.z }); else { window.h = (window.h || 0) + 2.1; const k = Shore.favors.route(Shore.me, { x: d.x + Math.sin(h) * 14, z: d.z + Math.cos(h) * 14 }); for (const s of k || []) { Object.assign(Shore.me, s); Shore.step(.02, 0, 0); if (!Shore.favors.job) break; } } Shore.step(.05, 0, 0); } } out.push(S.hunt); } return [out, Math.round(S.cash)]; }); ok('the payroll hunt goes all the way round', JSON.stringify(h) === '[[1,2,3,4,5],2650]', h);
    ok('the payroll is found once', await p.evaluate(() => Shore.favors.hunt('library') === ''));
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
