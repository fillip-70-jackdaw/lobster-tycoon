// The loading bar: each script moves it by its size, then it creeps while the bay is built
(function () {
'use strict';
const bar = document.getElementById('lo-bar'), KB = { three: 760, bay: 165, chart: 276, world: 160, shores: 110, main: 95, sim: 75, looks: 56, harbors: 56, town: 55, harbor: 37, life: 26, navchart: 16 }; let got = 0;
document.addEventListener('load', e => { if (e.target.tagName !== 'SCRIPT') return; const n = /([a-z]+)[.\w]*\.js/.exec(e.target.getAttribute('src') || ''); got += n && KB[n[1]] || 6; bar.style.transform = `scaleX(${Math.min(.7, got / 1900 * .7)})`; }, true);
})();
