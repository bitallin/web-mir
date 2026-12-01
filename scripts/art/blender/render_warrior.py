"""Render the warrior v4 master (8 directions x 36 frames x equipment slots).

Usage:
  /opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --preview
  /opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --all
  /opt/blender/blender -b -P scripts/art/blender/render_warrior.py -- --group body --preview
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from studio.render import render_groups  # noqa: E402
from studio.scene import DIRECTIONS, PREVIEW_SAMPLES, RENDER_SAMPLES  # noqa: E402
from studio.warrior import build_character  # noqa: E402


def parse_args() -> tuple[bool, int, set[str] | None, tuple[str, ...] | None, tuple[int, ...] | None]:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    preview = "--preview" in argv or "--all" not in argv
    samples = PREVIEW_SAMPLES if preview else RENDER_SAMPLES
    if "--samples" in argv:
        samples = int(argv[argv.index("--samples") + 1])
    only: set[str] | None = None
    for index, item in enumerate(argv):
        if item == "--group":
            only = only or set()
            only.add(argv[index + 1])
    directions = None
    if "--directions" in argv:
        value = argv[argv.index("--directions") + 1]
        directions = tuple(value.split(",")) if value != "all" else DIRECTIONS
    frames = None
    if "--frames" in argv:
        frames = tuple(int(value) for value in argv[argv.index("--frames") + 1].split(","))
    return preview, samples, only, directions, frames


if __name__ == "__main__":
    preview, samples, only, directions, frames = parse_args()
    print(
        f"warrior v4: preview={preview}, samples={samples}, "
        f"groups={sorted(only) if only else 'all'}, "
        f"directions={directions or 'default'}, frames={frames or 'default'}",
        flush=True,
    )
    render_groups(
        build_character,
        preview=preview,
        samples=samples,
        only=only,
        directions=directions,
        frames=frames,
    )
