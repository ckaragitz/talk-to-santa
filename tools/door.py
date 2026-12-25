"""Santa's front door, for the family code screen.  python3 tools/door.py out_dir [px_per_unit] [samples]
Renders the porch (with a hole where the doors go) and one door leaf; the page mirrors the leaf for the other side."""
import bpy, sys, math, os
import numpy as np
from mathutils import Vector
OUT = sys.argv[1]; PX = int(sys.argv[2]) if len(sys.argv) > 2 else 300; SPP = int(sys.argv[3]) if len(sys.argv) > 3 else 64
rng = np.random.default_rng(25); os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene

def mat(name, color, rough=0.5, metal=0.0, coat=0.0, emit=0.0, sheen=0.0, bump=None, noise=None, sss=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; i = b.inputs
    i['Base Color'].default_value = (*color, 1); i['Roughness'].default_value = rough; i['Metallic'].default_value = metal; i['Coat Weight'].default_value = coat; i['Coat Roughness'].default_value = 0.08; i['Sheen Weight'].default_value = sheen; i['Subsurface Weight'].default_value = sss
    if emit: i['Emission Color'].default_value = (*color, 1); i['Emission Strength'].default_value = emit
    if noise:
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = noise[0]; n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = noise[1]; n.inputs['Detail'].default_value = 8
        r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.35; r.color_ramp.elements[1].position = 0.7; r.color_ramp.elements[0].color = (*noise[2], 1); r.color_ramp.elements[1].color = (*color, 1)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], n.inputs['Vector']); nt.links.new(n.outputs['Fac'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], i['Base Color'])
        bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = bump or 0.2; bu.inputs['Distance'].default_value = 0.02; nt.links.new(n.outputs['Fac'], bu.inputs['Height']); nt.links.new(bu.outputs['Normal'], i['Normal'])
    return m
RED = mat('lacquer', (0.42, 0.006, 0.008), 0.22, coat=1.0); GOLD = mat('gold', (0.95, 0.58, 0.2), 0.2, 1.0); PINE = mat('pine', (0.012, 0.075, 0.022), 0.55); PINE2 = mat('pine2', (0.03, 0.13, 0.035), 0.5)
WOOD = mat('boards', (0.055, 0.026, 0.014), 0.6, noise=((9, 1, 0.7), 3, (0.018, 0.008, 0.005)), bump=0.5); TRIM = mat('trim', (0.8, 0.74, 0.62), 0.4, coat=0.3); SNOW = mat('snow', (0.86, 0.91, 1.0), 0.6, sss=0.25, noise=((1, 1, 1), 26, (0.78, 0.85, 0.98)), bump=0.25)
BERRY = mat('berry', (0.6, 0.004, 0.006), 0.15, coat=1.0); VELVET = mat('velvet', (0.3, 0.002, 0.006), 0.42, sheen=0.12); BULB = mat('bulb', (1.0, 0.62, 0.22), emit=22); FLAME = mat('flame', (1.0, 0.5, 0.14), emit=16); STAR = mat('star', (1.0, 0.55, 0.14), 0.25, 0.6, emit=2.2); IRON = mat('iron', (0.01, 0.01, 0.012), 0.35, 0.9); GREENB = mat('greenb', (0.01, 0.2, 0.07), 0.12, 0.6, coat=1.0)

def link(o, col): col.objects.link(o); return o
def new_col(n): c = bpy.data.collections.new(n); sc.collection.children.link(c); return c
PORCH, LEAF = new_col('porch'), new_col('leaf')
def mesh(name, v, f, m, col, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f]); me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return link(bpy.data.objects.new(name, me), col)
def box(x0, x1, z0, z1, y0, y1, m, col, bevel=0.012):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; o = mesh('box', v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, col)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'NONE'
    return o
def ball(p, r, m, col, s=(1, 1, 1)):
    n, k = 24, 14; v, f = [], []
    for a in range(k + 1):
        for b in range(n): t, u = math.pi * a / k, 2 * math.pi * b / n; v.append((p[0] + r * s[0] * math.sin(t) * math.cos(u), p[1] + r * s[1] * math.sin(t) * math.sin(u), p[2] + r * s[2] * math.cos(t)))
    for a in range(k):
        for b in range(n): f.append((a * n + b, a * n + (b + 1) % n, (a + 1) * n + (b + 1) % n, (a + 1) * n + b))
    return mesh('ball', v, f, m, col, True)
