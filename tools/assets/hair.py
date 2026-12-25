"""Step 4 - grow Santa's beard, moustache, brows and hair as real strands, and the fur on his hat.

Every strand is a short polyline. We store root vertex (so it rides on the animated face), per-point
baked occlusion / key-light visibility, and random seeds. The browser expands them to ribbons on the GPU."""
import numpy as np, pickle
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, map_coordinates
from common import *

rng = np.random.default_rng(24)
KEY = np.array([-.50, .60, .62]); KEY /= np.linalg.norm(KEY)      # must match the key light in the app


def unit(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


class Head:
    def __init__(s, F):
        s.V = F['V'][:11248]; s.F = F
        tris, own = [], []
        for f, m in zip(F['faces'], F['mats']):
            if m not in ('M_Face', 'M_BackHead'): continue
            v = [a[0] for a in f]
            if max(v) >= 11248: continue
            for k in range(1, len(v) - 1): tris.append([v[0], v[k], v[k + 1]])
        s.T = np.array(tris); a, b, c = s.V[s.T[:, 0]], s.V[s.T[:, 1]], s.V[s.T[:, 2]]
        n = np.cross(b - a, c - a); s.area = np.linalg.norm(n, axis=1) / 2
        vn = np.zeros_like(s.V)
        for k in range(3): np.add.at(vn, s.T[:, k], n)
        s.N = unit(vn); s.tree = cKDTree(s.V)

    def sample(s, density, n):
        c = s.V[s.T].mean(1); p = density(c) * s.area; p = p / p.sum()
        t = rng.choice(len(p), n, p=p); r = np.sqrt(rng.random(n)); u = rng.random(n)
        w = np.stack([1 - r, r * (1 - u), r * u], 1)
        P = (s.V[s.T[t]] * w[..., None]).sum(1); N = unit((s.N[s.T[t]] * w[..., None]).sum(1))
        return P, N, s.T[t, np.argmax(w, 1)]

    def push(s, P, off):
        d, i = s.tree.query(P, workers=4)
        h = ((P - s.V[i]) * s.N[i]).sum(1); k = np.maximum(off - h, 0) * (d < 4)
        return P + s.N[i] * k[:, None]


def grow(head, P, N, d0, target, length, segs, bend, off=lambda t: .15 + .9 * t, extra=None, jitter=.0):
    """Integrate guide curves: start along d0 and bend toward `target` while staying outside the head."""
    pts = [P.copy()]; d = unit(d0); step = length[:, None] / segs
    for k in range(segs):
        t = (k + 1) / segs
        tg = target(pts[-1], t) if callable(target) else target
        d = unit(d * (1 - bend) + tg * bend + rng.normal(0, jitter, d.shape))
        q = pts[-1] + d * step
        q = head.push(q, off(t))
        if extra: q = extra(q)
        pts.append(q)
    return np.stack(pts, 1)


def wave(C, amp, wl, phase, ramp=1.0):
    """Add a helical wave of amplitude amp (cm) and wavelength wl around curves C."""
    n, m, _ = C.shape
    T = unit(np.gradient(C, axis=1)); up = np.array([.31, .2, .93])
    U = unit(np.cross(T, up)); W = np.cross(T, U)
    L = np.r_['1', np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(C, axis=1), axis=2), 1)]
    a = 2 * np.pi * L / wl[:, None] + phase[:, None]
    env = np.linspace(0, 1, m)[None] ** ramp * amp[:, None]
    return C + (np.sin(a) * env)[..., None] * U + (np.cos(a) * env * .7)[..., None] * W


