# Generates the glazed-toy snake head and exports it as GLB.
# Coordinate convention (Blender): forward = -Y, up = +Z.
# The glTF exporter maps Blender (x,y,z) -> glTF (x,z,-y), so forward becomes +Z in three.js.
import bpy
import sys

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out_path = argv[0] if argv else "/work/slink/src/assets/models/snakeHead.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)


def make_metaball(name, location, elems, resolution=0.04):
    mb = bpy.data.metaballs.new(name + "_mb")
    mb.resolution = resolution
    for (x, y, z, r) in elems:
        e = mb.elements.new()
        e.type = 'BALL'
        e.co = (x, y, z)
        e.radius = r
    ob = bpy.data.objects.new(name, mb)
    ob.location = location
    bpy.context.collection.objects.link(ob)
    return ob


# --- Rattlesnake skull: smooth V-shaped head, strong brow, tapered snout ---
head = make_metaball("Head", (0, 0, 0), [
    (0, 0.28, 0.22, 0.60),       # skull dome (rear)
    (0, -0.05, 0.20, 0.62),      # skull mid
    (-0.34, 0.24, 0.14, 0.34),   # rear skull side L
    (0.34, 0.24, 0.14, 0.34),    # rear skull side R
    (-0.38, -0.22, 0.12, 0.30),  # mid skull side L
    (0.38, -0.22, 0.12, 0.30),   # mid skull side R
    (-0.33, -0.42, 0.34, 0.24),  # supraocular brow L
    (0.33, -0.42, 0.34, 0.24),   # supraocular brow R
    (0, -0.55, 0.16, 0.40),      # snout mid
    (0, -0.90, 0.16, 0.24),      # snout
    (0, -1.08, 0.17, 0.12),      # snout tip
    (0, -0.35, 0.36, 0.30),      # forehead plateau
    (-0.38, -0.55, -0.02, 0.24), # upper labial L
    (0.38, -0.55, -0.02, 0.24),  # upper labial R
    (-0.34, -0.52, 0.26, -0.16), # eye socket indent L (negative)
    (0.34, -0.52, 0.26, -0.16),  # eye socket indent R (negative)
    (-0.16, -0.68, 0.10, -0.08), # heat pit L (negative)
    (0.16, -0.68, 0.10, -0.08),  # heat pit R (negative)
])

# --- Lower jaw: separate object, origin at the hinge so rotation.x opens it ---
jaw = make_metaball("Jaw", (0, 0.15, 0.0), [
    (-0.26, -0.30, -0.16, 0.24),  # quad L
    (0.26, -0.30, -0.16, 0.24),   # quad R
    (0, -0.80, -0.13, 0.19),      # mandible mid
    (0, -0.65, -0.18, 0.16),      # lip line
    (0, -1.05, -0.10, 0.11),      # chin tip
])

# --- Eyes: separate spheres with their own origins (for aiming); slit-like ---
for side, name in ((-1, "EyeL"), (1, "EyeR")):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=28, ring_count=18, radius=0.22,
        location=(side * 0.34, -0.52, 0.26),
    )
    eye = bpy.context.active_object
    eye.name = name
    eye.scale = (0.8, 1.1, 0.7)  # vertical slit, viper-like

# Bake metaballs to meshes via the evaluated depsgraph (no mode/context ops needed).
bpy.context.view_layer.update()
depsgraph = bpy.context.evaluated_depsgraph_get()

def laplacian_smooth(mesh, iterations=8, factor=0.5):
    verts = mesh.vertices
    n = len(verts)
    neighbors = [[] for _ in range(n)]
    for e in mesh.edges:
        a, b = e.vertices
        neighbors[a].append(b)
        neighbors[b].append(a)
    pos = [(v.co.copy()) for v in verts]
    for _ in range(iterations):
        new = [p.copy() for p in pos]
        for i, nb in enumerate(neighbors):
            if not nb:
                continue
            avg = pos[nb[0]].copy()
            for j in nb[1:]:
                avg += pos[j]
            avg /= len(nb)
            new[i] = pos[i].lerp(avg, factor)
        pos = new
    for i, v in enumerate(verts):
        v.co = pos[i]
    mesh.update()

def bake_uv(mesh):
    import math
    n = len(mesh.vertices)
    center = [sum(v.co[i] for v in mesh.vertices) / n for i in range(3)]
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        v = mesh.vertices[loop.vertex_index].co
        dx, dy, dz = v[0] - center[0], v[1] - center[1], v[2] - center[2]
        length = math.sqrt(dx * dx + dy * dy + dz * dz) or 1.0
        dx, dy, dz = dx / length, dy / length, dz / length
        u = 0.5 + math.atan2(dx, dz) / (2 * math.pi)
        vcoord = 0.5 + math.asin(max(-1, min(1, dy))) / math.pi
        uv_layer.data[loop.index].uv = (u, vcoord)

for name in ("Head", "Jaw"):
    ob = bpy.data.objects[name]
    loc = tuple(ob.location)
    ev = ob.evaluated_get(depsgraph)
    baked = bpy.data.meshes.new_from_object(ev)
    ev.to_mesh_clear()
    baked.name = name + "Mesh"
    laplacian_smooth(baked, iterations=14, factor=0.65)
    # Spherical UV projection so the scale texture maps onto the head.
    bake_uv(baked)
    for p in baked.polygons:
        p.use_smooth = True
    mb_data = ob.data
    bpy.data.objects.remove(ob)
    bpy.data.metaballs.remove(mb_data)
    new_ob = bpy.data.objects.new(name, baked)
    new_ob.location = loc
    bpy.context.collection.objects.link(new_ob)

for name in ("EyeL", "EyeR"):
    for p in bpy.data.objects[name].data.polygons:
        p.use_smooth = True

# Export GLB.
import os
os.makedirs(os.path.dirname(out_path), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out_path, export_format='GLB', export_yup=True)
print("EXPORTED", out_path)
