#!/usr/bin/env python3
"""Puts the real street names on Stonington's streets in game/harbor.js. Run last, after bake-harbor.py and widen-streets.js.
Run: python3 tools/name-streets.py DIR     (DIR holds the t?.osm extracts that bake-harbor.py reads)
Finds where the baked streets sit on the map by sliding one over the other, then asks each baked street which named one it lies on."""
import sys, glob, json, collections, xml.etree.ElementTree as E, pathlib
import numpy as np
from scipy.spatial import cKDTree
KX, KZ, LON, S = 79900, 111100, -68.6634, .36
F = pathlib.Path(__file__).resolve().parent.parent / 'game/harbor.js'; src = F.read_text(); a = src.index('const HARBOR = ') + 15; z = src.rindex(';\nif (typeof module'); H = json.loads(src[a:z])
N, W = {}, {}
for f in sorted(glob.glob(sys.argv[1] + '/t?.osm')):
    r = E.parse(f).getroot()
    for n in r.findall('node'): N[n.get('id')] = (float(n.get('lon')), float(n.get('lat')))
    for w in r.findall('way'):
        t = {q.get('k'): q.get('v') for q in w.findall('tag')}
        if t.get('highway') in ('residential', 'tertiary', 'secondary', 'primary', 'unclassified'): W[w.get('id')] = ([N[q.get('ref')] for q in w.findall('nd') if q.get('ref') in N], t.get('name', ''))
P, M = [], []
for p, n in W.values():
    for (a0, b0), (a1, b1) in zip(p, p[1:]):
        for i in range(12): P.append(((a0 + (a1 - a0) * i / 12 - LON) * KX * S, b0 + (b1 - b0) * i / 12)); M.append(n)
P = np.array(P); R = np.array([q for r in H['roads'] for q in r]); best = None
for la in np.arange(44.150, 44.160, .00002):
    T = cKDTree(np.c_[P[:, 0], -(P[:, 1] - la) * KZ * S]); d = np.median(T.query(R)[0])
    if best is None or d < best[0]: best = (d, la, T)
print('shore at %.5f, streets off by %.1f' % (best[1], best[0])); names = []
for r in H['roads']:
    c = collections.Counter(M[i] for d, i in zip(*best[2].query(np.array(r))) if d < 14); names.append(c.most_common(1)[0][0] if c else '')
H['names'] = names; print(names); F.write_text(src[:a] + json.dumps(H, separators=(',', ':'), ensure_ascii=False) + src[z:])
