"""The face of the character sheet (face.png: its front, 3/4 and side view and an ear, warped onto him), worked out on the sculpted head.
Lengths are metres on the head as it was sculpted: x to his left, -y ahead, z up; the mouth is at z 1.6035, the eyes at 1.670."""
import numpy as np
from hair import hairline

step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
bell = lambda v, mid, half: np.exp(-((v - mid) / half) ** 2)
MOOD = {}
# face.png: metres per pixel, the pixel between his eyes, and where that lies on the head
PX, MIDDLE, EYES = .0015, (94., 100.), 1.670
BIG = 2.08  # how many times larger the big front view is
# what the sculpted head has at (x, z) and where the picture has it, in pixels from between the eyes; his right side mirrors it
MARKS = [((.035, 1.6695), (50, 0)), ((.019, 1.6655), (22, 6)), ((.050, 1.6715), (67, 2)), ((.035, 1.676), (50, -6.6)), ((.035, 1.6635), (50, 8.6)),
         ((.0155, 1.6315), (27.7, 56)), ((0, 1.6245), (0, 63)), ((0, 1.637), (0, 43)), ((.027, 1.6015), (39.5, 98.5)), ((0, 1.6085), (0, 84.5)), ((.014, 1.6085), (19, 83.5)),
         ((0, 1.601), (0, 95.5)), ((0, 1.5855), (0, 110)), ((.012, 1.587), (20, 108.5)), ((0, 1.5475), (0, 181)), ((.025, 1.5525), (68, 161)), ((.048, 1.5675), (95, 142)),
         ((.062, 1.5825), (106, 121)), ((.069, 1.605), (109, 94.5)), ((.074, 1.6345), (111, 50)), ((.079, 1.6725), (106, -4)), ((.079, 1.700), (104, -46)), ((.073, 1.745), (100, -100)),
         ((0, 1.7325), (0, -91)), ((.035, 1.7325), (50, -91)), ((0, 1.700), (0, -42)), ((0, 1.789), (0, -164)), ((.05, 1.774), (69, -146))]


# the tiles of face.png, already laid out as the finished head is seen from TURN degrees to his right: first pixel in the file, the pixel of the picture it stands for, and what x = 0 is there
TILES = dict(front=(0, 440, 39, 94, 0), quarter=(440, 592, 14, 80, 33), side=(1032, 504, 44, 60, 90), ear=(1536, 184, 44, 60, 90)); TOP, FINE = 55, 4


def spline(a, b, soft):
    """A thin-plate spline that carries points a onto b."""
    b = b - a; n = len(a); bend = lambda d: np.where(d > 0, d * d * np.log(d + 1e-12), 0)
    K = bend(np.linalg.norm(a[:, None] - a[None], axis=2)) + np.eye(n) * soft; L = np.hstack([np.ones((n, 1)), a])
    w = np.linalg.solve(np.vstack([np.hstack([K, L]), np.hstack([L.T, np.zeros((3, 3))])]), np.vstack([b, np.zeros((3, 2))]))
    return lambda p: bend(np.linalg.norm(p[:, None] - a[None], axis=2)) @ w[:n] + np.hstack([np.ones((len(p), 1)), p]) @ w[n:]


def fit():
    """From the sculpted head onto the front view."""
    a, b = [], []
    for (x, z), (px, py) in MARKS:
        for s in ((1,) if x == 0 else (1, -1)): a.append((s * x, z - EYES)); b.append((s * px / BIG * PX, -py / BIG * PX))
    return spline(np.array(a), np.array(b), 2e-6)


