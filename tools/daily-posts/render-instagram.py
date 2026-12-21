#!/usr/bin/env python3
"""ساخت اسلایدهای کاروسل اینستاگرام برای مطلب‌های ماده‌ی قانونی.

برای هر مطلب از tools/daily-posts/posts/<slug>.json تا ۱۰ اسلاید ۱۰۸۰×۱۳۵۰
(JPEG) در assets/img/instagram/<slug>-01.jpg ... می‌سازد و فهرستشان را در
tools/daily-posts/instagram-pending.json می‌نویسد تا instagram.mjs با
Instagram Graph API به‌صورت کاروسل منتشر کند.
اجرا:
  python tools/daily-posts/render-instagram.py                    # تا ۳ مطلبِ منتشرنشده، قدیمی‌ترین اول
  INSTAGRAM_SLUGS=qm-1133-talaq,qma-690-tasarruf python tools/daily-posts/render-instagram.py
  INSTAGRAM_DATE=2026-12-21 python tools/daily-posts/render-instagram.py
  INSTAGRAM_MAX=10 python tools/daily-posts/render-instagram.py   # سقف بیشتر برای یک اجرا
"""
import json
import os
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

DIR = Path(__file__).resolve().parent
ROOT = DIR.parent.parent
POSTS = DIR / "posts"
OUT = ROOT / "assets" / "img" / "instagram"
FONTS = DIR / "fonts"
PENDING = DIR / "instagram-pending.json"

FONT_URLS = {
    "bold": "https://raw.githubusercontent.com/rastikerdar/vazirmatn/master/fonts/ttf/Vazirmatn-Bold.ttf",
    "regular": "https://raw.githubusercontent.com/rastikerdar/vazirmatn/master/fonts/ttf/Vazirmatn-Regular.ttf",
}

WIDTH, HEIGHT = 1080, 1350
PAD = 68
RIGHT = WIDTH - PAD
MAX_W = WIDTH - PAD * 2
MAX_SLIDES = 10

LABEL_Y = 92
RULE_Y = 150
CONTENT_TOP = 206
CONTENT_BOTTOM = 1182
FOOTER_RULE_Y = 1222
FOOTER_Y = 1244

NAVY_TOP = (12, 27, 46)
NAVY_BOTTOM = (18, 40, 63)
GOLD = (217, 190, 133)
GOLD_DIM = (168, 129, 59)
GOLD_LINE = (194, 160, 85)
WHITE = (250, 249, 246)
MUTED = (180, 192, 206)

FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
_font_cache = {}


def ensure_fonts():
    FONTS.mkdir(parents=True, exist_ok=True)
    for name, url in FONT_URLS.items():
        target = FONTS / f"Vazirmatn-{name.capitalize()}.ttf"
        if not target.exists():
            urllib.request.urlretrieve(url, target)


def font(kind, size):
    key = (kind, int(size))
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(str(FONTS / f"Vazirmatn-{kind.capitalize()}.ttf"), key[1])
    return _font_cache[key]


def shape(text):
    """چیدمان درست حروف فارسی برای رسم در Pillow."""
    try:
        import arabic_reshaper
        from bidi.algorithm import get_display

        return get_display(arabic_reshaper.reshape(str(text)))
    except Exception:
        return str(text)


def draw_rtl(draw, xy, text, fnt, fill):
    """متن راست‌به‌چپ، راست‌چین از نقطه‌ی (x, y)."""
    x, y = xy
    draw.text((x, y), shape(text), font=fnt, fill=fill, anchor="ra")


def wrap_lines(draw, text, fnt, max_w):
    words = str(text).split()
    lines, line = [], []
    for word in words:
        trial = " ".join(line + [word])
        if not line or draw.textlength(shape(trial), font=fnt) <= max_w:
            line.append(word)
        else:
            lines.append(" ".join(line))
            line = [word]
    if line:
        lines.append(" ".join(line))
    return lines or [""]


def clamp_lines(lines, limit):
    if len(lines) <= limit:
        return lines
    kept = lines[:limit]
    kept[-1] = kept[-1].rstrip("،؛, ") + "…"
    return kept


def fa(value):
    return str(value).translate(FA_DIGITS)


def sizes(scale):
    def px(v):
        return max(14, int(round(v * scale)))

    return {
        "eyebrow": px(34),
        "label": px(32),
        "counter": px(30),
        "footer": px(28),
        "cover_title": px(64),
        "cover_title_lh": px(92),
        "cover_summary": px(40),
        "cover_summary_lh": px(76),
        "heading": px(46),
        "heading_lh": px(66),
        "heading_gap": px(24),
        "body": px(40),
        "body_lh": px(74),
        "bullet_gap": px(18),
        "cta_title": px(50),
        "cta_title_lh": px(74),
        "cta_body": px(38),
        "cta_body_lh": px(64),
        "url": px(60),
        "note": px(28),
        "note_lh": px(48),
    }


