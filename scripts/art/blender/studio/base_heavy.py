"""Heavy Mir base body: broad, scarred, dark leather wrap.

Armour, weapons and class identity are separate layers (ADR-072/074). This
master must therefore read as a stocky Legend of Mir body, not a smooth modern
mannequin: broad shoulders, thick limbs, big hands/feet, tan skin, a dark cloth
loincloth and a short topknot. Proportions, bone names and the 36-frame pose
table stay identical to the warrior master so equipment layers still bind.
"""

from __future__ import annotations

import math

from . import geometry as g
from .scene import material


def materials():
    return {
        "skin": material("skin", (0.50, 0.31, 0.20), roughness=0.70),
        "skin_light": material("skin_light", (0.62, 0.40, 0.25), roughness=0.68),
        "skin_dark": material("skin_dark", (0.34, 0.19, 0.12), roughness=0.72),
        "hair": material("hair", (0.045, 0.032, 0.026), roughness=0.92),
        "hair_light": material("hair_light", (0.090, 0.065, 0.045), roughness=0.90),
        "cloth": material("cloth", (0.110, 0.080, 0.055), roughness=0.94, bump=0.18, scale=140),
        "cloth_light": material(
            "cloth_light", (0.170, 0.125, 0.085), roughness=0.92, bump=0.15, scale=120
        ),
        "belt": material("belt", (0.100, 0.070, 0.045), roughness=0.85, bump=0.12, scale=110),
        "belt_light": material(
            "belt_light", (0.220, 0.160, 0.100), roughness=0.82, bump=0.10, scale=100
        ),
        "mouth": material("mouth", (0.240, 0.100, 0.080), roughness=0.80),
        "void": material("void", (0.006, 0.008, 0.012), roughness=0.80),
    }


def tag(obj, bone: str, parts: list):
    obj["bone"] = bone
    parts.append(obj)
    return obj


