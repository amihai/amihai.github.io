#!/usr/bin/env python3
"""Turns OpenStreetMap + Copernicus DEM into the compact files the presentation loads.

  tools/fetch_data.sh  ->  raw/osm_*.xml, raw/dem.npz      (not committed)
  tools/build_city.py  ->  assets/data/city.json           (buildings, streets, walls, water, trees)
                           assets/data/terrain.bin         (401 x 401 Int16, 6 m grid, decimetres)
                           assets/data/far.bin             (257 x 257 Int16, the mountains around)

Local frame: metres east (x) and north (y) of Piața Sfatului (45.6422 N, 25.5888 E); the renderer uses z = -y.
Footprints, streets, walls and landmarks are real. Heights come from OSM tags where they exist (about 4% of the
buildings); the others are estimated from the district, the footprint and the street, and are not measurements.
"""
import glob, json, math, random, sys, os
import xml.etree.ElementTree as ET
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter, percentile_filter
from shapely.geometry import Polygon, LineString, Point, MultiPolygon, box
from shapely.ops import split, unary_union
from shapely.strtree import STRtree
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'raw')
OUT = os.path.join(HERE, '..', 'assets', 'data')
LAT0, LON0 = 45.6422, 25.5888
_p = math.radians(LAT0)
KX = 111412.84 * math.cos(_p) - 93.5 * math.cos(3 * _p)
KY = 111132.92 - 559.82 * math.cos(2 * _p) + 1.175 * math.cos(4 * _p)
CENTER = (20.0, -70.0)      # the axis of the globe
R_CITY = 1096.0             # buildings up to here belong to the globe
R_OUTER = 1650.0            # simple ones beyond, seen only from inside
rnd = random.Random(1235)


def ll(lat, lon):
    return ((lon - LON0) * KX, (lat - LAT0) * KY)


# ---------------------------------------------------------------- OSM
nodes, ways, rels = {}, {}, {}
for f in sorted(glob.glob(os.path.join(RAW, 'osm_*.xml'))):
    for el in ET.parse(f).getroot():
        tags = {t.get('k'): t.get('v') for t in el.findall('tag')}
        if el.tag == 'node':
            nodes[el.get('id')] = (ll(float(el.get('lat')), float(el.get('lon'))), tags)
        elif el.tag == 'way':
            ways[el.get('id')] = ([n.get('ref') for n in el.findall('nd')], tags)
        elif el.tag == 'relation':
            rels[el.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in el.findall('member')], tags)


def pts(wid):
    return [nodes[i][0] for i in ways[wid][0] if i in nodes]


def ring_join(ids):
    segs = [pts(i) for i in ids if i in ways and len(pts(i)) > 1]
    rings = []
    while segs:
        cur = segs.pop(0)
        grew = True
        while grew and math.dist(cur[0], cur[-1]) > 0.05:
            grew = False
            for k, s in enumerate(segs):
                for a in (s, s[::-1]):
                    if math.dist(cur[-1], a[0]) < 0.05:
                        cur = cur + a[1:]; segs.pop(k); grew = True; break
                if grew: break
        if len(cur) > 3: rings.append(cur)
    return rings


# ---------------------------------------------------------------- terrain
z = np.load(os.path.join(RAW, 'dem.npz'))
dem, dt = z['a'].astype(float), z['t']


def sample(arr, x, y, order=3):
    x, y = np.asarray(x, float), np.asarray(y, float)
    la, lo = LAT0 + y / KY, LON0 + x / KX
    return map_coordinates(arr, [(la - dt[5]) / dt[4] - 0.5, (lo - dt[2]) / dt[0] - 0.5], order=order, mode='nearest')


