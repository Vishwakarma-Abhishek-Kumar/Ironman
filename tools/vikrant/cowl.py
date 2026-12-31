"""The stealth hood, after the hero's stealth picture: heavy dark cloth standing wide round the closed helmet, its hem a teardrop,
black inside, running down into a V above the core, and a short mantle over the shoulders. Unlike the other files this one works on the finished man: metres, soles at 0,
points are (x to his left, a ahead, z up). Outlines are read off the picture at 2260 pixels to the metre, eyes at 1.787.
One closed grid: columns run round the opening from its lowest point (0) over his left and the crown (.5), rows from the hem backwards."""
import numpy as np

step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
C = np.array([0, 0, 1.77])  # the cloth above the neck is seen from here in every direction just once
TOP = 1.984
SIZE, HOODED, YOKED = 1024, (0, 800), (800, 976)  # rows of the picture; what is left above is the black inside
BAND = .0195  # the turned hem

# half of the hem's edge: x, ahead, up, from the lowest point to the crown
BRIM = np.array([(0, .140, 1.558), (.030, .135, 1.567), (.065, .121, 1.582), (.100, .096, 1.601), (.135, .066, 1.621), (.163, .046, 1.645), (.178, .033, 1.670), (.181, .028, 1.690), (.171, .030, 1.725), (.153, .038, 1.774),
                 (.137, .055, 1.818), (.121, .075, 1.850), (.093, .124, 1.885), (.054, .172, 1.906), (.024, .189, 1.919), (0, .194, 1.925)])
# where the hood ends in a tuck at the neck, and where the mantle ends on breast, shoulders and back (its height is that of the armour)
NECK = np.array([(0, .145, 1.552), (.034, .141, 1.559), (.077, .126, 1.571), (.119, .098, 1.589), (.153, .060, 1.609), (.176, .015, 1.632), (.182, -.030, 1.643), (.172, -.070, 1.648), (.135, -.102, 1.648), (.070, -.115, 1.646), (0, -.118, 1.645)])
EDGE = np.array([(0, .1500, 0), (.030, .149, 0), (.074, .141, 0), (.122, .124, 0), (.163, .095, 0), (.188, .057, 0), (.197, .015, 0), (.197, -.030, 0), (.190, -.071, 0), (.164, -.111, 0), (.115, -.136, 0), (.060, -.146, 0), (0, -.148, 0)])  # at the sides just inside the domes' gold rims
# level cuts through the cloth: height, half as wide, where widest, how far ahead it would go without an opening, back
CUTS = np.array([(1.50, .172, -.05, .150, -.100), (1.60, .190, -.06, .150, -.112), (1.645, .203, -.07, .143, -.120), (1.68, .209, -.07, .140, -.127), (1.721, .197, -.07, .139, -.131), (1.774, .177, -.07, .139, -.134), (1.822, .164, -.07, .157, -.133),
                 (1.867, .154, -.07, .188, -.126), (1.911, .132, -.07, .200, -.112), (1.941, .099, -.06, .155, -.093), (1.962, .070, -.04, .100, -.070), (TOP, 0, -.02, -.02, -.02)])
fine = np.linspace(0, (TOP - 1.50) ** .5, 300)
def soft(a, n):
    for _ in range(n): a[1:-1] = (a[:-2] + 2 * a[1:-1] + a[2:]) / 4
    return a
WIDE, MID, AHEAD, BACK = [soft(np.interp(fine, (TOP - CUTS[::-1, 0]) ** .5, CUTS[::-1, i]), 160) for i in (1, 2, 3, 4)]


def reach(d):
    """How far the cloth is from C along the directions d, before its folds."""
    lo, hi = np.zeros(d.shape[:-1]), np.full(d.shape[:-1], .45)
    for _ in range(30):
        r = (lo + hi) / 2; p = C + d * r[..., None]; k = np.sqrt(np.clip(TOP - p[..., 2], 0, .47)); w, m, f, b = [np.interp(k, fine, q) for q in (WIDE, MID, AHEAD, BACK)]
        y = p[..., 1] - m; t = np.where(y > 0, f - m, m - b); inside = (abs(p[..., 0]) / np.maximum(w, 1e-6)) ** 2.2 + (abs(y) / np.maximum(t, 1e-6)) ** np.where(y > 0, 3.3, 2.2) < 1  # boxy ahead: room beside the brow; inside &= p[..., 2] < TOP
        lo, hi = np.where(inside, r, lo), np.where(inside, hi, r)
    return lo


