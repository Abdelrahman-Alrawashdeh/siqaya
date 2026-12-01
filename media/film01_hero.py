"""Film 01 — Intelligence in Every Drop. Macro leaf with refractive water droplets, 10 s, 30 fps.
blender -b -P media/film01_hero.py -- [--frame 150] [--scale 0.5] [--samples 64]"""
import math, os, random
import bmesh, bpy
from mathutils import Vector
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

opt = C.args()
FRAMES = 300
scene, opt = C.setup("hero", FRAMES, 30, opt)
random.seed(11)

L, W = 7.0, 2.6  # leaf length / half-width


def half_width(v):
    return W * (math.sin(math.pi * min(max(v, 0), 1) ** 0.72) ** 0.85)


def surface_z(x, y):
    v = y / L
    hw = max(half_width(v), 1e-3)
    ax = math.sqrt(x * x + 0.004)
    fold = 0.26 * ax ** 1.15                      # blade rises away from the midrib
    arch = -0.11 * (y - 0.38 * L) ** 2 / L          # gentle longitudinal arch
    edge = 0.05 * math.sin(y * 2.7 + 1.3) * (abs(x) / hw) ** 2.2 + 0.03 * math.sin(y * 6.1) * (abs(x) / hw) ** 3
    return fold + arch + edge


# ——— leaf mesh with UVs matching the vein map ———
NX, NY = 140, 220
bm = bmesh.new()
uv_layer = bm.loops.layers.uv.new("UV")
grid = []
for j in range(NY + 1):
    v = j / NY
    row = []
    for i in range(NX + 1):
        u = i / NX
        x = (2 * u - 1) * half_width(v)
        y = v * L
        row.append(bm.verts.new((x, y, surface_z(x, y))))
    grid.append(row)
bm.verts.ensure_lookup_table()
for j in range(NY):
    for i in range(NX):
        face = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        for loop, (u, v) in zip(face.loops, ((i / NX, j / NY), ((i + 1) / NX, j / NY), ((i + 1) / NX, (j + 1) / NY), (i / NX, (j + 1) / NY))):
            loop[uv_layer].uv = (u, v)
mesh = bpy.data.meshes.new("leaf")
bm.to_mesh(mesh)
bm.free()
leaf = bpy.data.objects.new("leaf", mesh)
scene.collection.objects.link(leaf)
for p in mesh.polygons:
    p.use_smooth = True

# ——— leaf material: procedural colour variation + vein map driving colour, roughness and bump ———
m = bpy.data.materials.new("Leaf")
m.use_nodes = True
nt = m.node_tree
bsdf = nt.nodes["Principled BSDF"]
tex = nt.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(os.path.join(C.ROOT, "assets", "leaf_veins.png"))
tex.image.colorspace_settings.name = "Non-Color"
tex.extension = "EXTEND"
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 3.0
noise.inputs["Detail"].default_value = 8
tc = nt.nodes.new("ShaderNodeTexCoord")
nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])
nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.005, 0.07, 0.008, 1)
ramp.color_ramp.elements[1].color = (0.03, 0.21, 0.018, 1)
nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
vein_col = nt.nodes.new("ShaderNodeMix")
vein_col.data_type = "RGBA"
vein_col.inputs["B"].default_value = (0.22, 0.40, 0.08, 1)
nt.links.new(ramp.outputs["Color"], vein_col.inputs["A"])
mr = nt.nodes.new("ShaderNodeMapRange")  # keep only the main veins in the colour, fine mesh stays in the bump
mr.inputs["From Min"].default_value = 0.45
mr.inputs["From Max"].default_value = 0.95
mr.inputs["To Max"].default_value = 0.7
nt.links.new(tex.outputs["Color"], mr.inputs["Value"])
nt.links.new(mr.outputs["Result"], vein_col.inputs["Factor"])
nt.links.new(vein_col.outputs["Result"], bsdf.inputs["Base Color"])
bump = nt.nodes.new("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.28
bump.inputs["Distance"].default_value = 0.02
nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
bsdf.inputs["Roughness"].default_value = 0.5
bsdf.inputs["Specular IOR Level"].default_value = 0.25
bsdf.inputs["Subsurface Weight"].default_value = 0.35
bsdf.inputs["Subsurface Radius"].default_value = (0.25, 0.6, 0.1)
bsdf.inputs["Subsurface Scale"].default_value = 0.08
bsdf.inputs["Coat Weight"].default_value = 0.05  # waxy cuticle (kept low: a strong coat mirrors the key light and blows out the blade)
bsdf.inputs["Coat Roughness"].default_value = 0.4
leaf.data.materials.append(m)
sub = leaf.modifiers.new("subsurf", "SUBSURF")
sub.levels, sub.render_levels = 1, 1

# ——— droplets resting on the blade ———
water = C.water_material((0.97, 1.0, 0.98))


def droplet(x, y, r, squash=0.62):
    z = surface_z(x, y)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z + r * squash * 0.78), segments=96, ring_count=48)
    d = bpy.context.object
    d.scale = (1, 1, squash)
    bpy.ops.object.shade_smooth()
    d.data.materials.append(water)
    return d


HERO_X, HERO_Y = 0.85, 3.05
hero = droplet(HERO_X, HERO_Y, 0.34, 0.7)
placed = [(HERO_X, HERO_Y, 0.34)]
for r, n in ((0.16, 6), (0.09, 12), (0.045, 26), (0.022, 40)):
    for _ in range(n):
        for _try in range(60):
            y = random.uniform(0.6, L * 0.92)
            hw = half_width(y / L) * 0.9
            x = random.uniform(-hw, hw)
            if all(math.hypot(x - px, y - py) > (r + pr) * 1.25 for px, py, pr in placed):
                droplet(x, y, r * random.uniform(0.85, 1.15), random.uniform(0.55, 0.75))
                placed.append((x, y, r))
                break

# ——— studio: soft key, cool rim, bright backdrop ———
C.world((0.20, 0.38, 0.22), 0.7, top=(0.55, 0.74, 0.55))
C.area((-4.5, 5.0, 3.6), (HERO_X, HERO_Y, 0.3), 900, 5.0, (1.0, 0.97, 0.9))   # back-left key: no mirror glare toward the camera
C.area((4.0, 5.5, 3.0), (HERO_X, HERO_Y, 0.3), 520, 4.0, (0.8, 0.93, 1.0))
C.area((1.5, -5.0, 2.2), (HERO_X, HERO_Y, 0.3), 160, 6.0, (0.95, 1.0, 0.95))   # soft front fill

# ——— camera: 100 mm macro, shallow depth of field, slow dolly and orbit ———
focus = C.empty("focus", (HERO_X, HERO_Y, surface_z(HERO_X, HERO_Y) + 0.2))
cam = C.camera(100, 3.2, focus)
C.track(cam, focus)
C.key(cam, 1, location=(-1.5, -1.0, 1.85))
C.key(cam, FRAMES, location=(1.5, 0.5, 1.15))
C.key(focus, 1, location=(HERO_X - 0.02, HERO_Y, surface_z(HERO_X, HERO_Y) + 0.28))
C.key(focus, FRAMES, location=(HERO_X + 0.05, HERO_Y + 0.04, surface_z(HERO_X, HERO_Y) + 0.2))
C.smooth_fcurves()

scene.view_settings.exposure = -0.5
C.render(scene, opt)
