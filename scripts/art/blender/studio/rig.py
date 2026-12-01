"""The standard Web Legend skeleton and its rigid binding rule."""

from __future__ import annotations

import bpy
from mathutils import Vector

# head/tail positions for a ~1.9 m stylised warrior; other actors scale the rig.
BONES = {
    "root": ((0, 0, 0.0), (0, 0, 0.12), None),
    "hips": ((0, 0, 0.96), (0, 0, 1.10), "root"),
    "spine": ((0, 0, 1.10), (0, 0, 1.34), "hips"),
    "chest": ((0, 0, 1.34), (0, 0, 1.58), "spine"),
    "head": ((0, 0, 1.62), (0, 0, 1.98), "chest"),
    "upperarm.L": ((0.245, 0, 1.50), (0.315, 0, 1.25), "chest"),
    "forearm.L": ((0.315, 0, 1.25), (0.375, 0, 1.00), "upperarm.L"),
    "hand.L": ((0.375, 0, 1.00), (0.395, -0.02, 0.92), "forearm.L"),
    "upperarm.R": ((-0.245, 0, 1.50), (-0.315, 0, 1.25), "chest"),
    "forearm.R": ((-0.315, 0, 1.25), (-0.375, 0, 1.00), "upperarm.R"),
    "hand.R": ((-0.375, 0, 1.00), (-0.395, -0.02, 0.92), "forearm.R"),
    "thigh.L": ((0.108, 0, 0.96), (0.118, 0, 0.55), "hips"),
    "shin.L": ((0.118, 0, 0.55), (0.122, 0, 0.10), "thigh.L"),
    "foot.L": ((0.122, 0, 0.10), (0.122, -0.18, 0.04), "shin.L"),
    "thigh.R": ((-0.108, 0, 0.96), (-0.118, 0, 0.55), "hips"),
    "shin.R": ((-0.118, 0, 0.55), (-0.122, 0, 0.10), "thigh.R"),
    "foot.R": ((-0.122, 0, 0.10), (-0.122, -0.18, 0.04), "shin.R"),
    "cape": ((0, 0.10, 1.52), (0, 0.18, 0.62), "chest"),
}


def build_armature():
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    armature = bpy.context.object
    armature.name = "rig"
    armature.data.edit_bones.remove(armature.data.edit_bones[0])

    edit_bones = armature.data.edit_bones
    for name, (head, tail, parent) in BONES.items():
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


def bind(obj, armature, bone_name: str) -> None:
    group = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
    group.add(range(len(obj.data.vertices)), 1.0, "REPLACE")
    modifier = obj.modifiers.new("armature", "ARMATURE")
    modifier.object = armature
    obj.parent = armature


def assign_bones(groups: dict[str, list], armature) -> None:
    """Bind every object to the bone declared on the object, never by name guess."""
    for objects in groups.values():
        for obj in objects:
            bone = obj.get("bone", "spine")
            bind(obj, armature, str(bone))
