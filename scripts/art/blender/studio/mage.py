"""Mage equipment layers on the shared base body (ADR-074/075).

The robe, hat and staff are separate render passes over `hero_base_v1_body`.
Nothing about the class is baked into the body: the base body stays the only
no-equipment sheet, and the mage reads as a mage because of cloth, hat and
focus. Proportions, bone names and the 36-frame pose table match the base
master exactly, so the layers composite without a second rig.

Silhouette rules from ART_DIRECTION §3: deep blue robe with wide bell sleeves,
a pointed hat and a wooden staff with a cold blue orb. The robe hides the legs;
the feet stay visible below the hem so the walk cycle still reads.
"""

from __future__ import annotations

import math

from . import geometry as g
from .scene import glow, material


def materials():
    return {
        # Deep indigo cloth, three values: the robe must separate from the
        # grass and from the tan skin without turning into a black silhouette.
        "robe": material("robe", (0.052, 0.085, 0.205), roughness=0.93, bump=0.16, scale=150),
        "robe_light": material(
            "robe_light", (0.095, 0.150, 0.335), roughness=0.90, bump=0.14, scale=130
        ),
        "robe_dark": material("robe_dark", (0.022, 0.036, 0.095), roughness=0.95, bump=0.16, scale=160),
        "trim": material("trim", (0.60, 0.66, 0.78), metallic=0.35, roughness=0.38),
        "trim_light": material("trim_light", (0.78, 0.83, 0.90), metallic=0.30, roughness=0.34),
        "gold": material("gold", (0.80, 0.57, 0.16), metallic=0.90, roughness=0.26),
        "jade": material("jade", (0.075, 0.360, 0.255), roughness=0.32),
        "leather": material("leather", (0.150, 0.095, 0.055), roughness=0.86, bump=0.10, scale=110),
        "wood": material("wood", (0.185, 0.100, 0.050), roughness=0.90, bump=0.22, scale=80),
        "charm": material("charm", (0.44, 0.075, 0.060), roughness=0.84),
        "orb": glow("orb_glow", (0.16, 0.46, 1.0), 2.2),
    }


def tag(obj, bone: str, parts: list):
    obj["bone"] = bone
    parts.append(obj)
    return obj


# ------------------------------------------------------------------- robe


def build_robe(m, parts):
    # Torso shell: narrow collar, heavy shoulders, closing at the waist. The
    # top cap is a small disc at the neck, so the camera never sees into it.
    tag(
        g.loft_rings(
            "robe_torso",
            [
                ((0, 0.004, 1.578), 0.112, 0.100),
                ((0, 0.004, 1.538), 0.196, 0.140),
                ((0, 0.004, 1.480), 0.214, 0.152),
                ((0, 0.002, 1.360), 0.218, 0.154),
                ((0, 0.000, 1.200), 0.206, 0.146),
                ((0, 0.000, 1.055), 0.196, 0.142),
            ],
            m["robe"],
            sides=20,
        ),
        "chest",
        parts,
    )
    # A standing collar covers the trapezius wedges the bare body shows at
    # shoulder height; a thin light band marks the edge without reading as a
    # life preserver at 80x96.
    tag(
        g.ring("robe_collar", (0, 0.004, 1.556), 0.132, 0.112, 0.008, m["robe_light"], segments=20),
        "chest",
        parts,
    )
    tag(
        g.box("robe_placket", (0.026, 0.010, 0.400), (0.012, -0.150, 1.300), m["robe_light"], bevel=0.003),
        "chest",
        parts,
    )
    for z in (1.430, 1.330, 1.230):
        tag(g.sphere("robe_button", 0.013, (0.012, -0.158, z), m["gold"], segments=8, rings=5), "chest", parts)
    # Shoulder seams read as stitched panels rather than a plain tube.
    for sign in (-1, 1):
        tag(
            g.tube(
                f"robe_shoulder_seam.{sign}",
                [
                    (sign * 0.070, -0.075, 1.500),
                    (sign * 0.150, -0.050, 1.475),
                    (sign * 0.205, 0.000, 1.430),
                ],
                [0.009, 0.009, 0.007],
                m["trim"],
                sides=6,
            ),
            "chest",
            parts,
        )

    # Waist sash: a leather band over the cloth, plus a jade pendant.
    tag(
        g.ring("robe_sash", (0, 0, 1.048), 0.204, 0.148, 0.016, m["leather"], segments=20),
        "hips",
        parts,
    )
    tag(
        g.ring("robe_sash_edge", (0, 0, 1.070), 0.201, 0.146, 0.006, m["gold"], segments=20),
        "hips",
        parts,
    )
    tag(
        g.tube(
            "robe_pendant_cord",
            [(0.055, -0.150, 1.040), (0.060, -0.162, 0.990)],
            [0.006, 0.005],
            m["gold"],
            sides=6,
        ),
        "hips",
        parts,
    )
    tag(
        g.box("robe_pendant", (0.034, 0.012, 0.044), (0.060, -0.162, 0.955), m["jade"], bevel=0.006),
        "hips",
        parts,
    )
    tag(
        g.tube(
            "robe_pendant_tassel",
            [(0.060, -0.162, 0.933), (0.064, -0.160, 0.880)],
            [0.005, 0.003],
            m["charm"],
            sides=6,
        ),
        "hips",
        parts,
    )