def strands_from_guides(gP, gC, P, vid, tight, tip, curl, frizz, lenvar, k_sub=9, sub=.6):
    """Interpolate strands from their nearest guides, in two levels of clumping, then add curl and frizz."""
    n, m = len(P), gC.shape[1]; t = np.linspace(0, 1, m)
    tree = cKDTree(gP); d, i = tree.query(P, k=3, workers=4)
    w = 1 / (d + .12) ** 2; w[:, 0] *= 6; w /= w.sum(1, keepdims=True)
    rel = gC - gC[:, :1]
    base = (rel[i] * w[..., None, None]).sum(1)
    off = P - gP[i[:, 0]]
    prof = (1 - tight * t ** .75)[None, :, None]
    C = gC[i[:, 0]][:, :1] * 0 + (gP[i[:, 0]])[:, None] + base + off[:, None] * prof
    # sub clumps
    order = np.argsort(i[:, 0] * 100003 + (off @ np.array([31., 17., 11.])).astype(int))
    grp = np.empty(n, int); grp[order] = np.arange(n) // k_sub
    cen = np.zeros((grp.max() + 1, m, 3)); cnt = np.bincount(grp); np.add.at(cen, grp, C); cen /= cnt[:, None, None]
    C = C + (cen[grp] - C) * (sub * t ** .8)[None, :, None]
    gph = rng.uniform(0, 6.28, grp.max() + 1)[grp]; gw = rng.uniform(.75, 1.3, grp.max() + 1)[grp]
    C = wave(C, curl[0] * gw, curl[1] * gw, gph + rng.normal(0, .35, n), .8)
    C = wave(C, frizz[0] * rng.gamma(2, .5, n), frizz[1] * rng.uniform(.6, 1.6, n), rng.uniform(0, 6.28, n), .7)
    fly = rng.random(n) < .10
    C[fly] += (rng.normal(0, 1, (fly.sum(), 3)) * .75)[:, None] * (t ** 1.6)[None, :, None]
    # individual lengths
    cut = np.clip(1 - np.abs(rng.normal(0, lenvar, n)), .35, 1); u = t[None] * cut[:, None] * (m - 1)
    a = np.floor(u).astype(int).clip(0, m - 2); f = (u - a)[..., None]
    r = np.arange(n)[:, None]
    return C[r, a] * (1 - f) + C[r, a + 1] * f


def beard(head, L, n):
    ey, ez = L['eyeL'][1], L['eyeL'][2]; tip, mo = L['tip'], L['mouthL']
    line = lambda a: np.interp(a, [0, 2.4, 3.4, 4.6, 5.8, 7.0, 7.9, 9], [mo[1] - 1.05, mo[1] - .72, mo[1] + .05, mo[1] + .9, tip[1] - 1.5, tip[1] + 1.4, ey - .6, ey + .6])

    def dens(c):
        a = np.abs(c[:, 0]); y, z = c[:, 1], c[:, 2]
        d = smoothstep(.35, -.55, y - line(a)) * smoothstep(-13.5, -10.5, y) * smoothstep(-1.5, .5, z)
        lipgap = np.exp(-((a / 2.3) ** 4 + ((y - mo[1] + 1.0) / .55) ** 2)) * (z > 8)
        return d * (1 - .93 * lipgap) * np.where(y < -9, .5, 1)

    def shape(P, N, seg=15):
        a = np.abs(P[:, 0]); sx = np.sign(P[:, 0])
        chin = np.exp(-(a / 3.8) ** 2)
        length = (9.0 + 7.5 * chin + 1.0 * smoothstep(-6, -10, P[:, 1])) * rng.uniform(.80, 1.10, len(P))
        side = np.stack([sx * .75 * smoothstep(.5, 5, a), -.30 + 0 * a, .62 + 0 * a], 1)
        d0 = unit(N * .85 + side)

        def target(p, t):
            aa = np.abs(p[:, 0])
            return unit(np.stack([P[:, 0] * .05 * (1 - t) - p[:, 0] * .085 * t ** 2, -1.0 + 0 * aa, 0 * aa + .22 - .30 * t], 1))

        def chest(q):
            zc = 6.4 + 4.6 * smoothstep(-13, -21, q[:, 1]) - .03 * q[:, 0] ** 2
            q = q.copy(); q[:, 2] += np.clip(zc - q[:, 2], 0, .55) * smoothstep(-12, -14, q[:, 1]); return q
        return grow(head, P, N, d0, target, length, seg, .20, off=lambda t: .25 + 2.0 * min(1, t * 2.2), extra=chest, jitter=.045)

    gP, gN, _ = head.sample(dens, 1000); gC = shape(gP, gN)
    gC = wave(gC, rng.uniform(.30, .85, len(gP)), rng.uniform(3.6, 6.5, len(gP)), rng.uniform(0, 6.28, len(gP)), .9)
    P, N, vid = head.sample(dens, n)
    C = strands_from_guides(gP, gC, P, vid, .30, 0, (.24, 2.6), (.11, 1.2), .17, sub=.42)
    return C, vid


