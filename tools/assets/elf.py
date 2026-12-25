"""Step 8 - the elves (and Rudolph, see rudolph.py): three real little people from ICT FaceKit scans, with young, friendly faces, pointed ears and proper hair.

Writes public/assets/santa/elf.bin (+ .json), elf_skin.webp and elf_mask.webp. Units: cm at human size; the app draws them at about 0.6."""
import gzip, json, numpy as np, rudolph, skin
from hair import Head, grow, wave, unit
from scipy.ndimage import gaussian_filter
from PIL import Image
from common import *

EYES, KEEP = slice(21451, 24591), ['M_Face', 'M_BackHead', 'M_Teeth', 'M_GumsTongue', 'M_ScleraLeft', 'M_ScleraRight', 'M_EyeOcclusion']
FOLK = [dict(seed=3, amt=.45, cheek=.38, nose=.17, chin=.10), dict(seed=11, amt=.50, cheek=.30, nose=.15, chin=.05), dict(seed=29, amt=.45, cheek=.34, nose=.16, chin=.08)]


def marks(V):
    tip = V[np.argmax(np.where((np.abs(V[:, 0]) < .6) & (np.arange(len(V)) < 6706), V[:, 2], -99))].copy()
    return dict(tip=tip, eyeL=V[21451:22221].mean(0), eyeR=V[23021:23791].mean(0), mouthL=V[6213].copy(), mouthR=V[5708].copy())


def youth(P, L, o, ear=None):
    """Bigger eyes, a small upturned nose, round cheeks, a soft chin and pointed ears."""
    Q = P.copy(); tip, mo = L['tip'], L['mouthL']; g = lambda c, r, sq=(1, 1, 1): np.exp(-((((P - np.asarray(c)) / np.asarray(sq)) ** 2).sum(1)) / (r * r))[:, None]
    for e in (L['eyeL'], L['eyeR']):
        d = P - e; r = np.linalg.norm(d * [.86, 1, .9], axis=1); Q += d * (.27 * smoothstep(5.2, 2.2, r))[:, None]
    base = tip - np.array([0, -.25, 2.6]); Q += (base - P) * g(tip, 2.0) * o['nose'] + np.array([0, .10, 0]) * g(tip, 1.4)
    for s in (1, -1):
        Q += g([s * 4.4, tip[1] - .6, L['eyeL'][2] + .6], 2.5) * np.array([s * .55, .05, .75]) * o['cheek']; Q += g([s * mo[0], mo[1], mo[2]], 1.3) * np.array([s * .05, .18, 0])
    low = smoothstep(mo[1] + .5, mo[1] - 5.5, P[:, 1]) * (P[:, 2] > -3); Q[:, 1] += low * (mo[1] - P[:, 1]) * o['chin'] * 1.4; Q[:, 0] *= 1 - low * o['chin']
    if ear is not None:                                                                                    # draw the upper half of each ear out into a point
        t = ear[:, None]; Q += np.stack([np.sign(P[:, 0]) * 2.3, np.full(len(P), 2.9), np.full(len(P), -1.0)], 1) * t ** 1.4; Q[:, 2] += ((-1.6 - P[:, 2]) * .70 * t[:, 0])
    return Q


