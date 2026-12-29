"""His hair, off the character's turnaround of ten heads: long curled locks combed along guide lines over a shell with their outline, and painted with
their own hair. hair.png is that turnaround: red is how light the hair is, green where there is hair to be read (see face.py for the lengths)."""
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
FALLS = np.array([[(.002, -.158, 1.772), (.019, -.176, 1.764), (.034, -.179, 1.744), (.038, -.176, 1.724), (.034, -.170, 1.708), (.042, -.162, 1.696)],
                  [(.004, -.150, 1.780), (.030, -.174, 1.772), (.049, -.176, 1.746), (.055, -.171, 1.722), (.050, -.163, 1.704), (.060, -.153, 1.691)],
                  [(.005, -.138, 1.786), (.041, -.164, 1.778), (.065, -.166, 1.750), (.073, -.158, 1.718), (.068, -.148, 1.698), (.076, -.137, 1.684)]])
HEIGHT = [1.530, 1.564, 1.5735, 1.595, 1.651, 1.6636, 1.678, 1.694, 1.7096, 1.7255, 1.743, 1.7645, 1.782, 1.798, 1.808, 1.817, 1.822]
WIDE = [.066, .090, .099, .105, .113, .119, .122, .123, .122, .117, .110, .100, .086, .075, .060, .040, 0]
FRONT = [.105, .110, .112, .115, .118, .122, .128, .136, .143, .149, .150, .144, .127, .096, .068, .044, 0]
BACK = [.070, .085, .090, .097, .109, .112, .114, .115, .114, .111, .106, .099, .089, .073, .055, .034, 0]


def hairline(x, y):
    """Low and nearly flat, with a small peak in the middle; bare around the ears."""
    z = np.interp(y, [-.150, -.143, -.130, -.117, -.100, -.079, -.069, -.058, -.052, -.012, .000, .030, .10], [1.737, 1.732, 1.722, 1.708, 1.698, 1.690, 1.640, 1.640, 1.672, 1.672, 1.605, 1.585, 1.580])
    return z - .005 * np.exp(-(x / .009) ** 2) * step(-y, .13, .145)


