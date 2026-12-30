"""The closed helmet, after the character sheet: a dark shell all round his head, ending in a ball joint at the neck, and on it the
plates of brow, cheeks, jaw, ears and nape. It stands alone: what it once shared with upper.py it has here.
Outlines are traced on the sheet's own pictures, enlarged eight times: F front, S side, B back, T top, each with its pixels."""
import numpy as np

step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
WHITE, GOLD, DARK, PLATE, GREY, TAN, BLUE, PALE = [np.array(c) for c in ((.65, .635, .645), (.52, .375, .230), (.040, .040, .046), (.095, .095, .107), (.31, .31, .33), (.56, .43, .30), (.16, .50, 1.), (.46, .455, .475))]  # after the sheet's helmet: satin silver, brushed bronze
SIZE = 1024


def whole(line): return list(line) + [(-u, v) for u, v in line[::-1] if u] if line[0][0] == 0 == line[-1][0] else list(line)


def far(u, v, line, shut=True):
    """Metres to a line, or to an outline and then more than 0 within it."""
    best = np.full(u.shape, 9.); hit = np.zeros(u.shape, bool); line = [tuple(p) for p in line]
    for (x0, y0), (x1, y1) in zip(line, line[1:] + line[:1] if shut else line[1:]):
        dx, dy = x1 - x0, y1 - y0; t = np.clip(((u - x0) * dx + (v - y0) * dy) / max(dx * dx + dy * dy, 1e-12), 0, 1); best = np.minimum(best, np.hypot(u - x0 - t * dx, v - y0 - t * dy))
        if dy: hit ^= ((y0 > v) != (y1 > v)) & (u < x0 + (v - y0) / dy * dx)
    return np.where(hit, best, -best) if shut else best


# ---- the shell: metres on the sculpted head, before build.py makes it smaller ---------------------
CROWN, TALL, FRONT, NECK = 1.803, .306, -.189, np.array([0, -.0232, 1.557])  # NECK: the joint he turns his head on
C = np.array([0, -.060, 1.665])
f_, s_ = TALL / 905, TALL / 828  # metres for one pixel of the front and of the side
LEVEL = np.array([0, .004, .012, .03, .06, .11, .18, .28, .36, .45, .52, .60, .68, .75, .80, .86, .92, .97, 1.0, 1.06])  # from crown to chin: half as wide, front, back, where widest
WIDE = np.array([0, 95, 150, 203, 243, 277, 300, 315, 317, 313, 308, 300, 288, 273, 260, 236, 205, 180, 160, 130]) * f_
AHEAD = np.array([425, 365, 325, 272, 228, 178, 140, 113, 100, 92, 88, 84, 86, 94, 98, 101, 104, 112, 126, 160]) * s_ + FRONT - 75 * s_
BEHIND = np.array([435, 490, 520, 562, 608, 655, 695, 730, 746, 754, 754, 750, 742, 733, 725, 715, 705, 700, 700, 700]) * s_ + FRONT - 75 * s_
SHARP = np.interp(LEVEL, [0, .2, .45, .7, 1], [2.0, 2.0, 1.95, 1.62, 1.45])
WIDEST = np.interp(LEVEL, [0, .3, .7, 1], [430, 440, 480, 500]) * s_ + FRONT - 75 * s_
fine = np.linspace(0, 1.06 ** .5, 240)
def soft(a):
    y = np.interp(fine, LEVEL ** .5, a)
    for _ in range(40): y[1:-1] = (y[:-2] + 2 * y[1:-1] + y[2:]) / 4
    return y
WIDE, AHEAD, BEHIND, SHARP, WIDEST = [soft(a) for a in (WIDE, AHEAD, BEHIND, SHARP, WIDEST)]
def section(z): k = np.clip((CROWN - z) / TALL, 0, 1.06) ** .5; return [np.interp(k, fine, a) for a in (WIDE, AHEAD, BEHIND, SHARP, WIDEST)]