def moustache(head, L, n):
    tip, mo = L['tip'], L['mouthL']

    def dens(c):
        a = np.abs(c[:, 0]); y, z = c[:, 1], c[:, 2]
        lo = np.interp(a, [0, 1, 2, 3, 3.8], [mo[1] + 1.32, mo[1] + 1.25, mo[1] + 1.02, mo[1] + .82, mo[1] + .8])
        hi = np.interp(a, [0, 1, 2, 3, 3.8], [mo[1] + 2.30, mo[1] + 2.38, mo[1] + 2.30, mo[1] + 2.0, mo[1] + 1.7])
        return smoothstep(-.12, .22, y - lo) * smoothstep(.12, -.3, y - hi) * (a < 4.0) * (z > 6) * (1 - .55 * np.exp(-(a / .22) ** 2))

    def shape(P, N, seg=12):
        a, sx = np.abs(P[:, 0]), np.sign(P[:, 0] + 1e-6)
        length = (4.6 + 1.9 * np.exp(-((a - 1.6) / 1.4) ** 2)) * rng.uniform(.85, 1.1, len(P))
        d0 = unit(N * .75 + np.stack([sx * .75, -.12 + 0 * a, .15 + 0 * a], 1))

        def target(p, t):
            x = np.abs(p[:, 0]); down = np.interp(x, [0, 1.4, 2.8, 3.9, 5.2, 6.4], [.16, .34, .30, -.10, -.75, -1.2])
            return unit(np.stack([sx * np.interp(x, [0, 3, 5], [1.0, .75, .55]), -down, .18 - .45 * smoothstep(2, 5, x)], 1))
        return grow(head, P, N, d0, target, length, seg, .34, off=lambda t: .28 + .95 * min(1, t * 2), jitter=.02)

    gP, gN, _ = head.sample(dens, 240); gC = shape(gP, gN)
    gC = wave(gC, rng.uniform(.05, .20, len(gP)), rng.uniform(3.0, 5.0, len(gP)), rng.uniform(0, 6.28, len(gP)))
    P, N, vid = head.sample(dens, n)
    C = strands_from_guides(gP, gC, P, vid, .36, 0, (.09, 2.4), (.045, 1.2), .14)
    # keep the mouth readable: nothing hangs in front of the lips near the centre
    lim = np.interp(np.abs(C[..., 0]), [0, 1.4, 2.6, 3.4, 4.6], [mo[1] + .95, mo[1] + .88, mo[1] + .62, mo[1] + .50, mo[1] + .9])
    C[..., 1] = np.maximum(C[..., 1], lim - .12 * np.abs(np.sin(C[..., 0] * 9)))
    return C, vid


def brows(head, L, n):
    ey, ex = L['eyeL'][1], L['eyeL'][0]
    arc = lambda a: np.interp(a, [.9, 2.0, 3.6, 5.0, 6.1], [ey + 2.45, ey + 2.95, ey + 3.15, ey + 2.55, ey + 1.35])

    def dens(c):
        a = np.abs(c[:, 0]); w = np.interp(a, [.9, 2, 4, 6.1], [.46, .60, .56, .30])
        return np.exp(-((c[:, 1] - arc(a)) / w) ** 4) * smoothstep(.75, 1.4, a) * smoothstep(6.3, 5.5, a) * (c[:, 2] > 5)

    def shape(P, N, seg=7):
        a, sx = np.abs(P[:, 0]), np.sign(P[:, 0]); rel = (P[:, 1] - arc(a))
        upness = np.interp(a, [.9, 2, 3.5, 5, 6], [.95, .55, .20, -.15, -.45]) - rel * .8
        d0 = unit(N * .55 + np.stack([sx * np.interp(a, [.9, 2, 4], [.25, .7, 1.0]), upness, .1 + 0 * a], 1))
        tg = unit(np.stack([sx * 1.0, upness - .45, -.12 - .10 * a], 1))
        return grow(head, P, N, d0, tg, np.interp(a, [.9, 2, 4, 6], [1.05, 1.5, 1.8, 1.5]) * rng.uniform(.7, 1.25, len(P)), seg, .25, off=lambda t: .06 + .34 * t, jitter=.05)
    gP, gN, _ = head.sample(dens, 170); gC = shape(gP, gN)
    P, N, vid = head.sample(dens, n)
    return strands_from_guides(gP, gC, P, vid, .35, 0, (.05, 1.2), (.03, .8), .22, 5), vid


