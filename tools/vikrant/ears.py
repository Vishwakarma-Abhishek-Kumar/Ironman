"""His ears, traced from the side view of the turnaround (ear.png: 80 by 105 pixels of it): the folds as depth over the picture, on a sheet that is
hinged in front and stands off his head as the front view shows it. All lines are in pixels of ear.png, across towards his face, and down."""
import numpy as np
from face import side

step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
PX, BACK, TOP = .000745, (10.5, -.004), (9.5, 1.665)  # metres per pixel; the back edge and the top of the ear, and where they are on him
MID = np.array([44., 52.])
RIM = np.array([(60, 23), (54, 17), (46, 12), (38, 9.5), (31, 10), (24, 12.5), (18, 18), (14, 25), (11.5, 32), (10.5, 40), (12, 48), (16, 56), (20, 64), (25, 71), (31, 78), (38, 83), (46, 88), (54, 93), (60, 94), (67, 92), (71, 88), (72.5, 82), (72, 76), (71, 66), (71, 58), (70, 46), (66, 40), (63, 32)], float)
HELIX = [(50, 47), (54, 41), (55.5, 34), (54, 26), (50, 19.5), (44, 14.5), (37, 12.5), (29.5, 13.5), (22, 19), (17, 26), (13.8, 34), (13.6, 42), (16.5, 51), (21, 60), (27, 68), (34, 74.5), (42, 79)]
CRUS = [(54, 41), (49, 48), (43, 52), (38, 55)]
FOLD = [(33, 23), (32, 30), (31, 38), (29.5, 46), (31, 55), (35, 62), (42, 66.5), (50, 66.5), (58, 70), (65, 71)]
FORK = [(50, 32.5), (42, 36), (33, 37)]
BOWL = [(53, 34), (43, 39), (37, 45), (33.5, 52), (35.5, 60), (42, 65), (50, 64), (58, 68), (64, 69), (67, 65), (64, 60), (59.5, 55), (59, 47), (54, 45), (54, 40)]
HOLLOW = [(38, 18), (47, 20), (52, 28), (49, 31), (42, 33.5), (36, 34), (36, 26)]
TRAGUS = [(63, 44), (62.5, 50), (66, 57), (70, 64)]


def along(p, line):
    """How far points are from a line."""
    a, b = np.array(line[:-1], float), np.array(line[1:], float); d = b - a; t = np.clip(((p[:, None] - a) * d).sum(2) / (d * d).sum(1), 0, 1)
    return np.linalg.norm(p[:, None] - a - d * t[..., None], axis=2).min(1)


def within(p, line):
    """How far points are inside a closed line; below 0 outside it."""
    a = np.array(line, float); b = np.roll(a, -1, 0); u, v = p[:, :1], p[:, 1:]; cross = (a[:, 1] > v) != (b[:, 1] > v)
    odd = (cross & (u < (b[:, 0] - a[:, 0]) * (v - a[:, 1]) / (b[:, 1] - a[:, 1] + 1e-9) + a[:, 0])).sum(1) % 2; return along(p, np.vstack([a, a[:1]])) * np.where(odd, 1, -1)


def hinge(v): return np.interp(v, [10, 23, 32, 46, 60, 76, 90], [59, 60, 63, 70, 71, 72, 71])


def out(p):
    """How far off his head the front of the ear lies, in metres."""
    ridge = lambda line, r: np.sqrt(np.maximum(0, 1 - (along(p, line) / r) ** 2)) ; u, v = p.T; back = np.maximum(hinge(v) - u, 0)
    fold = 3.0 * ridge(HELIX, 3.8) + 2.0 * np.exp(-(along(p, FOLD) / 3.6) ** 2) + 1.6 * np.exp(-(along(p, FORK) / 3.) ** 2) + 2.2 * np.exp(-(along(p, TRAGUS) / 3.2) ** 2)
    fold = fold - 8.0 * step(within(p, BOWL), -1, 6) + 3.5 * np.exp(-(along(p, CRUS) / 2.6) ** 2) * step(within(p, BOWL), 0, 4) - 1.8 * step(within(p, HOLLOW), -1, 4) + 1.2 * np.exp(-(np.hypot(u - 57, v - 83) / 9) ** 2)
    fold = fold - 2.0 * (1 - step(within(p, RIM), 0, 3.0)) * step(back, 2, 8)  # its edge is round
    lean = .66 * back * PX + .0085 * step(50 - v, 0, 40) * step(back, 0, 20)  # it stands off, most of all at the top
    return lean + fold * .001 * step(back, 0, 5) - .0015 * (1 - step(back, 0, 5))


