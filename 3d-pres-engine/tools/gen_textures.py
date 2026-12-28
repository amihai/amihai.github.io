#!/usr/bin/env python3
"""Stone, gravel, soil and leather drawn by code: an example of making a tileable material when no photograph fits.
Search for a photographed or scanned one first (tools/fetch-asset.mjs search "..."); generate when it has to be exact.

    pip install numpy scipy pillow
    python3 tools/gen_textures.py ../my-deck/assets/tex [names...]

travertine  2048 px: 4 x 4 honed slabs of 1.1 m (4.4 m tile), banding and pores, + normal map
marble      1456 x 2048: green breccia, one slab of 2.2 x 3.1 m
onyx        2048 x 1024: golden onyx, 3.0 x 1.55 m, can be mirrored into a book-matched wall
pavers      1024: limestone flags of 0.6 m (2.4 m tile), + normal map
gravel      1024: 1.2 m of fine pale gravel, + normal map
cushion     1024: a tufted leather cushion with panels, piping and buttons, + normal map
ground      1024: 4 m of dry park ground (soil, grass tufts, needles, pebbles), + normal map
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets/tex'
os.makedirs(OUT, exist_ok=True)


def spectral(n, m=None, beta=2.0, sx=1.0, sy=1.0, seed=0):
    """Tileable fractal noise (n rows × m cols) with a 1/f^beta spectrum; sx > 1 stretches features along x."""
    m = m or n
    rng = np.random.default_rng(seed)
    spec = np.fft.fft2(rng.standard_normal((n, m)))
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.fftfreq(m)[None, :] * m
    f = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2)
    f[0, 0] = 1.0
    amp = f ** (-beta / 2)
    amp[0, 0] = 0.0
    out = np.real(np.fft.ifft2(spec * amp))
    return (out - out.mean()) / (out.std() + 1e-9)


def norm01(a, lo=1.0, hi=99.0):
    p0, p1 = np.percentile(a, [lo, hi])
    return np.clip((a - p0) / (p1 - p0 + 1e-9), 0.0, 1.0)


def ramp(t, stops):
    t = np.clip(t, 0.0, 1.0)
    xs = np.array([s[0] for s in stops])
    cs = np.array([s[1] for s in stops], dtype=np.float64)
    out = np.empty(t.shape + (3,))
    for c in range(3):
        out[..., c] = np.interp(t, xs, cs[:, c])
    return out


def normal_map(h, strength):
    """OpenGL convention (green = +v = up in the image), as three.js expects. Tileable (wraps)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx * inv, ny * inv, nz * inv], -1)
    return (n * 127.5 + 127.5).clip(0, 255)


def save(arr, name, q=90):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name), quality=q, optimize=True, progressive=True)
    print('  wrote', name)


