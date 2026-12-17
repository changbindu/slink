"""Build the static strike pose from the Cyprus Racer body and face donor GLB."""

import bpy
import math
import os
import sys
from mathutils import Quaternion, Vector


ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SOURCE = os.path.join(ROOT, "src/assets/models/cyprusRacerSource.glb")
FACE_DONOR = os.path.join(ROOT, "src/assets/models/strikeHeadDonor.glb")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUTPUT = os.path.abspath(argv[0] if argv else os.path.join(ROOT, "src/assets/models/staticRattlesnake.glb"))
TEMP_OUTPUT = OUTPUT + ".tmp.glb"
SCALE = 16.0
NECK_RISE = 2.15
FACE_SCALE = 1.10

for path in (SOURCE, FACE_DONOR):
    if not os.path.isfile(path):
        raise SystemExit("Required local model source is missing: " + path)
os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
if os.path.exists(TEMP_OUTPUT):
    os.remove(TEMP_OUTPUT)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SOURCE)
source_objects = list(bpy.context.scene.objects)
body = bpy.data.objects.get("body_sculptPose")
if body is None or body.type != "MESH":
    raise SystemExit("Expected body_sculptPose mesh in Cyprus Racer source")


def object_center(obj):
    points = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    return sum(points, Vector()) / len(points)


eye_l_source = bpy.data.objects.get("eye_sphere_l")
eye_r_source = bpy.data.objects.get("eye_sphere_r")
if eye_l_source is None or eye_r_source is None:
    raise SystemExit("Cyprus Racer source is missing its eye meshes")
source_head = (object_center(eye_l_source) + object_center(eye_r_source)) * 0.5

# Remove the low source eyes; the donor's eyes move with the raised open head.
for obj in list(source_objects):
    if obj.name.lower().startswith("eye") or (obj.name == "Object_4" and obj.type == "MESH" and len(obj.data.vertices) <= 32):
        bpy.data.objects.remove(obj, do_unlink=True)

body = bpy.data.objects["body_sculptPose"]
body.name = "SnakeBody"
body.data.transform(body.matrix_world)
body.matrix_world.identity()
body.data.update()
body_points = [vertex.co for vertex in body.data.vertices]
min_x, max_x = min(p.x for p in body_points), max(p.x for p in body_points)
min_y, max_y = min(p.y for p in body_points), max(p.y for p in body_points)
min_z = min(p.z for p in body_points)
origin = Vector(((min_x + max_x) * 0.5, (min_y + max_y) * 0.5, min_z))
head_base = (source_head - origin) * SCALE

source_material = next((mat for mat in body.data.materials if mat), None)
if source_material is None:
    raise SystemExit("Cyprus Racer body has no material")

for obj in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
    obj.data.transform(obj.matrix_world)
    obj.matrix_world.identity()
    for vertex in obj.data.vertices:
        vertex.co = (vertex.co - origin) * SCALE
    obj.data.update()

# S-curve neck rises from the original head position. Its material comes from
# the Cyprus body so the source scale relief continues into the strike pose.
forward = Vector((-1.0, 0.0, 0.0))
side = Vector((0.0, 1.0, 0.0))
up = Vector((0.0, 0.0, 1.0))
target_head = head_base + up * NECK_RISE
neck_path = [
    head_base - forward * 0.02,
    head_base + up * 0.38 + side * 0.36,
    head_base + up * 0.92 - forward * 0.18 + side * 0.62,
    target_head - up * 0.35 + side * 0.32,
    target_head - forward * 0.06,
]