def match(co):
    """Moves the head so that, seen from the front, everything lies where the picture has it."""
    global SPLINE
    if SPLINE is None: SPLINE = fit()
    c = co.copy(); i = np.flatnonzero(np.isfinite(co[:, 0]) & (co[:, 2] > 1.50) & (np.abs(co[:, 0]) < .13)); x, y, z = c[i].T
    p = np.stack([np.clip(x, -.082, .082), np.clip(z, 1.535, 1.80) - EYES], 1); d = np.concatenate([SPLINE(q) for q in np.array_split(p, len(p) // 40000 + 1)])
    on = step(z, 1.515, 1.55) * (1 - .6 * step(y, .0, .06))
    x, z = x + d[:, 0] * on, z + d[:, 1] * on
    # his ears hang between the eyes and the mouth and stand off: the side of the head slides down with them
    way = np.hypot(np.maximum(np.abs(y + .036) - .024, 0) / np.where(y > -.036, .026, .040), np.where(z > 1.655, np.maximum(z - 1.690, 0) / .05, np.maximum(1.636 - z, 0) / .066)); on = step(1 - way, 0, 1)
    to = z + on * (np.clip(z - EAR[0], 0, EAR[1] - EAR[0]) * EAR[3] + EAR[2] - EAR[0]); off = np.maximum(np.abs(x) - side(z) - .001, 0) * on
    c[i, 0] = np.sign(x) * (np.abs(x) + side(to) - side(z) + off * (np.interp(to, [1.600, 1.612, 1.631, 1.640, 1.650, 1.655, 1.661], [1.10, 1.36, 1.44, 1.56, 1.58, 1.50, 1.18]) - 1)); c[i, 2] = to
    y = c[i, 1]; c[i, 1] = y + off * .30 - .0052 * on * step(off, 0, .004) * step(1.692 - z, 0, .012)  # and lie back against it
    # a neck as wide as in the picture, but not as deep as a bull's
    under = np.interp(y, [-.16, -.12, -.09, -.065, -.05], [1.535, 1.543, 1.558, 1.580, 1.600]); on = step(under + .02 * step(y, -.05, .0) - to, -.006, .022 + .05 * step(y, -.06, -.02)) * step(to, 1.485, 1.53)
    c[i, 0] *= 1 - (.185 - .080 * step(1.554 - to, 0, .025) * step(to, 1.505, 1.522)) * on; c[i, 1] += (-.035 - y) * .12 * on
    c[i, 0] -= np.sign(x) * .0034 * bell(to, 1.5935, .012) * step(-c[i, 1], .060, .078) * step(np.abs(c[i, 0]), .030, .052)  # no bump on the far jaw when he turns his head
    c[i, 1] -= .011 * bell(c[i, 0], 0, .034) * step(to, 1.535, 1.565) * (1 - step(to, 1.72, 1.79)) * step(-c[i, 1], .03, .08)  # in profile his brow, nose, lips and chin stand well ahead of his eyes
    return c
EAR = 1.631, 1.683, 1.6125, .05  # foot and top of the sculpted ear, where the foot goes, and how much longer it gets
side = lambda z: PX * np.interp((EYES - z) / PX + MIDDLE[1], [20, 78, 98, 123, 143, 158, 170], [48, 51.5, 52, 53.5, 54, 52, 46.5])  # half his face, seen from the front
SPLINE = None



def shape(co):
    """A longer chin, leaner cheeks and a slimmer nose, and then everything where the picture has it."""
    c = co.copy(); x, y, z = c.T
    ahead = step(-y, .03, .10) * step(z, 1.52, 1.56)
    low = step(1.612 - z, 0, .05) * ahead
    c[:, 2] -= low * .0075
    c[:, 0] *= 1 - ahead * (.030 * bell(z, 1.575, .022) + .050 * bell(z, 1.622, .02))
    c[:, 1] -= .006 * step(1.590 - z, 0, .02) * step(-y, .10, .14)  # in profile his chin stands under his lips
    c[:, 1] += (.0045 * step(z, 1.705, 1.745) - .0035 * bell(z, 1.692, .010) - .0028 * bell(z, 1.668, .010) * bell(x, 0, .012)) * step(-y, .08, .13)  # his brow juts out and the forehead leans back from it
    c[:, 1] += .022 * step(np.abs(x), .008, .034) * step(1.592 - z, 0, .026) * step(-y, .065, .105)  # from the chin his jaw runs back in a curve, not round a corner
    c[:, 1] += .016 * step(y, -.10, -.05) * (1 - step(y, -.005, .06)) * step(z, 1.55, 1.60) * (1 - step(z, 1.69, 1.74)) * step(np.abs(x), .05, .07)  # and his ears lie further back
    return match(c)


# ---- skin --------------------------------------------------------------------------------------
def positions(co, polygons, uvs, size):
    """The point of the head that every texel shows."""
    out = np.full((size, size, 3), np.nan, 'f')
    for face, uv in zip(polygons, uvs):
        uv = np.asarray(uv) * size - .5
        for k in range(1, len(face) - 1):
            a, b, c = uv[0], uv[k], uv[k + 1]; pa, pb, pc = co[face[0]], co[face[k]], co[face[k + 1]]
            x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
            area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(area) < 1e-9: continue
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size - 1), min(y1, size - 1)
            X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
            v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / area
            w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / area
            i = (v > -.6 / max(abs(area) ** .5, 1)) & (w > -.6 / max(abs(area) ** .5, 1)) & (v + w < 1 + .6 / max(abs(area) ** .5, 1))
            out[Y[i], X[i]] = pa + v[i][:, None] * (pb - pa) + w[i][:, None] * (pc - pa)
    return out


def sample(photo, px, py):
    """The picture at these pixels, smoothly."""
    def cubic(t): return np.stack([-.5 * t ** 3 + t * t - .5 * t, 1.5 * t ** 3 - 2.5 * t * t + 1, -1.5 * t ** 3 + 2 * t * t + .5 * t, .5 * t ** 3 - .5 * t * t])
    h, w = photo.shape[:2]; px, py = np.clip(px, 1, w - 3), np.clip(py, 1, h - 3); fx, fy = np.floor(px).astype(int), np.floor(py).astype(int); kx, ky = cubic(px - fx), cubic(py - fy)
    return np.clip(sum((ky[a] * kx[b])[:, None] * photo[fy + a - 1, fx + b - 1] for a in range(4) for b in range(4)), 0, 1)


def strokes(rng, wide=140, high=100, k=5):
    """Short hairs drawn one by one, dark ones and light ones: across, the way round the head from the chin; down, from 105 on; k pixels per pixel of the picture."""
    out = np.zeros((high * k, wide * k, 3))
    for c, n in ((0, 9000), (1, 5000)):
        a, d = rng.random(n) * wide, rng.random(n) * high; long = rng.uniform(3.5, 7.5, n); lean = np.radians(np.interp(a, [0, 12, 40, 75, 95, 140], [8, 24, 38, 42, 14, 8]) + rng.normal(0, 9, n)); bow = rng.normal(0, .25, n)
        for t in np.linspace(0, 1, 40):
            px, py = (a + np.sin(lean + bow * t) * long * t) * k, (d + np.cos(lean + bow * t) * long * t) * k; x0, y0 = np.floor(px).astype(int), np.floor(py).astype(int); fx, fy = px - x0, py - y0
            for i, j, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)): np.maximum.at(out[..., c], (np.clip(y0 + j, 0, high * k - 1), np.clip(x0 + i, 0, wide * k - 1)), np.minimum(w * 1.7, 1) * (1 - .6 * t))
    return out


