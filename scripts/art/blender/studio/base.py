"""Neutral base body: bare skin plus basic underwear, shared by every class.

Armour, weapons and class identity are separate layers (ADR-072). This master
must therefore read as a person, not as a class: no beard, no boots, no gloves,
no cloth tunic. Proportions, bone names and the 36-frame pose table stay
identical to the warrior master so every equipment layer still binds.
"""

from __future__ import annotations

from . import geometry as g
from .scene import material


def materials():
    return {
        "skin": material("skin", (0.47, 0.33, 0.24), roughness=0.62),
        "skin_dark": material("skin_dark", (0.32, 0.22, 0.16), roughness=0.66),
        # A cool near-black keeps the hair separate from warm skin after the
        # build's 5-band value quantisation.
        "hair": material("hair", (0.020, 0.030, 0.075), roughness=0.9),
        "underwear": material(
            "underwear", (0.300, 0.280, 0.250), roughness=0.92, bump=0.14, scale=160
        ),
        "underwear_trim": material("underwear_trim", (0.170, 0.160, 0.150), roughness=0.9),
        "void": material("void", (0.006, 0.008, 0.012), roughness=0.8),
    }


def tag(obj, bone: str, parts: list):
    obj["bone"] = bone
    parts.append(obj)
    return obj


def build_body(m, parts):
    # Torso and pelvis are skin; the underwear is a separate shell so the
    # build can still ink and shade it independently.
    tag(
        g.loft_rings(
            "pelvis",
            [
                ((0, 0, 0.84), 0.150, 0.108),
                ((0, 0, 0.93), 0.162, 0.116),
                ((0, 0, 1.03), 0.145, 0.108),
            ],
            m["skin"],
            sides=18,
        ),
        "hips",
        parts,
    )
    tag(
        g.loft_rings(
            "torso",
            [
                ((0, 0, 1.00), 0.142, 0.108),
                ((0, 0, 1.10), 0.140, 0.106),
                ((0, 0, 1.22), 0.154, 0.114),
                ((0, 0, 1.34), 0.174, 0.126),
                ((0, 0, 1.44), 0.193, 0.136),
                ((0, 0, 1.51), 0.196, 0.136),
                ((0, 0, 1.56), 0.162, 0.120),
            ],
            m["skin"],
            sides=20,
        ),
        "chest",
        parts,
    )

    tag(
        g.tube("neck", [(0, 0, 1.52), (0, -0.004, 1.64)], [0.070, 0.062], m["skin"], sides=12),
        "head",
        parts,
    )
    tag(
        g.loft_rings(
            "head",
            [
                ((0, 0, 1.600), 0.070, 0.076),
                ((0, -0.004, 1.640), 0.094, 0.096),
                ((0, -0.006, 1.700), 0.116, 0.112),
                ((0, -0.002, 1.770), 0.121, 0.118),
                ((0, 0.004, 1.835), 0.108, 0.112),
                ((0, 0.010, 1.885), 0.060, 0.078),
            ],
            m["skin"],
            sides=20,
        ),
        "head",
        parts,
    )
    # Neutral face: brow, nose, eyes and short hair. No beard or moustache,
    # because those would make the shared base read as the warrior class.
    tag(g.box("brow", (0.098, 0.018, 0.014), (0, -0.106, 1.792), m["hair"], bevel=0.004), "head", parts)
    tag(
        g.tapered(
            "nose",
            (0.021, 0.016),
            (0.011, 0.011),
            0.070,
            (0, -0.122, 1.746),
            m["skin_dark"],
            bevel=0.004,
        ),
        "head",
        parts,
    )
    for sign in (-1, 1):
        tag(
            g.sphere(f"eye.{sign}", 0.014, (sign * 0.043, -0.112, 1.760), m["void"], segments=10, rings=6),
            "head",
            parts,
        )
    tag(
        g.sphere("hair_cap", 0.132, (0, 0.032, 1.800), m["hair"], scale=(1.02, 0.98, 0.90)),
        "head",
        parts,
    )
    tag(
        g.box("hair_fringe", (0.190, 0.040, 0.060), (0, -0.094, 1.822), m["hair"], bevel=0.006),
        "head",
        parts,
    )
    for sign in (-1, 1):
        tag(
            g.box(
                f"sideburn.{sign}",
                (0.022, 0.050, 0.110),
                (sign * 0.112, -0.045, 1.730),
                m["hair"],
                bevel=0.004,
            ),
            "head",
            parts,
        )

    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.sphere(
                f"shoulder.{side}",
                0.068,
                (sign * 0.245, 0, 1.490),
                m["skin"],
                scale=(1.0, 0.92, 0.92),
            ),
            f"upperarm.{side}",
            parts,
        )
        tag(
            g.tube(
                f"upperarm.{side}",
                [(sign * 0.245, 0, 1.490), (sign * 0.292, 0, 1.360), (sign * 0.315, 0, 1.250)],
                [0.076, 0.064, 0.056],
                m["skin"],
                sides=12,
            ),
            f"upperarm.{side}",
            parts,
        )
        tag(
            g.tube(
                f"forearm.{side}",
                [(sign * 0.315, 0, 1.250), (sign * 0.348, -0.004, 1.120), (sign * 0.375, -0.010, 1.000)],
                [0.058, 0.052, 0.046],
                m["skin"],
                sides=12,
            ),
            f"forearm.{side}",
            parts,
        )
        tag(
            g.box(
                f"hand.{side}",
                (0.058, 0.072, 0.096),
                (sign * 0.386, -0.020, 0.936),
                m["skin"],
                bevel=0.016,
                subsurf=1,
            ),
            f"hand.{side}",
            parts,
        )

    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.tube(
                f"thigh.{side}",
                [(sign * 0.108, 0, 0.960), (sign * 0.114, 0, 0.750), (sign * 0.118, 0, 0.550)],
                [0.102, 0.090, 0.076],
                m["skin"],
                sides=14,
            ),
            f"thigh.{side}",
            parts,
        )
        tag(
            g.tube(
                f"shin.{side}",
                [(sign * 0.118, 0, 0.550), (sign * 0.120, 0, 0.320), (sign * 0.122, 0, 0.105)],
                [0.075, 0.068, 0.052],
                m["skin"],
                sides=14,
            ),
            f"shin.{side}",
            parts,
        )
        tag(
            g.box(
                f"foot.{side}",
                (0.100, 0.240, 0.095),
                (sign * 0.122, -0.060, 0.052),
                m["skin"],
                bevel=0.020,
                subsurf=1,
            ),
            f"foot.{side}",
            parts,
        )

    # Basic underwear: a hip wrap plus a short sleeve around each upper thigh.
    # The trim ring keeps the waistband readable against the skin at 80x96.
    tag(
        g.loft_rings(
            "underwear_hip",
            [
                ((0, 0, 1.015), 0.154, 0.114),
                ((0, 0, 0.945), 0.170, 0.123),
                ((0, 0, 0.880), 0.168, 0.121),
            ],
            m["underwear"],
            sides=20,
        ),
        "hips",
        parts,
    )
    tag(
        g.ring("underwear_waistband", (0, 0, 1.018), 0.156, 0.116, 0.009, m["underwear_trim"], segments=20),
        "hips",
        parts,
    )
    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.tube(
                f"underwear_leg.{side}",
                [(sign * 0.108, 0, 0.945), (sign * 0.114, 0, 0.820), (sign * 0.117, 0, 0.720)],
                [0.112, 0.101, 0.094],
                m["underwear"],
                sides=14,
            ),
            f"thigh.{side}",
            parts,
        )


def build_character():
    m = materials()
    groups: dict[str, list] = {"body": []}
    build_body(m, groups["body"])
    return groups
