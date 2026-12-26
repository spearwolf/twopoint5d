"""The head of the shieldmaiden: a clean face over raw/maiden-head.glb, her ears, neck, hair, the winged tiara and the
collar. The skull is worked on in the space of that raw model, whose head is about 0.72 high, and scaled down."""
import random

from blender_maiden_kit import *

HEAD = 0.362
# a place under the chin of the raw head, and where it goes
CHIN_RAW, CHIN = np.array([0, 0, -0.295]), np.array([0, 0.028, 0.592])


def to_her(p):
    return (np.asarray(p, float) - CHIN_RAW) * HEAD + CHIN


def placed(shape):
    shape.co = to_her(shape.co)
    return shape


def face_uv(p):
    """The picture of the face is seen from straight ahead, see paintFace in maiden-paint.mjs."""
    x = 53.8 + 1.016 * (451 + p[..., 0] * 1800)
    y = 72.2 + 1.016 * (451 - (p[..., 2] + 0.05) * 1800)
    return np.stack([np.clip(x / 1024, 0.004, 0.996), np.clip(1 - y / 1024, 0.05, 0.996)], -1)


SHADE = (1004 / 1024, 20 / 1024)
PLAIN = (20 / 1024, 20 / 1024)

# ---- the skull --------------------------------------------------------------------------------------------

SKULL, SKULL_R = np.array([0, 0.062, 0.085]), np.array([0.247, 0.305, 0.335])


def on_skull(lon, lat, lift=0.0):
    """A place on the hair of the skull: `lon` 0 ahead, 90 her left, `lat` 90 the crown; `lift` above it."""
    a, b = np.radians(lon), np.radians(lat)
    d = np.stack([np.sin(a) * np.cos(b), -np.cos(a) * np.cos(b), np.sin(b)], -1)
    return SKULL + d * (SKULL_R + np.asarray(lift)[..., None])


def gauss(a, sigma, axis):
    if sigma <= 0:
        return a
    r = int(sigma * 3) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    pad = np.pad(a, [(r, r) if i == axis else (0, 0) for i in range(2)], mode='edge')
    return np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), axis, pad)


