"""What the shieldmaiden wears and carries, built from scratch: tiara and wings, fur, skirt, gloves, cape, bow, quiver,
arrow and shield. The picture they share is paintGear of maiden-paint.mjs."""
import random

from blender_maiden_body import ARM, JOINTS, LEG
from blender_maiden_head import SKULL, SKULL_R, lock, on_skull, to_her
from blender_maiden_kit import *

# ---- the picture of the gear, 2048 by 1024 ----------------------------------------------------------------

RAMPS = ('gold', 'iron', 'wood', 'leather', 'white', 'blue', 'string', 'lining')
METAL, GEM, PLAIN, FURRY = (1, 0, 0, 1), (0.5, 0, 0, 1), (0, 0, 0, 1), (0, 0.5, 0, 1)


def swatch(name, t=0.5):
    """A place on a ramp, t 0 dark, 1 light."""
    return ((640 + 48 * RAMPS.index(name) + 24) / 2048, 0.375 + 0.625 * (0.04 + 0.92 * t))


def feather_uv(u, v):
    return ((6 + 244 * u) / 2048, (6 + 372 * v) / 1024)


def quiver_uv(u, v):
    return ((258 + 508 * u) / 2048, (2 + 380 * v) / 1024)


def gem_uv(u, v):
    return ((770 + 252 * u) / 2048, (2 + 380 * v) / 1024)


def shield_uv(u, v):
    return ((1 + 638 * u) / 2048, 0.376 + 0.623 * v)


def skirt_uv(u, v):
    return ((1025 + 1022 * u) / 2048, 0.001 + 0.998 * v)


