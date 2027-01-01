"""The seven suits. Each has a helmet, chest, shoulders, forearms and shins of its own; what it is painted with is in
PAINT (light as the eye gets it, 0 to 1). Measures: see forge.py. The core in his chest is at z 1.49."""
import math
import numpy as np
from forge import Front, Round, Ball, Top, JOINT

rgb = lambda h: tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))
PAINT = {k: {n: rgb(c) for n, c in v.items()} for k, v in {
    'shadow':    dict(main='2b2536', alt='4b3a6b', trim='8d7bb8', dark='100d17', glow='b455ff', ice='b455ff'),
    'firestorm': dict(main='8e1c0e', alt='2b2220', trim='4a3f3c', dark='140d0c', glow='ff7a1a', ice='ff9a2a'),
    'frost':     dict(main='9fc4de', alt='3d6f9c', trim='e6f4ff', dark='13202e', glow='6fdcff', ice='a8e6ff'),
    'quantum':   dict(main='3a2f86', alt='7d6cd6', trim='c9c6e8', dark='12102a', glow='ff4fd8', ice='ff4fd8'),
    'void':      dict(main='17191d', alt='2c3236', trim='4d6660', dark='08090b', glow='1effa0', ice='1effa0'),
    'celestial': dict(main='e9e4da', alt='b9c6dc', trim='d9a441', dark='232838', glow='ffd778', ice='fff0b8'),
    'omega':     dict(main='b98426', alt='2a2f3a', trim='8f6d2c', dark='0e1014', glow='e8f6ff', ice='ffffff'),
}.items()}


def maps():
    return dict(F=Front(), K=Front(True), H=Ball((0, -.055, 1.765), .115, ('helmet',)), T=Top(), S=Ball((.225, .02, 1.5), .1, ('upperArmL',)),
                A=Round('foreArmL', 'handL', .06), L=Round('shinL', 'footL', .065), U=Round('upperArmL', 'foreArmL', .07))

both = lambda l: [*l, *[(-x, y) for x, y in l[::-1] if x]]  # an outline that is its own mirror image: its left half is drawn


def firestorm(s, m):
    F, K, H, T, S, A, L = [m[k] for k in 'FKHTSAL']
    s.shell()
    s.plate('head', H, both([(0, 7), (12, 15), (34, 27), (38, 40), (20, 55), (0, 50)]), .008, hub=(0, 34), peak=.008)
    s.glow('head', H, [(7, 5), (31, 18), (37, 13), (27, 5), (10, 0)], .004, mirror=True)
    s.plate('head', H, [(4, -4), (26, 1), (40, 8), (56, 6), (58, -22), (42, -46), (24, -40), (12, -28)], .008, hub=(36, -14), peak=.007, mirror=True)
    s.plate('head', H, both([(0, -6), (4, -8), (12, -32), (24, -44), (20, -60), (0, -66)]), .010, 'alt', hub=(0, -40), peak=.006, glow=[[(-7, -44), (7, -44), (5, -50), (-5, -50)]])
    s.plate('head', H, [(64, 30), (98, 34), (116, 8), (100, -30), (72, -38), (62, -8)], .010, 'alt', hub=(88, 2), peak=.008, mirror=True)
    s.plate('head', H, both([(0, 46), (14, 40), (20, 2), (26, -30), (0, -44)]) if 0 else [(128, 30), (172, 34), (172, -36), (136, -40), (122, -6)], .007, hub=(150, 0), mirror=True)
    s.plate('head', T, [(.022, -.135), (.066, -.105), (.078, -.02), (.055, .035), (.02, .05)], .007, mirror=True, hub=(.045, -.04), peak=.004)
    # a crest of three flames, and one behind each ear
    for x, y, z, w, tip in ((0, -.13, 1.885, .012, (0, .06, 2.035)), (.028, -.10, 1.885, .010, (.045, .075, 1.985)), (.052, -.07, 1.868, .009, (.085, .07, 1.94))):
        s.spike('head', (x, y, z), tip, .034, w, 'main', 'trim', bend=(0, .0, .018), side=(0, 1, .2), sides=8, mirror=x > 0, shape=[(0, 1.1), (.3, 1), (.65, .55), (1, .03)])
        s.spike('head', (x, y + .03, z - .004), (tip[0], tip[1] + .015, tip[2] - .022), .030, w * 1.25, 'glow', bend=(0, .0, .014), side=(0, 1, .2), mirror=x > 0, shape=[(0, 1), (.4, .8), (1, .02)])
    s.spike('head', (.103, -.04, 1.775), (.135, .085, 1.885), .026, .009, 'main', 'trim', bend=(.014, 0, 0), side=(0, .4, 1), sides=8, mirror=True)
    # chest: wings of flame round a lozenge
    s.plate('chest', F, both([(0, 1.555), (.034, 1.515), (.040, 1.487), (0, 1.415)]), .020, 'alt', glow=[both([(0, 1.535), (.022, 1.507), (.025, 1.487), (0, 1.437)])], edge=.006)
    s.plate('chest', F, [(.046, 1.512), (.088, 1.566), (.150, 1.582), (.168, 1.53), (.165, 1.455), (.118, 1.405), (.052, 1.432), (.022, 1.424), (.050, 1.482)], .013, hub=(.108, 1.487), peak=.010, mirror=True)
    s.plate('chest', F, [(.012, 1.405), (.055, 1.418), (.112, 1.392), (.128, 1.345), (.06, 1.362), (.02, 1.375)], .010, 'alt', mirror=True, glow=[[(.040, 1.398), (.100, 1.382), (.104, 1.371), (.042, 1.386)]])
    s.plate('chest', F, [(.010, 1.362), (.052, 1.350), (.108, 1.330), (.098, 1.285), (.05, 1.298), (.014, 1.318)], .009, mirror=True, hub=(.055, 1.322), peak=.005)
    s.plate('chest', F, [(.010, 1.302), (.045, 1.285), (.086, 1.270), (.072, 1.225), (.034, 1.240), (.012, 1.262)], .008, 'alt', mirror=True, hub=(.045, 1.262), peak=.005)
    s.plate('chest', K, both([(0, 1.60), (.03, 1.585), (.045, 1.50), (.02, 1.35), (0, 1.30)]), .012, 'alt', glow=[both([(0, 1.56), (.012, 1.54), (.010, 1.40), (0, 1.37)])])
    s.plate('chest', K, [(.055, 1.565), (.14, 1.56), (.155, 1.48), (.10, 1.36), (.045, 1.33), (.062, 1.46)], .012, hub=(.10, 1.48), peak=.010, mirror=True)
    # shoulders: three lames that burn upwards
    s.plate('upperArmL', S, [(-30, -32), (0, -44), (95, -50), (185, -44), (205, -28), (150, -2), (90, -14), (20, -2)], .010, 'alt', hub=(90, -32), peak=.006, mirror=True)
    s.plate('upperArmL', S, [(-32, -8), (20, -12), (90, -24), (165, -12), (205, -6), (170, 28), (90, 20), (0, 28)], .022, hub=(90, 0), peak=.012, mirror=True, glow=[[(30, 2), (80, -6), (80, -1), (32, 8)]])
    s.plate('upperArmL', S, [(-30, 24), (30, 18), (90, 10), (160, 18), (200, 26), (170, 62), (90, 74), (0, 62)], .030, hub=(90, 40), peak=.012, mirror=True)
    for y, z, tip, w in ((-.045, 1.60, (.345, -.055, 1.70), .024), (.010, 1.61, (.375, .030, 1.755), .030), (.065, 1.60, (.345, .115, 1.71), .024)):
        s.spike('upperArmL', (.268, y, z - .045), tip, w, .010, 'main', 'trim', bend=(.022, 0, -.008), side=(0, 1, 0), sides=8, mirror=True, shape=[(0, 1), (.4, .95), (.75, .5), (1, .03)])
        s.spike('upperArmL', (.262, y, z - .040), (tip[0] - .022, tip[1], tip[2] - .022), w * .8, .011, 'glow', bend=(.018, 0, -.006), side=(0, 1, 0), mirror=True)
    arms(s, A, blade='flame'); shins(s, L)


