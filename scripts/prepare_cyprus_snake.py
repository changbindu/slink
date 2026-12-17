"""Build the static strike pose directly from the Cyprus Racer source head/body.

The source body is one connected high-detail mesh with the original head and its
scale texture. The head/neck region is raised along geodesic distances, the
lower jaw is cut from the original head along the mouth line and opened around
its hinge, and only the missing mouth details (cavity, fangs, tongue, dark red
eyes, rattle) are authored procedurally.
"""

import bpy
import bmesh
import heapq
import math
import os
import sys
from mathutils import Matrix, Quaternion, Vector


ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SOURCE = os.path.join(ROOT, "src/assets/models/cyprusRacerSource.glb")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUTPUT = os.path.abspath(argv[0] if argv else os.path.join(ROOT, "src/assets/models/staticRattlesnake.glb"))
TEMP_OUTPUT = OUTPUT + ".tmp.glb"
SCALE = 16.0
HEAD_INNER = 0.045
HEAD_OUTER = 0.15
HEAD_LIFT = 0.135
HEAD_PITCH = math.radians(6.0)
HEAD_RADIUS = 0.036
MOUTH_HINGE_SOURCE = Vector((-0.018, 0.004, 0.0215))
MOUTH_NORMAL_SOURCE = Vector((-0.20, 0.0, -1.0)).normalized()
JAW_OPEN = math.radians(-28.0)

if not os.path.isfile(SOURCE):
    raise SystemExit("Cyprus Racer source is missing: " + SOURCE)
os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
if os.path.exists(TEMP_OUTPUT):
    os.remove(TEMP_OUTPUT)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SOURCE)


def object_center(obj):
    points = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    return sum(points, Vector()) / len(points)


source_objects = list(bpy.context.scene.objects)
body = bpy.data.objects.get("body_sculptPose")
if body is None or body.type != "MESH":
    raise SystemExit("Expected body_sculptPose mesh in Cyprus Racer source")
source_eye_l = bpy.data.objects.get("eye_sphere_l")
source_eye_r = bpy.data.objects.get("eye_sphere_r")
if source_eye_l is None or source_eye_r is None:
    raise SystemExit("Cyprus Racer source is missing its eye meshes")

source_eye_centers = {
    "EyeL": object_center(source_eye_l),
    "EyeR": object_center(source_eye_r),
}
eye_mid = (source_eye_centers["EyeL"] + source_eye_centers["EyeR"]) * 0.5

# Keep only the detailed source body mesh in the working scene.
for obj in source_objects:
    if obj is not body:
        bpy.data.objects.remove(obj, do_unlink=True)

mesh = body.data
mesh.transform(body.matrix_world)
body.matrix_world.identity()
source_material = next((mat for mat in mesh.materials if mat), None)
if source_material is None:
    raise SystemExit("Cyprus Racer body has no material")
mesh.materials.clear()
mesh.materials.append(source_material)

# Weld duplicated UV-seam vertices for topology analysis while preserving each
# loop's UV coordinates. Material/UV data survives bmesh -> mesh round-trips.
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-6)
bm.verts.ensure_lookup_table()
bm.verts.index_update()
bm.faces.ensure_lookup_table()
bm.faces.index_update()

start = min(bm.verts, key=lambda v: (v.co - eye_mid).length)
geo_dist = {start.index: 0.0}
queue = [(0.0, start.index)]
while queue:
    d, idx = heapq.heappop(queue)
    if d != geo_dist.get(idx):
        continue
    vertex = bm.verts[idx]
    for edge in vertex.link_edges:
        other = edge.other_vert(vertex)
        nd = d + (other.co - vertex.co).length
        if nd < geo_dist.get(other.index, 1e9):
            geo_dist[other.index] = nd
            heapq.heappush(queue, (nd, other.index))

geo_layer = bm.verts.layers.float.new("geo")
for vertex in bm.verts:
    vertex[geo_layer] = geo_dist[vertex.index]

# Body arc parameter from the neck base to the tail. Using a second geodesic
# origin just past the cut head gives clean cross-section rings for a spine rig.
neck_candidates = [
    v for v in bm.verts
    if HEAD_RADIUS + 0.002 <= v[geo_layer] <= HEAD_RADIUS + 0.016
]
if not neck_candidates:
    raise SystemExit("Could not locate neck base for the spine rig")