def loop(half, n, early=0):
    """n + 1 points along half of a closed line, rounded: even, or closer together towards the end."""
    p = np.concatenate([half, half[-2:0:-1] * [-1, 1, 1]]); p = np.concatenate([p, p[:1]])
    def even(p, n): l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; return np.stack([np.interp(np.linspace(0, l[-1], n + 1), l, p[:, i]) for i in (0, 1, 2)], 1)
    p = even(p, 240)[:-1]
    for _ in range(7): p = (np.roll(p, 1, 0) + 2 * p + np.roll(p, -1, 0)) / 4
    p = even(np.concatenate([p, p[:1]]), 2400)[:1201]; s = np.linspace(0, 1, n + 1); s = (s + early * s * (1 - s)) * 1200; i = np.minimum(s.astype(int), 1199); return p[i] + (p[i + 1] - p[i]) * (s - i)[:, None]


SOON = .55  # below, columns go straight from the hem to the neck; the rest of the neck is for those that come over the crown
def cloth(n=60, m=90):
    """Half of the hood, unfolded, as a fine grid of points [column, row] from hem to neck."""
    B, N = loop(BRIM, n), loop(NECK, n, SOON)
    def flat(p): d = unit(p - C); r = np.arccos(np.clip(d[..., 0], -1, 1)); a = np.arctan2(d[..., 2], d[..., 1]); return np.stack([r * np.cos(a), r * np.sin(a)], -1)  # a map about his left ear
    b, e = flat(B), flat(N); s, t = np.linspace(0, 1, n + 1)[:, None, None], np.linspace(0, 1, m + 1)[None, :, None]
    def arc(p, q, more=0): a0, a1 = np.arctan2(p[1], p[0]), np.arctan2(q[1], q[0]) + more; a = a0 + (a1 - a0) * t[0, :, 0]; return np.stack([np.cos(a), np.sin(a)], 1) * np.pi / 2
    low, top = arc(b[0], e[0]), arc(b[-1], e[-1], 2 * np.pi)
    def bow(e_): return e_ - (1 - t[0]) * e_[0] - t[0] * e_[-1]
    g = (1 - t) * b[:, None] + t * e[:, None] + (1 - s) ** 5 * bow(low)[None] + s ** 5 * bow(top)[None]
    for _ in range(1500):  # evened out in such a way that it never folds over itself
        a, b = (g[2:, 1:-1] - g[:-2, 1:-1]) / 2, (g[1:-1, 2:] - g[1:-1, :-2]) / 2; aa, bb, ab = [np.sum(x * y, 2, keepdims=True) for x, y in ((a, a), (b, b), (a, b))]
        g[1:-1, 1:-1] = (bb * (g[2:, 1:-1] + g[:-2, 1:-1]) + aa * (g[1:-1, 2:] + g[1:-1, :-2]) - ab / 2 * (g[2:, 2:] + g[:-2, :-2] - g[2:, :-2] - g[:-2, 2:])) / np.maximum(2 * (aa + bb), 1e-12)
    r = np.linalg.norm(g, axis=2); d = np.stack([np.cos(r), np.sin(r) * g[..., 0] / np.maximum(r, 1e-9), np.sin(r) * g[..., 1] / np.maximum(r, 1e-9)], 2); d[[0, -1], :, 0] = 0; d = unit(d); far = reach(d)
    at_b, at_n = np.linalg.norm(B - C, axis=1) / far[:, 0], np.linalg.norm(N - C, axis=1) / far[:, -1]; k = t[0, :, 0]  # both ends go exactly where they are drawn
    free, low = 1 + (at_b[:, None] - 1) * (1 - step(k, 0, .35)) + (at_n[:, None] - 1) * step(k, .7, 1), at_b[:, None] * (1 - k) + at_n[:, None] * k; near = step(s[:, 0], .30, .46)  # in the V, straight from the one to the other
    return C + d * (far * (low * (1 - near) + free * near))[..., None]


