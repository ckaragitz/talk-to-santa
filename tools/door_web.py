"""Full-size renders to web pictures: porch, one leaf, and two layers of glowing bulbs that twinkle in turn."""
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
p = Image.open(src + '/porch.png').convert('RGBA'); a = np.asarray(p).astype(float)
Image.open(src + '/leaf.png').convert('RGBA').resize((384, 1229), Image.LANCZOS).save(out + '/leaf.webp', quality=86, method=6)
p.save(out + '/porch.webp', quality=82, method=6)
r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]; hot = (r > 236) & (g > 205) & (b > 90) & (al > 200); lab, n = nd.label(hot); size = nd.sum(hot, lab, range(1, n + 1)); H = a.shape[0]
cy = nd.center_of_mass(hot, lab, range(1, n + 1)); unit = a.shape[1] / 9
rng = np.random.default_rng(3); side = np.zeros(n + 1, int)
for k in range(n):
    z = (H - cy[k][0]) / unit - 0.33
    if size[k] < 6 or size[k] > unit * unit * 0.02 or z < 0.2: continue  # snow and specks are not bulbs
    side[k + 1] = 1 + rng.integers(2)
for k, name in ((1, 'a'), (2, 'b')):
    m = (side[lab] == k).astype(np.uint8) * 255; im = Image.fromarray(m)
    s = unit / 260; halo = np.asarray(im.filter(ImageFilter.GaussianBlur(15 * s))).astype(float) * 2.6 + np.asarray(im.filter(ImageFilter.GaussianBlur(5 * s))).astype(float) * 0.9
    al2 = np.clip(halo, 0, 235).astype(np.uint8); o = np.zeros((*al2.shape, 4), np.uint8); o[..., 0] = 255; o[..., 1] = 196; o[..., 2] = 104; o[..., 3] = al2
    im = Image.fromarray(o); im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f'{out}/glow-{name}.webp', quality=70, method=6)
print(p.size, n, (side == 1).sum(), (side == 2).sum())
