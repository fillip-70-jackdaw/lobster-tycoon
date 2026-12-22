/* Lobster Tycoon — the 3D world. Reads the simulation, never changes it. */
(function () {
'use strict';
const G = window.Sim, T = window.THREE, { clamp, lerp, smooth, rng } = G;
const C = h => new T.Color(h);

// ---------- A small kit for building coloured low-poly models as one mesh ----------
class Kit {
  constructor() { this.p = []; this.c = []; }
  add(geo, color, x, y, z, rx, ry, rz) {
    const g = geo.index ? geo.toNonIndexed() : geo, m = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)).setPosition(x || 0, y || 0, z || 0);
    if (this.m) m.premultiply(this.m);
    const a = g.attributes.position, v = new T.Vector3(), k = C(color);
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z); this.c.push(k.r, k.g, k.b); }
    return this;
  }
  box(w, h, d, color, x, y, z, ry, rx, rz) { return this.add(new T.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  cyl(r1, r2, h, n, color, x, y, z, rx, rz) { return this.add(new T.CylinderGeometry(r1, r2, h, n), color, x, y, z, rx, 0, rz); }
  ball(r, color, x, y, z, n) { return this.add(new T.IcosahedronGeometry(r, n === undefined ? 1 : n), color, x, y, z); }
  tri(pts, color) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3)); return this.add(g, color); }
  quad(a, b, c, d, color) { return this.tri([a, b, c, a, c, d], color); }
  roof(w, h, d, color, x, y, z, ry) { // gable, ridge along z
    const a = w / 2, b = d / 2, q = [[-a, 0, -b], [a, 0, -b], [0, h, -b], [-a, 0, b], [a, 0, b], [0, h, b]], f = [[0, 2, 1], [3, 4, 5], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 4], [0, 1, 4], [0, 4, 3]];
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(f.flat().flatMap(i => q[i]), 3)); return this.add(g, color, x, y, z, 0, ry);
  }
  geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; }
  mesh(mat, shadow) { const m = new T.Mesh(this.geo(), mat || MAT); m.castShadow = shadow !== false; m.receiveShadow = true; return m; }
}
// Every solid surface shares the same air: haze that glows toward the sun, mist lying low on the water,
// and light rippling over anything below the surface.
const AIR_GLSL = `uniform vec3 uHor,uSunC,uSun;uniform float uFog,uMist,uT,uLight;
vec3 airCol(vec3 d){float s=max(dot(d,uSun),0.);return uHor+uSunC*(pow(s,6.)*.16+pow(s,24.)*.1);}
float airAmt(vec3 p,float L){float a=1.-exp(-uFog*uFog*L*L);float m=uMist*(1.-exp(-max(L-25.,0.)*.0055))*exp(-max(p.y,0.)*.13)*(.55+.75*fb(p.xz*.011+vec2(uT*.012,uT*.007)));return clamp(1.-(1.-a)*(1.-clamp(m,0.,.92)),0.,1.);}`;
function airy(m) {
  m.fog = false; m.onBeforeCompile = q => {
    for (const k of ['uHor', 'uSunC', 'uSun', 'uFog', 'uMist', 'uT', 'uLight']) q.uniforms[k] = U[k];
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <fog_vertex>', `vec4 wq=vec4(transformed,1.);
    #ifdef USE_INSTANCING
    wq=instanceMatrix*wq;
    #endif
    vWP=(modelMatrix*wq).xyz;`);
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;${NOISE_GLSL}${AIR_GLSL}`).replace('#include <tonemapping_fragment>', `if(vWP.y<-.05){vec2 c=vWP.xz*.8;float k=1.-abs(ns(c+uT*.5)*2.-1.);k*=1.-abs(ns(c*1.3-uT*.4+7.)*2.-1.);gl_FragColor.rgb+=uSunC*pow(k,3.)*.22*uLight*smoothstep(-9.,-.6,vWP.y);gl_FragColor.rgb*=mix(vec3(1.),vec3(.34,.78,.8),smoothstep(0.,-7.,vWP.y));}
    vec3 vd=vWP-cameraPosition;float vl=length(vd);gl_FragColor.rgb=mix(gl_FragColor.rgb,airCol(vd/vl),airAmt(vWP,vl));
    #include <tonemapping_fragment>`);
  };
  return m;
}
const MAT = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .82, metalness: 0, side: T.DoubleSide });
const GLASS = new T.MeshStandardMaterial({ color: '#27404f', roughness: .12, metalness: .5, emissive: '#ffc46b', emissiveIntensity: 0 });
const GLOW = new T.MeshBasicMaterial({ color: '#ffe2a6' });

// ---------- Waves: the same function runs on the GPU for the sea and here for the boats ----------
const WV = [[.8, .6, .055, .5, 1.0], [-.45, .89, .092, .27, 1.35], [.97, -.24, .16, .15, 1.8], [.2, -.98, .27, .075, 2.3]];
let time = 0, sea = .5;
function wave(x, z) {
  const k = sea * (.12 + .88 * smooth(0, 9, -G.height(x, z))); let h = 0;
  for (const [a, b, f, m, w] of WV) h += m * Math.sin((a * x + b * z) * f + w * time);
  return h * k;
}
const WAVE_GLSL = WV.map(([a, b, f, m, w]) => `p=(${a.toFixed(3)}*x.x+${b.toFixed(3)}*x.y)*${f.toFixed(3)}+${w.toFixed(3)}*uT; h+=${m.toFixed(3)}*sin(p); d+=vec2(${a.toFixed(3)},${b.toFixed(3)})*${(f * m).toFixed(5)}*cos(p);`).join('\n');
const NOISE_GLSL = `float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+17.;a*=.5;}return s;}`;

let R, scene, cam, sun, hemi, water, sky, U, boat, boats = {}, buoyYou, buoyRick, ring, trapMesh, wake, spray, rain, gulls, porpoises = [], beams = [], wharf, deckTraps, crates, heatTex, trees = [], way, lamp, quality = 1;
const dummy = new T.Object3D();

function init(canvas) {
  R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.toneMapping = T.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
  scene = new T.Scene(); scene.fog = new T.FogExp2('#bcd', .0012);
  cam = new T.PerspectiveCamera(52, 1, .5, 2600);
  sun = new T.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 520 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .35; sun.shadow.radius = 3;
  hemi = new T.HemisphereLight('#bfe0ff', '#50604c', 1); scene.add(sun, sun.target, hemi);
  U = { uT: { value: 0 }, uSea: { value: .5 }, uSun: { value: new T.Vector3(0, 1, 0) }, uSunC: { value: C('#fff') }, uTop: { value: C('#37a') }, uHor: { value: C('#bde') }, uFog: { value: .001 }, uNight: { value: 0 }, uCloud: { value: .3 }, uDepth: { value: depthTexture() }, uHeat: { value: null }, uHeatOn: { value: 0 }, uLight: { value: 1 }, uMist: { value: 0 }, uBoat: { value: new T.Vector4(0, 0, 0, 6) }, uDeep: { value: C('#0b4a68') }, uShal: { value: C('#3fbfae') } };
  heatTex = new T.DataTexture(new Uint8Array(160 * 120 * 4), 160, 120); heatTex.magFilter = heatTex.minFilter = T.LinearFilter; U.uHeat.value = heatTex;
  airy(MAT); airy(GLASS);
  makeSky(); makeSea(); makeLand(); makeStonington(); makeTowns(); makeTrees(); makeLights(); makeCritters(); makeFx(); makeHaul();
  boat = null; resize(); addEventListener('resize', resize);
}
function resize() {
  const w = innerWidth, h = innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * quality); R.setSize(w, h, false);
  cam.aspect = w / h; cam.fov = w < h ? 64 : 52; cam.updateProjectionMatrix();
}

function depthTexture() {
  const d = new Uint8Array(G.NX * G.NZ * 4);
  for (let i = 0; i < G.NX * G.NZ; i++) { d[i * 4] = clamp(128 - G.H[i] * 4, 0, 255); d[i * 4 + 3] = 255; }
  const t = new T.DataTexture(d, G.NX, G.NZ); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
function makeSky() {
  sky = new T.Mesh(new T.SphereGeometry(2000, 40, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: U, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 v;uniform vec3 uTop,uHor,uSun,uSunC;uniform float uT,uNight,uCloud;${NOISE_GLSL}
    void main(){vec3 d=normalize(v);float y=max(d.y,0.);vec3 c=mix(uHor,uTop,pow(smoothstep(0.,.75,y),.55));
    float s=max(dot(d,uSun),0.);c+=uSunC*(pow(s,6.)*.16+pow(s,24.)*.1+pow(s,90.)*.35)*(1.-uCloud*.6);c+=uSunC*smoothstep(.9993,.9997,s)*7.*(1.-uCloud);
    if(uNight>.01){vec2 g=d.xz/(d.y+.25)*120.;float st=step(.9965,hs(floor(g)))*smoothstep(.5,.05,length(fract(g)-.5));c+=st*uNight*smoothstep(.02,.3,y)*(.6+.4*sin(uT*2.+g.x));}
    if(d.y>.015){vec2 q=d.xz/(d.y+.12)*1.5+uT*.004;float n=fb(q+fb(q*1.7)*.6);float m=smoothstep(.62-uCloud*.42,.95-uCloud*.3,n)*smoothstep(.015,.16,d.y);
      vec3 lit=mix(uHor*1.12,uSunC*.5+uTop*.35+.12,.35)+uSunC*pow(s,8.)*.35;c=mix(c,mix(lit,uTop*.6+uHor*.3,smoothstep(.6,1.05,n)*.6),m*.85);}
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` }));
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
}
function makeSea() {
  const N = 190, g = new T.PlaneGeometry(2, 2, N, N); g.rotateX(-Math.PI / 2); const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) for (const k of ['X', 'Z']) { const u = a['get' + k](i); a['set' + k](i, Math.sign(u) * (Math.abs(u) * 130 + Math.pow(Math.abs(u), 4) * 1700)); }
  water = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, uniforms: U, vertexShader: `uniform float uT,uSea;uniform sampler2D uDepth;varying vec3 w;varying vec2 n;varying float dp;
    void main(){vec4 q=modelMatrix*vec4(position,1.);vec2 x=q.xz,d=vec2(0.);float p,h=0.;
    vec2 uv=(x-vec2(${G.W.x0}.,${G.W.z0}.))/vec2(${G.W.w}.,${G.W.d}.);dp=(texture2D(uDepth,clamp(uv,.002,.998)).r*255.-128.)/4.;
    ${WAVE_GLSL}
    float k=uSea*(.12+.88*smoothstep(0.,9.,dp));q.y+=h*k;n=d*k;w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,
    fragmentShader: `uniform float uSea,uHeatOn,uNight;uniform vec3 uTop,uDeep,uShal;uniform vec4 uBoat;uniform sampler2D uDepth,uHeat;varying vec3 w;varying vec2 n;varying float dp;${NOISE_GLSL}${AIR_GLSL}
    void main(){vec2 uv=clamp((w.xz-vec2(${G.W.x0}.,${G.W.z0}.))/vec2(${G.W.w}.,${G.W.d}.),.002,.998);float d=(texture2D(uDepth,uv).r*255.-128.)/4.;
    vec3 e=cameraPosition-w;float L=length(e);e/=L;float far=1./(1.+L*.012);
    vec2 r=vec2(ns(w.xz*.55+uT*vec2(.5,.3))-ns(w.xz*.55+vec2(1.3,0.)+uT*vec2(.5,.3)),ns(w.xz*.6+31.-uT*vec2(.3,.6))-ns(w.xz*.6+vec2(31.,32.3)-uT*vec2(.3,.6)));
    r=r*.45+.75*vec2(ns(w.xz*vec2(1.5,2.3)+uT*.9)-.5,ns(w.xz*vec2(2.1,1.6)-uT*.8+9.)-.5)+.4*vec2(ns(w.xz*4.7-uT*1.3)-.5,ns(w.xz*4.3+uT*1.2)-.5);
    vec3 N=normalize(vec3(-n.x*1.5-r.x*.3*far*(.5+uSea*.5),1.,-n.y*1.5-r.y*.3*far*(.5+uSea*.5)));
    float sh=1.-smoothstep(0.,13.,d);vec3 c=mix(uDeep,uShal,sh*sh)*uLight*(.86+.28*fb(w.xz*.02+uT*.01));
    c+=uShal*uLight*max(0.,w.y)*.13+uSunC*uShal*max(0.,w.y+.25)*pow(max(dot(-e,uSun),0.),3.)*.35;
    float f=.03+.97*pow(1.-max(dot(N,e),0.),5.);vec3 rf=reflect(-e,N);rf.y=abs(rf.y);vec3 s=mix(uHor,uTop,.22+.78*pow(smoothstep(0.,.6,rf.y),.5));
    c=mix(c,s,f*.78);float sp=max(dot(normalize(uSun),rf),0.);c+=uSunC*(pow(sp,260.)*2.6+pow(sp,28.)*.13);
    vec2 gc=w.xz*2.6,gi=floor(gc);float gl=hs(gi+floor(uT*3.+hs(gi)*9.));c+=uSunC*step(.965,gl)*smoothstep(.3,.02,length(fract(gc)-.5))*pow(sp,10.)*2.4*smoothstep(170.,20.,L);
    vec2 bd=w.xz-uBoat.xy;bd=vec2(bd.x*cos(uBoat.z)-bd.y*sin(uBoat.z),bd.x*sin(uBoat.z)+bd.y*cos(uBoat.z))/vec2(uBoat.w*.27,uBoat.w*.6);bd+=r*.5;c*=1.-.55*(1.-smoothstep(.55,1.35,length(bd)));
    float nz=fb(w.xz*.32+uT*.12),lap=sin(d*2.6-uT*1.3+nz*5.),web=1.-abs(ns(w.xz*.9+uT*.2)*2.-1.);web*=1.-abs(ns(w.xz*1.15-uT*.17+5.)*2.-1.);
    float fm=(1.-smoothstep(0.,2.7,d))*smoothstep(-.1,.75,lap*.5+nz)+(1.-smoothstep(-.2,.55,d));
    fm+=smoothstep(1.05,1.9,uSea)*smoothstep(.62,.95,nz+w.y*.2+(ns(w.xz*2.3+uT)-.5)*.55)*.75;fm+=(1.-smoothstep(1.,5.5+uSea*2.5,d))*smoothstep(.62,.9,web+lap*.06)*.55;fm=clamp(fm,0.,1.);
    c=mix(c,(uHor*.45+uSunC*.3+.2)*(.25+.75*uLight),fm*.85);
    if(uHeatOn>.01){vec4 h=texture2D(uHeat,uv);float band=.8+.2*step(.5,fract(h.a*6.));c=mix(c,h.rgb*(.3+.7*uLight),h.a*uHeatOn*mix(.46,.2,uNight)*band*smoothstep(520.,90.,L));}
    float a=mix(.2,.985,smoothstep(0.,9.,d));a=max(a,fm);a=max(a,f*.9);
    float fg=airAmt(w,L);c=mix(c,airCol(-e),fg);
    gl_FragColor=vec4(c,max(a,fg));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` }));
  water.frustumCulled = false; water.renderOrder = 1; scene.add(water);
}
function makeLand() {
  // split into tiles so the camera only draws what it sees
  const cols = { rock: C('#b0a196'), pink: C('#c4a08e'), dark: C('#5d5751'), weed: C('#6b5f33'), grass: C('#86ab48'), moss: C('#4d6d3c'), forest: C('#34552f'), sand: C('#8c8a6c'), deep: C('#22423f'), bald: C('#c9a896') }, v = new T.Color();
  const color = (x, z, h, slope) => {
    const n = G.fbm(x * .07, z * .07, 3);
    if (h < -.2) v.copy(cols.sand).lerp(cols.deep, smooth(-.5, -10, h));
    else if (h < .8) v.copy(cols.weed).lerp(cols.dark, n);
    else if (h < 2.1 + n * 2.2 || slope > .95) v.copy(cols.rock).lerp(cols.pink, smooth(.35, .7, n));
    else { v.copy(cols.grass).lerp(cols.forest, smooth(.36, .6, n + h * .006)); if (h > 58) v.lerp(cols.bald, smooth(58, 80, h + n * 22 - 8)); }
    return v;
  };
  const mat = airy(new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .95 })), s = G.W.step, TL = 40;
  for (let tz = 0; tz < G.NZ - 1; tz += TL) for (let tx = 0; tx < G.NX - 1; tx += TL) {
    const p = [], c = []; let top = -99;
    for (let j = tz; j < Math.min(tz + TL, G.NZ - 1); j++) for (let i = tx; i < Math.min(tx + TL, G.NX - 1); i++) {
      const x = G.W.x0 + i * s, z = G.W.z0 + j * s, h = [G.H[j * G.NX + i], G.H[j * G.NX + i + 1], G.H[(j + 1) * G.NX + i], G.H[(j + 1) * G.NX + i + 1]];
      if (Math.max(...h) < -13) continue; top = Math.max(top, ...h);
      const q = [[x, h[0], z], [x + s, h[1], z], [x, h[2], z + s], [x + s, h[3], z + s]];
      for (const f of (i + j) & 1 ? [[0, 2, 1], [1, 2, 3]] : [[0, 2, 3], [0, 3, 1]]) {
        const [a, b, d] = f.map(k => q[k]), hh = (a[1] + b[1] + d[1]) / 3, sl = (Math.max(a[1], b[1], d[1]) - Math.min(a[1], b[1], d[1])) / s;
        const k = color((a[0] + b[0] + d[0]) / 3, (a[2] + b[2] + d[2]) / 3, hh, sl); for (const e of [a, b, d]) { p.push(...e); c.push(k.r, k.g, k.b); }
      }
    }
    if (!p.length) continue;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
    const m = new T.Mesh(g, mat); m.receiveShadow = true; m.castShadow = top > 4; scene.add(m);
  }
}
const inTown = (x, z, r) => Object.values(G.PORTS).some(p => p.houses && Math.hypot(x - p.sx, z - p.sz) < r);
function makeTrees() {
  const pine = new Kit(); pine.add(new T.CylinderGeometry(.14, .24, 1.6, 5, 1, true), '#5a4634', 0, .7, 0);
  for (const [r, h, y, c] of [[1.75, 2.6, 2.1, '#2c4f33'], [1.35, 2.4, 3.5, '#335a38'], [.85, 2.2, 4.9, '#3d683f']]) pine.add(new T.ConeGeometry(r, h, 6, 1, y > 3), c, 0, y, 0, 0, y);
  const leaf = new Kit(); leaf.cyl(.16, .24, 2.2, 5, '#6d5a47', 0, 1, 0).ball(1.7, '#ffffff', 0, 3.4, 0, 0).ball(1.15, '#ffffff', .9, 2.7, .5, 0);
  const rock = new Kit(); rock.ball(1, '#ffffff', 0, 0, 0, 0);
  const g1 = pine.geo(), g2 = leaf.geo(), g3 = rock.geo(), r = rng(5), tiles = {};
  const put = (k, x, z, h, s, tint) => { const id = k + '|' + Math.floor((x + 800) / 270) + '|' + Math.floor((z + 600) / 300); (tiles[id] = tiles[id] || []).push([x, z, h, s, tint]); };
  let n = 0; for (let i = 0; i < 90000 && n < 7000; i++) {
    const x = -640 + r() * 1440, z = -600 + r() * 1150, h = G.height(x, z); if (h < 2.6 || h > 72) continue;
    const d = G.fbm(x * .05, z * .05, 3); if (d < .4 + (h > 45 ? .1 : 0) || inTown(x, z, 62 + d * 50) && r() < .93 || !clearOfTown(x, z)) continue;
    const near = Math.max(0, 1 - (z + 600) / 260); if (r() < near * .5) continue;
    if (r() < .13 && h < 30) put('leaf', x, z, h, .8 + r() * .6, r()); else put('pine', x, z, h, .75 + r() * .85, r()); n++;
  }
  for (let i = 0, k = 0; i < 60000 && k < 1300; i++) { const x = -640 + r() * 1400, z = -420 + r() * 960, h = G.height(x, z); if (h < -.9 || h > 1.6 || inTown(x, z, 40)) continue; put('rock', x, z, h - .2, .5 + r() * r() * 2.6, r()); k++; }
  const kelp = new Kit(); for (let i = 0; i < 5; i++) { const a = i * 1.26, x = Math.cos(a) * .5, z = Math.sin(a) * .5, w = .28; kelp.quad([x - w, 0, z], [x + w, 0, z], [x + w * .8 + .3, 1.5, z + .2], [x - w * .8 + .3, 1.5, z + .2], '#7d6a24').tri([[x - w * .8 + .3, 1.5, z + .2], [x + w * .8 + .3, 1.5, z + .2], [x + .1, 2.7, z + .5]], '#a08a30'); } const g4 = kelp.geo();
  for (let i = 0, k = 0; i < 90000 && k < 2600; i++) { const x = -640 + r() * 1420, z = -420 + r() * 980, h = G.height(x, z); if (h > -1.2 || h < -8) continue; if (r() < .62) { if (G.fbm(x * .06 + 3, z * .06, 2) < .48) continue; put('kelp', x, z, h, Math.min(1.4, (-h - .5) / 3.4) * (.75 + r() * .25), r()); } else put('rock', x, z, h - .3, .7 + r() * r() * 2.4, r()); k++; }
  for (const id in tiles) {
    const k = id.split('|')[0], L = tiles[id], m = new T.InstancedMesh(k === 'pine' ? g1 : k === 'leaf' ? g2 : k === 'kelp' ? g4 : g3, MAT, L.length), c = new T.Color(); m.userData = { k, L };
    L.forEach(([x, z, h, s, t], i) => { dummy.position.set(x, h - .1, z); dummy.rotation.set(k === 'rock' ? t * 3 : 0, t * 6.28, k === 'rock' ? t * 5 : (t - .5) * .08); dummy.scale.set(s, s * (k === 'rock' ? .62 : .9 + t * .35), s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      if (k === 'pine') c.setHSL(.33, .12, .82 + t * .18); else if (k === 'kelp') c.setHSL(.13, .1, .7 + t * .3); else if (k === 'rock') c.set('#8d857d').lerp(C('#bb9f90'), t); else c.set('#6d8f45'); m.setColorAt(i, c); });
    m.castShadow = k !== 'rock' && k !== 'kelp'; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); trees.push(m);
  }
}
let foliage = ''; function setFoliage(s) {
  if (s === foliage) return; foliage = s; const c = new T.Color(), P = { Summer: ['#6d8f45', '#7da04e'], Fall: ['#c9502a', '#e0a035'], Winter: ['#a59a8e', '#8f867c'], Spring: ['#9dbb5e', '#b5cc77'] }[s];
  for (const m of trees) if (m.userData.k === 'leaf') { m.userData.L.forEach((q, i) => m.setColorAt(i, c.set(P[0]).lerp(C(P[1]), q[4]))); m.instanceColor.needsUpdate = true; }
}

