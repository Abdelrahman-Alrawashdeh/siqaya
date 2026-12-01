"""Film 04 — Connected Intelligence. ESP32-S3 board, sensors, wiring, then into the real SIQAYA workspace. 10 s.
The final screen uses an actual capture (media/capture/cap_dashboard.png from scripts/capture_platform.mjs).
blender -b -P media/film04_connected.py -- [--frame 150] [--scale 0.5] [--samples 64]"""
import math, os, random, sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

opt = C.args()
FRAMES = 300
scene, opt = C.setup("connected", FRAMES, 30, opt)
random.seed(8)

pcb = C.mat("PCB", (0.012, 0.03, 0.026), 0.32)
metal = C.mat("Shield", (0.78, 0.8, 0.8), 0.3, 1.0)
black = C.mat("Black", (0.012, 0.012, 0.014), 0.45)
gold = C.mat("Gold", (0.9, 0.68, 0.25), 0.22, 1.0)
copper = C.mat("Copper", (0.85, 0.45, 0.25), 0.25, 1.0)
white = C.mat("Silk", (0.9, 0.92, 0.9), 0.5)
desk = C.mat("Desk", (0.018, 0.022, 0.026), 0.28)
lime = C.mat("Pulse", (0.77, 0.95, 0.35), 0.2, Emission_Color=(0.77, 0.95, 0.35, 1), Emission_Strength=10.0)
ledg = C.mat("LED", (0.2, 1, 0.2), 0.2, Emission_Color=(0.3, 1.0, 0.25, 1), Emission_Strength=7.0)


def box(name, size, loc, material, bevel=0.02, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name, o.scale = name, size
    if bevel:
        m = o.modifiers.new("b", "BEVEL")
        m.width, m.segments = bevel, 2
    o.data.materials.append(material)
    return o


def text(body, loc, size, material, rot=(0, 0, 0)):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    t = bpy.context.object
    t.data.body, t.data.size, t.data.extrude = body, size, 0.004
    t.data.align_x = "CENTER"
    t.data.materials.append(material)
    return t


box("desk", (80, 80, 0.2), (0, 0, -0.1), desk, 0)

# ——— ESP32-S3 development board (scaled ×10) ———
box("pcb", (2.8, 5.4, 0.12), (0, 0, 0.06), pcb, 0.04)
box("shield", (1.8, 2.2, 0.2), (0, 1.1, 0.22), metal, 0.03)
text("ESP32-S3", (0, 1.15, 0.325), 0.26, black)
text("WROOM-1", (0, 0.8, 0.325), 0.16, black)
box("antenna_zone", (1.8, 0.62, 0.13), (0, 2.4, 0.13), black, 0.02)
# meander antenna trace
cu = bpy.data.curves.new("meander", "CURVE")
cu.dimensions, cu.bevel_depth = "3D", 0.016
sp = cu.splines.new("POLY")
pts = []
for i in range(14):
    x = -0.8 + i * 0.123
    pts += [(x, 2.2 + (0.0 if i % 2 == 0 else 0.4), 0.2), (x + 0.06, 2.2 + (0.4 if i % 2 == 0 else 0.0), 0.2)]
sp.points.add(len(pts) - 1)
for p, v in zip(sp.points, pts):
    p.co = (*v, 1)
mo = bpy.data.objects.new("meander", cu)
scene.collection.objects.link(mo)
cu.materials.append(gold)
for sx, label in ((-1, "USB"), (1, "UART")):
    box("usb" + label, (0.95, 0.78, 0.34), (sx * 0.62, -2.5, 0.28), metal, 0.05)
    box("usbin" + label, (0.72, 0.05, 0.12), (sx * 0.62, -2.9, 0.3), black, 0.01)
for sx in (-1, 1):  # female headers + gold pins
    box("header", (0.26, 4.9, 0.56), (sx * 1.27, 0.0, 0.4), black, 0.015)
    for k in range(22):
        y = -2.3 + k * 0.215
        bpy.ops.mesh.primitive_cylinder_add(radius=0.045, depth=0.02, location=(sx * 1.27, y, 0.688), vertices=16)
        bpy.context.object.data.materials.append(gold)
for k in range(8):  # ICs and passives
    box("ic", (0.34, 0.34, 0.08), (random.uniform(-0.6, 0.6), random.uniform(-1.4, -0.2), 0.16), black, 0.01)
    box("r", (0.1, 0.05, 0.04), (random.uniform(-0.8, 0.8), random.uniform(-1.8, 0.0), 0.14), gold, 0.005)
for sx in (-0.6, 0.6):
    box("btn", (0.26, 0.26, 0.14), (sx, -1.7, 0.19), metal, 0.03)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.05, location=(0.0, -1.1, 0.16))
bpy.context.object.data.materials.append(ledg)
text("SIQAYA EDGE", (0, -0.55, 0.125), 0.2, white)

# ——— sensors ———
dht = box("dht", (1.5, 1.2, 0.8), (-5.8, 1.2, 0.4), white, 0.06)
for k in range(8):
    box("grid", (1.3, 0.03, 0.04), (-5.8, 0.6, 0.12 + k * 0.08), black, 0)
for k in range(4):
    box("pin", (0.04, 0.04, 0.5), (-6.15 + k * 0.23, 0.45, 0.0), metal, 0)
