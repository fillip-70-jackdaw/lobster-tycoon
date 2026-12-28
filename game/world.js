/* Lobster Tycoon 2 — the 3D world. Reads the simulation, never changes it. */
(function () {
'use strict';
const G = window.Sim, T = window.THREE, { clamp, lerp, smooth, rng } = G;
const C = h => new T.Color(h);

// ---------- A small kit for building coloured low-poly models as one mesh ----------
class Kit {
  constructor(glass) { this.p = []; this.c = []; this.k = []; this.kind = 0; if (glass) { this.n = []; this.z = []; } } // glass kits also carry what each window looks like
  as(kind) { this.kind = kind; return this; }
  add(geo, color, x, y, z, rx, ry, rz) {
    const g = geo.index ? geo.toNonIndexed() : geo, m = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)).setPosition(x || 0, y || 0, z || 0);
    if (this.m) m.premultiply(this.m);
    const a = g.attributes.position, v = new T.Vector3(), k = C(color);
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z); this.c.push(k.r, k.g, k.b); this.k.push(this.kind); if (this.n && !this.pane) { this.n.push(0, 0, .3, 0); this.z.push(1, 1); } }
    return this;
  }
  box(w, h, d, color, x, y, z, ry, rx, rz) { return this.add(new T.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  cyl(r1, r2, h, n, color, x, y, z, rx, rz) { return this.add(new T.CylinderGeometry(r1, r2, h, n), color, x, y, z, rx, 0, rz); }
  ball(r, color, x, y, z, n) { return this.add(new T.IcosahedronGeometry(r, n === undefined ? 1 : n), color, x, y, z); }
  tri(pts, color) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3)); return this.add(g, color); }
  quad(a, b, c, d, color) { return this.tri([a, b, c, a, c, d], color); }
  win(x, y, z, ry, W, H, style, seed) { // styles: 1 sash, 2 shop window, 3 door light, 4 cafe, 5 church window. seed under 0: lit every night
    const c = Math.cos(ry), s = Math.sin(ry), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; this.pane = true; this.quad(...q.map(([a, b]) => [x + c * a * W / 2, y + b * H / 2, z - s * a * W / 2]), '#fff'); this.pane = false;
    for (const i of [0, 1, 2, 0, 2, 3]) { this.n.push(q[i][0] * W / 2, q[i][1] * H / 2, seed, style); this.z.push(W, H); } return this;
  }
  roof(w, h, d, color, x, y, z, ry) { // gable, ridge along z
    const a = w / 2, b = d / 2, q = [[-a, 0, -b], [a, 0, -b], [0, h, -b], [-a, 0, b], [a, 0, b], [0, h, b]], f = [[0, 2, 1], [3, 4, 5], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 4], [0, 1, 4], [0, 4, 3]];
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(f.flat().flatMap(i => q[i]), 3)); return this.add(g, color, x, y, z, 0, ry);
  }
  geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('mk', new T.Float32BufferAttribute(this.k, 1)); if (this.n) { g.setAttribute('wn', new T.Float32BufferAttribute(this.n, 4)); g.setAttribute('wz', new T.Float32BufferAttribute(this.z, 2)); } g.computeVertexNormals(); return g; }
  mesh(mat, shadow) { const m = new T.Mesh(this.geo(), mat || MAT); m.castShadow = shadow !== false; m.receiveShadow = true; return m; }
}
// Every solid surface shares the same air: haze that glows toward the sun, mist lying low on the water,
// and light rippling over anything below the surface.
const AIR_GLSL = `uniform vec3 uHor,uSunC,uSun;uniform float uFog,uMist,uT,uLight,uBank,uPatch,uSwell;
vec3 airCol(vec3 d){float s=max(dot(d,uSun),0.);return uHor+uSunC*(pow(s,6.)*.16+pow(s,24.)*.1);}
float hang(vec2 p){float n=fb(p*vec2(.0062,.011)+vec2(uT*.02,uT*.009));return smoothstep(.36,.66,n);} // fog comes in as banks, with clear water between
float airAmt(vec3 p,float L){float a=1.-exp(-uFog*uFog*L*L);float m=uMist*(1.-exp(-max(L-25.,0.)*.0055))*exp(-max(p.y,0.)*.13)*(.55+.75*fb(p.xz*.011+vec2(uT*.012,uT*.007)));
if(uBank>.01){vec3 e=cameraPosition;float s=0.,D=min(L,420.);for(int i=0;i<4;i++){float k=(float(i)+.6)/4.;vec3 q=mix(e,p,k*D/max(L,1.));s+=hang(q.xz)*exp(-max(q.y-6.,0.)*.07);}m=max(m,1.-exp(-s*.25*D*.02*uBank));}
return clamp(1.-(1.-a)*(1.-clamp(m,0.,.94)),0.,1.);}
float shade(vec2 p){if(uPatch<.01)return 1.;float n=ns(p*.0068+uT*vec2(.021,.012))*.65+ns(p*.017+uT*vec2(.03,.02)+9.)*.35;return 1.-uPatch*smoothstep(.42,.62,n);} // clouds passing under the sun
float swash(vec2 p){float a=sin(p.x*.045+p.y*.03)*2.+sin(p.x*.017-p.y*.052)*2.;return (sin(uT*.85+a)*.7+sin(uT*.53+a*1.7+p.x*.09)*.3)*uSwell;}`;
const SURF_GLSL = `
if(vMk>.5){vec3 nn=normalize(vNW);vec3 tu=abs(nn.y)>.96?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),nn));float u=dot(vWP,tu),y=vWP.y,px=length(fwidth(vWP)),f=1.;vec3 b=diffuseColor.rgb;
#define FADE(a) (1.-smoothstep(a*.35,a*1.1,px))
if(vMk<1.5){float q=y/.2,row=floor(q),t=fract(q),k=FADE(.2);f=mix(.94,mix(.6,1.,smoothstep(0.,.2,t))*(.95+.05*t),k);float c=u/3.7+hs(vec2(row,3.))*7.;f*=1.-.2*k*step(fract(c),.006);f*=.965+.07*hs(vec2(row,floor(c)));}
else if(vMk<2.5){float q=y/.27,row=floor(q),t=fract(q),k=FADE(.24),c=u/.23+hs(vec2(row,1.))*9.,e=fract(c);f=mix(.86,(.74+.42*hs(vec2(row,floor(c))))*mix(.5,1.,smoothstep(0.,.17,t))*(1.-.38*step(e,.07)),k);b=mix(b,b*vec3(1.08,1.,.9),hs(vec2(floor(c),row+4.))*k);}
else if(vMk<3.5){float sl=y/max(sqrt(max(0.,1.-nn.y*nn.y)),.25),q=sl/.25,row=floor(q),t=fract(q),k=FADE(.3),c=u/.36+hs(vec2(row,2.))*5.,e=fract(c);f=mix(.9,(.76+.36*hs(vec2(row,floor(c))))*mix(.55,1.,smoothstep(0.,.13,t))*(1.-.3*step(e,.05)),k);f*=.86+.26*fb(vec2(u*.35,sl*.22));}
else if(vMk<4.5){float q=y/.62,row=floor(q),t=fract(q),k=FADE(.3),c=u/1.45+hs(vec2(row,5.))*4.,e=fract(c);f=(.8+.32*hs(vec2(row,floor(c))))*(.9+.2*mix(.5,ns(vWP.xz*9.+y*7.),k));f*=1.-.42*k*max(step(t,.07),step(e,.03));}
else if(vMk<5.5){float c=(abs(nn.y)>.9?vWP.x:u)/.24,e=fract(c),k=FADE(.16);f=(.84+.28*hs(vec2(floor(c),2.)))*(1.-.45*k*step(e,.08));f*=.88+.24*ns(vec2(u*7.,(abs(nn.y)>.9?vWP.z:y)*.7));}
else if(vMk<6.5){float q=y/.13,row=floor(q),t=fract(q),k=FADE(.13),c=u/.36+mod(row,2.)*.5,e=fract(c);f=.76+.42*hs(vec2(row,floor(c)));float aw=px/.13,bw=px/.36;b=mix(b*f,mix(b,vec3(.5,.44,.39),.62),k*.85*max(1.-smoothstep(.11-aw,.13+aw,t)*smoothstep(0.,aw+.01,1.-t),1.-smoothstep(.05-bw,.06+bw,e)));f=1.;}
else if(vMk<7.5){f=.84+.2*fb(vWP.xz*.6)+.12*FADE(.1)*(ns(vWP.xz*14.)-.5);}
else if(vMk<9.5){f=.8+.4*fb(vec2(u*.9,y*.8+vWP.z*.5));if(vMk<8.5){f*=.9+.2*mix(.5,ns(vWP.xz*8.+y*9.),FADE(.12));float wl=1.2+(fb(vWP.xz*.9)-.5)*1.4;b=mix(b,b*vec3(.34,.34,.33),smoothstep(wl+.35,wl-.1,y)*.8);b=mix(b,vec3(.2,.15,.045)*(.7+.6*ns(vWP.xz*7.+y*5.)),smoothstep(wl-.35,wl-.9,y)*.85);f*=1.-.4*(1.-smoothstep(-.05,.2,y-.45-swash(vWP.xz)*.75));}else f*=.94+.06*smoothstep(0.,.04,abs(fract(y/1.2)-.5));}
else if(vMk<10.5)f=.8+.3*fb(vLP.xy*vec2(5.,8.)+vLP.z*6.)+.05*FADE(.02)*(ns(vLP.xy*170.)-.5);
else if(vMk<11.5){f=.97+.06*fb(vLP.xy*9.);b=mix(b,b*vec3(1.12,.84,.78),smoothstep(.075,.015,abs(abs(vLP.x)-.07))*smoothstep(.065,.0,abs(vLP.y-.19))*smoothstep(.07,.12,vLP.z)*.5);}
else if(vMk<12.5){float al=vLP.z+vLP.x*.6,st=fb(vec2(al*9.,vLP.y*.8)),ch=fb(vLP.zy*vec2(2.2,3.1)+vLP.x*2.);f=.88+.2*ch;b=mix(b,b*vec3(.74,.6,.45),smoothstep(.58,.86,st)*.26*smoothstep(1.7,.3,vLP.y));
float rs=smoothstep(.8,.95,ns(vec2(al*1.9,7.)))*smoothstep(.45,.8,ns(vec2(al*38.,vLP.y*.9)));b=mix(b,vec3(.33,.13,.045),rs*.5*smoothstep(.1,.35,vLP.y)*smoothstep(1.5,.5,vLP.y));
float sc=smoothstep(.66,.74,ns(vec2(al*2.1+4.,vLP.y*19.)))*smoothstep(.45,.65,ns(vec2(al*1.1,vLP.y*2.+9.)));b=mix(b,b*.72+.06,sc*.45*FADE(.05));
b=mix(b,vec3(.17,.19,.1),smoothstep(.3,.0,vLP.y+(ch-.5)*.3)*.5*step(-.05,vLP.y));f*=1.-.2*smoothstep(.32,.18,vLP.y+(ch-.5)*.25);}
else if(vMk<13.5)f=.88+.2*fb(vLP.xy*vec2(3.,4.)+vLP.z*3.);
else if(vMk<14.5)f=.74+.3*ns(vLP.xy*vec2(34.,11.)+vLP.z*20.)+.14*fb(vLP.xy*7.+vLP.z*5.);
else if(vMk<15.5){float wt=smoothstep(.42,.62,fb(vLP.xz*1.7+3.));f=(.82+.3*fb(vLP.xz*5.))*(1.-.38*wt)*(1.-.12*FADE(.03)*step(.5,ns(vLP.xz*60.)));b=mix(b,vec3(.2,.17,.1),smoothstep(.62,.8,fb(vLP.xz*2.6+20.))*.4);}
else{float m1=ns(vLP.xz*vec2(24.,17.)+vLP.y*20.),m2=ns(vLP.xz*70.+vLP.y*40.);f=.55+.7*m1*m1+.35*smoothstep(.7,.85,m2);b=mix(b,vec3(.62,.23,.06),smoothstep(-.01,-.07,vLP.y)*.75);b=mix(b,vec3(.6,.25,.07),.3*smoothstep(.68,.85,ns(vLP.xz*9.+5.)));}
if(vMk<2.5||(vMk>4.5&&vMk<5.5))f*=.86+.24*fb(vec2(u*.55+nn.x*3.,y*.16+nn.z*5.));
diffuseColor.rgb=b*f;}`;
// Windows are painted: white frame and sash bars, curtains or shelves behind, and the sky on the glass.
const PANE_GLSL = `float gFr=0.;vec3 gEm=vec3(0.);vec3 gRf=vec3(0.);{
vec2 h=wS*.5,p=wN.xy;float sd=wN.z,st=wN.w,px=max(length(fwidth(p)),.004);vec3 room=vec3(.05,.065,.075),lit=vec3(1.,.66,.3);float on=1.;
#define BAR(d,w) (1.-smoothstep(w-px*.5,w+px*.5,abs(d)))
if(st<.5){on=smoothstep(.12,.3,uDark)*step(sd,.5);room=vec3(.06,.09,.11);gEm=lit*on*1.6;}
else{float bd=st>1.5?.07:.13,ed=max(abs(p.x)-(h.x-bd),abs(p.y)-(h.y-bd));
if(st>4.5){float ar=h.x-bd;vec2 a=p-vec2(0.,h.y-h.x);float q=a.y>0.?length(a)-ar:abs(a.x)-ar;ed=max(q,-(p.y+h.y-bd));}
gFr=smoothstep(-px*.5,px*.5,ed);float inn=smoothstep(.16,0.,-ed);
if(st<1.5){gFr=max(gFr,BAR(p.y,.04));gFr=max(gFr,BAR(p.x,.022));}
else if(st<2.5||st>3.5&&st<4.5){gFr=max(gFr,BAR(p.y-h.y*.62,.03));gFr=max(gFr,BAR(p.x,.025)*step(h.y*.62,p.y));}
else if(st>4.5){gFr=max(gFr,BAR(p.x,.03));gFr=max(gFr,BAR(p.y-.1,.025));}
float t0=sd<0.?.1:sd>.72?9.:.16+sd*.95;on=smoothstep(t0,t0+.05,uDark);lit=vec3(1.,.5,.13);
float cu=0.;vec3 cc=mix(vec3(.86,.82,.74),vec3(.66,.72,.74),step(.5,fract(sd*13.)));
if(st<1.5){float open=.35+.5*fract(sd*7.),x=abs(p.x)/h.x;cu=smoothstep(open,open+.05,x+.12*(p.y/h.y));if(fract(sd*31.)>.6)cu=step(h.y*(fract(sd*17.)*1.1-.2),p.y);cc*=.86+.14*sin(p.x*46.);room+=.03*step(p.y,-h.y*.3);}
vec3 rl=lit*(.72+.4*smoothstep(-h.y,h.y,p.y));if(fract(sd*53.)>.88&&sd>0.)rl=vec3(.45,.62,1.)*.8;else if(fract(sd*29.)>.6)rl*=vec3(1.,1.1,1.4);
if(st>1.5&&st<3.5){vec2 g=vec2(p.x*3.6,p.y*2.4+20.);vec2 gi=floor(g),gf=fract(g);float it=step(.15,gf.x)*step(gf.x,.85)*step(.12,gf.y)*step(gf.y,.35+.5*hs(gi+3.))*step(p.y,h.y*.3);vec3 gc=mix(vec3(.7,.3,.2),mix(vec3(.25,.45,.5),vec3(.8,.7,.45),hs(gi+9.)),hs(gi));room=mix(vec3(.075,.07,.06),gc*.24,it);room=mix(room,vec3(.12,.09,.06),step(gf.y,.12)*step(p.y,h.y*.3));rl=mix(rl,gc*lit*.75,it*.85);rl*=1.-.55*step(gf.y,.12)*step(p.y,h.y*.3);
if(st>2.5&&st<3.5){room=mix(room,vec3(.05,.05,.05),.6);rl=mix(rl,lit*.8,.6);}}
if(st>3.5&&st<4.5){float bk=step(p.y,-h.y*.1);room=mix(vec3(.1,.09,.075),vec3(.05,.07,.08),bk);rl=mix(lit*.95,vec3(.42,.34,.22),bk);float lx=abs(fract(p.x*1.25+.5)-.5)/1.25;vec2 lp=vec2(lx,p.y-h.y*.3);float cone=step(lp.y,.14)*step(0.,lp.y)*step(lp.x,.2-lp.y*.9);float bulb=smoothstep(.34,0.,length(lp*vec2(1.,1.2)));
float hx=abs(fract(p.x*1.7+.22)-.5)/1.7;float hd=step(length(vec2(hx,p.y+h.y*.18)),.1)+step(hx,.17)*step(p.y,-h.y*.3);float tb=step(abs(p.y+h.y*.52),.035);room=mix(room,vec3(.03),clamp(hd+cone,0.,1.));room=mix(room,vec3(.2,.17,.12),tb);rl=mix(rl,vec3(.2,.1,.05),clamp(hd,0.,1.)*.85);rl=mix(rl,vec3(.75,.55,.35),tb);rl+=vec3(1.,.75,.4)*bulb*1.1;rl=mix(rl,vec3(.06,.13,.12),cone);}
if(st>4.5){vec2 g=floor(vec2(p.x*5.,p.y*4.));vec3 gc=mix(vec3(.75,.2,.16),mix(vec3(.16,.32,.7),vec3(.85,.66,.2),hs(g+2.)),hs(g));room=gc*.12;rl=gc*1.3;}
room=mix(room,cc*.3*uLight+.01,cu);rl=mix(rl,rl*cc*.6,cu);gEm=rl*on*1.02*(1.-.4*inn);room*=1.-.5*inn;}
vec3 vd=normalize(vWP-cameraPosition),nn=normalize(vNW);if(dot(nn,vd)>0.)nn=-nn;vec3 rf=reflect(vd,nn);float fz=.1+.75*pow(1.-max(0.,-dot(vd,nn)),3.);vec3 sk=mix(uHor*.9,uTop,smoothstep(0.,.5,rf.y+.12*(ns(vWP.xz*.7+vWP.y)-.5)));sk=mix(vec3(.1,.13,.09)*uLight,sk,smoothstep(-.12,.06,rf.y));
gRf=sk*fz*(1.-.7*on)*(1.-gFr);gEm*=1.-gFr;diffuseColor.rgb=mix(room,vec3(.9,.885,.84),gFr);}`;
const BUMP_GLSL = `if(vMk>9.5&&vMk<14.5&&(vMk<10.5||vMk>12.5)){vec3 q=vLP;float px=length(fwidth(vLP)),am=(1.-smoothstep(.006,.05,px))*(vMk<13.5?.5:.32);
#define BF(p) (vMk<13.5?ns(vec2((p).x*4.+(p).z*5.,(p).y*7.+(p).x*5.))*.1+ns(vec2((p).x*9.-(p).z*8.,(p).y*15.))*.03-(vMk>12.5?.075*abs(ns(vec2((p).x*7.+(p).y*5.+(p).z*4.,(p).y*13.-(p).x*4.))-.5):0.):ns((p).xy*vec2(26.,12.)+(p).z*18.)*.03)
float e=.012,h0=BF(q);vec3 d=vec3(BF(q+vec3(e,0.,0.))-h0,BF(q+vec3(0.,e,0.))-h0,BF(q+vec3(0.,0.,e))-h0)/e;normal=normalize(normal-normalMatrix*d*am);}`;
function airy(m, glass, x) { // x: extra vertex code, a different surface, a bump
  x = x || {}; const paint = m.vertexColors && !glass;
  m.fog = false; m.onBeforeCompile = q => {
    for (const k of ['uHor', 'uTop', 'uSunC', 'uSun', 'uFog', 'uMist', 'uT', 'uLight', 'uDark', 'uLamp', 'uLm', 'uClip', 'uSea', 'uBank', 'uPatch', 'uSwell'].concat(x.un || [])) q.uniforms[k] = U[k];
    q.vertexShader = q.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;varying vec3 vNW;varying vec3 vLP;varying float vMk;attribute float mk;${x.vs ? 'uniform float uT,uSea;' : ''}${x.vh || ''}${glass ? 'attribute vec4 wn;attribute vec2 wz;varying vec4 wN;varying vec2 wS;' : ''}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (x.vs || '')).replace('#include <fog_vertex>', `vec4 wq=vec4(transformed,1.);vMk=mk;vLP=position;vNW=mat3(modelMatrix)*normal;${glass ? 'wN=wn;wS=wz;' : ''}
    #ifdef USE_INSTANCING
    wq=instanceMatrix*wq;
    #endif
    vWP=(modelMatrix*wq).xyz;`);
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;varying vec3 vNW;varying vec3 vLP;varying float vMk;uniform vec3 uTop;uniform float uDark,uClip;${paint ? 'uniform mat3 normalMatrix;' : ''}${x.top || ''}uniform sampler2D uLamp;uniform vec4 uLm;${glass ? 'varying vec4 wN;varying vec2 wS;' : ''}${NOISE_GLSL}${AIR_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (glass ? PANE_GLSL : x.surf !== undefined ? x.surf : paint ? SURF_GLSL : '')).replace('#include <clipping_planes_fragment>', 'if(uClip>.5&&vWP.y<-.03)discard;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (paint && x.surf === undefined ? 'if(vMk>11.5&&vMk<13.5)roughnessFactor=.4;else if(vMk>15.5)roughnessFactor=.24;else if(vMk>14.5)roughnessFactor=mix(.75,.16,smoothstep(.42,.62,fb(vLP.xz*1.7+3.)));' : '') + (x.rough || '')).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (x.bump !== undefined ? x.bump : paint ? BUMP_GLSL : '')).replace('#include <emissivemap_fragment>', glass ? 'totalEmissiveRadiance+=gEm+gRf;' : '')
      .replace('#include <tonemapping_fragment>', `if(vWP.y<-.05){vec2 c=vWP.xz*.8;float k=1.-abs(ns(c+uT*.5)*2.-1.);k*=1.-abs(ns(c*1.3-uT*.4+7.)*2.-1.);gl_FragColor.rgb+=uSunC*pow(k,3.)*.22*uLight*smoothstep(-9.,-.6,vWP.y);gl_FragColor.rgb*=mix(vec3(1.),vec3(.34,.78,.8),smoothstep(0.,-7.,vWP.y));}
    if(uDark>.01){vec4 lm=texture2D(uLamp,(vWP.xz-uLm.xy)/uLm.zw);gl_FragColor.rgb+=diffuseColor.rgb*vec3(1.,.63,.3)*lm.r*(1.-smoothstep(3.,10.,abs(vWP.y-lm.g*60.-1.)))*uDark*.44;}
    gl_FragColor.rgb*=shade(vWP.xz);vec3 vd=vWP-cameraPosition;float vl=length(vd);gl_FragColor.rgb=mix(gl_FragColor.rgb,airCol(vd/vl),airAmt(vWP,vl));
    #include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => (glass ? 'g' : 's') + (m.vertexColors ? 1 : 0) + (x.key || ''); return m;
}
// the patch of ground that lamps can light around each harbor: world x, z, width, depth, then texels
const LM = { x: -135, z: -325, w: 384, h: 256, n: 512, m: 342 };
const MAT = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .82, metalness: 0, side: T.DoubleSide });
const GLASS = new T.MeshStandardMaterial({ color: '#ffffff', roughness: .35 });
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

let R, scene, cam, sun, hemi, water, sky, U, boat, boats = {}, buoyYou, buoyRick, ring, trapMesh, wakes = [], spray, rain, gulls, porpoises = [], beams = [], wharf, deckTraps, crates, heatTex, trees = [], way, lamp, life, seadog, quality = 1, L, LK, tiles;
const dummy = new T.Object3D();

function init(canvas) {
  R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.info.autoReset = false; R.toneMapping = T.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
  scene = new T.Scene(); scene.fog = new T.FogExp2('#bcd', .0012);
  cam = new T.PerspectiveCamera(52, 1, .5, 2600);
  sun = new T.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 520 }); sun.shadow.bias = -.0011; sun.shadow.normalBias = .5; sun.shadow.radius = 3;
  hemi = new T.HemisphereLight('#bfe0ff', '#50604c', 1); scene.add(sun, sun.target, hemi);
  U = { uT: { value: 0 }, uSea: { value: .5 }, uSun: { value: new T.Vector3(0, 1, 0) }, uSunC: { value: C('#fff') }, uTop: { value: C('#37a') }, uHor: { value: C('#bde') }, uFog: { value: .001 }, uNight: { value: 0 }, uDark: { value: 0 }, uLamp: { value: null }, uLm: { value: new T.Vector4(LM.x, LM.z, LM.w, LM.h) }, uCloud: { value: .3 }, uDepth: { value: depthTexture() }, uHeat: { value: null }, uHeatOn: { value: 0 }, uLight: { value: 1 }, uMist: { value: 0 }, uBank: { value: 0 }, uPatch: { value: 0 }, uSwell: { value: .3 }, uWet: { value: 0 }, uHulls: { value: Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, 0)) }, uHullV: { value: new Float32Array(6) }, uBoat: { value: new T.Vector4(0, 0, 0, 6) }, uRef: { value: null }, uRefM: { value: new T.Matrix4() }, uRefOn: { value: 0 }, uClip: { value: 0 }, uMe: { value: new T.Vector4() }, uDeep: { value: C('#0b4a68') }, uShal: { value: C('#3fbfae') } };
  heatTex = new T.DataTexture(new Uint8Array(160 * 120 * 4), 160, 120); heatTex.magFilter = heatTex.minFilter = T.LinearFilter; U.uHeat.value = heatTex;
  airy(MAT); airy(GLASS, true); L = window.Looks({ T, G, Kit, C, U, airy, trapModel }); LK = L;
  makeSky(); makeSea(); tiles = L.land(scene); makeStonington(); makeTowns(); makeHarbors(); makeLampLight(); makeTrees(); makeLights(); makeMarks(); makeCritters(); makeFx(); makeHaul();
  life = window.Life({ scene, cam, Kit, Soft: L.Soft, SOFT: L.SOFT, MAT, GLASS, GLOW, U, wave, puff, C, high: () => R.domElement.height });
  boat = null; L.picture(R); setLook(startLook()); addEventListener('resize', resize);
}
function resize() {
  const w = innerWidth, h = innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * quality); R.setSize(w, h, false); if (tier) L.size(R.domElement.width, R.domElement.height);
  cam.aspect = w / h; cam.fov = w < h ? 64 : 52; cam.updateProjectionMatrix();
}

function depthTexture() {
  const d = new Uint8Array(G.NX * G.NZ * 4);
  for (let i = 0; i < G.NX * G.NZ; i++) { d[i * 4] = clamp(128 - G.H[i] * 4, 0, 255); d[i * 4 + 3] = 255; }
  const t = new T.DataTexture(d, G.NX, G.NZ); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
function makeSky() {
  sky = new T.Mesh(new T.SphereGeometry(2000, 40, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: U, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 v;uniform vec3 uTop,uHor,uSun,uSunC,uDeep;uniform float uLight,uT,uNight,uCloud;${NOISE_GLSL}
    void main(){vec3 d=normalize(v);float y=max(d.y,0.);vec3 c=mix(uHor,uTop,pow(smoothstep(0.,.75,y),.55));
    float s=max(dot(d,uSun),0.);c+=uSunC*(pow(s,6.)*.16+pow(s,24.)*.1+pow(s,90.)*.35)*(1.-uCloud*.6);c+=uSunC*smoothstep(.9993,.9997,s)*7.*(1.-uCloud);
    if(uNight>.01){vec2 g=d.xz/(d.y+.25)*120.;float st=step(.9965,hs(floor(g)))*smoothstep(.5,.05,length(fract(g)-.5));c+=st*uNight*smoothstep(.02,.3,y)*(.6+.4*sin(uT*2.+g.x));}
    if(d.y>.015){vec2 q=d.xz/(d.y+.12)*1.5+uT*.004;float n=fb(q+fb(q*1.7)*.6);float m=smoothstep(.62-uCloud*.42,.95-uCloud*.3,n)*smoothstep(.015,.16,d.y);
      vec3 lit=mix(uHor*1.12,uSunC*.5+uTop*.35+.12,.35)+uSunC*pow(s,8.)*.35;c=mix(c,mix(lit,uTop*.6+uHor*.3,smoothstep(.6,1.05,n)*.6),m*.85);}
    c=mix(c,uDeep*uLight*.8,smoothstep(-.004,-.05,d.y));gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` }));
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
}
function makeSea() {
  const N = 190, g = new T.PlaneGeometry(2, 2, N, N); g.rotateX(-Math.PI / 2); const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) for (const k of ['X', 'Z']) { const u = a['get' + k](i); a['set' + k](i, Math.sign(u) * (Math.abs(u) * 130 + Math.pow(Math.abs(u), 4) * 1700)); }
  water = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, uniforms: U, vertexShader: `uniform float uT,uSea,uSwell;uniform sampler2D uDepth;varying vec3 w;varying vec2 n;varying float dp;
    float swash(vec2 p){float a=sin(p.x*.045+p.y*.03)*2.+sin(p.x*.017-p.y*.052)*2.;return (sin(uT*.85+a)*.7+sin(uT*.53+a*1.7+p.x*.09)*.3)*uSwell;}
    void main(){vec4 q=modelMatrix*vec4(position,1.);vec2 x=q.xz,d=vec2(0.);float p,h=0.;
    vec2 uv=(x-vec2(${G.W.x0}.,${G.W.z0}.))/vec2(${G.W.w}.,${G.W.d}.);dp=(texture2D(uDepth,clamp(uv,.002,.998)).r*255.-128.)/4.;
    ${WAVE_GLSL}
    float k=uSea*(.12+.88*smoothstep(0.,9.,dp));q.y+=h*k+swash(x)*.3*(1.-smoothstep(.4,3.2,dp));n=d*k;w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,
    fragmentShader: `uniform float uSea,uHeatOn,uNight,uDark,uRefOn,uWet;uniform vec4 uHulls[6];uniform float uHullV[6];uniform sampler2D uRef;uniform mat4 uRefM;uniform sampler2D uLamp;uniform vec4 uLm;uniform vec3 uTop,uDeep,uShal;uniform vec4 uBoat;uniform sampler2D uDepth,uHeat;varying vec3 w;varying vec2 n;varying float dp;${NOISE_GLSL}${AIR_GLSL}
    void main(){vec2 uv=clamp((w.xz-vec2(${G.W.x0}.,${G.W.z0}.))/vec2(${G.W.w}.,${G.W.d}.),.002,.998);float d=(texture2D(uDepth,uv).r*255.-128.)/4.;
    vec3 e=cameraPosition-w;float L=length(e);e/=L;float far=1./(1.+L*.012);
    vec2 r=vec2(ns(w.xz*.55+uT*vec2(.5,.3))-ns(w.xz*.55+vec2(1.3,0.)+uT*vec2(.5,.3)),ns(w.xz*.6+31.-uT*vec2(.3,.6))-ns(w.xz*.6+vec2(31.,32.3)-uT*vec2(.3,.6)));
    r=r*.45+.75*vec2(ns(w.xz*vec2(1.5,2.3)+uT*.9)-.5,ns(w.xz*vec2(2.1,1.6)-uT*.8+9.)-.5)+.4*vec2(ns(w.xz*4.7-uT*1.3)-.5,ns(w.xz*4.3+uT*1.2)-.5);
    if(uWet>.01&&L<70.){float wk=uWet*smoothstep(70.,15.,L);for(int i=0;i<2;i++){vec2 g=w.xz*(1.7+float(i)*1.1)+float(i)*13.,c0=floor(g);float s=hs(c0+3.),t=uT*(1.1+s*.5)+s*9.,c1=floor(t);vec2 o=vec2(hs(c0+c1),hs(c0-c1+7.))*.5+.25,v=fract(g)-o;float D=length(v),a=fract(t),q=(D-a*.42)*26.;r+=v/(D+.01)*sin(clamp(q,-3.14,3.14))*exp(-q*q*.12)*(1.-a)*2.6*wk/(.3+far);}} // raindrops
    vec3 N=normalize(vec3(-n.x*1.5-r.x*.3*far*(.5+uSea*.5),1.,-n.y*1.5-r.y*.3*far*(.5+uSea*.5)));
    float sh=1.-smoothstep(0.,13.,d);vec3 c=mix(uDeep,uShal,sh*sh)*uLight*(.86+.28*fb(w.xz*.02+uT*.01));
    c+=uShal*uLight*max(0.,w.y)*.13+uSunC*uShal*max(0.,w.y+.25)*pow(max(dot(-e,uSun),0.),3.)*.35;
    float f=.03+.97*pow(1.-max(dot(N,e),0.),5.);vec3 rf=reflect(-e,N);rf.y=abs(rf.y);vec3 s=mix(uHor,uTop,.22+.78*pow(smoothstep(0.,.6,rf.y),.5));
    if(uRefOn>.01){vec4 rp=uRefM*vec4(w.x,0.,w.z,1.);vec2 ru=rp.xy/rp.w+vec2(N.x*.11,N.z*.2-.004)*(.12+.88*far);vec2 rd=vec2(.0012,.006+.012*far);vec4 rc=(texture2D(uRef,clamp(ru,.002,.998))*2.+texture2D(uRef,clamp(ru+rd,.002,.998))+texture2D(uRef,clamp(ru-rd,.002,.998)))*.25;rc.a=min(rc.a,1.);rc.rgb/=max(rc.a,.05);s=mix(s,min(rc.rgb,vec3(4.)),rc.a*uRefOn);f=mix(f,min(1.,f*1.35+.2),rc.a*uRefOn);}c=mix(c,s,f*.82);float sp=max(dot(normalize(uSun),rf),0.);c+=uSunC*(pow(sp,260.)*2.6+pow(sp,28.)*.13);
    vec2 gc=w.xz*2.6,gi=floor(gc);float gl=hs(gi+floor(uT*3.+hs(gi)*9.));c+=uSunC*step(.965,gl)*smoothstep(.16,.02,length((fract(gc)-.5)*vec2(1.,1.8)))*pow(sp,26.)*2.*smoothstep(170.,40.,L)*smoothstep(12.,34.,L);
    float hf=0.;for(int i=0;i<6;i++){vec4 b=uHulls[i];vec2 p=w.xz-b.xy;float R=b.w;if(R<1.||dot(p,p)>R*R*.8)continue;p=vec2(p.x*cos(b.z)-p.y*sin(b.z),p.x*sin(b.z)+p.y*cos(b.z));p+=r*.12;float v=uHullV[i],t=clamp(p.y/R+.5,0.,1.),hb=R*.15*(t<.55?mix(.86,1.,t/.55):pow(max(0.,1.-pow((t-.55)/.45,2.1)),.8)),dx=abs(p.x)-hb,dz=max(abs(p.y)-R*.5,0.),dd=max(length(vec2(max(dx,0.),dz)),0.);
      c*=1.-.5*(1.-smoothstep(0.,1.1,dd))*(1.-.7*min(1.,v*.1)); // the hull's own dark on the water
      float tx=fb(vec2(p.x*2.2,p.y*1.1+uT*(.4+v*.55))+b.xy*.0)*.7+ns(vec2(p.x*7.,p.y*3.+uT*(1.+v)))*.3;
      hf=max(hf,(1.-smoothstep(.0,.12+.05*v,dd))*smoothstep(.36,.62,tx+.12)*(.35+.65*min(1.,v*.12))); // a lick of foam all along the waterline
      float s=(R*.46-p.y),arm=dx-s*.17;hf=max(hf,smoothstep(3.,14.,v)*exp(-arm*arm*(5.5-min(4.5,s*.45)))*step(0.,s)*exp(-s*.075)*(1.-smoothstep(.55,.88,length(p)/R))*smoothstep(.3,.66,tx+.1)); // the bow wave peeling away
    }
    float nz=fb(w.xz*.32+uT*.12),lap=sin(d*2.6-uT*1.3+nz*5.),web=1.-abs(ns(w.xz*.9+uT*.2)*2.-1.);web*=1.-abs(ns(w.xz*1.15-uT*.17+5.)*2.-1.);
    float sw=swash(w.xz),dj=d+(nz-.5)*1.5+(ns(w.xz*1.9+uT*.25)-.5)*.5,rise=sw/max(uSwell,.05)*.5+.5; // each wave runs up, breaks into lace, and slides back
    float front=exp(-pow((dj-mix(1.5,.05,rise))*2.1,2.)),lace=smoothstep(.5,.86,web+.32*(1.-smoothstep(0.,2.4,dj)));
    float fm=front*smoothstep(.34,.62,ns(w.xz*2.7-uT*.3)*.5+nz*.6)*(.5+.5*uSwell)+(1.-smoothstep(.2,2.9,dj))*lace*(.3+.5*rise)+(1.-smoothstep(-.35,.3,dj))*.45*smoothstep(.3,.6,nz);
    fm+=hf;fm+=smoothstep(1.05,1.9,uSea)*smoothstep(.62,.95,nz+w.y*.2+(ns(w.xz*2.3+uT)-.5)*.55)*.75;fm+=(1.-smoothstep(1.,5.5+uSea*2.5,d))*smoothstep(.66,.92,web+lap*.06)*.4;fm=clamp(fm,0.,1.);
    c=mix(c,(uHor*.42+uSunC*.24+.16)*(.22+.72*uLight),fm*.85);
    if(uHeatOn>.01){vec2 tx=vec2(.0075,.01);vec4 h=texture2D(uHeat,uv)*.28+(texture2D(uHeat,uv+tx*vec2(1.,.4))+texture2D(uHeat,uv+tx*vec2(-.4,1.))+texture2D(uHeat,uv+tx*vec2(-1.,-.4))+texture2D(uHeat,uv+tx*vec2(.4,-1.)))*.18;float band=.8+.2*fb(w.xz*.09);c=mix(c,h.rgb*(.3+.7*uLight),h.a*uHeatOn*mix(.46,.2,uNight)*band*smoothstep(520.,90.,L));}
    if(uDark>.01){vec2 lp=(w.xz+r*5.-e.xz*3.-uLm.xy)/uLm.zw;c+=vec3(1.,.6,.27)*texture2D(uLamp,lp).r*uDark*(.12+1.1*pow(max(0.,.5+r.x*.8+r.y*.5),4.));}
    c*=mix(1.,shade(w.xz),.8);float a=mix(.12,1.,smoothstep(-.1,9.,d));a=max(a,fm*.94);a=max(a,f*.9*smoothstep(-.3,.6,d));
    float fg=airAmt(w,L);c=mix(c,airCol(-e),fg);
    gl_FragColor=vec4(c,max(a,fg));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` }));
  water.frustumCulled = false; water.renderOrder = 1; scene.add(water);
}

const inTown = (x, z, r) => Object.values(G.PORTS).some(p => p.houses > 9 && Math.hypot(x - p.sx, z - p.sz) < r);
const onBreakwater = (x, z) => { const [a, b] = G.inland(G.PORTS.rockland, x, z), [A, B] = G.BREAKWATER; return a > B[0] - 14 && a < A[0] + 8 && b > A[1] - 8 && b < B[1] + 14; };
function makeTrees() {
  const g1 = L.spruceFar(), g2 = L.broadFar(), g3 = L.rock(), g5 = L.pineFar(), g6 = L.snag(4, true), r = rng(5), tiles = {};
  const put = (k, x, z, h, s, tint) => { const w = k === 'white' || k === 'snag' ? 420 : 170, id = k + '|' + Math.floor((x + 800) / w) + '|' + Math.floor((z + 600) / w); (tiles[id] = tiles[id] || []).push([x, z, h, s, tint]); };
  let n = 0, t; for (let i = 0; i < 90000 && n < 7000; i++) {
    const x = -720 + r() * 1520, z = -600 + r() * 1190, h = G.height(x, z); if (h < 2.6 || h > 84) continue;
    const d = G.fbm(x * .05, z * .05, 3); if (d < .4 + (h > 45 ? .1 : 0) || inTown(x, z, 62 + d * 50) && r() < .93 || !clearOfTown(x, z) || (t = G.townAt(x, z)) && (r() > (t === 'matinicus' ? .8 : .1) || !towns[t].free(x, z, 2.4)) || Math.hypot(x - G.ROCK[0], z - G.ROCK[1]) < 30) continue;
    if (r() < .3 * smooth(-520, -600, z)) continue;
    if (r() < .13 && h < 30) put('leaf', x, z, h, .8 + r() * .6, r()); else { const s = .75 + r() * .85, q = r(), k = q < .035 ? 'snag' : q < .16 && h < 40 ? 'white' : 'pine'; put(k, x, z, h, k === 'white' ? s * 1.1 : s, r()); } n++;
  }
  for (let i = 0, k = 0; i < 60000 && k < 1300; i++) { const x = -640 + r() * 1430, z = -560 + r() * 1140, h = G.height(x, z); if (h < -.9 || h > 1.6 || Object.values(G.PORTS).some(p => Math.hypot(x - p.sx, z - p.sz) < 40) || onBreakwater(x, z)) continue; put('rock', x, z, h - .2, .5 + r() * r() * 2.6, r()); k++; }
  for (const id in towns) for (const [x, z, s] of towns[id].trees) put('leaf', x, z, G.height(x, z), s, r());
  const kelp = new Kit(); for (let i = 0; i < 5; i++) { const a = i * 1.26, x = Math.cos(a) * .5, z = Math.sin(a) * .5, w = .28; kelp.quad([x - w, 0, z], [x + w, 0, z], [x + w * .8 + .3, 1.5, z + .2], [x - w * .8 + .3, 1.5, z + .2], '#7d6a24').tri([[x - w * .8 + .3, 1.5, z + .2], [x + w * .8 + .3, 1.5, z + .2], [x + .1, 2.7, z + .5]], '#a08a30'); } const g4 = kelp.geo();
  for (let i = 0, k = 0; i < 90000 && k < 2600; i++) { const x = -640 + r() * 1430, z = -560 + r() * 1140, h = G.height(x, z); if (h > -1.2 || h < -8) continue; if (r() < .62) { if (G.fbm(x * .06 + 3, z * .06, 2) < .48) continue; put('kelp', x, z, h, Math.min(1.4, (-h - .5) / 3.4) * (.75 + r() * .25), r()); } else put('rock', x, z, h - .3, .7 + r() * r() * 2.4, r()); k++; }
  for (const id in tiles) {
    const k = id.split('|')[0], A = tiles[id], m = new T.InstancedMesh({ pine: g1, leaf: g2, kelp: g4, rock: g3, white: g5, snag: g6 }[k], k === 'rock' || k === 'kelp' ? MAT : L.wood('max(0.,transformed.y-1.)*.02', 'wood'), A.length), c = new T.Color(); m.userData = { k, L: A };
    A.forEach(([x, z, h, s, t], i) => { dummy.position.set(x, h - .1, z); dummy.rotation.set(k === 'rock' ? t * 3 : 0, t * 6.28, k === 'rock' ? t * 5 : (t - .5) * .08); dummy.scale.set(s, s * (k === 'rock' ? .62 : .9 + t * .35), s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); if (k !== 'rock' && k !== 'kelp') L.near.trees.push({ x, z, h, s, t, k, mesh: m, i });
      if (k === 'snag') c.setScalar(.75 + t * .3); else if (k === 'white') c.setHSL(.26, .14, .82 + t * .18); else if (k === 'pine') c.setHSL(.2 + t * .12, .22, .74 + t * .26); else if (k === 'kelp') c.setHSL(.13, .1, .7 + t * .3); else if (k === 'rock') c.set('#8d857d').lerp(C('#bb9f90'), t); else c.set('#6d8f45').offsetHSL((t - .5) * .05, 0, (t - .5) * .08); m.setColorAt(i, c); });
    m.castShadow = k !== 'rock' && k !== 'kelp'; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); trees.push(m);
  }
  L.forest(scene); L.grass(scene);
  const paths = []; for (const R of HB.roads) for (let i = 0; i < R.length - 1; i++) { const n = Math.ceil(Math.hypot(R[i + 1][0] - R[i][0], R[i + 1][1] - R[i][1]) / .7); for (let j = 0; j <= n; j++) paths.push([wx_(lerp(R[i][0], R[i + 1][0], j / n)), wz_(lerp(R[i][1], R[i + 1][1], j / n)), HW + .2]); } for (const p of shore.places) paths.push([p.x, p.z, 1.3]); for (const [x, z, q] of worn) paths.push([x, z, q]);
  HOME.map = [shore.solids.concat(shore.decks), paths]; L.turfMap(...HOME.map); HOME.turf = 1; L.garden(scene, (x, z, q) => clearOfTown(x, z) || !lots.some(l => Math.hypot(l[0] + G.HX - x, l[1] + G.HZ - z) < l[2] * .6 + q) && !shore.places.some(p => Math.hypot(p.x - x, p.z - z) < 5));
}
let foliage = ''; function setFoliage(s) {
  if (s === foliage) return; foliage = s; const c = new T.Color(), P = { Summer: ['#6d8f45', '#7da04e'], Fall: ['#c9502a', '#e0a035'], Winter: ['#a59a8e', '#8f867c'], Spring: ['#9dbb5e', '#b5cc77'] }[s];
  for (const m of trees) if (m.userData.k === 'leaf') { m.userData.L.forEach((q, i) => m.setColorAt(i, c.set(P[0]).lerp(C(P[1]), q[4]))); m.instanceColor.needsUpdate = true; }
  L.focus(L.near.x, L.near.z, true); if (L.wild) for (const m of L.wild.children) if (m.userData.id === 'lupine' || m.userData.id === 'daisy') m.userData.off = s !== 'Summer' && s !== 'Spring';
}

const PAINT = ['#f2ede2', '#f2ede2', '#e9e2d2', '#a63d33', '#d9b45b', '#8fa3a8', '#9b9184', '#a89d8f', '#55707c', '#6f8069', '#ece6d8'];
function house(k, w, x, y, z, ry, r, big) {
  const W = (big ? 7 : 4.2) + r() * 1.6, D = 5.5 + r() * 3, H = (r() < .5 ? 5 : 3.4) + (big ? 2 : 0), wall = PAINT[Math.floor(r() * PAINT.length)], roof = ['#54565a', '#6a5548', '#454c55', '#7b5a4c'][Math.floor(r() * 4)];
  k.m = w.m = new T.Matrix4().makeRotationY(ry).setPosition(x, y, z); far_ = true; cottage(k, w, W, D, H, wall, roof, { free: 1 }); far_ = false; k.m = w.m = null;
}
// ---------- On foot ----------
const crowds = new Map(); let throng, crateLine, walker, folk = [], pup, lost, doors, bubble = 0;
const HOME = { id: 'stonington', paved: [], solids: [], wharf: [], decks: [], places: [] }, towns = {}; let shore = HOME, stage = null; // shore: the town you're in. stage: where signs go while a town is being built
function goTown(id) { const t = towns[id] || HOME; if (t === shore && t.turf) return; shore = t; t.turf = 1; if (t !== HOME) { const p = G.PORTS[id], Q = G.SHORES[id], x = p.sx + Q.x0 + Q.nx * 2, z = p.sz + Q.z0 + Q.nz * 2; L.turfMap(t.solids.concat(t.decks), t.lines.flatMap(R => R.map(([a, b]) => [a, b, HW + 1.7])).concat(t.places.map(q => [q.x, q.z, 1.3])), [x - 150, z - 150, 300, 300]); } else L.turfMap(...HOME.map); }
const deck = (x, z, f, w, d, y) => shore.decks.push({ x, z, s: Math.sin(f), c: Math.cos(f), w: w / 2, d: d / 2, y });
let kitNow = null; function solid(W, D, ox, oz) { // remembers the walls of whatever is being built
  const e = kitNow.m.elements, s = Math.hypot(e[0], e[2]), p = new T.Vector3(ox || 0, 0, oz || 0).applyMatrix4(kitNow.m); shore.solids.push({ x: p.x, z: p.z, s: e[8] / s, c: e[10] / s, w: W * s / 2, d: D * s / 2, r: Math.hypot(W, D) * s / 2 + 1, y: p.y + 8.5 });
}

function person(p) { const o = L.figure(p); o.g.scale.setScalar(1.06); o.seed = (p.name || '').length * 3.7; scene.add(o.g); return o; }
const stride = (o, spd, dt, cheer) => L.stride(o, spd, dt, cheer, time);
function dogModel() { const d = L.dog(); scene.add(d.g); return d; }
// Chowder rides along: up in the bow of the skiff, by the wheelhouse on a bigger boat
function deckDog(v, dt) {
  if (!seadog) seadog = L.dog(); if (seadog.at !== boat) { seadog.at = boat; boat.g.add(seadog.g); const I = boat.info, s = boat.kind === 2 ? 1.24 : 1; boat.kind ? seadog.g.position.set(1.22 * s, I.deck, I.helm[2] - 2.6 * s) : seadog.g.position.set(.1, I.deck + .2, 1.85); seadog.g.scale.setScalar(boat.kind ? .95 : .82); seadog.face = boat.kind ? .45 : 0; }
  seadog.g.visible = !(v.walk && v.mode !== 'dock'); if (!seadog.g.visible) return; L.groom(seadog, Math.hypot(boat.g.position.x - cam.position.x, boat.g.position.y - cam.position.y, boat.g.position.z - cam.position.z), !tier); const near = life.ledges.some(l => Math.hypot(l.x - boat.g.position.x, l.z - boat.g.position.z) < 45), busy = near || v.haul || v.cull; seadog.g.rotation.set(-v.speed * .002, seadog.face + Math.sin(time * .31) * .3, -(v.turn || 0) * .12, 'YXZ'); seadog.tail.rotation.set(.7, Math.sin(time * (busy ? 17 : 5)) * .65, 0);
}
// Over somebody who needs a hand, or somebody about to turn round
let signage = null; function signs(L) {
  if (!signage) { signage = {}; for (const [k, t, c] of [['ask', '!', '#e89a0c'], ['eye', '?', '#c2321f']]) { const e = document.createElement('canvas'); e.width = e.height = 128; const x = e.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill(); x.fillStyle = c; x.beginPath(); x.arc(64, 64, 50, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '900 84px "Nunito Sans",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 64, 69); const m = new T.CanvasTexture(e); m.colorSpace = T.SRGBColorSpace; const s = signage[k] = new T.Sprite(new T.SpriteMaterial({ map: m, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 5; scene.add(s); } }
  for (const k in signage) { const q = L.find(m => m.kind === k), s = signage[k]; s.visible = !!q; if (q) { s.position.set(q.x, (q.y || 2) + 3.1 + Math.sin(time * 3) * .1, q.z); s.scale.setScalar(clamp(Math.hypot(q.x - cam.position.x, q.z - cam.position.z) * .05, .8, 2.6)); } }
}
let styleKey = '', petting = 0;
function shoreFx(S, v, dt) {
  const w = v.walk, st = S.style || {}, sk = [st.hat, st.coat].join(); boat.man.g.visible = !(w && v.mode !== 'dock');
  if (crateLine) { for (let i = 0; i < 16; i++) { const x = wx_(46) + Math.sin(i * .9) * .4, z = wz_(50) + i * 1.9; dummy.position.set(x, wave(x, z) + .1, z); dummy.rotation.set(Math.sin(time * 1.3 + i) * .06, Math.sin(i) * .2, Math.cos(time * 1.1 + i) * .06); dummy.scale.setScalar(1); dummy.updateMatrix(); crateLine.setMatrixAt(i, dummy.matrix); } crateLine.instanceMatrix.needsUpdate = true; }
  if (!w) { if (signage) signs([]); if (walker) { walker.g.visible = false; pup.g.visible = false; for (const L of crowds.values()) for (const f of L) f.g.visible = false; lost.visible = doors.visible = false; if (throng) throng.hide(); } return; }
  if (!walker || styleKey !== sk) { if (walker) scene.remove(walker.g); styleKey = sk; walker = person({ coat: st.coat || '#f3b521', hat: st.hat || 'souwester', legs: st.coat || '#f3b521', bib: '#e09a18', oil: true, hair: '#4a3020', fine: true }); }
  if (!pup) { pup = dogModel();
    lost = new T.InstancedMesh(buoyGeo('#ff5a1f', '#fff3d8'), MAT, 12); lost.frustumCulled = false; lost.castShadow = true; scene.add(lost); const d = new T.CylinderGeometry(1.15, 1.15, .12, 24, 1, true); doors = new T.InstancedMesh(d, new T.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .85, side: T.DoubleSide }), 12); doors.frustumCulled = false; scene.add(doors); }
  if (!crowds.has(w.people)) crowds.set(w.people, w.people.map(person)); folk = crowds.get(w.people); for (const L of crowds.values()) if (L !== folk) for (const f of L) f.g.visible = false;
  walker.g.visible = lost.visible = doors.visible = true; pup.g.visible = true; walker.g.position.set(w.x, w.y, w.z); walker.g.rotation.y = w.a; stride(walker, w.speed, dt, w.cheer > 0); petting = lerp(petting, w.pet ? 1 : 0, 1 - Math.exp(-dt * 6)); if (petting < .002) petting = 0; L.kneel(walker, petting, time);
  w.people.forEach((p, i) => { const o = folk[i]; o.g.visible = Math.hypot(p.x - w.x, p.z - w.z) < 130; o.g.position.set(p.x, p.y, p.z); o.g.rotation.y = p.a; stride(o, p.v, dt, p.cheer > 0); if (!p.v && p.talk > 0) { o.arms[1].rotation.x = -.7 + Math.sin(time * 5) * .2; o.fore[1].rotation.x = -.9 + Math.sin(time * 7) * .3; } });
  if (w.crowd && w.crowd.length) { if (!throng) { throng = L.throng(150); for (const m of throng.all) scene.add(m); } throng.draw(w.crowd, cam, time, dt, [44, 76, 150][tier], v.mode === 'place'); } else if (throng) throng.hide();
  L.groom(pup, Math.hypot(w.dog.x - cam.position.x, w.dog.y - cam.position.y, w.dog.z - cam.position.z), !tier);
  { const d = w.dog; pup.g.position.set(d.x, d.y, d.z); pup.g.rotation.set(-(d.tilt || 0), d.a, 0, 'YXZ'); L.gait(pup, d.v, dt); pup.tail.rotation.set(.7, Math.sin(time * (d.happy ? 17 : 7)) * .7, 0); }
  signs(v.mode === 'place' ? [] : w.marks || []); let n = 0; for (const q of w.lost) { if (q.got) continue; dummy.position.set(q.x, q.y + .75 + Math.sin(time * 2.4 + n) * .14, q.z); dummy.rotation.set(.25, time * 1.6 + n, 0); dummy.scale.setScalar(1.15); dummy.updateMatrix(); lost.setMatrixAt(n++, dummy.matrix); } lost.count = n; lost.instanceMatrix.needsUpdate = true;
  n = 0; for (const p of shore.places) { const s = 1 + Math.sin(time * 3 + n) * .1; dummy.position.set(p.x, p.y + .2, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(s, 1 + Math.sin(time * 3) * .5, s); dummy.updateMatrix(); doors.setMatrixAt(n++, dummy.matrix); } doors.count = n; doors.instanceMatrix.needsUpdate = true;
}

// ---------- The real Stonington: footprints, streets and landmarks from game/harbor.js ----------
const HB = G.HARBOR, HW = HB.street, wx_ = x => x + G.HX, wz_ = z => z + G.HZ; let moored;
const nearIsle = (x, z, name, r) => { const i = G.NAMED.find(q => q.n === name); return Math.hypot(x - i.x, z - i.z) < r; };
const clearOfTown = (x, z) => { // trees stay off the streets and roofs
  const a = x - G.HX, b = z - G.HZ; if (nearIsle(x, z, 'Crotch Island', 15) || nearIsle(x, z, 'Mark Island', 6)) return false; if (a < -156 || a > 204 || b < -164 || b > 76) return true;
  return !lots.some(q => Math.hypot(q[0] - a, q[1] - b) < q[2]) && !shore.places.some(p => Math.hypot(p.x + Math.sin(p.f) * 5 - x, p.z + Math.cos(p.f) * 5 - z) < 11) && !HB.roads.some(r => r.some(p => Math.abs(p[0] - a) < HW + 3 && Math.abs(p[1] - b) < HW + 3));
};
const lots = [], left = [], worn = []; // worn: ground kept bare around things left in yards
const pane = (w, x, y, z, a, h, s) => { a /= 2; h /= 2; s ? w.quad(...(s > 0 ? [[x, y - h, z + a], [x, y - h, z - a], [x, y + h, z - a], [x, y + h, z + a]] : [[x, y - h, z - a], [x, y - h, z + a], [x, y + h, z + a], [x, y + h, z - a]]), '#fff') : w.quad([x - a, y - h, z], [x + a, y - h, z], [x + a, y + h, z], [x - a, y + h, z], '#fff'); };
// ---------- Carpentry. Surfaces: 1 clapboard, 2 cedar shingle, 3 roof shingle, 4 cut granite, 5 boards, 6 brick, 7 road, 8 rock, 9 concrete ----------
const TRIM = '#f6f3ea', STONE = '#b3a69b', lamps = [];
// a light that comes on at dusk, in the kit's own coordinates
function glow(k, x, y, z, r, i, spill) { const p = new T.Vector3(x, y, z); if (k.m) p.applyMatrix4(k.m); lamps.push({ x: p.x, y: p.y, z: p.z, r, i, spill }); }
function gable(k, W, D, H, rise, wall, kind, roof, x, z) { // walls up to the peak, then a roof with thickness, white rakes and eaves
  x = x || 0; z = z || 0; const o = .38, t = Math.atan2(rise, W / 2), L = Math.hypot(W / 2, rise) + o, cy = H + rise - Math.sin(t) * L / 2, cx = Math.cos(t) * L / 2, b = D / 2;
  k.as(kind).tri([[x - W / 2, H, z + b], [x + W / 2, H, z + b], [x, H + rise, z + b]], wall).tri([[x + W / 2, H, z - b], [x - W / 2, H, z - b], [x, H + rise, z - b]], wall);
  for (const s of [-1, 1]) { k.as(3).box(L + .06, .13, D + o * 2, roof, x + s * cx, cy + .09, z, 0, 0, -s * t).as(0); for (const e of [-1, 1]) k.box(L, .2, .07, TRIM, x + s * cx, cy - .05, z + e * (b + o - .04), 0, 0, -s * t); const ex = Math.cos(t) * L, ey = H + rise - Math.sin(t) * L; k.box(.09, .2, D + o * 2 - .1, TRIM, x + s * (ex - .05), ey - .02, z).box(.3, .07, D + .1, TRIM, x + s * (W / 2 + .12), H - .06, z); }
  k.as(3).box(.26, .09, D + o * 2, roof, x, H + rise + .15, z).as(0);
}
function walls(k, W, D, H, wall, kind, x, z) { x = x || 0; z = z || 0; k.as(4).box(W + .16, 3, D + .16, STONE, x, -1.3, z).as(kind).box(W, H, D, wall, x, H / 2, z).as(0).box(W + .1, .16, D + .1, TRIM, x, .27, z); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(.2, H - .3, .2, TRIM, x + a * (W / 2 - .055), H / 2 + .15, z + b * (D / 2 - .055)); k.box(W + .06, .24, D + .06, TRIM, x, H - .12, z); }
function sash(k, w, x, y, z, ry, W, H, d, shut) { // one window: the glass, its frame and curtains are painted by the shader
  const c = Math.cos(ry), s = Math.sin(ry); w.win(x + s * .035, y, z + c * .035, ry, W + .24, H + .24, 1, d()); if (far_) return; k.box(W + .36, .08, .16, TRIM, x + s * .06, y - H / 2 - .14, z + c * .06, ry).box(W + .34, .1, .13, TRIM, x + s * .05, y + H / 2 + .16, z + c * .05, ry);
  if (shut) for (const e of [-1, 1]) k.as(5).box(.34, H + .1, .06, shut, x + s * .04 + c * e * (W / 2 + .3), y, z + c * .04 - s * e * (W / 2 + .3), ry).as(0);
}
function door(k, w, x, z, col, o) { // paneled door, light above, stone steps, a lantern that comes on at dusk
  o = o || {}; k.box(1.3, 2.35, .1, TRIM, x, 1.4, z + .03).box(.95, 1.95, .1, col, x, 1.24, z + .08).box(.34, .6, .05, col, x - .22, .78, z + .14).box(.34, .6, .05, col, x + .22, .78, z + .14).ball(.05, '#c9a24a', x + .36, 1.2, z + .17, 0); w.win(x, 1.78, z + .14, 0, .74, .66, 3, .2);
  k.as(4).box(1.7, .5, .7, STONE, x, .02, z + .4).box(2, .4, 1.2, STONE, x, -.13, z + .5).as(0); w.box(.13, .24, .13, '#fff', x + .84, 1.85, z + .16); if (!o.dark) glow(k, x + .84, 1.9, z + .35, 5.5, .8);
  if (o.hood) { k.as(3).box(1.7, .1, 1, o.hood, x, 2.78, z + .5, 0, .28).as(0); for (const s of [-1, 1]) k.box(.09, .09, .85, TRIM, x + s * .7, 2.42, z + .38, 0, -.75); }
}
const stack = (k, x, y, z, h) => k.as(6).box(.66, h, .66, '#94543f', x, y + h / 2, z).as(0).box(.8, .12, .8, '#8b8178', x, y + h, z).box(.3, .2, .3, '#7a4a38', x, y + h + .14, z);
function porch(k, x, z, W, D, y, roof, posts) { // open porch: turned posts, brackets, a low-pitched roof
  k.as(3).box(W + .4, .11, D + .35, roof, x, y + .3, z + D / 2, 0, .16).as(0).box(W, .26, .12, TRIM, x, y - .05, z + D - .1).as(5).box(W, .16, D, '#a59c8c', x, .22, z + D / 2).as(4).box(W - .1, 1.2, D - .1, STONE, x, -.42, z + D / 2).as(0);
  for (let i = 0; i < posts; i++) { const px = x + (i / (posts - 1) - .5) * (W - .24); k.box(.15, y - .25, .15, TRIM, px, y / 2 + .15, z + D - .1); for (const s of [-1, 1]) if (Math.abs(px + s * .3 - x) < W / 2) k.box(.42, .08, .08, TRIM, px + s * .18, y - .32, z + D - .1, 0, 0, s * .75); }
}
const SHUT = ['#2d4a3d', '#22303c', '#5b2329', '#2f5670', '#1f2326'];
let hs_ = 0, far_ = false;
function cottage(k, w, W, D, H, wall, roof, o) { // front faces +z, ridge along z
  o = o || {}; const d = rng(G.hash('home', hs_++)); if (!o.free) solid(W, D); const rise = W * (o.pitch || .5), kind = o.kind || (/^#(9b9184|8f8a80|a29a8c|6f8069|8b7d70)$/.test(wall) ? 2 : 1), two = H > 4.4, shut = !o.plain && kind === 1 && d() < .4 && SHUT[Math.floor(d() * SHUT.length)];
  walls(k, W, D, H, wall, kind); gable(k, W, D, H, rise, wall, kind, roof);
  const fl = two ? 2 : 1, n = Math.max(1, Math.round((D - 1) / 2.3)), door0 = o.door || ['#7c2f2a', '#2d4a3d', '#2f5670', '#3a2f28', '#c9a24a'][Math.floor(d() * 5)], px = o.front ? null : W > 4.6 ? 0 : -W * .2;
  for (let f = 0; f < fl; f++) { const y = 1.75 + f * 2.5; if (y + .8 > H) break; if (!(o.front && !f)) for (const s of W > 4.6 ? [-1, 1] : f ? [-1, 1] : [1]) sash(k, w, s * W * .28, y, D / 2, 0, .8, 1.3, d, shut); if (f && W > 5.6) sash(k, w, 0, y, D / 2, 0, .8, 1.3, d, shut);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) sash(k, w, s * W / 2, y, ((i + .5) / n - .5) * (D - .6), s * Math.PI / 2, .8, 1.3, d); for (const s of [-1, 1]) sash(k, w, s * W * .25, y, -D / 2, Math.PI, .8, 1.3, d); }
  if (o.attic !== 0 && rise > 1.7) sash(k, w, 0, H + rise * .36, D / 2, 0, .66, .95, d);
  if (px !== null) { const p = !o.plain && !o.door && d() < .34; door(k, w, px, D / 2, door0, { hood: !p && !o.plain && d() < .7 && roof }); if (p) porch(k, 0, D / 2, W, 1.7, 2.7, roof, 4); }
  if (!o.plain && D > 6 && d() < .4) for (const s of [-1, 1]) dormer(k, w, s * (W / 2 - .75), H + rise * .2, d() * 1.5 - .7, s * Math.PI / 2, wall, roof, d, 1.5);
  if (!o.plain) stack(k, W * .13, H + rise * .62, -D * .22, rise * .38 + 1);
}
function dormer(k, w, x, y, z, ry, wall, roof, d, deep) { // a sash under its own little pediment
  const m = k.m, n = new T.Matrix4().makeRotationY(ry).setPosition(x, y, z); k.m = w.m = m.clone().multiply(n); const L = deep || 1.1; k.as(1).box(1.05, 1.5, L, wall, 0, .8, -L / 2 + .3).as(0).box(1.26, .13, .16, TRIM, 0, 1.5, .34).tri([[-.68, 1.56, .38], [.68, 1.56, .38], [0, 2.02, .38]], TRIM); for (const s of [-1, 1]) k.as(3).box(.86, .09, L + .5, roof, s * .35, 1.84, -L / 2 + .3, 0, 0, -s * .6).as(0); w.win(0, .78, .32, 0, .86, 1.22, 1, d()); k.box(.98, .08, .14, TRIM, 0, .14, .36); k.m = w.m = m;
}
function mansard(k, w, W, D, H, wall, roof, nx, nz, o) { // two floors, bracketed eaves, a steep shingled roof and a row of dormers
  o = o || {}; solid(W, D); const d = rng(G.hash('mansard', hs_++)); walls(k, W, D, H, wall, 1); k.box(W + .5, .14, D + .5, TRIM, 0, H + .02, 0).box(W + .9, .16, D + .9, TRIM, 0, H + .17, 0);
  for (const s of [-1, 1]) { for (let i = 0; i <= nx * 3; i++) k.box(.11, .26, .26, TRIM, (i / (nx * 3) - .5) * (W - .2), H - .1, s * (D / 2 + .13)); for (let i = 0; i <= nz * 3; i++) k.box(.26, .26, .11, TRIM, s * (W / 2 + .13), H - .1, (i / (nz * 3) - .5) * (D - .2)); }
  const lay = [[W / 2 + .4, D / 2 + .4, H + .25], [W / 2 - .12, D / 2 - .12, H + .75], [W / 2 - .62, D / 2 - .62, H + 2.7], [.3, Math.max(.3, D / 2 - W / 2), H + 3.5]]; k.as(3);
  for (let i = 0; i < 3; i++) { const [a, b, y] = lay[i], [c, e, v] = lay[i + 1]; k.quad([-a, y, b], [a, y, b], [c, v, e], [-c, v, e], roof).quad([a, y, -b], [-a, y, -b], [-c, v, -e], [c, v, -e], roof).quad([a, y, b], [a, y, -b], [c, v, -e], [c, v, e], roof).quad([-a, y, -b], [-a, y, b], [-c, v, e], [-c, v, -e], roof); }
  k.as(0).box(W - 1.1, .12, D - 1.1, TRIM, 0, H + 2.7, 0);
  for (let i = 0; i < nx; i++) { const x = ((i + .5) / nx - .5) * (W - .8); dormer(k, w, x, H + .55, D / 2 - .42, 0, wall, roof, d); dormer(k, w, x, H + .55, -D / 2 + .42, Math.PI, wall, roof, d); } for (let i = 0; i < nz; i++) for (const s of [-1, 1]) dormer(k, w, s * (W / 2 - .42), H + .55, ((i + .5) / nz - .5) * (D - 1), s * Math.PI / 2, wall, roof, d);
  for (let f = 0; f < 2; f++) { const y = 1.7 + f * 2.45; for (let i = 0; i < nx; i++) { const x = ((i + .5) / nx - .5) * (W - .8); if (!o.bays && (f || Math.abs(x) > 1)) sash(k, w, x, y, D / 2, 0, .82, 1.4, d); sash(k, w, x, y, -D / 2, Math.PI, .82, 1.4, d); } for (let i = 0; i < nz; i++) for (const s of [-1, 1]) sash(k, w, s * W / 2, y, ((i + .5) / nz - .5) * (D - .9), s * Math.PI / 2, .82, 1.4, d); }
  stack(k, W * .2, H + 2.6, -D * .2, 1.9); if (!o.bays) door(k, w, 0, D / 2, o.door || '#3a2f28', { hood: roof });
}
function shopfront(k, w, W, z, y, col, seed, look) { // plate glass over paneled bulkheads, recessed door between
  const g = (W - 1.7) / 2; k.box(W, y + .1, .16, TRIM, 0, y / 2 + .2, z + .02).box(W + .2, .34, .34, col, 0, y + .2, z + .12).box(W + .36, .1, .5, TRIM, 0, y + .42, z + .16);
  for (const s of [-1, 1]) { const x = s * (W / 2 - g / 2 - .08); w.win(x, y / 2 + .42, z + .12, 0, g - .06, y - 1.1, look || 2, seed); k.box(g - .12, .5, .1, col, x, .5, z + .1).box(g - .4, .3, .05, TRIM, x, .5, z + .15); }
  k.box(1.1, 2.1, .1, col, 0, 1.3, z + .08); w.win(0, 1.6, z + .14, 0, .92, 1.36, 3, -1); w.win(0, y - .22, z + .12, 0, 1.24, .46, 3, -1); k.as(4).box(W, .5, 1.1, STONE, 0, 0, z + .5).as(0); glow(k, 0, 1.6, z + 1.6, 8.5, 1.15, 1);
}
function chapel(k, w, W, D, H, sp, roof) {
  const d = rng(G.hash('chapel', hs_++)), z = D / 2 + .8; walls(k, W, D, H, '#f9f6ef', 1); gable(k, W, D, H, W * .62, '#f9f6ef', 1, roof); k.as(4).box(3, 3, 3, STONE, 0, -1.3, z).as(1).box(2.8, H + 4.2, 2.8, '#f9f6ef', 0, (H + 4.2) / 2, z).as(0); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(.2, H + 4.2, .2, TRIM, a * 1.36, (H + 4.2) / 2, z + b * 1.36);
  k.box(3.3, .22, 3.3, TRIM, 0, H + 4.2, z).box(3, .2, 3, TRIM, 0, H + 4.42, z).as(1).box(2.2, 2.2, 2.2, '#f9f6ef', 0, H + 5.4, z).as(0).box(2.7, .2, 2.7, TRIM, 0, H + 6.5, z); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.box(1.1, 1.4, .06, '#4a5148', Math.sin(a) * 1.1, H + 5.5, z + Math.cos(a) * 1.1, a); for (let j = 0; j < 5; j++) k.box(1, .1, .14, '#dcd8cb', Math.sin(a) * 1.14, H + 4.95 + j * .27, z + Math.cos(a) * 1.14, a); }
  k.as(3).add(new T.ConeGeometry(1.75, sp, 4), roof, 0, H + 6.6 + sp / 2, z, 0, Math.PI / 4).as(0).ball(.14, '#c9a24a', 0, H + 6.7 + sp, z, 0).box(.06, .9, .06, '#c9a24a', 0, H + 7.1 + sp, z).box(.5, .06, .06, '#c9a24a', 0, H + 7.2 + sp, z);
  for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) w.win(s * (W / 2 + .04), 2.6, i * D * .29, s * Math.PI / 2, 1.15, 2.9, 5, d() * .5); w.win(0, H + 1.6, z + 1.44, 0, 1.2, 1.9, 5, .1); door(k, w, 0, z + 1.4, '#6d2933', { hood: roof });
}
function sign(text, w, h, x, y, z, ry, bg, fg, font) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w); const g = c.getContext('2d'); g.fillStyle = bg || '#f7f3ea'; g.fillRect(0, 0, c.width, c.height); const v = rng(text.length * 7 + 1); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${v() < .5 ? '0,0,0' : '255,255,255'},.035)`; g.fillRect(0, v() * c.height, c.width, 1 + v() * 5); } g.strokeStyle = fg || '#1d2226'; g.lineWidth = 5; if (font !== 'bare') g.strokeRect(14, 14, c.width - 28, c.height - 28); g.fillStyle = fg || '#1d2226'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font === 'block' ? `900 ${c.height * .98}px Arial,Helvetica,sans-serif` : `700 ${c.height * .6}px Georgia,"Times New Roman",serif`; g.fillText(text, c.width / 2, c.height * (font === 'block' ? .55 : .53), c.width * .92);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const m = new T.Mesh(new T.PlaneGeometry(w, h), airy(new T.MeshStandardMaterial({ map: t, roughness: .8 }))); m.position.set(x, y, z); m.rotation.y = ry; (stage || scene).add(m);
}
function disc(ch, r, x, y, z, ry) { // one round, lit letter of a rooftop sign
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#101416'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#fff'; g.font = '900 190px Arial,Helvetica,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 128, 138); g.strokeStyle = '#d8d4c8'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.stroke();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = new T.Mesh(new T.CircleGeometry(r, 24), new T.MeshBasicMaterial({ map: t })); m.position.set(x, y, z); m.rotation.y = ry; (stage || scene).add(m);
}
// Light from lamps and shop windows, baked once into a map that every surface in town reads after dusk.
function lampMap(LM) { // baked the first time you come near
  const { n, m } = LM, px = new Uint8Array(n * m * 4), sum = new Float32Array(n * m); for (const l of lamps) { const a = (l.x - LM.x) / LM.w * n, b = (l.z - LM.z) / LM.h * m, R = l.r / LM.w * n; for (let j = Math.max(0, Math.floor(b - R)); j < Math.min(m, b + R); j++) for (let i = Math.max(0, Math.floor(a - R)); i < Math.min(n, a + R); i++) { const d = Math.hypot(i - a, j - b) / R; if (d < 1) sum[j * n + i] += l.i * (1 - d) * (1 - d) * (1 + d); } }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const q = j * n + i; px[q * 4] = Math.min(255, sum[q] * 150); px[q * 4 + 1] = clamp(G.height(LM.x + (i + .5) / n * LM.w, LM.z + (j + .5) / m * LM.h), 0, 60) * 4.25; px[q * 4 + 3] = 255; }
  const t = new T.DataTexture(px, n, m); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