const PAINT = ['#f2ede2', '#f2ede2', '#e9e2d2', '#a63d33', '#d9b45b', '#8fa3a8', '#9b9184', '#a89d8f', '#55707c', '#6f8069', '#ece6d8'];
function house(k, w, x, y, z, ry, r, big) {
  const W = (big ? 7 : 4.2) + r() * 1.6, D = 5.5 + r() * 3, H = (r() < .5 ? 5 : 3.4) + (big ? 2 : 0), wall = PAINT[Math.floor(r() * PAINT.length)], roof = ['#54565a', '#6a5548', '#454c55', '#7b5a4c'][Math.floor(r() * 4)];
  const m = new T.Matrix4().makeRotationY(ry).setPosition(x, y, z); k.m = m; w.m = m;
  k.box(W, H + 2, D, wall, 0, H / 2 - 1, 0).roof(W + .7, W * .52, D + .7, roof, 0, H, 0).box(.7, 2, .7, '#8d5a48', W * .2, H + W * .42, D * .2);
  k.box(1, 2, .12, '#4b3a30', -W * .18, 1, D / 2 + .05); if (r() < .5) k.box(W * .55, H * .55, 3, wall, W * .1, H * .27, -D / 2 - 1.4);
  for (const s of [-1, 1]) for (let f = 0; f < (H > 4.5 ? 2 : 1); f++) { for (const t of [-.27, .27]) w.box(.08, .95, .75, '#fff', s * (W / 2 + .03), 1.7 + f * 2.3, D * t); w.box(.75, .95, .08, '#fff', W * (s > 0 ? .27 : -.22) * (f ? 1 : s > 0 ? 1 : 0), 1.7 + f * 2.3, D / 2 + .03); }
  k.m = w.m = null;
}
// ---------- On foot ----------
let crateLine, walker, folk = [], pup, lost, doors, bubble = 0;
const shore = { solids: [], wharf: [], decks: [], places: [] };
const deck = (x, z, f, w, d, y) => shore.decks.push({ x, z, s: Math.sin(f), c: Math.cos(f), w: w / 2, d: d / 2, y });
let kitNow = null; function solid(W, D, ox, oz) { // remembers the walls of whatever is being built
  const e = kitNow.m.elements, s = Math.hypot(e[0], e[2]), p = new T.Vector3(ox || 0, 0, oz || 0).applyMatrix4(kitNow.m); shore.solids.push({ x: p.x, z: p.z, s: e[8] / s, c: e[10] / s, w: W * s / 2, d: D * s / 2, r: Math.hypot(W, D) * s / 2 + 1, y: p.y + 8.5 });
}
function hatModel(k, id, coat, y) {
  if (id === 'cap') k.add(new T.SphereGeometry(.27, 10, 6, 0, 6.3, 0, 1.6), '#b3282d', 0, y - .06, 0).box(.34, .05, .3, '#b3282d', 0, y - .03, .33);
  else if (id === 'watch') k.add(new T.SphereGeometry(.28, 10, 6, 0, 6.3, 0, 1.6), '#2b3f55', 0, y - .06, 0).cyl(.295, .295, .12, 10, '#3a546f', 0, y - .04, 0).ball(.08, '#e9e2d2', 0, y + .24, 0, 0);
  else if (id === 'skipper') k.cyl(.36, .27, .14, 12, '#f8f4ea', 0, y + .1, 0).cyl(.27, .27, .12, 12, '#1d2a3a', 0, y - .02, 0).box(.32, .04, .2, '#1d2226', 0, y - .05, .3).box(.12, .1, .03, '#f2c230', 0, y, .28);
  else if (id === 'lobster') { const c = '#d8351f'; k.add(new T.SphereGeometry(.28, 10, 6, 0, 6.3, 0, 1.6), c, 0, y - .06, 0); for (const s of [-1, 1]) k.box(.1, .42, .1, c, s * .24, y + .32, 0, 0, 0, -s * .5).ball(.17, c, s * .42, y + .6, 0, 0).box(.09, .28, .1, c, s * .36, y + .8, 0).box(.09, .28, .1, c, s * .52, y + .78, 0, 0, 0, -s * .3).ball(.06, '#fff', s * .1, y + .2, .2, 0).ball(.03, '#111', s * .1, y + .2, .26, 0); for (let i = 0; i < 3; i++) k.box(.26 - i * .06, .1, .16, c, 0, y - .02 - i * .05, -.28 - i * .12, 0, -.4); }
  else k.cyl(.27, .32, .2, 10, coat, 0, y, 0).cyl(.42, .44, .05, 10, coat, 0, y - .09, -.05);
}
function person(coat, hat, skin, legs, hair) { // same build as the captain, with legs that walk
  const g = new T.Group(), b = new Kit(), arm = new Kit(), leg = new Kit(), part = (k, x, y, z, to) => { const m = k.mesh(); m.position.set(x, y, z); (to || g).add(m); return m; };
  b.box(.64, .82, .4, coat, 0, .4, 0).ball(.25, skin || '#e0a883', 0, 1.06, .02, 2).ball(.045, '#d08e6c', 0, 1.05, .27, 0).ball(.03, '#1c2329', -.09, 1.1, .235, 0).ball(.03, '#1c2329', .09, 1.1, .235, 0); if (hair) b.ball(.17, hair, 0, .92, .11, 1);
  if (hat === 'hair') b.add(new T.SphereGeometry(.285, 10, 6, 0, 6.3, 0, 1.7), hair || '#6b4a30', 0, 1.09, -.03); else hatModel(b, hat, coat, 1.25);
  arm.box(.2, .5, .22, coat, 0, -.22, 0).box(.17, .36, .18, coat, 0, -.52, .04, 0, -.2).ball(.11, skin || '#e0a883', 0, -.76, .1, 0); leg.box(.25, .74, .3, legs, 0, -.36, 0).box(.28, .2, .46, '#26313a', 0, -.72, .06);
  const body = part(b, 0, .82, 0); const o = { g, body, arms: [part(arm, -.4, .7, 0, body), part(arm, .4, .7, 0, body)], legs: [part(leg, -.17, .84, 0), part(leg, .17, .84, 0)], t: 0 }; g.scale.setScalar(1.12); scene.add(g); return o;
}
function stride(o, spd, dt, cheer) { o.t += dt * spd * 1.35; const k = Math.min(1, spd / 3), s = Math.sin(o.t) * k; o.legs[0].rotation.x = s * .85; o.legs[1].rotation.x = -s * .85; o.arms[0].rotation.x = cheer ? -2.8 + Math.sin(time * 16) * .3 : -s * .8 - .05; o.arms[1].rotation.x = cheer ? -2.8 - Math.sin(time * 16) * .3 : s * .8 - .05; o.body.position.y = .82 + Math.abs(Math.cos(o.t)) * .06 * k + Math.sin(time * 1.9 + o.t) * .008; o.body.rotation.x = Math.min(.16, spd * .017); }
function dogModel() { const g = new T.Group(), k = new Kit(), c = '#d9b36a', t = new Kit(), l = new Kit(); k.box(.36, .38, .95, c, 0, .58, 0).box(.32, .34, .36, c, 0, .92, .56).box(.2, .18, .26, '#e6c78a', 0, .86, .82).ball(.06, '#22272b', 0, .92, .96, 0).ball(.03, '#111', -.1, 1, .74, 0).ball(.03, '#111', .1, 1, .74, 0).box(.38, .1, .1, '#c23a33', 0, .74, .42); for (const s of [-1, 1]) k.box(.07, .26, .16, '#b98d48', s * .19, .96, .5); t.box(.1, .1, .5, c, 0, 0, -.24); l.box(.11, .42, .12, c, 0, -.2, 0); const m = k.mesh(), tail = t.mesh(); tail.position.set(0, .7, -.46); g.add(m, tail); const legs = [[-.12, .34], [.12, .34], [-.12, -.36], [.12, -.36]].map(([x, z]) => { const q = l.mesh(); q.position.set(x, .42, z); g.add(q); return q; }); scene.add(g); return { g, tail, legs, t: 0 }; }
let styleKey = '';
function shoreFx(S, v, dt) {
  const w = v.walk, st = S.style || {}, sk = [st.hat, st.coat].join(); boat.man.g.visible = !(w && v.mode !== 'dock');
  if (crateLine) { for (let i = 0; i < 16; i++) { const x = wx_(46) + Math.sin(i * .9) * .4, z = wz_(50) + i * 1.9; dummy.position.set(x, wave(x, z) + .1, z); dummy.rotation.set(Math.sin(time * 1.3 + i) * .06, Math.sin(i) * .2, Math.cos(time * 1.1 + i) * .06); dummy.scale.setScalar(1); dummy.updateMatrix(); crateLine.setMatrixAt(i, dummy.matrix); } crateLine.instanceMatrix.needsUpdate = true; }
  if (!w) { if (walker) { walker.g.visible = false; pup.g.visible = false; for (const f of folk) f.g.visible = false; lost.visible = doors.visible = false; } return; }
  if (!walker || styleKey !== sk) { if (walker) scene.remove(walker.g); styleKey = sk; walker = person(st.coat || '#f3b521', st.hat || 'souwester', null, st.coat || '#f3b521', '#c9c1b4'); }
  if (!pup) { pup = dogModel(); folk = w.people.map(p => person(p.coat, p.hat, p.skin, p.legs, p.hair));
    lost = new T.InstancedMesh(buoyGeo('#ff5a1f', '#fff3d8'), MAT, 12); lost.frustumCulled = false; lost.castShadow = true; scene.add(lost); const d = new T.CylinderGeometry(1.15, 1.15, .12, 24, 1, true); doors = new T.InstancedMesh(d, new T.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .85, side: T.DoubleSide }), 12); doors.frustumCulled = false; scene.add(doors); }
  walker.g.visible = pup.g.visible = lost.visible = doors.visible = true; walker.g.position.set(w.x, w.y, w.z); walker.g.rotation.y = w.a; stride(walker, w.speed, dt, w.cheer > 0);
  w.people.forEach((p, i) => { const o = folk[i]; o.g.visible = Math.hypot(p.x - w.x, p.z - w.z) < 130; o.g.position.set(p.x, p.y, p.z); o.g.rotation.y = p.a; stride(o, p.v, dt, p.cheer > 0); if (!p.v && p.talk > 0) o.arms[1].rotation.x = -1.1 + Math.sin(time * 7) * .35; });
  { const d = w.dog; pup.t += dt * d.v * 1.6; pup.g.position.set(d.x, d.y, d.z); pup.g.rotation.y = d.a; pup.tail.rotation.set(.7, Math.sin(time * (d.happy ? 17 : 7)) * .7, 0); pup.legs.forEach((l, i) => l.rotation.x = Math.sin(pup.t + (i === 0 || i === 3 ? 0 : 3.14)) * .7 * Math.min(1, d.v / 3)); }
  let n = 0; for (const q of w.lost) { if (q.got) continue; dummy.position.set(q.x, q.y + .75 + Math.sin(time * 2.4 + n) * .14, q.z); dummy.rotation.set(.25, time * 1.6 + n, 0); dummy.scale.setScalar(1.15); dummy.updateMatrix(); lost.setMatrixAt(n++, dummy.matrix); } lost.count = n; lost.instanceMatrix.needsUpdate = true;
  n = 0; for (const p of shore.places) { const s = 1 + Math.sin(time * 3 + n) * .1; dummy.position.set(p.x, p.y + .2, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(s, 1 + Math.sin(time * 3) * .5, s); dummy.updateMatrix(); doors.setMatrixAt(n++, dummy.matrix); } doors.count = n; doors.instanceMatrix.needsUpdate = true;
}

