"""How the unicorn moves: idle, walk, trot, gallop, rear, graze.

A clip is a function of time that answers a pose. The trunk, the neck and the head follow curves; the legs follow
their hooves. On the ground a hoof goes back at the speed of the ground, no more and no less, so it neither slides nor
sinks, and it rolls over its toe before it leaves. Then the joints are solved as the anatomy of a horse has them: the
knee of the fore leg is locked while it carries, and the stifle and the hock of the hind leg fold together.

Angles are in degrees about the axis to the left (X of Blender): positive turns what hangs down backwards, a neck down
(that is, everything that looks ahead turns down).
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector

# at 30 a gallop turns a leg by 20 degrees a frame, and the hoof would sink 4 cm on the straight way between two keys
FPS = 60
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def lerp(a, b, t):
    return a + (b - a) * t


def ease(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def turn(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


def wave(p, at, sharp=1.0):
    """1 when the phase p is `at`, -1 half a cycle away."""
    c = math.cos(2 * math.pi * (p - at))
    return math.copysign(abs(c) ** sharp, c)


def keys(p, stops, loop=True):
    """A smooth curve through (phase, value), closed if it loops (monotone cubic, so it never overshoots)."""
    if loop:
        stops = [(a - 1, v) for a, v in stops] + list(stops) + [(a + 1, v) for a, v in stops]
        p = p % 1.0
    if p <= stops[0][0]:
        return stops[0][1]
    if p >= stops[-1][0]:
        return stops[-1][1]
    i = max(k for k in range(len(stops) - 1) if stops[k][0] <= p)

    def slope(k):
        if k <= 0 or k >= len(stops) - 1:
            return 0
        (a, u), (b, v), (c, w) = stops[k - 1 : k + 2]
        s, t = (v - u) / (b - a), (w - v) / (c - b)
        return 0 if s * t <= 0 else 2 * s * t / (s + t)

    (a, u), (b, v) = stops[i], stops[i + 1]
    h, t = b - a, (p - a) / (b - a)
    return (
        u * (2 * t**3 - 3 * t**2 + 1) + slope(i) * h * (t**3 - 2 * t**2 + t) + v * (3 * t**2 - 2 * t**3) + slope(i + 1) * h * (t**3 - t**2)
    )


def hermite(a, va, b, vb, t):
    return a * (2 * t**3 - 3 * t**2 + 1) + va * (t**3 - 2 * t**2 + t) + b * (3 * t**2 - 2 * t**3) + vb * (t**3 - t**2)


def flat(v):
    return Vector((0, v.y, v.z))


def angle_of(v):
    """The angle of a vector in the plane of Y and Z, about X."""
    return math.atan2(v.z, v.y)


def spun(v, a):
    c, s = math.cos(a), math.sin(a)
    return Vector((v.x, v.y * c - v.z * s, v.y * s + v.z * c))


class Pose:
    """The turns of all bones at one moment, as matrices that move the points of the rest pose."""

    def __init__(self, spec):
        self.spec = spec
        self.moved = {}

    def set(self, name, turn_by=None, shift=None):
        """Turns a bone about its head, on top of what its parent does."""
        parent, head, _ = self.spec[name]
        m = Matrix.Translation(head + (shift or Vector())) @ (turn_by or Quaternion()).to_matrix().to_4x4() @ Matrix.Translation(-head)
        self.moved[name] = self.of(parent) @ m

    def aim(self, name, whole):
        """Gives a bone a turn in the axes of the scene, whatever its parent does."""
        parent, head, _ = self.spec[name]
        here = self.of(parent) @ head
        self.moved[name] = Matrix.Translation(here) @ whole.to_matrix().to_4x4() @ Matrix.Translation(-head)

    def of(self, name):
        if name is None:
            return Matrix.Identity(4)
        if name not in self.moved:
            self.moved[name] = self.of(self.spec[name][0]).copy()
        return self.moved[name]

    def place(self, name):
        return self.of(name) @ self.spec[name][1]

    def basis(self, name):
        """What Blender calls the pose of the bone, as (shift, turn) in the axes of the scene."""
        parent, head, _ = self.spec[name]
        own = self.of(parent).inverted() @ self.of(name)
        return own @ head - head, own.to_quaternion()


class Hoof:
    """Where the hoof of a leg is at one moment."""

    def __init__(self, ahead, up, pitch, pastern, fold=0.0, side=0.0, carried=0.0, scapula=0.0):
        self.ahead, self.up, self.pitch, self.pastern, self.fold = ahead, up, pitch, pastern, fold
        # `carried` from 0 to 1: the place is one against the trunk, not against the ground
        self.side, self.carried, self.scapula = side, carried, scapula


def leg(pose, end, side, hoof):
    """
    Brings a leg to its hoof. `ahead` and `up` place the middle of the sole against the rest pose, `pitch` turns the
    hoof onto its toe, `pastern` lets the fetlock sink. Answers how much longer the leg would have to be.
    """
    s = pose.spec
    n = lambda bone: f'{bone}_{end}{side}'
    joint = lambda bone: s[n(bone)][1]
    sole = joint('hoof')
    pitch, pastern = math.radians(hoof.pitch), -math.radians(hoof.pastern)
    goal = Vector((sole.x + hoof.side, sole.y - hoof.ahead, hoof.up))
    if hoof.carried:
        frame = pose.of('spine3' if end == 'f' else 'pelvis')
        ahead = frame.to_quaternion() @ -Y
        goal = goal.lerp(frame @ goal, hoof.carried)
        pitch += -math.atan2(ahead.z, -ahead.y) * hoof.carried
        pastern += -math.atan2(ahead.z, -ahead.y) * hoof.carried
    coronet = goal - spun(flat(sole - joint('foot')), pitch)
    fetlock = coronet - spun(flat(joint('foot') - joint('pastern')), pastern)
    if end == 'f':
        pose.set(n('scapula'), turn(X, hoof.scapula))
        top = pose.of(n('scapula')) @ joint('upper')
    else:
        top = pose.of('pelvis') @ joint('upper')
    way = fetlock - top
    # the leg swings out to the side as a whole
    rest_way = joint('pastern') - joint('upper')
    lean = math.atan2(way.x, -way.z) - math.atan2(rest_way.x, -rest_way.z)
    tilt = Quaternion(Y, -lean)
    way = tilt.inverted() @ way
    way.x = 0
    d = way.length
    if end == 'f':
        h, r, c = (flat(joint(b) - joint(a)) for a, b in (('upper', 'lower'), ('lower', 'cannon'), ('cannon', 'pastern')))
        fold = math.radians(hoof.fold)
        both = r + spun(c, fold)
        a, b = h.length, both.length
        over = d - (a + b) * 0.998
        reach = min(max(d, abs(a - b) * 1.02), (a + b) * 0.998)
        inner = math.acos(max(-1, min(1, (a * a + reach * reach - b * b) / (2 * a * reach))))
        # the elbow stays behind the line from the shoulder to the fetlock
        h_angle = angle_of(way) + inner
        elbow = Vector((0, math.cos(h_angle), math.sin(h_angle))) * a
        lower = way.normalized() * reach - elbow
        turn_h, turn_r = h_angle - angle_of(h), angle_of(lower) - angle_of(both)
        turns = (('upper', turn_h), ('lower', turn_r), ('cannon', turn_r + fold))
    else:
        f, t, c = (flat(joint(b) - joint(a)) for a, b in (('upper', 'lower'), ('lower', 'cannon'), ('cannon', 'pastern')))
        # the hock folds with the stifle
        shape = lambda q: f + spun(t, q) + spun(c, q - q * 0.94)
        low, high = math.radians(-24), math.radians(115)
        over = d - shape(low).length
        for _ in range(30):
            q = (low + high) / 2
            if shape(q).length > d:
                low = q
            else:
                high = q
        q = (low + high) / 2
        base = angle_of(way) - angle_of(shape(q))
        turns = (('upper', base), ('lower', base + q), ('cannon', base + q * 0.06))
    for bone, a in turns:
        a = math.atan2(math.sin(a), math.cos(a))
        pose.aim(n(bone), tilt @ Quaternion(X, a))
    # the pastern and the hoof stand upright whatever the leg does
    upright = Quaternion().slerp(tilt, 0.6 if hoof.up > 0.02 else 0)
    pose.aim(n('pastern'), upright @ Quaternion(X, pastern))
    pose.aim(n('foot'), upright @ Quaternion(X, pitch))
    return over


LEGS = ('bl', 'br', 'fl', 'fr')
# from the middle of the sole to the toe
TOE = 0.095


def on_toe(ahead, pitch):
    """The middle of a hoof that rolls over its toe, `ahead` where it stood flat."""
    v = spun(Vector((0, -TOE, 0)), math.radians(pitch))
    return ahead + TOE + v.y, -v.z


class Gait:
    """
    A gait: `seconds` a stride, `speed` of the ground in m/s, `land` the phase each hoof lands at. For `f` and `b`, the
    fore and the hind legs: `duty` is the share of the stride on the ground, `middle` where the hoof is halfway through
    that against the rest pose; `off` the pitch it leaves with, `sink` of the fetlock under load; and over the swing, from
    0 to 1, `up`, `pitch`, `flex` of the fetlock and `fold` of the knee. `carry` says how much of the speed of the
    ground the hoof keeps as it leaves and lands.
    """

    def __init__(self, name, seconds, speed, land, f, b, body):
        self.name, self.frames, self.speed, self.land, self.body = name, round(seconds * FPS), speed, land, body
        self.seconds = self.frames / FPS
        self.ends = {'f': f, 'b': b}

    def hoof(self, name, p):
        e = self.ends[name[0]]
        q = (p - self.land[name]) % 1.0
        duty = e['duty']
        travel = self.speed * self.seconds * duty
        start, end = e['middle'] + travel / 2, e['middle'] - travel / 2
        roll = 0.78
        # a hoof that has rolled over its toe leaves from there
        away, _ = on_toe(end, e['off'])
        if q < duty:
            s = q / duty
            ahead = start - travel * s
            pitch = e['off'] * ease(roll, 1.0, s) ** 1.3
            ahead, up = on_toe(ahead, pitch)
            sink = e['sink'] * math.sin(math.pi * min(1, s / 0.92)) ** 0.8 - 10 * ease(0.86, 1, s)
            fold = 0
        else:
            u = (q - duty) / (1 - duty)
            v = -self.speed * self.seconds * (1 - duty) * e['carry']
            ahead = hermite(away, v, start, v, u)
            pitch = keys(u, [(0, e['off']), *e['pitch'], (1, 0)], False)
            _, lift = on_toe(0, e['off'])
            up = keys(u, [(0, lift), *e['up'], (1, 0)], False)
            sink = -keys(u, [(0, 10), *e['flex'], (1, 0)], False)
            fold = keys(u, [(0, 0), *e['fold'], (1, 0)], False)
        # the shoulder blade swings with the leg
        scapula = keys(p - self.land[name], [(0, -e['blade']), (duty, e['blade'] * 0.8), (duty + (1 - duty) * 0.75, -e['blade'])])
        return Hoof(ahead, up, pitch, sink, fold, e.get('side', 0) * (1 if name[1] == 'l' else -1), 0, scapula)

    def pose(self, pose, t):
        p = (t / self.seconds) % 1.0
        self.body(pose, p)
        return {name: solve(pose, name, self.hoof(name, p)) for name in LEGS}

    def record(self):
        return {
            'duration': round(self.seconds, 4),
            'speed': self.speed,
            'landings': {name: round(self.land[name], 4) for name in ('fl', 'fr', 'bl', 'br')},
        }


def solve(pose, name, hoof):
    """The leg brought to its hoof, and once more by what the lean of the leg left over at the side."""
    over = leg(pose, name[0], name[1], hoof)
    sole = pose.spec[f'hoof_{name}'][1]
    if not hoof.carried:
        aim = Hoof(**vars(hoof))
        for _ in range(2):
            miss = (sole.x + hoof.side) - pose.place(f'hoof_{name}').x
            aim.side += miss
            over = leg(pose, name[0], name[1], aim)
    return over


def trunk(pose, up=0.0, ahead=0.0, side=0.0, pitch=0.0, roll=0.0, yaw=0.0, arch=0.0, bend=0.0, twist=0.0, about=None):
    """
    Moves the trunk: `pitch` turns the forehand down about the middle of the back, `arch` rounds the back (the pelvis
    tucks under and the withers come down), `bend` turns the forehand to the left, `twist` rolls it against the pelvis.
    """
    s = pose.spec
    middle = about or s['spine2'][1]
    whole = turn(Z, yaw) @ turn(Y, roll) @ turn(X, pitch)
    m = Matrix.Translation(middle + Vector((side, -ahead, up))) @ whole.to_matrix().to_4x4() @ Matrix.Translation(-middle)
    pose.moved['root'] = Matrix.Identity(4)
    # the pelvis is first in the chain, so its tuck is taken back over the spine
    head = s['spine1'][1]
    tuck = Matrix.Translation(head) @ turn(X, -arch * 0.6).to_matrix().to_4x4() @ Matrix.Translation(-head)
    pose.moved['pelvis'] = m @ tuck
    pose.set('spine1', turn(X, arch * 0.6) @ turn(Z, bend * 0.3) @ turn(Y, twist * 0.3))
    pose.set('spine2', turn(X, arch * 0.2) @ turn(Z, bend * 0.3) @ turn(Y, twist * 0.3))
    pose.set('spine3', turn(X, arch * 0.2) @ turn(Z, bend * 0.4) @ turn(Y, twist * 0.4))


def neck(pose, down=0.0, head=0.0, side=0.0, look=0.0, tilt=0.0, shares=(0.34, 0.27, 0.22, 0.17)):
    """Lowers the neck by `down` in all, nods the head by `head`, turns both to the left."""
    for name, share in zip(('neck1', 'neck2', 'neck3', 'neck4'), shares):
        pose.set(name, turn(Z, side * share) @ turn(X, down * share))
    pose.set('head', turn(Z, look) @ turn(Y, tilt) @ turn(X, head))


def ears(pose, left=0.0, right=0.0, out=0.0):
    """Turns the ears back, in degrees; ahead is negative."""
    pose.set('ear_l', turn(X, -left) @ turn(Y, out))
    pose.set('ear_r', turn(X, -right) @ turn(Y, -out))


def dock(pose, lift=0.0, side=0.0):
    pose.set('tail1', turn(Z, side * 0.4) @ turn(X, lift * 0.5))
    pose.set('tail2', turn(Z, side * 0.6) @ turn(X, lift * 0.5))


def walk_body(pose, p):
    # the hips sink on the side of the hind leg that swings; the back comes up twice a stride
    trunk(
        pose, up=-0.032 + 0.011 * wave(2 * p, 0.62), side=0.018 * wave(p, 0.30), pitch=0.9 * wave(2 * p, 0.30),
        roll=1.6 * wave(p, 0.30), yaw=1.4 * wave(p, 0.02), bend=-3.2 * wave(p, 0.02), twist=-2.6 * wave(p, 0.42),
    )
    neck(pose, down=5 + 5.0 * wave(2 * p, 0.86), head=1 - 3.0 * wave(2 * p, 0.90), side=2.2 * wave(p, 0.10), look=-1.2 * wave(p, 0.10))
    ears(pose, 4 + 5 * wave(2 * p, 0.0), 4 + 5 * wave(2 * p, 0.1), 3)
    dock(pose, 6 + 3 * wave(2 * p, 0.3), 8 * wave(p, 0.15))


def trot_body(pose, p):
    trunk(
        pose, up=-0.024 + 0.036 * wave(2 * p, 0.90), pitch=0.8 * wave(2 * p, 0.55), roll=1.2 * wave(p, 0.22),
        yaw=1.0 * wave(p, 0.0), bend=-1.8 * wave(p, 0.0), twist=-1.6 * wave(p, 0.25), arch=2.0 * wave(2 * p, 0.9),
    )
    neck(pose, down=-4 + 2.4 * wave(2 * p, 0.45), head=7 - 2.6 * wave(2 * p, 0.52))
    ears(pose, 2 + 6 * wave(2 * p, 0.1), 2 + 6 * wave(2 * p, 0.15), 2)
    dock(pose, 26 + 5 * wave(2 * p, 0.2), 4 * wave(p, 0.2))


def gallop_body(pose, p):
    # phases: hind legs on the ground from 0 to 0.36, fore legs from 0.36 to 0.75, then all four in the air
    trunk(
        pose, up=-0.055 + 0.050 * wave(p, 0.97), ahead=0.03 * wave(p, 0.45),
        pitch=1.5 - 6.5 * wave(p, 0.16), arch=2 + 13.0 * wave(p, 0.88), roll=1.8 * wave(p, 0.25), yaw=-1.5 * wave(p, 0.25), bend=1.5 * wave(p, 0.3),
    )
    neck(pose, down=21 + 10.0 * wave(p, 0.58), head=-22 - 8.0 * wave(p, 0.60))
    ears(pose, 34 + 7 * wave(p, 0.2), 34 + 7 * wave(p, 0.24), -4)
    dock(pose, 34 + 12 * wave(p, 0.35), 0)
    pose.set('jaw', turn(X, 2.5 + 2.0 * wave(p, 0.5)))


WALK = Gait(
    'walk', 1.1, 1.55, {'bl': 0.0, 'fl': 0.25, 'br': 0.5, 'fr': 0.75},
    f=dict(duty=0.62, middle=0.0, off=42, sink=9, carry=0.30, blade=6, side=-0.03,
           up=[(0.22, 0.17), (0.5, 0.13), (0.8, 0.07)], pitch=[(0.2, 82), (0.5, 40), (0.85, -7)],
           flex=[(0.2, 42), (0.55, 25), (0.85, 0)], fold=[(0.18, 40), (0.42, 66), (0.7, 22), (0.92, 2)]),
    b=dict(duty=0.62, middle=0.06, off=40, sink=9, carry=0.30, blade=0, side=-0.03,
           up=[(0.25, 0.14), (0.55, 0.12), (0.85, 0.05)], pitch=[(0.18, 62), (0.5, 22), (0.85, -6)],
           flex=[(0.2, 38), (0.55, 20), (0.85, 0)], fold=[]),
    body=walk_body,
)
TROT = Gait(
    'trot', 0.7, 3.9, {'bl': 0.0, 'fr': 0.0, 'br': 0.5, 'fl': 0.5},
    f=dict(duty=0.38, middle=0.06, off=46, sink=17, carry=0.22, blade=8, side=-0.04,
           up=[(0.25, 0.30), (0.5, 0.33), (0.8, 0.13)], pitch=[(0.22, 100), (0.5, 62), (0.85, -6)],
           flex=[(0.2, 58), (0.5, 38), (0.85, 0)], fold=[(0.2, 62), (0.45, 98), (0.72, 34), (0.93, 2)]),
    b=dict(duty=0.38, middle=0.05, off=44, sink=16, carry=0.22, blade=0, side=-0.05,
           up=[(0.25, 0.24), (0.52, 0.24), (0.83, 0.09)], pitch=[(0.2, 74), (0.5, 34), (0.85, -6)],
           flex=[(0.2, 50), (0.55, 30), (0.85, 0)], fold=[]),
    body=trot_body,
)
GALLOP = Gait(
    'gallop', 16 / 30, 10.0, {'bl': 0.0, 'br': 0.125, 'fl': 0.375, 'fr': 0.5},
    f=dict(duty=0.225, middle=0.08, off=52, sink=30, carry=0.10, blade=13, side=-0.05,
           up=[(0.22, 0.42), (0.45, 0.52), (0.75, 0.36), (0.9, 0.14)], pitch=[(0.22, 118), (0.45, 96), (0.8, 10), (0.93, -8)],
           flex=[(0.2, 70), (0.5, 55), (0.85, 5)], fold=[(0.2, 82), (0.42, 112), (0.68, 52), (0.88, 6)]),
    b=dict(duty=0.225, middle=0.16, off=50, sink=26, carry=0.10, blade=0, side=-0.08,
           up=[(0.22, 0.34), (0.5, 0.36), (0.8, 0.17)], pitch=[(0.2, 92), (0.5, 48), (0.85, -8)],
           flex=[(0.2, 60), (0.5, 42), (0.85, 0)], fold=[]),
    body=gallop_body,
)


class Act:
    """A clip in place: `scene(pose, t, p)` moves the trunk at t seconds, the share p, and answers the hooves."""

    def __init__(self, name, seconds, scene, blinks, landings=None):
        self.name, self.frames, self.scene, self.blinks, self.landings = name, round(seconds * FPS), scene, blinks, landings or {}
        self.seconds = self.frames / FPS

    def pose(self, pose, t):
        hooves = self.scene(pose, t, t / self.seconds)
        return {name: solve(pose, name, hooves.get(name) or Hoof(0, 0, 0, 0)) for name in LEGS}

    def blink(self, t):
        """How far the eyes are shut, 0 to 1."""
        return min(1, 1.4 * max([0, *(1 - abs(t - at) / 0.11 for at in self.blinks)]))

    def record(self):
        return {'duration': round(self.seconds, 4), 'speed': 0, 'landings': self.landings}


def flick(t, at, seconds=0.28):
    """A quick turn there and back."""
    return max(0, math.sin(math.pi * min(1, max(0, (t - at) / seconds))))


def idle(pose, t, p):
    breath = math.sin(2 * math.pi * 3 * p)
    # the weight goes over to the left and the right hind leg rests on its toe
    rest = ease(0.22, 0.38, p) * (1 - ease(0.74, 0.90, p))
    trunk(pose, up=-0.004 + 0.004 * breath - 0.012 * rest, side=0.028 * rest - 0.004, pitch=0.35 * breath, roll=2.4 * rest, twist=-2.0 * rest, yaw=0.8 * rest, arch=0.5 * breath)
    nod = ease(0.50, 0.58, p) * (1 - ease(0.60, 0.72, p))
    look = ease(0.05, 0.25, p) * (1 - ease(0.70, 0.95, p))
    neck(pose, down=1.6 * breath * 0.6 + 5 * nod, head=2 - 1.0 * breath + 9 * nod, side=7 * look, look=5 * look)
    ears(pose, 4 + 26 * flick(t, 0.8) + 22 * flick(t, 1.12, 0.22) + 8 * look, 4 + 28 * flick(t, 2.75) + 6 * nod, 3)
    dock(pose, -3 + 1.5 * breath, 12 * math.sin(2 * math.pi * p) + 5 * math.sin(4 * math.pi * p + 1))
    ahead, up = on_toe(0.03 * rest, 30 * rest)
    return {'br': Hoof(ahead, up, 30 * rest, -8 * rest)}


def rear(pose, t, p):
    line = lambda *stops: keys(p, stops, False)
    s = pose.spec
    hip = s['upper_bl'][1]
    about = Vector((0, hip.y, hip.z))
    rise = line((0, 0), (0.10, 0.06), (0.20, 0.10), (0.42, 0.98), (0.52, 1.04), (0.66, 0.96), (0.86, 0.02), (0.90, -0.03), (1, 0))
    gather = line((0, 0), (0.12, 1), (0.30, 0.6), (0.50, 0.25), (0.70, 0.5), (0.90, 0.9), (1, 0))
    paw = ease(0.30, 0.40, p) * (1 - ease(0.66, 0.76, p))
    beat = 2 * math.pi * (p - 0.34) / 0.19
    trunk(pose, up=-0.05 * gather - 0.13 * rise, ahead=-0.05 * gather - 0.30 * rise, pitch=2.5 * gather - 50 * rise, arch=9 * gather + 3 * rise,
          roll=1.6 * paw * math.sin(beat), about=about)
    neck(pose, down=line((0, 0), (0.12, 14), (0.26, -10), (0.42, 14), (0.55, 20), (0.70, 8), (0.88, 16), (1, 0)),
         head=line((0, 0), (0.12, 8), (0.26, -8), (0.45, 20), (0.60, 24), (0.75, 4), (0.90, 10), (1, 0)), side=5 * paw * math.sin(beat / 2))
    ears(pose, 30 * rise, 30 * rise, 0)
    dock(pose, 16 * rise + 6 * gather, 10 * paw * math.sin(beat))
    pose.set('jaw', turn(X, 13 * ease(0.34, 0.42, p) * (1 - ease(0.60, 0.70, p))))
    out = {}
    for name, leave, land, phase in (('fl', 0.19, 0.86, 0.0), ('fr', 0.165, 0.89, math.pi)):
        off = ease(leave, leave + 0.12, p) * (1 - ease(land - 0.13, land, p))
        reach = 0.5 + 0.5 * math.sin(beat + phase)
        reach = lerp(0.35, reach, paw)
        aloft = Hoof(lerp(0.10, 0.46, reach), lerp(0.50, 0.62, reach) + 0.03 * math.cos(beat + phase) * paw, lerp(108, 42, reach), lerp(-62, -28, reach), 0, 0, 1, lerp(2, -14, reach))
        tip = 38 * ease(leave - 0.08, leave + 0.01, p) * (1 - ease(leave + 0.01, leave + 0.10, p))
        ahead, up = on_toe(0, tip)
        flat_ = Hoof(ahead, up, tip, 0)
        both = {k: lerp(getattr(flat_, k), getattr(aloft, k), off) for k in vars(aloft)}
        out[name] = Hoof(**both)
    return out


def graze(pose, t, p):
    whole = 2 * math.pi * p
    trunk(pose, up=-0.05, ahead=0.05, side=0.012 * math.sin(whole), pitch=8, roll=0.8 * math.sin(whole), arch=3 + 0.5 * math.sin(3 * whole))
    pluck = math.sin(7 * whole)
    # it lifts its head a little, chews and goes down again
    chew = ease(0.52, 0.60, p) * (1 - ease(0.76, 0.86, p))
    side = 7 * math.sin(whole) + 1.5 * math.sin(3 * whole)
    goal = 0.075 + 0.016 * pluck * (1 - chew) + 0.16 * chew
    low, high = 60.0, 170.0
    for _ in range(18):
        down = (low + high) / 2
        # the head hangs steeply whatever the neck does, the horn then points ahead
        neck(pose, down=down, head=26 - down + 4 * pluck * (1 - chew) - 6 * chew, side=side, look=side * 0.5, shares=(0.40, 0.29, 0.20, 0.11))
        if (pose.of('head') @ pose.spec['head'][2]).z > goal:
            low = down
        else:
            high = down
    ears(pose, 8 + 30 * flick(t, 1.7) + 24 * flick(t, 3.4), 8 + 28 * flick(t, 2.2) + 26 * flick(t, 4.3), 6)
    pose.set('jaw', turn(X, 3.5 + 3.5 * math.sin(10 * whole)))
    dock(pose, -4, 16 * math.sin(2 * whole) + 8 * math.sin(3 * whole + 1))
    return {'fl': Hoof(0.30, 0, 0, 0), 'fr': Hoof(-0.20, 0, 0, 0), 'bl': Hoof(-0.10, 0, 0, 0), 'br': Hoof(0.10, 0, 0, 0)}


IDLE = Act('idle', 4.0, idle, (1.0, 2.9))
REAR = Act('rear', 2.4, rear, (), {'fl': 0.86, 'fr': 0.89})
GRAZE = Act('graze', 5.0, graze, (0.9, 3.6))


def write(rig, name, frames, pose_at, blink=None):
    """Bakes a clip: `pose_at(pose, seconds)` sets a pose; the last frame of a loop is its first."""
    from blender_unicorn_rig import bones_of

    spec = bones_of(rig)
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    slot = action.slots.new(id_type='OBJECT', name='unicorn')
    bag = action.layers.new('clip').strips.new(type='KEYFRAME').channelbag(slot, ensure=True)
    rest = {b: rig.data.bones[b].matrix_local.to_quaternion() for b in spec}
    turns, shifts, worst = {}, {}, 0
    for f in range(frames + 1):
        pose = Pose(spec)
        over = pose_at(pose, f / FPS) or {}
        worst = max([worst, *over.values()])
        for b in pose.moved:
            shift, q = pose.basis(b)
            q = rest[b].inverted() @ q @ rest[b]
            if turns.get(b):
                q.make_compatible(turns[b][-1])
            turns.setdefault(b, []).append(q)
            shifts.setdefault(b, []).append(rest[b].inverted() @ shift)
    print(f'{name}: {frames} frames, a leg {worst * 100:.1f} cm too short at worst')

    def curves(bone, path, rows):
        for k in range(len(rows[0])):
            curve = bag.fcurves.new(f'pose.bones["{bone}"].{path}', index=k)
            curve.keyframe_points.add(len(rows))
            curve.keyframe_points.foreach_set('co', [x for f, v in enumerate(rows) for x in (f, v[k])])
            for point in curve.keyframe_points:
                point.interpolation = 'LINEAR'

    for b, rows in turns.items():
        if b != 'root':
            curves(b, 'rotation_quaternion', rows)
        if max(s.length for s in shifts[b]) > 1e-4:
            curves(b, 'location', shifts[b])
    if blink:
        # both bones run up the eye
        shut = [blink(f / FPS) for f in range(frames + 1)]
        for side in 'lr':
            curves(f'eye_{side}', 'scale', [(1, 1 - 0.98 * x, 1) for x in shut])
            curves(f'eye_{side}', 'location', [(0, -0.012 * x, 0) for x in shut])
            curves(f'lid_{side}', 'scale', [(1, 1 - 0.45 * x, 1) for x in shut])
            curves(f'lid_{side}', 'location', [(0, -0.026 * x, 0) for x in shut])
    rig.animation_data_create()
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, action)
    strip.action_slot = slot
    track.mute = True
