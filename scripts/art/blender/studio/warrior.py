"""Warrior v4 master: body, two armour sets, two helms, two weapons, shield."""

from __future__ import annotations

import math

import bpy
from mathutils import Euler, Vector

from . import geometry as g
from .scene import glow, material

# ------------------------------------------------------------------ materials


def materials():
    return {
        "skin": material("skin", (0.78, 0.58, 0.44), roughness=0.62),
        "skin_dark": material("skin_dark", (0.54, 0.36, 0.27), roughness=0.66),
        "hair": material("hair", (0.07, 0.045, 0.03), roughness=0.9),
        # The value floor matters more than hue: v4's near-black underlayer is
        # what turned the 80x96 sprite into a silhouette with no read.
        "cloth": material("cloth", (0.115, 0.095, 0.082), roughness=0.94, bump=0.16, scale=150),
        "leather": material("leather", (0.17, 0.105, 0.062), roughness=0.82, bump=0.12, scale=120),
        "steel": material("steel", (0.58, 0.60, 0.65), metallic=0.95, roughness=0.2),
        "steel_dark": material("steel_dark", (0.31, 0.33, 0.37), metallic=0.88, roughness=0.32),
        "gold": material("gold", (0.82, 0.58, 0.14), metallic=0.92, roughness=0.22),
        "silver": material("silver", (0.74, 0.76, 0.82), metallic=0.92, roughness=0.24),
        "crimson": material("crimson", (0.47, 0.055, 0.045), metallic=0.24, roughness=0.4, bump=0.03, scale=90),
        "crimson_dark": material("crimson_dark", (0.15, 0.022, 0.02), metallic=0.3, roughness=0.46),
        "crimson_cloth": material("crimson_cloth", (0.37, 0.035, 0.04), roughness=0.94, bump=0.18, scale=120),
        "azure": material("azure", (0.055, 0.13, 0.32), metallic=0.3, roughness=0.38, bump=0.03, scale=90),
        "azure_dark": material("azure_dark", (0.015, 0.03, 0.08), metallic=0.34, roughness=0.44),
        "azure_cloth": material("azure_cloth", (0.03, 0.06, 0.16), roughness=0.94, bump=0.18, scale=120),
        "wood": material("wood", (0.16, 0.09, 0.045), roughness=0.9, bump=0.2, scale=80),
        "eye": glow("eye_glow", (1.0, 0.62, 0.16), 3.0),
        "void": material("void", (0.006, 0.008, 0.012), roughness=0.8),
    }


# --------------------------------------------------------------------- helpers


def tag(obj, bone: str, parts: list):
    obj["bone"] = bone
    parts.append(obj)
    return obj


def arc_plate(
    name,
    z0,
    z1,
    rx,
    ry,
    a0,
    a1,
    mat,
    thickness=0.012,
    nu=10,
    nv=3,
    center_y=0.0,
):
    def surface(u, v):
        a = a0 + (a1 - a0) * u
        z = z0 + (z1 - z0) * v
        return (math.sin(a) * rx, center_y - math.cos(a) * ry, z)

    return g.grid_sheet(name, nu, nv, surface, mat, thickness=thickness)


# ---------------------------------------------------------------------- body