def reach(d):
    """How far the drawn shape goes from C along the directions d."""
    lo, hi = np.zeros(d.shape[:-1]), np.full(d.shape[:-1], .30)
    for _ in range(34):
        r = (lo + hi) / 2; p = C + d * r[..., None]; w, a, b, n, m = section(p[..., 2]); y = p[..., 1] - m; n = np.where(y < 0, n, 2.25); t = np.where(y < 0, m - a, b - m)
        inside = ((p[..., 0] / np.maximum(w, 1e-6)) ** 2 + (abs(y) / np.maximum(t, 1e-6)) ** n < 1) & (p[..., 2] < CROWN) & (p[..., 2] > CROWN - 1.06 * TALL); lo, hi = np.where(inside, r, lo), np.where(inside, hi, r)
    return lo


unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)
def seen(view, x, y):
    """A pixel of one of the sheet's pictures, as a direction from C on his left side."""
    if view in 'FB':
        px, z = ((x - 430) * f_, CROWN - (y - 45) * f_) if view == 'F' else ((x - 408) * .000376, CROWN - (y - 130) * .00106 * TALL); w, a, b, n, m = section(z)
        n, t = (n, a - m) if view == 'F' else (2.25, b - m); p = [px, m + t * (1 - min(abs(px) / w, .995) ** 2) ** (1 / n), z]
    elif view == 'S': py, z = (x - 75) * s_ + FRONT, CROWN - (y - 80) * s_; w, a, b, n, m = section(z); n, t = (n, m - a) if py < m else (2.25, b - m); p = [w * (1 - min(abs(py - m) / t, .995) ** n) ** .5, py, z]
    else: p = [(x - 360) * .00039, .066 - (y - 90) * .000286, CROWN]; p[2] = next(z for z in np.linspace(CROWN, 1.6, 400) if (lambda w, a, b, n, m: (p[0] / max(w, 1e-6)) ** 2 + ((p[1] - m) / max(b - m if p[1] > m else m - a, 1e-6)) ** 2 < 1)(*section(z)))
    return unit(np.array(p) - C)


# Charts are flat maps of directions about an axis (u and v in radians), so that lines keep their width. Those of the middle count v from 10: the left half is the right one mirrored.
at = lambda deg, up=0: np.array([np.sin(np.radians(deg)) * np.cos(np.radians(up)), -np.cos(np.radians(deg)) * np.cos(np.radians(up)), np.sin(np.radians(up))])
def frame(a): right = unit(np.cross(a, [0, 0, 1.])); return a, right, np.cross(right, a)
AXES = {'mid': (at(0), np.array([1., 0, 0]), np.array([0, 0, 1.])), 'side': frame(at(68, 5)), 'back': (at(180), np.array([1., 0, 0]), np.array([0, 0, 1.])), 'top': (np.array([0, 0, 1.]), np.array([1., 0, 0]), np.array([0, 1., 0]))}
MIDDLE = 'mid', 'back', 'top'; BALL = .115
TILES = {'side': ((4, 470, 600, 550), (-1.55, 1.45), (-1.30, 1.45)), 'mid': ((610, 470, 410, 550), (0, 1.55), (8.90, 10.98)), 'back': ((4, 4, 320, 460), (0, 1.35), (8.95, 10.95)), 'top': ((330, 4, 170, 460), (0, .85), (8.55, 11.15)),
         'ear': ((506, 244, 220, 220), (-.048, .048), (-.048, .048)), 'shell': ((506, 4, 230, 230), (0, 1), (0, 1))}
SCALE = {'side': (BALL, BALL), 'mid': (BALL, BALL), 'back': (BALL, BALL), 'top': (BALL, BALL), 'ear': (1, 1), 'shell': (.1, .1)}


def chart(name, d):
    a, e, g = AXES[name]; r = np.arccos(np.clip(d @ a, -1, 1)); k = r / max(np.sin(r), 1e-6); return float(d @ e * k), float(d @ g * k + 10 * (name in MIDDLE))


