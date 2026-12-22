#!/usr/bin/env python3
"""Surface textures for the city -> assets/tex/<name>_d.webp (albedo) and <name>_n.webp (normal xy in RG, height in B).

Photographed ones come from Poly Haven (CC0). The ones that make Brașov look like Brașov are drawn here:
the fish-scale clay tiles ("solzi", Biberschwanz), the patched ashlar of the Black Church and the banded plaster.
needs: numpy, scipy, pillow
"""
import io, json, os, sys, urllib.request
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets', 'tex')
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'raw', 'tex')
os.makedirs(OUT, exist_ok=True); os.makedirs(RAW, exist_ok=True)
UA = {'User-Agent': 'brasov-3d-presentation/1.0'}
S = 1024
rng = np.random.default_rng(1235)


def get(url, path):
    if not os.path.exists(path):
        open(path, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read())
    return Image.open(path)


def polyhaven(name):
    fj = os.path.join(RAW, name + '.json')
    if not os.path.exists(fj):
        open(fj, 'wb').write(urllib.request.urlopen(urllib.request.Request(f'https://api.polyhaven.com/files/{name}', headers=UA), timeout=60).read())
    f = json.load(open(fj)); res = {}
    for want, keys in (('d', ('Diffuse',)), ('n', ('nor_gl',)), ('h', ('Displacement', 'AO', 'Rough'))):
        for k in keys:
            if k in f and '1k' in f[k]:
                u = f[k]['1k'].get('jpg', f[k]['1k'].get('png'))['url']
                im = get(u, os.path.join(RAW, f'{name}_{want}' + os.path.splitext(u)[1]))
                a = np.asarray(im.convert('RGB').resize((S, S), Image.LANCZOS)).astype(float) / 255 if im.mode not in ('I;16', 'I') else np.repeat((np.asarray(im).astype(float) / 65535)[..., None], 3, 2)
                res[want] = a; break
    return res


