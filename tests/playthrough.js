// Plays a season through the real interface. Run: node tests/playthrough.js <seed> [days]   (needs Playwright)
const { chromium } = require('playwright');
const path = require('path');

function play({ seed, days }) {
  // No drawing and no waiting: only the game's own steps
  World.update = () => {};
  window.requestAnimationFrame = () => 0;
  CanvasRenderingContext2D.prototype.drawImage = CanvasRenderingContext2D.prototype.fill = CanvasRenderingContext2D.prototype.stroke = CanvasRenderingContext2D.prototype.fillText = CanvasRenderingContext2D.prototype.strokeText = () => {};
  window.setTimeout = f => { f(); return 0; };
  const $ = i => document.getElementById(i), log = [], stuck = [];
  let caught = 0;
  const run = n => { for (let i = 0; i < n; i++) Game.step(.05); };
  const click = sel => { const e = document.querySelector(sel); if (e && !e.disabled) { e.click(); return true; } return false; };
  const atDock = id => Game.act && Game.act.id === 'dock' && (!id || Game.act.port === id);

  // Set a course on the chart, like a player would
  function steer(x, z, until) {
    Game.openChart();
    const c = $('m-canvas'), port = Object.values(Sim.PORTS).find(p => Sim.dist(p.dock, { x, z }) < 3), q = Game.chartSpot(x, z, port && port.id);
    c.dispatchEvent(new MouseEvent('click', { clientX: q.x, clientY: q.y, bubbles: true }));
    if ($('m-go').disabled) { stuck.push(`no route to ${Math.round(x)},${Math.round(z)}`); $('m-close').click(); return false; }
    $('m-go').click();
    let n = 0;
    while (Game.mode === 'sail' && n++ < 2600) {
      Game.step(.05);
      if (until()) return true;
      if (!Game.auto) { run(30); return until(); }
    }
    if (n >= 2600) stuck.push('autopilot timeout');
    return false;
  }

  // Follow the light with the wheel, full throttle: a decent human line
  let races = 0;
  function race() {
    races++; if (Game.mode === 'offer') $('o-go').click();
    for (let n = 0; Game.S.rush && Game.mode === 'sail' && n < 4000; n++) {
      const b = Game.S.boat, g = Game.S.rush.guide || Sim.PORTS[Game.S.rush.port].dock, da = ((Math.atan2(g.x - b.x, g.z - b.z) - b.a + 9.42478) % 6.28319) - 3.14159;
      Game.key.w = Math.abs(da) < 1.3 ? 1 : 0; Game.key.a = da > .07 ? 1 : 0; Game.key.d = da < -.07 ? 1 : 0; Game.step(.05);
      if (Game.act && Game.act.id === 'dock') { Game.key.w = Game.key.a = Game.key.d = 0; Game.action(); }
    }
    Game.key.w = Game.key.a = Game.key.d = 0;
    if (Game.mode === 'dock') { for (let k = 0; k < 9 && click('[data-sell$=":1"]:not(:disabled)'); k++); $('d-leave').click(); }
  }

  function haul() {
    Game.action();
    for (let k = 0; Game.mode === 'haul' && k < 200; k++) {
      Game.step(.05);
      if (parseFloat($('w-needle').style.left) > parseFloat($('w-zone').style.left) + 3) $('winch').click();
    }
    for (let k = 0; Game.mode === 'cull' && k < 40; k++) {
      caught++;
      $({ keep: 'c-keep', toss: 'c-toss', notch: 'c-notch' }[Sim.byTheBook(Game.queue[0])]).click();
    }
    if (Game.mode === 'offer') race();
  }

  // The same shopping list as tests/balance.js, bought by pressing the buttons
  const list = ['trap:5', 'gear:sternman', 'gear:hauler', 'build:tanks', 'trap:10', 'crew:ben', 'crew:joe', 'hull:0', 'build:bait', 'build:shack', 'build:truck', 'build:station', 'crew:jim', 'crew:sarah', 'build:tanks', 'crew:lucy', 'build:shack', 'build:station', 'build:truck', 'build:tanks', 'hull:0'];
  function shop(S) {
    while (list.length && S.day < Sim.len(S) - 1) {
      const [k] = list[0].split(':'), cash = S.cash;
      click(`[data-tab=${{ trap: 'gear', gear: 'gear', hull: 'gear', build: 'wharf', crew: 'crew' }[k]}]`);
      if (cash > 200 && click(`[data-buy="${list[0]}"]:not(:disabled)`)) list.shift(); else if (k === 'trap' && cash > 700) list.shift(); else break;
    }
  }

  Game.begin({ seed, days: days > 10 ? 30 : days > 7 ? 10 : 7 });
  for (let d = 0; d < days; d++) {
    const S = Game.S, day = S.day;
    if (Game.mode === 'dock') $('d-leave').click();
    // A chart tap this close to a harbor picks the harbor, so a player steers to those by hand
    const todo = S.traps.filter(t => Sim.soak(S, t) > .4 && !Object.values(Sim.PORTS).some(p => Math.hypot(p.sx - t.x, p.sz - t.z) < 66));
    let missed = 0;
    while (todo.length && S.hour < 16.2 && Game.mode === 'sail') {
      if (Sim.lbs(S.hold) > Sim.HULLS[S.hull].hold * .92) break;
      todo.sort((a, b) => Sim.dist(a, S.boat) - Sim.dist(b, S.boat));
      const t = todo.shift();
      if (!steer(t.x, t.z, () => Game.act && Game.act.id === 'haul' && Game.act.trap === t)) { missed++; if (Game.mode === 'sail') stuck.push(`day ${day}: ${Sim.dist(t, S.boat).toFixed(0)} from trap at ${t.x | 0},${t.z | 0}, boat ${S.boat.x | 0},${S.boat.z | 0}, depth ${Sim.depth(t.x, t.z).toFixed(1)}, sees ${Game.act ? Game.act.id + ' ' + Game.act.t : 'nothing'}`); continue; }
      haul();
    }
    // Put spare traps on the best water close to home
    const spots = [];
    for (let x = -60; x < 300; x += 14) for (let z = -120; z < 160; z += 14) if (!Sim.canSet(S, x, z)) spots.push({ x, z, v: Sim.expected(S, x, z) - Sim.dist({ x, z }, S.boat) / 90 });
    spots.sort((a, b) => b.v - a.v);
    let fails = 0;
    while (S.aboard && S.hour < 16.8 && spots.length && fails < 4 && Game.mode === 'sail') {
      const q = spots.shift();
      if (Sim.canSet(S, q.x, q.z)) continue;
      const had = S.aboard;
      if (steer(q.x, q.z, () => Game.act && Game.act.id === 'set' && Sim.dist(q, S.boat) < 9)) Game.action();
      if (S.aboard === had) fails++;
    }
    const idle = S.hour;

    const value = q => Sim.GK.reduce((v, g) => v + (S.hold[g] ? Sim.quote(S, q, g, S.hold[g]) : 0), 0);
    const best = S.hour < 17 ? Object.keys(Sim.PORTS).sort((a, b) => value(b) - value(a))[0] : 'stonington', P = Sim.PORTS[best], home = Sim.PORTS.stonington;
    if (Game.mode === 'sail') steer(P.sx, P.sz, () => atDock(best));
    if (atDock()) Game.action();
    if (Game.mode === 'dock') {
      click('[data-tab=orders]');
      for (let k = 0; k < 9 && click('[data-order]:not(:disabled)'); k++);
      click('[data-tab=market]');
      for (let k = 0; k < 9 && click('[data-sell$=":1"]:not(:disabled)'); k++);
      if (best !== 'stonington' && S.hour < 18.5) { steer(home.sx, home.sz, () => atDock('stonington')); if (atDock()) Game.action(); }
      if (Game.mode === 'dock') { shop(S); $('d-sleep').click(); }
    }
    for (let k = 0; Game.mode === 'sail' && k < 9000; k++) Game.step(.05); // still out after dark: towed home
    if (Game.mode !== 'report') { stuck.push(`day ${day}: ended in ${Game.mode}`); break; }
    log.push(`day ${day}: $${Math.round(S.cash)}, worth $${Math.round(Sim.worth(S))}, ${Sim.trapsOwned(S)} traps, done fishing at ${idle.toFixed(1)}`);
    $('r-go').click();
    if (Game.mode === 'show') { log.push('fireworks'); for (let k = 0; Game.mode === 'show' && k < 900; k++) Game.step(.05); }
    if (Game.mode === 'season') { log.push(`SEASON ${$('s-rank').textContent} ${$('s-worth').textContent}`); $('s-more').click(); }
    if (Game.mode === 'event') { log.push('event: ' + $('e-who').textContent); click('#e-choices button:not(:disabled)'); click('#e-choices button'); }
    if (Game.S.rush && Game.mode === 'sail') { race(); log.push('races: ' + (S.stats.races || 0) + ' won'); if (Game.act && Game.act.id === 'dock') Game.action(); else if (Game.mode === 'sail') { const h = Sim.PORTS.stonington; steer(h.sx, h.sz, () => atDock('stonington')); Game.action(); } }
    if (Game.mode !== 'dock') { stuck.push('morning in ' + Game.mode); break; }
  }
  const S = Game.S;
  const bad = [S.cash, S.rep, S.hour, S.boat.x, S.boat.z, Sim.lbs(S.hold), Sim.lbs(S.tank)].some(v => !Number.isFinite(v));
  return { races: `${S.stats.races || 0} won of ${races}`, log, stuck, caught, stats: S.stats, goal: Object.keys(S.got || {}).length, crew: S.crew.length, build: S.build, bad };
}

(async () => {
  const seed = +process.argv[2] || 1, days = +process.argv[3] || 10;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/googletag/, r => r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.waitForFunction('window.Game');
  const out = await page.evaluate(play, { seed, days });
  const { log, ...rest } = out;
  console.log(`seed ${seed}\n  ${log.filter((l, i) => !l.startsWith('day') || i % 4 === 0).join('\n  ')}\n  ${JSON.stringify({ ...rest, errors })}`);
  await browser.close();
  if (errors.length || out.bad || out.log.length < days) process.exit(1);
})();