def locks(H, L, style, rng):
    """Hair as many slim, slightly curved ribbons."""
    ey, out = L['eyeL'][1], []

    def region(f, n): P, N, _ = H.sample(f, n); return P, N
    # fringe
    P, N = region(lambda c: ((np.abs(c[:, 0]) < 6.6) & (c[:, 2] > 1) & (c[:, 1] > ey + 3.6) & (c[:, 1] < ey + 6.2)).astype(float) + 1e-9, 150); part = 1.6 if style != 1 else -1.2
    sx = np.where(P[:, 0] > part, 1, -1); ln = (2.5 + .30 * np.abs(P[:, 0] - part)) * rng.uniform(.75, 1.15, len(P)) * (1 if style != 2 else .8)
    out.append(wave(grow(H, P, N, unit(N + np.stack([sx * .8, -.4 + 0 * sx, .2 + 0 * sx], 1)), unit(np.stack([sx * .75, -.85 + 0 * sx, -.12 - .05 * np.abs(P[:, 0])], 1)), ln, 11, .30, off=lambda t: .30 + .45 * np.sin(np.pi * min(1, t * 1.1)), jitter=.05), rng.uniform(.05, .18, len(P)), rng.uniform(2.5, 4, len(P)), rng.uniform(0, 6, len(P))))
    # sides and back
    long = {0: (13, 17), 1: (4.5, 7), 2: (6.5, 9)}[style]; n = 330 if style == 0 else 260
    P, N = region(lambda c: ((np.abs(c[:, 0]) > 5.2) & (c[:, 1] > ey + 1.5) & (c[:, 2] < -1.8) & (c[:, 1] < ey + 6) | (c[:, 2] < -3) & (c[:, 1] > ey - 5) & (c[:, 1] < ey + 6)).astype(float) + 1e-9, n); sx = np.sign(P[:, 0]); fr = smoothstep(-2, 3, P[:, 2])
    tg = lambda p, t: unit(np.stack([sx * (.22 - .26 * t), -1 + 0 * sx, np.where(P[:, 2] > 0, -.20 + .25 * t, -.05)], 1))
    C = grow(H, P, N, unit(N * .7 + np.stack([sx * .3, -.7 + 0 * sx, -.15 * fr], 1)), tg, rng.uniform(*long, len(P)), 11, .30, off=lambda t: .45 + (1.5 if style == 0 else .8) * min(1, t * 2.4), jitter=.04)
    out.append(wave(C, rng.uniform(.20, .55, len(P)) * (1 if style != 1 else .6), rng.uniform(5.5, 8, len(P)), P[:, 1] * .6 + rng.normal(0, 1, len(P))))
    V, T, N, U, I = [], [], [], [], []; k = 0
    for C in out:
        for c in C:
            t = unit(np.gradient(c, axis=0)); o = unit(c - np.array([0, ey - 1, -1])); s = unit(np.cross(t, o)); r = rng.random(); w = rng.uniform(.42, .80) * np.sin(np.pi * np.linspace(.18, .985, len(c))) ** .6
            for i in range(len(c)):
                for q in (-1, 0, 1): V.append(c[i] + s[i] * q * w[i] + o[i] * (.10 if q == 0 else 0)); T.append(t[i]); N.append(unit(o[i] + s[i] * q * .55)); U.append([q * .5 + .5, i / (len(c) - 1), r])
                if i:
                    b = k + i * 3
                    for q in (0, 1): I += [b + q, b + q + 1, b + q - 3, b + q + 1, b + q - 2, b + q - 3]
            k += 3 * len(c)
    return [np.array(x, np.float32) for x in (V, T, N, U)] + [np.array(I)]


