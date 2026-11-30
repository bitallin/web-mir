"""
Blender source for monster sprite atlases (forest wolf, wild slime).

Same camera basis and light rig as render_hero.py so monsters and heroes share
one lighting space. Output goes to content/assets/source/<sheet>/ as raw
per-direction, per-frame PNGs; content/assets/buildSprites.ts packs them.

Usage:
  /opt/blender/blender -b -P scripts/art/blender/render_monsters.py -- wolf
  /opt/blender/blender -b -P scripts/art/blender/render_monsters.py -- slime
"""

from __future__ import annotations

import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
SOURCE = os.path.join(ROOT, "content", "assets", "source")

DIRECTIONS = ["n", "e", "s", "w", "ne", "se", "sw", "nw"]
DIRECTION_ANGLE = {
    "ne": 0,
    "e": 45,
    "se": 90,
    "s": 135,
    "sw": 180,
    "n": 225,
    "nw": 270,
    "w": 315,
}

SPECS = {
    "wolf": {
        "sheet": "monster_forest_wolf_v2",
        "frames": 12,
        "width": 192,
        "height": 160,
        "ortho": 2.6,
        "target_z": 0.55,
        "clips": {"idle": (0, 1), "walk": (2, 3, 4, 5), "attack": (6, 7, 8), "hurt": (9,), "death": (10, 11)},
    },
    "slime": {
        "sheet": "monster_wild_slime",
        "frames": 10,
        "width": 128,
        "height": 128,
        "ortho": 1.5,
        "target_z": 0.35,
        "clips": {"idle": (0, 1), "walk": (2, 3, 4, 5), "attack": (6, 7), "hurt": (8,), "death": (9,)},
    },
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    kind = argv[0] if argv else "wolf"
    if kind not in SPECS:
        raise SystemExit(f"unknown monster: {kind}")
    return kind


def reset(spec):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.cycles.device = "GPU"
    scene.render.resolution_x = spec["width"]
    scene.render.resolution_y = spec["height"]
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "Medium High Contrast"
    return scene


def camera(scene, spec):
    bpy.ops.object.camera_add(location=(3.5, 3.5, 3.81))
    cam = bpy.context.object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = spec["ortho"]
    target = Vector((0, 0, spec["target_z"]))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    return cam


def sun(name, position, energy, color, angle):
    bpy.ops.object.light_add(type="SUN", location=position)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.color = color
    light.data.angle = math.radians(angle)
    light.rotation_euler = (Vector((0, 0, 0)) - light.location).to_track_quat("-Z", "Y").to_euler()
    return light


def lights():
    sun("key", (-2.8, 2.4, 5.4), 4.2, (1.0, 0.93, 0.82), 8)
    sun("fill", (3.2, 2.6, 2.8), 1.1, (0.62, 0.76, 1.0), 26)
    sun("rim", (-2.2, -2.6, 3.8), 2.2, (1.0, 0.74, 0.5), 14)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.045, 0.055, 0.075, 1)
    bg.inputs["Strength"].default_value = 0.55
    bpy.context.scene.world = world