def strata(L, rng, thick=(2.0, 0.9), walk=0.22, lines=0.06, smooth=1.2):
    """1-D layer sequence (length L): layers of log-normal thickness whose values follow a mean-reverting walk,
    with a few crisp dark/light growth lines. Returns values in [0, 1]."""
    out = np.empty(L)
    i, v = 0, 0.5
    while i < L:
        n = max(1, int(rng.lognormal(thick[0], thick[1])))
        v = np.clip(v + rng.normal(0, walk) + 0.18 * (0.5 - v), 0.0, 1.0)
        val = v
        if rng.random() < lines:
            val = 0.0 if rng.random() < 0.55 else 1.0
            n = max(1, n // 4)
        out[i:i + n] = val
        i += n
    if smooth > 0:
        k = np.arange(-4 * int(np.ceil(smooth)), 4 * int(np.ceil(smooth)) + 1)
        g = np.exp(-0.5 * (k / smooth) ** 2)
        out = np.convolve(np.pad(out, len(k), mode='edge'), g / g.sum(), 'same')[len(k):-len(k)]
    return out


def sample_strata(s, f):
    """Linear lookup of strata s at continuous index f (clamped)."""
    return np.interp(np.clip(f, 0, len(s) - 1), np.arange(len(s)), s)


def voronoi2(pts, N, wrap=True):
    """Nearest-two Voronoi on an N×N grid of [0,1)² (tileable when wrap). Returns d1, d2 (pixels) and i1, i2."""
    P = pts
    ids = np.arange(len(pts))
    if wrap:
        offs = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
        P = np.concatenate([pts + np.array(o) for o in offs])
        ids = np.tile(ids, len(offs))
    tree = cKDTree(P)
    yy, xx = np.mgrid[0:N, 0:N] / N
    d, idx = tree.query(np.stack([yy.ravel(), xx.ravel()], -1), k=2, workers=-1)
    return (d[:, 0].reshape(N, N) * N, d[:, 1].reshape(N, N) * N,
            ids[idx[:, 0]].reshape(N, N), ids[idx[:, 1]].reshape(N, N))


def ellipse_splat(h, cy, cx, ry, rx, value, clip):
    """Soft elliptical pit (depth `value` at the centre, 0 at the rim) carved into h inside the clip window."""
    ys = np.arange(int(np.floor(cy - ry - 1)), int(np.ceil(cy + ry + 1)) + 1)
    xs = np.arange(int(np.floor(cx - rx - 1)), int(np.ceil(cx + rx + 1)) + 1)
    ys = ys[(ys >= clip[0]) & (ys < clip[1])]
    xs = xs[(xs >= clip[2]) & (xs < clip[3])]
    if len(ys) == 0 or len(xs) == 0:
        return
    d = np.sqrt(((ys[:, None] - cy) / ry) ** 2 + ((xs[None, :] - cx) / rx) ** 2)
    w = np.clip(1.0 - d, 0.0, 1.0) ** 0.3
    win = h[np.ix_(ys, xs)]
    h[np.ix_(ys, xs)] = np.minimum(win, -value * w)


# ----------------------------------------------------------------------------------------------
def travertine(N=2048, slabs=4):
    print('travertine')
    S = N // slabs
    rng = np.random.default_rng(5)
    warp_a = spectral(N, beta=3.6, sx=3.0, seed=11)
    warp_b = spectral(N, beta=2.6, sx=5.0, seed=12)
    cloud = spectral(N, beta=3.4, sx=1.8, seed=13)
    grain = spectral(N, beta=0.7, sx=3.0, seed=14)
    streak = spectral(N, beta=1.6, sx=14.0, seed=16)
    col = np.zeros((N, N, 3))
    height = np.zeros((N, N))
    stops = [(0.0, (184, 166, 134)), (0.2, (204, 188, 158)), (0.45, (222, 209, 184)),
             (0.7, (232, 222, 202)), (1.0, (241, 234, 218))]
    yy = np.arange(S)[:, None].astype(np.float64)
    for j in range(slabs):
        for i in range(slabs):
            oy, ox = rng.integers(0, N, 2)
            win = lambda a, k=0: np.roll(np.roll(a, oy + k, 0), ox + 2 * k, 1)[:S, :S]
            # bedding: a stack of layers, gently undulating, cut by the saw at a slight angle
            lay = strata(4 * S, rng, thick=(2.6, 0.8), walk=0.16, lines=0.05, smooth=1.4)
            f = (yy + 18 * win(warp_a) + 5 * win(warp_b) + rng.uniform(-0.04, 0.04) * np.arange(S)[None, :]) * 1.0 + 1.2 * S
            t = 0.36 + 0.4 * sample_strata(lay, f) + 0.05 * win(cloud, 71) + 0.03 * win(streak, 5)
            rgb = ramp(t, stops) * (1.0 + 0.012 * win(grain, 911)[..., None])
            tint, warm = 1.0 + rng.normal(0, 0.009), rng.normal(0, 0.006)
            rgb *= tint
            rgb[..., 0] *= 1 + warm
            rgb[..., 2] *= 1 - warm
            col[j * S:(j + 1) * S, i * S:(i + 1) * S] = rgb
            # pores: thin voids drawn out along the bedding and clustered in porous layers
            porous = sample_strata(strata(4 * S, rng, thick=(2.2, 0.9), walk=0.35, lines=0.0, smooth=2.0), f)
            clip = (j * S + 4, (j + 1) * S - 4, i * S + 4, (i + 1) * S - 4)
            placed = 0
            while placed < 300:
                cy = rng.uniform(clip[0], clip[1])
                cx = rng.uniform(clip[2], clip[3])
                if rng.random() > 0.15 + 0.85 * porous[int(cy) - j * S, int(cx) - i * S] ** 2:
                    continue
                placed += 1
                big = rng.random()
                if big < 0.86:
                    rx = rng.uniform(1.2, 4.0)
                elif big < 0.99:
                    rx = rng.uniform(4, 11)
                else:
                    rx = rng.uniform(11, 24)
                ry = max(0.6, rx * rng.uniform(0.07, 0.22))
                ellipse_splat(height, cy, cx, ry, rx, rng.uniform(0.6, 1.0), clip)
    pores = np.clip(-height, 0, 1)
    rim = np.clip(pores - np.minimum(np.roll(pores, 1, 0), np.roll(pores, -1, 0)), 0, 1)
    pore_col = np.array((150, 130, 100), dtype=np.float64)
    col = col * (1 - 0.5 * pores[..., None]) + pore_col * 0.5 * pores[..., None]
    col = col * (1 - 0.12 * rim[..., None])
    # joints (4 mm) with a slight arris
    jm = np.zeros((N, N))
    for k in range(slabs + 1):
        p = (k * S) % N
        for o, v in ((-1, 0.35), (0, 1.0), (1, 1.0), (2, 0.35)):
            jm[(p + o) % N, :] = np.maximum(jm[(p + o) % N, :], v)
            jm[:, (p + o) % N] = np.maximum(jm[:, (p + o) % N], v)
    joint_col = np.array((168, 154, 130), dtype=np.float64)
    col = col * (1 - 0.6 * jm[..., None]) + joint_col * 0.6 * jm[..., None]
    height = height * 0.9 - 1.1 * jm + 0.02 * spectral(N, beta=1.2, seed=15)
    save(col, 'travertine_diff.jpg', 88)
    save(normal_map(height, 1.6), 'travertine_nor.jpg', 92)


# ----------------------------------------------------------------------------------------------
def verde_antico(N=2048, W=1456):
    """Verde antico breccia: one 2.2 m x 3.1 m slab pair (full wall height), N x W pixels. Large intact clasts
    next to zones shattered into fine breccia, a matrix of darker serpentine, thin pale calcite veins."""
    print('marble')
    rng = np.random.default_rng(21)
    yy, xx = np.mgrid[0:N, 0:N] / N
    wy = 0.02 * spectral(N, beta=3.2, seed=23) + 0.003 * spectral(N, beta=2.3, seed=30)
    wx = 0.02 * spectral(N, beta=3.2, seed=22) + 0.003 * spectral(N, beta=2.3, seed=29)
    q = np.stack([(yy + wy).ravel() % 1.0, (xx + wx).ravel() % 1.0], -1)

    def vor(pts):
        P = np.concatenate([pts + np.array((dy, dx)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)])
        ids = np.tile(np.arange(len(pts)), 9)
        d, idx = cKDTree(P).query(q, k=2, workers=-1)
        return ids[idx[:, 0]].reshape(N, N), ids[idx[:, 1]].reshape(N, N), (d[:, 1] - d[:, 0]).reshape(N, N) * N

    A = rng.random((46, 2))
    B = rng.random((900, 2))
    a1, a2, ae = vor(A)
    b1, b2, be = vor(B)
    shattered = (rng.random(len(A)) < 0.38)[a1]
    # colours: clasts of several greens, a few pale ones; the shattered zones a little darker overall
    pal = np.array([(16, 44, 34), (22, 58, 44), (30, 70, 53), (12, 34, 27), (38, 82, 62), (20, 50, 39), (58, 98, 78), (96, 128, 108)], dtype=np.float64)
    pw = np.array([0.17, 0.2, 0.16, 0.14, 0.1, 0.14, 0.06, 0.03])
    ca = pal[rng.choice(len(pal), len(A), p=pw)] * rng.uniform(0.88, 1.12, (len(A), 1))
    cb = pal[rng.choice(len(pal), len(B), p=pw)] * rng.uniform(0.85, 1.1, (len(B), 1))
    rgb = np.where(shattered[..., None], cb[b1] * 0.9, ca[a1])
    rgb *= 1 + 0.14 * spectral(N, beta=2.8, seed=25)[..., None] + 0.05 * spectral(N, beta=1.4, seed=26)[..., None]
    # matrix between fragments: dark serpentine in the shattered zones
    inB = shattered & (be < 3.5)
    rgb = np.where(inB[..., None], np.array((8, 22, 17)) * (1 + 0.2 * spectral(N, beta=1.5, seed=27))[..., None], rgb)
    # veins: along the borders of the large clasts (most of them), thin and pale
    lo, hi = np.minimum(a1, a2), np.maximum(a1, a2)
    eh = ((lo * 7919 + hi * 104729) % 1009) / 1009.0
    vw = np.where(eh < 0.3, 0.0, 0.9 + 2.6 * eh ** 3) * (0.7 + 0.6 * norm01(spectral(N, beta=2.2, seed=24)))
    vein = np.clip(1.0 - ae / np.maximum(vw, 1e-3), 0, 1) ** 0.7 * (vw > 0)
    halo = np.exp(-ae / np.maximum(4.0 * vw, 1e-3)) * (vw > 0)
    rgb = rgb * (1 - 0.35 * halo[..., None]) + np.array((44, 80, 62)) * 0.35 * halo[..., None]
    fine = np.clip(1.0 - be / 1.1, 0, 1) * shattered * (norm01(spectral(N, beta=2.0, seed=28)) > 0.35)
    rgb = rgb * (1 - 0.45 * fine[..., None]) + np.array((120, 150, 132)) * 0.45 * fine[..., None]
    vc = np.array((196, 214, 202)) * (0.9 + 0.1 * spectral(N, beta=1.5, seed=31)[..., None])
    rgb = rgb * (1 - vein[..., None]) + vc * vein[..., None]
    save(rgb[:, :W], 'marble_diff.jpg', 88)


# ----------------------------------------------------------------------------------------------
def onyx(W=2048, H=1024):
    print('onyx')
    rng = np.random.default_rng(31)
    yy, xx = np.mgrid[0:H, 0:W]
    x, y = xx / W * 3.0, (H - yy) / H * 1.55          # metres, y up; mirrored at x = 3.0 and y = 1.55 in the wall
    w1 = spectral(H, W, beta=3.6, seed=31)
    w2 = spectral(H, W, beta=2.8, seed=32)
    w3 = spectral(H, W, beta=2.0, seed=33)
    # growth rings around a centre just past the top-right corner -> one large book-matched figure on the wall
    cx, cy = 4.6, 3.1
    r = np.sqrt(((x - cx) * 0.7) ** 2 + (y - cy) ** 2)
    f = r + 0.075 * w1 + 0.012 * w2 + 0.0018 * w3
    lay = strata(12000, rng, thick=(2.7, 0.95), walk=0.22, lines=0.08, smooth=1.5)
    t = sample_strata(lay, f * 2200.0)
    fine = sample_strata(strata(12000, rng, thick=(1.3, 0.6), walk=0.3, lines=0.0, smooth=0.9), f * 5200.0)
    cloud = norm01(spectral(H, W, beta=3.2, seed=34))
    t = 0.72 * t + 0.18 * fine + 0.1 * cloud
    stops = [(0.0, (104, 54, 18)), (0.16, (150, 86, 32)), (0.36, (196, 134, 64)), (0.56, (222, 176, 108)),
             (0.76, (239, 214, 168)), (1.0, (250, 241, 222))]
    rgb = ramp(t, stops)
    milk = np.clip((spectral(H, W, beta=2.6, seed=35) - 0.6) * 0.5, 0, 0.45)[..., None]
    rgb = rgb * (1 - milk) + np.array((246, 236, 214)) * milk
    save(rgb, 'onyx_diff.jpg', 88)


# ----------------------------------------------------------------------------------------------
def pavers(N=1024, n=4):
    print('pavers')
    S = N // n
    rng = np.random.default_rng(41)
    speck = spectral(N, beta=0.4, seed=42)
    stain = spectral(N, beta=3.0, seed=43)
    mid = spectral(N, beta=2.0, seed=44)
    col = np.zeros((N, N, 3))
    for j in range(n):
        for i in range(n):
            tint = 1 + rng.normal(0, 0.025)
            base = np.array((212, 202, 184)) * tint
            sl = np.s_[j * S:(j + 1) * S, i * S:(i + 1) * S]
            v = 1 + 0.018 * mid[sl] + 0.016 * stain[sl] + 0.03 * speck[sl]
            col[sl] = base * v[..., None]
    spots = (speck > 2.6)[..., None]
    col = np.where(spots, col * 0.82, col)
    jm = np.zeros((N, N))
    for k in range(n + 1):
        p = (k * S) % N
        for o, v in ((-2, 0.3), (-1, 1.0), (0, 1.0), (1, 1.0), (2, 0.3)):
            jm[(p + o) % N, :] = np.maximum(jm[(p + o) % N, :], v)
            jm[:, (p + o) % N] = np.maximum(jm[:, (p + o) % N], v)
    col = col * (1 - 0.5 * jm[..., None]) + np.array((150, 140, 124)) * 0.5 * jm[..., None]
    h = -1.2 * jm + 0.05 * mid + 0.02 * speck
    save(col, 'pavers_diff.jpg', 88)
    save(normal_map(h, 2.0), 'pavers_nor.jpg', 90)


# ----------------------------------------------------------------------------------------------
def gravel(N=1024, g=64):
    print('gravel')
    rng = np.random.default_rng(51)
    gy, gx = np.mgrid[0:g, 0:g]
    pts = (np.stack([gy.ravel(), gx.ravel()], -1) + 0.5 + rng.uniform(-0.42, 0.42, (g * g, 2))) / g
    count = len(pts)
    P = np.concatenate([pts + np.array((dy, dx)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)])
    nn = cKDTree(P).query(pts, k=2)[0][:, 1] * N                 # distance to the nearest neighbour (px)
    spacing = N / g
    rad = (0.42 * spacing + 0.45 * nn) * rng.uniform(0.95, 1.3, count)   # rounded pebbles, flattened where they touch
    d1, d2, i1, _ = voronoi2(pts, N)
    edge = d2 - d1
    r = rad[i1]
    dome = np.clip(1 - (d1 / r) ** 2, 0, 1)
    inside = (d1 < r) & (edge > 0.9)
    h = np.where(inside, np.sqrt(dome) * np.clip(edge / 2.5, 0, 1) ** 0.5, 0.0) * (0.55 + 0.45 * rng.random(count))[i1]
    h += 0.03 * spectral(N, beta=1.4, seed=52) * inside
    pal = np.array([(214, 206, 190), (192, 184, 170), (226, 220, 208), (176, 168, 156), (204, 192, 166), (160, 156, 150), (196, 190, 182)], dtype=np.float64)
    cc = pal[rng.integers(0, len(pal), count)] * rng.uniform(0.9, 1.06, (count, 1))
    col = cc[i1] * (1 + 0.04 * spectral(N, beta=1.2, seed=53))[..., None]
    col = col * (0.7 + 0.3 * np.sqrt(np.clip(h, 0, 1))[..., None])
    under = np.array((92, 84, 74)) * (0.8 + 0.2 * norm01(spectral(N, beta=1.0, seed=54)))[..., None]
    m = inside[..., None]
    col = np.where(m, col, under)
    save(col, 'gravel_diff.jpg', 86)
    save(normal_map(h * 5.0, 1.4), 'gravel_nor.jpg', 88)


# ----------------------------------------------------------------------------------------------
def cushion(N=1024, cols=5, rows=4):
    print('cushion')
    yy, xx = np.mgrid[0:N, 0:N] / N
    u, v = (xx * cols) % 1.0, (yy * rows) % 1.0
    pillow = (1 - (2 * u - 1) ** 8) * (1 - (2 * v - 1) ** 8)
    du = np.minimum(u, 1 - u) * N / cols
    dv = np.minimum(v, 1 - v) * N / rows
    ds = np.minimum(du, dv)
    groove = np.exp(-(ds / 4.0) ** 2)
    piping = np.exp(-((ds - 2.6) / 1.3) ** 2)
    h = 0.8 * pillow - 0.7 * groove + 0.18 * piping
    button = np.zeros_like(h)
    for j in range(1, rows):
        for i in range(1, cols):
            d = np.sqrt((yy - j / rows) ** 2 + (xx - i / cols) ** 2) * N
            h -= 0.5 * np.exp(-(d / 14.0) ** 2)
            button = np.maximum(button, np.clip(1 - d / 6.0, 0, 1))
    h += 0.35 * button
    edge = np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy)) * N
    h -= 0.6 * np.exp(-(edge / 9.0) ** 2)
    h += 0.01 * spectral(N, beta=0.9, seed=61)
    ao = np.clip(0.9 + 0.1 * norm01(h), 0, 1) * (1 - 0.1 * groove)
    col = np.array((236, 228, 212)) * ao[..., None] * (1 + 0.012 * spectral(N, beta=2.0, seed=62))[..., None]
    col = col * (1 - 0.12 * button[..., None])
    save(col, 'cushion_diff.jpg', 90)
    save(normal_map(h * 9.0, 1.0), 'cushion_nor.jpg', 92)


