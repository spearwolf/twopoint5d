"""The tack: blanket, saddle, girth, breast strap, bridle and reins, laid on the body and skinned as the skin below."""
import math

from mathutils import Vector
from mathutils.kdtree import KDTree

from blender_unicorn_body import smooth
from blender_unicorn_parts import lerp, spline
from blender_unicorn_rig import at

# where things are in tack.png, 2048 pixels square, (left, top, right, bottom)
CLOTH, SEAT = (0, 0, 2048, 1152), (1024, 1472, 2048, 2048)
STRAP, BAND = (0, 1184, 2048, 1280), (0, 1312, 2048, 1440)
SWATCH = {'gold': (64, 1536), 'gold-dark': (192, 1536), 'gold-light': (320, 1536), 'leather': (448, 1536), 'leather-dark': (576, 1536),
          'wood': (704, 1536), 'blue': (832, 1536), 'gem': (64, 1700), 'fringe': (192, 1700)}
METAL, CLOTHLIKE = (1, 0, 0, 0.8), (0, 0, 0, 1)

# where the reins end: ahead of the saddle, where the rider's hands hold them
REINS = at(0, 0.47, 1.74)


def place(box, u, v):
    """A point of a box of the picture, v from its top."""
    x, y = lerp(box[0], box[2], u), lerp(box[1], box[3], v)
    return x / 2048, 1 - y / 2048


def swatch(name):
    x, y = SWATCH[name]
    return x / 2048, 1 - y / 2048


class Wearer:
    """The body as something to lay straps on."""

    def __init__(self, tree, points, names, weights):
        self.tree, self.names, self.table = tree, names, weights
        self.near = KDTree(len(points))
        for i, p in enumerate(points):
            self.near.insert(Vector(p), i)
        self.near.balance()

    def weights(self, p):
        """What the skin next to a point goes with."""
        out, total = {}, 0
        for _, i, d in self.near.find_n(p, 4):
            share = 1 / (d + 0.004)
            total += share
            for name, w in zip(self.names, self.table[i]):
                if w > 0.002:
                    out[name] = out.get(name, 0) + w * share
        return {name: w / total for name, w in out.items()}

    def around(self, ahead, angle, lift=0.0, up=1.14):
        """The skin of the trunk seen from its axis, `angle` from the back, 90 on the left; and the way out."""
        a = math.radians(angle)
        way = Vector((math.sin(a), 0, math.cos(a)))
        axis = at(0, ahead, up)
        hit, normal, _, _ = self.tree.ray_cast(axis + way * 1.2, -way)
        normal = (normal + way).normalized()
        return hit + normal * lift, normal

    def onto(self, p, lift):
        near, normal, _, _ = self.tree.find_nearest(p)
        return near + normal * lift, normal


def strap(kit, wearer, points, normals, width, thick, box, repeat=2.0, closed=False, weigh=None, color=CLOTHLIKE, shift=0.0):
    """A flat band along points, its back to the skin. `repeat` is how much of its box a metre takes."""
    rows, places, length = [], [], shift
    n = len(points)
    kit.color = color
    for i, (p, out) in enumerate(zip(points, normals)):
        before, after = points[i - 1] if i or closed else p, points[(i + 1) % n] if i < n - 1 or closed else p
        way = (after - before).normalized()
        across = way.cross(out).normalized()
        out = across.cross(way).normalized()
        if i:
            length += (p - points[i - 1]).length
        w = weigh(i / (n - 1)) if weigh else wearer.weights(p)
        rows.append([kit.vertex(p + across * x * width / 2 + out * y * thick, w) for x, y in ((-1, 0), (-1, 0.8), (-0.6, 1), (0.6, 1), (1, 0.8), (1, 0))])
        places.append(length * repeat)
    if closed:
        rows.append(rows[0])
        places.append((length + (points[0] - points[-1]).length) * repeat)
    v = (0.98, 0.96, 0.84, 0.16, 0.04, 0.02, 0.98)
    kit.grid(rows, lambda i, j: place(box, places[i], v[j]), closed=True)
    if not closed:
        kit.face(rows[0][::-1], [place(box, 0, 0.9)] * 6)
        kit.face(rows[-1], [place(box, 0, 0.9)] * 6)


