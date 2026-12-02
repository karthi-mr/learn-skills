"""The 1200 × 630 preview image of a certificate — what LinkedIn, WhatsApp, Slack and X show when someone shares its
link (Open Graph `og:image`). Drawn with Pillow using the DejaVu fonts that ship with matplotlib."""

from __future__ import annotations

import io
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630


@lru_cache(maxsize=1)
def _font_dir() -> Path:
    import matplotlib
    return Path(matplotlib.__file__).parent / "mpl-data" / "fonts" / "ttf"


def _font(name: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(str(_font_dir() / name), size)
    except OSError:                                       # no matplotlib fonts: still produce an image
        return ImageFont.load_default(size)


def _hex(c: str) -> tuple[int, int, int]:
    c = c.lstrip("#")
    if len(c) == 3:
        c = "".join(ch * 2 for ch in c)
    try:
        return int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)
    except ValueError:
        return 124, 92, 255


def _fit(draw: ImageDraw.ImageDraw, text: str, name: str, size: int, max_w: int, min_size: int = 26) -> ImageFont.FreeTypeFont:
    """The largest font (down to min_size) at which `text` fits in max_w pixels."""
    while size > min_size:
        f = _font(name, size)
        if draw.textlength(text, font=f) <= max_w:
            return f
        size -= 2
    return _font(name, min_size)


def _centered(draw: ImageDraw.ImageDraw, y: int, text: str, font, fill) -> None:
    w = draw.textlength(text, font=font)
    draw.text(((W - w) / 2, y), text, font=font, fill=fill)


def render_certificate_png(*, name: str, topic: str, issued: str, code: str, gradient: list[str], exam_percent: int,
                           sample: bool = False) -> bytes:
    c1, c2 = _hex(gradient[0]), _hex(gradient[-1])
    img = Image.new("RGB", (W, H), c1)
    # diagonal gradient frame
    grad = Image.new("RGB", (W, H))
    gp = grad.load()
    for x in range(W):
        for y in range(0, H, 6):
            t = (x / W + y / H) / 2
            col = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
            for dy in range(6):
                if y + dy < H:
                    gp[x, y + dy] = col
    img.paste(grad)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((26, 26, W - 26, H - 26), radius=22, fill=(255, 253, 248))

    ink, soft, gold = (29, 27, 44), (107, 103, 128), (138, 106, 29)
    _centered(draw, 64, "SkillForge", _font("DejaVuSans-Bold.ttf", 34), ink)
    _centered(draw, 118, "C E R T I F I C A T E   O F   C O M P L E T I O N", _font("DejaVuSans-Bold.ttf", 17), soft)
    _centered(draw, 168, "This certifies that", _font("DejaVuSans.ttf", 22), soft)
    _centered(draw, 204, name, _fit(draw, name, "DejaVuSerif-Bold.ttf", 66, W - 160), ink)
    _centered(draw, 300, "has completed every module of", _font("DejaVuSans.ttf", 22), soft)
    _centered(draw, 336, topic, _fit(draw, topic, "DejaVuSans-Bold.ttf", 52, W - 160), c1 if sum(c1) < 560 else ink)
    _centered(draw, 420, f"Final exam {exam_percent}%  ·  Issued {issued}", _font("DejaVuSans.ttf", 22), ink)
    draw.line((180, 482, W - 180, 482), fill=(232, 227, 216), width=2)
    badge = "SAMPLE — not a real certificate" if sample else f"✓ Verified by SkillForge  ·  ID {code}"
    _centered(draw, 506, badge, _font("DejaVuSans-Bold.ttf", 20), gold)
    if sample:
        mark = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        md = ImageDraw.Draw(mark)
        f = _font("DejaVuSans-Bold.ttf", 170)
        tw = md.textlength("SAMPLE", font=f)
        md.text(((W - tw) / 2, H / 2 - 110), "SAMPLE", font=f, fill=(29, 27, 44, 22))
        img = Image.alpha_composite(img.convert("RGBA"), mark.rotate(14, center=(W / 2, H / 2))).convert("RGB")
    out = io.BytesIO()
    img.save(out, "PNG", optimize=True)
    return out.getvalue()
