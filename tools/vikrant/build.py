"""Makes public/models/vikrant.glb, the hero the game bends, from the sculptor's own export (121 MB, not kept here).

  blender -b --factory-startup -P tools/vikrant/build.py -- "<source>.glb" public/models/vikrant.glb

The source has 688 bones. Their weights are gathered onto the joints that src/suits/model.js already moves,
and the body is stood up straight on them, because the game turns every joint from a hanging arm and an upright leg.
"""
import bpy, sys, math, os, tempfile
import numpy as np
from mathutils import Vector, Matrix, kdtree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cowl, ears, face, hair as locks, helmet, hood as cloak, plates, upper

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
import time; began = time.time(); lap = lambda what: print('LAP', what, round(time.time() - began, 1))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
D = bpy.data
rig = D.objects['Arunthayan']
at = lambda n: np.array(rig.matrix_world @ rig.data.bones[n].head_local)

lap('import')
# ---- the joints, in Blender's axes: x to his left, -y ahead, z up ------------------------------
SIDES = (('l', 'L', 1), ('r', 'R', -1))
FINGERS = ('index', 'middle', 'ring', 'pinky')
P, PARENT = {'hips': at('root.x'), 'chest': at('spine_01.x') * .35 + at('spine_02.x') * .65, 'head': at('neck.x') * .35 + at('head.x') * .65}, {'hips': None, 'chest': None, 'head': 'chest'}
for s, n, _ in SIDES:
    P['upperArm' + n], P['foreArm' + n], P['hand' + n] = at('arm.' + s), at('forearm.' + s), at('hand.' + s)
    P['thigh' + n], P['shin' + n], P['foot' + n] = at('thigh.' + s), at('leg.' + s), at('foot.' + s)
    P['fingers' + n] = np.mean([at(f'c_{f}1.{s}') for f in FINGERS], 0)
    P['tips' + n] = np.mean([at(f'c_{f}2.{s}') for f in FINGERS], 0)
    P['thumb' + n] = at('c_thumb2.' + s)
    PARENT.update({'upperArm' + n: 'chest', 'foreArm' + n: 'upperArm' + n, 'hand' + n: 'foreArm' + n, 'fingers' + n: 'hand' + n, 'tips' + n: 'fingers' + n, 'thumb' + n: 'hand' + n,
                   'thigh' + n: None, 'shin' + n: 'thigh' + n, 'foot' + n: 'shin' + n})
ONFACE = {'Body.006', 'Hair.003'}
for k, v in face.MOOD.items():
    key = D.objects['Body.006'].data.shape_keys.key_blocks[k]; key.slider_min = -1; key.value = v
NAMES = list(P)
COL = {n: i for i, n in enumerate(NAMES)}
step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def shares(bone, z):
    """Which joints a bone's pull goes to, for points at height z."""
    one = np.ones_like(z)
    base, _, side = bone.rpartition('.')
    n = {'l': 'L', 'r': 'R'}.get(side)
    if bone.startswith(('DEF', 'head')): return [('head', one)]
    if bone == 'neck.x': t = step(z, 1.50, 1.60); return [('chest', 1 - t), ('head', t)]
    if bone in ('spine_01.x', 'root.x'): t = step(z, 1.09, 1.25); return [('hips', 1 - t), ('chest', t)]
    if bone.startswith('spine') or base == 'shoulder': return [('chest', one)]
    if 'forearm' in base: return [('foreArm' + n, one)]
    if 'arm' in base: return [('upperArm' + n, one)]
    if 'thigh' in base: return [('thigh' + n, one)]
    if 'leg' in base: return [('shin' + n, one)]
    if 'foot' in base or 'toes' in base: return [('foot' + n, one)]
    if 'thumb' in base: return [(('hand' if '1' in base else 'thumb') + n, one)]
    for f in FINGERS:
        if f in base: return [(('hand' if 'base' in base else 'fingers' if '1' in base else 'tips') + n, one)]
    if base == 'hand': return [('hand' + n, one)]
    raise ValueError(bone)


seen = {}