def build_skirt(m, parts):
    # Long A-line robe: the legs disappear and the hem ends above the boots so
    # walk frames still show foot contact.
    tag(
        g.loft_rings(
            "robe_skirt",
            [
                ((0, 0, 1.080), 0.196, 0.142),
                ((0, 0, 0.950), 0.208, 0.152),
                ((0, 0, 0.780), 0.238, 0.176),
                ((0, 0, 0.550), 0.268, 0.198),
                ((0, 0, 0.320), 0.298, 0.220),
                ((0, 0, 0.165), 0.316, 0.236),
            ],
            m["robe"],
            sides=20,
        ),
        "hips",
        parts,
    )
    tag(
        g.ring("robe_hem_trim", (0, 0, 0.178), 0.313, 0.233, 0.010, m["robe_light"], segments=20),
        "hips",
        parts,
    )
    # Two front folds and one back fold: vertical value breaks that survive the
    # 4x downsample, where a flat cloth cone reads as one dark mass.
    for index, (x, side) in enumerate(((-0.105, "L"), (0.115, "R"))):
        tag(
            g.tube(
                f"robe_fold.{side}",
                [
                    (x, -0.150, 1.030),
                    (x * 1.08, -0.170, 0.760),
                    (x * 1.20, -0.182, 0.470),
                    (x * 1.32, -0.188, 0.210),
                ],
                [0.008, 0.008, 0.007, 0.005],
                m["robe_dark"],
                sides=6,
            ),
            "hips",
            parts,
        )
    tag(
        g.tube(
            "robe_fold.back",
            [
                (0.020, 0.148, 1.030),
                (0.024, 0.166, 0.780),
                (0.028, 0.182, 0.500),
                (0.032, 0.190, 0.230),
            ],
            [0.007, 0.007, 0.006, 0.004],
            m["robe_dark"],
            sides=6,
        ),
        "hips",
        parts,
    )
    # Front hem stitching, a light band that keeps the silhouette grounded.
    tag(
        g.box("robe_hem_strip", (0.150, 0.012, 0.020), (0, -0.226, 0.205), m["robe_light"], bevel=0.003),
        "hips",
        parts,
    )
    # Cloth leggings bound to the leg bones. The skirt is rigid on the hips, so
    # a 28-degree stride swings a bare shin out from behind it; cloth legs make
    # that escape read as robe and boots instead of skin.
    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.tube(
                f"robe_legging_thigh.{side}",
                [(sign * 0.112, 0, 0.960), (sign * 0.118, 0, 0.750), (sign * 0.122, 0, 0.550)],
                [0.119, 0.104, 0.089],
                m["robe_dark"],
                sides=12,
            ),
            f"thigh.{side}",
            parts,
        )
        tag(
            g.tube(
                f"robe_legging_shin.{side}",
                [(sign * 0.122, 0, 0.550), (sign * 0.124, 0, 0.320), (sign * 0.126, 0, 0.110)],
                [0.089, 0.081, 0.062],
                m["robe_dark"],
                sides=12,
            ),
            f"shin.{side}",
            parts,
        )
    # Cloth shoes: bare toes under a robe read as a mannequin, and a dark sole
    # gives the walk frames a planted contact point below the hem.
    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.box(
                f"robe_shoe.{side}",
                (0.118, 0.272, 0.082),
                (sign * 0.126, -0.070, 0.050),
                m["leather"],
                bevel=0.016,
                subsurf=1,
            ),
            f"foot.{side}",
            parts,
        )
        tag(
            g.box(
                f"robe_shoe_sole.{side}",
                (0.124, 0.282, 0.022),
                (sign * 0.126, -0.070, 0.018),
                m["robe_dark"],
                bevel=0.008,
            ),
            f"foot.{side}",
            parts,
        )


