"""The mane, the forelock, the braids and the tail: tapered locks with a back and a belly, skinned to chains."""
import math

from mathutils import Quaternion, Vector

from blender_unicorn_body import smooth
from blender_unicorn_parts import lerp, spline
from blender_unicorn_rig import at

UP = Vector((0, 0, 1))
DOWN = -UP


def step(a, b, x):
    return float(smooth(a, b, x))


class Skin:
    """The body to lay hair on."""

    def __init__(self, tree):
        self.tree = tree

    def push(self, p, clearance):
        """The point at least `clearance` outside, and the way out of the skin with the distance."""
        near, normal, _, _ = self.tree.find_nearest(p)
        d = (p - near).dot(normal)
        off = (p - near).length
        if d < 0 or off < clearance:
            return near + normal * clearance, normal, clearance
        return p, normal, off

    def crest(self, ahead, left=0.0):
        """The skin on top of the neck."""
        hit, normal, _, _ = self.tree.ray_cast(at(left, ahead, 3), DOWN)
        return hit, normal


def grow(skin, root, way, length, target, clearance, pull=0.22, wave=(0.0, 1.0, 0.0), curl=0.0, steps=26):
    """
    Lets a lock grow from `root` along `way`, drawn to `target(p, share)`, off the skin. `wave` is how far it swings in
    degrees, how often and from where in the swing; `curl` turns its end by so many degrees. Answers its points and the
    way its back faces at each.
    """
    ds = length / steps
    p, d = root.copy(), way.normalized()
    points, backs = [p.copy()], []
    _, normal, _ = skin.push(p, 0)
    back = (normal - d * normal.dot(d)).normalized()
    backs.append(back)
    for i in range(steps):
        t = (i + 1) / steps
        end = step(0.5, 1.0, t)
        d = d.lerp(target(p, t).normalized(), pull * (1 - 0.85 * end * (1 if curl else 0))).normalized()
        amount, often, phase = wave
        swing = amount * (math.sin(2 * math.pi * (often * t + phase)) - math.sin(2 * math.pi * (often * (t - 1 / steps) + phase))) * step(0, 0.3, t)
        d = Quaternion(back, math.radians(swing + curl * (end - step(0.5, 1.0, t - 1 / steps)))) @ d
        q = p + d * ds
        q, normal, off = skin.push(q, clearance)
        d = (q - p).normalized()
        p = q
        # near the skin the back faces as the skin does, further off it keeps its way
        near = 1 - step(0.06, 0.25, off)
        back = back.lerp(normal, 0.12 + 0.4 * near)
        back = (back - d * back.dot(d)).normalized()
        points.append(p.copy())
        backs.append(back.copy())
    for _ in range(3):
        points = points[:2] + [(a + 2 * b + c) / 4 for a, b, c in zip(points[1:], points[2:], points[3:])] + points[-1:]
        backs = backs[:1] + [(a + 2 * b + c).normalized() for a, b, c in zip(backs, backs[1:], backs[2:])] + backs[-1:]
    return points, backs


# across a lock: where its points lie from edge to edge, and how high; five over the back, two under the belly
SECTION = ((-1.0, 0.0), (-0.52, 0.72), (0.0, 1.0), (0.52, 0.72), (1.0, 0.0), (0.45, -0.45), (-0.45, -0.45))


def lock(kit, points, backs, width, thick, weigh, kind=0, swell=0.32, root=0.45, v=(0.0, 1.0)):
    """
    One lock along points: from `root` of its width to all of it at `swell`, then to a point. `weigh(share)` answers the
    weights, `kind` the quarter of the picture.
    """
    rows, n = [], len(points) - 1
    for i, (p, back) in enumerate(zip(points, backs)):
        t = i / n
        d = (points[min(n, i + 1)] - points[max(0, i - 1)]).normalized()
        across = d.cross(back).normalized()
        w = weigh(t)
        if i == n:
            rows.append([kit.vertex(p, w)] * len(SECTION))
            break
        full = lerp(root, 1, step(0, swell, t)) * (1 - step(swell, 1.02, t) ** 1.25)
        # it thins later than it narrows, so that the end stays a body
        flat = lerp(0.7, 1, step(0, 0.2, t)) * (1 - step(0.45, 1.05, t))
        rows.append([kit.vertex(p + across * x * width / 2 * full + back * y * thick * flat, w) for x, y in SECTION])
    m = len(SECTION)
    spots = [0.0, 0.25, 0.5, 0.75, 1.0, 0.72, 0.28]

    def uv(i, j):
        x = spots[j % m] if j < m else spots[0]
        return ((kind + lerp(0.02, 0.98, x)) / 4, 1 - lerp(v[0], v[1], i / n))

    kit.grid(rows, uv, closed=True)
    kit.face(rows[0][::-1], [uv(0, 0)] * m)


