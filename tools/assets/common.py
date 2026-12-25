"""Shared helpers for the Santa asset pipeline (runs on `pip install bpy numpy scipy pillow`)."""
import os, glob, pickle
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
WORK = os.environ.get('SANTA_WORK', os.path.join(ROOT, '.asset-work'))
ICT = os.environ.get('ICT_FACEKIT', '/home/user/ict-vgl/ict-facekit') + '/FaceXModel/'
MPFB = os.environ.get('MPFB', '/home/user/makehumancommunity/mpfb2') + '/src/mpfb/data/'
OUT = os.path.join(ROOT, 'public', 'assets', 'santa')
os.makedirs(WORK, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


def _verts(p):
    with open(p) as f:
        return np.array([l.split()[1:4] for l in f if l.startswith('v ')], dtype=np.float32)


def load_ict():
    """ICT FaceKit (MIT) neutral mesh + every identity / expression delta, cached."""
    cache = os.path.join(WORK, 'ict.pkl')
    if os.path.exists(cache):
        return pickle.load(open(cache, 'rb'))
    from concurrent.futures import ProcessPoolExecutor
    f = ICT + 'generic_neutral_mesh.obj'
    V, vt, faces, mats, cur = _verts(f), [], [], [], None
    for l in open(f):
        if l.startswith('vt '):
            vt.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('usemtl'):
            cur = l.split()[1]
        elif l.startswith('f '):
            faces.append([[int(a) - 1 for a in t.split('/')[:2]] for t in l.split()[1:]])
            mats.append(cur)
    names = [os.path.basename(p)[:-4] for p in sorted(glob.glob(ICT + '*.obj')) if 'generic' not in p]
    with ProcessPoolExecutor(4) as ex:
        S = list(ex.map(_verts, [ICT + n + '.obj' for n in names]))
    D = dict(V=V, vt=np.array(vt, dtype=np.float32), faces=faces, mats=mats,
             shapes={n: s - V for n, s in zip(names, S)})
    pickle.dump(D, open(cache, 'wb'))
    return D


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def polyline_dist(P, pts):
    """Distance from points P (n,3) to a polyline; also returns the 0..1 parameter along it."""
    pts = np.asarray(pts, dtype=np.float32)
    best = np.full(len(P), 1e9, np.float32)
    par = np.zeros(len(P), np.float32)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    cum = np.r_[0, np.cumsum(seg)]
    for i in range(len(pts) - 1):
        a, d = pts[i], pts[i + 1] - pts[i]
        t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
        dist = np.linalg.norm(P - (a + t[:, None] * d), axis=1)
        m = dist < best
        best[m] = dist[m]
        par[m] = (cum[i] + t[m] * seg[i]) / cum[-1]
    return best, par


def spline(pts, n=24):
    """Catmull-Rom through control points."""
    p = np.asarray(pts, dtype=np.float64)
    if len(p) == 2:
        return np.linspace(p[0], p[1], n)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    k = len(p) - 3
    for t in np.linspace(0, k - 1e-6, n):
        i = int(t); u = t - i
        a, b, c, d = p[i:i + 4]
        out.append(.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3))
    return np.array(out)
