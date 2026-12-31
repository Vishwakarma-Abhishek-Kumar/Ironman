"""The plain hood and its scarf, laid on the finished man.

The sculptor made them for his own slimmer man: here the scarf gets back a clean hem, and the cloth goes round the
jaw and the armour instead of through them."""
import bmesh, bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


def split(co, faces):
    """The faces of the hood and those of the scarf. The scarf is the piece that reaches down his chest."""
    _, same = np.unique(np.round(co, 5), axis=0, return_inverse=True); same = same.ravel(); up = np.arange(same.max() + 1)
    def root(a):
        while up[a] != a: up[a] = up[up[a]]; a = up[a]
        return a
    for f in faces:
        for v in f[1:]: up[root(same[v])] = root(same[f[0]])
    piece = np.array([root(a) for a in same]); low = np.full(len(up), 9.); np.minimum.at(low, piece, co[:, 2])
    scarf = low[piece] < 1.40
    return [f for f in faces if not scarf[f[0]]], [f for f in faces if scarf[f[0]]]


def hem(o):
    """A scarf with even edges and round folds: its edge is evened out, then every face is cut in four."""
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5)
    edge = {v: [e.other_vert(v) for e in v.link_edges if e.is_boundary] for v in b.verts if v.is_boundary}
    was = {v: v.co.copy() for v in edge}
    for _ in range(30):
        new = {v: v.co * .5 + (n[0].co + n[1].co) * .25 for v, n in edge.items() if len(n) == 2}
        for v, p in new.items(): v.co = p
    # the cloth next to the edge goes along with it
    gone = {v: v.co - was[v] for v in edge}; ring = set(edge)
    for k in (.6, .3):
        more = {}
        for v in ring:
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in gone: more.setdefault(w, []).append(gone[v])
        for v, d in more.items(): d = sum(d, Vector()) / len(d) * (k / (.6 if k == .3 else 1)); v.co += d; gone[v] = d
        ring = set(more)
    b.to_mesh(o.data); b.free()
    m = o.modifiers.new('s', 'SUBSURF'); m.levels = 1
    with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_apply(modifier='s')
    return o


def clear(o, inner, axis, body=None, suit=None, gap=.006, reach=.022, most=.05):
    """Moves cloth out until it is `gap` clear of what is under it; `inner`, `body` and `suit` are (points, faces).

    From `inner` (his head, or the hood under the scarf) outward is away from `axis`, his middle at a height. From the
    `suit` it is away from the bare `body` of it, not from the plates, whose edges look every way.
    What one point needs, the cloth round it follows, both walls of the hood alike."""
    of_ = lambda x: x and BVHTree.FromPolygons([Vector(v) for v in x[0]], x[1])
    inner, body, suit = of_(inner), of_(body), of_(suit)
    co = np.array([v.co[:] for v in o.data.vertices]); _, at, of = np.unique(np.round(co / .004), axis=0, return_index=True, return_inverse=True); of = of.ravel(); q = co[at]
    tree = KDTree(len(q))
    for i, v in enumerate(q): tree.insert(v, i)
    tree.balance()
    near = [np.array([(k, 1 - (d / reach) ** 2) for _, k, d in tree.find_range(v, reach)]) for v in q]; who = [n[:, 0].astype(int) for n in near]; how = [n[:, 1] + .01 for n in near]
    smooth = lambda x: np.array([(x[k] * f[:, None]).sum(0) / f.sum() for k, f in zip(who, how)])
    def need(tree_, out, most):
        d = [tree_.ray_cast(Vector(v + u * most), Vector(-u), most + gap)[3] for v, u in zip(q, out)]  # from outside back to the cloth
        return np.array([0 if x is None else most + gap - x for x in d])
    def spread(size, out):
        wide = np.zeros_like(q)
        for i, (k, f) in enumerate(zip(who, how)): j = np.argmax(size[k] * f); wide[i] = out[k[j]] * size[k[j]] * min(f[j], 1)
        return smooth(wide)
    out = q - np.array([[0, axis(z), z] for z in q[:, 2]]); out /= np.maximum(np.linalg.norm(out, axis=1), 1e-6)[:, None]
    size = need(inner, out, most); move = spread(size, out); worst = size.max()
    if suit:
        q = q + move; off = np.array([body.find_nearest(Vector(v))[1] for v in q]); off = smooth(off); off /= np.maximum(np.linalg.norm(off, axis=1), 1e-6)[:, None]
        size = need(suit, off, .03); more = spread(size, off); move = move + more; worst = max(worst, size.max())
    o.data.vertices.foreach_set('co', (co + move[of]).ravel()); o.data.update()
    return worst


def weigh(w, z, COL, low=1.47, high=1.54):
    """The cloth goes with the chest up to `low` and with the head from `high`: by height alone, so no fold leaves the one it lies on."""
    up = np.clip((z - low) / (high - low), 0, 1); up = up * up * (3 - 2 * up); w = w.copy()
    for n in 'LR': w[:, COL['chest']] += w[:, COL['upperArm' + n]] * .55; w[:, COL['upperArm' + n]] *= .45
    w[:, COL['chest']] += w[:, COL['head']]; w[:, COL['head']] = 0
    w *= (1 - up)[:, None]; w[:, COL['head']] += up
    return w


def fit(hood, scarf, skin, body, suit):
    """The hood clear of his head, and the scarf clear of the hood and the suit."""
    p = np.array(skin[0]); p = p[np.abs(p[:, 0]) < .09]; z = np.arange(1.50, 1.75, .01)
    mid = [np.mean([f(p[np.abs(p[:, 2] - h) < .015][:, 1]) for f in (np.min, np.max)]) for h in z]; axis = lambda h: float(np.interp(h, z, mid))
    for _ in range(3): size = clear(hood, skin, axis)
    print('HOOD still in his head', round(float(size), 4))
    under = [v.co[:] for v in hood.data.vertices], [list(p.vertices) for p in hood.data.polygons]
    for _ in range(3): clear(scarf, under, axis, body, suit, gap=.004, most=.03)
