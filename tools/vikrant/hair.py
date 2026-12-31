"""His hair, off the character's turnaround of ten heads: long curled locks combed along guide lines over a shell with their outline, and painted with
their own hair. hair.png is that turnaround: red is how light the hair is, green where there is hair to be read, blue which way it runs (see face.py for the lengths)."""
import os
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
C = np.array([0, -.045, 1.69])  # everything is measured from the middle of his skull
FLOOR = [-.17, -.125, -.110, -.096, -.082, -.074, -.056, -.049, -.007, .001, .009, .018, .046], [1.712, 1.710, 1.704, 1.696, 1.680, 1.655, 1.624, 1.668, 1.668, 1.606, 1.578, 1.570, 1.590]  # how far down hair may hang, by y: beside the brows, the sideburns, the tops of the ears, the collar
N, M, TILE, SIDE = 17, 60, (44, 146), 2048  # rings of a lock, steps along it, its piece of the picture, the picture

# how his left side is combed, from the parting out, front to back; the right side mirrors it
COMB = [[(.0029, -.1673, 1.7674), (.0214, -.1842, 1.7824), (.0439, -.1915, 1.7728), (.0556, -.1873, 1.7408), (.0526, -.1779, 1.6874)],
        [(.0029, -.1411, 1.7941), (.0390, -.1631, 1.8058), (.0760, -.1631, 1.7760), (.0897, -.1421, 1.7354), (.0858, -.1232, 1.6767)],
        [(.0029, -.1043, 1.8101), (.0536, -.1201, 1.8058), (.0955, -.1022, 1.7621), (.1092, -.0675, 1.7194), (.1053, -.0210, 1.6714)],
        [(.0029, -.0675, 1.8154), (.0536, -.0538, 1.8080), (.0975, -.0084, 1.7589), (.1033, .0231, 1.7034), (.0916, .0273, 1.6302), (.0858, .0126, 1.5478)],
        [(.0029, -.0210, 1.8133), (.0292, .0263, 1.7941), (.0546, .0578, 1.7461), (.0585, .0715, 1.6821), (.0468, .0578, 1.6096), (.0390, .0368, 1.5272)],
        [(.0010, .0000, 1.8069), (.0078, .0420, 1.7813), (.0137, .0715, 1.7408), (.0137, .0799, 1.6821), (.0117, .0631, 1.6096), (.0117, .0368, 1.5272)]]
# the strands that leave the parting, arch over his forehead and end beside the brows, and the thin ones beside his neck, traced from the front of the sheet, in its pixels
FALLS = [[(188, 97), (174, 91), (158, 93), (145, 99), (139, 112), (138, 129), (145, 146), (142, 159), (128, 171), (108, 182)],
         [(187, 92), (170, 82), (150, 83), (133, 98), (127, 120), (132, 140), (134, 155), (126, 169), (112, 183), (100, 196)],
         [(186, 86), (164, 74), (140, 78), (118, 97), (109, 122), (115, 141), (123, 156), (121, 169), (110, 178), (101, 181)],
         [(188, 95), (172, 87), (153, 88), (139, 103), (133, 124), (138, 142), (138, 156), (129, 167), (116, 177), (104, 187)],
         [(185, 80), (160, 67), (132, 73), (110, 94), (101, 119), (107, 140), (112, 155), (109, 168), (104, 177), (98, 185)],
         [(187, 90), (168, 79), (147, 80), (128, 96), (119, 120), (122, 140), (128, 154), (124, 166), (118, 174), (111, 180)],
         [(196, 98), (208, 91), (226, 87), (246, 91), (260, 106), (264, 125), (260, 145), (261, 163), (270, 180), (282, 194)],
         [(197, 93), (212, 82), (232, 77), (252, 84), (266, 102), (270, 124), (265, 144), (265, 160), (272, 175), (279, 185)],
         [(198, 87), (217, 74), (242, 72), (264, 86), (278, 108), (279, 130), (271, 150), (274, 167), (282, 180), (288, 194)],
         [(196, 96), (210, 88), (229, 84), (249, 90), (262, 106), (266, 126), (261, 144), (258, 158), (263, 172), (270, 183)],
         [(199, 81), (222, 67), (250, 71), (274, 92), (286, 118), (285, 140), (279, 156), (281, 170), (287, 180), (294, 186)],
         [(197, 90), (214, 79), (236, 75), (257, 85), (271, 105), (274, 128), (268, 148), (268, 163), (273, 174), (280, 180)]]
# and from the side: his temple and sideburn
TEMPLE = [[(934, 116), (919, 139), (903, 153), (887, 167), (873, 183), (862, 201)], [(927, 127), (911, 147), (894, 161), (879, 175), (867, 192), (856, 212)],
          [(915, 108), (906, 133), (889, 150), (869, 163), (846, 171), (822, 176)], [(926, 118), (913, 140), (896, 155), (877, 167), (856, 178), (836, 186)], [(904, 128), (893, 148), (878, 165), (866, 182), (858, 197), (851, 210)], [(888, 138), (878, 158), (866, 179), (857, 200), (851, 220), (847, 238)],
          [(872, 143), (864, 166), (856, 188), (850, 210), (845, 231), (841, 246)], [(858, 148), (851, 173), (846, 196), (841, 218), (836, 238), (833, 250)], [(882, 118), (869, 143), (852, 161), (832, 172), (810, 177), (790, 178)], [(896, 140), (884, 155), (870, 173), (860, 192), (854, 212), (849, 230)]]
