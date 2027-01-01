"""One fitted armour for every suit, sunk into the outline he has in his own (SINK; hero.js draws him in under it by as much), and what each suit has of its own: face, chest, shoulders, light.
The pieces fill him edge to edge with a few millimetres between them; the light comes out of those gaps. Measures: see forge.py."""
import math
import numpy as np
from forge import Front, Round, Ball, Along, JOINT
from designs import rgb

PAINT = {k: {n: rgb(c) for n, c in v.items()} for k, v in {
    'shadow': dict(main='2d2943', alt='211e32', edge='453d68', dark='100d17', cloth='3d3950', hem='5d5788', glow='b04dff', ice='b04dff'),
}.items()}
E = dict(trim='edge', edge=.0019, bevel=.0016, groove=0, smooth=5)
SINK = dict(C=-.010, N=-.009, S=-.010, U=-.008, A=-.009, T=-.0085, L=-.0105)  # by how much the armour stands off what it lies on, so that its top is his outline
both = lambda l: [*l, *[(-x, y) for x, y in l[::-1] if x]]


def maps():
    C = Round('chest', 'hips', .13, ('torso',)); C.a, C.b = np.array((0, .012, 1.6)), np.array((0, .012, 1.1))
    return dict(C=C, H=Ball((0, -.055, 1.765), .115, ('mask',)), S=Ball((.215, .022, 1.475), .095, ('cap',)), N=Ball((0, .01, 1.45), .14, ('yoke',)), B=Round('head', 'chest', .06, ('face',)),
                U=Round('upperArmL', 'foreArmL', .06, ('arm',)), A=Round('foreArmL', 'handL', .05, ('fore',)), L=Round('shinL', 'footL', .07, ('shin',)), D=Along(.146, .035, .055, ('boot',)), T=Round('thighL', 'shinL', .08, ('thigh',)))


def ready(s, m):
    """The smooth surfaces everything lies on."""
    if 'torso' in s.body.trees: return
    for k, name, on, us, vs, n in (('C', 'torso', ('chest', 'hips'), np.arange(-180, 180, 2.5), np.arange(1.09, 1.631, .006), 46), ('N', 'yoke', ('chest',), np.arange(-180, 180, 3), np.arange(-20, 90.1, 3), 10),
                                   ('S', 'cap', ('upperArmL',), np.arange(-180, 180, 5), np.arange(-60, 90.1, 5), 16), ('U', 'arm', ('upperArmL', 'foreArmL'), np.arange(-180, 180, 5), np.arange(1.25, 1.44, .006), 20),
                                   ('A', 'fore', ('foreArmL', 'handL'), np.arange(-180, 180, 5), np.arange(1.01, 1.31, .006), 20),
                                   ('T', 'thigh', ('thighL', 'shinL'), np.arange(-180, 180, 5), np.arange(.60, 1.12, .008), 22), ('L', 'shin', ('shinL',), np.arange(-180, 180, 5), np.arange(.14, .62, .008), 22)):
        map = m[k]; own, map.on = map.on, on; s.body.even(name, map, us, vs, n, SINK[k]); map.on = own


class Flat:
    """Outlines are drawn from ahead, or behind, in metres, and go on him round his middle: no plate is stretched at his sides."""
    def __init__(self, s, m, back=False, to='C'): self.s, self.to, self.y = s, m[to], 1 if back else -1; self.trees = ('torso', 'yoke') if to == 'N' else ('torso',)
    def __call__(self, line, close=True, step=.02):
        L = np.array(line, float); ends = np.roll(L, -1, 0) if close else L[1:]; out = []
        for a, b in zip(L, ends): n = max(1, int(np.hypot(*(b - a)) / step)); out += [a + (b - a) * i / n for i in range(n)]
        if not close: out.append(L[-1])
        res = []
        for x, z in out:
            h = self.s.body.hit(self.trees, (x, self.y, z), (0, -self.y, 0), 1.02) or .95; q = np.array((x, self.y * (1 - h), z))
            if self.to.__class__ is Ball: q = q - self.to.c; res.append((math.degrees(math.atan2(q[0], -q[1])), math.degrees(math.asin(q[2] / np.linalg.norm(q)))))
            else: a = math.degrees(math.atan2(q[0], -(q[1] - .012))); res.append((a % 360 if self.y > 0 else a, z))  # behind him 180 is the middle, not the end
        return res


