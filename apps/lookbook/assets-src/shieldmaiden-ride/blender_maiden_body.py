"""Armour, sleeves and legs of the shieldmaiden, from the raw models raw/maiden-body.glb (above the belt) and
raw/maiden-legs.glb (below the skirt): cut free, thinned out, put astride, and painted flat.

Two spaces: the raw one of maiden-body.glb, and hers, metres from the seat. Above the belt she stays as modelled, arms
spread, because shoulders bend best from there; the legs are bent into the seat here, once and for all."""
from blender_maiden_kit import *

GOLD, BLUE, LEATHER, FUR, SKIN = range(5)
SCALE = 1.77
# where the raw model has its hips, and where they are above the seat
RAW_HIP, HIP = np.array([0, -0.055, 0.02]), np.array([0, 0, 0.11])
# she is modelled leaning back
UPRIGHT, WAIST = turned((1, 0, 0), 8), np.array([0, -0.045, 0.12])
LEG_SCALE, LEG_SHIFT = 1.1325, np.array([0, -0.06, 0.0104])
MIRROR = np.array([-1, 1, 1])


def hers(p):
    """From the raw space of the body to hers."""
    p = (np.asarray(p, float) - WAIST) @ UPRIGHT.T + WAIST
    return (p - RAW_HIP) * SCALE + HIP


# ---- the joints -------------------------------------------------------------------------------------------

STRETCH = (1.34, 1.48)


def arm_joints():
    s, e, w = (hers(p) for p in ((0.106, 0.0, 0.232), (0.17, 0.002, 0.135), (0.2275, -0.022, 0.084)))
    e2 = s + (e - s) * STRETCH[0]
    return (s, e, w), (s, e2, e2 + (w - e) * STRETCH[1])


ARM_RAW, ARM = arm_joints()
LEG_RAW = [np.array(p) for p in ((0.042, 0.008, 0.008), (0.124, -0.004, -0.207), (0.2095, 0.047, -0.415), (0.222, -0.03, -0.44))]
LEG = [np.array(p) for p in ((0.085, 0.0, 0.11), (0.345, -0.262, -0.105), (0.402, -0.168, -0.535), (0.44, -0.318, -0.535))]
JOINTS = {
    'hips': (0, 0.0, 0.1), 'spine': tuple(hers((0, -0.045, 0.105))), 'chest': tuple(hers((0, -0.02, 0.175))),
    'neck': tuple(hers((0, 0.004, 0.292))), 'head': tuple(hers((0, 0.0, 0.335))),
}


# ---- cutting ----------------------------------------------------------------------------------------------


