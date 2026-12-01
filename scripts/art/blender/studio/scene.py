"""One camera, one light rig, one render contract for every actor asset."""

from __future__ import annotations

import math
import os

import bpy
from mathutils import Vector

# Runtime frame is 64x96; the source is 4x so the build can band and ink cleanly.
FRAME_WIDTH = 320
FRAME_HEIGHT = 384
RENDER_SAMPLES = 16
PREVIEW_SAMPLES = 8
CAMERA_TARGET_Z = 1.0
ORTHO_SCALE = 2.35

# Row order must match contracts CHARACTER_DIRECTIONS (ADR-065).
DIRECTIONS = ["n", "e", "s", "w", "ne", "se", "sw", "nw"]
DIRECTION_ANGLE = {
    "ne": 0,
    "e": 45,
    "se": 90,
    "s": 135,
    "sw": 180,
    "w": 225,
    "nw": 270,
    "n": 315,
}


def reset_scene(samples: int = RENDER_SAMPLES) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = FRAME_WIDTH
    scene.render.resolution_y = FRAME_HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.fps = 12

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


def material(
    name: str,
    color,
    metallic: float = 0.0,
    roughness: float = 0.6,
    bump: float = 0.0,
    scale: float = 60.0,
):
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
        noise.inputs["Detail"].default_value = 3.0
        noise.inputs["Roughness"].default_value = 0.55
        bump_node = tree.nodes.new("ShaderNodeBump")
        bump_node.inputs["Strength"].default_value = bump
        bump_node.inputs["Distance"].default_value = 0.015
        tree.links.new(noise.outputs["Fac"], bump_node.inputs["Height"])
        tree.links.new(bump_node.outputs["Normal"], bsdf.inputs["Normal"])
    mat.diffuse_color = (*color, 1.0)
    return mat


def glow(name: str, color, strength: float = 3.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def build_camera(scene) -> None:
    bpy.ops.object.camera_add(location=(3.5, 3.5, 3.81))
    camera = bpy.context.object
    camera.name = "iso"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = ORTHO_SCALE
    direction = Vector((0, 0, CAMERA_TARGET_Z)) - camera.location
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera


def _add_light(name: str, location, energy: float, color, angle: float = 12) -> None:
    bpy.ops.object.light_add(type="SUN", location=location)
    light = bpy.context.object
    light.name = name
    light.data.energy = energy
    light.data.color = color
    light.data.angle = math.radians(angle)
    direction = Vector((0, 0, 1.0)) - light.location
    light.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def build_lights() -> None:
    # Fixed screen-left key, cool fill and warm rim; the actor rotates, not the light.
    # Metals are lit by the environment: with a near-black world the steel
    # shoulders rendered as dark holes and the built sprite median sat at 49.
    _add_light("key", (-3.0, 2.6, 5.6), 4.2, (1.0, 0.95, 0.86), 10)
    _add_light("fill", (3.2, 2.6, 2.6), 2.0, (0.62, 0.75, 1.0), 28)
    _add_light("rim", (-2.4, -2.8, 4.0), 3.0, (1.0, 0.78, 0.55), 12)
    # Soft frontal bounce keeps the shadow side and steel readable at 80x96.
    _add_light("bounce", (0.0, -4.0, 2.2), 1.2, (1.0, 0.92, 0.85), 60)
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    background = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (0.16, 0.18, 0.22, 1.0)
    background.inputs["Strength"].default_value = 0.9
    bpy.context.scene.world = world
