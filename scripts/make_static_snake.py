"""Legacy procedural draft generator; the active Cyprus-based pipeline is prepare_cyprus_snake.py.

Blender coordinates use +Z up and -Y forward. The glTF exporter converts
this to Three.js' Y-up world, leaving the snake's face toward camera +Z.
"""

import bpy
import math
import os
import sys
from mathutils import Vector


argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if not argv:
    raise SystemExit(
        "legacy procedural generator requires an explicit output path; "
        "use scripts/prepare_cyprus_snake.py for the active static model"
    )
output_path = os.path.abspath(argv[0])
if not output_path.lower().endswith(".glb"):
    raise SystemExit("output path must end in .glb")
os.makedirs(os.path.dirname(output_path), exist_ok=True)
temp_path = output_path + ".tmp.glb"
if os.path.exists(temp_path):
    os.remove(temp_path)

bpy.ops.wm.read_factory_settings(use_empty=True)


def principled(name, color, roughness=0.4, metallic=0.0, coat=0.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in shader.inputs:
        shader.inputs["Coat Weight"].default_value = coat
        shader.inputs["Coat Roughness"].default_value = 0.24
    if emission:
        shader.inputs["Emission Color"].default_value = (*emission, 1.0)
        shader.inputs["Emission Strength"].default_value = 0.12
    return mat


scale_mats = [
    principled("Obsidian scales", (0.014, 0.018, 0.027), 0.4, 0.0, 0.1),
    principled("Blue-black scale edges", (0.022, 0.027, 0.038), 0.42, 0.0, 0.09),
    principled("Graphite scale highlights", (0.033, 0.038, 0.049), 0.43, 0.0, 0.08),
]
skin_mat = principled("Dark scale underlayer", (0.009, 0.012, 0.019), 0.43, 0.02, 0.08)
head_mat = principled("Head scales", (0.018, 0.022, 0.032), 0.28, 0.05, 0.2)
jaw_mat = principled("Jaw scales", (0.028, 0.026, 0.031), 0.5, 0.0, 0.04)
mouth_mat = principled("Mouth interior", (0.045, 0.002, 0.009), 0.44, 0.0, 0.05)
fang_mat = principled("Ivory fangs", (0.82, 0.72, 0.53), 0.24, 0.0, 0.18)
eye_mat = principled("Dark garnet eyes", (0.075, 0.002, 0.008), 0.19, 0.0, 0.5)
pupil_mat = principled("Black slit pupils", (0.002, 0.001, 0.002), 0.12, 0.0, 0.45)
tongue_mat = principled("Forked red tongue", (0.34, 0.012, 0.045), 0.31, 0.0, 0.18)
rattle_mat = principled("Tail rattle", (0.045, 0.041, 0.035), 0.42, 0.03, 0.08)


def add_mesh(name, verts, faces, material, uv_coords=None, material_indices=None, smooth=True):
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], faces)
    if isinstance(material, list):
        for mat in material:
            mesh.materials.append(mat)
    else:
        mesh.materials.append(material)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for i, poly in enumerate(mesh.polygons):
        poly.use_smooth = smooth
        if material_indices and i < len(material_indices):
            poly.material_index = material_indices[i]
    if uv_coords:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            uv_layer.data[loop.index].uv = uv_coords[loop.vertex_index]
    return obj


def uv_sphere(name, loc, scale, material, segments=32, rings=20):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, radius=1, location=loc
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(material)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def metaball_object(name, location, elements, material, resolution=0.035):
    mb = bpy.data.metaballs.new(name + "Meta")
    mb.resolution = resolution
    mb.render_resolution = resolution
    for x, y, z, radius in elements:
        element = mb.elements.new()
        element.type = "BALL"
        element.co = (x, y, z)
        element.radius = abs(radius)
        element.stiffness = 2.0
        element.use_negative = radius < 0
    obj = bpy.data.objects.new(name, mb)
    obj.location = location
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(depsgraph)
    mesh = bpy.data.meshes.new_from_object(evaluated)
    evaluated.to_mesh_clear()
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.materials.append(material)
    mesh.name = name + "Mesh"
    world_location = obj.location.copy()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.metaballs.remove(mb)
    baked = bpy.data.objects.new(name, mesh)
    baked.location = world_location
    bpy.context.collection.objects.link(baked)
    return baked