# The DEM is a surface model (it includes roofs). Under the town take the low envelope of the neighbourhood,
# on the hills keep the surface as it is.
H0 = 587.0                                                   # Piața Sfatului in this DEM: y = 0 in the scene
rows, cols = np.mgrid[0:dem.shape[0], 0:dem.shape[1]]
lat = dt[5] + (rows + .5) * dt[4]; lon = dt[2] + (cols + .5) * dt[0]
PX, PY = (lon - LON0) * KX, (lat - LAT0) * KY
low = gaussian_filter(percentile_filter(dem, 25, size=5), 1.3)
gy, gx = np.gradient(gaussian_filter(dem, 1.5), 30.9, 21.6)
slope = np.hypot(gx, gy)
flat = np.clip((0.24 - slope) / 0.10, 0, 1)
flat = gaussian_filter(flat, 1.0)
ground = dem * (1 - flat) + low * flat
# the ridge of Tâmpa is blunted by the 30 m cells: bring the summit back to its surveyed 960 m
ground = np.where(ground > 700, 700 + (ground - 700) * (260.0 / (951.4 - 700)), ground)

N, STEP = 401, 6.0
g = (np.arange(N) - (N - 1) / 2) * STEP
GX, GY = np.meshgrid(g + CENTER[0], g + CENTER[1])
HT = sample(ground, GX.ravel(), GY.ravel()).reshape(N, N) - H0
HT = gaussian_filter(HT, 1.2)


def elev(x, y):
    return map_coordinates(HT, [(np.atleast_1d(y) - GY[0, 0]) / STEP, (np.atleast_1d(x) - GX[0, 0]) / STEP], order=1, mode='nearest')


# ---------------------------------------------------------------- districts
OLD = Polygon([(-232, -140), (-190, -67), (-140, 2), (-108, 54), (-98, 91), (-92, 166), (-92, 392), (62, 392), (330, 332), (522, 292),
               (712, 98), (728, 70), (742, 50), (690, 2), (456, -149), (357, -217), (231, -326), (137, -421), (14, -562), (-50, -496),
               (-102, -413), (-168, -372), (-190, -345), (-212, -300), (-240, -190)])
SCHEI = Polygon([(-236, -372), (-110, -560), (-40, -640), (60, -720), (-150, -960), (-500, -1300), (-1500, -1400), (-1500, -520), (-700, -460), (-420, -300)])
MAIN_SQ = (17, 5)

# modelled by hand in src/landmarks*.js
CUSTOM = {'287371398', '866090450', '39201232', '39201270', '270789259', '560348172', '270789372', '37576374', '272882595',
          '272883778', '243966776', '243966777', '243966775', '29603043', '314376454', '271103805', '270789225',
          '854939274', '314375354', '197930904', '197930905', '197930906', '222032531'}

STREET_KINDS = {'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'pedestrian', 'living_street', 'primary_link',
                'secondary_link', 'tertiary_link'}
street_lines = [(LineString(pts(i)), w[1]) for i, w in ways.items()
                if w[1].get('highway') in STREET_KINDS and len(pts(i)) > 1 and w[1].get('area') != 'yes']
street_lines += [(LineString(pts(i)), w[1]) for i, w in ways.items() if w[1].get('name') == 'Strada Sforii']
square_rel = next(r for r in rels.values() if r[1].get('name') == 'Piața Sfatului' and r[1].get('place') == 'square')
square_rings = ring_join([m[1] for m in square_rel[0] if m[0] == 'way' and m[2] in ('outer', '')])
square_poly = max((Polygon(r).buffer(0) for r in square_rings), key=lambda p: p.area)
stree = STRtree([s for s, _ in street_lines] + [square_poly.exterior])

# ---------------------------------------------------------------- footprints
raw = []
for i, w in ways.items():
    if 'building' in w[1] and i not in CUSTOM and len(ways[i][0]) > 3:
        p = pts(i)
        if len(p) > 3: raw.append((i, Polygon(p), w[1]))
for i, r in rels.items():
    if 'building' in r[1]:
        outer = ring_join([m[1] for m in r[0] if m[2] in ('outer', '')]); inner = ring_join([m[1] for m in r[0] if m[2] == 'inner'])
        for o in outer:
            raw.append((i, Polygon(o, [h for h in inner if Polygon(o).buffer(.1).contains(Point(h[0]))]), r[1]))