def shell(d):
    """How far out the hair stands in each direction: its half width, front and back by height, all read off the sheet."""
    lo, hi = np.zeros(d.shape[:-1]), np.full(d.shape[:-1], .3)
    for _ in range(18):
        r = (lo + hi) / 2; p = C + d * r[..., None]; wide, front, back = (np.interp(p[..., 2], HEIGHT, k) for k in (WIDE, FRONT, BACK)); y = p[..., 1] - C[1]
        k = np.where(y < 0, 2.2, 1.95); inside = (np.abs(p[..., 0]) / np.maximum(wide, 1e-6)) ** k + (np.abs(y) / np.maximum(np.where(y < 0, front, back), 1e-6)) ** k < 1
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
    pool = pool[(z > hairline(x, y)) & ~((x > .082) & (z < 1.70)) & ~((y > -.058) & (y < -.004) & (z < 1.685))]
    roots, kind = [], []
    def take(among, count, tier):  # evenly: of a few candidates always the one farthest from the others
        got = []
        for _ in range(count):
            q = among[rnd.integers(len(among), size=12)]
            got.append(q[0] if not got else q[np.argmax(np.min(np.linalg.norm(q[:, None] - np.array(got)[None], axis=2), 1))])
        roots.extend(got); kind.extend([tier] * len(got))
    x, y, z = np.abs(pool[:, 0]), pool[:, 1], pool[:, 2]
    take(pool[(y > -.112) | (x > .055)], 120, 0); take(pool[(y > -.10) & (z < 1.70)], 55, 0); take(pool[(y < -.11) & (x < .046) & (z > 1.752) & (z < 1.774)], 46, 0); take(pool[(y < -.10) & (x < .022) & (z > 1.762)], 12, 3)
    take(pool[(x < .030) & (y < .005) & (z > 1.755)], 120, 1); take(pool[z > 1.70], 95, 1); take(pool[(y > -.03) & (z < 1.75)], 60, 1); take(pool[(y > -.004) & (y < .035) & (z < 1.66) & (x > .04)], 36, 1)
    take(pool, 30, 2); take(pool[(z < 1.75) & (y > -.09)], many - 574, 2)
    p, kind = np.array(roots), np.array(kind); n = len(p); under, loose, fore = kind == 0, kind == 2, kind == 3; brow = under & (p[:, 1] < -.11) & (np.abs(p[:, 0]) < .046); burn = under & (p[:, 1] < -.05) & (p[:, 2] < 1.70)
    side = np.where(p[:, 0] + rnd.normal(0, 1, n) * (.002 + .014 * step(p[:, 1], -.09, -.02)) > 0, 1., -1.)[:, None] * [1, 0, 0] + [0, 1, 1]
    at, go = combed(); d = unit(p * side - C); far = np.arccos(np.clip(d[:, 2], -1, 1)) * step(p[:, 1], -.13, -.04) + .8 * np.abs(d[:, 0]) * step(-p[:, 1], .04, .13)
    turnabout = np.flatnonzero(fore); side[turnabout, 0] = np.where(np.arange(len(turnabout)) % 2, 1, -1)
    # combed: each step follows the nearest guide lines
    d[:, 0] = np.maximum(d[:, 0], .004); path = [d]; h = .055
    # and sways about them: a little in front, in big curls that cross each other over the back
    wild = step(p[:, 1], -.10, .0) * np.where(under, .3, 1); sway = np.where(under, 0, .28 + .75 * wild) * rnd.uniform(.7, 1.25, n); sway[loose] += .45; sway[fore] = rnd.uniform(.2, .5, fore.sum())
    begin = 1.4 * np.sin(p[:, 0] * 60 + p[:, 2] * 25) + 1.4 * np.sin(p[:, 2] * 55 + p[:, 1] * 40) + rnd.uniform(-.9, .9, n); pace = 2 * np.pi * h * .12 / np.where(loose, .075, .125 - .025 * wild)
    for j in range(M - 1):
        w = np.exp((d @ at.T - 1) / .004); w /= w.sum(1, keepdims=True) + 1e-30; g = unit(w @ go); g = np.where(brow[:, None], [.15, -.5, -1], g); g = unit(g - d * (g * d).sum(1, keepdims=True)); a = sway * np.sin(begin + pace * j)
        d = unit(d + (g * np.cos(a)[:, None] + np.cross(d, g) * np.sin(a)[:, None]) * h); d[:, 0] = np.maximum(d[:, 0], .002); path.append(d)
    path = np.array(path).transpose(1, 0, 2); out = shell(path)
    bone = np.array([[(tree.ray_cast(Vector(C + e * .3), Vector(-e), .3)[3] or .2) for e in row] for row in path]); bone = .3 - bone
    bone = np.minimum(bone, out - .004); k = np.pad(bone, ((0, 0), (3, 3)), mode='edge'); bone = np.mean([k[:, j:j + M] for j in range(7)], 0)
    # those from the parting lie on top, those that start lower down lie below them
    high = np.where(under, rnd.uniform(.12, .45, n), np.clip(1.02 - .42 * far + rnd.uniform(-.20, .02, n), .4, 1)); high[loose] = rnd.uniform(.88, 1.0, loose.sum())
    t = np.arange(M) / M; rise = step(t[None], (-.02 - .10 * step(p[:, 1], -.12, -.05))[:, None], np.where(under, .10, .14)[:, None])
    r = bone + .003 + (out - bone - .003) * high[:, None] * rise; q = C + path * r[..., None]
    for j, i in enumerate(turnabout):
        at_ = FALLS[j // 2 % 3] + rnd.normal(0, .0022, 3); fall = np.stack([np.interp(np.linspace(0, 5, M + 8), np.arange(6), at_[:, k]) for k in range(3)], 1)
        q[i] = np.mean([fall[k:k + M] for k in range(9)], 0)
    # how far down each may hang: an open curtain beside the brows, the sideburns, the tops of the ears, the collar
    x, y = np.abs(q[..., 0]), q[..., 1]
    floor = np.interp(y, [-.16, -.12, -.10, -.082, -.074, -.060, -.053, -.012, -.002, .012, .04], [1.690, 1.690, 1.686, 1.678, 1.636, 1.636, 1.660, 1.652, 1.585, 1.566, 1.572])
    floor += .055 * step(np.where(fore, .034, .043)[:, None] - x, 0, .010) * (y < -.12) + (np.abs(rnd.normal(0, 1, n)) * np.where(p[:, 1] > -.03, .015, np.where(burn, .018, .010)) + rnd.uniform(-.006, .002, n))[:, None]
    run = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(q, axis=1), axis=2), 1)], 1)
    most = np.where(under, np.where(p[:, 1] < -.10, .036, rnd.uniform(.05, .10, n)), np.where(p[:, 1] > -.05, rnd.uniform(.08, .16, n), rnd.uniform(.16, .28, n))); most[loose] = rnd.uniform(.06, .13, loose.sum()); low_ = hairline(p[:, 0], p[:, 1] * 0 - .15) - .004 * rnd.random(n); floor = np.where(brow[:, None], low_[:, None], floor)  # the hairline: short ends over the brow, level
    low = q[..., 2] < floor; end = np.where(low.any(1), run[np.arange(n), np.argmax(low, 1)], run[:, -1]); end = np.maximum(np.minimum(end, most), np.where(brow, .014, .032))
    end[fore] = run[fore, -1]
    P, U, T, w = [], [], np.linspace(0, 1, N), width / .0165; tw, th = TILE; cols = SIDE // tw
    keep = np.sort(np.random.default_rng(1).permutation(n)[:int(n * min(1, (.0078 / spacing) ** 2))])
    for i in range(n):
        s = T * end[i]; line = np.stack([np.interp(s, run[i], q[i, :, j]) for j in range(3)], 1)
        dirs = unit(line - C); along = unit(np.gradient(line, axis=0)); across = unit(np.cross(along, dirs))
        # ends that curl away over the ears and at the nape
        free = float(step(line[-1, 1], -.10, -.05)); hook = rnd.choice([-1, 1]) * rnd.uniform(.004, .016) * (.35 + .65 * free)
        calm = .15 + .85 * float(step(1.80 - line[-1, 2], 0, .04))  # nothing stands up off the crown
        if not under[i] and not fore[i]:
            line = line + dirs * (.0035 * np.sin(2 * np.pi * s / .07 + begin[i]) * step(T, .1, .5) + (rnd.uniform(.003, .014) * calm if rnd.random() < .25 + .4 * free else rnd.uniform(-.006, .001)) * T ** 4)[:, None]
            line = line + across * (hook * calm * T ** 3)[:, None] + [0, 0, 1] * (abs(hook) * .5 * T ** 5)[:, None]
        off = line - C; deep = np.linalg.norm(off, axis=1); line = C + off * (np.maximum(deep, np.interp(s, run[i], bone[i]) + (.005 if not under[i] else .0025)) / deep)[:, None]  # never into his skin
        along = unit(np.gradient(line, axis=0)); roll = rnd.uniform(-.25, .25) * (1 + loose[i]) * (.3 if line[-1, 1] < -.10 else 1); across = unit(np.cross(along, dirs)); up = np.cross(across, along)
        across = across * np.cos(roll) + up * np.sin(roll); up = np.cross(across, along)
        half = width * (rnd.uniform(.55, .85) if fore[i] else rnd.uniform(.38, .6) if loose[i] else (.42 if burn[i] else .8 if p[i, 2] < 1.64 else .55 if brow[i] else .8 if p[i, 1] < -.10 else 1.35) if under[i] else rnd.uniform(.7, 1.15)) * (.55 + .45 * step(T, 0, .3)) * (1 - .70 * T ** 2)
        ring = np.stack([line - across * half[:, None] - up * half[:, None] * .22, line, line + across * half[:, None] - up * half[:, None] * .22], 1)[:, ::int(side[i, 0])] * side[i]  # mirrored, but the same side out
        P.append(ring); left, foot = (i % cols) * tw + 1, (i // cols) * th + 1
        U.append(np.stack(np.broadcast_arrays((left + np.arange(3)[None] * (tw - 2) / 2) / SIDE, (foot + (1 - T[:, None]) * (th - 2)) / SIDE), 2))
    P, U = np.array(P), np.array(U); m = P.reshape(len(P), -1, 3); over = (np.abs(m[..., 0]) > .081) & (m[..., 1] > -.066) & (m[..., 1] < -.004) & (m[..., 2] < 1.650)
    keep = keep[~over.any(1)[keep]]; P, U = P[keep], U[keep]; n = len(P)  # none across his ears
    F = [[b + 3 * j + k + e for e in (0, 1, 4, 3)] for b in range(0, n * 33, 33) for j in range(N - 1) for k in (0, 1)]
    return P.reshape(-1, 3), F, [tuple(u) for u in U.reshape(-1, 2)]


# the ten heads, but for two: how far each is turned and tipped, the pixel of (x, y) 0 at the height of his eyes, metres per pixel, its frame, seen from one side only
VIEWS = {'front': (0, 0, 192.5, 206, .000707, .000707, (0, 0, 368, 470), False), 'right': (-34, 0, 482, 203, .000707, .000707, (370, 0, 704, 470), False),
         'left': (34, 0, 237, 683, .000707, .000707, (0, 478, 345, 850), False), 'sideR': (-90, 0, 770, 197.5, .00076, .00076, (706, 0, 990, 475), False),
         'sideL': (90, 0, 601.4, 680.5, .00074, .00074, (348, 478, 686, 850), False), 'rear': (-140, 0, 1119, 210, .00088, .00075, (994, 0, 1287, 475), True),
         'back': (180, 0, 1410.5, 212, .0010, .00077, (1290, 0, 1536, 475), False), 'above': (0, 52, 1410, 610, .0009, .00072, (1268, 478, 1536, 850), False)}


def axes(turn, tip):
    a, e = np.radians((turn, tip)); return np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a) * np.sin(e), np.cos(a) * np.sin(e), np.cos(e)], [np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)]])


