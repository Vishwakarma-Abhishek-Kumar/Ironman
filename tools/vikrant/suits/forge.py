"""Armour plates for the suits Vikrant can unlock, fitted on to his body as it is in public/models/vikrant.glb.
A plate is an outline drawn on a part of him unrolled (see Front, Round and Ball), laid on his surface, smoothed,
raised, bevelled and edged. Every piece belongs to one joint and does not bend; src/suits/plates.js hangs it there.
Blender's axes: x his left, -y ahead, z up. Side pieces are drawn for his left and mirrored."""
import bpy, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from mathutils.geometry import delaunay_2d_cdt

HIDE = ('hood', 'cowl', 'hair', 'lash', 'eye')
JOINT = {}


class Body:
    """What the plates lie on: his outside, a surface for every joint."""
    def __init__(self, path, sleek=False):
        """`sleek`: without his silver plates, which are off under the suits of sleek.py: what is left is the muscle."""
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if path.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=path)
        else: bpy.ops.import_scene.gltf(filepath=path)
        rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        for b in rig.data.bones: JOINT[b.name] = np.array(rig.matrix_world @ b.head_local)
        self.trees, self.objects = {}, [o for o in bpy.data.objects]
        pools = {}
        for o in bpy.data.objects:
            if o.type != 'MESH' or o.name.startswith('Icosphere') or '_light' in o.name or any(h in o.name for h in HIDE) or (sleek and o.name in ('plates', 'skinEars')): continue
            names = [g.name for g in o.vertex_groups]; m = o.matrix_world
            at = [m @ v.co for v in o.data.vertices]
            lead = [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else '' for v in o.data.vertices]
            kind = 'helmet' if o.name.startswith('helmet') else 'skin' if o.name.startswith('skin') else 'body'
            for p in o.data.polygons:
                j = lead[p.vertices[0]]
                pools.setdefault('helmet' if kind == 'helmet' else 'face' if kind == 'skin' else j, []).append([at[i] for i in p.vertices])
        for j, polys in pools.items():
            verts = [v for p in polys for v in p]; n, faces = 0, []
            for p in polys: faces.append(range(n, n + len(p))); n += len(p)
            self.trees[j] = BVHTree.FromPolygons(verts, [tuple(f) for f in faces])

    def even(self, name, on, us, vs, rounds=16, grow=.0, loop=True):
        """Casts one smooth surface over what `on` sees, as `name`: plates and lines laid on it lie on the same curve."""
        r, way, at = np.full((len(vs), len(us)), np.nan), np.zeros((len(vs), len(us), 3)), np.zeros((len(vs), len(us), 3))
        for e, v in enumerate(vs):
            for a, u in enumerate(us):
                o, d = [np.array(x, float) for x in on.ray(u, v)]; h = self.hit(on.on, o, d, on.far); at[e, a], way[e, a] = o + d, -d
                if h: r[e, a] = 1 - h
        def near(x):
            up, dn = np.vstack([x[1:], x[-1:]]), np.vstack([x[:1], x[:-1]])
            l, k = (np.roll(x, 1, 1), np.roll(x, -1, 1)) if loop else (np.hstack([x[:, :1], x[:, :-1]]), np.hstack([x[:, 1:], x[:, -1:]]))
            return np.stack([up, dn, l, k])
        for _ in range(400):
            bad = np.isnan(r)
            if not bad.any(): break
            n = near(r); ok = ~np.isnan(n); r = np.where(bad & ok.any(0), np.where(ok, n, 0).sum(0) / np.maximum(ok.sum(0), 1), r)
        raw = r.copy()
        for k in range(rounds):
            r = .4 * r + .6 * near(r).mean(0)
            if k < rounds * .6: r = np.maximum(r, raw - .003)  # not into him
        P = (at + way * (r + grow)[..., None]).reshape(-1, 3); W = len(us)
        F = [[e * W + a, e * W + (a + 1) % W, (e + 1) * W + (a + 1) % W, (e + 1) * W + a] for e in range(len(vs) - 1) for a in range(W if loop else W - 1)]
        self.trees[name] = BVHTree.FromPolygons([tuple(p) for p in P], F); self.evened = getattr(self, 'evened', set()) | {name}

    def planes(self, name, source, c, normals, grow=.0, soft=.0022, step=2.5):
        """A dome cut from flat planes, as `name`: each `(direction, more)` lies against the smooth surface `source`, `grow` + more off it."""
        c = np.array(c, float); us, vs = np.arange(-180, 180, step), np.arange(-62, 90.1, step); u, v = np.radians(np.meshgrid(us, vs))
        d = np.stack([np.sin(u) * np.cos(v), -np.cos(u) * np.cos(v), np.sin(v)], -1).reshape(-1, 3); r = np.array([1 - (self.hit((source,), c + x, -x, .998) or .95) for x in d])
        P = d * r[:, None]; out = []
        for n, more in normals: n = np.array(n, float) / np.linalg.norm(n); h = np.percentile(P @ n, 99) * .97 + grow + more; k = d @ n; out.append(np.where(k > .05, h / np.maximum(k, .05), 9))
        out = np.sort(np.array(out), 0); R = -soft * np.log(np.exp(-(out - out[0]) / soft).sum(0)) + out[0]; P = c + d * R[:, None]; W = len(us)
        F = [[e * W + a, e * W + (a + 1) % W, (e + 1) * W + (a + 1) % W, (e + 1) * W + a] for e in range(len(vs) - 1) for a in range(W)]
        self.trees[name] = BVHTree.FromPolygons([tuple(p) for p in P], F); self.evened.add(name)

    def hit(self, joints, origin, way, far=3):
        best = None
        for j in joints:
            t = self.trees.get(j)
            h = t.ray_cast(Vector(origin), Vector(way), far) if t else (None,) * 4
            if h[0] is not None and (best is None or h[3] < best): best = h[3]
        return best