box("soil_pcb", (1.3, 5.2, 0.08), (6.0, 0.3, 0.05), pcb, 0.03, rot=(0, 0, math.radians(8)))
box("soil_pads", (0.9, 2.8, 0.01), (5.97, -0.8, 0.1), gold, 0, rot=(0, 0, math.radians(8)))
box("lux_pcb", (1.5, 1.2, 0.08), (-4.7, -3.4, 0.05), C.mat("Blue", (0.02, 0.1, 0.35), 0.32), 0.03)
box("lux_chip", (0.4, 0.4, 0.14), (-4.7, -3.4, 0.14), white, 0.02)

# ——— wiring with travelling data pulses ———
def wire(name, pts, color):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = "3D", 0.05, 6, True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(pts) - 1)
    for bp, v in zip(sp.bezier_points, pts):
        bp.co = v
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    o = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(o)
    cu.materials.append(C.mat(name, color, 0.4))
    return o


def pulses(obj, n, offset=0.0):
    for k in range(n):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, location=(0, 0, 0), segments=16, ring_count=8)
        s = bpy.context.object
        s.data.materials.append(lime)
        c = s.constraints.new("FOLLOW_PATH")
        c.target, c.use_fixed_location, c.use_curve_follow = obj, True, False
        base = (k / n + offset) % 1.0
        for lap in range(3):
            c.offset_factor = 0.0
            c.keyframe_insert("offset_factor", frame=1 + lap * 100 + int(base * 100))
            c.offset_factor = 1.0
            c.keyframe_insert("offset_factor", frame=100 + lap * 100 + int(base * 100))


w1 = wire("w_dht", [(-1.27, 1.2, 0.72), (-2.6, 1.8, 1.4), (-4.2, 1.9, 0.9), (-5.8, 0.5, 0.0)], (0.75, 0.1, 0.08))
w2 = wire("w_soil", [(1.27, -0.4, 0.72), (2.8, -1.4, 1.5), (4.6, -1.6, 0.8), (5.9, -2.6, 0.12)], (0.9, 0.7, 0.1))
w3 = wire("w_lux", [(-1.27, -1.6, 0.72), (-2.4, -2.6, 1.2), (-3.6, -3.4, 0.7), (-4.5, -3.4, 0.14)], (0.1, 0.35, 0.8))
for w, off in ((w1, 0.0), (w2, 0.3), (w3, 0.6)):
    for o in bpy.data.objects:
        pass
    pulses(w, 3, off)
    w.data.use_path = True

# ——— the SIQAYA workspace on a real display, behind the hardware ———
SCREEN_Y = 14.0
box("monitor", (12.2, 0.3, 7.0), (0, SCREEN_Y, 4.2), black, 0.1)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, SCREEN_Y - 0.17, 4.2), rotation=(math.pi / 2, 0, 0))
scr = bpy.context.object
scr.scale = (11.6, 6.5, 1)
sm = bpy.data.materials.new("Screen")
sm.use_nodes = True
nt = sm.node_tree
tex = nt.nodes.new("ShaderNodeTexImage")
shot = os.path.join(C.ROOT, "capture", "cap_dashboard.png")
tex.image = bpy.data.images.load(shot)
b = nt.nodes["Principled BSDF"]
nt.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
b.inputs["Base Color"].default_value = (0, 0, 0, 1)
b.inputs["Emission Strength"].default_value = 1.9
scr.data.materials.append(sm)
box("stand", (0.5, 0.5, 2.4), (0, SCREEN_Y + 0.3, 1.0), metal, 0.03)

# ——— lights and camera ———
C.world((0.004, 0.008, 0.01), 0.5, top=(0.012, 0.025, 0.03))
C.area((-6.0, -6.0, 7.0), (0, 0, 0.3), 2200, 6.0, (1.0, 0.94, 0.86))
C.area((8.0, 3.0, 4.0), (0, 0.5, 0.3), 1400, 5.0, (0.6, 0.85, 1.0))
C.area((0.0, 8.0, 6.0), (0, 2.0, 0.3), 800, 8.0, (0.85, 1.0, 0.7))
focus = C.empty("focus", (0, 1.4, 0.3))
cam = C.camera(60, 2.2, focus)
C.track(cam, focus)
C.key(cam, 1, location=(-4.4, -5.2, 2.4))
C.key(cam, 100, location=(-0.6, -4.6, 1.9))
C.key(cam, 190, location=(3.2, -4.8, 2.6))
C.key(cam, FRAMES, location=(0.0, -2.2, 4.3))
C.key(focus, 1, location=(-0.3, 1.6, 0.3))
C.key(focus, 100, location=(0.0, 1.2, 0.3))
C.key(focus, 190, location=(0.4, 0.8, 0.5))
C.key(focus, FRAMES, location=(0.0, SCREEN_Y - 0.17, 4.2))
cam.data.lens = 60
cam.data.keyframe_insert("lens", frame=190)
cam.data.lens = 46
cam.data.keyframe_insert("lens", frame=FRAMES)
cam.data.dof.aperture_fstop = 2.2
cam.data.dof.keyframe_insert("aperture_fstop", frame=190)
cam.data.dof.aperture_fstop = 16
cam.data.dof.keyframe_insert("aperture_fstop", frame=FRAMES)
C.smooth_fcurves()
for act in bpy.data.actions:
    for fc in act.fcurves:
        if "offset_factor" in fc.data_path:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
scene.view_settings.exposure = 0.0
C.render(scene, opt)
