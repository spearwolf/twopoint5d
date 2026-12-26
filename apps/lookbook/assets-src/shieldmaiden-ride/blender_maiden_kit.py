"""What the scripts of the shieldmaiden share: meshes as arrays, colours read from a texture, curves, and tubes and
locks along them. Lengths are metres in the space of Blender: she looks along -Y, Z is up, the seat is the origin."""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))


class Shape:
    """Triangles or quads as arrays: places `co`, corners `faces`, a pair of `uv` per corner, `color` and `weights`
    ({bone: share}) per vertex."""

    def __init__(self, co=None, faces=None, uv=None):
        self.co = np.zeros((0, 3)) if co is None else np.asarray(co, float)
        self.faces = [] if faces is None else [tuple(f) for f in faces]
        self.uv = [] if uv is None else list(uv)
        self.color = np.tile([0.0, 0, 0, 1], (len(self.co), 1))
        self.weights = [{} for _ in range(len(self.co))]
        self.normals = None

    def add(self, other):
        n = len(self.co)
        if other.normals is not None or self.normals is not None:
            a = self.normals if self.normals is not None else np.zeros((n, 3))
            b = other.normals if other.normals is not None else np.zeros((len(other.co), 3))
            self.normals = np.vstack([a, b])
        self.co = np.vstack([self.co, other.co])
        self.faces += [tuple(i + n for i in f) for f in other.faces]
        self.uv += other.uv
        self.color = np.vstack([self.color, other.color])
        self.weights += other.weights
        return self

    def paint(self, color):
        self.color = np.tile(np.asarray(color, float), (len(self.co), 1))
        return self

    def bind(self, bone):
        self.weights = [{bone: 1.0} for _ in range(len(self.co))]
        return self

    def moved(self, matrix):
        m = np.array(matrix)
        self.co = self.co @ m[:3, :3].T + m[:3, 3]
        if self.normals is not None:
            self.normals = unit(self.normals @ np.linalg.inv(m[:3, :3]))
        if np.linalg.det(m[:3, :3]) < 0:
            self.faces = [tuple(reversed(f)) for f in self.faces]
            self.uv = [list(reversed(u)) for u in self.uv]
        return self

    def copy(self):
        s = Shape(self.co.copy(), self.faces, [list(u) for u in self.uv])
        s.color, s.weights = self.color.copy(), [dict(w) for w in self.weights]
        s.normals = None if self.normals is None else self.normals.copy()
        return s

    def triangles(self):
        return sum(len(f) - 2 for f in self.faces)

    def to_object(self, name, material=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.co], [], self.faces)
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        if self.uv:
            layer = me.uv_layers.new(name='UVMap')
            layer.data.foreach_set('uv', np.array([c for u in self.uv for c in u], float).ravel())
        layer = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        layer.data.foreach_set('color', self.color.ravel())
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        groups = {}
        for i, w in enumerate(self.weights):
            total = sum(w.values()) or 1
            for bone, share in w.items():
                if share / total > 0.004:
                    groups.setdefault(bone, {}).setdefault(round(share / total, 3), []).append(i)
        for bone in sorted(groups):
            g = o.vertex_groups.new(name=bone)
            for share, ids in groups[bone].items():
                g.add(ids, share, 'REPLACE')
        if material:
            me.materials.append(material)
        if self.normals is not None:
            own = self.normals.copy()
            blank = np.linalg.norm(own, axis=1) < 1e-6
            if blank.any():
                auto = np.empty(len(me.vertices) * 3)
                me.vertex_normals.foreach_get('vector', auto)
                own[blank] = auto.reshape(-1, 3)[blank]
            me.normals_split_custom_set_from_vertices([tuple(n) for n in unit(own)])
        return o


def read_object(o):
    """The mesh of an object as a Shape, in the space of the world."""
    me = o.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    m = np.array(o.matrix_world)
    s = Shape(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3], [tuple(p.vertices) for p in me.polygons])
    if me.uv_layers:
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        s.uv = [[tuple(uv[i]) for i in p.loop_indices] for p in me.polygons]
    return s


