# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.2.6", "opencv-python-headless==4.12.0.88", "pillow==12.0.0"]
# ///
"""Takes the venue painting apart so the page can move it: the boat, the three birds, and light for the windows.

Run: uv run scripts/venue.py
Reads bosch/venue.webp and writes venue-base.webp (the painting without boat and birds) and one image
for each part beside it. Prints each part's box in % of the painting, which guest.css places it by.
"""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parent.parent / "src/guest/assets/bosch"
source = np.array(Image.open(ART / "venue.webp").convert("RGBA")).astype(np.float32)
H, W = source.shape[:2]
base = source.copy()


def soft(mask: np.ndarray, blur: float) -> np.ndarray:
    return cv2.GaussianBlur(mask.astype(np.float32), (0, 0), blur)


def lift(box: tuple[int, int, int, int], canvas: list[tuple[int, int, int]], low: float, high: float, outline=None) -> np.ndarray:
    """Cuts what stands out from its surroundings in box, and paints the surroundings over it in base.

    canvas gives, for the rows from y on, the columns beside the box where the canvas is clean. They
    are laid across the box, mirrored back and forth when they are narrower. An outline limits the cut.
    """
    x0, y0, x1, y1 = box
    clean = np.empty((y1 - y0, x1 - x0, 3), np.float32)
    for i, (y, left, right) in enumerate(canvas):
        end = canvas[i + 1][0] if i + 1 < len(canvas) else y1
        strip = source[y:end, left:right, :3]
        strip = np.concatenate([strip, strip[:, ::-1]] * 3, 1)
        clean[y - y0 : end - y0] = strip[:, : x1 - x0]
    piece = source[y0:y1, x0:x1, :3]
    # Match the borrowed canvas to the tone around the box, row by row.
    edge = np.concatenate([piece[:, :5] - clean[:, :5], piece[:, -5:] - clean[:, -5:]], 1).mean(1, keepdims=True)
    clean = clean + cv2.GaussianBlur(edge, (0, 0), sigmaX=0.1, sigmaY=5).reshape(-1, 1, 3)
    away = np.abs(cv2.GaussianBlur(piece, (0, 0), 0.6) - cv2.GaussianBlur(clean, (0, 0), 2.5)).max(2)
    alpha = np.clip((away - low) / (high - low), 0, 1)
    if outline:
        inside = np.zeros(alpha.shape, np.uint8)
        cv2.fillPoly(inside, [np.array(outline) - (x0, y0)], 1)
        alpha *= soft(inside, 0.8)
    # Keep the figure and drop flecks of canvas.
    count, labels, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.35).astype(np.uint8), connectivity=8)
    keep = np.isin(labels, [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] >= 14])
    alpha = alpha * np.clip(soft(cv2.dilate(keep.astype(np.uint8), np.ones((3, 3))), 0.7) * 1.4, 0, 1)
    cover = np.clip(soft(cv2.dilate((alpha > 0.08).astype(np.uint8), np.ones((7, 7))), 1.6) * 1.3, 0, 1)[..., None]
    base[y0:y1, x0:x1, :3] = piece * (1 - cover) + np.clip(clean, 0, 255) * cover
    return np.dstack([piece, alpha * 255])


def save(name: str, image: np.ndarray, box: tuple[int, int, int, int]) -> None:
    out = Image.fromarray(np.clip(image, 0, 255).astype(np.uint8))
    out.save(ART / f"venue-{name}.webp", quality=86, method=6)
    x0, y0, x1, _ = box
    print(f"{name}: left {x0 / W:.3%} top {y0 / H:.3%} width {(x1 - x0) / W:.3%}")


BOAT = (180, 380, 250, 474)
HULL_AND_SAIL = [(206, 380), (250, 380), (250, 474), (180, 474), (180, 440), (202, 402)]
save("boat", lift(BOAT, [(380, 251, 291), (410, 118, 180)], 16, 34, HULL_AND_SAIL), BOAT)
for number, (box, left) in enumerate(
    [((306, 152, 340, 172), 266), ((272, 190, 304, 210), 308), ((234, 202, 268, 222), 194)], start=1
):
    save(f"bird-{number}", lift(box, [(box[1], left, left + 34)], 14, 40), box)
save("base", base, (0, 0, W, H))

# The glass of the windows, lit from inside: amber where the painting is dark between the pale stone.
tone = source[..., :3].mean(2)
blue = soft(source[..., 2] - source[..., 0], 0.6)
glass = np.clip(np.maximum((168 - soft(tone, 0.6)) / 26, (blue + 6) / 16), 0, 1)
ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
where = (((xs - 514) ** 2 + (ys - 290) ** 2) < 42**2).astype(np.float32)
for x0, y0, x1, y1 in [(407, 322, 422, 394), (430, 322, 445, 394), (598, 286, 619, 354), (642, 330, 654, 398),
                       (678, 334, 692, 372), (506, 198, 522, 226), (359, 392, 370, 420)]:  # fmt: skip
    where[y0:y1, x0:x1] = 1
glass = soft(glass * where, 0.7)
heart = np.exp(-(((xs - 514) ** 2 + (ys - 290) ** 2) / (2 * 26**2)))[..., None]
amber = np.array([240, 160, 62], np.float32) * (1 - heart) + np.array([255, 196, 92], np.float32) * heart
shade = (tone[..., None] / 128).clip(0.82, 1.1)
halo = soft(glass, 9) * 0.55
alpha = np.maximum(glass, halo)
LIGHT = (340, 170, 720, 430)
x0, y0, x1, y1 = LIGHT
save("light", np.dstack([amber * shade, alpha * 255])[y0:y1, x0:x1], LIGHT)