def torso(s, m, up=.008):
    """Below the chest and behind: the same for all."""
    C = m['C']; F, K = Flat(s, m), Flat(s, m, True); p = lambda on, l, paint='main', u=up, **k: s.plate('chest', C, on(l) if isinstance(on, Flat) else l, u, paint, mirror=True, **{**E, **k})
    p(F, [(.003, 1.381), (.034, 1.371), (.058, 1.361), (.054, 1.332), (.003, 1.338)], 'alt', .006)
    p(F, [(.003, 1.333), (.053, 1.327), (.049, 1.287), (.003, 1.291)], 'alt', .006)
    p(F, [(.003, 1.286), (.048, 1.282), (.041, 1.238), (.003, 1.238)], 'alt', .006)
    p(F, [(.003, 1.233), (.040, 1.233), (.027, 1.172), (.003, 1.155)], 'alt', .006)
    p(C, [(33, 1.358), (62, 1.376), (100, 1.400), (106, 1.352), (72, 1.318), (34, 1.326)])
    p(C, [(33, 1.321), (71, 1.313), (106, 1.346), (109, 1.290), (73, 1.258), (31, 1.281)])
    p(C, [(30, 1.276), (72, 1.253), (109, 1.285), (112, 1.222), (72, 1.190), (24, 1.208)])
    p(C, [(76, 1.462), (116, 1.478), (112, 1.412), (66, 1.388)], 'alt')
    s.plate('chest', m['N'], Flat(s, m, True, 'N')([(.012, 1.600), (.060, 1.596), (.118, 1.572), (.062, 1.530), (.012, 1.510)]), .008, 'alt', mirror=True, **E)
    p(K, [(.012, 1.502), (.060, 1.522), (.128, 1.566), (.150, 1.53), (.150, 1.445), (.100, 1.388), (.026, 1.440)], u=.010)
    p(K, [(.012, 1.436), (.024, 1.434), (.098, 1.381), (.142, 1.405), (.126, 1.318), (.062, 1.280), (.012, 1.315)])
    p(K, [(.012, 1.309), (.060, 1.274), (.122, 1.310), (.112, 1.212), (.050, 1.180), (.012, 1.196)], 'alt')
    for z in np.arange(1.215, 1.44, .047): s.plate('chest', C, K([(.0065, z + .036), (.0065, z + .004), (0, z), (-.0065, z + .004), (-.0065, z + .036), (0, z + .040)]), .010, 'alt', **E)


def arms(s, m):
    U, A = m['U'], m['A']; p = lambda j, on, l, paint='main', u=.007, **k: s.plate(j, on, l, u, paint, mirror=True, **{**E, **k})
    p('upperArmL', U, [(-60, 1.405), (22, 1.400), (40, 1.375), (34, 1.300), (0, 1.285), (-55, 1.298)], 'alt')
    p('upperArmL', U, [(48, 1.395), (118, 1.395), (128, 1.360), (118, 1.305), (42, 1.305)])
    p('upperArmL', U, [(136, 1.400), (232, 1.400), (238, 1.305), (126, 1.305)], 'alt')
    p('foreArmL', A, [(118, 1.285), (205, 1.285), (215, 1.250), (165, 1.218), (112, 1.245)], u=.009)
    p('foreArmL', A, [(12, 1.212), (58, 1.236), (100, 1.214), (97, 1.062), (26, 1.062)], u=.010)
    p('foreArmL', A, [(112, 1.216), (160, 1.210), (208, 1.222), (200, 1.062), (106, 1.062)], 'alt', .009)
    p('foreArmL', A, [(6, 1.204), (-60, 1.222), (-142, 1.214), (-150, 1.062), (18, 1.062)], 'alt')
    p('foreArmL', A, [(-176, 1.056), (-60, 1.056), (30, 1.056), (30, 1.026), (-60, 1.026), (-176, 1.026)], u=.010, groove=0)
    p('foreArmL', A, [(36, 1.056), (176, 1.056), (176, 1.026), (36, 1.026)], u=.010)