def tube(pts, r, m, col, closed=False):
    c = bpy.data.curves.new('tube', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 5; s = c.splines.new('POLY'); s.points.add(len(pts) - 1)
    for q, p in zip(s.points, pts): q.co = (*p, 1)
    s.use_cyclic_u = closed; c.materials.append(m); return link(bpy.data.objects.new('tube', c), col)
def needles(pts, thick, per_unit, col, length=0.13, closed=False):
    """Fir twigs along a path: thousands of slim needles, fuller towards the viewer."""
    p = np.array(pts, float); q = np.vstack([p, p[:1]]) if closed else p; d = np.linalg.norm(np.diff(q, axis=0), axis=1); s = np.r_[0, d.cumsum()]
    for m, share in ((PINE, 0.6), (PINE2, 0.4)):
        twigs = int(per_unit * s[-1] * share); t = rng.uniform(0, s[-1], twigs); c = np.stack([np.interp(t, s, q[:, k]) for k in range(3)], 1); e = np.stack([np.interp(np.clip(t + 0.01, 0, s[-1]), s, q[:, k]) for k in range(3)], 1) - c; e /= np.linalg.norm(e, axis=1, keepdims=True) + 1e-9
        rad = rng.normal(size=(twigs, 3)); rad[:, 1] -= 0.7; rad -= (rad * e).sum(1, keepdims=True) * e; rad /= np.linalg.norm(rad, axis=1, keepdims=True); dirn = rad + e * rng.uniform(0.2, 0.9, (twigs, 1)); dirn /= np.linalg.norm(dirn, axis=1, keepdims=True); L = thick * rng.uniform(0.7, 1.35, (twigs, 1))
        K = 22; u = np.tile(np.linspace(0.1, 1, K), twigs)[:, None]; b = np.repeat(c, K, 0) + np.repeat(dirn * L, K, 0) * u; n = rng.normal(size=b.shape); n -= (n * np.repeat(dirn, K, 0)).sum(1, keepdims=True) * np.repeat(dirn, K, 0); n /= np.linalg.norm(n, axis=1, keepdims=True); n = n * 0.85 + np.repeat(dirn, K, 0) * 0.55
        l = length * (1.1 - 0.55 * u) * rng.uniform(0.7, 1.1, u.shape); w = np.cross(n, rng.normal(size=n.shape)); w = w / np.linalg.norm(w, axis=1, keepdims=True) * 0.0042
        v = np.stack([b - w, b + w, b + n * l], 1).reshape(-1, 3); mesh('needles', v, np.arange(len(v)).reshape(-1, 3), m, col)
def along(pts, step):
    p = np.array(pts, float); d = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1).cumsum()]; return [np.array([np.interp(t, d, p[:, k]) for k in range(3)]) for t in np.arange(step / 2, d[-1], step)]
def bow(c, s, col):
    x, y, z = c
    for sg in (1, -1):
        pts = [(x + sg * s * 0.62 * math.sin(a) * (1.05 if a < math.pi else 1), y - 0.02 - 0.05 * s * math.sin(a / 2), z + s * 0.32 * math.sin(2 * a) * 0.9) for a in np.linspace(0, math.pi, 28)]
        o = tube(pts, 0.001, VELVET, col); o.data.bevel_depth = 0; o.data.extrude = 0.105 * s; o.data.bevel_depth = 0.012 * s; o.rotation_euler = (0, 0, 0)
        lp = [(x + sg * (s * 0.62 * (1 - math.cos(a)) / 2), y - 0.06 * s - 0.13 * s * math.sin(a), z + s * (0.05 + 0.26 * math.sin(a / 2) ** 2) * math.cos(a)) for a in np.linspace(0, 2 * math.pi, 30)]
        n = len(lp); v = []; [v.extend([(p[0], p[1] + 0.0, p[2] + s * 0.03), (p[0] + 0.02 * s * sg, p[1] + 0.09 * s, p[2] - s * 0.03)]) for p in lp]; mesh('loop', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n - 1)], VELVET, col, True)
        t = [(x + sg * s * (0.05 + 0.24 * k + 0.03 * math.sin(k * 6)), y - 0.05 * s - 0.03 * s * math.sin(k * 7), z - s * 0.72 * k) for k in np.linspace(0, 1, 16)]; v = []; [v.extend([(p[0] - 0.085 * s, p[1], p[2]), (p[0] + 0.085 * s, p[1] - 0.012, p[2] + 0.03 * s * sg)]) for p in t]; mesh('tail', v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(15)], VELVET, col, True)
    ball((x, y - 0.12 * s, z), 0.115 * s, VELVET, col, (1, 0.8, 1))
