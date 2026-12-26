/* Lobster Tycoon 2 — every sound is synthesized; there are no audio files. */
(function () {
'use strict';
let racing = false, A = null, out, eng, engG, surfG, musG, next = 0, bar = 0, on = true;
try { on = localStorage.getItem('lt2.mute') !== '1'; } catch (e) {}
function start() {
  if (A) { if (A.state === 'suspended') A.resume(); return; }
  const K = window.AudioContext || window.webkitAudioContext; if (!K) return; A = new K();
  out = A.createGain(); out.gain.value = on ? .7 : 0; out.connect(A.destination);
  const n = A.createBuffer(1, A.sampleRate * 4, A.sampleRate), d = n.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * .97 + (Math.random() * 2 - 1) * .1; d[i] = l; }
  const s = A.createBufferSource(); s.buffer = n; s.loop = true; surfG = A.createGain(); surfG.gain.value = .3; const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; s.connect(f).connect(surfG).connect(out); s.start();
  const lfo = A.createOscillator(), lg = A.createGain(); lfo.frequency.value = .13; lg.gain.value = .14; lfo.connect(lg).connect(surfG.gain); lfo.start();
  engG = A.createGain(); engG.gain.value = 0; const ef = A.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 260; eng = [1, 1.51, .5].map(m => { const o = A.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40 * m; o.m = m; o.connect(ef); o.start(); return o; }); ef.connect(engG).connect(out);
  musG = A.createGain(); musG.gain.value = .5; musG.connect(out); next = A.currentTime + 2;
}
function tone(f, t, dur, vol, type, to, dest) { if (!A) return; const o = A.createOscillator(), g = A.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(dest || out); o.start(t); o.stop(t + dur + .05); }
function noise(t, dur, vol, freq) { const b = A.createBuffer(1, A.sampleRate * dur, A.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2; const s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol; s.connect(f).connect(g).connect(out); s.start(t); }
const FX = {
  tap: t => tone(520, t, .06, .08, 'triangle'), good: t => { tone(660, t, .12, .12, 'triangle'); tone(990, t + .06, .16, .1, 'triangle'); }, bad: t => tone(180, t, .28, .16, 'square', 90),
  cash: t => [880, 1174, 1568].forEach((f, i) => tone(f, t + i * .06, .3, .09, 'triangle')), splash: t => { noise(t, .5, .5, 900); noise(t + .05, .3, .3, 2400); },
  bell: t => [1, 2.76, 5.4].forEach((m, i) => tone(523 * m, t, 2.4 - i * .6, .12 / (i + 1))), bump: t => { noise(t, .3, .9, 160); tone(70, t, .25, .3, 'sine', 40); }, winch: t => tone(120, t, .5, .05, 'sawtooth', 190),
  toll: t => [1, 2.4, 3.9].forEach((m, i) => tone(392 * m, t, 2.8 - i * .7, .034 / (i + 1))), gong: t => { tone(262, t, 2, .035); tone(330, t + .7, 2, .03); }, whistle: t => { tone(196, t, 1.5, .02, 'triangle', 185); noise(t, 1.3, .05, 420); },
  horn: t => { tone(147, t, 1.4, .13, 'sawtooth'); tone(185, t, 1.4, .08, 'sawtooth'); }, big: t => [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * .1, .7, .1, 'triangle')),
  burst: t => { noise(t, .9, 1.1, 700); noise(t + .02, .5, .7, 2600); noise(t + .25, .7, .35, 1500); }, creak: t => { tone(210 + Math.random() * 60, t, .16, .035, 'sawtooth', 150); tone(95, t, .2, .04, 'square', 80); },
  thump: t => { noise(t, .16, .8, 220); tone(110, t, .14, .22, 'sine', 55); }, flap: t => { for (let i = 0; i < 5; i++) noise(t + i * .055, .05, .28, 1900 + Math.random() * 900); }, radio: t => { noise(t, .22, .22, 2200); tone(1180, t + .2, .09, .06, 'square'); tone(880, t + .32, .13, .06, 'square'); noise(t + .46, .12, .16, 2200); },
  bark: t => { for (let i = 0; i < 3; i++) { tone(210 + Math.random() * 40, t + i * .27, .17, .05, 'sawtooth', 130); noise(t + i * .27, .12, .1, 420); } },
  woof: t => { for (const d of [0, .24]) { tone(330, t + d, .13, .16, 'sawtooth', 150); noise(t + d, .1, .25, 700); } },
  launch: t => { tone(420, t, 1, .022, 'sine', 1500); noise(t, .16, .3, 260); }, boom: t => { tone(82, t, .8, .34, 'sine', 30); noise(t, .9, 1.1, 130); noise(t + .05, 1.6, .28, 420); }, crackle: t => { for (let i = 0; i < 16; i++) noise(t + .25 + Math.random() * .9, .03, .3, 2600 + Math.random() * 2600); },
  gull: t => { for (let i = 0; i < 3 + Math.random() * 3; i++) tone(1500 + Math.random() * 300, t + i * .19, .16, .022, 'sawtooth', 950); },
};
const play = k => { if (A && on) FX[k](A.currentTime); };
const CH = [[196, 247, 294], [165, 196, 247], [131, 165, 196], [147, 185, 220]], MEL = [392, 440, 494, 587, 659, 784];
function update(speed, sea, sailing) { // engine follows the throttle; a slow generated guitar plays over the surf
  if (!A) return; const t = A.currentTime; engG.gain.setTargetAtTime(sailing ? .028 + speed * .0016 : 0, t, .3); eng.forEach(o => o.frequency.setTargetAtTime((34 + speed * 1.7) * o.m, t, .25)); surfG.gain.setTargetAtTime(.2 + sea * .22, t, 1);
  if (Math.random() < .0022) play('gull');
  while (next < t + .3) { const c = CH[bar >> 3 & 3], i = bar & 7; tone(c[[0, 1, 2, 1, 0, 2, 1, 2][i]] * (i ? 1 : .5), next, 1.6, .05, 'triangle', 0, musG); if ((bar >> 6) % 3 !== 2 && Math.random() < (i % 2 ? .22 : .45)) tone(MEL[Math.floor(Math.random() * 6)], next, 1.9, .045, 'sine', 0, musG); if (racing && !(i & 1)) { tone(i % 4 ? 82 : 62, next, .16, .2, 'sine', 40); noise(next, .05, .12, 3200); } next += racing ? .2 : .34 + (i % 2 ? .02 : 0); bar++; }
}
window.Sound = { set race(v) { racing = v; }, start, play, update, toggle() { on = !on; if (out) out.gain.value = on ? .7 : 0; try { localStorage.setItem('lt2.mute', on ? '0' : '1'); } catch (e) {} return on; }, get on() { return on; } };
})();
