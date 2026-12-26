"""Bakes the whole of Penobscot Bay, Port Clyde to Schoodic, into game/bay.js.

usage: python3 tools/bake-bay.py DIR
DIR holds coast.json (Overpass: natural=coastline and place=island|islet, out geom) and t_11_X_Y.png (Terrarium height tiles) for BOX.
One smooth map: true shapes and directions, about 65 meters to a unit, stretched open around the five towns so their own maps
(harbor.js, shores.js) fit without a seam. Every cell of the game grid asks where it is in the real world, so nothing folds or doubles.
"""
import sys, json, math, base64, glob, re
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import RBFInterpolator
D = sys.argv[1]; BOX = (43.72, -69.35, 44.56, -67.95)
LAT, LON, KX, KZ = 44.1555, -68.6634, 79900, 111100
sh = lambda la, lo, e, n: (la + n / 111100, lo + e / (111320 * math.cos(math.radians(la))))
met = lambda la, lo: ((lo - LON) * KX, (la - LAT) * KZ)
X0, Z0, NW, ND = -800, -600, 1600, 1200
# ---- the five towns: pier in the world, true place of the pier, half box, scale at the pier, fisheye radius (0: even scale)
TOWN = dict(
  stonington=((35, -156), (44.15552, -68.6634), (-152, 200, -160, 72), .36, 0),
  rockland=((-573, 118), sh(44.1035, -69.1085, 150, -95), (-150, 150, -168, 116), .44, 150),
  camden=((-551, -224), sh(44.2098, -69.0632, -52, 40), (-150, 130, -150, 118), .5, 150),
  barharbor=((622, -400), sh(44.3915, -68.2043, 5, 40), (-146, 150, -110, 160), .42, 170),
  matinicus=((-190, 420), sh(43.8635, -68.8885, 262, 190), (-122, 82, -112, 118), .12, 350))
# where other places fall: world spot, true spot. The ones near a town are real points on its shore, set where the town's own map leaves off
PIN = [((150, 190), (44.045, -68.625)), ((-235, 95), (44.06, -68.83)), ((-265, -15), (44.135, -68.88)), ((395, 45), (44.16, -68.43)), ((-305, -375), (44.31, -68.905)), ((-320, -235), (44.215, -68.925)), ((455, -95), (44.225, -68.34)),
  ((-800, 480), (43.93, -69.27)), ((-800, -600), (44.42, -69.35)), ((800, -600), (44.50, -68.00)), ((800, 600), (43.80, -68.00)), ((-800, 600), (43.80, -69.30)), ((0, 600), (43.76, -68.65)), ((60, -600), (44.36, -68.62)),
  ((-438, 8), (44.1115, -69.0790)), ((-425, 240), (44.0922, -69.0440)), ((-560, 330), (43.99, -69.10)), ((-460, -52), (44.180, -69.073)),  # Jameson Point, Owls Head, Rockport
  ((-466, -108), (44.198, -69.060)), ((-405, -225), (44.2130, -69.0440)), ((-400, -370), (44.280, -69.007)),  # Camden's outer harbor, Sherman Point, Lincolnville
  ((474, -395), (44.420, -68.262)), ((736, -238), (44.368, -68.190)), ((700, -160), (44.312, -68.190)),  # Hulls Cove, Compass Harbor, Otter Point
  ((-120, -108), (44.166, -68.720)), ((-135, -260), (44.212, -68.745)), ((232, -146), (44.170, -68.582)), ((225, -250), (44.206, -68.562)), ((-20, -478), (44.292, -68.710)), ((30, -335), (44.228, -68.672)), ((110, -400), (44.250, -68.632)), ((290, -300), (44.235, -68.535)),  # Deer Isle
  ((-190, 566), (43.830, -68.888)), ((-120, 580), (43.784, -68.855))]  # Criehaven, Matinicus Rock