# ----------------------------------------------------------------------------------------------
def ground(N=1024):
    """Dry Mediterranean park ground under pines (4 m): soil, tufts of sun-bleached grass, needles, pebbles."""
    print('ground')
    from PIL import ImageDraw
    rng = np.random.default_rng(71)
    soil = spectral(N, beta=2.4, seed=72)
    patch = norm01(spectral(N, beta=3.0, seed=73))
    fine = spectral(N, beta=1.0, seed=74)
    col = ramp(0.5 + 0.17 * soil + 0.07 * fine, [(0, (104, 86, 62)), (0.5, (139, 116, 84)), (1, (170, 147, 110))])
    h = 0.25 * soil + 0.12 * fine
    over = Image.new('RGB', (3 * N, 3 * N))
    hgt = Image.new('L', (3 * N, 3 * N), 0)
    mask = Image.new('L', (3 * N, 3 * N), 0)
    dc, dh, dm = ImageDraw.Draw(over), ImageDraw.Draw(hgt), ImageDraw.Draw(mask)
    grass_cols = [(132, 128, 72), (150, 140, 84), (112, 116, 64), (170, 156, 102), (96, 104, 58), (182, 168, 116)]
    needle_cols = [(112, 82, 52), (132, 98, 62), (92, 68, 44)]
    def strokes(n, cols, length, width, dens):
        for _ in range(n):
            x, y = rng.uniform(0, N, 2)
            if rng.random() > dens(int(y) % N, int(x) % N):
                continue
            a = rng.uniform(0, np.pi) if length[1] > 20 else rng.normal(-np.pi / 2, 0.5)
            L = rng.uniform(*length)
            c = tuple(int(v * rng.uniform(0.85, 1.12)) for v in cols[rng.integers(0, len(cols))])
            hv = int(rng.uniform(140, 255))
            for ox in (0, N, 2 * N):
                for oy in (0, N, 2 * N):
                    p0 = (x + ox, y + oy)
                    p1 = (x + ox + np.cos(a) * L, y + oy + np.sin(a) * L)
                    dc.line([p0, p1], fill=c, width=width)
                    dh.line([p0, p1], fill=hv, width=width)
                    dm.line([p0, p1], fill=255, width=width)
    strokes(60000, grass_cols, (5, 16), 2, lambda y, x: 0.1 + 0.9 * patch[y, x] ** 1.5)
    strokes(9000, needle_cols, (22, 46), 1, lambda y, x: 0.25 + 0.75 * (1 - patch[y, x]))
    o = np.asarray(over, dtype=np.float64)[N:2 * N, N:2 * N]
    m = np.asarray(mask, dtype=np.float64)[N:2 * N, N:2 * N, None] / 255.0
    hh = np.asarray(hgt, dtype=np.float64)[N:2 * N, N:2 * N] / 255.0
    col = col * (1 - m) + o * m
    h = h + 0.9 * hh
    # pebbles
    for _ in range(900):
        cy, cx, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(1.5, 5)
        ys = np.arange(int(cy - r - 1), int(cy + r + 2)) % N
        xs = np.arange(int(cx - r - 1), int(cx + r + 2)) % N
        dy = (np.arange(int(cy - r - 1), int(cy + r + 2)) - cy)[:, None]
        dx = (np.arange(int(cx - r - 1), int(cx + r + 2)) - cx)[None, :]
        w = np.clip(1 - (dx * dx + dy * dy) / (r * r), 0, 1)
        c = np.array((196, 186, 166)) * rng.uniform(0.8, 1.1)
        win = col[np.ix_(ys, xs)]
        col[np.ix_(ys, xs)] = np.where((w > 0)[..., None], c * (0.75 + 0.25 * np.sqrt(w))[..., None], win)
        h[np.ix_(ys, xs)] = np.maximum(h[np.ix_(ys, xs)], np.sqrt(w))
    save(col, 'ground_diff.jpg', 86)
    save(normal_map(h * 3.0, 1.0), 'ground_nor.jpg', 86)


if __name__ == '__main__':
    which = set(sys.argv[2:]) or {'travertine', 'marble', 'onyx', 'pavers', 'gravel', 'cushion', 'ground'}
    if 'travertine' in which: travertine()
    if 'marble' in which: verde_antico()
    if 'onyx' in which: onyx()
    if 'pavers' in which: pavers()
    if 'gravel' in which: gravel()
    if 'cushion' in which: cushion()
    if 'ground' in which: ground()
