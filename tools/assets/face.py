"""Step 1 - sculpt Santa's head from ICT FaceKit scans. Units: cm, Y up, Z toward camera, +X = Santa's left."""
import numpy as np, pickle
from common import *

IDENTITY = {0: -1.55, 1: .35, 2: 1.35, 3: -.4, 4: .3, 5: .5, 7: -.35, 8: .5, 10: -.3}
EYES = slice(21451, 24591)
TEETH = slice(14062, 21451)


def sculpt(D):
    V = D['V'].copy()
    for i, c in IDENTITY.items():
        V += c * D['shapes'][f'identity{i:03d}']
    V[:, 0] -= (V[21451:22221, 0].mean() + V[23021:23791, 0].mean()) / 2   # recentre between the eyes
    lm = lambda k: V[k]
    soft = np.ones(len(V), bool)
    soft[EYES] = False; soft[TEETH] = False
    disp = np.zeros_like(V)

    def bump(c, r, d, a, sq=(1, 1, 1)):
        q = (V - np.asarray(c)) / np.asarray(sq)
        w = np.exp(-(q ** 2).sum(1) / (r * r))
        disp[:] += w[:, None] * np.asarray(d, float) / np.linalg.norm(d) * a

    def inflate(c, r, s):
        q = V - np.asarray(c)
        w = np.exp(-(q ** 2).sum(1) / (r * r))
        disp[:] += w[:, None] * q * s

    def crease(pts, w, depth, bulge=0, side=None, fade=.25):
        c = spline(pts, 30)
        d, t = polyline_dist(V, c)
        env = smoothstep(0, fade, t) * smoothstep(0, fade, 1 - t)
        n = np.array([0, .1, 1.])
        disp[:] -= (env * depth * np.exp(-(d / w) ** 2))[:, None] * n
        if bulge:
            c2 = c + np.asarray(side)
            d2, _ = polyline_dist(V, c2)
            disp[:] += (env * bulge * np.exp(-(d2 / (w * 1.7)) ** 2))[:, None] * n

    tip = V[np.argmax(np.where((np.abs(V[:, 0]) < .6) & (np.arange(len(V)) < 6706), V[:, 2], -99))]
    eyeL, eyeR = V[21451:22221].mean(0), V[23021:23791].mean(0)
    mouthL, mouthR = lm(6213), lm(5708)
    inflate(tip - [0, .1, 1.1], 1.35, .34)                      # round, bulbous tip
    bump(tip + [0, -.15, 0], .9, (0, -.25, 1), .14)
    for s, eye in ((1, eyeL), (-1, eyeR)):
        inflate([s * 1.25, tip[1] - .55, tip[2] - 1.9], .85, .20)  # wide wings
        bump([s * 4.0, tip[1] + .55, eye[2] + 1.6], 1.9, (s * .55, .15, .8), .85)   # apple cheeks
        bump([s * 5.6, tip[1] - 2.6, eye[2] - 1.2], 2.8, (s, -.1, .45), 1.15)         # full lower cheeks
        bump([s * 6.6, tip[1] + .8, eye[2] - 2.0], 2.4, (s, 0, .2), .65)
        bump([s * 3.2, eye[1] + 1.75, eye[2] + 2.0], 1.15, (0, -.05, 1), .10, (1.7, 1, 1))  # kindly brow
        bump([s * 4.1, eye[1] + .95, eye[2] + 1.55], .75, (0, -.5, .6), .05, (1.4, 1, 1))   # soft outer lid
        # soft bag under the eye with a crease beneath it
        bump([s * 3.05, eye[1] - 1.15, eye[2] + 1.9], .55, (0, -.1, 1), .17, (2.0, 1, 1))
        crease([[s * 1.75, eye[1] - .95, eye[2] + 1.9], [s * 2.7, eye[1] - 1.75, eye[2] + 2.0],
                [s * 3.9, eye[1] - 1.75, eye[2] + 1.6], [s * 4.8, eye[1] - 1.1, eye[2] + .9]], .26, .12)
        # nasolabial (smile) fold
        m = mouthL if s > 0 else mouthR
        crease([[s * 1.55, tip[1] + .15, tip[2] - 1.9], [s * 2.35, tip[1] - .9, tip[2] - 2.2],
                [s * 3.05, m[1] + .9, m[2] + .1], [s * 3.35, m[1] - .3, m[2] - .3]], .34, .22, .16, (s * .55, .1, 0))
    V[soft] += disp[soft]
    return V, dict(tip=tip, eyeL=eyeL, eyeR=eyeR, mouthL=mouthL, mouthR=mouthR)


def appeal(P, L):
    """A touch of storybook: eyes about a fifth larger than life, and mouth corners that rest in a smile."""
    Q = P.copy()
    for e in (L['eyeL'], L['eyeR']):
        d = P - e; r = np.linalg.norm(d * [.86, 1.0, .9], axis=1); Q += d * (.20 * smoothstep(5.0, 2.3, r))[:, None]
    for m, s in ((L['mouthL'], 1), (L['mouthR'], -1)):
        w = np.exp(-((P - m) / [1.35, 1.2, 1.8]) ** 2 @ np.ones(3)); Q += w[:, None] * np.array([s * .10, .30, -.05])
    return Q


def build():
    D = load_ict()
    V, L = sculpt(D)
    ex = {n: d for n, d in D['shapes'].items() if not n.startswith('identity') and not n.startswith('Pupil')}
    for n in ex:                                   # eyeballs are rotated as rigid bodies at runtime
        ex[n] = ex[n].copy(); ex[n][EYES] = 0
    W0 = appeal(V, L)
    for n in ex:                                   # carry every expression through the same warp
        k = 1.4 if n.startswith('mouthSmile') else 1.15 if n.startswith(('mouthDimple', 'cheekSquint')) else 1.0
        ex[n] = appeal(V + ex[n] * k, L) - W0; ex[n][EYES] = 0
    V = W0
    out = dict(V=V, vt=D['vt'], faces=D['faces'], mats=D['mats'], shapes=ex, lm=L)
    pickle.dump(out, open(os.path.join(WORK, 'face.pkl'), 'wb'))
    print('face', {k: v.round(2).tolist() for k, v in L.items()})
    return out


if __name__ == '__main__':
    build()