def classify(colors):
    """What a raw colour is painted on: gold, blue cloth, leather, white fur, skin or hair."""
    high, low = colors.max(1), colors.min(1)
    sat = (high - low) / np.maximum(high, 1e-3)
    r, g, b = colors.T
    d = np.maximum(high - low, 1e-6)
    hue = np.where(high == r, ((g - b) / d) % 6, np.where(high == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    kind = np.full(len(colors), GOLD)
    kind[(high < 0.31) & ((sat < 0.66) | (hue < 27))] = LEATHER
    kind[(hue >= 180) & (hue < 262) & (sat > 0.4)] = BLUE
    kind[(sat < 0.17) & (high > 0.5)] = FUR
    kind[(high > 0.62) & (sat >= 0.17) & (sat < 0.48) & (hue < 46)] = SKIN
    return kind


def vote(kind, pairs, rounds):
    for _ in range(rounds):
        v = np.zeros((len(kind), 5))
        np.add.at(v, (pairs[:, 0], kind[pairs[:, 1]]), 1)
        np.add.at(v, (pairs[:, 1], kind[pairs[:, 0]]), 1)
        v[np.arange(len(kind)), kind] += 1.1
        kind = v.argmax(1)
    return kind


def cut(model, keep):
    """The largest pieces of what is kept, as (places, triangles)."""
    tris = model.tris[keep]
    label = islands(len(tris), neighbours(tris))
    count = np.bincount(label, minlength=len(tris))
    tris = tris[count[label] > 150]
    used, back = np.unique(tris.ravel(), return_inverse=True)
    return model.co[used], patched(back.reshape(-1, 3))


def patched(tris):
    """Closes the small holes that a cut leaves."""
    e = np.vstack([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    have = {tuple(p) for p in e.tolist()}
    ahead = {b: a for a, b in have if (b, a) not in have}
    fans = []
    while ahead:
        start, at = ahead.popitem()
        loop = [start]
        while at != start and at in ahead:
            loop.append(at)
            at = ahead.pop(at)
        if at == start and 3 <= len(loop) <= 26:
            fans += [(loop[0], loop[i], loop[i + 1]) for i in range(1, len(loop) - 1)]
    return np.vstack([tris, np.array(fans)]) if fans else tris


def cut_upper(model):
    kind = vote(classify(model.face_colors()), neighbours(model.tris), 4)
    c = model.co[model.tris].mean(1)
    x, z = np.abs(c[:, 0]), c[:, 2]
    side = np.where(c[:, :1] > 0, 1, -1) * np.array([1.0, 0, 0]) + np.array([0, 1.0, 1.0])
    wrist, elbow = np.array([0.2275, -0.022, 0.084]), np.array([0.17, 0.002, 0.135])
    beyond = ((c * side - wrist) @ unit(wrist - elbow)) > 0.0
    keep = (z > 0.094) | ((x > 0.126) & (z > 0.03))
    keep &= ~((x > 0.17) & beyond)
    keep &= z < 0.318
    # head, hair and plait are the large pieces of that colour, the lights on the gold are small
    def large(k, least):
        ids = np.nonzero(kind == k)[0]
        label = islands(len(ids), neighbours(model.tris[ids]))
        off = np.zeros(len(kind), bool)
        off[ids[np.bincount(label, minlength=len(ids))[label] > least]] = True
        return off
    keep &= ~(large(SKIN, 420) & (x < 0.09) & (z > 0.1))
    keep &= ~((x < 0.062) & (z > 0.3))
    # the fur ahead goes, her throat is free
    keep &= ~(large(FUR, 150) & (c[:, 1] < 0.03) & (x < 0.1) & (z > 0.2))
    keep &= ~((z > 0.262) & (x < 0.035) & (c[:, 1] < 0.02))
    # the standing collars of the shoulder plates are torn where the fur was; new fur lies there
    keep &= z < 0.270
    keep &= ~((z > 0.234 + 0.020 * (x / 0.108) ** 2) & (x < 0.108) & (c[:, 1] < 0.004))
    # the plait hangs free behind her
    keep &= ~((x < 0.05) & (c[:, 1] > 0.045) & (kind == SKIN))
    return cut(model, keep)


def cut_legs(model):
    kind = vote(classify(model.face_colors()), neighbours(model.tris), 4)
    c = model.co[model.tris].mean(1)
    keep = (c[:, 2] < -0.095) & (kind != BLUE) & ~((kind != LEATHER) & (c[:, 2] > -0.12))
    return cut(model, keep)


def thin(co, tris, target):
    me = bpy.data.meshes.new('thin')
    me.from_pydata([tuple(p) for p in co], [], [tuple(int(i) for i in t) for t in tris])
    o = bpy.data.objects.new('thin', me)
    bpy.context.scene.collection.objects.link(o)
    mod = o.modifiers.new('d', 'DECIMATE')
    mod.ratio = min(1, target / len(tris))
    mod.use_collapse_triangulate = True
    done = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    s = read_object(done)
    bpy.data.objects.remove(o)
    return s.co, np.array(s.faces)


# ---- posing -----------------------------------------------------------------------------------------------


def basis(along, front):
    a = unit(along)
    f = unit(front - a * (front @ a))
    return np.stack([np.cross(f, a), f, a], 1)


def leg_transforms():
    """Per bone of the left leg a function from the raw space to hers."""
    out = []
    thigh, shin = LEG[1] - LEG[0], LEG[2] - LEG[1]
    ahead = np.array([0, -1.0, 0])
    fronts = [-shin, thigh, np.array([0.1, 0, 1.0])]
    raw_fronts = [ahead, ahead, np.array([0.0, 0, 1.0])]
    for i in range(3):
        a, b = basis(LEG_RAW[i + 1] - LEG_RAW[i], raw_fronts[i]), basis(LEG[i + 1] - LEG[i], fronts[i])
        size = SCALE * LEG_SCALE
        along = np.linalg.norm(LEG[i + 1] - LEG[i]) / np.linalg.norm(LEG_RAW[i + 1] - LEG_RAW[i]) if i < 2 else size
        m = b @ np.diag([size, size, along]) @ a.T
        out.append((m, LEG_RAW[i], LEG[i]))
    return out


def leg_weights(p):
    """Shares of thigh, shin and foot for places of the left leg, raw."""
    def bend(joint, a, b, width):
        plane = unit(unit(joint - a) + unit(b - joint))
        return smooth(-width, width, (p - joint) @ plane)
    shin = bend(LEG_RAW[1], LEG_RAW[0], LEG_RAW[2], 0.022)
    foot = smooth(0.012, -0.012, p[:, 2] - LEG_RAW[2][2] - 0.35 * (p[:, 1] - LEG_RAW[2][1]) * -1)
    return np.stack([1 - shin, shin * (1 - foot), shin * foot], 1)


def seat_leg(p):
    """Puts places of the left leg astride; also answers their weights."""
    w = leg_weights(p)
    out = np.zeros_like(p)
    for i, (m, a, b) in enumerate(leg_transforms()):
        out += w[:, i : i + 1] * ((p - a) @ m.T + b)
    return out, w


def lengthen(p):
    """The arms were drawn short: both halves grow along themselves. Places in her space, x > 0."""
    out = p.copy()
    s, e, w = ARM_RAW
    for a, b, factor in ((s, e, STRETCH[0]), (e, w, STRETCH[1])):
        d = b - a
        length = np.linalg.norm(d)
        t = np.clip((p - a) @ (d / length), 0, length * 1.3 if factor == STRETCH[1] else length)
        out += np.outer(t * (factor - 1), d / length) * smooth(0.0, 0.03, t)[:, None]
    # and are a little slimmer than drawn, where they are not armour
    for a, b, slim in ((s, s + (e - s) * STRETCH[0], 0.90), (s + (e - s) * STRETCH[0], ARM[2], 0.84)):
        d = unit(b - a)
        t = (out - a) @ d / np.linalg.norm(b - a)
        k = smooth(0.35, 0.8, t) if slim > 0.85 else smooth(-0.35, 0.1, t)
        k = k * (smooth(1.35, 0.9, t) if slim > 0.85 else 1)
        axis = a + np.outer(t * np.linalg.norm(b - a), d)
        out += (axis - out) * ((1 - slim) * k)[:, None]
    return out


def upper_weights(p, raw, kind_of_vertex, plate):
    """Weights of the left half above the belt. `p` in her space with long arms, `raw` before."""
    s, e, w = ARM
    fore = smooth(-0.045, 0.045, (p - e) @ unit(unit(e - s) + unit(w - e)))
    arm = smooth(0.07, 0.105, raw[:, 0] + np.maximum(0, raw[:, 2] - 0.2) * -0.25)
    chest = smooth(0.096, 0.126, raw[:, 2])
    out = []
    for i in range(len(p)):
        if plate[i] == 1:
            low = 0.45 * float(smooth(0.215, 0.185, raw[i, 2]))
            out.append({'pauldron': 1 - low, 'upper_arm': low})
        elif plate[i] == 2:
            out.append({'chest': 1.0})
        elif kind_of_vertex[i] == GOLD and fore[i] > 0.5 and raw[i, 0] > 0.16:
            out.append({'forearm': 1.0})
        else:
            a = arm[i]
            body = 1 - a
            out.append({'chest': body * chest[i], 'spine': body * (1 - chest[i]), 'upper_arm': a * (1 - fore[i]), 'forearm': a * fore[i]})
    return out


# ---- painting ---------------------------------------------------------------------------------------------

SIZE = 2048


def hexed(h):
    return np.array([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)])


PAINT = {
    GOLD: ('#e9b03c', '#b06f1f', '#ffe08a'), BLUE: ('#1f74b8', '#124a86', '#3c95d6'), LEATHER: ('#5b382b', '#33201b', '#7d5140'),
    FUR: ('#eef1f8', '#b9c3dc', '#ffffff'), SKIN: ('#e9b03c', '#b06f1f', '#ffe08a'),
}


def unwrap(shape):
    o = shape.to_object('unwrap')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0012, area_weight=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = read_object(o).uv
    bpy.data.objects.remove(o)
    return np.array(uv, float)


def raster(uv, size):
    """Of every texel under a triangle: its row and column, the triangle and the three shares."""
    rows, cols, tri, shares = [], [], [], []
    px = uv * size - 0.5
    for k, t in enumerate(px):
        lo = np.maximum(0, np.floor(t.min(0) - 0.6)).astype(int)
        hi = np.minimum(size - 1, np.ceil(t.max(0) + 0.6)).astype(int)
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        a, b, c = t
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-9:
            continue
        u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area
        v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area
        w = 1 - u - v
        # half a texel over the edge
        slack = 0.6 * max(np.linalg.norm(b - a), np.linalg.norm(c - b), np.linalg.norm(a - c)) / abs(area)
        ok = (u > -slack) & (v > -slack) & (w > -slack)
        rows.append(y[ok])
        cols.append(x[ok])
        tri.append(np.full(ok.sum(), k))
        shares.append(np.stack([u[ok], v[ok], w[ok]], 1))
    return np.concatenate(rows), np.concatenate(cols), np.concatenate(tri), np.concatenate(shares)


def blur(img, mask, r):
    """A box blur, twice, of what `mask` covers."""
    def box(a, axis):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in range(a.ndim)]), axis=axis)
        n = a.shape[axis]
        return np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis) - np.take(c, np.arange(0, n), axis)
    a, m = img * mask[..., None], mask.astype(float)
    for _ in range(2):
        a, m = box(box(a, 0), 1), box(box(m, 0), 1)
    return a / np.maximum(m, 1e-9)[..., None]


