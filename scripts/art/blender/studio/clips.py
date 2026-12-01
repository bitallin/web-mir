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


def set_pose(armature, clip: str, index: int, count: int) -> None:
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

    phase = index / count if count else 0.0
    sweep = math.sin(phase * math.tau)
    bob = math.sin(phase * math.tau)
    lift = math.cos(phase * math.tau)

    if clip == "idle":
        rot("spine", x=2.0 + 1.1 * bob)
        rot("chest", x=-0.8 * bob, z=1.2 * bob)
        rot("head", z=-1.4 * bob, x=0.8 * bob)
        rot("thigh.L", x=2.0, z=5.0)
        rot("thigh.R", x=-2.0, z=-5.0)
        rot("shin.L", x=5.0)
        rot("shin.R", x=5.0)
        rot("upperarm.R", x=-8.0, z=9.0)
        rot("forearm.R", x=-22.0)
        rot("upperarm.L", x=8.0, z=-12.0)
        rot("forearm.L", x=-34.0)
        rot("cape", x=5.0 + 2.0 * bob)
        loc("hips", z=0.004 * bob)
    elif clip == "walk":
        rot("thigh.L", x=30 * sweep)
        rot("thigh.R", x=-30 * sweep)
        rot("shin.L", x=max(0.0, -34 * sweep) + 6)
        rot("shin.R", x=max(0.0, 34 * sweep) + 6)
        rot("foot.L", x=-10 * sweep)
        rot("foot.R", x=10 * sweep)
        rot("upperarm.R", x=14 * sweep, z=4)
        rot("forearm.R", x=-18)
        rot("upperarm.L", x=-10 * sweep, z=-8)
        rot("forearm.L", x=-28)
        rot("spine", x=4.0, z=-4.0 * sweep)
        rot("chest", z=2.5 * sweep)
        rot("head", z=2.0 * sweep)
        rot("cape", x=13.0 + 4.0 * abs(sweep))
        loc("hips", z=0.014 * abs(sweep))
    elif clip == "run":
        rot("thigh.L", x=46 * sweep)
        rot("thigh.R", x=-46 * sweep)
        rot("shin.L", x=max(0.0, -58 * sweep) + 12)
        rot("shin.R", x=max(0.0, 58 * sweep) + 12)
        rot("foot.L", x=-16 * sweep)
        rot("foot.R", x=16 * sweep)
        rot("upperarm.R", x=32 * sweep - 8, z=6)
        rot("forearm.R", x=-52)
        rot("upperarm.L", x=-26 * sweep + 4, z=-10)
        rot("forearm.L", x=-42)
        rot("spine", x=13.0, z=-5.0 * sweep)
        rot("chest", x=4.0, z=3.5 * sweep)
        rot("head", x=-6.0, z=2.5 * sweep)
        rot("cape", x=28.0 + 7.0 * lift)
        loc("hips", z=0.035 * abs(sweep))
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
            rot("spine", z=-16, x=4)
            rot("chest", z=-14)
            rot("upperarm.R", x=-46, z=-25)
            rot("forearm.R", x=-50)
            rot("upperarm.L", x=16, z=-8)
            rot("forearm.L", x=-26)
            rot("head", z=-10)
            loc("hips", z=-0.012)
        elif index == 2:
            rot("spine", z=-24, x=6)
            rot("chest", z=-22, x=-3)
            rot("upperarm.R", x=-72, z=-36)
            rot("forearm.R", x=-24)
            rot("upperarm.L", x=24, z=-10)
            rot("forearm.L", x=-24)
            rot("head", z=-14, x=-4)
            rot("thigh.R", x=-9)
            loc("hips", z=-0.022)
        elif index == 3:
            rot("spine", z=22, x=8)
            rot("chest", z=26, x=5)
            rot("upperarm.R", x=60, z=54)
            rot("forearm.R", x=-8)
            rot("upperarm.L", x=-28, z=-6)
            rot("forearm.L", x=-34)
            rot("head", z=12, x=6)
            rot("thigh.L", x=13)
            loc("hips", z=0.018)
        elif index == 4:
            rot("spine", z=24, x=6)
            rot("chest", z=21, x=3)
            rot("upperarm.R", x=50, z=42)
            rot("forearm.R", x=-20)
            rot("upperarm.L", x=-20, z=-6)
            rot("forearm.L", x=-32)
            rot("head", z=10)
        else:
            rot("spine", z=10, x=3)
            rot("chest", z=9)
            rot("upperarm.R", x=24, z=22)
            rot("forearm.R", x=-28)
            rot("upperarm.L", x=-6, z=-8)
            rot("forearm.L", x=-28)
            rot("head", z=4)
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