def make_material(name, color, roughness, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in shader.inputs:
        shader.inputs["Coat Weight"].default_value = coat
        shader.inputs["Coat Roughness"].default_value = 0.24
    return mat


jaw_mat = make_material("Jaw scales", (0.075, 0.070, 0.075), 0.48, 0.06)
mouth_mat = make_material("Mouth interior", (0.045, 0.002, 0.009), 0.44, 0.05)
fang_mat = make_material("Ivory fangs", (0.72, 0.64, 0.48), 0.24, 0.15)
tongue_mat = make_material("Forked red tongue", (0.30, 0.008, 0.035), 0.3, 0.12)
rattle_mat = make_material("Rattle scales", (0.055, 0.05, 0.045), 0.42, 0.08)


def uv_sphere(name, center, scale, material, segments=32, rings=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(material)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def add_tube(name, paths, radii, material, sides=10):
    verts, faces, uvs = [], [], []
    for path_index, path in enumerate(paths):
        points = [Vector(p) for p in path]
        start = len(verts)
        tangents = []
        for i in range(len(points)):
            tangent = points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]
            tangent.normalize()
            tangents.append(tangent)
        normal = tangents[0].cross(Vector((0, 0, 1)))
        if normal.length < 1e-6:
            normal = tangents[0].cross(Vector((0, 1, 0)))
        normal.normalize()
        for i, point in enumerate(points):
            if i:
                normal = tangents[i - 1].rotation_difference(tangents[i]) @ normal
                normal = (normal - tangents[i] * normal.dot(tangents[i])).normalized()
            binormal = tangents[i].cross(normal).normalized()
            taper = 1.0 - 0.98 * i / max(1, len(points) - 1)
            for j in range(sides):
                angle = math.tau * j / sides
                vertex = point + (normal * math.cos(angle) + binormal * math.sin(angle)) * radii[path_index] * taper
                verts.append(tuple(vertex))
                uvs.append((j / sides, i / max(1, len(points) - 1)))
        for i in range(len(points) - 1):
            for j in range(sides):
                a = start + i * sides + j
                b = start + i * sides + (j + 1) % sides
                c = start + (i + 1) * sides + j
                d = start + (i + 1) * sides + (j + 1) % sides
                faces.extend([(a, c, b), (b, c, d)])
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    uv = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        uv.data[loop.index].uv = uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


neck = add_tube("SnakeNeck", [neck_path], [0.29], source_material, sides=24)

# Transform the authored open strike head onto the raised source neck. The
# source's nose points along -X; rotate the donor's -Y forward axis to match.
donor_before = set(bpy.context.scene.objects)
bpy.ops.import_scene.gltf(filepath=FACE_DONOR)
donor_objects = [obj for obj in bpy.context.scene.objects if obj not in donor_before]
donor_head = bpy.data.objects.get("SnakeHead")
if donor_head is None:
    raise SystemExit("strike head donor GLB is missing SnakeHead")
donor_center = object_center(donor_head)
target_head = target_head + forward * 0.08
donor_rotation = Quaternion((0.0, 0.0, 1.0), -math.pi / 2)

for obj in list(donor_objects):
    if obj.name in {"SnakeBody", "Rattle"}:
        bpy.data.objects.remove(obj, do_unlink=True)
        continue
    if obj.type != "MESH":
        continue
    obj.data.transform(obj.matrix_world)
    obj.matrix_world.identity()
    for vertex in obj.data.vertices:
        vertex.co = target_head + (donor_rotation @ (vertex.co - donor_center)) * FACE_SCALE
    obj.data.update()

# A small segmented rattle is placed at the farthest body edge from the head.
tail_vertex = max(
    body.data.vertices,
    key=lambda vertex: (Vector((vertex.co.x, vertex.co.y, 0.0)) - Vector((head_base.x, head_base.y, 0.0))).length,
)
tail = tail_vertex.co.copy()
tail_direction = Vector((tail.x - head_base.x, tail.y - head_base.y, 0.0)).normalized()
rattle_parts = []
for i in range(4):
    center = tail + tail_direction * (i * 0.075)
    radius = 0.085 - i * 0.012
    rattle_parts.append(uv_sphere(f"RattleSegment{i}", center, (radius, radius, radius * 0.82), rattle_mat, 20, 12))

bpy.ops.object.select_all(action="DESELECT")
for obj in rattle_parts:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.select_set(True)
bpy.context.view_layer.objects.active = rattle_parts[0]
bpy.ops.object.join()
bpy.context.object.name = "Rattle"

# Rotate the complete model so its -X strike direction faces Three.js camera +Z.
rotation = Quaternion((0.0, 0.0, 1.0), math.pi / 2).to_matrix().to_4x4()
for obj in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
    obj.data.transform(rotation)
    obj.data.update()

result = bpy.ops.export_scene.gltf(
    filepath=TEMP_OUTPUT,
    export_format="GLB",
    export_yup=True,
    use_selection=False,
)
if "FINISHED" not in result or not os.path.isfile(TEMP_OUTPUT) or os.path.getsize(TEMP_OUTPUT) < 1024:
    if os.path.exists(TEMP_OUTPUT):
        os.remove(TEMP_OUTPUT)
    raise SystemExit("Cyprus integration export failed; final asset was not replaced")
os.replace(TEMP_OUTPUT, OUTPUT)
print("EXPORTED", OUTPUT, "bytes:", os.path.getsize(OUTPUT))
