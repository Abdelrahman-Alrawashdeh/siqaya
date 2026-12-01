"""Film 03 — Precision Irrigation. Reservoir, pump, pipes, planter, drip emitters and sensor modules, 10 s.
Water movement is ILLUSTRATIVE (bubbles in the line, drips) — SIQAYA reports a relay command, not flow.
blender -b -P media/film03_irrigation.py -- [--frame 150] [--scale 0.5] [--samples 64]"""
import math, os, random, sys
import bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C

opt = C.args()
FRAMES = 300
scene, opt = C.setup("irrigation", FRAMES, 30, opt)
random.seed(4)

# ——— materials ———
steel = C.mat("Steel", (0.8, 0.82, 0.82), 0.25, 1.0)
polymer = C.mat("Polymer", (0.04, 0.06, 0.06), 0.4)
white = C.mat("White", (0.85, 0.87, 0.85), 0.35)
pvc = C.mat("PVC", (0.78, 0.8, 0.78), 0.3)
glass = C.mat("Glass", (1, 1, 1), 0.03, Transmission_Weight=1.0, IOR=1.46)
water = C.mat("TankWater", (0.40, 0.76, 0.95), 0.02, Transmission_Weight=0.92, IOR=1.333)
floor_m = C.mat("Floor", (0.78, 0.8, 0.78), 0.45)
soil_m = C.mat("Soil", (0.09, 0.055, 0.03), 0.95)
tray_m = C.mat("Tray", (0.07, 0.17, 0.12), 0.4)
accent = C.mat("Accent", (0.2, 0.55, 0.12), 0.4)
led = C.mat("LED", (0.2, 1.0, 0.2), 0.2, Emission_Color=(0.3, 1.0, 0.25, 1), Emission_Strength=0.0)
leaf_m = C.leaf_material()


def box(name, size, loc, material, bevel=0.015):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name, o.scale = name, size
    if bevel:
        o.modifiers.new("bevel", "BEVEL").width = bevel
        o.modifiers["bevel"].segments = 3
    o.data.materials.append(material)
    return o


def cyl(radius, depth, loc, material, rot=(0, 0, 0), verts=48):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, vertices=verts, rotation=rot)
    o = bpy.context.object
    o.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return o


def fillet(points, r, n=8):
    out = [Vector(points[0])]
    for i in range(1, len(points) - 1):
        p0, p1, p2 = Vector(points[i - 1]), Vector(points[i]), Vector(points[i + 1])
        d1, d2 = (p0 - p1).normalized(), (p2 - p1).normalized()
        theta = d1.angle(d2)
        t = min(r / math.tan(theta / 2), (p0 - p1).length * 0.45, (p2 - p1).length * 0.45)
        a, b = p1 + d1 * t, p1 + d2 * t
        for k in range(n + 1):
            u = k / n
            out.append((1 - u) ** 2 * a + 2 * u * (1 - u) * p1 + u * u * b)
    out.append(Vector(points[-1]))
    return out


def pipe(name, points, radius, material, r=0.25):
    pts = fillet(points, r)
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = radius, 6, True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, v in zip(sp.points, pts):
        p.co = (v.x, v.y, v.z, 1)
    o = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(o)
    cu.materials.append(material)
    return o


# ——— studio floor ———
box("floor", (30, 30, 0.1), (0, 0, -0.05), floor_m, 0)

# ——— reservoir ———
TX, TY = -3.0, 0.0
box("tank_glass", (1.5, 1.1, 1.3), (TX, TY, 0.75), glass, 0.06)
box("tank_water", (1.42, 1.02, 0.84), (TX, TY, 0.43), water, 0.04)
box("tank_base", (1.62, 1.22, 0.1), (TX, TY, 0.05), polymer, 0.03)
box("tank_lid", (1.6, 1.2, 0.08), (TX, TY, 1.44), steel, 0.03)
for sx in (-1, 1):
    for sy in (-1, 1):
        cyl(0.025, 1.34, (TX + sx * 0.78, TY + sy * 0.58, 0.75), steel, verts=16)
cyl(0.09, 0.2, (TX + 0.78, TY, 0.28), pvc, rot=(0, math.pi / 2, 0), verts=32)   # outlet fitting

# ——— pump ———
PX = -1.3
cyl(0.26, 0.62, (PX, TY, 0.36), polymer, rot=(0, math.pi / 2, 0))                      # motor
for k in range(9):
    cyl(0.275, 0.03, (PX - 0.22 + k * 0.055, TY, 0.36), steel, rot=(0, math.pi / 2, 0), verts=48)  # cooling fins
cyl(0.33, 0.2, (PX + 0.42, TY, 0.36), steel, rot=(0, math.pi / 2, 0))                    # volute
cyl(0.1, 0.34, (PX + 0.5, TY, 0.62), steel, verts=32)                                     # discharge
box("pump_plate", (1.5, 0.7, 0.07), (PX + 0.1, TY, 0.035), steel, 0.02)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.035, location=(PX - 0.35, TY - 0.28, 0.5))
bpy.context.object.data.materials.append(led)
led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.0
led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].keyframe_insert("default_value", frame=1)
led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.0
led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].keyframe_insert("default_value", frame=40)
led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 9.0
led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].keyframe_insert("default_value", frame=48)

# ——— planter ———
BX0, BX1, BY, BZ = 0.2, 4.4, 0.0, 0.5
box("tray", (BX1 - BX0, 1.3, 0.44), ((BX0 + BX1) / 2, BY, 0.24), tray_m, 0.05)
box("tray_soil", (BX1 - BX0 - 0.1, 1.2, 0.04), ((BX0 + BX1) / 2, BY, 0.47), soil_m, 0.01)
box("tray_legs", (BX1 - BX0 - 0.3, 0.9, 0.06), ((BX0 + BX1) / 2, BY, 0.03), polymer, 0.01)


