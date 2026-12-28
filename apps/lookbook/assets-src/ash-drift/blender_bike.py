"""The courier's motorcycle, out of raw/bike.glb: turned to look along +z of the glTF, set on the ground, its wheels cut out
and built anew so that they can turn, and given its lights.

    blender -b --factory-startup --python blender_bike.py -- <directory>
"""

import math
import os
import sys

from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

LENGTH = 2.95
# the raw model looks along -x and is 1.9 long; the hubs and the radius of its wheels, by a circle fitted to their rims
RAW_LENGTH = 1.8993
HUBS = {'wheel_front': (-0.6631, -0.1746), 'wheel_rear': (0.6622, -0.1766)}
RADIUS = 0.2822
BOTTOM = -0.4588
SCALE = LENGTH / RAW_LENGTH


def place(x, y, z):
    """A point of the raw model in the finished one: ahead is -y in Blender, which the export turns into +z."""
    return Vector((-y, x, z - BOTTOM)) * SCALE


def wheel(name, made):
    """A slick on a closed disc: three slots and a volt arc that show how it turns. About x, its hub at the origin."""
    r, half = RADIUS * SCALE, 0.13 * SCALE
    shape = kit.Shape()
    tyre = [
        (0.66 * r, -0.94 * half),
        (0.78 * r, -half),
        (0.9 * r, -0.93 * half),
        (0.965 * r, -0.74 * half),
        (0.993 * r, -0.42 * half),
        (r, 0),
        (0.993 * r, 0.42 * half),
        (0.965 * r, 0.74 * half),
        (0.9 * r, 0.93 * half),
        (0.78 * r, half),
        (0.66 * r, 0.94 * half),
    ]
    shape.lathe(tyre, 56, kit.RUBBER)
    for side in (-1, 1):
        x = lambda share: side * share * half
        shape.lathe([(0.66 * r, x(0.94)), (0.655 * r, x(0.8)), (0.62 * r, x(0.8))], 56, kit.STEEL)
        # the disc in seven flat facets, like the armour of the body
        shape.lathe([(0.62 * r, x(0.8)), (0.6 * r, x(0.9)), (0.2 * r, x(1.02)), (0, x(1.02))], 14, lambda i: kit.GRAPHITE if i else kit.STEEL)
        out = x(1.035)
        # the arc: a third of a turn, painted onto the disc
        for k in range(16):
            a, b = [2.5 + (k + e) / 16 * 2.0 for e in (0, 1)]
            ring = lambda angle, radius, lift: (out + side * lift, math.cos(angle) * radius * r, math.sin(angle) * radius * r)
            shape.face([ring(a, 0.52, 0), ring(b, 0.52, 0), ring(b, 0.575, 0), ring(a, 0.575, 0)], kit.VOLT)
        for k in range(3):
            lean = Matrix.Rotation(0.5, 3, 'X')
            shape.box((x(0.98), (k - 1) * 0.13 * r - 0.03 * r, -0.36 * r), (0.09 * half, 0.026 * r, 0.12 * r), (0.015, 0.015, 0.02), lean)
        for k in range(7):
            a = (k + 0.5) / 7 * math.tau
            shape.box((x(0.95), math.cos(a) * 0.5 * r, math.sin(a) * 0.5 * r), (0.06 * half, 0.014 * r, 0.014 * r), kit.STEEL)
    return shape.object(name, made, smooth=math.radians(32))


def build():
    kit.fresh()
    (body,) = [o for o in kit.load('bike') if o.type == 'MESH']
    picture = kit.picture_of(body)
    turn = Matrix(((0, -SCALE, 0, 0), (SCALE, 0, 0, 0), (0, 0, SCALE, -BOTTOM * SCALE), (0, 0, 0, 1)))
    kit.bake(body, turn)
    body.name = body.data.name = 'body'
    hubs = {name: place(x, 0, z) for name, (x, z) in HUBS.items()}
    r = RADIUS * SCALE

    def of_a_wheel(at):
        for hub in hubs.values():
            away = math.hypot(at.y - hub.y, at.z - hub.z)
            if abs(at.x) < 0.148 * SCALE and away < r * (1.1 if abs(at.x) < 0.11 * SCALE else 1.03):
                return True
        return False

    kit.cut(body, of_a_wheel)
    kit.thin(body, 38000)
    body.data.materials.clear()
    body.data.materials.append(kit.material('painted', picture, 2048))

    plain = kit.material('plain')
    for name, hub in hubs.items():
        wheel(name, plain).location = hub

    # the lights: a bar across the tail and round its corners, a blade across the nose
    tail = kit.Shape()
    tail.box(place(0.83, 0, 0.212), (0.188 * SCALE, 0.006 * SCALE, 0.013 * SCALE), kit.VOLT)
    for side in (-1, 1):
        tail.box(place(0.75, side * 0.186, 0.212), (0.005 * SCALE, 0.07 * SCALE, 0.012 * SCALE), kit.VOLT)
    tail.object('tail_lamp', kit.material('glow_volt'))
    nose = kit.Shape()
    for side in (-1, 1):
        nose.box(place(-0.8, side * 0.085, 0.171), (0.095 * SCALE, 0.012 * SCALE, 0.01 * SCALE), (1, 1, 1), Matrix.Rotation(side * -0.45, 3, 'Z'))
    nose.object('head_lamp', kit.material('glow_white'))


if __name__ == '__main__' and '--' in sys.argv:
    build()
    kit.export(os.path.join(sys.argv[sys.argv.index('--') + 1], 'bike.glb'))
