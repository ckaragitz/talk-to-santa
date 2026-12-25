"""Step 3 - Santa's hat: fur band, floppy velvet cone that bends over to one side, pom-pom."""
import numpy as np, pickle
from common import *


def frames(c):
    t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    u = np.zeros_like(t); u[0] = np.cross([0, 0, 1], t[0]); u[0] /= np.linalg.norm(u[0])
    for i in range(1, len(c)):
        v = u[i - 1] - t[i] * (u[i - 1] @ t[i]); u[i] = v / np.linalg.norm(v)
    return t, u, np.cross(t, u)


def build(F):
    V, L = F['V'], F['lm']; ey = L['eyeL'][1]
    rng = np.random.default_rng(7)
    head = V[:11248]
    # brim plane: high on the forehead, lower at the back
    y0, slope = ey + 5.35, .235
    fz = head[(np.abs(head[:, 1] - (y0 + 0)) < .5)][:, 2].max()
    plane = lambda z: y0 + (z - fz) * slope
    near = head[np.abs(head[:, 1] - plane(head[:, 2])) < .5]
    cx, rx = 0, np.abs(near[:, 0]).max(); zmin, zmax = near[:, 2].min(), near[:, 2].max(); cz, rz = (zmin + zmax) / 2, (zmax - zmin) / 2
    A = 128
    th = np.linspace(0, 2 * np.pi, A, endpoint=False)

    def ring(off):
        x = cx + (rx + off) * np.sin(th); z = cz + (rz + off) * np.cos(th)
        return np.stack([x, plane(z), z], 1)

    up = np.array([0, 1, -slope]); up /= np.linalg.norm(up)
    # cone centreline: rises, folds over toward Santa's left (viewer's right), hangs beside the face
    base = np.array([0, plane(cz), cz])
    cl = spline([base, base + [.3, 5.0, -.8], base + [2.4, 9.4, -1.9], base + [6.8, 11.2, -2.2], base + [10.9, 8.6, -1.3],
                 base + [13.2, 3.6, .2], base + [13.6, -1.6, 1.0]], 72)
    s = np.linspace(0, 1, 72)
    T, U, W = frames(cl)
    r = np.interp(s, [0, .12, .28, .45, .62, .8, .93, 1], [.985, .95, .76, .555, .395, .275, .19, .14])
    P = np.zeros((72, A, 3))
    b0 = ring(.25)
    for i in range(72):
        k = smoothstep(.06, .26, s[i])
        ell = cl[i] + r[i] * (rx * np.sin(th)[:, None] * U[i] * 1 + (rz * (1 - k) + rx * k) * np.cos(th)[:, None] * W[i])
        rise = b0 + up * (s[i] * 26) * 1.0
        rise = (rise - cl[i]) * [r[i], 1, r[i]] + cl[i]
        P[i] = rise * (1 - k) + ell * k
    # align angular origin between the ellipse frame and the ring
    # folds: compression creases on the inside of the bend plus soft lengthwise sagging
    d = np.zeros((72, A))
    for _ in range(26):
        s0 = rng.uniform(.10, .9); a0 = rng.uniform(0, 2 * np.pi); w = rng.uniform(.018, .045); sl = rng.uniform(-.10, .10); aw = rng.uniform(.5, 1.3)
        da = np.angle(np.exp(1j * (th - a0)))
        d += rng.uniform(.25, .75) * np.exp(-((s[:, None] - s0 - sl * da) / w) ** 2) * np.exp(-(da / aw) ** 2) * (1 if rng.random() < .55 else -1)
    lump = sum(rng.uniform(.1, .3) * np.sin(k * th + rng.uniform(0, 6) + s[:, None] * rng.uniform(-9, 9)) for k in (2, 3, 4, 5))
    d = (d * .62 + lump * .55) * smoothstep(.03, .15, s)[:, None] * np.interp(s, [0, .5, 1], [1, .8, .3])[:, None]
    du, dv = np.gradient(P, axis=0), np.roll(P, -1, 1) - np.roll(P, 1, 1)
    n = np.cross(dv, du); n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-9
    out = np.sign(((P - cl[:, None]) * n).sum()); n *= out
    P += n * d[..., None]
    faces, uv = [], []
    for i in range(72):
        for j in range(A + 1): uv.append([j / A * 6, s[i] * 7])
    G = np.concatenate([P, P[:, :1]], 1).reshape(-1, 3); q = A + 1
    for i in range(71):
        for j in range(A): faces.append([i * q + j, i * q + j + 1, (i + 1) * q + j + 1, (i + 1) * q + j])
    # bone weights along the cone: head, hat1, hat2, hat3
    knots = [0, .34, .60, .82]
    WGT = np.zeros((72, 4))
    for i, x in enumerate(s):
        w = np.array([np.interp(x, [knots[k - 1] if k else -1, knots[k], knots[k + 1] if k < 3 else 2], [0, 1, 1 if k == 3 else 0]) for k in range(4)])
        WGT[i] = w / w.sum()
    weights = np.repeat(WGT, q, 0)
    bones = [cl[int(k * 71)] for k in knots[1:]]
    band = ring(.55); pom = cl[-1] + T[-1] * 2.2
    # inner band tube the fur grows on
    bf, bv, bu = [], [], []
    R = 14; h, tck = 3.3, 1.9
    for j in range(A + 1):
        c = band[j % A]; o = c - np.array([0, plane(cz), cz]); o -= up * (o @ up); o /= np.linalg.norm(o)
        for k in range(R):
            a = 2 * np.pi * k / R
            bv.append(c + up * (h * np.sin(a) + 1.0) + o * (tck * np.cos(a) + .25)); bu.append([j / A * 8, k / R])
    for j in range(A):
        for k in range(R): bf.append([j * R + k, j * R + (k + 1) % R, (j + 1) * R + (k + 1) % R, (j + 1) * R + k])
    H = dict(V=G, F=faces, uv=np.array(uv), W=weights, bones=np.array(bones), pom=pom, pomR=2.7, band=(np.array(bv), bf, np.array(bu)),
             plane=(y0, slope, fz), rx=rx, rz=rz, cz=cz)
    pickle.dump(H, open(os.path.join(WORK, 'hat.pkl'), 'wb'))
    print('hat rx %.1f rz %.1f pom' % (rx, rz), pom.round(1))
    return H


if __name__ == '__main__':
    build(pickle.load(open(os.path.join(WORK, 'face.pkl'), 'rb')))