def paint(tex, where, shown, photo, blur):
    """Returns the skin with the face of the picture on it. `where`: the sculpted point of every texel; `shown`: that point on the finished head."""
    from ears import covers
    x, y, z = np.moveaxis(np.nan_to_num(where, nan=9.), 2, 0); on = ~np.isnan(where[..., 0]); m = np.abs(x)
    light = tex.mean(2); rng = np.random.default_rng(3)
    # off with the painted goatee, brows and stamp
    old = step(.44 - light, 0, .12) * on * (z > 1.53) * (y < 0)
    stamp = np.clip(blur((np.hypot(x / 1.5, z - 1.723) < .0085) * (y < -.1) * 1., 4) * 1.6, 0, 1); near = 1 - (stamp > 0)
    tex = tex * (1 - stamp[..., None]) + np.stack([blur(tex[..., c] * near, 14) for c in range(3)], 2) / (blur(near * 1., 14) + 1e-3)[..., None] * stamp[..., None]
    light = tex.mean(2)
    old = np.clip(blur(old, 6) * 3.2, 0, 1); keep = (1 - old) * on * step(light, .3, .42)
    small = lambda a: a[::4, ::4]
    w = blur(small(keep), 22) + 1e-4; fill = np.stack([blur(small(tex[..., c] * keep), 22) / w for c in range(3)], 2)
    fill = np.repeat(np.repeat(fill, 4, 0), 4, 1); fill = np.stack([blur(fill[..., c], 3) for c in range(3)], 2)
    grain = blur(rng.standard_normal(light.shape), 1); fill = fill * (1 + .10 * grain[..., None])
    skin = tex * (1 - old[..., None]) + fill * old[..., None]
    grey = skin.mean(2, keepdims=True); skin = (skin * .86 + grey * .14) * np.array([.80, .775, .735])
    # lips
    lip = step(1 - (x / .029) ** 2 - ((z - 1.6025) / np.where(z > 1.6025, .0085, .0100)) ** 2, 0, .35) * (y < -.12)
    skin = skin * (1 - lip[..., None] * (1 - np.array([.90, .77, .73])))
    # hairs: fine strokes running down the face
    v = rng.random(light.shape); v = sum(np.roll(v, k, 0) for k in range(-3, 4)) / 7; v = np.clip((v - .5) * 3.2 + .5, 0, 1)
    ink = np.array([.075, .058, .052])
    cheek = np.interp(y, [-.16, -.140, -.118, -.098, -.082, -.070, -.06], [1.592, 1.598, 1.606, 1.619, 1.636, 1.70, 1.70])
    neck = np.interp(y, [-.16, -.12, -.09, -.065, -.05], [1.548, 1.557, 1.575, 1.597, 1.615])
    beard = step(cheek - z, -.002, .010) * step(z - neck, -.003, .012) * step(-y, .048, .062)
    beard *= .64 + .36 * step(neck + .030 - z + .012 * step(-y, .10, .14), -.008, .012)  # thick along the jaw, thin on the cheeks
    beard *= 1 - step(1.25 - (x / .031) ** 2 - ((z - 1.6015) / .0112) ** 2, 0, .4) * (y < -.12)
    bare = bell(m, .019, .009) * bell(z, 1.583, .009) * (y < -.12); beard *= 1 - .75 * bare
    tash = step(1.6245 - m * .22 - z, 0, .003) * step(z - (1.6100 - m * .10), 0, .002) * step(.036 - m, 0, .006) * (y < -.12) * (1 - .55 * bell(x, 0, .0028))
    corner = step(.0055 - np.abs(m - .0335), 0, .003) * step(z, 1.575, 1.59) * step(1.6165 - z, 0, .004) * (y < -.11)
    beard = np.maximum(np.maximum(beard * .92, tash), corner * .7)
    deep = np.clip(beard * 1.15 + (v - .58) * 1.0 * (beard > .02), 0, 1) * step(beard, .02, .2) * .90
    # the roots, so that no scalp shines through
    cap = step(z - hairline(x, y) + (.0018 * np.sin(x * 2700 + 1) + .0014 * np.sin(x * 4300)) * (y < -.12), -.004, .006) * on * (z > 1.55)
    deep = np.maximum(deep, cap * .95)
    skin = skin * (1 - deep[..., None]) + ink * deep[..., None]
    # the pictures themselves: the front view on what looks ahead, the others on cheek, beard, ear and neck of either side
    X, Y, Z = np.moveaxis(np.nan_to_num(shown, nan=9.), 2, 0); py = (EYES - Z) / PX + MIDDLE[1]; off = np.abs(X) / PX; j = on & (Y < .05) & (py > TOP + 1) & (py < 202)
    n = np.cross(np.gradient(shown, axis=1), np.gradient(shown, axis=0)); n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-12; n = np.nan_to_num(n)
    n *= np.sign(n[..., 0] * X + n[..., 1] * (Y + .02) + 1e-12)[..., None]; n = np.stack([blur(n[..., c], 4) for c in range(3)], 2); out_ = n[..., 0] * np.sign(X)
    calm = 2.0 * bell(off, 12, 9) * step(py, 70, 82) * step(96 - py, 0, 6)  # the inner ends of his brows lie higher: on his deep-set eyes they would scowl
    def seen(name):  # the picture on him (the right half on both sides, but for the front), and how squarely he faces it
        at, wide, first, zero, turn = TILES[name]; a = np.radians(turn); x_ = (X * 1. if turn == 0 else -np.abs(X)) * np.cos(a) - (Y + .01617) * np.sin(a); out = np.zeros_like(skin)
        out[j] = sample(photo[:, at:at + wide], (x_[j] / PX + zero - first) * FINE, (py[j] + calm[j] - TOP) * FINE); return out, out_ * np.sin(a) - n[..., 1] * np.cos(a)
    (front, f0), (quarter, f1), (profile, f2) = [seen(k) for k in ('front', 'quarter', 'side')]
    u, v_ = 60 - (Y + .01617) / PX, py; ear = np.maximum(step(off * PX - side(Z), .0005, .003) * step(Y, -.056, -.050) * (Y < .03) * step(py, 98, 100) * step(149 - py, 0, 3), covers(Y, Z) * step(np.abs(X), .055, .065)) * j  # what lies behind his ears (see ears.py) is in their shadow
    row = lambda *k: np.interp(py, [58, 66, 78, 86, 100, 118, 140, 160, 175, 200], k)  # how far out from the middle the front view is free of hair and of the light behind him
    w0 = j * step(row(14, 17, 19, 36, 41, 39, 38, 36, 32, 28) + 3 - off, 0, 10) * step(py, 61, 68) * step(200 - py, 0, 5) * step(-.02 - Y, 0, .02); w1 = j * (1 - w0) * step(f1 - f2, -.12, .16) * step(off, 20, 28); w2 = j * (1 - w0 - w1) * step(f2, -.05, .2) * step(np.interp(py, [135, 150, 165], [.030, -.010, -.040]) - Y, 0, .03) * step(194 - py, 0, 5)
    small = lambda a: blur(a[::8, ::8], 9); full = lambda a: blur(np.repeat(np.repeat(a, 8, 0), 8, 1), 4)[:X.shape[0], :X.shape[1]]
    def like(a, b, m):  # a in the light and colour of b, learned where both show skin and spread softly
        m = m * step(a.mean(2), .22, .34) * step(b.mean(2), .22, .34) + 1e-7; g = np.stack([small(a[..., c] * m) for c in range(3)], 2); h = np.stack([small(b[..., c] * m) for c in range(3)], 2)
        mean = np.array([(b[..., c] * m).sum() / (a[..., c] * m).sum() for c in range(3)]); g = np.clip((h + mean * .004) / (g + .004), .65, 1.5); print('LIKE', mean.round(2)); return np.clip(a * np.stack([full(g[..., c]) for c in range(3)], 2), 0, 1)
    lit = step(off, 20, 26) * step(py, 108, 120); base_ = np.median(front[(w0 > .8) & (off > 18) & (off < 26) & (py > 108) & (py < 122)], 0); front = front - np.maximum(front - base_ * 1.05, 0) * (.85 * lit)[..., None]  # no pale rim of light on the cheeks
    quarter = like(quarter, front, j * (off > 22) * (off < 38) * (py > 104) * (py < 135) * step(f1, .3, .5)); profile = like(profile, quarter, j * step(f1, .3, .5) * step(f2, .3, .5) * (1 - ear) * (py > 104) * (py < 190))
    tone = lambda a, m_: np.array([np.median(a[..., c][m_]) for c in range(3)]); cheek_ = (w0 > .8) & (off > 18) & (off < 34) & (py > 108) & (py < 124); gain = tone(front, cheek_) / tone(skin, cheek_); lobe = np.ones_like(skin) * tone(front, cheek_) * np.array([.45, .36, .32])
    print('TONE', gain.round(2), tone(front, cheek_).round(2)); bare_ = 1 - deep[..., None]; skin = skin * (gain * bare_ + 1 - bare_)
    low = step(py, 78, 90); w1, w2 = w1 * low, w2 * low; tip = 1 - step(off, 32, 39) * step(86.2 + np.maximum(off - 36.5, 0) * 1.25 - py, -1.6, 1.6); w0, w1, w2 = w0 * tip, w1 * tip, w2 * tip  # above the brows those views show only hair, and past the slope of their ends hang locks
    w = w0 + w1 + w2; got = (front * w0[..., None] + quarter * w1[..., None] + profile * w2[..., None]) / (w[..., None] + 1e-6); got = got * (1 - ear[..., None]) + lobe * ear[..., None]; w = np.maximum(w, ear * j)
    gap = 1 - step(1.15 - np.hypot((off - 23.6) / 11.2, (py - 100.6) / np.where(py < 100.6, 2.9, 3.8)), 0, .35); rim = (1 - gap) * j * (off < 45); got = got * (1 - rim[..., None]) + np.where((py < 100.5)[..., None], [.075, .045, .036], [.33, .185, .14]) * rim[..., None]  # not his painted eyes, but the dark edge of the lids
    skin_ = tone(front, cheek_); nose = step(py, 98, 106) * step(128 - py, 0, 5) * step(17 - off, 0, 5) * w0; red = skin_ / tone(got, nose > .8); got = got * (1 + (red / red.mean() - 1) * .5 * nose[..., None])  # a nose no redder than his cheeks
    front_ = step(26 - off, 0, 8) * step(140 - py, 0, 8); got = got + (got - np.stack([blur(got[..., c], 9) for c in range(3)], 2)) * (.45 * front_ * (1 - step(12 - off, 0, 4) * step(100 - py, 0, 5)) * step(got.mean(2), .22, .34) * (1 - rim))[..., None]  # the lines of his brow and beside his nose
    frown = step(8.5 - off, 0, 3) * step(py, 70, 80) * step(99 - py, 0, 5) * j; got = got + np.stack([np.maximum(blur(got[..., c], 12) - got[..., c], 0) for c in range(3)], 2) * (.75 * frown)[..., None]  # but not the frown between them
    # the beard, hair by hair: thick from the edge of the jaw up, thin on the cheeks, where the skin shows between; below the edge only his neck
    jaw = np.interp(u, [40, 60, 76, 91, 109.5, 130, 142, 155], [146, 150, 155, 168, 176.5, 182, 184, 184]); fray = (blur(v, 1) - .5) * 16; under = py - jaw
    way_ = np.degrees(np.arctan2(np.abs(X), -(Y + .025))) * 1.08; hair_ = np.zeros_like(skin); hair_[j] = sample(strokes(rng), way_[j] * 5, (py[j] - 105) * 5); mouth = step(1.35 - (off / 21.5) ** 2 - ((py - 146.5) / 7.5) ** 2, 0, .3) * (Y < -.09)
    soft_ = blur(got.mean(2), 3); full_ = step(under + np.interp(u, [90, 125, 140], [11, 13, 17]) + fray * .5, -3, 6) * step(2 + fray * .15 - under, 0, 2) * step(u, 74, 80)
    thin = np.maximum(step(.40 - soft_, 0, .16), full_) * step(py, 114, 122) * step(3 - under, 0, 2.5) * step(-Y, .015, .035) * (1 - mouth) * (1 - ear) * j
    ink_ = np.array([.036, .031, .029]); lift = thin * (1 - full_) * step(py, 118, 130) * step(off, 20, 30) * .42; got = got + (skin_ * .86 - got) * lift[..., None]
    got = got * (1 - (full_ * thin * .90)[..., None]) + ink_ * (full_ * thin * .90)[..., None]
    got = got * (1 - (thin * (.84 + .08 * full_) * hair_[..., 0])[..., None]) + ink_ * (thin * (.84 + .08 * full_) * hair_[..., 0])[..., None]; got = got + (skin_ * np.array([.62, .74, .84]) - got) * (thin * (.30 + .10 * full_) * hair_[..., 1] * (1 - .6 * hair_[..., 0]))[..., None]
    got = got + (skin_ * .92 - got) * (step(u, 91, 94) * step(104 - u, 0, 4) * step(py, 93, 98) * step(122 - py, 0, 7) * step(.40 - got.mean(2), 0, .14) * j)[..., None]  # the picture's own sideburn, a little ahead of his
    before = j * step(80 - u + fray * .2, 0, 2) * step(u, 60, 66) * step(py, 104, 110) * step(156 - py, 0, 8) * step(off, 34, 40) * (1 - ear); got = got * (1 - before[..., None]) + skin_ * .84 * before[..., None]; cap = cap * (1 - before)  # bare skin between ear and sideburn
    got = got * (1 + .28 * bell(py, 94, 3.5) * step(off, 11, 15) * step(38 - off, 0, 6) * step(got.mean(2), .08, .2))[..., None]  # light lids under the brows
    fine = grey[..., 0] / (blur(grey[..., 0], 5) + .02); got = got * np.clip(.6 + .4 * fine, .9, 1.1)[..., None]  # pores finer than the picture has them
    w = np.maximum(w, rim)[..., None]; skin = skin * (1 - w) + got * w
    # his neck in one even tone, in the shadow of the jaw in front, with a few hairs below the edge
    neck_ = on * step(under, 1, 3.5) * step(216 - py, 0, 10) * (Y < .06) * (1 - ear) * step(u, 30, 40); shade_ = .50 * step(u, 66, 96) * step(44 - under, 0, 44); grain_ = np.clip(.6 + .4 * fine, .9, 1.1)
    skin = skin * (1 - neck_[..., None]) + (skin_ * np.array([.86, .80, .75]) * (1 - shade_)[..., None] * grain_[..., None] * (1 - .55 * hair_[..., 0] * step(11 - under + fray, 0, 9) * step(u, 78, 90))[..., None]) * neck_[..., None]
    cap = cap * (1 - step(27 - off, 0, 3) * step(py, 48, 51) * (py < 90) * (Y < -.08))  # over the forehead the edge below decides alone
    cap = cap * (1 - ear); skin = skin * (1 - cap[..., None] * .92) + ink * cap[..., None] * .92
    skin = skin * np.array([.925, .89, .855])  # the pictures are lit already, and he will be lit again
    # near-black wherever hair grows, so that no skin shows between the locks: its edge as the front and the side view have it, frayed into single hairs
    side_ = np.interp(py, [50, 59, 75, 85, 91, 100, 112, 128], [175, 139, 126, 118, 102, 94, 91, 89]) + fray - u; ahead_ = np.where(off < 27, np.interp(off, [0, 6, 14, 21, 27], [64, 60.5, 56, 58, 67]) - py + fray * .3, off - np.interp(py, [67, 85, 95, 105], [27, 34, 43, 50]) + fray)
    grows = step(np.where((off < 24) & (Y < -.08), ahead_, np.minimum(side_, ahead_)), -1.5, 2.5) * step(134 + fray * 1.4 - py, -12, 9) * np.maximum(step(u + fray * .35, 80, 83), step(104 - py, 0, 4))
    grows = np.maximum(grows, step(np.interp(py, [100, 142, 172], [64, 56, 47]) + fray * .3 - u, -1, 2) * step(170 + fray * .5 - py, -2, 3)) * (1 - step(ear, .3, .7)); grows = np.maximum(grows, cap * step(140 - py, 0, 8) * (1 - ear) * (1 - step(py, 101, 105) * step(80 - u, 0, 2) * step(u, 60, 66))) * on * (z > 1.5)
    strand = step(py, 97, 104) * step(u, 74, 80); lock = np.zeros_like(skin); lock[j] = sample(strokes(rng), way_[j] * 5, (py[j] - 85) * 1.6)  # the sideburn is long strands, not a slab
    grows = grows * (1 - strand * .75 * (1 - np.maximum(np.clip(lock[..., 0] * 1.4, 0, 1), step(np.minimum(side_, u - 81), 1, 6))))
    skin = skin * (1 - grows[..., None]) + np.array([.078, .067, .059]) * (.85 + .3 * v - .35 * strand + 2.2 * strand * lock[..., 1])[..., None] * grows[..., None]
    # past the edges of the unfolded skin, more of the same, or the seams would show
    near = blur(on * 1., 4); spread = np.stack([blur(skin[..., c] * on, 4) for c in range(3)], 2) / (near[..., None] + 1e-4)
    return np.where((~on & (near > .02))[..., None], spread, skin)


