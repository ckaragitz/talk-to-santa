"""Step 9 - Rudolph, sculpted from smooth blended shapes: head, neck, ears and antlers. elf.py packs him together with the elves.

Units: cm, muzzle towards +Z, the crown of his head near the origin."""
import numpy as np
from scipy.ndimage import map_coordinates
from skimage.measure import marching_cubes
from common import smoothstep

smin = lambda a, b, k: (lambda h: np.minimum(a, b) - h * h * k * .25)(np.maximum(k - np.abs(a - b), 0) / k)
smax = lambda a, b, k: -smin(-a, -b, k)


def ball(P, c, r):
    """An ellipsoid."""
    q = (P - np.float32(c)) / np.float32(r); k = np.sqrt((q ** 2).sum(-1)) + 1e-6; g = np.sqrt(((q / np.float32(r)) ** 2).sum(-1)) + 1e-6
    return k * (k - 1) / g


def limb(P, a, b, r0, r1):
    a, b = np.float32(a), np.float32(b); d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.sqrt(((P - a - t[..., None] * d) ** 2).sum(-1)) - (r0 + (r1 - r0) * t)


def head(P):
    d = ball(P, (0, .5, -2.5), (6.3, 6.2, 8.2)); d = smin(d, limb(P, (0, -1.4, 5), (0, -4.4, 19.5), 5.0, 3.7), 4.5); d = smin(d, ball(P, (0, -4.6, 20.6), (4.5, 3.7, 4.0)), 2.4); d = smin(d, limb(P, (0, -5, 0), (0, -7.6, 17), 3.9, 2.3), 3)
    d = smin(d, ball(P, (4.1, -2.8, .5), (3.0, 4.6, 5.4)), 2.5); d = smin(d, ball(P, (4.7, 3.7, 3.6), (2.3, 1.7, 3.0)), 2.2); d = smax(d, -ball(P, (6.3, 1.7, 5.3), (1.9, 1.7, 2.1)), 1.2)
    d = smin(d, limb(P, (0, -3, -6), (0, -28, -22), 7.2, 12), 6); d = smin(d, limb(P, (0, -28, -22), (0, -66, -34), 12.5, 19), 8); d = smin(d, ball(P, (0, -21, -9), (8.2, 11, 7)), 6)                                     # neck and the pale mane under it
    # ears: long leaves, cupped, turned a little forward
    u = np.float32([.88, .38, -.28]); u /= np.linalg.norm(u); w = np.float32([.25, .12, .96]); w -= u * (w @ u); w /= np.linalg.norm(w); v = np.cross(w, u); q = P - np.float32([5.0, 4.0, -5.5]); a, b, c = q @ u, q @ v, q @ w; t = np.clip(a / 13, 0, 1)
    wide = 3.3 * np.sin(np.pi * (.13 + .87 * t) ** .8) + .15; ear = np.maximum(np.sqrt((b / np.maximum(wide, .2)) ** 2 + ((c - .10 * b * b) / .85) ** 2) - 1, np.maximum(-a - 1, a - 13) / 2) * .9
    d = smin(d, ear, 1.6); d = smax(d, -limb(P, (0, -7.0, 24.5), (3.4, -6.4, 19.5), .16, .10), .5)                                                       # and the line of his mouth
    return d


def antlers(P):
    beam = np.float32([(2.9, 5.2, -5), (5.6, 12, -9.5), (10.5, 20, -13), (15, 29, -13), (16.8, 38, -9), (15, 46, -3.5), (11.8, 52, .5)]); R = [1.65, 1.5, 1.4, 1.3, 1.2, 1.05, .6]; d = None
    # a finer curve through the points
    from scipy.interpolate import CubicSpline
    s = CubicSpline(np.arange(7), beam); f = np.linspace(0, 6, 22); C = s(f).astype(np.float32); r = np.interp(f, np.arange(7), R)
    for i in range(21): e = limb(P, C[i], C[i + 1], r[i], r[i + 1]); d = e if d is None else smin(d, e, .5)
    tine = lambda at, *pts: [(a, b) for a, b in zip([s(at)] + [np.float32(p) for p in pts[:-1]], [np.float32(p) for p in pts])]
    for T in (tine(.35, (3.6, 11.5, .5), (3.4, 14.5, 5.5), (4.4, 18.5, 8.4)), tine(1.6, (9.4, 21.5, -4.5), (8.8, 26.5, .2)), tine(3.2, (20.5, 36, -17), (22.8, 41, -16.5)), tine(4.3, (20.6, 45, -8), (22, 50.5, -6.5)), tine(5.2, (17.4, 52, -1.6), (18.6, 57, -.5))):
        k = len(T)
        for i, (a, b) in enumerate(T): d = smin(d, limb(P, a, b, 1.15 - .5 * i / k, 1.15 - .5 * (i + 1) / k), 1.1)
    return smin(d, limb(P, (3.4, 18.6, 9.6), (3.2, 14.2, 5.2), .55, .95), .9)