def loft(rings, uvs, color, closed=True, caps=None):
    """A skin over rings of the same number of places. `uvs` has a pair per place; `caps` a uv for the lids."""
    rings, uvs = np.asarray(rings, float), np.asarray(uvs, float)
    n, k = rings.shape[:2]
    faces, uv = [], []
    for i in range(n - 1):
        for j in range(k if closed else k - 1):
            m = (j + 1) % k
            f = (i * k + j, i * k + m, (i + 1) * k + m, (i + 1) * k + j)
            faces.append(f)
            uv.append([tuple(uvs[a // k, a % k]) for a in f])
    if caps:
        faces += [tuple(range(k - 1, -1, -1)), tuple((n - 1) * k + j for j in range(k))]
        uv += [[caps] * k] * 2
    s = Shape(rings.reshape(-1, 3), faces, uv).paint(color)
    # volume tells which way round it is wound
    c = s.co - s.co.mean(0)
    if closed:
        vol = sum(np.dot(c[f[0]], np.cross(c[f[i]], c[f[i + 1]])) for f in faces for i in range(1, len(f) - 1))
        if vol < 0:
            s.faces = [tuple(reversed(f)) for f in s.faces]
            s.uv = [list(reversed(u)) for u in s.uv]
    return s


def flat(shape):
    """Every face on its own places, so that its edges stay sharp."""
    ids = [i for f in shape.faces for i in f]
    out = Shape(shape.co[ids], None, shape.uv)
    at = 0
    out.faces = []
    for f in shape.faces:
        out.faces.append(tuple(range(at, at + len(f))))
        at += len(f)
    out.color = shape.color[ids]
    out.weights = [dict(shape.weights[i]) for i in ids]
    return out


def lathe(profile, color, uvs, sides=16):
    """`profile` lists (radius, height) from below, turned around Z."""
    a = np.arange(sides) / sides * 2 * math.pi
    rings = [np.stack([r * np.cos(a), r * np.sin(a), np.full(sides, h)], 1) for r, h in profile]
    return loft(rings, [[u] * sides for u in uvs], color, caps=uvs[-1])


def facing(at, normal, up=(0, 0, 1), scale=1.0):
    """A matrix that puts Z along `normal` and Y along `up` at the place `at`."""
    z = unit(normal)
    y = unit(np.asarray(up, float) - z * (z @ np.asarray(up, float)))
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = np.cross(y, z) * scale, y * scale, z * scale, at
    return m


def gem(w, h, depth, sides=8, rim=0.22):
    """A cut stone in its golden setting, lying in XY, its table up."""
    a = (np.arange(sides) + 0.5 * (sides > 4)) / sides * 2 * math.pi
    ring = lambda s, z: np.stack([np.cos(a) * w * s, np.sin(a) * h * s, np.full(sides, z)], 1)
    uv = lambda s: [gem_uv(0.5 + 0.5 * s * math.cos(t), 0.5 + 0.5 * s * math.sin(t)) for t in a]
    stone = flat(loft([ring(1, 0), ring(0.92, depth * 0.45), ring(0.5, depth)], [uv(0.98), uv(0.9), uv(0.45)], GEM, caps=gem_uv(0.42, 0.62)))
    o = 1 + rim
    frame = loft([ring(0.97, -depth * 0.3), ring(o * 1.1, -depth * 0.3), ring(o * 1.06, depth * 0.35), ring(1 + rim * 0.35, depth * 0.62), ring(0.94, depth * 0.2)],
                 [[swatch('gold', t)] * sides for t in (0.1, 0.2, 0.6, 0.95, 0.2)], METAL)
    return stone.add(frame)


# ---- on her head ------------------------------------------------------------------------------------------


def tiara():
    out = Shape()
    lons = np.linspace(-104, 104, 79)
    def edge(lon):
        a = abs(lon)
        low = 0.150 - 0.052 * math.exp(-(a / 9) ** 2) - 0.00042 * a + 0.030 * math.exp(-((a - 30) / 14) ** 2)
        high = 0.222 + 0.085 * math.exp(-(a / 8) ** 2) + 0.042 * math.exp(-((a - 27) / 7) ** 2) + 0.03 * math.exp(-((a - 52) / 8) ** 2) - 0.00036 * a
        return low, high
    rings, uvs = [], []
    for lon in lons:
        low, high = edge(lon)
        a = math.radians(lon)
        out_dir = np.array([math.sin(a), -math.cos(a), 0])
        mid = (low + high) / 2
        def at(z, o):
            # a band about the head, leaning with it
            k = 1 - 0.10 * smooth(0.12, 0.34, z)
            return np.array([0, 0.055, 0]) + out_dir * (np.array([0.302, 0.366, 0]) * k + o) + [0, 0, z]
        h = high - low
        rings.append([at(low, -0.012), at(low, 0.006), at(low + 0.18 * h, 0.017), at(low + 0.30 * h, 0.010), at(mid, 0.020), at(high - 0.30 * h, 0.010), at(high - 0.18 * h, 0.017), at(high, 0.006), at(high, -0.012)])
        uvs.append([swatch('gold', t) for t in (0, 0.25, 0.95, 0.2, 0.62, 0.2, 0.95, 0.75, 0.3)])
    out.add(loft(rings, uvs, METAL, caps=swatch('gold')))
    out.add(gem(0.030, 0.056, 0.030, sides=4).moved(facing((0, -0.332, 0.200), (0, -1, 0.12))))
    for side in (-1, 1):
        for lon, z, s in ((27, 0.205, 0.55), (52, 0.196, 0.42)):
            a = math.radians(side * lon)
            d = np.array([math.sin(a), -math.cos(a), 0.08])
            p = np.array([0, 0.055, 0]) + np.array([math.sin(a) * 0.322, -math.cos(a) * 0.386, z])
            out.add(gem(0.030 * s, 0.036 * s, 0.022 * s).moved(facing(p, d)))
    for side in (-1, 1):
        out.add(wing().moved(np.diag([side, 1, 1, 1])))
    out.co = to_her(out.co)
    return out.bind('head')


BLADE = np.array([(-1, 0.0), (-0.45, 0.5), (0, 0.85), (0.45, 0.5), (1, 0.0), (0, -0.6)])
BLADE_U = (0.0, 0.27, 0.5, 0.73, 1.0, 0.5)


def feather(points, width, thick, up, rings=9):
    line = spline(points, rings)
    t = np.linspace(0, 1, rings)
    size = np.maximum(0.03, (0.45 + 0.55 * smooth(0, 0.35, t)) * (1 - smooth(0.55, 1.0, t) ** 1.6) ** 0.75)
    s = tube(line, np.stack([size * width, np.maximum(size, 0.3) * thick], 1), up=up, section=BLADE, cap=False)
    s.uv = [[feather_uv(0.5 + (BLADE_U[i % 6] - 0.5) * 0.96, 0.02 + 0.96 * t[i // 6]) for i in f] for f in s.faces]
    s.co[-6:] = line[-1]
    return s.paint((0, 0, 0, 0.55))


def wing():
    """The wing over her left ear, in the space of the raw head."""
    out = Shape()
    root = np.array([0.338, 0.02, 0.13])
    # (feathers, first and last angle, first and last length, breadth, how far out, how far along they start)
    for n, a0, a1, l0, l1, width, x, start in ((8, 74, 2, 0.60, 0.26, 0.042, 0.0, 0.05), (7, 80, 4, 0.36, 0.17, 0.036, 0.020, 0.045), (6, 84, 12, 0.20, 0.11, 0.030, 0.036, 0.03)):
        for i in range(n):
            s = i / (n - 1)
            a = math.radians(a0 + (a1 - a0) * s**0.9)
            length = l0 + (l1 - l0) * s**0.8
            d = np.array([0.46 - 0.22 * s, math.cos(a), math.sin(a)])
            d /= np.linalg.norm(d)
            bend = np.array([0.04, 0.30, -0.12]) * length
            b = root + [x - 0.004 * i, 0.012 + 0.05 * s, 0.05 - 0.10 * s] + d * start
            pts = [b, b + d * length * 0.4, b + d * length * 0.75 + bend * 0.25, b + d * length + bend * 0.8]
            out.add(feather(pts, width * (1 - 0.18 * s), 0.0075, (1, 0.05, -0.35)))
    # the golden edge ahead of the feathers, and the boss they spring from
    edge = [root + p for p in ((0.012, -0.062, -0.09), (0.030, -0.052, 0.02), (0.082, -0.018, 0.15), (0.160, 0.045, 0.30))]
    s = lock(edge, 0.034, 0.026, (1, -0.35, 0), 0, rings=12, root=0.45, tip=0.75)
    s.uv = [[swatch('gold', (0.15, 0.5, 1.0, 0.5, 0.15, 0.1)[i % 6]) for i in f] for f in s.faces]
    out.add(s.paint(METAL))
    for k, (a, l) in enumerate(((-150, 0.15), (-118, 0.12), (-82, 0.10))):
        r = math.radians(a)
        d = np.array([-0.05, math.cos(r) * -1, math.sin(r)])
        q = root + [0.026, 0.0, -0.02]
        s = lock([q, q + d * l * 0.5 + [0.012, 0, 0], q + d * l], 0.026, 0.018, (1, 0, 0), 0, rings=8, root=0.6, tip=0.9)
        s.uv = [[swatch('gold', (0.1, 0.5, 1.0, 0.5, 0.1, 0.1)[i % 6]) for i in f] for f in s.faces]
        out.add(s.paint(METAL))
    boss = lathe([(0.052, -0.02), (0.060, 0.0), (0.056, 0.016), (0.044, 0.012), (0.040, 0.020)], METAL, [swatch('gold', t) for t in (0.1, 0.4, 0.95, 0.2, 0.6)], 18)
    boss.add(gem(0.030, 0.030, 0.022).moved(np.array(Matrix.Translation((0, 0, 0.016)))))
    out.add(boss.moved(facing(root + [0.040, -0.005, -0.012], (1, -0.18, 0.0))))
    return out


def collar(tree, rng):
    """White fur on her shoulders and round the nape, open at the throat; the yoke of the tunic under it, and the dark
    band about her neck."""
    out = Shape()
    neck = np.array([0, 0.058, 0])
    for row, (n, z0, r0) in enumerate(((25, 0.553, 1.32), (24, 0.570, 1.10), (22, 0.584, 0.88))):
        for side in (-1, 1):
            for i in range(n):
                # from beside the throat, 0 is ahead, to the nape
                a = math.radians(66 + 6 * row + (115 - 6 * row) * (i + rng.uniform(-0.25, 0.25)) / (n - 1))
                back = float(smooth(math.radians(95), math.radians(155), a))
                d = np.array([side * math.sin(a), -math.cos(a), 0])
                p = neck + d * r0 * np.array([0.096, 0.086, 0]) + [0, 0, z0 - 0.024 * float(smooth(math.radians(95), math.radians(62), a)) - 0.012 * back]
                l = (0.072 + 0.030 * back) * rng.uniform(0.8, 1.2)
                sway = np.array([0, 0.020 * (1 - back), 0]) + np.array([rng.uniform(-0.012, 0.012), 0, 0]) * back
                pts = np.array([p - d * 0.024 - [0, 0, 0.012], p + d * l * 0.35 + [0, 0, 0.012], p + d * l * 0.72 + sway * 0.6 + [0, 0, 0.004 - 0.012 * back], p + d * l + sway + [0, 0, -0.022 - 0.030 * back]])
                # over the plates, not through them
                e = unit(d * (0.35 + 0.65 * back) + np.array([0, 0, 1 - 0.55 * back]))
                for k in (1, 2, 3):
                    hit, _, _, _ = tree.ray_cast(Vector(pts[k] + e * 0.3), Vector(-e), 0.36)
                    if hit is not None:
                        pts[k] = pts[k] + e * max(0.0, (np.array(hit) - pts[k]) @ e + 0.008 + 0.004 * row)
                s = lock(pts, 0.0165 * rng.uniform(0.85, 1.15), 0.010, unit(d * 0.5 + np.array([0, 0, 0.85])), 0, rings=8, root=0.3, tip=0.8)
                s.uv = [[swatch('white', np.clip(1.0 - 0.75 * (j // 6) / 7 * (0.6 if j % 6 == 2 else 1), 0.05, 1)) for j in f] for f in s.faces]
                s.color = np.tile(np.array([0, 0.5, 0, 0.7]), (len(s.co), 1))
                out.add(s)
    t = np.arange(28) / 28 * 2 * math.pi
    yoke = [np.stack([np.sin(t) * rx, cy - np.cos(t) * ry, np.full(28, z) + dz * np.cos(t)], 1) for rx, ry, cy, z, dz in ((0.069, 0.069, 0.052, 0.548, -0.012), (0.082, 0.076, 0.050, 0.536, -0.014), (0.150, 0.088, 0.050, 0.508, -0.024), (0.118, 0.088, 0.042, 0.450, -0.02), (0.100, 0.076, 0.042, 0.420, 0))]
    s = loft(yoke, [[skirt_uv(0.25, 0.7)] * 28] * 5, PLAIN)
    out.add(s)
    band = [(0.070, 0.0), (0.0745, 0.004), (0.0735, 0.012), (0.071, 0.016), (0.069, 0.050), (0.0725, 0.054), (0.0735, 0.062), (0.069, 0.066)]
    s = lathe(band, PLAIN, [swatch(n, t) for n, t in (('gold', 0.2), ('gold', 0.9), ('gold', 0.6), ('leather', 0.2), ('leather', 0.5), ('gold', 0.6), ('gold', 0.95), ('gold', 0.3))], 24)
    s.faces, s.uv = s.faces[:-2], s.uv[:-2]
    m = np.tile(np.isin(np.arange(len(s.co)) // 24, (0, 1, 2, 5, 6, 7))[:, None], 4)
    s.color = np.where(m, METAL, PLAIN).astype(float)
    tilt = np.eye(4)
    tilt[:3, :3] = turned((1, 0, 0), 10)
    tilt[:3, 3] = (0, 0.050, 0.530)
    out.add(s.moved(tilt))
    return out.bind('chest')


def brooches(tree):
    """The stones at the upper edge of the breastplate."""
    # a golden rope along the edge, from shoulder to shoulder
    line = []
    for x in np.linspace(-0.118, 0.118, 25):
        z = 0.474 + 0.044 * (abs(x) / 0.118) ** 1.7
        hit, normal, _, _ = tree.ray_cast(Vector((x, -0.6, z - 0.012)), Vector((0, 1, 0)))
        line.append((x, (hit.y if hit is not None and hit.y < 0.03 else 0.03) - 0.004, z))
    line = np.array(line)
    for _ in range(4):
        line[1:-1, 1] = (line[:-2, 1] + 2 * line[1:-1, 1] + line[2:, 1]) / 4
    out = tube(line, 0.0098 * np.ones(25), up=(0, 0, 1), sides=10)
    out.uv = [[swatch('gold', (0.95, 0.8, 0.5, 0.3, 0.15, 0.1, 0.15, 0.3, 0.5, 0.8)[i % 10]) for i in f] for f in out.faces]
    out.paint(METAL)
    for x, z, w, h in ((0, 0.466, 0.024, 0.030), (0.103, 0.478, 0.020, 0.020), (-0.103, 0.478, 0.020, 0.020)):
        hit, normal, _, _ = tree.ray_cast(Vector((x, -0.6, z)), Vector((0, 1, 0)))
        n = unit(np.array(normal) * 0.5 + np.array([x * 1.5, -1, 0.35]))
        out.add(gem(w, h, 0.013).moved(facing(np.array(hit) + n * 0.006, n)))
    return out.bind('chest')


# ---- gloves -----------------------------------------------------------------------------------------------

FINGERS = {  # of a hand that points along Z, palm to -Y, thumb to -X: joints of each finger
    'index': [(-0.030, 0.0, 0.088), (-0.033, -0.006, 0.128), (-0.034, -0.020, 0.160)],
    'middle': [(-0.010, 0.003, 0.092), (-0.011, -0.003, 0.135), (-0.011, -0.018, 0.170)],
    'ring': [(0.010, 0.002, 0.089), (0.012, -0.005, 0.129), (0.013, -0.020, 0.161)],
    'little': [(0.029, -0.002, 0.082), (0.033, -0.010, 0.112), (0.034, -0.022, 0.138)],
    'thumb': [(-0.030, -0.010, 0.030), (-0.055, -0.024, 0.062), (-0.062, -0.034, 0.096)],
}


def hand_frame():
    """The left hand at the end of the arm as modelled: it goes on along the forearm, the palm down and ahead."""
    z = unit(ARM[2] - ARM[1])
    y = -np.array([-0.55, -0.35, -0.75])
    y = unit(y - z * (y @ z))
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = np.cross(y, z), y, z, ARM[2]
    return m


def glove():
    """The left glove, one skin over balls, and its bones as {name: (from, to)}."""
    points, radii = [], []
    def rod(a, b, r0, r1, n=10):
        for t in np.linspace(0, 1, n):
            points.append(np.array(a) * (1 - t) + np.array(b) * t)
            radii.append(r0 * (1 - t) + r1 * t)
    for name, (a, b, c) in FINGERS.items():
        r = 0.0125 if name == 'thumb' else 0.0098 if name == 'little' else 0.0112
        rod(a, b, r * 1.08, r)
        rod(b, c, r, r * 0.82)
        if name != 'thumb':
            rod((a[0] * 0.62, 0.0, 0.012), a, 0.0175, 0.0125)
    rod((-0.012, -0.004, 0.010), FINGERS['thumb'][0], 0.018, 0.017)
    rod((0, 0, -0.035), (0, 0, 0.02), 0.024, 0.022)
    verts, faces, at = [], [], 0
    for p, r in zip(points, radii):
        me = bpy.data.meshes.new('ball')
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
        verts += [np.array(v.co) + p for v in bm.verts]
        faces += [tuple(v.index + at for v in f.verts) for f in bm.faces]
        at += len(bm.verts)
        bm.free()
        bpy.data.meshes.remove(me)
    o = Shape(np.array(verts), faces).to_object('glove')
    mod = o.modifiers.new('r', 'REMESH')
    mod.mode, mod.voxel_size = 'VOXEL', 0.0026
    s = read_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    s.co = relax(s.co, edges_of(s.faces), 5, volume=False)
    from blender_maiden_body import thin
    tris = np.array([t for f in s.faces for t in ((f[0], f[1], f[2]), (f[0], f[2], f[3]))])
    co, tris = thin(s.co, tris, 2200)
    bones = {'hand_l': ((0, 0, 0), (0, 0, 0.088))}
    for name, group in (('thumb', ('thumb',)), ('index', ('index',)), ('fingers', ('middle', 'ring', 'little'))):
        j = np.mean([FINGERS[g] for g in group], 0)
        bones[f'{name}1_l'], bones[f'{name}2_l'] = (j[0], j[1]), (j[1], j[2])
    rods = {'hand_l': [((-0.02, 0, 0.0), (-0.02, 0, 0.075)), ((0.02, 0, 0.0), (0.02, 0, 0.075))]}
    for name, (a, b, c) in FINGERS.items():
        g = name if name in ('thumb', 'index') else 'fingers'
        rods.setdefault(f'{g}1_l', []).append((a, b))
        rods.setdefault(f'{g}2_l', []).append((b, c))
    dist = {}
    for bone, list_ in rods.items():
        best = np.full(len(co), 9.0)
        for a, b in list_:
            a, b = np.array(a, float), np.array(b, float)
            t = np.clip((co - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            best = np.minimum(best, np.linalg.norm(co - a - t[:, None] * (b - a), axis=1))
        dist[bone] = best
    names = list(dist)
    d = np.stack([dist[n] for n in names], 1)
    w = np.exp(-((d - d.min(1, keepdims=True)) / 0.0045))
    shape = Shape(co, tris, [[swatch('leather', 0.55)] * 3 for _ in tris]).paint(PLAIN)
    shape.weights = [{n: float(v) for n, v in zip(names, row) if v > 0.04} for row in w]
    shape.normals = vertex_normals(co, shape.faces)
    # the cuff that takes up the glove
    cuff = lathe([(0.030, -0.030), (0.041, -0.026), (0.043, -0.014), (0.039, -0.008), (0.034, -0.010)], METAL, [swatch('gold', t) for t in (0.1, 0.4, 0.95, 0.5, 0.1)], 18)
    cuff.faces, cuff.uv = cuff.faces[:-2], cuff.uv[:-2]
    cuff.weights = [{'forearm_l': 1.0} for _ in cuff.co]
    shape.add(cuff)
    m = hand_frame()
    shape.moved(m)
    at = lambda p: m[:3, :3] @ np.array(p, float) + m[:3, 3]
    return shape, {n: (at(a), at(b)) for n, (a, b) in bones.items()}


def mirrored(shape):
    s = shape.copy().moved(np.diag([-1, 1, 1, 1]))
    s.weights = [{(b[:-2] + '_r' if b.endswith('_l') else b): v for b, v in w.items()} for w in s.weights]
    return s


# ---- skirt and seat ---------------------------------------------------------------------------------------


def pelvis():
    """What is under the skirt: breeches from the belt to the thighs."""
    rings = []
    for z, rx, ry in ((0.235, 0.100, 0.095), (0.18, 0.122, 0.100), (0.12, 0.138, 0.105), (0.05, 0.130, 0.095), (0.015, 0.09, 0.08)):
        a = np.arange(20) / 20 * 2 * math.pi
        rings.append(np.stack([np.sin(a) * rx, 0.012 - np.cos(a) * ry, np.full(20, z)], 1))
    s = loft(rings, [[swatch('leather', 0.4)] * 20] * 5, PLAIN, caps=swatch('leather', 0.3)).bind('hips')
    for side in (1, -1):
        a, b = LEG[0], LEG[0] + (LEG[1] - LEG[0]) * 0.5
        line = np.array([a - (b - a) * 0.06, a, (a + b) / 2, b]) * [side, 1, 1]
        t = tube(spline(line, 6), np.linspace(0.088, 0.094, 6), sides=14)
        t.uv = [[swatch('leather', 0.45)] * len(f) for f in t.faces]
        t.paint(PLAIN)
        t.weights = [{('thigh_l' if side > 0 else 'thigh_r'): 1.0} for _ in t.co]
        s.add(t)
    return s


SKIRT = (97, 17)


def skirt():
    """Two halves of cloth, open ahead and behind, that fall over her thighs: run as cloth while the thighs go from
    standing into the seat."""
    cols, rows = SKIRT
    half = cols // 2
    co, uv = [], []
    waist, hem = 0.246, 0.385
    for i in range(rows):
        t = i / (rows - 1)
        for j in range(cols + 1):
            # two columns of the same place at the slits
            k = j if j <= half else j - 1
            u = k / (cols - 1)
            a = u * 2 * math.pi
            gap = 0.0
            r = np.array([0.118 + 0.225 * t**0.85, 0.114 + 0.155 * t**0.9])
            fold = 1 + 0.035 * t * math.sin(a * 9)
            co.append((math.sin(a) * r[0] * fold, 0.012 - math.cos(a) * r[1] * fold, waist - hem * t + 0.0 * gap))
            uv.append(skirt_uv(min(1, max(0, u)), 1 - t))
    w = cols + 1
    faces = [(i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1) for i in range(rows - 1) for j in range(cols) if j != half]
    # the slits start a little below the belt
    cloth = Shape(np.array(co), faces, [[uv[k] for k in f] for f in faces])
    s = bpy.context.scene
    o = cloth.to_object('skirt')
    pins = o.vertex_groups.new(name='pin')
    pins.add(list(range(2 * w)), 1.0, 'REPLACE')
    pins.add(list(range(2 * w, 3 * w)), 0.5, 'REPLACE')
    things = []
    def solid(shape, name):
        c = shape.to_object(name)
        m = c.modifiers.new('c', 'COLLISION')
        c.collision.thickness_outer = 0.012
        c.collision.cloth_friction = 12
        things.append(c)
        return c
    for side in (1, -1):
        # a thigh hangs along -Z from the hip, then is turned into the seat
        d = (LEG[1] - LEG[0]) * [side, 1, 1]
        length = np.linalg.norm(d)
        line = np.array([[0, 0, 0.03], [0, 0, 0], [0, 0, -length * 0.5], [0, 0, -length], [0, 0, -length - 0.06]])
        t = tube(spline(line, 14), np.interp(np.linspace(0, 1, 14), [0, 0.12, 0.55, 0.95, 1], [0.07, 0.104, 0.098, 0.082, 0.04]), up=(0, -1, 0), sides=20)
        c = solid(t, 'thigh')
        c.location = LEG[0] * [side, 1, 1]
        c.rotation_mode = 'QUATERNION'
        start = Vector((side * 0.32, -0.1, -1)).normalized()
        turn = Vector((0, 0, -1)).rotation_difference(start)
        goal = start.rotation_difference(Vector(d).normalized()) @ turn
        for frame, share in ((1, 0), (6, 0), (46, 1)):
            c.rotation_quaternion = turn.slerp(goal, share)
            c.keyframe_insert('rotation_quaternion', frame=frame)
    a = np.arange(20) / 20 * 2 * math.pi
    solid(loft([np.stack([np.sin(a) * rx, 0.012 - np.cos(a) * ry, np.full(20, z)], 1) for z, rx, ry in ((0.25, 0.100, 0.095), (0.18, 0.13, 0.108), (0.10, 0.15, 0.115), (0.03, 0.12, 0.10))], [[(0, 0)] * 20] * 4, PLAIN, caps=(0, 0)), 'hips')
    # the back of the horse comes up from below
    b = np.linspace(-math.pi * 0.62, math.pi * 0.62, 25)
    back = [np.stack([np.sin(b) * 0.30, np.full(25, y), -0.34 + 0.335 * np.cos(b) + rise], 1) for y, rise in ((-0.55, 0.10), (-0.3, 0.02), (0, 0.0), (0.3, 0.02), (0.6, 0.06))]
    horse = solid(loft(back, [[(0, 0)] * 25] * 5, PLAIN, closed=False), 'horse')
    for frame, z in ((1, -0.6), (6, -0.6), (40, -0.012)):
        horse.location.z = z
        horse.keyframe_insert('location', frame=frame)
    m = o.modifiers.new('cloth', 'CLOTH')
    q = m.settings
    q.quality, q.mass, q.air_damping = 8, 0.25, 2.0
    q.tension_stiffness = q.compression_stiffness = 25
    q.shear_stiffness, q.bending_stiffness = 12, 1.2
    q.vertex_group_mass = 'pin'
    q.pin_stiffness = 1.0
    m.collision_settings.distance_min = 0.004
    m.collision_settings.collision_quality = 4
    m.collision_settings.use_self_collision = True
    m.collision_settings.self_distance_min = 0.004
    end = 110
    s.frame_start, s.frame_end = 1, end
    m.point_cache.frame_start, m.point_cache.frame_end = 1, end
    for frame in range(1, end + 1):
        s.frame_set(frame)
    done = read_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    s.frame_set(1)
    for x in [o, *things]:
        bpy.data.objects.remove(x)
    sheet = Shape(relax(done.co, edges_of(faces), 1), faces, cloth.uv).paint(PLAIN)
    print('SKIRT', done.co.min(0).round(3), done.co.max(0).round(3))
    t = np.repeat(np.linspace(0, 1, rows), w)
    x = sheet.co[:, 0]
    ahead = smooth(0.10, -0.05, sheet.co[:, 1])
    leg = smooth(0.1, 0.55, t) * smooth(0.03, 0.11, np.abs(x)) * (0.35 + 0.65 * ahead)
    sheet.weights = [{'hips': 1 - l, ('thigh_l' if a > 0 else 'thigh_r'): l} for l, a in zip(leg, x)]
    return thick(sheet, 0.006, lambda u: swatch('lining', 0.4))


def thick(sheet, depth, lining=None):
    """A sheet with a back `depth` behind it and a rim between. `lining` maps the uv of the front to that of the back."""
    n = vertex_normals(sheet.co, sheet.faces)
    back = sheet.copy()
    back.co = sheet.co - n * depth
    back.faces = [tuple(reversed(f)) for f in sheet.faces]
    back.uv = [list(reversed([lining(u) if lining else u for u in q])) for q in sheet.uv]
    count = {}
    for f, q in zip(sheet.faces, sheet.uv):
        for i in range(len(f)):
            count.setdefault(frozenset((f[i], f[(i + 1) % len(f)])), []).append((f[i], f[(i + 1) % len(f)], q[i], q[(i + 1) % len(f)]))
    m = len(sheet.co)
    out = sheet.copy()
    out.normals = n
    back.normals = -n
    out.add(back)
    for e in count.values():
        if len(e) == 1:
            a, b, u, v = e[0]
            out.faces.append((b, a, a + m, b + m))
            out.uv.append([v, u, u, v])
    return out


# ---- the cape ---------------------------------------------------------------------------------------------

CHAINS, LINKS = 5, 5


def cape():
    """The cape as it lies: from the collar down her back and over the croup of the horse. Its chains as {name: joints}."""
    cols, rows = 41, 45
    middle = spline([(0, 0.150, 0.555), (0, 0.222, 0.50), (0, 0.262, 0.38), (0, 0.300, 0.22), (0, 0.372, 0.105), (0, 0.50, 0.075), (0, 0.66, 0.085)], rows)
    co, uv, weights = [], [], []
    for i in range(rows):
        t = i / (rows - 1)
        width = 0.152 + 0.228 * float(smooth(0, 0.75, t)) + 0.05 * t
        for j in range(cols):
            u = j / (cols - 1)
            s = 2 * u - 1
            # it lies about her shoulders and falls in folds
            around = (1 - float(smooth(0.05, 0.55, t))) * 0.30
            fold = 0.020 * float(smooth(0.06, 0.6, t)) * math.cos(s * math.pi * 3.5 + 0.4) + 0.006 * math.sin(s * 11 + t * 6) * t
            along = middle[min(rows - 1, i + 1)] - middle[max(0, i - 1)]
            normal = unit(np.array([0, along[2], -along[1]]) * -1)
            p = middle[i] + [s * width, 0, 0] - np.array([0, s * s * 0.30 * around, s * s * 0.055 * around])
            p[2] -= s * s * 0.13 * float(smooth(0.6, 1.0, t))
            co.append(p + normal * fold)
            uv.append((min(0.999, 0.001 + u * 0.998) * 1024 / 1152, 1 - t))
            x, y = u * CHAINS - 0.5, t * LINKS - 0.5
            w = {}
            for a, ws in (weigh(x, CHAINS)):
                for b, wt in (weigh(y, LINKS)):
                    w[f'spring_cape{a}_{b}'] = w.get(f'spring_cape{a}_{b}', 0) + ws * wt
            h = float(smooth(0.10, 0.0, t))
            w = {k: v * (1 - h) for k, v in w.items()}
            w['chest'] = h
            weights.append(w)
    faces = [(i * cols + j, (i + 1) * cols + j, (i + 1) * cols + j + 1, i * cols + j + 1) for i in range(rows - 1) for j in range(cols - 1)]
    sheet = Shape(np.array(co), faces, [[uv[k] for k in f] for f in faces]).paint(PLAIN)
    n = vertex_normals(sheet.co, sheet.faces)
    if n[:, 1].mean() < 0:
        # the picture is on the outside, seen from behind, and reads from left to right there
        sheet.faces = [tuple(reversed(f)) for f in sheet.faces]
        sheet.uv = [list(reversed(q)) for q in sheet.uv]
    sheet.weights = weights
    chains = {}
    grid = np.array(co).reshape(rows, cols, 3)
    for a in range(CHAINS):
        line = grid[:, round((a + 0.5) / CHAINS * (cols - 1))]
        chains[f'cape{a}'] = np.stack([np.interp(np.linspace(0, 1, LINKS + 1), np.linspace(0, 1, rows), line[:, k]) for k in range(3)], 1)
    return thick(sheet, 0.007, lambda u: ((1030 + 116 * (u[0] * 1152 / 1024)) / 1152, u[1])), chains


def weigh(x, n):
    i = math.floor(x)
    f = x - i
    return [(min(n - 1, max(0, i)), 1 - f), (min(n - 1, max(0, i + 1)), f)]


# ---- weapons ----------------------------------------------------------------------------------------------

# the bow stands along Z, is drawn along +Y, shoots along -Y; its grip is the origin
BOW_TIP, STRING_Y = np.array([0, 0.155, 0.62]), 0.155


def bow():
    out = Shape()
    limb = spline([(0, 0, 0.0), (0, -0.012, 0.08), (0, -0.030, 0.20), (0, -0.004, 0.36), (0, 0.075, 0.50), (0, 0.118, 0.565), (0, 0.120, 0.615), (0, 0.088, 0.655)], 34)
    t = np.linspace(0, 1, 34)
    cut = [(-1, 0.6), (-0.6, 1), (0.6, 1), (1, 0.6), (1, -0.6), (0.5, -1), (-0.5, -1), (-1, -0.6)]
    for side in (1, -1):
        line = limb * [1, 1, side]
        broad = 0.0125 + 0.0065 * np.sin(np.pi * np.clip(t * 1.25, 0, 1)) - 0.0065 * smooth(0.7, 1, t)
        deep = 0.0125 - 0.0065 * smooth(0.05, 0.6, t)
        s = tube(line, np.stack([broad, deep], 1), up=(0, -1, 0.001), section=cut)
        name = lambda i: 'gold' if i < 3 or 9 <= i <= 10 or i >= 30 else 'leather' if i < 6 else 'wood'
        s.uv = [[swatch(name(min(k // 8 for k in f)), 0.85 if (k % 8) in (1, 2) else 0.45) for k in f] for f in s.faces]
        s.color = np.array([METAL if name(k // 8) == 'gold' else PLAIN for k in range(len(s.co))], float)
        bone = 'bow_up' if side > 0 else 'bow_low'
        s.weights = [{'bow_grip': float(1 - smooth(0.1, 0.4, t[k // 8])), bone: float(smooth(0.1, 0.4, t[k // 8]))} for k in range(len(s.co))]
        out.add(s)
        # a gold leaf along the belly of the limb and a stone at its root
        for at, l, w in ((0.10, 0.12, 0.011), (0.40, 0.09, 0.008)):
            i = int(at * 33)
            p = line[i] + [0, -0.011, 0]
            d = unit(line[i + 4] - line[i])
            leaf = lock([p, p + d * l * 0.5 + [0, -0.007, 0], p + d * l + [0, -0.001, 0]], w, 0.006, (0, -1, 0), 0, rings=8, root=0.2, tip=0.9)
            leaf.uv = [[swatch('gold', (0.2, 0.6, 1.0, 0.6, 0.2, 0.1)[k % 6]) for k in f] for f in leaf.faces]
            leaf.paint(METAL).weights = [{'bow_grip': float(1 - smooth(0.1, 0.4, at)), bone: float(smooth(0.1, 0.4, at))} for _ in leaf.co]
            out.add(leaf)
        ring = lathe([(0.018, -0.012), (0.0215, -0.006), (0.0215, 0.006), (0.018, 0.012)], METAL, [swatch('gold', q) for q in (0.2, 0.9, 0.7, 0.3)], 12)
        out.add(ring.moved(np.array(Matrix.Translation((0, -0.006, side * 0.060)))).bind('bow_grip'))
        g = gem(0.0085, 0.012, 0.008).moved(facing((0, -0.027, side * 0.088), (0, -1, 0)))
        out.add(g.bind('bow_grip'))
    grip = tube([(0, 0.0, -0.055), (0, 0.004, -0.02), (0, 0.004, 0.02), (0, 0.0, 0.055)], np.array([0.0155, 0.0175, 0.0175, 0.0155]), sides=12)
    grip.uv = [[swatch('leather', 0.8)] * len(f) for f in grip.faces]
    out.add(grip.paint(PLAIN).bind('bow_grip'))
    return out


def bowstring():
    pts = [np.array([0, 0.1195, 0.610]), np.array([0, STRING_Y * 0.96, 0.30]), np.array([0, STRING_Y, 0.02]), np.array([0, STRING_Y, 0.0])]
    line = np.array(pts + [p * [1, 1, -1] for p in pts[:-1]][::-1])
    # straight from tip to tip at rest
    line[:, 1] = 0.1195
    s = tube(line, 0.0016 * np.ones(len(line)), sides=5)
    s.uv = [[swatch('string', 0.8)] * len(f) for f in s.faces]
    s.paint((0, 0, 0, 0.4))
    share = np.abs(line[:, 2]) / 0.610
    s.weights = [{('bow_up' if line[k // 5][2] >= 0 else 'bow_low'): float(share[k // 5]), 'string_nock': float(1 - share[k // 5])} for k in range(len(s.co))]
    return s


NOCK = np.array([0, 0.1195, 0.0])


def arrow(L=0.8):
    """`L` long, its nock at the origin, its tip along -Y of Blender, +Z of the file."""
    out = tube([(0, 0, 0), (0, -0.1, 0), (0, -0.3, 0), (0, -L + 0.065, 0)], 0.0042 * np.ones(4), up=(0, 0, 1), sides=8)
    out.uv = [[swatch('wood', 0.75)] * len(f) for f in out.faces]
    out.paint(PLAIN)
    for a, b, r, name in ((0.0, 0.016, 0.006, 'gold'), (0.028, 0.034, 0.0056, 'gold'), (0.178, 0.186, 0.0056, 'gold'), (L - 0.100, L - 0.062, 0.0066, 'gold')):
        c = tube([(0, -a, 0), (0, -b, 0)], [r, r], up=(0, 0, 1), sides=8)
        c.uv = [[swatch(name, 0.7)] * len(f) for f in c.faces]
        out.add(c.paint(METAL))
    # the head: a slim blade with a ridge on both faces
    k = [(0, -L + 0.072, 0), (0.017, -L + 0.058, 0), (0, -L, 0), (-0.017, -L + 0.058, 0), (0, -L + 0.050, 0.0055), (0, -L + 0.050, -0.0055)]
    f = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)]
    head = flat(Shape(np.array(k, float), [tuple(reversed(q)) for q in f], [[swatch('iron', 0.35 + 0.6 * (i % 2))] * 3 for i in range(8)]).paint(METAL))
    out.add(head)
    for i in range(3):
        a = math.radians(90 + 120 * i)
        d = np.array([math.cos(a), 0, math.sin(a)])
        across = np.cross(d, [0, 1, 0]) * 0.0009
        shape = [(0.036, 0.003), (0.044, 0.021), (0.090, 0.021), (0.172, 0.0045), (0.172, 0.003)]
        front = np.array([d * r + [0, -y, 0] + across for y, r in shape])
        back = front - 2 * across
        name = 'blue' if i else 'white'
        s = Shape(np.vstack([front, back]), [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(j, j + 5, (j + 1) % 5 + 5, (j + 1) % 5) for j in range(5)], None)
        s.uv = [[swatch(name, t) for t in ((0.2, 0.9, 0.9, 0.5, 0.2) if q < 2 else (0.5,) * 4)] for q in range(7)]
        n = np.cross(front[1] - front[0], front[2] - front[0])
        if n @ across < 0:
            s.faces = [tuple(reversed(q)) for q in s.faces]
            s.uv = [list(reversed(q)) for q in s.uv]
        out.add(s.paint((0, 0, 0, 0.6)))
    return out


def quiver():
    """At her right hip, its mouth leaning ahead; the arrows in it are its own."""
    sides = 20
    a = np.arange(sides + 1) / sides * 2 * math.pi
    ring = lambda r, z: np.stack([np.cos(a) * r, np.sin(a) * r * 0.82, np.full(sides + 1, z)], 1)
    body = loft([ring(r, z) for r, z in ((0.040, -0.255), (0.047, -0.25), (0.049, -0.10), (0.053, 0.08), (0.056, 0.17), (0.058, 0.172))],
                [[quiver_uv(j / sides, v) for j in range(sides + 1)] for v in (0, 0.02, 0.35, 0.75, 0.98, 1.0)], PLAIN, closed=False)
    n = vertex_normals(body.co, body.faces)
    if (n[:, :2] * body.co[:, :2]).sum() < 0:
        body.faces = [tuple(reversed(f)) for f in body.faces]
        body.uv = [list(reversed(u)) for u in body.uv]
    out = body
    for r, z, h in ((0.058, 0.162, 0.018), (0.050, -0.262, 0.026)):
        s = lathe([(r * 0.80, 0.0), (r * 1.06, 0.0), (r * 1.10, h * 0.5), (r * 1.06, h), (r * 0.86, h)], METAL, [swatch('gold', t) for t in (0.1, 0.4, 1.0, 0.6, 0.1)], 20)
        out.add(s.moved(np.diag([1, 0.82, 1, 1]) if z > 0 else np.diag([1, 0.82, 1, 1])).moved(np.array(Matrix.Translation((0, 0, z)))))
    rng = random.Random(3)
    for x, y in ((-0.026, 0.0), (0.0, 0.017), (0.026, 0.004), (0.010, -0.018), (-0.014, -0.016)):
        s = arrow(0.5)
        s.moved(np.array(Matrix.Translation((x, y, 0.35 + rng.uniform(-0.02, 0.03))) @ Matrix.Rotation(rng.uniform(0, 6), 4, 'Z') @ Matrix.Rotation(math.radians(90 + rng.uniform(-3, 3)), 4, 'X')))
        out.add(s)
    m = np.eye(4)
    m[:3, :3] = turned((0, 1, 0), 8) @ turned((1, 0, 0), 24)
    m[:3, 3] = QUIVER
    out.moved(m)
    return out.bind('hips')


QUIVER = np.array([-0.222, 0.115, 0.13])


def shield():
    """Round, on its face a picture; it stands in XY with its boss along Z."""
    R = 0.325
    sides = 40
    a = np.arange(sides) / sides * 2 * math.pi
    ring = lambda r, z: np.stack([np.cos(a) * r * R, np.sin(a) * r * R, np.full(sides, z)], 1)
    uv = lambda r: [shield_uv(0.5 + 0.5 * r * math.cos(t), 0.5 + 0.5 * r * math.sin(t)) for t in a]
    out = loft([ring(0.02, 0.040), ring(0.35, 0.037), ring(0.68, 0.026), ring(0.86, 0.012)], [uv(0.02), uv(0.35), uv(0.68), uv(0.86)], PLAIN, closed=True)
    n = vertex_normals(out.co, out.faces)
    if n[:, 2].mean() < 0:
        out.faces = [tuple(reversed(f)) for f in out.faces]
        out.uv = [list(reversed(q)) for q in out.uv]
    rim = loft([ring(0.86, 0.012), ring(0.87, 0.022), ring(0.98, 0.014), ring(1.0, 0.0), ring(0.98, -0.012), ring(0.90, -0.008)], [uv(0.865), uv(0.89), uv(0.97), uv(0.985), uv(0.985), uv(0.97)], METAL)
    out.add(rim)
    boss = lathe([(0.34 * R, 0.034), (0.35 * R, 0.046), (0.27 * R, 0.050), (0.25 * R, 0.062), (0.21 * R, 0.088), (0.12 * R, 0.106), (0.03 * R, 0.112)], METAL, [swatch('gold', 0.3), swatch('gold', 0.9), swatch('gold', 0.4)] + [swatch('iron', t) for t in (0.3, 0.55, 0.8, 1.0)], 24)
    out.add(boss)
    back = loft([ring(0.9, -0.008), ring(0.5, 0.012), ring(0.02, 0.018)], [[swatch('wood', 0.5)] * sides] * 3, PLAIN)
    n = vertex_normals(back.co, back.faces)
    if n[:, 2].mean() > 0:
        back.faces = [tuple(reversed(f)) for f in back.faces]
        back.uv = [list(reversed(q)) for q in back.uv]
    return out.add(back)


SHIELD_AT = facing((0.415, 0.44, -0.21), (1, 0.10, 0.20))