def rosette(x, y, n=9, length=0.62, hw=0.24):
    for k in range(n):
        leaf = C.leaf_object("lf", length * (0.8 + 0.2 * random.random()), hw, fold=0.2, arch=0.6, nx=18, ny=26, material=leaf_m)
        leaf.location = (x, y, 0.5)
        leaf.rotation_euler = (math.radians(50 + 18 * (k % 3) - 6 * (k // 3)), 0, math.radians(k * 360 / n + random.uniform(-14, 14)))


plant_x = [0.9, 1.9, 2.9, 3.8]
for px_ in plant_x:
    rosette(px_, BY - 0.05)

# ——— pipes (glass-clear line with inner water, then PVC runs) ———
line = [(TX + 0.88, TY, 0.28), (TX + 1.1, TY, 0.28), (PX - 0.5, TY, 0.36)]
pump_in = pipe("in", [(TX + 0.88, TY, 0.28), (PX - 0.55, TY, 0.28), (PX - 0.55, TY, 0.36)], 0.07, pvc, r=0.12)
run = [(PX + 0.5, TY, 0.78), (PX + 0.5, TY, 1.1), (0.0, TY - 0.9, 1.1), (0.0, TY - 0.9, 0.62), (4.7, TY - 0.9, 0.62)]
main = pipe("main", run, 0.06, glass, r=0.22)
inner = pipe("inner", run, 0.045, water, r=0.22)
# manifold + drip lines above each plant
drip_pts = []
for px_ in plant_x:
    pipe("branch", [(px_, TY - 0.9, 0.62), (px_, TY - 0.9, 0.84), (px_, TY - 0.42, 0.84)], 0.022, polymer, r=0.06)
    drip_pts.append((px_, TY - 0.42, 0.8))
    box("emitter", (0.06, 0.06, 0.05), (px_, TY - 0.42, 0.82), steel, 0.01)

# bubbles travelling through the line (illustrative flow)
bubble_m = C.mat("Bubble", (1, 1, 1), 0.0, Transmission_Weight=1.0, IOR=1.1)
for k in range(14):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, location=(0, 0, 0), segments=24, ring_count=12)
    b = bpy.context.object
    b.data.materials.append(bubble_m)
    c = b.constraints.new("FOLLOW_PATH")
    c.target, c.use_fixed_location, c.use_curve_follow = main, True, False
    base = k / 14
    for lap in range(2):
        c.offset_factor = (base + lap * 0.0) % 1.0
        c.keyframe_insert("offset_factor", frame=1 + lap * 150)
        c.offset_factor = 1.0
        c.keyframe_insert("offset_factor", frame=150 + lap * 150)
    # linear motion
main.data.use_path = True

# drips falling onto the soil
drop_m = C.water_material()
for i, (x, y, z) in enumerate(drip_pts):
    for k in range(2):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, location=(x + (k - 0.5) * 0.02, y, z), segments=24, ring_count=12)
        d = bpy.context.object
        d.data.materials.append(drop_m)
        off = 50 + i * 9 + k * 20
        for cycle in range(6):
            f = off + cycle * 44
            if f > FRAMES: break
            for frame, zz, sc in ((f, z, 0.01), (f + 8, z - 0.01, 1.0), (f + 14, 0.52, 1.0), (f + 16, 0.5, 0.01), (f + 17, z, 0.01)):
                d.location.z, d.scale = zz, (sc, sc, sc * 1.25 if sc == 1.0 else sc)
                d.keyframe_insert("location", index=2, frame=frame)
                d.keyframe_insert("scale", frame=frame)

# ——— sensors: soil probe, controller box, climate mast ———
cyl(0.018, 0.75, (1.4, BY + 0.25, 0.28), steel, verts=16)
box("probe_head", (0.1, 0.07, 0.16), (1.4, BY + 0.25, 0.72), polymer, 0.015)
box("ctrl", (0.42, 0.14, 0.3), (-0.6, 1.05, 0.55), white, 0.02)
box("ctrl_pcb", (0.34, 0.01, 0.2), (-0.6, 0.97, 0.55), accent, 0)
cyl(0.02, 1.1, (-0.6, 1.05, 0.28), steel, verts=16)
cyl(0.02, 1.5, (4.6, 0.7, 0.75), steel, verts=16)
box("climate", (0.17, 0.17, 0.17), (4.6, 0.7, 1.55), white, 0.02)

# ——— light and camera ———
C.world((0.55, 0.6, 0.58), 0.8, top=(0.95, 0.97, 0.95))
C.area((-4.0, -6.0, 5.5), (1.0, 0.0, 0.5), 1500, 6.0, (1.0, 0.97, 0.92))
C.area((5.0, 4.0, 4.0), (1.0, 0.0, 0.6), 700, 5.0, (0.85, 0.93, 1.0))
focus = C.empty("focus", (-1.6, 0, 0.6))
cam = C.camera(45, 3.2, focus)
C.track(cam, focus)
C.key(cam, 1, location=(-5.8, -5.2, 1.9))
C.key(cam, 150, location=(-0.6, -5.4, 1.5))
C.key(cam, FRAMES, location=(3.4, -4.0, 1.25))
C.key(focus, 1, location=(-2.9, 0, 0.8))
C.key(focus, 150, location=(-0.2, 0, 0.8))
C.key(focus, FRAMES, location=(2.2, -0.2, 0.62))
C.smooth_fcurves()
# bubbles must move at constant speed: force linear on offset_factor curves
for act in bpy.data.actions:
    for fc in act.fcurves:
        if "offset_factor" in fc.data_path:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
scene.view_settings.exposure = 0.3
C.render(scene, opt)
