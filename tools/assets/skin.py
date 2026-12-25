"""Step 2 - paint Santa's skin: albedo, normals, smile-wrinkle normals, roughness. All procedural, driven by 3D position."""
import numpy as np, pickle
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt
from common import *

N = 2048
rng = np.random.default_rng(1225)


def rasterize(F):
    """Per-texel 3D position for the face UV tile."""
    P = np.zeros((N, N, 3), np.float32); M = np.zeros((N, N), bool)
    for f, m in zip(F['faces'], F['mats']):
        if m != 'M_Face': continue
        v = [a[0] for a in f]; t = [a[1] for a in f]
        for k in range(1, len(f) - 1):
            i = [0, k, k + 1]
            uv = F['vt'][[t[j] for j in i]] * N; uv[:, 1] = N - uv[:, 1]
            p = F['V'][[v[j] for j in i]]
            lo = np.floor(uv.min(0) - 1).astype(int).clip(0, N - 1); hi = np.ceil(uv.max(0) + 1).astype(int).clip(0, N - 1)
            X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5)
            a, b, c = uv
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-9: continue
            w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
            w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
            w2 = 1 - w0 - w1
            ok = (w0 > -.02) & (w1 > -.02) & (w2 > -.02)
            r = slice(lo[1], hi[1] + 1), slice(lo[0], hi[0] + 1)
            P[r][ok] = (w0[..., None] * p[0] + w1[..., None] * p[1] + w2[..., None] * p[2])[ok]; M[r][ok] = True
    idx = distance_transform_edt(~M, return_distances=False, return_indices=True)
    return P[idx[0], idx[1]], M


def noise(s, seed=None):
    n = gaussian_filter(rng.standard_normal((N, N)).astype(np.float32), s, mode='wrap')
    return n / n.std()