const lampMaps = {}; let lampAt = '';
function lampLight(x, z) {
  const id = Object.keys(G.PORTS).sort((a, b) => Math.hypot(G.PORTS[a].sx - x, G.PORTS[a].sz - z) - Math.hypot(G.PORTS[b].sx - x, G.PORTS[b].sz - z))[0]; if (id === lampAt) return; lampAt = id; let q = lampMaps[id];
  if (!q) { let r = LM; if (id !== 'stonington') { const p = G.PORTS[id], Q = G.SHORES[id], a = p.sx + Q.x0 + Q.nx * 2, b = p.sz + Q.z0 + Q.nz * 2; r = { x: a - 128, z: b - 128, w: 256, h: 256, n: 384, m: 384 }; } q = lampMaps[id] = { t: lampMap(r), r }; } U.uLamp.value = q.t; U.uLm.value.set(q.r.x, q.r.z, q.r.w, q.r.h);
}
function makeLampLight() {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(lamps.flatMap(l => [l.x, l.y, l.z]), 3)); g.setAttribute('s', new T.Float32BufferAttribute(lamps.map(l => l.spill ? 0 : l.i * (l.r > 9 ? 2 : 1)), 1));
  const p = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, premultipliedAlpha: true, uniforms: U, vertexShader: 'attribute float s;varying float o;uniform float uFog;void main(){vec4 m=modelViewMatrix*vec4(position,1.);float L=length(m.xyz);o=exp(-uFog*uFog*L*L);gl_Position=projectionMatrix*m;gl_PointSize=min(160.,s*620./max(1.,L));}', fragmentShader: 'varying float o;uniform float uDark;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-d),2.6)*.75+smoothstep(.16,.05,d);gl_FragColor=vec4(vec3(1.,.74,.4)*a*o*uDark,0.);}' })); p.renderOrder = 4; p.frustumCulled = false; scene.add(p);
}
function blocks(mesh, S) { // one big model cut into city blocks, so only what is in view gets drawn
  S = S || 42; const g = mesh.geometry, P = g.attributes.position.array, cells = {}, out = new T.Group(); for (let i = 0; i < P.length; i += 9) { const id = Math.floor((P[i] + P[i + 3] + P[i + 6]) / 3 / S) + ',' + Math.floor((P[i + 2] + P[i + 5] + P[i + 8]) / 3 / S); (cells[id] = cells[id] || []).push(i / 3); }
  for (const id in cells) { const T0 = cells[id], q = new T.BufferGeometry(); for (const n in g.attributes) { const a = g.attributes[n], z = a.itemSize, o = new Float32Array(T0.length * 3 * z); T0.forEach((v, i) => o.set(a.array.subarray(v * z, (v + 3) * z), i * 3 * z)); q.setAttribute(n, new T.BufferAttribute(o, z)); } const m = new T.Mesh(q, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = true; out.add(m); } return out;
}
function makeStonington() {
  const k = kitNow = new Kit(), w = new Kit(1), r = rng(1912), near = new T.Group(); scene.add(near);
  const base = (x, z) => G.height(wx_(x), wz_(z));
  const at = (x, z, f, h) => { const y = Math.max(1.7, h === undefined ? base(x, z) : h); k.m = w.m = new T.Matrix4().makeRotationY(f).setPosition(wx_(x), y, wz_(z)); return y; };
  const lot = (x, z, rad) => lots.push([x, z, rad]);
  const world = (x, z, f, a, b) => [wx_(x) + Math.cos(f) * a + Math.sin(f) * b, wz_(z) - Math.sin(f) * a + Math.cos(f) * b];

  { // Stonington Opera House, 1912, as it looks today: a nearly blank green wall, a huge painted sign, white clapboards below, all on granite ledge
    const x = -84, z = -6, f = .32, y = at(x, z, f), g = '#24594a', d = '#3a3d3f', q = rng(1912), W = 12.4, D = 8, H = 12.4, L = 3.1, lattice = '#8d8a80'; solid(W, D);
    k.as(4).box(W + .1, 4, D + .1, '#a89c92', 0, -1.95, 0).as(1).box(W - .06, L, D - .06, '#f7f5ee', 0, L / 2, 0).as(2).box(W, H - L, D, g, 0, L + (H - L) / 2, 0).as(0).box(W + 1, .16, D + 1, '#e9e7df', 0, H + .08, 0).as(3); { const a = W / 2 + .52, b = D / 2 + .52, u = H + .17, v = H + .95, c = 2.4; k.quad([-a, u, b], [a, u, b], [c, v, 0], [-c, v, 0], d).quad([a, u, -b], [-a, u, -b], [-c, v, 0], [c, v, 0], d).tri([[a, u, b], [a, u, -b], [c, v, 0]], d).tri([[-a, u, -b], [-a, u, b], [-c, v, 0]], d); } k.as(0);
    for (const a of [-1, 1]) k.box(.16, L, .16, TRIM, a * (W / 2 - .04), L / 2, D / 2 - .04);
    sash(k, w, -.6, 5.6, D / 2, 0, .95, 1.8, q); sash(k, w, -3, 1.5, D / 2, 0, .8, 1.5, q); sash(k, w, 5, 1.75, D / 2, 0, .85, 1.6, q); sash(k, w, W / 2, 6.3, .2, Math.PI / 2, .95, 1.8, q); sash(k, w, -W / 2, 5.6, 0, -Math.PI / 2, .95, 1.8, q); sash(k, w, W / 2, 1.75, .1, Math.PI / 2, .8, 1.5, q);
    { const p = world(x, z, f, 0, D / 2 + .06); sign('OPERA HOUSE.', 11.2, 2.15, p[0], y + 9.7, p[1], f, '#f4f3ee', '#16191a', 'block'); }
    for (const [a, b] of [[-.6, 7], [-3.6, 11.6], [3.6, 11.6]]) { k.box(.07, .07, .8, '#22272b', a, b, D / 2 + .4).cyl(.13, .22, .2, 8, '#22272b', a, b - .05, D / 2 + .8); glow(k, a, b - .3, D / 2 + .8, b > 8 ? 6 : 3, .7); }
    { // the way in: double doors at the corner, a landing with green rails, and "Show Tonite"
      const X = W / 2, Z = 2.35, G2 = '#24594a'; k.box(.1, 2.4, 1.9, TRIM, X + .02, 1.35, Z); for (const e of [-1, 1]) k.box(.1, 2.1, .84, '#f2f0e8', X + .07, 1.25, Z + e * .44).box(.05, .7, .5, '#dedbd0', X + .13, .75, Z + e * .44).box(.05, .8, .5, '#dedbd0', X + .13, 1.75, Z + e * .44).ball(.05, '#4a4f52', X + .15, 1.2, Z + e * .12, 0);
      k.as(5).box(2.2, .16, 3.4, '#9a9184', X + 1.1, .12, Z - .3).as(0); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) k.box(.05, 2, .05, lattice, X + 2.16, -.9, Z - 1.9 + i * .4, 0, s * .6); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box(.05, 2, .05, lattice, X + .2 + i * .38, -.9, Z + 1.36, 0, 0, s * .6);
      const rail = (a, b, c, e, u, v) => { for (const [up, t] of [[1.05, .14], [.55, .07]]) { const A = new T.Vector3(a, u + up, b), B = new T.Vector3(c, v + up, e), n = B.clone().sub(A), g = new T.BoxGeometry(t, t, n.length() + .1); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), n.normalize())); k.add(g, G2, ...A.add(B).multiplyScalar(.5).toArray()); } for (const [px, pz, py] of [[a, b, u], [c, e, v]]) k.box(.12, 1.5, .12, G2, px, py + .35, pz); };
      rail(X + .1, Z + 1.35, X + 2.15, Z + 1.35, .2, .2); rail(X + 2.15, Z + 1.35, X + 2.15, Z - .7, .2, .2); rail(X + .1, Z - 2, X + 2.15, Z - 2, .2, .2); for (const s of [-.7, -2]) rail(X + 2.15, Z + s, X + 4, Z + s, .2, -1.3); for (let i = 0; i < 6; i++) k.as(5).box(.42, .1, 1.3, '#9a9184', X + 2.35 + i * .33, -.08 - i * .26, Z - 1.35).as(0); solid(2.2, 3.4, X + 1.1, Z - .3);
      const p = world(x, z, f, X + 1.15, Z + 1.44); sign('SHOW TONITE', 1.7, .42, p[0], y + 1, p[1], f, '#efc23a', '#1d2226', 'block'); w.box(.14, .28, .14, '#fff', X + .16, 2.75, Z); glow(k, X + .5, 2.7, Z, 7, 1);
    }
    k.cyl(.05, .08, 9.5, 8, '#dcdcd6', W / 2 - 1, 3.4, D / 2 + 1.5).ball(.11, '#c9a24a', W / 2 - 1, 8.2, D / 2 + 1.5, 1); for (let i = 0; i < 7; i++) k.box(1.9, .15, .03, i % 2 ? '#f4f1ea' : '#a5352b', W / 2 - .02, 7.9 - i * .15, D / 2 + 1.5); k.box(.8, .6, .05, '#28406b', W / 2 - .58, 7.68, D / 2 + 1.5);
    for (let i = 0; i < 13; i++) { const s = .7 + q() * .8; k.as(8).add(new T.IcosahedronGeometry(1, 1).scale(s * 1.35, s, s), ['#9d938a', '#a89b90', '#8d857e'][i % 3], -6 + i * .82 + q() * .4, -.75 - q() * .5 - (i > 9 ? .5 : 0), D / 2 + .5 + q() * .7, q(), q() * 3, q()).as(0); }
    // the auditorium runs back up the hill, green shingles over a concrete wall with poster cases
    { const X = .9, Z = -D / 2 - 8.6, w2 = 11.4, d2 = 17.6, h2 = 6.4; solid(w2, d2, X, Z); k.as(9).box(w2 - .1, 7, d2 - .1, '#b5a78f', X, -.7, Z).as(2).box(w2, h2 - 2.7, d2, g, X, 2.7 + (h2 - 2.7) / 2, Z); gable(k, w2, d2, h2, 2, g, 2, d, X, Z); for (let i = 0; i < 3; i++) { const e = Z + d2 / 2 - 1.8 - i * 2.1; k.box(.1, 1.5, 1.6, i ? '#4a4038' : '#2a5a6b', X + w2 / 2, 1.75, e).box(.05, 1.25, 1.35, i ? ['#d9b23a', '#b5502f', '#5b86a0'][i] : '#33697c', X + w2 / 2 + .05, 1.75, e); if (i) k.box(.05, .5, .9, '#efe8d6', X + w2 / 2 + .07, 1.95, e); } for (let i = 0; i < 3; i++) sash(k, w, X - w2 / 2, 4.4, Z - 5 + i * 5, -Math.PI / 2, .9, 1.5, q); }
    lot(x, z, 11); lot(x - 5, z - 14, 11);
  }
  { at(-78.5, 14.5, .3); cottage(k, w, 5.4, 4.6, 2.9, '#3f6480', '#6b665f', { pitch: .4, door: '#f2ede2', plain: 1, kind: 1 }); lot(-79.5, 13.5, 5); } // the little blue gallery in front of it
  { // Town Hall, 1885: built as a schoolhouse, mansard roof and a bell tower at the corner
    const x = -43, z = -21, f = .28, q = rng(1885), R = '#3b4a45'; at(x, z, f); mansard(k, w, 7, 9.5, 5.4, '#f7f4ec', R, 3, 3); solid(2.8, 3, -4.6, -.6);
    k.as(4).box(3, 3, 3.2, STONE, -4.6, -1.3, -.6).as(1).box(2.8, 8.2, 3, '#f7f4ec', -4.6, 4.1, -.6).as(0); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(.18, 8.2, .18, TRIM, -4.6 + a * 1.36, 4.1, -.6 + b * 1.46); k.box(3.3, .22, 3.5, TRIM, -4.6, 5.5, -.6).box(3.4, .24, 3.6, TRIM, -4.6, 8.3, -.6);
    k.as(3).add(new T.CylinderGeometry(1.15, 2.35, 1.7, 4), R, -4.6, 9.25, -.6, 0, Math.PI / 4).as(0).box(2, .16, 2, TRIM, -4.6, 10.1, -.6); for (const a of [-.7, .7]) for (const b of [-.7, .7]) k.box(.2, 1.7, .2, TRIM, -4.6 + a, 11, -.6 + b); k.cyl(.2, .5, .7, 10, '#8a6a34', -4.6, 11, -.6).box(1.9, .2, 1.9, TRIM, -4.6, 11.9, -.6).as(3).add(new T.CylinderGeometry(.5, 1.6, .8, 4), R, -4.6, 12.4, -.6, 0, Math.PI / 4).add(new T.ConeGeometry(.55, 1.5, 4), R, -4.6, 13.5, -.6, 0, Math.PI / 4).as(0).ball(.12, '#c9a24a', -4.6, 14.3, -.6, 0);
    for (const y of [1.7, 4.1, 6.9]) { sash(k, w, -4.6, y, .9, 0, .82, 1.4, q); sash(k, w, -6, y, -.6, -Math.PI / 2, .82, 1.4, q); } { const p = world(x, z, f, 0, 4.9); sign('TOWN HALL', 2.6, .5, p[0], at(x, z, f) + 3.2, p[1], f, '#f6f3ea', '#22303c'); } lot(x, z, 8);
  }
  { // Central Hall, a boarding house for quarrymen with twenty rooms upstairs. The Harbor Cafe is on the ground floor
    const x = -32.4, z = -23, f = .22, W = 6.6, D = 11, q = rng(36), y = at(x, z, f); mansard(k, w, W, D, 5.4, '#f7f4ec', '#5d3a3c', 3, 5, { bays: 1 });
    for (const s of [-1, 1]) { const b = s * 2.15, F = D / 2 + .7; k.as(4).box(1.95, 2.2, .8, STONE, b, -.8, D / 2 + .32).as(1).box(1.86, 5, .7, '#f7f4ec', b, 2.6, D / 2 + .35).as(0).box(2.06, .2, .86, TRIM, b, 2.95, D / 2 + .38).box(2.06, .2, .86, TRIM, b, 5.1, D / 2 + .38).box(1.8, .14, .1, TRIM, b, .7, F);
      w.win(b, 1.85, F + .03, 0, 1.76, 1.86, 4, -1); for (const e of [-.44, .44]) sash(k, w, b + e, 4.05, F, 0, .62, 1.4, q); for (const e of [-1, 1]) for (const v of [1.85, 4.05]) w.win(b + e * .945, v, D / 2 + .36, e * Math.PI / 2, .56, 1.7, v < 3 ? 3 : 1, v < 3 ? -1 : q()); }
    k.box(2.1, 2.7, .12, TRIM, 0, 1.6, D / 2 + .03); for (const s of [-1, 1]) { k.box(.76, 2, .1, '#2f4f5e', s * .41, 1.28, D / 2 + .1); w.win(s * .41, 1.6, D / 2 + .16, 0, .6, 1.2, 3, -1); } w.win(0, 2.55, D / 2 + .11, 0, 1.6, .42, 3, -1); sash(k, w, 0, 4.15, D / 2, 0, .8, 1.3, q);
    k.as(4).box(6.4, .36, 1.8, STONE, 0, .1, D / 2 + .9).box(3, .3, .8, STONE, 0, -.1, D / 2 + 2.1).as(0); { const p = world(x, z, f, 0, D / 2 + .82); k.box(2.5, .62, .16, '#22303c', 0, 3.1, D / 2 + .72); sign('HARBOR CAFE', 2.42, .54, p[0], y + 3.1, p[1], f, '#22405a', '#f6f0dc'); }
    for (const s of [-1, 1]) { k.box(.05, .05, .5, '#22272b', s * .8, 3.6, D / 2 + .9).cyl(.12, .2, .18, 8, '#22272b', s * .8, 3.56, D / 2 + 1.1); w.box(.11, .3, .11, '#fff', s * 1.08, 2.2, D / 2 + .18); k.as(5).box(1.5, .1, .42, '#8a6f4e', s * 2.2, .72, D / 2 + 1.35).box(1.5, .42, .08, '#8a6f4e', s * 2.2, 1.06, D / 2 + 1.16).as(0).box(.08, .46, .4, '#33383d', s * 2.2 - .62, .48, D / 2 + 1.35).box(.08, .46, .4, '#33383d', s * 2.2 + .62, .48, D / 2 + 1.35).cyl(.26, .2, .46, 9, '#a05a3c', s * 1.12, .5, D / 2 + 1.5); for (let i = 0; i < 7; i++) k.ball(.12, ['#c8385a', '#f2c230', '#f6f3ea', '#4f7a45'][i % 4], s * 1.12 + (q() - .5) * .4, .8 + q() * .2, D / 2 + 1.5 + (q() - .5) * .4, 0); }
    glow(k, 0, 2.6, D / 2 + 1.6, 9, 1.3, 1); for (const s of [-.8, .8]) glow(k, s, 3.42, D / 2 + 1.1, 3, .5); lot(x, z, 8);
  }
  { // Public Library, the Thurlow Building, 1897: one of the last covered porches on Main Street
    const x = 4.5, z = -23, f = -.1, W = 6.4, y = at(x, z, f); cottage(k, w, W, 9, 5.2, '#f7f4ec', '#5b6167', { front: 1, plain: 1, door: '#1f6b4c' }); shopfront(k, w, W - .5, 4.5, 2.7, '#1f6b4c', -1); porch(k, 0, 4.6, W + .2, 1.9, 2.95, '#5b6167', 4); const p = world(x, z, f, 0, 6.5); sign('PUBLIC LIBRARY', 3.4, .46, p[0], y + 3.02, p[1], f, '#1f4f3c', '#f6f0dc'); stack(k, 1, 6.6, -2, 2.6); lot(x, z, 7);
  }
  { // Inn on the Harbor: gabled houses side by side, decks out over the water
    [[-23.5, -11.6, 5, 0], [-17.4, -12.6, 5.4, 1], [-11.2, -12.2, 5, 0]].forEach(([x, z, W, q]) => { at(x, z, .12, 2); cottage(k, w, W, 7.4, 5, ['#8f8a80', '#a29a8c'][q], '#4b5054', { pitch: .62, door: '#f7f4ec' }); lot(x, z, 6); });
    at(-17.4, -6.6, .12, 2); k.as(5).box(19, .3, 4.6, '#a08d74', 0, .1, 0).as(0).box(19, .1, .1, TRIM, 0, 1.2, 2.2); for (let i = 0; i <= 38; i++) k.box(.07, 1.1, .07, TRIM, -9.4 + i * .495, .7, 2.2); for (let i = 0; i < 6; i++) k.cyl(.2, .24, 5, 6, '#5d4f40', -9 + i * 3.6, -2.4, 1.9); for (let i = 0; i < 4; i++) { const u = -7 + i * 4.6; k.cyl(.6, .6, .08, 12, '#f4efe2', u, .95, .2).cyl(.05, .05, .9, 5, '#777', u, .5, .2); for (const s of [-1, 1]) k.box(.5, .07, .5, '#3f6f7f', u + s * .95, .62, .2).box(.07, .6, .5, '#3f6f7f', u + s * 1.18, .9, .2); } for (const s of [-6, 0, 6]) glow(k, s, 2.2, .5, 6, .8);
  }
  { // Dr. Noyes's house on its granite base
    const q = rng(1906), R = '#4a4641', c = '#8b7d70'; at(-104, -26, .3); solid(9, 7.5); walls(k, 9, 7.5, 5.2, c, 2); k.as(4).box(10.8, 1.5, 3, STONE, 0, -.3, 5).as(3); { const a = 5, b = 4.2, v = 8.4, u = 5.25; k.quad([-a, u, b], [a, u, b], [1.4, v, 0], [-1.4, v, 0], R).quad([a, u, -b], [-a, u, -b], [-1.4, v, 0], [1.4, v, 0], R).tri([[a, u, b], [a, u, -b], [1.4, v, 0]], R).tri([[-a, u, -b], [-a, u, b], [-1.4, v, 0]], R); } k.as(0).box(10, .2, 8.4, TRIM, 0, 5.18, 0);
    for (const s of [-2.6, 0]) dormer(k, w, s, 5.7, 3, 0, c, R, q, 2.2); k.as(2).cyl(1.6, 1.6, 7.4, 10, c, 4, 3.7, 3.2).as(3).add(new T.ConeGeometry(2, 3, 10), R, 4, 8.9, 3.2).as(0).cyl(1.75, 1.75, .2, 10, TRIM, 4, 7.4, 3.2); for (const y of [1.8, 4.2, 6.4]) for (const a of [-.4, .6]) w.win(4 + Math.sin(a) * 1.58, y, 3.2 + Math.cos(a) * 1.58, a, .8, 1.3, 1, q());
    porch(k, -1.2, 3.75, 7.4, 2, 2.75, R, 5); door(k, w, -1, 3.75, '#3a2f28'); for (const y of [1.8, 4.2]) { for (const a of [-3.2, 1.3]) sash(k, w, a, y, 3.75, 0, .9, 1.4, q); for (const s of [-1, 1]) for (const a of [-2, 1]) sash(k, w, s * 4.5, y, a, s * Math.PI / 2, .9, 1.4, q); } stack(k, -2, 6.8, -1, 2.6); lot(-104, -26, 8);
  }
  { // Oceanview House, 1883
    at(47, -38, -.25); cottage(k, w, 7.6, 9, 5.6, '#f9f6ef', '#3f4448', { pitch: .5, door: '#3a2a22' }); k.m = w.m = k.m.clone().multiply(new T.Matrix4().makeTranslation(5.2, 0, -1)); walls(k, 3.4, 5.4, 4.6, '#f9f6ef', 1); k.as(3).box(4, .12, 6, '#3f4448', 0, 5, 0, 0, 0, -.18).as(0); const q = rng(1883); for (const y of [1.7, 3.6]) for (const a of [-1.3, 1.3]) sash(k, w, 1.7, y, a, Math.PI / 2, .8, 1.2, q); at(47, -38, -.25);
    porch(k, 1.8, 4.5, 11, 2.1, 2.8, '#3f4448', 7); k.as(1).cyl(1.3, 1.3, 2.2, 8, '#f9f6ef', 0, 10, 0).as(0).cyl(1.6, 1.6, .2, 8, TRIM, 0, 11.1, 0).as(3).add(new T.ConeGeometry(1.7, 1.2, 8), '#3f4448', 0, 11.8, 0).as(0); for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4; w.win(Math.sin(a) * 1.24, 10.2, Math.cos(a) * 1.24, a, .7, 1.2, 1, .05); } lot(47, -38, 8);
  }
  const church = (x, z, f, W, D, H, sp) => { at(x, z, f); solid(W, D + 3, 0, .8); chapel(k, w, W, D, H, sp, '#50565b'); lot(x, z, 9); };
  church(103.9, -26.4, -.35, 7, 12, 4.6, 6); church(28, -36, -.15, 6.6, 10.5, 4.6, 7.5); // St. Mary Star of the Sea, and the Methodist church
  { const y = at(15, 18.4, 1.47), q = rng(911), p = world(15, 18.4, 1.47, 0, 3.8); solid(9.4, 7.4); walls(k, 9.4, 7.4, 4.4, '#f1ede3', 1); gable(k, 9.4, 7.4, 4.4, 2.6, '#f1ede3', 1, '#5a5550'); for (const s of [-2.3, 2.3]) { k.box(3.5, 3.5, .1, TRIM, s, 1.85, 3.72); for (let i = 0; i < 5; i++) k.box(3.1, .58, .08, '#a5352b', s, .5 + i * .63, 3.8); w.win(s, 2.4, 3.86, 0, 2.6, .5, 3, -1); glow(k, s, 3.8, 4.6, 7, .8, 1); } sign('FIRE DEPARTMENT', 4.6, .6, p[0], y + 4.1, p[1], 1.47, '#a5352b', '#f6f0dc'); for (const s of [-1, 1]) sash(k, w, s * 4.7, 2, 0, s * Math.PI / 2, .9, 1.3, q); lot(15, 18.4, 7); } // the fire station

  // everything else on the map keeps its real footprint
  const PAL = ['#f7f3ea', '#f7f3ea', '#f7f3ea', '#f2ede2', '#ece6d8', '#9b9184', '#8f8a80', '#a63d33', '#d9c489', '#8fa3a8', '#6f8069'], RF = ['#54565a', '#5d5550', '#454c55', '#6b5348'];
  for (const [x, z, a, b, t, n] of HB.buildings) {
    if ((x < -60 || x > 120) && [-4.5, 0, 4.5].some(u => [-4.5, 0, 4.5].some(v => base(x + u, z + v) < .3))) continue; // the edges of town, where the mapped land runs out into the bay
    if (z > 28 && x > -18 && x < 68 || lots.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + 1)) continue; const long = a > b, W = Math.max(3.6, Math.min(a, b) * 1.15), D = Math.max(4.6, Math.max(a, b) * 1.1), f = long ? -t + Math.PI / 2 : -t, ferry = /Ferry/.test(n), sm = ferry ? .72 : 1;
    at(x, z, Math.cos(f) < 0 ? f + Math.PI : f); const shore = z > 30 || ferry; cottage(k, w, W * sm, D * sm, ferry ? 4.4 : shore ? 3.2 : W > 6 ? 4.6 : 3.2 + (r() < .45 ? 2 : 0), ferry ? '#e8e6dd' : shore ? ['#a2978a', '#a63d33', '#8c8478'][Math.floor(r() * 3)] : PAL[Math.floor(r() * PAL.length)], RF[Math.floor(r() * 4)], { pitch: Math.min(.5, 3.6 / W), plain: shore, kind: shore && !ferry ? 2 : 0 }); r(); lot(x, z, Math.hypot(W, D) / 2 + .5);
  }
  // ---------- Places to go ashore ----------
  const plot = (tx, tz, W, D) => { // nearest open ground beside a street, facing it
    for (let q = 0; q < 70; q += 1.5) for (let a = 0; a < 6.28; a += q ? Math.min(1, 2 / q) : 7) {
      const x = tx + Math.cos(a) * q, z = tz + Math.sin(a) * q; let bd = 1e9, bp = null; for (const R of HB.roads) for (const p of R) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; bp = p; } }
      if (bd < D / 2 + HW + 1 || bd > D / 2 + HW + 6 || z > 27 && x > -18 && x < 9) continue; const f = Math.atan2(bp[0] - x, bp[1] - z), h = []; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const u = i * W / 2, v = j * D / 2, px = x + Math.cos(f) * u + Math.sin(f) * v, pz = z - Math.sin(f) * u + Math.cos(f) * v; h.push(base(px, pz)); if (HB.roads.some(R => R.some(p => Math.hypot(p[0] - px, p[1] - pz) < HW + .8))) h.push(-9); }
      const fx = x + Math.sin(f) * (D / 2 + HW + 5), fz = z + Math.cos(f) * (D / 2 + HW + 5), far = [x + Math.sin(f) * (D / 2 + 13), z + Math.cos(f) * (D / 2 + 13)], fh = [-1, 0, 1].map(i => base(x + Math.cos(f) * i * W / 2 + Math.sin(f) * (D / 2 + 1), z - Math.sin(f) * i * W / 2 + Math.cos(f) * (D / 2 + 1)));
      if (lots.some(l => Math.hypot(l[0] - fx, l[1] - fz) < l[2] + 2.5 || W > 6 && Math.hypot(l[0] - far[0], l[1] - far[1]) < l[2] + 1) || Math.max(...fh) - Math.min(...fh) > 1 || Math.min(...h) < Math.max(...fh) - 1.6 || Math.max(...h) - Math.max(...fh) > 1.8) continue; if (Math.min(...h) < 1.7 || lots.some(l => Math.hypot(l[0] - x, l[1] - z) < l[2] * .85 + Math.min(W, D) * .55)) continue; lot(x, z, Math.hypot(W, D) / 2); return [x, z, f, Math.max(...fh) + .05];
    } return null; };
  const place = (id, name, x, z, f, b, a) => { const p = world(x, z, f, a || 0, b); shore.places.push({ id, name, x: p[0], z: p[1], f, bx: wx_(x), bz: wz_(z) }); };
  const board = (p, y, text, w, h, up, out, bg, fg) => { const q = world(p[0], p[1], p[2], 0, out); sign(text, w, h, q[0], y + up, q[1], p[2], bg, fg); };
  { const p = plot(40, 0, 8.6, 7.4); if (p) { const y = at(...p), W = 7.4, D = 7, c = '#c4b48c', q = rng(50), F = D / 2 + .3; // the trading post, after the false-front stores in the old photographs
    solid(W, D + .8); walls(k, W, D, 5, c, 1); gable(k, W, D - .8, 5, 2.1, c, 1, '#55565a', 0, -.45); k.as(1).box(W + .1, 7.7, .5, c, 0, 3.85, D / 2 + .05).as(0); for (const s of [-1, 1]) k.box(.24, 7.6, .56, TRIM, s * (W / 2 - .05), 3.8, D / 2 + .06);
    k.box(W + .5, .22, .9, TRIM, 0, 7.75, D / 2 + .15).box(W + .8, .14, 1.1, TRIM, 0, 7.93, D / 2 + .2); for (let i = 0; i <= 10; i++) k.box(.13, .36, .3, TRIM, (i / 10 - .5) * W, 7.45, F + .12); for (let i = 0; i < 3; i++) sash(k, w, (i - 1) * 2.2, 4.75, F, 0, .82, 1.3, q);
    shopfront(k, w, W - .5, F, 2.75, '#234f43', -1); porch(k, 0, F + .05, W, 2, 3.1, '#55565a', 4); board(p, y, 'TRADING POST', 5.6, .9, 6.55, F + .04, '#234f43', '#f3e6c4'); for (const s of [-2, 2]) { k.box(.06, .06, .8, '#22272b', s, 7.25, F + .4).cyl(.13, .22, .2, 8, '#22272b', s, 7.2, F + .8); glow(k, s, 7, F + .8, 5, .6); }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) sash(k, w, s * W / 2, 4, -2.3 + i * 2.1, s * Math.PI / 2, .8, 1.2, q);
    for (const s of [-1, 1]) { k.box(.08, .1, 6.4, '#6b5a45', s * (W / 2 + .06), 2.75, -.2); for (let i = 0; i < 13; i++) { const h = ['#d9622e', '#4f9c90', '#d9b23a', '#a5352b', '#efe8d6', '#34566d', '#6f8a4a'][Math.floor(q() * 7)], u = s * (W / 2 + .2), v = 2.2 - q() * .35, e = -3.2 + i * .5; k.cyl(.13, .15, .5, 8, h, u, v, e).cyl(.15, .06, .16, 8, '#efe8d6', u, v - .32, e).cyl(.025, .025, .5, 4, '#8a6f4e', u, v + .4, e); } }
    for (const [x, z] of [[-3.1, F + .75], [3.1, F + .7]]) { k.as(5).cyl(.34, .3, .8, 12, '#7d6143', x, .7, z).as(0).cyl(.36, .36, .06, 12, '#3a3d3f', x, .95, z).cyl(.36, .36, .06, 12, '#3a3d3f', x, .5, z); } k.as(5).box(1.6, .1, .45, '#8a6f4e', -1.9, .78, F + .5).as(0); for (const [a, h] of [[0, 0], [1.05, 0], [.5, .62]]) trapModel(k, 4.6 + a, .1 + h, 1.4); place('shop', 'the Trading Post', p[0], p[1], p[2], F + 2.7); } }
  place('cafe', 'the Harbor Cafe', -32.4, -23, .22, 8.6);
  { const p = plot(24, -6, 4.2, 4.2); if (p) { at(...p); k.as(4).box(3.8, 1.3, 3.8, '#b9a79b', 0, .1, 0).box(4.3, .5, 4.3, '#a99a8f', 0, -.3, 0).as(0); larry(k); solid(3.8, 3.8); place('lobster', 'Big Larry, the world’s third-largest lobster', p[0], p[1], p[2], 3.4); } }
  { // crate racing, off the end of your own wharf
    const x = 50, z = 40.5; at(x, z, 0, 2.65); k.box(3, 1.1, 1.2, '#1f7480', 0, .55, -2).box(3.3, .14, 1.5, '#f8f0dd', 0, 1.15, -2).box(.14, 3.6, .14, '#f8f0dd', -1.5, 1.8, -2.4).box(.14, 3.6, .14, '#f8f0dd', 1.5, 1.8, -2.4); for (let i = 0; i < 5; i++) k.box(.68, .1, 2, i % 2 ? '#f8f0dd' : '#e0481a', -1.36 + i * .68, 3.6, -2, 0, .2); solid(3.2, 1.6, 0, -2);
    const p = world(x, z, 0, 0, -1.3); sign('CRATE RACE', 3, .75, p[0], 5.7, p[1], 0, '#e0481a', '#f8f0dd'); for (let i = 0; i < 11; i++) k.box(.42, .5, .03, ['#e0481a', '#f2c230', '#35b6a4', '#f8f0dd'][i % 4], -7 + i * 1.3, 4.4 - Math.sin(i / 10 * 3.14) * .7, -2.6); place('crates', 'the lobster-crate race', x, z, 0, 1.2);
    const c = new Kit(); c.box(1.5, .7, 1, '#8a9a4c', 0, 0, 0); for (let i = -1; i <= 1; i++) c.box(1.54, .1, .16, '#6f7c3a', 0, .32, i * .34); crateLine = new T.InstancedMesh(c.geo(), MAT, 16); crateLine.castShadow = true; scene.add(crateLine);
  }
  { const f = .32 + Math.PI / 2; place('opera', 'the Opera House', -84, -6, f, 11.6, -1); shore.places[shore.places.length - 1].view = .32 + .6; } place('library', 'the library', 4.5, -23, -.1, 7.2);
  // streets, and white houses stepping up the hill beside them
  const road = new Kit();
  for (const R of HB.roads) for (let i = 0; i < R.length - 1; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * 1.35, nz = (bx - ax) / L * 1.35;
    if (r() < .5) for (const s of [-1, 1]) { const x = (ax + bx) / 2 + nx / 1.35 * s * (HW + 5.8) + (r() - .5), z = (az + bz) / 2 + nz / 1.35 * s * (HW + 5.8), h = base(x, z); if (h < 2.2 || r() < .25 || lots.length > 150 || x > -62 && x < 46 && z > -32 || z > 28 && x > -20 && x < 70 || lots.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + 3.2) || HB.roads.some(R2 => R2.some(p => Math.hypot(p[0] - x, p[1] - z) < HW + 4.6))) continue;
      const W = 4 + r() * 1.6, D = 5.4 + r() * 2.4; let f = Math.atan2(-nx * s, -nz * s); at(x, z, f + (r() < .4 ? Math.PI / 2 : 0)); cottage(k, w, W, D, r() < .5 ? 5 : 3.4, PAL[Math.floor(r() * PAL.length)], RF[Math.floor(r() * 4)], {}); r(); lot(x, z, 4.6); }
  }
  k.m = w.m = null; road.as(7);
  { const poles = []; for (const R of HB.roads) {
    const P = []; for (let i = 0; i < R.length - 1; i++) { const [ax, az] = R[i], [bx, bz] = R[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5)); for (let j = 0; j < n; j++) P.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]); } P.push(R[R.length - 1]);
    const join = [0, 0]; [P[0], P[P.length - 1]].forEach((e, side) => { let b = null, bd = 9; for (const Q of HB.roads) if (Q !== R) for (const q of Q) { const d = Math.hypot(q[0] - e[0], q[1] - e[1]); if (d < bd) { bd = d; b = q; } } if (!b) return; join[side] = 1; const n = Math.ceil(bd / 1.5); for (let j = 1; j <= n; j++) { const v = [e[0] + (b[0] - e[0]) * j / n, e[1] + (b[1] - e[1]) * j / n]; side ? P.push(v) : P.unshift(v); worn.push([wx_(v[0]), wz_(v[1]), HW + .2]); } });
    const wet = q => base(q[0], q[1]) < .7; while (P.length > 6 && !join[1] && wet(P[P.length - 1])) P.pop(); while (P.length > 6 && !join[0] && wet(P[0])) P.shift(); // a road stops at the shore
    const S = P.map((_, i) => { let x = 0, z = 0, c = 0; for (let j = Math.max(0, i - 2); j <= Math.min(P.length - 1, i + 2); j++) { x += P[j][0]; z += P[j][1]; c++; } return i && i < P.length - 1 ? [x / c, z / c] : P[i]; });
    const E = S.map((p, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; return [-1, 0, 1].map(s => { const x = p[0] + nx * s * HW, z = p[1] + nz * s * HW; return [wx_(x), Math.max(1.5, base(x, z), base(p[0], p[1]) - .1) + .2 - (i < 3 && !join[0] ? (3 - i) * .12 : 0) - (i > S.length - 4 && !join[1] ? (i - S.length + 4) * .12 : 0) + (s ? 0 : .04), wz_(z)]; }).concat([[nx, nz]]); });
    for (let i = 0; i < E.length - 1; i++) for (let s = 0; s < 2; s++) { road.quad(E[i][s + 1], E[i][s], E[i + 1][s], E[i + 1][s + 1], '#66645f'); shore.paved.push([E[i][s + 1], E[i][s], E[i + 1][s], E[i + 1][s + 1]]); const o = s * 2, dn = v => [v[0], v[1] - .9, v[2]]; road.quad(E[i][o], dn(E[i][o]), dn(E[i + 1][o]), E[i + 1][o], '#7b766c'); }
    let last = null, run = 0; for (let i = 3; i < S.length - 2; i++) { const [nx, nz] = E[i][3]; for (const s of [1, -1]) { const x = S[i][0] + nx * s * (HW + .5), z = S[i][1] + nz * s * (HW + .5), h = base(x, z); if (x < -120 || x > 125 || z < -80 || h < 1.8 || poles.some(q => Math.hypot(q[0] - x, q[1] - z) < 15) || shore.solids.some(q => Math.abs(wx_(x) - q.x) < q.r && Math.abs(wz_(z) - q.z) < q.r && Math.hypot(wx_(x) - q.x, wz_(z) - q.z) < Math.min(q.w, q.d) + 1.5) || shore.places.some(q => Math.hypot(q.x - wx_(x), q.z - wz_(z)) < 3) || HB.roads.some(Q => Q.some(p => Math.hypot(p[0] - x, p[1] - z) < HW + .2))) continue; poles.push([x, z, nx * -s, nz * -s, h]); break; } }
  }
    const wire = []; poles.forEach(([x, z, nx, nz, h], i) => { const X = wx_(x), Z = wz_(z), a = Math.atan2(nx, nz); k.as(5).cyl(.1, .15, 9.4, 7, '#75685a', X, h + 4.3, Z).as(0).box(1.7, .12, .1, '#6a5d50', X, h + 8.3, Z, a); if (i % 3 === 0) k.cyl(.2, .2, .6, 8, '#9aa0a0', X + nx * -.3, h + 7.2, Z + nz * -.3);
      k.box(.05, .05, 1.5, '#8c9298', X + nx * .75, h + 6.3, Z + nz * .75, a).box(.26, .12, .5, '#8c9298', X + nx * 1.5, h + 6.26, Z + nz * 1.5, a); glow(k, X + nx * 1.5, h + 6.1, Z + nz * 1.5, 13, .95);
      let best = null, bd = 27; for (let j = 0; j < i; j++) { const q = poles[j], d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = q; } } if (best) for (const o of [-.7, .7]) { const A = [X + nz * o, h + 8.4, Z - nx * o], B = [wx_(best[0]) + best[3] * o, best[4] + 8.4, wz_(best[1]) - best[2] * o]; for (let t = 0; t < 8; t++) for (const e of [t / 8, (t + 1) / 8]) wire.push(lerp(A[0], B[0], e), lerp(A[1], B[1], e) - bd * .11 * e * (1 - e), lerp(A[2], B[2], e)); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(wire, 3)); const m = new T.LineBasicMaterial({ color: '#24282b', transparent: true, opacity: .55, fog: true, depthWrite: false });
    // a line is never thinner than a pixel, so far-off wires have to fade or they scribble over the town
    m.onBeforeCompile = q => { q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvFar = -mvPosition.z;'); q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1. - smoothstep(22., 95., vFar);\nif (diffuseColor.a < .01) discard;'); };
    near.add(new T.LineSegments(g, m));
    const p = G.PORTS.stonington; for (const [x, z, h] of [[-9, 24, 2.97], [-9, 6, 2.97], [-20, -4, 2.67], [6, -4, 2.67], [30, -4, 2.67]]) { k.cyl(.07, .09, 3.8, 6, '#4a4f52', p.sx + x - 1.2, h + 1.9, p.sz + z).box(.7, .06, .06, '#4a4f52', p.sx + x - .9, h + 3.8, p.sz + z).cyl(.1, .26, .22, 10, '#2d4a3d', p.sx + x - .6, h + 3.7, p.sz + z); glow(k, p.sx + x - .6, h + 3.5, p.sz + z, 9.5, 1); }
    for (const [x, z] of [[-52, 27], [-38, 38], [-6, 24], [-6, 34], [97, 60]]) glow(k, wx_(x), 5.6, wz_(z), 10, .8);
  }
  // cut-granite seawall along the downtown shore
  for (let x = -100; x < 36; x += 2) for (let z = -24; z < 40; z += 2) { const h = base(x, z); if (h < .2 || h > 1.9) continue; const gx = base(x + 2, z) - base(x - 2, z), gz = base(x, z + 2) - base(x, z - 2); if (Math.hypot(gx, gz) < .5 || r() < .35) continue; const f = Math.atan2(-gx, -gz); k.as(8).box(2.5, 1.5 + r() * .5, 1.1, ['#b9aca1', '#a99c92', '#c4aea2'][Math.floor(r() * 3)], wx_(x), .9, wz_(z), f); }
  k.as(0);
  { // the Fish Pier
    const P = HB.piers.find(p => /Fish/.test(p.n)).p, [a, b, c, d] = [P[0], P[2], P[3], P[5]].map(q => [wx_(q[0]), wz_(q[1])]), y = 2.7, wood = '#94846e', cx = -45, cz = 33.5, f = -.645;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.m = w.m = new T.Matrix4().makeRotationY(f).setPosition(wx_(cx), 0, wz_(cz));
    deck(wx_(cx), wz_(cz), f, L + 2, 11, y); solid(15, 5.2, -2, -1.6); k.as(5).box(L + 2, .5, 11, '#a39a8c', 0, y - .25, 0).as(0); for (let i = 0; i <= 9; i++) for (const s of [-5, 5]) k.cyl(.3, .36, 8, 6, '#5d4f40', -L / 2 + i * L / 9, -1.6, s);
    k.as(1).box(15, 4, 5, '#dfe0da', -2, y + 2, -1.6).as(3).roof(5.8, 1.6, 15.8, '#4f6f7f', -2, y + 4, -1.6, Math.PI / 2).as(0); for (let i = 0; i < 3; i++) w.win(-5.6 + i * 3.6, y + 2.4, .94, 0, .9, 1.2, 1, .1); for (let i = 0; i < 4; i++) k.box(2.2, 2.6, .12, '#5f7f8c', -7.4 + i * 3.6, y + 1.4, .96); for (const x of [8, 13]) k.box(.24, 5, .24, '#d9a52e', x, y + 2.5, 4.6).box(.2, .2, 3.4, '#d9a52e', x, y + 4.9, 5.8);
    for (let i = 0; i < 14; i++) k.box(1.2, .9, .9, ['#3b6fa0', '#8c9298', '#d06a2e'][i % 3], 7.5 + (i % 5) * 1.5, y + .5 + Math.floor(i / 5) * .95, -2.4); for (let i = 0; i < 2; i++) { const x = -11 - i * 0, z = 2.6 - i * 5; k.box(4.6, 1, 1.9, ['#a63d33', '#34566d'][i], x, y + .9, z).box(1.6, .9, 1.8, ['#a63d33', '#34566d'][i], x + .5, y + 1.8, z); } k.m = w.m = null;
  }
  for (const [x, z, L, f, back] of [[-6, 29, 17, .25, 0], [97, 63, 14, .5, 11.5]]) { // public dock, ferry landing. back: how much farther it runs to reach the ledge
    k.m = new T.Matrix4().makeRotationY(f).setPosition(wx_(x), 0, wz_(z)); const D = L + back, s = Math.sin(f), c = Math.cos(f), n = Math.round(D / 4), out = (d, w, l, y) => deck(wx_(x + s * d), wz_(z + c * d), f, w, l, y);
    k.as(5).box(3, .4, D, '#9a8a74', 0, 2.3, -back / 2).as(0); out(-back / 2, 3, D, 2.5); for (const e of [-1.42, 1.42]) k.box(.16, .14, D, '#7b6c58', e, 2.56, -back / 2); for (let i = 0; i < n; i++) for (const e of [-1.3, 1.3]) k.cyl(.22, .26, 7, 6, '#5d4f40', e, -1.2, -L / 2 - back + 1 + i * (D - 2) / (n - 1)); k.box(3.4, .5, 6, '#b7a78e', 3.6, .3, L / 2 - 3);
    if (back) { const e = -L / 2 - back; k.as(4).box(3.8, 2.2, 2.4, '#b9a79b', 0, 1, e + .6).box(3.4, 1.6, 1.7, '#a99a8f', 0, 1.4, e - .8).as(0); out(e - .8, 3.4, 1.7, 2.2); } k.m = null; // cut granite where it meets the shore, and a step down
  }
  { // the Stonecutter, bronze on tiers of granite beside the landing
    let s = null; for (let q = 0; q < 26 && !s; q += 2) for (let a = 0; a < 6.3 && !s; a += .5) { const x = -36 + Math.cos(a) * q, z = 11 + Math.sin(a) * q; if (base(x, z) > 1.9 && !lots.some(l => Math.hypot(l[0] - x, l[1] - z) < l[2] + 1.6)) s = [x, z]; }
    if (s) { at(s[0], s[1], .5); const g = '#c4aea2', b = '#5b4a32'; k.box(4.4, 1.2, 4.4, g, 0, 0, 0).box(3.2, .8, 3.2, '#b9a398', 0, 1, 0).box(2.1, 1, 2.1, g, 0, 1.9, 0).box(.9, .8, .7, '#b9a398', -.5, 2.8, .9); { const q = new L.Soft(); q.mono = b; q.m = k.m; L.pose(q, { coat: b, hat: 'cap', legs: b, hair: b, beard: 1 }, 0, 2.4, 0, 0, { s: 1.25, arms: [-.7, -2.1], legs: [-.15, .15], nod: .15 }); near.add(q.mesh()); } k.m = w.m = null; lot(...s, 4); }
  }
  { // Crotch Island: stepped quarry walls, waste-rock piles, a derrick and the stone wharf
    const i = G.NAMED.find(q => q.n === 'Crotch Island'), y = Math.max(2, G.height(i.x, i.z)), c = ['#d6b3a3', '#c9a594', '#dcc0b1', '#bfa092'];
    k.as(8).box(24, 3, 20, '#cbb0a2', i.x, y - 1.3, i.z); for (let q = 0; q < 4; q++) { const H = 1.9 * (q + 1); k.box(22 - q * 2.5, H, 4, c[q], i.x - 1 - q * 1.2, y + H / 2, i.z - 1.5 - q * 2.6).box(3.4, H, 15 - q * 2, c[(q + 1) % 4], i.x - 4.5 - q * 2.6, y + H / 2, i.z + 2 - q * 1.5); }
    for (let q = 0; q < 70; q++) { const a = r() * 6.28, d = 5 * Math.sqrt(r()), s = .7 + r() * 1.5; k.box(s * 1.5, s, s, c[q % 4], i.x + 11 + Math.cos(a) * d, y - .4 + (5 - d) * .75 * r(), i.z + 6 + Math.sin(a) * d * .8, r() * 3, r(), r() * .6); } for (let q = 0; q < 12; q++) k.box(2.6, 1.3, 1.5, c[q % 4], i.x - 3 + (q % 4) * 3, y + .9 + Math.floor(q / 8) * 1.3, i.z + 5.5 + (Math.floor(q / 4) % 2) * 2.4, r() * .1);
    k.as(0); const bar = (a, b, t, col) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(t, t, d.length(), 5); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); k.add(g, col, ...A.add(B).multiplyScalar(.5).toArray()); };
    const m = [i.x + 4, y, i.z + 2], top = [m[0], y + 17, m[2]]; bar(m, top, .24, '#6d5a47'); bar([m[0], y + 1.4, m[2]], [m[0] + 11, y + 12.5, m[2] + 7], .19, '#6d5a47'); bar(top, [m[0] + 11, y + 12.5, m[2] + 7], .05, '#33383d'); bar([m[0] + 11, y + 12.5, m[2] + 7], [m[0] + 11, y + 5, m[2] + 7], .05, '#33383d'); k.box(2.4, 1.3, 1.5, c[0], m[0] + 11, y + 4.4, m[2] + 7); for (const [a, b] of [[-14, 6], [-8, -13], [9, -12], [14, 1]]) bar(top, [m[0] + a, y + .3, m[2] + b], .04, '#4a4f52');
    k.box(3.4, 2, 5, '#e0a52b', i.x + 1, y + 1.2, i.z + 10.5).box(1.8, 1.6, 1.8, '#e0a52b', i.x + 1, y + 2.8, i.z + 9.6);
  }
  // what people leave out: pickups by the road, and traps, laundry, gardens and old dories behind the houses
  const q8 = rng(4242), put = [], onRoad = (x, z, d) => HB.roads.some(R => R.some((p, i) => { const q = R[i + 1]; if (!q) return Math.hypot(p[0] - x, p[1] - z) < d; const t = clamp(((x - p[0]) * (q[0] - p[0]) + (z - p[1]) * (q[1] - p[1])) / ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 || 1), 0, 1); return Math.hypot(p[0] + (q[0] - p[0]) * t - x, p[1] + (q[1] - p[1]) * t - z) < d; }));
  const walled = (x, z, d) => shore.solids.some(s => { const a = wx_(x) - s.x, b = wz_(z) - s.z; return Math.abs(a * s.c - b * s.s) < s.w + d && Math.abs(a * s.s + b * s.c) < s.d + d; }), open_ = (x, z, d, slope) => { const h = base(x, z); return h > 2.1 && !walled(x, z, d) && !onRoad(x, z, d + HW + .3) && !put.some(p => Math.hypot(p[0] - x, p[1] - z) < p[2] + d + .5) && !shore.places.some(p => Math.hypot(p.x - wx_(x), p.z - wz_(z)) < d + 3.2) && [0, 1.57, 3.14, 4.71].every(a => Math.abs(base(x + Math.cos(a) * d, z + Math.sin(a) * d) - h) < d * slope); };
  const leave = (id, x, z, f, d, sw, sd) => { at(x, z, f); const s = L.YARD[id](k, w, q8); if (s) near.add(s.mesh()); if (sw) solid(sw, sd); left.push([id, wx_(x), base(x, z), wz_(z), f]); put.push([x, z, d]); worn.push([wx_(x), wz_(z), d * .62]); };
  { let n = 0; for (const R of HB.roads) for (let i = 1; i < R.length - 1 && n < 13; i++) { const [ax, az] = R[i], [bx, bz] = R[i + 1], l = Math.hypot(bx - ax, bz - az) || 1; if (l < .5 || Math.abs(ax) > 125 || ax > -62 && ax < 46 && az > -32) continue; for (const e of [1, -1]) { const x = (ax + bx) / 2 - (bz - az) / l * (HW + 1.2) * e, z = (az + bz) / 2 + (bx - ax) / l * (HW + 1.2) * e, h = base(x, z); if (h < 2.1 || walled(x, z, 1.5) || onRoad(x, z, HW + 1) || put.some(p => Math.hypot(p[0] - x, p[1] - z) < 17) || shore.places.some(p => Math.hypot(p.x - wx_(x), p.z - wz_(z)) < 7)) continue; const f = Math.atan2(bx - ax, bz - az) + (q8() < .5 ? Math.PI : 0), s = Math.sin(f), c = Math.cos(f), g = [2, -2].map(v => base(x + s * v, z + c * v)), cr = [1, -1].map(v => base(x + c * v, z - s * v)); if (Math.abs(g[0] - g[1]) > 1.3 || Math.abs(cr[0] - cr[1]) > .7) continue; at(x, z, f, (g[0] + g[1]) / 2 + .03); k.m.multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(-Math.atan2(g[0] - g[1], 4), 0, Math.atan2(cr[0] - cr[1], 2)))); L.YARD.truck(k, w, q8); solid(2.1, 4.9); left.push(['truck', wx_(x), h, wz_(z), f]); put.push([x, z, 2.6]); worn.push([wx_(x), wz_(z), 1.7]); n++; break; } }
    const kinds = [['traps', 1.7, .3, 3, 1.4], ['laundry', 2.3, .24, 0, 0], ['garden', 2.3, .16, 0, 0], ['wood', 1.7, .3, 2.8, 1], ['dory', 1.9, .22, 1.8, 4], ['chairs', 1.3, .24, 0, 0], ['traps', 1.7, .3, 3, 1.4]]; let c = 0;
    for (const [lx, lz, lr] of lots.slice()) { if (Math.abs(lx) > 130 || q8() < .22) continue; const [id, d, sl, sw, sd] = kinds[c % kinds.length], a0 = q8() * 6.28; for (let i = 0; i < 14; i++) { const a = a0 + i * .45, e = lr * .75 + d + .3 + (i % 3) * .7, x = lx + Math.cos(a) * e, z = lz + Math.sin(a) * e; if (!open_(x, z, d, sl)) continue; leave(id, x, z, Math.atan2(x - lx, z - lz), d, sw, sd); c++; break; } }
  }
  k.m = w.m = null; const m = k.mesh(), rm = road.mesh(MAT, false); near.add(rm, blocks(m), blocks(w.mesh(GLASS, false)));
  { // gulls: on the ridgepoles, and one to a piling
    const s = new L.Soft(), ray = new T.Raycaster(), dn = new T.Vector3(0, -1, 0); m.updateMatrixWorld(); lots.filter((_, i) => i % 6 === 2).slice(0, 11).forEach(([x, z], i) => { ray.set(new T.Vector3(wx_(x), 60, wz_(z)), dn); const h = ray.intersectObject(m)[0]; if (h && h.point.y > base(x, z) + 3) L.gull(s, h.point.x, h.point.y - .03, h.point.z, i * 2.1); }); const p = G.PORTS.stonington; for (const [a, b] of [[-10.2, 24], [-5.8, 12], [-10.2, 0]]) L.gull(s, p.sx + a, 3.4, p.sz + b, a + b); near.add(s.mesh());
  }
  { const b = boatModel(2, '#2f6f8a', '#e0862e', true, 'Mink'); b.g.position.set(wx_(103), .3, wz_(63)); b.g.rotation.y = .5; scene.add(b.g); } // the Isle au Haut mail boat
  { // lobster boats on their moorings
    const trims = ['#2f4f6b', '#9c3a30', '#2f5f4a']; moored = []; trims.forEach((t, v) => { const b = boatModel(1, t, null), mine = G.MOORED.filter((_, i) => i % 3 === v), c = ['#ffffff', '#fbf6ea', '#e6eef0', '#f3f3e6', '#fff1e6']; scene.remove(b.g);
      b.g.children.slice(0, 3).forEach(q => { const j = q.geometry.attributes.wn ? 1 : 0; const m = new T.InstancedMesh(q.geometry, q.material, mine.length); m.castShadow = !j; m.receiveShadow = true; m.frustumCulled = false; if (!j) mine.forEach((_, i) => m.setColorAt(i, C(c[(i + v) % 5]))); if (j && v) { const a = q.geometry.attributes.wn; for (let i = 0; i < a.count; i++) a.setZ(i, .9); } m.userData.boats = mine; scene.add(m); moored.push(m); }); });
  }
}
function swing(wind) { // boats ride to their moorings
  if (moored.length) { const c = cam.position, one = moored.filter(m => !m.geometry.attributes.wn && m.castShadow); moored.seen = []; one.filter((m, i) => i % 2 === 0).forEach(m => m.userData.boats.forEach(b => { const d = Math.hypot(b.x - c.x, b.z - c.z); if (d < 75) moored.seen.push({ info: { L: 10.6 * (.84 + (b.k * 5 % 4) * .06) }, x: b.x, z: b.z, a: b.a + Math.sin(time * .11 + b.k) * .22, v: 0, d }); })); }
  for (const m of moored) { m.userData.boats.forEach((b, n) => { const i = b.k, x = b.x, z = b.z, a = b.a + Math.sin(time * .11 + i) * .22; dummy.position.set(x, wave(x, z) * .8 - .05, z); dummy.rotation.set(Math.sin(time * 1.1 + i * 2) * .03, a, Math.sin(time * .9 + i) * .05); dummy.scale.setScalar(.84 + (i * 5 % 4) * .06); dummy.updateMatrix(); m.setMatrixAt(n, dummy.matrix); }); m.instanceMatrix.needsUpdate = true; }
}