builds = []
for i, p, t in raw:
    if not p.is_valid: p = p.buffer(0)
    if isinstance(p, MultiPolygon): p = max(p.geoms, key=lambda q: q.area)
    if p.is_empty or p.area < 9: continue
    c = p.centroid
    r = math.hypot(c.x - CENTER[0], c.y - CENTER[1])
    if r > R_OUTER: continue
    p = p.simplify(0.3)
    if p.geom_type != 'Polygon' or p.area < 9: continue
    builds.append(dict(id=i, poly=Polygon(p.exterior.coords if p.exterior.is_ccw else p.exterior.coords[::-1], [h.coords for h in p.interiors]), tags=t, r=r))
custom_polys = [Polygon(pts(i)).buffer(0) for i in CUSTOM if i in ways and len(pts(i)) > 3]
tree = STRtree([b['poly'] for b in builds] + custom_polys)
allp = [b['poly'] for b in builds] + custom_polys


def inside_other(x, y, me):
    q = Point(x, y)
    return any(k != me and allp[k].contains(q) for k in tree.query(q))


def ring(p):
    c = list(p.exterior.coords)[:-1]
    if not p.exterior.is_ccw: c.reverse()
    return c


def clean(c, tol=0.035):
    """drop repeated and collinear vertices"""
    out = list(c)
    k = 0
    while k < len(out) and len(out) > 3:
        a, b, d = out[k - 1], out[k], out[(k + 1) % len(out)]
        l1, l2 = math.dist(a, b), math.dist(b, d)
        if l1 < 0.12 or abs((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0])) < tol * l1 * l2: out.pop(k); k = max(0, k - 1); continue
        k += 1
    return out


def cut_reflex(p, depth=0):
    """split a footprint at its reflex corners into (nearly) convex wings"""
    c = clean(ring(p)) if not p.interiors else ring(p)
    if p.interiors:       # a courtyard: open it with a cut through the hole
        h = Polygon(p.interiors[0]); hx, hy = h.centroid.x, h.centroid.y
        x0, y0, x1, y1 = p.bounds
        mrr = h.minimum_rotated_rectangle; mc = list(mrr.exterior.coords)
        d = np.subtract(mc[1], mc[0]); d = d / (np.hypot(*d) + 1e-9)
        ln = LineString([(hx - d[0] * 400, hy - d[1] * 400), (hx + d[0] * 400, hy + d[1] * 400)])
        out = []
        for q in split(p, ln).geoms: out += cut_reflex(q, depth + 1)
        return out
    n = len(c)
    if n < 4 or depth > 11 or p.area < 24: return [p]
    best = None
    for k in range(n):
        a, v, b = c[k - 1], c[k], c[(k + 1) % n]
        e1, e2 = (v[0] - a[0], v[1] - a[1]), (b[0] - v[0], b[1] - v[1])
        l1, l2 = math.hypot(*e1), math.hypot(*e2)
        cr = (e1[0] * e2[1] - e1[1] * e2[0]) / (l1 * l2 + 1e-9)
        if cr > -0.2: continue
        for dx, dy in ((e1[0] / l1, e1[1] / l1), (-e2[0] / l2, -e2[1] / l2)):
            ray = LineString([(v[0] + dx * .02, v[1] + dy * .02), (v[0] + dx * 300, v[1] + dy * 300)])
            hit = ray.intersection(p.exterior)
            if hit.is_empty: continue
            pp = [hit] if hit.geom_type == 'Point' else [q for q in getattr(hit, 'geoms', []) if q.geom_type == 'Point']
            pp = [q for q in pp if math.dist((q.x, q.y), v) > .1]
            if not pp: continue
            q = min(pp, key=lambda q: math.dist((q.x, q.y), v)); L = math.dist((q.x, q.y), v)
            ln = LineString([(v[0] - dx * .05, v[1] - dy * .05), (q.x + dx * .05, q.y + dy * .05)])
            parts = [g for g in split(p, ln).geoms if g.area > .5]
            if len(parts) < 2: continue
            thin = min((g.area / (g.length / 2) for g in parts))
            score = L + (14 if thin < 1.2 else 0)
            if best is None or score < best[0]: best = (score, parts)
    if best is None: return [p]
    out = []
    for q in best[1]: out += cut_reflex(q, depth + 1)
    return out


