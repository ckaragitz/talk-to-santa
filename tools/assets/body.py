"""Step 5 - Santa's body: a CC0 MakeHuman build, posed for a video call, dressed by a real cloth simulation,
then trimmed with fur and gloved. Output is skinned geometry whose bind pose *is* the resting call pose."""
import gzip, json, pickle, sys, numpy as np
from common import *

D = MPFB
S = lambda s: [f'mixamorig:{s}{b}' for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]
CUBES = {}
FING = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']
BONES = ['Spine', 'Spine1', 'Spine2', 'Neck'] + [s + b for s in ('Left', 'Right') for b in ['Shoulder', 'Arm', 'ForeArm', 'Hand'] + [f'Hand{f}{k}' for f in FING for k in (1, 2, 3)]]


def load_body():
    V, VT, F, FT, G = [], [], [], [], []; g = ''
    for l in open(os.path.join(D, '3dobjs/base.obj')):
        t = l.split()
        if not t: continue
        if t[0] == 'v': V.append([float(x) for x in t[1:4]])
        elif t[0] == 'vt': VT.append([float(x) for x in t[1:3]])
        elif t[0] == 'g': g = t[1]
        elif t[0] == 'f':
            a = [x.split('/') for x in t[1:]]; F.append([int(x[0]) - 1 for x in a]); FT.append([int(x[1]) - 1 for x in a]); G.append(g)
    V = np.array(V); B = V.copy()
    for n, w in (('macrodetails/caucasian-male-old', 1), ('macrodetails/universal-male-old-averagemuscle-maxweight', .92)):
        for l in gzip.open(os.path.join(D, f'targets/{n}.target.gz'), 'rt'):
            t = l.split()
            if len(t) == 4 and t[0][0] != '#': V[int(t[0])] += w * np.array([float(x) for x in t[1:]])
    for f, x in zip(F, G):
        if x.startswith('joint'): CUBES.setdefault(x, set()).update(f)
    for k in CUBES: CUBES[k] = sorted(CUBES[k])
    keep = [i for i, x in enumerate(G) if x == 'body']
    return V * 10, np.array(VT), [F[i] for i in keep], [FT[i] for i in keep]


def barrel(V, k, pad=0.0):
    """Pull points (by weight k) onto Santa's silhouette: narrow neck, barrel chest, round tummy. No anatomy."""
    y = V[:, 1]; Y = [-95, -80, -68, -58, -48, -38, -30, -24, -18, -13]; from scipy.interpolate import PchipInterpolator as I; yy = np.clip(-y, 13, 95); G = lambda v: I(-np.array(Y[::-1]), v[::-1])(yy)
    a = G([23, 24.5, 25.4, 25.2, 23.6, 21.2, 19.2, 16.8, 12.0, 8.0]) + pad; f = G([19, 26, 31.0, 32.0, 28.5, 21.6, 16.4, 12.4, 8.6, 7.0]) + pad; b = G([14, 15, 15, 14.8, 14.6, 14.4, 13.6, 12.0, 9.6, 8.0]) + pad
    d = np.stack([V[:, 0], V[:, 2] + 3.0], 1); th = np.arctan2(d[:, 0], d[:, 1]); e = 2.25; c = np.cos(th); q = np.where(c > 0, f, b)
    R0 = (np.abs(np.sin(th) / a) ** e + np.abs(c / q) ** e) ** (-1 / e); k = k * smoothstep(-13, -20, y); r = np.hypot(d[:, 0], d[:, 1]); r1 = r * (1 - k) + R0 * k
    V = V.copy(); V[:, 0] = np.sin(th) * r1; V[:, 2] = c * r1 - 3.0; return V


def rot(axis, deg):
    a = np.radians(deg); x, y, z = np.array(axis, float) / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def skeleton(V):
    R = json.load(open(os.path.join(D, 'rigs/standard/rig.mixamo.json')))['bones']; J, P = {}, {}
    at = lambda e: V[CUBES[e['cube_name']]].mean(0) if e['strategy'] == 'CUBE' else V[e['vertex_indices']].mean(0)
    for b in BONES:
        q = R['mixamorig:' + b]; J[b] = at(q['head']); p = q['parent'].replace('mixamorig:', ''); P[b] = p if p in BONES else ''
    W = json.load(open(os.path.join(D, 'rigs/standard/weights.mixamo.json')))['weights']; M = np.zeros((len(V), len(BONES)))
    alias = {'Hips': 'Spine', 'Head': 'Neck'}
    for k, l in W.items():
        b = k.replace('mixamorig:', ''); b = alias.get(b, b)
        if b not in BONES: b = 'Spine'
        for v, w in l: M[int(v), BONES.index(b)] += w
    M /= np.maximum(M.sum(1, keepdims=True), 1e-6)
    return J, P, M


