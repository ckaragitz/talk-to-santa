"""The keepsake card that is offered when a call ends: painted boards with a fir garland (back) and the snow, trees and garland that lie in front of the photos (front).
  python3 tools/card.py out_dir [px_per_unit] [samples] [back|front]     then   python3 tools/card.py web out_dir public/assets/card
Uses the workshop of door.py: the same needles, bows, baubles and light."""
import sys, os
if sys.argv[1] == 'web':
    from PIL import Image
    os.makedirs(sys.argv[3], exist_ok=True)
    import numpy as np
    for n in ('back', 'front'):   # richer than the renderer leaves it: deeper shadows, warmer gold, and snow all the way down
        i = np.asarray(Image.open(f'{sys.argv[2]}/{n}.png').convert('RGBA').resize((1080, 1350), Image.LANCZOS)).astype(float) / 255; c = i[..., :3]; l = c @ np.array([.3, .59, .11]); c = np.clip(l[..., None] + (c - l[..., None]) * 1.5, 0, 1); k = (np.clip((l - .72) / .15, 0, 1) * (np.ptp(i[..., :3], 2) < .14))[..., None]; c = c ** 1.32 * (1 - k) + np.clip(c * 1.08, 0, 1) * k
        if n == 'front': c[1316:] = c[1300:1316].mean(0) * .5 + c[1315] * .5; i[1316:, :, 3] = 1
        i = Image.fromarray((np.dstack([c, i[..., 3]]) * 255).clip(0, 255).astype(np.uint8), 'RGBA'); (i.convert('RGB') if n == 'back' else i).save(f'{sys.argv[3]}/{n}.webp', quality=82, method=6)
    sys.exit()
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'door.py')).read(); exec(src.split('# ---- one door leaf')[0])
VELVET = mat('gold satin', (0.50, 0.20, 0.018), 0.42, 0.55, sheen=0.1)   # his suit is red already: the bow is gold
BACK, GARLAND, FRONT = new_col('back'), new_col('garland'), new_col('front'); W, H = 2.16, 5.4
BOARDS = mat('red boards', (0.17, 0.0035, 0.007), 0.5, noise=((9, 1, 0.7), 3, (0.075, 0.0015, 0.004)), bump=0.35)
for i, x in enumerate(np.arange(-2.4, 2.4, 0.48)): box(x + 0.006, x + 0.474, -0.5, 6, 0.12 + 0.006 * (i % 3), 0.3, BOARDS, BACK, 0.02)
# two swags from the corners up to a big bow in the middle
swag = lambda sg: [(sg * (0.05 + 2.25 * t), -0.12 - 0.05 * math.sin(t * math.pi), H - 0.26 - 0.34 * math.sin(t * math.pi) ** 1.2 - 0.06 * t) for t in np.linspace(0, 1, 40)]
for sg in (1, -1):
    needles(swag(sg), 0.17, 520, GARLAND, 0.09)
    for i, p in enumerate(along(swag(sg), 0.115)):
        j = p + np.array([rng.uniform(-0.05, 0.05), -0.15, rng.uniform(-0.09, 0.09)])
        if i % 5 == 2: ball(j, 0.062, GOLD if i % 2 else BERRY, GARLAND)
        elif i % 5 == 4: [ball((j[0] + dx, j[1], j[2] + dz), 0.026, BERRY, GARLAND) for dx, dz in ((0, 0.027), (0.027, -0.017), (-0.027, -0.017))]
        else: ball(j, 0.019, BULB, GARLAND)
bow((0, -0.36, H - 0.30), 0.62, GARLAND)
# snow along the bottom, and little trees at both corners
bank(-2.6, 2.6, 0.10, -1.5, -0.4, 0.50, FRONT, 4); box(-2.6, 2.6, -0.6, 0.14, -1.3, -0.5, SNOW, FRONT, 0)
for x, h, y in ((-1.98, 1.25, -0.55), (-1.52, 0.8, -0.95), (1.98, 1.1, -0.55), (1.56, 0.72, -0.95)):
    for k in range(11):
        t = k / 11; r = h * 0.27 * (1 - t) + 0.02; z = 0.26 + h * (0.12 + 0.86 * t); needles([(x + r * math.cos(a), y + r * math.sin(a) * 0.8, z - r * 0.25) for a in np.linspace(0, 2 * math.pi, 34)[:-1]], 0.085 * (1.2 - 0.6 * t), 210, FRONT, 0.055, True)
        for _ in range(max(1, int(6 * (1 - t)))): a = rng.uniform(math.pi, 2 * math.pi); ball((x + (r + 0.06) * math.cos(a), y + (r + 0.06) * math.sin(a), z - r * 0.25 + rng.uniform(-0.03, 0.03)), 0.014, BULB, FRONT)
        if k % 2 and k < 9: a = rng.uniform(math.pi * 1.15, math.pi * 1.85); ball((x + (r + 0.07) * math.cos(a), y + (r + 0.07) * math.sin(a), z - r * 0.3), 0.036, (GOLD, BERRY, GOLD)[k % 3], FRONT)
    zt = 0.33 + h * 0.93; pts = [(x + (0.085 if q % 2 == 0 else 0.036) * math.sin(math.pi * q / 5), y - 0.08, zt + (0.085 if q % 2 == 0 else 0.036) * math.cos(math.pi * q / 5)) for q in range(10)]; mesh('star', pts + [(x, y - 0.11, zt), (x, y - 0.05, zt)], [f for q in range(10) for f in ((q, (q + 1) % 10, 10), ((q + 1) % 10, q, 11))], STAR, FRONT)
tail = src.split('# ---- light:')[1].split('\n', 1)[1].split("def shoot")[0]; exec(tail)
sc.view_settings.exposure = 0.0; area((0, -4.5, 6.6), (0, 0, 3.4), 1.8, 40, (1, 0.82, 0.6)); area((0, -6, 2.2), (0, 0, 0), 3, 210, (0.95, 0.97, 1))
what = sys.argv[4:] or ['back', 'front']
for n, hide in (('back', [FRONT]), ('front', [BACK])):
    if n not in what: continue
    for c in (BACK, GARLAND, FRONT): c.hide_render = c in hide
    sc.render.resolution_x, sc.render.resolution_y = round(2 * W * PX), round(H * PX); cam.ortho_scale = H; co.location = (0, -12, H / 2); sc.render.filepath = os.path.join(OUT, n + '.png'); bpy.ops.render.render(write_still=True)