def edge_info(p, me, orig):
    """outer class of every edge of a wing: 0 courtyard, 1 street, 2 party wall, 3 inside the same building"""
    c = clean(ring(p)); n = len(c); res = []
    po = prep(orig.buffer(-0.05))
    for k in range(n):
        a, b = c[k], c[(k + 1) % n]
        L = math.dist(a, b)
        if L < 1e-6: res.append(3); continue
        nx, ny = (b[1] - a[1]) / L, -(b[0] - a[0]) / L       # outward for ccw
        votes = {2: 0, 3: 0}
        for f in (.2, .5, .8):
            x, y = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
            if po.contains(Point(x + nx * .35, y + ny * .35)): votes[3] += 1
            elif inside_other(x + nx * .55, y + ny * .55, me): votes[2] += 1
        if votes[3] >= 2: res.append(3); continue
        if votes[2] >= 2: res.append(2); continue
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        st = False
        for t in (3.0, 6.5, 10.0):
            q = Point(mx + nx * t, my + ny * t)
            if inside_other(q.x, q.y, me): break
            k2 = stree.nearest(q)
            ln = street_lines[k2][0] if k2 < len(street_lines) else square_poly
            if ln.distance(q) < 3.4: st = True; break
        res.append(1 if st else 0)
    return c, res


def frontage(p, me, orig):
    c, cl = edge_info(p, me, orig); n = len(c); best = None
    for k in range(n):
        if cl[k] != 1: continue
        a, b = np.array(c[k]), np.array(c[(k + 1) % n]); L = np.hypot(*(b - a))
        if best is None or L > best[0]: best = (L, a, (b - a) / max(L, 1e-9))
    return best


def levels_of(b, area, zone, front_len):
    t = b['tags']
    try: lv = float(str(t.get('building:levels', '')).split(';')[0])
    except ValueError: lv = None
    h = None
    if t.get('height'):
        try: h = float(t['height'].split()[0])
        except ValueError: h = None
    cx, cy = b['poly'].centroid.x, b['poly'].centroid.y
    if lv is None:
        dsq = math.hypot(cx - MAIN_SQ[0], cy - MAIN_SQ[1])
        if zone == 'old':
            lv = rnd.choices([1, 2, 3], [10, 48, 42])[0]
            if dsq < 110: lv = rnd.choices([2, 3], [35, 65])[0]
            if front_len and front_len < 7: lv = min(lv, 2)
            if area > 1100: lv = max(lv, 3)
        elif zone == 'schei':
            lv = rnd.choices([1, 2], [60, 40])[0]
            if area > 700: lv = 3
        else:
            lv = rnd.choices([1, 2, 3], [42, 48, 10])[0]
            if area > 620: lv = rnd.choices([2, 3, 4], [30, 45, 25])[0]
        if t.get('building') == 'apartments' and area > 240 and zone == 'out': lv = max(lv, 4)
        if t.get('building') in ('garage', 'garages', 'shed', 'roof'): lv = 1
        if area < 26: lv = 1
    fh = 3.75 if zone == 'old' else 3.05
    eave = h if h and lv <= 1 else lv * fh + (0.9 if zone == 'old' else 0.6)
    if area < 26: eave = 2.6 + rnd.random() * .5
    elif lv == 1 and zone != 'old': eave = 3.4 + rnd.random() * .7
    return max(1, int(round(lv))), eave + rnd.uniform(-.35, .45)


