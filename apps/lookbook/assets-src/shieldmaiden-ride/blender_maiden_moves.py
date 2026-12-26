"""How the shieldmaiden sits, rides and shoots. A pose is a few numbers and places; the bones follow from them, arms and
legs by two-bone reach. Everything is in her space: the seat is the origin, she looks along -Y."""
from blender_maiden_body import basis
from blender_maiden_kit import *

FPS = 30


def rx(d):
    return turned((1, 0, 0), d)


def ry(d):
    return turned((0, 1, 0), d)


def rz(d):
    return turned((0, 0, 1), d)


def quat(m):
    return Matrix(m.tolist()).to_quaternion()


def mix_rot(a, b, t):
    return np.array(quat(a).slerp(quat(b), float(t)).to_matrix())


def frame_of(z, x):
    """A frame with Z along `z` and X near `x`."""
    z = unit(z)
    x = np.asarray(x, float)
    x = unit(x - z * (x @ z))
    return np.stack([x, np.cross(z, x), z], 1)


def bow_hand(up, ahead):
    """The left hand that holds a bow which points `up` and shoots `ahead`: thumb up, knuckles ahead."""
    return frame_of(ahead, -np.asarray(up, float))


# ---- the poses --------------------------------------------------------------------------------------------

LEFT_RIDE = bow_hand((-0.17, -0.90, 0.38), (0.06, -0.40, -0.90))
# her right hand holds the reins, over the pommel; the unicorn has a bone there
REINS = np.array([-0.012, -0.325, 0.205])
LEAD = frame_of((0.38, -0.86, -0.34), (0.45, -0.1, 1.0))
RIDE = dict(
    hip=np.zeros(3), hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0),
    left=np.array([0.375, -0.150, 0.300]), left_hand=LEFT_RIDE, left_pole=np.array([0.75, 0.55, -0.45]),
    right=REINS - LEAD[:, 2] * 0.066 + LEAD[:, 1] * 0.030, right_hand=LEAD, right_pole=np.array([-0.85, 0.40, -0.45]),
    grip=1.0, fist=1.0, draw=0.0, shrug=(0, 0),
)
PITCH = 35
AIM = unit([0, -math.cos(math.radians(PITCH)), math.sin(math.radians(PITCH))])
DRAWN = 0.47


def aim_pose(draw=1.0):
    """At full draw: her left shoulder ahead, the string at her cheek."""
    p = dict(RIDE)
    up = unit(np.array([0.10, 0, 1]) - AIM * AIM[2])
    cheek = np.array([-0.050, -0.030, 0.575])
    grip = cheek + AIM * DRAWN
    hand = bow_hand(up, AIM)
    p.update(
        spine=(-5, -40, 0), chest=(-7, -18, -3), neck=(-2, 24, 0), head=(-7, 30, 5), left_hand=hand, left=grip - hand @ np.array([0, -0.030, 0.066]),
        left_pole=np.array([0.65, 0.15, -0.75]), draw=draw, fist=0.72, shrug=(4, 6),
    )
    # the string lies on the first joints of three fingers, the palm to her neck
    right = frame_of(unit(AIM * 0.93 + np.array([0.10, 0, 0.05])), (-0.25, -0.1, 1.0))
    p.update(right_hand=right, right=cheek - AIM * 0.105 + np.array([-0.022, 0, -0.004]), right_pole=np.array([-0.55, 1.0, -0.40]))
    return p


def blend(a, b, t):
    out = {}
    for k, v in a.items():
        w = b[k]
        if isinstance(v, np.ndarray) and v.shape == (3, 3):
            out[k] = mix_rot(v, w, t)
        else:
            out[k] = np.asarray(v, float) * (1 - t) + np.asarray(w, float) * t
    return out


def shifted(p, **more):
    """A pose with something added to its numbers; `carry` moves both hands along."""
    q = dict(p)
    carry = more.pop('carry', None)
    if carry is not None:
        q['left'], q['right'] = q['left'] + carry, q['right'] + carry
    for k, v in more.items():
        q[k] = np.asarray(q[k], float) + np.asarray(v, float)
    return q


# ---- the bones --------------------------------------------------------------------------------------------