const firm = (x, z, d, h) => { let lo = 99, hi = -99; for (let a = 0; a < 6.2; a += .785) { const q = G.height(x + Math.cos(a) * d, z + Math.sin(a) * d); lo = Math.min(lo, q); hi = Math.max(hi, q); } return lo > 1 && h - lo < 2.6 && hi - h < 2.4; }; // dry, and level enough for a foundation
function makeTowns() {
  for (const p of [G.PORTS.stonington]) {
    const k = new Kit(), w = new Kit(1), r = rng(G.hash(p.id)), [dx, dz] = p.dir, spots = []; const at = (al, si) => [p.sx + dx * al - dz * si, p.sz + dz * al + dx * si], ry = Math.atan2(dx, dz);
    for (let i = 0; i < 2000 && spots.length < p.houses / 3; i++) {
      const row = Math.floor(r() * 7), al = -16 - row * 13 - r() * 3, si = (r() - .5) * 190; const [x, z] = at(al, si), h = G.height(x, z);
      if (h < 1.6 || h > 24 || Math.abs(si) < 5 || spots.some(q => Math.hypot(q[0] - x, q[1] - z) < 10.5) || !firm(x, z, 5, h) ) continue;
      spots.push([x, z]); house(k, w, x, h, z, ry + (r() - .5) * .3, r, row === 0 && r() < .5);
    }
    if (p.id === 'stonington') pier(k, p);
    scene.add(k.mesh(), w.mesh(GLASS, false));
  }
}
function makeHarbors() { // game/harbors.js builds the other four towns with these tools
  let g; Object.assign(towns, window.Harbors({ Kit, MAT, GLASS, L, TRIM, STONE, walls, gable, sash, door, porch, stack, cottage, shopfront, chapel, sign, disc, glow, solid, deck, blocks, pier, beacon, scene: { add: (...m) => scene.add(...m) },
    use(site, k) { if (stage) stage.userData.id = site.id; shore = site; kitNow = k; stage = g = new T.Group(); scene.add(g); site.signs = g; }, far(v) { far_ = v; } })); shore = HOME; stage = null;
}
function pier(k, p, w0, w1) { // w0 to w1: how far the wharf runs either side
  if (w0 === undefined) { w0 = -27; w1 = 35; }
  const ry = Math.atan2(p.dir[0], p.dir[1]); k.m = new T.Matrix4().makeRotationY(ry).setPosition(p.sx, 0, p.sz);
  k.as(5).box(5, .5, 46, '#a39684', -8, 2.6, 8); for (let z = -12; z < 31; z += 1.6) k.box(5.1, .12, .12, '#7b6c58', -8, 2.9, z);
  for (let z = 0; z <= 30; z += 6) for (const x of [-10.2, -5.8]) k.cyl(.28, .34, 16, 6, '#5d4f40', x, -4.6, z);
  k.box(w1 - w0, .5, 11, '#a09380', (w0 + w1) / 2, 2.4, -7); for (let x = w0 + 1; x < w1; x += 6) k.cyl(.3, .34, 9, 6, '#5d4f40', x, -1.8, -2.2);
  k.as(0); for (let i = 0; i < 9; i++) trapModel(k, -9.6 + (i % 2) * 1.2, 3.25 + Math.floor(i / 4) * .7, 16 + (i % 4) * 2.2, ['#e9b824', '#3f9a62', '#e9b824', '#d8602e'][i % 4]); k.box(.18, 6, .18, '#6d5f50', -5.6, 5.6, 29).box(3.4, .14, .14, '#6d5f50', -4.2, 8.4, 29);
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
  const shore = HOME, p = G.PORTS.stonington, k = new Kit(), w = new Kit(1), g = new T.Group(), B = S.build; g.position.set(p.sx, 2.65, p.sz);
  shore.wharf.length = 0; const shed = (x, z, W, H, D, wall, roof, trim) => { shore.wharf.push({ x: p.sx + x, z: p.sz + z, s: 0, c: 1, w: W / 2, d: D / 2, r: Math.hypot(W, D) / 2 + 1, y: 8 }); const q = rng(Math.round(x * 7 + z) + 500); k.as(2).box(W, H, D, wall, x, H / 2, z).as(0); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(.2, H, .2, TRIM, x + a * (W / 2 - .05), H / 2, z + b * (D / 2 - .05)); gable(k, W, D, H, W * .36, wall, 2, roof, x, z); k.box(1.9, 2.5, .1, TRIM, x, 1.25, z + D / 2 + .03).as(5).box(1.6, 2.3, .12, trim || '#5d4a3a', x, 1.15, z + D / 2 + .07).as(0); for (const s of [-1, 1]) { sash(k, w, x + s * W * .33, H * .58, z + D / 2, 0, .8, 1.1, q); sash(k, w, x + s * W / 2, H * .58, z, s * Math.PI / 2, .8, 1.1, q); } };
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
function larry(k) { // the roadside kind: fiberglass, rearing up, sun-faded on the shoulders
  const c = '#b8321f', d = '#8f2317', o = '#d9683a', e = (x, y, z, a, b, g, col, rx, rz) => k.add(new T.SphereGeometry(1, 18, 12).scale(a, b, g), col || c, x, y, z, rx, 0, rz), limb = (p, r, col) => { for (let i = 0; i < p.length - 1; i++) { const A = new T.Vector3(...p[i]), B = new T.Vector3(...p[i + 1]), v = B.clone().sub(A), t = i / (p.length - 1), g = new T.CylinderGeometry(r * (1 - t * .3), r * (1 - t * .15), v.length(), 9); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize())); k.add(g, col || c, ...A.clone().add(B).multiplyScalar(.5).toArray()); k.ball(r * (1.12 - t * .3), col || c, ...p[i + 1], 1); } };
  k.cyl(.16, .22, 3.4, 10, '#7f868a', 0, 2, -.7); e(0, 5.1, 0, .95, 1.75, .85); e(0, 6.5, .15, .6, .75, .55); e(0, 5.2, .32, .7, 1.4, .62, o); k.box(.05, 2.6, .05, d, 0, 5.3, -.86, 0, .05);
  for (let i = 0; i < 6; i++) { const y = 3.55 - i * .42, z = .05 + i * i * .035, r = .82 - i * .075; e(0, y, z, r, .3, .62 - i * .05, i % 2 ? c : '#a92c1b'); for (const s of [-1, 1]) e(s * r * .95, y - .1, z, .16, .24, .12, d, 0, s * .4); }
  for (let i = -2; i <= 2; i++) e(i * .42, .98 + Math.abs(i) * .1, 1.35, .27, .55, .1, i ? c : d, -.5, i * .38);
  for (const s of [-1, 1]) { limb([[s * .7, 6, .2], [s * 1.7, 6.3, .7], [s * 2.05, 7.3, .9], [s * 1.9, 8, .95]], .3); const big = s > 0 ? 1.15 : .95; e(s * 1.95, 8.8, .95, .62 * big, 1 * big, .36, c, 0, s * -.1); e(s * 2.25, 10, .95, .3 * big, .95 * big, .24, c, 0, s * .12); e(s * 1.5, 9.75, .95, .2 * big, .7 * big, .2, d, 0, s * -.32); for (let i = 0; i < 4; i++) k.ball(.08, '#e8d7bd', s * (1.95 - s * 0) - .02, 9.45 + i * .27, 1.02, 0);
    for (let i = 0; i < 4; i++) limb([[s * .75, 5.3 - i * .45, .35], [s * (1.75 + i * .06), 5.6 - i * .5, .9], [s * (2.15 + i * .05), 4.6 - i * .5, 1.35]], .11, i % 2 ? c : d);
    limb([[s * .22, 7, .5], [s * .7, 8.2, 1], [s * 1, 9.6, .7], [s * 1.1, 10.8, 0]], .06, d); limb([[s * .22, 6.9, .55], [s * .3, 7.25, .72]], .07, d); k.ball(.14, '#15191b', s * .3, 7.32, .75, 2); }
}
function lobsterModel(k) { // for the sign on the shack
  const c = '#d8351f'; k.ball(.6, c, 0, 0, 0, 1).ball(.5, c, 0, -.5, 0, 1); for (let i = 0; i < 4; i++) k.box(.8 - i * .12, .3, .5, c, 0, -.95 - i * .32, 0); for (const s of [-1, 1]) k.box(.4, .5, .2, c, s * .28, -2.3, 0, 0, 0, s * .5).box(.18, .9, .18, c, s * .8, .5, 0, 0, 0, -s * .8).ball(.42, c, s * 1.25, 1.15, 0, 0).box(.2, .7, .24, c, s * 1.1, 1.65, 0, 0, 0, s * .3).box(.26, .75, .24, c, s * 1.45, 1.65, 0, 0, 0, -s * .2);
}