def build_body(m, parts):
    # Pelvis and torso are separate so the waist can bend under the cuirass.
    tag(
        g.loft_rings(
            "pelvis",
            [
                ((0, 0, 0.84), 0.150, 0.108),
                ((0, 0, 0.93), 0.162, 0.116),
                ((0, 0, 1.03), 0.145, 0.108),
            ],
            m["cloth"],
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
            m["cloth"],
            sides=20,
        ),
        "chest",
        parts,
    )
    # Neck and head: a bigger, squarer skull keeps the 6.2-head heroic ratio.
    tag(g.tube("neck", [(0, 0, 1.52), (0, -0.004, 1.64)], [0.070, 0.062], m["skin"], sides=12), "head", parts)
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
    # Face: brow, nose, eyes, beard and hair under the helm.
    tag(g.box("brow", (0.112, 0.022, 0.020), (0, -0.106, 1.792), m["hair"], bevel=0.006), "head", parts)
    tag(g.tapered("nose", (0.021, 0.016), (0.011, 0.011), 0.070, (0, -0.122, 1.746), m["skin_dark"], bevel=0.004), "head", parts)
    for sign in (-1, 1):
        tag(g.sphere(f"eye.{sign}", 0.014, (sign * 0.043, -0.112, 1.760), m["void"], segments=10, rings=6), "head", parts)
    tag(g.sphere("beard", 0.074, (0, -0.066, 1.628), m["hair"], scale=(1.02, 0.86, 0.96)), "head", parts)
    tag(g.sphere("moustache", 0.038, (0, -0.116, 1.690), m["hair"], scale=(1.25, 0.50, 0.38)), "head", parts)
    tag(g.sphere("hair_back", 0.106, (0, 0.040, 1.790), m["hair"], scale=(0.96, 0.92, 1.0)), "head", parts)

    # Shoulders, arms and hands.
    for sign, side in ((1, "L"), (-1, "R")):
        tag(g.sphere(f"shoulder.{side}", 0.074, (sign * 0.245, 0, 1.490), m["cloth"], scale=(1.05, 0.95, 0.95)), f"upperarm.{side}", parts)
        tag(
            g.tube(
                f"upperarm.{side}",
                [(sign * 0.245, 0, 1.490), (sign * 0.292, 0, 1.360), (sign * 0.315, 0, 1.250)],
                [0.076, 0.064, 0.056],
                m["cloth"],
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
                m["cloth"],
                sides=12,
            ),
            f"forearm.{side}",
            parts,
        )
        tag(g.box(f"hand.{side}", (0.058, 0.072, 0.096), (sign * 0.386, -0.020, 0.936), m["leather"], bevel=0.016, subsurf=1), f"hand.{side}", parts)

    # Legs and boots: longer than the v3 master so the body reads 6.2 heads.
    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.tube(
                f"thigh.{side}",
                [(sign * 0.108, 0, 0.960), (sign * 0.114, 0, 0.750), (sign * 0.118, 0, 0.550)],
                [0.102, 0.090, 0.076],
                m["cloth"],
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
                m["cloth"],
                sides=14,
            ),
            f"shin.{side}",
            parts,
        )
        tag(g.box(f"foot.{side}", (0.100, 0.240, 0.095), (sign * 0.122, -0.060, 0.052), m["leather"], bevel=0.020, subsurf=1), f"foot.{side}", parts)


# ---------------------------------------------------------------------- cape


def build_cape_crimson(m, parts):
    def surface(u, v):
        half = 0.155 + 0.155 * v
        x = (u - 0.5) * 2 * half
        z = 1.545 - v * 0.92
        y = 0.115 + 0.030 * v + 0.022 * math.sin(u * math.pi * 3.0) * v
        return (x, y, z)

    tag(g.grid_sheet("cape_crimson", 13, 15, surface, m["crimson_cloth"], thickness=0.012), "cape", parts)
    tag(g.shell("mantle_crimson", 0.300, (1.0, 0.92, 0.42), (0, 0.015, 1.545), m["crimson_cloth"], cut_z=-0.28, thickness=0.016), "chest", parts)
    tag(g.ring("cape_clasp", (0, -0.155, 1.525), 0.030, 0.012, 0.008, m["gold"]), "chest", parts)


def build_cape_azure(m, parts):
    def surface(u, v):
        # Asymmetric half-cape over the left shoulder, shorter than crimson.
        half = 0.075 + 0.145 * v
        x = -0.02 + (u - 0.5) * 2 * half + 0.06 * v
        z = 1.550 - v * 0.62
        y = 0.105 + 0.030 * v + 0.018 * math.sin(u * math.pi * 2.0) * v
        return (x, y, z)

    tag(g.grid_sheet("cape_azure", 11, 12, surface, m["azure_cloth"], thickness=0.012), "cape", parts)
    tag(g.shell("collar_azure_cape", 0.250, (1.0, 0.88, 0.36), (0, 0.02, 1.54), m["azure_dark"], cut_z=-0.22, thickness=0.014), "chest", parts)


# ------------------------------------------------------------------- crimson


