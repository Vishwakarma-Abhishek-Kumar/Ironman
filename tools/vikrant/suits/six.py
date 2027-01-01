"""The other six suits on the fitted armour of sleek.py. Each has a chest, shoulders and light of its own, and something on his helmet."""
import math
import numpy as np
import sleek
from forge import Ball
from sleek import E, Flat, both, ready, torso, arms, legs
from designs import rgb

PAINT = {k: {n: rgb(c) for n, c in v.items()} for k, v in {
    'firestorm': dict(main='7a100a', alt='1c100e', edge='a03a1e', dark='150b09', glow='ff6a1a', ice='ff9a2a', eye='ffd9a0', hot='ffb84a'),
    'frost':     dict(main='245c9c', alt='0f2c54', edge='74c4f0', dark='080f1a', glow='58c8ff', ice='9fe2ff', eye='d2f3ff', hot='d8f6ff'),
    'quantum':   dict(main='2a2070', alt='121030', edge='6350b4', dark='090816', glow='b45cff', ice='b45cff', eye='eed6ff', hot='ead0ff'),
    'void':      dict(main='16122a', alt='0d0b18', edge='3c2a72', glass='2a1f52', dark='08070c', glow='7c30ff', ice='7c30ff', eye='c9a4ff', hot='a86cff'),
    'celestial': dict(main='dcdce4', alt='a86a26', edge='d8943a', dark='3a3a46', glow='ffae32', ice='ffae32', eye='fff0c4', hot='fff0c4'),
    'omega':     dict(main='15161c', alt='a0641c', edge='d8943a', dark='0a0b0e', glow='ffae1f', ice='ffae1f', eye='ffe9b0', hot='ffe2a0'),
}.items()}


class Side:
    """Round his head with the poles at his ears: no outline is squeezed over the crown. Give it degrees as a Ball has them, through at()."""
    far = .998
    def __init__(self, ball): self.c, self.on, self.scale = ball.c, ball.on, ball.scale
    def ray(self, u, v):
        t, e = math.radians(u), math.radians(v); d = np.array([math.sin(e), -math.cos(t) * math.cos(e), math.sin(t) * math.cos(e)]); return self.c + d, -d
    @staticmethod
    def at(line):
        out = []
        for a, e in line:
            a, e = math.radians(a), math.radians(e); x, y, z = math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e); f = math.degrees(math.atan2(z, y)); out.append((f + 360 if f < -90 else f, math.degrees(math.asin(x))))
        return out
    @classmethod
    def whole(cls, line):
        """The same over both halves: the line starts and ends on his middle."""
        h = cls.at(line); return h + [(f, -v) for f, v in h[::-1] if abs(v) > .01]


def lit(s, paint, make):
    """Something of light, in another colour than the suit's."""
    was = s.paint['glow']; s.paint['glow'] = s.paint[paint]; make(); s.paint['glow'] = was


def tube(s, joint, path, r, paint='glow', kind=None, mirror=False, closed=False, sides=6, ends=.15):
    """A rod along a curve in space, drawn thin at its ends."""
    P = np.array(path, float); q = 1 if s.fine < .02 else 2; P = P[::q] if closed or len(P) % 2 else P; n = len(P); pts, F = [], []
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; side = np.cross(T[0], (.3, .2, .93)); side /= np.linalg.norm(side)
    for i in range(n):
        side = side - T[i] * (side @ T[i]); side /= np.linalg.norm(side); w = np.cross(T[i], side); k = 1 if closed else ends + (1 - ends) * min(1, 4 * min(i, n - 1 - i) / (n - 1))
        for a in range(sides): t = math.tau * a / sides; pts.append(P[i] + (side * math.cos(t) + w * math.sin(t)) * r * k)
    for i in range(n if closed else n - 1):
        for a in range(sides): b = (a + 1) % sides; j = (i + 1) % n; F.append([i * sides + a, i * sides + b, j * sides + b, j * sides + a])
    s.put(joint, pts, F, [paint] * len(F), kind, mirror)


def curve(points, n=24):
    """A smooth line through the points."""
    P = np.array(points, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for t in np.linspace(0, len(P) - 3 - 1e-6, n + 1):
        i = int(t); t -= i; a, b, c, d = P[i:i + 4]; out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


def fire(s, joint, path, high, out=(0, 0, 1), seed=0., mirror=False, kind='fire'):
    """A curtain the flames burn on (plates.js draws them): its foot along `path`. Red is how far along, green how high, blue where its flames start from."""
    P = curve(path, 24 if s.fine < .02 else 12); n, H = len(P), 5; way = np.array(out, float); ways = [way] * n if way.ndim == 1 else curve(way, n - 1); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); pts, F, C = [], [], []
    for i in range(n):
        k = i / (n - 1); h = high * (.55 + .45 * math.sin(math.pi * k))
        for j in range(H + 1): v = j / H; pts.append(P[i] + ways[i] * h * v + np.array((0, .03, 0)) * v * v)
    raw = lambda i, j: (min(1, L[i] * 2), j / H, seed)
    for i in range(n - 1):
        for j in range(H): F.append([i * (H + 1) + j, (i + 1) * (H + 1) + j, (i + 1) * (H + 1) + j + 1, i * (H + 1) + j + 1]); C.append(('raw', [raw(i, j), raw(i + 1, j), raw(i + 1, j + 1), raw(i, j + 1)]))
    s.paint['raw'] = (1, 1, 1); s.put(joint, pts, F, C, kind, mirror)


# ---- the parts they share, each with its own lines -------------------------------------------------
# His head is the same in all of them: his own helmet, painted by the game (armour.js). Here is only what stands on it.
def helmet(s, m):
    """The smooth surface of his helmet, for `seat`."""
    if 'mask' not in s.body.trees: H = m['H']; H.on = ('helmet',); s.body.even('mask', H, np.arange(-180, 180, 4), np.arange(-40, 90.1, 4), 4); H.on = ('mask',)


