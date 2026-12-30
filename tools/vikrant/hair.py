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
N, M, TILE, SIDE = 11, 60, (44, 150), 2048  # rings of a lock, steps along it, its piece of the picture, the picture

# how his left side is combed, from the parting out, front to back; the right side mirrors it
COMB = [[(.003, -.150, 1.760), (.022, -.166, 1.774), (.045, -.173, 1.765), (.057, -.169, 1.735), (.054, -.160, 1.685)],
        [(.003, -.125, 1.785), (.040, -.146, 1.796), (.078, -.146, 1.768), (.092, -.126, 1.730), (.088, -.108, 1.675)],
        [(.003, -.090, 1.800), (.055, -.105, 1.796), (.098, -.088, 1.755), (.112, -.055, 1.715), (.108, -.020, 1.670)],
        [(.003, -.055, 1.805), (.055, -.042, 1.798), (.100, -.008, 1.752), (.106, .022, 1.70), (.094, .026, 1.63), (.088, .012, 1.55)],
        [(.003, -.020, 1.803), (.030, .025, 1.785), (.056, .055, 1.740), (.060, .068, 1.68), (.048, .055, 1.61), (.040, .035, 1.53)],
        [(.001, .000, 1.797), (.008, .040, 1.773), (.014, .068, 1.735), (.014, .076, 1.68), (.012, .060, 1.61), (.012, .035, 1.53)]]
# the locks that fall over his forehead to the brows, three on a side, traced from the picture's front
FALLS = np.array([[(.002, -.150, 1.762), (.014, -.172, 1.778), (.038, -.183, 1.766), (.051, -.180, 1.742), (.035, -.174, 1.708), (.064, -.159, 1.676)],
                  [(.003, -.145, 1.768), (.019, -.166, 1.785), (.049, -.178, 1.778), (.068, -.172, 1.742), (.061, -.163, 1.704), (.083, -.146, 1.675)],
                  [(.003, -.135, 1.776), (.025, -.152, 1.791), (.062, -.168, 1.782), (.086, -.156, 1.738), (.080, -.147, 1.696), (.099, -.124, 1.668)]])
HEIGHT = [1.530, 1.564, 1.5735, 1.595, 1.651, 1.6636, 1.678, 1.694, 1.7096, 1.7255, 1.743, 1.7645, 1.782, 1.798, 1.808, 1.817, 1.822]
WIDE = [.066, .092, .104, .114, .118, .121, .124, .127, .128, .123, .117, .109, .096, .081, .064, .042, 0]
FRONT = [.105, .110, .112, .115, .118, .122, .128, .136, .143, .149, .150, .147, .134, .109, .081, .052, 0]
BACK = [.070, .085, .090, .097, .109, .112, .114, .115, .114, .111, .106, .099, .089, .073, .055, .034, 0]