def bank(x0, x1, z, y0, y1, h, col, seed):
    """A soft drift of snow lying on a ledge."""
    nx, ny = int((x1 - x0) * 40), 14; v, f = [], []; ph = rng.uniform(0, 6, 8)
    for i in range(nx + 1):
        x = x0 + (x1 - x0) * i / nx; e = min(1, (x - x0) / 0.12, (x1 - x) / 0.12); e = math.sqrt(max(0, 1 - (1 - e) ** 2)); k = h * e * (0.8 + 0.22 * math.sin(x * 2.3 + ph[0]) + 0.13 * math.sin(x * 5.7 + ph[1]) + 0.06 * math.sin(x * 13 + ph[2]))
        for j in range(ny + 1): a = math.pi * j / ny; v.append((x, (y0 + y1) / 2 - math.cos(a) * (y1 - y0) / 2 * (0.9 + 0.12 * math.sin(x * 9 + ph[3])), z - 0.03 * e * (j in (0, ny)) + k * math.sin(a) ** 0.6))
    for i in range(nx):
        for j in range(ny): a = i * (ny + 1) + j; f.append((a, a + 1, a + ny + 2, a + ny + 1))
    mesh('snow', v, f, SNOW, col, True)

# ---- one door leaf: x 0..1, z 0.25..3.45 (hinge on the left, brass in the middle of the pair)
Z0, Z1 = 0.25, 3.45
box(0.004, 0.996, Z0, Z1, 0, 0.09, RED, LEAF, 0.01)
for a, b in ((0.46, 1.02), (1.16, 1.74), (1.88, 3.27)):
    for g, y, m, w in ((0.0, -0.02, GOLD, 0.012), (0.035, -0.012, RED, 0)):
        if w: tube([(0.13 + g, y, a + g), (0.87 - g, y, a + g), (0.87 - g, y, b - g), (0.13 + g, y, b - g)], w, m, LEAF, True)
    box(0.19, 0.81, a + 0.06, b - 0.06, -0.045, 0.02, RED, LEAF, 0.035); tube([(0.225, -0.048, a + 0.095), (0.775, -0.048, a + 0.095), (0.775, -0.048, b - 0.095), (0.225, -0.048, b - 0.095)], 0.005, GOLD, LEAF, True)
box(0.04, 0.96, Z0 + 0.03, Z0 + 0.15, -0.012, 0.02, GOLD, LEAF, 0.006); box(0.905, 0.955, 1.02, 1.92, -0.02, 0.02, GOLD, LEAF, 0.012); tube([(0.93, -0.02, 1.16), (0.93, -0.11, 1.2), (0.93, -0.12, 1.47), (0.93, -0.11, 1.74), (0.93, -0.02, 1.78)], 0.02, GOLD, LEAF)
W = (0.5, -0.09, 2.6); ring = [(W[0] + 0.265 * math.cos(a), W[1], W[2] + 0.265 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 60)[:-1]]
needles(ring, 0.125, 520, LEAF, 0.075, True)
for a in np.linspace(0, 2 * math.pi, 14)[:-1]:
    p = (W[0] + 0.265 * math.cos(a), -0.2, W[2] + 0.265 * math.sin(a)); k = int(round(a * 13 / (2 * math.pi)))
    if k % 13 in (9, 10): continue
    if k % 3 == 0: ball(p, 0.043, GOLD, LEAF)
    elif k % 3 == 1: [ball((p[0] + dx, p[1] - 0.01, p[2] + dz), 0.021, BERRY, LEAF) for dx, dz in ((0, 0.022), (0.022, -0.014), (-0.022, -0.014))]
    else: ball((p[0], p[1] - 0.02, p[2]), 0.016, BULB, LEAF)
