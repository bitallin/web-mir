"""
Blender source for Web Legend hero sprite atlases.

Generation stage of the asset pipeline (see .claude/skills/wl-game-asset-pipeline):
this file renders raw per-frame images into content/assets/source/<sheet>/.
The deterministic build step (content/assets/buildSprites.ts) assembles the
atlas, adds the outline and writes the manifest entries.

Usage:
  /opt/blender/blender -b -P scripts/art/blender/render_hero.py -- warrior
  /opt/blender/blender -b -P scripts/art/blender/render_hero.py -- mage
  /opt/blender/blender -b -P scripts/art/blender/render_hero.py -- taoist --preview

The camera is a fixed 2:1 dimetric view (elevation 30, azimuth 45). Each
direction row rotates the character rig instead of moving the camera, so the
key light stays upper-left in screen space for every row.
"""

from __future__ import annotations

import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
SOURCE_DIR = os.path.join(ROOT, "content", "assets", "source")

# Row order must match contracts CHARACTER_DIRECTIONS (ADR-065).
DIRECTIONS = ["n", "e", "s", "w", "ne", "se", "sw", "nw"]
# The model is authored facing -Y. The camera sits at +X +Y, so the game's
# screen-down is +X +Y and screen-right is +X -Y (projection.ts). Rotate the
# rig around Z so each row faces the matching screen direction.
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

FRAME_SIZE = 128  # rendered at 2x the 64x96 runtime frame
FRAME_HEIGHT = 192
RENDER_SAMPLES = 32

# Frame columns shared by every hero sheet.
IDLE = (0, 1)
WALK = (2, 3, 4, 5)
ATTACK = (6, 7, 8, 9)
CAST = (10, 11, 12)
HURT = (13,)
DEATH = (14, 15)
FRAME_COUNT = 16

PALETTES = {
    "warrior": {
        "steel": (0.34, 0.37, 0.42),
        "steel_dark": (0.20, 0.22, 0.26),
        "cloth": (0.45, 0.09, 0.09),
        "cloth_dark": (0.26, 0.05, 0.05),
        "leather": (0.15, 0.09, 0.06),
        "gold": (0.72, 0.52, 0.13),
        "skin": (0.72, 0.49, 0.34),
        "hair": (0.10, 0.07, 0.05),
        "metal_weapon": (0.62, 0.64, 0.68),
    },
    "mage": {
        "steel": (0.12, 0.18, 0.34),
        "steel_dark": (0.07, 0.10, 0.20),
        "cloth": (0.16, 0.25, 0.52),
        "cloth_dark": (0.09, 0.14, 0.32),
        "leather": (0.12, 0.09, 0.07),
        "gold": (0.66, 0.52, 0.18),
        "skin": (0.72, 0.52, 0.38),
        "hair": (0.86, 0.84, 0.78),
        "metal_weapon": (0.42, 0.35, 0.22),
    },
    "taoist": {
        "steel": (0.22, 0.30, 0.24),
        "steel_dark": (0.13, 0.18, 0.15),
        "cloth": (0.20, 0.40, 0.24),
        "cloth_dark": (0.12, 0.25, 0.15),
        "leather": (0.16, 0.12, 0.08),
        "gold": (0.70, 0.56, 0.22),
        "skin": (0.74, 0.55, 0.40),
        "hair": (0.08, 0.06, 0.05),
        "metal_weapon": (0.55, 0.58, 0.56),
    },
}


def parse_args() -> tuple[str, bool]:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    class_id = argv[0] if argv else "warrior"
    preview = "--preview" in argv
    if class_id not in PALETTES:
        raise SystemExit(f"unknown class: {class_id}")
    return class_id, preview


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = RENDER_SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.device = "GPU"
    scene.render.resolution_x = FRAME_SIZE
    scene.render.resolution_y = FRAME_HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "Medium High Contrast"


def make_material(name: str, color: tuple[float, float, float], metallic: float = 0.0, roughness: float = 0.6) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    material.diffuse_color = (*color, 1.0)
    return material


