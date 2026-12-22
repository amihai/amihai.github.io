#!/usr/bin/env python3
"""The naked-eye sky: Yale Bright Star Catalogue (V/50, public domain) down to magnitude 4.9 -> assets/data/stars.json
usage: build_stars.py catalog.gz    (https://cdsarc.cds.unistra.fr/ftp/V/50/catalog.gz)
Each star is four integers: RA*100 (deg), Dec*100 (deg), V*100, (B-V)*100, J2000."""
import gzip, json, os, sys
out = []
for l in gzip.open(sys.argv[1], 'rt', encoding='latin-1'):
    try:
        ra = (int(l[75:77]) + int(l[77:79]) / 60 + float(l[79:83]) / 3600) * 15
        de = (int(l[84:86]) + int(l[86:88]) / 60 + int(l[88:90]) / 3600) * (-1 if l[83] == '-' else 1)
        v = float(l[102:107])
    except ValueError: continue
    try: bv = float(l[109:114])
    except ValueError: bv = .3
    if v <= 4.9 and de > -45: out += [round(ra * 100), round(de * 100), round(v * 100), round(bv * 100)]
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'data', 'stars.json')
json.dump(out, open(p, 'w'), separators=(',', ':'))
print(len(out) // 4, 'stars', os.path.getsize(p), 'bytes')