arc_start = max(neck_candidates, key=lambda v: v.co.x)
arc_dist = {arc_start.index: 0.0}
queue = [(0.0, arc_start.index)]
while queue:
    d, idx = heapq.heappop(queue)
    if d != arc_dist.get(idx):
        continue
    vertex = bm.verts[idx]
    for edge in vertex.link_edges:
        other = edge.other_vert(vertex)
        nd = d + (other.co - vertex.co).length
        if nd < arc_dist.get(other.index, 1e9):
            arc_dist[other.index] = nd
            heapq.heappush(queue, (nd, other.index))

arc_layer = bm.verts.layers.float.new("arc")
for vertex in bm.verts:
    vertex[arc_layer] = arc_dist.get(vertex.index, 0.0)

source_head_points = [vertex.co.copy() for vertex in bm.verts if vertex[geo_layer] <= HEAD_RADIUS]
snout_points = [p for p in source_head_points if p.x < -0.043]
if not snout_points:
    raise SystemExit("Could not locate source snout band")
snout_y_center = (min(p.y for p in snout_points) + max(p.y for p in snout_points)) * 0.5

pose_rotation = Quaternion((0.0, 1.0, 0.0), HEAD_PITCH)


def raise_weight(d):
    if d <= HEAD_INNER:
        return 1.0
    if d >= HEAD_OUTER:
        return 0.0
    t = (HEAD_OUTER - d) / (HEAD_OUTER - HEAD_INNER)
    return t * t * (3.0 - 2.0 * t)


def pose_rigid(point):
    return eye_mid + pose_rotation @ (point - eye_mid) + Vector((0.0, 0.0, HEAD_LIFT))


def pose_point(point, d):
    w = raise_weight(d)
    if w <= 0.0:
        return point
    return point.lerp(pose_rigid(point), w)


for vertex in bm.verts:
    vertex.co = pose_point(vertex.co, vertex[geo_layer])
bm.normal_update()

# Cut the mouth line through the source head only. Below the transformed plane
# becomes the open lower jaw; the upper head remains part of SnakeBody.
mouth_plane_point = pose_rigid(MOUTH_HINGE_SOURCE)
mouth_plane_normal = (pose_rotation @ MOUTH_NORMAL_SOURCE).normalized()
head_vertices = [v for v in bm.verts if v[geo_layer] <= HEAD_RADIUS]
head_set = set(head_vertices)
head_edges = [e for e in bm.edges if e.verts[0] in head_set and e.verts[1] in head_set]
head_faces = [f for f in bm.faces if all(v in head_set for v in f.verts)]
if not head_faces:
    raise SystemExit("Could not locate source head faces")
bmesh.ops.bisect_plane(
    bm,
    geom=head_vertices + head_edges + head_faces,
    dist=1e-7,
    plane_co=mouth_plane_point,
    plane_no=mouth_plane_normal,
)

lower_layer = bm.faces.layers.int.new("lower")


def plane_signed(point):
    return (point - mouth_plane_point).dot(mouth_plane_normal)


lower_count = 0
for face in bm.faces:
    if any(v[geo_layer] > HEAD_RADIUS + 1e-6 for v in face.verts):
        continue
    center = face.calc_center_median()
    if center.x >= mouth_plane_point.x - 0.002:
        continue
    if min(plane_signed(v.co) for v in face.verts) >= -1e-5:
        face[lower_layer] = 1
        lower_count += 1
if lower_count < 500:
    raise SystemExit(f"Source jaw cut selected too few faces: {lower_count}")

