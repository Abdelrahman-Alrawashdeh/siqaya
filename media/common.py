"""Shared Blender helpers for the SIQAYA films. Run through Blender: blender -b -P <film>.py -- [options]"""
import math, os, sys
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.abspath(__file__))


def args():
    """--frame N renders one frame; --scale 0.5 renders at half resolution; --out DIR; --samples N."""
    raw = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = {"frame": None, "scale": 1.0, "out": os.path.join(ROOT, "out"), "samples": 96}
    i = 0
    while i < len(raw):
        key = raw[i].lstrip("-")
        opt[key] = type(opt[key])(raw[i + 1]) if opt.get(key) is not None else raw[i + 1]
        i += 2
    if opt["frame"] is not None:
        opt["frame"] = int(opt["frame"])
    return opt


def setup(name, frames, fps=30, opt=None, w=1920, h=1080):
    opt = opt or args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                break
        except Exception:
            continue
    scene.cycles.samples = opt["samples"]
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 12
    scene.cycles.transmission_bounces = 12
    scene.cycles.glossy_bounces = 6
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.render.resolution_x = int(w * opt["scale"])
    scene.render.resolution_y = int(h * opt["scale"])
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.frame_start, scene.frame_end = 1, frames
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.render.use_overwrite = False   # lets an interrupted render resume
    scene.render.use_placeholder = True
    folder = os.path.join(opt["out"], name)
    os.makedirs(folder, exist_ok=True)
    if opt["frame"] is not None:
        scene.frame_set(opt["frame"])
        scene.render.filepath = os.path.join(folder, "test_%04d.png" % opt["frame"])
    else:
        scene.render.filepath = os.path.join(folder, "frame_")
    return scene, opt


def render(scene, opt):
    if opt["frame"] is not None:
        bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)


def world(color=(0.9, 0.95, 0.9), strength=0.6, top=None):
    w = bpy.data.worlds.new("world")
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes["Background"]
    if top is None:
        bg.inputs["Color"].default_value = (*color, 1)
        bg.inputs["Strength"].default_value = strength
    else:  # vertical gradient studio backdrop
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        nt.links.new(tc.outputs["Generated"], sep.inputs[0])
        nt.links.new(sep.outputs["Z"], ramp.inputs[0])
        ramp.color_ramp.elements[0].color = (*color, 1)
        ramp.color_ramp.elements[1].color = (*top, 1)
        nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = strength


def area(location, target, energy, size, color=(1, 1, 1), shape="RECTANGLE"):
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.object
    light.data.energy, light.data.size, light.data.color = energy, size, color
    light.data.shape = shape
    d = Vector(target) - Vector(location)
    light.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return light


def mat(name, base=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, **inputs):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for k, v in inputs.items():
        b.inputs[k.replace("_", " ")].default_value = v
    return m


def water_material(tint=(1, 1, 1)):
    m = mat("Water", tint, 0.0, Transmission_Weight=1.0, IOR=1.333, Specular_IOR_Level=0.6)
    return m


