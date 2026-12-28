#!/usr/bin/env node
/**
 * مرحله‌ی دوم خط تولید: بازبینی سه‌پاسه‌ی متن صفحه‌های منتشرشده.
 * پاس ۱ روی نسخه‌ی زنده (حدود ۱۰ دقیقه پس از انتشار) و پاس ۲ و ۳ روی نسخه‌ی
 * اصلاح‌شده‌ی همان اجرا انجام می‌شود؛ در هر پاس، ایرادها گزارش و اصلاح می‌شود و
 * ایرادهای پاس‌های پیشین برای راستی‌آزمایی به پاس بعدی داده می‌شود.
 * اجرا:  FREEMODEL_API_KEY=... node tools/daily-posts/review.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage, updateArticlesIndex, isoDate } from "./generate.mjs";
import { updateRelated } from "./related.mjs";
import { stripVkHtml } from "../obfuscate/codec.mjs";
import { obfuscatePages } from "../obfuscate/encode.mjs";
import { updateServiceDesk } from "./service-desk.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const SITE = "https://vakilkhalili.ir";
const API_BASE = process.env.FREEMODEL_BASE_URL || "https://freemodel.in/v1";
const MODEL = process.env.FREEMODEL_REVIEW_MODEL || "claude-haiku-5.5";
const KEY = process.env.FREEMODEL_API_KEY;
const LIVE = process.env.REVIEW_LIVE !== "off";
const PASSES = Number(process.env.REVIEW_PASSES || 2);

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));

const PUBLISHED_FILE = path.join(DIR, "published.json");
const REPORT_FILE = path.join(DIR, "review-report.json");

const REVIEW_SYSTEM = `تو سردبیر ارشد حقوقی و مسئول کنترل کیفیت وب‌سایت رسمی دفتر وکالت هاله خلیلی در مشهد هستی.
یک صفحه‌ی ماده‌ی قانونی به تو داده می‌شود: مشخصات ماده و متن کامل صفحه (استخراج‌شده از نسخه‌ی منتشرشده).

چه چیزهایی را سخت بررسی کن:
۱. دقت حقوقی (مهم‌ترین): متن یا مفاد ماده باید واقعاً متعلق به همان ماده‌ی همان قانون باشد؛ اگر متن ماده با موضوع اعلام‌شده نمی‌خواند یا از ماده‌ی دیگری آمده، حتماً بازنویسی کن. ادعای نقل مستقیم بدون اطمینان ممنوع است — به‌جای آن «مفاد ماده:» بنویس. رویه‌ی قضایی، تاریخ، شماره پرونده یا هر ادعای ساختگی ممنوع. اصطلاح‌های حقوقی باید درست به‌کار روند (مثلاً اجرائیه، اخطار، مرور زمان، قابل گذشت).
۲. زبان: هیچ کلمه یا حرف لاتین/انگلیسی در متن نباشد (به‌جز آدرس سایت و شماره‌ها)؛ ایموجی ممنوع؛ جمله‌های وعده‌دار («حتماً»، «قطعاً»، «معمولاً برنده») ممنوع؛ ذکر تعرفه و هزینه ممنوع؛ ادعای مشاوره‌ی قطعی ممنوع؛ نتیجه‌ی پرونده در مثال هرگز قطعی اعلام نشود.
۳. ساختار: سلب مسئولیت «آموزشی است و جایگزین مشاوره نیست» باید در صفحه باشد؛ پرسش‌های متداول باید با موضوع بخوانند و بی‌تکرار باشند؛ مثال باید ایرانی، واقع‌گرا، مشخص و مرتبط با همان ماده باشد و بی‌برند ساختگی باشد؛ اگر مثال کلی و بی‌جزئیات است یا فقط تکرار متن ماده است، آن را با یک نمونه‌ی روشن بازنویسی کن؛ تیتر و توضیح متا گویا، یکتا و بدون تکرار زائد.
۴. وضوح: جمله‌ها کوتاه (حداکثر ۲۰ کلمه)، بدون اصطلاح پیچیده‌ی بدون توضیح، بدون حاشیه.

خروجی: فقط یک شیء JSON معتبر و کامل:
{
  "verdict": "ok" یا "fix",
  "issues": ["هر ایراد یافت‌شده در یک جمله فارسی؛ اگر ایرادی نیست آرایه خالی"],
  "corrections": {
    "title": "...", "metaDescription": "...", "keywords": "...",
    "articleText": "...", "simple": ["..."], "exampleTitle": "...", "exampleText": "...",
    "points": ["..."], "faq": [{"q": "...", "a": "..."}], "cardSummary": "..."
  }
}

قاعده‌های corrections: فقط فیلدهایی را بگذار که واقعاً نیاز به اصلاح دارند و نسخه‌ی کامل و نهایی‌شان را بنویس؛ آرایه‌ها را کامل بده، نه فقط بخش تغییر یافته. اگر مشکلی نیست، شیء خالی بگذار و verdict را "ok" بگذار.
به‌یاد داشته باش: این صفحه در بازبینی‌های پیشین هم اصلاح شده؛ ایرادهای گزارش‌شده‌ی پیشین نباید تکرار شده باشند.`;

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
        if (html.includes(slug)) return stripVkHtml(html).slice(0, 7000);
      }
    } catch {
      // تلاش بعدی
    }
    await new Promise((resolve) => setTimeout(resolve, 20000));
  }
  return null;
}

function applyCorrections(post, corrections) {
  let merged = { ...post };
  let changed = false;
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
  return { merged, changed };
}

async function main() {
  if (!KEY) {
    console.error("خطا: FREEMODEL_API_KEY تنظیم نشده است.");
    process.exit(1);
  }

  const queue = readJson(path.join(DIR, "review-queue.json"), []);
  if (!Array.isArray(queue) || !queue.length) {
    console.log("مطلبی برای بازبینی نیست.");
    return;
  }

  const published = readJson(PUBLISHED_FILE, { posts: [] });
  const todayISO = isoDate(new Date());
  const report = [];

  for (const item of queue) {
    try {
      const postFile = path.join(DIR, "posts", `${item.slug}.json`);
      if (!fs.existsSync(postFile)) continue;
      let post = readJson(postFile, null);
      if (!post) continue;

      const localFile = path.join(ROOT, "ghanoon", `${item.slug}.html`);
      const liveText = LIVE ? await fetchLiveText(item.slug) : null;

      let fixedInAnyPass = false;
      const passLog = [];
      let priorIssues = [];

      for (let pass = 1; pass <= PASSES; pass += 1) {
        const pageText =
          pass === 1 && liveText
            ? liveText
            : fs.existsSync(localFile)
              ? stripVkHtml(fs.readFileSync(localFile, "utf8")).slice(0, 7000)
              : "";

        const passNote =
          pass === 1
            ? `این پاس ۱ از ${PASSES} است.`
            : `این پاس ${pass} از ${PASSES} است. ایرادهای گزارش‌شده در پاس‌های پیشین (باید برطرف شده باشند و تکرار نشده باشند):\n${priorIssues.length ? priorIssues.map((x) => `- ${x}`).join("\n") : "- ایرادی گزارش نشده بود."}`;

        const messages = [
          { role: "system", content: REVIEW_SYSTEM },
          {
            role: "user",
            content: `مشخصات ماده:
قانون: ${item.law}
ماده: ${item.article}
موضوع: ${item.topic}
تاریخ انتشار: ${item.publishDate}

${passNote}

متن صفحه:
${pageText}

بازبینی کن و فقط JSON بده.`,
          },
        ];

        let verdict = null;
        // تلاش مجدد برای خطاهای گذرای شبکه
        for (let attempt = 0; attempt < 2 && !verdict; attempt += 1) {
          if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 15000));
          const raw = await askModel(messages).catch((err) => {
            console.log(`  · خطای شبکه در پاس ${pass} (تلاش ${attempt + 1}): ${err.message}`);
            return null;
          });
          if (raw == null) continue;
          verdict = parseJsonLoose(raw);
          if (!verdict) {
            verdict = parseJsonLoose(
              await askModel([...messages.slice(0, -1), { role: "user", content: messages[1].content + "\n\nهشدار: پاسخ پیشین JSON نامعتبر بود؛ این‌بار JSON کامل و کوتاه‌تر بنویس." }]).catch(() => null)
            );
          }
        }
        if (!verdict || typeof verdict !== "object") {
          passLog.push({ pass, error: "پاسخ مدل معتبر نبود" });
          continue;
        }

        const issues = (verdict.issues || []).map((x) => String(x));
        priorIssues = [...priorIssues, ...issues];

        if (verdict.corrections && typeof verdict.corrections === "object" && verdict.verdict === "fix") {
          const { merged, changed } = applyCorrections(post, verdict.corrections);
          if (changed) {
            post = { ...merged, slug: item.slug };
            const html = renderPage(post, item, item.publishDate, item.dateFa, todayISO);
            fs.writeFileSync(localFile, html);
            writeJson(postFile, post);
            fixedInAnyPass = true;
            console.log(`✔ پاس ${pass} از ${PASSES} — اصلاح شد: ${item.slug}`);
          } else {
            console.log(`  پاس ${pass}: ایراد اعلام شد ولی اصلاحی قابل اعمال نبود.`);
          }
        } else {
          console.log(`✔ پاس ${pass}: بدون ایراد — ${item.slug}`);
        }
        passLog.push({ pass, issues });
      }

      if (fixedInAnyPass) {
        const entry = published.posts.find((p) => p.slug === item.slug);
        if (entry) {
          entry.title = post.title;
          entry.summary = post.cardSummary || entry.summary;
        }
        updateArticlesIndex(published.posts);
      }
      report.push({ slug: item.slug, passes: passLog, fixed: fixedInAnyPass });
    } catch (err) {
      console.error(`✖ ${item.slug}: ${err.message}`);
      report.push({ slug: item.slug, error: err.message });
    }
  }

  writeJson(PUBLISHED_FILE, published);
  writeJson(REPORT_FILE, { at: new Date().toISOString(), items: report });
  const fixedCount = report.filter((r) => r.fixed).length;
  updateServiceDesk();
  if (fixedCount) updateRelated();
  obfuscatePages();
  console.log(`بازبینی ${PASSES} پاسه تمام شد: ${fixedCount} مطلب اصلاح شد.`);
}

main();