// ---------- Boats ----------
function hull(k, L, Bm, top, stripe, white, N) { // one fair curve from keel to rail; the paint changes along it
  N = N || 34; const st = [], was = k.kind, red = '#7d2a24'; for (let i = 0; i <= N; i++) { const t = i / N, b = Bm / 2 * (t < .55 ? lerp(.86, 1, t / .55) : Math.pow(1 - ((t - .55) / .45) ** 2.1, .8)); st.push({ t, z: -L / 2 + t * L + (t > .9 ? (t - .9) * L * .35 : 0), b: Math.max(b, .03), y: top * (1 + .62 * t ** 2.6), k: -top * (.62 - .2 * t) * (t > .92 ? .35 : 1) }); }
  k.st = st; const rows = [], paint = []; for (const u of [0, .3, .62, 1]) rows.push(q => [q.b * .8 * Math.pow(u, .72), lerp(q.k, -.02, Math.pow(u, 1.25)), q.z]); paint.push(red, red, red); // under water
  for (const u of [.05, .13, .24, .38, .52, .68, .8, .91, 1]) { rows.push(q => [q.b * (.8 + .2 * Math.pow(u, .75)), lerp(-.02, q.y, u), q.z]); paint.push(u < .06 ? red : u < .14 ? '#26313a' : u < .7 ? white : stripe); }
  k.as(12); for (const s of [-1, 1]) for (let from = 0; from < rows.length - 1;) { let to = from; while (to < paint.length && paint[to] === paint[from]) to++; const P = rows.slice(from, to + 1).map(f => st.map(q => { const p = f(q); return [s * p[0], p[1], p[2]]; })); k.sheet(P, paint[from], s < 0); from = to; }
  for (const s of [-1, 1]) { const rail = (w, h, c, dx, dy, kd) => k.as(kd).loft(st.filter((q, i) => N < 20 || i % 2 === 0 || i > N - 6).map(q => [s * (q.b + dx), q.y + dy, q.z, w, h]), c, N < 20 ? 5 : 8); rail(.045, .045, '#cdbb95', .012, -.05, 5); rail(.035, .03, '#efe7d6', -.03, .03, 12); }
  const a = st[0]; k.as(12); k.sheet([[-1, -.5, 0, .5, 1].map(e => [e * a.b, a.y, a.z]), [-1, -.5, 0, .5, 1].map(e => [e * a.b * .9, a.y * .45, a.z - .03]), [-1, -.5, 0, .5, 1].map(e => [e * a.b * .8, -.02, a.z])], stripe, true); k.add(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-a.b * .8, 0, a.z, a.b * .8, 0, a.z, 0, a.k, a.z], 3)), red);
  const dk = top * .42, Q = (A, B, D, E, c) => k.quad(A, B, D, E, c); for (let i = 0; i < N; i++) { const p = st[i], q = st[i + 1], up = i / N > .62; k.as(up ? 12 : 15); Q([-p.b * .84, up ? p.y * .9 : dk, p.z], [-q.b * .84, up ? q.y * .9 : dk, q.z], [q.b * .84, up ? q.y * .9 : dk, q.z], [p.b * .84, up ? p.y * .9 : dk, p.z], up ? white : '#a39d8e'); k.as(12); for (const s of [-1, 1]) { Q([s * p.b * .84, p.y, p.z], [s * q.b * .84, q.y, q.z], [s * q.b, q.y, q.z], [s * p.b, p.y, p.z], '#efe7d6'); if (!up) Q([s * p.b * .84, dk, p.z], [s * q.b * .84, dk, q.z], [s * q.b * .84, q.y, q.z], [s * p.b * .84, p.y, p.z], '#d5cebd'); } }
  { let i = 0; while (i / N <= .62) i++; const p = st[i]; k.as(12); Q([-p.b * .84, dk, p.z], [p.b * .84, dk, p.z], [p.b * .84, p.y * .9, p.z], [-p.b * .84, p.y * .9, p.z], '#d5cebd'); }
  k.as(was); return dk;
}