def face():
    """A grid around the middle of the head, laid over the raw face; lashes, brows and dents are smoothed away, nose, lips
    and jaw stay."""
    model = Model('maiden-head.glb')
    tree = model.bvh()
    center = np.array([0, -0.02, -0.02])
    lons = np.radians(np.linspace(-110, 110, 221))
    lats = np.radians(np.linspace(-74, 72, 293))
    radius = np.full((len(lats), len(lons)), np.nan)
    for i, b in enumerate(lats):
        for j, a in enumerate(lons):
            d = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
            hit, _, f, dist = tree.ray_cast(Vector(center) + d * 1.2, -d)
            if hit is not None:
                radius[i, j] = 1.2 - dist
    lon, lat = np.meshgrid(lons, lats)
    d = np.stack([np.sin(lon) * np.cos(lat), -np.cos(lon) * np.cos(lat), np.sin(lat)], -1)
    # beyond the cheeks and above the hairline a plain skull goes on
    m = (d / np.array([0.222, 0.29, 0.30])) ** 2
    skull = 1 / np.sqrt(m.sum(-1))
    p = center + d * np.nan_to_num(radius)[..., None]
    known = ~np.isnan(radius)
    known &= np.abs(lon) < math.radians(66) - np.clip(-lat - 0.35, 0, 1) * 0.1
    known &= p[..., 2] < 0.20 - 0.35 * np.clip(np.abs(p[..., 0]) - 0.1, 0, 1)
    known &= ~((p[..., 1] > -0.14) & (p[..., 2] < -0.2))
    known &= (np.abs(p[..., 0]) < 0.222)
    r = np.where(known, radius, skull)
    fixed = known.copy()
    fixed[:, :8] = fixed[:, -8:] = True
    fixed[-6:] = True
    fixed[:3] = True
    r[:3] = 0.255
    # from the known to the skull without a step
    for _ in range(900):
        q = (np.roll(r, 1, 0) + np.roll(r, -1, 0) + np.roll(r, 1, 1) + np.roll(r, -1, 1)) / 4
        r = np.where(fixed, r, q)
    r = (r + r[:, ::-1]) / 2
    fine = gauss(gauss(r, 1.6, 0), 1.6, 1)
    # lids and lashes stand out: take the lower envelope first
    low = r.copy()
    for _ in range(5):
        low = np.minimum.reduce([low, np.roll(low, 1, 0), np.roll(low, -1, 0), np.roll(low, 1, 1), np.roll(low, -1, 1)])
    for _ in range(5):
        low = np.maximum.reduce([low, np.roll(low, 1, 0), np.roll(low, -1, 0), np.roll(low, 1, 1), np.roll(low, -1, 1)])
    soft = gauss(gauss(low, 6.5, 0), 6.5, 1)
    p = center + d * r[..., None]
    x, z = np.abs(p[..., 0]), p[..., 2]
    keep = smooth(0.06, 0.03, x) * smooth(0.03, -0.03, z)
    keep = np.maximum(keep, smooth(0.10, 0.07, x) * smooth(-0.15, -0.17, z))
    keep = np.maximum(keep, smooth(-0.13, -0.19, z) * 0.8)
    keep = gauss(gauss(keep, 3, 0), 3, 1)
    r = fine * keep + soft * (1 - keep)
    # a grid for the page, denser towards the middle
    s = np.linspace(-1, 1, 65)
    cols = np.interp(np.sign(s) * (0.45 * np.abs(s) + 0.55 * np.abs(s) ** 2.2) * 110, np.degrees(lons), np.arange(len(lons)))
    t = np.linspace(0, 1, 74)
    rows = np.interp(-57 + 127 * t, np.degrees(lats), np.arange(len(lats)))

    def sample(a):
        i, j = np.minimum(rows.astype(int), a.shape[0] - 2), np.minimum(cols.astype(int), a.shape[1] - 2)
        u, v = (rows - i)[:, None], (cols - j)[None]
        g = lambda di, dj: a[np.ix_(i + di, j + dj)]
        return (g(0, 0) * (1 - v) + g(0, 1) * v) * (1 - u) + (g(1, 0) * (1 - v) + g(1, 1) * v) * u

    a, b, rr = sample(lon), sample(lat), sample(r)
    co = center + np.stack([np.sin(a) * np.cos(b), -np.cos(a) * np.cos(b), np.sin(b)], -1) * rr[..., None]
    h, w = rr.shape
    co = co.reshape(-1, 3)
    faces = [(i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j) for i in range(h - 1) for j in range(w - 1)]
    uv = face_uv(co)
    shape = Shape(co, faces, [[tuple(uv[k]) for k in f] for f in faces])
    n = vertex_normals(shape.co, shape.faces)
    # the light of a drawn face: broad planes, no dent of a lid or a lip
    ball = unit((shape.co - np.array([0, 0.02, -0.03])) * np.array([1.15, 1.0, 0.72]))
    x, z = np.abs(shape.co[:, 0]), shape.co[:, 2]
    nose = smooth(0.045, 0.02, x) * smooth(-0.15, -0.12, z) * smooth(0.0, -0.05, z)
    share = 0.62 * (1 - nose * 0.8)
    shape.normals = unit(n * (1 - share[:, None]) + ball * share[:, None])
    shape.paint((0, 0, 1, 1))
    # no ink along the lids, the brows, the mouth
    return shape, model