def surface(f, lo, hi, c):
    n = np.ceil((np.array(hi) - lo) / c).astype(int); g = np.stack(np.meshgrid(*[lo[i] + c * np.arange(n[i]) for i in range(3)], indexing='ij'), -1).astype(np.float32); g[..., 0] = np.abs(g[..., 0]); D = f(g); v, t, _, _ = marching_cubes(D, 0)
    N = np.stack([map_coordinates(d, v.T, order=1) for d in np.gradient(D)], 1); return v * c + np.array(lo), t[:, ::-1], N / np.linalg.norm(N, axis=1, keepdims=True)


def loop(o, u, v, n=40):
    """Where a strap lies: walk out from the middle until the skin is reached."""
    out = []
    for a in np.linspace(0, 2 * np.pi, n, endpoint=False):
        d = np.float32(u) * np.cos(a) + np.float32(v) * np.sin(a); r = np.linspace(.5, 22, 700)[:, None]; p = np.float32(o) + d * r; q = p.copy(); q[:, 0] = np.abs(q[:, 0]); k = np.argmax(head(q) > 0); out.append(p[k])
    return np.round(np.array(out), 2).tolist()


def build():
    V, I, N = surface(head, (-24, -66, -58), (24, 14, 27), .78); keep = V[:, 1] > -64; m = np.cumsum(keep) - 1; I = I[keep[I].all(1)]; I = m[I]; V, N = V[keep], N[keep]; A, J, M = surface(antlers, (-26, 3, -20), (26, 60, 13), .62)
    ax, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; col = np.ones((len(V), 3)) * [.150, .092, .060]
    def tint(w, c):
        nonlocal col
        w = np.clip(w, 0, 1)[:, None]; col = col * (1 - w) + np.array(c) * w
    g = lambda c, r: np.exp(-((np.stack([ax, y, z], 1) - c) ** 2 / np.square(r)).sum(1)); cream, dark = (.60, .50, .39), (.105, .066, .046)
    tint(.75 * smoothstep(-4, 0, y + .22 * z) * smoothstep(5, 14, z), dark); tint(.85 * smoothstep(17.6, 20.5, z), cream); tint(.42 * g((6.0, 1.4, 5.2), (3.6, 3.0, 4.2)), cream); tint(.95 * g((5.6, 1.75, 5.3), (2.3, 2.1, 2.4)), (.03, .018, .012)); tint(.40 * smoothstep(-6, -8.5, y) * (z > 2), cream); tint(.85 * smoothstep(-9, -19, y - .25 * (z + 9)) * smoothstep(-20 , -8, z + .45 * (y + 20)), (.50, .43, .35)); tint(.75 * (ax > 8) * (y > 2) * (N[:, 2] > .35), (.55, .36, .29))
    a = np.float32([0, -25, -16]); a /= np.linalg.norm(a); w = np.cross(a, [1, 0, 0]); meta = dict(strap=loop((0, -4.2, 11.5), (1, 0, 0), (0, 1, .12)), collar=loop((0, -14.5, -13.5), (1, 0, 0), w))
    print('Rudolph', len(V), 'and antlers', len(A)); q = lambda x, k, t: np.round(x * k).astype(t)
    return {'r.pos': q(V, 500, np.int16), 'r.nrm': q(N, 127, np.int8), 'r.col': q(np.clip(col, 0, 1) ** (1 / 2.2), 255, np.uint8), 'r.index': I.astype(np.uint16).ravel(), 'a.pos': q(A, 500, np.int16), 'a.nrm': q(M, 127, np.int8), 'a.index': J.astype(np.uint16).ravel()}, meta