def scalp(head, L, H, n):
    ey = L['eyeL'][1]; y0, sl, fz = H['plane']; ear = head.V[np.argmax(np.abs(head.V[:, 0]) * (head.V[:, 1] > 0))]

    def dens(c):
        a = np.abs(c[:, 0]); y, z = c[:, 1], c[:, 2]; top = y0 + (z - fz) * sl
        front = np.interp(y, [ey - 1, ey + 1.5, ey + 5], [4.2, 5.0, 6.8])           # hairline at the temples
        return (smoothstep(ey - 3.0 - 6 * (z < -2), ey - .5 - 6 * (z < -2), y)) * smoothstep(front + .4, front - .6, z) * smoothstep(1.8, .2, y - top) * (a > 5.6 - 6 * (z < 0))

    def shape(P, N, seg=14):
        a, sx = np.abs(P[:, 0]), np.sign(P[:, 0]); length = rng.uniform(9.5, 13.5, len(P))
        d0 = unit(N * .55 + np.stack([sx * .25, -.75 + 0 * a, -.10 + 0 * a], 1))
        tg = lambda p, t: unit(np.stack([sx * (.16 - .20 * t), -1 + 0 * a, np.where(P[:, 2] > 0, -.12 + .10 * t, -.05)], 1))
        return grow(head, P, N, d0, tg, length, seg, .30, off=lambda t: .5 + 1.2 * min(1, t * 2.5), jitter=.02)
    gP, gN, _ = head.sample(dens, 420); gC = shape(gP, gN)
    gC = wave(gC, rng.uniform(.25, .70, len(gP)), rng.uniform(4.5, 7.5, len(gP)), rng.uniform(0, 6.28, len(gP)), .9)
    P, N, vid = head.sample(dens, n)
    return strands_from_guides(gP, gC, P, vid, .34, 0, (.20, 2.8), (.10, 1.3), .15, sub=.45), vid