def traced(name, text):
    """'F 430 385 470 365 S 405 178' and so on, as an outline on a chart."""
    out, view, nums = [], '', []
    for w in text.split():
        if w in 'FSBT': view = w; continue
        nums.append(float(w))
        if len(nums) == 2: out.append(chart(name, seen(view, *nums))); nums = []
    return out


# chart, outline, finish, metres above the shell, millimetres of gold all round, and stretches of it (first point, last point, millimetres)
DRAWN = [
    ('mid', 'F 430 462 470 455 510 412 600 372 S 330 364 394 392 390 446 340 494 F 650 545 598 605 552 735 520 812 470 815 430 815', DARK * .6, .0020, 0, []),  # visor
    ('top', 'F 430 374 462 366 492 318 500 296 520 220 552 130 578 62 T 482 330 B 488 190 478 305 408 308', DARK * 1.25, .0016, 0, []),
    ('mid', 'F 430 384 458 380 482 354 508 306 522 300 508 424 490 450 462 473 430 477', WHITE, .0085, 0, [(0, 3, 3.4)]),
    ('side', 'F 526 299 560 284 590 270 612 235 628 205 S 345 196 405 168 480 146 570 148 624 172 656 214 648 250 625 262 545 285 500 318 462 365 400 380 F 690 347 600 384 510 424', WHITE * .94, .0070, 0, [(0, 13, 4.4), (14, 16, 3)]),
    ('side', 'S 348 356 394 296 455 256 530 236 606 226 616 246 545 268 500 300 455 346 400 368', PALE, .0100, 0, [(4, 7, 3)]),
    ('side', 'S 463 433 398 442 340 490 270 535 F 585 606 562 680 543 740 514 836 S 205 800 245 700 285 640 325 592 380 542 460 490', WHITE * .74, .0070, 0, [(1, 7, 2.8)]),
    ('side', 'F 506 852 592 772 604 782 592 850 502 926 512 872', GREY, .0095, 2.2, []),
    ('mid', 'F 430 803 462 803 468 832 430 832', PALE, .0085, 0, []), ('mid', 'F 430 838 470 838 480 870 462 912 430 914', PLATE, .0080, 0, []), ('side', 'F 478 842 500 858 504 880 494 922 470 912 486 872', PLATE, .0060, 0, []),
    ('side', 'S 335 612 400 548 470 502 498 545 478 598 400 648 332 640', PLATE, .0040, 0, []), ('side', 'S 258 705 298 652 382 660 368 720 322 754 272 748', PLATE, .0040, 0, []), ('side', 'S 214 812 308 768 326 782 326 832 214 872', PLATE, .0050, 0, []),
    ('side', 'S 472 388 536 324 560 350 532 400 520 470 480 484 466 440', PLATE * .7, .0050, 0, []),
    ('side', 'S 334 766 390 724 392 676 490 594 532 622 608 600 590 662 548 722 432 748 350 822 338 822', PALE, .0080, 3, []),
    ('side', 'S 616 612 690 556 746 512 752 600 732 648 690 680 612 690 600 660', PLATE, .0050, 0, [(0, 2, 2)]),
    ('back', 'B 486 322 524 285 560 235 592 198 622 236 642 300 632 332 604 356 572 402 502 450 488 442', WHITE * .92, .0100, 3, []),
    ('back', 'B 408 320 478 320 472 416 440 450 408 458', PLATE, .0070, 3, []), ('back', 'B 408 236 458 240 472 312 408 312', TAN * .8, .0045, 1.8, []), ('back', 'B 408 338 434 338 431 386 408 389', PALE, .0082, 0, []), ('back', 'B 408 464 440 460 476 432 480 690 464 714 408 716', DARK * 1.3, .0040, 0, []), ('back', 'B 488 458 520 464 528 640 516 704 492 690', TAN * .7, .0055, 0, []),
    ('back', 'B 408 704 476 704 462 826 408 828', PLATE, .0070, 2.6, []), ('back', 'B 658 334 694 350 690 430 622 488 588 520 542 556 532 472 582 410 612 364', PLATE, .0045, 0, []),
    ('back', 'B 694 456 704 560 644 640 566 674 546 660 602 560 642 502', PALE, .0065, 0, [(3, 6, 2.6)]), ('back', 'B 552 692 664 646 668 740 572 778 532 730', PLATE, .0040, 0, []), ('back', 'B 552 790 624 784 650 850 548 862', PLATE, .0045, 1.6, [])]
