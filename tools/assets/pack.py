"""Step 7 - pack everything into one compact binary the browser can upload straight to the GPU."""
import json, pickle, numpy as np
from common import *

DROP = {'M_IrisLeft', 'M_IrisRight', 'M_EyeBlend', 'M_EyeLashes'}
ORDER = ['M_Face', 'M_BackHead', 'M_GumsTongue', 'M_Teeth', 'M_ScleraLeft', 'M_ScleraRight', 'M_LacrimalFluid', 'M_EyeOcclusion']


def squeeze(B, meta):
    """Strands become second differences along each hair, everything splits into byte planes, and the lot is gzipped: 21 MB -> about 11 MB."""
    import gzip
    out, arrays = b'', {}
    for k, (t, sh, off) in B.m.items():
        a = np.frombuffer(bytes(B.b), t, int(np.prod(sh)), off).reshape(sh); mode = 'p' if a.itemsize > 1 else ''
        if k.startswith('s.') and k.endswith('.p'):
            st = next(x for x in meta['strands'] if x['name'] == k[2:-2]); q = a.reshape(st['n'], st['m'], 4).astype(np.int64)
            q[..., :3] = np.minimum((q[..., :3] + 4) >> 3, 8191)                       # 13 bits is finer than a hair is wide
            d = q.copy(); d[:, 1:] -= q[:, :-1]; d[:, 2:] -= q[:, 1:-1] - q[:, :-2]
            d = ((d + 32768) & 65535) - 32768; a = np.where(d < 0, -2 * d - 1, 2 * d).astype(np.uint16).transpose(2, 1, 0); mode = 'd%d,%d' % (st['n'], st['m'])
        raw = np.frombuffer(a.tobytes(), np.uint8); raw = raw.reshape(-1, a.itemsize).T.tobytes() if a.itemsize > 1 else raw.tobytes()
        arrays[k] = [t, sh, len(out), len(raw), mode]; out += raw
    z = gzip.compress(out, 9, mtime=0)
    json.dump(dict(size=len(z), meta=meta, arrays=arrays), open(os.path.join(OUT, 'santa.json'), 'w'), separators=(',', ':')); open(os.path.join(OUT, 'santa.bin'), 'wb').write(z); print('squeezed to %.1f MB' % (len(z) / 1e6))

class Bin:
    def __init__(s): s.b, s.m = bytearray(), {}
    def add(s, name, a):
        a = np.ascontiguousarray(a); s.b += b'\0' * (-len(s.b) % 8)
        s.m[name] = [a.dtype.name, list(a.shape), len(s.b)]; s.b += a.tobytes()


def tris(f):
    return [[f[0], f[k], f[k + 1]] for k in range(1, len(f) - 1)]


