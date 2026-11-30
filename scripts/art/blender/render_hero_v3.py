"""
Web Legend hero master v3: stylised Mir-inspired 3D masters -> 2D sprite layers.

This is the generation stage of the asset pipeline (ADR-067). It renders raw
per-direction, per-frame, per-layer images into
`content/assets/source/<sheet>/<layer>/`. The deterministic build stage
(`content/assets/buildSpritesV3.ts`) downsamples, cel-shades, inks and packs.

Why layers: an actor is composed at runtime from body/armor/helm/weapon/cape,
so every equipment combination reuses the same sheets instead of baking one
atlas per combination.

Usage:
  /opt/blender/blender -b -P scripts/art/blender/render_hero_v3.py -- crimson
  /opt/blender/blender -b -P scripts/art/blender/render_hero_v3.py -- azure --preview
  BLENDER_GPU_INDEX=3 /opt/blender/blender -b -P ... -- crimson
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
SOURCE_DIR = os.path.join(ROOT, "content", "assets", "source")

# Row order must match contracts CHARACTER_DIRECTIONS (ADR-065).
DIRECTIONS = ["n", "e", "s", "w", "ne", "se", "sw", "nw"]
DIRECTION_ANGLE = {"ne": 0, "e": 45, "se": 90, "s": 135, "sw": 180, "w": 225, "nw": 270, "n": 315}

FRAME_SIZE = 192
FRAME_HEIGHT = 288
RENDER_SAMPLES = 16
CAMERA_TARGET_Z = 1.00
ORTHO_SCALE = 2.16

# Counts follow the measured Mir 2 baseline (docs/ART_BASELINE.md):
# idle 4, walk 6, cast 6, hurt 2, death 6, attack 6. 30 used of 32 columns
# (ADR-069).
IDLE = (0, 1, 2, 3)
WALK = (4, 5, 6, 7, 8, 9)
ATTACK = (10, 11, 12, 13, 14, 15)
CAST = (16, 17, 18, 19, 20, 21)
HURT = (22, 23)
DEATH = (24, 25, 26, 27, 28, 29)
FRAME_COUNT = 32

LAYERS = ("cape", "body", "armor", "helm", "weapon")

# Two reviewed looks. Colours are linear-ish sRGB values baked into materials;
# the build stage re-saturates and quantises, so keep them clean and separated.
LOOKS = {
    "crimson": {
        "sheet": "hero_warrior_v3",
        "armor": (0.46, 0.060, 0.048),
        "armor_dark": (0.135, 0.016, 0.013),
        "trim": (0.78, 0.55, 0.13),
        "cloth": (0.30, 0.035, 0.035),
        "leather": (0.115, 0.072, 0.045),
        "skin": (0.74, 0.52, 0.38),
        "steel": (0.52, 0.54, 0.58),
        "steel_dark": (0.27, 0.29, 0.33),
        "hair": (0.075, 0.05, 0.035),
        "cape": (0.36, 0.045, 0.05),
        "weapon": "greatsword",
    },
    "azure": {
        "sheet": "hero_warrior_v3_azure",
        "armor": (0.085, 0.165, 0.345),
        "armor_dark": (0.024, 0.048, 0.105),
        "trim": (0.72, 0.745, 0.80),
        "cloth": (0.055, 0.09, 0.20),
        "leather": (0.10, 0.075, 0.06),
        "skin": (0.74, 0.52, 0.38),
        "steel": (0.62, 0.65, 0.70),
        "steel_dark": (0.30, 0.33, 0.38),
        "hair": (0.075, 0.05, 0.035),
        "cape": (0.07, 0.11, 0.24),
        "weapon": "sabre",
    },
}


def parse_args() -> tuple[str, bool]:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    look = argv[0] if argv else "crimson"
    if look not in LOOKS:
        raise SystemExit(f"unknown look: {look}")
    return look, "--preview" in argv


# ---------------------------------------------------------------- scene setup


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = RENDER_SAMPLES
    scene.cycles.use_denoising = True
    scene.render.resolution_x = FRAME_SIZE
    scene.render.resolution_y = FRAME_HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"

    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "CUDA"
    prefs.get_devices()
    want = {int(os.environ.get("BLENDER_GPU_INDEX", "3"))}
    for index, device in enumerate(prefs.devices):
        device.use = index in want and device.type == "CUDA"
    if any(device.use for device in prefs.devices):
        scene.cycles.device = "GPU"
    else:
        scene.cycles.device = "CPU"


# ------------------------------------------------------------------ materials


def material(name: str, color, metallic=0.0, roughness=0.6, bump=0.0, scale=60.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if bump > 0.0:
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = 4.0
        noise.inputs["Roughness"].default_value = 0.6
        bump_node = tree.nodes.new("ShaderNodeBump")
        bump_node.inputs["Strength"].default_value = bump
        bump_node.inputs["Distance"].default_value = 0.02
        tree.links.new(noise.outputs["Fac"], bump_node.inputs["Height"])
        tree.links.new(bump_node.outputs["Normal"], bsdf.inputs["Normal"])
    mat.diffuse_color = (*color, 1.0)
    return mat


def glow(name: str, color, strength=3.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


# ------------------------------------------------------------------- geometry


def _finish(obj, mat, smooth=True, subsurf=0, bevel=0.0):
    if bevel > 0.0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if subsurf > 0:
        mod = obj.modifiers.new("subsurf", "SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if smooth:
        for poly in obj.data.polygons:
            poly.use_smooth = True
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def box(name, size, location, mat, bevel=0.01, rotation=(0, 0, 0), subsurf=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, mat, smooth=False, subsurf=subsurf, bevel=bevel)


def tapered(name, bottom, top, height, location, mat, bevel=0.008, rotation=(0, 0, 0)):
    """Rectangular frustum: `bottom`/`top` are (halfX, halfY) at each end."""
    bm = bmesh.new()
    bz, tz = -height / 2, height / 2
    ring = []
    for z, (hx, hy) in ((bz, bottom), (tz, top)):
        ring.append([bm.verts.new((sx * hx, sy * hy, z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for index in range(4):
        nxt = (index + 1) % 4
        bm.faces.new((ring[0][index], ring[0][nxt], ring[1][nxt], ring[1][index]))
    bm.faces.new(ring[0][::-1])
    bm.faces.new(ring[1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.view_layer.objects.active = obj
    return _finish(obj, mat, bevel=bevel)


def sphere(name, radius, location, mat, scale=(1, 1, 1), rotation=(0, 0, 0), segments=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, radius=radius, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, mat, smooth=True)


def shell(name, radius, scale, location, mat, cut_z=0.15, thickness=0.022, rotation=(0, 0, 0), segments=32):
    """Upper cap of a stretched sphere, solidified into an armour plate."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=20, radius=radius, location=(0, 0, 0))
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        plane_co=(0, 0, cut_z * radius * scale[2]),
        plane_no=(0, 0, 1),
        clear_outer=False,
        clear_inner=True,
    )
    bm.to_mesh(obj.data)
    bm.free()

    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)

    obj.location = location
    obj.rotation_euler = rotation
    return _finish(obj, mat, smooth=False)