function captain(coat, hat) { return L.figure({ coat, hat: hat === true ? 'souwester' : hat, legs: coat, bib: '#e09a18', oil: true, glove: '#e0692a', hair: '#4a3020', fine: true }); }
function lettering(text, w, h, bow) { // hand-lettered name, hailing port underneath
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const g = c.getContext('2d'), q = c.height; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const put = (t, y, f) => { g.font = f; g.lineWidth = q * .06; g.strokeStyle = 'rgba(20,28,34,.85)'; g.strokeText(t, 256, y, 490); g.fillStyle = '#fbf6e8'; g.fillText(t, 256, y, 490); };
  put(text, bow ? q * .5 : q * .36, `italic 700 ${q * (bow ? .62 : .46)}px Georgia,"Times New Roman",serif`); if (!bow) put('STONINGTON, MAINE', q * .8, `700 ${q * .2}px Arial,Helvetica,sans-serif`); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), airy(new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .6, depthWrite: false }))); m.renderOrder = 2; return m;
}
function bowName(text, st, L) { // painted along the painted band, up by the stem, bending with the planks
  const out = [], n = 14, t0 = .7, t1 = .9, len = (t1 - t0) * L; for (const e of [-1, 1]) { const m = lettering(text, len, len * .2, 1), p = [], uv = [], ix = []; for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n), f = t * (st.length - 1), a = st[Math.floor(f)], c = st[Math.min(st.length - 1, Math.floor(f) + 1)], w = f - Math.floor(f), b = lerp(a.b, c.b, w), top = lerp(a.y, c.y, w), z = lerp(a.z, c.z, w), h = len * .2; for (let j = 0; j <= 3; j++) { const y = top - .06 - h * (1 - j / 3), u = clamp((y + .02) / (top + .02), 0, 1); p.push(e * (b * (.8 + .2 * Math.pow(u, .75)) + .022), y, z); uv.push(e > 0 ? 1 - i / n : i / n, j / 3); } } for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const q = i * 4 + j; e > 0 ? ix.push(q, q + 1, q + 4, q + 1, q + 5, q + 4) : ix.push(q, q + 4, q + 1, q + 1, q + 4, q + 5); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); m.geometry = g; out.push(m); } return out;
}
function rig(k, kind, L, I) { // the working clutter that makes a boat somebody's
  const coil = (x, y, z, r, c) => { for (let i = 0; i < 5; i++) k.add(new T.TorusGeometry(r - (i % 3) * .035, .026, 6, 20), c, x + (i % 2) * .025, y + i * .036, z + (i % 3) * .015, Math.PI / 2 + (i % 2) * .05); };
  if (!kind) { coil(.45, I.deck + .05, 1.7, .22, '#e8dcc0'); k.cyl(.02, .02, 2.6, 5, '#b08c5c', -.85, I.deck + .5, .6, 1.5).box(.24, .3, .24, '#c8402a', .7, I.deck + .2, -1).cyl(.03, .03, .16, 6, '#22272b', .7, I.deck + .42, -1); for (const [x, z] of [[-1.06, .3], [1.06, .3]]) k.cyl(.11, .11, .4, 8, '#f3ead2', x * 1.12, .5, z); return; }
  const s = kind === 2 ? 1.24 : 1, z = 1.05 * s, hw = 2.25 * s, hl = 2.7 * s, hh = 2.15 * s, d = I.deck, Y = d + hh + .13;
  k.cyl(.5 * s, .5 * s, .2, 14, '#f6f3ea', 0, Y + .62, z + .35).box(.9 * s, .1, .14, '#dfe3e2', 0, Y + 1.5 * s, z - .7).cyl(.016, .02, 3.6 * s, 4, '#f4f4ee', .8 * s, Y + 1.8 * s, z - .3, -.08).cyl(.13, .13, .12, 10, '#f4f4ee', -.75 * s, Y + .12, z + .6).box(.5, .22, .3, '#e0481a', .75 * s, Y + .1, z - .9); // radar, antennas, life raft light
  for (const e of [-1, 1]) k.cyl(.022, .022, hl * .9, 5, '#9aa2a6', e * (hw / 2 + .22), Y + .1, z - .1, Math.PI / 2).box(.05, .05, 2.2 * s, '#c9ced0', e * .82 * s, d + 1.62 * s, z + hl / 2 + 1.1 * s).cyl(.03, .03, .55, 5, '#c9ced0', e * .82 * s, d + 1.5 * s, z + hl / 2 + 2.1 * s);
  coil(-.6 * s, d + .05, -1.3 * s, .28, '#e8dcc0'); coil(1.05 * s, d + .05, -3 * s, .24, '#4b8f7a'); k.cyl(.02, .025, 3, 5, '#b08c5c', hw / 2 + .25, d + 1.75 * s, -.9 * s, Math.PI / 2 - .05).box(.8, .42, .5, '#f2f0e8', 1.1 * s, d + .22, -1.5 * s).box(.84, .06, .54, '#3b6fa0', 1.1 * s, d + .46, -1.5 * s);
  k.cyl(.1, .1, .2, 8, '#6b7278', 0, 1.75 * s, L / 2 - .9).box(.12, .1, .8, '#6b7278', 0, 1.82 * s, L / 2 - .35).box(1.5 * s, .05, .4, '#f0a020', 0, d + 1.42 * s, z - hl / 2 + .25); for (let i = 0; i < 4; i++) k.box(.045, .02, .62, '#8c9298', -.28 + i * .18, d + .03, -L / 2 + .9);
}
function boatModel(kind, stripe, coat, mine, name) {
  const k = new Kit(), h = new LK.Soft(), w = new Kit(1), man_ = new LK.Soft(), g = new T.Group(); let L, info; const wh = '#f6f1e6', crew = (x, y, z) => LK.pose(man_, { coat, hat: ['cap', 'watch', 'souwester'][coat.charCodeAt(2) % 3], legs: '#c8801a', bib: '#c8801a', oil: true, beard: coat.charCodeAt(3) % 2, hair: '#5d4a38' }, x, y, z, 0);
  if (kind === 0) { L = 6.4; const d = hull(h, L, 2.5, .8, stripe, wh, mine ? 34 : 14); for (const z of [-.9, 1.1]) k.box(1.9, .12, .5, '#b08c5c', 0, d + .38, z); h.as(12).pill(.46, .52, .66, .13, '#262c31', 0, 1.2, -3.46).as(0).pill(.47, .07, .5, .03, '#d9dde0', 0, 1.1, -3.46).pill(.36, .3, .5, .08, '#3a4248', 0, .86, -3.44).pill(.16, 1.1, .3, .06, '#3a4248', 0, .15, -3.5).pill(.3, .5, .12, .04, '#7d868c', 0, .72, -3.14).limb(.03, .035, .62, '#1c2023', 0, 1.02, -3.2, 1.35); h.as(5); for (let i = 0; i < 6; i++) for (const e of [-1, 1]) h.box(.07, .42, .06, '#b08c5c', e * (1.0 - Math.max(0, i - 3) * .08), d + .2, -2.6 + i * .78); h.as(0); if (!mine && coat) crew(0, d, -1.9); k.cyl(.3, .26, .5, 8, '#3b6fa0', .7, d + .25, .1).cyl(.32, .32, .08, 10, '#d9c48a', -.55, d + .08, 1.9); info = { L, deck: d, stern: -.1, top: 3, side: 1.25, rail: .84, helm: [0, d, -1.9], work: [-.42, d, -.42], block: [-1.15, 2, -.25] }; k.box(.1, 1.3, .1, '#8c9298', -1.02, 1.35, -.42); }
  else {
    const s = kind === 1 ? 1 : 1.24; L = 10.6 * s; const d = hull(h, L, 3.7 * s, 1.12 * s, stripe, wh, mine ? 34 : name ? 24 : 14), z = 1.05 * s, hw = 2.25 * s, hl = 2.7 * s, hh = 2.15 * s;
    k.box(.14, hh, hl, wh, -hw / 2, d + hh / 2, z).box(hw, hh * .42, .14, wh, 0, d + hh * .21 + .45, z + hl / 2).box(.14, hh * .5, hl, wh, hw / 2, d + hh * .25, z).box(.14, hh, .2, wh, hw / 2, d + hh / 2, z - hl / 2).box(.14, hh, .2, wh, hw / 2, d + hh / 2, z + hl / 2);
    h.as(12).pill(hw + .6, .16, hl + 1.1, .07, stripe, 0, d + hh + .05, z - .15).pill(hw * .8, .8 * s, 2.1 * s, .14, wh, 0, d + .95 * s, z + hl / 2 + .95 * s).pill(hw * .8 + .1, .1, 2.2 * s, .045, stripe, 0, d + 1.36 * s, z + hl / 2 + .95 * s).as(0); for (const e of [-1, 1]) h.loft([[e * hw * .36, d + 1.55 * s, z + hl / 2 + .1], [e * hw * .36, d + 1.78 * s, z + hl / 2 + .3], [e * hw * .34, d + 1.8 * s, z + hl / 2 + 1.7 * s], [e * hw * .34, d + 1.45 * s, z + hl / 2 + 1.95 * s]].map(q => [...q, .025]), '#c3c9cc', 8);
    w.box(hw * .92, hh * .36, .08, '#fff', 0, d + hh * .76, z + hl / 2 + .02).box(.06, hh * .34, hl * .7, '#fff', -hw / 2 - .06, d + hh * .7, z);
    k.cyl(.05, .07, 3.2 * s, 5, '#ddd6c6', 0, d + hh + 1.6 * s, z - .7).cyl(.025, .025, 3 * s, 4, '#eee', -.7, d + hh + 1.5 * s, z).cyl(.42 * s, .42 * s, .16, 10, wh, 0, d + hh + .5, z + .4).cyl(.09, .09, 1.5 * s, 6, '#4a4a4a', .5, d + hh + .5, z - .9);
    k.cyl(.34, .34, .2, 10, '#8c9298', hw / 2 + .35, d + 1.5, z - .5, 0, Math.PI / 2).box(.12, 1.3, .12, '#8c9298', hw / 2 + .2, d + .9, z - .5); if (!mine && coat) crew(.35, d, z - hl / 2 + .55); { const e = z - hl / 2 - 1.1, c = ['#f05a28', '#f3ead2']; k.box(.12, 1.9 * s, .12, '#8c9298', -hw / 2 - .1, d + 1, e + .5).box(.9, .12, .12, '#8c9298', -hw / 2 - .5, d + 1.95 * s, e + .5).cyl(.4, .36, 1, 10, '#3b6fa0', hw / 2 - .1, d + .5, e).cyl(.36, .36, .06, 10, '#8a5a3c', hw / 2 - .1, d + 1.02, e).cyl(.42, .42, .14, 12, '#d9c48a', .1, d + .1, -L / 2 + 1.1); for (let i = 0; i < 5; i++) k.cyl(.17, .13, .42, 7, c[i % 2], -hw / 2 + .3 + i * hw * .2, d + hh + .36, z - hl * .25); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) k.cyl(.17, .17, .6, 7, '#f3ead2', q * 1.86 * s, .55 * s, -2.6 * s + i * 1.7 * s); for (const q of [-1, 1]) w.cyl(.16, .16, .06, 8, '#fff', q * hw * .4, d + .98 * s, z + hl / 2 + 1.4 * s, 0, Math.PI / 2); } if (kind === 2) k.box(2, .5, 1, '#b08c5c', 0, d + .25, z - hl / 2 - 3.4);
    info = { L, deck: d, stern: -L / 2 + 1.3, top: d + hh + 3.2 * s, lamp: d + hh + 3.2 * s, side: 1.95 * s, rail: 1.16 * s, helm: [.35, d, z - hl / 2 + .55], work: [-hw / 2 - .85 + .66, d, z - hl / 2 - 1.12], block: [-hw / 2 - .85, d + 1.85 * s, z - hl / 2 - .6] };
  }
  rig(k, kind, L, info); if (man_.p.length) g.add(man_.mesh()); if (name) g.add(...bowName(name, h.st, L)); // the outboard hides a skiff's transom
  if (name && kind) { const s = kind === 2 ? 1.24 : 1, t = lettering(name, kind ? 2.7 * s : 1.5, kind ? .75 * s : .42); t.position.set(0, kind ? .66 * s : .47, -L / 2 - .03); t.rotation.y = Math.PI; g.add(t); }
  const body = k.mesh(); g.add(body, h.mesh()); if (w.p.length) g.add(w.mesh(GLASS, false));
  const side = new T.Mesh(new T.SphereGeometry(.12, 6, 5), GLOW); side.position.set(0, info.top || 3, kind ? .35 : -3.2); if (kind) g.add(side); const man = mine && captain(coat, mine); if (man) g.add(man.g); scene.add(g); return { g, info, kind, man };
}
let crateMat;
function setBoat(S) {
  const st = S.style || {}, look = [st.paint, st.coat, st.hat, st.buoy].join(); if (!boat || boat.kind !== S.hull || boat.look !== look) { if (boat) scene.remove(boat.g); boat = boatModel(S.hull, st.paint || '#f05a28', st.coat || '#f3b521', st.hat || true, 'Finest Kind'); boat.look = look; if (buoyYou) buoyYou.geometry = buoyGeo(st.buoy && st.buoy !== '#f05a28' ? st.buoy : '#ff5a1f', '#fff3d8'); boat.y = 0; const k = new Kit(); trapModel(k, 0, .37, 0); deckTraps = new T.InstancedMesh(k.geo(), MAT, 14); deckTraps.castShadow = true; const c = new Kit(); c.box(.8, .5, .55, '#3f8f9a', 0, .25, 0).box(.7, .1, .45, '#c8402a', 0, .5, 0); crates = new T.InstancedMesh(c.geo(), MAT, 8); boat.g.add(deckTraps, crates); boat.key = ''; }
  const f = Math.ceil(G.lbs(S.hold) / G.HULLS[S.hull].hold * 8), key = S.aboard + '|' + f; if (key === boat.key) return; boat.key = key;
  deckTraps.count = Math.min(S.hull ? 14 : 5, S.aboard); const I = boat.info;
  for (let i = 0; i < deckTraps.count; i++) { if (S.hull) { const a = i % 4; dummy.position.set((a % 2 - .5) * 1.06, I.deck + Math.floor(i / 4) * .72, I.stern + 1 + (a >> 1) * 2.12); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); } else { dummy.position.set(i > 2 ? .38 : -.38 + 0, I.deck + (i % 3) * .6, .6); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(.8); } dummy.updateMatrix(); deckTraps.setMatrixAt(i, dummy.matrix); }
  crates.count = f; for (let i = 0; i < f; i++) { dummy.position.set(S.hull ? -1 : .55, I.deck + Math.floor(i / 4) * .55, (S.hull ? -.7 : -.6) - (i % 4) * .62 * (S.hull ? 1 : .8)); dummy.rotation.set(0, Math.PI / 2 * 0, 0); dummy.scale.setScalar(S.hull ? 1 : .75); dummy.updateMatrix(); crates.setMatrixAt(i, dummy.matrix); }
  deckTraps.instanceMatrix.needsUpdate = crates.instanceMatrix.needsUpdate = true; deckTraps.computeBoundingSphere(); crates.computeBoundingSphere();
}
function float(o, x, z, a, spd, dt) {
  const L = o.info.L * .4, B = 1.4, sx = Math.sin(a), cz = Math.cos(a), f = wave(x + sx * L, z + cz * L), b = wave(x - sx * L, z - cz * L), l = wave(x + cz * B, z - sx * B), r = wave(x - cz * B, z + sx * B), y = (f + b + l + r) / 4;
  const k = 1 - Math.exp(-dt * 7); o.y = lerp(o.y === undefined ? y : o.y, y, k); o.pitch = lerp(o.pitch || 0, Math.atan2(b - f, 2 * L) - Math.min(.13, spd * .0042), k); o.roll = lerp(o.roll || 0, Math.atan2(l - r, 2 * B) * .75 - (o.turn || 0) * spd * .0042, k);
  o.g.position.set(x, o.y + .08 + Math.min(.25, spd * .008), z); o.g.rotation.set(o.pitch, a, o.roll, 'YXZ');
}