def mat(name, color, rough=0.8, metallic=0.0, emission=None, strength=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return material


def add_box(name, size, location, material, bevel=0.015, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        modifier = obj.modifiers.new("bev", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.data.materials.append(material)
    return obj


def add_sphere(name, radius, location, material, scale=(1, 1, 1), smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    if smooth:
        bpy.ops.object.shade_smooth()
    return obj


def add_cone(name, r1, r2, depth, location, material, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=r1, radius2=r2, depth=depth, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def build_armature(bones):
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    armature = bpy.context.object
    armature.name = "rig"
    armature.data.edit_bones.remove(armature.data.edit_bones[0])
    for name, (head, tail, parent) in bones.items():
        bone = armature.data.edit_bones.new(name)
        bone.head = Vector(head)
        bone.tail = Vector(tail)
        if parent is not None:
            bone.parent = armature.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for bone in armature.pose.bones:
        bone.rotation_mode = "XYZ"
    return armature


def bind(obj, armature, bone):
    group = obj.vertex_groups.new(name=bone)
    group.add(range(len(obj.data.vertices)), 1.0, "REPLACE")
    modifier = obj.modifiers.new("armature", "ARMATURE")
    modifier.object = armature
    obj.parent = armature


def build_wolf(armature):
    fur = mat("fur", (0.22, 0.21, 0.19), 0.95)
    fur_dark = mat("fur_dark", (0.13, 0.12, 0.11), 0.95)
    belly = mat("belly", (0.38, 0.36, 0.32), 0.95)
    eye = mat("eye", (1.0, 0.62, 0.16), 0.3, emission=(1.0, 0.55, 0.12), strength=2.4)

    parts = []

    def part(obj, bone):
        bind(obj, armature, bone)
        parts.append(obj)

    part(add_box("body", (0.50, 0.82, 0.44), (0, 0, 0.62), fur, bevel=0.14), "body")
    part(add_box("belly", (0.36, 0.70, 0.12), (0, 0, 0.44), belly, bevel=0.04), "body")
    part(add_box("neck", (0.36, 0.34, 0.34), (0, -0.46, 0.74), fur_dark, bevel=0.08), "head")
    part(add_box("head", (0.40, 0.40, 0.36), (0, -0.68, 0.82), fur, bevel=0.09), "head")
    part(add_box("snout", (0.22, 0.26, 0.18), (0, -0.94, 0.74), fur_dark, bevel=0.05), "head")
    part(add_box("nose", (0.10, 0.06, 0.06), (0, -1.08, 0.76), mat("nose", (0.04, 0.04, 0.04), 0.5), bevel=0.01), "head")
    for side, x in (("L", 0.11), ("R", -0.11)):
        part(add_cone(f"ear.{side}", 0.095, 0.0, 0.24, (x, -0.62, 1.04), fur_dark, rotation=(math.radians(10), 0, 0)), "head")
        part(add_box(f"eye.{side}", (0.04, 0.02, 0.03), (x, -0.89, 0.86), eye, bevel=0.004), "head")
    part(add_box("tail", (0.13, 0.46, 0.15), (0, 0.56, 0.72), fur_dark, bevel=0.05, rotation=(math.radians(-30), 0, 0)), "tail")
    for side, x, y in (("FL", 0.16, -0.34), ("FR", -0.16, -0.34), ("BL", 0.16, 0.34), ("BR", -0.16, 0.34)):
        bone = f"leg.{side}"
        part(add_box(f"leg_upper.{side}", (0.15, 0.16, 0.36), (x, y, 0.36), fur, bevel=0.03), bone)
        part(add_box(f"paw.{side}", (0.16, 0.20, 0.12), (x, y - 0.02, 0.08), fur_dark, bevel=0.03), bone)
    return parts


def build_slime(armature):
    goo = mat("goo", (0.22, 0.42, 0.16), 0.25)
    goo_dark = mat("goo_dark", (0.12, 0.27, 0.10), 0.3)
    eye_white = mat("eye_white", (0.92, 0.93, 0.88), 0.4)
    pupil = mat("pupil", (0.03, 0.05, 0.03), 0.3)

    parts = []

    def part(obj, bone):
        bind(obj, armature, bone)
        parts.append(obj)

    part(add_sphere("core", 0.42, (0, 0, 0.34), goo, scale=(1.0, 0.95, 0.82)), "body")
    part(add_cone("peak", 0.16, 0.0, 0.22, (0, 0.02, 0.76), goo, rotation=(math.radians(8), 0, 0)), "body")
    for side, x in (("L", 0.15), ("R", -0.15)):
        part(add_sphere(f"eye_white.{side}", 0.09, (x, -0.33, 0.48), eye_white, scale=(1.0, 0.5, 1.0)), "body")
        part(add_sphere(f"pupil.{side}", 0.045, (x, -0.39, 0.47), pupil, scale=(1.0, 0.5, 1.0)), "body")
    part(add_box("mouth", (0.14, 0.02, 0.025), (0, -0.42, 0.33), pupil, bevel=0.004), "body")
    return parts


def set_pose(armature, kind, clip, index, count):
    pose = armature.pose.bones

    def rot(name, x=0.0, y=0.0, z=0.0):
        bone = pose.get(name)
        if bone is not None:
            bone.rotation_euler = (math.radians(x), math.radians(y), math.radians(z))

    def loc(name, x=0.0, y=0.0, z=0.0):
        bone = pose.get(name)
        if bone is not None:
            bone.location = (x, y, z)

    def scale(name, sx=1.0, sy=1.0, sz=1.0):
        bone = pose.get(name)
        if bone is not None:
            bone.scale = (sx, sy, sz)

    for bone in pose:
        bone.rotation_euler = (0, 0, 0)
        bone.location = (0, 0, 0)
        bone.scale = (1, 1, 1)

    phase = index / count if count else 0.0

    if kind == "wolf":
        if clip == "idle":
            bob = math.sin(phase * math.tau)
            rot("head", x=2.0 * bob, z=3.0 * bob)
            rot("tail", z=8.0 * bob)
            loc("body", z=0.005 * bob)
        elif clip == "walk":
            swing = math.sin(phase * math.tau)
            rot("leg.FL", x=30 * swing)
            rot("leg.BR", x=30 * swing)
            rot("leg.FR", x=-30 * swing)
            rot("leg.BL", x=-30 * swing)
            rot("body", z=4.0)
            rot("head", x=-3.0)
            rot("tail", z=-12.0 * swing)
            loc("body", z=0.02 * abs(swing))
        elif clip == "attack":
            if index == 0:
                rot("head", x=10)
                loc("body", y=0.04, z=-0.02)
            elif index == 1:
                rot("head", x=-16)
                loc("body", y=-0.10, z=0.05)
            else:
                rot("head", x=4)
                loc("body", y=-0.02)
        elif clip == "hurt":
            rot("head", x=14, z=-8)
            loc("body", y=0.06, z=-0.02)
        elif clip == "death":
            if index == 0:
                armature.rotation_euler = (math.radians(24), 0, 0)
                loc("body", z=-0.12)
                rot("head", x=18)
            else:
                armature.rotation_euler = (math.radians(80), 0, 0)
                loc("body", z=-0.1)
                rot("head", x=10)
    else:
        if clip == "idle":
            bob = math.sin(phase * math.tau)
            scale("body", 1 + 0.04 * bob, 1 + 0.04 * bob, 1 - 0.05 * bob)
        elif clip == "walk":
            squash = math.sin(phase * math.tau)
            scale("body", 1 + 0.10 * squash, 1 + 0.10 * squash, 1 - 0.12 * squash)
            loc("body", z=0.06 * abs(squash))
        elif clip == "attack":
            if index == 0:
                scale("body", 1.18, 1.18, 0.78)
                loc("body", z=-0.04)
            else:
                scale("body", 0.86, 0.86, 1.22)
                loc("body", z=0.10)
        elif clip == "hurt":
            scale("body", 1.16, 1.16, 0.84)
            loc("body", x=0.03)
        elif clip == "death":
            if index == 0:
                scale("body", 1.3, 1.3, 0.55)
                loc("body", z=-0.10)
            else:
                scale("body", 1.5, 1.5, 0.30)
                loc("body", z=-0.16)


def main():
    kind = parse_args()
    spec = SPECS[kind]
    out_dir = os.path.join(SOURCE, spec["sheet"])
    os.makedirs(out_dir, exist_ok=True)

    reset(spec)
    scene = bpy.context.scene
    camera(scene, spec)
    lights()

    if kind == "wolf":
        bones = {
            "root": ((0, 0, 0), (0, 0, 0.1), None),
            "body": ((0, 0, 0.45), (0, 0, 0.85), "root"),
            "head": ((0, -0.45, 0.7), (0, -0.95, 0.72), "body"),
            "tail": ((0, 0.45, 0.68), (0, 0.85, 0.72), "body"),
            "leg.FL": ((0.16, -0.34, 0.5), (0.16, -0.34, 0.02), "body"),
            "leg.FR": ((-0.16, -0.34, 0.5), (-0.16, -0.34, 0.02), "body"),
            "leg.BL": ((0.16, 0.34, 0.5), (0.16, 0.34, 0.02), "body"),
            "leg.BR": ((-0.16, 0.34, 0.5), (-0.16, 0.34, 0.02), "body"),
        }
        armature = build_armature(bones)
        build_wolf(armature)
    else:
        bones = {
            "root": ((0, 0, 0), (0, 0, 0.1), None),
            "body": ((0, 0, 0.2), (0, 0, 0.75), "root"),
        }
        armature = build_armature(bones)
        build_slime(armature)

    frame_by_index = {}
    for clip, frames in spec["clips"].items():
        for position, frame in enumerate(frames):
            frame_by_index[frame] = (clip, position, len(frames))

    for direction in DIRECTIONS:
        armature.rotation_euler = (0, 0, math.radians(DIRECTION_ANGLE[direction]))
        for frame in range(spec["frames"]):
            clip, position, count = frame_by_index[frame]
            set_pose(armature, kind, clip, position, count)
            bpy.context.view_layer.update()
            scene.render.filepath = os.path.join(out_dir, f"{direction}_{frame:02d}.png")
            bpy.ops.render.render(write_still=True)
        print(f"rendered {direction}")

    print("done ->", out_dir)


if __name__ == "__main__":
    main()