class Body:
    def __init__(self, rest, parents, joints):
        """`rest` is {bone: 4x4} in her space, `joints` the places arms and legs reach with."""
        self.rest, self.parents, self.j = rest, parents, joints
        self.order = []
        left = dict(parents)
        while left:
            ready = [b for b, p in left.items() if p is None or p not in left]
            self.order += sorted(ready)
            for b in ready:
                del left[b]

    def solve(self, p):
        """{bone: (turn against its rest, place of its head)} of a pose."""
        turn, at = {}, {}

        def hang(bone, own=np.eye(3), shift=None):
            parent = self.parents[bone]
            here = self.rest[bone][:3, 3]
            if parent is None:
                turn[bone], at[bone] = own, here.copy()
            else:
                turn[bone] = turn[parent] @ own
                at[bone] = at[parent] + turn[parent] @ (here - self.rest[parent][:3, 3])
            if shift is not None:
                at[bone] = at[bone] + shift

        def reach(a, b, c, target, pole, a0, b0, c0, out0):
            """Two bones from `a` over `b` to `c`, which goes to `target`; the middle joint gives way to `pole`."""
            s = at[a]
            l1, l2 = np.linalg.norm(b0 - a0), np.linalg.norm(c0 - b0)
            d = target - s
            dist = min(np.linalg.norm(d), (l1 + l2) * 0.998)
            d = unit(d)
            x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
            h = math.sqrt(max(0, l1 * l1 - x * x))
            o = unit(pole - d * (pole @ d))
            mid = s + d * x + o * h
            end = s + d * dist
            turn[a] = basis(mid - s, o) @ basis(b0 - a0, out0).T
            at[b] = mid
            turn[b] = basis(end - mid, o) @ basis(c0 - b0, out0).T
            at[c] = end

        euler = lambda e: rz(e[1]) @ rx(e[0]) @ ry(e[2])
        hang('root')
        hang('hips', euler(p['hips']), p['hip'])
        for b in ('spine', 'chest', 'neck', 'head'):
            hang(b, euler(p[b]))
        for side, sign in (('l', 1), ('r', -1)):
            m = np.array([sign, 1, 1])
            hang(f'shoulder_{side}', ry(-sign * p['shrug'][0 if sign > 0 else 1]))
            hang(f'upper_arm_{side}')
            a0, b0, c0 = (q * m for q in self.j['arm'])
            out0 = unit(b0 - (a0 + c0) / 2) + np.array([0, 0.6, -0.3])
            word = 'left' if sign > 0 else 'right'
            reach(f'upper_arm_{side}', f'forearm_{side}', f'hand_{side}', p[word], p[f'{word}_pole'], a0, b0, c0, out0)
            turn[f'hand_{side}'] = p[f'{word}_hand'] @ self.j[f'hand_{side}'].T
            at[f'pauldron_{side}'] = at[f'upper_arm_{side}']
            turn[f'pauldron_{side}'] = mix_rot(turn[f'shoulder_{side}'], turn[f'upper_arm_{side}'], 0.58)
            hang(f'thigh_{side}')
            a0, b0, c0 = (q * m for q in self.j['leg'][:3])
            out0 = b0 - (a0 + c0) / 2
            reach(f'thigh_{side}', f'shin_{side}', f'foot_{side}', c0, out0, a0, b0, c0, out0)
            turn[f'foot_{side}'] = np.eye(3)
            # fingers bend about the breadth of the hand
            x = self.j[f'hand_{side}'][:, 0]
            close = p['grip'] if sign > 0 else p['fist']
            for name, a, b in (('index', 66, 74), ('fingers', 70, 78), ('thumb', 18, 38)):
                for k, angle in ((1, a), (2, b)):
                    axis = x if name != 'thumb' else unit(x * 0.35 + self.j[f'hand_{side}'][:, 2] * 0.9 * sign)
                    hang(f'{name}{k}_{side}', np.array(Matrix.Rotation(math.radians(angle * close), 3, Vector(axis))))
        for b in ('bow_grip', 'arrow_rest', 'arrow_hand'):
            hang(b)
        d = p['draw']
        x = self.rest['bow_grip'][:3, 0]
        for b, s in (('bow_up', 1), ('bow_low', -1)):
            hang(b, np.array(Matrix.Rotation(math.radians(-13.5 * d * s), 3, Vector(self.j['bow'][:, 0]))))
        back = self.j['bow'][:, 1]
        hang('string_nock')
        at['string_nock'] = at['string_nock'] + turn['bow_grip'] @ back * d * (DRAWN - 0.1195)
        return turn, at


# ---- the clips --------------------------------------------------------------------------------------------

wave = lambda t, phase=0.0: math.sin(2 * math.pi * (t + phase))