// ---------- Other people on the bay ----------
function traffic(S, dt) {
  const list = []; const day = S.hour > 5.2 && S.hour < 19; for (const c of S.crew) list.push(['c' + c.id, 1, { joe: '#2f7f8a', ben: '#6f9a3f', sarah: '#c23f5e', jim: '#4a5a78', lucy: '#e0b03f', junie: '#e0602a' }[c.id], c.ground, c.id === 'jim' || !storm]);
  if (!S.rick.out) for (let i = 0; i < 2; i++) list.push(['r' + i, i ? 1 : 2, '#6a3a92', rickGround(S, i), !storm]); list.push(['s0', 1, '#3f6f4f', 'hurricane', !storm], ['s1', 1, '#b0573a', 'matinicus', !storm]);
  for (const id in boats) if (!list.some(l => l[0] === id)) { scene.remove(boats[id].g); delete boats[id]; }
  for (const [id, kind, col, gid, out] of list) {
    let b = boats[id]; if (!b) { b = boats[id] = boatModel(kind, col, id[0] === 'r' ? '#3b2a4a' : '#e0862e', undefined, { cjoe: 'Miss Darlene', cben: 'Low Expectations', csarah: 'Sea Smoke', cjim: 'Overdue', clucy: 'Lucy Q', r0: 'Slick Deal', r1: 'Slick Too', s0: 'Eggemoggin', s1: 'Second Mortgage' }[id] || 'Edna May'); const h = home(id); b.x = h.x; b.z = h.z; b.a = 0; b.v = 0; b.wait = Math.random() * 6; b.path = []; }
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

// Each light where it stands, built the way the Coast Guard's Light List describes it, flashing its own pattern
const LIGHT = { // kind, pattern, height of the tower
  'Owls Head Light': ['short', 'F W', 5], 'Isle au Haut Light': ['haut', 'Fl R 4s', 9], 'Bass Harbor Head Light': ['house', 'Oc R 4s', 7], 'Browns Head Light': ['house', 'F W', 6], 'Eagle Island Light': ['cone', 'Fl W 4s', 7], 'Pumpkin Island Light': ['house', '', 6],
  'Burnt Coat Harbor Light': ['square', 'Oc W 4s', 8], 'Egg Rock Light': ['top', 'Fl R 5s', 9], 'Baker Island Light': ['cone', 'Fl W 10s', 11], 'Great Duck Island Light': ['cone', 'Fl R 5s', 9], 'Heron Neck Light': ['house', 'F R', 7], 'Grindle Point Light': ['square', 'Fl W 4s', 9],
  'Two Bush Light': ['square', 'Fl W 5s', 10], 'Whitehead Light': ['granite', 'Oc G 4s', 9], 'Indian Island Light': ['top', '', 6], 'Blue Hill Bay Light': ['frame', 'Fl G 4s', 6], 'Goose Rocks Light': ['caisson', 'Fl R 6s', 10], 'Saddleback Ledge Light': ['ledge', 'Fl W 6s', 11] };
function lantern(k, x, y, z, r, roof) { k.cyl(r * 1.75, r * 1.75, .3, 14, '#26292c', x, y, z).cyl(r, r, .25, 10, '#26292c', x, y + .25, z).cyl(r * 1.06, r * 1.06, .2, 10, '#26292c', x, y + 2.1, z).add(new T.ConeGeometry(r * 1.2, r * .95, 10), roof || '#26292c', x, y + 2.6, z).ball(.16, '#26292c', x, y + 3.2, z, 1); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; k.box(.05, .8, .05, '#26292c', x + Math.sin(a) * r * 1.65, y + .5, z + Math.cos(a) * r * 1.65); } }
function makeLights() {
  const mark = G.NAMED.find(i => i.n === 'Mark Island'), W_ = '#f7f4ec', GR = '#a09a92'; const spots = [['rock', 'Fl W 10s', 11, ...G.ROCK], ['thoro', 'Fl W 6s', 9, mark.x, mark.z], ...Object.entries(G.BAY.spots).filter(q => Math.abs(q[1][0]) < 790).map(([n, q]) => [...(LIGHT[n] || ['cone', 'Fl W 6s', 8]), ...q])];
  for (const [kind, ch, h, ax, az] of spots) {
    let best = null; for (let r = 0; r < 26 && !best; r += 3) for (let a = 0; a < 6.3; a += .5) { const x = ax + Math.cos(a) * r, z = az + Math.sin(a) * r, y = G.height(x, z); if (y > 1.2 && y < 18) { best = [x, y, z]; break; } } if (kind === 'caisson') best = [ax, Math.min(1, Math.max(0, best ? best[1] - .6 : 0)), az]; if (!best) continue;
    const k = new Kit(), g = new T.Group(); let lamp = [0, h + 1.2, 0]; const home = (x, z, w, d, col, roof) => { k.as(4).box(w + .2, 2.4, d + .2, '#a39c92', x, -.8, z).as(1).box(w, 3.2, d, col, x, 1.9, z).as(0); gable(k, w, d, 3.5, d * .42, col, 1, roof, x, z); k.as(6).box(.7, 1.7, .7, '#8a4a3c', x + w * .2, 3.8 + d * .42, z).as(0); };
    if (kind === 'rock') { for (const e of [0, 9]) { k.as(4).cyl(1.6, 2, 10, 12, GR, e, 4.4, 0).as(0); lantern(k, e, 9.6, 0, 1.05); } k.cyl(.8, .8, 1.7, 10, '#3b4d56', 9, 10.6, 0).as(4).box(5, 4, 4, GR, 4.5, 1.2, 0); gable(k, 5, 4, 3.2, 1.8, GR, 4, '#50565b', 4.5, 0); lamp = [0, 10.7, 0]; } // Matinicus Rock: two granite towers, one still lit
    else if (kind === 'thoro' || kind === 'square') { k.as(6).box(2.8, h + 1, 2.8, W_, 0, h / 2 - .4, 0).as(0).box(3.5, .25, 3.5, '#26292c', 0, h, 0); lantern(k, 0, h, 0, .95); for (const y of [.35, .7]) for (const e of [-1, 1]) k.box(.7, 1.1, .08, '#39444b', 0, h * y, e * 1.42); if (kind === 'square') { home(6.4, .5, 6, 5, W_, '#8b3a31'); k.box(3, 2.6, 2.6, W_, 2.6, 1.2, 0); } }
    else if (kind === 'caisson') { k.cyl(2.9, 3.3, 7, 18, '#23272a', 0, 1.4, 0).cyl(3.7, 3.4, .35, 18, '#23272a', 0, 5, 0).cyl(1.8, 2.4, h - 4, 16, W_, 0, 5 + (h - 4) / 2, 0).cyl(2.3, 2.3, .22, 16, '#23272a', 0, 7.6, 0); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; k.box(.06, .9, .06, '#23272a', Math.sin(a) * 3.5, 5.6, Math.cos(a) * 3.5); } lantern(k, 0, h + 1, 0, 1.05); lamp = [0, h + 2.2, 0]; } // Goose Rocks: the iron “spark plug” standing in the water
    else if (kind === 'frame') { for (const a of [-1, 1]) for (const b of [-1, 1]) k.add(new T.CylinderGeometry(.09, .12, h, 5), '#c9ced0', a * .8, h / 2, b * .8); for (const y of [1.6, 3.4, 5.2]) k.box(1.7, .08, 1.7, '#c9ced0', 0, y, 0); for (const e of [-1, 1]) k.box(1.9, 1.9, .06, '#1d8a4f', 0, h - 1.4, e * .95); k.cyl(.25, .25, .6, 8, '#26292c', 0, h + .4, 0); lamp = [0, h + .8, 0]; }
    else if (kind === 'haut') { k.as(4).cyl(1.75, 2.3, 5, 16, GR, 0, 2, 0).as(6).cyl(1.45, 1.5, h - 4.4, 16, W_, 0, 4.5 + (h - 4.4) / 2, 0).as(0); lantern(k, 0, h, 0, 1); k.box(1.1, .16, 11, '#f0ece2', 0, 3.4, -7); for (const e of [-.5, .5]) k.box(.07, .07, 11, '#f0ece2', e, 4.4, -7); for (let i = 0; i < 6; i++) { for (const e of [-.5, .5]) k.box(.07, 1, .07, '#f0ece2', e, 3.9, -2.2 - i * 2); k.box(.18, 4, .18, '#8d8272', 0, 1.4, -2.6 - i * 2); } } // Robinson Point, and its white footbridge
    else if (kind === 'top') { home(0, 0, 8, 7, W_, '#7d3a32'); k.as(6).box(2.6, h, 2.6, W_, 0, h / 2, 0).as(0).box(3.3, .25, 3.3, '#26292c', 0, h, 0); lantern(k, 0, h, 0, .9); }
    else { const st = kind === 'ledge' || kind === 'granite', col = st ? GR : W_; k.as(st ? 4 : 6).cyl(1.35, kind === 'ledge' ? 2.5 : 1.9, h + 1.4, 18, col, 0, h / 2 - .7, 0).as(0); lantern(k, 0, h, 0, 1); for (const y of [.3, .65]) k.box(.6, .95, .5, '#39444b', 0, h * y, 1.55 - y * .3); if (kind === 'house') { home(5, 0, 6.4, 5, W_, '#9b3b33'); k.box(2.6, 2.4, 2.4, W_, 1.8, 1.1, 0); } else if (kind === 'cone' || kind === 'granite') home(-7.5, 2.5, 6.4, 5.4, W_, '#4a5056'); else if (kind === 'short') { home(-9, 5, 6.4, 5.4, W_, '#4a5056'); for (let i = 0; i < 9; i++) k.box(1.4, .14, .5, '#cfc6b4', -1.4 - i * .55, -.2 - i * .22 + 1, 1.8 + i * .5); } }
    g.add(k.mesh()); g.position.set(...best); scene.add(g); if (ch) beacon(best[0] + lamp[0], best[1] + lamp[1], best[2] + lamp[2], ch);
  }
}
// Light patterns: Fl shows for a moment each period, Oc goes dark for a moment, F burns steady, Q blinks every second
const HUE = { W: '#ffe9b8', R: '#ff4a3a', G: '#3dffa0' }, pattern = ch => { const p = /^(Fl|Oc|Q|F|Mo|Iso)\s*(?:\(([\d+]+)\))?\s*(?:\(A\))?\s*([WRG])?\s*(?:([\d.]+)s)?/.exec(ch) || [0, 'F']; return { t: p[1], n: +String(p[2] || 1).split('+')[0], c: HUE[p[3] || 'W'], s: +p[4] || (p[1] === 'Q' ? 1 : 6) }; };
const burning = (l, t) => { if (l.t === 'F') return 1; const a = ((t + l.o) % l.s + l.s) % l.s; if (l.t === 'Oc') return a > 1 ? 1 : 0; if (l.t === 'Iso') return a < l.s / 2 ? 1 : 0; for (let i = 0; i < l.n; i++) { const d = a - i * 1.1; if (d > 0 && d < .7) return Math.min(1, Math.sin(d / .7 * Math.PI) * 1.6); } return 0; };
let halo = null; function glare() { if (halo) return halo; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.12, '#ffffffc0'); g.addColorStop(.35, '#ffffff38'); g.addColorStop(1, '#ffffff00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return halo = new T.CanvasTexture(c); }
function beacon(x, y, z, ch) {
  const l = pattern(ch || 'Fl W 5s'); l.o = (x * 7 + z * 3) % 10; const g = new T.Group(), b = new T.Mesh(new T.CylinderGeometry(.75, .75, 1.5, 8), new T.MeshBasicMaterial({ color: l.c })), cone = new T.ConeGeometry(9, 130, 16, 1, true); cone.translate(0, -65, 0); cone.rotateX(-Math.PI / 2); const col = C(l.c);
  const bm = new T.Mesh(cone, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { o: { value: 0 }, c: { value: new T.Vector3(col.r, col.g, col.b) } }, vertexShader: 'varying float d,e,q;void main(){d=length(position)/130.;vec4 m=modelViewMatrix*vec4(position,1.);e=abs(dot(normalize(normalMatrix*normal),normalize(m.xyz)));q=length(m.xyz);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying float d,e,q;uniform float o;uniform vec3 c;void main(){gl_FragColor=vec4(c,o*smoothstep(0.,.5,e)*smoothstep(25.,140.,q)*(c.g>.6&&c.r>.6?.8:.3)*pow(max(0.,1.-d),2.2));}' })); bm.renderOrder = 3; bm.visible = l.t === 'Fl';
  const s = new T.Sprite(new T.SpriteMaterial({ map: glare(), color: l.c, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })); s.renderOrder = 4; bm.userData = { l, lamp: b, glare: s, at: new T.Vector3(x, y, z) }; g.add(b, bm, s); g.position.set(x, y, z); scene.add(g); beams.push(bm);
}
function shine(t) { // every frame: which lamps are lit just now
  for (const m of beams) { const q = m.userData, f = burning(q.l, t), o = m.material.uniforms.o.value * 2, far = q.at.distanceTo(cam.position); m.rotation.y = -(t + q.l.o) / q.l.s * Math.PI * 2; q.lamp.material.color.set(q.l.c).multiplyScalar(.3 + .7 * f); q.glare.material.opacity = f * o * .95; q.glare.visible = q.glare.material.opacity > .01; q.glare.scale.setScalar(5 + far * .045); }
}
// The bay's real buoys: red nuns, green cans, lighted ones on their frames (chart.js, `float`)
const marks = []; let blink = null; function makeMarks() {
  const geo = { r: k => k.cyl(1.05, 1.05, 1.9, 12, '#c4262e', 0, .5, 0).add(new T.ConeGeometry(1.05, 2, 12), '#c4262e', 0, 2.4, 0), g: k => k.cyl(1.05, 1.05, 3, 12, '#1f7d4a', 0, 1.1, 0).cyl(.35, .35, .3, 6, '#17603a', 0, 2.7, 0) }, frame = (k, c, b) => { k.cyl(1.7, 1.5, 1.2, 14, c, 0, .3, 0).cyl(1.5, 1.7, .2, 14, b || c, 0, 1, 0); for (let i = 0; i < 4; i++) { const a = i * 1.571 + .78; k.add(new T.CylinderGeometry(.08, .1, 3.8, 5), b || c, Math.sin(a) * .75, 2.8, Math.cos(a) * .75); } k.cyl(.95, .95, .14, 10, b || c, 0, 3, 0).box(1.15, 1.2, .06, c, 0, 3.8, .7).box(1.15, 1.2, .06, c, 0, 3.8, -.7).cyl(.75, .75, .12, 10, b || c, 0, 4.7, 0).cyl(.24, .3, .5, 8, '#d8dcd8', 0, 5, 0).cyl(.36, .5, .55, 8, '#8c6b34', 0, 2.4, 0); return k; };
  Object.assign(geo, { R: k => frame(k, '#c4262e'), G: k => frame(k, '#1f7d4a'), W: k => frame(k, '#c4262e', '#ece8de'), b: k => k.cyl(1.05, 1.05, 1, 12, '#c4262e', 0, .1, 0).cyl(1.05, 1.05, 1, 12, '#23272a', 0, 1.1, 0).cyl(1.05, 1.05, 1, 12, '#c4262e', 0, 2.1, 0).ball(.4, '#23272a', 0, 3.1, 0, 1).ball(.4, '#23272a', 0, 4, 0, 1) });
  const by = {}; for (const [x, z, c, ch, bell, no] of window.SEACHART.float) { const t = c === 'br' ? 'b' : ch || bell ? (c === 'g' ? 'G' : c === 'r' ? 'R' : 'W') : c === 'g' ? 'g' : 'r'; (by[t] = by[t] || []).push({ x, z, l: ch ? Object.assign(pattern(ch), { o: (x + z) % 7 }) : null, c: c === 'g' ? HUE.G : c === 'r' ? HUE.R : HUE.W, bell, no, k: x * .7 + z }); }
  for (const t in by) { const k = new Kit(); geo[t](k); const m = new T.InstancedMesh(k.geo(), MAT, by[t].length); m.frustumCulled = false; scene.add(m); marks.push({ m, L: by[t] }); }
  const n = marks.reduce((a, q) => a + q.L.filter(p => p.l).length, 0); blink = new T.InstancedMesh(new T.SphereGeometry(.42, 8, 6), new T.MeshBasicMaterial({ color: '#fff' }), n); blink.frustumCulled = false; blink.setColorAt(0, C('#fff')); scene.add(blink);
}
function bob(t) { // riding their chains
  if (!marks.length) return; let n = 0; const c = new T.Color(), night = beams.length ? beams[0].material.uniforms.o.value * 2 : 0; for (const { m, L } of marks) { L.forEach((p, i) => { const near = Math.hypot(p.x - cam.position.x, p.z - cam.position.z) < 420, a = Math.sin(t * .9 + p.k) * .1, b = Math.cos(t * .75 + p.k) * .1, y = near ? wave(p.x, p.z) - .1 : 0; dummy.position.set(p.x, y, p.z); dummy.rotation.set(a, p.k, b); dummy.scale.setScalar(.85); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); if (p.l) { const f = burning(p.l, t); dummy.translateY(4.6); dummy.scale.setScalar(.5 + f * (night > .2 ? 1.3 : .5)); dummy.updateMatrix(); blink.setMatrixAt(n, dummy.matrix); blink.setColorAt(n++, c.set(p.c).multiplyScalar(.25 + f)); } }); m.instanceMatrix.needsUpdate = true; } blink.instanceMatrix.needsUpdate = blink.instanceColor.needsUpdate = true;
}
function makeCritters() {
  gulls = []; const mk = () => { const g = new T.Group(), b = new Kit(); b.add(new T.ConeGeometry(.2, 1.1, 5), '#f7f7f2', 0, 0, .2, Math.PI / 2).ball(.17, '#fff', 0, .05, .62, 0).box(.05, .05, .2, '#e8a02f', 0, .03, .82); g.add(b.mesh(MAT, false)); const w = []; for (const s of [-1, 1]) { const k = new Kit(); k.quad([0, 0, .25], [s * .9, .08, .15], [s * .9, .08, -.2], [0, 0, -.22], '#e9ecec').tri([[s * .9, .08, .15], [s * 1.7, 0, -.35], [s * .9, .08, -.2]], '#59626a'); const m = k.mesh(MAT, false); g.add(m); w.push(m); } scene.add(g); return { g, w, r: 9 + Math.random() * 22, h: 7 + Math.random() * 12, p: Math.random() * 6.3, s: .25 + Math.random() * .3 }; };
  for (let i = 0; i < 16; i++) gulls.push(mk());
  for (let i = 0; i < 3; i++) { const k = new Kit(); k.add(new T.SphereGeometry(1, 8, 6).scale(.42, .5, 1.5), '#39434d', 0, 0, 0).tri([[0, .4, .3], [0, 1.05, -.35], [0, .35, -.4]], '#2c343c').tri([[-.6, 0, -1.9], [.6, 0, -1.9], [0, 0, -1.2]], '#2c343c'); const m = k.mesh(); m.visible = false; scene.add(m); porpoises.push(m); }
}
let pod = { t: 12, x: 0, z: 0, a: 0 };
function critters(dt, cx, cz, hauling) {
  gulls.forEach((g, i) => { const near = i < 9, x = near ? cx : 60, z = near ? cz : -112, r = near && hauling ? g.r * .5 : g.r; g.p += dt * g.s; const px = x + Math.cos(g.p) * r, pz = z + Math.sin(g.p) * r; const k = 1 - Math.exp(-dt * .9), P = g.g.position; if (Math.hypot(P.x - x, P.z - z) > 200) P.set(px, g.h, pz); P.x = lerp(P.x, px, k); P.z = lerp(P.z, pz, k); P.y = Math.max(G.height(P.x, P.z) + 5, (near && hauling ? g.h * .6 : g.h) + Math.sin(time * .6 + i) * 1.6); g.g.rotation.y = -g.p; g.g.rotation.z = -.25; g.g.visible = P.distanceToSquared(cam.position) > 90; const f = Math.sin(time * 7 + i * 2) * (Math.sin(time * .5 + i) > -.1 ? .5 : .08); g.w[0].rotation.z = -f; g.w[1].rotation.z = f; });
  pod.t -= dt; if (pod.t < -14) { pod.t = 22 + Math.random() * 40; porpoises.forEach(p => p.visible = false); } if (pod.t < 0 && !pod.on) { const a = Math.random() * 6.28; pod.x = cx + Math.cos(a) * 45; pod.z = cz + Math.sin(a) * 45; pod.a = a + 2; pod.on = G.depth(pod.x, pod.z) > 9; if (!pod.on) pod.t = 4; } if (pod.t > 0) pod.on = false;
  if (pod.on) { pod.x += Math.sin(pod.a) * 9 * dt; pod.z += Math.cos(pod.a) * 9 * dt; porpoises.forEach((p, i) => { const f = time * 2.1 - i * 1.1, x = pod.x + i * 2.6, z = pod.z - i * 2.2, y = Math.sin(f) * 1.35 - .75; p.visible = true; p.position.set(x, wave(x, z) + y, z); p.rotation.set(-Math.cos(f) * .75, pod.a, 0, 'YXZ'); if (Math.abs(y) < .12) puff(x, .2, z, 2, .5, 1.2); }); }
}

