// Does the thumb circle steer calmly? An imperfect hand on a real touch screen. Run: node tests/thumb.js   (needs Playwright; REPO=dir tries another copy)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true }); let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, JSON.stringify(x)); };
  p.on('pageerror', e => { bad++; console.log('ERROR', e.message); }); await p.route(/googletag/, r => r.abort()); await p.goto('file://' + path.resolve(process.env.REPO || path.join(__dirname, '..'), 'index.html')); await p.waitForFunction('window.Game && document.getElementById("load").hidden');
  const r = await p.evaluate(() => {
    World.update = () => {}; Game.freeze = true; const cv = document.getElementById('sea'), out = {}; cv.setPointerCapture = () => {}; let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647 - .5, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { pointerId: 5, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })), down = () => ev('pointerdown', 110, 560), move = (deg, r = 52) => ev('pointermove', 110 + Math.sin(deg / 57.3) * r + rnd() * 9, 560 - Math.cos(deg / 57.3) * r + rnd() * 9), up = () => ev('pointerup', 0, 0);
    const boat = () => { Game.begin({ seed: 5 }); Object.assign(Game.S.boat, { x: 60, z: 260, a: 2 }); Game.S.traps.length = 0; for (const k of ['boat']) Game.step(.02); return Game.S.boat; };
    let B = boat(), a0 = B.a; down(); for (let i = 0; i < 80; i++) { move(8); Game.step(.05); } out.straight = +Math.abs(wrap(B.a - a0) * 57.3).toFixed(1); up(); // meant "straight ahead," thumb 8 degrees off
    B = boat(); down(); let rev = 0, X; for (let i = 0; i < 100; i++) { move(i < 40 ? 0 : 140); X = [B.x, B.z]; Game.step(.05); if ((B.x - X[0]) * Math.sin(B.a) + (B.z - X[1]) * Math.cos(B.a) < -.01) rev++; } out.reverse = rev; up(); // a hard turn with the thumb a little low
    B = boat(); down(); for (let i = 0; i < 100; i++) { move(180); X = [B.x, B.z]; Game.step(.05); } out.backs = +((B.x - X[0]) * Math.sin(B.a) + (B.z - X[1]) * Math.cos(B.a)).toFixed(2); up();
    B = boat(); a0 = B.a; down(); for (let i = 0; i < 60; i++) { move(90); Game.step(.05); } out.turn = Math.round(-wrap(B.a - a0) * 57.3); up(); // still turns when asked
    // someone steering for a mark: sees where it is a quarter second late, and points the thumb that way
    const chase = (me, yaw, marks, step) => { let t = 0, wander = 0, last = null, seen = []; down(); for (const q of marks) { while (t < 60 && Math.hypot(q[0] - me.x, q[1] - me.z) > 5) { seen.push(wrap(yaw() - Math.atan2(q[0] - me.x, q[1] - me.z)) * 57.3); move(Math.max(-130, Math.min(130, seen[Math.max(0, seen.length - 6)]))); step(); t += .05; if (last !== null) wander += Math.abs(wrap(me.a - last)); last = me.a; } } up(); return { secs: +t.toFixed(1), turned: Math.round(wander * 57.3) }; };
    B = boat(); out.sail = []; for (const k of [1, 2, 3]) { s = k * 911; for (let i = 0; i < 9; i++) rnd(); B = boat(); out.sail.push(chase(B, () => B.a, [[110, 235], [150, 275], [200, 250]], () => Game.step(.05))); }
    const S = Game.S; S.hour = 8; Game.openDock('barharbor', true); Game.goAshore(); const m = Shore.me; for (let i = 0; i < 5; i++) Game.step(.05); a0 = m.yaw; down(); for (let i = 0; i < 60; i++) { move(90); Game.step(.05); } out.view = Math.round(Math.abs(m.yaw - a0) * 57.3); up(); // holding a side for three seconds
    return out;
  });
  ok('straight ahead stays straight', r.straight < 12, r.straight); ok('a low thumb turns, never reverses', r.reverse === 0, r.reverse); ok('straight down backs up', r.backs < 0, r.backs); ok('a full push turns well', r.turn > 90 || r.turn < -120, r.turn); ok('steering for a mark', r.sail.every(q => q.secs < 25 && q.turned < 420), r.sail); ok('the view doesn’t spin ashore', r.view < 170, r.view);
  await b.close(); process.exit(bad ? 1 : 0);
})();