HALF = cloth(); LONG = np.concatenate([np.zeros((HALF.shape[0], 1)), np.cumsum(np.linalg.norm(np.diff(HALF, axis=1), axis=2), 1)], 1)
length = lambda s: np.interp(1 - abs(1 - 2 * (np.asarray(s) % 1)), np.linspace(0, 1, len(LONG)), LONG[:, -1])  # metres from hem to neck at a column

# folds: on which side (0 both), then (how far up the opening 0..1, metres behind the hem) all along, half as wide, how high
FOLDS = [(0, [(.50, .021), (.62, .026), (.76, .038), (.88, .056)], .0085, -.0042), (0, [(.44, .026), (.60, .040), (.72, .058), (.84, .082), (.93, .110)], .0110, .0085), (0, [(.48, .055), (.62, .075), (.76, .102), (.90, .140)], .016, -.0045),
         (0, [(.30, .050), (.50, .085), (.64, .108), (.78, .142), (.94, .190)], .017, .0090), (0, [(.50, .130), (.66, .170), (.84, .250)], .022, -.0060), (0, [(.56, .180), (.74, .250), (.90, .340)], .024, .0055), (-1, [(.66, .260), (.86, .400)], .022, -.0045), (-1, [(.76, .128), (.86, .150), (.95, .165)], .022, .0080), (1, [(.24, .045), (.45, .070), (.62, .092)], .032, -.0055), (1, [(.70, .235), (.90, .330)], .020, -.0040)]


def folds(s, q):
    """How far the cloth stands out, at columns s and q metres behind the hem."""
    k = 1 - abs(1 - 2 * s); out = np.zeros(np.broadcast(s, q).shape)
    for side, line, wide, high in FOLDS:
        x, y = np.array(line).T; mid = np.interp(k, x, y); ends = step(k, x[0] - .06, x[0] + .10) * (1 - step(k, x[-1] - .10, x[-1] + .06)); on = 1 if not side else step(side * (.5 - s), -.01, .01)
        out = out + high * on * ends * np.exp(-((q - mid) / wide) ** 2)
    out = out - .0022 * np.exp(-((s - .5) * 1.25 / .010) ** 2) * step(q, .02, .05)  # the seam over the crown lies in a shallow
    return out * step(q, .012, .030) * step(length(s) - q, .005, .04)



def fan(s, t):
    """The mantle's soft folds, spreading from the tuck (t 0) to its edge (1): metres outwards."""
    k = 1 - abs(1 - 2 * s); side = np.where(s > .5, .020, -.020); out = 0
    for mid, wide, high in ((.13, .026, .7), (.235, .024, 1), (.33, .030, .8), (.45, .036, 1.1), (.57, .034, .9), (.69, .060, .5), (.86, .048, 1.1)): d = (k - mid - side * (1 + 2 * t)) / (wide * (.6 + .5 * t)); out = out + high * (1 + .4 * np.sin(s * 41 + mid * 9)) * (np.exp(-d * d) - .55 * np.exp(-(abs(d) - 1.7) ** 2))
    return .0100 * out * step(t, .04, .45) * (1 - .85 * step(t, .55, 1)) * step(k, .05, .14)


hem = lambda q: .0042 * (1 - step(q, BAND - .002, BAND + .0025))  # two layers there, one behind it


def outer(s, q, want=False):
    """Points of the outer face at columns s and q metres behind the hem's edge; and which way it looks."""
    def base(s, q):
        k = 1 - abs(1 - 2 * (s % 1)); x = k * (len(HALF) - 1); i = np.minimum(x.astype(int), len(HALF) - 2); x = (x - i)[..., None]; rows = np.arange(HALF.shape[1])
        def one(i): f = np.stack([np.interp(b, LONG[a], rows) for a, b in zip(i.ravel(), q.ravel())]).reshape(q.shape); j = np.clip(f.astype(int), 0, len(rows) - 2); f = (f - j)[..., None]; return HALF[i, j] * (1 - f) + HALF[i, j + 1] * f
        return (one(i) * (1 - x) + one(i + 1) * x) * np.stack([np.where(s % 1 > .5, -1, 1), np.ones_like(s), np.ones_like(s)], -1)
    s, q = np.broadcast_arrays(np.asarray(s, float), q); full = length(s); e = .012; a, b = np.clip(q - e, 0, full), np.clip(q + e, 0, full)
    along, back = base(s + .008, q * length(s + .008) / full) - base(s - .008, q * length(s - .008) / full), unit(base(s, b) - base(s, a)); n = unit(np.cross(along, back)); p = base(s, q)
    n = n * np.sign(np.sum(n * (p - C), -1, keepdims=True)); return p + n * (folds(s, q) + hem(q))[..., None], n, back


