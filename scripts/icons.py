# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==12.0.0"]
# ///
"""Draws the site icons in src/guest/assets/icons/ from the strawberry sticker. Run: uv run scripts/icons.py"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src/guest/assets/icons"
PAPER = "#faf6ee"  # --paper in src/guest/guest.css

berry = Image.open(ROOT / "src/guest/assets/bosch/strawberry.webp").convert("RGBA")
# Crop to the berry itself: the faint edge of its shadow would shrink it in a 16px tab.
berry = berry.crop(berry.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox())


def icon(size: int, height: int, background: str | None = None) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), background or (0, 0, 0, 0))
    scaled = berry.resize((round(berry.width * height / berry.height), height), Image.Resampling.LANCZOS)
    canvas.alpha_composite(scaled, ((size - scaled.width) // 2, (size - height) // 2))
    return canvas


icon(32, 32).save(OUT / "favicon.png", optimize=True)
# iOS crops the corners itself and wants no transparency.
icon(180, 132, PAPER).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