def ears(model):
    c = model.co[model.tris].mean(1)
    colors = model.face_colors()
    skin = (colors[:, 0] > 0.36) & (colors[:, 2] > 0.5 * colors[:, 0])
    keep = (c[:, 0] > 0.19) & (c[:, 1] > -0.095) & (c[:, 1] < 0.055) & (c[:, 2] > -0.172) & (c[:, 2] < 0.028)
    kind = ~skin
    pairs = neighbours(model.tris)
    for _ in range(4):
        count = np.bincount(pairs[:, 0], kind[pairs[:, 1]], len(kind)) + np.bincount(pairs[:, 1], kind[pairs[:, 0]], len(kind)) + kind
        kind = count >= 2
    keep &= ~kind
    # the ear stands off the head
    keep &= c[:, 0] > 0.205 + np.clip(-0.02 - c[:, 1], 0, 1) * 0.1
    tris = model.tris[keep]
    label = islands(len(tris), neighbours(tris))
    best = np.bincount(label).argmax()
    tris, dark = tris[label == best], (colors[keep][label == best].mean(1) < 0.62)
    p = model.co[tris]
    dark &= np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])[:, 1] < 0
    pairs = neighbours(tris)
    for _ in range(14):
        count = np.bincount(pairs[:, 0], dark[pairs[:, 1]], len(tris)) + np.bincount(pairs[:, 1], dark[pairs[:, 0]], len(tris)) + dark
        dark = count >= 2
    used, back = np.unique(tris.ravel(), return_inverse=True)
    co, tris = model.co[used], back.reshape(-1, 3)
    share = np.zeros(len(co))
    np.maximum.at(share, tris.ravel(), np.repeat(dark.astype(float), 3))
    from blender_maiden_body import thin
    tree = BVHTree.FromPolygons([tuple(p) for p in co], [tuple(int(i) for i in t) for t in tris])
    co2, tris2 = thin(co, tris, 900)
    uv = []
    for t in tris2:
        _, _, f, _ = tree.find_nearest(co2[t].mean(0))
        uv.append([SHADE if dark[f] else PLAIN] * 3)
    left = Shape(relax(co2, edges_of(tris2), 2), tris2, uv).paint((0, 0, 1, 1))
    left.normals = vertex_normals(left.co, left.faces)
    right = left.copy().moved(np.diag([-1, 1, 1, 1]))
    return left.add(right)


def neck():
    """From inside the jaw down into the collar."""
    path = np.array([[0, -0.0, -0.13], [0, 0.0, -0.25], [0, 0.012, -0.36], [0, 0.03, -0.47]])
    s = tube(spline(path, 9), np.array([[0.125, 0.125]] * 3 + [[0.115, 0.12]] * 3 + [[0.125, 0.13]] * 3), sides=20, cap=False)
    s.uv = [[PLAIN] * len(f) for f in s.faces]
    s.paint((0, 0, 1, 1))
    s.normals = vertex_normals(s.co, s.faces)
    return s


# ---- hair -------------------------------------------------------------------------------------------------

# the cut of a lock: broad and flat, a rounded ridge on the outside
CUT = np.array([(-1, 0.0), (-0.62, 0.62), (0, 1.0), (0.62, 0.62), (1, 0.0), (0, -0.45)])
CUT_U = [0.02, 0.24, 0.5, 0.76, 0.98, 0.5]