class Model:
    """One of the raw models: its triangles, welded, with their uv and the picture on them."""

    def __init__(self, name):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, name))
        new = [o for o in bpy.data.objects if o not in before]
        o = next(x for x in new if x.type == 'MESH')
        s = read_object(o)
        tree = next(m for m in o.data.materials).node_tree
        image = next(n for n in tree.nodes if n.type == 'TEX_IMAGE').image
        w, h = image.size
        px = np.empty(w * h * 4, np.float32)
        image.pixels.foreach_get(px)
        self.picture = px.reshape(h, w, 4)[:, :, :3]
        for x in new:
            bpy.data.objects.remove(x)
        self.tri_uv = np.array(s.uv, float)
        # the file doubles the vertices along the seams of the uv
        key = np.round(s.co, 5)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        self.co = s.co[first]
        self.tris = back.ravel()[np.array(s.faces)]

    def look(self, uv):
        """The colour at `uv`, sRGB."""
        h, w = self.picture.shape[:2]
        x = np.clip((uv[..., 0] % 1) * w - 0.5, 0, w - 1.001)
        y = np.clip((uv[..., 1] % 1) * h - 0.5, 0, h - 1.001)
        i, j = x.astype(int), y.astype(int)
        fx, fy = (x - i)[..., None], (y - j)[..., None]
        p = self.picture
        return (p[j, i] * (1 - fx) + p[j, i + 1] * fx) * (1 - fy) + (p[j + 1, i] * (1 - fx) + p[j + 1, i + 1] * fx) * fy

    def face_colors(self):
        out = np.zeros((len(self.tris), 3))
        for w in ((1 / 3, 1 / 3, 1 / 3), (0.6, 0.2, 0.2), (0.2, 0.6, 0.2), (0.2, 0.2, 0.6)):
            out += self.look((self.tri_uv * np.array(w)[None, :, None]).sum(1)) / 4
        return out

    def bvh(self):
        return BVHTree.FromPolygons([tuple(p) for p in self.co], [tuple(int(i) for i in t) for t in self.tris])


def neighbours(tris):
    """Pairs of faces that share an edge."""
    e = np.sort(np.vstack([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]), axis=1)
    f = np.tile(np.arange(len(tris)), 3)
    order = np.lexsort((e[:, 1], e[:, 0]))
    e, f = e[order], f[order]
    same = (e[1:] == e[:-1]).all(1)
    return np.stack([f[:-1][same], f[1:][same]], 1)


def islands(count, pairs):
    """Labels of what hangs together: `count` things and the pairs of them that touch."""
    parent = np.arange(count)
    a, b = pairs[:, 0], pairs[:, 1]
    while True:
        low = np.minimum(parent[a], parent[b])
        before = parent.copy()
        np.minimum.at(parent, a, low)
        np.minimum.at(parent, b, low)
        parent = parent[parent]
        if (parent == before).all():
            return parent


def edges_of(faces):
    e = np.array([(f[i], f[(i + 1) % len(f)]) for f in faces for i in range(len(f))])
    e.sort(axis=1)
    return np.unique(e, axis=0)


def relax(co, edges, rounds, share=0.5, fixed=None, volume=True):
    """Laplacian smoothing, with Taubin's step back so that nothing shrinks."""
    co = co.copy()
    n = len(co)
    count = np.bincount(edges.ravel(), minlength=n)[:, None]
    for k in range(rounds * (2 if volume else 1)):
        total = np.zeros_like(co)
        np.add.at(total, edges[:, 0], co[edges[:, 1]])
        np.add.at(total, edges[:, 1], co[edges[:, 0]])
        step = share if (k % 2 == 0 or not volume) else -share * 1.03
        move = (total / np.maximum(1, count) - co) * step
        if fixed is not None:
            move *= 1 - fixed[:, None]
        co += move
    return co