def add_spherical_uv(mesh):
    if mesh.uv_layers:
        return
    center = Vector((0, 0, 0))
    for vertex in mesh.vertices:
        center += vertex.co
    center /= max(len(mesh.vertices), 1)
    uv = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        v = (mesh.vertices[loop.vertex_index].co - center).normalized()
        uv.data[loop.index].uv = (
            0.5 + math.atan2(v.x, v.y) / (2 * math.pi),
            0.5 + math.asin(max(-1.0, min(1.0, v.z))) / math.pi,
        )


def catmull_rom(points, steps_per_segment=24):
    dense = []
    for i in range(len(points) - 1):
        p0 = points[max(0, i - 1)]
        p1 = points[i]
        p2 = points[i + 1]
        p3 = points[min(len(points) - 1, i + 2)]
        for step in range(steps_per_segment):
            t = step / steps_per_segment
            t2, t3 = t * t, t * t * t
            v = (
                p1 * 2
                + (p2 - p0) * t
                + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t2
                + (-p0 + p1 * 3 - p2 * 3 + p3) * t3
            ) * 0.5
            dense.append(v)
    dense.append(points[-1].copy())
    cumulative = [0.0]
    for a, b in zip(dense, dense[1:]):
        cumulative.append(cumulative[-1] + (b - a).length)
    total = cumulative[-1]
    count = max(220, int(total / 0.065))
    samples = []
    cursor = 0
    for j in range(count):
        target = total * j / (count - 1)
        while cursor < len(cumulative) - 2 and cumulative[cursor + 1] < target:
            cursor += 1
        span = cumulative[cursor + 1] - cumulative[cursor]
        f = (target - cumulative[cursor]) / span if span > 1e-8 else 0
        samples.append(dense[cursor].lerp(dense[cursor + 1], f))
    return samples, total


def parallel_frames(points):
    tangents = []
    for i in range(len(points)):
        tangent = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        tangent.normalize()
        tangents.append(tangent)
    ref = Vector((0, 0, 1))
    normal = tangents[0].cross(ref)
    if normal.length < 1e-5:
        normal = tangents[0].cross(Vector((1, 0, 0)))
    normal.normalize()
    normals, binormals = [normal.copy()], [tangents[0].cross(normal).normalized()]
    for i in range(1, len(points)):
        q = tangents[i - 1].rotation_difference(tangents[i])
        normal = q @ normals[-1]
        normal = (normal - tangents[i] * normal.dot(tangents[i])).normalized()
        normals.append(normal)
        binormals.append(tangents[i].cross(normal).normalized())
    return tangents, normals, binormals


# Tail-to-head centerline: broad, relaxed coil with the front third rising.
control = [
    Vector((0.18, 2.35, 0.30)),  # body meets the rattle
    (0.95, 2.85, 0.34),
    (2.10, 2.55, 0.36),
    (2.62, 1.55, 0.36),
    (2.22, 0.40, 0.37),
    (1.05, -0.15, 0.38),
    (-0.35, -0.28, 0.38),
    (-1.68, 0.05, 0.38),
    (-2.28, 1.02, 0.37),
    (-2.08, 2.12, 0.35),
    (-1.15, 2.90, 0.34),
    (0.20, 3.12, 0.34),
    (1.45, 2.70, 0.35),
    (1.75, 1.75, 0.36),
    (1.10, 0.82, 0.37),
    (0.28, 0.35, 0.38),
    (0.02, -0.18, 0.42),
    (-0.18, -0.44, 0.68),
    (-0.28, -0.50, 1.02),
    (-0.24, -0.58, 1.39),
    (-0.10, -0.68, 1.76),
    (0.02, -0.74, 2.10),
]
control = [p if isinstance(p, Vector) else Vector(p) for p in control]
for point in control[-5:]:
    point.z += 0.16