def cone(name, r1, r2, depth, location, mat, rotation=(0, 0, 0), vertices=20):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=r1, radius2=r2, depth=depth, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    return _finish(obj, mat, smooth=True)


def tube(name, points, radii, mat, sides=10):
    """Sweep a circle along a polyline; used for horns and curved cloth edges."""
    bm = bmesh.new()
    rings = []
    for index, point in enumerate(points):
        if index < len(points) - 1:
            tangent = (Vector(points[index + 1]) - Vector(point)).normalized()
        else:
            tangent = (Vector(point) - Vector(points[index - 1])).normalized()
        up = Vector((0, 0, 1))
        if abs(tangent.dot(up)) > 0.95:
            up = Vector((0, 1, 0))
        side = tangent.cross(up).normalized()
        up = side.cross(tangent).normalized()
        ring = []
        for step in range(sides):
            angle = step / sides * math.tau
            offset = side * math.cos(angle) * radii[index] + up * math.sin(angle) * radii[index]
            ring.append(bm.verts.new(Vector(point) + offset))
        rings.append(ring)
    for index in range(len(rings) - 1):
        for step in range(sides):
            nxt = (step + 1) % sides
            bm.faces.new((rings[index][step], rings[index][nxt], rings[index + 1][nxt], rings[index + 1][step]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    return _finish(obj, mat)


def grid_sheet(name, nu, nv, fn, mat, thickness=0.012):
    bm = bmesh.new()
    verts = [[bm.verts.new(fn(i / (nu - 1), j / (nv - 1))) for j in range(nv)] for i in range(nu)]
    for i in range(nu - 1):
        for j in range(nv - 1):
            bm.faces.new((verts[i][j], verts[i + 1][j], verts[i + 1][j + 1], verts[i][j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 0.0
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return _finish(obj, mat, smooth=True)


def capsule(name, points, radii, mat, squash_y=1.0):
    """Tapered tube through the joints; squash_y flattens it into a torso."""
    obj = tube(name, points, radii, mat)
    if squash_y != 1.0:
        obj.scale = (1.0, squash_y, 1.0)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return obj


# --------------------------------------------------------------------- pieces


def build_cape(m, parts):
    def surface(u, v):
        x_span = 0.095 + 0.175 * v
        x = (u - 0.5) * 2 * x_span
        z = 1.50 - v * 0.90
        # Fold the cloth close to the back and let the hem flare slightly.
        y = 0.098 + 0.052 * v * v - 0.022 * math.cos(u * math.pi * 2.0) * v
        x += 0.018 * math.sin(v * math.pi) * (1 if u > 0.5 else -1)
        return (x, y, z)

    cape = grid_sheet("cape", 11, 13, surface, m["cape"], thickness=0.010)
    parts.append(cape)

    # Collar mantle over the shoulders anchors the cape visually.
    mantle = shell("mantle", 0.30, (1.0, 0.92, 0.42), (0, 0.01, 1.52), m["cape"], cut_z=-0.30, thickness=0.016)
    parts.append(mantle)
    return cape


def build_body(m, parts):
    """Explicit joint-to-joint capsules. Each segment is one rigid piece, so a
    limb bends at its joint exactly where the armour lame sits over it."""
    skin = m["skin"]
    parts.append(capsule("torso_low", [(0, 0, 0.90), (0, 0, 1.02), (0, 0, 1.14)], [0.140, 0.145, 0.150], m["cloth"], squash_y=0.80))
    parts.append(
        capsule(
            "torso_up",
            [(0, 0, 1.13), (0, 0, 1.28), (0, 0, 1.42), (0, 0, 1.50)],
            [0.150, 0.172, 0.182, 0.160],
            m["cloth"],
            squash_y=0.78,
        )
    )
    parts.append(capsule("neck", [(0, 0, 1.47), (0, 0, 1.60)], [0.060, 0.056], skin))
    parts.append(sphere("head", 0.106, (0, -0.004, 1.712), skin, scale=(1.0, 1.03, 1.12)))

    for sign in (-1, 1):
        parts.append(
            capsule(f"upperarm.{sign}", [(sign * 0.212, 0, 1.475), (sign * 0.300, 0, 1.275), (sign * 0.335, 0, 1.195)], [0.072, 0.060, 0.054], m["cloth"])
        )
        parts.append(
            capsule(f"forearm.{sign}", [(sign * 0.335, 0, 1.195), (sign * 0.362, 0, 1.050), (sign * 0.375, 0, 0.935)], [0.055, 0.049, 0.045], m["cloth"])
        )
        parts.append(sphere(f"hand.{sign}", 0.050, (sign * 0.378, -0.012, 0.912), m["leather"], scale=(1.0, 1.0, 0.92)))
        parts.append(
            capsule(f"thigh.{sign}", [(sign * 0.104, 0, 0.935), (sign * 0.112, 0, 0.720), (sign * 0.118, 0, 0.520)], [0.098, 0.088, 0.074], m["armor_dark"])
        )
        parts.append(
            capsule(f"shin.{sign}", [(sign * 0.118, 0, 0.520), (sign * 0.120, 0, 0.300), (sign * 0.122, 0, 0.105)], [0.072, 0.068, 0.052], m["armor_dark"])
        )
        parts.append(
            box(f"sole.{sign}", (0.112, 0.225, 0.050), (sign * 0.122, -0.045, 0.026), m["leather"], bevel=0.018)
        )


def build_armor(m, parts):
    armor = m["armor"]
    dark = m["armor_dark"]
    trim = m["trim"]

    # Cuirass: bell-shaped breastplate over the ribcage, waist to collar.
    parts.append(
        shell("cuirass", 0.215, (1.0, 0.80, 1.05), (0, -0.008, 1.155), armor, cut_z=-0.70, thickness=0.024)
    )
    # Raised pectorals and a gold sternum ridge give the chest depth.
    for sign in (-1, 1):
        parts.append(sphere(f"pec.{sign}", 0.088, (sign * 0.082, -0.128, 1.330), armor, scale=(1.1, 0.7, 0.9)))
    parts.append(box("chest_ridge", (0.030, 0.075, 0.24), (0, -0.160, 1.290), trim, bevel=0.010, subsurf=1))
    # Gorget ringing the neck.
    parts.append(shell("gorget", 0.115, (1.0, 0.85, 0.55), (0, 0, 1.485), trim, cut_z=-0.25, thickness=0.014))

    parts.append(shell("cuirass_hem", 0.220, (1.0, 0.81, 0.16), (0, -0.008, 1.000), trim, cut_z=-0.55, thickness=0.012))
    # Belt + buckle.
    parts.append(box("belt", (0.185, 0.140, 0.042), (0, 0, 1.010), m["leather"], bevel=0.014, subsurf=1))
    parts.append(box("buckle", (0.048, 0.026, 0.048), (0, -0.148, 1.010), trim, bevel=0.010, subsurf=1))

    # Faulds: three overlapping lames flaring over the hips and thighs.
    for index, (z, radius, tilt) in enumerate(((0.980, 0.130, 22), (0.925, 0.138, 26), (0.868, 0.144, 30))):
        for sign in (-1, 1):
            parts.append(
                shell(
                    f"fauld.{index}.{sign}",
                    radius,
                    (1.30, 0.88, 0.52),
                    (sign * 0.108, -0.012, z),
                    armor if index % 2 == 0 else dark,
                    cut_z=-0.5,
                    thickness=0.016,
                    rotation=(0, math.radians(tilt * sign), 0),
                )
            )
        parts.append(
            shell(f"fauld.{index}.back", radius * 0.94, (1.24, 0.74, 0.50), (0, 0.072, z), dark, cut_z=-0.5, thickness=0.014)
        )

    # Pauldrons: three stacked lames per shoulder with a gold rim on top.
    for sign in (-1, 1):
        for index, (dz, radius, mat) in enumerate(((0.070, 0.104, armor), (0.012, 0.112, dark), (-0.048, 0.112, armor))):
            parts.append(
                shell(
                    f"pauldron.{sign}.{index}",
                    radius,
                    (1.18, 1.0, 0.70),
                    (sign * 0.232, 0, 1.470 + dz),
                    mat,
                    cut_z=-0.10,
                    thickness=0.018,
                    rotation=(0, math.radians(-14 * sign), 0),
                )
            )
        parts.append(
            shell("pauldron_rim." + str(sign), 0.106, (1.19, 1.01, 0.26), (sign * 0.232, 0, 1.532), trim, cut_z=-0.05, thickness=0.010, rotation=(0, math.radians(-14 * sign), 0))
        )
        parts.append(
            cone(f"pauldron_spike.{sign}", 0.026, 0.0, 0.105, (sign * 0.300, 0, 1.560), trim, rotation=(0, math.radians(26 * sign), 0), vertices=12)
        )

    # Arms.
    for sign in (-1, 1):
        parts.append(
            shell(f"rerebrace.{sign}", 0.068, (1.0, 1.0, 2.05), (sign * 0.286, 0, 1.315), dark, cut_z=-0.5, thickness=0.014, rotation=(0, math.radians(-12 * sign), 0))
        )
        parts.append(
            shell(f"vambrace.{sign}", 0.060, (1.0, 1.0, 2.00), (sign * 0.362, -0.004, 1.075), armor, cut_z=-0.5, thickness=0.014, rotation=(0, math.radians(-6 * sign), 0))
        )
        parts.append(sphere(f"elbow.{sign}", 0.054, (sign * 0.336, -0.006, 1.190), trim, scale=(1.0, 1.0, 0.9)))
        parts.append(box(f"gauntlet.{sign}", (0.058, 0.064, 0.070), (sign * 0.378, -0.014, 0.918), dark, bevel=0.020, subsurf=1))

    # Legs.
    for sign in (-1, 1):
        parts.append(
            shell(f"greave.{sign}", 0.068, (1.0, 1.0, 2.35), (sign * 0.120, 0.002, 0.300), armor, cut_z=-0.5, thickness=0.014)
        )
        parts.append(sphere(f"knee.{sign}", 0.062, (sign * 0.120, -0.030, 0.505), trim, scale=(1.0, 1.05, 0.85)))
        parts.append(box(f"sabaton.{sign}", (0.098, 0.200, 0.078), (sign * 0.122, -0.048, 0.062), dark, bevel=0.026, subsurf=1))
        parts.append(
            shell(f"thigh_plate.{sign}", 0.080, (1.0, 1.0, 1.85), (sign * 0.112, -0.008, 0.705), dark, cut_z=-0.45, thickness=0.014)
        )


def build_helm(m, parts):
    steel = m["steel"]
    dark = m["steel_dark"]
    trim = m["trim"]

    # Dome sits over the skull; the face gap keeps a readable "face" all round.
    parts.append(shell("helm_dome", 0.125, (1.0, 1.05, 1.16), (0, -0.004, 1.700), steel, cut_z=-0.18, thickness=0.016))
    parts.append(shell("helm_brow", 0.130, (1.02, 1.07, 0.32), (0, -0.010, 1.742), trim, cut_z=-0.25, thickness=0.010))
    # Cheek guards.
    for sign in (-1, 1):
        parts.append(
            shell(f"cheek.{sign}", 0.086, (0.85, 1.0, 1.05), (sign * 0.090, -0.030, 1.678), dark, cut_z=-0.35, thickness=0.010, rotation=(0, math.radians(14 * sign), 0))
        )
    # Face slot (dark) + glowing eyes.
    parts.append(box("face_slot", (0.076, 0.018, 0.058), (0, -0.100, 1.694), m["hair"], bevel=0.008))
    eyes = glow("eye_glow", (1.0, 0.62, 0.16), 3.0)
    for eye_x in (-0.031, 0.031):
        parts.append(box(f"eye.{eye_x}", (0.022, 0.010, 0.011), (eye_x, -0.112, 1.699), eyes, bevel=0.003))

    # Crest: a thin fin running front-to-back, plus gold spine.
    def crest(u, v):
        y = -0.128 + v * 0.256
        z = 1.812 + 0.062 * math.sin(v * math.pi) - 0.015 * abs(u - 0.5) * 2
        return ((u - 0.5) * 0.046, y, z)

    parts.append(grid_sheet("helm_crest", 3, 9, crest, m["armor"], thickness=0.020))
    parts.append(box("crest_spine", (0.010, 0.128, 0.026), (0, 0.0, 1.818), trim, bevel=0.006, subsurf=1))

    # Swept horns read the silhouette from every direction.
    for sign in (-1, 1):
        points = [
            (sign * 0.096, 0.010, 1.748),
            (sign * 0.128, 0.020, 1.790),
            (sign * 0.150, 0.045, 1.832),
            (sign * 0.156, 0.085, 1.864),
        ]
        parts.append(tube(f"horn.{sign}", points, [0.023, 0.017, 0.011, 0.004], trim, sides=10))
    # Nape guard.
    parts.append(shell("nape", 0.120, (1.0, 0.70, 0.55), (0, 0.062, 1.688), dark, cut_z=-0.4, thickness=0.012))


def _weapon_transform(local):
    pos = Vector((-0.386, -0.040, 0.928))
    rot = Euler((math.radians(-12), math.radians(-15), 0), "XYZ")
    return pos + rot.to_matrix() @ Vector(local), rot


def build_weapon(m, parts, kind: str):
    steel = m["steel"]
    trim = m["trim"]
    leather = m["leather"]

    def place(obj, local_loc):
        world, rot = _weapon_transform(local_loc)
        obj.location = world
        obj.rotation_euler = rot
        parts.append(obj)

    # Grip sits at the hand; blade extends along +Z.
    if kind == "greatsword":
        place(cone("blade_tip", 0.046, 0.0, 0.20, (0, 0, 0), steel, vertices=4), (0, 0, 0.960))
        place(tapered("blade", (0.056, 0.013), (0.046, 0.011), 0.72, (0, 0, 0), steel, bevel=0.006), (0, 0, 0.500))
        place(box("fuller", (0.011, 0.015, 0.60), (0, 0, 0), m["steel_dark"], bevel=0.004), (0, 0, 0.500))
        place(box("crossguard", (0.125, 0.024, 0.028), (0, 0, 0), trim, bevel=0.010, subsurf=1), (0, 0, 0.150))
        for sign in (-1, 1):
            place(sphere(f"quillon.{sign}", 0.026, (0, 0, 0), trim, scale=(1.0, 0.8, 0.8)), (sign * 0.122, 0, 0.150))
        place(cone("grip", 0.019, 0.022, 0.170, (0, 0, 0), leather, vertices=12), (0, 0, 0.050))
        place(sphere("pommel", 0.036, (0, 0, 0), trim, scale=(1.0, 1.0, 0.85)), (0, 0, -0.056))
    else:
        # Sabre: slimmer blade with a disc guard.
        place(cone("blade_tip", 0.032, 0.0, 0.15, (0, 0, 0), steel, vertices=4), (0, 0, 0.815))
        place(tapered("blade", (0.038, 0.010), (0.028, 0.008), 0.62, (0, 0, 0), steel, bevel=0.005), (0, 0, 0.440))
        place(box("fuller", (0.008, 0.012, 0.52), (0, 0, 0), m["steel_dark"], bevel=0.003), (0, 0, 0.440))
        place(cone("guard", 0.072, 0.072, 0.016, (0, 0, 0), trim, rotation=(math.radians(90), 0, 0), vertices=20), (0, 0, 0.135))
        place(cone("grip", 0.016, 0.019, 0.155, (0, 0, 0), leather, vertices=12), (0, 0, 0.046))
        place(sphere("pommel", 0.030, (0, 0, 0), trim, scale=(1.0, 1.0, 0.8)), (0, 0, -0.046))


# ------------------------------------------------------------------------ rig


def build_armature():
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    armature = bpy.context.object
    armature.name = "rig"
    armature.data.edit_bones.remove(armature.data.edit_bones[0])

    bones = {
        "root": ((0, 0, 0.0), (0, 0, 0.12), None),
        "hips": ((0, 0, 0.93), (0, 0, 1.07), "root"),
        "spine": ((0, 0, 1.07), (0, 0, 1.30), "hips"),
        "chest": ((0, 0, 1.30), (0, 0, 1.52), "spine"),
        "head": ((0, 0, 1.56), (0, 0, 1.88), "chest"),
        "upperarm.L": ((0.245, 0, 1.470), (0.335, 0, 1.230), "chest"),
        "forearm.L": ((0.335, 0, 1.230), (0.378, 0, 0.975), "upperarm.L"),
        "hand.L": ((0.378, 0, 0.975), (0.382, -0.02, 0.900), "forearm.L"),
        "upperarm.R": ((-0.245, 0, 1.470), (-0.335, 0, 1.230), "chest"),
        "forearm.R": ((-0.335, 0, 1.230), (-0.378, 0, 0.975), "upperarm.R"),
        "hand.R": ((-0.378, 0, 0.975), (-0.382, -0.02, 0.900), "forearm.R"),
        "thigh.L": ((0.108, 0, 0.900), (0.118, 0, 0.500), "hips"),
        "shin.L": ((0.118, 0, 0.500), (0.122, 0, 0.100), "thigh.L"),
        "foot.L": ((0.122, 0, 0.100), (0.122, -0.170, 0.040), "shin.L"),
        "thigh.R": ((-0.108, 0, 0.900), (-0.118, 0, 0.500), "hips"),
        "shin.R": ((-0.118, 0, 0.500), (-0.122, 0, 0.100), "thigh.R"),
        "foot.R": ((-0.122, 0, 0.100), (-0.122, -0.170, 0.040), "shin.R"),
        "cape": ((0, 0.10, 1.500), (0, 0.17, 0.750), "chest"),
    }

    edit_bones = armature.data.edit_bones
    for name, (head, tail, parent) in bones.items():
        bone = edit_bones.new(name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        if parent is not None:
            bone.parent = edit_bones[parent]
            bone.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for bone in armature.pose.bones:
        bone.rotation_mode = "XYZ"
    return armature


def bind(obj, armature, bone_name: str):
    group = obj.vertex_groups.new(name=bone_name)
    group.add(range(len(obj.data.vertices)), 1.0, "REPLACE")
    modifier = obj.modifiers.new("armature", "ARMATURE")
    modifier.object = armature
    obj.parent = armature


# ---------------------------------------------------------------------- build


def build_character(look_id: str):
    m = {key: value for key, value in LOOKS[look_id].items() if key != "sheet"}
    mats = {
        "armor": material("armor", m["armor"], metallic=0.25, roughness=0.38, bump=0.05, scale=90),
        "armor_dark": material("armor_dark", m["armor_dark"], metallic=0.30, roughness=0.45, bump=0.05, scale=90),
        "trim": material("trim", m["trim"], metallic=0.92, roughness=0.24),
        "cloth": material("cloth", m["cloth"], roughness=0.92, bump=0.25, scale=140),
        "leather": material("leather", m["leather"], roughness=0.80, bump=0.15, scale=110),
        "skin": material("skin", m["skin"], roughness=0.62),
        "steel": material("steel", m["steel"], metallic=0.95, roughness=0.20),
        "steel_dark": material("steel_dark", m["steel_dark"], metallic=0.85, roughness=0.34),
        "hair": material("hair", m["hair"], roughness=0.88),
        "cape": material("cape", m["cape"], roughness=0.95, bump=0.30, scale=120),
    }

    parts = {layer: [] for layer in LAYERS}
    build_cape(mats, parts["cape"])
    build_body(mats, parts["body"])
    build_armor(mats, parts["armor"])
    build_helm(mats, parts["helm"])
    build_weapon(mats, parts["weapon"], m["weapon"])
    return parts


# Limb pieces follow a side bone; everything else is a fixed part of a body
# section. The side always comes from the object's world X, never its suffix.
SIDED = {
    "sole": "foot",
    "sabaton": "foot",
    "gauntlet": "hand",
    "hand": "hand",
    "greave": "shin",
    "knee": "shin",
    "shin": "shin",
    "thigh_plate": "thigh",
    "thigh": "thigh",
    "vambrace": "forearm",
    "forearm": "forearm",
    "elbow": "forearm",
    "rerebrace": "upperarm",
    "upperarm": "upperarm",
}
FIXED = {
    "torso_low": "spine",
    "torso_up": "chest",
    "neck": "head",
    "head": "head",
    "pauldron": "chest",
    "pauldron_rim": "chest",
    "pauldron_spike": "chest",
    "mantle": "chest",
    "cuirass": "chest",
    "chest_ridge": "chest",
    "pec": "chest",
    "belt": "hips",
    "buckle": "hips",
    "fauld": "hips",
    "cape": "cape",
    "blade": "hand.R",
    "blade_tip": "hand.R",
    "fuller": "hand.R",
    "crossguard": "hand.R",
    "quillon": "hand.R",
    "grip": "hand.R",
    "pommel": "hand.R",
    "guard": "hand.R",
    "helm_dome": "head",
    "helm_brow": "head",
    "cheek": "head",
    "face_slot": "head",
    "eye": "head",
    "helm_crest": "head",
    "crest_spine": "head",
    "horn": "head",
    "nape": "head",
}


def bone_for(obj) -> str:
    base = obj.name.split(".")[0]
    if base in SIDED:
        return f"{SIDED[base]}.{'L' if obj.location.x > 0 else 'R'}"
    return FIXED.get(base, "spine")


def assign_bones(parts, armature):
    """Rigid-bind every piece to the bone that owns it. Armour lames cover the
    joints, so per-segment binding reads correctly without smooth weights."""
    for objects in parts.values():
        for obj in objects:
            bind(obj, armature, bone_for(obj))


# ---------------------------------------------------------------------- pose


def set_pose(armature, clip: str, index: int, count: int):
    pose = armature.pose.bones
    armature.rotation_euler.z = armature.rotation_euler.z  # keep direction rotation
    armature.location = (0, 0, 0)
    armature.rotation_euler.x = 0.0
    armature.rotation_euler.y = 0.0

    def rot(name, x=0.0, y=0.0, z=0.0):
        bone = pose.get(name)
        if bone is not None:
            bone.rotation_euler = (math.radians(x), math.radians(y), math.radians(z))

    def loc(name, x=0.0, y=0.0, z=0.0):
        bone = pose.get(name)
        if bone is not None:
            bone.location = (x, y, z)

    for bone in pose:
        bone.rotation_euler = (0, 0, 0)
        bone.location = (0, 0, 0)

    phase = index / count if count else 0.0
    bob = math.sin(phase * math.tau)

    if clip == "idle":
        rot("spine", x=2.0 + 1.2 * bob)
        rot("chest", x=-1.0 * bob, z=1.5 * bob)
        rot("head", z=-1.8 * bob, x=1.0 * bob)
        rot("upperarm.L", x=2.0, z=-6.0)
        rot("forearm.L", x=-14.0)
        rot("upperarm.R", x=-3.0, z=5.0)
        rot("forearm.R", x=-12.0)
        rot("cape", x=5.0 + 2.0 * bob)
        loc("hips", z=0.006 * bob)
    elif clip == "walk":
        swing = math.sin(phase * math.tau)
        lift = math.cos(phase * math.tau)
        rot("thigh.L", x=30 * swing)
        rot("thigh.R", x=-30 * swing)
        rot("shin.L", x=max(0.0, -34 * swing) + 6)
        rot("shin.R", x=max(0.0, 34 * swing) + 6)
        rot("upperarm.L", x=-24 * swing, z=-6)
        rot("upperarm.R", x=24 * swing, z=6)
        rot("forearm.L", x=-18)
        rot("forearm.R", x=-16)
        rot("spine", x=4.0, z=-3.5 * swing)
        rot("chest", z=2.0 * swing)
        rot("head", z=2.0 * swing)
        rot("cape", x=14.0 + 4.0 * lift)
        loc("hips", z=0.018 * abs(swing))
    elif clip == "attack":
        # 0 settle, 1 windup, 2 windup peak, 3 impact, 4 follow-through,
        # 5 recover. The impact frame is where the server hit lands, so the
        # forward lean and hip drive peak there.
        if index == 0:
            rot("spine", z=-8, x=2)
            rot("chest", z=-6)
            rot("upperarm.R", x=-24, z=-14)
            rot("forearm.R", x=-40)
            rot("upperarm.L", x=8, z=6)
            rot("head", z=-4)
        elif index == 1:
            rot("spine", z=-18, x=4)
            rot("chest", z=-16)
            rot("upperarm.R", x=-48, z=-26)
            rot("forearm.R", x=-52)
            rot("upperarm.L", x=16, z=8)
            rot("head", z=-8)
        elif index == 2:
            rot("spine", z=-26, x=7)
            rot("chest", z=-24, x=-4)
            rot("upperarm.R", x=-74, z=-38)
            rot("forearm.R", x=-22)
            rot("upperarm.L", x=28, z=10)
            rot("head", z=-13, x=-4)
            rot("thigh.R", x=-10)
            loc("hips", z=-0.022)
        elif index == 3:
            rot("spine", z=24, x=9)
            rot("chest", z=28, x=7)
            rot("upperarm.R", x=62, z=58)
            rot("forearm.R", x=-6)
            rot("upperarm.L", x=-32, z=-6)
            rot("head", z=13, x=7)
            rot("thigh.L", x=14)
            loc("hips", z=0.018)
        elif index == 4:
            rot("spine", z=26, x=7)
            rot("chest", z=24, x=4)
            rot("upperarm.R", x=54, z=44)
            rot("forearm.R", x=-20)
            rot("upperarm.L", x=-22)
            rot("head", z=10)
        else:
            rot("spine", z=12, x=4)
            rot("chest", z=12)
            rot("upperarm.R", x=26, z=26)
            rot("forearm.R", x=-26)
            rot("upperarm.L", x=-10)
            rot("head", z=4)
    elif clip == "cast":
        if index == 0:
            rot("upperarm.L", x=-34, z=12)
            rot("forearm.L", x=-40)
            rot("upperarm.R", x=-10, z=-6)
            rot("chest", x=3)
        elif index == 1:
            rot("upperarm.L", x=-62, z=16)
            rot("forearm.L", x=-30)
            rot("chest", x=5)
        elif index == 2:
            rot("upperarm.L", x=-88, z=20)
            rot("forearm.L", x=-12)
            rot("head", x=-6)
            rot("spine", x=6)
            rot("cape", x=8)
        elif index == 3:
            rot("upperarm.L", x=-96, z=18)
            rot("forearm.L", x=-6)
            rot("spine", x=8)
            rot("chest", x=6)
            rot("head", x=-8)
            loc("hips", z=0.01)
        elif index == 4:
            rot("upperarm.L", x=-64, z=14)
            rot("forearm.L", x=-26)
            rot("spine", x=4)
        else:
            rot("upperarm.L", x=-30, z=10)
            rot("forearm.L", x=-38)
            rot("spine", x=2)
    elif clip == "hurt":
        # Two frames: recoil, then a partial settle. The client holds the
        # second frame for the rest of the one-shot.
        if index == 0:
            rot("spine", x=-16, z=10)
            rot("chest", x=-8, z=7)
            rot("head", x=-14, z=-8)
            rot("upperarm.L", x=24, z=14)
            rot("upperarm.R", x=14, z=-12)
            rot("thigh.R", x=10)
            loc("hips", z=-0.03)
        else:
            rot("spine", x=-7, z=4)
            rot("chest", x=-3, z=3)
            rot("head", x=-6, z=-3)
            rot("upperarm.L", x=10, z=6)
            rot("upperarm.R", x=6, z=-5)
            loc("hips", z=-0.012)
    elif clip == "death":
        # Six frames from stagger to prone. The pitch is capped and lifted in
        # world Z: past ~70 degrees the body projects below the frame anchor
        # and the corpse falls out of its own cell.
        tilt, lift = {
            0: (0, 0.0),
            1: (-12, 0.0),
            2: (16, 0.02),
            3: (38, 0.10),
            4: (58, 0.19),
            5: (66, 0.23),
        }[index]
        armature.rotation_euler.x = math.radians(tilt)
        armature.location = (0, 0, lift)
        if index == 0:
            rot("spine", x=-10)
            rot("head", x=-14)
            rot("upperarm.L", x=22, z=16)
            rot("upperarm.R", x=18, z=-14)
            loc("root", y=-0.02, z=-0.01)
        elif index == 1:
            rot("spine", x=8)
            rot("head", x=6)
            rot("thigh.L", x=18)
            rot("thigh.R", x=12)
            rot("upperarm.L", x=14, z=10)
            rot("upperarm.R", x=12, z=-8)
            loc("root", y=-0.03, z=-0.03)
            loc("hips", z=-0.05)
        elif index == 2:
            rot("spine", x=10)
            rot("head", x=8)
            rot("thigh.L", x=26)
            rot("thigh.R", x=20)
            rot("upperarm.L", x=18, z=12)
            rot("upperarm.R", x=16, z=-10)
            loc("root", y=0.0, z=-0.06)
        elif index == 3:
            rot("spine", x=8)
            rot("head", x=6)
            rot("thigh.L", x=20)
            rot("thigh.R", x=16)
            rot("upperarm.L", x=14, z=10)
            rot("upperarm.R", x=12, z=-8)
            loc("root", y=0.02, z=-0.04)
        elif index == 4:
            rot("spine", x=5)
            rot("head", x=4)
            rot("upperarm.L", x=10, z=8)
            rot("upperarm.R", x=8, z=-6)
            loc("root", y=0.03, z=-0.02)
        else:
            rot("spine", x=3)
            rot("head", x=2)
            rot("upperarm.L", x=8, z=6)
            rot("upperarm.R", x=6, z=-5)
            loc("root", y=0.03, z=-0.02)


# -------------------------------------------------------------------- render


def build_camera(scene):
    bpy.ops.object.camera_add(location=(3.5, 3.5, 3.81))
    camera = bpy.context.object
    camera.name = "iso"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = ORTHO_SCALE
    direction = Vector((0, 0, CAMERA_TARGET_Z)) - camera.location
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera
    return camera


def add_light(name, location, energy, color, angle=12):
    bpy.ops.object.light_add(type="SUN", location=location)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.color = color
    light.data.angle = math.radians(angle)
    direction = Vector((0, 0, 1.0)) - light.location
    light.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return light


def build_lights():
    add_light("key", (-3.0, 2.6, 5.6), 4.2, (1.0, 0.95, 0.86), 10)
    add_light("fill", (3.2, 2.6, 2.6), 1.0, (0.60, 0.74, 1.0), 28)
    add_light("rim", (-2.4, -2.8, 4.0), 3.0, (1.0, 0.78, 0.55), 12)
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    background = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (0.05, 0.06, 0.08, 1.0)
    background.inputs["Strength"].default_value = 0.5
    bpy.context.scene.world = world


def render_frames(look_id: str, preview: bool):
    spec = LOOKS[look_id]
    sheet = spec["sheet"]
    out_root = os.path.join(SOURCE_DIR, sheet)
    for layer in LAYERS:
        os.makedirs(os.path.join(out_root, layer), exist_ok=True)

    reset_scene()
    scene = bpy.context.scene
    build_camera(scene)
    build_lights()
    armature = build_armature()
    parts = build_character(look_id)
    assign_bones(parts, armature)

    clips = [("idle", IDLE), ("walk", WALK), ("attack", ATTACK), ("cast", CAST), ("hurt", HURT), ("death", DEATH)]
    index_by_frame = {}
    for clip, frames in clips:
        for position, frame in enumerate(frames):
            index_by_frame[frame] = (clip, position, len(frames))

    direction_list = DIRECTIONS if not preview else ["s"]

    def show_only(layer: str) -> None:
        """Hidden objects leave the depsgraph, so the per-render sync is the
        cost driver. Toggling once per layer instead of once per frame keeps
        the 5-pass render close to the cost of one pass."""
        for name, objects in parts.items():
            hidden = name != layer
            for obj in objects:
                obj.hide_viewport = hidden
                obj.hide_render = hidden

    for layer in LAYERS:
        show_only(layer)
        for direction in direction_list:
            angle = math.radians(DIRECTION_ANGLE[direction])
            for frame in range(FRAME_COUNT):
                scene.render.filepath = os.path.join(out_root, layer, f"{direction}_{frame:02d}.png")
                entry = index_by_frame.get(frame)
                if entry is None:
                    # Reserved column (ADR-069): render it empty so the atlas
                    # stays rectangular and the build finds every cell.
                    for obj in parts[layer]:
                        obj.hide_render = True
                    bpy.ops.render.render(write_still=True)
                    for obj in parts[layer]:
                        obj.hide_render = False
                    continue
                clip, position, count = entry
                armature.rotation_euler = (0, 0, angle)
                set_pose(armature, clip, position, count)
                bpy.context.view_layer.update()
                bpy.ops.render.render(write_still=True)
        print(f"rendered {layer}")

    for objects in parts.values():
        for obj in objects:
            obj.hide_viewport = False
            obj.hide_render = False

    print(f"done -> {out_root}")


if __name__ == "__main__":
    look_id, preview = parse_args()
    render_frames(look_id, preview)