def boots(s, m):
    D = m['D']
    if 'boot' not in s.body.trees: D.on = ('footL',); s.body.even('boot', D, np.arange(-110, 111, 5), np.arange(-.203, .156, .007), 14, -.007, loop=False); D.on = ('boot',)
    p = lambda l, paint='main', u=.007, **k: s.plate('footL', D, l, u, paint, mirror=True, **{**E, **k})
    p([(-80, -.118), (0, -.104), (80, -.118), (86, -.168), (52, -.198), (-52, -.198), (-86, -.168)], u=.009)
    p([(-58, -.111), (0, -.097), (58, -.111), (50, -.010), (0, .008), (-50, -.010)])
    p([(66, -.110), (92, -.112), (98, .140), (64, .148), (56, .0)], 'alt'); p([(-56, .0), (-64, .148), (-98, .140), (-92, -.112), (-66, -.110)], 'alt')
    s.line('footL', D, [(62, -.108), (53.5, -.004), (60, .140)], .0038, .0095, mirror=True)


def legs(s, m, light=True):
    boots(s, m)
    T, L = m['T'], m['L']; p = lambda j, on, l, paint='main', u=.008, **k: s.plate(j, on, l, u, paint, mirror=True, **{**E, **k})
    p('thighL', T, [(-34, 1.000), (20, 1.045), (62, 1.060), (58, .860), (30, .735), (-8, .715), (-30, .800)])
    p('thighL', T, [(68, 1.062), (122, 1.050), (126, .860), (100, .745), (38, .735), (64, .860)], 'alt')
    p('thighL', T, [(130, 1.000), (200, .985), (206, .800), (180, .730), (110, .745), (132, .860)], 'alt')
    p('shinL', L, [(-42, .600), (0, .612), (42, .600), (48, .535), (0, .500), (-48, .535)], u=.016)
    p('shinL', L, [(-50, .525), (0, .490), (-.5, .200), (-30, .215), (-54, .380)], u=.011)
    p('shinL', L, [(3, .490), (50, .525), (54, .380), (30, .215), (3, .200)], u=.011)
    p('shinL', L, [(60, .540), (118, .560), (130, .420), (108, .230), (38, .215), (61, .380)], 'alt', .009)
    p('shinL', L, [(125, .560), (235, .560), (232, .400), (210, .230), (115, .230), (137, .420)], 'alt', .009)
    p('shinL', L, [(242, .560), (302, .540), (299, .380), (322, .215), (217, .230), (239, .400)], 'alt', .009)
    if light:
        s.line('thighL', T, [(65, 1.050), (61, .860), (34, .742)], 0.0041, .0095, mirror=True)
        s.line('shinL', L, [(54, .525), (57.5, .380), (34, .222)], 0.0041, .0115, mirror=True)