def build_armor_crimson(m, parts):
    def front(u, v):
        a = (u - 0.5) * math.pi * 1.12
        z = 1.525 - v * 0.475
        rx = 0.198 + 0.014 * math.sin(v * math.pi)
        ry = 0.146
        x = math.sin(a) * rx
        y = -math.cos(a) * ry - 0.018 * (1.0 - abs(u - 0.5) * 2.0)
        if z < 1.11:
            x *= 0.92
            y *= 0.94
        return (x, y, z)

    def back(u, v):
        a = (u - 0.5) * math.pi * 1.12
        z = 1.525 - v * 0.455
        rx = 0.196
        ry = 0.144
        return (math.sin(a) * rx, math.cos(a) * ry + 0.010, z)

    tag(g.grid_sheet("cuirass_front", 17, 10, front, m["crimson"], thickness=0.020), "chest", parts)
    tag(g.grid_sheet("cuirass_back", 15, 9, back, m["crimson_dark"], thickness=0.018), "chest", parts)
    # Gold collar and waist bands; the sternum ridge catches the key light.
    tag(g.ring("cuirass_collar", (0, -0.005, 1.522), 0.192, 0.145, 0.012, m["gold"]), "chest", parts)
    tag(g.ring("cuirass_waist", (0, -0.005, 1.045), 0.188, 0.142, 0.012, m["gold"]), "chest", parts)
    tag(g.tube("sternum", [(0, -0.162, 1.090), (0, -0.170, 1.320), (0, -0.150, 1.505)], [0.011, 0.014, 0.010], m["gold"], sides=8), "chest", parts)
    # One gold emblem is the chest focal point at 80x96; filigree alone is noise.
    tag(g.box("emblem_v", (0.013, 0.012, 0.100), (0, -0.176, 1.300), m["gold"], bevel=0.004), "chest", parts)
    tag(g.box("emblem_h", (0.072, 0.012, 0.017), (0, -0.176, 1.334), m["gold"], bevel=0.004), "chest", parts)
    tag(g.shell("gorget", 0.120, (1.0, 0.85, 0.60), (0, 0, 1.555), m["steel_dark"], cut_z=-0.15, thickness=0.012), "chest", parts)
    # Two abdominal lames break the smooth cuirass into readable armour bands.
    for index, (z0, z1) in enumerate(((1.115, 1.075), (1.070, 1.035))):
        tag(arc_plate(f"ab_lame.{index}", z0, z1, 0.190, 0.144, -1.05, 1.05, m["crimson_dark"], thickness=0.010, nu=10, nv=2), "chest", parts)
        tag(g.ring(f"ab_lame_hem.{index}", (0, 0, z1 + 0.002), 0.192, 0.146, 0.009, m["gold"], segments=28), "chest", parts)

    # Faulds: three flared lames, front / back / sides, each with a gold hem.
    for band, (z0, z1, rx, ry) in enumerate(((1.020, 0.965, 0.145, 0.118), (0.960, 0.910, 0.152, 0.123), (0.905, 0.860, 0.159, 0.128))):
        for name, a0, a1 in (("front", -1.15, 1.15), ("left", 1.15, 2.0), ("right", -2.0, -1.15), ("back", 2.0, 4.28)):
            # Steel faulds under a crimson cuirass give the skirt a value break.
            mat = m["steel_dark"] if (band + len(name)) % 2 == 0 else m["crimson_dark"]
            tag(arc_plate(f"fauld.{band}.{name}", z0, z1, rx, ry, a0, a1, mat, thickness=0.014, nu=10, nv=2), "hips", parts)
        tag(g.ring(f"fauld_hem.{band}", (0, 0, z1 + 0.004), rx + 0.004, ry + 0.004, 0.010, m["gold"], segments=32), "hips", parts)

    # Pauldrons: three stacked lames and a gold rim / spike.
    for sign, side in ((1, "L"), (-1, "R")):
        # Steel pauldrons over a crimson coat: at 80x96 the shoulders are the
        # first thing the eye reads, so they carry the cool value break.
        for index, (dz, radius, mat) in enumerate(((0.045, 0.118, m["steel"]), (0.005, 0.108, m["steel_dark"]), (-0.030, 0.098, m["steel"]))):
            tag(
                g.shell(
                    f"pauldron.{side}.{index}",
                    radius,
                    (1.18, 1.0, 0.40),
                    (sign * 0.258, 0, 1.505 + dz),
                    mat,
                    cut_z=-0.12,
                    thickness=0.020,
                    rotation=(0, math.radians(-14 * sign), 0),
                ),
                "chest",
                parts,
            )
        tag(g.ring(f"pauldron_rim.{side}", (sign * 0.258, 0, 1.552), 0.121, 0.108, 0.011, m["gold"], segments=24), "chest", parts)
        tag(g.cone(f"pauldron_spike.{side}", 0.031, 0.0, 0.120, (sign * 0.292, 0, 1.578), m["gold"], rotation=(0, math.radians(32 * sign), 0), vertices=10), "chest", parts)

    # Arms.
    for sign, side in ((1, "L"), (-1, "R")):
        tag(g.shell(f"rerebrace.{side}", 0.082, (1.0, 1.0, 1.95), (sign * 0.283, 0, 1.370), m["steel_dark"], cut_z=-0.45, thickness=0.016), f"upperarm.{side}", parts)
        tag(g.shell(f"vambrace.{side}", 0.070, (1.0, 1.0, 2.10), (sign * 0.352, -0.004, 1.120), m["steel"], cut_z=-0.48, thickness=0.016), f"forearm.{side}", parts)
        tag(g.sphere(f"elbow.{side}", 0.056, (sign * 0.322, -0.004, 1.250), m["gold"], scale=(1.0, 1.0, 0.9)), f"forearm.{side}", parts)
        tag(g.box(f"gauntlet.{side}", (0.062, 0.074, 0.082), (sign * 0.386, -0.020, 0.936), m["steel_dark"], bevel=0.018, subsurf=1), f"hand.{side}", parts)

    # Legs.
    for sign, side in ((1, "L"), (-1, "R")):
        tag(g.shell(f"thigh_plate.{side}", 0.094, (1.0, 1.0, 1.75), (sign * 0.114, -0.004, 0.750), m["steel_dark"], cut_z=-0.42, thickness=0.016), f"thigh.{side}", parts)
        tag(g.shell(f"greave.{side}", 0.078, (1.0, 1.0, 2.55), (sign * 0.121, -0.002, 0.350), m["steel"], cut_z=-0.45, thickness=0.016), f"shin.{side}", parts)
        tag(g.sphere(f"knee.{side}", 0.064, (sign * 0.121, -0.034, 0.580), m["gold"], scale=(1.0, 1.05, 0.86)), f"shin.{side}", parts)
        tag(g.box(f"sabaton.{side}", (0.108, 0.245, 0.112), (sign * 0.122, -0.062, 0.066), m["steel"], bevel=0.022, subsurf=1), f"foot.{side}", parts)
        tag(g.box(f"sabaton_toe.{side}", (0.096, 0.072, 0.064), (sign * 0.122, -0.178, 0.046), m["steel_dark"], bevel=0.014, subsurf=1), f"foot.{side}", parts)

    # Belt, tabard and gold buckle.
    tag(g.box("belt", (0.180, 0.138, 0.042), (0, 0, 1.045), m["leather"], bevel=0.012, subsurf=1), "hips", parts)
    tag(g.box("buckle", (0.048, 0.026, 0.050), (0, -0.148, 1.045), m["gold"], bevel=0.010, subsurf=1), "hips", parts)

    def tabard(u, v):
        x = (u - 0.5) * 0.240 * (1.0 - 0.14 * v)
        z = 1.035 - v * 0.455
        y = -0.145 - 0.014 * math.sin(u * math.pi)
        return (x, y, z)

    tag(g.grid_sheet("tabard_front", 9, 11, tabard, m["crimson_cloth"], thickness=0.010), "hips", parts)
    tag(g.box("tabard_hem", (0.116, 0.010, 0.016), (0, -0.155, 0.582), m["gold"], bevel=0.004), "hips", parts)
    # Side tassets extend the skirt silhouette over the thighs.
    for sign in (-1, 1):
        tag(
            g.box(f"tasset.{sign}", (0.040, 0.014, 0.200), (sign * 0.155, -0.075, 0.900), m["crimson_dark"], bevel=0.008, rotation=(0, math.radians(10 * sign), 0)),
            "hips",
            parts,
        )

    for index, point in enumerate(((-0.12, 1.49), (0.12, 1.49), (-0.13, 1.14), (0.13, 1.14))):
        tag(g.sphere(f"rivet.{index}", 0.014, (point[0], -0.160, point[1]), m["gold"], segments=8, rings=5), "chest", parts)


