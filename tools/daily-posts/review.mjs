#!/usr/bin/env node
/**
 * مرحله‌ی دوم خط تولید: بازبینی هوشمند صفحه‌های منتشرشده + طراحی تصویر اختصاصی.
 * حدود ۱۰ دقیقه پس از انتشار اجرا می‌شود؛ متن صفحه‌ی زنده را واکشی و بازبینی می‌کند،
 * ایرادها را اصلاح و صفحه را بازتولید می‌کند، و برای هر مطلب یک تصویر وکتور اختصاصی
 * بر پایه‌ی متن و مثال همان ماده سفارش می‌دهد (فایل خام ذخیره می‌شود؛ پردازش نهایی
 * با finalize-art.py و جای‌گذاری با patch-art.mjs انجام می‌شود).
 * اجرا:  FREEMODEL_API_KEY=... node tools/daily-posts/review.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage, updateArticlesIndex, isoDate } from "./generate.mjs";
import { makeArt } from "./art.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const SITE = "https://vakilkhalili.ir";
const API_BASE = process.env.FREEMODEL_BASE_URL || "https://freemodel.in/v1";
const MODEL = process.env.FREEMODEL_REVIEW_MODEL || "claude-haiku-5.5";
const KEY = process.env.FREEMODEL_API_KEY;
const LIVE = process.env.REVIEW_LIVE !== "off";

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));

const PUBLISHED_FILE = path.join(DIR, "published.json");
const ART_MANIFEST = path.join(DIR, "art-manifest.json");

const REVIEW_SYSTEM = `تو سردبیر ارشد حقوقی و مسئول کنترل کیفیت وب‌سایت رسمی دفتر وکالت هاله خلیلی در مشهد هستی.
یک صفحه‌ی تازه‌منتشرشده به تو داده می‌شود: مشخصات ماده‌ی قانونی و متن کامل صفحه (استخراج‌شده از نسخه‌ی زنده).

چه چیزهایی را سخت بررسی کن:
۱. دقت حقوقی: متن یا مفاد ماده نباید از ماده‌ی دیگری باشد؛ شماره و نام قانون باید همان داده‌شده باشد؛ ادعای نقل مستقیم بدون اطمینان ممنوع است؛ رویه‌ی قضایی، تاریخ یا شماره‌ی ساختگی نباید وجود داشته باشد.
۲. زبان: هیچ کلمه یا حرف لاتین/انگلیسی در متن نباشد (به‌جز آدرس سایت و شماره‌ها)؛ ایموجی ممنوع؛ جمله‌های وعده‌دار مثل «حتماً می‌برید» یا «قطعاً» ممنوع؛ ذکر تعرفه و هزینه ممنوع؛ ادعای مشاوره‌ی قطعی ممنوع.
۳. ساختار: سلب مسئولیت «آموزشی است و جایگزین مشاوره نیست» باید در صفحه باشد؛ پرسش‌های متداول باید با موضوع بخوانند؛ مثال باید ایرانی، واقع‌گرا و بدون برند ساختگی باشد.
۴. سئو: تیتر و توضیح متا باید گویا، یکتا و بدون تکرار زائد باشند.

خروجی: فقط یک شیء JSON معتبر و کامل:
{
  "verdict": "ok" یا "fix",
  "issues": ["هر ایراد یافت‌شده در یک جمله فارسی"],
  "corrections": {
    "title": "...", "metaDescription": "...", "keywords": "...",
    "articleText": "...", "simple": ["..."], "exampleTitle": "...", "exampleText": "...",
    "points": ["..."], "faq": [{"q": "...", "a": "..."}], "cardSummary": "..."
  },
  "artPrompt": "...",
  "artCaption": "..."
}

قاعده‌های corrections: فقط فیلدهایی را بگذار که واقعاً نیاز به اصلاح دارند و نسخه‌ی کامل و نهایی‌شان را بنویس؛ اگر مشکلی نیست، شیء خالی بگذار و verdict را "ok" بگذار. آرایه‌ها را کامل بده، نه فقط بخش تغییر یافته.
artPrompt: موضوع اصلی یک تصویر در یک جمله‌ی انگلیسی (۱۵ تا ۳۵ کلمه) که دقیقاً متناسب با موضوع و مثال همین ماده باشد — یک صحنه‌ی نمادین حقوقی یا زندگی روزمره‌ی ایرانی. سبک را در آن ننویس؛ سبک جداگانه اضافه می‌شود. بدون هیچ متن یا حرف در تصویر.
artCaption: یک عبارت فارسی کوتاه (حداکثر ۸ کلمه) برای زیر تصویر.`;

function stripHtml(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#?\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseJsonLoose(text) {
  const match = String(text).match(/\{[\s\S]*\}/);
  const raw = match ? match[0] : text;
  try {
    return JSON.parse(raw.replace(/^```(?:json)?|```$/gm, "").trim());
  } catch {
    return null;
  }
}

async function askModel(messages, jsonMode = true) {
  const body = { model: MODEL, messages, temperature: 0.2, max_tokens: 5000 };
  if (jsonMode) body.response_format = { type: "json_object" };
  const res = await fetch(`${API_BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
    body: JSON.stringify(body),
  });
  if (res.status === 400 && jsonMode) return askModel(messages, false);
  if (!res.ok) throw new Error(`FreeModel ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

async function fetchLiveText(slug) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(`${SITE}/ghanoon/${slug}.html`, {
        headers: { "cache-control": "no-cache" },
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        const html = await res.text();
        if (html.includes(slug)) return stripHtml(html).slice(0, 7000);
      }
    } catch {
      // تلاش بعدی
    }
    await new Promise((resolve) => setTimeout(resolve, 20000));
  }
  return null;
}

async function downloadArt(url, rawPath) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
    if (!res.ok) return false;
    const type = res.headers.get("content-type") || "";
    if (!type.startsWith("image/")) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 20000) return false;
    fs.writeFileSync(rawPath, buf);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  if (!KEY) {
    console.error("خطا: FREEMODEL_API_KEY تنظیم نشده است.");
    process.exit(1);
  }

  const queue = readJson(path.join(DIR, "review-queue.json"), []);
  if (!Array.isArray(queue) || !queue.length) {
    console.log("مطلبی برای بازبینی نیست.");
    writeJson(ART_MANIFEST, []);
    return;
  }

  const published = readJson(PUBLISHED_FILE, { posts: [] });
  const todayISO = isoDate(new Date());
  const artManifest = [];
  let fixedCount = 0;
  let okCount = 0;

  for (const item of queue) {
    try {
      const postFile = path.join(DIR, "posts", `${item.slug}.json`);
      if (!fs.existsSync(postFile)) continue;
      const post = readJson(postFile, null);
      if (!post) continue;

      // حالت فقط-تصویر: بدون بازبینی متن، برای مطلب‌هایی که متنشان تأیید شده است
      if (process.env.ART_ONLY === "1") {
        const rawPath = path.join(ROOT, "assets", "img", "ghanoon", `${item.slug}-art-raw.png`);
        const art = await makeArt({
          subject: post.topic || item.topic || post.title,
          articleText: post.articleText || "",
          exampleText: post.exampleText || "",
          rawPath,
        });
        if (art.ok) {
          artManifest.push({ slug: item.slug, title: post.title, caption: post.artCaption || post.title, score: art.score });
          console.log(`✔ تصویر هنری (${art.score}/۱۰): ${item.slug} — ${art.notes}`);
        } else {
          console.error(`✖ تصویر ${item.slug} ساخته نشد؛ تصویر اولیه می‌ماند.`);
        }
        continue;
      }

      const liveText = LIVE ? await fetchLiveText(item.slug) : null;
      const localFile = path.join(ROOT, "ghanoon", `${item.slug}.html`);
      const pageText = liveText || (fs.existsSync(localFile) ? stripHtml(fs.readFileSync(localFile, "utf8")).slice(0, 7000) : "");

      const messages = [
        { role: "system", content: REVIEW_SYSTEM },
        {
          role: "user",
          content: `مشخصات ماده:
قانون: ${item.law}
ماده: ${item.article}
موضوع: ${item.topic}
تاریخ انتشار: ${item.publishDate}

متن صفحه:
${pageText}

بازبینی کن و فقط JSON بده.`,
        },
      ];

      let verdict = parseJsonLoose(await askModel(messages));
      if (!verdict) {
        verdict = parseJsonLoose(
          await askModel([...messages.slice(0, -1), { role: "user", content: messages[1].content + "\n\nهشدار: پاسخ پیشین JSON نامعتبر بود؛ این‌بار JSON کامل و کوتاه‌تر بنویس." }])
        );
      }
      if (!verdict || typeof verdict !== "object") {
        console.error(`✖ بازبینی ${item.slug}: پاسخ مدل JSON معتبر نبود؛ بدون تغییر می‌ماند.`);
        continue;
      }

      for (const issue of verdict.issues || []) console.log(`  • ${item.slug}: ${issue}`);

      let merged = post;
      let changed = false;
      const corrections = verdict.corrections && typeof verdict.corrections === "object" ? verdict.corrections : {};
      for (const key of ["title", "metaDescription", "keywords", "articleText", "cardSummary", "exampleTitle", "exampleText"]) {
        const value = corrections[key];
        if (typeof value === "string" && value.trim() && value.trim() !== post[key]) {
          merged[key] = value.trim();
          changed = true;
        }
      }
      for (const key of ["simple", "points"]) {
        const value = corrections[key];
        if (Array.isArray(value) && value.length) {
          const clean = value.map((x) => String(x).trim()).filter(Boolean);
          if (clean.length && JSON.stringify(clean) !== JSON.stringify(post[key])) {
            merged[key] = clean;
            changed = true;
          }
        }
      }
      if (Array.isArray(corrections.faq) && corrections.faq.length >= 2 && corrections.faq.every((e) => e && typeof e.q === "string" && typeof e.a === "string")) {
        if (JSON.stringify(corrections.faq) !== JSON.stringify(post.faq)) {
          merged.faq = corrections.faq;
          changed = true;
        }
      }

      if (changed && verdict.verdict === "fix") {
        merged = { ...merged, slug: item.slug };
        const html = renderPage(merged, item, item.publishDate, item.dateFa, todayISO);
        fs.writeFileSync(path.join(ROOT, "ghanoon", `${item.slug}.html`), html);
        writeJson(postFile, merged);
        const entry = published.posts.find((p) => p.slug === item.slug);
        if (entry) {
          entry.title = merged.title;
          entry.summary = merged.cardSummary || entry.summary;
        }
        fixedCount += 1;
        console.log(`✔ اصلاح شد: ${item.slug}`);
      } else {
        merged = { ...merged, slug: item.slug };
        okCount += 1;
        console.log(`✔ بدون ایراد: ${item.slug}`);
      }

      // تصویر اختصاصی بر پایه‌ی متن منتشرشده: صحنه → چند کاندید → داوری بینایی → بهترین
      const rawPath = path.join(ROOT, "assets", "img", "ghanoon", `${item.slug}-art-raw.png`);
      const art = await makeArt({
        slug: item.slug,
        subject:
          typeof verdict.artPrompt === "string" && verdict.artPrompt.trim().length > 20
            ? verdict.artPrompt.trim()
            : `${item.topic} — ${item.article} ${item.law}`,
        articleText: merged.articleText || "",
        exampleText: merged.exampleText || "",
        rawPath,
      });
      if (art.ok) {
        artManifest.push({
          slug: item.slug,
          title: merged.title,
          caption: (typeof verdict.artCaption === "string" && verdict.artCaption.trim()) || merged.title,
          score: art.score,
        });
        console.log(`✔ تصویر هنری (${art.score}/۱۰): ${item.slug} — ${art.notes}`);
      } else {
        console.error(`✖ تصویر ${item.slug} ساخته نشد؛ تصویر اولیه می‌ماند.`);
      }
    } catch (err) {
      console.error(`✖ ${item.slug}: ${err.message}`);
    }
  }

  writeJson(ART_MANIFEST, artManifest);
  writeJson(PUBLISHED_FILE, published);
  if (fixedCount) updateArticlesIndex(published.posts);
  console.log(`بازبینی تمام شد: ${fixedCount} اصلاح، ${okCount} بدون ایراد، ${artManifest.length} تصویر هنری.`);
}

main();
