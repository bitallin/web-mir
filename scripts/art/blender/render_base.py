"""Render the neutral base body (8 directions x 36 frames, body layer only).

Usage:
  /opt/blender/blender -b -P scripts/art/blender/render_base.py -- --preview
  /opt/blender/blender -b -P scripts/art/blender/render_base.py -- --all
  /opt/blender/blender -b -P scripts/art/blender/render_base.py -- --group body --preview
"""

from __future__ import annotations

import importlib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from render_warrior import parse_args  # noqa: E402
from studio.render import render_groups  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def parse_variant() -> str:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if "--variant" not in argv:
        return "classic"
    return argv[argv.index("--variant") + 1]


if __name__ == "__main__":
    variant = parse_variant()
    module = "studio.base" if variant == "classic" else f"studio.base_{variant}"
    build_character = importlib.import_module(module).build_character
    prefix = "hero_base_v1" if variant == "classic" else f"hero_base_{variant}"
    default_source = os.path.join(ROOT, "content", "assets", "source", prefix)
    preview, samples, only, directions, frames, source_dir = parse_args()
    print(
        f"base[{variant}]: preview={preview}, samples={samples}, "
        f"groups={sorted(only) if only else 'all'}, "
        f"directions={directions or 'default'}, frames={frames or 'default'}, "
        f"out={source_dir or default_source}",
        flush=True,
    )
    render_groups(
        build_character,
        preview=preview,
        samples=samples,
        only=only,
        directions=directions,
        frames=frames,
        source_dir=source_dir or default_source,
        pose_motion=2.0,
    )