g = np.array([p for p, _ in PIN] + [t[0] for t in TOWN.values()], float); r = np.array([met(*q) for _, q in PIN] + [met(*t[1]) for t in TOWN.values()])
f = RBFInterpolator(g / 1000, r / 1000, kernel='thin_plate_spline', smoothing=float(sys.argv[2]) if len(sys.argv) > 2 else .003)
xs, zs = np.meshgrid(np.arange(NW + 1) + X0, np.arange(ND + 1) + Z0); cs = xs[::8, ::8], zs[::8, ::8]
L = f(np.c_[cs[0].ravel(), cs[1].ravel()] / 1000).reshape(*cs[0].shape, 2) * 1000
L = np.stack([nd.map_coordinates(L[..., i], [(zs - Z0) / 8, (xs - X0) / 8], order=1) for i in (0, 1)], -1)
E, N = L[..., 0], L[..., 1]
J = np.gradient(E, axis=1) * -np.gradient(N, axis=0) + np.gradient(E, axis=0) * np.gradient(N, axis=1); print('off the pins by up to', round(float(np.abs(f(g / 1000) - r / 1000).max()), 2), 'km'); print('folded cells', int((J <= 0).sum()))
# ---- sea or land, from the map's own shoreline, at 25 m
S = 25; bx0, bz1 = met(BOX[0], BOX[1]); bx1, bz0 = met(BOX[2], BOX[3]); wd, ht = int((bx1 - bx0) / S), int((bz0 - bz1) / S); px = lambda la, lo: ((met(la, lo)[0] - bx0) / S, (bz0 - met(la, lo)[1]) / S)
im = Image.new('L', (wd, ht), 0); dr = ImageDraw.Draw(im); isl = {}
els = json.load(open(D + '/coast.json'))['elements']; ways = [(e.get('tags', {}), e['geometry']) for e in els if e['type'] == 'way']
for t, p in ways:
    if t.get('natural') == 'coastline': dr.line([px(q['lat'], q['lon']) for q in p], fill=128, width=1)