def read(o):
    """World positions as shown (shape keys applied, and the face reshaped) and the weight of every joint."""
    if o.name in seen: return seen[o.name]
    me = o.data
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    if me.shape_keys:
        keys = me.shape_keys.key_blocks
        base = np.empty(co.size); keys[0].data.foreach_get('co', base); base = base.reshape(-1, 3); co = base.copy()
        for k in keys[1:]:
            if k.value: d = np.empty(co.size); k.data.foreach_get('co', d); co += (d.reshape(-1, 3) - base) * k.value
    m = np.array(o.matrix_world); co = co @ m[:3, :3].T + m[:3, 3]
    w = np.zeros((len(co), len(NAMES)))
    raw = {}
    for v in me.vertices:
        for g in v.groups:
            if g.weight > 1e-4: raw.setdefault(g.group, []).append((v.index, g.weight))
    for g, list_ in raw.items():
        i = np.array([a for a, _ in list_]); k = np.array([b for _, b in list_])
        for joint, share in shares(o.vertex_groups[g].name, co[i, 2]): np.add.at(w, (i, COL[joint]), k * share)
    if o.name in ONFACE: co = face.shape(co)
    seen[o.name] = co, w
    return co, w


# ---- standing up straight ----------------------------------------------------------------------
def between(a, b): return np.array(Vector(a).rotation_difference(Vector(b)).to_matrix())
R, Q = {k: np.eye(3) for k in NAMES}, {}
# his build on the sheet against the sculptor's: across, front to back, along; measured on both
BUILD = {'hips': (.90, .98, 1.06), 'chest': (1.10, 1.12, 1.05), 'head': (.86, .86, .86), 'upperArm': (1.10, 1.08, 1.13), 'foreArm': (1.02, 1.02, .98), 'hand': (1.08, 1.08, 1.0),
         'fingers': (1.08, 1.08, 1), 'tips': (1.08, 1.08, 1), 'thumb': (1.08, 1.08, 1), 'thigh': (.99, 1.0, 1.10), 'shin': (1.12, 1.10, 1.09), 'foot': (1.08, 1., 1.)}
for s, n, x in SIDES:
    aim = lambda spread: np.array([x * math.sin(spread), 0, -math.cos(spread)])
    u, f, h = 'upperArm' + n, 'foreArm' + n, 'hand' + n
    R[u] = between(P[f] - P[u], aim(.17))
    R[f] = between(R[u] @ (P[h] - P[f]), aim(.05)) @ R[u]
    R[h] = between(R[f] @ (P['fingers' + n] - P[h]), aim(.03) + np.array([0, -.06, 0])) @ R[f]
    for k in ('fingers', 'tips', 'thumb'): R[k + n] = R[h]
    t, c, a = 'thigh' + n, 'shin' + n, 'foot' + n
    keep = lambda d, spread: np.array([x * math.tan(spread) * -d[2], d[1], d[2]])
    R[t] = between(P[c] - P[t], keep(P[c] - P[t], .075))
    R[c] = between(P[a] - P[c], keep(P[a] - P[c], .045))
    toe = at('toes_01.' + s) - P[a]
    R[a] = np.array(Matrix.Rotation(-x * (math.atan2(abs(toe[0]), -toe[1]) - .1), 3, 'Z'))
for k in NAMES: R[k] = np.diag(BUILD[k.rstrip('LR')]) @ R[k]
for k in NAMES:
    up = PARENT[k]
    Q[k] = P[k].copy() if up is None else Q[up] + R[up] @ (P[k] - P[up])


def stand(co, w):
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    out = np.zeros_like(co)
    for k in NAMES:
        c = w[:, COL[k]]; i = c > 1e-6
        d = (co[i] - P[k]) @ R[k].T
        if k == 'chest': t = step(co[i][:, 2], 1.41, 1.50); d[:, :2] *= (1 - t[:, None] * [.36, .28])  # broad shoulders, but not a broad neck
        out[i] += c[i, None] * (d + Q[k])
    return out


# ---- one new mesh from old ones ----------------------------------------------------------------
new = D.collections.new('out'); bpy.context.scene.collection.children.link(new)