NECK = [[(76, 270), (70, 288), (76, 304), (70, 320), (58, 326), (50, 320)], [(80, 276), (76, 296), (81, 314), (75, 332), (64, 339), (58, 331)], [(84, 284), (81, 306), (85, 324), (80, 341), (70, 348), (64, 343)],
        [(72, 264), (62, 282), (66, 298), (58, 311), (48, 309), (46, 301)], [(82, 292), (84, 314), (79, 330), (83, 345), (78, 353), (71, 351)], [(304, 272), (311, 290), (305, 306), (311, 322), (322, 327), (330, 320)],
        [(300, 280), (305, 300), (300, 318), (306, 334), (316, 340), (322, 333)], [(297, 286), (301, 308), (297, 326), (301, 342), (310, 349), (317, 344)], [(308, 266), (317, 284), (313, 299), (320, 311), (330, 310), (333, 302)], [(299, 294), (296, 314), (301, 331), (297, 344), (303, 352), (310, 349)]]
HEIGHT = [1.5272, 1.5622, 1.5720, 1.5941, 1.6518, 1.6648, 1.6799, 1.6970, 1.7137, 1.7306, 1.7493, 1.7722, 1.7919, 1.8100, 1.8216, 1.8322, 1.8386]
WIDE = [.0644, .0897, .1014, .1111, .1150, .1180, .1209, .1238, .1248, .1199, .1141, .1063, .0936, .0790, .0624, .0410, 0]
FRONT = [.1224, .1276, .1297, .1329, .1340, .1375, .1430, .1490, .1550, .1605, .1620, .1600, .1480, .1238, .0958, .0664, 0]  # as far ahead of his brow as on the sheet
BACK = [.0636, .0793, .0846, .0919, .1046, .1077, .1098, .1109, .1098, .1067, .1014, .0940, .0835, .0667, .0478, .0257, 0]


def hairline(x, y):
    """An M over his forehead, lowest in the middle; bare around the ears. The face is painted by it too."""
    z = np.interp(y, [-.150, -.143, -.130, -.117, -.105, -.091, -.080, -.075, -.056, -.049, -.012, .001, .031, .10], [1.742, 1.738, 1.723, 1.706, 1.695, 1.680, 1.660, 1.630, 1.630, 1.668, 1.668, 1.614, 1.610, 1.610])
    front = np.interp(np.abs(x), [0, .006, .014, .030, .043, .052, .062], [1.733, 1.736, 1.742, 1.7475, 1.746, 1.731, 1.708]); k = step(-y, .092, .106)
    return z * (1 - k) + front * k


def shell(d):
    """How far out the hair stands in each direction: its half width, front and back by height, all read off the sheet."""
    lo, hi = np.zeros(d.shape[:-1]), np.full(d.shape[:-1], .3)
    for _ in range(18):
        r = (lo + hi) / 2; p = C + d * r[..., None]; wide, front, back = (np.interp(p[..., 2], HEIGHT, k) for k in (WIDE, FRONT, BACK)); y = p[..., 1] - C[1]
        k = np.where(y < 0, 2.2, 1.9 + 1.1 * step(1.67 - p[..., 2], 0, .06)); inside = (np.abs(p[..., 0]) / np.maximum(wide, 1e-6)) ** k + (np.abs(y) / np.maximum(np.where(y < 0, front, back), 1e-6)) ** k < 1
        lo, hi = np.where(inside, r, lo), np.where(inside, hi, r)
    return lo


def combed():
    """The guide lines as many points with their directions."""
    at = np.linspace(0, 1, 30); rows = []
    for g in COMB: k = np.linspace(0, 1, len(g)); rows.append(np.stack([np.interp(at, k, [p[i] for p in g]) for i in range(3)], 1))
    rows = np.array(rows); s = np.linspace(0, len(COMB) - 1, 26); i = np.minimum(s.astype(int), len(COMB) - 2); f = (s - i)[:, None, None]
    rows = unit(rows[i] * (1 - f) + rows[i + 1] * f - C); go = unit(np.gradient(rows, axis=1))
    return rows.reshape(-1, 3), go.reshape(-1, 3)