line = np.array(im) == 128; lab, c = nd.label(~line); sea = lab == lab[ht - 40, wd // 2]; land = ~sea
for e in els:
    n = e.get('tags', {}).get('name'); pl = e.get('tags', {}).get('place')
    if not n or pl not in ('island', 'islet'): continue
    p = e['geometry'] if e['type'] == 'way' else [q for m_ in e['members'] if m_.get('role') in ('outer', '') and m_.get('geometry') for q in m_['geometry']]
    if len(p) < 3: continue
    a = np.array([met(q['lat'], q['lon']) for q in p]); lo, hi = a.min(0), a.max(0); ar = float(np.prod(hi - lo))
    if n not in isl or ar > isl[n][2]: isl[n] = (*((lo + hi) / 2), ar)
# ---- heights
z = 11; tiles = {tuple(map(int, re.findall(r't_11_(\d+)_(\d+)', q)[0])): q for q in glob.glob(D + '/t_11_*.png')}; tx0, ty0 = min(k[0] for k in tiles), min(k[1] for k in tiles); tx1, ty1 = max(k[0] for k in tiles), max(k[1] for k in tiles)
el = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
for (i, j), q in tiles.items(): a = np.array(Image.open(q).convert('RGB')).astype(float); el[(j - ty0) * 256:(j - ty0 + 1) * 256, (i - tx0) * 256:(i - tx0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
lo_, la_ = LON + E / KX, LAT + N / KZ; hx = ((lo_ + 180) / 360 * 2 ** z - tx0) * 256 - .5; hz = ((1 - np.arcsinh(np.tan(np.radians(np.clip(la_, 40, 47)))) / math.pi) / 2 * 2 ** z - ty0) * 256 - .5
raw = nd.map_coordinates(np.maximum(el, 0), [hz, hx], order=1, mode='nearest')
# ---- into the game's space, averaging what each cell covers
ld = nd.map_coordinates(land.astype(np.float32), [(bz0 - N) / S, (E - bx0) / S], order=1, mode='nearest'); sm = nd.gaussian_filter(ld, .9) > .5
lab, c = nd.label(sm); sz = nd.sum(sm, lab, range(1, c + 1)); sm = np.isin(lab, [i + 1 for i, q in enumerate(sz) if q > 34])  # drop specks you couldn't see
hole, c = nd.label(~sm); sz = nd.sum(~sm, hole, range(1, c + 1)); sm |= np.isin(hole, [i + 1 for i, q in enumerate(sz) if q < 4000])  # and ponds
def where(la, lo): e, n = met(la, lo); i = np.argmin((E - e) ** 2 + (N - n) ** 2); return int(xs.flat[i]), int(zs.flat[i])
# Merchant Row has its own islands (harbor.js), so leave that water open
row = json.loads(re.search(r'HARBOR = (\{.*\});', open('game/harbor.js').read()).group(1))['isles']; lab, c = nd.label(sm); big = nd.sum(sm, lab, range(1, c + 1)); mid = nd.center_of_mass(sm, lab, range(1, c + 1)); gone = []
near = np.zeros(sm.shape, bool)
for i in row: near |= (xs - i['x'] - 35) ** 2 + (zs - i['z'] + 156) ** 2 < (i['r'] + 26) ** 2
for i in range(c):
    m = lab == i + 1 if big[i] < 5000 else None
    if m is not None and (m & near).any(): gone.append(i + 1)
sm &= ~np.isin(lab, gone); big_ = sm & near; print('islands left to Merchant Row', len(gone), 'big land inside it', int(big_.sum()))
sm &= ~(near & (zs > -110) & (lab != lab[-100 - Z0, 35 - X0]))
# rivers and bays that run off the map end in a wooded shore
rim = np.maximum(-574 - zs + 6 * np.sin(xs * .05) + 4 * np.sin(xs * .13 + 1), np.maximum(np.where(zs < -230, xs - 782 + 5 * np.sin(zs * .06), -99), -784 - xs + 4 * np.sin(zs * .07))); sm |= rim > 0
d = nd.distance_transform_edt(sm) - nd.distance_transform_edt(~sm); d = nd.gaussian_filter(d, .8)
hh = nd.gaussian_filter(np.where(sm, raw, 0), 5) / np.maximum(.25, nd.gaussian_filter(sm.astype(float), 5)); H = np.maximum(np.minimum(np.maximum(d, 0) * .4, 1.6), 64 * (1 - np.exp(-hh * .0031)) * np.clip(d / 12, 0, 1) + np.minimum(1.6, np.maximum(d, 0) * .4) * .6)
H = np.maximum(H, np.clip(rim, 0, 24) * .45); V = np.where(d > 0, np.minimum(127, np.sqrt(np.maximum(H, .15)) * 12), -np.minimum(127, np.sqrt(np.maximum(-d, .01)) * 11)); V = np.clip(np.round(V[::4, ::4]) + 128, 0, 255).astype('uint8')
NOTE = {k: where(*v) for k, v in json.load(open('tools/bay-places.json'))['points'].items()} if glob.glob('tools/bay-places.json') else {}
names = []
for n, (e, m, ar) in isl.items():
    i = np.argmin((E - e) ** 2 + (N - m) ** 2); X, Z = int(xs.flat[i]), int(zs.flat[i])
    if abs(X) > 790 or abs(Z) > 590: continue
    k = lab[Z - Z0, X - X0]
    if k and k not in gone and sm[Z - Z0, X - X0]: names.append([n, X, Z, int(big[k - 1])])
names.sort(key=lambda q: -q[3]); print(len(names), 'islands named', [q[0] + ' %d,%d %d' % tuple(q[1:]) for q in names[:70]])
open('game/bay.js', 'w').write("/* The real Penobscot Bay, Port Clyde to Schoodic: coast, islands and hills, squeezed to the game's scale.\n   Made by tools/bake-bay.py; don't edit by hand. Map data (c) OpenStreetMap contributors, ODbL. Heights from USGS 3DEP by way of the Terrain Tiles.\n   One byte every four units: over 128 is height, ((v-128)/12)^2; under it is distance offshore, ((128-v)/11)^2. */\n(function (root) { const BAY = " + json.dumps(dict(isles=names[:90], spots=NOTE, v=base64.b64encode(V.tobytes()).decode()), separators=(',', ':'), ensure_ascii=False) + ";\nif (typeof module !== 'undefined') module.exports = BAY; else root.BAY = BAY; })(typeof window !== 'undefined' ? window : globalThis);\n")
np.savez_compressed(D + '/world.npz', E=E[::4, ::4], N=N[::4, ::4], sm=sm[::4, ::4], names=json.dumps({n: isl[n][:2] for n in isl}))  # for bake-chart.py
# ---- a picture to check
rgb = np.zeros((*sm.shape, 3), 'uint8'); rgb[...] = (150, 200, 215); t = np.clip(H * 2.2, 0, 130); rgb[sm] = np.stack([110 + t, 150 + t * .5, 90 + t * .3], -1)[sm]; rgb[J <= 0] = (255, 0, 0); im = Image.fromarray(rgb); dr = ImageDraw.Draw(im); U = lambda x, z: (x - X0, z - Z0)
for n, (at, ll, (a, b, c_, d_), *_) in TOWN.items(): dr.rectangle([*U(at[0] + a, at[1] + c_), *U(at[0] + b, at[1] + d_)], outline=(200, 0, 0)); dr.text(U(*at), n, fill=(200, 0, 0))
for i in row: dr.ellipse([*U(i['x'] + 35 - i['r'], i['z'] - 156 - i['r']), *U(i['x'] + 35 + i['r'], i['z'] - 156 + i['r'])], outline=(255, 120, 0))
for n, X, Z, a in names[:60]: dr.text(U(X, Z), n, fill=(0, 0, 0))
for n, q in NOTE.items(): dr.ellipse([q[0] - X0 - 3, q[1] - Z0 - 3, q[0] - X0 + 3, q[1] - Z0 + 3], fill=(255, 0, 255)); dr.text(U(*q), n, fill=(120, 0, 120))
im.save(D + f'/bay{sys.argv[2] if len(sys.argv) > 2 else str()}.png')
