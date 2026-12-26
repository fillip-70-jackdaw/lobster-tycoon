"""Bakes the real Rockland, Camden, Bar Harbor and Matinicus into game/shores.js.

usage: python3 tools/bake-towns.py DIR
DIR holds NAME*.osm (OpenStreetMap API map extracts) and NAME.tif (USGS 3DEP exports, meters) for each town; boxes are in TOWNS.
True directions are kept. Distances shrink with a fisheye: full size at the pier, tighter toward the edge of town.
Positions come out harbor-local, as in game/harbors.js: a along the shore, b out to sea. Heights are on a world-aligned grid.
"""
import sys, re, glob, math, json, multiprocessing, xml.etree.ElementTree as E
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
D = sys.argv[1]
# box; pier (east, north in meters from ref); bearing the pier points; scale at the pier; fisheye radius in meters; game half-box; map turned by; roads to keep; wharf reach
TOWNS = dict(
  rockland=dict(box=(-69.118, 44.093, -69.070, 44.115), ref=(-69.1085, 44.1035), pier=(150, -95), bear=90, s=.44, r0=150, ext=(-150, 150, -168, 116), turn=0, lift=.32, wharf=(-24, 20),
    roads=['Main Street', 'Union Street', 'Limerock Street', 'Museum Street', 'Winter Street', 'School Street', 'Tillson Avenue', 'Park Drive', 'Pleasant Street', 'Summer Street', 'North Main Street', 'Oak Street', 'Park Street', 'Sea Street Place', 'Lindsey Street', 'Elm Street', 'Granite Street', 'Grove Street', 'Myrtle Street', 'Masonic Street', 'Orange Street', 'Lime Street', 'High Street', 'Water Street', 'Commercial Street']),
  camden=dict(box=(-69.074, 44.200, -69.050, 44.216), ref=(-69.0632, 44.2098), pier=(-52, 40), bear=142, s=.5, r0=150, ext=(-150, 130, -150, 118), turn=0, lift=.4, wharf=(-13, 12),
    roads=['Main Street', 'Elm Street', 'Atlantic Avenue', 'Mechanic Street', 'Washington Street', 'Chestnut Street', 'Bay View Street', 'Free Street', 'High Street', 'Sea Street', 'Mountain Street', 'Union Street', 'Megunticook Street', 'Pearl Street', 'Wood Street', 'Commercial Street', 'Eaton Avenue', 'Marine Avenue', 'Willow Street', 'Cross Street', 'Knowlton Street', 'Park Street', 'Alden Street', 'Frye Street', 'Trim Street', 'Central Street', 'Harbor Road', 'Spring Street', 'Bay Road']),
  barharbor=dict(box=(-68.216, 44.380, -68.194, 44.398), ref=(-68.2043, 44.3915), pier=(5, 40), bear=0, s=.42, r0=170, ext=(-146, 150, -110, 160), turn=0, lift=.32, wharf=(-13, 20),
    roads=['Main Street', 'Cottage Street', 'West Street', 'Mount Desert Street', 'Rodick Street', 'Kennebec Street', 'Newport Drive', 'Albert Meadows', 'Shore Path', 'School Street', 'Federal Street', 'Bridge Street', 'Holland Avenue', 'Atlantic Avenue', 'Derby Lane', 'Hancock Street', 'Wayman Lane', 'Eden Street']),
  matinicus=dict(box=(-68.915, 43.835, -68.865, 43.885), ref=(-68.8885, 43.8635), pier=(262, 190), bear=62, s=.12, r0=350, ext=(-122, 82, -112, 118), turn=0, lift=.36, wharf=(-14, 18),
    roads=['North Road', 'South Road', 'Harbor Road', 'Harbor Point Road', 'Burgess Cove Road', 'West Side Road', 'Shag Hollow Road', 'Old Cove Road', 'Southwest Road', 'Condon Cove Road', "Lee's Road", 'Leach Road', 'Markeys Beach Road', 'Airport Road', 'Ice Pond Road', 'Breakwater Road', 'East Road', 'Kuhn Road', 'Flakeyard Road', 'Ripley Lane']))