def arms(s, A, main='main', alt='alt', up=.011, blade=None, strip=True):
    """Forearm: an outer shell, an inner one, and a cuff."""
    s.plate('foreArmL', A, [(28, 1.215), (90, 1.248), (158, 1.222), (164, 1.12), (138, 1.045), (48, 1.045), (22, 1.12)], up, main, hub=(92, 1.165), peak=.010, mirror=True,
            glow=[[(74, 1.135), (88, 1.155), (102, 1.135), (97, 1.066), (81, 1.066)]] if strip else None)
    s.plate('foreArmL', A, [(-150, 1.20), (-80, 1.215), (8, 1.205), (12, 1.10), (-20, 1.06), (-125, 1.06), (-170, 1.10)], up * .7, alt, hub=(-75, 1.14), peak=.005, mirror=True)
    if blade == 'flame':
        for z, far in ((1.20, 1.0), (1.155, .8)):
            s.spike('foreArmL', (.300, .035, z - .04), (.345, .125 * far, z + .075), .024, .007, 'main', 'trim', bend=(.016, 0, 0), side=(0, .5, 1), sides=8, mirror=True)
    if blade == 'scythe':
        s.spike('foreArmL', (.298, .03, 1.07), (.352, .165, 1.30), .030, .006, 'alt', 'trim', bend=(.03, .02, -.03), side=(0, 1, -.4), sides=8, mirror=True, rings=10, shape=[(0, .6), (.3, 1), (.7, .7), (1, .02)])


def shins(s, L, main='main', alt='alt', up=.010, knee=True):
    s.plate('shinL', L, [(-38, .535), (0, .555), (42, .535), (48, .40), (26, .20), (0, .175), (-22, .20), (-42, .40)], up, main, ridge=[[(0, .545), (0, .19)]], peak=.009, mirror=True,
            glow=[[(-7, .47), (7, .47), (4, .36), (-4, .36)]])
    s.plate('shinL', L, [(62, .52), (120, .50), (150, .43), (128, .27), (80, .22), (58, .36)], up * .8, alt, hub=(100, .40), peak=.006, mirror=True)
    if knee: s.plate('shinL', L, [(-34, .635), (0, .665), (36, .635), (40, .59), (0, .552), (-38, .59)], up * 1.5, alt, hub=(0, .61), peak=.014, mirror=True)



def eyes(s, H, line, up=.004): s.glow('head', H, line, up, mirror=True)

