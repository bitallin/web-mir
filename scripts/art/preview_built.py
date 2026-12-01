"""Crop the built warrior atlases into review sheets (not runtime assets)."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "content/assets/generated"
OUT = ROOT / "docs/art-source/preview/built"
OUT.mkdir(parents=True, exist_ok=True)
DIRS = ["n", "e", "s", "w", "ne", "se", "sw", "nw"]
ORDER = {
    "n": ["weapon", "shield", "body", "armor", "cape", "helm"],
    "ne": ["shield", "body", "armor", "cape", "helm", "weapon"],
    "e": ["shield", "cape", "body", "armor", "helm", "weapon"],
    "se": ["cape", "body", "armor", "shield", "helm", "weapon"],
    "s": ["cape", "body", "armor", "shield", "helm", "weapon"],
    "sw": ["weapon", "cape", "body", "armor", "shield", "helm"],
    "w": ["weapon", "cape", "body", "armor", "shield", "helm"],
    "nw": ["weapon", "body", "armor", "cape", "shield", "helm"],
}
SHEETS = {
    "crimson": {
        "body": "hero_warrior_v4_body",
        "cape": "hero_warrior_v4_cape_crimson",
        "armor": "hero_warrior_v4_armor_crimson",
        "shield": "hero_warrior_v4_shield_crimson",
        "helm": "hero_warrior_v4_helm_crimson",
        "weapon": "hero_warrior_v4_wpn_greatsword",
    },
    "azure": {
        "body": "hero_warrior_v4_body",
        "cape": "hero_warrior_v4_cape_azure",
        "armor": "hero_warrior_v4_armor_azure",
        "shield": "hero_warrior_v4_shield_azure",
        "helm": "hero_warrior_v4_helm_azure",
        "weapon": "hero_warrior_v4_wpn_battleaxe",
    },
}
FW, FH = 80, 96


def atlas(name):
    return Image.open(GEN / f"{name}.png").convert("RGBA")


def frame(image, row, column):
    return image.crop((column * FW, row * FH, (column + 1) * FW, (row + 1) * FH))


def compose(set_name, direction, column):
    row = DIRS.index(direction)
    images = {slot: atlas(sheet) for slot, sheet in SHEETS[set_name].items()}
    canvas = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    for slot in ORDER[direction]:
        canvas.alpha_composite(frame(images[slot], row, column))
    return canvas


for set_name in SHEETS:
    shots = []
    for direction in DIRS:
        image = compose(set_name, direction, 0)
        image.save(OUT / f"{set_name}_{direction}_idle.png")
        shots.append(image.resize((FW * 3, FH * 3), Image.NEAREST))
    sheet = Image.new("RGBA", (FW * 3 * 8, FH * 3), (12, 14, 18, 255))
    for index, shot in enumerate(shots):
        sheet.alpha_composite(shot, (index * FW * 3, 0))
    sheet.save(OUT / f"{set_name}_directions_built.png")

    clips = [(0, "idle"), (4, "walk"), (10, "run"), (16, "attack"), (22, "skill"), (28, "hurt"), (30, "death")]
    shots = []
    for column, _name in clips:
        image = compose(set_name, "s", column)
        shots.append(image.resize((FW * 3, FH * 3), Image.NEAREST))
    sheet = Image.new("RGBA", (FW * 3 * len(shots), FH * 3), (12, 14, 18, 255))
    for index, shot in enumerate(shots):
        sheet.alpha_composite(shot, (index * FW * 3, 0))
    sheet.save(OUT / f"{set_name}_clips_built.png")

print("wrote", OUT)
