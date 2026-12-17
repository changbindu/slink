"""Validate the exported static rattlesnake GLB in Blender."""

import bpy
import math
import os
import sys

REQUIRED_OBJECTS = {
    "SnakeBody",
    "SnakeHead",
    "MouthCavity",
    "LowerJaw",
    "EyeL",
    "EyeR",
    "FangL",
    "FangR",
    "Tongue",
    "Rattle",
}


def fail(message):
    print("VALIDATION FAILED:", message)
    raise SystemExit(1)


argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if not argv:
    fail("expected path to staticRattlesnake.glb after --")

asset_path = os.path.abspath(argv[0])
if not os.path.isfile(asset_path):
    fail("asset does not exist: " + asset_path)

bpy.ops.wm.read_factory_settings(use_empty=True)
result = bpy.ops.import_scene.gltf(filepath=asset_path)
if "FINISHED" not in result:
    fail("Blender did not finish importing the GLB")

objects = {obj.name: obj for obj in bpy.context.scene.objects}
missing = REQUIRED_OBJECTS - objects.keys()
if missing:
    fail("missing named mesh objects: " + ", ".join(sorted(missing)))

for name in sorted(REQUIRED_OBJECTS):
    obj = objects[name]
    if obj.type != "MESH":
        fail(f"{name} is {obj.type}, expected MESH")
    mesh = obj.data
    if len(mesh.vertices) == 0 or len(mesh.polygons) == 0:
        fail(f"{name} has empty geometry")
    if len(mesh.uv_layers) == 0:
        fail(f"{name} has no UV layer")
    for vertex in mesh.vertices:
        if not all(math.isfinite(float(value)) for value in vertex.co):
            fail(f"{name} has non-finite vertex coordinates")
    for polygon in mesh.polygons:
        if not all(math.isfinite(float(value)) for value in polygon.normal):
            fail(f"{name} has non-finite polygon normals")

print("VALIDATED", asset_path, "objects:", len(REQUIRED_OBJECTS))