HW = 2.5
# landmarks: true spot in meters from ref, footprint, setback, street they face ('' = given bearing)
MARKS = dict(
  rockland=[('farnsworth', -92, -7, 17, 13, .6, 'Museum Street|Main Street'), ('strand', -26, -42, 11, 19, .5, 'Main Street'), ('cmca', 13, -33, 15, 9, 1.2, 'Winter Street|Main Street'), ('carriage', -140, 10, 7, 7, 2, ''), ('homestead', -160, -20, 7, 11, 2, ''), ('diner', -40, 40, 8.4, 10, .5, 'Main Street'), ('ferry', 34, 422, 11, 6, 2, 'Main Street'), ('church', -318, 158, 6.4, 12, 1.5, '')],
  camden=[('copera', -214, -45, 16, 19, .8, 'Elm Street|Washington Street|Main Street'), ('camchurch', -375, -195, 7.4, 14, 2, 'Free Street|Elm Street'), ('camlib', -107, 198, 14, 14, 1.4, 'Main Street|Atlantic Avenue')],
  barharbor=[('criterion', -142, -202, 15, 13, .6, 'Cottage Street'), ('saviour', -213, -473, 16, 19, 2, 'Mount Desert Street'), ('jesup', -184, -525, 14, 9, 2, 'Mount Desert Street'), ('bhinn', 137, -102, 18, 17, 2, 'Newport Drive'), ('icecream', -20, -330, 8.4, 9.6, .5, 'Main Street')],
  matinicus=[('matchurch', -314, -16, 6, 11, 1.6, ''), ('school', -378, -283, 6.4, 8.6, 1.6, ''), ('post', -423, -508, 5, 5, 1.2, ''), ('matlib', -330, -200, 3.6, 4.8, 1, '')])
# open ground: name, meters, radius kept clear
PARKS = dict(rockland=[('cooker', 105, -120, 6.5)], camden=[('amphi', -55, 194, 9.5)], barharbor=[('green', -76, -413, 9.5), ('agamont', 48, -52, 8)], matinicus=[])

SHOPLIKE = 'restaurant cafe pub bar ice_cream fast_food'.split()
# no chains, banks or offices on the signs, nothing that already has its own building, nothing closed
SKIP = 'Walgreens|Rite Aid|KeyBank|Bank|TD |US Cellular|The North Face|DQ |Amato|Strand|Criterion|Farnsworth|Farsnsworth|Vacant|Solar|Real Estate|Salon|Barber|Law|CPA|Eyecare|CGX|Stop N Go|Bark Harbor|Brass Compass|Chowder House|Mount Desert Island Ice|Post Office|Barber|Imprints|Design|Studio|Allen Agency|Alliance'
def box_of(p):  # smallest box around a footprint: long side, short side, direction of the long side
    p = np.array(p); best = None
    for i in range(len(p) - 1):
        e = p[i + 1] - p[i]
        if np.hypot(*e) < .5: continue
        t = math.atan2(e[1], e[0]); M = np.array([[math.cos(t), math.sin(t)], [-math.sin(t), math.cos(t)]]); q = p @ M.T; w, d = q.max(0) - q.min(0)
        if best is None or w * d < best[0]: best = (w * d, max(w, d), min(w, d), t if w >= d else t + math.pi / 2)
    return best[1:] if best else (10, 10, 0)