def vertex_normals(co, faces):
    n = np.zeros_like(co)
    f = np.array([(q[0], q[1], q[2]) for q in faces] + [(q[0], q[2], q[3]) for q in faces if len(q) == 4])
    c = np.cross(co[f[:, 1]] - co[f[:, 0]], co[f[:, 2]] - co[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], c)
    return unit(n)


# ---- curves ---------------------------------------------------------------------------------------------


def spline(points, count):
    """`count` places on a Catmull-Rom curve through `points`, spaced by its length."""
    p = np.asarray(points, float)
    q = np.vstack([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    fine = []
    for i in range(len(p) - 1):
        for t in np.linspace(0, 1, 24, endpoint=False):
            a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
            fine.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    fine.append(p[-1])
    fine = np.array(fine)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    want = np.linspace(0, s[-1], count)
    return np.stack([np.interp(want, s, fine[:, k]) for k in range(3)], 1)


def frames(points, up):
    """Along a line: the way of it, `up` made square to that, and the side. `up` is one vector or one per place."""
    t = unit(np.gradient(points, axis=0))
    up = np.broadcast_to(np.asarray(up, float), points.shape)
    u = unit(up - t * (up * t).sum(1, keepdims=True))
    return t, u, np.cross(t, u)


def tube(points, radius, up=(0, -1, 0), sides=8, uv=((0, 0), (1, 1)), cap=True, section=None):
    """A tube along `points`. `radius` is a number, one per place, or a pair (across, up) per place. `section` lists
    the outline of its cut as (side, up) in units of the radius; a circle if none is given."""
    points = np.asarray(points, float)
    n = len(points)
    r = np.broadcast_to(np.asarray(radius, float).reshape(-1, 1) if np.ndim(radius) == 1 else np.asarray(radius, float), (n, 2))
    if section is None:
        a = np.arange(sides) / sides * 2 * math.pi
        section = np.stack([np.sin(a), np.cos(a)], 1)
    section = np.asarray(section, float)
    k = len(section)
    _, u, s = frames(points, up)
    co = (points[:, None] + s[:, None] * (section[None, :, :1] * r[:, None, :1]) + u[:, None] * (section[None, :, 1:] * r[:, None, 1:])).reshape(-1, 3)
    (u0, v0), (u1, v1) = uv
    faces, uvs = [], []
    for i in range(n - 1):
        for j in range(k):
            m = (j + 1) % k
            faces.append((i * k + j, i * k + m, (i + 1) * k + m, (i + 1) * k + j))
            a, b = u0 + (u1 - u0) * j / k, u0 + (u1 - u0) * (j + 1) / k
            c, d = v0 + (v1 - v0) * i / (n - 1), v0 + (v1 - v0) * (i + 1) / (n - 1)
            uvs.append([(a, c), (b, c), (b, d), (a, d)])
    shape = Shape(co, faces, uvs)
    if cap:
        for ring, turn in ((0, True), (n - 1, False)):
            ids = [ring * k + j for j in range(k)]
            v = v0 if ring == 0 else v1
            shape.faces.append(tuple(reversed(ids)) if turn else tuple(ids))
            shape.uv.append([((u0 + u1) / 2, v)] * k)
    # wind outwards
    out = np.cross(shape.co[shape.faces[0][1]] - shape.co[shape.faces[0][0]], shape.co[shape.faces[0][2]] - shape.co[shape.faces[0][0]])
    if out @ (shape.co[list(shape.faces[0])].mean(0) - points[:2].mean(0)) < 0:
        shape.faces = [tuple(reversed(f)) for f in shape.faces]
        shape.uv = [list(reversed(q)) for q in shape.uv]
    return shape


def turned(axis, degrees):
    return np.array(Matrix.Rotation(math.radians(degrees), 3, Vector(axis)))