oval = lambda a, b, n=24: [(a * np.sin(t), b * np.cos(t)) for t in np.linspace(0, 2 * np.pi, n, endpoint=False)]
PLATES = {k: [] for k in TILES}; EDGES = {k: [] for k in TILES}
for name, text, finish, up, rim, parts in DRAWN:
    line = traced(name, text); PLATES[name].append((line, finish, up, rim)); EDGES[name] += [((line + line)[a:b + 1], w * .001) for a, b, w in parts]
PLATES['ear'] = [(oval(.034, .042), PLATE, .0035, 0), (oval(.0290, .0360), GOLD, .0085, 0), (oval(.0250, .0315), GREY, .0095, 0)]
SCORES = {'side': [traced('side', t) for t in ('S 330 362 385 290 440 248 520 222 612 218', 'S 430 688 470 682 532 622', 'S 400 690 440 745')], 'back': [traced('back', t) for t in ('B 600 560 690 560', 'B 412 640 478 640', 'B 590 520 560 440', 'B 620 330 540 392')],
              'top': [traced('top', 'B 408 200 480 200')], 'ear': [oval(.0195, .0255) + [(0, .0255)]]}
LIGHTS = {'top': [traced('top', 'T 360 418 374 428 372 480 361 548') + [(-u, v) for u, v in traced('top', 'T 361 548 372 480 374 428')], traced('top', 'T 360 612 372 620 372 636 360 644') + [(-u, v) for u, v in traced('top', 'T 372 636 372 620')]],
              'back': [traced('back', t) for t in ('B 398 545 418 545 418 562 398 562', 'B 394 634 408 606 422 634', 'B 380 744 436 744 456 740 440 764 408 774 380 766')]}
EYE = {k: whole(traced('mid', t)) for k, t in {'zone': 'F 430 470 478 446 510 420 600 380 S 325 376 376 404 330 462 F 655 512 590 535 520 520 478 540 452 610 430 690', 'slit': 'F 498 468 540 437 S 252 393 253 412 F 604 459 545 484 504 487', 'vee': 'F 430 490 490 466 466 506 446 560 436 604 430 608', 'line': 'F 430 600 440 600 434 690 430 692'}.items()}


# facets: how much lighter or darker each is than its plate (or a tint), and the ridges between them
TONE = {k: [(traced(k, t), tone) for t, tone in v] for k, v in {
    'side': [('F 505 330 575 312 640 268 712 330 690 352 600 390 500 430', .70), ('S 325 345 390 285 450 243 520 216 612 212 624 186 520 188 400 212 300 284 225 345', .84), ('F 528 296 575 308 640 268 628 205 592 268', .90), ('S 232 342 300 284 400 212 345 196 F 628 205 640 268 704 336', .74),
             ('F 585 598 640 545 S 300 560 285 640 205 810 F 510 840 540 740 560 680', .80), ('S 392 676 490 594 530 624 470 682 430 690', (1.10, .90, .62)), ('S 432 690 470 684 532 624 608 600 590 662 560 690', 1.22)],
    'mid': [('F 478 340 508 306 522 300 508 424 490 450 470 470', .80)], 'back': [('B 560 235 592 198 642 300 604 356 572 402', .82), ('B 600 560 700 560 644 640 566 674', .80)]}.items()}
RIDGES = {k: [traced(k, t) for t in v] for k, v in {
    'side': ['F 520 322 575 310 640 268', 'F 640 268 700 334', 'S 232 342 300 284 400 212 520 188 616 186', 'S 292 560 330 520 440 450', 'S 292 560 262 640 205 760', 'S 432 690 470 684 532 624'],
    'mid': ['F 484 356 474 462'], 'back': ['B 560 240 572 398', 'B 602 560 700 560']}.items()}