# ---- where an outline is drawn: each gives, for its two numbers, a ray in from outside --------------
class Front:
    far = 1.02
    """x and z in metres, seen from ahead; or from behind, still with his left as plus."""
    def __init__(self, back=False, on=('chest', 'hips')): self.y, self.on, self.scale = 1 if back else -1, on, (1, 1)
    def ray(self, u, v): return (u, self.y, v), (0, -self.y, 0)

class Round:
    far = .998
    """Round a limb: degrees from the front towards the outside, and z in metres."""
    def __init__(self, a, b, r=.055, on=None): self.a, self.b, self.on, self.scale = JOINT[a], JOINT[b], on or (a,), (math.radians(r), 1)
    def ray(self, u, v):
        k = (v - self.a[2]) / (self.b[2] - self.a[2]); c = self.a + (self.b - self.a) * k; t = math.radians(u)
        d = np.array([math.sin(t), -math.cos(t), 0]); return (c[0] + d[0], c[1] + d[1], v), -d

class Ball:
    far = .998
    """Round a point: degrees from the front towards his left, and degrees up. `steep` shrinks the sideways ones near the top."""
    def __init__(self, c, r, on): self.c, self.on, self.scale = np.array(c), on, (math.radians(r),) * 2
    def ray(self, u, v):
        t, e = math.radians(u), math.radians(v); d = np.array([math.sin(t) * math.cos(e), -math.cos(t) * math.cos(e), math.sin(e)])
        return self.c + d, -d


class Along:
    """Along a foot: degrees round it from the top towards the outside, and y in metres."""
    far = .998
    def __init__(self, x, z, r, on): self.x, self.z, self.on, self.scale = x, z, on, (math.radians(r), 1)
    def ray(self, u, v): t = math.radians(u); d = np.array([math.sin(t), 0, math.cos(t)]); return np.array([self.x, v, self.z]) + d, -d


class Top:
    """From above: x and y in metres. For the crown."""
    far = 1.2
    def __init__(self, on=('helmet',)): self.on, self.scale = on, (1, 1)
    def ray(self, u, v): return (u, v, 2.9), (0, 0, -1)


def dense(line, step):
    out = []
    for a, b in zip(line, np.roll(line, -1, 0)):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step))); out += [a + (b - a) * i / n for i in range(n)]
    return np.array(out)

def area(l): x, y = l.T; return ((x * np.roll(y, -1)) - (np.roll(x, -1) * y)).sum() / 2

def inset(line, d):
    """The outline moved in by d, its corners kept."""
    a, b, c = np.roll(line, 1, 0), line, np.roll(line, -1, 0)
    n1, n2 = [np.stack([-(q - p)[:, 1], (q - p)[:, 0]], 1) for p, q in ((a, b), (b, c))]
    n1, n2 = [n / np.maximum(np.hypot(*n.T)[:, None], 1e-9) for n in (n1, n2)]
    m = n1 + n2; return b + m * (d / np.maximum((m * n1).sum(1), .45))[:, None]

def gap(p, line):
    """How far each point is from the outline; less than 0 outside it."""
    best = np.full(len(p), 9.); inside = np.zeros(len(p), bool)
    for a, b in zip(line, np.roll(line, -1, 0)):
        d = b - a; t = np.clip(((p - a) @ d) / max(d @ d, 1e-12), 0, 1); best = np.minimum(best, np.hypot(*(p - a - t[:, None] * d).T))
        if d[1]: inside ^= ((b[1] > p[:, 1]) != (a[1] > p[:, 1])) & (p[:, 0] < a[0] + (p[:, 1] - a[1]) / d[1] * d[0])
    return np.where(inside, best, -best)