# ---- eyes --------------------------------------------------------------------------------------
def look(co, iris):
    """Where on the picture of an eye its points lie; iris: the points of its coloured part."""
    c = co[iris].mean(0); far = np.linalg.norm((co[iris] - c)[:, [0, 2]], axis=1).max(); d = (co - c)[:, [0, 2]] - [np.sign(c[0]) * .0005, -.0008]; d = d / far * .25; d[:, 0] *= np.where(d[:, 0] * c[0] > 0, .82, 1)  # the brown reaches a little further round, to be seen from the side
    d *= np.minimum(1, .47 / np.maximum(np.linalg.norm(d, axis=1), 1e-9))[:, None]; d[co[:, 1] > c[1] + .012] = (0, .47)
    return [(.5 + a, .5 + b) for a, b in d]


def eye(size=512):
    """An eye from the front, bottom row first: a brown iris with a dark rim, the light high in it and the shadow of the lid. Returns its colour, what is metal, which keeps grey light off the iris, and how dull it is."""
    y, x = np.mgrid[:size, :size] / (size - 1) - .5; r = np.hypot(x, y) / .205; a = np.arctan2(y, x); rays = .5 + .22 * np.sin(a * 23 + 3 * np.sin(a * 5)) + .28 * np.sin(a * 47 + 2)
    iris = np.array([.31, .165, .095])[None, None] * (.45 + .55 * step(-y / .205, -.5, .7) + .3 * rays * step(r, .42, .6))[..., None] * ((1 - .88 * step(r, .74, .97)) * step(r, .38, .47))[..., None] + .02
    white = np.array([.80, .74, .69])[None, None] * ((1 - .35 * step(np.abs(x), .20, .28)) * (1 - .92 * step(np.abs(x), .25, .345)))[..., None]; k = step(r, .95, 1.09)[..., None]
    out = (iris * (1 - k) + white * k) * (1 - .82 * step(y, .0, .15))[..., None]; glint = np.maximum(step(1.3 - np.hypot((x - .030) / .020, (y - .050) / .018), 0, .6), .7 * step(1.3 - np.hypot((x - .066) / .013, (y - .026) / .012), 0, .6))
    lid = step(np.abs(y + .02) / (.20 * np.maximum(1 - (np.abs(x) / .30) ** 2, .02) ** .8), .70, 1.15) * k[..., 0]; out = out * (1 - lid[..., None]) + np.array([.10, .055, .045]) * lid[..., None]  # the white runs to a point between the lids
    return out * (1 - glint[..., None]) + np.array([.88, .90, .95]) * glint[..., None], np.maximum(1 - k[..., 0], lid) * (1 - glint), .4 + .6 * np.maximum(lid, step(np.abs(x), .20, .26))