def make(name, sources, material, keep=None, weigh=None, uv=0, place=None):
    """sources: objects. keep(co): which points stay. weigh(co, w): another set of weights. place(co): new UVs per point."""
    V, W, F, U, n = [], [], [], [], 0
    for o, slots in sources:
        me = o.data; co, w = read(o)
        if weigh: w = weigh(co, w)
        good = np.ones(len(co), bool) if keep is None else keep(co)
        layer = me.uv_layers[uv].data if me.uv_layers else None
        painted = place(o, co) if place else None
        for p in me.polygons:
            if (slots and p.material_index not in slots) or not all(good[i] for i in p.vertices): continue
            F.append([i + n for i in p.vertices])
            U += [painted[i] for i in p.vertices] if place else [layer[l].uv[:] for l in p.loop_indices]
        V.append(co); W.append(w); n += len(co)
    V, W = np.concatenate(V), np.concatenate(W)
    used = np.zeros(n, bool); used[np.unique([i for f in F for i in f])] = True
    new_i = np.cumsum(used) - 1
    V, W, F = V[used], W[used], [[int(new_i[i]) for i in f] for f in F]
    # the four strongest pulls, which is all the graphics card takes
    cut = np.sort(W, 1)[:, -4][:, None]; W = np.where(W >= np.maximum(cut, 1e-3), W, 0); W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    me = D.meshes.new(name); me.from_pydata(stand(V, W).tolist(), [], F)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(U, 'f').ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(F))
    me.materials.append(material); me.update()
    o = D.objects.new(name, me); new.objects.link(o)
    for k in NAMES:
        i = np.nonzero(W[:, COL[k]] > 0)[0]; g = o.vertex_groups.new(name=k)
        for a in i: g.add([int(a)], float(W[a, COL[k]]), 'REPLACE')
    return o


def copy(o, name, ratio):
    c = o.copy(); c.data = o.data.copy(); c.name = c.data.name = name; new.objects.link(c); return thin(c, ratio)


def thin(o, ratio):
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply({'object': o}, modifier='d') if bpy.app.version < (4, 0) else apply(o, 'd')
    return o


def apply(o, name):
    with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_apply(modifier=name)


def weld(o, far=1e-5):
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=far); b.to_mesh(o.data); b.free(); return o


# ---- pictures ----------------------------------------------------------------------------------
TMP = tempfile.mkdtemp()


def pixels(name, size=None):
    i = D.images[name].copy()
    if size: i.scale(*size)
    a = np.empty(i.size[0] * i.size[1] * 4, 'f'); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)


def picture(name, a, data=False):
    h, w = a.shape[:2]
    if a.shape[2] == 3: a = np.concatenate([a, np.ones((h, w, 1))], 2)
    i = D.images.new(name, w, h, alpha=True, is_data=data); i.pixels.foreach_set(a.astype('f').ravel())
    i.filepath_raw = f'{TMP}/{name}.png'; i.file_format = 'PNG'; i.save(); return i


def blur(a, r):
    k = np.exp(-np.arange(-3 * r, 3 * r + 1) ** 2 / (2 * r * r)); k /= k.sum(); a = np.asarray(a, 'f')
    for _ in (0, 1):
        p = np.pad(a, ((3 * r, 3 * r), (0, 0)), mode='edge'); a = sum(p[i:i + a.shape[0]] * w for i, w in enumerate(k)).T
    return a


def bumps(height, strength):
    dy, dx = np.gradient(height); n = np.stack([-dx * strength, -dy * strength, np.ones_like(height)], 2)
    return n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5


def material(name, color=None, tint=(1, 1, 1), rough=.6, metal=0., normal=None, glow=None, surface=None, clip=False, sided=False):
    m = D.materials.new(name); m.use_nodes = True; m.use_backface_culling = not sided
    N, L = m.node_tree.nodes, m.node_tree.links; b = next(x for x in N if x.type == 'BSDF_PRINCIPLED')
    def tex(i): t = N.new('ShaderNodeTexImage'); t.image = i; return t
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rough, metal
    b.inputs['Base Color'].default_value = (*tint, 1)
    if color:
        t = tex(color); L.new(t.outputs['Color'], b.inputs['Base Color'])
        if clip:
            r = N.new('ShaderNodeMath'); r.operation = 'GREATER_THAN'; r.inputs[1].default_value = .3
            L.new(t.outputs['Alpha'], r.inputs[0]); L.new(r.outputs[0], b.inputs['Alpha'])
    if normal: t = tex(normal); g = N.new('ShaderNodeNormalMap'); L.new(t.outputs['Color'], g.inputs['Color']); L.new(g.outputs[0], b.inputs['Normal'])
    if glow: t = tex(glow); L.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
    if surface: t = tex(surface); p = N.new('ShaderNodeSeparateColor'); L.new(t.outputs['Color'], p.inputs[0]); L.new(p.outputs[1], b.inputs['Roughness']); L.new(p.outputs[2], b.inputs['Metallic'])
    return m


