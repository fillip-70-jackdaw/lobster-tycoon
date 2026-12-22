"""Bakes the real Stonington, Maine into game/harbor.js.

usage: python3 tools/bake-harbor.py DIR
DIR holds t1.osm.. (OpenStreetMap API map extracts), dem.tif (lat 44.0743-44.1857, lon -68.70 to -68.55)
and town.tif (lat 44.1525-44.1645, lon -68.6735 to -68.6555), both USGS 3DEP exports in meters.
"""
import sys, glob, math, json, xml.etree.ElementTree as E
import numpy as np
from PIL import Image
from scipy import ndimage as nd
D = sys.argv[1]
N, W = {}, {}
for f in sorted(glob.glob(D + '/t?.osm')):
    r = E.parse(f).getroot()
    tags = lambda e: {t.get('k'): t.get('v') for t in e.findall('tag')}
    for n in r.findall('node'): N[n.get('id')] = (float(n.get('lon')), float(n.get('lat')))
    for w in r.findall('way'): W[w.get('id')] = ([N[q.get('ref')] for q in w.findall('nd') if q.get('ref') in N], tags(w))
KX, KZ, LON, LAT, S = 79900, 111100, -68.6634, 44.1555, .36
town = np.array(Image.open(D + '/town.tif')).astype(float)
wide = np.array(Image.open(D + '/dem.tif')).astype(float)
th, tw = town.shape
def pix(lo, la): return (44.1645 - la) / .012 * th - .5, (lo + 68.6735) / .018 * tw - .5
land = nd.binary_opening(town > 1.45, iterations=1)
lab, k = nd.label(land); sizes = nd.sum(land, lab, range(1, k + 1)); land = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 250])
px = .018 * KX / tw  # meters a pixel
sd = (nd.distance_transform_edt(land) - nd.distance_transform_edt(~land)) * px
soft = nd.gaussian_filter(town, 1.6)
# the shoreline at the public dock is local 0,0
la = LAT + .0015
while True:
    a, b = pix(LON, la)
    if sd[int(a), int(b)] <= 0: break
    la -= .00001
LAT = la; print('shore at', LAT)
loc = lambda lo, la: ((lo - LON) * KX * S, -(la - LAT) * KZ * S)
X0, X1, Z0, Z1 = -152, 200, -160, 72
g = []
for z in range(Z0, Z1 + 1, 4):
    for x in range(X0, X1 + 1, 4):
        lo, la = LON + x / S / KX, LAT - z / S / KZ
        a, b = pix(lo, la); at = lambda A: float(nd.map_coordinates(A, [[a], [b]], order=1, mode='nearest')[0])
        d = at(sd)
        g.append(round(10 * (1.3 + min(1, d / 12) * max(0, at(soft) - 1.2) * .5)) if d > 0 else round(d * S * 10 / 1))
def rect(p):
    p = np.array(p); best = None
    for i in range(len(p) - 1):
        e = p[i + 1] - p[i]
        if np.hypot(*e) < .3: continue
        t = math.atan2(e[1], e[0]); R = np.array([[math.cos(t), math.sin(t)], [-math.sin(t), math.cos(t)]]); q = p @ R.T
        lo, hi = q.min(0), q.max(0); ar = np.prod(hi - lo)
        if best is None or ar < best[0]: c = R.T @ ((lo + hi) / 2); best = (ar, c[0], c[1], hi[0] - lo[0], hi[1] - lo[1], t)
    return best[1:]
