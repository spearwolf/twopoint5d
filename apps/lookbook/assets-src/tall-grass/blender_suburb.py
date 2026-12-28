"""What stands out of the grass: the two houses and the wagon and the mower out of their raw models, each also as a far form, the
dead tree as a relief of its drawing, and what is built here of boards, tubes and wire: the pole of the line, a stretch of fence, a
swing, a hoop and a letter box. Every thing stands on z = 0 and looks along -y.

    blender -b --factory-startup --python blender_suburb.py -- <directory>
"""

import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stage  # noqa: E402,F401
import kit  # noqa: E402
from relief import drawing, relief  # noqa: E402

WOOD = (0.42, 0.33, 0.24)
GREY_WOOD = (0.5, 0.46, 0.4)
DARK_WOOD = (0.2, 0.15, 0.13)
RUST = (0.55, 0.29, 0.14)
PALE = (0.72, 0.68, 0.58)
INK = (0.07, 0.07, 0.09)

# the raw model, the turn that has it look along -y, its height in metres, the triangles near by and far off, the side of its picture
MODELS = (
    ('cottage', 0, 7.0, 17000, 2600, 2048),
    ('burnt-house', 0, 9.6, 20000, 3200, 2048),
    ('wagon', 90, 1.52, 9000, 1200, 1024),
    ('mower', 90, 1.06, 9000, 0, 1024),
)


def model(name, turn, height, near, far, size):
    obj = next(o for o in kit.load(name) if o.type == 'MESH')
    kit.bake(obj, Matrix.Rotation(math.radians(turn), 4, 'Z'))
    at = kit.points(obj)
    low, high = at.min(axis=0), at.max(axis=0)
    scale = height / (high[2] - low[2])
    middle = Vector(((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]))
    kit.bake(obj, Matrix.Scale(scale, 4) @ Matrix.Translation(-middle))
    picture = kit.picture_of(obj)
    obj.data.materials.clear()
    obj.data.materials.append(kit.material(name, picture, size))
    obj.name = obj.data.name = name
    if far:
        away = obj.copy()
        away.data = obj.data.copy()
        away.name = away.data.name = f'{name}-far'
        bpy.context.scene.collection.objects.link(away)
        kit.thin(away, far)
    kit.thin(obj, near)


def tree():
    rgb, paint = drawing('tree', 1024)
    metre = 11.5 / 1024
    foot = np.nonzero(paint[-40:].max(axis=1) > 0.5)[0].max() + 1024 - 40

    def place(x, y, depth):
        up = (foot - y) * metre
        reach = np.clip((up - 2.5) / 7, 0, 1)
        # the crown of the drawing lies in one plane; its branches go ahead and back in turn
        side = reach * (2.1 * np.sin(x * 0.011 + 0.6) + 0.9 * np.sin(x * 0.027 + y * 0.013))
        return side, 0.055 * np.sqrt(np.maximum(depth - 0.5, 0)), (x - 545) * metre, up, None, None

    relief('tree', rgb, paint, place, 9000, ink=(0.12, 0.09, 0.09))


class Lumber(kit.Shape):
    """Boards and tubes, a little crooked."""

    def __init__(self, seed):
        super().__init__()
        self.dice = random.Random(seed)

    def beam(self, a, b, wide, thick, colour, spread=0.1):
        """A board from `a` to `b`, its broad side along x where it can be."""
        a, b = Vector(a), Vector(b)
        way = b - a
        turn = way.to_track_quat('Z', 'Y').to_matrix()
        tone = self.dice.uniform(1 - spread, 1 + spread)
        self.box((a + b) / 2, (wide / 2, thick / 2, way.length / 2), tuple(c * tone for c in colour), turn)

    def tube(self, points, radius, colour, sides=6):
        """A tube along a line of points."""
        rings = []
        for i, at in enumerate(points):
            way = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
            across = way.orthogonal().normalized()
            up = way.cross(across)
            r = radius[i] if isinstance(radius, (list, tuple)) else radius
            rings.append([Vector(at) + (across * math.cos(k / sides * math.tau) + up * math.sin(k / sides * math.tau)) * r for k in range(sides)])
        for a, b in zip(rings, rings[1:]):
            for k in range(sides):
                self.face([a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]], colour)
        self.face(rings[0][::-1], colour)
        self.face(rings[-1], colour)


