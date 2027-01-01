"""Dev-only: the hero as a .blend, which opens at once where his .glb takes seconds to read."""
import bpy, sys
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); bpy.ops.wm.save_as_mainfile(filepath=out)
