"""Film 05 — SIQAYA Platform. Real workspace captures presented as floating displays, 12 s.
Needs media/capture/*.png from scripts/capture_platform.mjs.
blender -b -P media/film05_showcase.py -- [--frame 150] [--scale 0.5] [--samples 48]"""
import math, os, sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

opt = C.args()
FRAMES = 360
scene, opt = C.setup("showcase", FRAMES, 30, opt)

shots = [("cap_dashboard", "Live telemetry"), ("cap_irrigation", "Irrigation status"), ("cap_analytics", "Historical analytics"),
         ("cap_twin_tank", "Digital twin"), ("cap_twin_section", "Root-zone section")]
STEP = 7.4
body_m = C.mat("Body", (0.03, 0.035, 0.04), 0.3, 0.6)
floor_m = C.mat("Floor", (0.012, 0.018, 0.02), 0.12)
ink = C.mat("Ink", (0.92, 0.96, 0.92), 0.5, Emission_Color=(0.92, 0.96, 0.92, 1), Emission_Strength=1.2)
accent = C.mat("Accent", (0.6, 0.85, 0.2), 0.4, Emission_Color=(0.6, 0.85, 0.2, 1), Emission_Strength=3.0)

bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, -2.0))
bpy.context.object.data.materials.append(floor_m)

W, H = 5.6, 3.5
for i, (name, title) in enumerate(shots):
    x, y = i * STEP, (0.8 if i % 2 else -0.4)
    rot = math.radians(-9 if i % 2 else 7)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 0))
    body = bpy.context.object
    body.scale = (W + 0.12, 0.08, H + 0.12)
    body.rotation_euler = (0, 0, rot)
    mod = body.modifiers.new("b", "BEVEL")
    mod.width, mod.segments = 0.05, 4
    body.data.materials.append(body_m)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x + math.sin(rot) * 0.05, y - math.cos(rot) * 0.05, 0), rotation=(math.pi / 2, 0, rot))
    scr = bpy.context.object
    scr.scale = (W, H, 1)
    m = bpy.data.materials.new("scr" + str(i))
    m.use_nodes = True
    nt = m.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(C.ROOT, "capture", name + ".png"))
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    nt.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.5
    scr.data.materials.append(m)
    bpy.ops.object.text_add(location=(x - W / 2, y - 0.1, -H / 2 - 0.75), rotation=(math.pi / 2, 0, rot))
    t = bpy.context.object
    t.data.body, t.data.size = title, 0.34
    t.data.materials.append(ink)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x - W / 2 + 0.12, y - 0.1, -H / 2 - 0.45), rotation=(0, 0, rot))
    bar = bpy.context.object
    bar.scale = (0.5, 0.02, 0.05)
    bar.data.materials.append(accent)

C.world((0.004, 0.008, 0.01), 0.5, top=(0.015, 0.03, 0.035))
C.area((4, -10, 8), (STEP * 2, 0, 0), 5000, 14, (1.0, 0.97, 0.92))
C.area((STEP * 4, -8, 6), (STEP * 2, 0, 0), 3000, 10, (0.7, 0.9, 1.0))
focus = C.empty("focus", (0, 0, 0))
cam = C.camera(50, 8.0, focus)
C.track(cam, focus)
per = FRAMES / len(shots)
for i, (name, title) in enumerate(shots):
    x = i * STEP
    f_hold = int(1 + i * per + per * 0.25)
    f_hold2 = int(1 + i * per + per * 0.75)
    for f in (f_hold, f_hold2):
        drift = (f - f_hold) * 0.012
        C.key(cam, f, location=(x - 1.2 + drift * 3, -12.4 + 1.2 * math.sin(i), 0.9 + 0.5 * (i % 2)))
        C.key(focus, f, location=(x + drift, 0, 0))
C.smooth_fcurves()
scene.view_settings.exposure = 0.0
C.render(scene, opt)