def main():
    F = pickle.load(open(os.path.join(WORK, 'face.pkl'), 'rb')); B = Bin(); meta = {}
    V = F['V']; key, src, uv = {}, [], []; groups = {}
    for f, m in zip(F['faces'], F['mats']):
        if m in DROP or (m == 'M_BackHead' and min(V[v][1] for v, _ in f) < -15.5): continue
        idx = []
        for v, t in f:
            k = (v, t)
            if k not in key: key[k] = len(src); src.append(v); uv.append(F['vt'][t] % 1.0)
            idx.append(key[k])
        groups.setdefault(m, []).extend(tris(idx))
    I = []; meta['groups'] = []
    for m in ORDER: meta['groups'].append([m, sum(len(x) for x in I) * 3, len(groups[m]) * 3]); I.append(np.array(groups[m]))
    B.add('head.index', np.concatenate(I).astype(np.uint16).ravel()); B.add('head.src', np.array(src, np.uint16)); B.add('head.uv', np.array(uv, np.float32))
    B.add('head.pos', V.astype(np.float32))
    skin = [t for f, m in zip(F['faces'], F['mats']) if m not in DROP for t in tris([a[0] for a in f])]
    B.add('head.tri', np.array(skin, np.uint16))
    names = sorted(F['shapes']); off = [0]; idx, dl, sc = [], [], []
    for n in names:
        d = F['shapes'][n]; k = np.where(np.abs(d).max(1) > .004)[0]; s = max(float(np.abs(d[k]).max()), 1e-6) / 32000
        idx.append(k); dl.append(np.round(d[k] / s)); sc.append(s); off.append(off[-1] + len(k))
    B.add('morph.idx', np.concatenate(idx).astype(np.uint16)); B.add('morph.delta', np.concatenate(dl).astype(np.int16))
    meta['morphs'] = dict(names=names, offset=off, scale=sc)
    # eyes: pivot + optical axis
    meta['eyes'] = []
    for a, b in ((21451, 22221), (23021, 23791)):
        P = V[a:b]; back = P[P[:, 2] < np.percentile(P[:, 2], 60)]
        A = np.c_[2 * back, np.ones(len(back))]; x = np.linalg.lstsq(A, (back ** 2).sum(1), rcond=None)[0]; c = x[:3]; r = float(np.sqrt(x[3] + c @ c))
        d = np.linalg.norm(P - c, axis=1); ax = (P[d > d.max() - .02] - c).mean(0); ax /= np.linalg.norm(ax)
        meta['eyes'].append(dict(c=c.tolist(), r=r, axis=ax.tolist(), apex=float(d.max())))
    meta['landmarks'] = {k: np.asarray(v).tolist() for k, v in F['lm'].items()}
    H = pickle.load(open(os.path.join(WORK, 'hat.pkl'), 'rb'))
    B.add('hat.pos', H['V'].astype(np.float32)); B.add('hat.uv', H['uv'].astype(np.float32)); B.add('hat.weight', H['W'].astype(np.float32))
    B.add('hat.index', np.array([t for f in H['F'] for t in tris(f)], np.uint16).ravel()); meta['hatBones'] = H['bones'].tolist()
    B.add('band.pos', H['band'][0].astype(np.float32)); B.add('band.uv', H['band'][2].astype(np.float32)); B.add('band.index', np.array([t for f in H['band'][1] for t in tris(f)], np.uint16).ravel())
    meta['pom'] = [*H['pom'].tolist(), H['pomR']]
    G = pickle.load(open(os.path.join(WORK, 'hair.pkl'), 'rb')); 
    if os.path.exists(os.path.join(WORK, 'bodyfur.pkl')): G = G + pickle.load(open(os.path.join(WORK, 'bodyfur.pkl'), 'rb'))
    meta['strands'] = []
    for g in G:
        C = g['C']; n, m, _ = C.shape; lo, hi = C.min((0, 1)), C.max((0, 1)); q = np.zeros((n * m, 4), np.uint16)
        q[:, :3] = np.round((C.reshape(-1, 3) - lo) / (hi - lo) * 65535)
        q[:, 3] = (np.clip(g['ao'].reshape(-1), 0, 1) * 255).astype(np.uint16) * 256 + (np.clip(g['key'].reshape(-1), 0, 1) * 255).astype(np.uint16)
        B.add(f"s.{g['name']}.p", q); B.add(f"s.{g['name']}.root", g['vid'].astype(np.uint16))
        if 'bones' in g: B.add(f"s.{g['name']}.bone", g['bones'].astype(np.uint8))
        meta['strands'].append(dict(name=g['name'], n=n, m=m, lo=lo.tolist(), hi=hi.tolist(), width=g['width'], chest=g.get('chest', 0), bone=g.get('bone', 0)))
    U = pickle.load(open(os.path.join(WORK, 'under.pkl'), 'rb'))
    B.add('u.pos', U['V'].astype(np.float32)); B.add('u.nrm', np.round(U['N'] * 127).astype(np.int8)); B.add('u.tan', np.round(U['T'] * 127).astype(np.int8)); B.add('u.index', U['I'].astype(np.uint32).ravel())
    B.add('u.info', np.c_[np.where(U['vid'] == 65535, -1, U['vid']), U['t'], U['ao'], U['key']].astype(np.float32))
    B.add('u.flow', U['flow'].astype(np.float32))
    if os.path.exists(os.path.join(WORK, 'body.pkl')):
        Y = pickle.load(open(os.path.join(WORK, 'body.pkl'), 'rb')); meta['bones'] = Y['bones']; meta['bodyMeshes'] = []
        for k, q in Y['meshes'].items():
            B.add(f'b.{k}.pos', q['V'].astype(np.float32)); B.add(f'b.{k}.nrm', np.round(q['N'] * 127).astype(np.int8)); B.add(f'b.{k}.uv', q['uv'].astype(np.float32)); B.add(f'b.{k}.index', q['I'].astype(np.uint32 if len(q['V']) > 65535 else np.uint16).ravel())
            B.add(f'b.{k}.si', q['si'].astype(np.uint8)); B.add(f'b.{k}.sw', np.round(q['sw'] * 255).astype(np.uint8)); B.add(f'b.{k}.ao', np.round(q['ao'] * 255).astype(np.uint8)); meta['bodyMeshes'].append(k)
    # light probe -> SH + small HDR equirect. Rotated so that the backdrop direction is -Z in the app.
    p = os.path.join(WORK, 'probe_raw.npy')
    e = np.load(p)[..., ::-1]; h, w, _ = e.shape; yaw = float(os.environ.get('YAW', 27))
    v, u = np.mgrid[0:h, 0:w]; lon = (u + .5) / w * 2 * np.pi - np.pi; lat = np.pi / 2 - (v + .5) / h * np.pi
    a = lon + np.pi + np.radians(yaw); su = ((a / (2 * np.pi) + .5) % 1 * w).astype(int) % w                # app azimuth from +Z (toward camera), clockwise seen from above
    E = e[v, su[:, ::1]] ; E = E[:, ::-1]                                                              # mirror: camera looks at Santa
    lum = E.max(-1, keepdims=True); E = np.where(lum > 2.2, E * np.array([.25, .20, .15]), E * np.array([.62, .46, .34]))
    small = E.reshape(128, 2, 256, 2, 3).mean((1, 3)); rgbe = small.astype(np.float16)
    B.add('env', np.concatenate([rgbe, np.ones((128, 256, 1), np.float16)], -1))
    lon2 = (np.arange(256) + .5) / 256 * 2 * np.pi - np.pi; lat2 = np.pi / 2 - (np.arange(128) + .5) / 128 * np.pi; LO, LA = np.meshgrid(lon2, lat2)
    d = np.stack([np.cos(LA) * np.sin(LO), np.sin(LA), np.cos(LA) * np.cos(LO)], -1); dw = np.cos(LA) * (2 * np.pi / 256) * (np.pi / 128)
    x, y, z = d[..., 0], d[..., 1], d[..., 2]
    Yb = [.282095 + 0 * x, .488603 * y, .488603 * z, .488603 * x, 1.092548 * x * y, 1.092548 * y * z, .315392 * (3 * z * z - 1), 1.092548 * x * z, .546274 * (x * x - y * y)]
    A = [np.pi, *[2 * np.pi / 3] * 3, *[np.pi / 4] * 5]
    meta['sh'] = [[float((small[..., c] * yb * dw).sum() * a / np.pi) for c in range(3)] for yb, a in zip(Yb, A)]
    squeeze(B, meta)
    print('packed %.1f MB' % (len(B.b) / 1e6), meta['eyes'], meta['sh'][0])


if __name__ == '__main__':
    main()
