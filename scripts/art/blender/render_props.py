"""
Renders scene props (trees, bushes, rocks, ruins) with baked contact shadows
for the 2:1 isometric world. Same camera and light rig as the terrain and
hero sheets, so props sit in the same lighting space.

Usage: /opt/blender/blender -b -P scripts/art/blender/render_props.py
Output: content/assets/source/props/<name>.png  (256x384 @2x -> 128x192)
"""

from __future__ import annotations

import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "content", "assets", "source", "props")

RES_X = 384
RES_Y = 576
PROPS = ["tree_oak", "bush", "rock", "ruin_pillar"]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.device = "GPU"
    scene.render.resolution_x = RES_X
    scene.render.resolution_y = RES_Y
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "Medium High Contrast"
    return scene


def camera(scene):
    bpy.ops.object.camera_add(location=(6.0, 6.0, 6.4))
    cam = bpy.context.object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 5.8
    cam.rotation_euler = (Vector((0, 0, 1.5)) - cam.location).to_track_quat("-Z", "Y").to_euler()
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
    sun("key", (-3.2, 2.8, 6.0), 3.4, (1.0, 0.93, 0.82), 9)
    sun("fill", (3.4, 3.0, 3.0), 1.1, (0.62, 0.76, 1.0), 26)
    sun("rim", (-2.4, -2.8, 4.0), 2.0, (1.0, 0.74, 0.5), 15)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.05, 0.06, 0.08, 1)
    bg.inputs["Strength"].default_value = 0.5
    bpy.context.scene.world = world


def mat(name, color, rough=0.8, metallic=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    return material


def shadow_catcher():
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
    plane = bpy.context.object
    plane.name = "shadow"
    plane.is_shadow_catcher = True
    # Shadow catchers need some surface for the diffuse bounce to read.
    material = mat("catcher", (0.5, 0.5, 0.5), 1.0)
    plane.data.materials.append(material)


def ico(name, radius, location, material, scale=(1, 1, 1), subdiv=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def cyl(name, radius, depth, location, material, rotation=(0, 0, 0), vertices=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def box(name, size, location, material, rotation=(0, 0, 0), bevel=0.02):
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


def build_tree():
    bark = mat("bark", (0.16, 0.10, 0.06), 0.9)
    leaf_dark = mat("leaf_dark", (0.055, 0.14, 0.045), 0.9)
    leaf_mid = mat("leaf_mid", (0.09, 0.22, 0.06), 0.9)
    leaf_light = mat("leaf_light", (0.15, 0.31, 0.08), 0.85)
    cyl("trunk", 0.14, 1.8, (0, 0, 0.9), bark, vertices=10)
    for angle, radius, height in ((0.4, 0.9, 2.2), (2.4, 1.0, 2.0), (4.2, 0.85, 2.35)):
        ico(f"branch{angle}", 0.5, (math.cos(angle) * radius, math.sin(angle) * radius, height), leaf_dark, scale=(1.3, 1.1, 0.9))
    ico("canopy_a", 0.9, (0, 0, 2.7), leaf_mid, scale=(1.25, 1.15, 0.85))
    ico("canopy_b", 0.62, (0.45, -0.25, 3.05), leaf_light, scale=(1.1, 1.0, 0.8))
    ico("canopy_c", 0.55, (-0.4, 0.3, 3.0), leaf_mid, scale=(1.0, 1.1, 0.8))


def build_bush():
    leaf = mat("leaf", (0.08, 0.2, 0.06), 0.9)
    leaf_light = mat("leaf_light", (0.14, 0.3, 0.09), 0.85)
    ico("bush_a", 0.36, (0, 0, 0.28), leaf, scale=(1.3, 1.1, 0.9))
    ico("bush_b", 0.26, (0.22, 0.1, 0.34), leaf_light, scale=(1.1, 1.0, 0.9))
    ico("bush_c", 0.22, (-0.2, -0.1, 0.24), leaf, scale=(1.0, 1.1, 0.8))


def build_rock():
    stone = mat("stone", (0.24, 0.25, 0.24), 0.85)
    stone_light = mat("stone_light", (0.34, 0.35, 0.34), 0.8)
    ico("rock_a", 0.42, (0, 0, 0.22), stone, scale=(1.3, 1.0, 0.62), subdiv=1)
    ico("rock_b", 0.24, (0.34, 0.12, 0.14), stone_light, scale=(1.0, 0.9, 0.7), subdiv=1)
    ico("rock_c", 0.18, (-0.3, 0.14, 0.11), stone, scale=(1.1, 0.9, 0.6), subdiv=1)


def build_pillar():
    stone = mat("pillar", (0.28, 0.27, 0.24), 0.85)
    stone_dark = mat("pillar_dark", (0.18, 0.17, 0.15), 0.9)
    box("base", (0.52, 0.52, 0.18), (0, 0, 0.09), stone_dark, bevel=0.03)
    cyl("column", 0.16, 1.55, (0, 0, 0.95), stone, vertices=10)
    box("capital", (0.44, 0.44, 0.16), (0, 0, 1.78), stone_dark, bevel=0.03)
    # Broken top edge sells the ruin silhouette.
    box("break", (0.3, 0.3, 0.1), (0.08, 0.05, 1.86), stone, rotation=(0.12, 0.2, 0.4), bevel=0.01)


BUILDERS = {
    "tree_oak": build_tree,
    "bush": build_bush,
    "rock": build_rock,
    "ruin_pillar": build_pillar,
}


def render_prop(name: str):
    reset()
    scene = bpy.context.scene
    camera(scene)
    lights()
    BUILDERS[name]()
    os.makedirs(OUT, exist_ok=True)
    scene.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print(f"rendered {name}")


if __name__ == "__main__":
    for prop in PROPS:
        render_prop(prop)
    print("done ->", OUT)