body_points, body_length = catmull_rom(control)
body_tangents, body_normals, body_binormals = parallel_frames(body_points)
sample_count = len(body_points)
radial_segments = 32


def body_radius(s):
    # Tail taper grows smoothly into the raised neck.
    taper = s * s * (3 - 2 * s)
    return 0.12 + 0.23 * taper


def surface_point(i, theta, lift=0.0):
    s = i / (sample_count - 1)
    radius = body_radius(s) + lift
    radial = body_normals[i] * math.cos(theta) + body_binormals[i] * math.sin(theta)
    return body_points[i] + radial * radius


# Continuous tube plus low-profile overlapping scale plates in the same mesh.
body_verts, body_faces, body_uv, body_mats = [], [], [], []
for i in range(sample_count):
    s = i / (sample_count - 1)
    for j in range(radial_segments):
        theta = math.tau * j / radial_segments
        body_verts.append(tuple(surface_point(i, theta)))
        body_uv.append((j / radial_segments, s))
for i in range(sample_count - 1):
    for j in range(radial_segments):
        a = i * radial_segments + j
        b = i * radial_segments + (j + 1) % radial_segments
        c = (i + 1) * radial_segments + j
        d = (i + 1) * radial_segments + (j + 1) % radial_segments
        body_faces.extend([(a, c, b), (b, c, d)])
        body_mats.extend([0, 0])

scale_rows = max(48, int(body_length / 0.24))
scale_cols = 20
for row in range(1, scale_rows - 1):
    center_s = row / (scale_rows - 1)
    for col in range(scale_cols):
        center_theta = math.tau * (col + (row % 2) * 0.5) / scale_cols
        base = len(body_verts)
        points_per_ring = 16
        s_step = 1.0 / (scale_rows - 1)
        theta_step = math.tau / scale_cols
        for ring_scale, radius_scale, lift in ((0, 1.0, 0.001), (1, 0.54, 0.006)):
            for j in range(points_per_ring):
                angle = math.tau * j / points_per_ring
                s = max(0.0, min(1.0, center_s + math.cos(angle) * s_step * 0.46 * radius_scale))
                index = max(0, min(sample_count - 1, int(s * (sample_count - 1))))
                theta = center_theta + math.sin(angle) * theta_step * 0.46 * radius_scale
                body_verts.append(tuple(surface_point(index, theta, lift)))
                body_uv.append((col / scale_cols + math.sin(angle) * 0.015, s))

        center = len(body_verts)
        body_verts.append(tuple(surface_point(int(center_s * (sample_count - 1)), center_theta, 0.011)))
        body_uv.append((col / scale_cols, center_s))
        shade = int(abs(math.sin(row * 127.1 + col * 311.7) * 43758.5453)) % 3
        for j in range(points_per_ring):
            nxt = (j + 1) % points_per_ring
            outer_a, outer_b = base + j, base + nxt
            inner_a = base + points_per_ring + j
            inner_b = base + points_per_ring + nxt
            body_faces.extend([
                (outer_a, outer_b, inner_a),
                (outer_b, inner_b, inner_a),
                (inner_a, inner_b, center),
            ])
            body_mats.extend([1 + shade] * 3)

body = add_mesh(
    "SnakeBody", body_verts, body_faces, [skin_mat] + scale_mats,
    body_uv, body_mats, smooth=True
)
body["description"] = "One continuous coiled body with integrated overlapping scale relief"


# Sculpted triangular head, forward along -Y. Cross-sections keep the
# silhouette tapered instead of stacking spherical lobes.
head_lift = 0.22
head_location = Vector((0.0, -0.72, 2.22 + head_lift))
head_rings = [
    (-1.00, 0.13, -0.01, 0.12),
    (-0.82, 0.25, 0.00, 0.20),
    (-0.56, 0.39, 0.02, 0.28),
    (-0.28, 0.54, 0.04, 0.37),
    (0.02, 0.56, 0.04, 0.40),
    (0.30, 0.45, 0.04, 0.34),
    (0.50, 0.27, 0.02, 0.23),
]
head_verts, head_faces, head_uv, head_mats = [], [], [], []
head_sides = 48