# ---- the picture ---------------------------------------------------------------------------------
MAIN, LIT, DEEP = [np.array(c) / 255 for c in ((51, 43, 38), (115, 98, 87), (12, 10, 9))]


def sheet():
    """Colour and height of the cloth: seams, stitches, rubbed edges and the shade of the folds."""
    px = np.arange(SIZE) + .5; c = np.zeros((SIZE, SIZE, 3)) + 0; high = np.zeros((SIZE, SIZE)); rng = np.random.default_rng(7)
    def cloudy(n):  # worn patches
        a = rng.standard_normal((n, n)); g = np.linspace(0, n - 1.001, SIZE); i = g.astype(int); f = step(g - i, 0, 1); row = lambda j: a[j][:, i] * (1 - f) + a[j][:, i + 1] * f; return row(i) * (1 - f[:, None]) + row(i + 1) * f[:, None]
    worn = cloudy(9) * .5 + cloudy(23) * .35 + cloudy(60) * .2
    s, t = np.meshgrid(px / SIZE, (np.arange(*HOODED) + .5) / HOODED[1]); q = t * length(s); d = folds(s, q); round_ = 1.25 * (s % 1)  # metres along the hem
    shade = np.clip(d / .0075, -1, 1) * .62 + .22 * worn[slice(*HOODED)]
    line = lambda x, wide: np.exp(-(x / wide) ** 2); stitch = lambda x, along: line(x, .0009) * step(np.sin(along * 2 * np.pi / .0065), -.2, .3)
    shade = shade + .75 * line(q - .001, .0032) + .40 * line(q - BAND + .0032, .0024) - 2.2 * line(q - BAND - .0012, .0026) * step(length(s), .035, .06) - .45 * line(q - BAND - .006, .006)
    seam = (.5 - s) * 1.25; past = q > BAND; shade = shade - .85 * line(seam, .0013) * past + .35 * (line(seam - .0035, .0016) + line(seam + .0035, .0016)) * past
    thread = stitch(q - BAND + .0045, round_) + stitch(abs(seam) - .0065, q) * (q > BAND + .004); shade = shade + .18 * thread
    shade = shade - .8 * step(q / length(s), .90, 1)  # shadow of the tuck
    tint = lambda k: np.where(k[..., None] > 0, MAIN + (LIT - MAIN) * np.clip(k, 0, 1.2)[..., None], MAIN + (DEEP - MAIN) * np.clip(-k, 0, 1)[..., None])
    c[slice(*HOODED)] = tint(shade); high[slice(*HOODED)] = .5 * thread - .8 * line(q - BAND - .0008, .0016) - .6 * line(seam, .0016) * past
    t = np.meshgrid(px, (np.arange(*YOKED) + .5 - YOKED[0]) / (YOKED[1] - YOKED[0]))[1]; w = .2 * worn[slice(*YOKED)]
    c[slice(*HOODED)] *= 1 + cloudy(14)[slice(*HOODED), :, None] * [.045, .0, -.04]  # browner here, greyer there
    f = fan(np.meshgrid(px / SIZE, px)[0][:YOKED[1] - YOKED[0]], t) / .0100
    c[slice(*YOKED)] = tint(w + .75 * np.clip(f, -1, 1) - .9 * line(t, .09) + .35 * line(t - 1, .03) - .6 * line(t - .90, .010)); high[slice(*YOKED)] = -.6 * line(t - .90, .010)
    notch = (seam > .0025) * (seam < .0105) * (abs(q - .0085) < .0055 * (1 - (seam - .0025) / .008)); c[slice(*HOODED)] = np.where(notch[..., None], DEEP * .3, c[slice(*HOODED)]); c[960:1020, 950:1020] = LIT  # beside it a notch; the tab's own patch
    return np.clip(c, 0, 1), high


