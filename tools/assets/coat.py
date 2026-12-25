"""Step 6 - dress him. The coat is simulated in Blender as thick velvet hanging on the posed body; gloves, belt and
fur-trim beds are derived from the same body so everything skins with the same weights."""
import pickle, sys, bpy, numpy as np
from common import *
from scipy.spatial import cKDTree
from body import BONES, barrel


def mesh(name, V, F, uv=None):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(map(int, f)) for f in F])
    if uv is not None:
        l = m.uv_layers.new(name='uv'); l.data.foreach_set('uv', np.asarray(uv, np.float32).ravel())
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o


def baked(o):
    d = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(d); m = e.to_mesh()
    V = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', V); F = [tuple(p.vertices) for p in m.polygons]
    uv = np.empty(len(m.loops) * 2, np.float32)
    if m.uv_layers: m.uv_layers[0].data.foreach_get('uv', uv)
    return V.reshape(-1, 3).astype(np.float64), F, uv.reshape(-1, 2)


def normals(V, T):
    n = np.zeros_like(V); f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    for k in range(3): np.add.at(n, T[:, k], f)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)


def tri(F): return np.array([[f[0], f[k], f[k + 1]] for f in F for k in range(1, len(f) - 1)])


def smooth(V, F, it, lam=.5, mask=None):
    from scipy.sparse import coo_matrix
    e = np.array([[f[i], f[(i + 1) % len(f)]] for f in F for i in range(len(f))]); n = len(V)
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(); A.data[:] = 1; d = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]
    m = 1 if mask is None else mask[:, None]
    for _ in range(it): V = V + lam * m * (A @ V / d - V)
    return V


def folds(V, F, W, ix, J, seed=11):
    """Heavy velvet folds: rings bunching at the elbow, tension lines fanning out of the armpit, soft drape at the belt."""
    rng = np.random.default_rng(seed); N = normals(V, tri(F)); t = cKDTree(V); D = np.zeros(len(V))
    def crease(c, d, l, w, a):
        i = np.array(t.query_ball_point(c, l * 1.9)); 
        if len(i) == 0: return
        n = N[i[np.argmin(np.linalg.norm(V[i] - c, axis=1))]]; d = d - n * (d @ n); d = d / (np.linalg.norm(d) + 1e-9); s = np.cross(n, d); q = V[i] - c; u, v = q @ d, q @ s; v = v + .10 * u * np.sin(u * .35 + c[0])
        D[i] += a * (np.exp(-(v / w) ** 2) - .85 * np.exp(-((v - 1.5 * w) / (w * .75)) ** 2)) * np.exp(-(u / l) ** 2) * np.clip((N[i] @ n) * 1.6 - .3, 0, 1)
    for s, sg in (('Left', 1), ('Right', -1)):
        A, E, H = J[s + 'Arm'], J[s + 'ForeArm'], J[s + 'Hand']
        for P, Q, n, lo, hi in ((A, E, 16, .52, 1.0), (E, H, 20, .0, .80)):
            ax = (Q - P) / np.linalg.norm(Q - P); x = np.cross(ax, [0, 0, 1.]); x /= np.linalg.norm(x); y = np.cross(ax, x)
            for _ in range(n):
                k = rng.beta(2.2, 1.2) if P is A else rng.beta(1.0, 1.7); f = rng.uniform(0, 6.283); r = np.cos(f) * x + np.sin(f) * y; c = P + ax * (lo + (hi - lo) * k) * np.linalg.norm(Q - P) + r * 7; tan = np.cross(ax, r) + ax * rng.normal(0, .38)
                crease(c, tan, rng.uniform(2.6, 5.6), rng.uniform(1.0, 1.6), rng.uniform(.22, .46))
    for _ in range(46):
        th = rng.uniform(-1.9, 1.9); y = rng.uniform(-76, -56); r = 27; c = np.array([np.sin(th) * r, y, np.cos(th) * r]); crease(c, np.array([rng.normal(0, .22), 1, 0]), rng.uniform(4, 9), rng.uniform(1.2, 2.0), rng.uniform(.14, .28))
    D *= smoothstep(-30, -40, V[:, 1]); D = smooth(D[:, None], F, 3, .5)[:, 0]; return V + N * D[:, None], np.clip(1 + D * .8, .45, 1.0)