# ---- hair --------------------------------------------------------------------------------------
def grow(co, faces, spacing, width, seed=14):
    """Locks from the parting over shorter ones underneath, and loose curls. Returns points, quads and a UV for every point.
    A wider spacing gives fewer and wider ones of the very same locks, so that both share one picture."""
    rnd = np.random.default_rng(seed); co = np.asarray(co); tree = BVHTree.FromPolygons([Vector(v) for v in co], faces)
    f = np.array([t[:3] for t in faces]); a, b, c = co[f[:, 0]], co[f[:, 1]], co[f[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) * (a[:, 2] > 1.57); i = rnd.choice(len(f), 40000, p=area / area.sum())
    u, v = rnd.random((2, 40000, 1)); flip = u + v > 1; u, v = np.where(flip, 1 - u, u), np.where(flip, 1 - v, v); pool = a[i] + (b[i] - a[i]) * u + (c[i] - a[i]) * v
    x, y, z = np.abs(pool[:, 0]), pool[:, 1], pool[:, 2]
    pool = pool[(z > hairline(x, y)) & ~((x > .083) & (z < 1.70)) & ~((y > -.050) & (y < -.002) & (z < 1.690))]
    roots, kind = [], []
    def take(among, count, tier):  # evenly: of a few candidates always the one farthest from the others
        got = []
        for _ in range(count):
            q = among[rnd.integers(len(among), size=12)]
            got.append(q[0] if not got else q[np.argmax(np.min(np.linalg.norm(q[:, None] - np.array(got)[None], axis=2), 1))])
        roots.extend(got); kind.extend([tier] * len(got))
    x, y, z = np.abs(pool[:, 0]), pool[:, 1], pool[:, 2]
    take(pool[(y > -.112) | (x > .055)], 105, 0); take(pool[(y > -.047) & (z < 1.70)], 38, 0); take(pool[(x < .012) & (y < .0) & (z > 1.76)], 22, 0)
    take(pool[(x < .030) & (y < .005) & (z > 1.755)], 87, 1); take(pool[(x < .020) & (y < -.080) & (y > -.135) & (z > 1.75)], 14, 1); take(pool[z > 1.70], 66, 1); take(pool[(y > -.03) & (z < 1.75)], 50, 1); take(pool[(y > .0) & (y < .035) & (z < 1.66) & (x > .04)], 34, 1)
    take(pool[(z < 1.75) & (y > -.09)], 45, 2); take(pool[(y > .0) & (y < .03) & (z < 1.68) & (x > .045)], 10, 2)
    # those whose way is given: beside the brows, beside the neck, and fine loops that stand off his crown and sides
    given = []; smooth = lambda k: np.mean([np.stack([np.interp(np.linspace(0, len(k) - 1, M + 8), np.arange(len(k)), k[:, i]) for i in range(k.shape[1])], 1)[j:j + M] for j in range(9)], 0)
    def from_front(k): k = smooth(k); return (k[:, 0] - 192.3) * .000718, 1.6714 + (205 - k[:, 1]) * .000783
    def hit(o, d, axis, other): h = tree.ray_cast(Vector(o), Vector(d), .4)[0]; return other if h is None else h[axis]  # his skin, looked at along d
    for j in range(20):
        x, z = from_front(FALLS[j % 12] + rnd.normal(0, 1.6 * (j > 11), 2) + (j > 11) * np.linspace(0, 1, 10)[:, None] * rnd.normal(0, 5, 2)); deep = np.linspace(-.30, 0, 121)
        inside = np.linalg.norm(np.stack([np.repeat(x[:, None], 121, 1), np.repeat(deep[None], M, 0), np.repeat(z[:, None], 121, 1)], 2) - C, axis=2); at_ = np.stack([np.repeat(x[:, None], 121, 1), np.repeat(deep[None], M, 0), np.repeat(z[:, None], 121, 1)], 2)
        ahead = deep[np.argmax(inside < shell(unit(at_ - C)), 1)]; skin = np.array([hit((a, -.4, b), (0, 1, 0), 1, -.10) for a, b in zip(x, z)])
        out_ = np.interp(np.linspace(0, 9, M), range(10), [.15, .7, .97, 1, 1, .92, .72, .46, .24, .12]) * rnd.uniform(.85, 1)
        y = skin - .004 + (np.minimum(ahead, skin - .004) - skin + .004) * out_; k = np.linspace(-1, 1, M); y = np.polyval(np.polyfit(k, y, 3), k)  # one arc from the side: it sways across him, not to and fro
        dip = np.polyval(np.polyfit(k, np.maximum(0, y - skin + .003), 3), k); given.append((3, np.stack([x, y - np.maximum(dip, 0), z], 1)))
    for k in NECK: x, z = from_front(np.array(k)); given.append((4, np.stack([x, rnd.uniform(.004, .026) + .006 * np.sin(np.linspace(0, 5, M)), z], 1)))
    for j in range(54):  # the hairline: fine at the root, up and outward from it, away under the arches; lower at its corners
        a = ((j + rnd.uniform(.2, .8)) / 27 - 1) * .062 if j < 54 else 0; back = j % 2; m = abs(a); go_ = 1 if a > 0 else -1; t = np.linspace(0, 1, M); low = step(m, .042, .056)
        z0 = np.interp(m, [0, .005, .012, .030, .044, .053, .062], [1.7265, 1.7305, 1.7385, 1.7455, 1.744, 1.729, 1.708]) + .011 * back + rnd.uniform(-.0015, .006); x = a + go_ * (.004 + .34 * m + rnd.uniform(-.004, .008)) * t ** 1.2; z = z0 + (.040 * np.sin(1.9 * t)) * (1 - low) - .010 * low * t
        skin = [hit((u, -.4, v), (0, 1, 0), 1, -.10) for u, v in zip(x, z)]; given.append((6, np.stack([x, np.minimum(np.array(skin) - .002, skin[0] + .01) - .030 * t ** 1.4 * (1 - .75 * low), z], 1)))
    for j in range(40):  # his temples and sideburns: combed back and down, flat
        k = smooth(np.array(TEMPLE[j % 20 // 2], float) + [rnd.normal(0, 2.5), rnd.normal(0, 1.5)]); y, z = (758 - k[:, 0]) * .000805, 1.6714 + (198 - k[:, 1]) * .000805; go_ = 1 if j < 20 else -1
        skin = [abs(hit((go_ * .4, u, v), (-go_, 0, 0), 0, .07)) for u, v in zip(y, z)]; given.append((7, np.stack([go_ * (np.array(skin) + np.linspace(.012, .0035, M)), y, z], 1)))
    for x in (-.006, 0, .006):  # and under the parting, from front to back
        w = unit(np.stack([np.full(M, x), np.linspace(-.152, -.04, M), np.interp(np.linspace(0, 1, M), [0, .35, 1], [1.758, 1.787, 1.80])], 1) - C); given.append((8, C + w * np.minimum(.88 * shell(w)[:, None], np.array([[.3 - (tree.ray_cast(Vector(C + e * .3), Vector(-e), .3)[3] or .2) + .007] for e in w]))))
    guide = combed(); top = pool[(pool[:, 2] > 1.695) & ((pool[:, 1] > -.12) | (np.abs(pool[:, 0]) > .03))]
    for j in range(44):
        d = unit(top[rnd.integers(len(top), size=30)] - C); d = d[np.argmax(d[:, 2] * .2 + rnd.uniform(-1, 1, 30))]; m = guide[1][np.argmax(guide[0] @ (d * [np.sign(d[0]), 1, 1]))] * [np.sign(d[0]), 1, 1]; g = unit(m + rnd.normal(0, .35, 3)); g = unit(g - d * (g @ d)); e = np.cross(d, g); a = np.linspace(0, 1, M)[:, None]; big = rnd.uniform(.10, .24)
        w = unit(d + big * (np.sin(a * 3.6) * g + rnd.choice([-1, 1]) * (1 - np.cos(a * 3.6)) * .35 * e)); given.append((5, C + w * (shell(w)[:, None] * .985 + rnd.uniform(.003, .008) * np.sin(np.pi * a) ** .8)))
    given = [(k, g) for k, g in given if k != 5 or g[:, 2].min() > 1.735]
    roots.extend(g[0] for _, g in given); kind.extend(k for k, _ in given)
    p, kind = np.array(roots), np.array(kind); n = len(p); under, loose, fore = kind == 0, kind == 2, kind > 2; brow = under & (p[:, 1] < -.11) & (np.abs(p[:, 0]) < .046); burn = under & (p[:, 1] < -.05) & (p[:, 2] < 1.70)
    side = np.where(p[:, 0] + rnd.normal(0, 1, n) * (.002 + .014 * step(p[:, 1], -.09, -.02)) > 0, 1., -1.)[:, None] * [1, 0, 0] + [0, 1, 1]
    at, go = combed(); d = unit(p * side - C); far = np.arccos(np.clip(d[:, 2], -1, 1)) * step(p[:, 1], -.13, -.04) + .8 * np.abs(d[:, 0]) * step(-p[:, 1], .04, .13)
    side[fore] = 1
    # combed: each step follows the nearest guide lines
    d[:, 0] = np.maximum(d[:, 0], .004); path = [d]; h = .055; last = None; free_ = (~under & ~fore)[:, None]
    # and sways about them: a little in front, in big curls that cross each other over the back
    wild = step(p[:, 1], -.10, .0) * np.where(under, .3, 1); sway = np.where(under, 0, .28 + .75 * wild) * rnd.uniform(.7, 1.25, n); sway *= np.where(under, 1, .45); sway[loose] += .2; sway[fore] = rnd.uniform(.2, .5, fore.sum())
    begin = 1.4 * np.sin(p[:, 0] * 60 + p[:, 2] * 25) + 1.4 * np.sin(p[:, 2] * 55 + p[:, 1] * 40) + rnd.uniform(-.9, .9, n); pace = 2 * np.pi * h * .12 / np.where(loose, .075, .125 - .025 * wild)
    for j in range(M - 1):
        w = np.exp((d @ at.T - 1) / .004); w /= w.sum(1, keepdims=True) + 1e-30; g = unit(w @ go); g = np.where(brow[:, None], [.75, -.55, .5 - 1.1 * step(j, 4, 14)], g); g = unit(g - d * (g * d).sum(1, keepdims=True)); a = sway * np.sin(begin + pace * j)
        # and along the strands of the picture, wherever it shows them
        run_, sure = runs((C + d * shell(d)[:, None]) * side, d * side, (g if last is None else unit(g + 1.5 * last)) * side); last = unit(g + free_ * sure * (run_ * side) * 1.7); last = unit(last - d * (last * d).sum(1, keepdims=True)); g = last
        d = unit(d + (g * np.cos(a)[:, None] + np.cross(d, g) * np.sin(a)[:, None]) * h); d[:, 0] = np.maximum(d[:, 0], .002); path.append(d)
    path = np.array(path).transpose(1, 0, 2); falls = {n - len(given) + j: g - C for j, (_, g) in enumerate(given)}
    for i, v in falls.items(): path[i] = unit(v)
    out = shell(path)
    bone = np.array([[(tree.ray_cast(Vector(C + e * .3), Vector(-e), .3)[3] or .2) for e in row] for row in path]); bone = .3 - bone
    bone = np.minimum(bone, out - .004); k = np.pad(bone, ((0, 0), (3, 3)), mode='edge'); bone = np.mean([k[:, j:j + M] for j in range(7)], 0)
    # those from the parting lie on top, those that start lower down lie below them
    high = np.where(under, rnd.uniform(.12, .45, n), np.clip(1.02 - .42 * far + rnd.uniform(-.24, .02, n), .4 + .5 * step(-p[:, 1], .05, .10), 1)); high[loose] = rnd.uniform(.88, 1.0, loose.sum())
    t = np.arange(M) / M; rise = step(t[None], (-.05 - .07 * step(p[:, 1], -.12, -.05))[:, None], np.where(under, .10, .09)[:, None])
    near_ = under & (np.abs(p[:, 0]) < .012); fill = near_ & (p[:, 1] > -.15); high[fill] = (rnd.uniform(.80, .93, n) - .25 * step(-p[:, 1], .11, .14))[fill]; rise[fill] = 1  # they fill the valley of the parting
    r = bone + .003 + (out - bone - .003) * high[:, None] * rise; 
    for i, v in falls.items(): r[i] = np.linalg.norm(v, axis=1)
    q = C + path * r[..., None]
    # how far down each may hang: an open curtain beside the brows, the sideburns, the tops of the ears, the collar
    x, y = np.abs(q[..., 0]), q[..., 1]
    floor = np.interp(y, *FLOOR)
    edge = np.interp(x, [0, .006, .018, .030, .040, .050, .062, .075], [1.746, 1.749, 1.755, 1.756, 1.749, 1.730, 1.704, 1.680]); floor = np.where((y < -.10) & ~fore[:, None], np.maximum(floor, edge), floor)
    floor += (np.abs(rnd.normal(0, 1, n)) * np.where(p[:, 1] > -.03, .012, np.where(burn, .018, .007)) * np.where(brow, .3, 1) + rnd.uniform(-.004, .002, n))[:, None]
    run = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(q, axis=1), axis=2), 1)], 1)
    most = np.where(under, np.where(p[:, 1] < -.10, .045, rnd.uniform(.05, .10, n)), np.where(p[:, 1] > -.05, rnd.uniform(.11, .20, n), rnd.uniform(.18, .28, n))); most[loose] = rnd.uniform(.05, .11, loose.sum())
    low = q[..., 2] < floor; end = np.where(low.any(1), run[np.arange(n), np.argmax(low, 1)], run[:, -1]); end = np.maximum(np.minimum(end, most), np.where(brow, .030, np.where(under, .020, .032)))
    end[fore] = run[fore, -1]
    line_low = np.array([np.interp(end[i], run[i], q[i, :, 2]) < 1.70 for i in range(n)])  # whatever ends beside his face, over the ears or at the nape
    line_y = [np.interp(end[i], run[i], q[i, :, 1]) for i in range(n)]
    P, U, T, w = [], [], np.linspace(0, 1, N), width / .0165; tw, th = TILE; cols = SIDE // tw
    keep = np.sort(np.random.default_rng(1).permutation(n)[:int(n * min(1, (.0078 / spacing) ** 2))])
    for i in range(n):
        beside = line_low[i] and -.125 < line_y[i] < -.045 or not under[i] and p[i, 1] < -.05 and -.13 < line_y[i] < -.045  # they lie flat before his ears
        curl = not beside and np.interp(end[i], run[i], q[i, :, 2]) < 1.765 and not under[i] and not fore[i] and (loose[i] or line_low[i] or rnd.random() < .6) or under[i] and p[i, 1] > .0 and p[i, 2] < 1.66
        s = end[i] * (1 - (1 - T) ** (1.5 if loose[i] else 1.35 if curl else 1)); line = np.stack([np.interp(s, run[i], q[i, :, j]) for j in range(3)], 1)
        if kind[i] in (3, 4):  # its rings stand closer where it bends
            g = unit(np.diff(q[i], axis=0)); bend = np.concatenate([[0, 0], np.cumsum(np.arccos(np.clip((g[1:] * g[:-1]).sum(1), -1, 1)))]); s = np.interp(T, .5 * run[i] / run[i, -1] + .5 * bend / bend[-1], run[i]); line = np.stack([np.interp(s, run[i], q[i, :, j]) for j in range(3)], 1)
        if near_[i]: line[0, 0] -= .014  # over the parting, or his skin shows in it
        dirs = unit(line - C); along = unit(np.gradient(line, axis=0)); across = unit(np.cross(along, dirs)); roll = rnd.uniform(-.2, .2) * np.ones(N)
        calm = .55 + .45 * float(step(1.79 - line[-1, 2], 0, .06)) * float(step(line[-1, 1], -.13, -.09))  # nothing stands up off the crown or the brow
        if not under[i] and not fore[i]: line = line + dirs * (.0035 * np.sin(2 * np.pi * s / .07 + begin[i]) * step(T, .1, .5) * calm)[:, None]
        if curl:  # its end rolls up: part of a ring that opens away from his head
            tight = loose[i] or line_low[i] and rnd.random() < .5; rho = rnd.uniform(.0055, .010) * (.6 + .4 * calm) if tight else rnd.uniform(.010, .017); turn = rnd.uniform(1.8, 2.9) if tight else rnd.uniform(1.2, 2.2); arc = min(rho * turn, .6 * end[i]); k = s > end[i] - arc; nape = line[-1, 2] < 1.63
            lean = rnd.choice([-1, 1]) * (rnd.uniform(.2, 1.1) if calm > .8 else rnd.uniform(.9, 1.5)); cut = end[i] - arc; p0, t0, d0 = (np.array([np.interp(cut, s, v[:, j]) for j in range(3)]) for v in (line, unit(np.gradient(line, axis=0)), dirs))
            if nape: lean = rnd.choice([-1, 1]) * rnd.uniform(.1, .5)  # outward, not across
            t0, d0 = unit(t0), unit(d0 - t0 * (d0 @ t0) / (t0 @ t0)); o = d0 * np.cos(lean) + np.cross(t0, d0) * np.sin(lean); phi = ((s[k] - cut) / rho)[:, None]
            line[k] = p0 + rho * (np.sin(phi) * t0 + (1 - np.cos(phi)) * o); dirs[k] = d0; roll = roll + np.sign(lean) * (.5 if line_low[i] else .95 if loose[i] else .5) * step(T, .15, .7)
        off = line - C; deep = np.linalg.norm(off, axis=1); line = C + off * (np.maximum(deep, 0 if fore[i] else np.interp(s, run[i], bone[i]) + (.005 if not under[i] else .0025)) / deep)[:, None]  # never into his skin
        if not fore[i]: off = line - C; deep = np.linalg.norm(off, axis=1); line = C + off * (np.minimum(deep, shell(off / deep[:, None]) * (1 - .034 * np.exp(-(line[:, 0] / .012) ** 2) * step(line[:, 2], 1.76, 1.79)) + .004 * step(1.79 - line[:, 2], 0, .04)) / deep)[:, None]  # no end stands off his outline
        if beside or burn[i]: off = line - C; deep = np.linalg.norm(off, axis=1); line = C + off * ((deep + (np.minimum(deep, np.interp(s, run[i], bone[i]) + .006) - deep) * step(T, .25, .75)) / deep)[:, None]
        along = unit(np.gradient(line, axis=0)); across = unit(np.cross(along, dirs))
        for j in range(1, N): across[j] = unit(across[j] * (.35 if across[j] @ across[j - 1] > 0 else 0) + across[j - 1] - along[j] * (across[j - 1] @ along[j]))  # no sudden twist
        up = np.cross(across, along); across = across * np.cos(roll)[:, None] + up * np.sin(roll)[:, None]; up = np.cross(across, along)
        half = width * (.45 if kind[i] == 8 else (rnd.uniform(.28, .40) if i - n + len(given) in (0, 1, 2, 4, 6, 7, 8, 10) else rnd.uniform(.12, .22)) if kind[i] == 3 else rnd.uniform(.16, .26) if kind[i] == 4 else rnd.uniform(.035, .065) if kind[i] == 5 else (.36 if p[i, 2] > hairline(p[i, 0], -.15) + .008 else rnd.uniform(.20, .32)) if kind[i] == 6 else (.42 if (i % 2) else rnd.uniform(.14, .22)) if kind[i] == 7 else rnd.uniform(.32, .50) if loose[i] else (.34 if burn[i] else .42 if p[i, 2] < 1.64 else .34 if brow[i] else .8 if p[i, 1] < -.10 else 1.35) if under[i] else rnd.uniform(.40, .62) if curl and line_low[i] else rnd.uniform(.65, 1.0)) * (1 if near_[i] else .12 + .88 * step(T, 0, .30) if kind[i] in (6, 8) else .45 + .55 * step(T, 0, .3)) * (.40 + .60 * (1 - T ** 2) if kind[i] == 4 or line_low[i] and not (fore[i] or beside or burn[i]) else .05 + .95 * (1 - T ** (1.4 if kind[i] == 3 else (1.8 if p[i, 1] < -.09 or curl and line_low[i] else 3) if not under[i] else 2 if p[i, 2] < 1.70 else 6)) ** .8)
        ring = np.stack([line - across * half[:, None] - up * half[:, None] * .3, line, line + across * half[:, None] - up * half[:, None] * .3], 1)[:, ::int(side[i, 0])] * side[i]  # mirrored, but the same side out
        if not fore[i]: e = ring - C; k = np.linalg.norm(e, axis=2); ring = C + e * (np.minimum(k, shell(e / k[..., None]) + .004) / k)[..., None]
        for v in ring.reshape(-1, 3):  # nothing dips into his skin ahead of his ears
            if v[1] < -.045 and v[2] > 1.60: e = v - C; k = np.linalg.norm(e); h = tree.ray_cast(Vector(C + e / k * .3), Vector(-e / k), .3)[3]; v += e / k * max(0, .3 - (h or .3) + .0015 - k)
        P.append(ring); left, foot = (i % cols) * tw + 1, (i // cols) * th + 1
        U.append(np.stack(np.broadcast_arrays((left + np.arange(3)[None] * (tw - 2) / 2) / SIDE, (foot + (1 - T[:, None]) * (th - 2)) / SIDE), 2))
    P, U = np.array(P), np.array(U); m = P.reshape(len(P), -1, 3); y, z = m[..., 1], m[..., 2]
    over = (np.abs(m[..., 0]) > .078) & (y > -.060) & (y < .000) & (z < 1.643) | ~fore[:, None] & (y > -.15) & (y < -.045) & ((z < np.interp(y, *FLOOR) - .014) | (y > -.15) & (y < -.105) & (z < 1.714) | (y < -.055) & (z < 1.670) & (np.abs(m[..., 0]) > .084))
    over[:, -1] |= ~fore & (np.abs(m[:, -1, 0]) < .048) & (y[:, -1] < -.125) & (z[:, -1] < 1.768)  # nor one that ends over his forehead
    over[:, 0] |= loose & (z.max(1) < 1.70) & (np.abs(m[..., 0]).max(1) > .10)  # nor one that sticks out right above them
    keep = keep[~over.any(1)[keep] & (kind[keep] != 5)]; P, U = P[keep], U[keep]; n = len(P)  # none across his ears
    F = [[b + 3 * j + k + e for e in (0, 1, 4, 3)] for b in range(0, n * 3 * N, 3 * N) for j in range(N - 1) for k in (0, 1)]
    return P.reshape(-1, 3), F, [tuple(u) for u in U.reshape(-1, 2)]



LEVELS = 6  # how light a fine hair can be: columns of 4 pixels at the right edge of the picture, where no lock's piece is


def wisps(light=False, seed=3):
    """Fine curls over the locks of his sides and top, as on the sheet: a few single hairs each, that part from one another and hook up at their ends.
    Returns points, quads, a UV for every point and which wisp it belongs to."""
    rnd = np.random.default_rng(seed); at, go = combed(); P, F, U, own = [], [], [], []; rings, hairs = (9, 2) if light else (12, 3); fine = 90; made = 0
    for j in range(296):
        neck = j >= 260; top = j % 4 == 0 and not neck; right = rnd.choice([-1, 1]); a = rnd.uniform(-.135, .045) if top else rnd.uniform(-.185, .150); z = rnd.uniform(1.785, 1.825) if top else rnd.uniform(1.690, 1.800)
        if neck: a, z = rnd.uniform(.012, .070), rnd.uniform(1.590, 1.680)
        d = unit(np.array([rnd.uniform(.015, .075) if top else .115 - .5 * max(0, a - .05) - .4 * max(0, -.11 - a), a, z]) - C); g = unit(np.exp((at @ d - 1) / .004) @ go); long = rnd.uniform(.032, .055) if top else rnd.uniform(.030, .075)
        bend, hook, turn = rnd.uniform(-7, 7), rnd.uniform(1.8, 3.6) if top else rnd.uniform(1.8, 4.2), rnd.choice([-1, 1]); lift = rnd.uniform(.001, .004) if top else rnd.uniform(.003, .010); tilt = rnd.uniform(-.75, .75); wave = rnd.uniform(0, 6.28); lines = []
        for h in range(hairs):
            e, k = d + np.cross(d, g) * rnd.normal(0, .010), unit(g); e = unit(e); s = np.linspace(0, 1, fine); mine = long * rnd.uniform(.8, 1.12); wind = tilt + bend * mine * s + turn * hook * rnd.uniform(.75, 1.2) * step(s, .25, 1.1) * s + .45 * np.sin(8 * s + wave); line = []
            for q in range(fine):
                k = unit(k - e * (k @ e)); way = k * np.cos(wind[q]) + np.cross(e, k) * np.sin(wind[q]); line.append(e); e = unit(e + way * mine / fine / .13)
            line = np.array(line); high = -.004 + .0065 * step(s, 0, .16) + lift * rnd.uniform(.7, 1.3) * (np.sin(np.pi * s) ** .8 if top else step(s, .25, 1)); lines.append(C + line * (shell(line) + high)[:, None])
        flat = np.concatenate(lines); x, y, z = flat.T
        if (x < .004).any() or ((y < -.045) & (z < np.interp(y, *FLOOR) + .006)).any() or ((z < 1.676) & (y < .012)).any() or ((y < -.105) & (z < 1.752)).any() or z.min() < (1.560 if neck else 1.640): continue  # none in his face or across his ears
        made += 1
        if light and made % 2: continue
        tone = rnd.integers(1, LEVELS)
        for h, line in enumerate(lines):
            line = line[np.linspace(0, fine - 1, rings).round().astype(int)] * [right, 1, 1]; t = np.linspace(0, 1, rings); along = unit(np.gradient(line, axis=0)); up = unit(line - C); across = unit(np.cross(along, up)); a = (h / hairs) * np.pi + rnd.uniform(-.3, .3)
            across = across * np.cos(a) + np.cross(across, along) * np.sin(a); half = (.00062 if light else .00040) * (step(t, -.15, .2) * (1 - .8 * t ** 3))[:, None]; b = sum(map(len, P))
            P.append(np.stack([line - across * half, line + across * half], 1).reshape(-1, 3)); u = (SIDE - 4 * LEVELS + 4 * max(0, tone - int(rnd.integers(0, 2))) + 2) / SIDE
            U += [(u, 1 - v) for v in np.repeat(t * .98 + .01, 2)]; F += [[b + 2 * i, b + 2 * i + 1, b + 2 * i + 3, b + 2 * i + 2] for i in range(rings - 1)]; own += [made] * (2 * rings)
    return np.concatenate(P), F, U, np.array(own)

# the ten heads, but for two: how far each is turned and tipped, the pixel of (x, y) 0 at the height of his eyes, metres per pixel, its frame, seen from one side only. build.py makes him 1.09 wider at the end
VIEWS = {'front': (0, 0, 192.5, 206.5, .000783, .000783, (0, 0, 368, 470), False), 'right': (-37, 0, 492, 203.5, .0008, .0008, (370, 0, 704, 470), False),
         'left': (37, 0, 226, 684, .0008, .0008, (0, 478, 345, 850), False), 'sideR': (-90, 0, 758, 199.5, .000805, .000805, (706, 0, 990, 475), False),
         'sideL': (90, 0, 602, 682, .0008, .0008, (348, 478, 686, 850), False), 'rear': (-140, 0, 1119, 210, .00092, .00079, (994, 0, 1287, 475), True),
         'back': (180, 0, 1410.5, 212, .00105, .00081, (1290, 0, 1536, 475), False), 'above': (0, 52, 1410, 610, .00095, .00076, (1268, 478, 1536, 850), False)}


def axes(turn, tip):
    a, e = np.radians((turn, tip)); return np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a) * np.sin(e), np.cos(a) * np.sin(e), np.cos(e)], [np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)]])