# --------------------------------------------------------------------- azure


def build_armor_azure(m, parts):
    # Coat body and flared skirt; the lamellar rows sit on top.
    tag(
        g.loft_rings(
            "coat_body",
            [
                ((0, 0, 1.00), 0.148, 0.112),
                ((0, 0, 1.14), 0.156, 0.116),
                ((0, 0, 1.30), 0.176, 0.126),
                ((0, 0, 1.44), 0.190, 0.132),
                ((0, 0, 1.53), 0.168, 0.122),
            ],
            m["azure_cloth"],
            sides=20,
        ),
        "chest",
        parts,
    )
    tag(
        g.loft_rings(
            "coat_skirt",
            [
                ((0, 0, 1.00), 0.152, 0.114),
                ((0, 0, 0.86), 0.170, 0.126),
                ((0, 0, 0.72), 0.182, 0.136),
                ((0, 0, 0.62), 0.188, 0.140),
            ],
            m["azure_cloth"],
            sides=20,
        ),
        "hips",
        parts,
    )
    # Lamellar bands: continuous plates with silver hems, not a field of dots.
    for row, (z0, z1) in enumerate(((1.470, 1.405), (1.405, 1.340), (1.340, 1.275), (1.275, 1.210))):
        tag(
            arc_plate(
                f"azure_band.{row}",
                z0,
                z1,
                0.194,
                0.140,
                -math.pi,
                math.pi,
                m["azure"] if row % 2 == 0 else m["azure_dark"],
                thickness=0.012,
                nu=18,
                nv=2,
            ),
            "chest",
            parts,
        )
        tag(g.ring(f"azure_band_hem.{row}", (0, 0, z1 + 0.002), 0.196, 0.142, 0.006, m["silver"], segments=32), "chest", parts)
    # High collar and silver trim.
    tag(g.ring("azure_collar", (0, 0, 1.545), 0.142, 0.112, 0.010, m["silver"]), "chest", parts)
    tag(g.ring("azure_waist", (0, 0, 1.025), 0.164, 0.124, 0.009, m["silver"]), "hips", parts)
    for sign, side in ((1, "L"), (-1, "R")):
        for index, (dz, radius) in enumerate(((0.055, 0.115), (0.005, 0.102))):
            tag(
                g.shell(
                    f"azure_pauldron.{side}.{index}",
                    radius,
                    (1.08, 1.0, 0.58),
                    (sign * 0.250, 0, 1.520 + dz),
                    m["azure"] if index == 0 else m["azure_dark"],
                    cut_z=-0.10,
                    thickness=0.016,
                    rotation=(0, math.radians(-16 * sign), 0),
                ),
                "chest",
                parts,
            )
        # Wing fin gives the azure set a distinct silhouette.
        def wing(u, v, sign=sign):
            x = sign * (0.280 + 0.090 * v)
            z = 1.605 + 0.140 * v - 0.030 * u
            y = 0.020 + 0.035 * (u - 0.5)
            return (x, y, z)

        tag(g.grid_sheet(f"azure_wing.{side}", 4, 5, wing, m["silver"], thickness=0.010), "chest", parts)
        tag(g.shell(f"azure_rerebrace.{side}", 0.074, (1.0, 1.0, 1.9), (sign * 0.283, 0, 1.370), m["azure_dark"], cut_z=-0.45, thickness=0.012), f"upperarm.{side}", parts)
        tag(g.shell(f"azure_vambrace.{side}", 0.062, (1.0, 1.0, 2.0), (sign * 0.352, -0.004, 1.120), m["azure"], cut_z=-0.48, thickness=0.012), f"forearm.{side}", parts)
        tag(g.sphere(f"azure_elbow.{side}", 0.053, (sign * 0.322, -0.004, 1.250), m["silver"], scale=(1.0, 1.0, 0.9)), f"forearm.{side}", parts)
        tag(g.shell(f"azure_thigh.{side}", 0.088, (1.0, 1.0, 1.7), (sign * 0.114, -0.004, 0.750), m["azure_dark"], cut_z=-0.42, thickness=0.012), f"thigh.{side}", parts)
        tag(g.shell(f"azure_greave.{side}", 0.072, (1.0, 1.0, 2.3), (sign * 0.121, -0.002, 0.330), m["azure"], cut_z=-0.45, thickness=0.012), f"shin.{side}", parts)
        tag(g.sphere(f"azure_knee.{side}", 0.060, (sign * 0.121, -0.034, 0.550), m["silver"], scale=(1.0, 1.05, 0.86)), f"shin.{side}", parts)
        tag(g.box(f"azure_sabaton.{side}", (0.106, 0.240, 0.110), (sign * 0.122, -0.062, 0.065), m["steel_dark"], bevel=0.022, subsurf=1), f"foot.{side}", parts)
    tag(g.box("azure_belt", (0.170, 0.132, 0.038), (0, 0, 1.040), m["azure_dark"], bevel=0.010, subsurf=1), "hips", parts)
    tag(g.box("azure_buckle", (0.042, 0.022, 0.044), (0, -0.142, 1.040), m["silver"], bevel=0.008, subsurf=1), "hips", parts)
    # Coat tails split at the front for leg readability.
    for sign in (-1, 1):
        tag(
            g.box(f"coat_tail.{sign}", (0.068, 0.012, 0.200), (sign * 0.088, -0.148, 0.720), m["azure_cloth"], bevel=0.006),
            "hips",
            parts,
        )


