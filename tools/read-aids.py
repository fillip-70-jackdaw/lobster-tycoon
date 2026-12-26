#!/usr/bin/env python3
"""Reads lights, buoys and beacons out of the US Coast Guard Light List (Volume I) into tools/aids.json.
usage: pdftotext -layout LightList_V1_2025.pdf ll.txt && python3 tools/read-aids.py ll.txt"""
import re, sys, json, pathlib
BOX = (43.775, -69.32, 44.477, -68.018); L = open(sys.argv[1], errors='ignore').read().split('\n'); out = []; seen = set()
for i, s in enumerate(L):
    m = re.match(r'\s{0,12}(\d+(?:\.\d+)?)\s+(\S.*?)\s*(\d\d)-(\d\d)-(\d\d\.\d+)N(.*)$', s)
    if not m: continue
    k, name, a, b, c, rest = m.groups(); la = int(a) + int(b) / 60 + float(c) / 3600; lo = None; words = [name]; tail = [rest]
    for q in L[i + 1:i + 7]:
        if re.match(r'\s{0,12}\d+(?:\.\d+)?\s+\S.*\d\d-\d\d-\d\d\.\d+N', q): break
        n = re.match(r'(.*?)0?(\d\d)-(\d\d)-(\d\d\.\d+)W(.*)$', q)
        if n and lo is None: lo = -(int(n[2]) + int(n[3]) / 60 + float(n[4]) / 3600); words.append(n[1].strip()); tail.append(n[5])
        elif lo is not None and q.strip() and not q.startswith('http'): words.append(q[:34].strip() if len(q) - len(q.lstrip()) < 14 else ''); tail.append(q[34:])
        elif lo is not None: break
    if lo is None or not (BOX[0] < la < BOX[2] and BOX[1] < lo < BOX[3]): continue
    name = re.sub(r'\s+', ' ', ' '.join(w for w in words if w)).strip(); t = re.sub(r'\s+', ' ', ' '.join(tail)); ch = re.match(r'\s*((?:Fl|Oc|Iso|Q|F|Mo|VQ|L|Al)[A-Za-z0-9+() .]*?(?:\d+(?:\.\d+)?s|(?<=[FQ])[WRG]|\(A\) ?W))', rest); key = (round(la, 4), round(lo, 4))
    if key in seen: continue
    seen.add(key); low = (name + ' ' + t).lower(); body = name.lower()
    kind = 'buoy' if 'buoy' in body else 'beacon' if 'daybeacon' in body or ' on spindle' in low else 'light'
    if kind == 'light' and not ch: continue
    col = 'rw' if 'red and white' in low else 'rg' if re.search(r'(red and green|green and red)', low) else 'br' if 'black and red' in low else 'g' if re.search(r'\bgreen\b(?! sector)|\bSG\b', t) and kind != 'light' or 'green' in t[:60].lower() and kind != 'light' or ' SG ' in t else 'r' if kind != 'light' else 'y' if False else ''
    if kind != 'light' and not re.search(r'red|green|black|white|\bT[RB]\b|S[GR]|JR|JG', t, re.I): continue
    if re.search(r'yellow|white with orange|research|weather', low) and kind != 'light': continue
    out.append(dict(n=name, la=round(la, 5), lo=round(lo, 5), k=kind, c=col, ch=ch[1].strip() if ch else '', s='bell' if 'bell' in low and 'buoy' in body else 'gong' if 'gong' in body else 'whistle' if 'whistle' in body else '', num=(re.search(r'(?:Buoy|Daybeacon|Beacon)\s+(?:.*?\s)?([0-9]+[A-Z]?|[A-Z]{1,3})$', name) or [0, ''])[1]))
F = pathlib.Path(__file__).resolve().parent / 'aids.json'; F.write_text('[\n' + ',\n'.join(json.dumps(q, separators=(',', ':')) for q in out) + '\n]\n')
import collections; print(len(out), collections.Counter((q['k'], q['c']) for q in out)); [print(q['n'], q['la'], q['lo'], '|', q['ch']) for q in out if q['k'] == 'light']; print([ (q['n'], q['num'], q['c'], q['s']) for q in out if q['k'] == 'buoy'][:14])