def pole(plain):
    s = Lumber(3)
    s.tube([(0, 0, -0.5), (0.03, 0, 3), (0, 0.02, 6), (0.02, 0, 9.2)], [0.19, 0.17, 0.15, 0.13], DARK_WOOD, 8)
    s.beam((-1.35, -0.17, 8.55), (1.35, -0.17, 8.62), 0.2, 0.13, WOOD)
    s.beam((-0.75, -0.13, 7.55), (0.75, -0.13, 7.6), 0.17, 0.11, WOOD)
    for side in (-1, 1):
        s.beam((side * 0.8, -0.14, 8.55), (0, -0.16, 7.9), 0.07, 0.04, DARK_WOOD)
    for x in (-1.2, -0.55, 0.55, 1.2):
        s.lathe([(0, 0), (0.05, 0.0), (0.075, 0.07), (0.045, 0.1), (0.07, 0.15), (0, 0.2)], 7, PALE)
        count = 7 * 5
        turn = Matrix.Translation((x, -0.17, 8.66)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')
        s.vertices[-count * 4 :] = [turn @ v for v in s.vertices[-count * 4 :]]
    # the transformer, a dented drum
    s.tube([(0.36, 0.1, 6.0), (0.37, 0.1, 6.1), (0.37, 0.1, 6.95), (0.35, 0.1, 7.05)], [0.18, 0.24, 0.24, 0.15], (0.32, 0.35, 0.38), 9)
    # a torn wire that hangs from the arm
    s.tube([(-1.2, -0.17, 8.6), (-1.05, -0.3, 7.6), (-0.85, -0.35, 6.4), (-0.95, -0.3, 5.3), (-0.75, -0.25, 4.6)], 0.022, INK, 4)
    s.object('pole', plain, math.radians(40))


def fence(plain):
    """Two and a half metres of pickets along x, some gone, some hanging."""
    s = Lumber(8)
    for z in (0.35, 0.95):
        s.beam((-1.25, 0.03, z), (1.25, 0.03, z + s.dice.uniform(-0.05, 0.05)), 0.09, 0.05, GREY_WOOD)
    s.beam((-1.25, 0.07, -0.2), (-1.23, 0.07, 1.35), 0.12, 0.12, GREY_WOOD)
    for i in range(14):
        x = -1.12 + i * 0.17
        if i in (4, 9, 10):
            continue
        lean = s.dice.uniform(-0.03, 0.03) + (0.24 if i == 8 else 0)
        top = 1.42 + s.dice.uniform(-0.06, 0.05) - (0.35 if i == 11 else 0)
        s.beam((x, -0.01, 0.06), (x + lean, -0.02, top), 0.11, 0.025, PALE, 0.16)
        s.beam((x + lean, -0.02, top), (x + lean * 1.05, -0.02, top + 0.09), 0.055, 0.024, PALE, 0.16)
    s.object('fence', plain)


def swing(plain):
    s = Lumber(5)
    for x in (-1.7, 1.7):
        for y in (-1.05, 1.05):
            s.tube([(x * 1.08, y, -0.2), (x, 0, 2.75)], 0.055, RUST)
        s.tube([(x * 1.035, -0.52, 1.3), (x * 1.035, 0.52, 1.3)], 0.035, RUST)
    s.tube([(-1.85, 0, 2.75), (1.85, 0, 2.72)], 0.065, RUST)
    for x, lean in ((-0.85, 0.12), (0.75, -0.1)):
        s.tube([(x - 0.24, 0, 2.72), (x - 0.22, lean, 0.62)], 0.014, INK, 4)
        s.tube([(x + 0.24, 0, 2.72), (x + 0.22, lean, 0.62)], 0.014, INK, 4)
        s.beam((x - 0.27, lean, 0.62), (x + 0.27, lean, 0.62), 0.04, 0.2, DARK_WOOD)
    s.object('swing', plain, math.radians(50))


def hoop(plain):
    s = Lumber(6)
    s.tube([(0, 0.55, -0.3), (0, 0.5, 2.6), (0, 0.12, 3.3)], 0.07, RUST)
    s.box((0, 0.05, 3.55), (0.85, 0.03, 0.52), PALE)
    s.box((0, 0.0, 3.45), (0.3, 0.03, 0.22), (0.72, 0.2, 0.18))
    s.box((0, -0.01, 3.45), (0.24, 0.035, 0.17), PALE)
    ring = [(math.cos(k / 12 * math.tau) * 0.23, -0.27 + math.sin(k / 12 * math.tau) * 0.23, 3.2 - 0.05 * (k % 12 > 6)) for k in range(13)]
    s.tube(ring, 0.018, RUST, 5)
    s.object('hoop', plain, math.radians(50))


def letterbox(plain):
    s = Lumber(9)
    s.beam((0, 0, -0.2), (0.07, 0.02, 1.32), 0.1, 0.1, GREY_WOOD)
    arch = [(0.13, 0.0)] + [(0.13 * math.cos(a), 0.14 + 0.13 * math.sin(a)) for a in (0, 0.5, 1.05, 1.57, 2.1, 2.64, math.pi)] + [(-0.13, 0.0)]
    at = lambda p, y: (0.07 + p[0], y, 1.32 + p[1])
    for a, b in zip(arch, arch[1:] + arch[:1]):
        s.face([at(a, -0.3), at(b, -0.3), at(b, 0.27), at(a, 0.27)], (0.4, 0.42, 0.44))
    s.face([at(p, 0.27) for p in arch], (0.4, 0.42, 0.44))
    s.face([at(p, -0.24) for p in arch], INK)
    s.beam((0.07, -0.31, 1.31), (0.07, -0.55, 1.12), 0.25, 0.02, (0.36, 0.38, 0.4))
    s.object('letterbox', plain, math.radians(35))


def build():
    for one in MODELS:
        model(*one)
    tree()
    plain = kit.material('plain')
    for part in (pole, fence, swing, hoop, letterbox):
        part(plain)


if __name__ == '__main__' and '--' in sys.argv:
    kit.fresh()
    build()
    kit.export(os.path.join(sys.argv[sys.argv.index('--') + 1], 'suburb.glb'))