// ---------- Buoys, wakes, spray, rain ----------
function buoyGeo(a, b) { const k = new Kit(); k.cyl(.42, .3, .9, 8, a, 0, .1, 0).cyl(.3, .42, .28, 8, b, 0, .68, 0).cyl(.3, .12, .35, 8, b, 0, -.5, 0).cyl(.06, .06, 1.5, 5, '#f0e6cf', 0, 1.2, 0).cyl(.08, .08, .2, 5, b, 0, 1.9, 0); return k.geo(); }
function makeFx() {
  buoyYou = new T.InstancedMesh(buoyGeo('#ff5a1f', '#fff3d8'), MAT, 100); buoyRick = new T.InstancedMesh(buoyGeo('#7a3fb0', '#c8f04a'), MAT, 80); for (const m of [buoyYou, buoyRick]) { m.frustumCulled = false; scene.add(m); }
  ring = new T.Mesh(new T.RingGeometry(1.5, 1.85, 32), new T.MeshBasicMaterial({ color: '#fff3d8', transparent: true, depthTest: false, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 4; ring.visible = false; scene.add(ring);
  const tk = new Kit(); trapModel(tk, 0, 0, 0, null, true); trapMesh = tk.mesh(airy(new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .34, side: T.DoubleSide }))); { const wd = new L.Soft(), r = rng(41); wd.as(0); for (let i = 0; i < 15; i++) { const e = r() < .5 ? -1 : 1, z = -.9 + r() * 1.8, len = .14 + r() * .32, x = e * (.44 + r() * .03), c = ['#54471a', '#6b5a1e', '#39521f', '#4a5a24'][i % 4]; for (let b = 0; b < 3; b++) { const dz = (b - 1) * .045; wd.loft([[x * .9, .31, z, .012, .005], [x * 1.03, .3, z + dz * .5, .02, .006], [x * 1.06, .3 - len * .5, z + dz, .024, .007], [x * 1.05, .3 - len * (1 - b * .15), z + dz * 1.7, .006, .004]], c, 5); } } trapMesh.add(wd.mesh()); } trapMesh.visible = false; trapMesh.scale.setScalar(1.2); scene.add(trapMesh);
  for (let W = 0; W < 4; W++) { const n = 64, g = new T.BufferGeometry(), wake = { n, pts: [], g, m: null, acc: 0, who: null }; wakes.push(wake); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 15), 3)); g.setAttribute('uvw', new T.BufferAttribute(new Float32Array(n * 20), 4)); const idx = []; for (let i = 0; i < n - 1; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; idx.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); } g.setIndex(idx);
  wake.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: U, vertexShader: 'attribute vec4 uvw;varying vec4 q;varying vec2 w;varying float L;void main(){q=uvw;w=position.xz;vec4 p=viewMatrix*vec4(position,1.);L=length(p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: `varying vec4 q;varying vec2 w;varying float L;uniform float uT,uLight,uFog;uniform vec3 uHor,uSunC;${NOISE_GLSL}
    void main(){float x=abs(q.x),W=q.w,age=q.y,n=fb(w*2.1)*.55+ns(w*6.3)*.45,lace=1.-abs(ns(w*2.9+n)*2.-1.); // q: metres off the centreline, age, strength, half width
    float mid=1.-smoothstep(.35,1.,x/(1.2+age*2.6)),churn=mid*smoothstep(.2+age*.62,.62+age*.45,n+.14*lace);
    float ar=(W-x)/(.35+W*.1),arm=exp(-ar*ar*1.6)*step(x,W+1.)*smoothstep(.36+age*.42,.8+age*.3,n*.7+lace*.38);
    float a=(churn*pow(1.-age,.8)+arm*pow(1.-age,1.4)*.75*smoothstep(0.,.05,age))*q.z;float slick=mid*(1.-age)*q.z*.28;float al=max(a,slick);vec3 foam=(uHor*.5+uSunC*.3+.2)*(.25+.75*uLight);al*=exp(-uFog*uFog*L*L);gl_FragColor=vec4(mix(vec3(.2,.52,.52)*(.15+.85*uLight),foam,clamp(a/max(al,.001),0.,1.)),clamp(al,0.,.9));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` })); wake.m.frustumCulled = false; wake.m.renderOrder = 2; scene.add(wake.m); }
  const N = 420; spray = { i: 0, N, v: new Float32Array(N * 3), life: new Float32Array(N), g: new T.BufferGeometry() }; spray.g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3).fill(-999), 3)); spray.g.setAttribute('s', new T.BufferAttribute(new Float32Array(N), 1));
  const pm = new T.Points(spray.g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: 'attribute float s;varying float a,h,k;void main(){a=min(s,1.);k=fract(position.x*7.3+position.z*3.1);h=position.y;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(130.,(170.+400.*(1.-min(s,1.)))/-p.z)*step(.001,s);gl_Position=projectionMatrix*p;}', fragmentShader: `varying float a,h,k;uniform float uLight;uniform vec3 uHor,uSunC;${NOISE_GLSL}
    void main(){vec2 p=gl_PointCoord-.5;float d=length(p),n=fb(p*7.+floor(k*40.)*3.),dr=smoothstep(.6,.8,ns(p*24.+floor(k*40.)*5.));float m=smoothstep(.5,.08,d+(n-.45)*.5);float al=m*mix(.34,.95,dr)*a*smoothstep(-.15,.45,h+(.5-gl_PointCoord.y)*.5);if(al<.01)discard;gl_FragColor=vec4((uHor*.4+uSunC*.3+.3)*(.25+.75*uLight),al*.62); // mist with drops in it
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` })); pm.frustumCulled = false; pm.renderOrder = 3; scene.add(pm);
  const rg = new T.BufferGeometry(), rp = []; for (let i = 0; i < 900; i++) { const x = (Math.random() - .5) * 70, y = Math.random() * 34, z = (Math.random() - .5) * 70; rp.push(x, y, z, x + .12, y - 1.1, z + .05); } rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3)); rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: '#cfe0e8', transparent: true, opacity: .32 })); rain.visible = false; rain.frustumCulled = false; scene.add(rain);
  lamp = new T.SpotLight('#ffe3b0', 0, 90, .5, .7, 1.1); scene.add(lamp, lamp.target);
  const pillar = new T.CylinderGeometry(1.1, 1.1, 150, 10, 1, true); pillar.translate(0, 75, 0); way = new T.Mesh(pillar, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying float y;void main(){y=position.y/150.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(1.,.9,.55,.5*pow(1.-y,2.));}' })); way.visible = false; way.renderOrder = 4; scene.add(way);
}
function puff(x, y, z, n, sp, up) { const P = spray.g.attributes.position, s = spray.g.attributes.s; for (let q = 0; q < n; q++) { const i = spray.i = (spray.i + 1) % spray.N; P.setXYZ(i, x + (Math.random() - .5), y, z + (Math.random() - .5)); spray.v[i * 3] = (Math.random() - .5) * sp * 5; spray.v[i * 3 + 1] = Math.random() * up * 2.4 + up; spray.v[i * 3 + 2] = (Math.random() - .5) * sp * 5; s.setX(i, 1); } }
function fx(dt, b, spd) {
  const P = spray.g.attributes.position, s = spray.g.attributes.s; for (let i = 0; i < spray.N; i++) { if (s.getX(i) <= 0) continue; spray.v[i * 3 + 1] -= 9 * dt; P.setXYZ(i, P.getX(i) + spray.v[i * 3] * dt, P.getY(i) + spray.v[i * 3 + 1] * dt, P.getZ(i) + spray.v[i * 3 + 2] * dt); s.setX(i, Math.max(0, s.getX(i) - dt * 1.3)); } P.needsUpdate = s.needsUpdate = true;
  // the four busiest boats near you leave wakes; the six nearest hulls have foam at the waterline
  const near = [{ g: boat.g, info: boat.info, x: b.x, z: b.z, a: b.a, v: Math.abs(spd), d: -1 }]; for (const id in boats) { const q = boats[id]; near.push({ g: q.g, info: q.info, x: q.x, z: q.z, a: q.a, v: q.v, d: Math.hypot(q.x - cam.position.x, q.z - cam.position.z) }); } if (rival) { const p = rival.g.position; near.push({ g: rival.g, info: rival.info, x: p.x, z: p.z, a: rival.a, v: rival.v || 0, d: 0 }); }
  if (moored) for (const m of moored.seen || []) near.push(m); near.sort((p, q) => p.d - q.d);
  for (let i = 0; i < 6; i++) { const q = near[i], ok = q && q.d < 170; U.uHulls.value[i].set(ok ? q.x : 0, ok ? q.z : 0, ok ? q.a : 0, ok ? q.info.L : 0); U.uHullV.value[i] = ok ? Math.max(0, q.v) : 0; }
  curl(boat, Math.abs(spd)); if (rival) curl(rival, rival.v || 0); for (const id in boats) { const q = boats[id]; if (q.curl || Math.hypot(q.x - cam.position.x, q.z - cam.position.z) < 120) curl(q, q.v); }
  const run = near.filter(q => q.g && q.d < 260), keep = new Set(run.map(q => q.g)); for (const w of wakes) if (w.who && !keep.has(w.who)) { w.who = null; w.pts.length = 0; }
  for (const q of run) if ((q.v > 1.5 || q.d < 0) && !wakes.some(w => w.who === q.g)) { const w = wakes.find(w => !w.who || w.idle > 7 && w.who !== boat.g); if (w) { w.who = q.g; w.pts.length = 0; w.acc = 1; } }
  for (const w of wakes) {
    const o = w.who && run.find(q => q.g === w.who); w.m.visible = !!o; if (!o) continue; const B = o.info.L, last = w.pts[1], jump = last && Math.hypot(last.x - o.x, last.z - o.z) > 25; if (jump) w.pts.length = 0; w.idle = o.v > 1 ? 0 : (w.idle || 0) + dt;
    const here = () => ({ x: o.x - Math.sin(o.a) * B * .4, z: o.z - Math.cos(o.a) * B * .4, a: o.a, s: clamp((o.v - .8) / 13, 0, 1), v: o.v, t: 0 }); w.acc += dt; if (w.acc > .13 || !w.pts.length) { w.acc = 0; w.pts.unshift(here()); if (w.pts.length > w.n) w.pts.pop(); } else { const t = w.pts[0].t; Object.assign(w.pts[0], here()); w.pts[0].t = t * 0; }
    const A = w.g.attributes.position, Q = w.g.attributes.uvw; for (let i = 0; i < w.n; i++) { const p = w.pts[Math.min(i, w.pts.length - 1)]; if (i < w.pts.length && i) p.t += dt; const age = Math.min(1, p.t / (w.n * .13)), W = B * .13 + p.t * Math.min(3.1, p.v * .21), c = Math.cos(p.a), s = -Math.sin(p.a), out = W + 1; for (let j = 0; j < 5; j++) { const e = [-1, -.5, 0, .5, 1][j] * out, x = p.x + c * e, z = p.z + s * e, k = i * 5 + j; A.setXYZ(k, x, wave(x, z) + .07, z); Q.setXYZW(k, e, i < w.pts.length ? age : 1, p.s, W); } } A.needsUpdate = Q.needsUpdate = true;
  }
  if (spd > 9 && Math.random() < dt * spd * 1.6) for (const sd of [-1, 1]) puff(b.x + Math.sin(b.a) * boat.info.L * .36 + Math.cos(b.a) * sd * .9, boat.y + .35, b.z + Math.cos(b.a) * boat.info.L * .36 - Math.sin(b.a) * sd * .9, 1, .4, .5 + spd * .03);
}
// The curl of white water a moving boat pushes up on each side of her stem
let curlMat; function curl(o, v) {
  if (!o.curl) {
    if (!curlMat) curlMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: U, vertexShader: 'attribute vec3 uvw;varying vec3 q;varying vec3 w;void main(){q=uvw;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: `varying vec3 q;varying vec3 w;uniform vec3 uTop;${NOISE_GLSL}${AIR_GLSL}
      void main(){float n=fb(vec2(q.x*9.-uT*3.4,q.y*2.6+q.x*3.+q.z*7.))*.7+ns(vec2(q.x*34.-uT*9.,q.y*9.))*.3;float a=smoothstep(.0,.05,q.x)*(1.-smoothstep(.6,1.,q.x))*smoothstep(q.x*.42,.22+q.x*.5,n+.1);if(a<.02)discard;vec3 c=mix(uTop*.55+vec3(.1,.3,.3),uHor*.45+uSunC*.32+.22,smoothstep(.05,.45,n+q.y*.25))*(.25+.75*uLight);float L=length(w-cameraPosition);gl_FragColor=vec4(mix(c,airCol((w-cameraPosition)/L),airAmt(w,L)),a*.94);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const n = 22, m = 7, L = o.info.L, p = [], q = [], ix = []; for (const e of [-1, 1]) { const at = p.length / 3; for (let i = 0; i <= n; i++) { const u = i / n, z = L * (.52 - u * .62), t = clamp(z / L + .5, 0, 1), hb = L * .165 * (t < .55 ? lerp(.86, 1, t / .55) : Math.pow(Math.max(0, 1 - ((t - .55) / .45) ** 2.1), .8)), H = Math.sin(Math.min(1, u * 3.2) * 1.571) * Math.exp(-u * 2.3); for (let j = 0; j <= m; j++) { const v = j / m; p.push(e * (hb * .84 + .03 + v * (.12 + u * L * .115)), H * Math.sin(Math.min(1, v * 1.25 + .16) * 2.75) * L * .07 - .03 - .55 * smooth(.7, 1, v), z); q.push(u, v, e); } } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = at + i * (m + 1) + j; ix.push(a, a + m + 1, a + 1, a + 1, a + m + 1, a + m + 2); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uvw', new T.Float32BufferAttribute(q, 3)); g.setIndex(ix); o.curl = new T.Mesh(g, curlMat); o.curl.renderOrder = 3; o.g.add(o.curl);
  }
  const G0 = o.g, q = o.info.L * .36, lift = G0.position.y - Math.sin(G0.rotation.x || 0) * q - wave(G0.position.x + Math.sin(G0.rotation.y) * q, G0.position.z + Math.cos(G0.rotation.y) * q); // no white water under a bow that's up in the air
  const k = smooth(3, 17, v) * (1 - smooth(-.1, .4, lift)); o.curl.visible = k > .02; o.curl.scale.set(1, .15 + 1.05 * k, 1); o.curl.rotation.x = -(o.g.rotation.x || 0) * .8;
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
let rope, bugs, flung = [], trapAt = new T.Vector3(), hot = 0, grip = 0, toss = null; const vA = new T.Vector3(), vB = new T.Vector3();
function makeHaul() {
  rope = new T.InstancedMesh(new T.CylinderGeometry(.03, .03, 1, 5), airy(new T.MeshStandardMaterial({ color: '#e8c04a', roughness: .8 })), 11); rope.frustumCulled = false; rope.visible = false; scene.add(rope);
  const k = new L.Soft(), w = '#ffffff', q = '#e8dcc0'; // lies flat, head toward +z; tinted per lobster
  k.as(16).loft([[0, .0, -.2, .1, .08], [0, .015, -.17, .145, .115], [0, .03, .02, .165, .14], [0, .03, .2, .155, .135], [0, .03, .36, .105, .1], [0, .05, .46, .045, .045], [0, .075, .6, .006, .008]], w, 14);
  for (let i = 0; i < 6; i++) { const z = -.18 - i * .115, a = .142 - i * .009; k.loft([[0, .0, z + .03, a * .86, a * .66], [0, .004, z - .03, a, a * .8], [0, .004, z - .1, a * 1.05, a * .83], [0, .0, z - .125, a * .85, a * .62]], i % 2 ? w : '#efe6d4', 12); } // tail rings, each tucked under the last
  for (let i = -2; i <= 2; i++) k.egg(.055, .014, .125, i % 2 ? w : q, i * .078, 0, -.99 + Math.abs(i) * .035, 0, -i * .33);
  for (const s of [-1, 1]) { const big = s > 0 ? 1.18 : .96; k.as(18).loft([[s * .09, 0, .3, .03, .03], [s * .2, .0, .42, .036, .034], [s * .3, .01, .5, .042, .036], [s * .31, .01, .58, .03, .028]], q, 8);
    k.loft([[s * .31, .01, .56, .03, .03], [s * .325, .01, .64, .085 * big, .058], [s * .33, .01, .76, .1 * big, .066], [s * .31, .01, .87, .062 * big, .048], [s * .285, .01, 1.0, .03, .028], [s * .25, .01, 1.09, .006, .006]], w, 12).loft([[s * .385, .015, .8, .04, .036], [s * .41, .015, .9, .034, .03], [s * .375, .015, 1.0, .02, .02], [s * .32, .015, 1.07, .005, .005]], q, 8);
    k.as(17); for (let i = 0; i < 4; i++) { const z = .22 - i * .11, y = .02; k.loft([[s * .1, 0, z, .018], [s * .27, .07, z + .06 - i * .05, .016], [s * .4, -.06, z + .09 - i * .09, .011], [s * .46, -.12, z + .1 - i * .1, .004]], i % 2 ? w : q, 5); }
    k.as(19).loft([[s * .05, .06, .46, .012], [s * .13, .1, .62, .01], [s * .3, .16, .85, .008], [s * .52, .18, .86, .006], [s * .78, .14, .6, .003]], '#d9683a', 5).loft([[s * .03, .07, .52, .007], [s * .07, .13, .72, .003]], '#d9683a', 5).as(0).egg(.021, .021, .021, '#0a0b0c', s * .062, .1, .44); }
  const live = airy(new T.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), false, { key: 'bug', vs: `{vec4 ip=vec4(0.,0.,0.,1.);
    #ifdef USE_INSTANCING
    ip=instanceMatrix*ip;
    #endif
    float ph=ip.x*31.+ip.z*17.,X=abs(position.x);if(mk>18.5)transformed.xy+=vec2(.16,.1)*sin(uT*vec2(2.1,2.9)+ph+position.x*2.)*max(0.,X-.05);else if(mk>17.5){float k=position.z-.3;transformed.y+=k*.22*(.5+.5*sin(uT*1.9+ph+sign(position.x)));transformed.x+=k*.1*sin(uT*1.3+ph);}else if(mk>16.5)transformed.yz+=vec2(.09,.08)*sin(uT*vec2(9.,9.)+ph+position.z*26.+vec2(0.,1.6))*smoothstep(.1,.4,X);else if(mk>15.5&&position.z<-.2)transformed.y+=pow(-position.z-.2,1.6)*.35*max(0.,sin(uT*1.3+ph))*sin(uT*21.);}` });
  bugs = new T.InstancedMesh(k.geo(), live, 16); bugs.frustumCulled = false; bugs.castShadow = true; bugs.count = 0; bugs.setColorAt(0, C('#fff')); scene.add(bugs);
}
const deckPoint = (o, x, y, z) => o.set(x, y, z).applyMatrix4(boat.g.matrixWorld);
const SHELL = { blue: '#2f7bff', red: '#e0301c', yellow: '#f2c330', calico: '#d9862c', albino: '#f4f1ea' }, shell = l => l && SHELL[l.color] || '#7a6233';
// The hauling line between the block and his belt: u 0 at the highest place he can reach, 1 at his waist
function tail(u, o) { const I = boat.info, P = boat.man.g.position, B = I.block, q = [P.x - .36, I.deck + 1.02, P.z + (B[2] - P.z) * .35], y = I.deck + 1.86, k = clamp((B[1] - y) / (B[1] - q[1]), 0, .6), t = k + (1 - k) * u; return deckPoint(o, lerp(B[0], q[0], t), lerp(B[1], q[1], t), lerp(B[2], q[2], t)); }
const trapPoint = (o, x, y, z) => o.set(x, y, z).applyMatrix4(trapMesh.matrixWorld), hdA = new T.Vector3(), hdB = new T.Vector3();
// What his body does: hand over hand on the line, then both hands on the trap, then one steadies it while the other sorts
function work(M, v, h, sw, dt) {
  const hauling = h && sw === undefined, near = hauling ? clamp(h.t / h.top, 0, 1) : 0; if (hauling) grip += dt * lerp(1.15, .85, near); // pulls slow down as the weight comes on
  const a = grip * Math.PI * 2, sorting = !!v.cull, T0 = toss && toss.t < 1 ? toss : null; if (toss) toss.t += dt * 2.4; const fl = T0 ? Math.sin(Math.min(1, T0.t) * Math.PI) : 0, dip = sorting ? .5 - .5 * Math.cos(time * 2.6) : 0;
  const lean = hauling ? .2 + Math.sin(a * 2) * .07 - near * .1 : sw !== undefined ? .16 + dip * .1 : 0, twist = hauling ? Math.sin(a) * .16 : sorting ? -.08 + fl * (T0 && T0.keep ? .5 : .12) : 0;
  M.body.rotation.set(lerp(v.speed * .004, lean, hot), twist * hot, -v.turn * .16 * (1 - hot) + Math.sin(time * 1.7) * .02); M.body.position.y = .84 - (hauling ? .03 + Math.sin(a * 2) * .02 : 0) * hot; M.head.rotation.set((hauling ? .12 : sw !== undefined ? .34 : 0) * hot, 0, 0);
  M.legs[0].rotation.x = -.2 * hot; M.legs[1].rotation.x = .17 * hot; M.low[0].rotation.x = .22 * hot; M.low[1].rotation.x = .06 * hot;
  M.arms.forEach((m, i) => { m.rotation.set(-1 + (i ? -1 : 1) * v.turn * .45, 0, (i ? 1 : -1) * .13); M.fore[i].rotation.x = -.3; }); if (hot < .01) return; M.body.updateWorldMatrix(true, true);
  const over = sw === undefined ? 0 : smooth(.05, .5, sw); // letting go of the line, taking hold of the trap
  for (let i = 0; i < 2; i++) {
    if (over < 1) { const q = (grip + i * .5) % 1, down = q < .58, s = down ? q / .58 : (q - .58) / .42, e = s * s * (3 - 2 * s); tail(down ? e : 1 - e, hdA); if (!down) { const k = Math.sin(s * Math.PI); hdA.y += k * .09; M.body.localToWorld(hdB.set((i ? 1 : -1) * .1 * k, 0, 0)).sub(M.body.getWorldPosition(vB)); hdA.add(hdB); } } // pull down, let go, reach up again
    if (over > 0) {
      if (i && sorting) { trapPoint(hdB, lerp(.2, .42, dip), lerp(.12, .62, dip), .16); if (T0) { trapPoint(vB, T0.keep ? 1.05 : -.35, T0.keep ? .55 : .95, T0.keep ? .5 : .3); hdB.lerp(vB, fl); } } else trapPoint(hdB, .4, .3, i ? .24 : -.3);
      over < 1 ? hdA.lerp(hdB, over) : hdA.copy(hdB);
    }
    L.reach(M, i, hdA, hot);
  }
}
function haulFx(S, v, dt) {
  const I = boat.info, b = S.boat, h = v.haul, list = h ? h.list : v.cull, sw = h ? h.swing : v.cull ? 1 : undefined; boat.g.updateMatrixWorld(); hot = lerp(hot, h || v.cull ? 1 : 0, 1 - Math.exp(-dt * 5));
  const M = boat.man, W = I.work, H = I.helm, P = M.g.position; P.set(lerp(H[0], W[0], hot), lerp(H[1], W[1], hot), lerp(H[2], W[2], hot)); M.g.rotation.y = -Math.PI / 2 * hot;
  const on = !!(h || v.cull); trapMesh.visible = on; rope.visible = !!h;
  if (on) {
    deckPoint(vA, -I.side - 1.5, 0, I.block[2]); const y0 = wave(vA.x, vA.z); vA.y = y0;
    if (sw === undefined) { const u = h.t / h.top; vA.y = u < 1 ? lerp(-10, y0 - .5, 1 - Math.pow(1 - u, 1.5)) : y0 + .55 + Math.sin(time * 11) * .12; trapMesh.rotation.set(Math.sin(time * 5) * .16, b.a + Math.sin(time * 2) * .3, Math.sin(time * 4.2) * .2);
      if (Math.random() < dt * (u < 1 ? 14 : 60)) puff(vA.x, y0 + .15, vA.z, u < 1 ? 1 : 2, .35, u < 1 ? .3 : 1.1); }
    else { deckPoint(vB, -I.side + .15, I.rail + .5, I.block[2]); const u = Math.min(1, sw), k = u * u * (3 - 2 * u), bounce = v.cull ? 0 : Math.sin(u * Math.PI); vA.y += .5; vA.lerp(vB, k); vA.y += bounce * .6; trapMesh.rotation.set(boat.g.rotation.x + bounce * .3, b.a, boat.g.rotation.z + bounce * .45, 'YXZ'); if (Math.random() < dt * 70 * (1 - u)) puff(vA.x, vA.y - .5, vA.z, 1, .15, .1); }
    trapMesh.position.copy(vA); trapMesh.updateMatrixWorld(); trapAt.copy(vA);
  }
  if (h) { // the line runs from the block to the trap, shivering harder as the weight comes on
    deckPoint(vB, ...I.block); const amp = sw === undefined ? .05 + .12 * Math.min(1, h.t / h.top) : 0, top = vA.clone(); top.y += .45; const at = u => { const p = vB.clone().lerp(top, u); const j = Math.sin(u * Math.PI) * amp * Math.sin(time * 55 + u * 7); p.x += j * Math.cos(b.a); p.z -= j * Math.sin(b.a); return p; };
    const link = (i, p, q) => { const d = q.clone().sub(p), L = d.length(); dummy.position.copy(p).add(q).multiplyScalar(.5); dummy.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.divideScalar(L || 1)); dummy.scale.set(1, L, 1); dummy.updateMatrix(); rope.setMatrixAt(i, dummy.matrix); };
    for (let i = 0; i < 8; i++) link(i, at(i / 8), at((i + 1) / 8)); const low = tail(1, new T.Vector3()), end = deckPoint(new T.Vector3(), P.x + .12, I.deck + .06, P.z + .3), sag = low.clone().lerp(end, .5); sag.x += (low.x - end.x) * .25; sag.z += (low.z - end.z) * .25; link(8, vB, low); link(9, low, sag); link(10, sag, end); rope.instanceMatrix.needsUpdate = true; // then through the block, through his hands, and down to the deck
  }
  work(M, v, h, sw, dt);
  let n = 0; const put = (x, y, z, rx, ry, rz, sc, l) => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.setScalar(sc); dummy.updateMatrix(); bugs.setMatrixAt(n, dummy.matrix); bugs.setColorAt(n++, C(shell(l))); };
  if (list && sw !== undefined) for (let i = 0; i < Math.min(9, list.length); i++) { const l = list[i], f = Math.max(0, Math.sin(time * (6 + i % 3) + i * 2.1)) ** 3, a = i * 2.4, lx = Math.cos(a) * .17, lz = -.62 + (i * .47) % 1.35, ly = -.24 + Math.floor(i / 3) * .13 + f * .16; vB.set(lx, ly, lz).applyMatrix4(trapMesh.matrixWorld); put(vB.x, vB.y, vB.z, -f * .7 + Math.sin(time * 23 + i) * .12, b.a + a, Math.sin(time * 19 + i * 3) * .3 * (.3 + f), l.c / 3.5 * .62, l); }
  flung = flung.filter(q => { q.t += dt * 1.7; if (q.t >= 1) { if (!q.keep) { puff(q.b.x, .3, q.b.z, 9, .5, 1.1); } return false; } if (n < 16) { const k = q.t; put(lerp(q.a.x, q.b.x, k), lerp(q.a.y, q.b.y, k) + Math.sin(k * Math.PI) * (q.keep ? 1.1 : 2.4), lerp(q.a.z, q.b.z, k), k * 9, q.r, k * 5, q.l.c / 3.5, q.l); } return true; });
  if (v.walk && v.walk.marks) for (const q of v.walk.marks) if (q.kind === 'bug' && n < 16) { const s = q.v > 2 ? Math.sin(time * 26 + q.n) : 0; put(q.x, q.y + .2 + Math.abs(s) * .06, q.z, 0, q.a, s * .12, 1.15, q.n === 3 ? { color: 'blue' } : { color: 'red' }); } // loose in the street, and big enough to see
  bugs.count = n; bugs.instanceMatrix.needsUpdate = true; bugs.instanceColor.needsUpdate = true;
}
function burst(k) { if (!boat) return; const p = trapAt, y = wave(p.x, p.z) + .2; puff(p.x, y, p.z, Math.round(90 * k), .7, 2.2 * k); puff(p.x, y, p.z, Math.round(30 * k), 2, .8); }
function fling(l, keep) { const a = trapAt.clone(); a.y += .5; toss = { t: 0, keep }; const b = new T.Vector3(); if (keep) deckPoint(b, .2, boat.info.deck + .5, boat.info.block[2] - .6); else { deckPoint(b, -boat.info.side - 4.5, 0, boat.info.block[2] + 1); b.y = -.3; } flung.push({ a, b, t: 0, l, keep, r: Math.random() * 6 }); }
let rival;
function raceBoat(S, r, dt) { // Rick, close enough to read his transom
  const kind = Math.max(1, S.hull); if (!r || rival && rival.kind !== kind) { if (rival) { scene.remove(rival.g); rival = null; } if (!r) return; }
  if (!rival) rival = boatModel(kind, '#6a3a92', '#3b2a4a', undefined, 'Slick Deal'); rival.a = r.a; rival.v = r.v; float(rival, r.x, r.z, r.a, r.v, dt); const L = rival.info.L, s = Math.sin(r.a), c = Math.cos(r.a);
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
  const W = G.WEATHER[wx], grey = { clear: 0, hazy: .25, overcast: .72, fog: .85, rain: .85, gale: .95 }[wx], k = cur.w ? 1 - Math.exp(-dt * .8) : 1; if (!cur.w) Object.assign(cur, { w: 1, grey, sea: W.sea, vis: W.vis }); cur.grey = lerp(cur.grey, grey, k); cur.sea = lerp(cur.sea, W.sea * (.8 + .5 * G.exposure(fx, fz)), k); cur.vis = lerp(cur.vis, S.gear.radar ? Math.max(W.vis, .3) : W.vis, k); sea = cur.sea;
  const day = lerp(a[5], b[5], t), dim = 1 - cur.grey * .48; const top = U.uTop.value.set(a[1]).lerp(tmp.set(b[1]), t), hor = U.uHor.value.set(a[2]).lerp(tmp.set(b[2]), t), sc = U.uSunC.value.set(a[3]).lerp(tmp.set(b[3]), t);
  const g = .16 + .5 * day; top.lerp(tmp.setRGB(g * .62, g * .74, g * .84), cur.grey * .85); hor.lerp(tmp.setRGB(g * .98, g * 1.06, g * 1.1), cur.grey * .85); sc.multiplyScalar(1 - cur.grey * .78);
  const n = h < 4.8 || h > 20.4, an = n ? 1.9 : clamp((h - 4.9) / 15.4, 0, 1) * Math.PI, dir = U.uSun.value.set(Math.cos(an) * .95, Math.sin(an) * .78 + .055, .5).normalize();
  sun.color.set(a[3]).lerp(tmp.set(b[3]), t); sun.intensity = lerp(a[4], b[4], t) * (1 - cur.grey * .72); sun.target.position.set(fx, 0, fz); sun.position.set(fx, 0, fz).addScaledVector(dir, 260);
  hemi.color.copy(top).lerp(hor, .5).lerp(tmp.set('#c8d4f0'), .35); hemi.groundColor.set('#6d6a52').multiplyScalar(.35 + .65 * day); hemi.intensity = lerp(1.9, 2.5, day) * (1 + .45 * (1 - Math.abs(day * 2 - 1.1)) * (day > .1 ? 1 : 0)) * (1 - .2 * cur.grey); const dawn = Math.max(0, 1 - Math.abs(h - 5.6) / 2.4), eve = Math.max(0, 1 - Math.abs(h - 19.6) / 1.6); U.uMist.value = (.62 * dawn + .34 * eve + .05) * (1 - .4 * cur.grey) ; cur.bank = lerp(cur.bank || 0, wx === 'fog' ? 1 : wx === 'hazy' ? .22 * dawn : .3 * dawn * (1 - cur.grey), k); U.uBank.value = tier ? cur.bank : 0; if (!tier) U.uMist.value += .5 * cur.bank; cur.wet = lerp(cur.wet || 0, wx === 'rain' || wx === 'gale' ? 1 : 0, k); U.uWet.value = cur.wet; U.uSwell.value = clamp(.22 + sea * .42, .2, .95); U.uPatch.value = ({ clear: .26, hazy: .34, overcast: .4 }[wx] || .12) * smooth(.3, .8, day) * (tier ? 1 : 0); scene.fog.color.copy(hor); scene.fog.density = U.uFog.value = lerp(.0118, .00115, Math.pow(cur.vis, .55)); U.uLight.value = (.16 + .84 * day) * dim; U.uNight.value = clamp(1 - day * 2.2, 0, 1) * (1 - cur.grey); U.uCloud.value = .2 + cur.grey * .8; U.uSea.value = sea;
  const dark = clamp(1.25 - day * 1.55, 0, 1); U.uDark.value = clamp(1.42 - day * 1.55 + cur.grey * .22, 0, 1); lamp.intensity = Math.max(dark * dark, wx === 'fog' ? .5 : 0) * 420; for (const m of beams) m.material.uniforms.o.value = Math.max(dark, wx === 'fog' ? .55 : cur.grey * .25) * .5; rain.visible = wx === 'rain' || wx === 'gale'; storm = wx === 'gale'; R.toneMappingExposure = lerp(1.12, 1.06, day) + cur.grey * .12; setFoliage(G.seasonOf(S, S.day));
}

