#!/usr/bin/env python3
"""Bakes the true nautical chart into game/chart.js: real coastline, depths, hills, lights and buoys, in real proportions.

usage: python3 tools/bake-chart.py DIR   (after tools/bake-bay.py DIR and tools/read-aids.py)
DIR holds coast.json (see bake-bay.py), world.npz (written by bake-bay.py) and depth.tif: NOAA NCEI DEM_all mosaic, box -69.35,43.72,-67.95,44.56, 4000x2400 (keep that shape, or the server widens the box), meters.
The game's world is squeezed; the chart is not. `warp` says where on the chart each spot in the world falls (every 20 units),
and `floor` carries the real seabed back into the world (every 8 units), so the depth finder and the chart agree.
"""
import sys, json, re, base64
import numpy as np, contourpy
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
D = sys.argv[1]; KX, KZ, LAT, LON = 79900, 111100, 44.1555, -68.6634
S, W0, N0 = 65.0, -69.32, 44.477  # meters a chart pixel, west and north edges; the sheet is 1600 x 1200
cx = lambda lo: (lo - W0) * KX / S; cy = lambda la: (N0 - la) * KZ / S
# ---- coast
Q = 3; M = 40; im = Image.new('L', ((1600 + 2 * M) * Q, (1200 + 2 * M) * Q), 0); dr = ImageDraw.Draw(im); pt = lambda q: ((cx(q['lon']) + M) * Q, (cy(q['lat']) + M) * Q)
for e in json.load(open(D + '/coast.json'))['elements']:
    for g, natural in ([(e.get('geometry'), e.get('tags', {}).get('natural'))] if e['type'] == 'way' else [(m.get('geometry'), 'coastline') for m in e['members']]):
        if g and (natural == 'coastline' or g[0] == g[-1]): dr.line([pt(q) for q in g], fill=128, width=1)
