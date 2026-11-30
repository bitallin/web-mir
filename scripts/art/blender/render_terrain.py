"""
Renders seamless 2:1 isometric ground materials for the terrain tileset.

The camera is matched to the game projection: one world unit projects to
64x32 px. We render a 12x12 board at 2x and the build step crops the central
8x8 tiles, so every tile slices seamlessly out of the same continuous surface.

Usage:
  /opt/blender/blender -b -P scripts/art/blender/render_terrain.py
Output:
  content/assets/source/terrain/<material>.png  (2048x2048 @2x)
"""

from __future__ import annotations

import math
import os

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "content", "assets", "source", "terrain")

RESOLUTION = 1024
BOARD = 12
MATERIALS = ["grass", "grass_dark", "dirt", "stone", "water", "wall"]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.device = "GPU"
    scene.render.resolution_x = RESOLUTION
    scene.render.resolution_y = RESOLUTION
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "Medium High Contrast"
    return scene


def camera(scene):
    # 1 world unit = 64/sqrt(2) px at 1x -> ortho span = RESOLUTION / px_per_unit.
    px_per_unit = 64 / math.sqrt(2)
    span = RESOLUTION / px_per_unit
    bpy.ops.object.camera_add(location=(span, span, span * 0.816))
    cam = bpy.context.object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = span
    target = Vector((0, 0, 0))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    return cam


def sun(name, position, energy, color, angle=8):
    bpy.ops.object.light_add(type="SUN", location=position)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.color = color
    light.data.angle = math.radians(angle)
    light.rotation_euler = (Vector((0, 0, 0)) - light.location).to_track_quat("-Z", "Y").to_euler()
    return light


def lights():
    sun("key", (-4, 4, 8), 3.6, (1.0, 0.94, 0.84), 10)
    sun("fill", (5, 3, 4), 1.0, (0.66, 0.78, 1.0), 30)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.10, 0.13, 0.16, 1)
    bg.inputs["Strength"].default_value = 0.35
    bpy.context.scene.world = world


def make_ground_material(kind: str) -> bpy.types.Material:
    material = bpy.data.materials.new(kind)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    coord = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.2
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.62
    links.new(coord.outputs["Object"], noise.inputs["Vector"])

    ramp = nodes.new("ShaderNodeValToRGB")
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    if kind == "grass":
        ramp.color_ramp.elements[0].color = (0.075, 0.13, 0.055, 1)
        ramp.color_ramp.elements[1].color = (0.20, 0.30, 0.10, 1)
        bsdf.inputs["Roughness"].default_value = 0.95
    elif kind == "grass_dark":
        ramp.color_ramp.elements[0].color = (0.070, 0.125, 0.052, 1)
        ramp.color_ramp.elements[1].color = (0.185, 0.285, 0.095, 1)
        bsdf.inputs["Roughness"].default_value = 0.95
    elif kind == "dirt":
        ramp.color_ramp.elements[0].color = (0.135, 0.095, 0.062, 1)
        ramp.color_ramp.elements[1].color = (0.255, 0.185, 0.115, 1)
        bsdf.inputs["Roughness"].default_value = 0.9
    elif kind == "stone":
        ramp.color_ramp.elements[0].color = (0.20, 0.21, 0.22, 1)
        ramp.color_ramp.elements[1].color = (0.36, 0.37, 0.38, 1)
        bsdf.inputs["Roughness"].default_value = 0.8
    elif kind == "water":
        ramp.color_ramp.elements[0].color = (0.03, 0.10, 0.15, 1)
        ramp.color_ramp.elements[1].color = (0.07, 0.21, 0.27, 1)
        bsdf.inputs["Roughness"].default_value = 0.18
    else:  # wall top
        ramp.color_ramp.elements[0].color = (0.19, 0.19, 0.18, 1)
        ramp.color_ramp.elements[1].color = (0.38, 0.37, 0.34, 1)
        bsdf.inputs["Roughness"].default_value = 0.75

    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    # Fine grain so 64x32 tiles still show texture instead of a flat wash.
    grain = nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 42.0
    grain.inputs["Detail"].default_value = 4.0
    links.new(coord.outputs["Object"], grain.inputs["Vector"])
    mix = nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs["Fac"].default_value = 0.28
    links.new(ramp.outputs["Color"], mix.inputs["Color1"])
    links.new(grain.outputs["Color"], mix.inputs["Color2"])
    links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25
    links.new(grain.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if kind in ("stone", "wall"):
        # Flagstone joints keep the stone readable at tile scale.
        brick = nodes.new("ShaderNodeTexBrick")
        brick.inputs["Scale"].default_value = 3.5
        brick.inputs["Mortar Size"].default_value = 0.03
        brick.inputs["Color1"].default_value = (0.30, 0.30, 0.30, 1)
        brick.inputs["Color2"].default_value = (0.24, 0.24, 0.24, 1)
        brick.inputs["Mortar"].default_value = (0.10, 0.10, 0.10, 1)
        links.new(coord.outputs["Object"], brick.inputs["Vector"])
        stone_mix = nodes.new("ShaderNodeMixRGB")
        stone_mix.blend_type = "MIX"
        stone_mix.inputs["Fac"].default_value = 0.55
        links.new(brick.outputs["Color"], stone_mix.inputs["Color1"])
        links.new(mix.outputs["Color"], stone_mix.inputs["Color2"])
        links.new(stone_mix.outputs["Color"], bsdf.inputs["Base Color"])

    if kind == "water":
        wave = nodes.new("ShaderNodeTexWave")
        wave.inputs["Scale"].default_value = 6.0
        wave.inputs["Distortion"].default_value = 6.0
        wave.inputs["Detail"].default_value = 2.0
        links.new(coord.outputs["Object"], wave.inputs["Vector"])
        water_mix = nodes.new("ShaderNodeMixRGB")
        water_mix.blend_type = "SCREEN"
        water_mix.inputs["Fac"].default_value = 0.35
        links.new(mix.outputs["Color"], water_mix.inputs["Color1"])
        links.new(wave.outputs["Color"], water_mix.inputs["Color2"])
        links.new(water_mix.outputs["Color"], bsdf.inputs["Base Color"])

    return material


def build_board(material: bpy.types.Material):
    bpy.ops.mesh.primitive_plane_add(size=BOARD, location=(0, 0, 0))
    plane = bpy.context.object
    plane.name = "board"
    plane.data.materials.append(material)
    return plane


def render_material(kind: str, scene):
    reset()
    scene = bpy.context.scene
    cam = camera(scene)
    lights()
    material = make_ground_material(kind)
    build_board(material)
    os.makedirs(OUT, exist_ok=True)
    scene.render.filepath = os.path.join(OUT, f"{kind}.png")
    bpy.ops.render.render(write_still=True)

    # Print the pixel centre of tile (0,0) and one unit step so the build step
    # does not re-derive the projection.
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for label, point in (("origin", (0.0, 0.0, 0.0)), ("xstep", (1.0, 0.0, 0.0)), ("ystep", (0.0, 1.0, 0.0))):
        normalized = world_to_camera_view(scene, cam, Vector(point))
        depsgraph.update()
        print(f"MAP {kind} {label} {normalized.x * RESOLUTION:.4f} {normalized.y * RESOLUTION:.4f}")


if __name__ == "__main__":
    for kind in MATERIALS:
        render_material(kind, None)
    print("done ->", OUT)