def hairline(x, y):
    """Low and nearly flat, with a small peak in the middle; bare around the ears."""
    z = np.interp(y, [-.150, -.143, -.130, -.117, -.105, -.091, -.080, -.075, -.056, -.049, -.012, .001, .031, .10], [1.737, 1.732, 1.718, 1.702, 1.690, 1.676, 1.660, 1.630, 1.630, 1.668, 1.668, 1.614, 1.610, 1.610])
    return z - .005 * np.exp(-(x / .009) ** 2) * step(-y, .13, .145)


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
def grow(co, faces, spacing, width, seed=4):
    """Locks from the parting over shorter ones underneath, and loose curls. Returns points, quads and a UV for every point.
    A wider spacing gives fewer and wider ones of the very same locks, so that both share one picture."""
    rnd = np.random.default_rng(seed); many = (SIDE // TILE[0]) * (SIDE // TILE[1]); co = np.asarray(co); tree = BVHTree.FromPolygons([Vector(v) for v in co], faces)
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
    take(pool[(y > -.112) | (x > .055)], 115, 0); take(pool[(y > -.047) & (z < 1.70)], 38, 0); take(pool[(y > -.082) & (y < -.049) & (z > 1.65) & (z < 1.70)], 16, 0); take(pool[(y < -.11) & (x < .046) & (z > 1.752) & (z < 1.774)], 46, 0); take(pool[(x < .012) & (y < .0) & (z > 1.76)], 22, 0)
    take(pool[(y < -.10) & (x < .022) & (z > 1.762)], 12, 3)
    take(pool[(x < .030) & (y < .005) & (z > 1.755)], 95, 1); take(pool[z > 1.70], 80, 1); take(pool[(y > -.03) & (z < 1.75)], 50, 1); take(pool[(y > .0) & (y < .035) & (z < 1.66) & (x > .04)], 34, 1)
    take(pool[(z < 1.75) & (y > -.09)], 45, 2); take(pool[(y > .0) & (y < .03) & (z < 1.68) & (x > .045)], 24, 2); take(pool[(y > -.11) & (z < 1.78)], many - 579, 2)
    p, kind = np.array(roots), np.array(kind); n = len(p); under, loose, fore = kind == 0, kind == 2, kind == 3; brow = under & (p[:, 1] < -.11) & (np.abs(p[:, 0]) < .046); burn = under & (p[:, 1] < -.05) & (p[:, 2] < 1.70)
    side = np.where(p[:, 0] + rnd.normal(0, 1, n) * (.002 + .014 * step(p[:, 1], -.09, -.02)) > 0, 1., -1.)[:, None] * [1, 0, 0] + [0, 1, 1]
    at, go = combed(); d = unit(p * side - C); far = np.arccos(np.clip(d[:, 2], -1, 1)) * step(p[:, 1], -.13, -.04) + .8 * np.abs(d[:, 0]) * step(-p[:, 1], .04, .13)
    turnabout = np.flatnonzero(fore); side[turnabout, 0] = np.where(np.arange(len(turnabout)) % 2, 1, -1)
    # combed: each step follows the nearest guide lines
    d[:, 0] = np.maximum(d[:, 0], .004); path = [d]; h = .055; last = None; free_ = (~under & ~fore)[:, None]
    # and sways about them: a little in front, in big curls that cross each other over the back
    wild = step(p[:, 1], -.10, .0) * np.where(under, .3, 1); sway = np.where(under, 0, .28 + .75 * wild) * rnd.uniform(.7, 1.25, n); sway *= np.where(under, 1, .45); sway[loose] += .2; sway[fore] = rnd.uniform(.2, .5, fore.sum())
    begin = 1.4 * np.sin(p[:, 0] * 60 + p[:, 2] * 25) + 1.4 * np.sin(p[:, 2] * 55 + p[:, 1] * 40) + rnd.uniform(-.9, .9, n); pace = 2 * np.pi * h * .12 / np.where(loose, .075, .125 - .025 * wild)
    for j in range(M - 1):
        w = np.exp((d @ at.T - 1) / .004); w /= w.sum(1, keepdims=True) + 1e-30; g = unit(w @ go); g = np.where(brow[:, None], [.15, -.5, -1], g); g = unit(g - d * (g * d).sum(1, keepdims=True)); a = sway * np.sin(begin + pace * j)
        # and along the strands of the picture, wherever it shows them
        run_, sure = runs((C + d * shell(d)[:, None]) * side, d * side, (g if last is None else unit(g + 1.5 * last)) * side); last = unit(g + free_ * sure * (run_ * side) * 1.7); last = unit(last - d * (last * d).sum(1, keepdims=True)); g = last
        d = unit(d + (g * np.cos(a)[:, None] + np.cross(d, g) * np.sin(a)[:, None]) * h); d[:, 0] = np.maximum(d[:, 0], .002); path.append(d)
    path = np.array(path).transpose(1, 0, 2); falls = {}
    for j, i in enumerate(turnabout):
        at_ = FALLS[j // 2 % 3] + rnd.normal(0, .0030, 3); fall = np.stack([np.interp(np.linspace(0, 5, M + 16), np.arange(6), at_[:, k]) for k in range(3)], 1)
        falls[i] = np.mean([fall[k:k + M] for k in range(17)], 0) - C; path[i] = unit(falls[i])
    out = shell(path)
    bone = np.array([[(tree.ray_cast(Vector(C + e * .3), Vector(-e), .3)[3] or .2) for e in row] for row in path]); bone = .3 - bone
    bone = np.minimum(bone, out - .004); k = np.pad(bone, ((0, 0), (3, 3)), mode='edge'); bone = np.mean([k[:, j:j + M] for j in range(7)], 0)
    # those from the parting lie on top, those that start lower down lie below them
    high = np.where(under, rnd.uniform(.12, .45, n), np.clip(1.02 - .42 * far + rnd.uniform(-.24, .02, n), .4 + .5 * step(-p[:, 1], .05, .10), 1)); high[loose] = rnd.uniform(.88, 1.0, loose.sum())
    t = np.arange(M) / M; rise = step(t[None], (-.05 - .07 * step(p[:, 1], -.12, -.05))[:, None], np.where(under, .10, .09)[:, None])
    r = bone + .003 + (out - bone - .003) * high[:, None] * rise; 
    for i, v in falls.items(): r[i] = bone[i] + .003 + (np.linalg.norm(v, axis=1) - bone[i] - .003) * step(t, -.06, .22)  # rooted in his skin, then clear of it
    q = C + path * r[..., None]
    # how far down each may hang: an open curtain beside the brows, the sideburns, the tops of the ears, the collar
    x, y = np.abs(q[..., 0]), q[..., 1]
    floor = np.interp(y, [-.16, -.12, -.105, -.091, -.080, -.074, -.056, -.049, -.007, .001, .009, .018, .046], [1.690, 1.688, 1.682, 1.670, 1.656, 1.624, 1.624, 1.649, 1.647, 1.606, 1.578, 1.570, 1.608])
    edge = np.interp(x, [0, .006, .018, .030, .040, .050, .062, .075], [1.727, 1.731, 1.738, 1.734, 1.720, 1.704, 1.688, 1.668]); floor = np.where((y < -.10) & ~fore[:, None], np.maximum(floor, edge), floor)
    floor += (np.abs(rnd.normal(0, 1, n)) * np.where(p[:, 1] > -.03, .012, np.where(burn, .018, .007)) * np.where(brow, .3, 1) + rnd.uniform(-.004, .002, n))[:, None]
    run = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(q, axis=1), axis=2), 1)], 1)
    most = np.where(under, np.where(p[:, 1] < -.10, .036, rnd.uniform(.05, .10, n)), np.where(p[:, 1] > -.05, rnd.uniform(.11, .20, n), rnd.uniform(.18, .28, n))); most[loose] = rnd.uniform(.05, .11, loose.sum())
    low = q[..., 2] < floor; end = np.where(low.any(1), run[np.arange(n), np.argmax(low, 1)], run[:, -1]); end = np.maximum(np.minimum(end, most), np.where(brow, .014, np.where(under, .020, .032)))
    end[fore] = run[fore, -1] * rnd.uniform(.93, 1, fore.sum())
    line_low = np.array([np.interp(end[i], run[i], q[i, :, 2]) < 1.70 for i in range(n)])  # whatever ends beside his face, over the ears or at the nape
    line_y = [np.interp(end[i], run[i], q[i, :, 1]) for i in range(n)]
    P, U, T, w = [], [], np.linspace(0, 1, N), width / .0165; tw, th = TILE; cols = SIDE // tw
    keep = np.sort(np.random.default_rng(1).permutation(n)[:int(n * min(1, (.0078 / spacing) ** 2))])
    near_ = under & (np.abs(p[:, 0]) < .012)
    for i in range(n):
        beside = line_low[i] and -.10 < line_y[i] < -.045  # they lie flat before his ears
        curl = not beside and not under[i] and not fore[i] and (loose[i] or line_low[i] or rnd.random() < .6) or under[i] and p[i, 1] > .0 and p[i, 2] < 1.66
        s = end[i] * (1 - (1 - T) ** (1.5 if loose[i] else 1.35 if curl else 1)); line = np.stack([np.interp(s, run[i], q[i, :, j]) for j in range(3)], 1)
        if near_[i]: line[0, 0] -= .014  # over the parting, or his skin shows in it
        dirs = unit(line - C); along = unit(np.gradient(line, axis=0)); across = unit(np.cross(along, dirs)); roll = rnd.uniform(-.2, .2) * np.ones(N)
        calm = .55 + .45 * float(step(1.79 - line[-1, 2], 0, .06)) * float(step(line[-1, 1], -.13, -.09))  # nothing stands up off the crown or the brow
        if not under[i] and not fore[i]: line = line + dirs * (.0035 * np.sin(2 * np.pi * s / .07 + begin[i]) * step(T, .1, .5) * calm)[:, None]
        if curl:  # its end rolls up: part of a ring that opens away from his head
            tight = loose[i] or line_low[i] and rnd.random() < .5; rho = rnd.uniform(.0055, .010) * (.6 + .4 * calm) if tight else rnd.uniform(.010, .017); turn = rnd.uniform(1.8, 2.9) if tight else rnd.uniform(1.2, 2.2); arc = min(rho * turn, .6 * end[i]); k = s > end[i] - arc
            lean = rnd.choice([-1, 1]) * (rnd.uniform(.2, 1.1) if calm > .8 else rnd.uniform(.9, 1.5)); cut = end[i] - arc; p0, t0, d0 = (np.array([np.interp(cut, s, v[:, j]) for j in range(3)]) for v in (line, unit(np.gradient(line, axis=0)), dirs))
            t0, d0 = unit(t0), unit(d0 - t0 * (d0 @ t0) / (t0 @ t0)); o = d0 * np.cos(lean) + np.cross(t0, d0) * np.sin(lean); phi = ((s[k] - cut) / rho)[:, None]
            line[k] = p0 + rho * (np.sin(phi) * t0 + (1 - np.cos(phi)) * o); dirs[k] = d0; roll = roll + np.sign(lean) * (.95 if loose[i] else .5) * step(T, .15, .7)
        off = line - C; deep = np.linalg.norm(off, axis=1); line = C + off * (np.maximum(deep, np.interp(s, run[i], bone[i]) + (.005 if not under[i] else .0025)) / deep)[:, None]  # never into his skin
        if beside or burn[i]: off = line - C; deep = np.linalg.norm(off, axis=1); line = C + off * ((deep + (np.minimum(deep, np.interp(s, run[i], bone[i]) + .006) - deep) * step(T, .25, .75)) / deep)[:, None]
        along = unit(np.gradient(line, axis=0)); across = unit(np.cross(along, dirs))
        for j in range(1, N): across[j] = unit(across[j] * (.35 if across[j] @ across[j - 1] > 0 else 0) + across[j - 1] - along[j] * (across[j - 1] @ along[j]))  # no sudden twist
        up = np.cross(across, along); across = across * np.cos(roll)[:, None] + up * np.sin(roll)[:, None]; up = np.cross(across, along)
        half = width * (rnd.uniform(.5, .8) if fore[i] else rnd.uniform(.32, .50) if loose[i] else (.34 if burn[i] else .42 if p[i, 2] < 1.64 else .55 if brow[i] else .8 if p[i, 1] < -.10 else 1.35) if under[i] else rnd.uniform(.65, 1.0)) * (1 if near_[i] else .45 + .55 * step(T, 0, .3)) * (.05 + .95 * (1 - T ** (3 if not under[i] else 2 if p[i, 2] < 1.70 else 6)) ** .8)
        ring = np.stack([line - across * half[:, None] - up * half[:, None] * .3, line, line + across * half[:, None] - up * half[:, None] * .3], 1)[:, ::int(side[i, 0])] * side[i]  # mirrored, but the same side out
        P.append(ring); left, foot = (i % cols) * tw + 1, (i // cols) * th + 1
        U.append(np.stack(np.broadcast_arrays((left + np.arange(3)[None] * (tw - 2) / 2) / SIDE, (foot + (1 - T[:, None]) * (th - 2)) / SIDE), 2))
    P, U = np.array(P), np.array(U); m = P.reshape(len(P), -1, 3); over = (np.abs(m[..., 0]) > .078) & (m[..., 1] > -.060) & (m[..., 1] < .000) & (m[..., 2] < 1.643)
    keep = keep[~over.any(1)[keep]]; P, U = P[keep], U[keep]; n = len(P)  # none across his ears
    F = [[b + 3 * j + k + e for e in (0, 1, 4, 3)] for b in range(0, n * 33, 33) for j in range(N - 1) for k in (0, 1)]
    return P.reshape(-1, 3), F, [tuple(u) for u in U.reshape(-1, 2)]


# the ten heads, but for two: how far each is turned and tipped, the pixel of (x, y) 0 at the height of his eyes, metres per pixel, its frame, seen from one side only
VIEWS = {'front': (0, 0, 192.5, 205, .000734, .000734, (0, 0, 368, 470), False), 'right': (-34, 0, 482, 202, .00075, .00075, (370, 0, 704, 470), False),
         'left': (34, 0, 237, 683, .00075, .00075, (0, 478, 345, 850), False), 'sideR': (-90, 0, 770, 197.5, .000766, .000766, (706, 0, 990, 475), False),
         'sideL': (90, 0, 601.4, 680.5, .00075, .00075, (348, 478, 686, 850), False), 'rear': (-140, 0, 1119, 210, .00088, .00075, (994, 0, 1287, 475), True),
         'back': (180, 0, 1410.5, 212, .0010, .00077, (1290, 0, 1536, 475), False), 'above': (0, 52, 1410, 610, .0009, .00072, (1268, 478, 1536, 850), False)}


def axes(turn, tip):
    a, e = np.radians((turn, tip)); return np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a) * np.sin(e), np.cos(a) * np.sin(e), np.cos(e)], [np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)]])


