"""The 36-frame action table and the shared pose library (ADR-071).

Columns: idle 0-3, walk 4-9, run 10-15, attack 16-21, skill 22-27,
hurt 28-29, death 30-35. Every layer renders the same pose.
"""

from __future__ import annotations

import math

IDLE = (0, 1, 2, 3)
WALK = (4, 5, 6, 7, 8, 9)
RUN = (10, 11, 12, 13, 14, 15)
ATTACK = (16, 17, 18, 19, 20, 21)
SKILL = (22, 23, 24, 25, 26, 27)
HURT = (28, 29)
DEATH = (30, 31, 32, 33, 34, 35)
FRAME_COUNT = 36

CLIPS = (
    ("idle", IDLE),
    ("walk", WALK),
    ("run", RUN),
    ("attack", ATTACK),
    ("skill", SKILL),
    ("hurt", HURT),
    ("death", DEATH),
)


def set_pose(armature, clip: str, index: int, count: int, motion: float = 1.0) -> None:
    pose = armature.pose.bones
    armature.location = (0, 0, 0)
    armature.rotation_euler.x = 0.0
    armature.rotation_euler.y = 0.0

    def rot(name: str, x: float = 0.0, y: float = 0.0, z: float = 0.0) -> None:
        bone = pose.get(name)
        if bone is not None:
            bone.rotation_euler = (math.radians(x), math.radians(y), math.radians(z))

    def loc(name: str, x: float = 0.0, y: float = 0.0, z: float = 0.0) -> None:
        bone = pose.get(name)
        if bone is not None:
            bone.location = (x, y, z)

    for bone in pose:
        bone.rotation_euler = (0, 0, 0)
        bone.location = (0, 0, 0)
        bone.scale = (1.0, 1.0, 1.0)

    # Head + helm sit ~10% over the v4 silhouette; shrinking them at the bone
    # keeps every head-bound part (helm, horns, beard) aligned.
    pose["head"].scale = (0.90, 0.92, 0.90)

    phase = index / count if count else 0.0
    sweep = math.sin(phase * math.tau)
    bob = math.sin(phase * math.tau)
    lift = math.cos(phase * math.tau)

    if clip == "idle":
        # A single sine gives 0, 1, 0, -1 across four frames: frames 0 and 2
        # ended up pixel-identical in v4. A quarter-phase companion keeps all
        # four poses distinct.
        # Bare bodies have no cloth or armour to add secondary motion, so the
        # caller can scale the authored sway instead of faking extra geometry.
        sway = math.sin(phase * math.tau + math.pi / 2) * motion
        bob *= motion
        rot("spine", x=2.5 + 1.8 * bob)
        rot("chest", x=-1.2 * bob, z=1.8 * sway)
        rot("head", z=-2.2 * sway, x=0.9 * bob)
        rot("thigh.L", x=2.0, z=5.0)
        rot("thigh.R", x=-2.0, z=-5.0)
        rot("shin.L", x=5.0)
        rot("shin.R", x=5.0)
        rot("upperarm.R", x=-8.0 + 2.5 * sway, z=9.0)
        rot("forearm.R", x=-22.0 - 2.0 * bob)
        rot("upperarm.L", x=8.0 - 2.5 * sway, z=-12.0)
        rot("forearm.L", x=-34.0 - 2.0 * bob)
        rot("cape", x=5.0 + 2.5 * bob)
        loc("hips", z=0.010 * bob)
    elif clip == "walk":
        # Six authored keys (contact / down / pass, mirrored). Sampling one
        # sine gave 0, .87, .87, 0, -.87, -.87: two pairs of identical poses.
        keys = (
            # thighL, shinL, thighR, shinR, armR, armL, twist, hipZ
            (28, 4, -26, 18, 18, -14, -5, 0.000),
            (12, 10, -10, 30, 10, -8, -3, -0.018),
            (-6, 8, 6, 42, -4, 2, 0, 0.012),
            (-26, 18, 28, 4, -18, 14, 5, 0.000),
            (-10, 30, 12, 10, -10, 8, 3, -0.018),
            (6, 42, -6, 8, 4, -2, 0, 0.012),
        )
        thigh_l, shin_l, thigh_r, shin_r, arm_r, arm_l, twist, hip_z = keys[index % 6]
        rot("thigh.L", x=thigh_l)
        rot("thigh.R", x=thigh_r)
        rot("shin.L", x=shin_l + 6)
        rot("shin.R", x=shin_r + 6)
        rot("foot.L", x=-thigh_l * 0.3)
        rot("foot.R", x=-thigh_r * 0.3)
        rot("upperarm.R", x=arm_r, z=4)
        rot("forearm.R", x=-18)
        rot("upperarm.L", x=arm_l, z=-8)
        rot("forearm.L", x=-28)
        rot("spine", x=4.0, z=twist)
        rot("chest", z=twist * 0.5)
        rot("head", z=-twist * 0.4)
        rot("cape", x=13.0 + (4.0 if hip_z < 0 else 0.0))
        loc("hips", z=hip_z)
    elif clip == "run":
        # Airborne / strike / pass, mirrored; longer stride and forward lean.
        keys = (
            # thighL, shinL, thighR, shinR, armR, armL, hipZ
            (44, 10, -40, 55, 30, -22, 0.030),
            (20, 22, -16, 70, 16, -12, 0.006),
            (-14, 18, 16, 78, -8, 6, 0.040),
            (-40, 55, 44, 10, -30, 22, 0.030),
            (-16, 70, 20, 22, -16, 12, 0.006),
            (16, 78, -14, 18, 8, -6, 0.040),
        )
        thigh_l, shin_l, thigh_r, shin_r, arm_r, arm_l, hip_z = keys[index % 6]
        rot("thigh.L", x=thigh_l)
        rot("thigh.R", x=thigh_r)
        rot("shin.L", x=shin_l + 12)
        rot("shin.R", x=shin_r + 12)
        rot("foot.L", x=-thigh_l * 0.35)
        rot("foot.R", x=-thigh_r * 0.35)
        rot("upperarm.R", x=arm_r - 8, z=6)
        rot("forearm.R", x=-52)
        rot("upperarm.L", x=arm_l + 4, z=-10)
        rot("forearm.L", x=-42)
        rot("spine", x=13.0, z=-thigh_l * 0.08)
        rot("chest", x=4.0, z=thigh_l * 0.05)
        rot("head", x=-6.0, z=-thigh_l * 0.03)
        rot("cape", x=28.0 + (7.0 if hip_z > 0.02 else 0.0))
        loc("hips", z=hip_z)
    elif clip == "attack":
        if index == 0:
            rot("spine", z=-6, x=2)
            rot("chest", z=-4)
            rot("upperarm.R", x=-20, z=-10)
            rot("forearm.R", x=-36)
            rot("upperarm.L", x=10, z=-10)
            rot("forearm.L", x=-30)
            rot("head", z=-4)
        elif index == 1:
            rot("spine", z=-12, x=4)
            rot("chest", z=-10)
            rot("upperarm.R", x=-46, z=-12)
            rot("forearm.R", x=-50)
            rot("upperarm.L", x=14, z=-6)
            rot("forearm.L", x=-26)
            rot("head", z=-8)
            loc("hips", z=-0.012)
        elif index == 2:
            # v4 collapsed the chest 22 degrees here, hiding the face behind
            # the shield. The wind-up now lifts the sword above the helm.
            rot("spine", z=-10, x=8)
            rot("chest", z=-8, x=-4)
            rot("upperarm.R", x=-100, z=-8)
            rot("forearm.R", x=-18)
            rot("upperarm.L", x=18, z=-6)
            rot("forearm.L", x=-26)
            rot("head", z=-4, x=-6)
            rot("thigh.R", x=-9)
            loc("hips", z=-0.012)
        elif index == 3:
            # Keep the swing in the sagittal plane: a large Z twist put the
            # blade behind the torso and made the hit frame unreadable.
            rot("spine", z=8, x=10)
            rot("chest", z=6, x=6)
            rot("upperarm.R", x=55, z=12)
            rot("forearm.R", x=-8)
            rot("upperarm.L", x=-10, z=-6)
            rot("forearm.L", x=-34)
            rot("head", z=4, x=8)
            rot("thigh.L", x=13)
            loc("hips", z=0.012)
        elif index == 4:
            rot("spine", z=7, x=8)
            rot("chest", z=5, x=3)
            rot("upperarm.R", x=45, z=10)
            rot("forearm.R", x=-20)
            rot("upperarm.L", x=-6, z=-6)
            rot("forearm.L", x=-32)
            rot("head", z=3)
        else:
            rot("spine", z=4, x=3)
            rot("chest", z=3)
            rot("upperarm.R", x=20, z=6)
            rot("forearm.R", x=-28)
            rot("upperarm.L", x=-2, z=-8)
            rot("forearm.L", x=-28)
            rot("head", z=2)
    elif clip == "skill":
        if index == 0:
            rot("spine", x=4)
            rot("upperarm.R", x=-34, z=-8)
            rot("forearm.R", x=-62)
            rot("upperarm.L", x=12, z=-12)
            rot("forearm.L", x=-30)
            rot("head", x=-2)
        elif index == 1:
            rot("spine", x=-6, z=-4)
            rot("chest", x=-6)
            rot("upperarm.R", x=-98, z=-12)
            rot("forearm.R", x=-22)
            rot("upperarm.L", x=18, z=-12)
            rot("forearm.L", x=-28)
            rot("head", x=-8)
            rot("cape", x=-4)
            loc("hips", z=-0.012)
        elif index == 2:
            rot("spine", x=-10, z=-5)
            rot("chest", x=-10)
            rot("upperarm.R", x=-132, z=-8)
            rot("forearm.R", x=-6)
            rot("upperarm.L", x=22, z=-14)
            rot("forearm.L", x=-26)
            rot("head", x=-12)
            rot("cape", x=-8)
            loc("hips", z=-0.02)
        elif index == 3:
            rot("spine", x=18, z=4)
            rot("chest", x=16)
            rot("upperarm.R", x=38, z=18)
            rot("forearm.R", x=-8)
            rot("upperarm.L", x=-10, z=-10)
            rot("forearm.L", x=-36)
            rot("head", x=10)
            rot("thigh.L", x=10)
            loc("hips", z=0.03)
        elif index == 4:
            rot("spine", x=14, z=3)
            rot("chest", x=10)
            rot("upperarm.R", x=24, z=14)
            rot("forearm.R", x=-18)
            rot("upperarm.L", x=-6, z=-8)
            rot("forearm.L", x=-32)
            rot("head", x=8)
            loc("hips", z=0.02)
        else:
            rot("spine", x=5)
            rot("upperarm.R", x=-6, z=2)
            rot("forearm.R", x=-30)
            rot("upperarm.L", x=6, z=-8)
            rot("forearm.L", x=-28)
            rot("head", x=2)
    elif clip == "hurt":
        if index == 0:
            rot("spine", x=-15, z=10)
            rot("chest", x=-7, z=6)
            rot("head", x=-13, z=-7)
            rot("upperarm.R", x=18, z=10)
            rot("forearm.R", x=-22)
            rot("upperarm.L", x=22, z=12)
            rot("forearm.L", x=-24)
            rot("thigh.R", x=9)
            loc("hips", z=-0.026)
        else:
            rot("spine", x=-6, z=4)
            rot("chest", x=-2, z=2)
            rot("head", x=-5, z=-3)
            rot("upperarm.R", x=8, z=5)
            rot("forearm.R", x=-24)
            rot("upperarm.L", x=10, z=6)
            rot("forearm.L", x=-26)
            loc("hips", z=-0.01)
    elif clip == "death":
        # Grounded collapse: the wider 72x96 frame gives the prone silhouette
        # room, and the root drop puts the knees/hips on the floor instead of
        # leaving the corpse floating (TD-CLI-49).
        armature.rotation_euler.x = 0.0
        armature.location = (0, 0, {0: 0.0, 1: -0.15, 2: -0.38, 3: -0.52, 4: -0.60, 5: -0.65}[index])
        if index == 0:
            rot("spine", x=-9)
            rot("head", x=-12)
            rot("upperarm.R", x=20, z=12)
            rot("forearm.R", x=-30)
            rot("upperarm.L", x=20, z=12)
            rot("forearm.L", x=-26)
        elif index == 1:
            rot("spine", x=8)
            rot("head", x=5)
            rot("thigh.L", x=20)
            rot("thigh.R", x=16)
            rot("shin.L", x=35)
            rot("shin.R", x=30)
            rot("upperarm.R", x=14, z=6)
            rot("forearm.R", x=-30)
            rot("upperarm.L", x=16, z=8)
            rot("forearm.L", x=-26)
            loc("hips", z=-0.05)
        elif index == 2:
            rot("spine", x=20)
            rot("head", x=14)
            rot("thigh.L", x=40)
            rot("thigh.R", x=34)
            rot("shin.L", x=70)
            rot("shin.R", x=64)
            rot("upperarm.R", x=12, z=4)
            rot("forearm.R", x=-36)
            rot("upperarm.L", x=12, z=6)
            rot("forearm.L", x=-32)
            loc("hips", z=-0.10)
        elif index == 3:
            rot("spine", x=30)
            rot("head", x=22)
            rot("thigh.L", x=50)
            rot("thigh.R", x=44)
            rot("shin.L", x=85)
            rot("shin.R", x=78)
            rot("upperarm.R", x=10, z=2)
            rot("forearm.R", x=-40)
            rot("upperarm.L", x=10, z=4)
            rot("forearm.L", x=-36)
            loc("hips", z=-0.12)
        elif index == 4:
            rot("spine", x=38)
            rot("head", x=28)
            rot("thigh.L", x=55)
            rot("thigh.R", x=49)
            rot("shin.L", x=90)
            rot("shin.R", x=84)
            rot("upperarm.R", x=8, z=2)
            rot("forearm.R", x=-42)
            rot("upperarm.L", x=8, z=4)
            rot("forearm.L", x=-38)
            loc("hips", z=-0.14)
        else:
            rot("spine", x=42)
            rot("head", x=30)
            rot("thigh.L", x=58)
            rot("thigh.R", x=52)
            rot("shin.L", x=95)
            rot("shin.R", x=88)
            rot("upperarm.R", x=8, z=2)
            rot("forearm.R", x=-44)
            rot("upperarm.L", x=8, z=4)
            rot("forearm.L", x=-40)
            loc("hips", z=-0.15)