def lock(points, width, thick, up, column, rings=14, root=0.35, tip=1.0, v=(1.0, 0.0), blunt=0.0, twist=0.0):
    """A lock of hair along `points` from its root to its tip, `width` its half breadth, `up` away from the head."""
    line = spline(points, rings)
    t = np.linspace(0, 1, rings)
    grow = root + (1 - root) * smooth(0, 0.3, t)
    shrink = np.maximum(blunt, (1 - np.clip((t - (1 - tip)) / tip, 0, 1) ** 1.9)) ** 0.85
    size = np.maximum(0.012, grow * shrink)
    up = np.asarray(up, float)
    if up.ndim == 2 and len(up) != rings:
        up = np.stack([np.interp(t, np.linspace(0, 1, len(up)), up[:, k]) for k in range(3)], 1)
    if twist:
        tt, uu, ss = frames(line, up)
        a = np.radians(twist) * t
        up = uu * np.cos(a)[:, None] + ss * np.sin(a)[:, None]
    s = tube(line, np.stack([size * width, size * thick], 1), up=up, section=CUT, cap=False)
    k = len(CUT)
    uv = []
    flipped = s.faces[0][0] % k != 0 or s.faces[0][1] != 1
    for f in s.faces:
        us = [CUT_U[i % k] for i in f]
        uv.append([((column + u) / 8, v[0] + (v[1] - v[0]) * t[i // k]) for u, i in zip(us, f)])
    s.uv = uv
    s.paint((0, 1, 0, 1))
    s.t = np.repeat(t, k)
    # the tip closes in a point
    s.co[-k:] = line[-1]
    return s


def skull_lock(rng, a, b, width, lift=0.0, bow=0.0, thick=0.022, column=None, **more):
    """A lock over the skull from (lon, lat) `a` to `b` on the shortest way, bent aside by `bow` degrees."""
    def ball(p):
        x, y = np.radians(p)
        return np.array([math.sin(x) * math.cos(y), -math.cos(x) * math.cos(y), math.sin(y)])
    p, q = ball(a), ball(b)
    side = unit(np.cross(p, q))
    pts, ups = [], []
    for t in np.linspace(0, 1, 9):
        w = math.acos(np.clip(p @ q, -1, 1))
        d = (math.sin((1 - t) * w) * p + math.sin(t * w) * q) / math.sin(w)
        d = unit(d + side * math.tan(math.radians(bow)) * math.sin(math.pi * t))
        pts.append(SKULL + d * (SKULL_R + lift + 0.012 * math.sin(math.pi * t)))
        ups.append(unit(d / SKULL_R))
    return lock(pts, width, thick, np.array(ups), rng.randrange(8) if column is None else column, **more)


GATHER = (180, 8)


def crown(rng):
    """Everything combed back over the skull to the root of the plait, on a cap that shows no skin."""
    out = Shape()
    rows, cols = 15, 40
    co, uv = [], []
    for i in range(rows):
        for j in range(cols):
            lon = -180 + 360 * j / cols
            low = 26 if abs(lon) < 62 else 26 - 86 * float(smooth(62, 100, abs(lon)))
            lat = 90 - (90 - low) * i / (rows - 1)
            co.append(on_skull(lon, lat, -0.012))
    # the nape goes in to the neck
    for j in range(cols):
        a = math.radians(-180 + 360 * j / cols)
        k = float(smooth(80, 105, abs(math.degrees(a))))
        co.append(co[(rows - 1) * cols + j] * (1 - k) + np.array([math.sin(a) * 0.118, -math.cos(a) * 0.118, -0.27]) * k)
    rows += 1
    faces = [(i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j) for i in range(rows - 1) for j in range(cols)]
    cap = Shape(np.array(co), [tuple(reversed(f)) for f in faces], [[((k % cols % 5 + (1 if q in (1, 2) else 0)) / 40 + 0.0125 + (k // 5 % 7) / 8, 0.95 - 0.5 * ((k // cols + q // 2) / rows) ** 2) for q in range(3, -1, -1)] for k in range(len(faces))]).paint((0, 1, 0, 1))
    out.add(cap)
    # from the brow back over the crown
    for k, lon in enumerate(np.linspace(-58, 58, 13)):
        out.add(skull_lock(rng, (lon * 1.0, 19 + abs(lon) * 0.05), (180 + lon * 0.22, 13 - 0.02 * abs(lon)), 0.062, lift=0.004 + 0.007 * (k % 2), bow=rng.uniform(-2, 2), thick=0.026, tip=0.45, root=0.55, rings=20, v=(0.93, 0.25)))
    # from the temples back over the ears
    for side in (-1, 1):
        for k, (lon, lat) in enumerate(((64, 27), (72, 14), (80, 2), (88, -9), (97, -19), (108, -28), (116, -38), (128, -47))):
            out.add(skull_lock(rng, (side * lon, lat), (side * (172 - k * 2), 14 - k * 7), 0.058, lift=0.006 + 0.007 * (k % 2), bow=side * -4, thick=0.026, tip=0.4, root=0.5, rings=16, v=(0.93, 0.3)))
        # the back of the head
        for k, (lon, lat) in enumerate(((128, 44), (140, 30), (150, 52), (124, 20), (136, 6), (150, -8))):
            out.add(skull_lock(rng, (side * lon, lat), (side * (176 - k), 4 - k * 5), 0.05, lift=0.016 + 0.006 * (k % 3), bow=side * rng.uniform(-6, 2), thick=0.022, tip=0.6, root=0.2, rings=12, v=(0.85, 0.2)))
    return placed(out)


def bangs(rng):
    """Over the brow and down the temples, out from under the tiara. Short, they move with the head."""
    out = Shape()
    # lon at the root, then the way down as (x, y, z), half breadth
    # parted over her right eye, swept to both sides, the brow stays free
    specs = [
        (0.010, [(0.030, -0.262, 0.255), (0.082, -0.302, 0.180), (0.146, -0.306, 0.095), (0.196, -0.274, 0.000), (0.214, -0.250, -0.045)], 0.040),
        (0.0, [(0.055, -0.256, 0.255), (0.120, -0.288, 0.180), (0.182, -0.280, 0.080), (0.226, -0.236, -0.030), (0.236, -0.215, -0.085)], 0.042),
        (0.014, [(0.095, -0.240, 0.255), (0.160, -0.264, 0.175), (0.214, -0.246, 0.070), (0.246, -0.196, -0.05), (0.248, -0.180, -0.12)], 0.040),
        (0.012, [(0.004, -0.262, 0.255), (-0.050, -0.304, 0.185), (-0.122, -0.310, 0.105), (-0.182, -0.284, 0.012), (-0.206, -0.256, -0.040)], 0.042),
        (0.0, [(-0.035, -0.258, 0.255), (-0.098, -0.294, 0.182), (-0.168, -0.286, 0.085), (-0.220, -0.240, -0.025), (-0.234, -0.215, -0.09)], 0.042),
        (0.014, [(-0.085, -0.242, 0.255), (-0.150, -0.268, 0.175), (-0.210, -0.248, 0.070), (-0.246, -0.196, -0.05), (-0.250, -0.180, -0.13)], 0.040),
        (0.006, [(0.012, -0.262, 0.255), (0.000, -0.312, 0.175), (-0.030, -0.326, 0.095), (-0.072, -0.322, 0.030)], 0.019),
    ]
    for k, (lift, pts, width) in enumerate(specs):
        p = np.array(pts)
        p[:, 1] -= lift
        up = unit((p - np.array([0, 0.05, 0.02])) * [1, 1, 0.35])
        out.add(lock(p, width, 0.015, up, k, rings=12, root=0.75, tip=0.85, v=(0.98, 0.15)))
    for side in (-1, 1):
        for k, (pts, width) in enumerate((
            ([(0.15, -0.21, 0.25), (0.222, -0.222, 0.15), (0.256, -0.185, 0.03), (0.258, -0.158, -0.07), (0.250, -0.150, -0.14)], 0.036),
            ([(0.20, -0.13, 0.24), (0.262, -0.140, 0.12), (0.284, -0.115, -0.02), (0.285, -0.100, -0.14), (0.302, -0.105, -0.21)], 0.034),
        )):
            p = np.array(pts) * [side, 1, 1]
            up = unit((p - np.array([0, 0.03, 0.0])) * [1, 0.6, 0.2])
            out.add(lock(p, width, 0.015, up, 3 + k + side, rings=13, root=0.7, tip=0.9, v=(0.98, 0.1), twist=side * 14))
    return placed(out)


def chained(shape, name, line_t, bones):
    """Hangs a lock on a chain: `line_t` says for each vertex where along the chain it is, 0 to 1."""
    x = np.clip(line_t, 0, 1) * bones - 0.5
    i = np.floor(x)
    f = x - i
    lo, hi = np.clip(i, 0, bones - 1).astype(int), np.clip(i + 1, 0, bones - 1).astype(int)
    shape.weights = []
    for a, b, w, t in zip(lo, hi, f, line_t):
        q = {f'spring_{name}_{a}': 1 - w}
        q[f'spring_{name}_{b}'] = q.get(f'spring_{name}_{b}', 0) + w
        # the root sits on the head
        h = float(smooth(0.05, 0.0, t))
        if h > 0:
            q = {k: v * (1 - h) for k, v in q.items()}
            q['head'] = h
        shape.weights.append(q)
    return shape


def long_hair(rng):
    """The plait, the loose hair under it and the two locks before her shoulders, with their chains. Answers the Shape and
    {chain: (places of the joints, parent)}."""
    out, chains = Shape(), {}
    # the plait: three strands, each a rope of lens-shaped bulges
    path = np.array([[0, 0.168, 0.735], [0, 0.222, 0.690], [0, 0.262, 0.61], [0, 0.288, 0.50], [0, 0.300, 0.40], [0, 0.306, 0.30], [0, 0.314, 0.20]])
    n = 97
    line = spline(path, n)
    t = np.linspace(0, 1, n)
    along, up, side = frames(line, (0, 1, 0))
    turns = 5.6
    size = 0.036 * (0.55 + 0.45 * smooth(0, 0.12, t)) * (1 - 0.42 * t)
    for k in range(3):
        a = t**0.93 * turns * 2 * math.pi + k * 2 * math.pi / 3
        pts = line + side * (np.sin(a) * size * 1.02)[:, None] + up * (np.sin(2 * a) * size * 0.46)[:, None]
        r = size * 0.80
        s = tube(pts, np.stack([r, r * 0.86], 1), up=up, sides=8, cap=True)
        s.uv = []
        for f in s.faces:
            if len(f) == 4:
                js = [i % 8 for i in f]
                wrap = max(js) - min(js) > 4
                s.uv.append([((k * 2 + 0.06 + 0.88 * ((j + (8 if wrap and j < 4 else 0)) / 8)) / 8, 0.80 - 0.62 * ((t[i // 8] * turns * 1.5) % 1.0) * 0.0 - 0.6 * t[i // 8]) for i, j in zip(f, js)])
            else:
                s.uv.append([(0.05, 0.5)] * len(f))
        s.paint((0, 1, 0, 1))
        out.add(chained(s, 'hair0', np.repeat(t, 8), 6))
    joints = spline(path, 7)
    chains['hair0'] = (np.vstack([joints]), 'head')
    end = line[-1]
    # its tassel
    for k in range(7):
        a = k / 7 * 2 * math.pi
        d = np.array([math.cos(a), math.sin(a), 0])
        s = lock([end + [0, 0, 0.02] + d * 0.006, end + d * 0.021 + [0, 0, -0.045], end + d * 0.017 + [0, 0.004, -0.10], end + d * 0.004 + [0, 0.006, -0.155 - 0.02 * (k % 2)]], 0.017, 0.010, d, k, rings=8, root=0.6, v=(0.6, 0.0))
        out.add(chained(s, 'hair0', np.ones(len(s.co)), 6))
    out.clasp = end + [0, 0, 0.004]
    # loose hair: five chains side by side, three locks on each
    for c, x in enumerate((-0.118, -0.062, 0.0, 0.062, 0.118)):
        name = f'hair{c + 1}'
        fan = x * 1.25
        root = np.array([x * 0.62, 0.148 - abs(x) * 0.35, 0.672])
        mid = [root, [x * 0.95, 0.196 - abs(x) * 0.28, 0.61], [x * 1.12, 0.247 - abs(x) * 0.2, 0.54], [x * 1.24, 0.268 - abs(x) * 0.12, 0.45], [fan * 1.18, 0.276 - abs(x) * 0.1, 0.36], [fan * 1.42, 0.290 - abs(x) * 0.1, 0.27 + abs(x) * 0.4]]
        base = spline(mid, 6)
        chains[name] = (base, 'head')
        for k in range(4):
            off = (k - 1.5) * 0.021
            j = [np.array(p) + [off * (1 + 0.5 * i / 5) + 0.010 * math.sin(i * 1.3 + k * 2 + c), 0.008 * ((k + c) % 2) + 0.005 * math.sin(i * 1.7 + k), 0] for i, p in enumerate(mid)]
            j[-1] = j[-1] + np.array([rng.uniform(-0.03, 0.03), rng.uniform(-0.005, 0.02), rng.uniform(-0.09, 0.07)])
            s = lock(j, 0.023 + 0.005 * (k % 2), 0.011, np.array([[x * 0.8, 1, 0.1]] * 2), rng.randrange(8), rings=20, root=0.6, tip=0.8, v=(0.95, 0.0), twist=rng.uniform(-25, 25))
            out.add(chained(s, name, s.t, 5))
    # before the shoulders
    for c, side in ((6, -1), (7, 1)):
        name = f'hair{c}'
        raw = np.array([(0.245, -0.095, 0.20), (0.292, -0.092, 0.05), (0.300, -0.088, -0.10), (0.300, -0.100, -0.24)])
        top = to_her(raw)
        mid = np.vstack([top, [[0.122, -0.022, 0.560], [0.136, -0.070, 0.500], [0.128, -0.112, 0.445], [0.140, -0.128, 0.395]]]) * [side, 1, 1]
        chains[name] = (spline(mid, 6), 'head')
        for k in range(2):
            j = mid + np.array([[side * 0.012 * (k - 0.5) * (1 + i * 0.12), -0.006 * k, 0] for i in range(len(mid))])
            j[-1] += [side * (0.020 if k else -0.004), 0.004, 0.045 * k]
            ups = unit(np.array([[side * 1.0, -0.35, 0]] * 4 + [[side * 0.45, -1, 0]] * 4))
            s = lock(j, 0.0150 - 0.004 * k, 0.0085, ups, 2 + k + c - 6, rings=22, root=0.5, tip=0.75, v=(0.97, 0.0), twist=side * 20)
            out.add(chained(s, name, s.t, 5))
    return out, chains