# ---------------------------------------------------------------------- helms


def build_helm_crimson(m, parts):
    # Open-faced barbute: the front 96 degrees stay open so the face reads.
    def dome(u, v):
        phi = math.radians(48.0 + u * 264.0)
        theta = 0.08 + v * math.radians(78.0)
        radius = 0.152
        x = radius * math.sin(theta) * math.sin(phi)
        y = -radius * math.sin(theta) * math.cos(phi)
        z = 1.788 + radius * math.cos(theta) * 1.05
        return (x, y, z)

    tag(g.grid_sheet("helm_dome", 17, 7, dome, m["crimson_dark"], thickness=0.016), "head", parts)
    tag(g.sphere("helm_crown", 0.046, (0, 0, 1.940), m["crimson_dark"], scale=(1.0, 1.0, 0.48)), "head", parts)
    tag(arc_plate("helm_faceplate", 1.640, 1.800, 0.148, 0.156, -0.98, 0.98, m["crimson_dark"], thickness=0.014, nu=14, nv=4), "head", parts)
    tag(g.box("helm_breath", (0.014, 0.012, 0.105), (0, -0.162, 1.700), m["void"], bevel=0.004), "head", parts)
    for sign in (-1, 1):
        tag(g.box(f"helm_eye_slit.{sign}", (0.040, 0.012, 0.016), (sign * 0.048, -0.164, 1.754), m["void"], bevel=0.004), "head", parts)
        tag(g.sphere(f"helm_eye_glow.{sign}", 0.009, (sign * 0.048, -0.171, 1.754), m["eye"], segments=8, rings=5), "head", parts)
    tag(arc_plate("helm_brow", 1.780, 1.810, 0.150, 0.156, -1.02, 1.02, m["gold"], thickness=0.012, nu=12, nv=2), "head", parts)
    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.shell(
                f"cheek.{side}",
                0.096,
                (0.85, 1.0, 1.05),
                (sign * 0.112, -0.040, 1.712),
                m["crimson_dark"],
                cut_z=-0.30,
                thickness=0.010,
                rotation=(0, math.radians(14 * sign), 0),
            ),
            "head",
            parts,
        )
        # Swept horns read the silhouette from every direction.
        tag(
            g.tube(
                f"horn.{side}",
                [
                    (sign * 0.132, 0.020, 1.868),
                    (sign * 0.184, 0.050, 1.918),
                    (sign * 0.218, 0.090, 1.970),
                    (sign * 0.238, 0.135, 2.010),
                ],
                [0.034, 0.026, 0.016, 0.005],
                m["gold"],
                sides=8,
            ),
            "head",
            parts,
        )
    tag(g.box("nose_guard", (0.018, 0.020, 0.128), (0, -0.166, 1.756), m["gold"], bevel=0.006, subsurf=1), "head", parts)

    def crest(u, v):
        x = (u - 0.5) * 0.054
        y = -0.140 + v * 0.285
        z = 1.936 + 0.070 * math.sin(v * math.pi) - 0.020 * abs(u - 0.5) * 2
        return (x, y, z)

    tag(g.grid_sheet("helm_crest", 3, 9, crest, m["crimson"], thickness=0.018), "head", parts)
    tag(g.tube("crest_spine", [(0, -0.145, 1.940), (0, 0.0, 1.996), (0, 0.150, 1.940)], [0.008, 0.010, 0.008], m["gold"], sides=6), "head", parts)
    tag(g.shell("nape", 0.132, (1.0, 0.72, 0.55), (0, 0.078, 1.756), m["crimson_dark"], cut_z=-0.38, thickness=0.012), "head", parts)