class Chain:
    """Bones down a strand: `spring_<name>_<i>`."""

    def __init__(self, name, parent, points, bones):
        self.name, self.parent, self.count = name, parent, bones
        lengths = [0.0]
        for a, b in zip(points, points[1:]):
            lengths.append(lengths[-1] + (b - a).length)
        self.length = lengths[-1]
        at_length = lambda s: next(
            (a.lerp(b, (s - x) / max(1e-9, y - x)) for a, b, x, y in zip(points, points[1:], lengths, lengths[1:]) if s <= y + 1e-9), points[-1])
        self.joints = [at_length(self.length * k / bones) for k in range(bones + 1)]

    def bones(self):
        return {
            f'spring_{self.name}_{k}': (f'spring_{self.name}_{k - 1}' if k else self.parent, self.joints[k], self.joints[k + 1])
            for k in range(self.count)
        }

    def weights(self, share):
        """The weights at a share of the length of the chain."""
        x = min(1, max(0, share)) * self.count - 0.5
        i = math.floor(x)
        f = x - i
        low, high = min(self.count - 1, max(0, i)), min(self.count - 1, max(0, i + 1))
        out = {f'spring_{self.name}_{low}': 1 - f}
        out[f'spring_{self.name}_{high}'] = out.get(f'spring_{self.name}_{high}', 0) + f
        return out


def blended(*parts):
    """Weights out of (share, weights) pairs."""
    out = {}
    for share, weights in parts:
        for name, w in weights.items():
            out[name] = out.get(name, 0) + share * w
    return out


# ---- the mane ------------------------------------------------------------------------------------------

POLL, WITHERS, MANES = 1.13, 0.55, 6
# it falls to the left
FALL = 1


def crest_at(c):
    """How far ahead the crest is at c, 0 at the poll and 1 at the withers."""
    return lerp(POLL, WITHERS, c)


def mane_target(sweep):
    def target(p, t):
        return Vector((0.10 * FALL, sweep * (1 - 0.4 * t), -1))
    return target


def mane_chains(skin):
    chains = []
    parents = ('neck4', 'neck4', 'neck3', 'neck2', 'neck1', 'spine3')
    for k in range(MANES):
        c = (k + 0.5) / MANES
        root, normal = skin.crest(crest_at(c))
        points, _ = grow(skin, root + normal * 0.01, normal * 0.5 + Vector((0.8 * FALL, 0.1, 0)), lerp(0.62, 0.52, c), mane_target(0.35), 0.035)
        chains.append(Chain(f'mane{k}', parents[k], points, 5))
    return chains


def neck_weights(ahead):
    """The bones of the neck a root on the crest goes with."""
    stops = [(1.10, 'neck4'), (0.98, 'neck4'), (0.90, 'neck3'), (0.80, 'neck2'), (0.68, 'neck1'), (0.55, 'spine3')]
    for (a, one), (b, two) in zip(stops, stops[1:]):
        if ahead >= b:
            f = min(1, max(0, (a - ahead) / (a - b)))
            return blended((1 - f, {one: 1}), (f, {two: 1}))
    return {'spine3': 1}