def seen(p, n, sheet):
    """How light the turnaround's hair is at points p that face n: every point takes it from the heads that look at it most squarely."""
    total, all_, sure = 0, 0, 0; p = p - [0, 0, 1.670]
    for turn, tip, u0, v0, su, sv, (x0, y0, x1, y1), half in VIEWS.values():
        flip = np.where(half & (p[..., :1] > 0), -1, 1) * [1, 0, 0] + [0, 1, 1]; q, m = p * flip * [1.09, 1, 1], n * flip; right, up, near = axes(turn, tip)
        u, v = np.clip(u0 + q @ right / su, x0, x1 - 1.01), np.clip(v0 - q @ up / sv, y0, y1 - 1.01); i, j = u.astype(int), v.astype(int); a, b = (u - i)[..., None], (v - j)[..., None]
        c = (sheet[j, i] * (1 - a) + sheet[j, i + 1] * a) * (1 - b) + (sheet[j + 1, i] * (1 - a) + sheet[j + 1, i + 1] * a) * b
        k = np.maximum(m @ near, 0); w = k ** 22 * (.02 + c[..., 1]) + 1e-14; total = total + w * c[..., 0]; all_ = all_ + w; sure = sure + k ** 3 * c[..., 1]
    return total / all_, np.minimum(1, sure / .12)