def build_helm_azure(m, parts):
    # Taller conical great-helm: the silhouette differs from the barbute.
    tag(
        g.loft_rings(
            "azure_helm",
            [
                ((0, 0, 1.780), 0.132, 0.135),
                ((0, 0, 1.845), 0.128, 0.130),
                ((0, 0, 1.915), 0.095, 0.105),
                ((0, 0, 1.965), 0.050, 0.060),
            ],
            m["azure_dark"],
            sides=20,
        ),
        "head",
        parts,
    )
    tag(g.ring("azure_helm_band", (0, 0, 1.862), 0.130, 0.133, 0.007, m["silver"], segments=24), "head", parts)

    def face(u, v):
        a = (u - 0.5) * math.pi * 1.20
        z = 1.700 + v * 0.160
        return (math.sin(a) * 0.126, -math.cos(a) * 0.132, z)

    tag(g.grid_sheet("azure_faceplate", 13, 5, face, m["steel"], thickness=0.014), "head", parts)
    # T-slit and rivets tell the eye this is a closed helm.
    tag(g.box("azure_eye_slit", (0.104, 0.012, 0.018), (0, -0.140, 1.800), m["void"], bevel=0.004), "head", parts)
    tag(g.box("azure_breath_slit", (0.016, 0.012, 0.080), (0, -0.145, 1.748), m["void"], bevel=0.004), "head", parts)
    for sign in (-1, 1):
        tag(g.sphere(f"azure_helm_rivet.{sign}", 0.010, (sign * 0.076, -0.130, 1.780), m["silver"], segments=8, rings=5), "head", parts)
    for sign, side in ((1, "L"), (-1, "R")):
        tag(
            g.shell(
                f"azure_cheek.{side}",
                0.098,
                (0.82, 1.0, 1.0),
                (sign * 0.098, -0.020, 1.725),
                m["azure_dark"],
                cut_z=-0.30,
                thickness=0.010,
                rotation=(0, math.radians(12 * sign), 0),
            ),
            "head",
            parts,
        )

    tag(g.ring("azure_helm_rim", (0, 0, 1.700), 0.126, 0.132, 0.009, m["silver"], segments=24), "head", parts)

    def azure_crest(u, v):
        x = (u - 0.5) * 0.050
        y = -0.120 + v * 0.300
        z = 1.958 + 0.060 * math.sin(v * math.pi) - 0.015 * abs(u - 0.5) * 2
        return (x, y, z)

    tag(g.grid_sheet("azure_crest", 3, 9, azure_crest, m["silver"], thickness=0.016), "head", parts)
    tag(g.tube("azure_plume", [(0, 0.070, 1.930), (0, 0.150, 1.985), (0, 0.235, 1.950)], [0.028, 0.020, 0.006], m["crimson_cloth"], sides=8), "head", parts)
    for sign in (-1, 1):
        tag(g.sphere(f"azure_eye_glow.{sign}", 0.008, (sign * 0.040, -0.143, 1.800), m["eye"], segments=8, rings=5), "head", parts)