def paint(F, L):
    """One skin for all of them: rosy cheeks, soft lips. Brows, freckles and lips also go into a mask, so each elf gets their own colouring."""
    skin.N = N = 1024; P, _ = skin.rasterize(F); X, Y, Z = P[..., 0], P[..., 1], P[..., 2]; A = np.abs(X); rng = np.random.default_rng(7); e, tip, mo = L['eyeL'], L['tip'], L['mouthL']
    noise = lambda s: (lambda n: n / n.std())(gaussian_filter(rng.standard_normal((N, N)).astype(np.float32), s, mode='wrap')); n1, n3, n12, n30 = noise(1), noise(3), noise(12), noise(30)
    col = np.ones((N, N, 3), np.float32) * [.905, .735, .640]; col += (n30 * .010 + n12 * .009 + n3 * .009 + n1 * .008)[..., None] * [.5, 1, 1]
    def tint(w, c):
        nonlocal col
        w = np.clip(w, 0, 1)[..., None]; col = col * (1 - w) + np.array(c, np.float32) * w
    blob = lambda c, r, sq=(1, 1, 1): np.exp(-(((A - c[0]) / sq[0]) ** 2 + ((Y - c[1]) / sq[1]) ** 2 + ((Z - c[2]) / sq[2]) ** 2) / (r * r))
    mot = np.clip(.95 + .10 * n12 + .06 * n3, .4, 1.4); tint(.50 * blob((4.5, tip[1] + .3, e[2] + 1.6), 2.3, (1.1, .9, 1.3)) * mot, (.880, .480, .420)); tint(.34 * np.exp(-((A / 1.3) ** 2 + ((Y - tip[1]) / 1.0) ** 2 + ((Z - tip[2]) / 2.0) ** 2)) * mot, (.870, .500, .430))
    tint(.32 * blob((e[0], e[1] + .9, e[2] + 1.4), 1.2, (1.7, .6, 1.4)), (.800, .560, .480)); tint(.45 * smoothstep(7.2, 8.6, A) * smoothstep(2, 0, Z), (.880, .520, .450))
    v2t = {v: t for f, m in zip(F['faces'], F['mats']) if m == 'M_Face' for v, t in f}; from PIL import ImageDraw
    im = Image.new('L', (N, N)); ImageDraw.Draw(im).polygon([(F['vt'][v2t[v]][0] * N, N - F['vt'][v2t[v]][1] * N) for v in (5708, 5695, 2081, 0, 4275, 6200, 6213, 6346, 6461, 5518, 5957, 5841)], fill=255); lips = gaussian_filter(np.asarray(im, np.float32) / 255, 3)
    tint(.72 * lips, (.790, .420, .390))
    # brows: hundreds of short strokes along a friendly arch
    brow = np.zeros((N, N), np.float32); arc = lambda a: np.interp(a, [1.0, 2.2, 3.8, 5.2, 6.0], [e[1] + 2.35, e[1] + 2.75, e[1] + 2.95, e[1] + 2.45, e[1] + 1.8]); body = np.exp(-((Y - arc(A)) / np.interp(A, [1, 2.4, 6], [.34, .36, .16])) ** 4) * smoothstep(.85, 1.4, A) * smoothstep(6.1, 5.2, A) * (Z > 4)
    brow = body * (.50 + .5 * smoothstep(-.3, .9, np.sin((A * .8 + (Y - arc(A)) * -1.5) * 26 + n3 * 1.2)))
    freck = np.zeros((N, N), np.float32)
    for _ in range(900):
        r = rng.uniform(.8, 1.9); cx, cy = rng.integers(8, N - 8, 2); k = 5; g = np.exp(-(np.add.outer(np.arange(-k, k + 1) ** 2, np.arange(-k, k + 1) ** 2) / r ** 2)); y0, x0 = max(cy - k, 0), max(cx - k, 0); q = g[: min(cy + k + 1, N) - y0, : min(cx + k + 1, N) - x0]; freck[y0:y0 + q.shape[0], x0:x0 + q.shape[1]] = np.maximum(freck[y0:y0 + q.shape[0], x0:x0 + q.shape[1]], q * rng.uniform(.3, 1))
    freck *= blob((3.2, tip[1] + 1.0, e[2] + 2.4), 2.9, (1.4, .75, 1.4))
    save = lambda a, n, q: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).resize((768, 768), Image.LANCZOS).save(os.path.join(OUT, n), quality=q, method=6)
    save(col, 'elf_skin.webp', 90); save(np.stack([brow, freck, lips], -1), 'elf_mask.webp', 88)


