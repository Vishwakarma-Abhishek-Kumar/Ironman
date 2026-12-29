"""Dev-only: photographs the finished model in Blender beside the character sheet, in its pose and its light.

  blender -b --factory-startup -P tools/vikrant/render.py -- public/models/vikrant.glb <sheet>.png <out folder> head|body
"""
import bpy, sys, math, os
from mathutils import Matrix, Vector
GLB, SHEET, OUT = sys.argv[sys.argv.index("--") + 1:][:3]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB)
S = bpy.context.scene; rig = next(o for o in S.objects if o.type == 'ARMATURE'); rig.animation_data_clear()
for o in S.objects:
    if o.type == 'MESH': o.hide_render = o.name.endswith('_light') or o.name.startswith(('hood', 'hairHood')) or o.parent is None
NEXT = {'upperArm': ['foreArm'], 'foreArm': ['hand'], 'hand': ['fingers', 'thumb'], 'fingers': ['tips'], 'thigh': ['shin'], 'shin': ['foot']}
def below(n): return [n] + [b for k in NEXT.get(n[:-1], []) for b in below(k + n[-1])]  # the file's joints are not tied to each other
def turn(name, x=0, y=0, z=0):  # degrees about the world's axes; -y is ahead, x his left
    b = rig.pose.bones[name]; bpy.context.view_layer.update(); at = b.matrix.translation.copy(); W = rig.matrix_world.to_3x3()
    r = Matrix.Rotation(math.radians(z), 3, 'Z') @ Matrix.Rotation(math.radians(y), 3, 'Y') @ Matrix.Rotation(math.radians(x), 3, 'X'); r = W.inverted() @ r @ W
    M = Matrix.Translation(at) @ r.to_4x4() @ Matrix.Translation(-at); to = {n: M @ rig.pose.bones[n].matrix for n in below(name)}
    for n, m in to.items(): rig.pose.bones[n].matrix = m; bpy.context.view_layer.update()
def stance():
    for n, s in (('L', 1), ('R', -1)):
        turn('upperArm' + n, y=-s * 20, x=6); turn('foreArm' + n, y=s * 14, x=-16)
        turn('thigh' + n, y=-s * 12); turn('foot' + n, y=s * 10, z=s * (6 if n == 'L' else 48))
        ax = Vector((0, 1, 0))
        for f, k in (('fingers', 78), ('tips', 90)): turn(f + n, y=s * k)
        turn('thumb' + n, y=s * 30)
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.035, .037, .048, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .45
# a bright studio that only polished metal sees, as in the game
n, l = w.node_tree.nodes, w.node_tree.links; path, room, mix, co, ramp = n.new('ShaderNodeLightPath'), n.new('ShaderNodeBackground'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeTexCoord'), n.new('ShaderNodeValToRGB')
sep = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Generated'], sep.inputs[0]); l.new(sep.outputs['Z'], ramp.inputs[0]); e = ramp.color_ramp.elements; e[0].position, e[1].position = .30, .72
e[0].color, e[1].color = (.05, .055, .07, 1), (.95, .97, 1, 1); l.new(ramp.outputs[0], room.inputs[0]); room.inputs[1].default_value = .8
l.new(path.outputs['Is Glossy Ray'], mix.inputs[0]); l.new(n['Background'].outputs[0], mix.inputs[1]); l.new(room.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], next(x for x in n if x.type == 'OUTPUT_WORLD').inputs[0])
def lamp(at, to, power, size, color):
    d = bpy.data.lights.new('l', 'AREA'); d.energy, d.size, d.color = power, size, color; o = bpy.data.objects.new('l', d); S.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
lamp((-1.2, -3.2, 3.2), (0, 0, 1.2), 170, 1.6, (1, .95, .9)); lamp((2.6, -1.6, 2.2), (0, 0, 1.1), 60, 1.2, (.9, .93, 1)); lamp((2.2, 2.4, 2.6), (0, 0, 1.3), 200, 1, (.92, .95, 1)); lamp((-2.2, 2.4, 2.6), (0, 0, 1.3), 200, 1, (.92, .95, 1))
lamp((0, -4, .8), (0, 0, .8), 50, 3, (.9, .95, 1))
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.use_denoising = True
S.view_settings.view_transform = 'Standard'; cam.data.sensor_fit = 'VERTICAL'
def shot(name, angle, z, dist, tall, size):
    a = math.radians(angle); cam.location = (math.sin(a) * dist, -math.cos(a) * dist, z); cam.rotation_euler = (math.radians(90), 0, a); cam.data.angle = 2 * math.atan(tall / 2 / dist)
    S.render.resolution_x, S.render.resolution_y = size; S.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True)
E = rig.matrix_world @ rig.pose.bones['head'].head; part = sys.argv[-1]; eye = E.z + .111
if part == 'head': shot('headF', 0, eye - .012, 2.2, .262, (424, 454)); shot('headQ', 38, eye - .012, 2.2, .262, (424, 454))
if part == 'head': sys.exit()
stance()
low = min((o.matrix_world @ v.co).z for o in [x.evaluated_get(bpy.context.evaluated_depsgraph_get()) for x in S.objects if x.name.startswith('boots') and not x.hide_render] for v in o.data.vertices)
for n, a in [('bodyF', 0), ('bodyB', 180), ('bodyS', 90)]: shot(n, a, low + .93, 7, 1.95, (330, 700))
