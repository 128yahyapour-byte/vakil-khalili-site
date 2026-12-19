#!/usr/bin/env python3
"""پردازش نهایی تصویرهای هنری: برش واترمارک، قاب برند و فشرده‌سازی وب.

هر فایل خام (art-raw) را به یک تصویر ۱۲۸۰×۷۲۰ برند‌شده تبدیل می‌کند:
ناحیه‌ی تصویرسازی در بالا (با برش حاشیه‌ی واترمارک) و نوار سرمه‌ای پایین با
تیتر فارسی مطلب (فونت وزیرمتن) و خط طلایی برند. خروجی: WebP + JPG فشرده.
اجرا:  python tools/daily-posts/finalize-art.py
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps, features

try:
    import arabic_reshaper
    from bidi.algorithm import get_display
except Exception:  # noqa: BLE001 — بدون شکل‌دهی هم تصویر ساخته می‌شود
    arabic_reshaper = None
    get_display = None

# Pillow با موتور raqm خودش چیدمان راست‌به‌چپ و اتصال حروف را انجام میدهد؛
# در آن حالت متن خام را میدهیم وگرنه دوبار برعکس میشود.
HAS_RAQM = features.check("raqm")

DIR = Path(__file__).resolve().parent
ROOT = DIR.parent.parent
MANIFEST = DIR / "art-manifest.json"
DONE = DIR / "art-done.json"
OUT = ROOT / "assets" / "img" / "ghanoon"
FONTS = DIR / "fonts"

FULL = (1280, 720)
ILLUS_H = 540
BAND_TOP = ILLUS_H
NAVY_BAND = (10, 21, 36)
GOLD = (194, 160, 85)
GOLD_LIGHT = (232, 217, 180)
MUTED = (214, 214, 208)
MAX_JPG_BYTES = 280_000
OFFICE = "دفتر وکالت خلیلی — وکیل مشهد"
SITE = "vakilkhalili.ir"


def shape(text):
    text = str(text)
    if HAS_RAQM:
        return text
    if arabic_reshaper and get_display:
        return get_display(arabic_reshaper.reshape(text))
    return text


def text_kwargs(has_raqm):
    return {"direction": "rtl", "language": "fa"} if has_raqm else {}


def font(name, size):
    try:
        return ImageFont.truetype(str(FONTS / f"Vazirmatn-{name}.ttf"), size)
    except Exception:  # noqa: BLE001
        return ImageFont.load_default()


def draw_rtl(draw, xy, text, fnt, fill):
    draw.text(xy, shape(text), font=fnt, fill=fill, anchor="ra", **text_kwargs(HAS_RAQM))


def clip_title(text, draw, fnt, max_w):
    original = str(text).strip()
    clipped = original
    while clipped and draw.textlength(shape(clipped), font=fnt, **text_kwargs(HAS_RAQM)) > max_w:
        clipped = clipped[:-1]
    return clipped + "…" if clipped != original else clipped


def process(slug, title):
    raw = OUT / f"{slug}-art-raw.png"
    if not raw.exists():
        return False
    im = Image.open(raw).convert("RGB")

    # حذف واترمارک گوشه‌ی پایین-راست پیش از برش
    w, h = im.size
    im = im.crop((0, 0, max(1, w - 64), max(1, h - 52)))

    canvas = Image.new("RGB", FULL, NAVY_BAND)
    illus = ImageOps.fit(im, (FULL[0], ILLUS_H), Image.LANCZOS)
    canvas.paste(illus, (0, 0))

    draw = ImageDraw.Draw(canvas)
    draw.rectangle([(0, BAND_TOP - 4), (FULL[0], BAND_TOP + 3)], fill=GOLD)

    title_font = font("Bold", 34)
    footer_font = font("Regular", 24)
    clipped = clip_title(title, draw, title_font, 1160)
    if clipped:
        draw_rtl(draw, (FULL[0] - 44, 578), clipped, title_font, GOLD_LIGHT)
    draw_rtl(draw, (FULL[0] - 44, 668), OFFICE, footer_font, MUTED)
    draw.text((44, 668), SITE, font=footer_font, fill=GOLD, anchor="la")

    webp = OUT / f"{slug}-art.webp"
    canvas.save(webp, "WEBP", quality=82, method=6)
    jpg = OUT / f"{slug}-art.jpg"
    quality = 84
    while quality >= 55:
        canvas.save(jpg, "JPEG", quality=quality, optimize=True, progressive=True)
        if jpg.stat().st_size <= MAX_JPG_BYTES:
            break
        quality -= 8
    raw.unlink()
    return True


def main():
    items = []
    if MANIFEST.exists():
        items = json.loads(MANIFEST.read_text(encoding="utf-8"))
    if not items:
        print("تصویر خامی برای پردازش نیست.")
        DONE.write_text("[]", encoding="utf-8")
        return
    OUT.mkdir(parents=True, exist_ok=True)
    done = [item["slug"] for item in items if process(item["slug"], item.get("title", ""))]
    DONE.write_text(json.dumps(done, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"پردازش تصویر تمام شد: {len(done)} از {len(items)}")


if __name__ == "__main__":
    main()