def fur(P, N, length, segs=4, flow=(0, -.25, 0), curl=.22, clump=8, lay=.45, spread=.42):
    """Short plush fur on arbitrary surface samples."""
    n = len(P); t = np.linspace(0, 1, segs + 1)
    d = unit(N + rng.normal(0, spread, N.shape) + np.asarray(flow))
    L = length * rng.uniform(.55, 1.15, n)
    C = P[:, None] + d[:, None] * (L[:, None] * t[None])[..., None] + (np.asarray(flow) * lay * L[:, None])[:, None] * (t ** 2)[None, :, None]
    tree = cKDTree(P); g = rng.choice(n, max(1, n // clump), replace=False); _, i = cKDTree(P[g]).query(P)
    C += (C[g[i]] - C) * (.45 * t ** 1.1)[None, :, None]
    return wave(C, np.full(n, curl * length) * rng.uniform(.3, 1.3, n), np.full(n, length * 1.5), rng.uniform(0, 6.28, n), 1.0)


def barber(C):
    """Trim the beard to a full, rounded shape instead of a point."""
    lim = -25.4 + .022 * C[..., 0] ** 2 + rng.uniform(-1.6, 1.2, (len(C), 1)); C = C.copy(); y = C[..., 1]; C[..., 1] = np.where(y < lim, lim + (y - lim) * .22, y); return C


def drape(C, amount=1.0):
    """Rest hair on top of the finished coat and collar instead of passing through them."""
    from scipy.interpolate import griddata
    from scipy.ndimage import maximum_filter, gaussian_filter
    M = pickle.load(open(os.path.join(WORK, 'body.pkl'), 'rb'))['meshes']; P = np.concatenate([M[k]['V'] for k in ('coat', 'collar', 'trim')]); P = P[(P[:, 2] > -4) & (P[:, 1] > -50) & (np.abs(P[:, 0]) < 24)]
    s = .5; H = np.full((100, 90), -30.); i = np.clip(((P[:, 0] + 25) / s).astype(int), 0, 99); j = np.clip(((P[:, 1] + 52) / s).astype(int), 0, 89); np.maximum.at(H, (i, j), P[:, 2]); H = gaussian_filter(maximum_filter(H, 5), 1.6)
    x, y = (C[..., 0] + 25) / s, (C[..., 1] + 52) / s; h = H[np.clip(x.astype(int), 0, 99), np.clip(y.astype(int), 0, 89)]; n = C.shape[1]
    lay = rng.uniform(.9, 4.2, (len(C), 1)) ** 1.0; need = np.clip(h + lay - C[..., 2], 0, 14) * smoothstep(-9.5, -14, C[..., 1])
    for _ in range(4): need = np.concatenate([need[:, :1], (need[:, :-2] + 2 * need[:, 1:-1] + need[:, 2:]) / 4, need[:, -1:]], 1)
    need = np.maximum.accumulate(need, 1); C = C.copy(); C[..., 2] += need * amount; return C


def undercoat(groups):
    """A solid core under the beard and side hair, so gaps between strands show more beard instead of the room."""
    from skimage.measure import marching_cubes
    from scipy.ndimage import gaussian_filter
    A = [g for g in groups if g['name'] in ('beard', 'hair')]; P = np.concatenate([g['C'][:, 1:-2].reshape(-1, 3) for g in A]); c = .42; lo = P.min(0) - 3; dim = np.ceil((P.max(0) + 3 - lo) / c).astype(int)
    D = np.zeros(dim, np.float32); i = ((P - lo) / c).astype(int); np.add.at(D, tuple(i.T), 1); D = gaussian_filter(np.minimum(D, 14), 1.25); v, f, n, _ = marching_cubes(D, 1.1); v = v * c + lo
    from scipy.sparse import coo_matrix
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]; W = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2).tocsr(); W = W + W.T; W.data[:] = 1; d = np.maximum(np.asarray(W.sum(1)), 1)
    for _ in range(6): v = v + .5 * (W @ v / d - v)
    n = np.zeros_like(v); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    n = unit(n); n *= np.sign((n * (v - np.array([0, -6, 0]))).sum(1).mean()); v = v - n * .38
    T = np.concatenate([np.repeat(np.linspace(0, 1, g['C'].shape[1])[None], len(g['C']), 0).ravel() for g in A]); R = np.concatenate([np.repeat(g['vid'], g['C'].shape[1]) for g in A]); Q = np.concatenate([g['C'].reshape(-1, 3) for g in A]); AO = np.concatenate([g['ao'].ravel() for g in A]); K = np.concatenate([g['key'].ravel() for g in A])
    TG = np.concatenate([np.gradient(g['C'], axis=1).reshape(-1, 3) for g in A]); m = np.concatenate([np.full(g['C'].shape[0] * g['C'].shape[1], g['name'] != 'moustache') for g in A]); idx = np.where(m)[0]; _, j = cKDTree(Q[idx]).query(v, k=6); j = idx[j]
    return dict(V=v, N=n, I=f, T=unit(TG[j].mean(1)), t=T[j].mean(1), vid=R[j[:, 0]], ao=AO[j].mean(1), key=K[j].mean(1))


def lashes(F):
    V = F['V']; L = V[25351:26719]; face = V[:9409]; t = cKDTree(face); C, vid = [], []
    for sx, e in ((1, F['lm']['eyeL']), (-1, F['lm']['eyeR'])):
        c = np.array(e, float); c[2] -= .6; Q = L[np.sign(L[:, 0]) == sx]; d, i = t.query(Q); k = d < .12; Q, i = Q[k], i[k]
        for up, n in ((1, 170), (-1, 90)):
            m = np.where((Q[:, 1] - c[1]) * up > 0)[0]
            if len(m) == 0: continue
            a = rng.choice(m, n); p = Q[a] + rng.normal(0, .02, (n, 3)); d0 = unit((p - c) * [.55, .5, .25] + [0, .25 * up, .55]); s = np.linspace(0, 1, 6); l = rng.uniform(.45, .85, n) * (1 if up > 0 else .55)
            C.append(p[:, None] + d0[:, None] * (l[:, None] * s)[..., None] + np.array([0, up * .32, .0]) * ((s ** 2)[None] * l[:, None])[..., None]); vid.append(i[a])
    return np.concatenate(C), np.concatenate(vid)