def new_canvas():
    image = Image.new("RGB", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)
    # پس‌زمینه: طیف سرمه‌ای برند
    for y in range(HEIGHT):
        t = y / (HEIGHT - 1)
        color = tuple(round(top + (bottom - top) * t) for top, bottom in zip(NAVY_TOP, NAVY_BOTTOM))
        draw.line([(0, y), (WIDTH, y)], fill=color)
    return image, draw


# ---------- چیدمان اسلایدها ----------


def paginate(draw, blocks, fnt, max_w, lh, gap, top, bottom, bullets=False):
    """بلوک‌های متن را بر پایه‌ی ارتفاع در دسترس به صفحه‌ها می‌شکند.

    هر صفحه فهرستی از (خط، نشانگر_بولت) است؛ نشانگر فقط روی خط اول هر بولت است.
    """
    pages, page = [], []
    y = top
    for block in blocks:
        lines = wrap_lines(draw, block, fnt, max_w)
        if page and y > top:
            if y + gap + lh > bottom:
                pages.append(page)
                page, y = [], top
            else:
                y += gap
        for index, line in enumerate(lines):
            if page and y + lh > bottom:
                pages.append(page)
                page, y = [], top
            page.append((line, bullets and index == 0))
            y += lh
    if page:
        pages.append(page)
    return pages