# the armour is a painting: read off it what glows, what is metal, and where the seams run
paint = pixels('image_7bfe9841', (1024, 1024))[..., :3]
r, g, b = paint[..., 0], paint[..., 1], paint[..., 2]; # where every texel lies on him, and on which limb
suit = D.objects['Body.003']; suitV, suitW = read(suit); keptS = os.path.join(tempfile.gettempdir(), f'vikrant-suit-{os.path.getsize(SRC)}.npy')
if os.path.exists(keptS): lies = np.load(keptS)
else:
    F_ = [list(p.vertices) for p in suit.data.polygons]; U_ = [[suit.data.uv_layers[0].data[l].uv[:] for l in p.loop_indices] for p in suit.data.polygons]
    limb = np.stack([sum(suitW[:, COL[k + n]] for k in ks for n in 'LR') for ks in (['upperArm'], ['hand'], ['fingers', 'tips', 'thumb'])], 1)
    lies = np.nan_to_num(np.concatenate([face.positions(suitV, F_, U_, 1024), face.positions(limb, F_, U_, 1024)], 2), nan=9.); np.save(keptS, lies)
X, Y, Z, armW, handW, fingerW = [np.where(lies[..., 0] < 5, lies[..., i], 0) for i in range(6)]
color, blue, shell, gold, rough, metal, height, shine = upper.paint(paint, X, Y, Z, armW, handW, fingerW, lies[..., 0] < 5, blur)
armour = material('armour', picture('armour', color), normal=picture('armour_n', bumps(height, 5.), True),
                  glow=picture('armour_glow', shine), surface=picture('armour_s', np.stack([np.ones_like(rough), rough, metal], 2), True))

def pixels_of(path):  # top row first
    im = D.images.load(path); out = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(out); return out.reshape(im.size[1], im.size[0], 4)[::-1, :, :3].astype(float)
skinP = pixels('Vikrant_base_color', (2048, 2048))[..., :3]
head = D.objects['Body.006']; m = np.array(head.matrix_world)
flat = np.empty(len(head.data.vertices) * 3); head.data.shape_keys.key_blocks[0].data.foreach_get('co', flat); flat = flat.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
faces = [p for p in head.data.polygons if all(flat[i][2] > 1.5 and abs(flat[i][0]) < .12 for i in p.vertices)]
kept = os.path.join(tempfile.gettempdir(), f'vikrant-face-{os.path.getsize(SRC)}.npy')  # the slowest step, and the same every time
if os.path.exists(kept): where = np.load(kept)
else:
    where = face.positions(flat, [list(p.vertices) for p in faces], [[head.data.uv_layers[0].data[l].uv[:] for l in p.loop_indices] for p in faces], 2048)
    np.save(kept, where)