def seat(s, m, at, tip, deep=.004):
    """Moves a horn or crystal out, or in, to where his helmet is."""
    at, tip, c = np.array(at, float), np.array(tip, float), m['H'].c; d = (at - c) / np.linalg.norm(at - c); h = s.body.hit(('mask',), c + d, -d, .998); to = c + d * ((1 - h if h else .11) - deep); return to, tip + to - at


def trap(s, m):
    """What rises from his shoulders to his jaw at the sides and behind, and stays open at his throat."""
    if 'trap' not in s.body.trees:
        from mathutils.bvhtree import BVHTree
        N = m['N']; us, vs = np.arange(-180, 180, 3), np.arange(-20, 90.1, 2.5); P = []
        for v in vs:
            for u in us:
                o, d = [np.array(x, float) for x in N.ray(u, v)]; h = s.body.hit(('yoke',), o, d, N.far); low = 1 - h if h else .1; a = abs(u); e = math.radians(v)
                open_ = np.interp(a, (0, 28, 62, 100, 180), (0, .0, 1, 1, .9)); best = low
                ks = np.linspace(low, .30, 90); flat = ks * math.cos(e); z = N.c[2] + ks * math.sin(e)
                on = ks[(z < np.interp(flat, (.088, .100, .120, .150, .185, .215), (1.676, 1.642, 1.612, 1.586, 1.562, 1.535))) & (flat > .086 - .004 * (a > 120))]; best = on[-1] if len(on) else low
                P.append(N.c - d * (low + (best - low) * open_))
        W = len(us); s.body.trees['trap'] = BVHTree.FromPolygons([tuple(p) for p in P], [[e * W + a, e * W + (a + 1) % W, (e + 1) * W + (a + 1) % W, (e + 1) * W + a] for e in range(len(vs) - 1) for a in range(W)]); s.body.evened.add('trap')
    T = Ball(m['N'].c, .14, ('trap',)); return T


def collar(s, m, main='main', alt='alt'):
    """Armour from his neck to his shoulders, in two plates, with a line of light where they meet."""
    N, Y = m['N'], Flat(s, m, False, 'N'); s.plate('chest', N, Y([(.003, 1.486), (.028, 1.492), (.110, 1.545), (.146, 1.548), (.128, 1.580), (.085, 1.600), (.050, 1.592), (.003, 1.556)]), .010, alt, mirror=True, **E)
    T = trap(s, m); p = lambda l, paint, u=.006, **k: s.plate('chest', T, l, u, paint, mirror=True, **{**E, 'dense_by': .7, **k})
    p([(46, 44), (62, 36), (84, 31), (106, 33), (104, 44), (100, 58), (84, 62), (66, 60), (52, 54)], main, .009); p([(110, 34), (140, 42), (172, 48), (172, 66), (140, 66), (106, 59)], main)


def gem(s, m, grow=-.013, sharp=True):
    if 'gem' not in s.body.trees:
        way = lambda az, el: (math.sin(math.radians(az)) * math.cos(math.radians(el)), -math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el)))
        s.body.planes('gem', 'cap', m['S'].c, [(way(a, e), h) for a, e, h in ((80, 66, .002), (28, 34, .0), (88, 32, .003), (146, 34, .0), (4, -4, .0), (56, -6, .002), (116, -6, .002), (172, -4, .0), (30, -38, .0), (88, -40, .0), (148, -38, .0), (-40, 30, .004), (216, 30, .004))], grow, .0022 if sharp else .012)
    m['S'].on = ('gem',); return m['S']


CAP = [(-36, 8), (4, -2), (44, -17), (78, -35), (116, -18), (160, -4), (200, 8), (212, 34), (190, 64), (90, 84), (0, 66), (-38, 36)]
UNDER = [(-26, 2), (8, -7), (44, -22), (78, -41), (118, -23), (160, -9), (194, 2), (186, -28), (114, -48), (78, -60), (38, -48), (-4, -30)]
RIM = [(-34, 3), (4, -5), (44, -20), (78, -38.5), (117, -21), (160, -7), (200, 4)]


def limbs(s, m):
    """The light down his arms: as Shadow has it."""
    U, A = m['U'], m['A']
    s.line('upperArmL', U, [(45, 1.392), (43, 1.350), (38, 1.302)], 0.0035, .0095, mirror=True)
    s.line('foreArmL', A, [(106, 1.212), (101.5, 1.064)], 0.0040, .0125, mirror=True)
    s.line('foreArmL', A, [(9, 1.206), (22, 1.064)], 0.0034, .0120, mirror=True)


def start(s, m):
    ready(s, m); F, K = Flat(s, m), Flat(s, m, True); torso(s, m); arms(s, m); legs(s, m); limbs(s, m)
    C = m['C']; p = lambda l, paint='main', u=.013, **k: s.plate('chest', C, F(l), u, paint, mirror=True, **{**E, **k})
    line = lambda l, w=.0036, u=.0135, **k: s.line('chest', C, F(l, False), w, u, mirror=True, **k)
    s.line('chest', C, K([(.0095, 1.48), (.0095, 1.22)], False), 0.0021, .0095, mirror=True); s.line('chest', C, K([(.040, 1.440), (.100, 1.3835), (.140, 1.405)], False), 0.0031, .0115, mirror=True)
    for l, w, u in (([(.003, 1.3385), (.030, 1.3475), (.060, 1.3650), (.090, 1.3870), (.146, 1.4010)], .0030, .0105), ([(.0595, 1.364), (.0575, 1.33), (.0525, 1.285), (.0445, 1.235), (.030, 1.17)], .0031, .0090)): line(l, w, u)
    return C, F, K, p, line


def half(l, c, k): return [(c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k) for x, y in l]