vols, nb = [], 0
for me, b in enumerate(builds):
    P, t = b['poly'], b['tags']; area = P.area; c0 = P.centroid
    zone = 'old' if OLD.contains(c0) else 'schei' if SCHEI.contains(c0) else 'out'
    outer = b['r'] > R_CITY
    if outer and area < 60: continue
    f = frontage(P, me, P)
    lv, eave = levels_of(b, area, zone, f[0] if f else 0)
    flat_roof = t.get('roof:shape') == 'flat' or (lv >= 4 and zone == 'out') or t.get('building') in ('roof', 'supermarket')
    parts = []
    if outer or flat_roof:
        parts = [(P.convex_hull if outer and P.convex_hull.area < P.area * 1.25 else P, 'block' if flat_roof else 'house')]
        if parts[0][0].interiors: parts = [(q, parts[0][1]) for q in cut_reflex(P)]
    elif f and f[0] >= 4.5 and f[0] < 60:
        L, a, u = f; nrm = np.array([-u[1], u[0]])              # inward
        dep = max((np.array(q) - a) @ nrm for q in ring(P))
        want = min(max(10.0, 8.5 + L * .12), 13.5)
        if dep > want + 4.5 and area > 90:
            big = 600
            q0, q1 = a - u * big + nrm * want, a + u * big + nrm * want
            band = Polygon([tuple(a - u * big - nrm * 50), tuple(a + u * big - nrm * 50), tuple(q1), tuple(q0)])
            fr = P.intersection(band); re = P.difference(band)
            geoms = lambda m: [q for q in getattr(m, 'geoms', [m]) if q.geom_type == 'Polygon' and q.area > 5]
            for q in geoms(fr): parts += [(s, 'front') for s in cut_reflex(q)]
            for q in geoms(re): parts += [(s, 'wing') for s in cut_reflex(q)]
        else: parts = [(s, 'front') for s in cut_reflex(P)]
    else: parts = [(s, 'house') for s in cut_reflex(P)]
    gz = float(np.mean(elev([c0.x], [c0.y])))
    if f: gz = float(elev([f[1][0] + f[2][0] * f[0] / 2], [f[1][1] + f[2][1] * f[0] / 2])[0])
    nb += 1; made = 0
    for q, kind in sorted(parts, key=lambda s: -s[0].area):
        q = q.simplify(.25)
        if q.geom_type != 'Polygon' or q.area < 5 or q.buffer(-.55).is_empty: continue
        if kind != 'block' and q.area > .9 * q.convex_hull.area: q = q.convex_hull
        c, cl = edge_info(q, me, P); n = len(c)
        if n < 3 or n > 40: continue
        # roof axis: along the street in front, along the longer side elsewhere
        if kind == 'front' and f is not None: ax = f[2]
        else:
            mr = list(q.minimum_rotated_rectangle.exterior.coords); e1, e2 = np.subtract(mr[1], mr[0]), np.subtract(mr[2], mr[1])
            ax = e1 if np.hypot(*e1) > np.hypot(*e2) else e2
            ax = ax / (np.hypot(*ax) + 1e-9)
        nr = np.array([-ax[1], ax[0]]); w = max(np.array(p) @ nr for p in c) - min(np.array(p) @ nr for p in c); ln = max(np.array(p) @ ax for p in c) - min(np.array(p) @ ax for p in c)
        ev = eave if kind in ('front', 'house', 'block') else max(2.9, eave - rnd.uniform(.8, 3.2))
        tan = rnd.uniform(.98, 1.22) if zone == 'old' else rnd.uniform(.82, 1.1)
        if q.area < 26: tan = .45
        tan = min(tan, 2 * rnd.uniform(6.2, 7.4) / max(w, 1))
        ridge = tan * w / 2
        sides = [abs((np.subtract(c[(k + 1) % n], c[k]) / max(math.dist(c[k], c[(k + 1) % n]), 1e-9)) @ ax) > .8 for k in range(n)]
        lens = [math.dist(c[k], c[(k + 1) % n]) for k in range(n)]
        shed = False
        if kind == 'wing' and w < 6.8:       # narrow courtyard wings lean against the neighbour's wall
            ps = [k for k in range(n) if sides[k] and cl[k] == 2]; es = [k for k in range(n) if sides[k] and cl[k] != 2]
            shed = bool(ps) and bool(es)
        detached = sum(l for l, k in zip(lens, cl) if k in (2, 3)) < .15 * sum(lens)
        endstyle = rnd.random()
        ed = []
        for k in range(n):
            s, off = 0.0, 0.0
            if kind == 'block': s = 0
            elif sides[k]: s = 0 if (shed and cl[k] == 2) else (tan * .72 if shed else tan)
            elif cl[k] in (0, 1) and lens[k] > 2:
                if detached and ln < w * 1.35: s = tan
                elif endstyle < .30: s = tan * 1.15
                elif endstyle < .62: s, off = tan * 1.1, ridge * .52
            if lens[k] < 1.6 and not (n <= 4): s = 0
            ed.append((s, off))
        if kind != 'block' and not any(s for s, _ in ed): ed = [(tan, 0) for _ in ed]
        zb = float(np.min(elev([p[0] for p in c], [p[1] for p in c]))) - 1.2
        flags = {'front': 0, 'wing': 1, 'house': 2, 'block': 3}[kind] | ({'old': 0, 'schei': 1, 'out': 2}[zone] << 2) | (16 if outer else 0) | (32 if shed else 0)
        vols.append([nb, flags, lv if kind != 'wing' else max(1, lv - (1 if ev < eave - 2 else 0)), round(zb * 20), round((gz + ev) * 20), round(gz * 20),
                     [[round(p[0] * 20), round(p[1] * 20), cl[k], round(ed[k][0] * 100), round(ed[k][1] * 20)] for k, p in enumerate(c)]])
        made += 1
