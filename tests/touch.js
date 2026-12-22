// Checks the phone controls with real touches. Run: node tests/touch.js   (needs Playwright)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), p = await c.newPage(); let bad = 0;
  p.setDefaultTimeout(20000); p.on('pageerror', e => { bad++; console.log('ERROR', e.message); }); await p.route(/googletag/, r => r.abort());
  const ok = (n, v) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n); };
  const open = async () => { await p.goto('file://' + path.resolve(__dirname, '../index.html')); await p.waitForFunction('window.Game && document.getElementById("load").hidden'); };
  const steps = n => p.evaluate(n => { for (let i = 0; i < n; i++) Game.step(.05); }, n), mode = () => p.evaluate(() => Game.mode);
  await open(); await p.evaluate(() => { localStorage.setItem('lt2.met', '1'); Game.title(); }); await p.tap('#t-new'); await p.tap('#l-short'); ok('season starts', await mode() === 'sail');
  const cd = await c.newCDPSession(p), touch = (type, x, y) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const at = () => p.evaluate(() => ({ x: Game.S.boat.x, z: Game.S.boat.z, a: Game.S.boat.a })), a = await at();
  await touch('touchStart', 120, 480); await touch('touchMove', 160, 430); ok('joystick shows', await p.isVisible('#stick')); await steps(40); const d = await at();
  ok('joystick drives and turns right', Math.hypot(d.x - a.x, d.z - a.z) > 4 && d.a < a.a); await touch('touchEnd'); ok('joystick lets go', !(await p.isVisible('#stick')));
  await p.evaluate(() => { const S = Game.S, t = S.traps[0]; S.boat.x = t.x + 3; S.boat.z = t.z; }); await steps(4); await p.tap('#act'); ok('haul starts', await mode() === 'haul');
  await steps(70); let m = await mode(); ok('haul ends', m === 'cull' || m === 'sail'); for (let i = 0; i < 14 && await mode() === 'cull'; i++) { await p.tap('#c-toss'); await p.waitForTimeout(650); } ok('gauge finishes', await mode() === 'sail');
  const fit = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth); ok('nothing overflows sideways', fit);
  await p.evaluate(() => { const S = Game.S, o = S.orders[0]; S.hold[o.grade] = o.lb + 2; Game.openDock(o.port); }); const cash = await p.evaluate(() => Game.S.cash); await p.tap('[data-tab=orders]'); await p.tap('[data-order]:not(:disabled)'); ok('order pays', await p.evaluate(() => Game.S.cash) > cash);
  const before = await p.evaluate(() => Math.round(Game.S.cash)); await open(); await p.tap('#t-continue'); ok('save resumes', await p.evaluate(() => Math.round(Game.S.cash)) === before);
  await p.tap('#d-leave'); await p.tap('#mini'); ok('chart opens', await mode() === 'chart'); await p.tap('#m-close'); await p.evaluate(() => { Game.S.hour = 21.99; }); await steps(6); ok('towed home after dark', await mode() === 'report'); await p.tap('#r-go'); ok('next day comes', await p.evaluate(() => Game.S.day) === 2);
  await b.close(); process.exit(bad ? 1 : 0);
})();