def ride_idle(t):
    breath = wave(t * 1.0) * 0.5 + 0.5
    look = smooth(0.12, 0.26, t) * (1 - smooth(0.44, 0.56, t)) - 0.8 * smooth(0.60, 0.72, t) * (1 - smooth(0.86, 0.98, t))
    look = float(look)
    b = wave(t * 2)
    return shifted(RIDE, spine=(-0.8 * b, 1.5 * look, 0.6 * wave(t)), chest=(-1.4 * b, 3 * look, -0.5 * wave(t)), neck=(0.6 * b, 9 * look, 0), head=(0.8 * b + 1.5, 15 * look, 2.0 * look),
                   carry=np.array([0.002 * wave(t), 0, 0.0035 * b]), shrug=(0.9 * b, 0.9 * b), hip=np.array([0.0, 0, 0.0]), fist=0.0 * breath)


def ride_walk(t):
    s, c = wave(t), wave(t * 2)
    return shifted(RIDE, hip=np.array([0.010 * s, 0.010 * c, 0.006 * wave(t * 2, 0.2)]), hips=(-2.0 * c, 3.0 * wave(t, 0.25), 2.6 * s), spine=(1.2 * c, -2.0 * wave(t, 0.25), -2.0 * s), chest=(1.0 * wave(t * 2, 0.1), -1.5 * wave(t, 0.25), -1.2 * s),
                   neck=(-0.6 * c, 0.4 * wave(t, 0.25), 0.4 * s), head=(-0.8 * wave(t * 2, 0.1), 0, 0.4 * s), carry=np.array([0.004 * s, 0.012 * wave(t * 2, 0.15), 0.005 * c]))


def ride_trot(t):
    up = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    up = up**0.85
    jolt = wave(t * 2)
    return shifted(RIDE, hip=np.array([0, -0.045 * up, 0.062 * up + 0.004 * jolt]), hips=(6 + 5 * up, 0, 0), spine=(3 - 2 * up, 0, 0.8 * wave(t)), chest=(1 - 2 * up, 0, -0.8 * wave(t)), neck=(-4, 0, 0), head=(-5 - 1.2 * jolt, 0, 0),
                   carry=np.array([0, -0.030 - 0.012 * up, 0.012 + 0.022 * up]))


def ride_gallop(t):
    s, c = wave(t), wave(t, 0.25)
    return shifted(RIDE, hip=np.array([0, -0.015 + 0.030 * c, 0.030 + 0.020 * s]), hips=(14 - 6 * c, 0, 1.0 * s), spine=(9 + 5 * c, 0, -0.6 * s), chest=(5 + 3 * wave(t, 0.15), 0, 0), neck=(-9 - 2 * c, 0, 0), head=(-11 - 2 * wave(t, 0.2), 0, 0),
                   carry=np.array([0, -0.115 - 0.035 * c, -0.010 + 0.014 * s]), shrug=(3, 3))


def aim_draw(t):
    """The hand goes to the quiver, brings an arrow to the string, then the bow comes up as it is drawn."""
    ready = aim_pose(0.0)
    start = RIDE
    quiver = dict(RIDE)
    quiver.update(spine=(-2, -10, -4), chest=(-1, -12, -4), neck=(3, 6, 0), head=(2, 10, 0), right=np.array([-0.265, 0.02, 0.44]), right_hand=frame_of((-0.10, 0.45, -0.88), (0.3, -0.85, -0.3)), right_pole=np.array([-0.95, 0.5, 0.1]),
                  left=np.array([0.30, -0.27, 0.36]), left_hand=mix_rot(RIDE['left_hand'], ready['left_hand'], 0.45), fist=0.45)
    # nocked, before her breast, the bow half way up
    f = unit(AIM * 0.6 + np.array([0.12, -0.55, 0]))
    low = bow_hand(unit(np.array([-0.35, 0, 1]) - f * f[2]), f)
    grip = np.array([0.075, -0.335, 0.475])
    nocked = dict(ready)
    string = grip - f * 0.125
    nocked.update(spine=(-2, -14, 0), chest=(-3, -18, 0), neck=(2, 12, 0), head=(0, 18, 2), left_hand=low, left=grip - low @ np.array([0, -0.030, 0.066]), left_pole=np.array([0.8, 0.2, -0.6]),
                  right_hand=frame_of(unit(f + np.array([0.35, 0, 0.0])), (-0.2, 0, 1.0)), right=string - f * 0.105 + np.array([-0.03, 0, 0]), right_pole=np.array([-0.95, 0.35, -0.1]), fist=0.72)
    keys = [(0.0, start), (0.27, quiver), (0.56, nocked), (1.0, aim_pose(1.0))]
    for (a, p), (b, q) in zip(keys, keys[1:]):
        if t <= b + 1e-6:
            s = float(smooth(a, b, t))
            out = blend(p, q, s)
            if a == 0.56:
                # the string is drawn as far as the hand is from the bow
                out['draw'] = s
            return out
    return keys[-1][1]