bow((W[0], -0.2, W[2] - 0.29), 0.3, LEAF)

# ---- porch
for i, x in enumerate(np.arange(-5.2, 5.2, 0.4)):
    if x + 0.4 <= -1.0 + 1e-6 or x >= 1.0 - 1e-6: box(x + 0.006, x + 0.394, -1, 9, 0.12 + 0.006 * (i % 3), 0.3, WOOD, PORCH, 0.02)
    else: box(x + 0.006, x + 0.394, Z1, 9, 0.12 + 0.006 * (i % 3), 0.3, WOOD, PORCH, 0.02)
for sg in (1, -1): box(min(sg * 1.0, sg * 1.2), max(sg * 1.0, sg * 1.2), 0.1, Z1 + 0.02, -0.06, 0.3, TRIM, PORCH, 0.02); box(min(sg * 1.07, sg * 1.13), max(sg * 1.07, sg * 1.13), 0.3, Z1 - 0.1, -0.075, 0, TRIM, PORCH, 0.02)
box(-1.3, 1.3, Z1, Z1 + 0.2, -0.1, 0.3, TRIM, PORCH, 0.02); box(-1.42, 1.42, Z1 + 0.2, Z1 + 0.3, -0.24, 0.3, TRIM, PORCH, 0.03); bank(-1.44, 1.44, Z1 + 0.3, -0.3, 0.2, 0.15, PORCH, 1)
box(-1.5, 1.5, 0.05, 0.25, -0.5, 0.3, IRON, PORCH, 0.03); box(-1.8, 1.8, -0.2, 0.05, -0.9, 0.3, IRON, PORCH, 0.03)
for sg in (1, -1): bank(min(sg * 0.95, sg * 1.55), max(sg * 0.95, sg * 1.55), 0.25, -0.5, 0.05, 0.12, PORCH, 2)
bank(-5.5, 5.5, -0.35, -2.4, 0.2, 0.42, PORCH, 4)
side = lambda sg: [(sg * (1.17 + 0.03 * math.sin(z * 7)), -0.16, z) for z in np.linspace(0.42, Z1 + 0.05, 30)]
top = [(x, -0.24, Z1 + 0.12 - 0.17 * abs(math.sin((x + 1.22) / 2.44 * math.pi * 2))) for x in np.linspace(-1.22, 1.22, 60)]
for pth in (side(1), side(-1), top):
    needles(pth, 0.15, 420, PORCH, 0.085)
    for i, p in enumerate(along(pth, 0.105)):
        j = p + np.array([rng.uniform(-0.08, 0.08), -0.13, rng.uniform(-0.05, 0.05)])
        if i % 5 == 2: ball(j, 0.05, GOLD if i % 2 else BERRY, PORCH)
        elif i % 5 == 4: [ball((j[0] + dx, j[1], j[2] + dz), 0.023, BERRY, PORCH) for dx, dz in ((0, 0.024), (0.024, -0.015), (-0.024, -0.015))]
        else: ball(j, 0.0175, BULB, PORCH)
bow((0, -0.42, Z1 + 0.14), 0.52, PORCH)
for sg in (1, -1): bow((sg * 1.2, -0.36, Z1 + 0.06), 0.34, PORCH)
for sg in (1, -1): # lanterns
    x = sg * 1.92; box(x - 0.03, x + 0.03, 2.72, 2.78, -0.3, 0.12, IRON, PORCH, 0.01); box(x - 0.15, x + 0.15, 2.1, 2.14, -0.42, -0.12, IRON, PORCH, 0.01); box(x - 0.17, x + 0.17, 2.56, 2.61, -0.44, -0.1, IRON, PORCH, 0.02); box(x - 0.09, x + 0.09, 2.61, 2.68, -0.36, -0.18, IRON, PORCH, 0.02); bank(x - 0.18, x + 0.18, 2.61, -0.44, -0.1, 0.07, PORCH, 5)
    for dx in (-0.14, 0.14):
        for dy in (-0.41, -0.13): box(x + dx - 0.011, x + dx + 0.011, 2.14, 2.56, dy - 0.011, dy + 0.011, IRON, PORCH, 0)
    tube([(x, -0.27, 2.14), (x, -0.27, 2.32)], 0.045, TRIM, PORCH); ball((x, -0.27, 2.39), 0.034, FLAME, PORCH, (1, 1, 1.9))
    l = bpy.data.lights.new('lantern', 'POINT'); l.energy = 34; l.color = (1, 0.55, 0.22); l.shadow_soft_size = 0.06; o = link(bpy.data.objects.new('lantern', l), sc.collection); o.location = (x, -0.5, 2.4)
