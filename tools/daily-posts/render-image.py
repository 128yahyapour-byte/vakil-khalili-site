#!/usr/bin/env python3
"""ساخت تصویر ۱۲۰۰×۶۳۰ (og:image) برای هر مطلب ماده‌ی قانونی.

فهرست تصویرهای امروز را از pending-images.json می‌خواند و برای هرکدام
assets/img/ghanoon/<slug>.png می‌سازد. فونت فارسی در نخستین اجرا دانلود می‌شود.
اجرا:  python tools/daily-posts/render-image.py
"""
import json
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

DIR = Path(__file__).resolve().parent
ROOT = DIR.parent.parent
MANIFEST = DIR / "pending-images.json"
OUT = ROOT / "assets" / "img" / "ghanoon"
FONTS = DIR / "fonts"

FONT_URLS = {
    "bold": "https://raw.githubusercontent.com/rastikerdar/vazirmatn/master/fonts/ttf/Vazirmatn-Bold.ttf",
    "regular": "https://raw.githubusercontent.com/rastikerdar/vazirmatn/master/fonts/ttf/Vazirmatn-Regular.ttf",
}

WIDTH, HEIGHT = 1280, 800
NAVY_TOP = (12, 27, 46)
NAVY_BOTTOM = (18, 40, 63)
GOLD = (217, 190, 133)
GOLD_DIM = (168, 129, 59)
WHITE = (250, 249, 246)
MUTED = (250, 249, 246, 178)


def ensure_fonts():
    FONTS.mkdir(parents=True, exist_ok=True)
    for name, url in FONT_URLS.items():
        target = FONTS / f"Vazirmatn-{name.capitalize()}.ttf"
        if not target.exists():
            urllib.request.urlretrieve(url, target)
    return (
        ImageFont.truetype(str(FONTS / "Vazirmatn-Bold.ttf"), 36),
        ImageFont.truetype(str(FONTS / "Vazirmatn-Bold.ttf"), 64),
        ImageFont.truetype(str(FONTS / "Vazirmatn-Regular.ttf"), 34),
        ImageFont.truetype(str(FONTS / "Vazirmatn-Regular.ttf"), 30),
    )


def shape(text):
    """چیدمان درست حروف فارسی برای رسم در Pillow."""
    try:
        import arabic_reshaper
        from bidi.algorithm import get_display

        return get_display(arabic_reshaper.reshape(str(text)))
    except Exception:
        return str(text)


def wrap(draw, text, font, max_w, max_lines):
    words = str(text).split()
    lines, line = [], []
    for word in words:
        trial = " ".join(line + [word])
        if draw.textlength(shape(trial), font=font) <= max_w or not line:
            line.append(word)
        else:
            lines.append(" ".join(line))
            line = [word]
    if line:
        lines.append(" ".join(line))
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        if len(shape(" ".join(lines))) < len(shape(text)):
            lines[-1] = lines[-1] + "…"
    return lines


def draw_rtl(draw, xy, text, font, fill):
    """متن راست‌به‌چپ، راست‌چین از نقطه‌ی (x, y)."""
    x, y = xy
    draw.text((x, y), shape(text), font=font, fill=fill, anchor="ra")


def render(item, fonts):
    slug = item["slug"]
    title = item["title"]
    eyebrow = f"{item['article']} — {item['law']}"
    caption = item.get("caption", "")

    image = Image.new("RGB", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)

    # پس‌زمینه: طیف سرمه‌ای برند
    for y in range(HEIGHT):
        t = y / (HEIGHT - 1)
        color = tuple(round(top + (bottom - top) * t) for top, bottom in zip(NAVY_TOP, NAVY_BOTTOM))
        draw.line([(0, y), (WIDTH, y)], fill=color)

    pad = 76
    right = WIDTH - pad
    eyebrow_font, title_font, caption_font, footer_font = fonts

    # نوار طلایی برند
    draw.rounded_rectangle([(WIDTH - pad - 64, pad - 18), (WIDTH - pad, pad - 6)], 6, fill=GOLD_DIM)

    draw_rtl(draw, (right, pad + 8), eyebrow, eyebrow_font, GOLD)

    lines = wrap(draw, title, title_font, WIDTH - pad * 2, 3)
    y = pad + 72
    for line in lines:
        draw_rtl(draw, (right, y), line, title_font, WHITE)
        y += 86

    if caption:
        draw_rtl(draw, (right, y + 10), caption, caption_font, MUTED)

    # خط جداکننده و پانوشت
    draw.rectangle([(pad, HEIGHT - 120), (WIDTH - pad, HEIGHT - 117)], fill=(194, 160, 85))
    draw_rtl(draw, (right, HEIGHT - 100), "دفتر وکالت خلیلی — وکیل مشهد", footer_font, WHITE)
    draw.text((pad, HEIGHT - 100), "vakilkhalili.ir", font=footer_font, fill=GOLD, anchor="la")

    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f"{slug}.png"
    image.save(target, "PNG", optimize=True)
    print(f"✔ تصویر: {target.relative_to(ROOT)}")


def main():
    if not MANIFEST.exists():
        print("pending-images.json نیست؛ تصویری برای ساخت نیست.")
        return
    items = json.loads(MANIFEST.read_text(encoding="utf-8"))
    if not items:
        print("فهرست تصویرهای امروز خالی است.")
        return
    fonts = ensure_fonts()
    for item in items:
        target = OUT / f"{item['slug']}.png"
        if target.exists():
            print(f"· تصویر از قبل هست: {item['slug']}")
            continue
        render(item, fonts)


if __name__ == "__main__":
    main()