def seen(p, n, sheet):
    """How light the turnaround's hair is at points p that face n: every point takes it from the heads that look at it most squarely."""
    total, sure = 0, 1e-6; p = p - [0, 0, 1.670]
    for turn, tip, u0, v0, su, sv, (x0, y0, x1, y1), half in VIEWS.values():
        flip = np.where(half & (p[..., :1] > 0), -1, 1) * [1, 0, 0] + [0, 1, 1]; q, m = p * flip, n * flip; right, up, near = axes(turn, tip)
        u, v = np.clip(u0 + q @ right / su, x0, x1 - 1.01), np.clip(v0 - q @ up / sv, y0, y1 - 1.01); i, j = u.astype(int), v.astype(int); a, b = (u - i)[..., None], (v - j)[..., None]
        c = (sheet[j, i] * (1 - a) + sheet[j, i + 1] * a) * (1 - b) + (sheet[j + 1, i] * (1 - a) + sheet[j + 1, i + 1] * a) * b
        w = np.maximum(m @ near, 0) ** 11 * (.02 + c[..., 1]) + 1e-6; total = total + w * c[..., 0]; sure = sure + w
    return total / sure, np.minimum(1, sure / .06)


GAIN = 1.2  # the game's light on it is weaker than the picture's


def paint(co, faces, sheet):
    """The picture of all locks, each in a tile of its own with its root at the top: the sheet's hair where the lock lies, and holes between its strands."""
    P, _, U = grow(co, faces, .0078, .0165); P = P.reshape(-1, N, 3, 3); spot = np.array(U).reshape(-1, 33, 2)[:, -3]; rnd = np.random.default_rng(7); tw, th = TILE; cols = SIDE // tw; out = np.zeros((SIDE, SIDE, 4)); out[..., :3] = .05
    t = np.linspace(0, 1, th); x = np.linspace(-1, 1, tw); j = np.minimum((t * (N - 1)).astype(int), N - 2); f = (t * (N - 1) - j)[:, None, None]
    cuts = []
    for _ in range(16):  # hairs that hold together and part towards the end, each to a point of its own
        a, g = np.zeros((th, tw)), np.zeros((th, tw))
        for k in rnd.permutation(13):
            home = (k + .5) / 13 * 2 - 1; tip = 1 - .42 * abs(home) ** 1.5 * rnd.uniform(.5, 1.2) - rnd.uniform(0, .16)
            mid = home * (.84 - .12 * t) + .05 * np.sin(t * rnd.uniform(4, 8) + rnd.uniform(0, 6)) * step(t, 0, .4); half = .135 * np.clip((tip - t) / .42, 0, 1) ** .6 * rnd.uniform(.75, 1.15)
            near = 1 - ((x[None] - mid[:, None]) / np.maximum(half, 1e-4)[:, None]) ** 2; g = np.where(near > 0, rnd.uniform(.92, 1.08) * (.88 + .128 * np.sqrt(np.maximum(near, 0))), g); a = np.maximum(a, np.clip(near * 1.6, 0, 1))
        a[:, [0, -1]] = 0; hairs = np.interp(np.arange(tw), np.arange(0, tw + 2, 2), rnd.random(tw // 2 + 1) ** 3); cuts.append((a, np.where(a > 0, g, .8), (.04 + .16 * hairs) * (.35 + .65 * np.exp(-((t - .4) / .22) ** 2))[:, None]))
    for l, (u_, v_) in zip(P, spot):
        i = int(v_ * SIDE) // th * cols + int(u_ * SIDE) // tw
        line = l[j] * (1 - f) + l[j + 1] * f; w = x[None, :, None]; at = np.where(w < 0, line[:, 1:2] * (1 + w) - line[:, :1] * w, line[:, 1:2] * (1 - w) + line[:, 2:] * w)
        n = unit((at - C) * [1, .85, .9]); a, g, plain = cuts[rnd.integers(16)]
        light, sure = seen(at, n, sheet); light = (light / 2 * sure + plain * (1 - sure)) * GAIN * g * (.75 + .25 * step(t, 0, .12))[:, None]
        y0, x0 = (i // cols) * th, (i % cols) * tw; out[y0:y0 + th, x0:x0 + tw] = np.concatenate([light[..., None] * [1.02, .985, 1.], a[..., None]], 2)[::-1]
    return out