def crystal(s, joint, at, way, long, wide, mirror=True, n=5, seed=1, spread=.55, kind='ice'):
    """A cluster of ice: one large, the others round its foot."""
    import random; r = random.Random(seed); at, way = np.array(at, float), np.array(way, float); way /= np.linalg.norm(way)
    a = np.cross(way, (0, 0, 1) if abs(way[2]) < .8 else (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(way, a)
    for i in range(n):
        t = math.tau * (i * .381966 * 1.7 + r.random() * .1); k = 0 if i == 0 else spread * (.7 + .5 * r.random()); d = way + (a * math.cos(t) + b * math.sin(t)) * k; d /= np.linalg.norm(d)
        l = long * (1 if i == 0 else .45 + .35 * r.random()); w = wide * (1 if i == 0 else .55 + .25 * r.random()); foot = at + (a * math.cos(t) + b * math.sin(t)) * (0 if i == 0 else wide * .9)
        s.spike(joint, foot - d * .02, foot + d * l, w, paint=kind, sides=6 if i == 0 else 5, rings=2, side=tuple(a), shape=[(0, .8), (.72, 1), (1, .04)], mirror=mirror)


def shadow(s, m):
    F, K, H, T, S, A, L = [m[k] for k in 'FKHTSAL']
    s.shell(out=-.001)
    s.plate('head', H, both([(0, 2), (14, 9), (42, 23), (46, 32), (22, 36), (0, 30)]), .004, hub=(0, 18), peak=.006)
    eyes(s, H, [(6, 1), (40, 19), (44, 13), (26, 2), (9, -3)], .003)
    for i, (top, low) in enumerate(((-6, -30), (-24, -46), (-40, -62))):  # a mask in three folds
        s.plate('head', H, both([(0, top), (34 + 4 * i, top + 9), (58, top + 6), (54, low + 12), (24, low + 2), (0, low - 4)]), .008 - .002 * i, 'alt' if i == 1 else 'main', ridge=[[(0, top - 2), (0, low)]], peak=.007, groove=0)
    # chest: three chevrons, the light between them
    for i, (z, paint) in enumerate(((1.545, 'alt'), (1.475, 'main'), (1.405, 'alt'))):
        s.plate('chest', F, [(.006, z - .052), (.16 - .018 * i, z + .030), (.166 - .02 * i, z - .018), (.088, z - .078), (.006, z - .118)], .012 - .002 * i, paint, hub=(.085, z - .040), peak=.008, mirror=True)
        s.glow('chest', F, [(.004, z - .034), (.15 - .018 * i, z + .044), (.15 - .018 * i, z + .037), (.004, z - .046)], .009, mirror=True)
    s.plate('chest', F, [(.008, 1.275), (.075, 1.318), (.096, 1.292), (.07, 1.238), (.008, 1.205)], .007, mirror=True, hub=(.05, 1.268), peak=.005)
    s.plate('chest', K, both([(0, 1.60), (.05, 1.57), (.03, 1.42), (0, 1.24)]), .012, 'alt', ridge=[[(0, 1.59), (0, 1.26)]], peak=.010, glow=[[(.012, 1.54), (.019, 1.54), (.014, 1.43), (.010, 1.43)], [(-.012, 1.54), (-.019, 1.54), (-.014, 1.43), (-.010, 1.43)]])
    s.plate('chest', K, [(.058, 1.565), (.15, 1.56), (.15, 1.47), (.08, 1.33), (.04, 1.40)], .010, hub=(.10, 1.47), peak=.008, mirror=True)
    s.plate('upperArmL', S, [(-34, 24), (30, 8), (90, -6), (160, 8), (204, 24), (170, 64), (90, 74), (0, 64)], .018, 'alt', hub=(90, 34), peak=.010, mirror=True)
    # blades laid over one another down the arm, like a raven's wing
    for i, (y, z, l) in enumerate(((-.050, 1.545, .155), (-.020, 1.555, .195), (.014, 1.560, .225), (.048, 1.555, .205), (.078, 1.540, .165))):
        s.spike('upperArmL', (.283, y, z), (.338 + .006 * i, y + .035 + .02 * i, z - l), .024, .005, 'main', 'trim', bend=(.030, 0, .022), side=(0, 1, 0), sides=8, rings=9, mirror=True, shape=[(0, .7), (.3, 1.1), (.75, .8), (1, .02)])
    arms(s, A, blade='scythe'); shins(s, L)


def frost(s, m):
    F, K, H, T, S, A, L = [m[k] for k in 'FKHTSAL']
    s.shell()
    s.plate('head', H, both([(0, 14), (10, 20), (44, 24), (56, 34), (34, 52), (0, 56)]), .009, hub=(0, 38), peak=.006)
    s.glow('head', H, both([(0, 3), (12, 4), (44, 12), (48, 18), (40, 20), (10, 15), (0, 11)]), .003)
    s.plate('head', H, [(3, -3), (14, -1), (46, 7), (62, 0), (58, -28), (36, -52), (12, -62), (3, -60)], .009, hub=(30, -26), peak=.010, mirror=True)
    s.plate('head', H, [(66, 30), (112, 34), (122, 0), (104, -36), (70, -34), (68, -4)], .009, 'alt', hub=(92, 0), peak=.007, mirror=True)
    s.plate('head', H, [(128, 34), (174, 38), (174, -40), (138, -40), (126, -4)], .008, hub=(150, 0), mirror=True)
    for x, y, l, w in ((0, -.125, .125, .017), (.036, -.112, .100, .015), (.066, -.08, .078, .013), (.086, -.038, .058, .011)):  # a crown
        z = 1.872 - .35 * x; s.spike('head', (x, y, z - .012), (x * 1.55, y - .012 + .03, z + l), w, w * .7, 'ice', sides=6, rings=2, shape=[(0, .8), (.68, 1), (1, .04)], mirror=x > 0)
    hexa = lambda r, t=0: [(r * math.sin(math.radians(60 * i + t)), 1.488 + r * math.cos(math.radians(60 * i + t))) for i in range(6)]
    s.plate('chest', F, hexa(.056), .020, 'alt', glow=[hexa(.038)], edge=.006, groove=0)
    for i in range(6):  # the arms of a snowflake
        a = math.radians(60 * i); d, n = np.array([math.sin(a), math.cos(a)]), np.array([math.cos(a), -math.sin(a)]); c = np.array([0, 1.488]); q = lambda r, w: tuple(c + d * r + n * w)
        s.plate('chest', F, [q(.006, -.0025), q(.036, -.0025), q(.036, .0025), q(.006, .0025)], .024, 'trim', None, bevel=.001, smooth=30)
    s.plate('chest', F, [(.030, 1.55), (.075, 1.572), (.152, 1.582), (.168, 1.52), (.160, 1.44), (.100, 1.405), (.018, 1.418), (.058, 1.456), (.062, 1.515)], .012, hub=(.112, 1.495), peak=.012, mirror=True)
    s.plate('chest', F, [(.008, 1.408), (.10, 1.392), (.126, 1.36), (.09, 1.315), (.008, 1.345)], .010, 'alt', hub=(.065, 1.366), peak=.007, mirror=True)
    s.plate('chest', F, both([(0, 1.335), (.075, 1.305), (.088, 1.268), (.04, 1.222), (0, 1.205)]), .009, hub=(0, 1.275), peak=.008)
    s.plate('chest', K, [(.006, 1.59), (.07, 1.58), (.15, 1.56), (.155, 1.47), (.09, 1.35), (.006, 1.30)], .011, hub=(.07, 1.48), peak=.010, mirror=True)
    for i, z in enumerate((1.56, 1.50, 1.44, 1.38)): crystal(s, 'chest', (0, .150 - .004 * i, z), (0, 1, .55), .085 - .012 * i, .013, mirror=False, n=3, seed=20 + i)
    s.plate('upperArmL', S, [(-30, -30), (20, -42), (90, -48), (165, -42), (204, -28), (170, 2), (90, -6), (10, 2)], .010, 'alt', hub=(90, -26), peak=.008, mirror=True)
    s.plate('upperArmL', S, [(-32, -4), (20, -10), (90, -16), (165, -10), (205, -4), (176, 44), (90, 72), (0, 44)], .022, hub=(90, 24), peak=.014, mirror=True)
    crystal(s, 'upperArmL', (.285, .020, 1.575), (.62, 0, 1), .165, .024, n=7, seed=3, spread=.62)
    crystal(s, 'upperArmL', (.312, .022, 1.515), (1, .1, .35), .085, .016, n=4, seed=5)
    arms(s, A, strip=False); crystal(s, 'foreArmL', (.302, .030, 1.19), (.7, .45, .9), .095, .014, n=4, seed=8); crystal(s, 'foreArmL', (.296, .030, 1.12), (.7, .5, .8), .070, .012, n=3, seed=9)
    shins(s, L)


def quantum(s, m):
    F, K, H, T, S, A, L = [m[k] for k in 'FKHTSAL']
    s.shell()
    s.plate('head', H, both([(0, 24), (40, 26), (66, 20), (70, 40), (34, 58), (0, 62)]), .008, ridge=[[(-50, 30), (0, 52), (50, 30)]], peak=.005)
    s.glow('head', H, both([(0, 0), (16, 3), (60, 8), (66, 12), (62, 17), (30, 20), (0, 20)]), .007)  # one band of light from ear to ear
    s.plate('head', H, both([(0, -5), (30, 0), (64, 2), (60, -28), (34, -50), (14, -62), (0, -64)]), .009, 'alt', hub=(0, -22), peak=.010, glow=[[(x, -36), (x + 3, -36), (x + 3, -50), (x, -50)] for x in (-11, -5, 2, 8)])
    for x, paint in ((.0, 'main'),): s.plate('head', T, both([(0, -.12), (.022, -.10), (.028, .03), (0, .05)]), .009, paint, ridge=[[(0, -.11), (0, .04)]], peak=.006)
    s.plate('head', T, [(.036, -.10), (.072, -.075), (.078, .005), (.040, .035)], .007, 'alt', hub=(.056, -.035), peak=.005, mirror=True)
    s.ring('head', (.112, -.035, 1.772), .030, .006, 'trim', ahead=(1, 0, 0), around=6, mirror=True); s.ring('head', (.114, -.035, 1.772), .015, .005, 'glow', ahead=(1, 0, 0), around=24, mirror=True)
    s.spike('head', (.116, -.02, 1.785), (.136, .125, 1.865), .013, .004, 'alt', 'trim', side=(0, .3, 1), sides=8, mirror=True, shape=[(0, 1), (.7, .8), (1, .1)])
    s.plate('head', H, [(126, 30), (174, 34), (174, -38), (136, -38), (122, -4)], .008, hub=(150, 0), mirror=True)
    # chest: rings in rings, and tiles of six sides
    circle = lambda r, n=24: [(r * math.sin(math.tau * i / n), 1.488 + r * math.cos(math.tau * i / n)) for i in range(n)]
    s.plate('chest', F, circle(.058, 6), .018, 'alt', edge=.006, groove=0, glow=[circle(.040, 6)]); s.ring('chest', (0, -.190, 1.488), .026, .0035, 'trim', around=36); s.ring('chest', (0, -.194, 1.488), .012, .003, 'trim', around=24)
    tile = lambda x, z, r: [(x + r * math.sin(math.tau * i / 6), z + r * math.cos(math.tau * i / 6)) for i in range(6)]
    for x, z, r, p in ((.088, 1.530, .034, 'main'), (.143, 1.530, .030, 'alt'), (.114, 1.478, .034, 'main'), (.158, 1.474, .020, 'glow'), (.086, 1.424, .032, 'alt'), (.140, 1.424, .028, 'main'), (.030, 1.398, .030, 'main'), (.060, 1.350, .030, 'main'), (.112, 1.372, .026, 'alt'), (.028, 1.302, .027, 'alt'), (.078, 1.300, .026, 'main'), (.048, 1.255, .025, 'main')):
        if p == 'glow': s.glow('chest', F, tile(x, z, r), .008, mirror=True)
        else: s.plate('chest', F, tile(x, z, r * .97), .011, p, edge=.0035, groove=0, hub=(x, z), peak=.005, mirror=True)
    for x, z, r, p in ((.034, 1.55, .034, 'main'), (.092, 1.55, .032, 'alt'), (.062, 1.498, .034, 'alt'), (.122, 1.50, .032, 'main'), (.034, 1.446, .034, 'main'), (.092, 1.446, .032, 'main'), (.062, 1.394, .032, 'alt'), (.03, 1.342, .030, 'main')):
        s.plate('chest', K, tile(x, z, r * .97), .011, p, edge=.0035, groove=0, hub=(x, z), peak=.005, mirror=True)
    s.plate('upperArmL', S, [(-28, -30), (20, -38), (90, -42), (165, -38), (204, -28), (190, 20), (150, 52), (90, 62), (30, 52), (-10, 20)], .016, hub=(90, 8), peak=.012, mirror=True)
    for az, el, r, p in ((90, 10, 23, 'alt'), (42, 12, 20, 'main'), (138, 12, 20, 'main'), (66, 44, 20, 'main'), (114, 44, 20, 'main'), (66, -22, 18, 'alt'), (114, -22, 18, 'alt')):
        s.plate('upperArmL', S, [(az + r * math.sin(math.tau * i / 6), el + r * math.cos(math.tau * i / 6)) for i in range(6)], .030, p, edge=.004, groove=0, hub=(az, el), peak=.006, mirror=True, glow=[[(az + r * .45 * math.sin(math.tau * i / 6), el + r * .45 * math.cos(math.tau * i / 6)) for i in range(6)]] if az == 90 else None)
    for r, t, k, a0 in ((.150, .005, 'trim', 20), (.172, .0035, 'glow', 65)):  # broken rings that hang in the air round his shoulders
        s.ring('upperArmL', (.255, .02, 1.535), r, t, k, flat=1.6, ahead=(1, 0, .55), arcs=[(a0 + 120 * i, a0 + 120 * i + 84) for i in range(3)], around=60, mirror=True, kind='floatglow' if k == 'glow' else 'float')
    arms(s, A); shins(s, L)


def void(s, m):
    F, K, H, T, S, A, L = [m[k] for k in 'FKHTSAL']
    s.shell()
    crack = lambda s_, j, on, pts, w, up, **k: [s_.glow(j, on, [(a[0] - w, a[1]), (a[0] + w, a[1]), (b[0] + w * f, b[1]), (b[0] - w * f, b[1])], up, **k) for (a, b), f in zip(zip(pts, pts[1:]), (1, .8, .5, .3))]
    s.plate('head', H, both([(0, 12), (8, 8), (36, 22), (50, 40), (24, 60), (0, 50)]), .009, hub=(0, 34), peak=.010)
    eyes(s, H, [(9, 1), (34, 19), (33, 10), (20, 0)], .003)
    s.plate('head', H, [(5, -6), (20, -5), (38, 6), (56, 14), (60, -20), (40, -50), (8, -68)], .010, hub=(34, -20), peak=.013, mirror=True)
    crack(s, 'head', H, [(0, 48), (0, 16), (0, -18), (0, -58)], 2.2, .012)
    s.plate('head', H, [(64, 34), (110, 36), (122, -2), (100, -40), (68, -36)], .009, 'alt', hub=(90, 0), peak=.010, mirror=True)
    s.plate('head', H, [(126, 34), (176, 40), (176, -40), (136, -40)], .008, hub=(150, 0), peak=.008, mirror=True)
    for k, (y, z, l, up, w) in enumerate(((-.085, 1.852, .135, .085, .022), (-.060, 1.832, .150, .040, .020), (-.040, 1.806, .125, .000, .017))):  # splinters, blown back
        s.spike('head', (.082 + .010 * k, y, z), (.112 + .012 * k, y + l, z + up), w, .007, 'main' if k != 1 else 'alt', 'trim', side=(0, -.3, 1), sides=8, rings=3, mirror=True, shape=[(0, .8), (.42, 1), (.5, .72), (1, .03)])
        s.spike('head', (.080 + .010 * k, y, z), (.108 + .012 * k, y + l * .86, z + up * .84), w * .5, .011, 'glow', side=(0, -.3, 1), rings=3, mirror=True)
    s.spike('head', (0, -.110, 1.872), (0, .035, 1.975), .030, .008, 'main', 'trim', side=(0, .2, 1), sides=8, rings=3, shape=[(0, .8), (.42, 1), (.5, .7), (1, .03)])
    # a hole in his chest, and a ring of light falling into it
    circle = lambda r, n=20: [(r * math.sin(math.tau * i / n), 1.488 + r * math.cos(math.tau * i / n)) for i in range(n)]
    s.plate('chest', F, circle(.062, 9), .014, 'alt', edge=.007, groove=0); s.glow('chest', F, circle(.047), .016); s.plate('chest', F, circle(.030), .022, 'dark', None)
    s.ring('chest', (0, -.196, 1.488), .050, .003, 'glow', flat=.6, ahead=(.25, -1, .55), around=40)
    s.plate('chest', F, [(.050, 1.545), (.10, 1.580), (.160, 1.586), (.172, 1.50), (.140, 1.43), (.098, 1.455), (.068, 1.470)], .013, hub=(.118, 1.515), peak=.016, mirror=True)
    s.plate('chest', F, [(.060, 1.440), (.100, 1.440), (.146, 1.415), (.126, 1.35), (.070, 1.325), (.032, 1.372), (.030, 1.415)], .011, 'alt', hub=(.085, 1.392), peak=.012, mirror=True)
    s.plate('chest', F, [(.008, 1.370), (.060, 1.315), (.100, 1.320), (.086, 1.262), (.03, 1.215), (.008, 1.235)], .009, hub=(.045, 1.285), peak=.010, mirror=True)
    crack(s, 'chest', F, [(.112, 1.572), (.126, 1.535), (.106, 1.505), (.122, 1.462)], .0026, .026, mirror=True); crack(s, 'chest', F, [(.050, 1.43), (.070, 1.402), (.062, 1.37), (.084, 1.34)], .0024, .021, mirror=True)
    s.plate('chest', K, [(.010, 1.595), (.08, 1.575), (.155, 1.555), (.145, 1.46), (.07, 1.33), (.010, 1.26)], .012, hub=(.075, 1.48), peak=.014, mirror=True)
    crack(s, 'chest', K, [(.0, 1.58), (.006, 1.50), (-.004, 1.42), (0, 1.30)], .005, .012)
    s.plate('upperArmL', S, [(-30, -26), (30, -44), (90, -36), (150, -48), (204, -26), (160, 6), (90, -4), (20, 8)], .010, 'alt', hub=(90, -24), peak=.012, mirror=True)
    s.plate('upperArmL', S, [(-34, 2), (40, -14), (110, -10), (206, 4), (176, 48), (90, 74), (0, 50)], .024, hub=(80, 26), peak=.022, mirror=True)
    crack(s, 'upperArmL', S, [(40, 44), (62, 24), (52, 4), (70, -12)], 2.0, .040, mirror=True)
    s.spike('upperArmL', (.285, .015, 1.57), (.385, .060, 1.665), .034, .016, 'main', 'trim', bend=(.014, 0, -.022), side=(0, 1, 0), sides=8, rings=9, mirror=True)
    for i, (x, y, z, l, t) in enumerate(((.36, -.05, 1.74, .060, .3), (.41, .05, 1.60, .075, -.2), (.33, .12, 1.80, .070, .5), (.40, .14, 1.70, .048, 0), (.22, .24, 1.62, .085, .2), (.17, .27, 1.76, .055, -.4), (.14, .25, 1.45, .070, .3))):
        s.spike('chest', (x - t * .03, y, z - l / 2), (x + t * .03, y + .01, z + l / 2), .015, .011, 'alt' if i % 2 else 'main', sides=4, rings=2, shape=[(0, .05), (.45, 1), (1, .04)], mirror=True, kind='float')
        if i % 2 == 0: s.spike('chest', (x - t * .03, y, z - l * .42), (x + t * .03, y + .01, z + l * .42), .0168, .004, 'glow', sides=4, rings=2, shape=[(0, .05), (.45, 1), (1, .04)], mirror=True, kind='floatglow')
    arms(s, A, strip=False, blade='scythe'); crack(s, 'foreArmL', A, [(96, 1.225), (84, 1.18), (100, 1.13), (88, 1.07)], 2.6, .023, mirror=True); shins(s, L)


def celestial(s, m):
    F, K, H, T, S, A, L = [m[k] for k in 'FKHTSAL']
    s.shell('alt')
    s.plate('head', H, both([(0, 4), (7, 8), (40, 20), (54, 30), (36, 44), (12, 46), (0, 66)]), .010, 'trim', None, hub=(0, 32), peak=.008)  # a diadem
    s.glow('head', H, both([(0, 26), (5, 34), (0, 44)]), .021)
    eyes(s, H, [(7, 2), (20, 10), (36, 13), (32, 7), (18, 1)], .004)
    s.plate('head', H, [(3, -2), (18, -4), (38, 5), (58, 12), (62, -18), (46, -44), (18, -62), (3, -66)], .008, hub=(34, -22), peak=.008, mirror=True)
    s.plate('head', H, both([(0, 4), (3, 0), (3.4, -40), (0, -66)]), .014, 'trim', None, bevel=.0015)
    s.plate('head', H, [(64, 26), (108, 30), (124, 0), (106, -36), (72, -36), (66, -6)], .009, hub=(92, 0), peak=.008, mirror=True)
    s.plate('head', T, [(.006, -.115), (.05, -.10), (.078, -.04), (.06, .03), (.006, .048)], .007, hub=(.04, -.035), peak=.004, mirror=True)
    s.plate('head', H, [(128, 36), (174, 40), (174, -40), (140, -40), (126, -4)], .008, hub=(150, 0), mirror=True)
    for i, (l, up) in enumerate(((.125, .085), (.105, .045), (.080, .010))):  # little wings at the temples
        s.spike('head', (.106, -.035, 1.800 - .020 * i), (.140, -.035 + l, 1.800 - .02 * i + up), .016, .004, 'main', 'trim', bend=(.010, 0, .012), side=(0, 0, 1), sides=8, mirror=True, shape=[(0, .8), (.5, 1), (1, .05)])
    # the sun on his chest
    circle = lambda r, n=24: [(r * math.sin(math.tau * i / n), 1.488 + r * math.cos(math.tau * i / n)) for i in range(n)]
    s.plate('chest', F, circle(.046), .020, 'trim', None, glow=[circle(.033)])
    for i in range(12):
        a = math.tau * i / 12; d, n = (math.sin(a), math.cos(a)), (math.cos(a), -math.sin(a)); far = .105 if i % 3 == 0 else .083; q = lambda r, w: (d[0] * r + n[0] * w, 1.488 + d[1] * r + n[1] * w)
        if i not in (0,): s.plate('chest', F, [q(.050, -.008), q(far, 0), q(.050, .008)], .019, 'trim', None, bevel=.002)
    s.plate('chest', F, [(.022, 1.560), (.085, 1.575), (.154, 1.584), (.170, 1.52), (.164, 1.44), (.10, 1.405), (.014, 1.395), (.060, 1.44), (.066, 1.53)], .011, hub=(.115, 1.492), peak=.011, mirror=True)
    for i, z in enumerate((1.375, 1.318, 1.262)): s.plate('chest', F, both([(0, z + .012), (.060, z + .022), (.118 - .018 * i, z + .004), (.098 - .016 * i, z - .034), (0, z - .046)]), .010 - .001 * i, 'main' if i != 1 else 'alt', hub=(0, z - .012), peak=.008)
    s.plate('chest', K, [(.006, 1.595), (.08, 1.58), (.152, 1.56), (.15, 1.46), (.08, 1.34), (.006, 1.29)], .011, hub=(.07, 1.48), peak=.010, mirror=True)
    s.plate('upperArmL', S, [(-30, -34), (20, -44), (90, -50), (165, -44), (204, -32), (176, 0), (90, -8), (4, 0)], .009, 'alt', hub=(90, -28), peak=.007, mirror=True)
    s.plate('upperArmL', S, [(-32, -6), (20, -14), (90, -20), (165, -14), (205, -6), (176, 46), (90, 72), (0, 46)], .020, hub=(90, 22), peak=.012, mirror=True, glow=[[(90, 42), (102, 22), (90, 2), (78, 22)]])
    for i, (y, l, out) in enumerate(((-.035, .13, .070), (-.005, .165, .095), (.028, .20, .115), (.060, .185, .105), (.088, .15, .080))):  # feathers
        s.spike('upperArmL', (.262 + .006 * (2 - abs(i - 2)), y, 1.585), (.275 + out, y + .030 + .022 * i, 1.585 + l), .022, .005, 'main', 'trim', bend=(.026, 0, -.010), side=(0, 1, 0), sides=8, rings=9, mirror=True, shape=[(0, .75), (.5, 1.1), (.85, .75), (1, .05)])
    c = (0, .150, 1.825)  # the halo: behind his head, free of it
    s.ring('chest', c, .205, .0055, 'trim', flat=1.8, around=72, kind='float'); s.ring('chest', (0, .146, 1.825), .186, .004, 'glow', around=72, kind='floatglow')
    for i in range(24):
        a = math.tau * i / 24; l = .070 if i % 6 == 0 else .042 if i % 2 == 0 else .024; d = (math.sin(a), math.cos(a)); 
        if 9 < i < 15: continue
        s.spike('chest', (d[0] * .208, .150, 1.825 + d[1] * .208), (d[0] * (.214 + l), .150, 1.825 + d[1] * (.214 + l)), .009, .004, 'trim', sides=4, rings=2, side=(d[1], 0, -d[0]), kind='float')
    arms(s, A); s.spike('foreArmL', (.300, .03, 1.09), (.350, .115, 1.285), .024, .005, 'main', 'trim', bend=(.016, 0, 0), side=(0, .6, 1), sides=8, mirror=True); shins(s, L)


def omega(s, m):
    F, K, H, T, S, A, L = [m[k] for k in 'FKHTSAL']
    s.shell()
    s.plate('head', H, both([(0, 2), (10, 10), (44, 18), (56, 26), (50, 42), (16, 36), (12, 64), (0, 70)]), .012, hub=(0, 30), peak=.008)
    eyes(s, H, [(7, 1), (14, 8), (42, 15), (42, 8), (16, 0)], .003)
    s.plate('head', H, [(8, -6), (20, -6), (46, 4), (62, 8), (64, -24), (50, -46), (26, -56), (16, -34)], .012, hub=(40, -20), peak=.010, mirror=True)
    s.plate('head', H, both([(0, -2), (6, -8), (13, -34), (22, -58), (0, -68)]), .014, 'alt', hub=(0, -40), peak=.008, glow=[[(-8, -40), (8, -40), (7, -44), (-7, -44)], [(-8, -49), (8, -49), (7, -53), (-7, -53)]])
    s.plate('head', H, [(66, 36), (110, 38), (124, 4), (108, -38), (70, -38), (64, 0)], .014, 'alt', hub=(92, 0), peak=.010, mirror=True, glow=[[(84, 12), (100, 12), (100, 6), (84, 6)], [(84, -6), (100, -6), (100, -12), (84, -12)]])
    s.plate('head', T, [(.018, -.125), (.05, -.11), (.080, -.045), (.064, .035), (.018, .05)], .010, hub=(.045, -.04), peak=.006, mirror=True)
    s.plate('head', H, [(128, 36), (174, 40), (174, -42), (138, -42), (126, -2)], .010, hub=(150, 0), mirror=True)
    for i, (y, z, h) in enumerate(((-.135, 1.862, .050), (-.105, 1.888, .064), (-.068, 1.897, .070), (-.030, 1.890, .064), (.006, 1.868, .052))):  # a crest in five blades
        s.spike('head', (0, y, z - .012), (0, y + .045, z + h), .027, .010, 'main' if i % 2 == 0 else 'alt', 'trim', side=(0, 1, 0), sides=8, rings=4, shape=[(0, 1), (.7, .9), (1, .35)])
    s.spike('head', (.114, -.05, 1.79), (.150, .035, 1.925), .024, .007, 'main', 'trim', bend=(.012, 0, 0), side=(0, 1, 0), sides=8, mirror=True, shape=[(0, 1), (.6, .9), (1, .25)])
    # the last letter, in light
    s.plate('chest', F, [(.078 * math.sin(math.tau * i / 8 + math.pi / 8), 1.482 + .074 * math.cos(math.tau * i / 8 + math.pi / 8)) for i in range(8)], .022, 'alt', edge=.007, groove=0)
    ring = [(r * math.sin(math.radians(a)), 1.492 + r * math.cos(math.radians(a))) for r, l in ((.046, range(-144, 145, 16)), (.032, range(138, -139, -12))) for a in l]
    s.glow('chest', F, ring, .026); s.glow('chest', F, [(.018, 1.452), (.052, 1.452), (.052, 1.439), (.018, 1.439)], .026, mirror=True)
    s.plate('chest', F, [(.040, 1.572), (.10, 1.588), (.166, 1.592), (.178, 1.52), (.172, 1.43), (.110, 1.395), (.050, 1.398), (.088, 1.45), (.086, 1.525)], .018, hub=(.130, 1.492), peak=.012, mirror=True)
    for i, z in enumerate((1.372, 1.312, 1.252)):
        s.plate('chest', F, [(.006, z + .022), (.056, z + .020), (.062, z - .026), (.006, z - .030)], .013, 'alt' if i % 2 else 'main', hub=(.033, z - .002), peak=.006, mirror=True, groove=0)
        s.plate('chest', F, [(.068, z + .018), (.126 - .014 * i, z + .006), (.114 - .014 * i, z - .034), (.073, z - .028)], .011, 'main' if i % 2 else 'alt', hub=(.095 - .007 * i, z - .01), peak=.006, mirror=True, groove=0)
    for z, w, out in ((1.60, .088, .012), (1.632, .078, .020)):  # a collar that stands up
        s.spike('chest', (w + .030, -.060, z - .02), (w + .046, -.045, z + .065), .050, .008, 'main', 'trim', bend=(out, 0, 0), side=(.25, 1, 0), sides=8, rings=4, shape=[(0, 1), (.7, .85), (1, .5)], mirror=True)
    s.plate('chest', K, both([(0, 1.60), (.05, 1.59), (.060, 1.48), (.045, 1.34), (0, 1.30)]), .030, 'alt', hub=(0, 1.47), peak=.012)
    s.plate('chest', K, [(.066, 1.585), (.155, 1.568), (.162, 1.46), (.10, 1.35), (.056, 1.34)], .014, hub=(.11, 1.48), peak=.012, mirror=True)
    for z0, z1 in ((1.40, 1.60),): s.spike('chest', (.075, .195, z0), (.090, .215, z1 + .06), .030, .030, 'main', bend=(0, .01, 0), sides=8, rings=6, shape=[(0, .55), (.12, .9), (.5, 1), (.9, .8), (1, .6)], mirror=True); s.ring('chest', (.0745, .195, z0 - .004), .014, .005, 'glow', ahead=(0, -.1, -1), around=20, mirror=True)
    # shoulders in three heavy storeys
    for i, (lo, hi, up, paint) in enumerate(((-52, -16, .014, 'alt'), (-24, 22, .032, 'main'), (12, 64, .050, 'main'))):
        s.plate('upperArmL', S, [(-32, lo + 10), (14, lo + 2), (90, lo - 2), (168, lo + 2), (206, lo + 10), (196, hi - 2), (150, hi + 4), (90, hi + 8), (28, hi + 4), (-20, hi - 2)], up, paint, hub=(90, (lo + hi) / 2), peak=.016, mirror=True, edge=.008, bevel=.005,
                glow=[[(70, -2), (110, -2), (106, 5), (74, 5)]] if i == 1 else None)
    s.spike('upperArmL', (.300, .02, 1.60), (.392, .03, 1.725), .062, .013, 'main', 'trim', bend=(.010, 0, -.012), side=(0, 1, 0), sides=8, rings=5, shape=[(0, 1), (.6, .85), (1, .4)], mirror=True)
    arms(s, A, up=.018); s.plate('foreArmL', A, [(40, 1.255), (90, 1.272), (145, 1.255), (140, 1.205), (90, 1.190), (44, 1.205)], .032, hub=(92, 1.23), peak=.010, mirror=True, groove=0); shins(s, L, up=.015)


SUITS = dict(shadow=shadow, firestorm=firestorm, frost=frost, quantum=quantum, void=void, celestial=celestial, omega=omega)