# ---- the six ---------------------------------------------------------------------------------------
def firestorm(s, m):
    """Deep red over char, with a flame for a heart and fire on his shoulders."""
    C, F, K, p, line = start(s, m); helmet(s, m)
    collar(s, m)
    p([(.040, 1.518), (.112, 1.531), (.158, 1.520), (.173, 1.462), (.168, 1.446), (.046, 1.497)], u=.015)
    p([(.044, 1.490), (.164, 1.440), (.150, 1.409), (.090, 1.394), (.058, 1.371), (.028, 1.354), (.019, 1.351), (.038, 1.446)], face=F([(.051, 1.480), (.155, 1.437), (.146, 1.432), (.080, 1.410), (.046, 1.444)], step=9), proud=.002)
    line([(.046, 1.4935), (.106, 1.4685), (.166, 1.4435)], .0040, .0140)
    p([(.002, 1.343), (.014, 1.348), (.040, 1.446), (.030, 1.482), (.042, 1.516), (.002, 1.500)], 'alt', .010)
    flame = [(0, 1.422), (.014, 1.428), (.024, 1.444), (.024, 1.462), (.017, 1.476), (.014, 1.464), (.009, 1.482), (0, 1.512)]
    s.glow('chest', C, F(both(flame)), .0165, bevel=.0005); lit(s, 'hot', lambda: s.glow('chest', C, F(both(half(flame, (0, 1.437), .52))), .0185, bevel=.0005))
    line([(.148, 1.5375), (.112, 1.5385), (.052, 1.5265), (.036, 1.509)], .0036); line([(.172, 1.440), (.145, 1.394), (.140, 1.392)], .003, .0115)
    S = gem(s, m); q = lambda l, paint='main', u=.012, **k: s.plate('upperArmL', S, l, u, paint, mirror=True, **{**E, 'bevel': .003, 'dense_by': .5, **k})
    q([(-36, 2), (4, -6), (34, 10), (60, -10), (88, 14), (116, -8), (146, 10), (168, -8), (200, 2), (212, 34), (190, 64), (90, 84), (0, 66), (-38, 36)]); q(UNDER, 'alt', .004)
    s.line('upperArmL', S, [(-34, -4), (4, -12), (34, 4), (60, -16), (88, 8), (116, -14), (146, 4), (168, -14), (198, -4)], .0050, .0118, mirror=True, dense_by=.5)
    # fire runs from his neck over his shoulders and down his arms, in the line he is seen by from ahead and from behind
    def round_(r, y, a0, a1, up, n=7):
        t = [math.radians(a) for a in np.linspace(a0, a1, n)]; d = [np.array((math.sin(a) * .75, .10, math.cos(a) * .55 + up)) for a in t]
        return [np.array((.215 + r * math.sin(a), y, 1.475 + r * math.cos(a))) for a in t], [x / np.linalg.norm(x) for x in d]
    for r, y, a0, a1, up, high, seed in ((.108, .030, -42, 128, .55, .190, .15), (.100, .078, -50, 112, .75, .205, .55), (.112, -.004, -10, 122, .45, .130, .85)):
        P, D = round_(r, y, a0, a1, up); fire(s, 'upperArmL', P, high, D, seed, True)
    fire(s, 'upperArmL', [(.285, -.055, 1.50), (.265, -.030, 1.555), (.250, .020, 1.578), (.262, .075, 1.560), (.280, .105, 1.505)], .210, [(.3, -.25, 1), (.2, -.1, 1), (.15, .05, 1), (.2, .25, 1), (.3, .4, 1)], .47, True)  # and across them, for who sees him from the side
    fire(s, 'chest', [(.045, .078, 1.622), (.085, .074, 1.606), (.130, .064, 1.592), (.185, .050, 1.580)], .190, [(.02, .12, 1), (.05, .12, 1), (.12, .1, 1), (.2, .1, 1)], .35, True)
    fire(s, 'foreArmL', [(.262, .050, 1.08), (.262, .058, 1.14), (.252, .060, 1.215)], .075, (.45, .5, .75), .7, True)