def head_profile(y):
    for i in range(len(head_rings) - 1):
        a, b = head_rings[i], head_rings[i + 1]
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return tuple(a[k] + (b[k] - a[k]) * t for k in range(1, 4))
    return head_rings[0][1:] if y < head_rings[0][0] else head_rings[-1][1:]


def head_surface(y, theta, lift=0.0):
    width, center_z, height = head_profile(y)
    cs, sn = math.cos(theta), math.sin(theta)
    # Slight superellipse makes the crown broad and the jaw edges sharper.
    x = width * math.copysign(abs(cs) ** 0.66, cs)
    z = center_z + height * math.copysign(abs(sn) ** 0.80, sn)
    normal = Vector((cs / max(width, 0.01), 0.0, sn / max(height, 0.01))).normalized()
    return Vector((x, y, z)) + normal * lift


for ring_index, (y, _width, _center, _height) in enumerate(head_rings):
    for j in range(head_sides):
        # Upper skull only: leave the underside open for the visible gape.
        theta = math.pi * j / (head_sides - 1)
        p = head_location + head_surface(y, theta)
        head_verts.append(tuple(p))
        head_uv.append((j / (head_sides - 1), ring_index / (len(head_rings) - 1)))
for i in range(len(head_rings) - 1):
    for j in range(head_sides - 1):
        a = i * head_sides + j
        b = i * head_sides + j + 1
        c = (i + 1) * head_sides + j
        d = (i + 1) * head_sides + (j + 1) % head_sides
        head_faces.extend([(a, c, b), (b, c, d)])
        head_mats.extend([0, 0])

# Fine overlapping head scales, integrated into the head mesh.
head_scale_rows, head_scale_cols = 10, 20
grid = [-1.0, -0.5, 0.0, 0.5, 1.0]
for row in range(1, head_scale_rows - 1):
    center_y = head_rings[0][0] + (head_rings[-1][0] - head_rings[0][0]) * row / (head_scale_rows - 1)
    row_span = (head_rings[-1][0] - head_rings[0][0]) / (head_scale_rows - 1)
    for col in range(head_scale_cols):
        center_theta = math.tau * (col + (row % 2) * 0.5) / head_scale_cols
        if math.sin(center_theta) < -0.28:
            continue  # preserve smooth pale labial edge and open jaw line
        base = len(head_verts)
        for gv in grid:
            for gu in grid:
                y = center_y + gu * row_span * 0.43
                theta = center_theta + gv * (math.tau / head_scale_cols) * 0.43
                crown = max(0.0, math.cos(gu * math.pi / 2) * math.cos(gv * math.pi / 2))
                p = head_location + head_surface(y, theta, 0.001 + crown * 0.005)
                head_verts.append(tuple(p))
                head_uv.append((col / head_scale_cols + gv * 0.01, row / (head_scale_rows - 1)))
        for gy in range(4):
            for gx in range(4):
                a = base + gy * 5 + gx
                b, c, d = a + 1, a + 5, a + 6
                head_faces.extend([(a, c, b), (b, c, d)])
                shade = int(abs(math.sin(row * 127.1 + col * 311.7) * 43758.5453)) % 3
                head_mats.extend([1 + shade] * 2)

head = add_mesh(
    "SnakeHead", head_verts, head_faces, [head_mat] + scale_mats,
    head_uv, head_mats, smooth=True
)


def create_ring_form(name, location, rings, material, sides=40):
    verts, faces, uvs = [], [], []
    for ring_index, (y, width, center_z, height) in enumerate(rings):
        for j in range(sides):
            theta = math.tau * j / sides
            cs, sn = math.cos(theta), math.sin(theta)
            p = Vector((cs * width, y, center_z + sn * height)) + location
            verts.append(tuple(p))
            uvs.append((j / sides, ring_index / (len(rings) - 1)))
    for i in range(len(rings) - 1):
        for j in range(sides):
            a = i * sides + j
            b = i * sides + (j + 1) % sides
            c = (i + 1) * sides + j
            d = (i + 1) * sides + (j + 1) % sides
            faces.extend([(a, c, b), (b, c, d)])
    return add_mesh(name, verts, faces, material, uvs, smooth=True)