const camS = { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 40, z: 0, tx: 0, ty: 0, tz: 0, init: false }; let shake = 0;
let shot = null, reel = false; let shift = 0, slideX = 0, slideY = 0, cullOn = false, panel = false; function camera(mode, b, spd, dt, w) {
  if (camS.fix) { const f = camS.fix; cam.position.set(f[0], f[1], f[2]); cam.lookAt(f[3], f[4], f[5]); return; } // for screenshots
  let px, py, pz, tx, ty, tz, k; const L = boat.info.L;
  if (mode === 'title') { const a = Math.sin(time * .05), tall = innerWidth < innerHeight; tx = tall ? -28 : -14; tz = -140; ty = 5; px = tx + 22 + a * 20; pz = tall ? -34 : -48; py = 11 + Math.sin(time * .1) * 1.5; k = 1; }
  else if (mode === 'reel') { [px, py, pz, tx, ty, tz] = shot; k = 1; }
  else if (mode === 'dock') { const p = Object.values(G.PORTS).sort((q, r) => G.dist(q.dock, b) - G.dist(r.dock, b))[0], [dx, dz] = p.dir, s = innerWidth > 900 ? 24 : 4; tx = p.sx + dx * 9 - dz * s; tz = p.sz + dz * 9 + dx * s; ty = 3; const a = Math.sin(time * .05) * .25; px = tx + dx * 52 - dz * (18 + a * 30); pz = tz + dz * 52 + dx * (18 + a * 30); py = 19; if (!p.houses) { const f = innerWidth > 900; tx = f ? 4 : 18; tz = -122; ty = 4; px = 84 + a * 20; pz = -50; py = 15; } k = 1 - Math.exp(-dt * 2.2); }
  else if (mode === 'show') { const p = G.PORTS.stonington, tall = innerWidth < innerHeight, a = Math.sin(time * .07); tx = life.SKY.x; tz = life.SKY.z; ty = tall ? 25 : 23; px = p.sx - 8.3 + a * .7; pz = p.sz + (tall ? 20.6 : 21.8); py = 5.5 + a * .15; k = 1 - Math.exp(-dt * 1.6); }
  else if (mode === 'walk') { // over the shoulder; with no room behind, look down over the roof
    const D0 = (innerWidth < innerHeight ? 12 : 10.5) * (1 - .42 * petting); let e = clamp(.34 + camS.pitch * .8, .08, 1.2), D = D0 * camS.zoom; const cx = Math.sin(w.yaw), cz = Math.cos(w.yaw), hit = d => { const m = Math.min(1, d * .13), x = w.x - cx * Math.cos(e) * d, z = w.z - cz * Math.cos(e) * d, y = w.y + 1.7 + Math.sin(e) * d; return [shore.solids, shore.wharf].some(L => L.some(q => { const ax = x - q.x, az = z - q.z; return Math.abs(ax) < q.r + 1 && Math.abs(az) < q.r + 1 && y < q.y && Math.abs(ax * q.c - az * q.s) < q.w + m && Math.abs(ax * q.s + az * q.c) < q.d + m; })); };
    const far = D, e0 = e; let best = 0, be = e; for (let up = 0; up < 5; up++) { e = Math.max(e0, Math.min(1.25, e0 + up * .23)); D = far; for (let d = .8; d < far; d += .7) if (hit(d)) { D = Math.max(2.4, d - .9); break; } if (D > best) { best = D; be = e; } if (D > far * .5) break; } D = best; e = be; tx = w.x + cx * 1.5; tz = w.z + cz * 1.5; ty = w.y + 1.9; px = w.x - cx * Math.cos(e) * D; pz = w.z - cz * Math.cos(e) * D; py = w.y + 1.9 + Math.sin(e) * D; k = 1 - Math.exp(-dt * 9); }
  else if (mode === 'place' && w.at.person) { const q = w.at, wide = innerWidth > 900, a = q.f; tx = q.x - Math.cos(a) * (wide ? 2 : 0); tz = q.z + Math.sin(a) * (wide ? 2 : 0); ty = q.y + (wide ? 1.7 : -.75); px = q.x + Math.sin(a) * 6.2; pz = q.z + Math.cos(a) * 6.2; py = q.y + 2.2; k = 1 - Math.exp(-dt * 4); }
  else if (mode === 'place') { const q = w.at, vf = q.shot ? q.shot.a : q.view === undefined ? q.f : q.view, s = innerWidth > 900 ? 7 : 0, t = Math.sin(time * .2) * 2; tx = q.bx - Math.cos(vf) * s; tz = q.bz + Math.sin(vf) * s; ty = q.y + (innerWidth > 900 ? 3.4 : -2.5); const o = (Math.hypot(q.x - q.bx, q.z - q.bz) + (innerWidth > 900 ? 13 : 17)) * (q.shot ? q.shot.k : 1); px = tx + Math.sin(vf) * o + Math.cos(vf) * (3 + t); pz = tz + Math.cos(vf) * o - Math.sin(vf) * (3 + t); py = q.y + 5; k = 1 - Math.exp(-dt * 3.4); }
  else if (mode === 'haul') { // off the hauling side, low, looking at the rail
    const I = boat.info, f = I.block[2], tall = innerWidth < innerHeight, D = (tall ? 8.2 : 6.6) + I.side * 1.1, at = (x, z) => [b.x + Math.cos(b.a) * x + Math.sin(b.a) * z, b.z - Math.sin(b.a) * x + Math.cos(b.a) * z];
    [tx, tz] = at(-I.side * .55, f - .1); ty = boat.y * .6 + I.rail + .55; [px, pz] = at(-I.side - D * .8, f + D * .62); py = ty + 2.1 + (tall ? 1 : 0); k = 1 - Math.exp(-dt * 5); }
  else { const a = b.a + Math.PI + camS.yaw, D = (14 + L * 1.35) * camS.zoom * (mode === 'haul' ? .62 : 1) * (innerWidth < innerHeight ? 1.2 : 1), e = clamp(.4 + camS.pitch, .09, 1.35); tx = b.x + Math.sin(b.a) * (4 + spd * .12) * (mode === 'haul' ? .1 : 1); tz = b.z + Math.cos(b.a) * (4 + spd * .12) * (mode === 'haul' ? .1 : 1); ty = boat.y * .5 + 2.2; px = b.x + Math.sin(a) * Math.cos(e) * D; pz = b.z + Math.cos(a) * Math.cos(e) * D; py = ty + Math.sin(e) * D; k = 1 - Math.exp(-dt * 4.2); }
  if (!camS.init) { k = 1; camS.init = true; } py = Math.max(py, G.height(px, pz) + (mode === 'walk' ? 1.1 : 3.5), wave(px, pz) + 1.4); for (const [n, v] of [['x', px], ['y', py], ['z', pz], ['tx', tx], ['ty', ty], ['tz', tz]]) camS[n] = lerp(camS[n], v, k);
  shake = Math.max(0, shake - dt * 2.4); cam.position.set(camS.x + (Math.random() - .5) * shake, camS.y + (Math.random() - .5) * shake, camS.z); cam.lookAt(camS.tx, camS.ty, camS.tz);
  if (mode === 'title' || reel) { const f = innerWidth > 900; cam.setViewOffset(innerWidth, innerHeight, f ? -innerWidth * .16 : 0, reel && !f ? innerHeight * .05 : 0, innerWidth, innerHeight); } else { // the harbor panel covers most of a phone, so aim at the part you can still see
    const small = innerWidth <= 700 || innerHeight <= 520, tall = innerWidth < innerHeight, e = 1 - Math.exp(-dt * 7); shift = lerp(shift, cullOn ? 1 : 0, e); slideX = lerp(slideX, panel && small && !tall ? -.29 : 0, k === 1 ? 1 : e); slideY = lerp(slideY, panel && small && tall ? .29 : 0, k === 1 ? 1 : e);
    const oy = (tall ? .13 : .25) * shift + slideY; if (oy > .005 || slideX < -.005) cam.setViewOffset(innerWidth, innerHeight, innerWidth * slideX, innerHeight * oy, innerWidth, innerHeight); else if (cam.view && cam.view.enabled) cam.clearViewOffset(); }
}

let slow = 0, frames = 0, lastT = 0, bad = 0, step = 0, tier = 2, held = false, rayK = 0;
// Looks step down until the picture moves smoothly: reflections go first, then resolution, then the finishing passes.
const LOOKS = [[2, 1], [2, .85], [1, .9], [1, .72], [0, .8], [0, .6], [0, .5]];
const startLook = () => { try { const q = JSON.parse(localStorage.getItem('lt_look')); if (q && Date.now() - q.t < 12096e5) return clamp(q.s | 0, 0, LOOKS.length - 1); } catch (e) { /* private mode */ } return 0; };
function setLook(n, hold) {
  step = clamp(n, 0, LOOKS.length - 1); [tier, quality] = LOOKS[step]; if (hold !== undefined) held = hold; const small = Math.min(innerWidth, innerHeight) < 600;
  L.near.R = [34, 58, 84][tier] * (small ? .85 : 1); L.near.caps = [[70, 20], [190, 50], [420, 110]][tier]; const N = [34, 50, 72][tier] - (small && tier ? 8 : 0); if (L.lawn.live !== N) { L.lawn.live = N; L.lawn.cells.fill(1e6); } L.focus(L.near.x, L.near.z, true); U.uRefOn.value = 0; frames = 0; slow = 0;
  const m = tier === 2 ? 2048 : tier ? 1536 : 1024; if (sun.shadow.mapSize.x !== m) { sun.shadow.mapSize.set(m, m); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } resize();
}
function paint(S, v) { // reflections first, then the scene, then the finishing passes
  const h = S.hour, day = U.uLight.value, low = Math.max(0, 1 - Math.abs(h - 6.4) / 2.6, 1 - Math.abs(h - 18.4) / 2.4); R.shadowMap.autoUpdate = true;
  const calm = 1 - smooth(.95, 1.9, U.uSea.value); if (tier === 2 && calm < .02) U.uRefOn.value = 0; else if (tier === 2) { // a rough sea breaks a reflection up until there's none left
    L.mirror(R, scene, cam, [water, sky, L.lawn.mesh, L.wild, rain, way, ring, ...(throng ? throng.all : []), ...beams, ...beams.map(m => m.userData.glare), ...trees.filter(m => m.userData.k === 'rock' || m.userData.k === 'kelp')], .5); U.uRefOn.value = calm; }
  if (!tier) { R.setRenderTarget(null); R.render(scene, cam); return; }
  rayK = (.1 + .34 * low) * (1 - cur.grey * .85) * smooth(.15, .4, day); L.draw(R, scene, cam, { ao: true, rays: rayK, th: lerp(.62, 1.5, smooth(.2, .8, day)), glow: lerp(.5, .16, smooth(.2, .8, day)) }); R.shadowMap.autoUpdate = true;
}
// v: { mode, speed, turn, heat, target, haul: {t, x, z} | null, way }
function update(dt, S, v) {
  time += dt; U.uT.value = time; const b = S.boat, wx = v.wx || G.skyNow(S); setBoat(S); setWharf(S); light(S, wx, dt, v.mode === 'title' ? 60 : v.walk ? v.walk.x : b.x, v.mode === 'title' ? -100 : v.walk ? v.walk.z : b.z);
  boat.turn = v.turn; float(boat, b.x, b.z, b.a, v.speed, dt); traffic(S, dt); busyTrap = v.haul ? v.haul.id : v.cull && v.cull.trap ? v.cull.trap.id : 0; buoys(S); fx(dt, b, v.speed); critters(dt, b.x, b.z, !!v.haul || !!v.cull); if (v.mode === 'show') for (const g of gulls) g.g.visible = false; shine(time); bob(time);
  U.uHeatOn.value = lerp(U.uHeatOn.value, v.heat ? 1 : 0, dt * 4); ring.visible = !!v.target; if (v.target) { ring.position.set(v.target.x, wave(v.target.x, v.target.z) + .35, v.target.z); const s = 1.25 + Math.sin(time * 5) * .14; ring.scale.set(s, s, s); ring.material.color.set(v.target.bad ? '#ff5a3a' : '#fff3d8'); }
  way.visible = !!v.way; if (v.way) { way.position.set(v.way.x, v.way.y || 0, v.way.z); way.scale.set(1 + Math.sin(time * 3) * .15, 1, 1 + Math.sin(time * 3) * .15); }
  { const f = life.update(dt, S, v, wx); if (f > 0) { hemi.intensity += f * 1.5; sun.intensity += f * .5; } } deckDog(v, dt);
  haulFx(S, v, dt); shoreFx(S, v, dt); raceBoat(S, v.race, dt); surf(dt, b); swing(); U.uBoat.value.set(b.x, b.z, b.a, boat.info.L);
  lamp.position.set(b.x, boat.y + (boat.info.lamp || 3) + .4, b.z); lamp.target.position.set(b.x + Math.sin(b.a) * 30, 0, b.z + Math.cos(b.a) * 30);
  cullOn = !!v.cull; panel = !!v.panel; shot = v.shot; reel = !!v.reel; camera(v.mode, b, v.speed, dt, v.walk); const fv = (innerWidth < innerHeight ? 64 : 52) + (v.race ? 7 : 0) * clamp(v.speed / 25, 0, 1); if (Math.abs(cam.fov - fv) > .05) { cam.fov = lerp(cam.fov, fv, 1 - Math.exp(-dt * 2)); cam.updateProjectionMatrix(); } const s = 4; water.position.set(Math.round(cam.position.x / s) * s, 0, Math.round(cam.position.z / s) * s); sky.position.copy(cam.position); if (rain.visible) { rain.position.set(cam.position.x, cam.position.y - 17 - (time * 38) % 12, cam.position.z); }
  const town = v.mode === 'walk' || v.mode === 'place' || !!camS.fix, ex = v.walk && !camS.fix ? v.walk.x : camS.fix ? camS.fix[0] + (camS.fix[3] - camS.fix[0]) * .45 : cam.position.x, ez = v.walk && !camS.fix ? v.walk.z : camS.fix ? camS.fix[2] + (camS.fix[5] - camS.fix[2]) * .45 : cam.position.z;
  lampLight(ex, ez); if (v.mode === 'title') goTown('stonington'); for (const id in towns) { const t = towns[id], p = G.PORTS[id]; t.signs.visible = Math.hypot(cam.position.x - p.sx, cam.position.z - p.sz) < 260; }
  L.focus(ex, ez); L.mow(ex, ez, town); if (L.wild) { L.wild.visible = Math.hypot(cam.position.x - wx_(0), cam.position.z - wz_(-20)) < 200; for (const m of L.wild.children) m.visible = !m.userData.off && (town || m.userData.id === 'rose' || m.userData.id === 'bay'); }
  if (v.walk && v.mode === 'walk' && !camS.fix) U.uMe.value.set(v.walk.x, v.walk.y + 1.3, v.walk.z, 1); else U.uMe.value.w = 0;
  R.info.reset(); paint(S, v);
  // judge by the clock: skip the first frames after a change, then look at a second and a half at a time
  const now = performance.now(), gap = (now - lastT) / 1000; lastT = now; if (gap > 1.2) { frames = 0; slow = 0; } else if (++frames > 6) slow += gap;
  if (slow > 1.5 && frames > 11) { const f = slow / (frames - 6); frames = 6; slow = 0; if (!held && step < LOOKS.length - 1 && (f > .036 || f > .0215 && f < .031)) { if (++bad > 1 || f > .05) { bad = 0; setLook(step + (f > .1 ? 4 : f > .05 ? 2 : 1)); try { localStorage.setItem('lt_look', JSON.stringify({ s: step, t: Date.now() })); } catch (e) { /* private mode */ } } } else bad = 0; }
}
const project = (x, y, z) => { const p = new T.Vector3(x, y, z).project(cam); return p.z > 1 ? null : { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; };
{ const p = G.PORTS.stonington; deck(p.sx - 8, p.sz + 8, 0, 5, 46, 2.97); deck(p.sx + 4, p.sz - 7, 0, 62, 11, 2.67); }
window.World = { get shore() { return shore; }, get life() { return life; }, towns, goTown, left, burst, fling, init, update, setHeat, project, wave, puff: (x, z, n) => puff(x, .4, z, n || 16, .8, 1.6), shake: n => shake = Math.max(shake, n), cam: camS, info: () => R.info.render, look: setLook, ease(n) { setLook(step + n); try { localStorage.setItem('lt_look', JSON.stringify({ s: step, t: Date.now() })); } catch (e) { /* private mode */ } }, get step() { return step; }, snap: () => camS.init = false, eye: () => cam.position };
})();