SHEET = []


def runs(p, n, ahead):
    """Which way the picture's strands run at points p that face n, of the two ways the one nearer to `ahead`, and how surely."""
    if not SHEET:
        image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hair.png'), check_existing=True); w, h = image.size; SHEET.append(np.array(image.pixels[:]).reshape(h, w, -1)[::-1])
    total, sure = 0, 0; p = p - [0, 0, 1.670]
    for turn, tip, u0, v0, su, sv, (x0, y0, x1, y1), half in VIEWS.values():
        flip = np.where(half & (p[..., :1] > 0), -1, 1) * [1, 0, 0] + [0, 1, 1]; q, m = p * flip * [1.09, 1, 1], n * flip; right, up, near = axes(turn, tip)
        c = SHEET[0][np.clip(v0 - q @ up / sv, y0, y1 - 1).astype(int), np.clip(u0 + q @ right / su, x0, x1 - 1).astype(int)]; a = c[..., 2:3] * np.pi
        w = (np.maximum(m @ near, 0) ** 6 * c[..., 1])[..., None]; way = unit(right * np.cos(a) * su - up * np.sin(a) * sv) * flip; total = total + way * np.where((way * ahead).sum(-1, keepdims=True) < 0, -w, w); sure = sure + w
    return total / np.maximum(sure, 1e-6), np.minimum(1, sure / .3)