print('buildings', nb, 'volumes', len(vols), 'vertices', sum(len(v[6]) for v in vols))

# ---------------------------------------------------------------- streets, walls, water, woods
W_OF = {'primary': 11, 'secondary': 9, 'tertiary': 7.5, 'residential': 5.6, 'unclassified': 5.6, 'pedestrian': 8, 'living_street': 5, 'service': 3.4,
        'footway': 2.2, 'path': 1.4, 'steps': 2.0, 'track': 2.6, 'cycleway': 2, 'primary_link': 7, 'secondary_link': 6, 'tertiary_link': 6}


def near(p, r=1750): return any(math.hypot(a - CENTER[0], b - CENTER[1]) < r for a, b in p)
def enc(p): return [v for a, b in p for v in (round(a * 10), round(b * 10))]


streets = []
for i, w in ways.items():
    k = w[1].get('highway'); p = pts(i)
    if k not in W_OF or len(p) < 2 or not near(p): continue
    if w[1].get('tunnel') in ('yes', 'building_passage'): continue
    paved = w[1].get('surface') in ('sett', 'paving_stones', 'cobblestone', 'compacted', 'unhewn_cobblestone') or k in ('pedestrian', 'living_street')
    cls = 1 if paved else 0 if k in STREET_KINDS or k == 'service' else 2
    if w[1].get('area') == 'yes' and len(p) > 3: streets.append([3, 0, enc(p)]); continue
    streets.append([cls, round(W_OF[k] * 10), enc(p)])
walls = [enc(pts(i)) for i, w in ways.items() if w[1].get('barrier') == 'city_wall' and w[1].get('historic') == 'ruins' and near(pts(i), 1096)]
castle = [enc(pts(i)) for i, w in ways.items() if w[1].get('historic') == 'castle_wall' and near(pts(i), 1096)]
graft = ring_join(['25206997', '560351351', '1304785585'])
sforii = ring_join(['219555764', '715781718', '715781720'])[0]
after_walls = ring_join(['23317157', '560351349', '560351350'])[0]
parks = [enc(pts(i)) for i, w in ways.items() if (w[1].get('leisure') in ('park', 'garden') or w[1].get('landuse') in ('grass', 'village_green', 'cemetery')) and len(pts(i)) > 3 and near(pts(i), 1096)]
trees_osm = [enc([n[0]]) for n in nodes.values() if n[1].get('natural') == 'tree' and near([n[0]], 1096)]
lamps_osm = [enc([n[0]]) for n in nodes.values() if n[1].get('highway') == 'street_lamp' and near([n[0]], 1096)]
benches = [enc([n[0]]) for n in nodes.values() if n[1].get('amenity') == 'bench' and near([n[0]], 1096)]

# woods: OSM forest + the nature reserve on Tâmpa, minus everything built or walked on
woods = []
for r in rels.values():
    if r[1].get('landuse') == 'forest' or r[1].get('name') == 'Aria Protejată Muntele Tâmpa':
        for q in ring_join([m[1] for m in r[0] if m[0] == 'way' and m[2] in ('outer', '')]):
            if math.dist(q[0], q[-1]) < 60: woods.append(Polygon(q).buffer(0))
