"""Composite warrior v4 layer previews for art review (not a runtime asset)."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "content/assets/source/hero_warrior_v4"
OUT = ROOT / "docs/art-source/preview"
FRAMES = [0, 4, 10, 16, 22, 28, 30]
SETS = {
    "crimson_greatsword": ["cape_crimson", "body", "armor_crimson", "shield_crimson", "helm_crimson", "weapon_greatsword"],
    "azure_battleaxe": ["cape_azure", "body", "armor_azure", "shield_azure", "helm_azure", "weapon_battleaxe"],
}
OUT.mkdir(parents=True, exist_ok=True)
for name, layers in SETS.items():
    shots = []
    for frame in FRAMES:
        canvas = Image.new("RGBA", (320, 384), (0, 0, 0, 0))
        for layer in layers:
            path = SRC / layer / f"s_{frame:02d}.png"
            if path.exists():
                canvas.alpha_composite(Image.open(path).convert("RGBA"))
        canvas.save(OUT / f"{name}_s_{frame:02d}.png")
        shots.append(canvas.resize((128, 192), Image.LANCZOS))
    sheet = Image.new("RGBA", (128 * len(shots), 192), (12, 14, 18, 255))
    for index, shot in enumerate(shots):
        sheet.alpha_composite(shot, (index * 128, 0))
    sheet.save(OUT / f"{name}_sheet.png")
print("wrote", OUT)