def save(name, d, nx, ny, h, q=84):
    Image.fromarray((np.clip(d, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + '_d.webp'), quality=q, method=6)
    n = np.stack([nx * .5 + .5, ny * .5 + .5, np.clip(h, 0, 1)], -1)
    Image.fromarray((np.clip(n, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + '_n.webp'), quality=88, method=6)
    print(name, *(os.path.getsize(os.path.join(OUT, f'{name}_{k}.webp')) // 1024 for k in 'dn'), 'KB')


def norm01(a):
    lo, hi = np.percentile(a, 1), np.percentile(a, 99)
    return np.clip((a - lo) / (hi - lo + 1e-9), 0, 1)


def from_ph(name, src, mean=None, sat=1.0, neutral=False, contrast=1.0, flip=False):
    t = polyhaven(src); d = t['d'] ** 2.2
    lum = (d @ [.2126, .7152, .0722])[..., None]
    if neutral: d = lum / lum.mean(); d = 1 + (d - 1) * contrast; d = np.repeat(d * (mean or .8), 3, 2)
    else:
        d = lum + (d - lum) * sat
        if mean: d = d * (mean / lum.mean())
        if contrast != 1: m = d.mean((0, 1)); d = m + (d - m) * contrast
    n = t['n']; h = norm01(t['h'][..., 0]) if 'h' in t else norm01(lum[..., 0])
    save(name, np.clip(d, 0, 1) ** (1 / 2.2), n[..., 0] * 2 - 1, n[..., 1] * 2 - 1, h)


def tnoise(cells, seed, octaves=4, gain=.5):
    """tileable value noise"""
    r = np.random.default_rng(seed); out = np.zeros((S, S)); a = 1; tot = 0
    for o in range(octaves):
        c = cells * 2 ** o
        if c > S // 2: break
        g = r.random((c, c)); g = np.pad(g, 2, mode='wrap')
        z = zoom(g, (S / c), order=3, mode='nearest') if False else None
        yy, xx = np.mgrid[0:S, 0:S] / S * c
        i, j = np.floor(yy).astype(int), np.floor(xx).astype(int); fy, fx = yy - i, xx - j
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        G = lambda a_, b_: g[2 + a_ % c, 2 + b_ % c]
        out += a * ((G(i, j) * (1 - fx) + G(i, j + 1) * fx) * (1 - fy) + (G(i + 1, j) * (1 - fx) + G(i + 1, j + 1) * fx) * fy); tot += a; a *= gain
    return out / tot


def normal_from(h, amp):
    """h in metres*amp per pixel; image rows go down, texture v goes up"""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * amp; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * amp
    l = np.sqrt(gx ** 2 + gy ** 2 + 1)
    return -gx / l, gy / l


def lin(*c): return np.array([(v / 255) ** 2.2 for v in c])


def roof_tiles():
    """beaver-tail tiles: 16 across, 18 rows on 2.88 m; the round lower end of each row lies over the next one"""
    M = 2.88; nx, ny = 16, 18; w, e = M / nx, M / ny
    yy, xx = (np.mgrid[0:S, 0:S] + .5) / S * M
    sag = .062
    row0 = np.floor(yy / e).astype(int); out_r = np.full((S, S), 10 ** 6); out_c = np.zeros((S, S), int); lx = np.zeros((S, S)); yb = np.zeros((S, S))
    for dr in (2, 1, 0, -1, -2):
        r = row0 + dr; off = (r % 2) * .5
        cx = xx / w - off; c = np.floor(cx).astype(int); u = cx - c - .5
        b = (r + 1) * e - sag * (1 - np.sqrt(np.clip(1 - (2 * u * .985) ** 2, 0, 1)))
        ok = yy <= b
        out_r = np.where(ok, r, out_r); out_c = np.where(ok, c, out_c); lx = np.where(ok, u, lx); yb = np.where(ok, b, yb)
    t = np.clip(1 - (yb - yy) / (e * 1.35), 0, 1)                      # 0 under the row above, 1 at the free end
    idr, idc = out_r % ny, out_c % nx
    tab = rng.random((ny, nx, 4)); R = tab[idr, idc]
    edge = np.clip((.5 - np.abs(lx)) * w / .006, 0, 1)
    h = .35 + .65 * t; h = h * (.82 + .18 * edge) + (R[..., 3] - .5) * .10
    pal = np.stack([lin(156, 84, 58), lin(138, 70, 50), lin(170, 98, 68), lin(118, 66, 52), lin(146, 92, 72), lin(98, 62, 52)])
    k = np.searchsorted(np.cumsum([.30, .27, .16, .13, .09, .05]), R[..., 0]).clip(0, 5)
    col = pal[k] * (.86 + .28 * R[..., 1:2])
    grime = tnoise(6, 11, 5); fine = tnoise(64, 12, 4)
    col = col * (.72 + .5 * fine[..., None]) * (.80 + .3 * np.clip(grime * 1.6 - .3, 0, 1))[..., None]
    lich = np.clip((tnoise(24, 13, 4) - .62) * 6, 0, 1)[..., None]; col = col * (1 - .35 * lich) + lin(140, 138, 120) * .35 * lich
    ao = np.clip((yy - (yb - e * 1.25)) / .035, 0, 1) if False else np.clip(.42 + t * 1.5, 0, 1)
    col = col * (ao * (.7 + .3 * edge))[..., None]
    nxm, nym = normal_from(gaussian_filter(h, .8, mode='wrap') * .020 / (M / S), 1.0)
    save('roof', np.clip(col, 0, 1) ** (1 / 2.2), nxm, nym, h)


def ashlar():
    """dressed sandstone laid in courses, with the lighter blocks of later repairs (4 m)"""
    M = 4.0; yy, xx = (np.mgrid[0:S, 0:S] + .5) / S * M
    hs = rng.uniform(.30, .46, 40); hs = hs[:10]; hs = hs / hs.sum() * M; ed = np.concatenate([[0], np.cumsum(hs)])
    row = np.clip(np.searchsorted(ed, yy[:, 0], side='right') - 1, 0, 9)
    col = np.zeros((S, S, 3)); H = np.zeros((S, S)); dist = np.zeros((S, S))
    pal = [lin(182, 173, 154), lin(170, 160, 141), lin(194, 183, 160), lin(156, 147, 132), lin(180, 165, 140), lin(163, 156, 146), lin(208, 199, 178), lin(146, 132, 115)]
    pr = np.array([.23, .20, .15, .13, .11, .09, .05, .04])
    for r in range(10):
        m = row == r; ws = rng.uniform(.42, .95, 12); n = np.searchsorted(np.cumsum(ws), M) + 1; ws = ws[:n]; ws = ws / ws.sum() * M; ex = np.concatenate([[0], np.cumsum(ws)]); off = rng.uniform(0, M)
        x = (xx[0] + off) % M; b = np.clip(np.searchsorted(ex, x, side='right') - 1, 0, n - 1)
        cb = np.array([pal[rng.choice(8, p=pr)] * rng.uniform(.88, 1.12) for _ in range(n)]); hb = rng.uniform(-.12, .12, n)
        dx = np.minimum(x - ex[b], ex[b + 1] - x)
        ys = np.where(m)[0]
        for y in ys:
            col[y] = cb[b]; H[y] = hb[b]; dy = min(yy[y, 0] - ed[r], ed[r + 1] - yy[y, 0]); dist[y] = np.minimum(dx, dy)
    wob = (tnoise(40, 21, 3) - .5) * .012
    j = np.clip((dist + wob - .004) / .012, 0, 1)
    pits = np.clip((tnoise(96, 22, 3) - .60) * 5, 0, 1); grain = tnoise(180, 23, 2); stain = tnoise(5, 24, 5)
    h = .55 + H + .28 * (tnoise(18, 25, 4) - .5) - .35 * pits * .5; h = h * j + .12 * (1 - j)
    col = col * (.88 + .24 * grain)[..., None] * (1 - .20 * pits)[..., None] * (.80 + .34 * np.clip(stain * 1.5 - .25, 0, 1))[..., None]
    col = col * j[..., None] + lin(150, 141, 124) * .72 * (1 - j)[..., None]
    nxm, nym = normal_from(gaussian_filter(h, .9, mode='wrap') * .022 / (M / S), 1.0)
    save('ashlar', np.clip(col, 0, 1) ** (1 / 2.2), nxm, nym, np.clip(h, 0, 1))


def banded():
    """plaster with horizontal rustication joints every 0.45 m (2.7 m)"""
    M = 2.7; yy, xx = (np.mgrid[0:S, 0:S] + .5) / S * M; p = .45
    d = np.abs((yy + p / 2) % p - p / 2); r = np.floor(yy / p).astype(int); x = (xx + (r % 2) * .45) % .9; dx = np.minimum(x, .9 - x)
    g = np.minimum(np.clip((d - .006) / .022, 0, 1), np.clip((dx - .004) / .014, 0, 1) * .6 + .4)
    n = tnoise(8, 31, 5); f = tnoise(128, 32, 3); h = .25 + .65 * g + .1 * (f - .5)
    c = .86 * (.94 + .12 * n) * (.97 + .06 * f) * (.66 + .34 * g)
    nxm, nym = normal_from(gaussian_filter(h, 1.0, mode='wrap') * .030 / (M / S), 1.0)
    save('banded', np.repeat(np.clip(c, 0, 1)[..., None], 3, 2) ** (1 / 2.2), nxm, nym, h)


def metal():
    """painted sheet metal / copper: standing seams every 0.5 m (2 m)"""
    M = 2.0; yy, xx = (np.mgrid[0:S, 0:S] + .5) / S * M
    d = np.abs((xx + .25) % .5 - .25); s = np.clip(1 - d / .018, 0, 1); n = tnoise(6, 41, 6, .55); st = np.repeat(tnoise(32, 42, 3)[:1], S, 0)
    h = .3 + .6 * s; c = .80 * (.80 + .34 * n) * (.94 + .12 * st) * (1 - .12 * s)
    nxm, nym = normal_from(gaussian_filter(h, 1.5, mode='wrap') * .025 / (M / S), 1.0)
    save('metal', np.repeat(np.clip(c, 0, 1)[..., None], 3, 2) ** (1 / 2.2), nxm, nym, h)


if __name__ == '__main__':
    roof_tiles(); ashlar(); banded(); metal()
    from_ph('plaster', 'painted_plaster_wall', mean=.86, neutral=True, contrast=.55)
    from_ph('oldplaster', 'white_rough_plaster', mean=.74, sat=.5, contrast=.62)
    from_ph('rubble', 'old_stone_wall', mean=.40, sat=.42, contrast=.72)
    from_ph('brick', 'castle_brick_broken_06', mean=.17, sat=.8)
    from_ph('wood', 'weathered_planks', mean=.115, sat=.9)
    from_ph('shingle', 'wood_planks_grey', mean=.17, sat=.5)
    from_ph('cobble', 'cobblestone_floor_09', mean=.105, sat=.35)
    from_ph('asphalt', 'asphalt_02', mean=.055, sat=.4)
    from_ph('snow', 'snow_02', mean=.82, sat=.5)
    from_ph('rock', 'cliff_side', mean=.30, sat=.22)
    from_ph('table', 'wood_table_worn', mean=.10, sat=.9)