def tile(name):
    """The picture of one chart: colour, metal, roughness, height and light."""
    (_, _, w, h), (u0, u1), (v0, v1) = TILES[name]; su, sv = SCALE[name]; u, v = np.meshgrid(np.linspace(u0, u1, w) * su, np.linspace(v0, v1, h) * sv); on_ = lambda line: [(p * su, q * sv) for p, q in line]
    c = DARK * np.ones((h, w, 1)); metal, rough, high, glow = np.full((h, w), .95), np.full((h, w), .4), np.zeros((h, w)), np.zeros((h, w, 3))
    brush = np.sin(u * 95 + v * 60) + .5 * np.sin(v * 210 - u * 130)
    for line, paint, up, rim in PLATES[name]:
        d = far(u, v, on_(whole(line))); on = step(d, -.0018, -.0012); gold = (1 - step(d, rim * .001 - .0004, rim * .001 + .0004)) if rim else 0 * d; dark = paint.mean() < .4
        shade = (.84 + .16 * step(d, .002, .020)) * (1 - .55 * np.exp(-((d - rim * .001 - .0008) / .0007) ** 2) * (rim > 0)) * (1 + .035 * brush)
        k = paint * shade[..., None] * (1 - gold[..., None]) + GOLD * (.92 + .16 * step(d, 0, .004))[..., None] * gold[..., None]
        worn = np.exp(-((d - .0006) / .0009) ** 2) * (.16 if dark else .12) * (1 - gold); k = k + worn[..., None]  # edges rubbed bright
        c = c * (1 - on[..., None]) + k * on[..., None]; rough = rough * (1 - on) + on * ((.40 if dark else .27) - .03 * gold); high = high * (1 - on) + on * .16 * gold
    for line in SCORES.get(name, []):
        d = far(u, v, on_(line), False); cut = np.exp(-(d / .0008) ** 2); lip = np.exp(-((d - .0020) / .0008) ** 2); c = c * (1 - .72 * cut[..., None]) + .05 * lip[..., None]; high -= .15 * cut
    for line in LIGHTS.get(name, []):
        d = far(u, v, on_(line)); frame = step(d, -.0028, -.0018); lit = step(d, -.0004, .0006)[..., None]; hot = BLUE + (1 - BLUE) * .55 * step(d, .001, .006)[..., None]
        c = c * (1 - .85 * frame[..., None]); c = c * (1 - lit) + hot * lit; glow = glow * (1 - lit) + hot * lit; metal = metal * (1 - lit[..., 0]); high -= .12 * frame
    for line, k in TONE.get(name, []): c = c * (1 - (1 - np.array(k)) * (step(far(u, v, on_(line)), -.0004, .0008) * (c.mean(2) > .25))[..., None])
    for line in RIDGES.get(name, []): d = far(u, v, on_(line), False); high += .5 * np.clip(1 - d / .010, 0, 1); c = c + .05 * np.exp(-(d / .0007) ** 2)[..., None]
    rough = np.where(c.min(2) > .22, np.maximum(rough, .38), rough)  # satin rather than chrome, on a thing so round
    for line, wide in EDGES[name]: on = step(wide - far(u, v, on_(line), False), -.0004, .0004); c = c * (1 - on[..., None]) + GOLD * 1.22 * on[..., None]; high = high + .16 * on; rough = rough * (1 - on) + .30 * on
    if name == 'mid':  # his eyes: hot slits in deep blue glass, running together into the line down the middle
        d = {k: far(u, v, on_(line)) for k, line in EYE.items()}; glassy = far(u, v, on_(whole(PLATES['mid'][0][0]))) > -.0018
        hot = step(d['slit'], -.0010, .0016); vee = step(d['vee'], -.0018, .0012); line = step(d['line'], -.0012, .0006) * .7; deep = step(d['zone'], -.014, .012); halo = np.exp(np.minimum(np.maximum(d['slit'], d['vee']), 0) / .0075)
        g = np.array([.006, .085, .38]) * deep[..., None] ** 1.4 + np.array([.02, .27, .80]) * (halo * deep)[..., None] * .8
        for on, tint in ((line, (.05, .32, .85)), (vee, (.10, .46, .92)), (step(d['vee'], .0002, .0040), (.40, .82, 1.)), (hot, (.24, .62, .98)), (step(d['slit'], .0006, .0034), (.74, .95, 1.))): g = g * (1 - on[..., None]) + np.array(tint) * on[..., None]
        others = np.max([far(u, v, on_(whole(p[0]))) for p in PLATES['mid'][1:]], 0) > -.0018; k = (glassy & ~others)[..., None]
        c = np.where(k, np.clip(c * .7 + g * .3, 0, 1), c); glow = np.where(k, np.clip(g, 0, 1), glow); rough = np.where(k[..., 0], .16, rough); metal = np.where(k[..., 0], .6, metal)
    if name == 'top': halo = np.exp(np.minimum(np.max([far(u, v, on_(line)) for line in LIGHTS['top']], 0), 0) / .0055)[..., None] * [.02, .20, .62]; glow = np.maximum(glow, halo); c = np.maximum(c, halo * .5)
    return np.clip(c, 0, 1), metal, rough, high, glow


