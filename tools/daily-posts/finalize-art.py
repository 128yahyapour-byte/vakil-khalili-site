#!/usr/bin/env python3
"""تبدیل تصویرهای خام هنری به فرمت وب: برش به ۱۲۸۰×۷۲۰، WebP و JPG فشرده.

فهرست کارها را از art-manifest.json می‌خواند، هر فایل خام را به
assets/img/ghanoon/<slug>-art.webp و <slug>-art.jpg تبدیل می‌کند و فایل خام را حذف می‌کند.
اجرا:  python tools/daily-posts/finalize-art.py
"""
import json
from pathlib import Path

from PIL import Image, ImageOps

DIR = Path(__file__).resolve().parent
ROOT = DIR.parent.parent
MANIFEST = DIR / "art-manifest.json"
DONE = DIR / "art-done.json"
OUT = ROOT / "assets" / "img" / "ghanoon"
TARGET = (1280, 720)
MAX_JPG_BYTES = 280_000


def process(slug):
    raw = OUT / f"{slug}-art-raw.png"
    if not raw.exists():
        return False
    im = Image.open(raw).convert("RGB")
    im = ImageOps.fit(im, TARGET, Image.LANCZOS)
    im.save(OUT / f"{slug}-art.webp", "WEBP", quality=82, method=6)
    quality = 84
    jpg = OUT / f"{slug}-art.jpg"
    while quality >= 55:
        im.save(jpg, "JPEG", quality=quality, optimize=True, progressive=True)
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
    done = [item["slug"] for item in items if process(item["slug"])]
    DONE.write_text(json.dumps(done, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"پردازش تصویر تمام شد: {len(done)} از {len(items)}")


if __name__ == "__main__":
    main()