# ------------------------------------------------------------------- weapons


def _weapon_transform(local):
    pos = Vector((-0.392, -0.070, 0.930))
    rot = Euler((math.radians(-10), math.radians(-8), 0), "XYZ")
    return pos + rot.to_matrix() @ Vector(local), rot


def _axe_transform(local):
    pos = Vector((-0.335, -0.065, 0.930))
    rot = Euler((math.radians(-8), math.radians(-6), 0), "XYZ")
    return pos + rot.to_matrix() @ Vector(local), rot


def _place(obj, local, parts, transform=_weapon_transform):
    world, rot = transform(local)
    obj.location = world
    obj.rotation_euler = rot
    tag(obj, "hand.R", parts)


def build_weapon_greatsword(m, parts):
    _place(g.cone("sword_tip", 0.054, 0.0, 0.130, (0, 0, 0), m["steel"], vertices=4), (0, 0, 0.915), parts)
    _place(g.tapered("sword_blade", (0.054, 0.012), (0.044, 0.010), 0.620, (0, 0, 0), m["steel"], bevel=0.006), (0, 0, 0.580), parts)
    _place(g.box("sword_fuller", (0.010, 0.014, 0.500), (0, 0, 0), m["steel_dark"], bevel=0.004), (0, 0, 0.580), parts)
    _place(g.box("sword_crossguard", (0.100, 0.022, 0.026), (0, 0, 0), m["gold"], bevel=0.010, subsurf=1), (0, 0, 0.185), parts)
    for sign in (-1, 1):
        _place(g.sphere(f"sword_quillon.{sign}", 0.022, (0, 0, 0), m["gold"], scale=(1.0, 0.8, 0.8)), (sign * 0.102, 0, 0.185), parts)
    _place(g.cone("sword_grip", 0.018, 0.021, 0.150, (0, 0, 0), m["leather"], vertices=12), (0, 0, 0.100), parts)
    _place(g.sphere("sword_pommel", 0.030, (0, 0, 0), m["gold"], scale=(1.0, 1.0, 0.85)), (0, 0, 0.000), parts)


