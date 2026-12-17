"""Validate the Cyprus source asset and the derived static rattlesnake GLB."""

import bpy
import math
import os
import sys

REQUIRED_OBJECTS = {
    "SnakeBody",
    "MouthCavity",
    "LowerJaw",
    "EyeL",
    "EyeR",
    "FangL",
    "FangR",
    "Tongue",
}

FORBIDDEN_OBJECTS = {"SnakeHead", "SnakeNeck"}


def fail(message):
    print("VALIDATION FAILED:", message)
    raise SystemExit(1)


argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if not argv:
    fail("expected path to staticRattlesnake.glb after --")

asset_path = os.path.abspath(argv[0])
if not os.path.isfile(asset_path):
    fail("asset does not exist: " + asset_path)

repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
source_path = os.path.join(repo_root, "src/assets/models/cyprusRacerSource.glb")
if not os.path.isfile(source_path):
    fail("Cyprus Racer source is missing: " + source_path)

bpy.ops.wm.read_factory_settings(use_empty=True)
result = bpy.ops.import_scene.gltf(filepath=source_path)
if "FINISHED" not in result:
    fail("Blender did not finish importing the Cyprus Racer source")

source_body = next(
    (obj for obj in bpy.context.scene.objects if obj.name == "body_sculptPose"),
    None,
)
if source_body is None or source_body.type != "MESH":
    fail("Cyprus source is missing the body_sculptPose mesh")
if len(source_body.data.vertices) < 90_000:
    fail(f"Cyprus source body has too few vertices: {len(source_body.data.vertices)}")
if len(source_body.data.uv_layers) == 0:
    fail("Cyprus source body has no UV layer")
source_has_texture = any(
    node.type == "TEX_IMAGE" and node.image
    for material in source_body.data.materials
    if material and material.use_nodes
    for node in material.node_tree.nodes
)
if not source_has_texture:
    fail("Cyprus source body material has no embedded image texture")
source_vertex_count = len(source_body.data.vertices)

bpy.ops.wm.read_factory_settings(use_empty=True)
result = bpy.ops.import_scene.gltf(filepath=asset_path)
if "FINISHED" not in result:
    fail("Blender did not finish importing the derived GLB")

objects = {obj.name: obj for obj in bpy.context.scene.objects}
missing = REQUIRED_OBJECTS - objects.keys()
if missing:
    fail("missing named mesh objects: " + ", ".join(sorted(missing)))

armatures = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
if not armatures:
    fail("final GLB has no skeletal armature for autonomous animation")
bone_names = {bone.name for bone in armatures[0].data.bones}
body_bone_names = [name for name in bone_names if name.startswith("RigBody_")]
if len(body_bone_names) < 20:
    fail(f"spine rig has too few bones: {len(body_bone_names)}")
for bone_name in ("RigHead", "RigJaw", "RigTongue"):
    if bone_name not in bone_names:
        fail(f"spine rig is missing {bone_name}")
if len(objects["SnakeBody"].vertex_groups) < 20:
    fail("SnakeBody has too few skin weights/vertex groups")
if not any(modifier.type == "ARMATURE" for modifier in objects["SnakeBody"].modifiers):
    fail("SnakeBody is not bound to the armature")
if not any(
    group.name == "RigJaw"
    for group in objects["LowerJaw"].vertex_groups
):
    fail("LowerJaw is not bound to the jaw rig bone")

forbidden = FORBIDDEN_OBJECTS & objects.keys()
if forbidden:
    fail("old self-drawn snake head/neck objects are still present: " + ", ".join(sorted(forbidden)))

source_like_vertices = (
    len(objects["SnakeBody"].data.vertices) + len(objects["LowerJaw"].data.vertices)
)
if source_like_vertices < 75_000:
    fail(
        "final body+jaw does not preserve the high-detail Cyprus mesh "
        f"({source_like_vertices} vertices)"
    )
if len(objects["LowerJaw"].data.vertices) < 2_000:
    fail("final LowerJaw is not the cut source jaw")

for part_name in ("SnakeBody", "LowerJaw"):
    part = objects[part_name]
    part_has_texture = any(
        node.type == "TEX_IMAGE" and node.image
        for material in part.data.materials
        if material and material.use_nodes
        for node in material.node_tree.nodes
    )
    if not part_has_texture:
        fail(f"final {part_name} lost the Cyprus embedded texture maps")
    if not any(
        material and material.name.startswith("snake_uv2_bake")
        for material in part.data.materials
    ):
        fail(f"final {part_name} does not use the Cyprus source material")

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

print(
    "VALIDATED",
    asset_path,
    "objects:",
    len(REQUIRED_OBJECTS),
    "Cyprus source vertices:",
    source_vertex_count,
)