def mane(kit, skin, chains, rng):
    kit.color = (0, 1, 0, 1)

    def hang(c, left, width, thick, length, clearance, sweep, wave, curl, kind, way, steps=18):
        # the last ones stay clear of the saddle
        length, sweep = length * (1 - 0.30 * step(0.7, 1, c)), sweep * (1 - 0.65 * step(0.6, 1, c))
        ahead = crest_at(c)
        root, normal = skin.crest(ahead, left)
        points, backs = grow(skin, root - normal * 0.012, way, length, mane_target(sweep), clearance, wave=wave, curl=curl, steps=steps)
        x = min(MANES - 1, max(0, c * MANES - 0.5))
        low = min(MANES - 2, int(x))
        f = x - low
        at_neck = neck_weights(ahead)

        def weigh(t):
            loose = step(0.0, 0.24, t)
            s = t * length / chains[low].length
            return blended((1 - loose, at_neck), (loose * (1 - f), chains[low].weights(s)), (loose * f, chains[low + 1].weights(s)))

        lock(kit, points, backs, width, thick, weigh, kind)

    over = lambda lift, back=0.12: Vector((0.75 * FALL, back, lift))
    # the broad ones over the crest: they close the coat of hair
    for i in range(19):
        c = (i + 0.4) / 19
        r = rng.random(6)
        hang(c, -0.030 * FALL, 0.105 + 0.03 * r[0], 0.020, lerp(0.76, 0.52, c) * (0.85 + 0.25 * r[1]), 0.018 + 0.008 * (i % 2), 0.36 + 0.18 * r[2],
             (44 + 16 * r[3], 1.15, 0.05 + 0.25 * r[4]), -40 - 80 * r[5], [2, 0, 2, 0][i % 4], over(0.75), 24)
    for i in range(26):
        c = (i + 0.2) / 26
        r = rng.random(7)
        hang(c, (-0.020 + 0.014 * r[6]) * FALL, 0.066 + 0.030 * r[0], 0.019, lerp(0.86, 0.54, c) * (0.60 + 0.48 * r[1]), 0.040 + 0.018 * r[6], 0.30 + 0.40 * r[2],
             (38 + 16 * r[3], 1.35, r[4]), (-60 - 80 * r[2] if r[5] < 0.78 else 40), [0, 1, 3, 0, 1, 0][i % 6], over(1.0 + 0.4 * r[2]), 26)
    # thin ones that fly
    for i in range(26):
        c = (i + rng.random()) / 26
        r = rng.random(7)
        hang(c, (0.02 * r[0] - 0.012) * FALL, 0.022 + 0.018 * r[0], 0.011, 0.30 + 0.42 * r[1], 0.060 + 0.022 * r[6], 0.40 + 0.6 * r[2],
             (46 + 18 * r[3], 1.5, r[4]), (-60 - 90 * r[3] if r[5] < 0.72 else 50), [1, 3, 1, 3][i % 4], over(1.0 + 0.3 * r[2], 0.25), 22)
    # a few that fell to the other side
    for i in range(9):
        c = (i + 0.4 + 0.3 * rng.random()) / 9
        r = rng.random(6)
        points_way = Vector((-0.8 * FALL, 0.3, 0.6))
        ahead = crest_at(c)
        root, normal = skin.crest(ahead, 0.0)
        aside = lambda p, t: Vector((-0.1 * FALL, 0.5, -1))
        length = 0.16 + 0.14 * r[1]
        points, backs = grow(skin, root - normal * 0.012, points_way, length, aside, 0.014, wave=(20, 1.2, r[4]), curl=60 * (r[5] - 0.3) * 2, steps=11)
        at_neck = neck_weights(ahead)
        k = min(MANES - 1, int(c * MANES))
        weigh = lambda t, at_neck=at_neck, k=k, length=length: blended((1 - 0.35 * step(0.2, 1, t), at_neck), (0.35 * step(0.2, 1, t), chains[k].weights(t * length / chains[k].length)))
        lock(kit, points, backs, 0.05 + 0.03 * r[0], 0.012, weigh, [0, 2, 1][i % 3])


# ---- the forelock --------------------------------------------------------------------------------------

def forelock_chain(skin):
    root, normal = skin.crest(1.16)
    points, _ = grow(skin, root + normal * 0.012, Vector((0, -1, 0.35)), 0.36, lambda p, t: Vector((0, -0.55, -1)), 0.03)
    return Chain('forelock', 'head', points, 4)