B, P, R = [], [], []
inside = lambda x, z, m=0: X0 + m < x < X1 - m and Z0 + m < z < Z1 - m
for p, t in W.values():
    q = [loc(*c) for c in p]
    if not q: continue
    cx, cz = np.mean([c[0] for c in q]), np.mean([c[1] for c in q])
    if 'building' in t and inside(cx, cz, 6):
        x, z, w, d, a = rect(q); B.append([*(round(float(v), 1) for v in (x, z, w, d)), round(a, 2), t.get('name', '')])
    elif t.get('man_made') == 'pier' and inside(cx, cz, 2):
        P.append({'n': t.get('name', ''), 'closed': p[0] == p[-1], 'p': [[round(a, 1), round(b, 1)] for a, b in q]})
    elif t.get('highway') in ('residential', 'tertiary', 'secondary', 'primary', 'unclassified'):
        run = []
        for a, b in zip(q, q[1:]):
            n = max(1, int(math.dist(a, b) / 6))
            for i in range(n):
                c = (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
                if inside(*c, 3): run.append([round(c[0], 1), round(c[1], 1)])
                else:
                    if len(run) > 2: R.append(run)
                    run = []
        if len(run) > 2: R.append(run)
# islands: real outlines, pulled closer together the farther they are from town
PICK = 'Green Island,Russ Island,Peggys Island,Crotch Island,Scott Island,George Head Island,Sand Island,Saint Helena Island,Bold Island,Camp Island,McGlathery Island,Devil Island,Wreck Island,Spruce Island,Merchant Island,Hardwood Island'.split(',')
I, seen = [], set()
def simp(p, e):
    if len(p) < 3: return p
    a, b = np.array(p[0]), np.array(p[-1]); v = b - a; L = np.hypot(*v)
    d = [abs(v[0] * (c[1] - a[1]) - v[1] * (c[0] - a[0])) / L if L > 1e-9 else math.dist(c, a) for c in p]
    i = int(np.argmax(d)); return simp(p[:i + 1], e)[:-1] + simp(p[i:], e) if d[i] > e else [p[0], p[-1]]
for p, t in W.values():
    n = t.get('name')
    if n not in PICK or n in seen or p[0] != p[-1] or t.get('natural') != 'coastline': continue
    seen.add(n); m = [((lo - LON) * KX, -(la - LAT) * KZ) for lo, la in p]; a = np.array(m); lo, hi = a.min(0), a.max(0); c = (lo + hi) / 2; ext = float(np.sqrt(np.prod(hi - lo)))
    size = .98 * ext ** .545; k = size / ext; pts = [[(q[0] - c[0]) * k, (q[1] - c[1]) * k] for q in m]
    e = .35
    while len(simp(pts, e)) > 26: e *= 1.25
    pts = simp(pts, e)[:-1]
    row = lambda la: int((44.1857 - la) / .1114 * 334); col = lambda lo: int((lo + 68.70) / .15 * 450)
    ls, os_ = [q[1] for q in p], [q[0] for q in p]; w = wide[max(0, row(max(ls))):row(min(ls)) + 1, max(0, col(min(os_))):col(max(os_)) + 1]
    I.append({'n': n.replace('Peggys', 'Peggy’s'), 'x': 74 * math.asinh(c[0] / 500), 'z': 34 + 58 * math.asinh(c[1] / 600), 'r': size / 2, 'h': round(max(4, float(w.max()) * .5), 1), 'p': [[round(a, 1), round(b, 1)] for a, b in pts]})
print('missing', set(PICK) - seen)
I.append({'n': 'Two Bush Island', 'x': 74 * math.asinh((-68.66530 - LON) * KX / 500), 'z': 34 + 58 * math.asinh((LAT - 44.14841) * KZ / 600), 'r': 4, 'h': 4, 'p': [[-4, -1], [-1, -3], [3, -2], [4, 1], [1, 3], [-3, 2]]})
I.append({'n': 'Mark Island', 'x': 74 * math.asinh((-68.70315 - LON) * KX / 500), 'z': 34 + 58 * math.asinh((LAT - 44.13433) * KZ / 600), 'r': 9, 'h': 5, 'p': [[-9, -2], [-4, -7], [4, -6], [9, 0], [5, 6], [-4, 7]]})
o = [(i['x'], i['z']) for i in I]
for _ in range(2500):  # leave a channel between neighbours, stay near the true spot
    for i, a in enumerate(I):
        a['x'] += (o[i][0] - a['x']) * .01; a['z'] += (o[i][1] - a['z']) * .01
        for b in I[i + 1:]:
            dx, dz = b['x'] - a['x'], b['z'] - a['z']; d = math.hypot(dx, dz) or 1; need = a['r'] + b['r'] + 34
            if d < need: s = (need - d) / d * .25; b['x'] += dx * s; b['z'] += dz * s; a['x'] -= dx * s; a['z'] -= dz * s
        a['z'] = min(max(a['z'], 120 + a['r']), (240 if 45 < a['x'] < 260 else 300) - a['r'])
for i, a in enumerate(I): a['x'] = round(a['x'], 1); a['z'] = round(a['z'], 1); a['r'] = round(a['r'], 1); print(a['n'], a['x'], a['z'], a['r'], a['h'], len(a['p']), 'moved %.0f' % math.dist(o[i], (a['x'], a['z'])))
for b in B:
    if b[5]: print(b)
for p in P: print(p['n'], p['closed'], p['p'][:6])
print(len(B), len(P), len(R), len(g))
out = {'x0': X0, 'z0': Z0, 'nx': (X1 - X0) // 4 + 1, 'nz': (Z1 - Z0) // 4 + 1, 'h': g, 'buildings': B, 'piers': P, 'roads': R, 'isles': I}
open('game/harbor.js', 'w').write("/* The real Stonington harbor: shoreline, hills, streets, buildings and islands, squeezed to the game's scale.\n   Made by tools/bake-harbor.py. Map data (c) OpenStreetMap contributors, ODbL. Heights from USGS 3DEP. x east, z south, origin at the public dock. */\n(function (root) { const HARBOR = " + json.dumps(out, separators=(',', ':'), ensure_ascii=False) + ";\nif (typeof module !== 'undefined') module.exports = HARBOR; else root.HARBOR = HARBOR; })(typeof window !== 'undefined' ? window : globalThis);\n")
im = Image.new('RGB', (out['nx'], out['nz']))
for i, h in enumerate(g): im.putpixel((i % out['nx'], i // out['nx']), (60, 120 + max(-60, h), 190) if h <= 0 else (min(255, 90 + h), 160, 80))
im = im.resize((out['nx'] * 10, out['nz'] * 10), 0)
from PIL import ImageDraw
d = ImageDraw.Draw(im); U = lambda x, z: ((x - X0) * 2.5, (z - Z0) * 2.5)
for r in R: d.line([U(*q) for q in r], fill=(70, 70, 70), width=3)
for p in P: d.line([U(*q) for q in p['p']], fill=(120, 60, 0), width=3)
for x, z, w, h, a, n in B:
    c, s = math.cos(a), math.sin(a); d.polygon([U(x + c * i * w / 2 - s * j * h / 2, z + s * i * w / 2 + c * j * h / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], fill=(255, 60, 40) if n else (255, 255, 255))
d.rectangle([*U(-46, -18), *U(46, 0)], outline=(255, 0, 255)); d.rectangle([*U(-10, 0), *U(-5, 30)], outline=(255, 0, 255))
im.save(D + '/bake.png')