def sheet():
    """The one picture of the helmet: colour, height, metal, roughness, light."""
    c = DARK * np.ones((SIZE, SIZE, 1)); metal, rough, high, glow = np.full((SIZE, SIZE), .9), np.full((SIZE, SIZE), .4), np.zeros((SIZE, SIZE)), np.zeros((SIZE, SIZE, 3))
    for name, ((l, d, w, h), _, _) in TILES.items(): i = slice(d, d + h), slice(l, l + w); c[i], metal[i], rough[i], high[i], glow[i] = tile(name)
    return c, high, metal, rough, glow


# ---- shape ---------------------------------------------------------------------------------------
def shell(tree):
    """The distance from C to the helmet's skin in every direction: as drawn, but never nearer than 7 mm to his head."""
    from mathutils import Vector
    A, E = np.linspace(-np.pi, np.pi, 145), np.linspace(-1.45, np.pi / 2, 97); d = np.array([[[np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)] for a in A] for e in E]); r = reach(d); need = np.zeros(r.shape)
    for i in range(len(E)):
        for j in range(len(A)):
            hit = tree.ray_cast(Vector(C + d[i, j] * .4), Vector(-d[i, j]), .4)
            if hit[0] and hit[0][2] > RIM(hit[0][1]) + .004: need[i, j] = .4 - hit[3] + .008
    need = np.maximum(need, need[:, ::-1]); wide = need.copy()
    for _ in range(2): q = np.pad(wide, ((1, 1), (0, 0)), mode='edge'); wide = np.max([q[:-2], q[2:], wide, np.roll(wide, 1, 1), np.roll(wide, -1, 1)], 0)  # room on all sides of an ear
    more = np.maximum(wide - r, 0); more[C[2] + d[..., 2] * r < 1.50] = 0; bulge = more.copy()
    for _ in range(14): q = np.pad(bulge, ((1, 1), (0, 0)), mode='edge'); q = np.concatenate([q[:, -2:-1], q, q[:, 1:2]], 1); bulge = np.maximum((q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]) / 4, more)
    ear = unit(seen('S', 638, 452)); off = np.arccos(np.clip(abs(d[..., 0]) * ear[0] + d[..., 1] * ear[1] + d[..., 2] * ear[2], -1, 1)); r = r + bulge  # and it swells under the ear joints
    r = r + np.clip(.1075 / np.maximum(abs(d[..., 0]), .3) - r, 0, .03) * step(off, .70, .26); print('HELMET bulges', round(float(bulge.max()) * 1000, 1), 'mm at most')
    def dist(v):
        a, e = np.arctan2(v[0], -v[1]), np.arcsin(np.clip(v[2], -1, 1)); x, y = (a + np.pi) / (2 * np.pi) * (len(A) - 1), np.clip((e - E[0]) / (E[-1] - E[0]) * (len(E) - 1), 0, len(E) - 1.001); i, j = int(y), min(int(x), len(A) - 2); y -= i; x -= j
        return (r[i, j] * (1 - x) + r[i, j + 1] * x) * (1 - y) + (r[i + 1, j] * (1 - x) + r[i + 1, j + 1] * x) * y
    return dist