def main():
    F = pickle.load(open(os.path.join(WORK, 'face.pkl'), 'rb')); L = F['lm']
    P, M = rasterize(F)
    X, Y, Z = P[..., 0], P[..., 1], P[..., 2]; A = np.abs(X)
    ey, ez = L['eyeL'][1], L['eyeL'][2]; ex = L['eyeL'][0]; tip = L['tip']; mo = L['mouthL']

    def blob(c, r, sq=(1, 1, 1)):
        return np.exp(-(((A - c[0]) / sq[0]) ** 2 + ((Y - c[1]) / sq[1]) ** 2 + ((Z - c[2]) / sq[2]) ** 2) / (r * r))

    # ---------- albedo ----------
    n2, n5, n14, n40, n90 = noise(1.6), noise(5), noise(14), noise(40), noise(90)
    col = np.ones((N, N, 3), np.float32) * np.array([.862, .672, .590], np.float32)
    col += (n40 * .005 + n90 * .006)[..., None] * np.array([.4, 1, 1.0])
    col += (n14 * .007 + n5 * .007 + n2 * .006)[..., None] * np.array([.5, 1, 1])

    def tint(w, c):
        nonlocal col
        w = np.clip(w, 0, 1)[..., None]; col = col * (1 - w) + np.array(c, np.float32) * w

    tint(.30 * smoothstep(ey + 2.2, ey + 5.5, Y), (.90, .74, .64))                                   # paler forehead
    mot = np.clip(.88 + .13 * n14 + .08 * n40 + .08 * n5, .35, 1.4)
    cheek = blob((4.3, tip[1] + .75, ez + 2.2), 2.5, (1.15, .85, 1.2))
    tint(.62 * cheek * mot, (.850, .440, .395))
    tint(.25 * blob((5.4, tip[1] - 1.6, ez), 3.0) * mot, (.84, .47, .42))
    nose = np.exp(-((A / 1.75) ** 2 + ((Y - tip[1]) / 1.35) ** 2 + ((Z - tip[2] + .6) / 2.2) ** 2))
    tint(.66 * nose * mot, (.835, .415, .375))
    tint(.22 * np.exp(-((A / 1.0) ** 2 + ((Y - tip[1] - 2.2) / 1.6) ** 2)) * mot, (.85, .55, .50))
    tint(.20 * blob((ex, ey - 1.35, ez + 1.7), .95, (1.8, .6, 1.5)), (.745, .500, .475))                # tired eyes
    tint(.45 * blob((ex, ey + .75, ez + 1.6), .9, (1.8, .7, 1.5)), (.805, .555, .505))                  # lids
    tint(.55 * np.exp(-(((A - (ex - 1.75)) / .5) ** 2 + ((Y - ey + .25) / .45) ** 2)), (.80, .46, .43))   # tear duct corner

    # broken capillaries on cheeks and nose
    warp = 22
    yy, xx = np.mgrid[0:N, 0:N]
    wx, wy = (xx + n40 * warp).astype(int) % N, (yy + noise(40) * warp).astype(int) % N
    cap = np.zeros((N, N), np.float32)
    for s, w in ((9, .055), (5, .06)):
        cap = np.maximum(cap, np.exp(-(np.abs(noise(s)[wy, wx]) / w) ** 2) * smoothstep(.2, 1.2, noise(24)))
    tint(gaussian_filter(cap, .8) * .42 * np.clip(cheek * 1.1 + nose * 1.1, 0, 1), (.72, .22, .22))

    # freckles and age spots
    spots = np.zeros((N, N), np.float32)
    for _ in range(420):
        big = rng.random() < .07
        r = rng.uniform(4, 9) if big else rng.uniform(1.0, 2.6)
        cx, cy = rng.integers(20, N - 20, 2); k = int(r * 3)
        g = np.exp(-(np.add.outer(np.arange(-k, k + 1) ** 2, (np.arange(-k, k + 1) * rng.uniform(.7, 1.3)) ** 2) / (r * r)) ** 1.6)
        y0, x0 = max(cy - k, 0), max(cx - k, 0); y1, x1 = min(cy + k + 1, N), min(cx + k + 1, N)
        spots[y0:y1, x0:x1] = np.maximum(spots[y0:y1, x0:x1], g[y0 - cy + k:y1 - cy + k, x0 - cx + k:x1 - cx + k] * rng.uniform(.25, 1))
    tint(spots * .34 * smoothstep(-1.2, .8, n40), (.66, .44, .33))

    # lips
    lm = [5708, 5695, 2081, 0, 4275, 6200, 6213, 6346, 6461, 5518, 5957, 5841]
    v2t = {}
    for f, m in zip(F['faces'], F['mats']):
        if m == 'M_Face':
            for v, t in f: v2t[v] = t
    poly = [(F['vt'][v2t[v]][0] * N, N - F['vt'][v2t[v]][1] * N) for v in lm]
    im = Image.new('L', (N, N)); ImageDraw.Draw(im).polygon(poly, fill=255)
    lips = gaussian_filter(np.asarray(im, np.float32) / 255, 5)
    inner = np.exp(-((A / 2.3) ** 4 + ((Y - mo[1] - .15) / .28) ** 2)) * smoothstep(tip[2] - 2.2, tip[2] - 3.4, Z)
    lips = np.clip(lips + inner, 0, 1)
    tint(.80 * lips * (.9 + .1 * n5), (.735, .395, .375))
    tint(.6 * inner, (.55, .20, .19))

    # ---------- height ----------
    H = np.zeros((N, N), np.float32); Hd = np.zeros((N, N), np.float32); region = np.zeros((N, N), np.float32)

    def wrinkle(dst, pts, w, d, bulge=.35, one=False):
        for s in ((1,) if one else (1, -1)):
            c = spline([(s * p[0], p[1], p[2]) for p in pts], 28)
            box = ((P > c.min(0) - w * 5) & (P < c.max(0) + w * 5)).all(-1)
            if not box.any(): continue
            wob = (n40[box] * .05 + n14[box] * .022)[:, None]
            dist, t = polyline_dist(P[box] + wob, c)
            env = smoothstep(0, .3, t) * smoothstep(0, .35, 1 - t)
            dst[box] += env * d * (-np.exp(-(dist / w) ** 2) + bulge * np.exp(-((dist - w * 2.2) / (w * 1.3)) ** 2))

    oc = np.array([ex + 1.55, ey - .25, ez + .35])                         # outer eye corner
    def onto(p):                                                       # snap z to the surface
        d = (A - abs(p[0])) ** 2 + (Y - p[1]) ** 2 - (Z > 2) * .0 + (Z < 2) * 50 + (X < 0) * 50
        i = np.unravel_index(np.argmin(d), d.shape); return (abs(p[0]) if p[0] else 0, Y[i], Z[i])
    S = lambda pts: [onto(p) for p in pts]
    for k, (a, l, d) in enumerate([(32, 1.9, .5), (14, 2.4, .8), (-4, 2.7, 1), (-22, 2.5, .9), (-40, 2.2, .7), (-56, 1.7, .5)]):
        a = np.radians(a); q = [oc + np.array([np.cos(a), np.sin(a), 0]) * r + np.array([0, -.10 * r * r * .3, 0]) for r in (.25, l * .5, l)]
        q = S(q); wrinkle(H, q, .045, .030 * d); wrinkle(Hd, q, .075, .13 * d)
    for k in range(4):                                                 # fine creases under the eye
        y = ey - 1.0 - .30 * k
        q = S([(ex - 1.5, y + .15, 0), (ex - .3, y - .22, 0), (ex + 1.4 + .1 * k, y + .18, 0)])
        wrinkle(H, q, .04, .022 * (1 - .15 * k)); wrinkle(Hd, q, .06, .06 * (1 - .15 * k))
    for k, y in enumerate((3.1, 4.05, 5.0, 5.9)):                             # forehead
        half = S([(0, ey + y - .12, 0), (1.6, ey + y + .06, 0), (3.4, ey + y + .10, 0), (5.0, ey + y - .30, 0)])
        q = [np.array([-p[0], p[1] + .05 * (k % 2), p[2]]) for p in half[:0:-1]] + half
        wrinkle(H, q, .075, .020, one=True); wrinkle(Hd, q, .12, .13, one=True)
    wrinkle(H, S([(.62, ey + .9, 0), (.55, ey + 1.7, 0), (.75, ey + 2.5, 0)]), .06, .045)
    wrinkle(H, S([(1.7, tip[1] + .1, 0), (2.5, tip[1] - 1.2, 0), (3.3, mo[1] + .5, 0)]), .07, .05)
    wrinkle(Hd, S([(1.7, tip[1] + .1, 0), (2.6, tip[1] - 1.0, 0), (3.6, mo[1] + .7, 0)]), .13, .16)
    wrinkle(Hd, S([(3.9, tip[1] - .3, 0), (4.35, tip[1] - 1.7, 0), (4.2, mo[1] + .3, 0)]), .10, .07)
    region = smoothstep(ey + 1.6, ey + 2.4, Y).astype(np.float32)               # 0 = smile, 1 = brow raise
    lumps = n14 * .006 + n40 * .010
    H += lumps * (.5 + .9 * nose + .5 * cheek) - spots * -.004
    H += lips * np.sin(X * 30 + n14 * 1.5) * .0025

    def normals(h, k):
        # texel size in cm varies over the map; measure it from the position map
        dx = np.linalg.norm(np.roll(P, -1, 1) - np.roll(P, 1, 1), axis=2) + 1e-4
        dy = np.linalg.norm(np.roll(P, -1, 0) - np.roll(P, 1, 0), axis=2) + 1e-4
        dx, dy = np.clip(gaussian_filter(dx, 3), .008, 1), np.clip(gaussian_filter(dy, 3), .008, 1)
        gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / dx * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / dy * k
        n = np.stack([-gx, gy, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)

    n1, n2_ = normals(H, 1.0), normals(Hd, 1.0)
    crease = np.clip(-(H + .3 * Hd) / .06, 0, 1)
    col *= (1 - .16 * crease)[..., None]
    rough = .50 + .03 * n14 - .10 * nose - .07 * smoothstep(ey + 2.5, ey + 4, Y) - .06 * blob((4.3, tip[1] + 1.2, ez + 2.2), 1.6) - .10 * lips
    ao = 1 - .35 * crease
    # fade everything to flat skin at the UV border so it meets the back of the head
    save = lambda a, n, q=90: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, n), quality=q, method=6)
    save(col, 'skin_albedo.webp', 92)
    save(n1 * .5 + .5, 'skin_normal.webp', 94)
    save(np.stack([n2_[..., 0] * .5 + .5, n2_[..., 1] * .5 + .5, region], -1), 'skin_wrinkle.webp', 92)
    save(np.stack([ao, np.clip(rough, .2, .8), np.clip(lips, 0, 1)], -1), 'skin_orm.webp', 88)

    # ---------- tiling pore detail ----------
    from scipy.spatial import cKDTree
    T = 512; g = 46
    j = (np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1).reshape(-1, 2) + rng.uniform(-.1, 1.1, (g * g, 2))) / g * T
    tree = cKDTree(j % T, boxsize=T)
    q = np.stack(np.meshgrid(np.arange(T), np.arange(T)), -1).reshape(-1, 2).astype(float)
    d, idx = tree.query(q, k=2, workers=4)
    size = rng.uniform(.25, 1, g * g)[idx[:, 0]]
    pore = -np.exp(-(d[:, 0] / 2.3) ** 2) * size
    cells = np.clip((d[:, 1] - d[:, 0]) / 5, 0, 1)
    h = (pore * 1.0 + cells * .55).reshape(T, T)
    h += gaussian_filter(rng.standard_normal((T, T)), 1.2, mode='wrap') * .5
    gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    n = np.stack([-gx * .55, gy * .55, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save(n * .5 + .5, 'skin_detail.webp', 90)
    np.save(os.path.join(WORK, 'face_uvpos.npy'), P[::4, ::4])
    print('skin ok')


if __name__ == '__main__':
    main()