# Flattened mandible, held open beneath the mouth cavity. An ellipsoid avoids
# exposed open tube ends while giving the jaw a continuous lower contour.
jaw = uv_sphere(
    "LowerJaw",
    (0.0, -1.10, 1.74 + head_lift),
    (0.37, 0.46, 0.13),
    jaw_mat,
)
add_spherical_uv(jaw.data)

# Dark burgundy mouth plate visible in the gap between the upper skull and jaw.
mouth = uv_sphere(
    "MouthCavity",
    (0.0, -1.30, 2.00 + head_lift),
    (0.25, 0.018, 0.14),
    mouth_mat,
)
add_spherical_uv(mouth.data)

# Small facial structures give the broad skull a recognizable viper profile.
for side, suffix in ((-1, "L"), (1, "R")):
    cheek = uv_sphere(
        "UpperJaw" + suffix,
        (side * 0.28, -1.22, 2.20 + head_lift),
        (0.13, 0.29, 0.12),
        head_mat,
    )
    add_spherical_uv(cheek.data)
    pit = uv_sphere(
        "LorealPit" + suffix,
        (side * 0.34, -1.36, 2.18 + head_lift),
        (0.038, 0.018, 0.032),
        pupil_mat,
    )
    add_spherical_uv(pit.data)
    nostril = uv_sphere(
        "Nostril" + suffix,
        (side * 0.075, -1.69, 2.43 + head_lift),
        (0.026, 0.015, 0.021),
        pupil_mat,
    )
    add_spherical_uv(nostril.data)


def create_tube(name, paths, radii, material, sides=8):
    verts, faces, uvs = [], [], []
    for path_index, path in enumerate(paths):
        pts = [Vector(p) for p in path]
        start = len(verts)
        tangents = []
        for i in range(len(pts)):
            tangent = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            tangent.normalize()
            tangents.append(tangent)
        ref = Vector((0, 1, 0))
        normal = tangents[0].cross(ref)
        if normal.length < 1e-5:
            normal = tangents[0].cross(Vector((1, 0, 0)))
        normal.normalize()
        for i, point in enumerate(pts):
            if i:
                q = tangents[i - 1].rotation_difference(tangents[i])
                normal = q @ normal
                normal = (normal - tangents[i] * normal.dot(tangents[i])).normalized()
            binormal = tangents[i].cross(normal).normalized()
            radius = radii[path_index] * (1 - 0.96 * i / max(len(pts) - 1, 1))
            for j in range(sides):
                theta = math.tau * j / sides
                p = point + (normal * math.cos(theta) + binormal * math.sin(theta)) * radius
                verts.append(tuple(p))
                uvs.append((j / sides, i / max(len(pts) - 1, 1)))
        for i in range(len(pts) - 1):
            for j in range(sides):
                a = start + i * sides + j
                b = start + i * sides + (j + 1) % sides
                c = start + (i + 1) * sides + j
                d = start + (i + 1) * sides + (j + 1) % sides
                faces.extend([(a, c, b), (b, c, d)])
    obj = add_mesh(name, verts, faces, material, uvs, smooth=True)
    return obj


# Fangs curve inward and down from the upper jaw; two main recurved teeth.
create_tube(
    "FangL",
    [
        [(-0.23, -1.36, 2.15 + head_lift), (-0.28, -1.43, 2.00 + head_lift), (-0.22, -1.48, 1.84 + head_lift), (-0.14, -1.50, 1.78 + head_lift)],
        [(-0.40, -1.30, 2.05 + head_lift), (-0.43, -1.38, 1.98 + head_lift), (-0.38, -1.42, 1.91 + head_lift)],
    ],
    [0.046, 0.029],
    fang_mat,
    sides=12,
)
create_tube(
    "FangR",
    [
        [(0.23, -1.36, 2.15 + head_lift), (0.28, -1.43, 2.00 + head_lift), (0.22, -1.48, 1.84 + head_lift), (0.14, -1.50, 1.78 + head_lift)],
        [(0.40, -1.30, 2.05 + head_lift), (0.43, -1.38, 1.98 + head_lift), (0.38, -1.42, 1.91 + head_lift)],
    ],
    [0.046, 0.029],
    fang_mat,
    sides=12,
)

