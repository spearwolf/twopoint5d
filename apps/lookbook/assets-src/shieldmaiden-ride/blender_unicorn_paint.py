"""The paint of the coat: worked out for every pixel from the place it has on the body, not from any light."""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from blender_unicorn_body import coords, smooth
from blender_unicorn_rig import relax

SIZE = 2048


def rgb(hex_color):
    return np.array([int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[..., None]


def normals(mesh):
    n = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('normal', n)
    return n.reshape(-1, 3)


def hollows(mesh):
    """How deep a vertex lies below its surroundings, at two sizes, 0 to 1."""
    co, n = coords(mesh), normals(mesh)
    out = np.zeros(len(co))
    for times, depth in ((14, 0.004), (70, 0.012)):
        d = ((relax(mesh, co, times, 0.6) - co) * n).sum(1)
        out = np.maximum(out, np.clip(d / depth, 0, 1))
    return relax(mesh, out[:, None], 3, 0.5)[:, 0]


def openness(mesh, rays=40, reach=0.35):
    """The share of the sky over a vertex the body leaves free."""
    co, n = coords(mesh), normals(mesh)
    tree = BVHTree.FromPolygons(co.tolist(), [p.vertices[:] for p in mesh.polygons])
    # evenly spread over the half sphere, by the cosine
    around = []
    for i in range(rays):
        r, a = math.sqrt((i + 0.5) / rays), i * 2.399963
        around.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    out = np.empty(len(co))
    for i, (p, up) in enumerate(zip(co, n)):
        up = Vector(up)
        side = up.orthogonal().normalized()
        other = up.cross(side)
        start = Vector(p) + up * 0.002
        free = sum(tree.ray_cast(start, side * x + other * y + up * z, reach)[0] is None for x, y, z in around)
        out[i] = free / rays
    return relax(mesh, out[:, None], 2, 0.5)[:, 0]


def rasterized(mesh, values, size=SIZE):
    """Values of the vertices spread over the picture by the UVs; the last column says where something is."""
    out = np.zeros((size, size, values.shape[1] + 1), np.float32)
    uv = np.empty(len(mesh.loops) * 2)
    mesh.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2) * size - 0.5
    for p in mesh.polygons:
        if p.center.x < 0:
            continue
        loops = list(p.loop_indices)
        for k in range(1, len(loops) - 1):
            tri = [loops[0], loops[k], loops[k + 1]]
            a, b, c = uv[tri]
            area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(area) < 1e-9:
                continue
            x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
            x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(size, x1), min(size, y1)
            xs, ys = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
            u = ((xs - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (ys - a[1])) / area
            v = ((b[0] - a[0]) * (ys - a[1]) - (xs - a[0]) * (b[1] - a[1])) / area
            w = 1 - u - v
            inside = (u > -0.02) & (v > -0.02) & (w > -0.02)
            if not inside.any():
                continue
            i, j, k3 = (mesh.loops[t].vertex_index for t in tri)
            out[ys[inside], xs[inside], :-1] = np.outer(w[inside], values[i]) + np.outer(u[inside], values[j]) + np.outer(v[inside], values[k3])
            out[ys[inside], xs[inside], -1] = 1
    return out


def spread(picture, known, times=10):
    """Lets the colours run over the edges of their islands."""
    picture, known = picture.copy(), known.copy()
    for _ in range(times):
        total, count = np.zeros_like(picture), np.zeros(known.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            total += np.roll(picture * known[..., None], (dy, dx), (0, 1))
            count += np.roll(known, (dy, dx), (0, 1))
        new = (known == 0) & (count > 0)
        picture[new] = total[new] / count[new][:, None]
        known[new] = 1
    return picture


COAT, HOLLOW, ROSE, DEEP_ROSE = rgb('#fbf6f3'), rgb('#cdbde8'), rgb('#f4b3bf'), rgb('#a65570')
GOLD, GOLD_DARK, GOLD_LIGHT = rgb('#eab13a'), rgb('#a8641c'), rgb('#ffe08a')
# the coronets: the height of the edge of the hoof at the heel and how it climbs to the toe, from where
CORONET = {'f': (0.605, 0.048, 0.40), 'b': (-0.735, 0.058, 0.32)}
NOSTRIL = (0.075, 1.462, 1.683)
# the mouth from its corner to the front, in the side view
LIPS = ((1.368, 1.655), (1.462, 1.607))


def soft_normals(mesh, times=5):
    """The normals of a smoother body: a cel shader draws every dent of the raw model as a splash of shadow."""
    co = coords(mesh)
    soft = mesh.copy()
    soft.vertices.foreach_set('co', relax(mesh, co, times, 0.5).ravel())
    soft.update()
    return normals(soft)


def hoof_share(ahead, up):
    """Above 0 on the hoof, in metres below its edge."""
    out = np.full(np.shape(ahead), -1.0)
    for start, height, climb in CORONET.values():
        near = (ahead > start - 0.1) & (ahead < start + 0.35)
        out = np.where(near, height + (ahead - start) * climb - up, out)
    return out


def segment(y, z, a, b):
    """The distance of points to a line from a to b in the side view."""
    d = np.array(b) - np.array(a)
    t = np.clip(((y - a[0]) * d[0] + (z - a[1]) * d[1]) / (d @ d), 0, 1)
    return np.hypot(y - a[0] - t * d[0], z - a[1] - t * d[1]), t


def coat(mesh, eye):
    """The picture of the body and the vertex colours: metal, hair, skin and the width of the ink."""
    hollow, sky = hollows(mesh), openness(mesh)
    co, n = coords(mesh), normals(mesh)
    data = rasterized(mesh, np.column_stack([co, n, hollow, sky]))
    x, ahead, up = np.abs(data[..., 0]), -data[..., 1], data[..., 2]
    deep, free, known = data[..., 6], data[..., 7], data[..., 8]
    forward = -data[..., 4]
    out = np.broadcast_to(COAT, (*x.shape, 3)).astype(np.float32)
    out = mix(out, HOLLOW, 0.55 * smooth(0.12, 0.9, deep) + 0.18 * (1 - smooth(0.25, 0.7, free)))
    # the muzzle, the nostrils, the lips
    nose = np.sqrt((ahead - 1.485) ** 2 + (up - 1.645) ** 2)
    out = mix(out, ROSE, 0.72 * (1 - smooth(0.03, 0.17, nose)))
    lips, along = segment(ahead, up, *LIPS)
    out = mix(out, DEEP_ROSE, 0.8 * (1 - smooth(0.0016, 0.0042, lips * (1 + 0.8 * along))) * (ahead > 1.3))
    d = np.sqrt((x - NOSTRIL[0]) ** 2 + ((ahead - NOSTRIL[1]) / 1.0) ** 2 + (up - NOSTRIL[2]) ** 2)
    out = mix(out, DEEP_ROSE, (1 - smooth(0.024, 0.034, d)) * smooth(0.05, 0.4, np.maximum(deep, 1 - free * 1.15)))
    # the ears within
    ear = smooth(2.06, 2.10, up) * smooth(0.02, 0.035, x) * (1 - smooth(0.42, 0.72, free)) * smooth(-0.2, 0.2, forward)
    out = mix(out, ROSE, 0.95 * ear)
    out = mix(out, rgb('#d9808f'), 0.7 * ear * (1 - smooth(0.15, 0.4, free)))
    # a breath of rose and lilac around the eye
    d = np.sqrt((ahead - eye[1]) ** 2 / 1.7 + (up - eye[2]) ** 2)
    out = mix(out, rgb('#e8b4d2'), 0.55 * (1 - smooth(0.035, 0.085, d)) * smooth(0.045, 0.095, x) * (ahead > 1.0) * (up > 1.7))
    # the hooves are golden
    under = hoof_share(ahead, up)
    hoof = smooth(-0.002, 0.002, under) * (up < 0.14)
    share = np.clip(under / 0.085, 0, 1)
    gold = mix(np.broadcast_to(GOLD, out.shape), GOLD_LIGHT, 0.8 * (1 - smooth(0.0, 0.5, np.abs(share - 0.32) / 0.3)))
    gold = mix(gold, GOLD_DARK, 0.75 * smooth(0.72, 1.0, share) + 0.8 * (1 - smooth(0.0, 0.07, share)))
    # two engraved rings
    for ring in (0.16, 0.24):
        gold = mix(gold, GOLD_DARK, 0.7 * (1 - smooth(0.008, 0.02, np.abs(share - ring))))
    out = np.where(hoof[..., None] > 0, mix(out, gold, 1) * hoof[..., None] + out * (1 - hoof[..., None]), out)
    picture = spread(out, known)

    ahead, up, x = -co[:, 1], co[:, 2], np.abs(co[:, 0])
    metal = (hoof_share(ahead, up) > 0) & (up < 0.14)
    nose = np.sqrt((ahead - 1.485) ** 2 + (up - 1.645) ** 2)
    skin = np.maximum(1 - smooth(0.05, 0.15, nose), smooth(2.06, 2.1, up) * (1 - smooth(0.42, 0.72, sky)) * (x > 0.02))
    ink = np.where(ahead > 1.0, 0.7, 1.0)
    return picture, np.column_stack([metal, np.zeros(len(co)), skin, ink])


def swatches(picture):
    """The lowest eighth: the horn from 0 to 0.5 with its spiral along v, then plain coat and the feathers of the fetlocks."""
    size = picture.shape[0]
    high = int(size * 0.12)
    v = (np.arange(high) + 0.5) / high
    u = (np.arange(size) + 0.5) / size
    turn = (v[:, None] + 0 * u[None, :]).astype(np.float32)
    along = np.clip(u / 0.5, 0, 1)[None, :] + 0 * turn
    # v runs once over a coil: a dark groove, a light back
    horn = mix(mix(np.broadcast_to(GOLD_DARK, (high, size, 3)), GOLD, smooth(0.02, 0.22, turn)), GOLD_LIGHT, 0.9 * smooth(0.35, 0.55, turn) * (1 - smooth(0.7, 0.85, turn)))
    horn = mix(horn, GOLD_DARK, 0.9 * smooth(0.9, 0.99, turn))
    horn = mix(horn, rgb('#fff3cf'), 0.45 * smooth(0.55, 1.0, along))
    feather = mix(np.broadcast_to(HOLLOW, (high, size, 3)), COAT, smooth(0.0, 0.45, turn))
    strand = 0.5 + 0.5 * np.sin(u * size / 5.0)[None, :]
    feather = mix(feather, HOLLOW, 0.35 * (strand > 0.86) + 0 * turn)
    picture[:high] = np.where((u < 0.5)[None, :, None], horn, np.where((u < 0.75)[None, :, None], feather, COAT))
    return picture