# ---- shape ---------------------------------------------------------------------------------------
def ground(tree):
    """The height of what lies under the yoke, a finger's width of room round it, as a function of x and a."""
    from mathutils import Vector
    g = np.arange(-.30, .3001, .0075); z = np.full((len(g), len(g)), 1.35)
    for i, x in enumerate(g):
        for j, a in enumerate(g):
            hit = tree.ray_cast(Vector((x, -a, 1.72)), Vector((0, 0, -1)), .5)
            if hit[0]: z[i, j] = hit[0][2]
    def most(z): p = np.pad(z, 1, mode='edge'); return np.max([p[1 + i:len(z) + 1 + i, 1 + j:len(z) + 1 + j] for i in (-1, 0, 1) for j in (-1, 0, 1)], 0)
    i = np.flatnonzero(abs(g) < .180); z[:i[0]], z[i[-1] + 1:] = [z[k] - .3 * (abs(g[w]) - .180)[:, None] for k, w in ((i[0], slice(0, i[0])), (i[-1], slice(i[-1] + 1, None)))]  # his shoulder as it goes on under the domes, not the domes
    z = most(z); real = z - .004; near = lambda z: (lambda p: (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4)(np.pad(z, 1, mode='edge'))
    for _ in range(14): z = np.maximum(z, near(z))  # cloth hangs over hollows
    for _ in range(6): z = near(z)
    z = np.maximum(z, real)
    def at(x, a): x, a = [np.clip((np.asarray(v) + .30) / .0075, 0, len(g) - 1.001) for v in (x, a)]; i, j = x.astype(int), a.astype(int); x, a = x - i, a - j; return (z[i, j] * (1 - x) + z[i + 1, j] * x) * (1 - a) + (z[i, j + 1] * (1 - x) + z[i + 1, j + 1] * x) * a
    return at


def pieces(tree, cols=84, rows=30, light=False):
    """`tree`: the armour he wears, finished, as a BVH tree. Points, faces, uvs, and the pull of head, chest and upper arms on every point."""
    floor = ground(tree); s = np.linspace(0, 1, cols + 1); P, F, U = [], [], []
    def add(grid, u, v, flip=False):
        """grid [row, column]; neighbours are joined, the last column has the first one's place but its own spot on the picture."""
        n, m = grid.shape[:2]; k = sum(len(p) for p in P); P.append(grid.reshape(-1, 3)); U.append(np.stack([np.broadcast_to(u, (n, m)), np.broadcast_to(v, (n, m))], 2).reshape(-1, 2))
        for i in range(n - 1):
            for j in range(m - 1): f = [k + i * m + j, k + i * m + j + 1, k + (i + 1) * m + j + 1, k + (i + 1) * m + j]; F.append(f[::-1] if flip else f)
    L = length(s); first = np.array([0, .006, BAND - .002, BAND + .003, .028]) if not light else np.array([0, BAND, .028]); fits = np.minimum(1, L / .060)
    q = np.concatenate([first[:, None] * fits, .028 * fits + (L - .028 * fits) * np.linspace(0, 1, rows)[1:, None]]); outside, n, back = outer(s[None], q); outside[..., 2] = np.maximum(outside[..., 2], floor(outside[..., 0], outside[..., 1]) + .011); rowv = lambda q: (q / L * (HOODED[1] - 1) + .5) / SIZE
    def lap(g):
        """At the point of the V his left side lies over the right."""
        k = np.clip(1 - np.minimum(s, 1 - s) * 2 / .10, 0, 1) ** 2; own = s < .5; g[..., 0] += k * np.where(own, -.015, .008); g[..., 1] += k * np.where(own, .008, -.004); g[..., 2] -= k * np.where(own, .006, .008)
    # the hem's edge is round: from the inner face about the front to the outer one
    thick = .0085; lip = outside[0] - n[0] * thick / 2; turn = np.linspace(np.pi, 0, 3 if light else 5)[:-1]
    edge = np.stack([lip + (n[0] * np.cos(a) - back[0] * np.sin(a)) * thick / 2 for a in turn]); mouth = np.concatenate([edge, outside]); lap(mouth); add(mouth, s, np.concatenate([np.full((len(edge), len(s)), 1.5 / SIZE), rowv(q)]))
    # a little tab over the hem beside the seam
    x, y = np.meshgrid(np.array([-.0015, -.0010, .0050, .0055]) / 1.25 + .5, [-.0005, .0005, .0150, .0160]); p, n0, b0 = outer(x, np.maximum(y, 0)); on = np.zeros(x.shape); on[1:3, 1:3] = 1
    add(p + n0 * (on * .0030 - .0005)[..., None] - b0 * (y < 0)[..., None] * .002, np.linspace(.95, .98, 4), np.linspace(.96, .99, 4)[:, None])
    # the mantle: from the tuck it slopes down onto him, in folds that spread towards its edge
    N, E = outside[-1], loop(EDGE, 60, SOON); E = np.stack([np.interp(1 - abs(1 - 2 * s), np.linspace(0, 1, 61), E[:, i]) for i in (0, 1, 2)], 1) * np.stack([np.where(s > .5, -1, 1), 1 + 0 * s, 1 + 0 * s], 1)
    w = np.array([0, .08, .18, .30, .40, .48, .66, .84, 1]) if not light else np.array([0, .12, .26, .40, .52, .76, 1]); g = N + (E - N) * w[:, None, None]; tall = np.maximum(N[:, 2] - floor(N[:, 0], N[:, 1]), .012)
    g[..., 2] = floor(g[..., 0], g[..., 1]) + .006 + (tall - .006) * np.interp(w, [0, .08, .18, .30, .40, .48, .66, .84, 1], [1, .90, .75, .56, .42, .33, .16, .05, 0])[:, None]
    for _ in range(6): g[1:, :-1, 2] = (np.roll(g[1:, :-1, 2], 1, 1) + 2 * g[1:, :-1, 2] + np.roll(g[1:, :-1, 2], -1, 1)) / 4  # no ripples from the plates below
    g[1:, -1] = g[1:, 0]; away = unit((E - N) * [1, 1, 0]); out = fan(s[None], w[:, None]); g[..., 2] += out; g[1:] += away * out[1:, :, None] * .7; g[..., 2] = np.maximum(g[..., 2], floor(g[..., 0], g[..., 1]) + .006)
    lap(g)
    under = g[-1] - [0, 0, .005] - away * .004; v = (YOKED[0] + 1 + w * (YOKED[1] - YOKED[0] - 3)) / SIZE
    add(np.concatenate([g, under[None]]), s, np.r_[v, v[-1]][:, None])
    # the inside, and from the neck inwards a floor, so that nothing of the armour is seen below his chin; in the V it starts at the hem itself
    k = s[::2]; l = length(k); l = l * step(l, .06, .20) + .001; inner, n_, _ = outer(k[None], np.concatenate([[.004 * np.minimum(1, l / .06)], l * np.linspace(.08, .97, 8 if light else 10)[:, None]])); inner = inner - n_ * (thick + .003)
    inner[..., 2] = np.maximum(inner[..., 2], floor(inner[..., 0], inner[..., 1]) + .003); inner[0] = edge[0][::2]; ring = np.stack([.088 * np.sin(2 * np.pi * k), .100 * np.cos(2 * np.pi * k), 0 * k], 1); ring[:, 2] = np.maximum(floor(ring[:, 0], ring[:, 1]) + .006, 1.606)
    low = inner[-1] + (ring - inner[-1]) * np.array([.3, .65, 1])[:, None, None]; low[..., 2] = np.minimum(np.maximum(low[..., 2], floor(low[..., 0], low[..., 1]) + .004), 1.654)  # not up against his jaw
    dark = np.concatenate([inner, low[:]]); dark[..., 1] -= .012 * np.clip(1 - np.minimum(k, 1 - k) * 2 / .16, 0, 1); add(dark, .3, .98, True)  # well behind the lap
    P, U = np.concatenate(P), np.concatenate(U); x, z = abs(P[:, 0]), P[:, 2]; out = step(x, .17, .27) * (1 - step(z, 1.62, 1.66)) * .45; on = .4 * step(z, 1.63, 1.75) * (1 - out)  # the helmet turns inside it
    pull = {'head': on, 'upperArmL': out * (P[:, 0] > 0), 'upperArmR': out * (P[:, 0] < 0), 'chest': 1 - on - out}
    print('COWL', sum(len(f) - 2 for f in F), 'triangles'); return [(float(x), -float(a), float(z)) for x, a, z in P], F, U.tolist(), pull