def forelock(kit, skin, chain, rng):
    kit.color = (0, 1, 0, 0.8)
    # where each starts, where it is drawn to, how long and broad it is
    for left, side, length, width, curl, kind in (
        (0.030, 0.95, 0.30, 0.062, 60, 2), (-0.030, -0.95, 0.30, 0.062, -60, 2), (0.018, 0.62, 0.40, 0.060, 80, 0), (-0.018, -0.62, 0.38, 0.058, -80, 0),
        (0.040, 1.5, 0.27, 0.045, 100, 0), (-0.040, -1.5, 0.27, 0.045, -100, 0), (0.010, 0.42, 0.33, 0.040, 110, 1), (-0.008, -0.40, 0.36, 0.044, -95, 1),
        (0.026, 0.8, 0.22, 0.026, -120, 3), (-0.022, -0.75, 0.24, 0.026, 120, 3), (0.004, 0.25, 0.20, 0.032, 60, 1),
    ):
        root, normal = skin.crest(1.135 + 0.02 * rng.random(), left)

        def target(p, t, side=side):
            # apart before the horn, together again below it
            open_out = 1 - step(0.25, 0.7, t)
            return Vector((side * (0.25 + 0.75 * open_out), -0.62, -0.95))

        points, backs = grow(skin, root - normal * 0.012, Vector((side * 0.55, -0.8, 0.75)), length, target, 0.014 + 0.012 * rng.random(), pull=0.3,
                             wave=(16, 1.1, rng.random()), curl=curl, steps=16)
        for p in points:
            # around the horn
            foot, axis = at(0, 1.287, 1.985), Vector((0, -0.66, 0.75))
            beside = (p - foot) - axis * (p - foot).dot(axis)
            if (p - foot).dot(axis) > -0.05 and beside.length < 0.062:
                p.x += math.copysign(0.062 - beside.length, side)
        weigh = lambda t, length=length: blended((1 - step(0.08, 0.4, t), {'head': 1}), (step(0.08, 0.4, t), chain.weights(t * length / chain.length)))
        lock(kit, points, backs, width, 0.013, weigh, kind)


# ---- the braids ----------------------------------------------------------------------------------------

BRAID = 0.50


def braid_way(skin, side):
    """From behind the ear down beside the cheek and the throat."""
    root = at(0.085 * side, 1.085, 2.045)
    points, backs = grow(skin, root, Vector((side * 0.8, 0.15, 0.1)), BRAID, lambda p, t: Vector((side * 0.02, 0.06, -1)), 0.036, pull=0.4, steps=30)
    return points, backs


def braids(kit, skin):
    """Two of three strands each, with a tassel. Answers their chains and where their rings go."""
    chains, rings = [], []
    for side, letter in ((1, 'l'), (-1, 'r')):
        points, backs = braid_way(skin, side)
        chain = Chain(f'braid{letter}', 'head', points, 5)
        chains.append(chain)
        n = len(points) - 1
        weigh = lambda t: blended((1 - step(0.0, 0.2, t), {'head': 1}), (step(0.0, 0.2, t), chain.weights(t)))

        def place(t):
            x = min(n - 1e-6, max(0, t * n))
            i = int(x)
            p = points[i].lerp(points[i + 1], x - i)
            d = (points[min(n, i + 1)] - points[i]).normalized()
            back = backs[i].lerp(backs[i + 1], x - i)
            back = (back - d * back.dot(d)).normalized()
            return p, d.cross(back), back

        kit.color = (0, 1, 0, 0.8)
        ends = 0.80
        for strand in range(3):
            way, count = [], 48
            for i in range(count + 1):
                t = i / count * ends
                a = 2 * math.pi * (t * 3.6 / ends + strand / 3)
                p, across, back = place(t)
                w = lerp(0.027, 0.019, t / ends)
                way.append(p + across * math.sin(a) * w * 0.82 + back * math.sin(2 * a) * w * 0.50)
            radius = lambda t: lerp(0.0200, 0.0140, t)
            kit.tube(way, radius, 8, lambda t, a, strand=strand: (([0, 1, 0][strand] + 0.05 + 0.9 * abs(2 * a - 1)) / 4, 1 - 0.1 - 0.5 * t), weight=lambda t: weigh(t * ends))
        # the tassel
        for i in range(7):
            a = 2 * math.pi * i / 7
            p, across, back = place(ends - 0.01)
            out = across * math.cos(a) + back * math.sin(a)
            down = (place(1)[0] - p).normalized()
            length = 0.105 + 0.03 * (i % 3) / 2
            strand = [p + down * length * s + out * (0.007 + 0.030 * math.sin(math.pi * min(1, s * 0.75)) ** 1.0) for s in (k / 7 for k in range(8))]
            lock(kit, strand, [out] * 8, 0.026, 0.008, lambda t: weigh(ends + 0.2 * t), [1, 0, 3][i % 3], v=(0.25, 1.0))
        rings += [(*place(t), r, weigh(t)) for t, r in ((0.035, 0.036), (0.42, 0.033), (0.80, 0.0265))]
    return chains, rings