def seen(p, n, sheet):
    """How light the turnaround's hair is at points p that face n: every point takes it from the heads that look at it most squarely."""
    total, all_, sure = 0, 0, 0; p = p - [0, 0, 1.670]
    for turn, tip, u0, v0, su, sv, (x0, y0, x1, y1), half in VIEWS.values():
        flip = np.where(half & (p[..., :1] > 0), -1, 1) * [1, 0, 0] + [0, 1, 1]; q, m = p * flip, n * flip; right, up, near = axes(turn, tip)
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
        flip = np.where(half & (p[..., :1] > 0), -1, 1) * [1, 0, 0] + [0, 1, 1]; q, m = p * flip, n * flip; right, up, near = axes(turn, tip)
        c = SHEET[0][np.clip(v0 - q @ up / sv, y0, y1 - 1).astype(int), np.clip(u0 + q @ right / su, x0, x1 - 1).astype(int)]; a = c[..., 2:3] * np.pi
        w = (np.maximum(m @ near, 0) ** 6 * c[..., 1])[..., None]; way = unit(right * np.cos(a) * su - up * np.sin(a) * sv) * flip; total = total + way * np.where((way * ahead).sum(-1, keepdims=True) < 0, -w, w); sure = sure + w
    return total / np.maximum(sure, 1e-6), np.minimum(1, sure / .3)