def split(V, F, uv):
    """Weld-by-position, split-by-uv so the GPU gets one vertex per (position, uv)."""
    key, vi, uu, idx = {}, [], [], []; k = 0
    for f in F:
        r = []
        for v in f:
            q = (v, round(float(uv[k][0]), 5), round(float(uv[k][1]), 5)); k += 1
            if q not in key: key[q] = len(vi); vi.append(v); uu.append(uv[k - 1])
            r.append(key[q])
        idx += [[r[0], r[j], r[j + 1]] for j in range(1, len(r) - 1)]
    return np.array(vi), np.array(uu), np.array(idx)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    Y = pickle.load(open(os.path.join(WORK, 'posed.pkl'), 'rb')); V, F, FT, VT, M, J = Y['V'], Y['F'], Y['FT'], Y['VT'], Y['M'], Y['J']
    ix = {b: i for i, b in enumerate(BONES)}; hand = M[:, [i for b, i in ix.items() if 'Hand' in b]].sum(1); arm = M[:, [i for b, i in ix.items() if 'Arm' in b or 'ForeArm' in b]].sum(1)
    used = np.zeros(len(V), bool); used[np.unique([v for f in F for v in f])] = True
    # velvet over a woolly jumper: melt all anatomy out of the torso before anything is draped on it
    V0 = V.copy(); tm = np.clip(1 - hand * 3, 0, 1) * smoothstep(-16, -24, V[:, 1]) * (1 - .75 * arm); V = smooth(V, F, 12, .5, tm)
    N = normals(V, tri(F)); neck = V[:, 1] > -14.5 - .10 * np.abs(V[:, 0]); leg = V[:, 1] < -84
    # ---- collider: slightly padded body
    pad = V + N * (.5 + .9 * (1 - hand) * (1 - arm))[:, None]; body_f = [f for f in F if not leg[f].any()]
    # ---- coat
    keep = [i for i, f in enumerate(F) if hand[f].mean() < .42 and not neck[f].all() and not leg[f].any()]
    base = V + N * (1.7 + 1.0 * (1 - arm) + .5 * arm)[:, None]; base = smooth(base, F, 14, .5, (hand < .5).astype(float))
    ids = np.unique([v for i in keep for v in F[i]]); re = -np.ones(len(V), int); re[ids] = np.arange(len(ids))
    CF = [re[F[i]] for i in keep]; cuv = np.array([VT[t] for i in keep for t in FT[i]]) 
    o = mesh('coat', base[ids], CF, cuv)
    g = o.vertex_groups.new(name='pin'); pin = np.where(base[ids][:, 1] > -19.5)[0]
    for v in pin: g.add([int(v)], 1.0, 'REPLACE')
    wr = np.where(hand[ids] > .12)[0]
    for v in wr: g.add([int(v)], 1.0, 'REPLACE')
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1
    c = o.modifiers.new('c', 'CLOTH'); q = c.settings; q.quality = 7; q.mass = .55; q.tension_stiffness = 22; q.compression_stiffness = 14; q.shear_stiffness = 9; q.bending_stiffness = 3.2
    q.vertex_group_mass = 'pin'; q.shrink_min = -.045; q.air_damping = 2.0; q.tension_damping = q.compression_damping = 12
    c.collision_settings.distance_min = .35; c.collision_settings.collision_quality = 3; c.point_cache.frame_start = 1; c.point_cache.frame_end = 34
    b = mesh('body', pad, body_f); mm = b.modifiers.new('k', 'COLLISION'); b.collision.thickness_outer = .4; b.collision.cloth_friction = 8
    sc = bpy.context.scene; sc.gravity = (0, -9.8 * 6, 0); sc.frame_end = 34
    for f in range(1, 35): sc.frame_set(f)
    CV, CF2, CUV = baked(o); move = np.linalg.norm(CV, axis=1).max(); print('cloth', len(CV), 'max', move)
    CV = smooth(CV, CF2, 2, .35)
    o2 = mesh('coat2', CV, CF2, CUV); s = o2.modifiers.new('s', 'SUBSURF'); s.levels = 1; CV, CF2, CUV = baked(o2)
    # ---- skin weights from the nearest body vertices, blurred so the velvet bends softly
    bv = np.where(used & (hand < .6))[0]; t = cKDTree(V[bv]); dist, nn = t.query(CV, k=8); w = 1 / (dist + .5) ** 2; w /= w.sum(1, keepdims=True); CW = np.einsum('ij,ijk->ik', w, M[bv][nn])
    CW = smooth(CW, CF2, 8); out = {}
    ts = CW[:, [ix[b] for b in ('Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder')]].sum(1); k = smoothstep(.30, .72, ts); CV = barrel(CV, k, 2.3); CV = smooth(CV, CF2, 14, .5, np.clip(4 * k * (1 - k) + .15, 0, 1))
    yoke = smoothstep(-52, -40, CV[:, 1]) * smoothstep(-15.5, -18, CV[:, 1]); CV = smooth(CV, CF2, 60, .5, yoke * .9)
    CV, cav = folds(CV, CF2, CW, ix, J)
    # the arms own only their sleeves: carry the body's own weights through the same subdivision instead of guessing from distance,
    # otherwise the tummy sticks to whichever hand happens to rest near it
    def through(w3):
        for _ in range(2): m_ = mesh('w', w3, CF if _ == 0 else F_, cuv if _ == 0 else U_); m_.modifiers.new('s', 'SUBSURF').levels = 1; w3, F_, U_ = baked(m_)
        return w3
    hd = {q: M[:, [i for b_, i in ix.items() if b_.startswith(q + 'Hand')]].sum(1) for q in ('Left', 'Right')}; cols = [M[:, ix[b_]] for b_ in ('Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm')] + [hd['Left'], hd['Right'], 0 * hd['Left']]; cols = np.stack(cols, 1)[ids]
    S = np.concatenate([through(cols[:, i:i + 3]) for i in range(0, 12, 3)], 1); assert len(S) == len(CV), (len(S), len(CV))
    ar = S[:, 5:11].sum(1); a2 = smoothstep(.45, .92, ar); W2 = np.zeros_like(CW); names = ('LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand')
    for j, b_ in enumerate(names): W2[:, ix[b_]] = S[:, 5 + j] / np.maximum(ar, 1e-6) * a2
    for j, b_ in ((3, 'LeftShoulder'), (4, 'RightShoulder')): W2[:, ix[b_]] = S[:, j] * .8 * (1 - a2)
    ty = CV[:, 1]; T = np.stack([smoothstep(-50, -58, ty), smoothstep(-58, -50, ty) * smoothstep(-34, -44, ty), smoothstep(-44, -34, ty)], 1); T /= T.sum(1, keepdims=True); W2[:, [ix['Spine'], ix['Spine1'], ix['Spine2']]] = T * np.clip(1 - W2.sum(1), 0, 1)[:, None]
    CW = smooth(W2, CF2, 16); CW /= CW.sum(1, keepdims=True)
    np.savez(os.path.join(WORK, 'coat_check.npz'), V=CV, F=tri(CF2))
    fine = tri(F); BT = cKDTree(np.r_[CV, V[used]])

    def ao(P, Nn, tree, r=(1.5, 3.5, 7.0)):
        k = np.zeros(len(P))
        for q in r: d, _ = tree.query(P + Nn * q); k += np.clip(d / q, 0, 1)
        return np.clip((k / len(r)) ** 1.4, 0, 1)

    def put(name, P, Fc, uv, W, uvs=1.0, tree=None, mul=None):
        Nn = normals(P, tri(Fc)); vi, uu, I = split(P, Fc, uv); top = np.argsort(-W, 1)[:, :4]; sw = np.take_along_axis(W, top, 1); sw /= sw.sum(1, keepdims=True)
        A = ao(P, Nn, tree or BT) * (1 if mul is None else mul); out[name] = dict(V=P[vi], N=Nn[vi], uv=uu * uvs, I=I, si=top[vi], sw=sw[vi], ao=A[vi]); print(name, len(vi), len(I))
    put('coat', CV, CF2, CUV, CW, 14, mul=cav)
    # ---- gloves: puffed hands with three stitched darts
    k = [i for i, f in enumerate(F) if hand[f].mean() > .28]; ids = np.unique([v for i in k for v in F[i]]); re[:] = -1; re[ids] = np.arange(len(ids))
    GV = V + N * .42; GV = smooth(GV, F, 2, .4, (hand > .2).astype(float)) + N * .10; o3 = mesh('glove', GV[ids], [re[F[i]] for i in k], np.array([VT[t] for i in k for t in FT[i]])); s = o3.modifiers.new('s', 'SUBSURF'); s.levels = 1
    P, Fc, uv = baked(o3); d, nn = cKDTree(V[ids]).query(P, k=4); w = 1 / (d + .1) ** 2; w /= w.sum(1, keepdims=True); W = np.einsum('ij,ijk->ik', w, M[ids][nn])
    put('gloves', P, Fc, uv, W, 30, cKDTree(V[used]))
    # ---- fur beds: cuffs, collar, centre trim, hem of the belt line
    fur = []; rng = np.random.default_rng(3); T = tri(CF2); NC = normals(CV, T); ct = cKDTree(CV)

    def tube(path, rad, W, squash=1.0, up=None, closed=False, name=None, bone=0, density=1.0):
        path = np.asarray(path); n = len(path); tt = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0); tt /= np.linalg.norm(tt, axis=1, keepdims=True)
        u = up - tt * (up * tt).sum(1, keepdims=True); u /= np.linalg.norm(u, axis=1, keepdims=True); v = np.cross(tt, u); K = 18; a = np.linspace(0, 2 * np.pi, K, endpoint=False)
        lump = 1 + .015 * np.sin(np.arange(n) * .8)[:, None] + 0 * a
        P = path[:, None] + rad * lump[..., None] * (np.cos(a)[None, :, None] * u[:, None] * squash + np.sin(a)[None, :, None] * v[:, None]); Nn = np.cos(a)[None, :, None] * u[:, None] / squash + np.sin(a)[None, :, None] * v[:, None]; Nn /= np.linalg.norm(Nn, axis=2, keepdims=True)
        m = n if closed else n - 1; Fc = [((i % n) * K + j, (i % n) * K + (j + 1) % K, ((i + 1) % n) * K + (j + 1) % K, ((i + 1) % n) * K + j) for i in range(m) for j in range(K)]
        fc = np.array(Fc); A, B, C, D4 = (P.reshape(-1, 3)[fc[:, i]] for i in range(4)); area = np.linalg.norm(np.cross(B - A, D4 - A), axis=1); cnt = int(area.sum() * 30 * density); pick = rng.choice(len(fc), cnt, p=area / area.sum()); s1, s2 = rng.random((2, cnt, 1))
        bl = lambda Z: (Z[fc[pick, 0]] * (1 - s1) + Z[fc[pick, 1]] * s1) * (1 - s2) + (Z[fc[pick, 3]] * (1 - s1) + Z[fc[pick, 2]] * s1) * s2
        R, RN = bl(P.reshape(-1, 3)), bl(Nn.reshape(-1, 3)); RN /= np.linalg.norm(RN, axis=1, keepdims=True); W = np.repeat(W, K, 0) if W.ndim == 2 else np.tile(W, (n * K, 1))
        put(name, P.reshape(-1, 3), [f if closed or True else f for f in Fc], np.zeros((len(Fc) * 4, 2)), W, 1); fur.append((R, RN, bone(R) if callable(bone) else np.full(cnt, bone)))
    e = np.eye(len(BONES))
    for s, sl in (('Left', 6), ('Right', 7)):
        a, b2 = J[s + 'ForeArm'], J[s + 'Hand']; ax = (b2 - a) / np.linalg.norm(b2 - a); c0 = b2 - ax * 2.2; near = CV[np.abs((CV - c0) @ ax) < 1.6]; near = near[np.linalg.norm(near - c0, axis=1) < 11]
        cc = near.mean(0); rad = np.median(np.linalg.norm((near - cc) - ((near - cc) @ ax)[:, None] * ax, axis=1)) + .5; x = np.cross(ax, [0, 1, 0]); x /= np.linalg.norm(x); y = np.cross(ax, x); th = np.linspace(0, 2 * np.pi, 44, endpoint=False)
        o_ = np.cos(th)[:, None] * x + np.sin(th)[:, None] * y; tube(cc + o_ * (rad - .3) - ax * 1.0, 2.5, e[ix[s + 'ForeArm']], 1.35 if False else 1.0, up=np.tile(ax, (44, 1)), closed=True, name=f'cuff{s[0]}', bone=sl)
    # collar: a soft roll that sits on the shoulders around the neck
    th = np.linspace(0, 2 * np.pi, 72, endpoint=False); ring = np.stack([12.4 * np.sin(th), -18.4 - 6.0 * np.clip(np.cos(th), 0, 1) ** 2 + 3.0 * np.clip(-np.cos(th), 0, 1), -3.0 + 8.8 * np.cos(th)], 1)
    d, nn = ct.query(ring); near = CV[nn]; lift = np.maximum(near[:, 1] + .2 - ring[:, 1], 0)
    for _ in range(30): lift = (np.roll(lift, 1) + 2 * lift + np.roll(lift, -1)) / 4
    ring[:, 1] += lift
    tube(ring, 3.5, e[ix['Spine2']], up=np.tile([0., 1., 0.], (72, 1)), closed=True, name='collar', bone=4, density=.8)
    # centre trim follows the simulated surface down the tummy
    ys = np.linspace(-17.5, -80, 90); fr = CV[(np.abs(CV[:, 0]) < 1.6) & (CV[:, 2] > 0)]; z = np.array([fr[np.argsort(np.abs(fr[:, 1] - y))[:8]][:, 2].max() for y in ys]); z = np.convolve(np.pad(z, 6, 'edge'), np.ones(13) / 13, 'valid')
    p = np.stack([0 * ys + .4, ys, z + .1], 1); nn = ct.query(p)[1]; W = smooth(CW[nn], [(i, i + 1) for i in range(89)], 10)
    bl = lambda R: np.where(R[:, 1] > -43, 4, 5); tube(p, 4.9, W, .34, up=np.tile([0., 0., 1.], (90, 1)), name='trim', bone=bl)
    # belt + buckle
    yb = -61.; th = np.linspace(0, 2 * np.pi, 160, endpoint=False); tor = CV[(np.abs(CV[:, 1] - yb) < 3.5) & (CW[:, [ix['Spine'], ix['Spine1'], ix['Spine2']]].sum(1) > .8)]; az = np.arctan2(tor[:, 0], tor[:, 2] + 3); rr = np.hypot(tor[:, 0], tor[:, 2] + 3)
    R = np.array([rr[np.abs(np.angle(np.exp(1j * (az - t)))) < .14].max() if (np.abs(np.angle(np.exp(1j * (az - t)))) < .14).any() else np.nan for t in th]); R = np.where(np.isnan(R), np.nanmedian(R), R)
    for _ in range(12): R = (np.roll(R, 1) + R * 2 + np.roll(R, -1)) / 4
    prof = [(-2.6, .1), (-2.5, .62), (-1.2, .80), (1.2, .80), (2.5, .62), (2.6, .1)]; K = len(prof)
    P = np.array([[(R[i] + b_ + .35) * np.sin(t), yb + a_, (R[i] + b_ + .35) * np.cos(t) - 3] for i, t in enumerate(th) for a_, b_ in prof]); Fc = [(i * K + j, ((i + 1) % 160) * K + j, ((i + 1) % 160) * K + j + 1, i * K + j + 1) for i in range(160) for j in range(K - 1)]
    uv = np.array([[x, y] for i in range(160) for j in range(K - 1) for x, y in ((i / 8, j / 3), ((i + 1) / 8, j / 3), ((i + 1) / 8, (j + 1) / 3), (i / 8, (j + 1) / 3))]); put('belt', P, Fc, uv, np.tile(e[ix['Spine']] * .5 + e[ix['Spine1']] * .5, (len(P), 1)), 1)
    zf = R[0] - 3 + 1.7; path = np.array([[x, yb + y, zf] for x, y in [(4.2, 0), (4.2, 3.0), (3.6, 3.6), (0, 3.6), (-3.6, 3.6), (-4.2, 3.0), (-4.2, 0), (-4.2, -3), (-3.6, -3.6), (0, -3.6), (3.6, -3.6), (4.2, -3)]]); path[:, 2] -= np.abs(path[:, 0]) ** 2 * .012
    n = len(path); K = 10; a = np.linspace(0, 2 * np.pi, K, endpoint=False); tt = np.roll(path, -1, 0) - np.roll(path, 1, 0); tt /= np.linalg.norm(tt, axis=1, keepdims=True); v = np.cross(tt, [0, 0, 1.]); P = (path[:, None] + .62 * np.cos(a)[None, :, None] * v[:, None] + .42 * np.sin(a)[None, :, None] * np.array([0, 0, 1.])).reshape(-1, 3)
    Fc = [(i * K + j, i * K + (j + 1) % K, ((i + 1) % n) * K + (j + 1) % K, ((i + 1) % n) * K + j) for i in range(n) for j in range(K)]; put('buckle', P, Fc, np.zeros((len(Fc) * 4, 2)), np.tile(e[ix['Spine']] * .5 + e[ix['Spine1']] * .5, (len(P), 1)))
    # orientation check: make every shell face outward
    for k, m in out.items():
        fn = np.cross(m['V'][m['I'][:, 1]] - m['V'][m['I'][:, 0]], m['V'][m['I'][:, 2]] - m['V'][m['I'][:, 0]]); c_ = m['V'].mean(0) if k not in ('coat', 'gloves') else None
        if k in ('cuffL', 'cuffR', 'collar', 'trim', 'belt', 'buckle'):
            vol = np.einsum('ij,ij->i', m['V'][m['I'][:, 0]] - c_, fn).sum()
            if vol < 0: m['I'] = m['I'][:, ::-1]; m['N'] = -m['N']
    bones = [dict(name=b, parent=BONES.index(Y['P'][b]) if Y['P'][b] else -1, head=J[b].tolist()) for b in BONES]
    pickle.dump(dict(meshes=out, bones=bones), open(os.path.join(WORK, 'body.pkl'), 'wb'))
    from hair import fur as grow, tufts
    fur = [(a[k], b[k], c[k]) for a, b, c in fur for k in [~((np.abs(a[:, 1] + 61) < 4.5) & (np.abs(a[:, 0]) < 7)) & ~((a[:, 1] > -20.5) & (np.abs(a[:, 0]) < 9) & (a[:, 2] > 0))]]
    R = np.concatenate([x[0] for x in fur]); Nn = np.concatenate([x[1] for x in fur]); B = np.concatenate([x[2] for x in fur]); pm = rng.permutation(len(R)); R, Nn, B = R[pm], Nn[pm], B[pm]
    C = grow(R, Nn, 2.1, curl=.13, flow=(0, -.30, 0), clump=5, spread=.24).astype(np.float32); m = C.shape[1]
    d, _ = BT.query(R + Nn * 2.2); A = np.clip(d / 2.2, 0, 1)[:, None] * np.linspace(.62, 1, m)[None]; Kd = np.array([-.5, .6, .62]) / np.linalg.norm([-.5, .6, .62]); key = np.clip((Nn @ Kd)[:, None] * .75 + .4, .05, 1) * A; C, A, key = tufts(C, 1.1, .50, A, key); C = C.astype(np.float32)
    pickle.dump([dict(name='suitfur', C=C, vid=np.full(len(C), 65535), width=.044, bones=B, ao=A, key=key)], open(os.path.join(WORK, 'bodyfur.pkl'), 'wb')); print('fur', C.shape)


if __name__ == '__main__':
    main()
