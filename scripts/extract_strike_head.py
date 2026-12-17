"""Extract the static strike head/face meshes from a full procedural GLB."""

import bpy
import os
import sys

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(argv) != 2:
    raise SystemExit("usage: blender --background --python scripts/extract_strike_head.py -- input.glb output.glb")

input_path, output_path = map(os.path.abspath, argv)
if not os.path.isfile(input_path):
    raise SystemExit("input GLB is missing: " + input_path)
os.makedirs(os.path.dirname(output_path), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=input_path)

for obj in list(bpy.context.scene.objects):
    if obj.name in {"SnakeBody", "Rattle"}:
        bpy.data.objects.remove(obj, do_unlink=True)

required = {"SnakeHead", "LowerJaw", "MouthCavity", "FangL", "FangR", "Tongue", "EyeL", "EyeR"}
present = {obj.name for obj in bpy.context.scene.objects}
missing = required - present
if missing:
    raise SystemExit("input GLB missing strike-head parts: " + ", ".join(sorted(missing)))

result = bpy.ops.export_scene.gltf(
    filepath=output_path,
    export_format="GLB",
    export_yup=True,
    use_selection=False,
)
if "FINISHED" not in result or not os.path.isfile(output_path) or os.path.getsize(output_path) < 1024:
    raise SystemExit("strike-head GLB export failed")
print("EXPORTED", output_path, "bytes:", os.path.getsize(output_path))