GAIN = 1.45  # so that in the game its lights and darks spread as they do in the picture


def paint(co, faces, sheet):
    """The picture of all locks, each in a tile of its own with its root at the top: the sheet's hair where the lock lies."""
    P, _, U = grow(co, faces, .0078, .0165); P = P.reshape(-1, N, 3, 3); spot = np.array(U).reshape(-1, 33, 2)[:, -3]; rnd = np.random.default_rng(7); tw, th = TILE; cols = SIDE // tw; out = np.zeros((SIDE, SIDE, 4)); out[..., :3] = .05
    t = np.linspace(0, 1, th); x = np.linspace(-1, 1, tw); j = np.minimum((t * (N - 1)).astype(int), N - 2); f = (t * (N - 1) - j)[:, None, None]
    # what lies deep under the others is in their shadow
    off = P - C; deep = np.linalg.norm(off, axis=3); lie = .4 + .6 * np.maximum(step(deep / shell(off / deep[..., None]), .74, .97), step(-P[..., 1], .10, .13))
    for l, k, (u_, v_) in zip(P, lie.mean(2), spot):
        i = int(v_ * SIDE) // th * cols + int(u_ * SIDE) // tw
        line = l[j] * (1 - f) + l[j + 1] * f; w = x[None, :, None]; at = np.where(w < 0, line[:, 1:2] * (1 + w) - line[:, :1] * w, line[:, 1:2] * (1 - w) + line[:, 2:] * w)
        n = unit((at - C) * [1, .85, .9])
        hairs = np.interp(np.arange(tw), np.arange(0, tw + 2, 2), rnd.random(tw // 2 + 1) ** 3); plain = .03 + (.40 if l[-1, 1, 1] < -.11 else .24) * hairs[None] * (.35 + .65 * np.exp(-((t - .4) / .25) ** 2))[:, None]
        light, sure = seen(at, n, sheet); light = light / 2 * sure + plain * (1 - sure)
        light = GAIN * np.maximum(light - .01, 0) * (.66 + .75 * np.interp(np.arange(tw), np.arange(0, tw + 2, 1.5), rnd.random(len(np.arange(0, tw + 2, 1.5)))))[None] * (1 - .45 * x[None] ** 4) * ((k[j] * (1 - f[:, 0, 0]) + k[j + 1] * f[:, 0, 0]) * (.7 + .3 * step(t, 0, .15)))[:, None]
        y0, x0 = (i // cols) * th, (i % cols) * tw; out[y0:y0 + th, x0:x0 + tw] = np.concatenate([light[..., None] * [1.07, .965, .955], np.ones((th, tw, 1))], 2)[::-1]
    return out