// ---------- The real Stonington: footprints, streets and landmarks from game/harbor.js ----------
const HB = G.HARBOR, wx_ = x => x + G.HX, wz_ = z => z + G.HZ; let moored;
const nearIsle = (x, z, name, r) => { const i = G.NAMED.find(q => q.n === name); return Math.hypot(x - i.x, z - i.z) < r; };
const clearOfTown = (x, z) => { // trees stay off the streets and roofs
  const a = x - G.HX, b = z - G.HZ; if (nearIsle(x, z, 'Crotch Island', 15) || nearIsle(x, z, 'Mark Island', 6)) return false; if (a < -156 || a > 204 || b < -164 || b > 76) return true;
  return !lots.some(q => Math.hypot(q[0] - a, q[1] - b) < q[2]) && !shore.places.some(p => Math.hypot(p.x + Math.sin(p.f) * 5 - x, p.z + Math.cos(p.f) * 5 - z) < 11) && !HB.roads.some(r => r.some(p => Math.abs(p[0] - a) < 4.5 && Math.abs(p[1] - b) < 4.5));
};
const lots = [];
const pane = (w, x, y, z, a, h, s) => { a /= 2; h /= 2; s ? w.quad(...(s > 0 ? [[x, y - h, z + a], [x, y - h, z - a], [x, y + h, z - a], [x, y + h, z + a]] : [[x, y - h, z - a], [x, y - h, z + a], [x, y + h, z + a], [x, y + h, z - a]]), '#fff') : w.quad([x - a, y - h, z], [x + a, y - h, z], [x + a, y + h, z], [x - a, y + h, z], '#fff'); };
function gableEnd(k, w, W, D, H, wall, roof, o) { // front faces +z, ridge along z
  solid(W, D);
  o = o || {}; const e = o.pitch || .5; k.box(W + .3, 3, D + .3, '#a59a8f', 0, -1.35, 0).box(W, H, D, wall, 0, H / 2, 0).roof(W + .8, W * e, D + .8, roof, 0, H, 0);
  const fl = Math.max(1, Math.round(H / 2.7)); for (let f = 0; f < fl; f++) for (const s of [-1, 1]) { const y = 1.6 + f * 2.6; pane(w, s * W * .27, y, D / 2 + .04, .7, 1.1); for (let q = -1; q <= 1; q++) { if (D < 6 && !q) continue; pane(w, s * (W / 2 + .04), y, D * .3 * q, .7, 1.1, s); if (o.trim) k.box(.1, .14, .95, '#f7f3ea', s * (W / 2 + .05), y - .65, D * .3 * q); } }
  k.box(.95, 2, .12, o.door || '#3f342c', 0, 1, D / 2 + .05); if (o.attic !== 0) w.box(.7, .8, .08, '#fff', 0, H + W * e * .32, D / 2 + .08);
}
function mansard(k, w, W, D, H, wall, roof, nx, nz) { // two floors, a steep curved roof and a row of dormers
  solid(W, D);
  k.box(W + .3, 3, D + .3, '#a59a8f', 0, -1.35, 0).box(W, H, D, wall, 0, H / 2, 0).box(W + .7, .3, D + .7, '#fbf8f0', 0, H + .1, 0);
  const lay = [[W / 2 + .3, D / 2 + .3, H + .25], [W / 2 - .45, D / 2 - .45, H + 1.1], [W / 2 - .85, D / 2 - .85, H + 2.9]];
  for (let i = 0; i < 2; i++) { const [a, b, y] = lay[i], [c, d, v] = lay[i + 1]; k.quad([-a, y, b], [a, y, b], [c, v, d], [-c, v, d], roof).quad([a, y, -b], [-a, y, -b], [-c, v, -d], [c, v, -d], roof).quad([a, y, b], [a, y, -b], [c, v, -d], [c, v, d], roof).quad([-a, y, -b], [-a, y, b], [-c, v, d], [-c, v, -d], roof); }
  { const [a, b, y] = lay[2]; k.box(a * 2, .16, b * 2, '#4a4d50', 0, y, 0); }
  const dorm = (x, z, ry) => { const m = k.m, n = new T.Matrix4().makeRotationY(ry).setPosition(x, H + .3, z); k.m = w.m = m.clone().multiply(n); k.box(1.05, 1.6, 1.1, wall, 0, .85, -.2).roof(1.35, .5, 1.35, roof, 0, 1.65, -.15); w.box(.66, 1, .06, '#fff', 0, .85, .38); k.m = w.m = m; };
  for (let i = 0; i < nx; i++) { const x = (i + .5) / nx * (W - 1) - (W - 1) / 2; dorm(x, D / 2 - .4, 0); dorm(x, -D / 2 + .4, Math.PI); } for (let i = 0; i < nz; i++) { const z = (i + .5) / nz * (D - 1) - (D - 1) / 2; dorm(W / 2 - .4, z, Math.PI / 2); dorm(-W / 2 + .4, z, -Math.PI / 2); }
  for (let f = 0; f < 2; f++) { const y = 1.6 + f * 2.6; if (y > H) break; for (let i = 0; i < nx; i++) { const x = (i + .5) / nx * (W - 1) - (W - 1) / 2; if (f || Math.abs(x) > 1) w.box(.75, 1.25, .08, '#fff', x, y, D / 2 + .03); } for (let i = 0; i < nz; i++) for (const s of [-1, 1]) w.box(.08, 1.25, .75, '#fff', s * (W / 2 + .03), y, (i + .5) / nz * (D - 1) - (D - 1) / 2); }
  k.box(1.1, 2, .12, '#3f342c', 0, 1, D / 2 + .05);
}
function sign(text, w, h, x, y, z, ry, bg, fg) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w); const g = c.getContext('2d'); g.fillStyle = bg || '#f7f3ea'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = fg || '#1d2226'; g.lineWidth = 10; g.strokeRect(12, 12, c.width - 24, c.height - 24); g.fillStyle = fg || '#1d2226'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${c.height * .68}px "Nunito Sans",Arial,sans-serif`; g.fillText(text, c.width / 2, c.height * .54, c.width * .92);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; const m = new T.Mesh(new T.PlaneGeometry(w, h), airy(new T.MeshStandardMaterial({ map: t, roughness: .9 }))); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
}
function makeStonington() {
  const k = kitNow = new Kit(), w = new Kit(), r = rng(1912), near = new T.Group(); scene.add(near);
  const base = (x, z) => G.height(wx_(x), wz_(z));
  const at = (x, z, f, h) => { const y = Math.max(1.7, h === undefined ? base(x, z) : h); k.m = w.m = new T.Matrix4().makeRotationY(f).setPosition(wx_(x), y, wz_(z)); return y; };
  const lot = (x, z, rad) => lots.push([x, z, rad]);
  const world = (x, z, f, a, b) => [wx_(x) + Math.cos(f) * a + Math.sin(f) * b, wz_(z) - Math.sin(f) * a + Math.cos(f) * b];

  { // Stonington Opera House, 1912: green shingles, a tall blank wall and a very big sign
    const x = -84, z = -6, f = .32, y = at(x, z, f), g = '#1f5b4a', d = '#262b2c', big = 1.3; k.m = w.m = k.m.multiply(new T.Matrix4().makeScale(big, big, big));
    solid(9, 7); solid(8, 15, .2, -10.5); k.box(9.4, 4, 7.4, '#a59a8f', 0, -1.6, 0).box(9, 11, 7, g, 0, 5.5, 0).box(9.06, 2.1, 7.06, '#f2ede2', 0, 1.05, 0).box(9.5, .3, 7.5, '#17463a', 0, 11.1, 0);
    k.quad([-4.8, 11.25, 3.8], [4.8, 11.25, 3.8], [1.4, 12.8, 0], [-1.4, 12.8, 0], d).quad([4.8, 11.25, -3.8], [-4.8, 11.25, -3.8], [-1.4, 12.8, 0], [1.4, 12.8, 0], d).tri([[4.8, 11.25, 3.8], [4.8, 11.25, -3.8], [1.4, 12.8, 0]], d).tri([[-4.8, 11.25, -3.8], [-4.8, 11.25, 3.8], [-1.4, 12.8, 0]], d);
    k.box(8, 5.6, 15, g, .2, 2.8, -10.5).box(8.4, 4, 15.2, '#a59a8f', .2, -1.8, -10.5).roof(8.8, 3, 15.6, d, .2, 5.6, -10.5).box(2.4, 3, 5, g, 5, 1.5, -15);
    w.box(.9, 1.5, .1, '#fff', 0, 5.9, 3.53).box(.8, 1.2, .1, '#fff', -2.6, 1.3, 3.56).box(.8, 1.2, .1, '#fff', 2.6, 1.3, 3.56).box(.1, 1.4, .8, '#fff', 4.53, 6.6, .4); k.box(1.9, 2.1, .12, '#8d2a22', 0, 1.05, 3.55).box(.06, 2.1, .16, '#3a1512', 0, 1.05, 3.56).box(2.5, .16, 1, '#17463a', 0, 2.3, 3.9); k.box(1.2, 1.8, .06, '#f2ede2', 0, 5.9, 3.51).box(.1, 5, .1, '#eee', 5.6, 3, 3.4).box(.05, .8, 1.3, '#a63d33', 5.6, 5, 4.1);
    const p = world(x, z, f, 0, 3.58 * big); sign('OPERA HOUSE.', 8.5 * big, 2.1 * big, p[0], y + 8.6 * big, p[1], f); lot(x, z, 11); lot(x - 5, z - 14, 11);
  }
  { at(-78.5, 14.5, .3); gableEnd(k, w, 5.4, 3.8, 2.7, '#34566d', '#7b7770', { pitch: .3, door: '#f2ede2' }); lot(-79.5, 13.5, 5); } // the little blue gallery in front of it
  { // Town Hall, 1885: white with a dark green mansard and a bell-capped tower
    const x = -43, z = -21, f = .28; at(x, z, f); mansard(k, w, 7, 9.5, 5.4, '#f7f4ec', '#2a4038', 3, 3);
    solid(2.8, 3, -4.6, -.6); k.box(2.6, 8.4, 2.8, '#f7f4ec', -4.6, 4.2, -.6).box(3, .3, 3.2, '#fbf8f0', -4.6, 8.4, -.6).add(new T.CylinderGeometry(1, 1.9, 1.6, 4), '#2a4038', -4.6, 9.3, -.6, 0, Math.PI / 4); for (const a of [-.55, .55]) for (const b of [-.55, .55]) k.box(.2, 1.5, .2, '#f7f4ec', -4.6 + a, 10.8, -.6 + b); k.add(new T.CylinderGeometry(.5, 1.35, .7, 4), '#2a4038', -4.6, 11.8, -.6, 0, Math.PI / 4).add(new T.ConeGeometry(.5, 1.3, 4), '#2a4038', -4.6, 12.8, -.6, 0, Math.PI / 4);
    k.box(2, .16, 1.4, '#2a4038', 0, 2.7, 5.4).add(new T.ConeGeometry(1.3, .8, 4), '#2a4038', 0, 3.1, 5.4, 0, Math.PI / 4); w.box(.7, 1.2, .08, '#fff', -4.6, 1.6, .84).box(.7, 1.2, .08, '#fff', -4.6, 5, .84); lot(x, z, 8);
  }
  { at(-32.4, -23, .22); mansard(k, w, 6.6, 11, 5.4, '#f7f4ec', '#6d2933', 3, 5); w.box(2, 1.7, .08, '#fff', -2, 1.5, 5.56).box(2, 1.7, .08, '#fff', 2, 1.5, 5.56); k.box(5.8, .16, .9, '#6d2933', 0, 2.7, 5.9); lot(-32.4, -23, 8); } // Central Hall
  { // Public Library, the Thurlow Building, 1897
    at(4.5, -23, -.1); const W = 6.4; gableEnd(k, w, W, 9, 5.2, '#f7f4ec', '#5b6167', { door: '#1f6b4c', trim: 1 }); w.box(1.9, 1.7, .08, '#fff', -2, 1.6, 4.56).box(1.9, 1.7, .08, '#fff', 2, 1.6, 4.56);
    k.box(W + .4, .18, 2, '#5b6167', 0, 2.9, 5.4).box(W + .4, .3, 2, '#c7bfae', 0, .1, 5.4); for (const s of [-1, 1]) { k.box(.2, 2.8, .2, '#f7f4ec', s * 3, 1.5, 6.2).box(1.5, 2.2, .7, '#f7f4ec', s * 1.9, 4.2, 4.8); w.box(1, 1.4, .08, '#fff', s * 1.9, 4.2, 5.2); } lot(4.5, -23, 7);
  }
  { // Inn on the Harbor: gabled houses side by side, decks out over the water
    [[-23.5, -11.6, 5, 0], [-17.4, -12.6, 5.4, 1], [-11.2, -12.2, 5, 0]].forEach(([x, z, W, q]) => { at(x, z, .12, 2); gableEnd(k, w, W, 7.4, 5, ['#8f8a80', '#a29a8c'][q], '#4b5054', { pitch: .62, door: '#f7f4ec' }); lot(x, z, 6); });
    at(-17.4, -6.6, .12, 2); k.box(19, .3, 4.6, '#a08d74', 0, .1, 0).box(19, .1, .1, '#f7f4ec', 0, 1.2, 2.2); for (let i = 0; i <= 12; i++) k.box(.1, 1.1, .1, '#f7f4ec', -9.4 + i * 1.57, .7, 2.2); for (let i = 0; i < 6; i++) k.cyl(.2, .24, 5, 6, '#5d4f40', -9 + i * 3.6, -2.4, 1.9); for (let i = 0; i < 4; i++) k.cyl(.6, .6, .1, 8, '#f4efe2', -7 + i * 4.6, .95, .2).cyl(.06, .06, .9, 4, '#777', -7 + i * 4.6, .5, .2);
  }
  { at(-104, -26, .3); gableEnd(k, w, 9, 7.5, 4.2, '#8b7d70', '#4a4641', { pitch: .55 }); for (const s of [-3, 0, 3]) k.box(1.9, 1.6, 2, '#8b7d70', s, 5.2, 3).roof(2.4, 1.1, 2.4, '#4a4641', s, 6, 3); for (const s of [-3, 0, 3]) w.box(1.1, .9, .08, '#fff', s, 5.2, 4.03); k.box(10.4, .2, 2.4, '#4a4641', 0, 2.7, 4.8).box(10.4, .8, 2.4, '#a59a8f', 0, -.1, 4.8).box(1.8, 1.9, 1.8, '#8b7d70', 0, 8.6, 0).roof(2.3, 1.2, 2.3, '#4a4641', 0, 9.5, 0); for (let i = 0; i < 5; i++) k.box(.16, 2.4, .16, '#f7f4ec', -4.8 + i * 2.4, 1.4, 5.8); lot(-104, -26, 8); } // Dr. Noyes's house on its granite base
  { at(47, -38, -.25); gableEnd(k, w, 7.6, 9, 5.6, '#f9f6ef', '#33373b', { pitch: .55, door: '#3a2a22' }); k.box(4, 5.6, 4, '#f9f6ef', 4.2, 2.8, 0).box(3, .2, 11, '#33373b', 5.4, 2.8, 1).cyl(1.3, 1.3, 2.2, 8, '#f9f6ef', 0, 10.4, 0).cyl(1.6, 1.6, .2, 8, '#33373b', 0, 11.5, 0).add(new T.ConeGeometry(1.5, .9, 8), '#33373b', 0, 12, 0).box(.7, 3, .7, '#8d4f3e', 1.8, 9.5, -2.8); w.cyl(1.34, 1.34, 1.1, 8, '#fff', 0, 10.5, 0); lot(47, -38, 8); } // Oceanview House, 1883
  const church = (x, z, f, W, D, H, sp) => { at(x, z, f); solid(W, D + 3, 0, .8); k.box(W + .3, 3, D + .3, '#a59a8f', 0, -1.4, 0).box(W, H, D, '#f9f6ef', 0, H / 2, 0).roof(W + .8, W * .62, D + .8, '#50565b', 0, H, 0).box(2.8, H + 5, 2.8, '#f9f6ef', 0, (H + 5) / 2, D / 2 + .8).box(3.2, .3, 3.2, '#e9e4d8', 0, H + 5, D / 2 + .8).box(1.2, 2.2, .14, '#6d2933', 0, 1.1, D / 2 + 2.24).add(new T.ConeGeometry(1.9, sp, 4), '#50565b', 0, H + 5 + sp / 2, D / 2 + .8, 0, Math.PI / 4); for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) w.box(.08, 2.2, .8, '#fff', s * (W / 2 + .03), 2.4, i * D * .3); w.box(1, 1.3, .08, '#fff', 0, H + 3, D / 2 + 2.23); lot(x, z, 9); };
  church(103.9, -26.4, -.35, 7, 12, 4.6, 6); church(28, -36, -.15, 6.6, 10.5, 4.6, 7.5); // St. Mary Star of the Sea, and the Methodist church
  { at(15, 18.4, 1.47); solid(9.4, 7.4); k.box(9.4, 4.4, 7.4, '#f1ede3', 0, 2.2, 0).box(9.8, 3, 7.6, '#a59a8f', 0, -1.4, 0).roof(10, 2.6, 7.8, '#5a5550', 0, 4.4, 0); for (const s of [-2.3, 2.3]) k.box(3.2, 3.2, .14, '#b3372a', s, 1.7, 3.74); lot(15, 18.4, 7); } // the fire station

  // everything else on the map keeps its real footprint
  const PAL = ['#f7f3ea', '#f7f3ea', '#f7f3ea', '#f2ede2', '#ece6d8', '#9b9184', '#8f8a80', '#a63d33', '#d9c489', '#8fa3a8', '#6f8069'], RF = ['#54565a', '#5d5550', '#454c55', '#6b5348'];
  for (const [x, z, a, b, t, n] of HB.buildings) {
    if (z > 28 && x > -18 && x < 68 || lots.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + 1)) continue; const long = a > b, W = Math.max(3.6, Math.min(a, b) * 1.15), D = Math.max(4.6, Math.max(a, b) * 1.1), f = long ? -t + Math.PI / 2 : -t, ferry = /Ferry/.test(n), sm = ferry ? .72 : 1;
    at(x, z, Math.cos(f) < 0 ? f + Math.PI : f); const shore = z > 30 || ferry; gableEnd(k, w, W * sm, D * sm, ferry ? 4.4 : shore ? 3.2 : W > 6 ? 4.6 : 3.2 + (r() < .45 ? 2 : 0), ferry ? '#e8e6dd' : shore ? ['#a2978a', '#a63d33', '#8c8478'][Math.floor(r() * 3)] : PAL[Math.floor(r() * PAL.length)], RF[Math.floor(r() * 4)], { pitch: Math.min(.5, 3.6 / W) }); if (r() < .6) k.box(.6, 1.8, .6, '#8d5a48', W * .16, 5.6, -D * .2); lot(x, z, Math.hypot(W, D) / 2 + .5);
  }
  // ---------- Places to go ashore ----------
  const plot = (tx, tz, W, D) => { // nearest open ground beside a street, facing it
    for (let q = 0; q < 70; q += 1.5) for (let a = 0; a < 6.28; a += q ? Math.min(1, 2 / q) : 7) {
      const x = tx + Math.cos(a) * q, z = tz + Math.sin(a) * q; let bd = 1e9, bp = null; for (const R of HB.roads) for (const p of R) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; bp = p; } }
      if (bd < D / 2 + 2 || bd > D / 2 + 7 || z > 27 && x > -18 && x < 9) continue; const f = Math.atan2(bp[0] - x, bp[1] - z), h = []; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const u = i * W / 2, v = j * D / 2, px = x + Math.cos(f) * u + Math.sin(f) * v, pz = z - Math.sin(f) * u + Math.cos(f) * v; h.push(base(px, pz)); if (HB.roads.some(R => R.some(p => Math.hypot(p[0] - px, p[1] - pz) < 2))) h.push(-9); }
      const fx = x + Math.sin(f) * (D / 2 + 6), fz = z + Math.cos(f) * (D / 2 + 6), fh = [-1, 0, 1].map(i => base(x + Math.cos(f) * i * W / 2 + Math.sin(f) * (D / 2 + 1), z - Math.sin(f) * i * W / 2 + Math.cos(f) * (D / 2 + 1)));
      if (lots.some(l => Math.hypot(l[0] - fx, l[1] - fz) < l[2] + 2.5) || Math.max(...fh) - Math.min(...fh) > 1 || Math.min(...h) < Math.max(...fh) - 1.6 || Math.max(...h) - Math.max(...fh) > 1.8) continue; if (Math.min(...h) < 1.7 || lots.some(l => Math.hypot(l[0] - x, l[1] - z) < l[2] * .85 + Math.min(W, D) * .55)) continue; lot(x, z, Math.hypot(W, D) / 2); return [x, z, f, Math.max(...fh) + .05];
    } return null; };
  const place = (id, name, x, z, f, b, a) => { const p = world(x, z, f, a || 0, b); shore.places.push({ id, name, x: p[0], z: p[1], f, bx: wx_(x), bz: wz_(z) }); };
  const board = (p, y, text, w, h, up, out, bg, fg) => { const q = world(p[0], p[1], p[2], 0, out); sign(text, w, h, q[0], y + up, q[1], p[2], bg, fg); };
  { const p = plot(40, 0, 8.6, 7.4); if (p) { const y = at(...p); // the trading post: false front, striped awning, buoys all over the wall
    k.box(8.6, 5, 7, '#e9b949', 0, 2.5, 0).box(8.9, 3, 7.3, '#a59a8f', 0, -1.4, 0).roof(8.8, 2, 7.2, '#54565a', 0, 5, 0).box(8.8, 7.6, .4, '#e9b949', 0, 3.8, 3.5).box(9.3, .4, .8, '#f7f3ea', 0, 7.7, 3.5).box(1.3, 2.3, .14, '#1f6b4c', 0, 1.15, 3.74); solid(8.8, 7.6);
    for (const s of [-1, 1]) w.box(2.5, 1.8, .1, '#fff', s * 2.6, 1.7, 3.73); for (let i = 0; i < 9; i++) k.box(.96, .1, 1.7, i % 2 ? '#f7f3ea' : '#1f7480', -3.85 + i * .96, 3.05, 4.4, 0, .35);
    for (let i = 0; i < 16; i++) { const c = ['#f05a28', '#35b6a4', '#f2c230', '#b3282d', '#f7f0df', '#2f5f86'][i % 6]; k.cyl(.17, .24, .75, 7, c, -4.45, 1 + (i * 7 % 5) * .75, -3 + i * .4).cyl(.17, .24, .75, 7, c, 4.45, 1.2 + (i * 3 % 5) * .7, -3 + i * .4); }
    for (const [x, z, c] of [[-3.9, 4.6, '#8d6b40'], [-3.1, 4.9, '#3b6fa0'], [3.8, 4.7, '#8d6b40']]) k.cyl(.45, .4, 1, 9, c, x, .5, z); board(p, y, 'TRADING POST', 7.6, 1.6, 6.2, 3.74, '#1f7480', '#f8f0dd'); place('shop', 'the Trading Post', p[0], p[1], p[2], 5.4); } }
  { const p = plot(36, 30, 11, 5.4) || plot(-55, -20, 11, 5.4); if (p) { const y = at(...p); // a railcar diner with a coffee cup on top
    k.box(11, 3.1, 4.6, '#c23a33', 0, 1.55, 0).box(11.1, .5, 4.7, '#f4efe2', 0, 1.3, 0).box(11.3, 3, 4.9, '#a59a8f', 0, -1.4, 0).box(11.2, .5, 4.4, '#dfe3e2', 0, 3.3, 0).box(10.8, .5, 3.4, '#cfd5d4', 0, 3.75, 0).box(10.2, .3, 2, '#c3cac9', 0, 4.1, 0); solid(11, 4.8);
    for (let i = 0; i < 6; i++) if (i !== 2) w.box(1.35, 1.1, .1, '#fff', -4.5 + i * 1.8, 2.25, 2.33); k.box(1.2, 2.3, .14, '#dfe3e2', -.9, 1.15, 2.36); for (const s of [-1, 1]) w.box(.1, 1.1, 2.6, '#fff', s * 5.53, 2.25, 0);
    k.cyl(1.05, .75, 1.7, 12, '#f8f4ea', 3.4, 5.2, 0).cyl(.92, .92, .08, 12, '#4a2c1c', 3.4, 6.04, 0).add(new T.TorusGeometry(.5, .13, 6, 10), '#f8f4ea', 4.5, 5.2, 0).cyl(1.3, 1.1, .14, 12, '#f8f4ea', 3.4, 4.32, 0); for (const x of [-4, 4.4]) { k.box(1.7, .12, 1, '#b98d55', x, .8, 4.4).box(.2, .8, .2, '#8d6b40', x, .4, 4.4).box(1.7, .1, .4, '#8d6b40', x, .45, 5.2); }
    board(p, y, 'THE GALLEY', 5.4, 1.25, 4.75, 1.4, '#f8f0dd', '#b8300f'); place('diner', 'the Galley diner', p[0], p[1], p[2], 3.6, -.9); } }
  { const p = plot(52, 14, 9.4, 12); if (p) { const y = at(...p), pin = (x, z, h, s) => { k.cyl(.2 * s, .28 * s, 1.1 * s, 8, '#fbf6ea', x, h + .55 * s, z).cyl(.34 * s, .2 * s, .8 * s, 8, '#fbf6ea', x, h + 1.5 * s, z).cyl(.2 * s, .34 * s, .9 * s, 8, '#fbf6ea', x, h + 2.35 * s, z).cyl(.35 * s, .35 * s, .16 * s, 8, '#c23a33', x, h + 1.9 * s, z); }; // candlepin lanes: the giant pin says it all
    k.box(9, 4.6, 11.6, '#4d7f8c', 0, 2.3, 0).box(9.3, 3, 11.9, '#a59a8f', 0, -1.4, 0).roof(9.8, 3.2, 12.4, '#3f4a52', 0, 4.6, 0).box(2.2, 2.4, .14, '#e9b949', 0, 1.2, 5.84).box(.1, 2.4, .18, '#4d3a1a', 0, 1.2, 5.86).box(3.4, .2, 1.6, '#e9b949', 0, 2.8, 6.5); solid(9.2, 11.8); for (const s of [-1, 1]) { w.box(1.6, 1.4, .1, '#fff', s * 3.1, 1.8, 5.83); for (let i = 0; i < 3; i++) w.box(.1, 1, 1.6, '#fff', s * 4.53, 2.9, -3.6 + i * 3.6); }
    pin(-2.4, 5, 5.2, 1.25); pin(2.4, 5, 5.2, 1.25); pin(0, 3.5, 7.2, 1.7); k.ball(.75, '#22272b', 1.1, 7.6, 5.2, 1); board(p, y, 'CANDLEPINS', 6.4, 1.3, 3.75, 6.02, '#f8f0dd', '#b8300f'); place('lanes', 'the candlepin lanes', p[0], p[1], p[2], 7.4); } }
  { const p = plot(24, -6, 4.2, 4.2); if (p) { at(...p); k.box(3.8, 1.2, 3.8, '#c4aea2', 0, .1, 0).cyl(.3, .4, 2.4, 8, '#8c9298', 0, 1.6, 0); const m = k.m; k.m = m.clone().multiply(new T.Matrix4().makeScale(2.1, 2.1, 2.1).setPosition(0, 7.4, 0)); lobsterModel(k); k.m = m; solid(3.8, 3.8); place('lobster', 'Big Larry, the world’s third-largest lobster', p[0], p[1], p[2], 3.4); } }
  { // crate racing, off the end of your own wharf
    const x = 50, z = 40.5; at(x, z, 0, 2.65); k.box(3, 1.1, 1.2, '#1f7480', 0, .55, -2).box(3.3, .14, 1.5, '#f8f0dd', 0, 1.15, -2).box(.14, 3.6, .14, '#f8f0dd', -1.5, 1.8, -2.4).box(.14, 3.6, .14, '#f8f0dd', 1.5, 1.8, -2.4); for (let i = 0; i < 5; i++) k.box(.68, .1, 2, i % 2 ? '#f8f0dd' : '#e0481a', -1.36 + i * .68, 3.6, -2, 0, .2); solid(3.2, 1.6, 0, -2);
    const p = world(x, z, 0, 0, -1.3); sign('CRATE RACE', 3, .75, p[0], 5.7, p[1], 0, '#e0481a', '#f8f0dd'); for (let i = 0; i < 11; i++) k.box(.42, .5, .03, ['#e0481a', '#f2c230', '#35b6a4', '#f8f0dd'][i % 4], -7 + i * 1.3, 4.4 - Math.sin(i / 10 * 3.14) * .7, -2.6); place('crates', 'the lobster-crate race', x, z, 0, 1.2);
    const c = new Kit(); c.box(1.5, .7, 1, '#8a9a4c', 0, 0, 0); for (let i = -1; i <= 1; i++) c.box(1.54, .1, .16, '#6f7c3a', 0, .32, i * .34); crateLine = new T.InstancedMesh(c.geo(), MAT, 16); crateLine.castShadow = true; scene.add(crateLine);
  }
  place('opera', 'the Opera House', -84, -6, .32, 6.4); place('library', 'the library', 4.5, -23, -.1, 7.2);
  // streets, and white houses stepping up the hill beside them
  const road = new Kit();
  for (const R of HB.roads) for (let i = 0; i < R.length - 1; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * 1.35, nz = (bx - ax) / L * 1.35, n = Math.ceil(L / 1.5);
    for (let j = 0; j < n; j++) { const q = [[j / n, 1], [j / n, -1], [(j + 1.1) / n, -1], [(j + 1.1) / n, 1]].map(([t, s]) => { const x = ax + (bx - ax) * t + nx * s, z = az + (bz - az) * t + nz * s; return [wx_(x), Math.max(1.5, base(x, z)) + .34, wz_(z)]; }); road.quad(q[1], q[0], q[3], q[2], '#6f6d69'); }
    if (r() < .5) for (const s of [-1, 1]) { const x = (ax + bx) / 2 + nx / 1.35 * s * 7.4 + (r() - .5), z = (az + bz) / 2 + nz / 1.35 * s * 7.4, h = base(x, z); if (h < 2.2 || r() < .25 || lots.length > 150 || z > 28 && x > -20 && x < 70 || lots.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + 3.2) || HB.roads.some(R2 => R2.some(p => Math.hypot(p[0] - x, p[1] - z) < 5))) continue;
      const W = 4 + r() * 1.6, D = 5.4 + r() * 2.4; let f = Math.atan2(-nx * s, -nz * s); at(x, z, f + (r() < .4 ? Math.PI / 2 : 0)); gableEnd(k, w, W, D, r() < .5 ? 5 : 3.4, PAL[Math.floor(r() * PAL.length)], RF[Math.floor(r() * 4)], {}); if (r() < .5) k.box(.6, 2, .6, '#8d5a48', W * .16, 6.2, -D * .2); lot(x, z, 4.6); }
  }
  k.m = w.m = null;
  // cut-granite seawall along the downtown shore
  for (let x = -100; x < 36; x += 2) for (let z = -24; z < 40; z += 2) { const h = base(x, z); if (h < .2 || h > 1.9) continue; const gx = base(x + 2, z) - base(x - 2, z), gz = base(x, z + 2) - base(x, z - 2); if (Math.hypot(gx, gz) < .5 || r() < .35) continue; const f = Math.atan2(-gx, -gz); k.box(2.5, 1.5 + r() * .5, 1.1, ['#b9aca1', '#a99c92', '#c4aea2'][Math.floor(r() * 3)], wx_(x), .9, wz_(z), f); }
  { // the Fish Pier
    const P = HB.piers.find(p => /Fish/.test(p.n)).p, [a, b, c, d] = [P[0], P[2], P[3], P[5]].map(q => [wx_(q[0]), wz_(q[1])]), y = 2.7, wood = '#94846e', cx = -45, cz = 33.5, f = -.645;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.m = w.m = new T.Matrix4().makeRotationY(f).setPosition(wx_(cx), 0, wz_(cz));
    deck(wx_(cx), wz_(cz), f, L + 2, 11, y); solid(15, 5.2, -2, -1.6); k.box(L + 2, .5, 11, '#a39a8c', 0, y - .25, 0); for (let i = 0; i <= 9; i++) for (const s of [-5, 5]) k.cyl(.3, .36, 8, 6, '#5d4f40', -L / 2 + i * L / 9, -1.6, s);
    k.box(15, 4, 5, '#dfe0da', -2, y + 2, -1.6).roof(5.8, 1.6, 15.8, '#4f6f7f', -2, y + 4, -1.6, Math.PI / 2); for (let i = 0; i < 4; i++) k.box(2.2, 2.6, .12, '#5f7f8c', -7.4 + i * 3.6, y + 1.4, .96); for (const x of [8, 13]) k.box(.24, 5, .24, '#d9a52e', x, y + 2.5, 4.6).box(.2, .2, 3.4, '#d9a52e', x, y + 4.9, 5.8);
    for (let i = 0; i < 14; i++) k.box(1.2, .9, .9, ['#3b6fa0', '#8c9298', '#d06a2e'][i % 3], 7.5 + (i % 5) * 1.5, y + .5 + Math.floor(i / 5) * .95, -2.4); for (let i = 0; i < 2; i++) { const x = -11 - i * 0, z = 2.6 - i * 5; k.box(4.6, 1, 1.9, ['#a63d33', '#34566d'][i], x, y + .9, z).box(1.6, .9, 1.8, ['#a63d33', '#34566d'][i], x + .5, y + 1.8, z); } k.m = w.m = null;
  }
  for (const [x, z, L, f] of [[-6, 29, 17, .25], [97, 63, 14, .5]]) { k.m = new T.Matrix4().makeRotationY(f).setPosition(wx_(x), 0, wz_(z)); k.box(3, .4, L, '#9a8a74', 0, 2.3, 0); deck(wx_(x), wz_(z), f, 3, L, 2.5); for (let i = 0; i < 4; i++) for (const s of [-1.3, 1.3]) k.cyl(.22, .26, 7, 6, '#5d4f40', s, -1.2, -L / 2 + 1 + i * (L - 2) / 3); k.box(3.4, .5, 6, '#b7a78e', 3.6, .3, L / 2 - 3); k.m = null; } // public dock, ferry landing
  { // the Stonecutter, bronze on tiers of granite beside the landing
    let s = null; for (let q = 0; q < 26 && !s; q += 2) for (let a = 0; a < 6.3 && !s; a += .5) { const x = -36 + Math.cos(a) * q, z = 11 + Math.sin(a) * q; if (base(x, z) > 1.9 && !lots.some(l => Math.hypot(l[0] - x, l[1] - z) < l[2] + 1.6)) s = [x, z]; }
    if (s) { at(s[0], s[1], .5); const g = '#c4aea2', b = '#5b4a32'; k.box(4.4, 1.2, 4.4, g, 0, 0, 0).box(3.2, .8, 3.2, '#b9a398', 0, 1, 0).box(2.1, 1, 2.1, g, 0, 1.9, 0).box(.42, 1.3, .5, b, -.3, 3, 0).box(.42, 1.3, .5, b, .3, 3, 0).box(1.15, 1.4, .65, b, 0, 4.3, 0).ball(.36, b, 0, 5.35, 0, 1).box(.3, 1.2, .3, b, .72, 5.2, 0, 0, 0, -.35).box(.34, .34, .9, b, 1, 5.95, 0).box(.3, 1.1, .3, b, -.65, 4, .35, 0, -.7).box(.9, .8, .7, '#b9a398', -.5, 2.8, .9); k.m = w.m = null; lot(...s, 4); }
  }
  { // Crotch Island: stepped quarry walls, waste-rock piles, a derrick and the stone wharf
    const i = G.NAMED.find(q => q.n === 'Crotch Island'), y = Math.max(2, G.height(i.x, i.z)), c = ['#d6b3a3', '#c9a594', '#dcc0b1', '#bfa092'];
    k.box(24, 3, 20, '#cbb0a2', i.x, y - 1.3, i.z); for (let q = 0; q < 4; q++) { const H = 1.9 * (q + 1); k.box(22 - q * 2.5, H, 4, c[q], i.x - 1 - q * 1.2, y + H / 2, i.z - 1.5 - q * 2.6).box(3.4, H, 15 - q * 2, c[(q + 1) % 4], i.x - 4.5 - q * 2.6, y + H / 2, i.z + 2 - q * 1.5); }
    for (let q = 0; q < 70; q++) { const a = r() * 6.28, d = 5 * Math.sqrt(r()), s = .7 + r() * 1.5; k.box(s * 1.5, s, s, c[q % 4], i.x + 11 + Math.cos(a) * d, y - .4 + (5 - d) * .75 * r(), i.z + 6 + Math.sin(a) * d * .8, r() * 3, r(), r() * .6); } for (let q = 0; q < 12; q++) k.box(2.6, 1.3, 1.5, c[q % 4], i.x - 3 + (q % 4) * 3, y + .9 + Math.floor(q / 8) * 1.3, i.z + 5.5 + (Math.floor(q / 4) % 2) * 2.4, r() * .1);
    const bar = (a, b, t, col) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(t, t, d.length(), 5); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); k.add(g, col, ...A.add(B).multiplyScalar(.5).toArray()); };
    const m = [i.x + 4, y, i.z + 2], top = [m[0], y + 17, m[2]]; bar(m, top, .24, '#6d5a47'); bar([m[0], y + 1.4, m[2]], [m[0] + 11, y + 12.5, m[2] + 7], .19, '#6d5a47'); bar(top, [m[0] + 11, y + 12.5, m[2] + 7], .05, '#33383d'); bar([m[0] + 11, y + 12.5, m[2] + 7], [m[0] + 11, y + 5, m[2] + 7], .05, '#33383d'); k.box(2.4, 1.3, 1.5, c[0], m[0] + 11, y + 4.4, m[2] + 7); for (const [a, b] of [[-14, 6], [-8, -13], [9, -12], [14, 1]]) bar(top, [m[0] + a, y + .3, m[2] + b], .04, '#4a4f52');
    k.box(3.4, 2, 5, '#e0a52b', i.x + 1, y + 1.2, i.z + 10.5).box(1.8, 1.6, 1.8, '#e0a52b', i.x + 1, y + 2.8, i.z + 9.6);
  }
  const m = k.mesh(), rm = road.mesh(MAT, false); near.add(m, rm, w.mesh(GLASS, false));
  { const b = boatModel(2, '#2f6f8a', '#e0862e', true); b.g.position.set(wx_(103), .3, wz_(63)); b.g.rotation.y = .5; scene.add(b.g); } // the Isle au Haut mail boat
  { // lobster boats on their moorings
    const h = new Kit(), d = hull(h, 9.6, 3.4, 1.05, '#ffffff', '#ffffff'); h.box(2.1, 1.9, 2.5, '#ffffff', 0, d + .95, .9).box(2.7, .16, 3.6, '#ffffff', 0, d + 1.98, .7).box(1.7, .7, 2, '#ffffff', 0, d + .85, 3.1).box(2.14, .7, 1.7, '#2a3a44', 0, d + 1.4, 1).cyl(.05, .06, 2.8, 5, '#dddddd', 0, d + 3.3, .3).ball(.42, '#f05a28', .8, -.1, 6.6, 1);
    moored = new T.InstancedMesh(h.geo(), MAT, G.MOORED.length); moored.castShadow = moored.receiveShadow = true; const c = ['#ffffff', '#f4efe2', '#bcd3dc', '#ffffff', '#d9e3c8', '#f1c9b9', '#ffffff']; G.MOORED.forEach((b, i) => moored.setColorAt(i, C(c[i % 7]))); scene.add(moored); moored.frustumCulled = false;
  }
}
function swing(wind) { // boats ride to their moorings
  G.MOORED.forEach((b, i) => { const x = b.x, z = b.z, a = b.a + Math.sin(time * .11 + i) * .22; dummy.position.set(x, wave(x, z) * .8 - .05, z); dummy.rotation.set(Math.sin(time * 1.1 + i * 2) * .03, a, Math.sin(time * .9 + i) * .05); dummy.scale.setScalar(.9 + (i * 5 % 4) * .06); dummy.updateMatrix(); moored.setMatrixAt(i, dummy.matrix); }); moored.instanceMatrix.needsUpdate = true;
}

function makeTowns() {
  for (const p of Object.values(G.PORTS)) {
    const k = new Kit(), w = new Kit(), r = rng(G.hash(p.id)), [dx, dz] = p.dir, spots = []; const at = (al, si) => [p.sx + dx * al - dz * si, p.sz + dz * al + dx * si], ry = Math.atan2(dx, dz);
    for (let i = 0; i < 4000 && spots.length < p.houses; i++) {
      const row = Math.floor(r() * 7), al = -16 - row * 13 - r() * 3, si = (r() - .5) * 190; const [x, z] = at(al, si), h = G.height(x, z);
      if (h < 1.6 || h > 24 || Math.abs(si) < 5 || spots.some(q => Math.hypot(q[0] - x, q[1] - z) < 10.5)) continue;
      spots.push([x, z]); house(k, w, x, h, z, ry + (r() - .5) * .3, r, row === 0 && r() < .5);
    }
    if (p.houses) { // church
      const [x, z] = at(-62, 14), h = Math.max(2, G.height(x, z)); k.m = new T.Matrix4().makeRotationY(ry).setPosition(x, h, z);
      k.box(8, 9, 13, '#f7f3ea', 0, 3, 0).roof(8.8, 4.4, 13.6, '#4c5156', 0, 7.4, 0).box(3.4, 14, 3.4, '#f7f3ea', 0, 6.5, 7).box(4, .5, 4, '#e6e0d2', 0, 13.6, 7).add(new T.ConeGeometry(2.4, 9, 4), '#4c5156', 0, 18, 7, 0, Math.PI / 4); k.m = null;
    }
    pier(k, p, r); if (p.houses) { for (const s of [-24, 22, 38]) { const [x, z] = at(-3, s); k.m = new T.Matrix4().makeRotationY(ry).setPosition(x, 2.2, z); k.box(9, 5, 7, ['#9b9184', '#a63d33', '#8c8478'][(s + 24) % 3], 0, 2.5, 0).roof(9.6, 3, 7.8, '#5a5550', 0, 5, 0).box(2.6, 3, .2, '#3f342c', 0, 1.5, 3.6); k.m = null; } }
    scene.add(k.mesh(), w.mesh(GLASS, false));
  }
}
function pier(k, p, r) {
  const ry = Math.atan2(p.dir[0], p.dir[1]); k.m = new T.Matrix4().makeRotationY(ry).setPosition(p.sx, 0, p.sz);
  k.box(5, .5, 46, '#9a8a74', -8, 2.6, 8); for (let z = -12; z < 31; z += 1.6) k.box(5.1, .12, .12, '#7b6c58', -8, 2.9, z);
  for (let z = 0; z <= 30; z += 6) for (const x of [-10.2, -5.8]) k.cyl(.28, .34, 16, 6, '#5d4f40', x, -4.6, z);
  k.box(62, .5, 11, '#94846e', 4, 2.4, -7); for (let x = -26; x <= 34; x += 6) k.cyl(.3, .34, 9, 6, '#5d4f40', x, -1.8, -2.2);
  for (let i = 0; i < 9; i++) trapModel(k, -9.6 + (i % 2) * 1.2, 3.25 + Math.floor(i / 4) * .7, 16 + (i % 4) * 2.2, ['#e9b824', '#3f9a62', '#e9b824', '#d8602e'][i % 4]); k.box(.18, 6, .18, '#6d5f50', -5.6, 5.6, 29).box(3.4, .14, .14, '#6d5f50', -4.2, 8.4, 29);
  k.m = null;
}
// A Maine wire trap: four feet long, 21 inches wide and 15 high in life. Vinyl-coated mesh on a heavier frame,
// kitchen and parlor inside with knitted heads, a bait bag, an escape vent, runners, and a bridle on the end.
function trapModel(k, x, y, z, wire, fine) {
  const W = .43, H = .3, L = .98, w = wire || '#e9b824', net = '#2f8a5a', t = fine ? .013 : .02, n = fine ? 1 : 2, g = .098 * n;
  const bar = (ax, ay, az, bx, by, bz, th, c) => k.box(Math.abs(bx - ax) + th, Math.abs(by - ay) + th, Math.abs(bz - az) + th, c || w, x + (ax + bx) / 2, y + (ay + by) / 2, z + (az + bz) / 2);
  for (const a of [-W, W]) { for (const b of [-H, H]) bar(a, b, -L, a, b, L, .042); for (const c of [-L, -.1, L]) bar(a, -H, c, a, H, c, .036); }
  for (const c of [-L, -.1, L]) for (const b of [-H, H]) bar(-W, b, c, W, b, c, .036);
  const quad = (a, b, c, d) => k.quad(...[a, b, c, d].map(q => [q[0] + x, q[1] + y, q[2] + z]), w);
  for (let c = -L + g; c < L - .02; c += g) { for (const a of [-W, W]) quad([a, -H, c - t], [a, -H, c + t], [a, H, c + t], [a, H, c - t]); for (const b of [-H, H]) quad([-W, b, c - t], [-W, b, c + t], [W, b, c + t], [W, b, c - t]); }
  for (let b = -H + g; b < H - .02; b += g) { for (const a of [-W, W]) quad([a, b - t, -L], [a, b + t, -L], [a, b + t, L], [a, b - t, L]); for (const c of [-L, L]) quad([-W, b - t, c], [-W, b + t, c], [W, b + t, c], [W, b - t, c]); }
  for (let a = -W + g; a < W - .02; a += g) { for (const b of [-H, H]) quad([a - t, b, -L], [a + t, b, -L], [a + t, b, L], [a - t, b, L]); for (const c of [-L, L]) quad([a - t, -H, c], [a + t, -H, c], [a + t, H, c], [a - t, H, c]); }
  const head = (cx, cy, cz, dx, dz, r0) => { const m = 10; for (let i = 0; i < m; i++) { const a = i / m * 6.283, b = a + .16, o = (q, r, d) => dx ? [x + cx + dx * d, y + cy + Math.sin(q) * r, z + cz + Math.cos(q) * r] : [x + cx + Math.cos(q) * r, y + cy + Math.sin(q) * r, z + cz + dz * d]; const q0 = .62, tw = .5; k.quad(o(a, r0, 0), o(b, r0, 0), o(b + tw, .11, q0 * (dx ? .5 : 1)), o(a + tw, .11, q0 * (dx ? .5 : 1)), net).quad(o(a, r0, 0), o(b, r0, 0), o(b - tw, .11, q0 * (dx ? .5 : 1)), o(a - tw, .11, q0 * (dx ? .5 : 1)), net); } };
  head(-W, 0, -.55, 1, 0, .27); head(W, 0, -.55, -1, 0, .27); head(0, 0, -.1, 0, 1, .28); // two side heads into the kitchen, one through to the parlor
  k.ball(.1, '#d8552c', x, y - .02, z - .55, 0).box(.02, .2, .02, '#d8552c', x, y + .16, z - .55); // bait bag
  for (const a of [-W + .06, W - .06]) k.box(.09, .07, L * 2, '#6b4e36', x + a, y - H - .045, z); // runners
  k.box(.05, .13, .34, '#f4f0e4', x + W, y - H + .12, z + .6).box(.055, .07, .24, '#33474a', x + W, y - H + .12, z + .6); // escape vent
  k.box(.3, .09, .16, '#a5523a', x, y - H + .06, z + .8); // ballast brick
  for (const a of [-1, 1]) k.box(.035, .035, .52, '#3f7fc4', x + a * .2, y + .06, z - L - .2, a * -.75); // bridle
}

// ---------- Your wharf grows as you build ----------
function setWharf(S) {
  const key = JSON.stringify(S.build) + S.crew.length; if (wharf && wharf.key === key) return; if (wharf) scene.remove(wharf.g);
  const p = G.PORTS.stonington, k = new Kit(), w = new Kit(), g = new T.Group(), B = S.build; g.position.set(p.sx, 2.65, p.sz);
  shore.wharf.length = 0; const shed = (x, z, W, H, D, wall, roof, trim) => { shore.wharf.push({ x: p.sx + x, z: p.sz + z, s: 0, c: 1, w: W / 2, d: D / 2, r: Math.hypot(W, D) / 2 + 1, y: 8 }); k.box(W, H, D, wall, x, H / 2, z).roof(W + .8, W * .36, D + .8, roof, x, H, z).box(1.7, 2.3, .14, trim || '#4b3a30', x, 1.15, z + D / 2 + .04); w.box(.9, .9, .1, '#fff', x + W * .33, H * .58, z + D / 2 + .05); w.box(.9, .9, .1, '#fff', x - W * .33, H * .58, z + D / 2 + .05); };
  shed(-17, -8.5, 6.5, 3.6, 6, '#a2978a', '#5b5249'); // the old family shed
  for (let i = 0; i < 6; i++) k.ball(.34, ['#f05a28', '#f7f0df'][i % 2], -19.6 + i * 1.02, 2.5, -5.35, 1);
  if (B.tanks) { const n = [0, 2, 4, 7][B.tanks]; for (let i = 0; i < n; i++) { const x = -30 + (i % 4) * 3.4 - (i > 3 ? -1.7 : 0), z = -5 - (i > 3 ? 3.6 : 0); k.cyl(1.55, 1.55, 1.9, 12, '#5f8fa0', x, .95, z).cyl(1.3, 1.3, .1, 12, '#8fd0d6', x, 1.92, z); } if (B.tanks > 1) shed(-29, -13.5, 9 + B.tanks, 4, 6, '#dfe5e2', '#3f6f7f'); }
  if (B.bait) { shed(-8.5 + 13, -9.5, 5.4, 3.2, 5, '#6f8069', '#47503f'); for (let i = 0; i < 3 + B.bait * 2; i++) k.cyl(.55, .5, 1.3, 8, ['#3b6fa0', '#d06a2e'][i % 2], 2.6 + (i % 4) * 1.25, .65, -5.6 + (i > 3 ? 1.3 : 0)); }
  if (B.station) { shed(13.5, -9, 8 + B.station, 4.4 + B.station * .6, 6.6, '#a63d33', '#4a4441', '#f2ede2'); k.box(7, 1.2, .2, '#f2ede2', 13.5, 4.1, -5.5).box(.25, 5, .25, '#5d4f40', 9.5, 2.5, -2.2).box(3, .2, .2, '#5d4f40', 8.2, 4.9, -2.2); }
  if (B.shack) { const n = B.shack; shed(27, -9, 8 + n * 1.5, 4.2, 6, '#f4efe2', '#c2452f', '#c2452f'); for (let i = 0; i < 9; i++) k.box(1, .1, 2, i % 2 ? '#f7f3ea' : '#d8452f', 23 + i, 3.3, -5, 0, .4); for (let i = 0; i < n * 3; i++) { const x = 22.5 + (i % 5) * 2.7, z = -3.2 + Math.floor(i / 5) * 2.6; k.box(1.7, .12, .9, '#b98d55', x, .85, z).box(.2, .8, .2, '#8d6b40', x, .4, z).cyl(.05, .05, 2.4, 4, '#ddd', x, 1.6, z).add(new T.ConeGeometry(1.25, .6, 8), ['#e0b03f', '#d8452f', '#f4efe2'][i % 3], x, 2.8, z); }
    const s = new T.Matrix4().makeScale(1.5, 1.5, 1.5).setPosition(27, 7.4, -7); k.m = s; lobsterModel(k); k.m = null; }
  if (B.truck) { shed(41, -15, 11, 5, 7.5, '#8fa3a8', '#4b5560'); for (let i = 0; i < B.truck; i++) { const x = 38 + i * 5; k.box(2.6, 2.7, 5.2, '#f7f3ea', x, 2.1, -7).box(2.5, 1.9, 1.9, '#d8452f', x, 1.6, -3.3).box(2.62, .5, 5.22, '#2f7f8a', x, 1.7, -7); for (const a of [-1.2, 1.2]) for (const b of [-8.5, -3.4]) k.cyl(.52, .52, .4, 10, '#26262a', x + a, .5, b, 0, Math.PI / 2); } }
  if (B.hatchery) { shed(-42, -13, 10, 4.6, 8, '#e4ece9', '#3a8f86'); for (let i = 0; i < 5; i++) k.cyl(.8, .8, 1.3, 10, '#7fd0c4', -46 + i * 2, .65, -7); }
  g.add(k.mesh(), w.mesh(GLASS, false)); scene.add(g); wharf = { g, key };
}
function lobsterModel(k) { // for the sign on the shack
  const c = '#d8351f'; k.ball(.6, c, 0, 0, 0, 1).ball(.5, c, 0, -.5, 0, 1); for (let i = 0; i < 4; i++) k.box(.8 - i * .12, .3, .5, c, 0, -.95 - i * .32, 0); for (const s of [-1, 1]) k.box(.4, .5, .2, c, s * .28, -2.3, 0, 0, 0, s * .5).box(.18, .9, .18, c, s * .8, .5, 0, 0, 0, -s * .8).ball(.42, c, s * 1.25, 1.15, 0, 0).box(.2, .7, .24, c, s * 1.1, 1.65, 0, 0, 0, s * .3).box(.26, .75, .24, c, s * 1.45, 1.65, 0, 0, 0, -s * .2);
}

// ---------- Boats ----------
function hull(k, L, Bm, top, stripe, white) {
  const N = 12, st = []; for (let i = 0; i <= N; i++) { const t = i / N, b = Bm / 2 * (t < .55 ? lerp(.86, 1, t / .55) : Math.pow(1 - ((t - .55) / .45) ** 2.1, .8)); st.push({ z: -L / 2 + t * L + (t > .9 ? (t - .9) * L * .35 : 0), b: Math.max(b, .03), y: top * (1 + .62 * t ** 2.6), k: -top * (.62 - .2 * t) * (t > .92 ? .35 : 1) }); }
  for (let i = 0; i < N; i++) { const a = st[i], b = st[i + 1]; for (const s of [-1, 1]) {
    const P = (q, u) => u === 0 ? [0, q.k, q.z] : u === 1 ? [s * q.b * .8, -.02, q.z] : u === 2 ? [s * q.b * .95, q.y * .68, q.z] : [s * q.b, q.y, q.z];
    k.quad(P(a, 0), P(b, 0), P(b, 1), P(a, 1), '#8e2f27'); k.quad(P(a, 1), P(b, 1), P(b, 2), P(a, 2), white); k.quad(P(a, 2), P(b, 2), P(b, 3), P(a, 3), stripe);
    const g = q => [s * q.b * .84, q.y + .02, q.z]; k.quad(P(a, 3), P(b, 3), g(b), g(a), '#efe7d6'); } }
  const a = st[0]; k.quad([-a.b, a.y, a.z], [a.b, a.y, a.z], [a.b * .8, 0, a.z], [-a.b * .8, 0, a.z], stripe).tri([[-a.b * .8, 0, a.z], [a.b * .8, 0, a.z], [0, a.k, a.z]], '#8e2f27');
  const dk = top * .42; for (let i = 0; i < N; i++) { const p = st[i], q = st[i + 1], u = i / N > .62 ? q.y * .9 : dk; k.quad([-p.b * .84, i / N > .62 ? p.y * .9 : dk, p.z], [p.b * .84, i / N > .62 ? p.y * .9 : dk, p.z], [q.b * .84, u, q.z], [-q.b * .84, u, q.z], i / N > .62 ? white : '#a9a497'); for (const s of [-1, 1]) if (i / N <= .62) k.quad([s * p.b * .84, dk, p.z], [s * q.b * .84, dk, q.z], [s * q.b * .84, q.y, q.z], [s * p.b * .84, p.y, p.z], '#d9d2c2'); }
  return dk;
}
function skipper(k, x, y, z, coat) { k.box(.5, .75, .34, '#3a4a55', x, y + .38, z).box(.62, .8, .4, coat, x, y + 1.1, z).box(.18, .7, .22, coat, x - .4, y + 1.1, z + .12, 0, -.5).box(.18, .7, .22, coat, x + .4, y + 1.1, z + .12, 0, -.5).ball(.24, '#e0ad88', x, y + 1.76, z, 1).cyl(.26, .3, .16, 8, coat, x, y + 1.94, z).box(.5, .05, .3, coat, x, y + 1.88, z + .14); }
function captain(coat, hat) { // jointed, so they can steer, haul and cheer
  const g = new T.Group(), legs = new Kit(), b = new Kit(), arm = new Kit(), part = (k, x, y, z, to) => { const m = k.mesh(); m.position.set(x, y, z); (to || g).add(m); return m; };
  legs.box(.24, .8, .3, coat, -.16, .4, 0).box(.24, .8, .3, coat, .16, .4, 0).box(.28, .22, .44, '#26313a', -.16, .1, .05).box(.28, .22, .44, '#26313a', .16, .1, .05);
  b.box(.64, .82, .4, coat, 0, .4, 0).box(.5, .3, .05, '#e09a18', 0, .3, .21).box(.09, .6, .06, '#c8801a', -.2, .5, .21).box(.09, .6, .06, '#c8801a', .2, .5, .21).ball(.25, '#e0a883', 0, 1.06, .02, 2).ball(.17, '#c9c1b4', 0, .92, .11, 1).ball(.045, '#d08e6c', 0, 1.05, .27, 0).ball(.03, '#1c2329', -.09, 1.1, .235, 0).ball(.03, '#1c2329', .09, 1.1, .235, 0); hatModel(b, hat, coat, 1.25);
  arm.box(.2, .5, .22, coat, 0, -.22, 0).box(.17, .42, .18, coat, 0, -.55, .07, 0, -.35).ball(.12, '#e0692a', 0, -.78, .16, 0);
  part(legs, 0, 0, 0); const body = part(b, 0, .8, 0); return { g, body, arms: [part(arm, -.4, .7, 0, body), part(arm, .4, .7, 0, body)], cheer: 0 };
}
function boatModel(kind, stripe, coat, mine) {
  const k = new Kit(), w = new Kit(), g = new T.Group(); let L, info; const wh = '#f6f1e6';
  if (kind === 0) { L = 6.4; const d = hull(k, L, 2.5, .8, stripe, wh); for (const z of [-.9, 1.1]) k.box(1.9, .12, .5, '#b08c5c', 0, d + .38, z); k.box(.5, .95, .6, '#2f353b', 0, .95, -3.4).box(.18, 1.2, .2, '#2f353b', 0, 0, -3.5).cyl(.05, .05, 1, 5, '#555', 0, 1.1, -2.85, 1.3); if (!mine) skipper(k, 0, d, -1.9, coat); k.cyl(.3, .26, .5, 8, '#3b6fa0', .7, d + .25, .1).cyl(.32, .32, .08, 10, '#d9c48a', -.55, d + .08, 1.9); info = { L, deck: d, stern: -.1, top: 3, side: 1.25, rail: .84, helm: [0, d, -1.9], work: [-.5, d, -1.35], block: [-1.15, 2, -.25] }; k.box(.1, 1.3, .1, '#8c9298', -1.02, 1.35, -.42); }
  else {
    const s = kind === 1 ? 1 : 1.24; L = 10.6 * s; const d = hull(k, L, 3.7 * s, 1.12 * s, stripe, wh), z = 1.05 * s, hw = 2.25 * s, hl = 2.7 * s, hh = 2.15 * s;
    k.box(.14, hh, hl, wh, -hw / 2, d + hh / 2, z).box(hw, hh * .42, .14, wh, 0, d + hh * .21 + .45, z + hl / 2).box(.14, hh * .5, hl, wh, hw / 2, d + hh * .25, z).box(.14, hh, .2, wh, hw / 2, d + hh / 2, z - hl / 2).box(.14, hh, .2, wh, hw / 2, d + hh / 2, z + hl / 2);
    k.box(hw + .6, .16, hl + 1.1, stripe, 0, d + hh + .05, z - .15).box(hw * .8, .75 * s, 2.1 * s, wh, 0, d + .95 * s, z + hl / 2 + .95 * s).box(hw * .8 + .1, .1, 2.2 * s, stripe, 0, d + 1.36 * s, z + hl / 2 + .95 * s);
    w.box(hw * .92, hh * .36, .08, '#fff', 0, d + hh * .76, z + hl / 2 + .02).box(.06, hh * .34, hl * .7, '#fff', -hw / 2 - .06, d + hh * .7, z);
    k.cyl(.05, .07, 3.2 * s, 5, '#ddd6c6', 0, d + hh + 1.6 * s, z - .7).cyl(.025, .025, 3 * s, 4, '#eee', -.7, d + hh + 1.5 * s, z).cyl(.42 * s, .42 * s, .16, 10, wh, 0, d + hh + .5, z + .4).cyl(.09, .09, 1.5 * s, 6, '#4a4a4a', .5, d + hh + .5, z - .9);
    k.cyl(.34, .34, .2, 10, '#8c9298', hw / 2 + .35, d + 1.5, z - .5, 0, Math.PI / 2).box(.12, 1.3, .12, '#8c9298', hw / 2 + .2, d + .9, z - .5); if (!mine) skipper(k, .35, d, z - hl / 2 + .55, coat); { const e = z - hl / 2 - 1.1, c = ['#f05a28', '#f3ead2']; k.box(.12, 1.9 * s, .12, '#8c9298', -hw / 2 - .1, d + 1, e + .5).box(.9, .12, .12, '#8c9298', -hw / 2 - .5, d + 1.95 * s, e + .5).cyl(.4, .36, 1, 10, '#3b6fa0', hw / 2 - .1, d + .5, e).cyl(.36, .36, .06, 10, '#8a5a3c', hw / 2 - .1, d + 1.02, e).cyl(.42, .42, .14, 12, '#d9c48a', .1, d + .1, -L / 2 + 1.1); for (let i = 0; i < 5; i++) k.cyl(.17, .13, .42, 7, c[i % 2], -hw / 2 + .3 + i * hw * .2, d + hh + .36, z - hl * .25); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) k.cyl(.17, .17, .6, 7, '#f3ead2', q * 1.86 * s, .55 * s, -2.6 * s + i * 1.7 * s); for (const q of [-1, 1]) w.cyl(.16, .16, .06, 8, '#fff', q * hw * .4, d + .98 * s, z + hl / 2 + 1.4 * s, 0, Math.PI / 2); } if (kind === 2) k.box(2, .5, 1, '#b08c5c', 0, d + .25, z - hl / 2 - 3.4);
    info = { L, deck: d, stern: -L / 2 + 1.3, top: d + hh + 3.2 * s, lamp: d + hh + 3.2 * s, side: 1.95 * s, rail: 1.16 * s, helm: [.35, d, z - hl / 2 + .55], work: [-hw / 2 - .05, d, z - hl / 2 - 2.1], block: [-hw / 2 - .85, d + 1.85 * s, z - hl / 2 - .6] };
  }
  const body = k.mesh(); g.add(body); if (w.p.length) g.add(w.mesh(GLASS, false));
  const side = new T.Mesh(new T.SphereGeometry(.12, 6, 5), GLOW); side.position.set(0, info.top || 3, kind ? .35 : -3.2); if (kind) g.add(side); const man = mine && captain(coat, mine); if (man) g.add(man.g); scene.add(g); return { g, info, kind, man };
}
let crateMat;
function setBoat(S) {
  const st = S.style || {}, look = [st.paint, st.coat, st.hat, st.buoy].join(); if (!boat || boat.kind !== S.hull || boat.look !== look) { if (boat) scene.remove(boat.g); boat = boatModel(S.hull, st.paint || '#f05a28', st.coat || '#f3b521', st.hat || true); boat.look = look; if (buoyYou) buoyYou.geometry = buoyGeo(st.buoy && st.buoy !== '#f05a28' ? st.buoy : '#ff5a1f', '#fff3d8'); boat.y = 0; const k = new Kit(); trapModel(k, 0, .37, 0); deckTraps = new T.InstancedMesh(k.geo(), MAT, 14); deckTraps.castShadow = true; const c = new Kit(); c.box(.8, .5, .55, '#3f8f9a', 0, .25, 0).box(.7, .1, .45, '#c8402a', 0, .5, 0); crates = new T.InstancedMesh(c.geo(), MAT, 8); boat.g.add(deckTraps, crates); boat.key = ''; }
  const f = Math.ceil(G.lbs(S.hold) / G.HULLS[S.hull].hold * 8), key = S.aboard + '|' + f; if (key === boat.key) return; boat.key = key;
  deckTraps.count = Math.min(S.hull ? 14 : 5, S.aboard); const I = boat.info;
  for (let i = 0; i < deckTraps.count; i++) { if (S.hull) { const a = i % 4; dummy.position.set((a % 2 - .5) * 1.06, I.deck + Math.floor(i / 4) * .72, I.stern + 1 + (a >> 1) * 2.12); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); } else { dummy.position.set(i > 2 ? .38 : -.38 + 0, I.deck + (i % 3) * .6, .6); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(.8); } dummy.updateMatrix(); deckTraps.setMatrixAt(i, dummy.matrix); }
  crates.count = f; for (let i = 0; i < f; i++) { dummy.position.set(-(S.hull ? 1 : .55), I.deck + Math.floor(i / 4) * .55, (S.hull ? -.7 : -.6) - (i % 4) * .62 * (S.hull ? 1 : .8)); dummy.rotation.set(0, Math.PI / 2 * 0, 0); dummy.scale.setScalar(S.hull ? 1 : .75); dummy.updateMatrix(); crates.setMatrixAt(i, dummy.matrix); }
  deckTraps.instanceMatrix.needsUpdate = crates.instanceMatrix.needsUpdate = true; deckTraps.computeBoundingSphere(); crates.computeBoundingSphere();
}
function float(o, x, z, a, spd, dt) {
  const L = o.info.L * .4, B = 1.4, sx = Math.sin(a), cz = Math.cos(a), f = wave(x + sx * L, z + cz * L), b = wave(x - sx * L, z - cz * L), l = wave(x + cz * B, z - sx * B), r = wave(x - cz * B, z + sx * B), y = (f + b + l + r) / 4;
  const k = 1 - Math.exp(-dt * 7); o.y = lerp(o.y === undefined ? y : o.y, y, k); o.pitch = lerp(o.pitch || 0, Math.atan2(b - f, 2 * L) - Math.min(.13, spd * .0042), k); o.roll = lerp(o.roll || 0, Math.atan2(l - r, 2 * B) * .75 - (o.turn || 0) * spd * .0042, k);
  o.g.position.set(x, o.y + .08 + Math.min(.25, spd * .008), z); o.g.rotation.set(o.pitch, a, o.roll, 'YXZ');
}

// ---------- Other people on the bay ----------
function traffic(S, dt) {
  const list = []; const day = S.hour > 5.2 && S.hour < 19; for (const c of S.crew) list.push(['c' + c.id, 1, { joe: '#2f7f8a', ben: '#6f9a3f', sarah: '#c23f5e', jim: '#4a5a78', lucy: '#e0b03f' }[c.id], c.ground, c.id === 'jim' || !storm]);
  if (!S.rick.out) for (let i = 0; i < 2; i++) list.push(['r' + i, i ? 1 : 2, '#6a3a92', rickGround(S, i), !storm]); list.push(['s0', 1, '#3f6f4f', 'hurricane', !storm], ['s1', 1, '#b0573a', 'matinicus', !storm]);
  for (const id in boats) if (!list.some(l => l[0] === id)) { scene.remove(boats[id].g); delete boats[id]; }
  for (const [id, kind, col, gid, out] of list) {
    let b = boats[id]; if (!b) { b = boats[id] = boatModel(kind, col, id[0] === 'r' ? '#3b2a4a' : '#e0862e'); const h = home(id); b.x = h.x; b.z = h.z; b.a = 0; b.v = 0; b.wait = Math.random() * 6; b.path = []; }
    if (b.wait > 0) { b.wait -= dt; b.v = lerp(b.v, 0, dt); } else if (!b.path.length) {
      const g = G.GROUNDS.find(q => q.id === gid); let t = home(id); if (day && out) for (let i = 0; i < 30; i++) { const a = Math.random() * 6.28, d = Math.random() * g.r * .8, x = g.x + Math.cos(a) * d, z = g.z + Math.sin(a) * d; if (G.depth(x, z) > 5) { t = { x, z }; break; } }
      if (Math.hypot(t.x - b.x, t.z - b.z) > 14) b.path = (G.path(b.x, b.z, t.x, t.z) || []).slice(1); b.wait = 2 + Math.random() * 7;
      if (b.path.length) b.wait = 0;
    }
    if (b.path.length && b.wait <= 0) { const t = b.path[0], want = Math.atan2(t.x - b.x, t.z - b.z); let da = ((want - b.a + 9.42478) % 6.28319) - 3.14159; b.turn = clamp(da * 1.6, -1, 1); b.a += b.turn * dt * 1.1; b.v = lerp(b.v, Math.abs(da) > 1 ? 7 : 17, dt * .8); if (Math.hypot(t.x - b.x, t.z - b.z) < 9) { b.path.shift(); if (!b.path.length) b.wait = 5 + Math.random() * 8; } } else b.turn = 0;
    if (boat && S.boat) { const d = Math.hypot(b.x - S.boat.x, b.z - S.boat.z); if (d < 13) { b.x += (b.x - S.boat.x) / (d + .1) * dt * 8; b.z += (b.z - S.boat.z) / (d + .1) * dt * 8; } }
    b.x += Math.sin(b.a) * b.v * dt; b.z += Math.cos(b.a) * b.v * dt; float(b, b.x, b.z, b.a, b.v, dt); if (b.v > 5 && Math.random() < dt * 14) puff(b.x - Math.sin(b.a) * b.info.L * .45, b.y + .2, b.z - Math.cos(b.a) * b.info.L * .45, 1, .5, 1);
  }
}
const home = id => { const p = id[0] === 'c' ? G.PORTS.stonington : id === 's1' ? G.PORTS.matinicus : id === 's0' ? G.PORTS.rockland : { dock: { x: 300, z: -60 } }, k = id.charCodeAt(1) % 5; return { x: p.dock.x + 26 + k * 9, z: p.dock.z + 6 + k * 3 }; };
const rickGround = (S, i) => { const m = {}; for (const t of S.rick.traps) { const g = G.groundAt(t.x, t.z); if (g) m[g.id] = (m[g.id] || 0) + 1; } const l = Object.entries(m).sort((a, b) => b[1] - a[1]); return (l[i] || l[0] || ['jericho'])[0]; };
let storm = false;

function makeLights() {
  const spots = [[-540, 65], [165, 262], [-62, 515], [215, 35], [520, -128], [-265, 205], [G.NAMED.find(i => i.n === 'Mark Island').x, G.NAMED.find(i => i.n === 'Mark Island').z, 1], [395, 112], [-505, -165]];
  for (const [ax, az, sq] of spots) {
    let best = null; for (let r = 0; r < 60 && !best; r += 4) for (let a = 0; a < 6.3; a += .5) { const x = ax + Math.cos(a) * r, z = az + Math.sin(a) * r, h = G.height(x, z); if (h > (sq ? 1.4 : 2.4) && h < 18) { best = [x, h, z]; break; } } if (!best) continue;
    const k = new Kit(), g = new T.Group(); if (sq) k.box(3, 11, 3, '#f7f3ea', 0, 4.4, 0).box(3.6, .3, 3.6, '#22272b', 0, 9.8, 0).cyl(1.2, 1.2, .3, 8, '#22272b', 0, 11.6, 0).add(new T.ConeGeometry(1.4, 1.2, 8), '#22272b', 0, 12.3, 0).box(4, 3, 3, '#f7f3ea', 3.4, 1.2, 0).box(5.4, 5, 4.6, '#f7f3ea', 7.8, 2, 0).roof(5.4, 2.6, 6, '#3b4045', 7.8, 4.5, 0, Math.PI / 2); // Deer Island Thorofare Light: square, brick, white
    else k.cyl(1.5, 2.2, 10, 10, '#f7f3ea', 0, 4.4, 0).cyl(2.1, 2.1, .4, 10, '#33383d', 0, 9.6, 0).cyl(1.1, 1.1, .3, 10, '#33383d', 0, 11.6, 0).add(new T.ConeGeometry(1.5, 1.5, 10), '#a63d33', 0, 12.4, 0).box(5, 3.4, 4, '#f7f3ea', 4.4, 1.2, 0).roof(5.6, 2, 4.6, '#a63d33', 4.4, 2.9, 0);
    const l = new T.Mesh(new T.CylinderGeometry(.75, .75, 1.6, 8), GLOW); l.position.y = 10.6; const cone = new T.ConeGeometry(9, 130, 16, 1, true); cone.translate(0, -65, 0); cone.rotateX(-Math.PI / 2);
    const bm = new T.Mesh(cone, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { o: { value: 0 } }, vertexShader: 'varying float d;void main(){d=length(position)/130.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float d;uniform float o;void main(){gl_FragColor=vec4(1.,.88,.62,o*pow(1.-d,1.8));}' })); bm.position.y = 10.6; bm.renderOrder = 3;
    g.add(k.mesh(), l, bm); g.position.set(...best); scene.add(g); beams.push(bm);
  }
}
function makeCritters() {
  gulls = []; const mk = () => { const g = new T.Group(), b = new Kit(); b.add(new T.ConeGeometry(.2, 1.1, 5), '#f7f7f2', 0, 0, .2, Math.PI / 2).ball(.17, '#fff', 0, .05, .62, 0).box(.05, .05, .2, '#e8a02f', 0, .03, .82); g.add(b.mesh(MAT, false)); const w = []; for (const s of [-1, 1]) { const k = new Kit(); k.quad([0, 0, .25], [s * .9, .08, .15], [s * .9, .08, -.2], [0, 0, -.22], '#e9ecec').tri([[s * .9, .08, .15], [s * 1.7, 0, -.35], [s * .9, .08, -.2]], '#59626a'); const m = k.mesh(MAT, false); g.add(m); w.push(m); } scene.add(g); return { g, w, r: 9 + Math.random() * 22, h: 7 + Math.random() * 12, p: Math.random() * 6.3, s: .25 + Math.random() * .3 }; };
  for (let i = 0; i < 16; i++) gulls.push(mk());
  for (let i = 0; i < 3; i++) { const k = new Kit(); k.add(new T.SphereGeometry(1, 8, 6).scale(.42, .5, 1.5), '#39434d', 0, 0, 0).tri([[0, .4, .3], [0, 1.05, -.35], [0, .35, -.4]], '#2c343c').tri([[-.6, 0, -1.9], [.6, 0, -1.9], [0, 0, -1.2]], '#2c343c'); const m = k.mesh(); m.visible = false; scene.add(m); porpoises.push(m); }
}
let pod = { t: 12, x: 0, z: 0, a: 0 };
function critters(dt, cx, cz, hauling) {
  gulls.forEach((g, i) => { const near = i < 9, x = near ? cx : 60, z = near ? cz : -112, r = near && hauling ? g.r * .5 : g.r; g.p += dt * g.s; const px = x + Math.cos(g.p) * r, pz = z + Math.sin(g.p) * r; const k = 1 - Math.exp(-dt * .9), P = g.g.position; if (Math.hypot(P.x - x, P.z - z) > 200) P.set(px, g.h, pz); P.x = lerp(P.x, px, k); P.z = lerp(P.z, pz, k); P.y = Math.max(G.height(P.x, P.z) + 5, (near && hauling ? g.h * .6 : g.h) + Math.sin(time * .6 + i) * 1.6); g.g.rotation.y = -g.p; g.g.rotation.z = -.25; const f = Math.sin(time * 7 + i * 2) * (Math.sin(time * .5 + i) > -.1 ? .5 : .08); g.w[0].rotation.z = -f; g.w[1].rotation.z = f; });
  pod.t -= dt; if (pod.t < -14) { pod.t = 22 + Math.random() * 40; porpoises.forEach(p => p.visible = false); } if (pod.t < 0 && !pod.on) { const a = Math.random() * 6.28; pod.x = cx + Math.cos(a) * 45; pod.z = cz + Math.sin(a) * 45; pod.a = a + 2; pod.on = G.depth(pod.x, pod.z) > 9; if (!pod.on) pod.t = 4; } if (pod.t > 0) pod.on = false;
  if (pod.on) { pod.x += Math.sin(pod.a) * 9 * dt; pod.z += Math.cos(pod.a) * 9 * dt; porpoises.forEach((p, i) => { const f = time * 2.1 - i * 1.1, x = pod.x + i * 2.6, z = pod.z - i * 2.2, y = Math.sin(f) * 1.35 - .75; p.visible = true; p.position.set(x, wave(x, z) + y, z); p.rotation.set(-Math.cos(f) * .75, pod.a, 0, 'YXZ'); if (Math.abs(y) < .12) puff(x, .2, z, 2, .5, 1.2); }); }
}

// ---------- Buoys, wakes, spray, rain ----------
function buoyGeo(a, b) { const k = new Kit(); k.cyl(.42, .3, .9, 8, a, 0, .1, 0).cyl(.3, .42, .28, 8, b, 0, .68, 0).cyl(.3, .12, .35, 8, b, 0, -.5, 0).cyl(.06, .06, 1.5, 5, '#f0e6cf', 0, 1.2, 0).cyl(.08, .08, .2, 5, b, 0, 1.9, 0); return k.geo(); }
function makeFx() {
  buoyYou = new T.InstancedMesh(buoyGeo('#ff5a1f', '#fff3d8'), MAT, 100); buoyRick = new T.InstancedMesh(buoyGeo('#7a3fb0', '#c8f04a'), MAT, 80); for (const m of [buoyYou, buoyRick]) { m.frustumCulled = false; scene.add(m); }
  ring = new T.Mesh(new T.RingGeometry(1.5, 1.85, 32), new T.MeshBasicMaterial({ color: '#fff3d8', transparent: true, depthTest: false, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 4; ring.visible = false; scene.add(ring);
  const tk = new Kit(); trapModel(tk, 0, 0, 0, null, true); trapMesh = tk.mesh(); trapMesh.visible = false; trapMesh.scale.setScalar(1.2); scene.add(trapMesh);
  const n = 46, g = new T.BufferGeometry(); wake = { n, pts: [], g, m: null, acc: 0 }; g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 9), 3)); g.setAttribute('uvw', new T.BufferAttribute(new Float32Array(n * 9), 3)); const idx = []; for (let i = 0; i < n - 1; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); } g.setIndex(idx);
  wake.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: U, vertexShader: 'attribute vec3 uvw;varying vec3 q;varying vec2 w;varying float L;void main(){q=uvw;w=position.xz;vec4 p=viewMatrix*vec4(position,1.);L=length(p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: `varying vec3 q;varying vec2 w;varying float L;uniform float uT,uLight,uFog;uniform vec3 uHor,uSunC;${NOISE_GLSL}
    void main(){float s=abs(q.x),n=fb(w*.9)*.65+ns(w*3.)*.35;float e=smoothstep(.62,.88,s)*(1.-smoothstep(.9,1.,s)),c=(1.-smoothstep(.05,.42,s))*(1.-q.y);float a=(e*(1.-q.y*.8)+c*1.15)*q.z*smoothstep(.2+q.y*.45,.62+q.y*.3,n+c*.3);a*=exp(-uFog*uFog*L*L);gl_FragColor=vec4((uHor*.5+uSunC*.3+.2)*(.25+.75*uLight),clamp(a,0.,.92));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` })); wake.m.frustumCulled = false; wake.m.renderOrder = 2; scene.add(wake.m);
  const N = 420; spray = { i: 0, N, v: new Float32Array(N * 3), life: new Float32Array(N), g: new T.BufferGeometry() }; spray.g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3).fill(-999), 3)); spray.g.setAttribute('s', new T.BufferAttribute(new Float32Array(N), 1));
  const pm = new T.Points(spray.g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: 'attribute float s;varying float a;void main(){a=min(s,1.);vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(110.,(150.+330.*(1.-min(s,1.)))/-p.z)*step(.001,s);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float a;uniform float uLight;uniform vec3 uHor,uSunC;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4((uHor*.4+uSunC*.3+.3)*(.25+.75*uLight),smoothstep(.5,.05,d)*a*.6);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); pm.frustumCulled = false; pm.renderOrder = 3; scene.add(pm);
  const rg = new T.BufferGeometry(), rp = []; for (let i = 0; i < 900; i++) { const x = (Math.random() - .5) * 70, y = Math.random() * 34, z = (Math.random() - .5) * 70; rp.push(x, y, z, x + .12, y - 1.1, z + .05); } rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3)); rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: '#cfe0e8', transparent: true, opacity: .32 })); rain.visible = false; rain.frustumCulled = false; scene.add(rain);
  lamp = new T.SpotLight('#ffe3b0', 0, 90, .5, .7, 1.1); scene.add(lamp, lamp.target);
  const pillar = new T.CylinderGeometry(1.1, 1.1, 150, 10, 1, true); pillar.translate(0, 75, 0); way = new T.Mesh(pillar, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying float y;void main(){y=position.y/150.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(1.,.9,.55,.5*pow(1.-y,2.));}' })); way.visible = false; way.renderOrder = 4; scene.add(way);
}
function puff(x, y, z, n, sp, up) { const P = spray.g.attributes.position, s = spray.g.attributes.s; for (let q = 0; q < n; q++) { const i = spray.i = (spray.i + 1) % spray.N; P.setXYZ(i, x + (Math.random() - .5), y, z + (Math.random() - .5)); spray.v[i * 3] = (Math.random() - .5) * sp * 5; spray.v[i * 3 + 1] = Math.random() * up * 2.4 + up; spray.v[i * 3 + 2] = (Math.random() - .5) * sp * 5; s.setX(i, 1); } }
function fx(dt, b, spd) {
  const P = spray.g.attributes.position, s = spray.g.attributes.s; for (let i = 0; i < spray.N; i++) { if (s.getX(i) <= 0) continue; spray.v[i * 3 + 1] -= 9 * dt; P.setXYZ(i, P.getX(i) + spray.v[i * 3] * dt, P.getY(i) + spray.v[i * 3 + 1] * dt, P.getZ(i) + spray.v[i * 3 + 2] * dt); s.setX(i, Math.max(0, s.getX(i) - dt * 1.3)); } P.needsUpdate = s.needsUpdate = true;
  wake.acc += dt; if (wake.acc > .06) { wake.acc = 0; wake.pts.unshift({ x: b.x - Math.sin(b.a) * boat.info.L * .3, z: b.z - Math.cos(b.a) * boat.info.L * .3, a: b.a, s: clamp(spd / 22, 0, 1.2), t: 0 }); if (wake.pts.length > wake.n) wake.pts.pop(); }
  const A = wake.g.attributes.position, Q = wake.g.attributes.uvw; for (let i = 0; i < wake.n; i++) { const p = wake.pts[Math.min(i, wake.pts.length - 1)]; if (!p) continue; if (i < wake.pts.length) p.t += dt; const u = i / (wake.n - 1), w = boat.info.L * .16 + p.t * 2.4 * Math.min(1, p.s), sx = Math.cos(p.a), sz = -Math.sin(p.a); for (let j = 0; j < 3; j++) { const x = p.x + sx * w * (j - 1), z = p.z + sz * w * (j - 1); A.setXYZ(i * 3 + j, x, wave(x, z) + .1, z); Q.setXYZ(i * 3 + j, j - 1, u, p.s * (1 - u)); } } A.needsUpdate = Q.needsUpdate = true;
  if (spd > 9 && Math.random() < dt * spd * 1.6) for (const sd of [-1, 1]) puff(b.x + Math.sin(b.a) * boat.info.L * .36 + Math.cos(b.a) * sd * .9, boat.y + .35, b.z + Math.cos(b.a) * boat.info.L * .36 - Math.sin(b.a) * sd * .9, 1, .4, .5 + spd * .03);
}
let busyTrap = 0; function buoys(S) {
  let i = 0; for (const t of S.traps) { if (i >= 100) break; if (t.id === busyTrap) continue; dummy.position.set(t.x, wave(t.x, t.z) + .15, t.z); dummy.rotation.set(Math.sin(time * 1.3 + t.id) * .22, t.id, Math.cos(time * 1.1 + t.id * 2) * .22); dummy.scale.setScalar(1.35); dummy.updateMatrix(); buoyYou.setMatrixAt(i++, dummy.matrix); } buoyYou.count = i; buoyYou.instanceMatrix.needsUpdate = true;
  i = 0; for (const t of S.rick.traps) { if (i >= 80) break; dummy.position.set(t.x, wave(t.x, t.z) + .15, t.z); dummy.rotation.set(Math.sin(time * 1.2 + t.id) * .22, t.id, Math.cos(time + t.id * 2) * .22); dummy.scale.setScalar(1.35); dummy.updateMatrix(); buoyRick.setMatrixAt(i++, dummy.matrix); } buoyRick.count = i; buoyRick.instanceMatrix.needsUpdate = true;
}
function setHeat(S) {
  const d = heatTex.image.data, a = C('#1c6fa0'), b = C('#ffd23f'), e = C('#ff4a1c'), v = new T.Color();
  for (let j = 0; j < 120; j++) for (let i = 0; i < 160; i++) { const x = G.W.x0 + (i + .5) * 10, z = G.W.z0 + (j + .5) * 10, q = clamp(G.expected(S, x, z) / 9.5, 0, 1); v.copy(q < .5 ? a : b).lerp(q < .5 ? b : e, q < .5 ? q * 2 : q * 2 - 1); const k = (j * 160 + i) * 4; d[k] = v.r * 255; d[k + 1] = v.g * 255; d[k + 2] = v.b * 255; d[k + 3] = smooth(.12, .85, q) * 255; } heatTex.needsUpdate = true;
}

// ---------- The haul: rope, burst, swing, and lobsters on the rail ----------
let rope, bugs, flung = [], trapAt = new T.Vector3(), hot = 0; const vA = new T.Vector3(), vB = new T.Vector3();
function makeHaul() {
  rope = new T.InstancedMesh(new T.CylinderGeometry(.045, .045, 1, 5), airy(new T.MeshStandardMaterial({ color: '#e8c04a', roughness: .8 })), 8); rope.frustumCulled = false; rope.visible = false; scene.add(rope);
  const k = new Kit(), w = '#ffffff', q = '#d8d2bc'; // lies flat, head toward +z; tinted per lobster
  k.add(new T.SphereGeometry(.17, 8, 6).scale(1, .8, 1.9), w, 0, 0, .12); for (let i = 0; i < 5; i++) k.box(.27 - i * .03, .16 - i * .015, .13, i % 2 ? w : q, 0, 0, -.24 - i * .12); k.tri([[-.24, 0, -1], [.24, 0, -1], [0, .02, -.76]], q);
  for (const s of [-1, 1]) { k.box(.07, .07, .4, w, s * .2, 0, .5, s * .5).add(new T.SphereGeometry(.13, 7, 5).scale(.75, .55, 1.7), w, s * .3, 0, .84); for (let i = 0; i < 3; i++) k.box(.3, .035, .035, q, s * .27, -.03, .02 + i * .13, s * .3); k.box(.02, .02, .7, '#e0692a', s * .1, .08, .75, s * .55, -.35); }
  bugs = new T.InstancedMesh(k.geo(), MAT, 16); bugs.frustumCulled = false; bugs.castShadow = true; bugs.count = 0; bugs.setColorAt(0, C('#fff')); scene.add(bugs);
}
const deckPoint = (o, x, y, z) => o.set(x, y, z).applyMatrix4(boat.g.matrixWorld);
const shell = l => l && l.blue ? '#2f7bff' : '#8f6a34';
function haulFx(S, v, dt) {
  const I = boat.info, b = S.boat, h = v.haul, list = h ? h.list : v.cull, sw = h ? h.swing : v.cull ? 1 : undefined; boat.g.updateMatrixWorld(); hot = lerp(hot, h || v.cull ? 1 : 0, 1 - Math.exp(-dt * 5));
  const M = boat.man, W = I.work, H = I.helm, P = M.g.position; P.set(lerp(H[0], W[0], hot), lerp(H[1], W[1], hot), lerp(H[2], W[2], hot)); M.g.rotation.y = -Math.PI / 2 * hot; M.cheer = Math.max(0, M.cheer - dt);
  const pull = h && sw === undefined ? Math.sin(time * 9) : 0, lean = h && sw === undefined ? -.18 + pull * .14 : 0;
  M.body.rotation.set(lean + v.speed * .004 * (1 - hot), 0, -v.turn * .16 * (1 - hot) + Math.sin(time * 1.7) * .02);
  const A = M.arms, c = M.cheer > 0 ? 1 : 0; A[0].rotation.x = c ? -2.7 + Math.sin(time * 16) * .3 : h ? -1.35 + pull * .55 : v.cull ? -1.1 + Math.sin(time * 5) * .12 : -1 + v.turn * .45; A[1].rotation.x = c ? -2.7 - Math.sin(time * 16) * .3 : h ? -1.35 - pull * .55 : v.cull ? -1.1 - Math.sin(time * 5) * .12 : -1 - v.turn * .45;
  const on = !!(h || v.cull); trapMesh.visible = on; rope.visible = !!h;
  if (on) {
    deckPoint(vA, -I.side - 1.5, 0, I.block[2]); const y0 = wave(vA.x, vA.z); vA.y = y0;
    if (sw === undefined) { const u = h.t / h.top; vA.y = u < 1 ? lerp(-10, y0 - .5, 1 - Math.pow(1 - u, 1.5)) : y0 + .55 + Math.sin(time * 11) * .12; trapMesh.rotation.set(Math.sin(time * 5) * .16, b.a + Math.sin(time * 2) * .3, Math.sin(time * 4.2) * .2);
      if (Math.random() < dt * (u < 1 ? 14 : 60)) puff(vA.x, y0 + .15, vA.z, u < 1 ? 1 : 2, .35, u < 1 ? .3 : 1.1); }
    else { deckPoint(vB, -I.side + .15, I.rail + .5, I.block[2]); const u = Math.min(1, sw), k = u * u * (3 - 2 * u), bounce = v.cull ? 0 : Math.sin(u * Math.PI); vA.y += .5; vA.lerp(vB, k); vA.y += bounce * 1.7; trapMesh.rotation.set(boat.g.rotation.x + bounce * .3, b.a, boat.g.rotation.z + bounce * .45, 'YXZ'); if (Math.random() < dt * 70 * (1 - u)) puff(vA.x, vA.y - .5, vA.z, 1, .15, .1); }
    trapMesh.position.copy(vA); trapMesh.updateMatrixWorld(); trapAt.copy(vA);
  }
  if (h) { // the line runs from the block to the trap, shivering harder as the weight comes on
    deckPoint(vB, ...I.block); const amp = sw === undefined ? .05 + .12 * Math.min(1, h.t / h.top) : 0, top = vA.clone(); top.y += .45; const at = u => { const p = vB.clone().lerp(top, u); const j = Math.sin(u * Math.PI) * amp * Math.sin(time * 55 + u * 7); p.x += j * Math.cos(b.a); p.z -= j * Math.sin(b.a); return p; };
    for (let i = 0; i < 8; i++) { const p = at(i / 8), q = at((i + 1) / 8), d = q.clone().sub(p), L = d.length(); dummy.position.copy(p).add(q).multiplyScalar(.5); dummy.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.divideScalar(L || 1)); dummy.scale.set(1, L, 1); dummy.updateMatrix(); rope.setMatrixAt(i, dummy.matrix); } rope.instanceMatrix.needsUpdate = true;
  }
  let n = 0; const put = (x, y, z, rx, ry, rz, sc, l) => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.setScalar(sc); dummy.updateMatrix(); bugs.setMatrixAt(n, dummy.matrix); bugs.setColorAt(n++, C(shell(l))); };
  if (list && sw !== undefined) for (let i = 0; i < Math.min(9, list.length); i++) { const l = list[i], f = Math.max(0, Math.sin(time * (6 + i % 3) + i * 2.1)) ** 3, a = i * 2.4, lx = Math.cos(a) * .17, lz = -.62 + (i * .47) % 1.35, ly = -.24 + Math.floor(i / 3) * .13 + f * .16; vB.set(lx, ly, lz).applyMatrix4(trapMesh.matrixWorld); put(vB.x, vB.y, vB.z, -f * .7 + Math.sin(time * 23 + i) * .12, b.a + a, Math.sin(time * 19 + i * 3) * .3 * (.3 + f), l.c / 3.5 * .62, l); }
  flung = flung.filter(q => { q.t += dt * 1.7; if (q.t >= 1) { if (!q.keep) { puff(q.b.x, .3, q.b.z, 9, .5, 1.1); } return false; } if (n < 16) { const k = q.t; put(lerp(q.a.x, q.b.x, k), lerp(q.a.y, q.b.y, k) + Math.sin(k * Math.PI) * (q.keep ? 1.1 : 2.4), lerp(q.a.z, q.b.z, k), k * 9, q.r, k * 5, q.l.c / 3.5, q.l); } return true; });
  bugs.count = n; bugs.instanceMatrix.needsUpdate = true; bugs.instanceColor.needsUpdate = true;
}
function burst(k) { if (!boat) return; const p = trapAt, y = wave(p.x, p.z) + .2; puff(p.x, y, p.z, Math.round(90 * k), .7, 2.2 * k); puff(p.x, y, p.z, Math.round(30 * k), 2, .8); if (k > 1) boat.man.cheer = .9; }
function fling(l, keep) { const a = trapAt.clone(); a.y += .5; const b = new T.Vector3(); if (keep) deckPoint(b, .2, boat.info.deck + .5, boat.info.block[2] - .6); else { deckPoint(b, -boat.info.side - 4.5, 0, boat.info.block[2] + 1); b.y = -.3; } flung.push({ a, b, t: 0, l, keep, r: Math.random() * 6 }); }
let rival;
function raceBoat(S, r, dt) { // Rick, close enough to read his transom
  const kind = Math.max(1, S.hull); if (!r || rival && rival.kind !== kind) { if (rival) { scene.remove(rival.g); rival = null; } if (!r) return; }
  if (!rival) rival = boatModel(kind, '#6a3a92', '#3b2a4a'); float(rival, r.x, r.z, r.a, r.v, dt); const L = rival.info.L, s = Math.sin(r.a), c = Math.cos(r.a);
  if (r.v > 6) { if (Math.random() < dt * 60) puff(r.x - s * L * .45, rival.y + .25, r.z - c * L * .45, 2, .7, 1.2); if (Math.random() < dt * 40) for (const q of [-1, 1]) puff(r.x + s * L * .36 + c * q, rival.y + .4, r.z + c * L * .36 - s * q, 1, .5, 1.3); }
}
function surf(dt, b) { // swells breaking on the ledges nearby
  if (Math.random() > dt * 9 * clamp(sea, .3, 2.4)) return; for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28, d = 14 + Math.random() * 85, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d, h = G.height(x, z); if (h > -.7 && h < .9) return puff(x, .4, z, Math.round(4 + sea * 9), .55, .5 + sea * .75); }
}

// ---------- Light through the day ----------
const KEYS = [[0, '#07112a', '#1b3052', '#9db4e0', .6, 0], [4.3, '#13244c', '#5a5f86', '#9db4e0', .6, .05], [5, '#3f6aa6', '#ffc7a0', '#ffb27a', 1.9, .5], [6.2, '#3f86cc', '#ffe0bd', '#ffd3a0', 3, .82], [8.5, '#1f74d2', '#c9e6f3', '#fff0d8', 3.6, 1], [15.5, '#1f74d2', '#c9e6f3', '#fff1da', 3.6, 1], [17.6, '#3d7cc0', '#ffe6ba', '#ffd79a', 3.3, .94], [18.9, '#5872b4', '#ffc790', '#ffc184', 2.7, .76], [19.8, '#4a4f8e', '#f0a08c', '#f2a07e', 1.4, .46], [20.6, '#1c2a5a', '#6a5c8a', '#a9b4e0', .7, .16], [21.4, '#0b1636', '#28406a', '#9db4e0', .6, .06], [24, '#07112a', '#1b3052', '#9db4e0', .6, 0]];
const cur = { w: null }, tmp = new T.Color();
function light(S, wx, dt, fx, fz) {
  const h = S.hour; let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++; const a = KEYS[i], b = KEYS[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
  const W = G.WEATHER[wx], grey = { clear: 0, hazy: .25, overcast: .72, fog: .85, rain: .85, gale: .95 }[wx], k = cur.w ? 1 - Math.exp(-dt * .8) : 1; if (!cur.w) Object.assign(cur, { w: 1, grey, sea: W.sea, vis: W.vis }); cur.grey = lerp(cur.grey, grey, k); cur.sea = lerp(cur.sea, W.sea, k); cur.vis = lerp(cur.vis, S.gear.radar ? Math.max(W.vis, .3) : W.vis, k); sea = cur.sea;
  const day = lerp(a[5], b[5], t), dim = 1 - cur.grey * .48; const top = U.uTop.value.set(a[1]).lerp(tmp.set(b[1]), t), hor = U.uHor.value.set(a[2]).lerp(tmp.set(b[2]), t), sc = U.uSunC.value.set(a[3]).lerp(tmp.set(b[3]), t);
  const g = .16 + .5 * day; top.lerp(tmp.setRGB(g * .62, g * .74, g * .84), cur.grey * .85); hor.lerp(tmp.setRGB(g * .98, g * 1.06, g * 1.1), cur.grey * .85); sc.multiplyScalar(1 - cur.grey * .78);
  const n = h < 4.8 || h > 20.4, an = n ? 1.9 : clamp((h - 4.9) / 15.4, 0, 1) * Math.PI, dir = U.uSun.value.set(Math.cos(an) * .95, Math.sin(an) * .78 + .055, .5).normalize();
  sun.color.set(a[3]).lerp(tmp.set(b[3]), t); sun.intensity = lerp(a[4], b[4], t) * (1 - cur.grey * .72); sun.target.position.set(fx, 0, fz); sun.position.set(fx, 0, fz).addScaledVector(dir, 260);
  hemi.color.copy(top).lerp(hor, .5).lerp(tmp.set('#c8d4f0'), .35); hemi.groundColor.set('#6d6a52').multiplyScalar(.35 + .65 * day); hemi.intensity = lerp(1.9, 2.5, day) * (1 + .45 * (1 - Math.abs(day * 2 - 1.1)) * (day > .1 ? 1 : 0)) * (1 - .2 * cur.grey); const dawn = Math.max(0, 1 - Math.abs(h - 5.6) / 2.4), eve = Math.max(0, 1 - Math.abs(h - 19.6) / 1.6); U.uMist.value = (.62 * dawn + .34 * eve + .05) * (1 - .4 * cur.grey) + (wx === 'fog' ? .5 : 0); scene.fog.color.copy(hor); scene.fog.density = U.uFog.value = lerp(.0118, .00115, Math.pow(cur.vis, .55)); U.uLight.value = (.16 + .84 * day) * dim; U.uNight.value = clamp(1 - day * 2.2, 0, 1) * (1 - cur.grey); U.uCloud.value = .2 + cur.grey * .8; U.uSea.value = sea;
  const dark = clamp(1.25 - day * 1.55, 0, 1); GLASS.emissiveIntensity = dark * 2.2; lamp.intensity = Math.max(dark * dark, wx === 'fog' ? .5 : 0) * 420; for (const m of beams) m.material.uniforms.o.value = Math.max(dark, wx === 'fog' ? .55 : cur.grey * .25) * .5; rain.visible = wx === 'rain' || wx === 'gale'; storm = wx === 'gale'; R.toneMappingExposure = lerp(1.12, 1.06, day) + cur.grey * .12; setFoliage(G.seasonOf(S.day));
}

const camS = { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 40, z: 0, tx: 0, ty: 0, tz: 0, init: false }; let shake = 0;
let shift = 0, cullOn = false; function camera(mode, b, spd, dt, w) {
  let px, py, pz, tx, ty, tz, k; const L = boat.info.L;
  if (mode === 'title') { const a = Math.sin(time * .05), tall = innerWidth < innerHeight; tx = tall ? -28 : -14; tz = -140; ty = 5; px = tx + 22 + a * 20; pz = tall ? -34 : -48; py = 11 + Math.sin(time * .1) * 1.5; k = 1; }
  else if (mode === 'dock') { const p = Object.values(G.PORTS).sort((q, r) => G.dist(q.dock, b) - G.dist(r.dock, b))[0], [dx, dz] = p.dir, s = innerWidth > 900 ? 24 : 4; tx = p.sx + dx * 9 - dz * s; tz = p.sz + dz * 9 + dx * s; ty = 3; const a = Math.sin(time * .05) * .25; px = tx + dx * 52 - dz * (18 + a * 30); pz = tz + dz * 52 + dx * (18 + a * 30); py = 19; if (!p.houses) { const f = innerWidth > 900; tx = f ? 4 : 18; tz = -122; ty = 4; px = 84 + a * 20; pz = -50; py = 15; } k = 1 - Math.exp(-dt * 2.2); }
  else if (mode === 'walk') { // over the shoulder; with no room behind, look down over the roof
    const D0 = innerWidth < innerHeight ? 12 : 10.5; let e = clamp(.34 + camS.pitch * .8, .08, 1.2), D = D0 * camS.zoom; const cx = Math.sin(w.yaw), cz = Math.cos(w.yaw), hit = d => { const m = Math.min(1, d * .13), x = w.x - cx * Math.cos(e) * d, z = w.z - cz * Math.cos(e) * d, y = w.y + 1.7 + Math.sin(e) * d; return [shore.solids, shore.wharf].some(L => L.some(q => { const ax = x - q.x, az = z - q.z; return Math.abs(ax) < q.r + 1 && Math.abs(az) < q.r + 1 && y < q.y && Math.abs(ax * q.c - az * q.s) < q.w + m && Math.abs(ax * q.s + az * q.c) < q.d + m; })); };
    const far = D, e0 = e; let best = 0, be = e; for (let up = 0; up < 5; up++) { e = Math.max(e0, Math.min(1.25, e0 + up * .23)); D = far; for (let d = .8; d < far; d += .7) if (hit(d)) { D = Math.max(2.4, d - .9); break; } if (D > best) { best = D; be = e; } if (D > far * .5) break; } D = best; e = be; tx = w.x + cx * 1.5; tz = w.z + cz * 1.5; ty = w.y + 1.9; px = w.x - cx * Math.cos(e) * D; pz = w.z - cz * Math.cos(e) * D; py = w.y + 1.9 + Math.sin(e) * D; k = 1 - Math.exp(-dt * 9); }
  else if (mode === 'place') { const q = w.at, s = innerWidth > 900 ? 7 : 0, t = Math.sin(time * .2) * 2; tx = q.bx - Math.cos(q.f) * s; tz = q.bz + Math.sin(q.f) * s; ty = q.y + (innerWidth > 900 ? 3.4 : -2.5); const o = Math.hypot(q.x - q.bx, q.z - q.bz) + (innerWidth > 900 ? 13 : 17); px = tx + Math.sin(q.f) * o + Math.cos(q.f) * (3 + t); pz = tz + Math.cos(q.f) * o - Math.sin(q.f) * (3 + t); py = q.y + 5; k = 1 - Math.exp(-dt * 3.4); }
  else if (mode === 'haul') { // off the hauling side, low, looking at the rail
    const I = boat.info, f = I.block[2], tall = innerWidth < innerHeight, D = (tall ? 8.2 : 6.6) + I.side * 1.1, at = (x, z) => [b.x + Math.cos(b.a) * x + Math.sin(b.a) * z, b.z - Math.sin(b.a) * x + Math.cos(b.a) * z];
    [tx, tz] = at(-I.side * .55, f - .1); ty = boat.y * .6 + I.rail + .55; [px, pz] = at(-I.side - D * .8, f + D * .62); py = ty + 2.1 + (tall ? 1 : 0); k = 1 - Math.exp(-dt * 5); }
  else { const a = b.a + Math.PI + camS.yaw, D = (14 + L * 1.35) * camS.zoom * (mode === 'haul' ? .62 : 1) * (innerWidth < innerHeight ? 1.2 : 1), e = clamp(.4 + camS.pitch, .09, 1.35); tx = b.x + Math.sin(b.a) * (4 + spd * .12) * (mode === 'haul' ? .1 : 1); tz = b.z + Math.cos(b.a) * (4 + spd * .12) * (mode === 'haul' ? .1 : 1); ty = boat.y * .5 + 2.2; px = b.x + Math.sin(a) * Math.cos(e) * D; pz = b.z + Math.cos(a) * Math.cos(e) * D; py = ty + Math.sin(e) * D; k = 1 - Math.exp(-dt * 4.2); }
  if (!camS.init) { k = 1; camS.init = true; } py = Math.max(py, G.height(px, pz) + (mode === 'walk' ? 1.1 : 3.5), wave(px, pz) + 1.4); for (const [n, v] of [['x', px], ['y', py], ['z', pz], ['tx', tx], ['ty', ty], ['tz', tz]]) camS[n] = lerp(camS[n], v, k);
  shake = Math.max(0, shake - dt * 2.4); cam.position.set(camS.x + (Math.random() - .5) * shake, camS.y + (Math.random() - .5) * shake, camS.z); cam.lookAt(camS.tx, camS.ty, camS.tz);
  if (mode === 'title') { const f = innerWidth > 900; cam.setViewOffset(innerWidth, innerHeight, f ? -innerWidth * .16 : 0, 0, innerWidth, innerHeight); } else { shift = lerp(shift, cullOn ? 1 : 0, 1 - Math.exp(-dt * 7)); if (shift > .01) cam.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (innerWidth < innerHeight ? .13 : .25) * shift, innerWidth, innerHeight); else if (cam.view && cam.view.enabled) cam.clearViewOffset(); }
}

let slow = 0, frames = 0;
// v: { mode, speed, turn, heat, target, haul: {t, x, z} | null, way }
function update(dt, S, v) {
  time += dt; U.uT.value = time; const b = S.boat, wx = v.wx || G.weatherOn(S.seed, S.day); setBoat(S); setWharf(S); light(S, wx, dt, v.mode === 'title' ? 60 : v.walk ? v.walk.x : b.x, v.mode === 'title' ? -100 : v.walk ? v.walk.z : b.z);
  boat.turn = v.turn; float(boat, b.x, b.z, b.a, v.speed, dt); traffic(S, dt); busyTrap = v.haul ? v.haul.id : v.cull && v.cull.trap ? v.cull.trap.id : 0; buoys(S); fx(dt, b, v.speed); critters(dt, b.x, b.z, !!v.haul || !!v.cull); beams.forEach((m, i) => m.rotation.y = time * (.5 + i * .04) + i * 2);
  U.uHeatOn.value = lerp(U.uHeatOn.value, v.heat ? 1 : 0, dt * 4); ring.visible = !!v.target; if (v.target) { ring.position.set(v.target.x, wave(v.target.x, v.target.z) + .35, v.target.z); const s = 1.25 + Math.sin(time * 5) * .14; ring.scale.set(s, s, s); ring.material.color.set(v.target.bad ? '#ff5a3a' : '#fff3d8'); }
  way.visible = !!v.way; if (v.way) { way.position.set(v.way.x, v.way.y || 0, v.way.z); way.scale.set(1 + Math.sin(time * 3) * .15, 1, 1 + Math.sin(time * 3) * .15); }
  haulFx(S, v, dt); shoreFx(S, v, dt); raceBoat(S, v.race, dt); surf(dt, b); swing(); U.uBoat.value.set(b.x, b.z, b.a, boat.info.L);
  lamp.position.set(b.x, boat.y + (boat.info.lamp || 3) + .4, b.z); lamp.target.position.set(b.x + Math.sin(b.a) * 30, 0, b.z + Math.cos(b.a) * 30);
  cullOn = !!v.cull; camera(v.mode, b, v.speed, dt, v.walk); const fv = (innerWidth < innerHeight ? 64 : 52) + (v.race ? 7 : 0) * clamp(v.speed / 25, 0, 1); if (Math.abs(cam.fov - fv) > .05) { cam.fov = lerp(cam.fov, fv, 1 - Math.exp(-dt * 2)); cam.updateProjectionMatrix(); } const s = 4; water.position.set(Math.round(cam.position.x / s) * s, 0, Math.round(cam.position.z / s) * s); sky.position.copy(cam.position); if (rain.visible) { rain.position.set(cam.position.x, cam.position.y - 17 - (time * 38) % 12, cam.position.z); }
  R.render(scene, cam);
  frames++; slow = lerp(slow, dt, .03); if (frames > 90 && slow > .034 && quality > .5) { quality = Math.max(.5, quality * .82); frames = 0; if (quality < .7) sun.shadow.mapSize.set(1024, 1024), sun.shadow.map && (sun.shadow.map.dispose(), sun.shadow.map = null); resize(); }
}
const project = (x, y, z) => { const p = new T.Vector3(x, y, z).project(cam); return p.z > 1 ? null : { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; };
{ const p = G.PORTS.stonington; deck(p.sx - 8, p.sz + 8, 0, 5, 46, 2.97); deck(p.sx + 4, p.sz - 7, 0, 62, 11, 2.67); }
window.World = { shore, burst, fling, init, update, setHeat, project, wave, puff: (x, z, n) => puff(x, .4, z, n || 16, .8, 1.6), shake: n => shake = Math.max(shake, n), cam: camS, info: () => R.info.render, snap: () => camS.init = false, eye: () => cam.position };
})();