RIM = lambda y: CROWN - (np.interp((y - FRONT) / s_ + 75, [100, 205, 340, 560, 650, 740, 780], [905, 890, 835, 735, 702, 668, 664]) - 80) * s_
def hull(dist, cols=60, rows=22, ball=.079):
    """The shell itself, its rim turned in to a ball about the neck joint: that turns within the collar without ever opening."""
    P, U, F = [], [], []; (l, b, w, h) = TILES['shell'][0]; rings = []
    for a in np.linspace(-np.pi, np.pi, cols + 1):
        way = lambda e: np.array([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)]); lo, hi = -1.4, .4
        for _ in range(30): m = (lo + hi) / 2; p = C + way(m) * dist(way(m)); lo, hi = (m, hi) if p[2] < RIM(p[1]) else (lo, m)
        col = [C + way(e) * (dist(way(e)) - .0012) for e in np.linspace(np.pi / 2, hi, rows)]; edge = col[-1]; tilt = np.radians(-2 - 21 * np.cos(a)); on = lambda t: NECK + ball * np.array([np.sin(a) * np.cos(t), -np.cos(a) * np.cos(t), np.sin(t)])
        low = on(tilt); col += [edge + (low - edge) * .07 - [0, 0, .001], edge + (low - edge) * .5 - [0, 0, .003]] + [on(t) for t in np.linspace(tilt, np.radians(-68), 6)]; rings.append(col)
    n = len(rings[0])
    for j, col in enumerate(rings): P += col; U += [((l + 4 + (w - 8) * j / cols) / SIZE, (b + 4 + (h - 8) * (1 - i / (n - 1))) / SIZE) for i in range(n)]
    for j in range(cols):
        for i in range(n - 1): q = [j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i]; F.append(q if i else q[1:])
    return P, F, U