for sg in (1, -1): # little fir trees with lights
    for x, h, y in ((sg * 2.55, 2.0, -0.7), (sg * 3.55, 2.9, -0.35)):
        for k in range(13):
            t = k / 13; r = h * 0.27 * (1 - t) + 0.03; z = 0.02 + h * (0.12 + 0.86 * t); c = [(x + r * math.cos(a), y + r * math.sin(a) * 0.8, z - r * 0.25) for a in np.linspace(0, 2 * math.pi, 34)[:-1]]; needles(c, 0.13 * (1.2 - 0.6 * t), 150, PORCH, 0.075, True)
            for _ in range(max(2, int(8 * (1 - t)))): a = rng.uniform(math.pi, 2 * math.pi); ball((x + (r + 0.08) * math.cos(a), y + (r + 0.08) * math.sin(a), z - r * 0.25 + rng.uniform(-0.05, 0.05)), 0.0175, BULB, PORCH)
            if k % 2 and k < 11: a = rng.uniform(math.pi * 1.15, math.pi * 1.85); ball((x + (r + 0.09) * math.cos(a), y + (r + 0.09) * math.sin(a), z - r * 0.3), 0.055, (GOLD, BERRY, GOLD)[k % 3], PORCH)
        zt = 0.16 + h * 0.93; pts = [(x + (0.13 if q % 2 == 0 else 0.055) * math.sin(math.pi * q / 5), y - 0.12, zt + (0.13 if q % 2 == 0 else 0.055) * math.cos(math.pi * q / 5)) for q in range(10)]; mesh('star', pts + [(x, y - 0.17, zt), (x, y - 0.07, zt)], [f for q in range(10) for f in ((q, (q + 1) % 10, 10), ((q + 1) % 10, q, 11))], STAR, PORCH)

# ---- light: blue night, warm glow from the lamps and a soft key so the lacquer shines
def area(loc, tgt, size, e, c): l = bpy.data.lights.new('a', 'AREA'); l.size = size; l.energy = e; l.color = c; o = link(bpy.data.objects.new('a', l), sc.collection); o.location = loc; o.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area((-3.5, -6, 6.5), (0, 0, 2), 2.5, 330, (1, 0.8, 0.6)); area((4.5, -5, 5), (0, 0, 1.6), 3, 130, (0.5, 0.66, 1)); area((-0.4, -2.2, 5.4), (0, 0, 2.4), 0.5, 60, (1, 0.9, 0.75))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.055, 0.14, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; co = link(bpy.data.objects.new('c', cam), sc.collection); co.rotation_euler = (math.pi / 2, 0, 0); sc.camera = co
sc.render.engine = 'CYCLES'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5; sc.render.film_transparent = True; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = 0.35; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
def shoot(name, x0, x1, z0, z1, px, hide):
    for c in (PORCH, LEAF): c.hide_render = c in hide
    sc.render.resolution_x, sc.render.resolution_y = round((x1 - x0) * px), round((z1 - z0) * px); cam.ortho_scale = max(x1 - x0, z1 - z0); co.location = ((x0 + x1) / 2, -12, (z0 + z1) / 2); sc.render.filepath = os.path.join(OUT, name); bpy.ops.render.render(write_still=True)
if 'leaf' in sys.argv or len(sys.argv) < 5: shoot('leaf.png', 0, 1, Z0, Z1, int(PX * 1.6), [PORCH])
if 'porch' in sys.argv or len(sys.argv) < 5: shoot('porch.png', -4.5, 4.5, -0.33, 6.8, PX, [LEAF])