def build_body(m, parts):
    # Wider pelvis and torso: the Mir silhouette is a heavy V, not a tube.
    tag(
        g.loft_rings(
            "pelvis",
            [
                ((0, 0, 0.84), 0.168, 0.120),
                ((0, 0, 0.93), 0.182, 0.130),
                ((0, 0, 1.03), 0.164, 0.122),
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
                ((0, 0, 1.00), 0.160, 0.120),
                ((0, 0, 1.10), 0.160, 0.118),
                ((0, 0, 1.22), 0.176, 0.126),
                ((0, 0, 1.34), 0.198, 0.138),
                ((0, 0, 1.44), 0.220, 0.150),
                ((0, 0, 1.51), 0.222, 0.150),
                ((0, 0, 1.56), 0.186, 0.132),
            ],
            m["skin"],
            sides=20,
        ),
        "chest",
        parts,
    )
    # Trapezius wedges shorten the neck and connect it to the shoulders.
    for sign in (-1, 1):
        tag(
            g.sphere(
                f"trapezius.{sign}",
                0.090,
                (sign * 0.105, 0.015, 1.535),
                m["skin"],
                scale=(1.15, 0.90, 0.55),
            ),
            "chest",
            parts,
        )
    # A single broad chest shelf plus a sternum line reads as pecs at 80x96;
    # two separate spheres read as breasts, so keep it shallow and wide.
    tag(
        g.sphere(
            "chest_shelf",
            0.120,
            (0, -0.108, 1.415),
            m["skin"],
            scale=(1.35, 0.45, 0.65),
            segments=20,
            rings=12,
        ),
        "chest",
        parts,
    )
    tag(
        g.box("sternum", (0.007, 0.006, 0.150), (0, -0.142, 1.390), m["skin_dark"], bevel=0.002),
        "chest",
        parts,
    )
    tag(
        g.sphere("navel", 0.010, (0, -0.138, 1.230), m["skin_dark"], segments=8, rings=5),
        "chest",
        parts,
    )

    # Short, thick neck and a larger head; the bare base has no helmet to carry
    # the Mir head-to-body ratio, so the skull itself supplies it.
    tag(
        g.tube("neck", [(0, 0, 1.500), (0, -0.004, 1.620)], [0.080, 0.072], m["skin"], sides=12),
        "head",
        parts,
    )
    tag(
        g.loft_rings(
            "head",
            [
                ((0, 0, 1.600), 0.076, 0.082),
                ((0, -0.004, 1.640), 0.102, 0.104),
                ((0, -0.006, 1.700), 0.126, 0.121),
                ((0, -0.002, 1.770), 0.131, 0.127),
                ((0, 0.004, 1.835), 0.117, 0.121),
                ((0, 0.010, 1.895), 0.065, 0.084),
            ],
            m["skin"],
            sides=20,
        ),
        "head",
        parts,
    )
    tag(
        g.sphere("jaw", 0.086, (0, -0.035, 1.650), m["skin"], scale=(0.96, 0.92, 0.72)),
        "head",
        parts,
    )
    for sign in (-1, 1):
        tag(
            g.sphere(
                f"ear.{sign}",
                0.027,
                (sign * 0.136, 0.000, 1.760),
                m["skin"],
                scale=(0.55, 0.90, 1.10),
                segments=12,
                rings=8,
            ),
            "head",
            parts,
        )

    # Heavy brow, deep eyes, a real nose and mouth: the face must survive the
    # 4x downsample without becoming a blank mannequin.
    for sign in (-1, 1):
        tag(
            g.sphere(f"eye.{sign}", 0.014, (sign * 0.050, -0.127, 1.755), m["void"], segments=10, rings=6),
            "head",
            parts,
        )
    tag(
        g.tapered(
            "nose",
            (0.024, 0.018),
            (0.012, 0.012),
            0.080,
            (0, -0.138, 1.735),
            m["skin_dark"],
            bevel=0.004,
        ),
        "head",
        parts,
    )
    tag(g.box("mouth", (0.052, 0.012, 0.010), (0, -0.136, 1.688), m["mouth"], bevel=0.003), "head", parts)

    # Short dark hair plus a topknot: the classic Mir read, not a blue bowl cut.
    tag(
        g.shell(
            "hair_shell",
            0.145,
            (1.00, 1.00, 0.95),
            (0, 0.005, 1.780),
            m["hair"],
            cut_z=0.40,
            thickness=0.012,
        ),
        "head",
        parts,
    )
    for sign in (-1, 1):
        tag(
            g.box(
                f"sideburn.{sign}",
                (0.022, 0.050, 0.110),
                (sign * 0.130, -0.045, 1.730),
                m["hair"],
                bevel=0.004,
            ),
            "head",
            parts,
        )
    for index, (x, z, tilt) in enumerate(((-0.060, 1.925, -18), (0.0, 1.950, 0), (0.060, 1.925, 18))):
        tag(
            g.box(
                f"hair_spike.{index}",
                (0.050, 0.050, 0.080),
                (x, 0.010, z),
                m["hair"],
                bevel=0.006,
                rotation=(0, 0, math.radians(tilt)),
            ),
            "head",
            parts,
        )
    tag(
        g.box("scar", (0.006, 0.010, 0.055), (0.088, -0.126, 1.705), m["skin_dark"], bevel=0.002),
        "head",
        parts,
    )

    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.sphere(
                f"shoulder.{side}",
                0.098,
                (sign * 0.265, 0, 1.490),
                m["skin"],
                scale=(1.10, 1.00, 1.00),
            ),
            f"upperarm.{side}",
            parts,
        )
        tag(
            g.tube(
                f"upperarm.{side}",
                [(sign * 0.265, 0, 1.490), (sign * 0.315, 0, 1.360), (sign * 0.345, 0, 1.250)],
                [0.098, 0.084, 0.072],
                m["skin"],
                sides=12,
            ),
            f"upperarm.{side}",
            parts,
        )
        tag(
            g.tube(
                f"forearm.{side}",
                [(sign * 0.345, 0, 1.250), (sign * 0.380, -0.004, 1.120), (sign * 0.410, -0.010, 1.000)],
                [0.078, 0.068, 0.060],
                m["skin"],
                sides=12,
            ),
            f"forearm.{side}",
            parts,
        )
        tag(
            g.box(
                f"hand.{side}",
                (0.082, 0.095, 0.125),
                (sign * 0.422, -0.020, 0.930),
                m["skin"],
                bevel=0.018,
                subsurf=1,
            ),
            f"hand.{side}",
            parts,
        )
        tag(
            g.sphere(
                f"thumb.{side}",
                0.026,
                (sign * 0.382, -0.062, 0.952),
                m["skin"],
                scale=(0.8, 1.0, 1.2),
                segments=10,
                rings=6,
            ),
            f"hand.{side}",
            parts,
        )

    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.tube(
                f"thigh.{side}",
                [(sign * 0.118, 0, 0.960), (sign * 0.124, 0, 0.750), (sign * 0.128, 0, 0.550)],
                [0.130, 0.112, 0.095],
                m["skin"],
                sides=14,
            ),
            f"thigh.{side}",
            parts,
        )
        tag(
            g.tube(
                f"shin.{side}",
                [(sign * 0.128, 0, 0.550), (sign * 0.130, 0, 0.320), (sign * 0.132, 0, 0.105)],
                [0.098, 0.090, 0.065],
                m["skin"],
                sides=14,
            ),
            f"shin.{side}",
            parts,
        )
        tag(
            g.sphere(f"ankle.{side}", 0.058, (sign * 0.126, 0, 0.105), m["skin"], scale=(1.0, 1.0, 0.9)),
            f"foot.{side}",
            parts,
        )
        tag(
            g.box(
                f"foot.{side}",
                (0.120, 0.275, 0.110),
                (sign * 0.132, -0.065, 0.052),
                m["skin"],
                bevel=0.020,
                subsurf=1,
            ),
            f"foot.{side}",
            parts,
        )
        tag(
            g.box(
                f"toes.{side}",
                (0.120, 0.075, 0.065),
                (sign * 0.132, -0.188, 0.032),
                m["skin"],
                bevel=0.014,
                subsurf=1,
            ),
            f"foot.{side}",
            parts,
        )

    # Basic underwear: a wrapped loincloth with a rope belt and a side knot.
    # This is deliberately cloth, not modern boxer briefs.
    tag(
        g.loft_rings(
            "loincloth_wrap",
            [
                ((0, 0, 1.020), 0.186, 0.136),
                ((0, 0, 0.945), 0.194, 0.142),
                ((0, 0, 0.860), 0.186, 0.136),
            ],
            m["cloth"],
            sides=20,
        ),
        "hips",
        parts,
    )

    def front_flap(u, v):
        x = (u - 0.5) * 0.240
        z = 1.010 - v * (0.120 + 0.040 * math.sin(u * math.pi))
        y = -0.138 - 0.008 * v + 0.010 * math.sin(u * math.pi * 2.0) * v
        return (x, y, z)

    tag(
        g.grid_sheet("loincloth_front", 9, 10, front_flap, m["cloth"], thickness=0.012),
        "hips",
        parts,
    )

    def back_flap(u, v):
        x = (u - 0.5) * 0.220
        z = 1.010 - v * (0.110 + 0.030 * math.sin(u * math.pi))
        y = 0.132 + 0.008 * v - 0.008 * math.sin(u * math.pi * 2.0) * v
        return (x, y, z)

    tag(
        g.grid_sheet("loincloth_back", 9, 8, back_flap, m["cloth_light"], thickness=0.010),
        "hips",
        parts,
    )
    tag(
        g.tube(
            "loincloth_fold",
            [(0.030, -0.148, 0.990), (0.045, -0.152, 0.860), (0.055, -0.150, 0.750)],
            [0.008, 0.007, 0.005],
            m["cloth_light"],
            sides=6,
        ),
        "hips",
        parts,
    )
    tag(
        g.ring("loincloth_belt", (0, 0, 1.024), 0.190, 0.139, 0.011, m["belt"], segments=20),
        "hips",
        parts,
    )
    tag(
        g.sphere("belt_knot", 0.030, (0.160, -0.060, 1.005), m["belt_light"], scale=(1.0, 1.0, 0.9)),
        "hips",
        parts,
    )
    tag(
        g.tube(
            "belt_cord.L",
            [(0.164, -0.060, 0.995), (0.185, -0.040, 0.915), (0.180, -0.025, 0.840)],
            [0.009, 0.008, 0.005],
            m["belt_light"],
            sides=6,
        ),
        "hips",
        parts,
    )
    tag(
        g.tube(
            "belt_cord.R",
            [(0.156, -0.072, 0.995), (0.140, -0.085, 0.920), (0.152, -0.090, 0.850)],
            [0.009, 0.008, 0.005],
            m["belt_light"],
            sides=6,
        ),
        "hips",
        parts,
    )


def build_character():
    m = materials()
    groups: dict[str, list] = {"body": []}
    build_body(m, groups["body"])
    return groups