# ---- the tail ------------------------------------------------------------------------------------------

TAIL = [at(0, -0.69, 1.25), at(0, -0.865, 1.42), at(0, -1.01, 1.385), at(0, -1.095, 1.19), at(0, -1.125, 0.94), at(0, -1.12, 0.70), at(0, -1.15, 0.47), at(0, -1.25, 0.29)]


def tail_chains():
    chains = []
    for k, side in enumerate((1, 0, -1)):
        points = [spline(TAIL, i / 40) + Vector((side * 0.085 * step(0.05, 0.5, i / 40), 0, 0)) for i in range(7, 41)]
        chains.append(Chain(f'tail{k}', 'tail2', points, 6))
    return chains


def tail(kit, chains, rng):
    kit.color = (0, 1, 0, 1)
    first = 7 / 40

    def weigh_at(left, share):
        """By the share of the whole tail and how far to the left of its middle."""
        s = (share - first) / (1 - first)
        x = min(1, max(-1, left / 0.085)) * step(0.05, 0.4, share)
        parts = [(max(0, x), chains[0].weights(s)), (1 - abs(x), chains[1].weights(s)), (max(0, -x), chains[2].weights(s))]
        loose = step(0.10, 0.30, share)
        dock = blended((1 - step(0.02, 0.16, share), {'tail1': 1}), (step(0.02, 0.16, share), {'tail2': 1}))
        return blended((1 - loose, dock), *((loose * w, c) for w, c in parts))

    def strand(angle, reach, start, end, width, thick, wave, curl, kind, steps=22):
        """`angle` around the tail, 0 behind and 90 to the left; `reach` how far out of its middle it lies."""
        a = math.radians(angle)
        points, backs, shares = [], [], []
        for i in range(steps + 1):
            t = i / steps
            share = lerp(start, end, t)
            middle = spline(TAIL, share)
            way = (spline(TAIL, min(1, share + 0.02)) - spline(TAIL, max(0, share - 0.02))).normalized()
            behind = Vector((1, 0, 0)).cross(way)
            behind = behind.normalized() if behind.dot(Vector((0, 1, 0.4))) > 0 else -behind.normalized()
            left = Vector((1, 0, 0))
            out = behind * math.cos(a) + left * math.sin(a)
            # it fills out below the dock and gathers again at the end
            full = lerp(0.0, 1, step(0.08, 0.42, share)) * lerp(1, 0.55, step(0.62, 1.0, share))
            amount, often, phase = wave
            swing = amount * math.sin(2 * math.pi * (often * share + phase)) * step(0.15, 0.6, share)
            # one strand of many lies under the others where it starts
            rise = lerp(0.2, 1, step(0, 0.25, t)) if start else 1
            sideways = way.cross(out).normalized()
            q = middle + out * (0.024 * (1 - step(0.1, 0.4, share)) + reach * full) * rise + sideways * swing
            # the last part rolls up
            if t > 0.6 and curl:
                u, before = (t - 0.6) / 0.4, max(0, t - 1 / steps - 0.6) / 0.4
                d = points[-1] - points[-2]
                q = points[-1] + Quaternion(out, math.radians(curl) * (u**1.7 - before**1.7)) @ d
            points.append(q)
            backs.append(out)
            shares.append(share)
        backs = [(b - d * b.dot(d)).normalized() for b, d in zip(backs, [(points[min(steps, i + 1)] - points[max(0, i - 1)]).normalized() for i in range(steps + 1)])]
        weigh = lambda t: weigh_at(math.sin(a) * reach, lerp(start, end, t))
        lock(kit, points, backs, width, thick, weigh, kind, swell=0.56, root=0.34)

    # the broad ones: a closed coat around the tail
    angle_of = lambda i, n: 360 * i / n
    # the ends turn to the back, on either side of the tail, and some against that
    curled = lambda angle, chance: (1 if math.sin(math.radians(angle)) > 0 else -1) * (1 if chance < 0.8 else -0.6)
    for i in range(14):
        r = rng.random(6)
        strand(360 * i / 14 + 10 * r[0], 0.075 + 0.020 * r[1], 0.0, 0.80 + 0.18 * r[2], 0.105, 0.026, (0.070 + 0.014 * r[3], 1.0, 0.05 + 0.08 * r[4]), curled(angle_of(i, 14), r[5]) * (35 + 40 * r[2]), [0, 2, 0][i % 3], 24)
    for i in range(22):
        r = rng.random(6)
        strand(360 * i / 22 + 14 * r[0], 0.108 + 0.034 * r[1], 0.03 + 0.05 * r[2], 0.62 + 0.40 * r[2], 0.074 + 0.030 * r[1], 0.023, (0.074 + 0.024 * r[3], 1.05, 0.03 + 0.14 * r[4]), curled(angle_of(i, 22), r[5]) * (55 + 60 * r[3]), [1, 0, 3, 1, 0][i % 5], 28)
    for i in range(22):
        r = rng.random(6)
        strand(360 * r[0], 0.135 + 0.050 * r[1], 0.05 + 0.25 * r[2], 0.50 + 0.52 * r[3], 0.022 + 0.018 * r[1], 0.012, (0.070 + 0.030 * r[3], 1.2, 0.3 * r[4]), curled(360 * r[0], r[5]) * (70 + 90 * r[2]), [3, 1, 3, 0][i % 4], 26)