def occlusion(groups, cell=.45, solids=None):
    """Voxelise all hair, march toward the key light and outward to bake self-shadowing."""
    allp = np.concatenate([g['C'].reshape(-1, 3) for g in groups]); lo = allp.min(0) - 3; dim = np.ceil((allp.max(0) + 3 - lo) / cell).astype(int)
    D = np.zeros(dim, np.float32)
    for g in groups:
        seg = np.linalg.norm(np.diff(g['C'], axis=1), axis=2).mean() * g.get('dens', 1)
        i = ((g['C'].reshape(-1, 3) - lo) / cell).astype(int); np.add.at(D, tuple(i.T), seg)
    D = gaussian_filter(D, .8) / cell ** 3
    if solids is not None:
        i = ((solids - lo) / cell).astype(int); ok = ((i >= 0) & (i < dim)).all(1); S = np.zeros_like(D); S[tuple(i[ok].T)] = 1
        D += gaussian_filter(S, .7) * 60

    def march(P, d, steps, ds):
        s = 0
        for k in range(1, steps + 1): s = s + map_coordinates(D, ((P + d * ds * k - lo) / cell).T, order=1, mode='constant')
        return s * ds
    dirs = [unit(np.array(v, float)) for v in ((0, .2, 1), (.8, .1, .6), (-.8, .1, .6), (0, .9, .45), (0, -.5, .85), (.95, .3, -.1), (-.95, .3, -.1))]
    for g in groups:
        P = g['C'].reshape(-1, 3)
        key = np.exp(-march(P, KEY, 14, .5) * .0085)
        ao = np.mean([np.exp(-march(P, d, 8, .55) * .0080) for d in dirs], 0)
        g['key'] = key.reshape(g['C'].shape[:2]); g['ao'] = ao.reshape(g['C'].shape[:2])
    return D, lo, cell


def tube_samples(V, faces, n, keep=None):
    T = np.array([[f[0], f[1], f[2]] for f in faces] + [[f[0], f[2], f[3]] for f in faces]); a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    nn = np.cross(b - a, c - a); ar = np.linalg.norm(nn, axis=1); p = ar / ar.sum(); t = rng.choice(len(T), n, p=p)
    r = np.sqrt(rng.random(n)); u = rng.random(n); w = np.stack([1 - r, r * (1 - u), r * u], 1)
    return (V[T[t]] * w[..., None]).sum(1), unit(nn[t])


def main():
    F = pickle.load(open(os.path.join(WORK, 'face.pkl'), 'rb')); H = pickle.load(open(os.path.join(WORK, 'hat.pkl'), 'rb')); L = F['lm']
    head = Head(F); G = []

    def add(name, C, vid, **k): G.append(dict(name=name, C=C.astype(np.float32), vid=np.asarray(vid), **k))
    C, v = beard(head, L, 30000); C = drape(barber(C)); add('beard', C, v, width=.026, chest=1)
    C, v = moustache(head, L, 6000); add('moustache', C, v, width=.024)
    C, v = scalp(head, L, H, 11000); add('hair', C, v, width=.026, chest=.6)
    C, v = brows(head, L, 2800); add('brows', C, v, width=.034)
    C, v = lashes(F); add('lashes', C, v, width=.018)
    bv, bf, _ = H['band']; P, N = tube_samples(bv, bf, 26000)
    c = np.array([0, H['plane'][0] - 1.5, H['cz']]); N *= np.sign(((P - bv.mean(0)) * N).sum(1).mean())
    add('band', fur(P, N, 2.2, curl=.13, flow=(0, -.22, 0), clump=5, spread=.26), np.full(len(P), 65535), width=.042)
    n = 13000; d = unit(rng.normal(0, 1, (n, 3))); add('pom', fur(H['pom'] + d * H['pomR'] * .74, d, 2.3, curl=.13, flow=(0, -.2, 0), clump=5, spread=.26), np.full(n, 65535), width=.042, bone=3)
    occlusion(G, solids=np.concatenate([head.V[head.V[:, 1] > -12], H['V'][::3]]))
    for g in G:                                                                    # white hair is bright all the way through
        lo = dict(moustache=.42, brows=.6, beard=.12, hair=.12).get(g['name'], .0); g['ao'] = lo + (1 - lo) * g['ao']; g['key'] = lo * .8 + (1 - lo * .8) * g['key']
    pickle.dump(G, open(os.path.join(WORK, 'hair.pkl'), 'wb')); U = undercoat(G); pickle.dump(U, open(os.path.join(WORK, 'under.pkl'), 'wb')); print('undercoat', len(U['V']), len(U['I']))
    print({g['name']: (g['C'].shape, round(float(g['key'].mean()), 2), round(float(g['ao'].mean()), 2)) for g in G})


if __name__ == '__main__':
    main()