def disc(kit, center, out, up, radius, weight, height=0.012, gem=0.5, sides=14, stretch=1.0):
    """A golden boss with a blue stone."""
    out = out.normalized()
    up = (up - out * up.dot(out)).normalized()
    side = up.cross(out)

    def rows(profile, uv):
        ring = [[kit.vertex(center + (side * math.cos(a) + up * math.sin(a) * stretch) * r + out * h, weight) for a in (2 * math.pi * k / sides for k in range(sides))] for r, h in profile]
        kit.grid(ring, lambda i, j: uv(i), closed=True)
        kit.face(ring[-1], [uv(len(profile) - 1)] * sides)

    kit.color = METAL
    names = ['gold-dark', 'gold', 'gold-light', 'gold-dark', 'gold-dark']
    rows([(radius, -0.004), (radius, height * 0.5), (radius * 0.86, height), (radius * (gem + 0.08), height * 0.75), (radius * gem, height * 0.6)], lambda i: swatch(names[i]))
    kit.color = (1, 0, 0, 0)
    x, y = SWATCH['gem']
    # the stone shades from its lower edge to a light at the top; `i` runs from the rim to the middle
    rows([(radius * gem, height * 0.6), (radius * gem * 0.9, height * 1.25), (radius * gem * 0.45, height * 1.7)], lambda i: ((x - 40 + 40 * i) / 2048, 1 - y / 2048))


def tassel(kit, top, down, out, length, weight):
    kit.color = METAL
    kit.ball(top, 0.0115, swatch('gold'), 5, 8, weight)
    kit.color = (0, 0, 0, 0.5)
    side = down.cross(out).normalized()
    rows = []
    for t, r in ((0.0, 0.006), (0.12, 0.010), (0.45, 0.0135), (0.92, 0.0165), (1.0, 0.012)):
        rows.append([kit.vertex(top + down * (0.006 + length * t) + (side * math.cos(a) + out * math.sin(a) * 0.8) * r, weight) for a in (2 * math.pi * k / 7 for k in range(7))])
    x, y = SWATCH['fringe']
    kit.grid(rows, lambda i, j: ((x - 40 + 80 * (j / 7)) / 2048, 1 - (y - 50 + 100 * i / 4) / 2048), closed=True, flip=True)
    kit.face(rows[-1][::-1], [swatch('fringe')] * 7)


FRONT, BACK = 0.44, -0.33


def blanket(kit, wearer):
    """The blue cloth with its border of knots, longer to the back corner."""
    along, across = 22, 44
    drop = lambda t: 70 + 22 * float(smooth(0.1, 1.0, t)) + 3 * math.sin(math.pi * t)
    kit.color = CLOTHLIKE
    rows, inner = [], []
    for i in range(along + 1):
        t = i / along
        row, under = [], []
        for j in range(across + 1):
            s = -1 + 2 * j / across
            # the front edge leans back as it falls, to leave the shoulder free
            ahead = lerp(FRONT, BACK, t) - 0.055 * abs(s) ** 1.5 * (1 - t) - 0.03 * abs(s) * t
            p, normal = wearer.around(ahead, s * drop(t), 0.017)
            w = wearer.weights(p)
            row.append(kit.vertex(p, w))
            under.append(kit.vertex(p - normal * 0.013, w))
        rows.append(row)
        inner.append(under)
    uv = lambda i, j: place(CLOTH, j / across, i / along)
    kit.grid(rows, uv)
    edge = [(r[0], q[0]) for r, q in zip(rows, inner)]
    gold = lambda i, j: swatch('gold-dark')
    kit.color = CLOTHLIKE
    kit.grid([[a for a, _ in edge], [b for _, b in edge]], gold)
    kit.grid([[r[-1] for r in rows], [q[-1] for q in inner]], gold, flip=True)
    kit.grid([rows[0], inner[0]], gold, flip=True)
    kit.grid([rows[-1], inner[-1]], gold)
    # a golden cord along the lower edges, with tassels
    for sign in (1, -1):
        points = []
        for i in range(along * 2 + 1):
            t = i / along / 2
            ahead = lerp(FRONT, BACK, t) - 0.055 * (1 - t) - 0.03 * t
            points.append(wearer.around(ahead, sign * (drop(t) + 0.6), 0.016))
        kit.color = METAL
        kit.tube([p for p, _ in points], 0.0075, 6, lambda t, a: swatch('gold-light' if int(t * 90) % 2 else 'gold'), up=Vector((1, 0, 0)), weight=lambda t, points=points: wearer.weights(points[round(t * (len(points) - 1))][0]))
        for k in range(10):
            p, normal = points[round((k + 0.5) / 10 * (len(points) - 1))]
            tassel(kit, p + Vector((0, 0, -0.012)), Vector((0.10 * sign, 0, -1)).normalized(), normal, 0.075, wearer.weights(p))