def main():
    D = load_ict(); rest = D['V'].copy(); rest[:, 0] -= (rest[21451:22221, 0].mean() + rest[23021:23791, 0].mean()) / 2; S = D['shapes']; key, src, uv, groups = {}, [], [], {}
    for f, m in zip(D['faces'], D['mats']):
        if m not in KEEP or (m == 'M_BackHead' and min(rest[v][1] for v, _ in f) < -11.5): continue
        idx = [key.setdefault((v, t), len(key)) for v, t in f]; groups.setdefault(m, []).extend([idx[0], idx[k], idx[k + 1]] for k in range(1, len(f) - 1))
    src = np.array([k[0] for k in key]); uv = np.array([D['vt'][k[1]] % 1.0 for k in key], np.float32); G, I = [], []
    for m in KEEP: G.append([m, sum(len(x) for x in I) * 3, len(groups[m]) * 3]); I.append(np.array(groups[m]))
    I = np.concatenate(I); arr, meta = {}, dict(groups=G, folk=[]); arr['index'] = I.astype(np.uint16).ravel(); arr['uv'] = np.round(uv * 65535).astype(np.uint16)
    pose = lambda **w: sum(S[k] * v for n, v in w.items() for k in ([n] if n in S else [n + '_L', n + '_R']))
    happy = pose(mouthSmile=.55, cheekSquint=.22, browInnerUp=.30, browOuterUp=.25, mouthDimple=.2); sing = pose(jawOpen=.62, mouthFunnel=.25) - pose(mouthSmile=.25); blink = pose(eyeBlink=1.0)
    for d in (happy, sing, blink): d[EYES] = 0
    a = np.abs(rest[:, 0]); ear = smoothstep(7.55, 8.5, a) * smoothstep(.6, 3.9, rest[:, 1]) * (rest[:, 1] < 4.3) * (rest[:, 2] > -4.6) * (rest[:, 2] < 1.2) * (np.arange(len(rest)) < 11248)
    for i, o in enumerate(FOLK):
        rng = np.random.default_rng(o['seed']); V = rest + sum(S[f'identity{k:03d}'] * rng.normal(0, o['amt']) * (1 if k > 2 else .4) for k in range(18)); V[:, 0] -= (V[21451:22221, 0].mean() + V[23021:23791, 0].mean()) / 2; L = marks(V)
        W = youth(V + happy, L, o, ear); op, bl = youth(V + happy + sing, L, o, ear) - W, youth(V + happy + blink, L, o, ear) - W; op[EYES] = bl[EYES] = 0; L2 = marks(W); q = dict(eyes=[])
        T = np.concatenate([src[I]]); n = np.zeros_like(W); fn = np.cross(W[T[:, 1]] - W[T[:, 0]], W[T[:, 2]] - W[T[:, 0]])
        for k in range(3): np.add.at(n, T[:, k], fn)
        n = unit(n)
        for a, b in ((21451, 22221), (23021, 23791)):
            P = W[a:b]; back = P[P[:, 2] < np.percentile(P[:, 2], 60)]; x = np.linalg.lstsq(np.c_[2 * back, np.ones(len(back))], (back ** 2).sum(1), rcond=None)[0]; c = x[:3]; d = np.linalg.norm(P - c, axis=1); ax = (P[d > d.max() - .02] - c).mean(0); q['eyes'].append(dict(c=c.tolist(), axis=(ax / np.linalg.norm(ax)).tolist(), r=float(np.sqrt(x[3] + c @ c))))
        arr[f'pos{i}'] = np.round(W[src] * 1500).astype(np.int16); arr[f'nrm{i}'] = np.round(n[src] * 127).astype(np.int8); arr[f'open{i}'] = np.round(op[src] * 6000).clip(-32000, 32000).astype(np.int16); arr[f'blink{i}'] = np.round(bl[src] * 6000).clip(-32000, 32000).astype(np.int16)
        F = dict(V=W, vt=D['vt'], faces=D['faces'], mats=D['mats']); hv, ht, hn, hu, hi = locks(Head(F), L2, i, np.random.default_rng(o['seed'] + 1))
        arr[f'h.pos{i}'] = np.round(hv * 900).clip(-32700, 32700).astype(np.int16); arr[f'h.tan{i}'] = np.round(ht * 127).astype(np.int8); arr[f'h.nrm{i}'] = np.round(hn * 127).astype(np.int8); arr[f'h.uv{i}'] = np.round(hu * 255).astype(np.uint8); arr[f'h.index{i}'] = hi.astype(np.uint16)
        q['marks'] = {k: np.round(v, 3).tolist() for k, v in L2.items()}; q['top'] = float(W[:11248, 1].max()); meta['folk'].append(q)
        if i == 0: paint(F, L2)
    extra, meta['rudolph'] = rudolph.build(); arr.update(extra); out, m = b'', {}
    for k, a in arr.items():
        raw = np.frombuffer(np.ascontiguousarray(a).tobytes(), np.uint8); raw = raw.reshape(-1, a.itemsize).T.tobytes() if a.itemsize > 1 else raw.tobytes(); m[k] = [a.dtype.name, list(a.shape), len(out), len(raw), 'p' if a.itemsize > 1 else '']; out += raw
    z = gzip.compress(out, 9, mtime=0); open(os.path.join(OUT, 'elf.bin'), 'wb').write(z); json.dump(dict(size=len(z), meta=meta, arrays=m), open(os.path.join(OUT, 'elf.json'), 'w'), separators=(',', ':')); print('elves', len(src), 'points,', round(len(z) / 1e3), 'kB', meta['folk'][0]['marks'], [round(q['top'], 1) for q in meta['folk']])


if __name__ == '__main__':
    main()