def bleed(img, mask, rounds=24):
    """Paint runs over the edges of the islands; what it does not reach is gold."""
    img, mask = img.copy(), mask.copy()
    for _ in range(rounds):
        total, count = np.zeros_like(img), np.zeros(mask.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            m = np.roll(mask, (dy, dx), (0, 1))
            total += np.roll(img, (dy, dx), (0, 1)) * m[..., None]
            count += m
        new = ~mask & (count > 0)
        img[new] = total[new] / count[new][:, None]
        mask |= new
    img[~mask] = hexed(PAINT[GOLD][0])
    return img


def paint(uv, tris, raw_places, models, which, ornament):
    """The flat base colour. Every texel looks up the raw picture, is told what it is, and gets that one colour, with
    the engraved lines and seams of the picture as darker paint."""
    r, c, t, s = raster(uv, SIZE)
    place = (raw_places[tris[t]] * s[..., None]).sum(1)
    seen = np.zeros((len(r), 3))
    for k, model in enumerate(models):
        ids = np.nonzero(which[t] == k)[0]
        tree = model.bvh()
        uvs = np.zeros((len(ids), 2))
        for n, i in enumerate(ids):
            hit, _, face, _ = tree.find_nearest(place[i])
            a, b, d = model.co[model.tris[face]]
            e, f, g = b - a, d - a, np.array(hit) - a
            ee, ef, ff, ge, gf = e @ e, e @ f, f @ f, g @ e, g @ f
            den = max(1e-18, ee * ff - ef * ef)
            v, w = (ff * ge - ef * gf) / den, (ee * gf - ef * ge) / den
            q = model.tri_uv[face]
            uvs[n] = q[0] * (1 - v - w) + q[1] * v + q[2] * w
        seen[ids] = model.look(uvs)
    mask = np.zeros((SIZE, SIZE), bool)
    mask[r, c] = True
    picture = np.zeros((SIZE, SIZE, 3))
    picture[r, c] = seen
    kind = classify(blur(picture, mask, 1)[r, c])
    # what lies where no such thing can be is what is around it
    x, y, z = np.abs(place[:, 0]), place[:, 1], place[:, 2]
    legs = which[t] == 1
    kind[kind == SKIN] = GOLD
    kind[(kind == FUR) & ((z < 0.22) | (x > 0.085) | legs)] = GOLD
    kind[~legs & (z < 0.2) & (z > 0.142) & (x < 0.066) & (kind == LEATHER) & (y < -0.03)] = GOLD
    kind[~legs & (x < 0.06) & (kind == LEATHER) & (z > 0.15)] = GOLD
    kind[~legs & (kind == BLUE) & (x < 0.08) & (y < -0.045) & (z > 0.205)] = GOLD
    # the plates of the upper arm end in one line
    kind[~legs & (kind == LEATHER) & (x > 0.066) & (z > 0.17)] = GOLD
    kind[~legs & (kind == BLUE) & (x > 0.10) & (x < 0.16) & (z > 0.190)] = GOLD
    kind[~legs & (kind == GOLD) & (x > 0.086) & (x < 0.165) & (z < 0.184) & (z > 0.125)] = BLUE
    fore = (np.stack([x, y, z], 1) - np.array([0.17, 0.002, 0.135])) @ unit(np.array([0.0575, -0.024, -0.051]))
    kind[~legs & (x > 0.165) & (fore > 0.052)] = GOLD
    onehot = np.zeros((SIZE, SIZE, 5))
    onehot[r, c, kind] = 1
    share = blur(onehot, mask, 5)[r, c]
    kind = share.argmax(1)
    light = picture.mean(2, keepdims=True)
    near, wide = blur(light, mask, 1)[r, c, 0], blur(light, mask, 9)[r, c, 0]
    detail = (near - wide) / np.maximum(0.06, wide)
    out = np.zeros((len(r), 3))
    for k, (base, dark, bright) in PAINT.items():
        i = kind == k
        d = detail[i]
        deep = smooth(0.10, 0.34, -d) * (0.75 if k != BLUE else 0.55)
        high = smooth(0.12, 0.4, d) * (0.5 if k == GOLD else 0.25)
        out[i] = hexed(base) * (1 - deep - high)[:, None] + hexed(dark) * deep[:, None] + hexed(bright) * high[:, None]
    # a drawn line where two things meet
    edge = 1 - np.sort(share, 1)[:, -1]
    line = smooth(0.18, 0.5, edge)[:, None] * 0.7
    out = out * (1 - line) + out * np.array([0.36, 0.30, 0.38]) * line
    out = ornament(place, kind, legs, out)
    img = np.zeros((SIZE, SIZE, 3))
    img[r, c] = out
    vertex_kind = np.zeros((len(raw_places), 5))
    for j in range(3):
        np.add.at(vertex_kind, (tris[t, j], kind), s[:, j] ** 2)
    return bleed(img, mask), vertex_kind


def build(ornament):
    """Answers the Shape of the armour with `uv`, `kinds` per vertex, and its picture."""
    body, legs = Model('maiden-body.glb'), Model('maiden-legs.glb')
    uc, ut = cut_upper(body)
    lc, lt = cut_legs(legs)
    uc, ut = thin(uc, ut, 21000)
    lc, lt = thin(lc, lt, 11000)
    print('UPPER', len(ut), 'LEGS', len(lt))
    raw = np.vstack([uc, lc])
    tris = np.vstack([ut, lt + len(uc)])
    which = np.concatenate([np.zeros(len(ut), int), np.ones(len(lt), int)])
    is_leg = np.arange(len(raw)) >= len(uc)
    uv = unwrap(Shape(np.where(is_leg[:, None], raw * LEG_SCALE, raw), tris))
    picture, votes = paint(uv, tris, raw, [body, legs], which, ornament)
    kind = votes.argmax(1)

    # less bosom in the plate, smoother facets
    u = raw[~is_leg].copy()
    push = smooth(0.125, 0.17, u[:, 2]) * smooth(0.275, 0.235, u[:, 2]) * smooth(0.085, 0.06, np.abs(u[:, 0]))
    u[:, 1] += np.maximum(0, -0.066 - u[:, 1]) * 0.42 * push
    edges = edges_of(tris)
    soft = relax(np.vstack([u, raw[is_leg]]), edges, 2)
    u, l = soft[~is_leg], soft[is_leg]

    co = np.zeros_like(raw)
    left = np.where(raw[:, :1] >= 0, 1.0, -1.0) * np.array([1.0, 0, 0]) + np.array([0, 1.0, 1.0])
    up = hers(u) * left[~is_leg]
    long = lengthen(up)
    co[~is_leg] = long * left[~is_leg]
    lp, lw = seat_leg(l * left[is_leg])
    co[is_leg] = lp * left[is_leg]

    # plates move as one: islands of gold, told apart by where they are
    gold = (kind[tris] == GOLD).sum(1) >= 2
    gold &= which == 0
    ids = np.nonzero(gold)[0]
    label = islands(len(ids), neighbours(tris[ids]))
    plate = np.zeros(len(raw), int)
    center = raw[tris].mean(1)
    for k in np.unique(label):
        f = ids[label == k]
        if len(f) < 60:
            continue
        m = np.abs(center[f, 0]).mean(), center[f, 2].mean(), np.abs(center[f, 0]).max(), len(f)
        print('PLATE', np.round(m, 3), 'x', center[f, 0].min().round(3), center[f, 0].max().round(3), 'z', center[f, 2].min().round(3), center[f, 2].max().round(3))
    ax, z = np.abs(raw[:, 0]), raw[:, 2]
    line = 0.079 - np.clip(z - 0.22, 0, 1) * 0.12
    g = (kind == GOLD) & ~is_leg
    plate[g & (ax > line) & (z > 0.155)] = 1
    plate[g & (ax <= line) & (z > 0.125)] = 2
    plate[(kind == FUR) & ~is_leg] = 2
    weights = upper_weights(long, np.abs(raw[~is_leg]) * [1, 0, 0] + raw[~is_leg] * [0, 1, 1], kind[~is_leg], plate[~is_leg])
    side = np.where(raw[:, 0] >= 0, '_l', '_r')
    both = {'chest', 'spine', 'hips'}
    shape = Shape(co, tris, [[tuple(q) for q in t] for t in uv])
    named = [{(b if b in both else b + side[i]): v for b, v in w.items() if v > 0.003} for i, w in enumerate(weights)]
    # near the middle of the shin the plates are stiff, the leather bends
    named += [{b + side[len(uc) + i]: v for b, v in zip(('thigh', 'shin', 'foot'), w) if v > 0.003} for i, w in enumerate(lw)]
    shape.weights = named
    metal, fur = (kind == GOLD).astype(float), (kind == FUR).astype(float)
    shape.color = np.stack([metal, fur, np.zeros(len(kind)), np.ones(len(kind))], 1)
    n = vertex_normals(co, shape.faces)
    # flat faces of the plates stay flat, the dents of the raw model go
    for _ in range(9):
        a, b = edges[:, 0], edges[:, 1]
        near = smooth(0.74, 0.92, (n[a] * n[b]).sum(1))[:, None]
        total = n * 1.0
        np.add.at(total, a, n[b] * near * 0.5)
        np.add.at(total, b, n[a] * near * 0.5)
        n = unit(total)
    shape.normals = n
    return shape, picture, dict(raw=raw, kind=kind, is_leg=is_leg)
