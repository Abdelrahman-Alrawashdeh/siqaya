"""Film 02 — Beneath the Surface. Soil cross-section, roots and a moisture probe, 10 s.
The wet zone is ILLUSTRATIVE (a growing mask around the probe), not a measurement.
blender -b -P media/film02_roots.py -- [--frame 150] [--scale 0.5] [--samples 64]"""
import math, os, sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

opt = C.args()
FRAMES = 300
scene, opt = C.setup("roots", FRAMES, 30, opt)

# ——— soil block, cut face toward the camera (-Y) ———
bpy.ops.mesh.primitive_cube_add(size=1)
soil = bpy.context.object
soil.scale = (4.4, 1.7, 2.6)
soil.location = (0, 0, -1.3)
bevel = soil.modifiers.new("bevel", "BEVEL")
bevel.width, bevel.segments = 0.04, 3

m = bpy.data.materials.new("Soil")
m.use_nodes = True
nt = m.node_tree
b = nt.nodes["Principled BSDF"]
tc = nt.nodes.new("ShaderNodeTexCoord")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
nt.links.new(tc.outputs["Object"], sep.inputs[0])
# colour by depth (object space z is -0.5…0.5 on the unit cube, so remap)
depth = nt.nodes.new("ShaderNodeMapRange")
depth.inputs["From Min"].default_value, depth.inputs["From Max"].default_value = 0.5, -0.5
nt.links.new(sep.outputs["Z"], depth.inputs["Value"])
layers = nt.nodes.new("ShaderNodeValToRGB")
layers.color_ramp.elements[0].color = (0.035, 0.019, 0.010, 1)
layers.color_ramp.elements[1].color = (0.30, 0.18, 0.09, 1)
e = layers.color_ramp.elements.new(0.45)
e.color = (0.11, 0.065, 0.035, 1)
nt.links.new(depth.outputs["Result"], layers.inputs["Fac"])
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 18, 12
nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
vor = nt.nodes.new("ShaderNodeTexVoronoi")
vor.inputs["Scale"].default_value = 260
nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
tint = nt.nodes.new("ShaderNodeMix")
tint.data_type = "RGBA"
tint.blend_type = "MULTIPLY"
nt.links.new(layers.outputs["Color"], tint.inputs["A"])
nt.links.new(noise.outputs["Fac"], tint.inputs["B"])
tint.inputs["Factor"].default_value = 0.85
noise.inputs["Roughness"].default_value = 0.75
grain = nt.nodes.new("ShaderNodeTexVoronoi")
grain.inputs["Scale"].default_value = 150
nt.links.new(tc.outputs["Object"], grain.inputs["Vector"])
gr = nt.nodes.new("ShaderNodeValToRGB")
gr.color_ramp.elements[0].position, gr.color_ramp.elements[1].position = 0.0, 0.12
gr.color_ramp.elements[0].color, gr.color_ramp.elements[1].color = (0.9, 0.78, 0.6, 1), (0.0, 0.0, 0.0, 1)
nt.links.new(grain.outputs["Distance"], gr.inputs["Fac"])
# illustrative wetness: darker, glossier soil inside a growing radius around the probe tip
probe_tip = (0.85, -0.87, -1.25)
dist = nt.nodes.new("ShaderNodeVectorMath")
dist.operation = "DISTANCE"
geo = nt.nodes.new("ShaderNodeNewGeometry")
nt.links.new(geo.outputs["Position"], dist.inputs[0])
dist.inputs[1].default_value = probe_tip
wet = nt.nodes.new("ShaderNodeMapRange")
wet.inputs["From Min"].default_value = 0.8   # outer edge, metres
wet.inputs["From Max"].default_value = 0.25
wet.inputs["To Min"].default_value, wet.inputs["To Max"].default_value = 0.0, 1.0
wet.clamp = True
wet.interpolation_type = 'SMOOTHSTEP'
nt.links.new(dist.outputs["Value"], wet.inputs["Value"])
wetmix = nt.nodes.new("ShaderNodeMix")
wetmix.data_type = "RGBA"
wetmix.blend_type = "MULTIPLY"
wetmix.inputs["B"].default_value = (0.16, 0.15, 0.15, 1)
sand = nt.nodes.new("ShaderNodeMix")
sand.data_type = "RGBA"
sand.blend_type = "ADD"
sand.inputs["Factor"].default_value = 0.22
nt.links.new(tint.outputs["Result"], sand.inputs["A"])
nt.links.new(gr.outputs["Color"], sand.inputs["B"])
nt.links.new(sand.outputs["Result"], wetmix.inputs["A"])
nt.links.new(wet.outputs["Result"], wetmix.inputs["Factor"])
nt.links.new(wetmix.outputs["Result"], b.inputs["Base Color"])
rough = nt.nodes.new("ShaderNodeMapRange")
rough.inputs["To Min"].default_value, rough.inputs["To Max"].default_value = 0.92, 0.35
nt.links.new(wet.outputs["Result"], rough.inputs["Value"])
nt.links.new(rough.outputs["Result"], b.inputs["Roughness"])
bump = nt.nodes.new("ShaderNodeBump")
bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.5, 0.01
nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
# the wet zone grows over the film
wet.inputs["From Min"].default_value = 0.08
wet.inputs["From Min"].keyframe_insert("default_value", frame=1)
wet.inputs["From Min"].default_value = 0.85
wet.inputs["From Min"].keyframe_insert("default_value", frame=FRAMES)
soil.data.materials.append(m)