def frost(s, m):
    """Steel blue under ice, and a great cut diamond that lights it."""
    C, F, K, p, line = start(s, m); helmet(s, m)
    for at, tip, w in (((.066, -.045, 1.850), (.080, -.012, 1.892), .011), ((.079, -.020, 1.825), (.096, .018, 1.858), .010), ((.084, .000, 1.795), (.100, .034, 1.814), .009)): s.spike('head', *seat(s, m, at, tip), w, w * .7, 'ice', sides=5, rings=2, mirror=True, kind='helmice', shape=[(0, .9), (.5, 1), (1, .05)])
    collar(s, m)
    dia = [(0, 1.420), (.041, 1.474), (0, 1.522)]; wide = [(0, 1.404), (.053, 1.474), (0, 1.535)]
    s.plate('chest', C, F(both(wide)), .0135, 'edge', **E); s.glow('chest', C, F(both(dia)), .0185, bevel=.0005); lit(s, 'hot', lambda: s.glow('chest', C, F(both(half(dia, (0, 1.473), .66))), .0215, bevel=.0005))
    p([(.018, 1.518), (.030, 1.506), (.060, 1.489), (.166, 1.505), (.158, 1.524), (.112, 1.533), (.052, 1.526)], u=.016)
    p([(.060, 1.476), (.168, 1.498), (.173, 1.462), (.150, 1.409), (.090, 1.394), (.058, 1.371), (.028, 1.354), (.003, 1.343), (.003, 1.398), (.030, 1.428)], face=F([(.066, 1.470), (.158, 1.488), (.163, 1.462), (.145, 1.436), (.078, 1.408), (.042, 1.430)], step=9), proud=.002)
    line([(.056, 1.4825), (.110, 1.4935), (.168, 1.5015)], .0042, .0150); line([(.150, 1.5385), (.112, 1.5400), (.050, 1.5330), (.012, 1.5240)], .003)
    S = gem(s, m); q = lambda l, paint='main', u=.012, **k: s.plate('upperArmL', S, l, u, paint, mirror=True, **{**E, 'bevel': .003, 'dense_by': .5, **k})
    q(CAP); q(UNDER, 'alt', .004); s.line('upperArmL', S, RIM, .0042, .0115, mirror=True, dense_by=.5)
    rnd = np.random.default_rng(4); c = m['S'].c  # ice has grown over them
    for az, el, long, w in ((30, 52, .060, .020), (62, 62, .085, .024), (95, 50, .105, .027), (128, 58, .085, .024), (160, 44, .065, .020), (48, 30, .045, .018), (82, 24, .060, .021), (112, 30, .060, .020), (20, 24, .034, .015), (144, 20, .040, .017), (70, 82, .060, .020), (150, 74, .060, .019)):
        a, e = math.radians(az), math.radians(el); d = np.array((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); at = s.body.hit(('gem',), c + d, -d, .998); at = c + d * ((1 - at) if at else .1)
        t = d + np.array((.35, .25, .55)) + rnd.normal(0, .12, 3); t /= np.linalg.norm(t); s.spike('upperArmL', at - t * .012, at + t * long * .44, w * .8, w * .55, 'ice', sides=6, rings=3, mirror=True, kind='ice', side=rnd.normal(0, 1, 3), shape=[(0, .85), (.55, 1), (.62, .95), (1, .04)])
    for az, z, l in ((90, 1.225, .05), (110, 1.195, .042), (74, 1.20, .036)):
        a = math.radians(az); o, d = m['A'].ray(az, z); k = s.body.hit(('fore',), o, d, .998) or .95; at = np.array(o) + np.array(d) * k; t = np.array((math.sin(a) * .6, .25, .9)); t /= np.linalg.norm(t); s.spike('foreArmL', at - t * .008, at + t * l, .014, .010, 'ice', sides=5, rings=2, mirror=True, kind='ice', shape=[(0, .9), (.5, 1), (1, .05)])


def quantum(s, m):
    """Violet and glossy, a ring for a heart, and cells of light that are not quite fixed to him."""
    C, F, K, p, line = start(s, m); helmet(s, m)
    collar(s, m); c = np.array((0, 1.482)); arc = lambda r, a0, a1, n=12: [(r * math.sin(math.radians(a)), c[1] - r * math.cos(math.radians(a))) for a in np.linspace(a0, a1, n)]
    s.plate('chest', C, F(both(arc(.047, 0, 180, 13))), .0125, 'alt', **E)
    line(arc(.0385, 0, 180, 18), .0062, .0165, taper=False); lit(s, 'hot', lambda: s.glow('chest', C, F(both(arc(.019, 0, 180, 9))), .0175, bevel=.0005))
    p([(.053, 1.489), (.049, 1.512), (.112, 1.533), (.158, 1.522), (.173, 1.462), (.163, 1.436), (.100, 1.448), (.054, 1.468)], u=.016)
    p([(.052, 1.462), (.100, 1.442), (.160, 1.430), (.150, 1.409), (.090, 1.394), (.058, 1.371), (.028, 1.354), (.020, 1.351), (.022, 1.432), (.044, 1.449)], face=F([(.056, 1.454), (.100, 1.435), (.146, 1.426), (.134, 1.416), (.076, 1.398), (.036, 1.408), (.034, 1.430)], step=9), proud=.001)
    line([(.054, 1.465), (.100, 1.445), (.164, 1.4330)], .0036, .0145)
    line([(.005, 1.4385), (.0165, 1.428), (.0115, 1.352)], .0044); line([(.0385, 1.507), (.050, 1.5195), (.112, 1.5405), (.160, 1.529)], .0048); line([(.174, 1.452), (.144, 1.395), (.136, 1.392)], .003, .0115)
    S = gem(s, m, -.012, False); q = lambda l, paint='main', u=.012, **k: s.plate('upperArmL', S, l, u, paint, mirror=True, **{**E, 'bevel': .003, 'dense_by': .5, **k})
    q(CAP); q(UNDER, 'alt', .004); s.line('upperArmL', S, RIM, .0046, .0115, mirror=True, dense_by=.5)
    s.line('upperArmL', S, [(-34, 50), (10, 50), (44, 44), (70, 34), (90, 22)], .0046, .0138, mirror=True, dense_by=.5)
    for az, el, r in ((62, 8, 10), (88, 2, 10), (75, 24, 10)):  # cells
        six = [(az + r * math.sin(math.radians(a)) / math.cos(math.radians(el)), el + r * math.cos(math.radians(a))) for a in range(0, 361, 60)]
        s.line('upperArmL', S, six, .0026, .0138, mirror=True, taper=False, dense_by=.5)
    for x, y, z, r, j in ((.335, .03, 1.60, .020, 'upperArmL'), (.372, .05, 1.535, .013, 'upperArmL'), (.300, .07, 1.655, .012, 'upperArmL'), (.345, .09, 1.44, .010, 'upperArmL'), (.150, .15, 1.66, .016, 'chest')):
        n = np.array((.45, -.85, .25)); n /= np.linalg.norm(n); u = np.cross(n, (0, 0, 1)); u /= np.linalg.norm(u); w = np.cross(u, n); ring = [np.array((x, y, z)) + (u * math.sin(a) + w * math.cos(a)) * r for a in np.arange(12) * math.tau / 12]
        ring = [np.array((x, y, z)) + (u * math.sin(i * math.tau / 6) + w * math.cos(i * math.tau / 6)) * r for i in range(6)]; ring = [ring[i // 2] if i % 2 == 0 else (ring[i // 2] + ring[(i // 2 + 1) % 6]) / 2 for i in range(12)]
        tube(s, j, ring, .0016, 'glow', 'floatglow', True, True, 4)


def jag(line, much, seed, step=.018):
    """An outline broken like glass."""
    rnd = np.random.default_rng(seed); L = np.array(line, float); out = []
    for a, b in zip(L, np.roll(L, -1, 0)):
        d = b - a; n = max(1, int(np.hypot(*d) / step)); out += [tuple(a + d * i / n + (np.array((-d[1], d[0])) / np.hypot(*d) * rnd.uniform(-much, much) if i else 0)) for i in range(n)]
    return out


def shatter(region, n, seed, even=.65, slim=2.0):
    """The pieces `region` breaks into: many small ones where it was struck, a few large ones further off."""
    rnd = np.random.default_rng(seed); R = np.array(region, float); lo, hi = R.min(0), R.max(0); size = hi - lo
    from forge import gap
    hit = lo + size * rnd.uniform(.3, .7, 2); seeds = []
    while len(seeds) < n:
        p = lo + size * rnd.random(2) if rnd.random() < even else hit + size * rnd.normal(0, .22, 2)
        if gap(p[None], R)[0] > 0 and all(np.hypot(*((p - q) / size)) > .5 / math.sqrt(n) for q in seeds): seeds.append(p)
    th, k = rnd.uniform(.3, 1.2), slim; w = np.array((math.cos(th), math.sin(th))); M = np.diag(1 / size) @ (np.eye(2) + (k - 1) * np.outer(w, w)) @ np.diag(1 / size); out = []
    for p in seeds:
        cell = R.copy()
        for q in seeds:
            if q is p or not len(cell): continue
            d = M @ (q - p); c = d @ ((p + q) / 2); new = []  # the half nearer to p
            for a, b in zip(cell, np.roll(cell, -1, 0)):
                x, y = d @ a - c, d @ b - c
                if x <= 0: new.append(a)
                if (x < 0) != (y < 0) and x != y: new.append(a + (b - a) * x / (x - y))
            cell = np.array(new)
        if len(cell) > 2: out.append(cell)
    return out


def broken(s, joint, on, region, n, seed, up=.012, deep=.0040, mirror=False, gaps=(.0005, .0024), kind=None, **k):
    """Black glass over light: shards of all sizes, some sunk and some standing off, and the light uneven in the cracks."""
    from forge import area, inset
    rnd = np.random.default_rng(seed + 100); sc = np.array(on.scale)
    for cell in shatter(region, max(3, n // 3), seed + 7):  # what shines through
        was = s.paint['glow']; s.paint['glow'] = tuple(x * rnd.choice((.5, .8, 1., 1.15)) for x in was); s.plate(joint, on, cell, deep, 'glow', None, mirror=mirror, kind=('helm' if joint == 'head' else '') + 'deepglow', bevel=.0004, smooth=3, groove=0); s.paint['glow'] = was
    for i, cell in enumerate(shatter(region, n, seed)):
        L = np.array(cell) * sc; L = L if area(L) > 0 else L[::-1]; keep = [L[0]]
        for q in L[1:]:
            if np.hypot(*(q - keep[-1])) > .004: keep.append(q)
        if len(keep) > 3 and np.hypot(*(keep[0] - keep[-1])) < .004: keep.pop()
        L = np.array(keep)
        if len(L) < 3 or area(L) < .00006: continue
        L = inset(L, rnd.uniform(*gaps)); L = np.array(jag(L, .0016, seed * 31 + i, .013))
        if area(L) < .00003: continue
        s.plate(joint, on, L / sc, up + rnd.choice((-.0035, -.001, 0, .002, .005)), ('main', 'alt', 'main', 'glass')[rnd.integers(4)], mirror=mirror, kind=kind, **{**E, 'edge': .0011, 'bevel': .0010, 'smooth': 3, **k})


def rift(s, joint, on, flat, region, side, starts, wide, up, rnd):
    """How glass breaks: a crack runs from each of `starts` until it meets the edge or another crack, and others leave it on the way."""
    from forge import gap
    R, net = np.array(region, float), []; cross = lambda a, b: a[0] * b[1] - a[1] * b[0]
    def draw(P, w0, w1):
        sc = np.array(on.scale); Q = np.array(flat([(x * side, z) for x, z in P], False), float) * sc; d = np.gradient(Q, axis=0); d /= np.hypot(*d.T)[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1)
        w = np.linspace(w0, w1, len(Q)) / 2 * rnd.uniform(.65, 1.35, len(Q)); s.glow(joint, on, [*((Q + n * w[:, None]) / sc), *((Q - n * w[:, None]) / sc)[::-1]], up, bevel=.0003, smooth=3, dense_by=.5)
    todo = [(np.array(at, float), math.radians(deg), long, wide, 2) for at, deg, long in starts]
    while todo:
        at, way, long, w, forks = todo.pop(0); P, h, gone, met = [at], way, 0, False
        while gone < long and not met:
            step = rnd.uniform(.010, .030); h = way + rnd.uniform(-.42, .42); d = step * np.array((math.cos(h), math.sin(h))); best = 1
            for a, b in net:
                e = b - a; k = cross(d, e)
                if abs(k) < 1e-12: continue
                u, v = cross(a - P[-1], e) / k, cross(a - P[-1], d) / k
                if .02 < u < best and 0 <= v <= 1: best, met = u, True
            q = P[-1] + d * best
            if gap(q[None], R)[0] < .003: met = True; break
            P.append(q); gone += step * best
            if forks and not met and rnd.random() < .36: todo.append((q, h + rnd.choice((-1, 1)) * rnd.uniform(.7, 1.3), long * rnd.uniform(.4, .8), w * .68, forks - 1))
        if len(P) < 2: continue
        if len(P) == 2: P.insert(1, (P[0] + P[1]) / 2)
        net += list(zip(P, P[1:])); draw(P, w, w * .55 if met else .0003)


def cracks(s, joint, on, region, n, seed, up, even, slim, thin=1.):
    """Light in the cracks of one solid piece, between the shards it would break into."""
    rnd, seen, R = np.random.default_rng(seed + 9), set(), [np.array(x, float) for x in region]
    for cell in shatter(region, n, seed, even, slim):
        for a, b in zip(cell, np.roll(cell, -1, 0)):
            key = tuple(sorted((tuple(np.round(a / 3).astype(int)), tuple(np.round(b / 3).astype(int))))); mid = (a + b) / 2
            if key in seen or np.hypot(*((b - a) * on.scale)) < .012 or min(np.hypot(*(mid - x - (y - x) * np.clip((mid - x) @ (y - x) / max((y - x) @ (y - x), 1e-9), 0, 1))) for x, y in zip(R, R[1:] + R[:1])) < 2.5: continue
            seen.add(key); d = np.array((a[1] - b[1], b[0] - a[0])) * .07; s.line(joint, on, [a, a + (b - a) * .3 + d * rnd.uniform(-1, 1), a + (b - a) * .65 + d * rnd.uniform(-1, 1), b], rnd.choice((.0014, .0022, .0036)) * thin, up, mirror=True, dense_by=.5)


def void(s, m):
    """Broken black glass with light in the cracks, and thorns where it stands off him."""
    ready(s, m); C, U, A, T, L = m['C'], m['U'], m['A'], m['T'], m['L']; F, K = Flat(s, m), Flat(s, m, True); torso(s, m); arms(s, m); legs(s, m, False)
    helmet(s, m)
    for at, tip, w in (((.030, -.060, 1.880), (.040, .010, 1.955), .011), ((.070, -.030, 1.850), (.108, .035, 1.915), .012), ((.088, -.030, 1.790), (.135, .030, 1.820), .010), ((.072, -.085, 1.700), (.100, -.055, 1.668), .008)): s.spike('head', *seat(s, m, at, tip), w, w * .55, 'main', sides=6, rings=4, mirror=True, bend=(.004, 0, 0), side=(0, 1, 0), shape=[(0, 1.1), (.4, .7), (1, .03)])
    collar(s, m)
    for side, l in ((1, [(.012, 1.50), (.034, 1.515), (.040, 1.540), (.074, 1.548), (.086, 1.575), (.108, 1.570)]), (1, [(.040, 1.540), (.030, 1.560), (.044, 1.580)]), (-1, [(.030, 1.497), (.052, 1.524), (.048, 1.552), (.080, 1.566), (.104, 1.552), (.130, 1.560)]), (-1, [(.048, 1.552), (.022, 1.545)])): s.line('chest', m['N'], [(a * side, b) for a, b in Flat(s, m, False, 'N')(l, False)], .0013, .0120)
    # one piece of black glass on each side, struck: the cracks run out from where it was hit, and fork, and die away
    pec = [(.003, 1.516), (.052, 1.528), (.112, 1.533), (.158, 1.521), (.173, 1.465), (.150, 1.409), (.090, 1.394), (.058, 1.371), (.028, 1.354), (.003, 1.343)]
    s.plate('chest', C, F(pec), .0125, 'main', mirror=True, **E)
    for side, seed, starts in ((1, 5, (((.030, 1.518), -52, .24), ((.164, 1.474), 200, .17), ((.066, 1.382), 82, .12), ((.128, 1.526), 250, .09))), (-1, 8, (((.146, 1.518), 236, .24), ((.010, 1.448), 24, .17), ((.140, 1.412), 128, .12)))):
        rift(s, 'chest', C, F, pec, side, starts, .0034, .0143, np.random.default_rng(seed))
    for l in ([(.0595, 1.364), (.050, 1.345), (.061, 1.322), (.047, 1.296), (.055, 1.268), (.038, 1.236), (.043, 1.205), (.028, 1.17)], [(.072, 1.335), (.086, 1.318), (.080, 1.296), (.101, 1.279), (.096, 1.250)]): s.line('chest', C, F(l, False), .0020, .0098, mirror=True)
    for l in ([(.010, 1.47), (.016, 1.43), (.006, 1.39), (.015, 1.34), (.007, 1.29), (.013, 1.22)], [(.016, 1.43), (.048, 1.415), (.060, 1.437), (.098, 1.395), (.140, 1.408)], [(.015, 1.34), (.050, 1.352), (.072, 1.325), (.112, 1.335)]): s.line('chest', C, K(l, False), .0026, .0118, mirror=True)
    S = gem(s, m); s.plate('upperArmL', S, CAP, .012, 'main', mirror=True, **{**E, 'bevel': .003, 'dense_by': .5})
    cracks(s, 'upperArmL', S, CAP, 17, 41, .0134, .8, 1.5)
    s.line('upperArmL', S, RIM, .0030, .0115, mirror=True, dense_by=.5)
    s.plate('upperArmL', S, jag(UNDER, 2.5, 40, 18), .004, 'alt', mirror=True, **{**E, 'bevel': .003, 'dense_by': .5})
    zig = lambda j, on, l, u, w=.0028: s.line(j, on, l, w, u, mirror=True)
    zig('upperArmL', U, [(50, 1.395), (40, 1.375), (56, 1.352), (38, 1.330), (48, 1.302)], .0100); zig('upperArmL', U, [(56, 1.352), (86, 1.344), (96, 1.322)], .0100, .0020)
    zig('foreArmL', A, [(100, 1.212), (112, 1.185), (92, 1.155), (116, 1.122), (98, 1.094), (106, 1.064)], .0128); zig('foreArmL', A, [(92, 1.155), (60, 1.142), (48, 1.110), (28, 1.100)], .0128, .0020); zig('foreArmL', A, [(9, 1.206), (22, 1.17), (8, 1.13), (22, 1.064)], .0122, .0024)
    zig('thighL', T, [(64, 1.050), (50, .990), (70, .930), (44, .870), (58, .810), (34, .742)], .0098, .0034); zig('thighL', T, [(50, .990), (20, .965), (8, .915), (-14, .900)], .0098, .0022); zig('thighL', T, [(70, .930), (100, .905), (112, .850)], .0098, .0022)
    zig('shinL', L, [(56, .525), (44, .470), (64, .420), (46, .360), (56, .300), (32, .222)], .0122, .0034); zig('shinL', L, [(44, .470), (18, .450), (22, .400), (-4, .375)], .0128, .0020)
    for at, tip, w in (((.235, .00, 1.560), (.262, .045, 1.690), .020), ((.285, .01, 1.530), (.352, .050, 1.635), .019), ((.305, .01, 1.470), (.392, .045, 1.520), .016), ((.235, .09, 1.545), (.262, .165, 1.640), .016)): s.spike('upperArmL', at, tip, w, w * .5, 'main', bend=(.008, 0, .0), side=(0, 1, 0), sides=6, rings=5, mirror=True, shape=[(0, 1.1), (.35, .75), (1, .03)])
    for j, pts in (('upperArmL', [(.262, .045, 1.69), (.285, .050, 1.725), (.268, .060, 1.755), (.292, .065, 1.785)]), ('upperArmL', [(.352, .05, 1.635), (.382, .055, 1.652), (.380, .06, 1.690), (.402, .065, 1.708)]), ('chest', [(.090, .10, 1.63), (.118, .125, 1.675), (.098, .135, 1.715), (.128, .15, 1.745)])): tube(s, j, curve(pts, 12), .0019, 'glow', 'floatglow', True, sides=4, ends=.1)
    for i, (x, y, z, w) in enumerate(((.345, .02, 1.585, .013), (.372, .05, 1.560, .009), (.300, .06, 1.640, .011), (.325, .10, 1.655, .008), (.385, .01, 1.480, .010), (.165, .15, 1.665, .010))):  # splinters that hang by him
        rnd = np.random.default_rng(i); d = rnd.normal(0, 1, 3); d /= np.linalg.norm(d); s.spike('upperArmL' if x > .2 else 'chest', np.array((x, y, z)) - d * w, np.array((x, y, z)) + d * w * 1.3, w * .62, w * .25, 'glass', sides=5, rings=2, mirror=True, kind='float', side=rnd.normal(0, 1, 3), shape=[(0, .15), (.45, 1), (1, .05)])
    for x, z in ((.268, 1.235), (.270, 1.185)): s.spike('foreArmL', (x, .025, z), (x + .050, .050, z + .050), .013, .007, 'main', side=(0, 0, 1), sides=6, rings=3, mirror=True, shape=[(0, 1.1), (.4, .7), (1, .03)])


def celestial(s, m):
    """White and gold, with a halo, and wings that are only light."""
    G = dict(E, edge=.0034); C, F, K, p, line = start(s, m); helmet(s, m)
    for z, l in ((1.800, .085), (1.778, .068), (1.757, .050)): s.spike('head', *seat(s, m, (.094, -.045, z), (.112, -.045 + l, z + l * .62)), .0100, .0030, 'alt', bend=(.004, 0, -.006), side=(0, -.5, .85), sides=6, rings=4, mirror=True, shape=[(0, .7), (.4, 1), (1, .05)])
    at = np.array((0, -.035, 1.925)); up = np.array((.06, -.34, 1.)); up /= np.linalg.norm(up); u = np.cross(up, (0, 1., 0)); u /= np.linalg.norm(u); w = np.cross(up, u)
    tube(s, 'head', [at + (u * math.sin(a) + w * math.cos(a)) * .176 for a in np.arange(72) * math.tau / 72], .0030, 'glow', 'helmglow', False, True, 6)
    collar(s, m)
    dia = [(0, 1.430), (.018, 1.447), (.032, 1.478), (.022, 1.502), (0, 1.513)]
    s.plate('chest', C, F(both(half(dia, (0, 1.474), 1.34))), .0145, 'alt', **E); s.glow('chest', C, F(both(dia)), .0180, bevel=.0005); lit(s, 'hot', lambda: s.glow('chest', C, F(both(half(dia, (0, 1.474), .66))), .0205, bevel=.0005))
    p([(.020, 1.524), (.040, 1.508), (.049, 1.480), (.112, 1.500), (.166, 1.502), (.158, 1.524), (.112, 1.534), (.052, 1.531)], u=.016, **{k: G[k] for k in ('edge',)})
    p([(.048, 1.472), (.112, 1.493), (.169, 1.495), (.173, 1.462), (.150, 1.409), (.090, 1.394), (.058, 1.371), (.028, 1.354), (.003, 1.343), (.006, 1.414), (.030, 1.436)], face=F([(.056, 1.467), (.112, 1.485), (.160, 1.487), (.163, 1.462), (.145, 1.436), (.078, 1.408), (.034, 1.428)], step=9), proud=.002, edge=.0034)
    line([(.050, 1.4755), (.112, 1.4965), (.168, 1.4985)], .0034, .0150); line([(.150, 1.5385), (.112, 1.5410), (.050, 1.5380), (.008, 1.5230)], .0032)
    S = gem(s, m, -.012, False); q = lambda l, paint='main', u=.012, **k: s.plate('upperArmL', S, l, u, paint, mirror=True, **{**E, 'bevel': .003, 'dense_by': .5, 'edge': .003, **k})
    q([(-36, 30), (20, 22), (70, 8), (100, 6), (160, 20), (210, 30), (190, 64), (90, 84), (0, 66)], 'alt', .017); q([(-36, 0), (4, -9), (44, -20), (70, -24), (120, -18), (160, -11), (200, 0), (208, 25), (160, 15), (100, 1), (70, 3), (20, 17), (-34, 25)]); q(UNDER, 'alt', .004)
    s.line('upperArmL', S, [(-35, 27.5), (20, 19.5), (70, 5.5), (100, 3.5), (160, 17.5), (209, 27.5)], .0046, .0150, mirror=True, dense_by=.5)
    # wings: feathers of light that stand behind his shoulders
    for i, (tx, tz, wx) in enumerate(((.285, 1.700, .034), (.330, 1.650, .034), (.352, 1.575, .028))):
        a = np.array((.105 + .012 * i, .135, 1.50 - .035 * i)); b = np.array((tx, .215 + .012 * i, tz)); d = b - a; n = np.array((-d[2], 0, d[0])); n /= np.linalg.norm(n); rise = np.array((.03, 0, .035))
        outer = curve([a, a + d * .35 + n * wx * .9 + rise * .6, a + d * .75 + n * wx + rise * .5, b], 20); inner = curve([b, a + d * .72 - n * wx * .55, a + d * .35 - n * wx * .4, a], 20)
        tube(s, 'chest', np.vstack([outer, inner[1:]]), .0034, 'glow', 'floatglow', True, sides=5, ends=.3); tube(s, 'chest', curve([a, a + d * .4 + n * wx * .2 + rise * .3, a + d * .85 + n * wx * .2], 12), .0010, 'glow', 'floatglow', True, sides=4)


def omega(s, m):
    """Black and gold in three storeys, a crown, and the last letter for a heart."""
    C, F, K, p, line = start(s, m); helmet(s, m)
    for x, y, z, top, w in ((0, -.158, 1.836, .078, .013), (.030, -.148, 1.838, .064, .012), (.058, -.126, 1.836, .056, .011), (.080, -.094, 1.830, .052, .010), (.092, -.056, 1.822, .048, .010)):
        o = np.array((x, y + .055, 0)) / np.hypot(x, y + .055); s.spike('head', *seat(s, m, (x, y, z), (x + o[0] * .016, y + o[1] * .010 + .012, z + top)), w, w * .42, 'alt', sides=6, rings=3, side=np.array((-o[1], o[0], 0)), mirror=x > 0, shape=[(0, .9), (.3, 1), (1, .05)])
    collar(s, m, 'main', 'alt')
    for x, y, r in ((.088, -.050, 0), (.104, -.005, 0), (.096, .045, 0)):  # it stands up round his neck
        o = np.array((x, y - .01, 0)); o /= np.linalg.norm(o); t = np.array((-o[1], o[0], 0)) * .023; b = np.array((x, y, 1.585)); e = b + o * .030 + (0, 0, .072); s.slab('chest', [b - t, b + t, e + t * .9, e - t * .9], .007, 'main', 'edge', .003, mirror=True, side=o)
    c = 1.484; arc = lambda r, a0, a1, n: [(r * math.sin(math.radians(a)), c + r * math.cos(math.radians(a))) for a in np.linspace(a0, a1, n)]
    s.plate('chest', C, F(both([(0, 1.420), (.050, 1.428), (.058, 1.470), (.048, 1.512), (.020, 1.532), (0, 1.534)])), .0125, 'alt', **{**E, 'edge': .003})
    lit(s, 'hot', lambda: line([*arc(.034, 0, 142, 14), (.0165, 1.4455), (.042, 1.4455)], .0085, .0175, taper=False))
    p([(.064, 1.474), (.056, 1.514), (.112, 1.533), (.158, 1.522), (.173, 1.470), (.110, 1.462)], u=.017, edge=.0032)
    p([(.064, 1.467), (.110, 1.455), (.172, 1.462), (.150, 1.409), (.090, 1.394), (.058, 1.371), (.028, 1.354), (.003, 1.343), (.006, 1.413), (.056, 1.432)], face=F([(.070, 1.459), (.110, 1.447), (.160, 1.454), (.144, 1.434), (.080, 1.404), (.060, 1.424)], step=9), proud=.002, edge=.0032)
    line([(.160, 1.529), (.112, 1.5400), (.054, 1.5215)], .0038); line([(.0605, 1.440), (.0665, 1.470), (.0600, 1.502)], .003, .0140)
    S = gem(s, m, -.022); q = lambda l, paint='main', u=.012, **k: s.plate('upperArmL', S, l, u, paint, mirror=True, **{**E, 'bevel': .003, 'dense_by': .5, 'edge': .0036, **k})
    for lo, hi, up, paint in ((-44, -14, .006, 'main'), (-17, 18, .017, 'alt'), (12, 52, .028, 'main')): q([(-34, lo + 14), (10, lo + 5), (66, lo - 3), (110, lo - 3), (160, lo + 5), (206, lo + 14), (200, hi), (150, hi + 3), (90, hi + 7), (28, hi + 3), (-28, hi)], paint, up)
    q([(-28, 54), (28, 57), (90, 61), (150, 57), (200, 54), (190, 68), (90, 84), (0, 68)], 'alt', .024)
    s.line('upperArmL', S, [(-32, 24), (10, 15), (66, 7), (110, 7), (160, 15), (204, 24)], .0044, .0215, mirror=True, dense_by=.5); s.line('upperArmL', S, [(-32, -5), (10, -14), (66, -22), (110, -22), (160, -14), (204, -5)], .0044, .0115, mirror=True, dense_by=.5)
    s.spike('upperArmL', (.262, .030, 1.575), (.335, .050, 1.690), .040, .008, 'alt', bend=(.010, 0, -.006), side=(0, 1, 0), sides=6, rings=5, mirror=True, shape=[(0, 1), (.5, .8), (1, .06)])
    s.plate('foreArmL', m['A'], [(48, 1.250), (90, 1.262), (140, 1.250), (132, 1.140), (92, 1.105), (54, 1.140)], .019, 'alt', mirror=True, **{**E, 'edge': .003})


SUITS = dict(firestorm=firestorm, frost=frost, quantum=quantum, void=void, celestial=celestial, omega=omega)
sleek.SUITS.update(SUITS); sleek.PAINT.update(PAINT)