def place(p, off):
    z = TOP[1] - (p[:, 1] - TOP[0]) * PX; return np.stack([side(z) + off, BACK[1] - (p[:, 0] - BACK[0]) * PX, z], 1)


def covers(y, z):
    """How surely a point of his head lies behind the ear."""
    p = np.stack([BACK[0] - (y - BACK[1]) / PX, TOP[0] - (z - TOP[1]) / PX], -1); flat = p.reshape(-1, 2); near = (np.abs(flat - MID) < 60).all(1); d = np.full(len(flat), -9.); d[near] = np.minimum(within(flat[near], RIM), hinge(flat[near, 1]) - flat[near, 0] - 3)
    return step(d.reshape(y.shape), 1, 4)


def gone(co):
    """The head without the ears it was sculpted with: they are pressed flat."""
    x, y, z = co.T; on = step(y, -.064, -.056) * step(.022 - y, 0, .010) * step(z, 1.590, 1.600) * step(1.700 - z, 0, .008); c = co.copy()
    c[:, 0] = np.sign(x) * (np.abs(x) - np.maximum(np.abs(x) - side(z) + .003 + .30 * np.maximum(y + .030, 0), 0) * on * step(np.abs(x) - side(z), -.002, .001)); return c


def pieces(turns=72, rings=22):
    """Both ears: points, faces and uvs."""
    a = np.linspace(0, 1, 400); rim = np.vstack([RIM, RIM[:1]])
    for _ in range(3): rim = np.vstack([[rim[i] * .75 + rim[i + 1] * .25, rim[i] * .25 + rim[i + 1] * .75] for i in range(len(rim) - 1)]); rim = np.vstack([rim, rim[:1]])  # no corners
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rim, axis=0), axis=1))]); at = np.linspace(0, s[-1], turns, endpoint=False); rim = np.stack([np.interp(at, s, rim[:, k]) for k in (0, 1)], 1)
    grow = 1 - (1 - np.linspace(0, 1, rings + 1)[1:]) ** 1.35; P, U = [], []
    mid = MID[None]; P.append(place(mid, out(mid))); U.append(mid)
    for g in grow: p = MID + (rim - MID) * g; P.append(place(p, out(p))); U.append(p)
    edge = out(rim); free = step(hinge(rim[:, 1]) - rim[:, 0], 2, 12)
    for far, deep, tone in ((1.0, .35, 1.12), (.93, .62, 1.17), (.78, .92, 1.22)):  # round the edge and back to his head
        p = MID + [8, 0] + (rim - MID - [8, 0]) * (1 - (1 - far) * free[:, None]); P.append(place(p, edge * (1 - deep) - .0035 * deep)); U.append(MID + (rim - MID) * tone)
    P, U = np.vstack(P), np.vstack(U); U = np.stack([(U[:, 0] + 10) / 100, 1 - (U[:, 1] + 5) / 115], 1); F = [(0, 1 + (i + 1) % turns, 1 + i) for i in range(turns)]
    for r in range(rings + 2):
        for i in range(turns): a, b = 1 + r * turns + i, 1 + r * turns + (i + 1) % turns; F.append((a, b, b + turns, a + turns))
    n = len(P); u = [tuple(k) for k in U]; right = P * [-1, 1, 1]
    return [(P.tolist(), F, u), (right.tolist(), [f[::-1] for f in F], u)]


def paint(photo, sample, size=512):
    """The ear of the picture; past its edge the colour of the edge, darker and darker, for its back."""
    v, u = np.mgrid[0:size, 0:size].astype(float); p = np.stack([(u + .5) / size * 100 - 10, (v + .5) / size * 115 - 5], -1).reshape(-1, 2); d = within(p, RIM); away = np.minimum(d - 1.6, 0) * step(hinge(p[:, 1]) - p[:, 0], 0, 8)
    way = MID - p; way /= np.linalg.norm(way, axis=1, keepdims=True) + 1e-9; q = p - way * away[:, None] * 1.15
    got = sample(photo, q[:, 0], q[:, 1]); back = step(-d, 0, 2)[:, None]; got = got * (1 - back) + got[(d > 1) & (d < 3)].mean(0) * [.62, .56, .54] * back; return got.reshape(size, size, 3)