def add_box(name: str, size, location, material, bevel: float = 0.012, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        modifier = obj.modifiers.new("bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.data.materials.append(material)
    return obj


def add_sphere(name: str, radius, location, material, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def add_cylinder(name: str, radius, depth, location, material, rotation=(0, 0, 0), vertices=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def add_cone(name: str, radius1, radius2, depth, location, material, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=radius1, radius2=radius2, depth=depth, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def build_armature():
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    armature = bpy.context.object
    armature.name = "rig"
    armature.data.edit_bones.remove(armature.data.edit_bones[0])

    bones = {
        "root": ((0, 0, 0.0), (0, 0, 0.12), None),
        "hips": ((0, 0, 0.92), (0, 0, 1.08), "root"),
        "spine": ((0, 0, 1.08), (0, 0, 1.38), "hips"),
        "chest": ((0, 0, 1.38), (0, 0, 1.60), "spine"),
        "head": ((0, 0, 1.60), (0, 0, 1.95), "chest"),
        "upperarm.L": ((0.22, 0, 1.52), (0.42, 0, 1.30), "chest"),
        "forearm.L": ((0.42, 0, 1.30), (0.48, 0, 1.02), "upperarm.L"),
        "hand.L": ((0.48, 0, 1.02), (0.50, 0, 0.92), "forearm.L"),
        "upperarm.R": ((-0.22, 0, 1.52), (-0.42, 0, 1.30), "chest"),
        "forearm.R": ((-0.42, 0, 1.30), (-0.48, 0, 1.02), "upperarm.R"),
        "hand.R": ((-0.48, 0, 1.02), (-0.50, 0, 0.92), "forearm.R"),
        "thigh.L": ((0.13, 0, 0.92), (0.15, 0, 0.50), "hips"),
        "shin.L": ((0.15, 0, 0.50), (0.15, 0, 0.08), "thigh.L"),
        "foot.L": ((0.15, 0, 0.08), (0.15, -0.16, 0.04), "shin.L"),
        "thigh.R": ((-0.13, 0, 0.92), (-0.15, 0, 0.50), "hips"),
        "shin.R": ((-0.15, 0, 0.50), (-0.15, 0, 0.08), "thigh.R"),
        "foot.R": ((-0.15, 0, 0.08), (-0.15, -0.16, 0.04), "shin.R"),
        "cape": ((0, 0.10, 1.52), (0, 0.20, 0.72), "chest"),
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


def build_warrior(armature, palette):
    steel = make_material("steel", palette["steel"], metallic=0.55, roughness=0.42)
    steel_dark = make_material("steel_dark", palette["steel_dark"], metallic=0.45, roughness=0.5)
    cloth = make_material("cloth", palette["cloth"], roughness=0.85)
    cloth_dark = make_material("cloth_dark", palette["cloth_dark"], roughness=0.85)
    leather = make_material("leather", palette["leather"], roughness=0.8)
    gold = make_material("gold", palette["gold"], metallic=0.8, roughness=0.3)
    skin = make_material("skin", palette["skin"], roughness=0.65)
    hair = make_material("hair", palette["hair"], roughness=0.9)
    weapon = make_material("weapon", palette["metal_weapon"], metallic=0.9, roughness=0.22)

    parts = []

    def part(obj, bone):
        bind(obj, armature, bone)
        parts.append(obj)
        return obj

    # Legs and boots.
    for side, x in (("L", 0.13), ("R", -0.13)):
        part(add_box(f"thigh.{side}", (0.16, 0.17, 0.40), (x, 0, 0.72), steel_dark, bevel=0.02), f"thigh.{side}")
        part(add_box(f"shin.{side}", (0.14, 0.15, 0.36), (x, 0, 0.32), steel, bevel=0.02), f"shin.{side}")
        part(add_box(f"boot.{side}", (0.16, 0.26, 0.12), (x, -0.04, 0.08), leather, bevel=0.02), f"foot.{side}")

    # Waist and skirt plates.
    part(add_box("belt", (0.44, 0.30, 0.10), (0, 0, 0.98), leather, bevel=0.02), "hips")
    part(add_box("tasset.front", (0.34, 0.06, 0.26), (0, -0.16, 0.86), cloth, bevel=0.015), "hips")
    part(add_box("tasset.back", (0.34, 0.06, 0.26), (0, 0.16, 0.86), cloth, bevel=0.015), "hips")

    # Torso.
    part(add_box("torso", (0.46, 0.28, 0.44), (0, 0, 1.22), steel_dark, bevel=0.03), "spine")
    part(add_box("breastplate", (0.48, 0.30, 0.30), (0, -0.015, 1.42), steel, bevel=0.03), "chest")
    part(add_box("chest_trim", (0.12, 0.02, 0.24), (0, -0.17, 1.42), gold, bevel=0.006), "chest")
    part(add_box("collar", (0.34, 0.26, 0.08), (0, 0, 1.57), steel, bevel=0.02), "chest")

    # Shoulders.
    for side, x in (("L", 0.28), ("R", -0.28)):
        part(add_sphere(f"pauldron.{side}", 0.16, (x, 0, 1.50), steel, scale=(1.15, 1.0, 0.8)), "chest")
        part(add_box(f"pauldron_trim.{side}", (0.06, 0.24, 0.05), (x, 0, 1.60), gold, bevel=0.01), "chest")

    # Arms.
    for side, x in (("L", 0.36), ("R", -0.36)):
        part(add_box(f"upperarm.{side}", (0.115, 0.13, 0.26), (x, 0, 1.38), steel, bevel=0.02), f"upperarm.{side}")
        part(add_box(f"forearm.{side}", (0.10, 0.11, 0.24), (x * 1.13, 0, 1.12), steel_dark, bevel=0.02), f"forearm.{side}")
        part(add_box(f"glove.{side}", (0.10, 0.11, 0.09), (x * 1.17, 0, 0.97), leather, bevel=0.015), f"hand.{side}")

    # Head, helmet and plume. The visor gives every direction a readable face.
    part(add_box("neck", (0.14, 0.14, 0.10), (0, 0, 1.615), skin, bevel=0.02), "head")
    part(add_box("head", (0.24, 0.23, 0.25), (0, 0, 1.755), skin, bevel=0.04), "head")
    part(add_box("helm", (0.29, 0.28, 0.15), (0, 0, 1.87), steel, bevel=0.04), "head")
    part(add_box("helm_ridge", (0.06, 0.30, 0.10), (0, 0, 1.955), gold, bevel=0.01), "head")
    part(add_box("helm_guard", (0.30, 0.10, 0.08), (0, -0.105, 1.82), steel_dark, bevel=0.01), "head")
    part(add_box("visor", (0.19, 0.03, 0.055), (0, -0.135, 1.775), hair, bevel=0.004), "head")
    eye = make_material("eye_glow", (1.0, 0.62, 0.16), roughness=0.3)
    eye.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.55, 0.12, 1.0)
    eye.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 2.2
    for eye_x in (-0.055, 0.055):
        part(add_box(f"eye.{eye_x}", (0.035, 0.012, 0.018), (eye_x, -0.152, 1.778), eye, bevel=0.002), "head")
    part(add_box("plume", (0.07, 0.34, 0.12), (0, 0.12, 1.985), cloth, bevel=0.012), "head")

    # Cape: a flattened cone gives a cloth fan wider at the hem.
    cape = add_cone("cape", 0.30, 0.21, 0.80, (0, 0.19, 1.15), cloth_dark)
    cape.scale = (1.0, 0.16, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    part(cape, "cape")

    # Sword: a broad blade angled away from the body so it breaks the
    # silhouette in every direction instead of hiding behind the torso.
    sword = []
    sword.append(add_box("blade", (0.085, 0.016, 0.82), (-0.68, -0.02, 0.94), weapon, bevel=0.006, rotation=(math.radians(-10), math.radians(-24), 0)))
    sword.append(add_cone("blade_tip", 0.06, 0.0, 0.16, (-0.85, -0.09, 1.32), weapon, rotation=(math.radians(-10), math.radians(-24), 0)))
    sword.append(add_box("blade_fuller", (0.02, 0.02, 0.66), (-0.68, 0.0, 0.95), steel_dark, bevel=0.002, rotation=(math.radians(-10), math.radians(-24), 0)))
    sword.append(add_box("guard", (0.30, 0.05, 0.05), (-0.62, 0.02, 1.20), gold, bevel=0.01, rotation=(0, math.radians(-24), 0)))
    sword.append(add_box("grip", (0.045, 0.045, 0.18), (-0.58, 0.02, 1.07), leather, bevel=0.008, rotation=(0, math.radians(-24), 0)))
    sword.append(add_box("pommel", (0.08, 0.07, 0.07), (-0.55, 0.02, 0.98), gold, bevel=0.012))
    for piece in sword:
        bind(piece, armature, "hand.R")
        parts.append(piece)

    return parts


def build_mage(armature, palette):
    robe = make_material("robe", palette["cloth"], roughness=0.9)
    robe_dark = make_material("robe_dark", palette["cloth_dark"], roughness=0.9)
    trim = make_material("trim", palette["gold"], metallic=0.3, roughness=0.45)
    skin = make_material("skin", palette["skin"], roughness=0.65)
    hair = make_material("hair", palette["hair"], roughness=0.9)
    wood = make_material("wood", palette["metal_weapon"], roughness=0.7)
    steel_dark = make_material("steel_dark", palette["steel_dark"], roughness=0.7)
    eye_glow = make_material("mage_eye_glow", (1.0, 0.8, 0.4), roughness=0.3)
    eye_glow.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.72, 0.28, 1.0)
    eye_glow.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 2.0

    parts = []

    def part(obj, bone):
        bind(obj, armature, bone)
        parts.append(obj)
        return obj

    part(add_cone("robe_skirt", 0.30, 0.22, 0.90, (0, 0, 0.52), robe), "hips")
    part(add_box("belt", (0.42, 0.30, 0.09), (0, 0, 0.98), trim, bevel=0.015), "hips")
    part(add_box("sash", (0.10, 0.02, 0.34), (0, -0.12, 0.78), trim, bevel=0.006), "hips")
    part(add_box("torso", (0.34, 0.24, 0.44), (0, 0, 1.24), robe, bevel=0.03), "spine")
    part(add_box("robe_trim", (0.06, 0.02, 0.42), (0, -0.125, 1.26), trim, bevel=0.005), "spine")
    part(add_box("collar", (0.36, 0.28, 0.10), (0, 0, 1.56), robe_dark, bevel=0.02), "chest")
    part(add_box("mantle", (0.46, 0.30, 0.14), (0, 0.02, 1.50), robe_dark, bevel=0.05), "chest")
    part(add_box("mantle_trim", (0.46, 0.02, 0.04), (0, -0.14, 1.48), trim, bevel=0.004), "chest")
    for side, x in (("L", 0.30), ("R", -0.30)):
        part(add_sphere(f"shoulder.{side}", 0.13, (x, 0, 1.49), robe_dark, scale=(1.2, 1.0, 0.8)), "chest")
        part(add_cylinder(f"sleeve.{side}", 0.10, 0.30, (x * 1.15, 0, 1.28), robe, rotation=(math.radians(10), 0, 0)), f"upperarm.{side}")
        part(add_cylinder(f"cuff.{side}", 0.115, 0.10, (x * 1.28, 0, 1.08), robe_dark), f"forearm.{side}")
    part(add_box("neck", (0.12, 0.12, 0.08), (0, 0, 1.60), skin, bevel=0.02), "head")
    part(add_box("head", (0.22, 0.22, 0.24), (0, 0, 1.74), skin, bevel=0.04), "head")
    part(add_box("hair_back", (0.23, 0.21, 0.20), (0, 0.04, 1.79), hair, bevel=0.03), "head")
    part(add_box("hair_trim", (0.24, 0.06, 0.05), (0, -0.10, 1.855), hair, bevel=0.01), "head")
    for eye_x in (-0.055, 0.055):
        part(add_box(f"mage_eye.{eye_x}", (0.038, 0.012, 0.02), (eye_x, -0.118, 1.785), eye_glow, bevel=0.002), "head")
    part(add_cone("hat", 0.26, 0.02, 0.36, (0, 0.04, 2.05), robe_dark, rotation=(math.radians(-14), 0, 0)), "head")
    part(add_cylinder("hat_brim", 0.27, 0.03, (0, 0.03, 1.90), robe_dark), "head")
    part(add_cylinder("hat_band", 0.265, 0.04, (0, 0.03, 1.92), trim), "head")
    part(add_sphere("orb", 0.06, (-0.58, -0.03, 1.04), make_material("orb", (0.35, 0.75, 1.0), roughness=0.2), ), "hand.L")
    staff = add_cylinder("staff", 0.028, 1.72, (-0.58, 0.0, 0.96), wood, rotation=(math.radians(-10), 0, math.radians(-6)))
    bind(staff, armature, "hand.R")
    parts.append(staff)
    staff_cap = add_cone("staff_cap", 0.06, 0.0, 0.12, (-0.64, -0.04, 1.84), trim)
    bind(staff_cap, armature, "hand.R")
    parts.append(staff_cap)
    orb_material = make_material("staff_orb", (0.35, 0.75, 1.0), roughness=0.15)
    orb_material.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.35, 0.7, 1.0, 1.0)
    orb_material.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.4
    orb = add_sphere("staff_orb", 0.095, (-0.64, -0.04, 1.93), orb_material)
    bind(orb, armature, "hand.R")
    parts.append(orb)
    cape = add_box("cape", (0.36, 0.03, 0.68), (0, 0.14, 1.16), robe_dark, bevel=0.01)
    part(cape, "cape")
    return parts


def build_taoist(armature, palette):
    robe = make_material("robe", palette["cloth"], roughness=0.9)
    robe_dark = make_material("robe_dark", palette["cloth_dark"], roughness=0.9)
    trim = make_material("trim", palette["gold"], metallic=0.25, roughness=0.5)
    skin = make_material("skin", palette["skin"], roughness=0.65)
    hair = make_material("hair", palette["hair"], roughness=0.9)
    steel = make_material("blade", palette["metal_weapon"], metallic=0.8, roughness=0.28)

    parts = []

    def part(obj, bone):
        bind(obj, armature, bone)
        parts.append(obj)
        return obj

    part(add_cone("robe_skirt", 0.26, 0.20, 0.88, (0, 0, 0.50), robe), "hips")
    part(add_box("sash", (0.38, 0.28, 0.08), (0, 0, 0.98), trim, bevel=0.012), "hips")
    part(add_box("inner_robe", (0.14, 0.02, 0.52), (0, -0.13, 1.20), make_material("inner", (0.72, 0.66, 0.46), roughness=0.85), bevel=0.006), "spine")
    part(add_box("collar_trim", (0.31, 0.02, 0.04), (0, -0.125, 1.47), trim, bevel=0.004), "chest")
    part(add_box("torso", (0.32, 0.22, 0.42), (0, 0, 1.22), robe, bevel=0.03), "spine")
    part(add_box("lapel", (0.10, 0.02, 0.34), (0.05, -0.115, 1.28), robe_dark, bevel=0.005), "spine")
    part(add_box("collar", (0.30, 0.24, 0.08), (0, 0, 1.53), robe_dark, bevel=0.02), "chest")
    for side, x in (("L", 0.26), ("R", -0.26)):
        part(add_sphere(f"shoulder.{side}", 0.11, (x, 0, 1.47), robe_dark, scale=(1.1, 1.0, 0.8)), "chest")
        part(add_cylinder(f"sleeve.{side}", 0.085, 0.30, (x * 1.18, 0, 1.27), robe), f"upperarm.{side}")
        part(add_cylinder(f"cuff.{side}", 0.095, 0.09, (x * 1.32, 0, 1.06), robe_dark), f"forearm.{side}")
    part(add_box("neck", (0.11, 0.11, 0.08), (0, 0, 1.58), skin, bevel=0.02), "head")
    part(add_box("head", (0.20, 0.20, 0.22), (0, 0, 1.72), skin, bevel=0.04), "head")
    taoist_eye = make_material("taoist_eye", (0.06, 0.04, 0.03), roughness=0.4)
    for eye_x in (-0.05, 0.05):
        part(add_box(f"taoist_eye.{eye_x}", (0.032, 0.012, 0.016), (eye_x, -0.105, 1.735), taoist_eye, bevel=0.002), "head")
    part(add_box("hair_top", (0.21, 0.21, 0.10), (0, 0.01, 1.855), hair, bevel=0.02), "head")
    part(add_box("topknot", (0.07, 0.07, 0.09), (0, 0.03, 1.93), hair, bevel=0.02), "head")
    part(add_box("headband", (0.22, 0.22, 0.035), (0, 0, 1.82), trim, bevel=0.008), "head")
    part(add_box("ribbon", (0.03, 0.20, 0.03), (0.08, 0.14, 1.80), trim, bevel=0.005), "head")
    sword = add_box("taoist_blade", (0.085, 0.014, 0.78), (-0.62, -0.02, 1.10), steel, bevel=0.006, rotation=(math.radians(-10), math.radians(-22), 0))
    bind(sword, armature, "hand.R")
    parts.append(sword)
    tip = add_cone("taoist_tip", 0.055, 0.0, 0.14, (-0.79, -0.07, 1.53), steel, rotation=(math.radians(-10), math.radians(-22), 0))
    bind(tip, armature, "hand.R")
    parts.append(tip)
    guard = add_box("taoist_guard", (0.24, 0.035, 0.035), (-0.54, 0.02, 0.98), trim, bevel=0.006, rotation=(0, math.radians(-22), 0))
    bind(guard, armature, "hand.R")
    parts.append(guard)
    talisman = add_box("talisman", (0.07, 0.006, 0.13), (-0.40, -0.14, 1.02), make_material("talisman", (0.85, 0.78, 0.45), roughness=0.6), bevel=0.002)
    bind(talisman, armature, "hand.L")
    parts.append(talisman)
    cape = add_box("cape", (0.30, 0.03, 0.66), (0, 0.14, 1.14), robe_dark, bevel=0.01)
    part(cape, "cape")
    return parts


def build_camera(scene):
    # +X +Y keeps the camera on the game's "towards the viewer" side:
    # screen right = +X -Y, screen down = +X +Y (see projection.ts).
    bpy.ops.object.camera_add(location=(3.5, 3.5, 3.81))
    camera = bpy.context.object
    camera.name = "iso"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.45
    direction = Vector((0, 0, 1.06)) - camera.location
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
    # Key from screen upper-left, warm; fill cool from the right; rim behind.
    add_light("key", (-2.8, 2.4, 5.4), 4.6, (1.0, 0.93, 0.82), 8)
    add_light("fill", (3.2, 2.6, 2.8), 1.2, (0.62, 0.76, 1.0), 25)
    add_light("rim", (-2.2, -2.6, 3.8), 2.4, (1.0, 0.74, 0.5), 14)
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    background = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (0.045, 0.055, 0.075, 1.0)
    background.inputs["Strength"].default_value = 0.6
    bpy.context.scene.world = world


def set_pose(armature, clip: str, index: int, count: int):
    """Procedural pose per frame; no keyframe interpolation to bake."""
    pose = armature.pose.bones

    def rot(name, x=0.0, y=0.0, z=0.0):
        bone = pose.get(name)
        if bone is None:
            return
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
        rot("spine", x=1.5 + 1.5 * bob)
        rot("chest", x=-1.2 * bob)
        rot("head", z=2.0 * bob)
        rot("upperarm.L", x=3.0, z=-4.0)
        rot("upperarm.R", x=-2.0, z=4.0)
        rot("cape", x=4.0 + 2.0 * bob)
        loc("hips", z=0.006 * bob)
    elif clip == "walk":
        swing = math.sin(phase * math.tau)
        rot("thigh.L", x=28 * swing)
        rot("thigh.R", x=-28 * swing)
        rot("shin.L", x=max(0.0, -30 * swing))
        rot("shin.R", x=max(0.0, 30 * swing))
        rot("upperarm.L", x=-22 * swing)
        rot("upperarm.R", x=22 * swing)
        rot("spine", x=4.0, z=-3.0 * swing)
        rot("cape", x=12.0)
        loc("hips", z=0.02 * abs(swing))
    elif clip == "attack":
        # 0 windup, 1 twist, 2 slash, 3 recover.
        if index == 0:
            rot("spine", z=-16)
            rot("chest", z=-14)
            rot("upperarm.R", x=-52, z=-28)
            rot("forearm.R", x=-46)
            rot("upperarm.L", x=18)
            rot("head", z=-8)
        elif index == 1:
            rot("spine", z=-22)
            rot("chest", z=-20)
            rot("upperarm.R", x=-64, z=-40)
            rot("forearm.R", x=-30)
            rot("upperarm.L", x=24)
            loc("hips", z=-0.01)
        elif index == 2:
            rot("spine", z=18)
            rot("chest", z=22)
            rot("upperarm.R", x=48, z=52)
            rot("forearm.R", x=-14)
            rot("upperarm.L", x=-26)
            rot("head", z=10)
            loc("hips", z=0.02)
        else:
            rot("spine", z=8)
            rot("chest", z=10)
            rot("upperarm.R", x=22, z=26)
            rot("upperarm.L", x=-10)
    elif clip == "cast":
        if index == 0:
            rot("upperarm.L", x=-62, z=14)
            rot("forearm.L", x=-30)
            rot("upperarm.R", x=-18, z=-10)
            rot("chest", x=4)
        elif index == 1:
            rot("upperarm.L", x=-84, z=18)
            rot("forearm.L", x=-16)
            rot("head", x=-6)
            rot("spine", x=6)
        else:
            rot("upperarm.L", x=-58, z=10)
            rot("forearm.L", x=-34)
            rot("spine", x=2)
    elif clip == "hurt":
        rot("spine", x=-12, z=8)
        rot("head", x=-10, z=-6)
        rot("upperarm.L", x=16, z=10)
        rot("upperarm.R", x=10, z=-8)
        loc("hips", z=-0.02)
    elif clip == "death":
        # Fall backwards around the feet, then settle; root translation keeps
        # the body inside the frame so the frame anchor still matches.
        if index == 0:
            armature.rotation_euler = (math.radians(-34), 0, 0)
            loc("root", y=-0.02, z=-0.02)
            rot("spine", x=-10)
            rot("head", x=-16)
        else:
            armature.rotation_euler = (math.radians(82), 0, 0)
            loc("root", z=0.0)
            rot("spine", x=4)
            rot("head", x=8)


def render_frames(class_id: str, preview: bool):
    palette = PALETTES[class_id]
    out_dir = os.path.join(SOURCE_DIR, f"hero_{class_id}_v2")
    os.makedirs(out_dir, exist_ok=True)

    reset_scene()
    scene = bpy.context.scene
    build_camera(scene)
    build_lights()
    armature = build_armature()

    if class_id == "warrior":
        build_warrior(armature, palette)
    elif class_id == "mage":
        build_mage(armature, palette)
    else:
        build_taoist(armature, palette)

    clips = [
        ("idle", IDLE),
        ("walk", WALK),
        ("attack", ATTACK),
        ("cast", CAST),
        ("hurt", HURT),
        ("death", DEATH),
    ]
    index_by_frame = {}
    for clip, frames in clips:
        for position, frame in enumerate(frames):
            index_by_frame[frame] = (clip, position, len(frames))

    direction_list = DIRECTIONS if not preview else ["s"]
    for direction in direction_list:
        armature.rotation_euler = (0, 0, math.radians(DIRECTION_ANGLE[direction]))
        scene.frame_set(1)
        for frame, (clip, position, count) in index_by_frame.items():
            bpy.context.view_layer.update()
            set_pose(armature, clip, position, count)
            bpy.context.view_layer.update()
            scene.render.filepath = os.path.join(out_dir, f"{direction}_{frame:02d}.png")
            bpy.ops.render.render(write_still=True)
        print(f"rendered {direction}")

    print(f"done -> {out_dir}")


if __name__ == "__main__":
    class_id, preview = parse_args()
    render_frames(class_id, preview)