woods += [Polygon(pts(i)).buffer(0) for i, w in ways.items() if (w[1].get('landuse') == 'forest' or w[1].get('natural') == 'wood') and len(pts(i)) > 3 and pts(i)[0] == pts(i)[-1]]
wood = unary_union(woods)
built = STRtree([b['poly'] for b in builds] + custom_polys)
bp = [b['poly'] for b in builds] + custom_polys
road = STRtree([s for s, _ in street_lines]); rl = [s for s, _ in street_lines]
fp = [LineString(pts(i)) for i, w in ways.items() if w[1].get('highway') in ('footway', 'path', 'steps', 'track', 'service') and len(pts(i)) > 1]
ft = STRtree(fp)
clear_ = [Polygon([(a, b) for a, b in pts(i)]).buffer(0) for i, w in ways.items() if w[1].get('natural') == 'heath' and len(pts(i)) > 3]
pw = prep(wood); GN, GS = 161, 15.0
dens = []
for r in range(GN):
    for c in range(GN):
        x, y = CENTER[0] + (c - (GN - 1) / 2) * GS, CENTER[1] + (r - (GN - 1) / 2) * GS
        q = Point(x, y)
        sl = float(np.hypot(*(np.array([elev([x + 12], [y])[0] - elev([x - 12], [y])[0], elev([x], [y + 12])[0] - elev([x], [y - 12])[0]]) / 24)))
        d = 1.0 if pw.contains(q) else 0.0
        if d == 0 and sl > .22: d = min(.75, (sl - .22) * 4)              # wooded slopes that are not mapped as forest
        k = built.nearest(q); db = bp[k].distance(q)
        if db < 16: d *= max(0, (db - 5) / 11) * .6
        if db > 25 and d < .1 and not OLD.contains(q): d = max(d, .10)
        if any(h.contains(q) for h in clear_): d *= .12
        dens.append(int(round(d * 9)))
print('streets', len(streets), 'walls', len(walls), 'castle', len(castle), 'parks', len(parks), 'graft', [len(g) for g in graft], 'wood cells', sum(v > 4 for v in dens))

os.makedirs(OUT, exist_ok=True)
city = dict(attribution='© OpenStreetMap contributors (ODbL) · Copernicus DEM GLO-30 © DLR/Airbus, ESA', lat0=LAT0, lon0=LON0, h0=H0, center=CENTER,
            volumes=vols, streets=streets, walls=walls, castle=castle, graft=[enc(q) for q in graft], sforii=enc(sforii), afterwalls=enc(after_walls), parks=parks,
            square=enc(ring(square_poly)), trees=trees_osm, lamps=lamps_osm, benches=benches, wood=dict(n=GN, step=GS, d=''.join(map(str, dens))))
json.dump(city, open(os.path.join(OUT, 'city.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
np.round(HT * 10).astype('<i2').tofile(os.path.join(OUT, 'terrain.bin'))

FN, FS = 257, 150.0
fg = (np.arange(FN) - (FN - 1) / 2) * FS
FX, FY = np.meshgrid(fg + CENTER[0], fg + CENTER[1])
fz = np.load(os.path.join(RAW, 'dem_far.npz')) if os.path.exists(os.path.join(RAW, 'dem_far.npz')) else None
if fz is not None:
    a, ft2 = fz['a'].astype(float), fz['t']
    la, lo = LAT0 + FY / KY, LON0 + FX / KX
    FH = map_coordinates(gaussian_filter(a, 1.2), [(la - ft2[5]) / ft2[4] - .5, (lo - ft2[2]) / ft2[0] - .5], order=1, mode='nearest') - H0
    np.round(FH).astype('<i2').tofile(os.path.join(OUT, 'far.bin'))
    print('far', FH.min() + H0, FH.max() + H0)
for f in ('city.json', 'terrain.bin', 'far.bin'):
    if os.path.exists(os.path.join(OUT, f)): print(f, os.path.getsize(os.path.join(OUT, f)))