def rect_pts(a, b, w, d, f, m=0):
    s, c = math.sin(f), math.cos(f); return [(a + c * i * (w / 2 + m) + s * j * (d / 2 + m), b - s * i * (w / 2 + m) + c * j * (d / 2 + m)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
def hits(p, q):
    for P in (p, q):
        for i in range(4):
            nx, nz = P[(i + 1) % 4][1] - P[i][1], P[i][0] - P[(i + 1) % 4][0]
            A = [x * nx + z * nz for x, z in p]; B = [x * nx + z * nz for x, z in q]
            if max(A) <= min(B) or max(B) <= min(A): return False
    return True

out = {}
def bake(t):
    C = TOWNS[t]
    x0, y0, x1, y1 = C['box']; lo, la = C['ref']; kx, kz = 111320 * math.cos(math.radians(la)), 111100
    N, W, POI = {}, {}, {}
    for f in sorted(glob.glob(f'{D}/{t}*.osm')):
        r = E.parse(f).getroot(); tags = lambda e: {q.get('k'): q.get('v') for q in e.findall('tag')}
        for n in r.findall('node'):
            N[n.get('id')] = (float(n.get('lon')), float(n.get('lat'))); g_ = tags(n)
            if g_.get('name') and ('shop' in g_ or g_.get('amenity') in SHOPLIKE): POI[g_['name']] = N[n.get('id')]
        for w in r.findall('way'): W[w.get('id')] = ([N[q.get('ref')] for q in w.findall('nd') if q.get('ref') in N], tags(w))
    met = lambda q: ((q[0] - lo) * kx - C['pier'][0], (q[1] - la) * kz - C['pier'][1])
    k = C['s'] * C['r0']; T = math.radians(C['turn'])
    def game(e, n):  # meters from the pier -> world offset x (east), z (south)
        r = math.hypot(e, n); g = k * math.asinh(r / C['r0']) / r if r > 1e-6 else C['s']; x, z = e * g, -n * g; return x * math.cos(T) - z * math.sin(T), x * math.sin(T) + z * math.cos(T)
    B = math.radians(C['bear'] + C['turn']); dx, dz = math.sin(B), -math.cos(B)  # pier direction in the world
    ry = math.atan2(dx, dz); cs, sn = math.cos(ry), math.sin(ry)
    loc = lambda x, z: (x * cs - z * sn, x * sn + z * cs); G = lambda q: loc(*game(*met(q))); GM = lambda e, n: loc(*game(e - C['pier'][0], n - C['pier'][1]))
    # ---- land: sampled in game space, one unit a cell
    dem = np.array(Image.open(f'{D}/{t}.tif')).astype(float); dem[~np.isfinite(dem) | (np.abs(dem) > 1e4)] = -2; hh, ww = dem.shape; res = max((x1 - x0) / ww, (y1 - y0) / hh); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    X0, X1, Z0, Z1 = C['ext']; xs, zs = np.meshgrid(np.arange(X0 - 20, X1 + 21), np.arange(Z0 - 20, Z1 + 21)); u, v = xs * math.cos(T) + zs * math.sin(T), -xs * math.sin(T) + zs * math.cos(T)
    r = np.hypot(u, v) + 1e-9; m = C['r0'] * np.sinh(r / k) / r; e, n = u * m + C['pier'][0], -v * m + C['pier'][1]
    row, col = hh / 2 - (n / kz + la - cy) / res - .5, ww / 2 + (e / kx + lo - cx) / res - .5; el = nd.map_coordinates(dem, [row, col], order=1, mode='nearest')
    # the map's own shoreline decides what is sea: flood from open water, stopped by the coast
    wall = Image.new('L', (xs.shape[1], xs.shape[0]), 0); dr = ImageDraw.Draw(wall); coast = []
    for p, g in W.values():
        if g.get('natural') == 'coastline': q = [game(*met(c)) for c in p]; coast.append(q); dr.line([(a - X0 + 20, b - Z0 + 20) for a, b in q], fill=255)
    land = el > 1.0; land = nd.binary_opening(land, iterations=1); lab, c = nd.label(land); sz = nd.sum(land, lab, range(1, c + 1)); top = nd.maximum(el, lab, range(1, c + 1)); land = np.isin(lab, [i + 1 for i, s in enumerate(sz) if s > 40 and top[i] > 5])
    hole, c = nd.label(~land); sz = nd.sum(~land, hole, range(1, c + 1)); land |= np.isin(hole, [i + 1 for i, s in enumerate(sz) if s < 160])
    A, Bb = xs * cs - zs * sn, xs * sn + zs * cs
    if t == 'rockland':  # Jameson Point and the breakwater are a mile and a half off: brought in close, same bearing
        q = [(119, -40), (127, -8), (126, 24), (117, 56), (113, 88), (107, 104), (106, 118), (116, 126), (134, 122), (160, 96), (200, 70), (200, -40)]; im = Image.new('L', wall.size, 0); ImageDraw.Draw(im).polygon([(a * cs + b * sn - X0 + 20, -a * sn + b * cs - Z0 + 20) for a, b in q], fill=1); land |= np.array(im) > 0
    w0, w1 = C['wharf']; mid, half = (w0 + w1) / 2, (w1 - w0) / 2 + 7; land |= ((A - mid) / half) ** 4 + ((Bb + 12) / 12.5) ** 4 < 1; land &= ~((((A + 6) / 19) ** 2 + ((Bb - 27) / 29) ** 2 < 1) & (Bb > -1.5)); land = nd.gaussian_filter(land.astype(float), 1.8) > .5
    # a way out for boats, straight off the pier, then toward open water
    sd = nd.distance_transform_edt(land) - nd.distance_transform_edt(~land); soft = nd.gaussian_filter(np.clip(np.where(land, el, 1.2), 1.2, 60), 4)
    h = np.where(sd > 0, 1.5 + np.minimum(1, sd / 9) * (.9 + (soft - 1.2) * C['lift']), 0)
    near = np.clip(1 - np.maximum(np.maximum(w0 - A, A - w1) / 10, np.maximum(-14 - Bb, 0) / 12), 0, 1) * (Bb < 1); h = np.where(sd > 0, h * (1 - near) + np.minimum(h, 2.35) * near, h)
    grid = [int(round(h[j, i] * 10)) if sd[j, i] > 0 else int(round(sd[j, i] * 10)) for j in range(20, 20 + Z1 - Z0 + 1, 4) for i in range(20, 20 + X1 - X0 + 1, 4)]
    def at(M, a, b):
        x, z = a * cs + b * sn, -a * sn + b * cs; i, j = int(round(x - X0 + 20)), int(round(z - Z0 + 20)); return float(M[min(max(j, 0), M.shape[0] - 1), min(max(i, 0), M.shape[1] - 1)])
    def ok(a, b, m=12): x, z = a * cs + b * sn, -a * sn + b * cs; return X0 + m < x < X1 - m and Z0 + m < z < Z1 - m
    # ---- streets
    R = []
    for p, g in W.values():
        if g.get('name') not in C['roads'] or not ('highway' in g) or g['highway'] in ('service',) and t != 'barharbor': continue
        q = [G(c) for c in p]; run = []
        for a, b in zip(q, q[1:] + [None]):
            steps = max(1, int(math.dist(a, b) / 2.5)) if b else 1
            for i in range(steps):
                c = (a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps) if b else a
                if ok(*c, 22) and at(sd, *c) > 3: run.append(c)
                else:
                    if len(run) > 2: R.append([g['name'], run])
                    run = []
        if len(run) > 2: R.append([g['name'], run])
    ch = True
    while ch:  # join the pieces of one street
        ch = False
        for i in range(len(R)):
            for j in range(len(R)):
                if i != j and R[i][0] == R[j][0]:
                    for p, q in ((R[i][1], R[j][1]), (R[i][1], R[j][1][::-1]), (R[i][1][::-1], R[j][1])):
                        if math.dist(p[-1], q[0]) < 3.2: R[i][1] = p + q[1:]; del R[j]; ch = True; break
                if ch: break
            if ch: break
    for r_ in R:  # smooth out the kinks
        p = np.array(r_[1])
        for _ in range(2): p[1:-1] = p[1:-1] * .5 + (p[:-2] + p[2:]) * .25
        r_[1] = [tuple(c) for c in p]
    R.sort(key=lambda q: C['roads'].index(q[0])); keep = []
    for n_, p in R:  # drop anything that only doubles a street already there
        far = [c for c in p if all(math.dist(c, o) > 9 for _, q in keep for o in q)]
        if keep and len(far) < len(p) * .45 or len(p) < 5: continue
        keep.append([n_, p])
    net, rest = [keep[0]], keep[1:]; ch = True  # a street that leads nowhere is left out; paths may stand alone
    while ch:
        ch = False
        for q in rest[:]:
            if any(math.dist(c, o) < 6.5 for _, n in net for o in n for c in q[1]): net.append(q); rest.remove(q); ch = True
    print('  not joined up:', [n_ for n_, _ in rest]); R = [q for q in keep if q in net or 'Path' in q[0] or t == 'matinicus']
    # ---- a lane from the pier to the nearest street
    best = min(((math.dist((-8, -15), c), c, n_) for n_, p in R if 'Path' not in n_ for c in p)); 
    if best[0] > 4: a, b = (-8, -13), best[1]; s = max(3, int(math.dist(a, b) / 2.5)); R.append(['Pier Lane', [(a[0] + (b[0] - a[0]) * i / s, a[1] + (b[1] - a[1]) * i / s) for i in range(s + 1)]])
    if t == 'rockland':
        st = min((math.dist((122, -40), c), c) for n_, p in R if n_ == 'Main Street' for c in p)[1]; way = [st, (131, -22), (133, 10), (127, 42), (121, 74), (115, 98), (110, 110)]; p = []
        for a, b in zip(way, way[1:]): s = max(1, int(math.dist(a, b) / 2.5)); p += [(a[0] + (b[0] - a[0]) * i / s, a[1] + (b[1] - a[1]) * i / s) for i in range(s)]
        p = np.array(p + [way[-1]])
        for _ in range(8): p[1:-1] = p[1:-1] * .4 + (p[:-2] + p[2:]) * .3
        R.append(['Breakwater Path', [tuple(c) for c in p]])
    dirt = lambda n_: t == 'matinicus' or 'Path' in n_
    # ---- landmarks at their true spots, then the real buildings, each pulled up to its street
    done = [[]]; L, H = {}, []; parks = []
    parks_ = {}
    solid = [rect_pts((w0 + w1) / 2, -7, w1 - w0 + 2, 12, 0)]
    clear = lambda p, m: all(math.dist(c, o) > (1.7 if dirt(n_) else HW) + m for n_, q in R for o in q for c in p)
    def inside(P, q):  # is q inside rect P
        s = [(P[(i + 1) % 4][0] - P[i][0]) * (q[1] - P[i][1]) - (P[(i + 1) % 4][1] - P[i][1]) * (q[0] - P[i][0]) for i in range(4)]; return all(v > 0 for v in s) or all(v < 0 for v in s)
    def free(P, gap):
        edge = P + [((P[i][0] * (4 - j) + P[(i + 1) % 4][0] * j) / 4, (P[i][1] * (4 - j) + P[(i + 1) % 4][1] * j) / 4) for i in range(4) for j in (1, 2, 3)]
        if any(at(sd, *c) < 2.5 for c in edge) or not all(ok(*c, 20) for c in P): return False
        if max(at(h, *c) for c in P) - min(at(h, *c) for c in P) > 3.2: return False
        if not clear(edge, 1.35) or any(inside(P, o) for _, q in R for o in q): return False
        if any(math.dist(c, o[:2]) < o[2] for c in edge for o in parks): return False
        return not any(hits(P, q) for q in solid)
    def seat(a, b, w, d, back, names, reach, gap):  # nearest clear stretch of street to the true spot
        opts = []
        for n_, q in R:
            if names and n_ not in names.split('|') or not names and 'Path' in n_ and t != 'barharbor': continue
            for i in range(1, len(q) - 1):
                x, z = q[i]; tx, tz = q[i + 1][0] - q[i - 1][0], q[i + 1][1] - q[i - 1][1]; l = math.hypot(tx, tz) or 1; nx, nz = -tz / l, tx / l
                for s in (1, -1):
                    o = (1.7 if dirt(n_) else HW) + 1.5 + back + d / 2; X, Z = x + nx * s * o, z + nz * s * o; e_ = math.dist((X, Z), (a, b))
                    if e_ < reach: opts.append((e_, X, Z, math.atan2(-nx * s, -nz * s), n_))
        for e_, X, Z, f, n_ in sorted(opts):
            P = rect_pts(X, Z, w + gap, d + gap, f)
            if free(P, gap): solid.append(P); return round(X, 1), round(Z, 1), round(f, 3), n_, round(e_, 1)
    for n_, e_, m_, rad in PARKS[t]:
        a, b = GM(e_, m_); best = None
        for i in range(-16, 17):
            for j in range(-16, 17):
                q = (a + i * 1.5, b + j * 1.5); ring = [(q[0] + math.cos(v) * rad, q[1] + math.sin(v) * rad) for v in np.arange(0, 6.3, .4)] + [q]
                if all(at(sd, *c) > 2.5 for c in ring) and clear(ring, .6) and all(math.dist(q, o) > rad + 2 for _, p in R for o in p) and not any(inside(solid[0], c) for c in ring) and not any(math.dist(q, o[:2]) < rad + o[2] for o in parks):
                    dd = math.dist(q, (a, b))
                    if best is None or dd < best[0]: best = (dd, q)
        if best: parks.append((*best[1], rad)); parks_[n_] = [round(best[1][0], 1), round(best[1][1], 1)]; print('  park', n_, parks_[n_], 'moved %.1f' % best[0])
        else: print('  NO ROOM', n_, a, b)
    if t == 'camden':  # the river's last drop, from the street down to the harbor
        a, b = GM(-88, 92); best = None
        for f in np.arange(-3.1, 3.1, .15):
            for i in range(-30, 31):
                for j in range(-30, 31):
                    q = (a + i * 1.5, b + j * 1.5); s_, c_ = math.sin(f), math.cos(f)
                    if not -.5 < at(sd, *q) < 2 or at(sd, q[0] - s_ * 10, q[1] - c_ * 10) < 7 or at(sd, q[0] + s_ * 5, q[1] + c_ * 5) > -3: continue
                    m = (q[0] - s_ * 9.5, q[1] - c_ * 9.5); P = rect_pts(*m, 9, 18, f)
                    if any(at(sd, *v) < -2 for v in P) or not clear(P + [m, q], .2) or any(inside(P, o) for _, u_ in R for o in u_) or hits(P, solid[0]) or any(math.dist(m, o[:2]) < o[2] + 7 for o in parks): continue
                    dd = math.dist(m, (a, b))
                    if best is None or dd < best[0]: best = (dd, q, f, P)
        solid.append(best[3]); L['falls'] = [round(best[1][0], 1), round(best[1][1], 1), round(float(best[2]), 3)]; print('  falls moved %.0f' % best[0], L['falls'])
    for n_, e_, m_, w, d, back, names in MARKS[t]:
        a, b = GM(e_, m_); s = seat(a, b, w, d, back, names, 60, .5)
        if s: L[n_] = s[:3]; print('  %-11s true %5.0f %5.0f  set %6.1f %6.1f on %s, moved %.0f' % (n_, a, b, *s[:2], s[3], s[4]))
        else: print('  NO ROOM', n_, round(a), round(b))
    c_ = []
    def lie(a, b, g, k, lo_, hi_, names=None):  # the footprint as its street sees it: frontage, depth
        o = min(((math.dist((a, b), q[i]), q[i - 1], q[i + 1]) for n_, q in R for i in range(1, len(q) - 1) if not names or n_ in names), default=None)
        if not o: return hi_, hi_
        t = math.atan2(o[2][1] - o[1][1], o[2][0] - o[1][0]); w, d = (g['L'], g['S']) if abs(math.cos(t - g['d'])) > .7 else (g['S'], g['L']); return min(hi_, max(lo_, w * k)), min(hi_, max(lo_, d * k))
    for p, g in W.values():
        if 'building' not in g or len(p) < 4 or g['building'] in ('roof', 'shed', 'garage'): continue
        q = [met(c) for c in p[:-1]]; e_, m_ = np.mean([c[0] for c in q]), np.mean([c[1] for c in q]); a, b = loc(*game(e_, m_)); lng, sht, dr_ = box_of(q + q[:1]); a2, b2 = loc(*game(e_ + math.cos(dr_) * 6, m_ + math.sin(dr_) * 6))
        if not ok(a, b, 14): continue
        ar = abs(sum(q[i][0] * q[i - 1][1] - q[i - 1][0] * q[i][1] for i in range(len(q)))) / 2; c_.append((math.hypot(a, b), a, b, ar, dict(g, L=lng, S=sht, d=math.atan2(b2 - b, a2 - a))))
    shops = dict(rockland='Main Street', camden='Main Street|Elm Street|Mechanic Street|Bay View Street', barharbor='Main Street|Cottage Street|West Street', matinicus='')[t].split('|')
    core = dict(rockland=112, camden=88, barharbor=108, matinicus=0)[t]; c_.sort(key=lambda q: q[0]); used = set()
    for n, (r_, a, b, ar, g) in enumerate(c_):
        if r_ > core: break
        big, dp = lie(a, b, g, .44, 6.6, 13, shops); dp = min(11, max(8, dp)); s = seat(a, b, big, dp, .5, '|'.join(shops), 13, .3)
        if s: H.append([*s[:3], round(big, 1), round(dp, 1), 1, int(float(g.get('building:levels', 0) or 0))]); used.add(n)
    for n_, q in R if core else []:  # Main Street is one brick block after another: close the gaps
        if n_ in shops[:1]:
            for o in q[1:-1]:
                if math.hypot(*o) < core + 10:
                    for wd in (10, 8, 6.4):
                        s = seat(*o, wd, 9, .5, n_, 11, .3)
                        if s: H.append([*s[:3], wd, 9, 1, 0])
    for n, (r_, a, b, ar, g) in enumerate(c_):  # churches where they really stand
        if n in used or g['building'] not in ('church', 'chapel') and g.get('amenity') != 'place_of_worship': continue
        if any(math.dist((a, b), v[:2]) < 14 for v in L.values()): used.add(n); continue
        s = seat(a, b, 6.2, 12, 1.5, '', 26, 1)
        if s: H.append([*s[:3], 6.2, 9.4, 2, 0]); used.add(n); print('  church', g.get('name'), s)
    for n, (r_, a, b, ar, g) in enumerate(c_):
        if n in used or t == 'matinicus' and len(H) > 44 or ar < 45: continue
        w_, d_ = lie(a, b, g, .43, 4.6, 7 if ar < 330 else 10.5); d_ = min(d_, w_ * 1.7); s = seat(a, b, w_, d_, 2.2 if t != 'matinicus' else 3, '', 20 if t != 'matinicus' else 26, 1.9)
        if s: H.append([*s[:3], round(w_, 1), round(d_, 1), 0, int(float(g.get('building:levels', 0) or 0))])
    left = {i for i, q in enumerate(H) if q[5] == 1 and q[3] >= 5.8}; pairs = sorted((math.dist(G(c), H[i][:2]), n_, i) for n_, c in POI.items() for i in left if not re.search(SKIP, n_) and len(n_) < 25); had = set(); named = []
    for dd, n_, i in pairs:  # every shop's own name, on the block nearest its true door
        if dd > 24: break
        if i in left and n_ not in had: left.discard(i); had.add(n_); H[i].append(n_.replace("'", '’')); named.append(n_)
    print('  shops named', len(named), named)
    if t == 'barharbor':  # the boulder, on the water side of the Shore Path
        g_ = GM(341, -299); o = min((math.dist(c, g_), c) for n_, q in R if n_ == 'Shore Path' and len(q) > 20 for c in q[2:])[1]; e_ = min((abs(at(sd, o[0] + math.sin(v) * 5, o[1] + math.cos(v) * 5) - 3), v) for v in np.arange(0, 6.3, .2))[1]; L['balance'] = [round(o[0] + math.sin(e_) * 5, 1), round(o[1] + math.cos(e_) * 5, 1), round(float(e_) + math.pi, 3)]
    simp = lambda p: [[round(a, 1), round(b, 1)] for a, b in p]
    out[t] = dict(dir=[round(dx, 4), round(dz, 4)], x0=X0, z0=Z0, nx=(X1 - X0) // 4 + 1, nz=(Z1 - Z0) // 4 + 1, h=grid, wharf=C['wharf'], roads=[{'n': n_, 'dirt': int(dirt(n_)), 'p': simp(p)} for n_, p in R], marks=L, parks=parks_, houses=H)
    print(t, 'roads', [(n_, len(p)) for n_, p in R], 'buildings', len(H), 'of', len(c_), 'shops', sum(q[5] for q in H), 'high', round(float(h.max()), 1))
    # ---- picture to check
    Z = 5; im = Image.new('RGB', ((X1 - X0) * Z, (Z1 - Z0) * Z)); px = np.zeros((Z1 - Z0, X1 - X0, 3), 'uint8'); s_ = sd[20:20 + Z1 - Z0, 20:20 + X1 - X0]; h_ = h[20:20 + Z1 - Z0, 20:20 + X1 - X0]
    px[..., 0] = np.where(s_ > 0, np.minimum(230, 120 + h_ * 6), 60); px[..., 1] = np.where(s_ > 0, np.minimum(230, 150 + h_ * 4), np.clip(150 + s_, 80, 150)); px[..., 2] = np.where(s_ > 0, 90, 190); im = Image.fromarray(px).resize(im.size, 0); d = ImageDraw.Draw(im); U = lambda a, b: ((a * cs + b * sn - X0) * Z, (-a * sn + b * cs - Z0) * Z)
    for q in coast: d.line([((a - X0) * Z, (b - Z0) * Z) for a, b in q], fill=(0, 0, 160), width=1)
    for n_, p in R: d.line([U(*c) for c in p], fill=(150, 120, 80) if dirt(n_) else (70, 70, 70), width=int((3.4 if dirt(n_) else 5) * Z)); 
    for q in H: d.polygon([U(*c) for c in rect_pts(q[0], q[1], q[3], q[4], q[2])], fill=(150, 60, 45) if q[5] == 1 else (120, 120, 255) if q[5] else (240, 240, 235))
    for n_, q in L.items(): w, dd = ([(m_[3], m_[4]) for m_ in MARKS[t] if m_[0] == n_] or [(4, 4)])[0]; d.polygon([U(*c) for c in rect_pts(q[0], q[1], w, dd, q[2])], fill=(255, 200, 0)); d.text(U(q[0], q[1]), n_, fill=(0, 0, 0))
    for n_, q in parks_.items(): d.text(U(*q), n_, fill=(255, 0, 255))
    for n_, p in R: d.text(U(*p[len(p) // 2]), n_, fill=(255, 255, 255))
    d.polygon([U(*c) for c in rect_pts((w0 + w1) / 2, -7, w1 - w0, 11, 0)], outline=(255, 0, 255)); d.polygon([U(*c) for c in rect_pts(-8, 8, 5, 46, 0)], outline=(255, 0, 255)); im.save(f'{D}/bake_{t}.png'); return t, out[t]
with multiprocessing.Pool(4) as pool: out = dict(pool.map(bake, TOWNS))
open('game/shores.js', 'w').write("/* The real Rockland, Camden, Bar Harbor and Matinicus: shorelines, hills, streets and buildings, squeezed to the game's scale.\n   Made by tools/bake-towns.py; don't edit by hand. Map data (c) OpenStreetMap contributors, ODbL. Heights from USGS 3DEP. */\n(function (root) { const SHORES = " + json.dumps(out, separators=(',', ':')) + ";\nif (typeof module !== 'undefined') module.exports = SHORES; else root.SHORES = SHORES; })(typeof window !== 'undefined' ? window : globalThis);\n")