GAIN = 1.45  # so that in the game its lights and darks spread as they do in the picture


def paint(co, faces, sheet):
    """The picture of all locks, each in a tile of its own with its root at the top: the sheet's hair where the lock lies."""
    P, _, U = grow(co, faces, .0078, .0165); P = P.reshape(-1, N, 3, 3); spot = np.array(U).reshape(-1, 3 * N, 2)[:, -3]; rnd = np.random.default_rng(7); part_ = np.random.default_rng(8); tw, th = TILE; cols = SIDE // tw; out = np.zeros((SIDE, SIDE, 4)); out[..., :3] = .05
    t = np.linspace(0, 1, th); x = np.linspace(-1, 1, tw); j = np.minimum((t * (N - 1)).astype(int), N - 2); f = (t * (N - 1) - j)[:, None, None]
    # what lies deep under the others is in their shadow
    off = P - C; deep = np.linalg.norm(off, axis=3); lie = .4 + .6 * np.maximum(step(deep / shell(off / deep[..., None]), .74, .97), step(-P[..., 1], .10, .13))
    for l, k, (u_, v_) in zip(P, lie.mean(2), spot):
        i = int(v_ * SIDE) // th * cols + int(u_ * SIDE) // tw
        line = l[j] * (1 - f) + l[j + 1] * f; w = x[None, :, None]; at = np.where(w < 0, line[:, 1:2] * (1 + w) - line[:, :1] * w, line[:, 1:2] * (1 - w) + line[:, 2:] * w)
        n = unit((at - C) * [1, .85, .9])
        hairs = np.interp(np.arange(tw), np.arange(0, tw + 2, 2), rnd.random(tw // 2 + 1) ** 3); falls = l[-1, 1, 1] < -.11 and .0032 < np.linalg.norm(l[N // 2, 0] - l[N // 2, 2]) < .0125; plain = .03 + (.40 if l[-1, 1, 1] < -.11 else .24) * hairs[None] * (.35 + .65 * np.exp(-((t - .4) / .25) ** 2))[:, None]
        light, sure = seen(at, n, sheet); fine = np.linalg.norm(l[N // 2, 0] - l[N // 2, 2]) < .0032; sure = sure * (not fine); plain = plain * (1.3 - fine) + .12 * fine; light = light / 2 * sure + plain * (1 - sure); light = np.maximum(light * .7, .015 + .15 * np.exp(-((np.abs(x) - .45) / .13) ** 2)[None] * np.exp(-((t - .5) / .3) ** 2)[:, None]) if falls else light  # two lit strands on each lock beside the brows
        light = GAIN * np.maximum(light - .01, 0) * (.66 + .75 * np.interp(np.arange(tw), np.arange(0, tw + 2, 1.5), rnd.random(len(np.arange(0, tw + 2, 1.5)))))[None] * (1 - .45 * x[None] ** 4) * ((k[j] * (1 - f[:, 0, 0]) + k[j + 1] * f[:, 0, 0]) * (.7 + .3 * step(t, 0, .15)))[:, None]
        y0, x0 = (i // cols) * th, (i % cols) * tw; there = np.ones((th, tw))
        if np.linalg.norm(l[-1, 0] - l[-1, 2]) > .3 * np.linalg.norm(l[N // 2, 0] - l[N // 2, 2]):  # a lock over his ears or at his neck ends in single hairs, not in a blade
            there[:] = 0; five = 5; shine = np.zeros((th, tw))
            for h in range(five):
                begin, end = part_.uniform(.30, .50), part_.uniform(.74, 1.0); open_ = step(t, begin, end); mid = (h + .5) / five * 2 - 1 + open_ * (part_.normal(0, .10) + .07 * np.sin(6 * t + part_.uniform(0, 6))); wide_ = (1 / five) * (1.25 - 1.0 * open_)
                hair_ = np.clip((wide_[:, None] - np.abs(x[None] - mid[:, None])) * tw / 2 + .5, 0, 1) * (t < end)[:, None]; there = np.maximum(there, hair_); shine = np.maximum(shine, hair_ * (part_.uniform(.10, .34) * step(t, .25, .6))[:, None] * np.exp(-((x[None] - mid[:, None]) / (.6 * wide_[:, None])) ** 2))
            light = np.maximum(light, shine)
        out[y0:y0 + th, x0:x0 + tw] = np.concatenate([light[..., None] * [1.07, .965, .955], there[..., None]], 2)[::-1]
    along = np.linspace(1, 0, SIDE)  # and the fine hairs: lit where they bend, dark where they come out of the locks
    for k in range(LEVELS): out[:, SIDE - 4 * (LEVELS - k):SIDE - 4 * (LEVELS - k - 1)] = np.concatenate([((.11 + .08 * k) * (.25 + .75 * step(along, .05, .45)) * (1 - .3 * step(along, .85, 1)))[:, None] * [1.05, .98, .97], np.ones((SIDE, 1))], 1)[:, None]
    return out