photo = pixels_of(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'face.png'))
skinP = face.paint(skinP, where, face.shape(where.reshape(-1, 3)).reshape(where.shape), photo, blur)
dull = step(.20 - skinP.mean(2), 0, .08); skin = material('skin', picture('skin', np.clip(skinP, 0, 1)), surface=picture('skin_s', np.stack([np.ones_like(dull), .84 + .16 * dull, dull * 0], 2), True)); next(x for x in skin.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Specular IOR Level'].default_value = .1  # his light is painted on, and shine would make his beard grey
hood = material('hood', None, tint=(.030, .029, .032), rough=.9, sided=True)
strands = pixels('Hair_Depth', (945, 1024)); a = np.clip(strands[..., 3:] * 1.5, 0, 1); tone = .03 + .05 * strands[..., :1]
lash = material('lash', picture('lash', np.concatenate([tone * [1, .84, .72], a], 2)[::2, ::2]), rough=.5, clip=True, sided=True)
iris, wet, dull = face.eye(); eye = material('eye', picture('eye', iris), surface=picture('eye_s', np.stack([np.ones_like(wet), dull, wet], 2), True))

lap('pictures')
c, h, m, k, g = plates.sheet()
steel = material('armour_legs', picture('legs', c), normal=picture('legs_n', bumps(blur(h, 1), 620.), True), glow=picture('legs_glow', g[..., None] * plates.BLUE),
                 surface=picture('legs_s', np.stack([np.ones_like(m), k, m], 2), True))

c, h, m, k, g = upper.sheet()
shields = material('armour_plates', picture('plates', c), normal=picture('plates_n', bumps(blur(h, 1), 5.), True), glow=picture('plates_glow', g[::2, ::2]), surface=picture('plates_s', np.stack([np.ones_like(m), k, m], 2), True))

c, h, m, k, g = helmet.sheet()
visor = material('armour_helmet', picture('helmet', c), normal=picture('helmet_n', bumps(blur(h, 1), 5.), True), glow=picture('helmet_glow', g), surface=picture('helmet_s', np.stack([np.ones_like(m), k, m], 2), True))

c, h = cowl.sheet()
cloth = material('cowl', picture('cowl', c), normal=picture('cowl_n', bumps(blur(h, 1), 2.), True), rough=.92); next(x for x in cloth.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Specular IOR Level'].default_value = .1

# ---- the parts -----------------------------------------------------------------------------------
O = D.objects
body = O['Body.006']; made = []
def raised(o):
    """Lifts the painted plates off the chest, shoulders and forearms, so that they catch the light at their edges."""
    co, w = read(o); me = o.data; tall = blur(np.clip(shell + gold, 0, 1), 5); up = np.zeros(len(co)); n = np.zeros(len(co))
    for l, d in zip(me.loops, me.uv_layers[0].data):
        up[l.vertex_index] = tall[int(min(max(d.uv[1], 0), .999) * 1024), int(min(max(d.uv[0], 0), .999) * 1024)]
    nrm = np.array([v.normal[:] for v in me.vertices]) @ np.array(o.matrix_world)[:3, :3].T
    x, z = abs(co[:, 0]), co[:, 2]; fore = w[:, COL['foreArmL']] + w[:, COL['foreArmR']]
    far = upper.lift(x, z, fore * (1 - w[:, COL['handL']] - w[:, COL['handR']]).clip(0, 1))
    key = {}  # points that lie together move together
    for i, v in enumerate(np.round(co, 5)): key.setdefault(tuple(v), []).append(i)
    for same in key.values():
        d = nrm[same].mean(0); co[same] += d / max(np.linalg.norm(d), 1e-6) * (up[same].mean() * far[same].mean())
    seen[o.name] = co, w
raised(O['Body.003'])
asWas = read(body); seen[body.name] = ears.gone(asWas[0]), asWas[1]  # all else is still measured on the head with its first ears
made.append(weld(make('skin', [(body, None)], skin, keep=lambda c: c[:, 2] > 1.47))); seen[body.name] = asWas


def onhead(co, w): out = np.zeros_like(w); out[:, COL['head']] = 1; return out


def gaze(o, co):
    iris = {i for p in o.data.polygons if p.material_index == 0 for i in p.vertices}
    return face.look(co, list(iris))
for n in ('Tiny Eye 1.033', 'Tiny Eye 1.002'):  # they go along with their lids, but stay round
    co, w = read(O[n]); c = co.mean(0)[None]; seen[n] = co + face.match(c) - c, w
made.append(make('eyes', [(O['Tiny Eye 1.033'], None), (O['Tiny Eye 1.002'], None)], eye, weigh=onhead, place=gaze))
made.append(make('lashes', [(O['Hair.003'], {0})], lash, weigh=onhead))

# the hood is not tied to the skeleton: let it follow the shoulders and head it lies on
bodyV, bodyW = read(body); tree = kdtree.KDTree(len(bodyV))
for i, v in enumerate(bodyV): tree.insert(v, i)
tree.balance()
def follow(co, _):
    w = np.zeros((len(co), len(NAMES)))
    for i, v in enumerate(co):
        for _, k, d in tree.find_n(v, 10): w[i] += bodyW[k] / (d + .01)
    return w / w.sum(1, keepdims=True)
co, w = read(O['Body.003']); collar = step(co[:, 2], 1.42, 1.47)[:, None]  # the collar goes with the neck inside it
seen['Body.003'] = co, w / np.maximum(w.sum(1, keepdims=True), 1e-9) * (1 - collar) + follow(co, w) * collar
for n in 'LR': w = seen['Body.003'][1]; w[:, COL['hips']] += w[:, COL['thigh' + n]]; w[:, COL['thigh' + n]] = 0  # it ends under the belt, which stays with the hips
gloves = seen['Body.003'][1][:, [i for n, i in COL.items() if 'thigh' not in n and n != 'hips' and n[-1:] in 'LR']].sum(1) > .5  # his hands hang below the belt
from mathutils.bvhtree import BVHTree
neckV = BVHTree.FromPolygons([Vector(v) for v in bodyV], [list(p.vertices) for p in body.data.polygons if all(abs(bodyV[i][0]) < .15 and bodyV[i][2] > 1.40 for i in p.vertices)])
ring_ = bodyV[(abs(bodyV[:, 0]) < .08) & (bodyV[:, 2] > 1.44) & (bodyV[:, 2] < 1.60)]; axis = lambda z: float(np.mean([f(ring_[abs(ring_[:, 2] - z) < .012][:, 1]) for f in (np.min, np.max)])) if z < 1.54 else axis(1.539)
bare = upper.bare(neckV, axis)  # without its own neck, which the collar replaces
made.append(weld(make('armour', [(O['Body.003'], None)], armour, keep=lambda c: bare(c) & ((c[:, 2] > .985) | gloves))))
def drape(co, _):
    w = np.zeros((len(co), len(NAMES)))
    for i, v in enumerate(co):
        for _, k, d in tree.find_n(v, 24): w[i] += bodyW[k] / (d + .02)
    return cloak.weigh(w / w.sum(1, keepdims=True), co[:, 2], COL)
big = O['Apricot Pullover Hoodie']; hoodCo, _ = read(big); hoodFaces = [list(p.vertices) for p in big.data.polygons]
def cloth_(name, faces, work):
    me = D.meshes.new('cut'); me.from_pydata(hoodCo.tolist(), [], faces); me.uv_layers.new(name='UVMap'); cut = D.objects.new(name + 'Cut', me); new.objects.link(cut); work(weld(cut))
    o = make(name, [(cut, None)], hood, weigh=drape, place=lambda _, co: np.full((len(co), 2), float(name == 'scarf'))); D.objects.remove(cut); return o  # the game tells them apart by this
upperCloth, scarf = cloak.split(hoodCo, hoodFaces)
upperCloth, scarf = cloth_('hood', upperCloth, lambda o: thin(o, .16)), cloth_('scarf', scarf, lambda o: thin(cloak.hem(o), .4))

# legs, belt and boots, wrapped round the body
def part(name, pieces, weigh, look=None):
    P_, F_, U_ = [], [], []
    for p, f, u in pieces: F_ += [[i + len(P_) for i in q] for q in f]; P_ += p; U_ += u
    me = D.meshes.new(name); me.from_pydata(P_, [], F_); layer = me.uv_layers.new(name='UVMap').data
    for l in me.loops: layer[l.index].uv = U_[l.vertex_index]
    o = make(name, [(D.objects.new(name + '0', me), None)], look or steel, weigh=weigh)
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); b.to_mesh(o.data); b.free(); made.append(o)
import bmesh
lobes = material('ears', picture('ears', ears.paint(pixels_of(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ear.png')), face.sample)[::-1] * [.925, .89, .855]), rough=.84); next(x for x in lobes.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Specular IOR Level'].default_value = .1
part('skinEars', ears.pieces(), onhead, lobes)
legs, boots = [], []
low = bodyV[:, 2].min()
for s_, n, x in SIDES:
    own = [list(p.vertices) for p in body.data.polygons if all(bodyV[i][0] * x > 0 and bodyV[i][2] < 1.02 and abs(bodyV[i][0]) < .33 and bodyW[i][[COL['hand' + n], COL['fingers' + n], COL['tips' + n], COL['thumb' + n], COL['foreArm' + n]]].sum() < .1 for i in p.vertices)]
    near = BVHTree.FromPolygons([Vector(v) for v in bodyV], own); a, k, t = P['foot' + n], P['shin' + n], P['thigh' + n]
    mid = lambda z: [np.interp(z, [a[2], k[2], t[2]], [a[i], k[i], t[i] + (x * .012 if i == 0 else 0)]) for i in (0, 1)] + [z]
    legs.append(plates.tube(near, mid, 'leg', np.linspace(plates.FOOT, plates.TOP, 160), 88, x, .16))
    toe = at('toes_01.' + s_) - a; boots.append(plates.boot(a, (toe[0], toe[1], 0), low, x))
hold = lambda co, _: plates.hold(co, follow(co, _), COL)
part('legs', legs, hold)
part('collar', [upper.collar(neckV, axis)], follow, shields)
def sole(co, w): out = np.zeros_like(w); l = co[:, 0] > 0; out[l, COL['footL']] = 1; out[~l, COL['footR']] = 1; return out
part('boots', boots, sole)
suit = O['Body.003']; co, _ = read(suit); waist = BVHTree.FromPolygons([Vector(v) for v in co], [list(p.vertices) for p in suit.data.polygons if all(abs(co[i][0]) < .24 for i in p.vertices)])
part('belt', [plates.tube(waist, lambda z: [0, -.02, z], 'belt', np.linspace(1.016, 1.108, 14), 96, 1, .3), plates.shorts(bodyV, [list(p.vertices) for p in body.data.polygons], waist)], hold)

co, w = read(suit); *pads, pull = upper.pieces(BVHTree.FromPolygons([Vector(v) for v in co], [list(p.vertices) for p in suit.data.polygons]), NAMES, co, w)
part('plates', [pads], lambda co, _: pull, shields)

# the hood goes round his jaw and the scarf over the hood and the suit
def shape(*names):
    V, F = [], []
    for o in made:
        if o.name in names: F += [[i + len(V) for i in p.vertices] for p in o.data.polygons]; V += [v.co[:] for v in o.data.vertices]
    return V, F
him = shape('skin'); cloak.fit(upperCloth, scarf, him, shape('armour'), shape('armour', 'plates', 'collar'))
with bpy.context.temp_override(object=upperCloth, active_object=upperCloth, selected_objects=[upperCloth, scarf], selected_editable_objects=[upperCloth, scarf]): bpy.ops.object.join()
made.append(upperCloth)

# locks of hair that would come through the hood go away while it is up
cover = BVHTree.FromPolygons([Vector(v) for v in hoodCo], hoodFaces)
centre = Vector((0, -.02, 1.67)); onto, _ = read(body)
scalp = [list(p.vertices) for p in body.data.polygons if all(onto[i][2] > 1.5 and abs(onto[i][0]) < .12 for i in p.vertices)]
skull = BVHTree.FromPolygons([Vector(v) for v in onto], scalp)
part('helmet', helmet.pieces(skull), onhead, visor)  # the game shows it instead of hair and hood
# the stealth hood is made on the finished man, so it is not stood up again: only his soles are not on the floor yet
floor_ = min(v.co.z for m in made if m.name == 'boots' for v in m.data.vertices); wornV, wornF, stand_ = [], [], stand
for m in made:
    if m.name in ('armour', 'plates', 'collar'): wornF += [[i + len(wornV) for i in p.vertices] for p in m.data.polygons]; wornV += [v.co - Vector((0, 0, floor_)) for v in m.data.vertices]
worn = BVHTree.FromPolygons(wornV, wornF); stand = lambda co, w: co
for tail, much in (('', ()), ('_light', (60, 22, True))):
    P_, F_, U_, pull = cowl.pieces(worn, *much); W_ = np.zeros((len(P_), len(NAMES)))
    for k, a in pull.items(): W_[:, COL[k]] = a
    part('cowl' + tail, [([(x, y, z + floor_) for x, y, z in P_], [f[::-1] for f in F_], U_)], lambda co, _: W_, cloth)
stand = stand_
sheet = pixels_of(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hair.png'))
hair = material('hair', picture('hair', locks.paint(onto, scalp, sheet)), rough=1, clip=True, sided=True)
next(x for x in hair.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Specular IOR Level'].default_value = 0  # its shine is painted: grey light stays off black hair
for tail, gap, wide in (('', .0078, .0165), ('_light', .0118, .024)):
    pts, quads, uvs = locks.grow(onto, scalp, gap, wide)
    extra, more, uvs_, own = locks.wisps(bool(tail)); own = np.r_[np.repeat(np.arange(len(pts) // (3 * locks.N)), 3 * locks.N), own + len(pts) // (3 * locks.N)]; lock = np.arange(len(own)) < len(pts)
    quads = quads + [[k + len(pts) for k in f] for f in more]; uvs = uvs + uvs_; pts = np.concatenate([pts, extra])
    out = np.zeros(own.max() + 1, bool); flat = pts.copy()
    for i, v in enumerate(pts):
        d = Vector(v) - centre; hit = cover.ray_cast(centre, d.normalized(), d.length + .011)
        if hit[0] is None: continue
        out[own[i]] = True; bone = skull.ray_cast(centre, d.normalized())  # pressed down by the hood, but not into his head
        flat[i] = centre + d.normalized() * max(hit[3] - .011, min(d.length, bone[3] + .002) if bone[0] else 0)
    me = D.meshes.new('grown'); me.from_pydata(pts.tolist(), [], quads); layer = me.uv_layers.new(name='UVMap').data
    for p in me.polygons:
        for l in p.loop_indices: layer[l].uv = uvs[me.loops[l].vertex_index]
    grown = D.objects.new('grown' + tail, me); through = out[own]
    for name, pick in (('hair', ~through), ('hairFree', through), ('hairHood', through & lock)):  # no fine curls under the hood
        if name == 'hairHood': me.vertices.foreach_set('co', flat.ravel()); seen.pop(grown.name, None)
        o = make(name + tail, [(grown, None)], hair, keep=lambda c: pick, weigh=onhead)
        o.data.normals_split_custom_set_from_vertices([(lambda o_: (o_ + v.normal * (.8 if v.normal.dot(o_) > 0 else -.8)).normalized())((v.co - Vector((0, -.01, 1.66 + Q['head'][2] - P['head'][2]))).normalized()) for v in o.data.vertices]); made.append(o)
    print('LOCKS', len(out), 'under the hood', (~out).mean())

lap('parts')
# ---- a lighter one for devices short of breath ---------------------------------------------------
for o, k in (('armour', .3), ('skin', .3), ('legs', .3), ('boots', .4), ('belt', .4), ('collar', .5), ('plates', .5), ('hood', .4), ('helmet', .5)):
    made.append(copy(D.objects[o] if o in new.objects else next(m for m in made if m.name.startswith(o)), o + '_light', k))

lap('light')
# ---- the skeleton, soles on the floor, and out ---------------------------------------------------
low = min((v.co.z for m in made if m.name.startswith('boots') for v in m.data.vertices))
lift = Vector((0, 0, -low))
for m in made:
    for v in m.data.vertices:
        v.co += lift
        rise, out = min(1, max(0, (v.co.z - 1.595) / .065)), min(1, max(0, (.2 - abs(v.co.x)) / .08))  # head and neck, not the shoulders
        v.co.x *= 1 + .09 * rise * rise * (3 - 2 * rise) * out  # as wide as on his sheet (see match.js)
arm = D.armatures.new('joints'); bones = D.objects.new('joints', arm); new.objects.link(bones)
bpy.context.view_layer.objects.active = bones; bpy.ops.object.mode_set(mode='EDIT')
for k in NAMES: e = arm.edit_bones.new(k); e.head = Vector(Q[k]) + lift; e.tail = e.head + Vector((0, 0, .05))
bpy.ops.object.mode_set(mode='OBJECT')
for m in made: m.parent = bones; m.modifiers.new('a', 'ARMATURE').object = bones
for s, n, _ in SIDES:  # the line across the knuckles, which the fingers fold around
    line = R['hand' + n] @ (at('c_index1.' + s) - at('c_pinky1.' + s)); line /= np.linalg.norm(line); bones['knuckles' + n] = [float(line[0]), float(line[2]), float(-line[1])]
    print('KNUCKLES', n, bones['knuckles' + n][:])
for o in list(D.objects):
    if o.name not in new.objects: D.objects.remove(o)
for m in made: print('PART', m.name, len(m.data.vertices), 'points', sum(len(p.vertices) - 2 for p in m.data.polygons), 'triangles')
for k in NAMES: print('JOINT', k, [round(float(x), 3) for x in Vector(Q[k]) + lift])
bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format='GLB', export_image_format='WEBP', export_image_quality=88, export_animations=False, export_morph=False, export_extras=True, export_vertex_color='NONE', export_yup=True)
print('SIZE', os.path.getsize(OUT))
lap('export')