def fk(J, P, R):
    """World rotation-about-joint transforms, given a world-axis rotation for each bone (applied child-first)."""
    T = {}
    for b in BONES:
        A = np.eye(4); r = R.get(b, np.eye(3)); A[:3, :3] = r; A[:3, 3] = J[b] - r @ J[b]
        T[b] = T[P[b]] @ A if P[b] else A
    return T


def skin(V, M, T):
    X = np.stack([T[b] for b in BONES]); H = np.c_[V, np.ones(len(V))]
    return np.einsum('vb,bij,vj->vi', M, X, H)[:, :3]


def main():
    F = pickle.load(open(os.path.join(WORK, 'face.pkl'), 'rb')); L = F['lm']
    V, VT, FB, FT = load_body(); J, P, M = skeleton(V)
    eye = V[[i for i in range(len(V))]][:0]
    # seat the body under the sculpted head
    neck = J['Neck']; hw = V[:13380]; head = hw[hw[:, 1] > J['Neck'][1] + 8]; sc = .98
    fw = F['V'][:11248]; top = fw[:, 1].max(); off = np.array([0, top - 1.2, 0]) - np.array([0, head[:, 1].max(), 0]) * 1
    print('neck', neck, 'head top', head[:, 1].max(), 'ict top', top, 'shoulder', J['LeftArm'], 'hand', J['LeftHand'], 'elbow', J['LeftForeArm'])
    c = np.array([0, neck[1], neck[2]]); target = np.array([0, -13.2, -1.8])
    V = (V - c) * sc + target; J = {k: (v - c) * sc + target for k, v in J.items()}
    # a bowl full of jelly: replace the anatomical torso with a smooth, barrel-chested, round-bellied one
    tw = M[:, [BONES.index(b) for b in ('Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder')]].sum(1); y = V[:, 1]
    V = barrel(V, smoothstep(.42, .92, tw))
    # big soft arms, set a little wider
    for s, sg in (('Left', 1), ('Right', -1)):
        S_, E_, W_ = J[s + 'Arm'], J[s + 'ForeArm'], J[s + 'Hand']; aw = M[:, BONES.index(s + 'Arm')] + M[:, BONES.index(s + 'ForeArm')]
        for A, B, bn, g in ((S_, E_, s + 'Arm', .42), (E_, W_, s + 'ForeArm', .62)):
            w = M[:, BONES.index(bn)]; ax = (B - A) / np.linalg.norm(B - A); t = (V - A) @ ax; c_ = A + t[:, None] * ax; V = V + (V - c_) * (w * g * np.clip(1.15 - np.clip(t / np.linalg.norm(B - A), 0, 1) * .5, 0, 1))[:, None]
        sh = np.zeros(len(V))
        for bn in BONES:
            if bn.startswith(s) and bn != s + 'Shoulder': sh += M[:, BONES.index(bn)]
        V[:, 0] += sg * 1.6 * sh
        for bn in BONES:
            if bn.startswith(s) and bn != s + 'Shoulder': J[bn] = J[bn] + np.array([sg * 1.6, 0, 0])
    # call pose: upper arms relaxed by his sides, forearms coming forward to rest on his tummy
    R = {}
    for s, k in (('Left', 1), ('Right', -1)):
        a = J[s + 'ForeArm'] - J[s + 'Arm']; a /= np.linalg.norm(a)
        want = np.array([k * .40, -.88, .20]); want /= np.linalg.norm(want); ax = np.cross(a, want); up = rot(ax, np.degrees(np.arcsin(np.linalg.norm(ax))))
        f = J[s + 'Hand'] - J[s + 'ForeArm']; f /= np.linalg.norm(f); f1 = up @ f; want = np.array([-k * .26, -.16, .95]); want /= np.linalg.norm(want)
        ax = np.cross(f1, want); el = rot(ax, np.degrees(np.arccos(np.clip(f1 @ want, -1, 1))))
        R[s + 'Arm'] = up; R[s + 'ForeArm'] = up.T @ el @ up
    T = fk(J, P, R); X = skin(V, M, T); JP = {b: (T[b] @ np.r_[J[b], 1])[:3] for b in BONES}
    pickle.dump(dict(V=X, VT=VT, F=FB, FT=FT, M=M, J=JP, P=P), open(os.path.join(WORK, 'posed.pkl'), 'wb'))
    print({b: np.round(JP[b], 1).tolist() for b in ('Spine', 'Spine2', 'Neck', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightHand', 'LeftHandIndex3')})


if __name__ == '__main__':
    main()