def camera(lens=50, fstop=None, focus=None):
    data = bpy.data.cameras.new("cam")
    data.lens = lens
    data.sensor_width = 36
    if fstop:
        data.dof.use_dof = True
        data.dof.aperture_fstop = fstop
        if focus is not None:
            data.dof.focus_object = focus
    cam = bpy.data.objects.new("cam", data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    return cam


def empty(name, location):
    e = bpy.data.objects.new(name, None)
    e.location = location
    bpy.context.scene.collection.objects.link(e)
    return e


def track(cam, target):
    c = cam.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = target, "TRACK_NEGATIVE_Z", "UP_Y"


def key(obj, frame, **props):
    for attr, value in props.items():
        setattr(obj, attr, value)
        obj.keyframe_insert(attr, frame=frame)


def smooth_fcurves():
    for action in bpy.data.actions:
        for fc in action.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"


# ——— botanical helpers shared by several films ———
import random as _random
import bmesh


def leaf_material(name="Leaf", tint=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.get("leaf_veins.png") or bpy.data.images.load(os.path.join(ROOT, "assets", "leaf_veins.png"))
    tex.image.colorspace_settings.name = "Non-Color"
    tex.extension = "EXTEND"
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 8
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.005 * tint, 0.07, 0.008, 1)
    ramp.color_ramp.elements[1].color = (0.03 * tint, 0.21, 0.018, 1)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["B"].default_value = (0.22, 0.40, 0.08, 1)
    nt.links.new(ramp.outputs["Color"], mix.inputs["A"])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.45
    mr.inputs["From Max"].default_value = 0.95
    mr.inputs["To Max"].default_value = 0.7
    nt.links.new(tex.outputs["Color"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.28
    bump.inputs["Distance"].default_value = 0.02
    nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Subsurface Weight"].default_value = 0.35
    bsdf.inputs["Subsurface Radius"].default_value = (0.25, 0.6, 0.1)
    bsdf.inputs["Subsurface Scale"].default_value = 0.08
    bsdf.inputs["Coat Weight"].default_value = 0.25
    bsdf.inputs["Coat Roughness"].default_value = 0.2
    return m


def leaf_object(name, length, half_width, fold=0.22, arch=0.5, ripple=0.04, nx=36, ny=56, material=None):
    """Leaf blade along +Y from the origin, UV-mapped to the vein texture. `arch` bends the tip downward."""
    def hw(v):
        return half_width * (math.sin(math.pi * min(max(v, 0), 1) ** 0.72) ** 0.85)

    def z(x, y):
        v = y / length
        w = max(hw(v), 1e-3)
        ax = math.sqrt(x * x + 0.003)
        return fold * ax ** 1.1 - arch * v * v * length * 0.5 + ripple * math.sin(y * 9) * (abs(x) / w) ** 2.2

    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UV")
    grid = []
    for j in range(ny + 1):
        v = j / ny
        row = []
        for i in range(nx + 1):
            x = (2 * i / nx - 1) * hw(v)
            y = v * length
            row.append(bm.verts.new((x, y, z(x, y))))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for loop, (u, v) in zip(f.loops, ((i / nx, j / ny), ((i + 1) / nx, j / ny), ((i + 1) / nx, (j + 1) / ny), (i / nx, (j + 1) / ny))):
                loop[uvl].uv = (u, v)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if material:
        mesh.materials.append(material)
    return obj


def root_system(plane_y=-0.78, seed=5, scale=1.0, depth=1.9):
    """Branching root system drawn as one bevelled curve; lies in the XZ plane at `plane_y`, hanging from z=0."""
    rnd = _random.Random(seed)
    cu = bpy.data.curves.new("roots", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 1.0
    cu.bevel_resolution = 3
    cu.use_fill_caps = True

    def spline(points):
        sp = cu.splines.new("POLY")
        sp.points.add(len(points) - 1)
        for p, (x, y, z, r) in zip(sp.points, points):
            p.co = (x, y, z, 1)
            p.radius = r

    def grow(x, z, angle, length, radius, level):
        pts, steps = [], max(6, int(length * 14))
        for s in range(steps + 1):
            t = s / steps
            angle += rnd.uniform(-0.2, 0.2) - angle * 0.06  # slight gravitropism
            x += math.sin(angle) * length / steps
            z -= math.cos(angle) * length / steps
            rad = radius * (1 - 0.85 * t) + 0.0025
            pts.append((x, plane_y - 0.55 * rad, z, rad))   # half-embedded in the cut face
            if level < 4 and 0.1 < t < 0.92 and rnd.random() < (0.3 if level < 2 else 0.2):
                side = rnd.choice((-1, 1))
                grow(x, z, angle + side * rnd.uniform(0.7, 1.25), length * rnd.uniform(0.3, 0.5), radius * 0.6, level + 1)
        spline(pts)

    grow(0.0, 0.02, 0.0, depth * scale, 0.034 * scale, 0)
    for k in range(16):
        side = -1 if k % 2 else 1
        grow(0.0, -0.08 - k * 0.075, side * rnd.uniform(0.9, 1.35), 1.2 * scale * rnd.uniform(0.5, 1.0), 0.018 * scale, 1)
    obj = bpy.data.objects.new("roots", cu)
    bpy.context.scene.collection.objects.link(obj)
    return obj