bm_body = bm.copy()
body_lower = bm_body.faces.layers.int["lower"]
bmesh.ops.delete(
    bm_body,
    geom=[f for f in bm_body.faces if f[body_lower] == 1],
    context="FACES",
)
bm_jaw = bm.copy()
jaw_lower = bm_jaw.faces.layers.int["lower"]
bmesh.ops.delete(
    bm_jaw,
    geom=[f for f in bm_jaw.faces if f[jaw_lower] == 0],
    context="FACES",
)
for part in (bm_body, bm_jaw):
    loose = [v for v in part.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(part, geom=loose, context="VERTS")
bm_body.verts.ensure_lookup_table()
bm_body.verts.index_update()
body_geo_layer = bm_body.verts.layers.float["geo"]
body_arc_layer = bm_body.verts.layers.float["arc"]
body_geo_values = [v[body_geo_layer] for v in bm_body.verts]
body_arc_values = [v[body_arc_layer] for v in bm_body.verts]
bm.free()

jaw_hinge = mouth_plane_point.copy()
jaw_rotation = Quaternion((0.0, 1.0, 0.0), JAW_OPEN)
for vertex in bm_jaw.verts:
    vertex.co = jaw_hinge + jaw_rotation @ (vertex.co - jaw_hinge)

bm_body.to_mesh(mesh)
bm_body.free()
mesh.update()
for polygon in mesh.polygons:
    polygon.use_smooth = True

jaw_mesh = bpy.data.meshes.new("LowerJawMesh")
bm_jaw.to_mesh(jaw_mesh)
bm_jaw.free()
jaw_mesh.materials.append(source_material)
for polygon in jaw_mesh.polygons:
    polygon.material_index = 0
    polygon.use_smooth = True
jaw_mesh.update()
jaw_obj = bpy.data.objects.new("LowerJaw", jaw_mesh)
bpy.context.collection.objects.link(jaw_obj)
body.name = "SnakeBody"

# Center on the floor and scale into the app's world units.
all_points = [vertex.co for vertex in mesh.vertices] + [vertex.co for vertex in jaw_mesh.vertices]
min_x, max_x = min(p.x for p in all_points), max(p.x for p in all_points)
min_y, max_y = min(p.y for p in all_points), max(p.y for p in all_points)
min_z = min(p.z for p in all_points)
origin = Vector(((min_x + max_x) * 0.5, (min_y + max_y) * 0.5, min_z))
for part_mesh in (mesh, jaw_mesh):
    for vertex in part_mesh.vertices:
        vertex.co = (vertex.co - origin) * SCALE
    part_mesh.update()

forward_w = (pose_rotation @ Vector((-1.0, 0.0, 0.0))).normalized()
up_w = (pose_rotation @ Vector((0.0, 0.0, 1.0))).normalized()
side_w = (pose_rotation @ Vector((0.0, 1.0, 0.0))).normalized()
back_w = -forward_w


def src_to_world(point):
    return (pose_rigid(point) - origin) * SCALE


def jaw_to_world(point):
    posed = pose_rigid(point)
    opened = jaw_hinge + jaw_rotation @ (posed - jaw_hinge)
    return (opened - origin) * SCALE


def mouth_plane_z(x):
    # Original source mouth centerline z(x); used to seed source-space details.
    return 0.0215 - 0.20 * (x + 0.018)


def make_material(name, color, roughness, coat=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in shader.inputs:
        shader.inputs["Coat Weight"].default_value = coat
        shader.inputs["Coat Roughness"].default_value = 0.24
    if emission:
        shader.inputs["Emission Color"].default_value = (*emission, 1.0)
        shader.inputs["Emission Strength"].default_value = emission_strength
    return mat


mouth_mat = make_material("Mouth cavity", (0.035, 0.0015, 0.006), 0.42, 0.04)
fang_mat = make_material("Fangs", (0.72, 0.64, 0.48), 0.24, 0.12)
tongue_mat = make_material("Forked tongue", (0.32, 0.008, 0.032), 0.30, 0.10)
eye_mat = make_material("Garnet eyes", (0.13, 0.002, 0.007), 0.17, 0.52, (0.16, 0.001, 0.004), 0.18)
pupil_mat = make_material("Slit pupils", (0.001, 0.001, 0.001), 0.12, 0.36)


def uv_sphere(name, center, scale, material, segments=32, rings=20, rotation_quaternion=None):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, radius=1.0, location=center
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    if rotation_quaternion is not None:
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = rotation_quaternion
    obj.data.materials.append(material)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def add_tube(name, paths, radii, material, sides=10):
    verts, faces, uvs = [], [], []
    for path_index, path in enumerate(paths):
        points = [Vector(p) for p in path]
        start_index = len(verts)
        tangents = []
        for i in range(len(points)):
            tangent = points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]
            tangent.normalize()
            tangents.append(tangent)
        normal = tangents[0].cross(up_w)
        if normal.length < 1e-6:
            normal = tangents[0].cross(side_w)
        normal.normalize()
        for i, point in enumerate(points):
            if i:
                normal = tangents[i - 1].rotation_difference(tangents[i]) @ normal
                normal = (normal - tangents[i] * normal.dot(tangents[i])).normalized()
            binormal = tangents[i].cross(normal).normalized()
            taper = 1.0 - 0.985 * i / max(1, len(points) - 1)
            for j in range(sides):
                angle = math.tau * j / sides
                vertex = (
                    point
                    + (normal * math.cos(angle) + binormal * math.sin(angle))
                    * radii[path_index]
                    * taper
                )
                verts.append(tuple(vertex))
                uvs.append((j / sides, i / max(1, len(points) - 1)))
        for i in range(len(points) - 1):
            for j in range(sides):
                a = start_index + i * sides + j
                b = start_index + i * sides + (j + 1) % sides
                c = start_index + (i + 1) * sides + j
                d = start_index + (i + 1) * sides + (j + 1) % sides
                faces.extend([(a, c, b), (b, c, d)])
    tube_mesh = bpy.data.meshes.new(name + "Mesh")
    tube_mesh.from_pydata(verts, [], faces)
    tube_mesh.materials.append(material)
    tube_mesh.update()
    tube_obj = bpy.data.objects.new(name, tube_mesh)
    bpy.context.collection.objects.link(tube_obj)
    uv_layer = tube_mesh.uv_layers.new(name="UVMap")
    for loop in tube_mesh.loops:
        uv_layer.data[loop.index].uv = uvs[loop.vertex_index]
    for polygon in tube_mesh.polygons:
        polygon.use_smooth = True
    return tube_obj


# Dark mouth cavity recessed inside the opened source jaws.
mouth_world = src_to_world(Vector((-0.034, snout_y_center, 0.0215)))
uv_sphere(
    "MouthCavity",
    mouth_world,
    (0.21, 0.125, 0.045),
    mouth_mat,
    rotation_quaternion=pose_rotation,
)

# Fangs grow downward from the upper source jaw near the snout.
for sign, name in ((-1, "FangL"), (1, "FangR")):
    base_src = Vector(
        (
            -0.050,
            snout_y_center + sign * 0.0035,
            mouth_plane_z(-0.052) + 0.0035,
        )
    )
    base = src_to_world(base_src)
    add_tube(
        name,
        [[
            base,
            base - up_w * 0.06 + back_w * 0.015,
            base - up_w * 0.13 + back_w * 0.045,
            base - up_w * 0.17 + back_w * 0.085,
        ]],
        [0.020],
        fang_mat,
        sides=12,
    )

# Forked tongue emerges from the source mouth floor and projects forward.
tongue_base = jaw_to_world(Vector((-0.026, snout_y_center, mouth_plane_z(-0.026))))
tongue_mid = tongue_base + forward_w * 0.20 - up_w * 0.03
tongue_tip = tongue_base + forward_w * 0.37 - up_w * 0.07
add_tube(
    "Tongue",
    [
        [tongue_base, tongue_mid, tongue_tip],
        [
            tongue_tip,
            tongue_tip + forward_w * 0.07 - up_w * 0.02 + side_w * 0.05,
            tongue_tip + forward_w * 0.13 - up_w * 0.03 + side_w * 0.09,
        ],
        [
            tongue_tip,
            tongue_tip + forward_w * 0.07 - up_w * 0.02 - side_w * 0.05,
            tongue_tip + forward_w * 0.13 - up_w * 0.03 - side_w * 0.09,
        ],
    ],
    [0.023, 0.016, 0.016],
    tongue_mat,
    sides=8,
)

# Dark red eyes replace the removed source eye meshes, with vertical slit pupils.
for eye_name, source_center in source_eye_centers.items():
    eye_center = src_to_world(source_center)
    eye_radius = 0.055
    uv_sphere(eye_name, eye_center, (eye_radius, eye_radius, eye_radius), eye_mat, segments=28, rings=18)
    side_sign = 1.0 if source_center.y >= eye_mid.y else -1.0
    outward = (side_w * side_sign + up_w * 0.22 + forward_w * 0.18).normalized()
    up_projected = (up_w - outward * outward.dot(up_w)).normalized()
    right = up_projected.cross(outward).normalized()
    basis = Matrix(
        (
            (right.x, up_projected.x, outward.x),
            (right.y, up_projected.y, outward.y),
            (right.z, up_projected.z, outward.z),
        )
    )
    pupil_center = eye_center + outward * (eye_radius * 0.93)
    uv_sphere(
        eye_name + "Pupil",
        pupil_center,
        (0.010, 0.044, 0.007),
        pupil_mat,
        segments=20,
        rings=12,
        rotation_quaternion=basis.to_quaternion(),
    )

head_center_pre = src_to_world(Vector((-0.036, eye_mid.y, 0.026)))
jaw_hinge_pre = (jaw_hinge - origin) * SCALE
jaw_tip_pre = jaw_to_world(Vector((-0.040, snout_y_center, mouth_plane_z(-0.040) - 0.001)))
tongue_base_pre = tongue_base.copy()
tongue_tip_pre = tongue_tip.copy()

# Bake every object's transform into mesh data, then orient the strike pose
# toward the Three.js camera (+Z after glTF Y-up conversion).
bpy.context.view_layer.update()
for obj in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
    obj.data.transform(obj.matrix_world)
    obj.matrix_world.identity()
    obj.data.update()

final_rotation = Quaternion((0.0, 0.0, 1.0), math.pi / 2).to_matrix().to_4x4()
for obj in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
    obj.data.transform(final_rotation)
    obj.data.update()

# --- Autonomous spine rig ---
# Build a chain of bones from the neck base to the tail using the geodesic
# cross-section parameter, then skin the original Cyprus mesh to it. Head/Jaw/
# Tongue bones let the source head, cut jaw, and forked tongue move naturally.
if len(body_geo_values) != len(mesh.vertices) or len(body_arc_values) != len(mesh.vertices):
    raise SystemExit("Body vertex parameter arrays do not align with the final mesh")

BODY_BONES = 28
HEAD_BLEND_START = 0.030
HEAD_BLEND_END = 0.046
body_geo_values_local = body_geo_values
body_arc_values_local = body_arc_values
body_vertex_count = len(mesh.vertices)

body_indices = [
    i for i in range(body_vertex_count)
    if body_geo_values_local[i] > HEAD_RADIUS
]
if not body_indices:
    raise SystemExit("No body vertices found for spine rig")
arc_min = min(body_arc_values_local[i] for i in body_indices)
arc_max = max(body_arc_values_local[i] for i in body_indices)
arc_span = max(arc_max - arc_min, 1e-6)
body_u = [
    max(0.0, min(1.0, (body_arc_values_local[i] - arc_min) / arc_span))
    for i in range(body_vertex_count)
]

bin_counts = [0] * BODY_BONES
bin_sums = [Vector((0.0, 0.0, 0.0)) for _ in range(BODY_BONES)]
for i in body_indices:
    bin_index = min(BODY_BONES - 1, int(body_u[i] * BODY_BONES))
    bin_counts[bin_index] += 1
    bin_sums[bin_index] += mesh.vertices[i].co
centers = []
last_center = None
for k in range(BODY_BONES):
    if bin_counts[k] > 0:
        center = bin_sums[k] / bin_counts[k]
        centers.append(center)
        last_center = center
    elif last_center is not None:
        centers.append(last_center.copy())
    else:
        centers.append(Vector((0.0, 0.0, 0.0)))
for k in range(BODY_BONES):
    if centers[k].length_squared == 0.0:
        next_center = next((centers[j] for j in range(k + 1, BODY_BONES) if centers[j].length_squared > 0), None)
        if next_center is not None and last_center is not None:
            centers[k] = (last_center + next_center) * 0.5
if any(c.length_squared == 0.0 for c in centers):
    raise SystemExit("Could not build spine centerline points")

boundaries = [Vector((0.0, 0.0, 0.0)) for _ in range(BODY_BONES + 1)]
boundaries[0] = centers[0].copy()
for k in range(1, BODY_BONES):
    boundaries[k] = (centers[k - 1] + centers[k]) * 0.5
tail_segment = centers[-1] - centers[-2]
boundaries[BODY_BONES] = centers[-1] + tail_segment * 0.4

arm_data = bpy.data.armatures.new("SnakeRigData")
arm_obj = bpy.data.objects.new("SnakeRig", arm_data)
bpy.context.collection.objects.link(arm_obj)
bpy.context.view_layer.objects.active = arm_obj
arm_obj.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
edit_bones = arm_data.edit_bones
body_edit_bones = []
for k in range(BODY_BONES):
    eb = edit_bones.new(f"RigBody_{k:02d}")
    eb.head = boundaries[k]
    eb.tail = boundaries[k + 1]
    body_edit_bones.append(eb)
root_bone_index = BODY_BONES // 2
for k in range(BODY_BONES):
    if k == root_bone_index:
        continue
    if k < root_bone_index:
        body_edit_bones[k].parent = body_edit_bones[k + 1]
    else:
        body_edit_bones[k].parent = body_edit_bones[k - 1]

head_edit_bone = edit_bones.new("RigHead")
head_edit_bone.head = boundaries[0]
head_edit_bone.tail = final_rotation @ head_center_pre
head_edit_bone.parent = body_edit_bones[0]

jaw_edit_bone = edit_bones.new("RigJaw")
jaw_edit_bone.head = final_rotation @ jaw_hinge_pre
jaw_edit_bone.tail = final_rotation @ jaw_tip_pre
jaw_edit_bone.parent = head_edit_bone

tongue_edit_bone = edit_bones.new("RigTongue")
tongue_edit_bone.head = final_rotation @ tongue_base_pre
tongue_edit_bone.tail = final_rotation @ tongue_tip_pre
tongue_edit_bone.parent = jaw_edit_bone
bpy.ops.object.mode_set(mode="OBJECT")


def add_armature_modifier(obj):
    obj.parent = arm_obj
    obj.matrix_parent_inverse = Matrix.Identity(4)
    modifier = obj.modifiers.new("SnakeSkin", "ARMATURE")
    modifier.object = arm_obj


head_group = body.vertex_groups.new(name="RigHead")
body_groups = [body.vertex_groups.new(name=f"RigBody_{k:02d}") for k in range(BODY_BONES)]
add_armature_modifier(body)
for i in range(body_vertex_count):
    geo = body_geo_values_local[i]
    t = max(0.0, min(1.0, (geo - HEAD_BLEND_START) / (HEAD_BLEND_END - HEAD_BLEND_START)))
    smooth = t * t * (3.0 - 2.0 * t)
    body_weight = smooth
    head_weight = 1.0 - smooth
    if head_weight > 1e-5:
        head_group.add([i], head_weight, "REPLACE")
    if body_weight <= 1e-5:
        continue
    t_bone = body_u[i] * BODY_BONES - 0.5
    if t_bone <= 0.0:
        body_groups[0].add([i], body_weight, "REPLACE")
    elif t_bone >= BODY_BONES - 1:
        body_groups[BODY_BONES - 1].add([i], body_weight, "REPLACE")
    else:
        bone_index = int(t_bone)
        frac = t_bone - bone_index
        if body_weight * (1.0 - frac) > 1e-5:
            body_groups[bone_index].add([i], body_weight * (1.0 - frac), "REPLACE")
        if body_weight * frac > 1e-5:
            body_groups[bone_index + 1].add([i], body_weight * frac, "REPLACE")


def skin_to_bone(obj, bone_name):
    group = obj.vertex_groups.new(name=bone_name)
    group.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    add_armature_modifier(obj)


for obj in list(bpy.context.scene.objects):
    if obj.type != "MESH" or obj is body:
        continue
    if obj.name == "LowerJaw":
        skin_to_bone(obj, "RigJaw")
    elif obj.name == "Tongue":
        skin_to_bone(obj, "RigTongue")
    else:
        skin_to_bone(obj, "RigHead")

bpy.context.view_layer.update()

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
print("EXPORTED", OUTPUT, "bytes:", os.path.getsize(OUTPUT), "jaw faces:", lower_count)