# ——— roots, exposed on the cut face ———
root = C.root_system(plane_y=-0.85, seed=9, scale=1.0, depth=2.0)
root.data.materials.append(C.mat("Root", (0.62, 0.52, 0.34), 0.55, Subsurface_Weight=0.2))

# ——— plant above the surface ———
lm = C.leaf_material()
stem_mat = C.mat("Stem", (0.10, 0.32, 0.06), 0.4)
bpy.ops.mesh.primitive_cylinder_add(radius=0.05, depth=0.4, location=(0, -0.8, 0.2), vertices=24)
bpy.context.object.data.materials.append(stem_mat)
for k in range(7):
    leaf = C.leaf_object("leaf%d" % k, 1.7 - 0.12 * (k % 3), 0.42, fold=0.25, arch=0.65, material=lm)
    leaf.location = (0, -0.8, 0.3 + 0.04 * (k % 3))
    leaf.rotation_euler = (math.radians(58 + 6 * (k % 3)), 0, math.radians(k * 360 / 7 + 12))
    leaf.scale = (1, 1, 1)

# ——— soil moisture probe ———
metal = C.mat("Steel", (0.75, 0.78, 0.78), 0.28, 1.0)
polymer = C.mat("Housing", (0.05, 0.07, 0.07), 0.35)
led = C.mat("LED", (0.2, 1.0, 0.2), 0.2, Emission_Color=(0.3, 1.0, 0.25, 1), Emission_Strength=6.0)
bpy.ops.mesh.primitive_cylinder_add(radius=0.045, depth=1.5, location=(0.85, -0.87, -0.55), vertices=32)
bpy.context.object.data.materials.append(metal)
bpy.ops.mesh.primitive_cone_add(radius1=0.045, radius2=0.0, depth=0.18, location=(0.85, -0.87, -1.39), vertices=32)
bpy.context.object.rotation_euler = (math.pi, 0, 0)
bpy.context.object.data.materials.append(metal)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.85, -0.87, 0.38))
h = bpy.context.object
h.scale = (0.22, 0.14, 0.26)
h.modifiers.new("b", "BEVEL").width = 0.03
h.data.materials.append(polymer)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.018, location=(0.85, -0.955, 0.45), segments=24, ring_count=12)
bpy.context.object.data.materials.append(led)

# ——— light and camera ———
C.world((0.02, 0.05, 0.05), 0.6, top=(0.06, 0.12, 0.12))
C.area((-3.0, -4.5, 3.0), (0.4, -0.8, -0.5), 800, 4.0, (1.0, 0.96, 0.9))
C.area((4.0, -3.0, 1.0), (0.4, -0.8, -0.8), 380, 3.0, (0.7, 0.9, 1.0))
C.area((0.0, -3.0, -3.5), (0.4, -0.8, -1.0), 260, 3.0, (1.0, 0.9, 0.8))
focus = C.empty("focus", (0.1, -0.8, 0.5))
cam = C.camera(40, 3.5, focus)
C.track(cam, focus)
C.key(cam, 1, location=(0.6, -5.2, 1.1))
C.key(cam, 120, location=(0.2, -4.0, 0.1))
C.key(cam, FRAMES, location=(1.2, -2.9, -1.15))
C.key(focus, 1, location=(0.1, -0.8, 0.6))
C.key(focus, 120, location=(0.0, -0.8, -0.2))
C.key(focus, FRAMES, location=(0.8, -0.8, -1.2))
C.smooth_fcurves()
scene.view_settings.exposure = -0.2
C.render(scene, opt)