def slab(name, line, up, base, point, mesh, bevel):
    """One plate: a filled outline, bevelled, with sides that go down into what lies below."""
    from mathutils import Vector
    from mathutils.geometry import delaunay_2d_cdt
    su, sv = SCALE[name]; full = whole(line); p = np.array([(a * su, b * sv) for a, b in full]); q = []; centre = len(full) != len(line)
    for a, b in zip(p, np.roll(p, -1, 0)): k = max(1, int(round(np.linalg.norm(b - a) / mesh))); q += [a + (b - a) * i / k for i in range(k)]
    q = np.array(q)
    if centre:  # the two halves share a picture, so no face may cross the middle
        for i in range(len(q) - 1, -1, -1):
            a, b = q[i], q[(i + 1) % len(q)]
            if a[0] * b[0] < -1e-12: q = np.insert(q, i + 1, a + (b - a) * a[0] / (a[0] - b[0]), 0)
    n = len(q); turn = np.sign(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])); e = np.roll(q, -1, 0) - q; e /= np.linalg.norm(e, axis=1, keepdims=True)
    inn = np.stack([-e[:, 1], e[:, 0]], 1) * turn; mid = inn + np.roll(inn, 1, 0); mid /= np.maximum((mid * mid).sum(1, keepdims=True) / 2, .7); inner = q + mid * bevel
    lo, hi = q.min(0), q.max(0); g = np.stack(np.meshgrid(np.arange(lo[0], hi[0], mesh), np.arange(lo[1], hi[1], mesh)), 2).reshape(-1, 2); g = g[far(g[:, 0], g[:, 1], q) > mesh * .55 + bevel]; hem = [(i, (i + 1) % n) for i in range(n)]
    if centre: g = np.array([*g[abs(g[:, 0]) > mesh * .4], *[(0., y) for y in np.arange(lo[1], hi[1], mesh) if far(np.zeros(1), np.array([y]), q)[0] > mesh * .5 + bevel]]).reshape(-1, 2); i = np.flatnonzero(abs(q[:, 0]) < 1e-9); inner[i, 0] = 0; hem.append((int(i[0]), int(i[-1])))
    V, _, T, *_ = delaunay_2d_cdt([Vector(a) for a in np.concatenate([inner, g])], hem, [], 1, 1e-7); V = np.array([a[:] for a in V])
    P, U, F = [], [], []; (l, d, w, h), (u0, u1), (v0, v1) = TILES[name]
    def add(pts, high):
        s = len(P)
        for a in pts: u, v = a[0] / su, a[1] / sv; P.append(point(u, v, high)[0]); u = abs(u) if v0 > 1 else u; U.append(((l + .5 + (u - u0) / (u1 - u0) * (w - 1)) / SIZE, (d + .5 + (v - v0) / (v1 - v0) * (h - 1)) / SIZE))
        return s
    a, b, c, t = add(q - mid * .0008, base), add(q, up - bevel * .8), add(inner, up), add(V, up)
    for x, y in ((a, b), (b, c)):
        for i in range(n): j = (i + 1) % n; F.append([x + i, x + j, y + j, y + i])
    F += [[t + i for i in f] for f in T]; X = np.array(P)  # and all faces look outwards, on his right side too
    k = T[len(T) // 2]; look = point(*(V[k].mean(0) / [su, sv]))[1]
    if np.cross(X[t + k[1]] - X[t + k[0]], X[t + k[2]] - X[t + k[0]]) @ look < 0: F[2 * n:] = [f[::-1] for f in F[2 * n:]]
    votes = [np.cross(X[f[2]] - X[f[0]], X[f[3]] - X[f[1]]) @ point(*(q[i] / [su, sv]))[1] for i, f in enumerate(F[n:2 * n])]
    if sum(votes) < 0: F[:2 * n] = [f[::-1] for f in F[:2 * n]]
    return P, F, U


def pieces(tree):
    """`tree`: his head with its ears, as a BVH tree. Points, faces and uvs of every piece."""
    dist = shell(tree); out = [hull(dist)]
    for side in (1, -1):
        ear = [C + d * dist(d) for d in [unit(seen('S', 638, 452) + np.array(k)) for k in ((0, 0, 0), (0, -.22, 0), (0, .22, 0), (0, 0, .22), (0, 0, -.22))]]  # its joint lies square on the shell there
        ahead = unit(ear[1] - ear[2]); out_ = unit(np.cross(ear[3] - ear[4], ahead)); out_ = unit(out_ * np.sign(out_[0]) + [1.3, 0, 0]); ahead = unit(ahead - out_ * (ahead @ out_)); up_ = np.cross(ahead, out_); up_ = up_ * np.sign(up_[2]); ear = ear[0] + out_ * ((.1165 - ear[0][0]) / out_[0] - .0085)  # it shows from ahead, but only just
        def on(name):
            if name == 'ear': return lambda u, v, high=0.: ((ear + ahead * u + up_ * v + out_ * high) * [side, 1, 1], out_ * [side, 1, 1])
            a, e, g = AXES[name]
            def point(u, v, high=0.):
                v = v - 10 * (name in MIDDLE); r = max(np.hypot(u, v), 1e-9); d = a * np.cos(r) + (e * u + g * v) * np.sin(r) / r; p = C + d * (dist(d) + high); return p * [side, 1, 1], d * [side, 1, 1]
            return point
        for name, plates in PLATES.items():
            for line, _, up, _ in plates:
                if side < 0 and name in MIDDLE and line[0][0] == 0 == line[-1][0]: continue
                big = up < .003; out.append(slab(name, line, up, -.014 if name == 'ear' and up < .009 else .0055 if name == 'ear' else -.004, on(name), .016 if big else .014, .0006 if big else .0016))
    print('HELMET', sum(len(q) - 2 for _, f, _ in out for q in f), 'triangles'); return [([tuple(map(float, p)) for p in P], F, U) for P, F, U in out]