def hood(s, cloth='cloth', hem='hem'):
    """A deep hood, open round his face, and its cloth over his shoulders."""
    q = 1 if s.fine < .02 else 2; W, D = 120 // q, 64 // q; P, F, paints = [], [], []
    bump = lambda x, c, w: np.exp(-((x - c) / w) ** 2)
    phi = np.arange(W) / W * math.tau; up, side = np.cos(phi), np.sin(phi)
    fold = lambda k: (.0050 * np.sin(5 * phi + 9 * k) * np.clip(k * 3, 0, 1) + .0020 * np.sin(13 * np.abs(phi - math.pi) + 6 * k)) * np.sin(math.pi * min(1, k * 1.05)) * np.clip(.75 - up, .25, 1)
    smooth, side2 = fold, np.minimum(phi, math.tau - phi)
    def crease(d, wide, sharp=.036): return np.where(d > 0, np.exp(-d / wide), np.exp(d / sharp))  # a fold of cloth: a long slope and a short one
    def fold(k):  # they fall from his crown down the side to his jaw
        on = np.sin(math.pi * np.clip((side2 - .35) / 2.5, 0, 1)) ** .7; out = smooth(k) * .35
        for k0, lean, high, wide in ((.17, .05, .0070, .09), (.37, -.07, .0120, .13), (.60, -.12, .0110, .13), (.80, -.09, .0060, .09)): out = out + high * on * crease(k - k0 - lean * (side2 - 1.5), wide)
        return (out - .005 * on) * min(1, k * 8) * min(1, (1 - k) * 5)
    rim = -.118 - .070 * np.clip(up, 0, 1) ** 1.3 - .022 * bump(up, -.45, .35) + .040 * np.clip(-up - .55, 0, 1) / .45  # how far ahead its edge is, all round
    def ring(k, thin=0.):
        wide = np.interp(k, (0, .15, .5, 1), (.112, .131, .148, .140)); top = np.interp(k, (0, .15, .5, 1), (.124, .158, .190, .172)); low = np.interp(k, (0, .2, 1), (.178, .178, .172))
        kk = max(0, (k - .52) / .48); shut = math.sqrt(max(0, 1 - kk ** 2.2)); hang = max(0, 1 - kk ** 3) ** .5
        # a round crown, sides that run out as they come down to a corner at his jaw, and in again under it
        slope = np.interp(up, (-1, -.86, -.68, -.5, -.2, .2, .55, .85, 1), (.55, .84, 1.16, 1.21, 1.12, 1.07, 1.14, 1.16, 1.0))
        w = wide * slope * np.where(up > 0, shut, shut + (hang - shut) * np.clip(-up * 1.6, 0, 1)) + fold(k) - thin
        h = np.where(up > 0, top * shut, low * hang) - thin; z = 1.737 + .004 * k + h * up + (.007 * bump(side, 0, .22) * (up > 0) * shut)
        return np.stack([w * side, rim + (.158 - rim) * k + .016 * k * hang * np.clip(-up, 0, 1) ** 2, z], 1)
    rows = [ring(k, .007) + (0, .001, 0) for k in (.26, .17, .09, .03)] + [ring(0, .004) - (0, .003, 0), ring(0) - (0, .002, 0)] + [ring(k) for k in np.linspace(.02, 1, D)]
    P = np.vstack(rows); tone = [fold(max(0, (r - 6) / D)) for r in range(len(rows))]
    for r in range(len(rows) - 1):
        for a in range(W): b = (a + 1) % W; F.append([r * W + a, r * W + b, (r + 1) * W + b, (r + 1) * W + a]); paints.append(hem if r in (4, 5) else (cloth, .22) if r < 4 else (cloth, [float(np.clip(1 + 48 * x, .42, 1.45)) for x in (tone[r][a], tone[r][b], tone[r + 1][b], tone[r + 1][a])]))
    G = face_out(P, F, (0, 0, 1.74), len(rows), W, 4); paints = paints if G is F else [(c[0], c[1][::-1]) if isinstance(c, tuple) and np.ndim(c[1]) else c for c in paints]
    s.put('head', P, G, paints, 'helmcloth')
    # over the shoulders: what falls from above on to him, evened out, in folds that run out from his neck
    R, A = 26 // q, 180 // q; z, way = np.zeros((R + 1, A)), []; deg = np.arange(A) / A * 360; t = np.radians(deg)
    # its outline has corners, and it hangs further over his right shoulder than his left
    reach = np.interp(deg, (0, 30, 72, 100, 138, 180, 218, 255, 288, 326, 360), (.156, .130, .186, .194, .152, .150, .154, .208, .204, .134, .156))
    for a in range(A):
        d = np.array([math.sin(t[a]), -math.cos(t[a])]); far = reach[a]; way.append((d, far))
        for r in range(R + 1):
            x, y = d * (.062 + (far - .062) * r / R) + (0, .008); h = s.body.hit(('yoke', 'gem', 'torso'), (abs(x), y, 2), (0, 0, -1), .9); z[r, a] = 2 - h if h else 1.50
    for r in range(1, R + 1): z[r] = np.minimum(z[r], z[r - 1] + .004)
    for _ in range(20 // q): z[1:-1] = (z[1:-1] * 2 + z[:-2] + z[2:] + np.roll(z, 1, 1)[1:-1] + np.roll(z, -1, 1)[1:-1]) / 6; z[-1] = (z[-1] * 2 + np.roll(z[-1], 1) + np.roll(z[-1], -1)) / 4
    k = (np.arange(R + 1) / R)[:, None]; back = np.clip(-np.cos(t), 0, 1); drape = np.zeros((R + 1, A))
    for at, lean, high, wide in ((14, 16, .0080, 15), (48, 20, .0110, 17), (88, -14, .0090, 20), (128, -20, .0100, 18), (166, 12, .0070, 15), (204, -16, .0090, 17), (238, 22, .0130, 18), (276, 16, .0120, 20), (312, -18, .0110, 16), (344, -14, .0070, 13)):
        off = (deg - at - lean * k + 180) % 360 - 180; off = off if lean > 0 else -off; drape += high * np.clip(k * 1.5, 0, 1) * np.where(off > 0, np.exp(-off / wide), np.exp(off / 4.5))
    for at, tilt, high in ((.34, .9, .0110), (.62, 2.6, .0075)):  # it lies in rolls round his neck
        off = k - at - .07 * np.sin(t + tilt) - .03 * np.sin(3 * t + tilt); drape += high * np.where(off > 0, np.exp(-off / .05), np.exp(off / .16))
    z = z + .032 + .002 * k - .011 * k * np.sin(t) ** 4 + .010 * back * k + .008 * np.clip(np.cos(t), 0, 1) ** 2 * k + drape - .005 * k ** 6; z = np.maximum(z, 1.662 - .50 * (reach - .062) * k - .030 * k ** 2 * np.abs(np.sin(t)) - .3 * k ** 2 * np.cos(t) ** 2)
    light = drape - (drape + np.roll(drape, 2, 1) + np.roll(drape, -2, 1) + np.vstack([drape[2:], drape[-2:]]) + np.vstack([drape[:2], drape[:-2]])) / 5
    for _ in range(3): light = (light * 2 + np.roll(light, 1, 1) + np.roll(light, -1, 1)) / 4
    shade = np.clip(k * 2.2 - .35, .12, 1) * np.clip(1 + 230 * light, .45, 1.5)
    P = np.array([[*(way[a][0] * (.062 + (way[a][1] - .062) * r / R) + (0, .008)), z[r, a]] for r in range(R + 1) for a in range(A)] + [[*(way[a][0] * (way[a][1] + .003) + (0, .008)), z[R, a] - .009] for a in range(A)] + [[*(way[a][0] * (way[a][1] - .006) + (0, .008)), z[R, a] - .022] for a in range(A)])
    F = [[r * A + a, r * A + (a + 1) % A, (r + 1) * A + (a + 1) % A, (r + 1) * A + a] for r in range(R + 2) for a in range(A)]
    up = lambda f: f if np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])[2] > 0 else f[::-1]
    flip = up(F[0]) is not F[0]; F = [f[::-1] if flip else f for f in F]
    s.put('chest', P, F, [hem if i // A == R else (cloth, .5) if i // A > R else (cloth, [shade[v // A, v % A] for v in f]) for i, f in enumerate(F)], 'cloth')


def face_out(P, F, c, rows, W, turn):
    """Winds the hood so that its outside is its front: its lining, the first rows, runs the other way by itself."""
    f = F[(rows - 8) * W + 1]; n = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]]); return F if n @ (P[f].mean(0) - c) > 0 else [x[::-1] for x in F]