def aim_hold(t):
    tremble = 0.0011 * (wave(t * 5) + 0.6 * wave(t * 8, 0.3))
    b = wave(t)
    p = shifted(aim_pose(1.0), spine=(-0.3 * b, 0, 0), chest=(-0.5 * b, 0, 0), head=(0.4 * b, 0, 0))
    d = np.array([tremble, 0, 0.0008 * wave(t * 7, 0.1) + 0.0015 * b])
    p['left'], p['right'] = p['left'] + d, p['right'] + d * 0.7
    return p


def aim_release(t):
    """The string goes, the hand flies back past her ear, the bow tips ahead; then back into the saddle."""
    p = aim_pose(1.0)
    after = dict(p)
    after.update(right=p['right'] - AIM * 0.13 + np.array([-0.075, 0.02, 0.0]), right_hand=mix_rot(p['right_hand'], frame_of((-0.25, -0.45, 0.85), (0.1, 0.7, 0.4)), 0.7), fist=0.15, draw=0.0, chest=(-8, -21, -3), left=p['left'] + AIM * 0.012 + np.array([0.012, 0, -0.012]))
    tip = bow_hand(unit(np.array([0.05, -0.55, 0.8])), unit(np.array([0, -0.8, -0.55])))
    after['left_hand'] = mix_rot(p['left_hand'], tip, 0.30)
    if t < 0.3:
        s = float(smooth(0, 0.3, t)) ** 0.6
        out = blend(p, after, s)
        snap = t * 15.0
        out['draw'] = max(0.0, 1 - snap * 2.2) if snap < 0.5 else -0.05 * math.exp(-(snap - 0.45) * 1.2) * math.cos(snap * 5)
        return out
    out = blend(after, RIDE, float(smooth(0.34, 1.0, t)))
    return out


CLIPS = {
    # frames, the pose by the share of the clip, whether it loops
    'ride_idle': (120, ride_idle, True), 'ride_walk': (33, ride_walk, True), 'ride_trot': (21, ride_trot, True), 'ride_gallop': (16, ride_gallop, True),
    'aim_draw': (22, aim_draw, False), 'aim_hold': (30, aim_hold, True), 'aim_release': (18, aim_release, False),
}
LOWER = ('root', 'hips', 'thigh_l', 'thigh_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r')


def bake(rig, body):
    """Writes the clips as actions, a key on every frame of the bones they move."""
    s = bpy.context.scene
    s.render.fps = FPS
    rig.animation_data_create()
    rests = {b: Matrix(m.tolist()) for b, m in body.rest.items()}
    for name, (count, pose, _) in CLIPS.items():
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        rig.animation_data.action = action
        rows = {}
        for i in range(count + 1):
            put(rig, body, rests, pose(i / count), lambda b, q, loc: rows.setdefault(b, []).append((q, loc)))
        for b, keys in rows.items():
            if name.startswith('aim') and b in LOWER:
                continue
            pb = rig.pose.bones[b]
            quats = [keys[0][0]]
            for q, _ in keys[1:]:
                quats.append(q if q.dot(quats[-1]) >= 0 else -q)
            locs = np.array([l for _, l in keys])
            moves = b in ('hips', 'string_nock')
            for i, q in enumerate(quats):
                pb.rotation_quaternion = q
                pb.keyframe_insert('rotation_quaternion', frame=i)
                if moves:
                    pb.location = locs[i]
                    pb.keyframe_insert('location', frame=i)
        # every frame has its key: straight from one to the next
        for bag in action.layers[0].strips[0].channelbags:
            for curve in bag.fcurves:
                curve.keyframe_points.foreach_set('interpolation', np.ones(len(curve.keyframe_points), int))
        action.frame_range = (0, count)
    rig.animation_data.action = None
    put(rig, body, rests, RIDE, None)


def put(rig, body, rests, pose, say):
    """Turns a pose into the local turns of the bones."""
    turn, at = body.solve(pose)
    world = {}
    for b in body.order:
        if b not in turn:
            continue
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = turn[b] @ body.rest[b][:3, :3], at[b]
        world[b] = Matrix(m.tolist())
        parent = body.parents[b]
        local = rests[b].inverted() @ (rests[parent] if parent else Matrix()) @ (world[parent].inverted() if parent else Matrix()) @ world[b]
        q, loc = local.to_quaternion(), local.to_translation()
        if say:
            say(b, q, tuple(loc))
        pb = rig.pose.bones[b]
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion, pb.location = q, loc