def build_plan(draw, post, S):
    slides = []

    eyebrow = f"{post.get('article', '')} — {post.get('law', '')}".strip(" —")
    title = str(post.get("title") or "").strip()
    summary = str(post.get("cardSummary") or post.get("metaDescription") or "").strip()

    # تیتر و خلاصه باید بالای راهنمای «ورق بزنید» تمام شوند (hint_y = 1146).
    hint_top = FOOTER_RULE_Y - 76
    title_lines = clamp_lines(wrap_lines(draw, title, font("bold", S["cover_title"]), MAX_W), 3)
    title_y = 262 + len(title_lines) * S["cover_title_lh"]
    room = max(0, (hint_top - title_y - 28) // S["cover_summary_lh"])
    summary = (
        clamp_lines(wrap_lines(draw, summary, font("regular", S["cover_summary"]), MAX_W), min(4, room))
        if summary and room
        else []
    )
    slides.append({"type": "cover", "eyebrow": eyebrow, "title": title_lines, "summary": summary})

    sections = []
    simple = [str(p).strip() for p in (post.get("simple") or []) if str(p).strip()]
    if simple:
        sections.append(
            {
                "label": "توضیح به زبان ساده",
                "heading": "این ماده در عمل چه معنایی دارد؟",
                "blocks": simple,
                "bullets": False,
            }
        )
    example = str(post.get("exampleText") or "").strip()
    if example:
        sections.append(
            {
                "label": "مثال واقعی",
                "heading": str(post.get("exampleTitle") or "یک نمونه‌ی واقعی").strip(),
                "blocks": [example],
                "bullets": False,
            }
        )
    points = [str(p).strip() for p in (post.get("points") or []) if str(p).strip()]
    if points:
        sections.append(
            {
                "label": "نکته‌های عملی",
                "heading": "پیش از اقدام این‌ها را بدانید",
                "blocks": points,
                "bullets": True,
            }
        )

    for section in sections:
        heading_lines = clamp_lines(wrap_lines(draw, section["heading"], font("bold", S["heading"]), MAX_W), 2)
        top = CONTENT_TOP + len(heading_lines) * S["heading_lh"] + S["heading_gap"]
        max_w = MAX_W - (38 if section["bullets"] else 0)
        pages = paginate(
            draw,
            section["blocks"],
            font("regular", S["body"]),
            max_w,
            S["body_lh"],
            S["bullet_gap"],
            top,
            CONTENT_BOTTOM,
            section["bullets"],
        )
        for items in pages:
            slides.append(
                {
                    "type": "body",
                    "label": section["label"],
                    "heading": heading_lines,
                    "items": items,
                    "bullets": section["bullets"],
                }
            )

    slides.append(
        {
            "type": "cta",
            "heading": f"راهنمای کامل {post.get('article', '')} {post.get('law', '')}".strip(),
            "title": title,
        }
    )
    return slides


def choose_plan(draw, post):
    """اگر اسلایدها از سقف کاروسل بیشتر شد، با قلم کوچک‌تر دوباره می‌چیند."""
    plan, S = [], sizes(1.0)
    for scale in (1.0, 0.92, 0.84, 0.76):
        S = sizes(scale)
        plan = build_plan(draw, post, S)
        if len(plan) <= MAX_SLIDES:
            break
    if len(plan) > MAX_SLIDES:
        body = [slide for slide in plan if slide["type"] == "body"][: MAX_SLIDES - 2]
        plan = [plan[0]] + body + [plan[-1]]
    return plan, S


# ---------- رسم ----------


def draw_header(draw, S, label, number, total):
    draw.rounded_rectangle([(WIDTH - PAD - 64, 46), (WIDTH - PAD, 58)], 6, fill=GOLD_DIM)
    if label:
        draw_rtl(draw, (RIGHT, LABEL_Y), label, font("bold", S["label"]), GOLD)
    if number:
        draw.text(
            (PAD, LABEL_Y),
            shape(f"{fa(number)} از {fa(total)}"),
            font=font("regular", S["counter"]),
            fill=GOLD_DIM,
            anchor="la",
        )
    draw.rectangle([(RIGHT - 120, RULE_Y), (RIGHT, RULE_Y + 4)], fill=GOLD_DIM)


def draw_footer(draw, S):
    footer_font = font("regular", S["footer"])
    draw.rectangle([(PAD, FOOTER_RULE_Y), (WIDTH - PAD, FOOTER_RULE_Y + 3)], fill=GOLD_LINE)
    draw_rtl(draw, (RIGHT, FOOTER_Y), "دفتر وکالت خلیلی — وکیل مشهد", footer_font, WHITE)
    draw.text((PAD, FOOTER_Y), "vakilkhalili.ir", font=footer_font, fill=GOLD, anchor="la")


def draw_cover(draw, slide, S, number, total):
    draw_header(draw, S, slide["eyebrow"], number, total)
    title_font = font("bold", S["cover_title"])
    y = 262
    for line in slide["title"]:
        draw_rtl(draw, (RIGHT, y), line, title_font, WHITE)
        y += S["cover_title_lh"]
    if slide["summary"]:
        y += 28
        summary_font = font("regular", S["cover_summary"])
        for line in slide["summary"]:
            draw_rtl(draw, (RIGHT, y), line, summary_font, MUTED)
            y += S["cover_summary_lh"]

    # راهنمای ورق زدن با فلش رو به چپ
    hint_font = font("bold", S["label"])
    hint_y = FOOTER_RULE_Y - 76
    draw_rtl(draw, (RIGHT, hint_y), "ورق بزنید", hint_font, GOLD)
    hint_w = draw.textlength(shape("ورق بزنید"), font=hint_font)
    tip_x = RIGHT - hint_w - 52
    axis_y = hint_y + round(S["label"] * 0.55)
    draw.line([(tip_x + 34, axis_y), (tip_x, axis_y)], fill=GOLD, width=4)
    draw.line([(tip_x, axis_y), (tip_x + 14, axis_y - 12)], fill=GOLD, width=4)
    draw.line([(tip_x, axis_y), (tip_x + 14, axis_y + 12)], fill=GOLD, width=4)
    draw_footer(draw, S)


def draw_body(draw, slide, S, number, total):
    draw_header(draw, S, slide["label"], number, total)
    y = CONTENT_TOP
    heading_font = font("bold", S["heading"])
    for line in slide["heading"]:
        draw_rtl(draw, (RIGHT, y), line, heading_font, WHITE)
        y += S["heading_lh"]
    y += S["heading_gap"]
    body_font = font("regular", S["body"])
    indent = 38 if slide.get("bullets") else 0
    for text, marker in slide["items"]:
        if marker:
            cx = RIGHT - 10
            cy = y + round(S["body"] * 0.56)
            draw.ellipse([(cx - 7, cy - 7), (cx + 7, cy + 7)], fill=GOLD)
        draw_rtl(draw, (RIGHT - indent, y), text, body_font, WHITE)
        y += S["body_lh"]
    draw_footer(draw, S)


def draw_cta(draw, slide, S, number, total):
    draw_header(draw, S, "مطالعه‌ی کامل", number, total)
    heading_font = font("bold", S["cta_title"])
    y = 250
    for line in clamp_lines(wrap_lines(draw, slide["heading"], heading_font, MAX_W), 3):
        draw_rtl(draw, (RIGHT, y), line, heading_font, WHITE)
        y += S["cta_title_lh"]
    body_font = font("regular", S["cta_body"])
    y += 22
    for line in clamp_lines(wrap_lines(draw, slide["title"], body_font, MAX_W), 3):
        draw_rtl(draw, (RIGHT, y), line, body_font, MUTED)
        y += S["cta_body_lh"]

    y += 70
    draw.text((WIDTH / 2, y), "vakilkhalili.ir", font=font("bold", S["url"]), fill=GOLD, anchor="ma")
    y += S["url"] + 34
    for line in ["لینک صفحه در بایو اینستاگرام", "تماس با دفتر: ۰۹۱۵-۱۱۹-۵۱۹۷"]:
        draw_rtl(draw, (RIGHT, y), line, body_font, WHITE)
        y += S["cta_body_lh"]

    note_font = font("regular", S["note"])
    note_y = FOOTER_RULE_Y - 104
    note = "این مطلب آموزشی است و جایگزین مشاوره‌ی حقوقی درباره‌ی پرونده‌ی شما نیست."
    for line in clamp_lines(wrap_lines(draw, note, note_font, MAX_W), 2):
        draw_rtl(draw, (RIGHT, note_y), line, note_font, MUTED)
        note_y += S["note_lh"]
    draw_footer(draw, S)


def render(post):
    slug = post["slug"]
    _, scratch = new_canvas()
    plan, S = choose_plan(scratch, post)
    total = len(plan)

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob(f"{slug}-*.jpg"):
        old.unlink()

    images = []
    for number, slide in enumerate(plan, start=1):
        image, draw = new_canvas()
        if slide["type"] == "cover":
            draw_cover(draw, slide, S, number, total)
        elif slide["type"] == "body":
            draw_body(draw, slide, S, number, total)
        else:
            draw_cta(draw, slide, S, number, total)
        target = OUT / f"{slug}-{number:02d}.jpg"
        image.save(target, "JPEG", quality=88, subsampling=0, optimize=True)
        images.append(f"assets/img/instagram/{slug}-{number:02d}.jpg")
    return images


def tehran_today():
    try:
        from zoneinfo import ZoneInfo

        return datetime.now(ZoneInfo("Asia/Tehran")).date().isoformat()
    except Exception:
        return (datetime.now(timezone.utc) + timedelta(hours=3, minutes=30)).date().isoformat()


def select_posts():
    raw = os.environ.get("INSTAGRAM_SLUGS", "").replace(" ", ",")
    slugs = [s.strip() for s in raw.split(",") if s.strip()]
    date = os.environ.get("INSTAGRAM_DATE", "").strip()
    try:
        max_posts = max(1, int(os.environ.get("INSTAGRAM_MAX", "3")))
    except ValueError:
        max_posts = 3
    posts = []
    if slugs:
        for slug in slugs:
            file = POSTS / f"{slug}.json"
            if file.exists():
                posts.append(json.loads(file.read_text(encoding="utf-8")))
            else:
                print(f"✖ JSON مطلب نیست: {slug}")
        return posts
    if date:
        for file in sorted(POSTS.glob("*.json")):
            post = json.loads(file.read_text(encoding="utf-8"))
            if (post.get("publishDate") or "") == date:
                posts.append(post)
        print(f"مطلب‌های {date}: {len(posts)}")
        return posts
    # حالت خودکار: هر مطلبِ منتشرنشده در اینستاگرام، قدیمی‌ترین اول؛
    # با سقف روزانه (INSTAGRAM_MAX، پیش‌فرض ۳) تا در اجرای پرظرفیت سیل نشود.
    try:
        published_data = json.loads(
            (DIR / "instagram-published.json").read_text(encoding="utf-8")
        )
        done = {p.get("slug") for p in published_data.get("posts", []) if isinstance(p, dict)}
    except Exception:
        done = set()
    for file in sorted(POSTS.glob("*.json")):
        post = json.loads(file.read_text(encoding="utf-8"))
        if post.get("slug") in done:
            continue
        posts.append(post)
    posts.sort(key=lambda p: (p.get("publishDate") or "", p.get("slug") or ""))
    if len(posts) > max_posts:
        posts = posts[:max_posts]
    print(f"صف انتشار اینستاگرام: {len(posts)} مطلب (سقف روزانه: {max_posts})")
    return posts


def main():
    ensure_fonts()
    posts = select_posts()
    if not posts:
        print("مطلبی برای اسلاید اینستاگرام نبود؛ instagram-pending.json خالی شد.")
        PENDING.write_text("[]\n", encoding="utf-8")
        return
    published_file = DIR / "instagram-published.json"
    done = set()
    try:
        published = json.loads(published_file.read_text(encoding="utf-8"))
        done = {p.get("slug") for p in published.get("posts", []) if isinstance(p, dict)}
    except Exception:
        done = set()
    pending = []
    for post in posts:
        if post["slug"] in done:
            print(f"· {post['slug']} قبلاً در اینستاگرام منتشر شده؛ رد شد.")
            continue
        images = render(post)
        pending.append(
            {
                "slug": post["slug"],
                "title": post.get("title", ""),
                "article": post.get("article", ""),
                "law": post.get("law", ""),
                "date": post.get("publishDate", ""),
                "images": images,
            }
        )
        print(f"✔ {post['slug']} — {len(images)} اسلاید")
    PENDING.write_text(json.dumps(pending, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
