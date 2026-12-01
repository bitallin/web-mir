"""Render the mage equipment layers (robe, hat, staff).

Only the equipment passes are rendered here: the body layer is the shared
`hero_base_v1_body` atlas and must never be re-baked per class (ADR-074).

Usage:
  /opt/blender/blender -b -P scripts/art/blender/render_mage.py -- --preview
  /opt/blender/blender -b -P scripts/art/blender/render_mage.py -- --all
  /opt/blender/blender -b -P scripts/art/blender/render_mage.py -- --group armor_robe --preview
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from render_warrior import parse_args  # noqa: E402
from studio.mage import build_character  # noqa: E402
from studio.render import render_groups  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


if __name__ == "__main__":
    default_source = os.path.join(ROOT, "content", "assets", "source", "hero_mage_v4")
    preview, samples, only, directions, frames, source_dir = parse_args()
    print(
        f"mage: preview={preview}, samples={samples}, "
        f"groups={sorted(only) if only else 'all'}, "
        f"directions={directions or 'default'}, frames={frames or 'default'}, "
        f"out={source_dir or default_source}",
        flush=True,
    )
    # The shared base body was rendered with 2x idle sway because it has no
    # cloth to add secondary motion. The robe must use the same amplitude or
    # the sleeves drift against the body's arms between idle frames.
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