def build_sleeves(m, parts):
    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.tube(
                f"robe_sleeve_upper.{side}",
                [(sign * 0.238, 0, 1.505), (sign * 0.282, 0, 1.395), (sign * 0.318, 0, 1.268)],
                [0.098, 0.092, 0.086],
                m["robe"],
                sides=12,
            ),
            f"upperarm.{side}",
            parts,
        )
        # Cloth shoulder cap: the deltoid sphere reaches z=1.587 and would show
        # as a tan wedge above the sleeve mouth in every front frame.
        tag(
            g.sphere(
                f"robe_shoulder.{side}",
                0.108,
                (sign * 0.243, 0, 1.500),
                m["robe"],
                scale=(1.12, 1.02, 0.80),
                segments=16,
                rings=10,
            ),
            f"upperarm.{side}",
            parts,
        )
        tag(
            g.tube(
                f"robe_sleeve_lower.{side}",
                [(sign * 0.318, 0, 1.268), (sign * 0.354, -0.004, 1.130), (sign * 0.392, -0.010, 0.998)],
                [0.090, 0.118, 0.150],
                m["robe"],
                sides=12,
            ),
            f"forearm.{side}",
            parts,
        )
        tag(
            g.tube(
                f"robe_cuff.{side}",
                [(sign * 0.390, -0.009, 1.016), (sign * 0.395, -0.011, 0.964)],
                [0.148, 0.152],
                m["robe_light"],
                sides=12,
            ),
            f"forearm.{side}",
            parts,
        )
        tag(
            g.tube(
                f"robe_sleeve_fold.{side}",
                [
                    (sign * 0.300, -0.108, 1.410),
                    (sign * 0.336, -0.130, 1.190),
                    (sign * 0.368, -0.150, 1.020),
                ],
                [0.006, 0.006, 0.005],
                m["robe_dark"],
                sides=6,
            ),
            f"forearm.{side}",
            parts,
        )


# -------------------------------------------------------------------- hat


def build_hat(m, parts):
    # Narrow brim sits above the brow line (eyes at z=1.755) and a tall cone
    # supplies the mage read. The camera looks down ~30 degrees, so a wide brim
    # at skull height would hide the whole face; keep it at 0.22 and above
    # 1.93. The source frame has ~0.18 world units of headroom, enough for a
    # point at z=2.12 without clipping the 320x384 render.
    tag(g.cone("hat_brim", 0.225, 0.205, 0.022, (0, 0.010, 1.932), m["robe"], vertices=24), "head", parts)
    tag(
        g.cone("hat_crown", 0.175, 0.060, 0.170, (0, 0.012, 2.020), m["robe_light"], vertices=20),
        "head",
        parts,
    )
    tag(
        g.cone("hat_point", 0.060, 0.0, 0.090, (0.004, 0.014, 2.150), m["robe"], vertices=12),
        "head",
        parts,
    )
    tag(
        g.ring("hat_band", (0, 0.011, 1.958), 0.180, 0.180, 0.013, m["gold"], segments=20),
        "head",
        parts,
    )
    tag(g.sphere("hat_stud", 0.018, (0, -0.172, 1.958), m["jade"], segments=10, rings=6), "head", parts)


# ------------------------------------------------------------------ staff


def build_staff(m, parts):
    # Vertical staff in the right hand, outside the bell sleeve so the orb
    # clears the cuff. Attached to hand.R, so it swings with the attack pose.
    def place(obj):
        tag(obj, "hand.R", parts)

    x, y = -0.500, -0.075
    place(g.tube("staff_shaft", [(x, y, 0.560), (x + 0.004, y + 0.006, 1.200), (x + 0.008, y + 0.012, 1.760)], [0.019, 0.017, 0.015], m["wood"], sides=10))
    place(g.ring("staff_ferrule", (x, y, 0.572), 0.024, 0.024, 0.008, m["gold"], segments=12))
    place(g.ring("staff_grip", (x + 0.002, y + 0.002, 0.930), 0.022, 0.022, 0.010, m["leather"], segments=12))
    # Three-claw holder, then the orb; the glow is the class read at 80x96.
    for angle in (math.radians(-40), math.radians(0), math.radians(40)):
        place(
            g.tube(
                "staff_claw",
                [
                    (x + 0.010, y + 0.012, 1.770),
                    (x + 0.010 + math.cos(angle) * 0.040, y + 0.012 + math.sin(angle) * 0.010, 1.812),
                ],
                [0.010, 0.005],
                m["gold"],
                sides=6,
            )
        )
    place(g.sphere("staff_collar", 0.040, (x + 0.009, y + 0.012, 1.788), m["gold"], scale=(1.0, 1.0, 0.50), segments=12, rings=8))
    place(g.sphere("staff_orb", 0.058, (x + 0.009, y + 0.012, 1.858), m["orb"], segments=16, rings=12))
    place(
        g.tube(
            "staff_charm_cord",
            [(x + 0.030, y + 0.010, 1.762), (x + 0.052, y + 0.006, 1.712)],
            [0.004, 0.003],
            m["charm"],
            sides=5,
        )
    )
    place(g.box("staff_charm", (0.026, 0.009, 0.042), (x + 0.054, y + 0.004, 1.686), m["charm"], bevel=0.005))


def build_character():
    m = materials()
    groups: dict[str, list] = {
        "armor_robe": [],
        "helm_hat": [],
        "weapon_staff": [],
    }
    build_robe(m, groups["armor_robe"])
    build_skirt(m, groups["armor_robe"])
    build_sleeves(m, groups["armor_robe"])
    build_hat(m, groups["helm_hat"])
    build_staff(m, groups["weapon_staff"])
    return groups
