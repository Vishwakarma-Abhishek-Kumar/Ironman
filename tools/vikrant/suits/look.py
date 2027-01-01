"""Dev-only. blender -b -P look.py -- <vikrant.glb> <suit.glb> <out.png> <tint hex dark> <light> [bare]: Vikrant in the suit, four ways round."""
import bpy, os, sys, math
from mathutils import Vector, Matrix
src, suit, out, *rest = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
kept = os.path.join(os.path.dirname(out), 'base.blend')  # the import is slow: kept for the next time
if os.path.exists(kept): bpy.ops.wm.open_mainfile(filepath=kept)
else: bpy.ops.import_scene.gltf(filepath=src); bpy.ops.wm.save_as_mainfile(filepath=kept, compress=False)
base = list(bpy.data.objects)
bare = 'bare' in rest; views = [int(r[4:]) for r in rest if r.startswith('view')] or range(4)
tint = [tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) for h in rest[:3]]
for o in base:
    if o.type == 'MESH': o.hide_render = '_light' in o.name or o.name.startswith(('hood', 'cowl', 'hairHood', 'helmet', 'Ico')) or (not bare and o.name.startswith(('hair', 'skinEars')))
# roughly what the game's repaint does
for m in bpy.data.materials:
    if not m.name.startswith('armour') or not m.use_nodes: continue
    N, K = m.node_tree.nodes, m.node_tree.links; b = next(n for n in N if n.type == 'BSDF_PRINCIPLED'); l = b.inputs['Base Color'].links
    if not l: continue
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = (*tint[0], 1); r.color_ramp.elements[1].color = (*tint[1], 1); r.color_ramp.elements[0].position = .03; r.color_ramp.elements[1].position = .5
    K.new(l[0].from_socket, r.inputs[0]); K.new(r.outputs[0], b.inputs['Base Color'])
    e = b.inputs['Emission Color'].links
    if e: g = N.new('ShaderNodeMix'); g.data_type = 'RGBA'; g.blend_type = 'MULTIPLY'; g.inputs[0].default_value = 1; g.inputs[7].default_value = (*tint[2], 1); bw = N.new('ShaderNodeRGBToBW'); K.new(e[0].from_socket, bw.inputs[0]); K.new(bw.outputs[0], g.inputs[6]); K.new(g.outputs[2], b.inputs['Emission Color'])
bpy.ops.import_scene.gltf(filepath=suit)
for o in bpy.data.objects:
    if o in base or o.type != 'MESH': continue
    kind = o.name.split('@')[0]; o.hide_render = '_light' in o.name or (bare and kind.startswith('helm')); m = o.data.materials[0]
    m.use_nodes = True; N, K = m.node_tree.nodes, m.node_tree.links; N.clear(); b = N.new('ShaderNodeBsdfPrincipled'); u = N.new('ShaderNodeOutputMaterial'); K.new(b.outputs[0], u.inputs[0]); c = N.new('ShaderNodeVertexColor'); c.layer_name = o.data.color_attributes[0].name
    K.new(c.outputs[0], b.inputs['Base Color']); b.inputs['Metallic'].default_value = .6; b.inputs['Roughness'].default_value = .32
    if 'glow' in kind or 'ice' in kind: K.new(c.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.6 if 'glow' in kind else .25
s = bpy.context.scene; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.35, .42, .55, 1)
for p, e, z in (((-2.5, -4, 3.5), 330, 1.5), ((3, -3, 2), 160, 1), ((1, 4, 3.5), 420, 2), ((-4, 1, 1), 120, .5)):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = z; o = bpy.data.objects.new('l', l); o.location = p; o.rotation_euler = (Vector((0, 0, 1.3)) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o)
c = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', c); s.collection.objects.link(cam); s.camera = cam; c.type = 'ORTHO'
s.render.engine = 'BLENDER_EEVEE_NEXT'; s.eevee.taa_render_samples = 8; s.view_settings.view_transform = 'AgX'; s.render.image_settings.file_format = 'JPEG'
for i, (a, z, size, w, h) in enumerate(((0, 1.0, 2.12, 520, 1000), (38, 1.52, 1.0, 1000, 1000), (90, 1.52, 1.0, 1000, 1000), (180, 1.52, 1.0, 1000, 1000))):
    if i not in views: continue
    s.render.resolution_x, s.render.resolution_y = w, h; c.ortho_scale = size if h >= w else size; c.sensor_fit = 'VERTICAL'; a = math.radians(a)
    cam.location = (math.sin(a) * 4, -math.cos(a) * 4, z); cam.rotation_euler = (math.pi / 2, 0, a); s.render.filepath = f'{out}-{i}.jpg'; bpy.ops.render.render(write_still=True)