def build_weapon_battleaxe(m, parts):
    place = lambda obj, local: _place(obj, local, parts, _axe_transform)  # noqa: E731
    place(g.tube("axe_haft", [(0, 0, -0.130), (0, 0, 0.680)], [0.022, 0.019], m["wood"], sides=10), (0, 0, 0))
    place(g.box("axe_socket", (0.036, 0.040, 0.080), (0, 0, 0), m["gold"], bevel=0.010, subsurf=1), (0, 0, 0.640))
    for sign in (-1, 1):
        place(
            g.tapered(f"axe_blade.{sign}", (0.030, 0.010), (0.080, 0.008), 0.230, (0, 0, 0), m["steel"], bevel=0.006),
            (sign * 0.115, 0, 0.680),
        )
        place(g.cone(f"axe_tip.{sign}", 0.016, 0.0, 0.090, (0, 0, 0), m["steel"], rotation=(0, math.radians(90 * sign), 0), vertices=4), (sign * 0.195, 0, 0.735))
    for z in (0.520, 0.310, 0.100):
        place(g.ring("axe_band", (0, 0, 0), 0.024, 0.024, 0.006, m["gold"], segments=12), (0, 0, z))


# --------------------------------------------------------------------- shield


def build_shield(m, parts, variant: str):
    cx, cy, cz = 0.365, -0.165, 1.060
    field = m["crimson"] if variant == "crimson" else m["azure"]
    trim = m["gold"] if variant == "crimson" else m["silver"]

    def surface(u, v):
        # Kite: wide at the top, pointed at the bottom, curved towards the viewer.
        half = 0.176 * (1.0 - 0.78 * max(0.0, v - 0.52) / 0.48)
        x = cx + (u - 0.5) * 2 * half
        z = cz + 0.225 - v * 0.440
        y = cy - 0.024 * math.sin(u * math.pi) - 0.010 * v
        return (x, y, z)

    tag(g.grid_sheet(f"shield_face_{variant}", 13, 15, surface, field, thickness=0.020), "forearm.L", parts)
    border = [
        (cx - 0.176, cy - 0.004, cz + 0.225),
        (cx - 0.182, cy - 0.020, cz + 0.160),
        (cx - 0.158, cy - 0.022, cz - 0.022),
        (cx - 0.085, cy - 0.020, cz - 0.150),
        (cx, cy - 0.018, cz - 0.225),
        (cx + 0.085, cy - 0.020, cz - 0.150),
        (cx + 0.158, cy - 0.022, cz - 0.022),
        (cx + 0.182, cy - 0.020, cz + 0.160),
        (cx + 0.176, cy - 0.004, cz + 0.225),
        (cx, cy - 0.008, cz + 0.225),
        (cx - 0.176, cy - 0.004, cz + 0.225),
    ]
    tag(g.tube(f"shield_rim_{variant}", border, [0.013] * len(border), trim, sides=6), "forearm.L", parts)
    tag(g.sphere(f"shield_boss_{variant}", 0.050, (cx, cy - 0.052, cz + 0.025), m["steel"], scale=(1.0, 0.55, 1.0)), "forearm.L", parts)
    tag(g.ring(f"shield_boss_ring_{variant}", (cx, cy - 0.038, cz + 0.025), 0.055, 0.022, 0.008, trim, rotation=(math.radians(90), 0, 0)), "forearm.L", parts)
    tag(g.box(f"shield_stripe_{variant}", (0.024, 0.010, 0.290), (cx, cy - 0.028, cz + 0.020), trim, bevel=0.004, rotation=(math.radians(0), math.radians(18), math.radians(0))), "forearm.L", parts)
    tag(g.box(f"shield_strap_{variant}", (0.036, 0.095, 0.028), (cx + 0.050, cy + 0.030, cz + 0.045), m["leather"], bevel=0.008), "forearm.L", parts)


# ---------------------------------------------------------------------- build


def build_character():
    m = materials()
    groups: dict[str, list] = {
        "body": [],
        "cape_crimson": [],
        "cape_azure": [],
        "armor_crimson": [],
        "armor_azure": [],
        "helm_crimson": [],
        "helm_azure": [],
        "weapon_greatsword": [],
        "weapon_battleaxe": [],
        "shield_crimson": [],
        "shield_azure": [],
    }
    build_body(m, groups["body"])
    build_cape_crimson(m, groups["cape_crimson"])
    build_cape_azure(m, groups["cape_azure"])
    build_armor_crimson(m, groups["armor_crimson"])
    build_armor_azure(m, groups["armor_azure"])
    build_helm_crimson(m, groups["helm_crimson"])
    build_helm_azure(m, groups["helm_azure"])
    build_weapon_greatsword(m, groups["weapon_greatsword"])
    build_weapon_battleaxe(m, groups["weapon_battleaxe"])
    build_shield(m, groups["shield_crimson"], "crimson")
    build_shield(m, groups["shield_azure"], "azure")
    return groups