def saddle(kit, wearer):
    """A norse saddle: a leather seat between two carved bows, with flaps for the legs."""
    ride = {'spine2': 1}
    low = 1.555
    front, back = 0.375, -0.125
    kit.color, kit.weight = CLOTHLIKE, ride

    def top(t):
        """The height of the middle of the seat, from the front bow to the back one."""
        return low + 0.052 * float(smooth(0.42, 0.0, t)) + 0.070 * float(smooth(0.55, 1.0, t))

    along, across = 16, 20
    # the flaps under the legs
    for sign in (1, -1):
        rows, under = [], []
        for i in range(11):
            t = i / 10
            row, back_row = [], []
            for j in range(9):
                u = j / 8
                ahead = lerp(0.335, -0.045, t) - 0.03 * u + 0.035 * math.sin(math.pi * u) * (1 - 2 * t)
                bottom = 72 * (1 - 0.16 * abs(2 * t - 1) ** 3)
                p, normal = wearer.around(ahead, sign * lerp(20, bottom, u), 0.034)
                row.append(kit.vertex(p + normal * 0.012))
                back_row.append(kit.vertex(p - normal * 0.006))
            rows.append(row)
            under.append(back_row)
        uv = lambda i, j: place(SEAT, 0.52 + 0.46 * i / 10, 0.04 + 0.92 * j / 8)
        kit.grid(rows, uv, flip=sign < 0)
        rim = lambda i, j: swatch('leather-dark')
        kit.grid([rows[0], under[0]], rim, flip=sign > 0)
        kit.grid([rows[-1], under[-1]], rim, flip=sign < 0)
        kit.grid([[r[-1] for r in rows], [q[-1] for q in under]], rim, flip=sign > 0)
    # the seat
    rows = []
    for i in range(along + 1):
        t = i / along
        row = []
        for j in range(across + 1):
            s = -1 + 2 * j / across
            wide = 46 - 8 * math.sin(math.pi * t)
            p, _ = wearer.around(lerp(front, back, t), s * wide, 0.030)
            crown = Vector((p.x, p.y, top(t)))
            # full on top, down to the flaps at the sides
            full = (1 - abs(s) ** 2.6) ** 0.75 if abs(s) < 1 else 0
            row.append(kit.vertex(p.lerp(Vector((p.x * (1 + 0.10 * full), p.y, crown.z - 0.05 * s * s)), full)))
        rows.append(row)
    kit.grid(rows, lambda i, j: place(SEAT, 0.02 + 0.46 * i / along, 0.04 + 0.92 * j / across))
    # the bows
    for ahead, height, lean, half, thick in ((front + 0.012, 0.150, 0.10, 58, 0.046), (back - 0.012, 0.165, -0.16, 62, 0.046)):
        sides, profile = 26, []
        for j in range(sides + 1):
            s = -1 + 2 * j / sides
            foot, _ = wearer.around(ahead, s * half, 0.024)
            # a round head on sloping shoulders
            rise = height * (0.60 * math.exp(-((s / 0.30) ** 2)) + 0.40 * (1 - abs(s) ** 1.8)) + 0.03
            up = Vector((s * 0.35, -lean, 1)).normalized()
            profile.append((foot, foot + up * rise * (1 if abs(s) < 1 else 0.9)))
        ring = []
        for foot, head in profile:
            half_way = foot.lerp(head, 0.55)
            y = Vector((0, thick / 2, 0))
            ring.append([kit.vertex(foot - y), kit.vertex(half_way - y * 1.05), kit.vertex(head - y * 0.8), kit.vertex(head + y * 0.8), kit.vertex(half_way + y * 1.05), kit.vertex(foot + y)])
        kit.color = CLOTHLIKE
        kit.grid(ring, lambda i, j: swatch('wood'), closed=True, flip=True)
        kit.face(ring[0], [swatch('wood')] * 6)
        kit.face(ring[-1][::-1], [swatch('wood')] * 6)
        kit.color = METAL
        kit.tube([head for _, head in profile], lambda t: 0.0165 - 0.004 * abs(2 * t - 1), 8, lambda t, a: swatch('gold-light' if 0.1 < a < 0.4 else 'gold'), up=Vector((0, 1, 0)))
        # a line of gold within, and its stone
        out = Vector((0, -1 if lean > 0 else 1, 0.08))
        inlay = [foot.lerp(head, 0.62) + out * (thick * 0.54) for foot, head in profile[4:-4]]
        kit.tube(inlay, 0.0065, 6, lambda t, a: swatch('gold'), up=out)
        foot, head = profile[sides // 2]
        disc(kit, foot.lerp(head, 0.72) + out * (thick * 0.50), out, Vector((0, 0, 1)), 0.036, ride, 0.016, 0.62)
        for sign in (0.0, 1.0):
            kit.color = METAL
            kit.ball(profile[round(sign * sides)][0].lerp(profile[round(sign * sides)][1], 0.6), 0.030, swatch('gold'), 6, 9, ride)


def girth(kit, wearer):
    for ahead, width in ((0.315, 0.075),):
        ring = [wearer.around(ahead + 0.02 * math.cos(math.radians(a)), a, 0.004) for a in range(64, 297, 8)]
        strap(kit, wearer, [p for p, _ in ring], [n for _, n in ring], width, 0.011, STRAP, 1.4)
        for sign in (1, -1):
            p, normal = wearer.around(ahead, sign * 97, 0.013)
            disc(kit, p, normal, Vector((0, 0, 1)), 0.036, wearer.weights(p), 0.012, 0.45, 4)


def breast(kit, wearer):
    """The band across the breast with its medallion."""
    points, normals = [], []
    for i in range(45):
        s = -1 + 2 * i / 44
        a = s * math.radians(128)
        way = Vector((math.sin(a), -math.cos(a), 0))
        up = lerp(1.155, 1.34, abs(s) ** 1.6)
        hit, normal, _, _ = wearer.tree.ray_cast(at(0, 0.60, up) + way * 1.0, -way)
        points.append(hit + normal * 0.004)
        normals.append(normal)
    # a band spans the hollows
    for _ in range(6):
        points = points[:1] + [b if (b - (a + c) / 2).dot(n) > 0 else b.lerp((a + c) / 2, 0.8) for a, b, c, n in zip(points, points[1:], points[2:], normals[1:])] + points[-1:]
    strap(kit, wearer, points, normals, 0.062, 0.012, BAND, 1.25)
    middle = points[22] + normals[22] * 0.012
    w = wearer.weights(points[22])
    disc(kit, middle, normals[22], Vector((0, 0, 1)), 0.062, w, 0.020, 0.52, 20)
    for k in (-1, 0, 1):
        tassel(kit, middle + Vector((0.034 * k, -0.012, -0.056 + 0.010 * abs(k))), Vector((0.12 * k, 0.05, -1)).normalized(), normals[22], 0.085, w)
    for i in (9, 15, 29, 35):
        disc(kit, points[i] + normals[i] * 0.011, normals[i], Vector((0, 0, 1)), 0.026, wearer.weights(points[i]), 0.011, 0.5, 12)
        tassel(kit, points[i] + normals[i] * 0.016 + Vector((0, 0, -0.036)), Vector((0, 0, -1)), normals[i], 0.06, wearer.weights(points[i]))


HEAD_AXIS = (at(0, 1.10, 1.93), at(0, 1.42, 1.66))


def bridle(kit, wearer):
    way = (HEAD_AXIS[1] - HEAD_AXIS[0]).normalized()
    front = Vector((1, 0, 0)).cross(way).normalized()
    if front.y > 0:
        front.negate()
    head = {'head': 1}

    def ring(share, angles, lift, slant=0.0):
        """Around the head at a share of its length; 0 is the bridge of the nose, 90 the left."""
        out = []
        for a in angles:
            r = math.radians(a)
            d = front * math.cos(r) + Vector((1, 0, 0)) * math.sin(r)
            axis = HEAD_AXIS[0].lerp(HEAD_AXIS[1], share + slant * math.cos(r))
            hit, normal, _, _ = wearer.tree.ray_cast(axis + d * 0.5, -d)
            out.append((hit + normal * lift, (normal + d * 0.5).normalized()))
        return out

    def on(points, count=22, lift=0.003):
        return [wearer.onto(spline(points, i / count), lift) for i in range(count + 1)]

    lay = lambda row, width, box=STRAP, closed=False, thick=0.007: strap(kit, wearer, [p for p, _ in row], [n for _, n in row], width, thick, box, 2.6, closed, lambda t: head, (0, 0, 0, 0.7))
    lay(ring(0.70, range(0, 360, 12), 0.003), 0.030, BAND, True)
    # the way up the cheek, behind the eye and the ear, over the poll
    side = lambda sign, points: [at(x * sign, a, z) for x, a, z in points]
    for sign in (1, -1):
        lay(on(side(sign, [(0.10, 1.318, 1.735), (0.13, 1.225, 1.80), (0.14, 1.15, 1.90), (0.125, 1.128, 2.00), (0.105, 1.115, 2.06)])), 0.024)
        p, normal = wearer.onto(at(0.13 * sign, 1.14, 1.985), 0.008)
        disc(kit, p, normal, Vector((0, 0, 1)), 0.025, head, 0.012, 0.55, 14)
        p, normal = ring(0.70, [90 * sign], 0.009)[0]
        disc(kit, p, normal, Vector((0, 0, 1)), 0.022, head, 0.010, 0.5, 12)
        # the ring of the bit at the corner of the mouth
        p, normal = wearer.onto(at(0.08 * sign, 1.362, 1.652), 0.008)
        tangent = Vector((0, 0, 1)) - normal * normal.z
        tangent.normalize()
        other = tangent.cross(normal)
        kit.color, kit.weight = METAL, head
        kit.tube([p + (tangent * math.cos(a) + other * math.sin(a)) * 0.026 for a in (2 * math.pi * k / 18 for k in range(18))], 0.0052, 6, lambda t, a: swatch('gold-light' if a < 0.5 else 'gold'), up=normal, closed=True)
        lay(on([p + normal * 0.0, *side(sign, [(0.09, 1.345, 1.69), (0.10, 1.322, 1.732)])], 6), 0.018)
    # the band over the brow, behind the horn
    lay(on([at(0.13, 1.14, 1.985), at(0.09, 1.205, 2.035), at(0.0, 1.235, 2.06), at(-0.09, 1.205, 2.035), at(-0.13, 1.14, 1.985)], 24), 0.028, BAND)
    # down the face from the horn, with a leaf of gold and a stone
    lay(on([at(0, 1.318, 1.945), at(0, 1.355, 1.88), at(0, 1.40, 1.80)], 10), 0.020)
    p, normal = wearer.onto(at(0, 1.352, 1.885), 0.006)
    disc(kit, p, normal, Vector((0, 0, 1)), 0.030, head, 0.014, 0.52, 4, 1.7)


def reins(kit, wearer):
    """From the rings of the bit to `reins`: each point goes with the head and that bone by its share of the way."""
    for sign in (1, -1):
        start, _ = wearer.onto(at(0.08 * sign, 1.362, 1.652), 0.012)
        start += Vector((0.004 * sign, 0.02, -0.018))
        points = [start, at(0.150 * sign, 1.20, 1.585), at(0.215 * sign, 0.98, 1.50), at(0.225 * sign, 0.76, 1.555), at(0.135 * sign, 0.58, 1.685), REINS + Vector((0.035 * sign, 0, 0))]
        way = [spline(points, i / 40) for i in range(41)]
        strap(kit, wearer, way, [Vector((sign, 0, 0.25)).normalized()] * 41, 0.020, 0.007, STRAP, 2.6, weigh=lambda t: {'head': 1 - t, 'reins': t}, color=(0, 0, 0, 0.7))
    kit.color, kit.weight = CLOTHLIKE, {'reins': 1}
    kit.tube([REINS + Vector((0.036, 0, 0)), REINS + Vector((0, 0.012, -0.004)), REINS + Vector((-0.036, 0, 0))], 0.0085, 7, lambda t, a: swatch('leather-dark'))


def braid_rings(kit, rings):
    """The rings of the braids: blue enamel between two golden rims."""
    kit.color = METAL
    profile = [(0.8, -0.020, 'gold-dark'), (1.14, -0.018, 'gold'), (1.18, -0.010, 'gold-light'), (1.02, -0.007, 'blue'), (1.02, 0.007, 'blue'), (1.18, 0.010, 'gold-light'), (1.14, 0.018, 'gold'), (0.8, 0.020, 'gold-dark')]
    for p, across, back, r, w in rings:
        way = across.cross(back)
        rows = [[kit.vertex(p + way * h + (across * math.cos(a) + back * math.sin(a) * 0.88) * r * wide, w) for a in (2 * math.pi * k / 16 for k in range(16))] for wide, h, _ in profile]
        kit.grid(rows, lambda i, j: swatch('blue' if i == 3 else 'gold-light' if i in (1, 5) else 'gold'), closed=True)


def tack(kit, wearer, rings):
    blanket(kit, wearer)
    saddle(kit, wearer)
    girth(kit, wearer)
    breast(kit, wearer)
    bridle(kit, wearer)
    reins(kit, wearer)
    braid_rings(kit, rings)