# Forked red tongue: one stem and two fine tips in a single mesh object.
create_tube(
    "Tongue",
    [
        [(0.0, -1.24, 2.02 + head_lift), (0.0, -1.43, 1.96 + head_lift), (0.0, -1.62, 1.91 + head_lift), (0.0, -1.80, 1.88 + head_lift)],
        [(0.0, -1.62, 1.91 + head_lift), (-0.09, -1.78, 1.88 + head_lift), (-0.16, -1.93, 1.87 + head_lift)],
        [(0.0, -1.62, 1.91 + head_lift), (0.09, -1.78, 1.88 + head_lift), (0.16, -1.93, 1.87 + head_lift)],
    ],
    [0.027, 0.018, 0.018],
    tongue_mat,
    sides=8,
)


# Dark garnet eyes with narrow black vertical slit pupils on the visible front.
for side, name in ((-1, "EyeL"), (1, "EyeR")):
    eye = uv_sphere(name, (side * 0.39, -1.32, 2.36 + head_lift), (0.078, 0.055, 0.082), eye_mat)
    add_spherical_uv(eye.data)
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=20, ring_count=14, radius=1, location=(side * 0.39, -1.372, 2.36 + head_lift)
    )
    pupil = bpy.context.object
    pupil.name = name + "Pupil"
    pupil.scale = (0.014, 0.009, 0.052)
    pupil.data.materials.append(pupil_mat)
    for poly in pupil.data.polygons:
        poly.use_smooth = True
    add_spherical_uv(pupil.data)


# Segmented rattle attached to the narrow tail end, aligned to the tail tangent.
tail_tangent = body_tangents[0].normalized()
tail_base = body_points[0]
tail_verts, tail_faces, tail_uv = [], [], []
for segment in range(5):
    center = tail_base - tail_tangent * (0.09 + segment * 0.12)
    radius = 0.105 - segment * 0.009
    rings, sides = 8, 20
    start = len(tail_verts)
    axis_ref = Vector((0, 0, 1))
    normal = tail_tangent.cross(axis_ref)
    if normal.length < 1e-5:
        normal = tail_tangent.cross(Vector((1, 0, 0)))
    normal.normalize()
    binormal = tail_tangent.cross(normal).normalized()
    length = 0.16
    for ri in range(rings):
        t = ri / (rings - 1)
        bulge = math.sin(math.pi * t) * 0.11
        ring_radius = radius * (0.70 + bulge)
        point = center + tail_tangent * ((t - 0.5) * length)
        for j in range(sides):
            angle = math.tau * j / sides
            p = point + (normal * math.cos(angle) + binormal * math.sin(angle)) * ring_radius
            tail_verts.append(tuple(p))
            tail_uv.append((j / sides, (segment + t) / 5))
    for ri in range(rings - 1):
        for j in range(sides):
            a = start + ri * sides + j
            b = start + ri * sides + (j + 1) % sides
            c = start + (ri + 1) * sides + j
            d = start + (ri + 1) * sides + (j + 1) % sides
            tail_faces.extend([(a, c, b), (b, c, d)])
rattle = add_mesh("Rattle", tail_verts, tail_faces, rattle_mat, tail_uv)


# Export to a temporary path and only replace the destination on success.
export_result = bpy.ops.export_scene.gltf(
    filepath=temp_path,
    export_format="GLB",
    export_yup=True,
    use_selection=False,
)
if "FINISHED" not in export_result or not os.path.isfile(temp_path) or os.path.getsize(temp_path) < 1024:
    if os.path.exists(temp_path):
        os.remove(temp_path)
    raise SystemExit("GLB export failed; destination was not replaced")
os.replace(temp_path, output_path)
print("EXPORTED", output_path, "bytes:", os.path.getsize(output_path))
