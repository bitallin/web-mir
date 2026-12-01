"""Per-slot render passes into content/assets/source/<sheet>/<slot>/."""

from __future__ import annotations

import math
import os
import time

import bpy

from . import clips, scene
from .rig import assign_bones, build_armature

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
SOURCE_DIR = os.path.join(ROOT, "content", "assets", "source", "hero_warrior_v4")

PREVIEW_FRAMES = (0, 4, 10, 16, 22, 28, 30)


def _show_only(groups: dict[str, list], active: str) -> None:
    for name, objects in groups.items():
        hidden = name != active
        for obj in objects:
            obj.hide_viewport = hidden
            obj.hide_render = hidden


def render_groups(
    build_groups,
    *,
    preview: bool = False,
    samples: int = scene.RENDER_SAMPLES,
    only: set[str] | None = None,
    directions: tuple[str, ...] | None = None,
    frames: tuple[int, ...] | None = None,
    source_dir: str | None = None,
    pose_motion: float = 1.0,
) -> None:
    started = time.time()
    target_dir = source_dir or SOURCE_DIR
    # Reset first: objects created before read_factory_settings lose their data.
    scene.reset_scene(samples)
    groups = build_groups()
    bpy_scene = bpy.context.scene
    scene.build_camera(bpy_scene)
    scene.build_lights()
    armature = build_armature()
    assign_bones(groups, armature)

    index_by_frame = {}
    for clip, clip_frames in clips.CLIPS:
        for position, frame in enumerate(clip_frames):
            index_by_frame[frame] = (clip, position, len(clip_frames))

    if directions is None:
        directions = ("s",) if preview else tuple(scene.DIRECTIONS)
    if frames is None:
        frames = PREVIEW_FRAMES if preview else tuple(range(clips.FRAME_COUNT))

    for name, objects in groups.items():
        if only is not None and name not in only:
            continue
        _show_only(groups, name)
        output = os.path.join(target_dir, name)
        os.makedirs(output, exist_ok=True)
        for direction in directions:
            angle = math.radians(scene.DIRECTION_ANGLE[direction])
            for frame in frames:
                entry = index_by_frame[frame]
                clip, position, count = entry
                armature.rotation_euler = (0, 0, angle)
                clips.set_pose(armature, clip, position, count, motion=pose_motion)
                bpy.context.view_layer.update()
                bpy_scene.render.filepath = os.path.join(output, f"{direction}_{frame:02d}.png")
                bpy.ops.render.render(write_still=True)
        print(f"rendered {name} ({len(directions)}x{len(frames)})", flush=True)

    for objects in groups.values():
        for obj in objects:
            obj.hide_viewport = False
            obj.hide_render = False
    print(f"done in {time.time() - started:.1f}s -> {target_dir}", flush=True)