def shadow(s, m):
    ready(s, m)
    if 'gem' not in s.body.trees:
        way = lambda az, el: (math.sin(math.radians(az)) * math.cos(math.radians(el)), -math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el)))
        s.body.planes('gem', 'cap', m['S'].c, [(way(a, e), h) for a, e, h in ((80, 66, .002), (28, 34, .0), (88, 32, .003), (146, 34, .0), (4, -4, .0), (56, -6, .002), (116, -6, .002), (172, -4, .0), (30, -38, .0), (88, -40, .0), (148, -38, .0), (-40, 30, .004), (216, 30, .004))], -.014)
    m['S'].on = ('gem',)
    C, H, S, U, A, N = [m[k] for k in 'CHSUAN']; F, K, Y = Flat(s, m), Flat(s, m, True), Flat(s, m, False, 'N')
    torso(s, m); arms(s, m); legs(s, m); hood(s)
    p = lambda on, l, paint='main', u=.009, j='chest', **k: s.plate(j, on, l, u, paint, mirror=True, **{**E, **k})
    line = lambda on, l, w, u: s.line('chest', C, on(l, False), w, u, mirror=True)
    # chest: two broad plates under a collar, a line of light between them that falls to a V
    p(C, F([(.002, 1.424), (.030, 1.474), (.112, 1.527), (.158, 1.518), (.172, 1.462), (.140, 1.400), (.070, 1.374), (.002, 1.396)]), u=.013, face=F([(.009, 1.426), (.033, 1.466), (.1115, 1.5205), (.1515, 1.5135), (.162, 1.466), (.147, 1.438), (.076, 1.419)], step=9), proud=.002)
    s.plate('chest', N, Y([(.003, 1.486), (.028, 1.492), (.110, 1.545), (.146, 1.548), (.128, 1.580), (.085, 1.600), (.050, 1.592), (.003, 1.556)]), .011, 'alt', mirror=True, **E)
    line(F, [(.148, 1.5345), (.112, 1.5360), (.070, 1.5085), (.0060, 1.4590), (.0005, 1.4560)], 0.0041, .0135)
    s.glow('chest', C, F([(0, 1.4300), (.0285, 1.4655), (.0325, 1.4655), (0, 1.4240), (-.0325, 1.4655), (-.0285, 1.4655)]), .0165, bevel=.0005)
    line(F, [(.004, 1.3895), (.071, 1.3675), (.136, 1.3915)], 0.0030, .0105)
    line(F, [(.0595, 1.364), (.0575, 1.33), (.0525, 1.285), (.0445, 1.235), (.030, 1.17)], 0.0031, .0090)
    line(K, [(.0095, 1.462), (.0095, 1.22)], 0.0021, .0095)
    line(K, [(.040, 1.440), (.100, 1.3835), (.140, 1.405)], 0.0031, .0115)
    # shoulders: cut from flat planes, a line of light along the crease where they break, a second plate under
    p(S, [(-36, 0), (4, -9), (44, -20), (70, -24), (120, -18), (160, -11), (200, 0), (212, 34), (190, 64), (90, 84), (0, 66), (-38, 36)], u=.012, j='upperArmL', bevel=.003, dense_by=.5)
    p(S, [(-26, -4), (6, -13), (45, -24), (70, -28), (121, -22), (160, -15), (194, -5), (186, -36), (110, -44), (70, -50), (30, -44), (-4, -38)], 'alt', .004, 'upperArmL', dense_by=.5)
    s.line('upperArmL', S, [(-34, 42), (10, 28), (58, 13), (86, 27), (116, 13), (164, 28), (206, 40)], .0050, .0138, mirror=True, dense_by=.5)
    # arms
    s.line('upperArmL', U, [(45, 1.392), (43, 1.350), (38, 1.302)], 0.0035, .0095, mirror=True)
    s.line('foreArmL', A, [(106, 1.212), (101.5, 1.064)], 0.0040, .0125, mirror=True)
    s.line('foreArmL', A, [(9, 1.206), (22, 1.064)], 0.0034, .0120, mirror=True)


SUITS = dict(shadow=shadow)