# ---- the fetlocks --------------------------------------------------------------------------------------

def feathers(kit, skin, rng):
    """Tufts of white hair over the hooves, for the mesh of the body: its swatches are the lowest eighth."""
    kit.color = (0, 0, 0, 0.55)
    for end, center, bones in (('f', at(0.22, 0.655, 0.13), ('cannon_f', 'pastern_f', 'foot_f')), ('b', at(0.275, -0.695, 0.14), ('cannon_b', 'pastern_b', 'foot_b'))):
        chance = rng.random((13, 5))
        for side, letter in ((1, 'l'), (-1, 'r')):
            for i, r in enumerate(chance):
                # 0 is behind, 180 ahead; behind they start higher and hang longer
                a = 2 * math.pi * (i + 0.5 * r[0]) / 13
                behind = 0.5 + 0.5 * math.cos(a)
                out = Vector((math.sin(a), math.cos(a), 0))
                start = Vector((center.x, center.y, 0)) + Vector((0, 0, lerp(0.112, 0.195, behind)))
                start.y += lerp(0.0, 0.035, behind)
                hit, normal, _, _ = skin.tree.ray_cast(start + out * 0.3, -out)
                if hit is None or (hit - start).length > 0.12:
                    continue
                length = lerp(0.062, 0.125, behind) * (0.85 + 0.35 * r[1])
                points, backs = grow(skin, hit - normal * 0.006, out * 0.7 + DOWN * 0.7, length, lambda p, t: DOWN + out * 0.32, 0.007, pull=0.35, wave=(10, 1, r[2]), curl=(r[3] - 0.5) * 60, steps=7)
                points = [Vector((p.x * side, p.y, p.z)) for p in points]
                backs = [Vector((b.x * side, b.y, b.z)) for b in backs]
                names = [f'{b}{letter}' for b in bones]
                weigh = lambda t, behind=behind, names=names: blended((behind * (1 - 0.6 * t), {names[0]: 1}), (1 - behind * (1 - 0.6 * t), {names[1]: 1}))
                before = len(kit.uvs)
                lock(kit, points, backs, 0.056 + 0.014 * r[4], 0.010, weigh, 0, swell=0.3, root=0.6)
                # onto the swatch of the feathers
                for k in range(before, len(kit.uvs)):
                    kit.uvs[k] = [(0.51 + 0.23 * u * 4, 0.004 + 0.11 * v) for u, v in kit.uvs[k]]