class Suit:
    def __init__(self, body, paint, fine=.0065):
        self.body, self.paint, self.fine = body, paint, fine
        self.parts = {}  # (joint, kind) -> lists of points, faces, colours and the way each piece flies in
        self.count = 0

    def put(self, joint, pts, faces, paints, kind=None, mirror=False):
        """Adds a piece. `paints` names a finish for every face."""
        pts = np.asarray(pts, float); self.count += 1
        if joint == 'head' and getattr(self, 'warp', None): pts = self.warp(pts)
        for side in ((1, -1) if mirror else (1,)):
            p = pts * (side, 1, 1); j = joint if side > 0 else joint[:-1] + 'R' if joint.endswith('L') else joint
            mid = p.mean(0) - JOINT[j]; turn = (math.atan2(mid[0], -mid[1]) / math.tau) % 1
            for f, c in zip(faces, paints):
                k = kind or ('helm' if joint == 'head' else '') + ('glow' if c == 'glow' else 'ice' if c == 'ice' else '') or 'plate'
                part = self.parts.setdefault((j, k), dict(p=[], f=[], c=[], uv=[], of={}))
                ids = []
                for i in (f if side > 0 else f[::-1]):
                    key = (self.count, side, i)
                    if key not in part['of']: part['of'][key] = len(part['p']); part['p'].append(p[i])
                    ids.append(part['of'][key])
                part['f'].append(ids); part['c'].append(self.paint[c] if isinstance(c, str) else [tuple(y) if np.ndim(y) else tuple(min(1, x * y) for x in self.paint[c[0]]) for y in (c[1] if side > 0 else c[1][::-1])] if np.ndim(c[1]) else tuple(min(1, x * c[1]) for x in self.paint[c[0]])); part['uv'].append((turn, (self.count * .381966) % 1))

    def plate(self, joint, on, line, up=.008, main='main', trim='trim', edge=.0055, bevel=.0028, hub=None, peak=.006, ridge=None, mirror=False, smooth=26, lift=0., glow=None, flare=None, kind=None, clear=.0015, groove=.0125, dense_by=1, face=None, proud=.0):
        """`line`: the outline. `hub`: a point, or several, the facets rise to. `ridge`: lines along which it is folded up.
        `glow`: outlines within it that are sunk and lit. `flare`: (direction, metres, from v, to v) bends it away from him."""
        s = np.array(on.scale); L = np.array(line, float) * s
        if area(L) < 0: L = L[::-1]
        if self.fine > .02 and on.on[0] in getattr(self.body, 'evened', ()): up += .0060 if joint == 'upperArmL' else .0035  # few points cut corners: higher, or he shows through
        fine = self.fine * dense_by * (.55 if joint == 'upperArmL' and self.fine > .02 and dense_by == 1 else 1); rim = dense(L, fine)
        loops = [rim, dense(inset(L, bevel), fine)] + ([dense(inset(L, edge), fine), dense(inset(L, edge + .0014), fine)] if trim else [])
        span = math.sqrt(area(L)); lane = []
        if groove and trim and span > .05:
            g0 = min(groove, span * .17); lane = [dense(inset(L, edge + g0), fine), dense(inset(L, edge + g0 + .0011), fine)]; loops += lane
        cuts = [dense(np.array(g, float) * s if area(np.array(g, float) * s) > 0 else (np.array(g, float) * s)[::-1], fine * .7) for g in glow or []]
        cut2 = [inset(c, .0016) for c in cuts]; loops += cuts + cut2
        pts, edges = [], []
        for l in loops:
            n = len(pts); pts += list(l); edges += [(n + i, n + (i + 1) % len(l)) for i in range(len(l))]
        folds = [np.array(r, float) * s for r in ridge or []]
        if face:  # `face`: an outline within it that is cut flat, `proud` of him, with a slope from each of its sides to the rim
            flat = np.array(face, float) * s; flat = flat if area(flat) > 0 else flat[::-1]; ring = dense(flat, fine); n = len(pts); pts += list(ring); edges += [(n + i, n + (i + 1) % len(ring)) for i in range(len(ring))]
            rimmed = loops[3] if trim else loops[1]; spokes = [rimmed[np.argmin(np.hypot(*(rimmed - c).T))] for c in flat]
            for c, e in zip(flat, spokes):
                k = max(1, int(np.hypot(*(e - c)) / fine)); n = len(pts); pts += [c + (e - c) * i / k for i in range(k + 1)]; edges += [(n + i, n + i + 1) for i in range(k)]
        for r in folds:
            for a, b in zip(r, r[1:]):
                k = max(1, int(np.hypot(*(b - a)) / fine)); n = len(pts); pts += [a + (b - a) * i / k for i in range(k + 1)]; edges += [(n + i, n + i + 1) for i in range(k)]
        hubs = [] if hub is None else [np.array(h, float) * s for h in (hub if isinstance(hub[0], (tuple, list)) else [hub])]
        corners = inset(L, edge + .0014 if trim else bevel)
        for h in hubs:
            pts.append(h)
            for c in corners:
                k = max(1, int(np.hypot(*(h - c)) / fine)); n = len(pts); pts += [c + (h - c) * i / k for i in range(1, k)]; edges += [(n + i, n + i + 1) for i in range(k - 2)]
        lo, hi = L.min(0), L.max(0); row = 0; y = lo[1]
        inner = []
        while y < hi[1]:
            x = lo[0] + (row % 2) * fine / 2
            while x < hi[0]: inner.append((x, y)); x += fine
            y += fine * .87; row += 1
        inner = np.array(inner) if inner else np.zeros((0, 2))
        if len(inner):
            inner = inner[gap(inner, L) > (edge + .0014 if trim else bevel) + fine * .45]
            for c in cuts + cut2 + lane: inner = inner[np.abs(gap(inner, c)) > fine * .35] if len(inner) else inner
        pts += list(inner)
        V, _, F, *_ = delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-6)
        q = np.array([tuple(v) for v in V]); F = [f for f in F if len(f) == 3]
        mid = np.array([q[list(f)].mean(0) for f in F]); keep = gap(mid, L) > -1e-7
        F = [f for f, k in zip(F, keep) if k]; mid = mid[keep]
        # on to him
        rays = [on.ray(*(p / s)) for p in q]; O = np.array([r[0] for r in rays], float); D = np.array([r[1] for r in rays], float)
        t = np.array([self.body.hit(on.on, o, d, on.far) or np.nan for o, d in zip(O, D)])
        near = [set() for _ in q]
        for f in F:
            for a in f: near[a].update(f)
        near = [list(n - {i}) for i, n in enumerate(near)]
        for _ in range(200):
            bad = np.isnan(t)
            if not bad.any(): break
            fill = t.copy()
            for i in np.where(bad)[0]:
                g = [t[k] for k in near[i] if not np.isnan(t[k])]
                if g: fill[i] = np.mean(g)
            if np.isnan(fill).sum() == bad.sum(): fill[np.isnan(fill)] = np.nanmean(t) if (~bad).any() else .9; t = fill; break
            t = fill
        raw = t.copy()
        pad = [n or [i] for i, n in enumerate(near)]; most = max(map(len, pad)); N = np.array([(n * most)[:most] for n in pad])
        if on.on[0] in getattr(self.body, 'evened', ()): smooth = 0  # smooth already, and the same under all that lies there
        for _ in range(smooth): t = np.minimum(.5 * t + .5 * t[N].mean(1), raw + .004)  # stays outside him, but for small ridges
        for _ in range(12 if smooth else 0): t = .5 * t + .5 * t[N].mean(1)  # no bumps of his old plates in the shine
        t = t - max(0, np.percentile(t - raw, 92) - .004)
        P = O + D * (t - clear - lift)[:, None]
        # the way it is raised: the surface's own normal, evened out
        nor = np.zeros_like(P)
        for a, b, c in F:
            n = np.cross(P[b] - P[a], P[c] - P[a]); n = n if n @ D[a] < 0 else -n
            for i in (a, b, c): nor[i] += n
        nor /= np.maximum(np.linalg.norm(nor, axis=1), 1e-12)[:, None]
        for _ in range(6 if dense_by == 1 else 2): nor = nor + nor[N].mean(1); nor /= np.maximum(np.linalg.norm(nor, axis=1), 1e-12)[:, None]
        g = gap(q, L); h = np.where(g < bevel * .5, -.004, up)
        if trim: h = np.where(g > edge + .0007, up - .0012, h)
        for hubp in hubs:  # flat facets, from the corners up to the hub
            k = np.zeros(len(q))
            for a, b in zip(corners, np.roll(corners, -1, 0)):
                m = np.array([a - hubp, b - hubp]).T
                if abs(np.linalg.det(m)) < 1e-12: continue
                w = np.linalg.solve(m, (q - hubp).T).T; inside = (w >= -1e-6).all(1) & (w.sum(1) <= 1)
                k[inside] = 1 - w[inside].sum(1)
            h = h + peak * k
        for r in folds:
            d = np.full(len(q), 9.)
            for a, b in zip(r, r[1:]): e = b - a; w = np.clip(((q - a) @ e) / (e @ e), 0, 1); d = np.minimum(d, np.hypot(*(q - a - w[:, None] * e).T))
            h = h + np.where(g > bevel * .5, peak * np.clip(1 - d / .022, 0, 1), 0)
        lit = np.zeros(len(F), bool); dug = np.zeros(len(F), bool)
        if lane: dug = (gap(mid, lane[0]) > 0) & (gap(mid, lane[1]) < 0)
        tone = np.ones(len(F))
        for hubp in hubs:  # every facet takes the light a little differently, as on his own armour
            for i, (a, b) in enumerate(zip(corners, np.roll(corners, -1, 0))):
                m = np.array([a - hubp, b - hubp]).T
                if abs(np.linalg.det(m)) < 1e-12: continue
                w = np.linalg.solve(m, (mid - hubp).T).T; tone[(w >= -1e-6).all(1)] = (1.18, .8, 1.0, .68, 1.1, .86)[i % 6]
        for c, c2 in zip(cuts, cut2):
            h = np.where(gap(q, c2) > -1e-5, h - .0022, h); lit |= gap(mid, c2) > 0
        P = P + nor * h[:, None]
        if flare:
            way, far, v0, v1 = flare; k = np.clip((q[:, 1] / s[1] - v0) / (v1 - v0), 0, 1); P = P + np.array(way, float) * (far * k * k)[:, None]
        if face: P, F, near = self.cut(P, q, F, mid, nor, flat, spokes, rimmed, proud, gap(mid, rimmed) > 0); nor = nor[near]
        gm = gap(mid, L); paints = ['glow' if l else trim if trim and x < edge else 'dark' if d else main if main in ('glow', 'ice') else (main, k) for x, l, d, k in zip(gm, lit, dug, tone)]
        # faces look outwards
        out = []
        for f in F:
            a, b, c = f; n = np.cross(P[b] - P[a], P[c] - P[a]); out.append([a, b, c] if n @ nor[a] > 0 else [a, c, b])
        self.put(joint, P, out, paints, kind, mirror)
        return P

    def cut(self, P, q, F, mid, nor, flat, spokes, rimmed, proud, inside):
        """Makes the middle of a plate one flat face and what is round it slopes, each with edges of its own so that they stay hard."""
        at = lambda c: P[np.argmin(np.hypot(*(q - c).T))]; C = np.array([at(c) for c in flat]); c0 = C.mean(0); n = np.linalg.svd(C - c0)[2][2]
        if n @ nor[np.argmin(np.hypot(*(q - flat.mean(0)).T))] < 0: n = -n
        core = gap(q, flat) > -1e-6; over = ((P[core] - c0) @ n).max() * .55 + proud; P = P.copy(); m = len(flat)
        P[core] += np.outer(over - (P[core] - c0) @ n, n); corner = [C[i] + n * (over - (C[i] - c0) @ n) for i in range(m)]
        sector = np.full(len(F), -1); sector[inside] = -2; sector[gap(mid, flat) > 0] = m
        ends = [at(e) for e in spokes]; E3 = np.array(P); moved = {}
        for i in range(m):
            k = (i + 1) % m; quad = np.array([flat[i], flat[k], spokes[k], spokes[i]])
            a, b = [int(np.argmin(np.hypot(*(rimmed - s).T))) for s in (spokes[i], spokes[k])]; run = [rimmed[j % len(rimmed)] for j in range(a, b + 1 + (len(rimmed) if b < a else 0))]
            zone = np.array([flat[k], flat[i], *run]); zone = zone if area(zone) > 0 else zone[::-1]
            sector[(sector == -2) & (gap(mid, zone) > 0)] = i
            tri = [(flat[i], flat[k], run[len(run) // 2], corner[i], corner[k], None)]; fan = [(flat[i], corner[i])] ; half = len(run) // 2
            tris = [(flat[i], run[j], run[j + 1], corner[i], at(run[j]), at(run[j + 1])) for j in range(half)] + [(flat[i], run[half], flat[k], corner[i], at(run[half]), corner[k])] + [(flat[k], run[j], run[j + 1], corner[k], at(run[j]), at(run[j + 1])) for j in range(half, len(run) - 1)]
            ids = np.where((gap(q, zone) > -1e-6) & ~core)[0]
            for x, y, z, X, Y, Z in tris:
                M = np.array([y - x, z - x]).T
                if abs(np.linalg.det(M)) < 1e-12: continue
                w = np.linalg.solve(M, (q[ids] - x).T).T; ok = (w >= -1e-4).all(1) & (w.sum(1) <= 1.0001)
                for j, (u, v) in zip(ids[ok], w[ok]): E3[j] = X + (Y - X) * u + (Z - X) * v
        on_rim = gap(q, rimmed) < 1e-5; E3[on_rim] = P[on_rim]; sector[sector == -2] = -1
        pts, near, ids, out = [], [], {}, []
        for f, g in zip(F, sector):
            t = []
            for i in f:
                if (g, i) not in ids: ids[g, i] = len(pts); pts.append(E3[i]); near.append(i)
                t.append(ids[g, i])
            out.append(t)
        return np.array(pts), out, np.array(near)

    def glow(self, joint, on, line, up=.01, **k): return self.plate(joint, on, line, up, 'glow', None, hub=None, bevel=k.pop('bevel', .0015), smooth=k.pop('smooth', 14), **k)

    def spike(self, joint, at, tip, wide, thick=None, paint='main', edge=None, bend=(0, 0, 0), sides=6, rings=7, side=(1, 0, 0), shape=None, mirror=False, root=.15, kind=None, sharp=.02):
        """A horn, blade or crystal from `at` to `tip`, `wide` along `side` and `thick` across it, bowed out by `bend`. `shape`: its width along the way."""
        at, tip, bend = [np.array(v, float) for v in (at, tip, bend)]; thick = thick or wide; way = tip - at
        side = np.array(side, float); pts, faces, paints = [], [], []
        shape = shape or [(0, 1), (.35, .92), (1, sharp)]
        ks = np.linspace(0, 1, rings + 1)
        for k in ks:
            c = at + way * k + bend * 4 * k * (1 - k); d = way + bend * 4 * (1 - 2 * k); d /= np.linalg.norm(d)
            u = side - d * (side @ d); u /= np.linalg.norm(u); w = np.cross(d, u); z = np.interp(k, *zip(*shape))
            for i in range(sides): a = math.tau * i / sides; pts.append(c + u * math.cos(a) * wide * z + w * math.sin(a) * thick * z)
        for r in range(rings):
            for i in range(sides):
                a, b = r * sides + i, r * sides + (i + 1) % sides; faces.append([a, b, b + sides, a + sides])
                paints.append(edge if edge and (i in (0, sides - 1, sides // 2, sides // 2 - 1)) and sides >= 8 else paint)
        n = len(pts); pts += [at, pts[-sides:] and np.mean(pts[-sides:], 0)]
        for i in range(sides): faces += [[n, (i + 1) % sides, i], [n + 1, n - sides + i, n - sides + (i + 1) % sides]]; paints += [paint, paint]
        self.put(joint, pts, faces, paints, kind, mirror)

    def slab(self, joint, line, thick, paint='main', trim='trim', edge=.006, mirror=False, kind=None, up=.004, side=None):
        """A free-standing plate: its corners in space, thin, raised in the middle on both faces. Corners go round it once."""
        L = np.array(line, float); c = L.mean(0); _, _, vt = np.linalg.svd(L - c); n = vt[2]
        if side is not None and n @ np.array(side, float) < 0: n = -n
        x, y = vt[0], np.cross(n, vt[0]); off = (L - c) @ n; flat = np.stack([(L - c) @ x, (L - c) @ y], 1)
        if area(flat) < 0: flat, off, L = flat[::-1], off[::-1], L[::-1]
        ins = inset(flat, min(edge, .3 * np.sqrt(area(flat)))); inn = inset(flat, min(edge + .002, .36 * np.sqrt(area(flat))))
        put = lambda f, h: c + f[:, :1] * x + f[:, 1:] * y + (off[:, None] + h) * n
        m = len(L); mid = inn.mean(0)[None]
        pts = np.vstack([put(flat, 0), put(ins, thick / 2), put(inn, thick / 2 - .0012), c + mid @ np.array([x, y]) + n * (off.mean() + thick / 2 + up),
                         put(ins, -thick / 2), put(inn, -thick / 2 + .0012), c + mid @ np.array([x, y]) - n * (off.mean() * -1 + thick / 2 + up)])
        t1, t2 = 3 * m, 5 * m + 1; faces, paints = [], []
        for i in range(m):
            j = (i + 1) % m
            faces += [[i, j, m + j, m + i], [m + i, m + j, 2 * m + j, 2 * m + i], [2 * m + i, 2 * m + j, t1], [j, i, t1 + 1 + i, t1 + 1 + j], [t1 + 1 + j, t1 + 1 + i, t1 + 1 + m + i, t1 + 1 + m + j], [t1 + 1 + m + j, t1 + 1 + m + i, t2]]
            paints += [trim or paint, trim or paint, paint, trim or paint, trim or paint, paint]
        self.put(joint, pts, faces, paints, kind, mirror)

    def shell(self, paint='dark', low=-57, out=.001, c=(0, -.055, 1.765)):
        """All round his head, under the plates: the old helmet with its plates smoothed away."""
        on = Ball(c, .11, ('helmet',)); A, E = 48, 26; r = np.zeros((E + 1, A)); way = np.zeros((E + 1, A, 3))
        for e in range(E + 1):
            for a in range(A):
                o, d = on.ray(a * 360 / A, low + (90 - low) * e / E); h = self.body.hit(on.on, o, d, on.far); r[e, a] = 1 - h if h else np.nan; way[e, a] = -np.array(d)
        r = np.where(np.isnan(r), np.nanmean(r, 1)[:, None], r); r[E] = r[E].mean()
        for _ in range(10):
            up, dn = np.vstack([r[1:], r[-1:]]), np.vstack([r[:1], r[:-1]]); r = (2 * r + np.roll(r, 1, 1) + np.roll(r, -1, 1) + up + dn) / 6; r[E] = r[E].mean()
        pts = (np.array(c) + way * (r + out)[..., None]).reshape(-1, 3); faces = [[e * A + a, e * A + (a + 1) % A, (e + 1) * A + (a + 1) % A, (e + 1) * A + a] for e in range(E) for a in range(A)]
        self.put('head', pts, faces, [paint] * len(faces))

    def ring(self, joint, at, r, tube, paint='trim', flat=1., ahead=(0, -1, 0), sides=8, around=48, kind=None, arcs=((0, 360),), mirror=False):
        at = np.array(at, float); n = np.array(ahead, float); n /= np.linalg.norm(n); u = np.cross(n, (0, 0, 1)); u = u / np.linalg.norm(u) if np.linalg.norm(u) > .1 else np.array([1., 0, 0]); w = np.cross(u, n)
        for a0, a1 in arcs:
            whole = a1 - a0 >= 360; k = max(3, int(around * (a1 - a0) / 360)); pts, faces = [], []
            for i in range(k if whole else k + 1):
                a = math.radians(a0 + (a1 - a0) * i / k); d = u * math.sin(a) + w * math.cos(a); z = 1 if whole else min(1, .15 + 6 * min(i, k - i) / k)
                for s in range(sides): b = math.tau * (s + .5) / sides; pts.append(at + d * (r + tube * z * math.cos(b)) + n * tube * flat * z * math.sin(b))
            for i in range(k if whole else k):
                for s in range(sides): a, b = i * sides + s, i * sides + (s + 1) % sides; c = ((i + 1) % k if whole else i + 1) * sides; faces.append([a, c + s, c + (s + 1) % sides, b])
            if not whole: faces += [list(range(sides)), list(range(k * sides, (k + 1) * sides))[::-1]]
            self.put(joint, pts, faces, [paint] * len(faces), kind, mirror)

    def spill(self, kind, points, faces, reach=.0085):
        """How much of its lines' light falls on every corner: the glow there is round them on the metal."""
        if not hasattr(self, 'tree'):
            lamps = [np.array(d['p'])[f].mean(0) for (j, k), d in self.parts.items() if k.endswith('glow') and 'deep' not in k and 'soft' not in k for f in d['f']]
            self.tree = KDTree(max(1, len(lamps)))
            for i, l in enumerate(lamps): self.tree.insert(l, i)
            self.tree.balance(); self.lamps = len(lamps)
        k = np.array([math.exp(-max(0, self.tree.find(p)[2] - .002) / reach) for p in points]) if self.lamps and not kind.endswith('glow') else np.zeros(len(points))
        return np.array([(k[i], 0) for f in faces for i in f], 'f').ravel()

    def line(self, joint, on, path, wide=.0042, up=.0035, mirror=False, taper=True, **k):
        """A line of light along `path`, `wide` across, drawn to a point at its ends."""
        if len(path) == 2: path = [np.array(path[0]) + (np.array(path[1]) - path[0]) * k for k in (0, .5, 1)]
        s = np.array(on.scale); P = np.array(path, float) * s; d = np.gradient(P, axis=0) if len(P) > 2 else np.repeat((P[1:] - P[:1]), 2, 0)
        for i in range(1, len(P) - 1): a, b = P[i] - P[i - 1], P[i + 1] - P[i]; d[i] = a / np.hypot(*a) + b / np.hypot(*b)
        d /= np.hypot(*d.T)[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1); w = np.full(len(P), wide / 2)
        if taper: w[0] = w[-1] = wide * .16
        self.glow(joint, on, [*((P + n * w[:, None]) / s), *((P - n * w[:, None]) / s)[::-1]], up, bevel=min(.0008, wide * .12), mirror=mirror, smooth=k.pop('smooth', 4), **k)

    def mask(self, paint='main', front=None, low=-60, over=.006, crown=.013, c=(0, -.055, 1.765), around=132, rings=76, carve=None):
        """A close helmet all round his head: his own face, a little evened out, under metal."""
        if carve: around, rings = 184, 108
        on = Ball(c, .11, ('face',)); q = 1 if self.fine < .02 else 2; A, E = around // q, rings // q; r = np.zeros((E + 1, A)); way = np.zeros((E + 1, A, 3)); u = np.zeros((E + 1, A)); v = np.zeros((E + 1, A))
        for e in range(E + 1):
            for a in range(A):
                x = (a / A) * 2 - 1; u[e, a] = 180 * (x * .62 + .38 * x ** 3); v[e, a] = low + (90 - low) * e / E  # closer together over the face
                o, d = on.ray(u[e, a], v[e, a]); h = self.body.hit(on.on, o, d, on.far); r[e, a] = 1 - h if h else np.nan; way[e, a] = -np.array(d)
        for e in range(E + 1):
            ok = ~np.isnan(r[e])
            if ok.any(): r[e] = np.interp(np.arange(A), np.where(ok)[0], r[e][ok], period=A)
            elif e: r[e] = r[e - 1]
        k = np.clip((np.abs(u) - 62) / 22, 0, 1) * np.clip((-22 - v) / 8, 0, 1); r = r * (1 - k) + np.minimum(r, .098) * k  # his jaw, not his neck
        face = np.clip((70 - np.abs(u)) / 28, 0, 1) * np.clip((20 - v) / 12, 0, 1); soft = r.copy()
        for k in range(60 // q):
            up, dn = np.vstack([soft[1:], soft[-1:]]), np.vstack([soft[:1], soft[:-1]]); even = (2 * soft + np.roll(soft, 1, 1) + np.roll(soft, -1, 1) + up + dn) / 6; soft = even if k < 5 // q + 1 else even * (1 - face) + soft * face
        if q > 1: over += .003
        if carve:  # a face of its own, on a smooth head: his own is not there under it (hero.js)
            for k in range(110 // q): soft = (2 * soft + np.roll(soft, 1, 1) + np.roll(soft, -1, 1) + np.vstack([soft[1:], soft[-1:]]) + np.vstack([soft[:1], soft[:-1]])) / 6
            soft = soft + carve(u, v) * np.clip((66 - np.abs(u)) / 10, 0, 1)
        r = soft + over * face + crown * (1 - face); r[E] = r[E].mean()
        pts = (np.array(c) + way * r[..., None]).reshape(-1, 3); faces = [[e * A + a, e * A + (a + 1) % A, (e + 1) * A + (a + 1) % A, (e + 1) * A + a] for e in range(E) for a in range(A)]
        ahead = lambda f: front and abs(u[f[0] // A, f[0] % A]) < 33 and -49 < v[f[0] // A, 0] < 19
        low = np.maximum(np.clip((11 - np.abs(u)) / 4, 0, 1) * np.clip((3 - v) / 5, 0, 1), np.clip((34 - np.abs(u)) / 8, 0, 1) * np.clip((-8 - v) / 6, 0, 1)) * (.006 if front else 0)  # under a face plate, so that his nose does not come through it
        self.put('head', pts - (way * low[..., None]).reshape(-1, 3), faces, [front if ahead(f) else paint for f in faces])
        self.body.trees['mask'] = BVHTree.FromPolygons([tuple(p) for p in pts], faces)  # what the rest of the helmet lies on

    def objects(self, suffix=''):
        """Makes the meshes: one for a joint and a kind."""
        made = []; mats = {k: bpy.data.materials.get(k) or bpy.data.materials.new(k) for k in ('plate', 'glow', 'ice', 'helm', 'helmglow', 'helmice', 'float', 'floatglow', 'deepglow', 'helmdeepglow', 'helmsoftglow', 'fire', 'cloth', 'helmcloth')}
        for (joint, kind), d in self.parts.items():
            me = bpy.data.meshes.new(f'{kind}@{joint}{suffix}'); me.from_pydata(d['p'], [], d['f'])
            near = me.uv_layers.new(name='Spill'); near.data.foreach_set('uv', self.spill(kind, np.array(d['p']), d['f'])); near = None
            col = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); uv = me.uv_layers.new(name='UVMap'); me.uv_layers.active = uv
            c, t = [], []
            for f, cc, tt in zip(d['f'], d['c'], d['uv']): c += [(*x, 1) for x in cc] if isinstance(cc, list) else [(*cc, 1)] * len(f); t += [tt] * len(f)
            col.data.foreach_set('color', np.array(c, 'f').ravel()); uv.data.foreach_set('uv', np.array(t, 'f').ravel())
            me.materials.append(mats[kind]); me.validate()
            me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
            me.set_sharp_from_angle(angle=math.radians(26 if getattr(self.body, 'evened', None) else 13))
            o = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(o); made.append(o)
        return made


def save(path, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
                              export_animations=False, export_skins=False, export_materials='EXPORT', export_tangents=False)


def pack(path, suit_fine, suit_light, sleek=False):
    """The file the game reads (src/suits/plates.js): a line of JSON, then the numbers. Corners that agree are one."""
    import json
    names = list(JOINT); head, blob = dict(joints=names, groups=[], spill=1, sleek=int(sleek)), b''
    for light, objects in ((0, suit_fine), (1, suit_light)):
        kinds = {}
        for o in objects: kinds.setdefault(o.name.split('@')[0], []).append(o)
        for kind, objs in kinds.items():
            rows, n = [], 0
            for o in objs:
                me = o.data; me.calc_loop_triangles(); k = len(me.loops)
                vi = np.empty(k, 'i'); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[vi]
                no = np.empty(k * 3, 'f'); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3)
                c = np.empty(k * 4, 'f'); me.color_attributes[0].data.foreach_get('color_srgb', c); c = c.reshape(-1, 4)[:, :3]; uv = np.empty(k * 2, 'f'); me.uv_layers['UVMap'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); sp = np.empty(k * 2, 'f'); me.uv_layers['Spill'].data.foreach_get('uv', sp); sp = sp.reshape(-1, 2)[:, :1]
                tri = np.empty(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('loops', tri)
                j = np.full((k, 1), names.index(o.name.split('@')[1].split('.')[0].replace('_light', '')))
                p = np.round(co[:, [0, 2, 1]] * (1, 1, -1) * 12000)  # the game's axes: y up, z ahead
                rows.append(np.hstack([p, np.round(no[:, [0, 2, 1]] * (1, 1, -1) * 40) * 3, np.round(c * 255), np.round(uv * 255), np.round(sp * 255), j]).astype('i4')[tri])
            a = np.vstack(rows); u, back = np.unique(a, axis=0, return_inverse=True); back = back.reshape(-1)
            order = np.full(len(u), -1); seen = back[np.sort(np.unique(back, return_index=True)[1])]; order[seen] = np.arange(len(u)); u = u[seen]; back = order[back]
            head['groups'].append(dict(kind=kind, light=light, points=len(u), corners=len(back), at=len(blob)))
            for data in (u[:, :3].astype('<i2'), back.astype('<u4' if len(u) > 65535 else '<u2'), u[:, 3:6].astype('i1'), u[:, 6:9].astype('u1'), u[:, 9:11].astype('u1'), u[:, 11:12].astype('u1'), u[:, 12:].astype('u1')):
                blob += data.tobytes(); blob += b'\0' * (-len(blob) % 4)
    top = json.dumps(head, separators=(',', ':')).encode(); top += b' ' * (-len(top) % 4)
    open(path, 'wb').write(len(top).to_bytes(4, 'little') + top + blob)