line = np.array(im) == 128; lab, n = nd.label(~line); sea = lab == lab[int((cy(43.95) + M) * Q), int((cx(-68.5) + M) * Q)]; land = nd.binary_opening(~sea, iterations=1) | (nd.label(~sea | line)[0] > 0) & ~sea
lab, n = nd.label(land); sz = nd.sum(land, lab, range(1, n + 1)); land = np.isin(lab, [i + 1 for i, v in enumerate(sz) if v > 14])
dem = np.array(Image.open(D + '/depth.tif')).astype(float); dh, dw = dem.shape
yy, xx = np.mgrid[0:land.shape[0], 0:land.shape[1]]; X, Y = (xx + .5) / Q - M, (yy + .5) / Q - M
at = lambda A, x, y: nd.map_coordinates(A, [(44.56 - (N0 - np.asarray(y) * S / KZ)) / .84 * dh - .5, (np.asarray(x) * S / KX + W0 + 69.35) / 1.4 * dw - .5], order=1, mode='nearest')
Z = at(nd.gaussian_filter(dem, .8), X, Y)
def rdp(p, tol):  # drop points that change nothing
    keep = np.zeros(len(p), bool); keep[[0, -1]] = True; st = [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        q = p[a + 1:b]; u = p[b] - p[a]; l = np.hypot(*u); d = np.abs(u[0] * (q[:, 1] - p[a, 1]) - u[1] * (q[:, 0] - p[a, 0])) / l if l > 1e-6 else np.hypot(*(q - p[a]).T); i = int(d.argmax())
        if d[i] > tol: k = a + 1 + i; keep[k] = True; st += [(a, k), (k, b)]
    return p[keep]
AB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
num = lambda v: enc(v * 2 if v >= 0 else -v * 2 - 1)
def enc(v):
    o = ''
    while True:
        d = v & 31; v >>= 5; o += AB[d | (32 if v else 0)]
        if not v: return o
def pack(rings):  # every ring: points in tenths of a pixel, each as the step from the last
    out = []
    for r in rings:
        q = np.round(r * 10).astype(int); d = np.diff(q, axis=0, prepend=[[0, 0]]); d = d[np.any(d != 0, 1)]; out.append(''.join(num(int(v)) for v in d.ravel()))
    return ' '.join(out)
def rings(A, level, tol, small):  # closed outlines, holes too; fill them evenodd
    A = np.pad(A, 1, constant_values=level - 1e3 if level > -1e2 else -1e6); out = []
    for p in contourpy.contour_generator(z=A).lines(level):
        q = (p - .5) / Q - M; ar = abs(np.dot(q[:-1, 0], q[1:, 1]) - np.dot(q[1:, 0], q[:-1, 1])) / 2
        if ar > small:
            k = max(range(len(q)), key=lambda i: q[i, 0]); q = np.r_[q[k:-1], q[:k + 1]]; r = rdp(q, tol)
            if len(r) > 3: out.append(r)
    return out
soft = nd.gaussian_filter(land.astype(float), .8); out = {'land': pack(rings(soft, .5, .16, .5))}
sea_ = np.where(land, 9, np.minimum(Z, -.3)); sea_ = np.where(land, 9, nd.gaussian_filter(np.where(land, 0, sea_), 1.6)); FT = .3048
out['shoal'] = {str(f): pack(rings(nd.gaussian_filter(np.where(land, 0, sea_), 1.4 if f < 100 else 3) + f * FT, 0, .4 if f < 100 else .8, 5 if f < 100 else 60)) for f in (18, 60, 180, 300)}
hill = nd.gaussian_filter(np.where(land, np.maximum(Z, 0), 0), 2.5); out['hill'] = {str(f): pack(rings(hill, f * FT, .6, 40)) for f in (200, 500, 900)}
# ---- soundings, thinned so they never crowd; the first ones show on the whole sheet, the rest as you go closer
dist = nd.distance_transform_edt(~land) / Q; snd = []; r = np.random.default_rng(4); done = np.zeros((0, 2)); inn = (X > 14) & (X < 1586) & (Y > 14) & (Y < 1186)
for tier, gap in enumerate((50, 25, 12.5)):
    c = np.argwhere(inn & (dist > gap * .16 + .8)); c = c[r.permutation(len(c))[:60000]]; grid = {}
    for a, b in done: grid.setdefault((int(a // gap), int(b // gap)), []).append((a, b))
    for j, i in c:
        x, y = X[j, i], Y[j, i]; g = (int(x // gap), int(y // gap))
        if any((x - a) ** 2 + (y - b) ** 2 < gap * gap for u in (-1, 0, 1) for v in (-1, 0, 1) for a, b in grid.get((g[0] + u, g[1] + v), ())): continue
        grid.setdefault(g, []).append((x, y)); snd.append((tier, int(round(x)), int(round(y)), int(round(max(1, -sea_[j, i] / FT)))))
    done = np.array([q[1:3] for q in snd], float)
out['snd'] = [''.join(enc(v) for q in snd if q[0] == t for v in q[1:]) for t in range(3)]
# ---- lights and buoys
aids = json.load(open('tools/aids.json')); out['aids'] = [[round(cx(q['lo']), 1), round(cy(q['la']), 1), q['k'][:2], q['c'], q['num'], q['ch'], q['n'] if q['k'] == 'light' else '', q['s'][:1]] for q in aids]
# ---- peaks: the name's own summit, its height from the survey
PEAK = dict(Cadillac_Mtn=(44.3526, -68.2254), Sargent_Mtn=(44.3426, -68.2726), Mt_Megunticook=(44.2413, -69.0672), Mt_Battie=(44.2222, -69.0697), Ragged_Mtn=(44.2113, -69.1530), Blue_Hill=(44.4340, -68.5910), Mt_Champlain=(44.0670, -68.6260))
out['peak'] = [[n.replace('_', ' '), round(cx(lo)), round(cy(la)), int(round(at(dem, *(np.mgrid[-8:9:.5, -8:9:.5] + np.array([cx(lo), cy(la)])[:, None, None])).max() / FT))] for n, (la, lo) in PEAK.items()]; print(out['peak'])
# ---- where the world's places fall on the chart
Wd = np.load(D + '/world.npz'); E, N = Wd['E'], Wd['N']; isl = json.loads(str(Wd['names'])); gx, gz = np.arange(401) * 4 - 800, np.arange(301) * 4 - 600
chart = lambda e, n: (cx(LON + e / KX), cy(LAT + n / KZ)); U, V = chart(E, N); val = lambda A, x, z: nd.map_coordinates(A, [np.atleast_1d(np.asarray(z) + 600) / 4, np.atleast_1d(np.asarray(x) + 800) / 4], order=1, mode="nearest")
sim = json.loads(__import__('subprocess').check_output(['node', '-e', "const G=require('./game/sim.js');console.log(JSON.stringify({p:Object.values(G.PORTS).map(p=>[p.id,p.dock.x,p.dock.z]),n:G.NAMED.map(i=>[i.n,i.x,i.z]),w:Array.from({length:301*401},(_,k)=>G.depth(k%401*4-800,(k/401|0)*4-600)>1?1:0).join('')}))"]))
wet = np.array(list(map(int, sim['w']))).reshape(301, 401) > 0
PIER = dict(stonington=(44.15480, -68.66450), rockland=(44.1026, -69.1060), camden=(44.2092, -69.0628), barharbor=(44.3925, -68.2045), matinicus=(43.8648, -68.8842)); ap = lambda s: s.replace('’', "'").replace("'", '').lower()
pins = [((x, z), (cx(PIER[i][1]), cy(PIER[i][0])), i) for i, x, z in sim['p']]; key = {ap(n): v for n, v in isl.items()}; key['mark island'] = ((-68.70328 - LON) * KX, (44.13438 - LAT) * KZ)
for n, x, z in sim['n']:
    c = chart(*key[ap(n)]) if ap(n) in key else None
    if c and np.hypot(c[0] - val(U, x, z)[0], c[1] - val(V, x, z)[0]) < 100: pins.append(((x, z), c, n))
    else: print('no true place for', n, c)  # or the map has another island of that name somewhere else
have = np.array([p[0] for p in pins], float); T = cKDTree(have); hold = [(x, z) for x in range(-800, 801, 100) for z in range(-600, 601, 100) if T.query((x, z))[0] > 120]
P = np.r_[have, np.array(hold, float)]; res = np.r_[np.array([[c[0] - val(U, *w)[0], c[1] - val(V, *w)[0]] for w, c, _ in pins]), np.zeros((len(hold), 2))]
print('biggest nudges', sorted([(round(float(np.hypot(*q))), p[2]) for q, p in zip(res, pins)])[-6:])
f = RBFInterpolator(P / 100, res, kernel='thin_plate_spline', smoothing=.02); GX, GZ = np.meshgrid(gx, gz); add = f(np.c_[GX.ravel(), GZ.ravel()] / 100).reshape(301, 401, 2); U, V = U + add[..., 0], V + add[..., 1]
J = np.gradient(U, axis=1) * np.gradient(V, axis=0) - np.gradient(U, axis=0) * np.gradient(V, axis=1); print('folded', int((J <= 0).sum()), 'of', J.size, 'at sea', int((J[wet] <= 0).sum()))
def sealand(u, v): return nd.map_coordinates(land.astype(np.uint8), [np.clip((v + M) * Q - .5, 0, land.shape[0] - 1), np.clip((u + M) * Q - .5, 0, land.shape[1] - 1)], order=0) > 0
w5, h5 = wet[::5, ::5], None; u, v = U[::5, ::5].copy(), V[::5, ::5].copy(); u0, v0 = u.copy(), v.copy()
near = nd.distance_transform_edt(nd.binary_dilation(land), return_distances=False, return_indices=True)
def out_to_sea(u, v):
    j = np.clip(((v + M) * Q - .5).round().astype(int), 0, land.shape[0] - 1); i = np.clip(((u + M) * Q - .5).round().astype(int), 0, land.shape[1] - 1); a, b = near[0][j, i], near[1][j, i]; d = nd.binary_dilation(land)[j, i]; return np.where(d, (b + .5) / Q - M, u), np.where(d, (a + .5) / Q - M, v)
print('water that fell on chart land: %.1f%%' % (100 * sealand(u, v)[w5].mean()))
for _ in range(3):
    a, b = out_to_sea(u, v); du, dv = np.where(w5, a - u0, 0), np.where(w5, b - v0, 0); k = nd.gaussian_filter(w5.astype(float), .5) + 1e-6; u, v = u0 + nd.gaussian_filter(du, .5) / k, v0 + nd.gaussian_filter(dv, .5) / k
print('after: %.1f%%' % (100 * sealand(u, v)[w5].mean()))
b64 = lambda a: base64.b64encode(a.tobytes()).decode(); out['warp'] = b64(np.stack([np.round(u * 10), np.round(v * 10)], -1).astype('<i2'))
# ---- the real seabed under the world, meters; past 20 it is squeezed (Sim.real undoes that)
wat = dem < -.5; num_ = nd.gaussian_filter(np.where(wat, -dem, 0), 2); den = nd.gaussian_filter(wat.astype(float), 2); far1, far2 = nd.gaussian_filter(np.where(wat, -dem, 0), 25), nd.gaussian_filter(wat.astype(float), 25)
deep = np.where(den > .05, num_ / np.maximum(den, .05), far1 / np.maximum(far2, 1e-4)); m = at(deep, U[::2, ::2], V[::2, ::2]); g = np.where(m < 20, m, 20 + (m - 20) * .36); print('seabed', np.percentile(g[wet[::2, ::2]], [5, 25, 50, 75, 95]).round(1))
out['floor'] = b64(np.clip(np.round(g * 3), 6, 255).astype('uint8'))
# ---- the buoys that get a place in the world: lighted ones and bells first, never two close together, never in a harbor mouth
near_ = cKDTree([(x, z) for _, x, z in sim['p']]); wx_, wz_ = np.meshgrid(gx, gz); ww = nd.binary_erosion(wet, iterations=2); sea_t = cKDTree(np.c_[U[ww], V[ww]]); wp = np.c_[wx_[ww], wz_[ww]]; put = []
for q in sorted((q for q in aids if q['k'] == 'buoy'), key=lambda q: -bool(q['ch']) - bool(q['s'])):
    d, i = sea_t.query((cx(q['lo']), cy(q['la']))); x, z = wp[i]
    if d > 9 or abs(x) > 770 or abs(z) > 575 or near_.query((x, z))[0] < 95 or any(np.hypot(x - a[0], z - a[1]) < 40 for a in put): continue
    put.append([int(x), int(z), q['c'], q['ch'], q['s'][:1], q['num']])
out['float'] = put; print(len(put), 'buoys afloat')
lb, n_ = nd.label(land); ar = nd.sum(land, lb, range(1, n_ + 1)) * (S / Q) ** 2 / 1e6; got = {}
for n, (e, m_) in isl.items():  # islands big enough to print, with their size in square km
    x, y = chart(e, m_); i, j = int((y + M) * Q), int((x + M) * Q)
    if 5 < x < 1595 and 5 < y < 1195 and lb[i, j] and .04 < ar[lb[i, j] - 1] < 25 and ar[lb[i, j] - 1] > got.get(lb[i, j], ('', 0, 0, 0))[3] - 1e-9 and lb[i, j] not in got: got[lb[i, j]] = (n, round(x), round(y), round(float(ar[lb[i, j] - 1]), 2))
out['isle'] = sorted(got.values(), key=lambda q: -q[3]); print(len(got), 'islands', [q[0] for q in out['isle'][:12]])
s = json.dumps(out, separators=(',', ':'), ensure_ascii=False)
open('game/chart.js', 'w').write("/* The true chart of Penobscot Bay. Made by tools/bake-chart.py; don't edit by hand.\n   Coast (c) OpenStreetMap contributors, ODbL. Depths and hills: NOAA NCEI. Lights and buoys: US Coast Guard Light List, 2025. */\n(function (root) { const SEACHART = " + s + ";\nif (typeof module !== 'undefined') module.exports = SEACHART; else root.SEACHART = SEACHART; })(typeof window !== 'undefined' ? window : globalThis);\n")
print({k: len(json.dumps(v)) // 1000 for k, v in out.items()}, len(s) // 1000, 'KB', [len(x) for x in out['snd']])
