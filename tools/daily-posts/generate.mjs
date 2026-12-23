#!/usr/bin/env node
/**
 * تولید مطلب روزانه‌ی ماده‌های قانونی سایت vakilkhalili.ir
 * برای هر ماده‌ی بعدیِ صف، یک صفحه‌ی HTML با ساختار سایت + کارت فهرست + نقشه‌ی سایت ساخته می‌شود.
 * تصویر هر مطلب جداگانه با render-image.py ساخته می‌شود.
 * اجرا:  FREEMODEL_API_KEY=... node tools/daily-posts/generate.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { updateRelated } from "./related.mjs";
import { updateArchive } from "./archive.mjs";
import { updateSearchIndex } from "./search-index.mjs";
import { updateServiceDesk, GHANOON_FALLBACK } from "./service-desk.mjs";
import { obfuscatePages } from "../obfuscate/encode.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const SITE = "https://vakilkhalili.ir";
const API_BASE = process.env.FREEMODEL_BASE_URL || "https://freemodel.in/v1";
const MODEL = process.env.FREEMODEL_MODEL || "deepseek-v4.1-flash-1017";
const FALLBACK_MODEL = process.env.FREEMODEL_FALLBACK_MODEL || "claude-haiku-5.5";
/** تعداد ماده‌های این اجرا: «all» یعنی همه‌ی صف (بدون سقف روزانه)؛ پیش‌فرض همه. */
const COUNT_RAW = String(process.env.POSTS_PER_DAY ?? "all").trim().toLowerCase();
const COUNT = COUNT_RAW === "all" ? Number.MAX_SAFE_INTEGER : Number(COUNT_RAW || 0);
const MIN_QUEUE = Number(process.env.MIN_QUEUE_REMAINING || 6);
const REFILL_COUNT = Number(process.env.QUEUE_REFILL || 12);
/** اندازه‌ی هدف صف؛ با این متغیر صف تا همین تعداد ماده پر می‌شود (۰ = خاموش). */
const QUEUE_TARGET = Number(process.env.QUEUE_TARGET || 0);
const KEY = process.env.FREEMODEL_API_KEY;

const QUEUE_FILE = path.join(DIR, "queue.json");
const QUEUE_DATA = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8"));
const QUEUE = QUEUE_DATA.items;
const PUBLISHED_FILE = path.join(DIR, "published.json");
const PENDING_IMAGES = path.join(DIR, "pending-images.json");

const readJson = (file, fallback) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;

const published = readJson(PUBLISHED_FILE, { posts: [] });

export const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const faDate = (date) =>
  new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "long" }).format(date);

export const isoDate = (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(date);

export const CATEGORY = {
  khanevadeh: { label: "خانواده", guide: { href: "vakil-khanevadeh-mashhad.html", title: "وکیل خانواده در مشهد" } },
  keifari: { label: "کیفری", guide: { href: "vakil-keifari-mashhad.html", title: "وکیل کیفری در مشهد" } },
  hoghoghi: { label: "حقوقی و قراردادها", guide: { href: "vakil-hoghoghi-mashhad.html", title: "وکیل حقوقی و قراردادها در مشهد" } },
  melki: { label: "ملکی و ثبتی", guide: { href: "vakil-melki-mashhad.html", title: "وکیل ملکی و ثبتی در مشهد" } },
};

/* ---------- پرسش از مدل ---------- */

const SYSTEM = `تو «ویراستار محتوای حقوقی» وب‌سایت رسمی دفتر وکالت هاله خلیلی در مشهد هستی؛ حقوقدانی با تجربه‌ی طولانی در وکالت عملی که برای مردم عادی مطلب آموزشی می‌نویسد.

مخاطب: شهروندی بدون دانش حقوقی که با یک مسئله‌ی واقعی (چک برگشتی، مهریه، اجاره‌نامه شفاهی و مانند آن) به سایت آمده و پاسخ روشن و عملی می‌خواهد.

قاعده‌های نگارش:
۱. فارسی روان و محاوره‌ای محترمانه؛ جمله‌های کوتاه (حداکثر ۲۰ کلمه).
۲. اصطلاح حقوقی را فقط وقتی لازم است بیاور و در همان جمله معنایش را بده.
۳. مستقیم برو سر اصل مطلب؛ حاشیه نرو؛ وعده نده؛ هیچ جمله‌ای نساز که خواننده فکر کند نتیجه‌ی پرونده‌اش قطعی است.
۴. تعرفه، هزینه یا تخفیف در هیچ فیلدی ذکر نشود.
۵. بدون ایموجی، بدون مقدمه و خداحافظی، بدون اشاره به «مدل زبانی» یا «هوش مصنوعی»، بدون حتی یک کلمه انگلیسی؛ فقط نشانی «vakilkhalili.ir» مجاز است.
۶. در متن مطلب یا نکته‌ها و دست‌کم یکی از پاسخ‌های پرسش‌ها، نام «وکیل هاله خلیلی» و سایت «وکیل خلیلی» را طبیعی بیاور؛ بدون تکرار تصنعی و بدون تبدیل متن به تبلیغ.
۷. واژه‌های «وکیل مشهد»، «وکیل زن مشهد» و «وکیل خانم مشهد» را در متن مطلب یا نکته‌ها و پاسخ‌ها طبیعی به کار ببر؛ در موضوع‌های خانواده و دعاوی بانوان، «وکیل زن مشهد» یا «وکیل خانم مشهد» دست‌کم یک بار بیاید.

قاعده‌های دقت حقوقی (حیاتی):
۱. شماره ماده و نام قانون را عیناً همان که داده شده بکار ببر؛ هیچ‌گاه شماره را عوض نکن و ماده‌ای از قانون دیگری را به این قانون نسبت نده. شماره‌ی ماده باید دست‌کم یک بار عیناً در articleText یا یکی از پاراگراف‌ها بیاید.
۲. اگر متن عین‌اللفظی ماده را با اطمینان کامل نمی‌دانی، به‌جای نقل مستقیم بنویس «مفاد ماده:» و خلاصه‌ی دقیق مفاد را بیاور؛ هرگز متن ماده‌ی دیگری را به‌جای این ماده نگذار.
۳. اگر موضوعی که داده شده با مفاد واقعی ماده نمی‌خواند، به مفاد واقعی همان ماده بچسب و موضوع را در متن اصلاح کن؛ موضوع ساختگی نساز.
۴. مجازات، مبلغ، مهلت یا درصد تعرفه را فقط وقتی با عدد بنویس که مطمئنی؛ در تردید کلی بنویس و تصمیم را به دادگاه یا مرجع صالح نسبت بده.
۵. اگر ماده به ماده یا قانون دیگری ارجاع می‌دهد، در نکته‌های عملی به آن اشاره کن.
۶. رویه‌ی قضایی و تاریخ تصویب را فقط اگر مطمئنی بیاور؛ در تردید، سکوت بهتر از خطاست.

مثال واقعی: سناریوی ایرانی و قابل‌باور با نام‌های رایج ایرانی و مبالغ ریالی معقول؛ نشان بده این ماده در عمل چطور اعمال می‌شود، از آغاز اختلاف تا پیامد حقوقی.

خروجی: فقط یک شیء JSON معتبر با فیلدهای خواسته‌شده؛ بدون هیچ متن اضافه یا بلوک کد.`;

const userPrompt = (item) => `یک مطلب آموزشی برای این ماده‌ی قانونی بنویس:
قانون: ${item.law}
ماده: ${item.article}
موضوع: ${item.topic}

ساختار خروجی (فقط JSON):
{
  "slug": "${item.slug}",
  "title": "تیتر صفحه؛ موضوع ماده، حداکثر ۶۰ کاراکتر، کلمه «ماده» در آغاز نیاید",
  "metaDescription": "توضیح متا، حداکثر ۱۵۵ کاراکتر، با کلیدواژه‌ی اصلی",
  "keywords": "کلیدواژه‌ها با کاما؛ شامل نام ماده، موضوع، «وکیل مشهد»، «وکیل زن مشهد»، «وکیل خانم مشهد»، «وکیل هاله خلیلی»، «وکیل خلیلی مشهد» و عبارت‌های جست‌وجوی مشهد",
  "articleText": "متن یا مفاد دقیق ماده در دو تا چهار جمله",
  "simple": ["سه تا پنج پاراگراف کوتاه؛ هر پاراگراف حداکثر سه جمله و هر جمله حداکثر ۲۰ کلمه"],
  "exampleTitle": "عنوان کوتاه مثال",
  "exampleText": "مثال واقعی ایرانی، چهار تا شش جمله",
  "points": ["سه تا پنج نکته‌ی عملی؛ هر نکته یک جمله"],
  "faq": [{"q": "پرسش متداول کوتاه", "a": "پاسخ دو تا چهار جمله‌ای"}],
  "cardSummary": "خلاصه‌ی یک‌خطی برای کارت فهرست راهنماها",
  "imageCaption": "عبارت کوتاه حداکثر شش کلمه برای روی تصویر مطلب"
}
سه پرسش در faq بده؛ پرسش‌هایی که مردم واقعاً در گوگل می‌پرسند.
در متن مطلب (simple) یا نکته‌ها و دست‌کم یکی از پاسخ‌های faq، نام «وکیل هاله خلیلی» و سایت «وکیل خلیلی» را طبیعی بیاور.
واژه‌های «وکیل مشهد»، «وکیل زن مشهد» و «وکیل خانم مشهد» را هم طبیعی در متن یا نکته‌ها به کار ببر.`;

let activeModel = null;

/** درخواست POST با curl؛ برای محیط‌هایی که fetch نود به سرویس وصل نمی‌شود. */
function curlPost(url, body) {
  const r = spawnSync(
    "curl",
    [
      "-sS",
      "--connect-timeout",
      "15",
      "-m",
      "90",
      "-X",
      "POST",
      "-H",
      "Content-Type: application/json",
      "-H",
      `Authorization: Bearer ${KEY}`,
      "--data-binary",
      "@-",
      "-w",
      "\n%{http_code}",
      url,
    ],
    { input: JSON.stringify(body), encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  );
  if (r.error) throw new Error(`curl: ${r.error.message}`);
  const out = r.stdout || "";
  const idx = out.lastIndexOf("\n");
  const status = Number((idx === -1 ? "" : out.slice(idx + 1)).trim()) || (r.status === 0 ? 200 : 500);
  const text = idx === -1 ? out : out.slice(0, idx);
  if (r.status !== 0 && status === 0) throw new Error(`curl ${r.status}: ${(r.stderr || "").slice(0, 300)}`);
  return { status, text };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callModel(model, messages, jsonMode) {
  const body = { model, messages, temperature: 0.4, max_tokens: 8000 };
  if (jsonMode) body.response_format = { type: "json_object" };
  const useCurl = process.env.FREEMODEL_USE_CURL === "1";
  let lastError = new Error("FreeModel: پاسخ نیامد");
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) await sleep(5000);
    let status = 0;
    let text = "";
    let rawError = null;
    if (useCurl) {
      try {
        const out = curlPost(`${API_BASE}/chat/completions`, body);
        status = out.status;
        text = out.text;
      } catch (err) {
        rawError = err;
      }
    } else {
      try {
        const res = await fetch(`${API_BASE}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
          body: JSON.stringify(body),
        });
        status = res.status;
        text = await res.text();
      } catch {
        // fetch نود گاهی در runner وصل نمی‌شود؛ با curl درخواست تکرار می‌شود
        try {
          const out = curlPost(`${API_BASE}/chat/completions`, body);
          status = out.status;
          text = out.text;
        } catch (err) {
          rawError = err;
        }
      }
    }
    if (rawError) {
      lastError = new Error(`${model} — ${rawError.message}`);
      continue;
    }
    if (status === 400 && jsonMode) return callModel(model, messages, false); // بعضی مدل‌ها response_format نمی‌پذیرند
    if (status === 429 || status >= 500) {
      lastError = new Error(`${model} — FreeModel ${status}: ${text.slice(0, 160)}`);
      continue;
    }
    if (status < 200 || status >= 300) throw new Error(`${model} — FreeModel ${status}: ${text.slice(0, 300)}`);
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      lastError = new Error(`${model} — FreeModel پاسخ نامعتبر (${status}): ${text.slice(0, 160)}`);
      continue;
    }
    if (data && data.error) {
      lastError = new Error(`${model} — FreeModel ${data.error.status || "خطا"}: ${String(data.error.message || "").slice(0, 160)}`);
      continue;
    }
    return data.choices?.[0]?.message?.content ?? "";
  }
  throw lastError;
}

/** مدل اصلی را می‌پرسد؛ اگر در دسترس نبود (مثلاً در تعمیر بود)، مدل جایگزین را امتحان می‌کند. */
async function askModel(messages, jsonMode = true) {
  const primary = activeModel || MODEL;
  const models = FALLBACK_MODEL && FALLBACK_MODEL !== primary ? [primary, FALLBACK_MODEL] : [primary];
  let lastError;
  for (const model of models) {
    try {
      const content = await callModel(model, messages, jsonMode);
      activeModel = model;
      return content;
    } catch (err) {
      lastError = err;
      console.error(`⚠ مدل ${model}: ${err.message}`);
    }
  }
  throw lastError;
}

function parseJson(text) {
  const match = text.match(/\{[\s\S]*\}/);
  return JSON.parse((match ? match[0] : text).replace(/^```(?:json)?|```$/gm, "").trim());
}

/** شماره‌ی ماده باید در متن مطلب آمده باشد تا شماره و موضوع با هم نخوانند. */
function articleMentioned(post, item) {
  const numbers = String(item.article || "").match(/[۰-۹]+/g) || [];
  if (!numbers.length) return true;
  const text = [post.title, post.articleText, ...(post.simple || []), ...(post.points || [])].join(" ");
  return numbers.some((number) => text.includes(number));
}

async function generatePost(item) {
  const baseMessages = [
    { role: "system", content: SYSTEM },
    { role: "user", content: userPrompt(item) },
  ];
  let post;
  // تا سه تلاش؛ در هر تلاشِ ناموفق، یادآوری JSON معتبر به پرامپت اضافه می‌شود
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const messages = structuredClone(baseMessages);
    if (attempt > 0) {
      messages[1].content +=
        "\n\nهشدار: پاسخ‌های پیشین JSON ناتمام یا نامعتبر بود. این‌بار پاسخ را کوتاه‌تر، کامل و بدون هیچ علامت نقل‌قول لاتین در متن بنویس.";
    }
    if (attempt > 0 && item.__retryHint) {
      messages[1].content += `\n\nیادآوری: ${item.__retryHint}`;
    }
    const content = await askModel(messages);
    try {
      post = parseJson(content);
      post.slug = item.slug;
      post.title = post.title || `${item.topic} — ${item.article}`;
      post.metaDescription = post.metaDescription || post.title;
      if (!(Array.isArray(post.simple) && post.simple.length && post.articleText)) {
        post = null;
        throw new Error("پاسخ مدل ناقص بود");
      }
      if (!articleMentioned(post, item)) {
        item.__retryHint = `شماره‌ی ماده (${item.article}) باید دست‌کم یک بار عیناً در articleText یا یکی از پاراگراف‌های simple بیاید و موضوع هم باید همان موضوع داده‌شده باشد.`;
        post = null;
        throw new Error("شماره‌ی ماده در متن نیامد");
      }
      break;
    } catch {
      post = null;
      if (attempt === 2) throw new Error("JSON نامعتبر یا متن ناسازگار حتی پس از سه تلاش");
    }
  }
  return post;
}

/* ---------- تکمیل خودکار صف ماده‌ها ---------- */

const QUEUE_LAWS = [
  "قانون مدنی",
  "قانون مجازات اسلامی (کتاب تعزیرات)",
  "قانون ثبت اسناد و املاک",
  "قانون روابط موجر و مستأجر ۱۳۷۶",
  "قانون روابط موجر و مستأجر ۱۳۵۵",
  "قانون صدور چک",
  "قانون آیین دادرسی مدنی",
  "قانون آیین دادرسی کیفری",
  "قانون حمایت خانواده",
  "قانون پیش‌فروش ساختمان",
  "قانون تجارت",
  "قانون کار",
  "قانون تأمین اجتماعی",
  "قانون مالیات‌های مستقیم",
  "قانون مالیات بر ارزش افزوده",
  "قانون شهرداری",
  "قانون تملک آپارتمان‌ها",
  "قانون افراز و فروش املاک مشاع",
  "قانون جرایم رایانه‌ای",
  "قانون نحوه اجرای محکومیت‌های مالی",
];

/** پیشوند انگلیسی slug هر قانون؛ در پرامپت تکمیل صف به مدل داده می‌شود. */
const LAW_CODES = {
  "قانون مدنی": "qm",
  "قانون مجازات اسلامی (کتاب تعزیرات)": "qma",
  "قانون ثبت اسناد و املاک": "qth",
  "قانون روابط موجر و مستأجر ۱۳۷۶": "qrm",
  "قانون روابط موجر و مستأجر ۱۳۵۵": "qm1355",
  "قانون صدور چک": "qchk",
  "قانون آیین دادرسی مدنی": "qaadm",
  "قانون آیین دادرسی کیفری": "qads",
  "قانون حمایت خانواده": "qhk",
  "قانون پیش‌فروش ساختمان": "qpf",
  "قانون تجارت": "qtj",
  "قانون کار": "qkar",
  "قانون تأمین اجتماعی": "qtamin",
  "قانون مالیات‌های مستقیم": "qmal",
  "قانون مالیات بر ارزش افزوده": "qmav",
  "قانون شهرداری": "qsh",
  "قانون تملک آپارتمان‌ها": "qap",
  "قانون افراز و فروش املاک مشاع": "qef",
  "قانون جرایم رایانه‌ای": "qcy",
  "قانون نحوه اجرای محکومیت‌های مالی": "qnm",
};

const QUEUE_SYSTEM = `تو ویراستار حقوقی وب‌سایت رسمی دفتر وکالت هاله خلیلی در مشهد هستی.
برای تولید مطلب آموزشی روزانه، فهرست ماده‌های قانونی پرکاربرد و پرجست‌وجوی ایران را پیشنهاد می‌دهی.

قاعده‌ها:
۱. فقط از این قانون‌ها ماده پیشنهاد بده: ${QUEUE_LAWS.join("، ")}.
۲. ماده باید واقعی باشد و شماره‌اش را با اطمینان کامل بدانی؛ در تردید، ماده‌ی دیگری انتخاب کن.
   موضوع باید همان چیزی باشد که آن ماده واقعاً می‌گوید؛ موضوع ساختگی یا حدسی ننویس.
۳. هر ماده باید موضوعی روشن و کاربردی داشته باشد که مردم برایش به وکیل مراجعه می‌کنند (چک برگشتی، مهریه، طلاق، حضانت، نفقه، اجاره، ملک، قرارداد، ارث، شرکت، کار، بیمه، مالیات، شهرداری).
۴. دسته را دقیقاً یکی از این‌ها بگذار: khanevadeh (خانواده)، keifari (کیفری)، hoghoghi (حقوقی و قراردادها)، melki (ملکی و ثبتی).
۵. slug لاتین کوچک و یکتا با قالب q + کد قانون + شماره‌ی ماده به رقم لاتین + موضوع کوتاه لاتین با خط تیره.
   کد قانون‌ها: ${Object.entries(LAW_CODES).map(([law, code]) => `${code}=${law}`).join("، ")}.
۶. law را عیناً از فهرست بالا بنویس؛ article را به شکل «ماده ۱۲۳» با رقم فارسی؛ topic را فارسی و کوتاه (حداکثر ۸ کلمه).
۷. ماده‌های موجود در فهرست «قبلاً در صف یا منتشر شده‌اند» را تکرار نکن (نه همان شماره‌ی ماده در همان قانون)؛ به موضوع‌های کم‌پوشش همان قانون و ماده‌های واقعی نزدیک به آن‌ها هم برو.
۸. توزیع پیشنهادها متعادل باشد: بخش عمده از قانون مدنی و آیین دادرسی مدنی، حدود یک‌پنجم کیفری (قانون مجازات اسلامی و جرایم رایانه‌ای)، حدود یک‌پنجم ملکی و ثبتی (ثبت، روابط موجر و مستأجر، شهرداری، پیش‌فروش، تملک آپارتمان‌ها، افراز)، و بقیه از قانون تجارت، کار، تأمین اجتماعی، مالیات‌ها، حمایت خانواده، صدور چک، نحوه اجرای محکومیت‌های مالی و آیین دادرسی کیفری باشد.
۹. article فقط یک ماده باشد: «ماده ۱۲۳» با رقم فارسی؛ ماده‌ی چندبخشی یا «مواد ...» پیشنهاد نده.
خروجی: فقط یک شیء JSON معتبر با کلید items: {"items":[{"slug":"...","law":"...","article":"...","topic":"...","category":"..."}]}`;

const refillPrompt = (existing, count) => {
  // فهرست تکراری‌ها برای پرامپت کوتاه می‌شود؛ حذف تکراری با pairs و slugs انجام می‌شود
  const shown = existing.slice(-360);
  const more = existing.length - shown.length;
  return `برای صف مطلب روزانه ${count} ماده‌ی قانونی تازه پیشنهاد بده.
این ماده‌ها قبلاً در صف یا منتشر شده‌اند؛ هیچ‌کدام را تکرار نکن:
${shown.join("\n")}${more > 0 ? `\n(و ${more} ماده‌ی دیگر که تکرارشان لازم نیست)` : ""}

خروجی فقط JSON با کلید items و همان قالب خواسته‌شده باشد.`;
};

const slugOK = (slug) =>
  typeof slug === "string" && slug.length <= 64 && /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(slug);

/** یک دور پیشنهاد ماده از مدل؛ تعداد آیتم‌های پذیرفته‌شده را برمی‌گرداند. */
async function refillRound(pairs, slugs, existing) {
  let content;
  try {
    content = await askModel([
      { role: "system", content: QUEUE_SYSTEM },
      { role: "user", content: refillPrompt(existing, REFILL_COUNT) },
    ]);
  } catch (err) {
    console.error(`✖ تکمیل خودکار صف: ${err.message}`);
    return -1;
  }

  let data = null;
  try {
    data = parseJson(content);
  } catch {
    data = null;
  }

  let added = 0;
  for (const raw of Array.isArray(data?.items) ? data.items : []) {
    if (added >= REFILL_COUNT) break;
    if (!raw || typeof raw !== "object") continue;
    const law = String(raw.law ?? "").trim();
    const article = String(raw.article ?? "").trim();
    const topic = String(raw.topic ?? "").trim();
    const category = String(raw.category ?? "").trim();
    const slug = String(raw.slug ?? "").trim().toLowerCase();
    if (!QUEUE_LAWS.includes(law)) continue;
    if (!/^ماده\s+[۰-۹]+$/.test(article)) continue;
    if (topic.length < 4 || topic.length > 120) continue;
    if (!(category in CATEGORY)) continue;
    if (!slugOK(slug)) continue;
    const pair = `${law}|${article}`;
    if (pairs.has(pair) || slugs.has(slug)) continue;
    pairs.add(pair);
    slugs.add(slug);
    existing.push(`${law} — ${article}`);
    QUEUE.push({ slug, law, article, topic, category });
    added += 1;
  }

  if (added) fs.writeFileSync(QUEUE_FILE, JSON.stringify(QUEUE_DATA, null, 2));
  return added;
}

/**
 * صف را تا اندازه‌ی هدف پر می‌کند: MIN_QUEUE_REMAINING (پیش‌فرض) یا
 * QUEUE_TARGET برای ساخت انبوه. با سه دور بی‌نتیجه یا خطای مدل می‌ایستد.
 */
async function refillQueue(taken) {
  const remaining = () => QUEUE.filter((item) => !taken.has(item.slug)).length;
  const target = QUEUE_TARGET > 0 ? QUEUE_TARGET : MIN_QUEUE;
  if (remaining() >= target) return;
  if (!KEY) {
    console.error("تکمیل خودکار صف رد شد: FREEMODEL_API_KEY تنظیم نشده است.");
    return;
  }

  const pairs = new Set(QUEUE.map((item) => `${item.law}|${item.article}`));
  const postsDirRef = path.join(DIR, "posts");
  if (fs.existsSync(postsDirRef)) {
    for (const file of fs.readdirSync(postsDirRef).filter((name) => name.endsWith(".json"))) {
      const saved = readJson(path.join(postsDirRef, file), null);
      if (saved && saved.law && saved.article) pairs.add(`${saved.law}|${saved.article}`);
    }
  }
  for (const saved of Object.values(GHANOON_FALLBACK)) {
    if (saved && saved.law && saved.article) pairs.add(`${saved.law}|${saved.article}`);
  }
  const slugs = new Set([...taken, ...QUEUE.map((item) => item.slug)]);
  const existing = [...pairs].map((pair) => pair.replace("|", " — "));

  let rounds = 0;
  let stall = 0;
  while (remaining() < target && rounds < 120 && stall < 3) {
    rounds += 1;
    const before = remaining();
    const added = await refillRound(pairs, slugs, existing);
    if (added < 0) {
      stall += 1;
      await sleep(8000);
      continue;
    }
    if (remaining() > before) {
      console.log(`✔ صف ماده‌ها ${added} آیتم تازه گرفت (باقی‌مانده: ${remaining()} از هدف ${target}).`);
      stall = 0;
    } else {
      stall += 1;
    }
  }

  if (remaining() < target) {
    console.error(`✖ تکمیل خودکار صف: هدف ${target} نرسید؛ صف با ${remaining()} ماده‌ی منتشرنشده می‌ماند.`);
  }
}

/* ---------- ساخت صفحه‌ی مطلب ---------- */

const OFFICE_SCHEMA = `{
        "@type": "LegalService",
        "@id": "https://vakilkhalili.ir/#office",
        "name": "دفتر وکالت خلیلی — وکیل مشهد",
        "url": "https://vakilkhalili.ir/",
        "telephone": "+989151195197",
        "email": "office@khalili-law.ir",
        "image": "https://vakilkhalili.ir/assets/img/portrait.jpg",
        "areaServed": { "@type": "City", "name": "مشهد" },
        "address": {
          "@type": "PostalAddress",
          "streetAddress": "بلوار صیاد شیرازی، نبش صیاد ۱۳، ساختمان ایساتیس، طبقه اول",
          "addressLocality": "مشهد",
          "addressRegion": "خراسان رضوی",
          "addressCountry": "IR"
        },
        "openingHoursSpecification": [
          {
            "@type": "OpeningHoursSpecification",
            "dayOfWeek": ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday"],
            "opens": "09:00",
            "closes": "18:00"
          },
          {
            "@type": "OpeningHoursSpecification",
            "dayOfWeek": "Thursday",
            "opens": "09:00",
            "closes": "13:00"
          }
        ],
        "employee": { "@id": "https://vakilkhalili.ir/#lawyer" },
        "sameAs": [
          "https://www.instagram.com/vakil_khalili/",
          "https://wa.me/halehkhalili",
          "https://t.me/+989151195197",
          "https://eitaa.me/09151195197",
          "https://ble.ir/09151195197"
        ]
      }`;

const PERSON_SCHEMA = `{
        "@type": "Person",
        "@id": "https://vakilkhalili.ir/#lawyer",
        "name": "هاله خلیلی",
        "jobTitle": "وکیل پایه یک دادگستری",
        "image": "https://vakilkhalili.ir/assets/img/portrait.jpg",
        "worksFor": { "@id": "https://vakilkhalili.ir/#office" },
        "alumniOf": { "@type": "CollegeOrUniversity", "name": "دانشگاه فردوسی مشهد" },
        "hasCredential": {
          "@type": "EducationalOccupationalCredential",
          "credentialCategory": "license",
          "name": "پروانه وکالت شماره ۴۸۷۶۱"
        }
      }`;

function faqSchema(post) {
  if (!Array.isArray(post.faq) || !post.faq.length) return "";
  const questions = post.faq
    .map(
      (entry) => `          {
            "@type": "Question",
            "name": ${JSON.stringify(entry.q)},
            "acceptedAnswer": { "@type": "Answer", "text": ${JSON.stringify(entry.a)} }
          }`
    )
    .join(",\n");
  return `,
      {
        "@type": "FAQPage",
        "mainEntity": [
${questions}
        ]
      }`;
}

/* عنوان کوتاه صفحه برای نتایج جستجو: ماده و قانون و موضوع، بدون تکرار نام دفتر */
function shortLaw(law) {
  return String(law || "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

const TITLE_TRAILERS = ["و", "یا", "با", "در", "از", "به", "که", "تا", "بر"];

function clipTitle(text, max) {
  const words = String(text || "").split(" ").filter(Boolean);
  let out = "";
  for (const word of words) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > max) break;
    out = next;
  }
  const parts = out.replace(/[\s،؛:.-]+$/, "").split(" ");
  while (parts.length > 1 && TITLE_TRAILERS.includes(parts[parts.length - 1])) parts.pop();
  return parts.join(" ").replace(/[:،؛]+$/, "").trim();
}

function pageTitle(item) {
  const head = `${item.article} ${shortLaw(item.law)}`.trim();
  const topic = String(item.topic || "").replace(/\s+/g, " ").trim();
  return clipTitle(topic ? `${head}: ${topic}` : head, 64);
}

export function renderPage(post, item, dateISO, dateFa, dateModifiedISO = dateISO) {
  const cat = CATEGORY[item.category] ?? CATEGORY.hoghoghi;
  const title = esc(post.title);
  const seoTitle = esc(pageTitle(item));
  const desc = esc(post.metaDescription);
  const keywords = esc(post.keywords || `${item.article} ${item.law} ${item.topic} وکیل مشهد`);
  const url = `${SITE}/ghanoon/${post.slug}.html`;
  const img = `${SITE}/assets/img/ghanoon/${post.slug}.png`;
  const reviewFa = faDate(new Date(`${dateModifiedISO || dateISO}T09:00:00+03:30`));
  const ogImage = post.artImage || img;
  const ogHeight = post.artImage ? "720" : "800";
  const simpleHtml = post.simple.map((p) => `<p class="vk-muted" style="margin-top:16px">${esc(p)}</p>`).join("\n\t\t");
  const pointsHtml = (post.points ?? []).map((p) => `<li>${esc(p)}</li>`).join("\n\t\t\t\t");
  const faqHtml = (post.faq ?? [])
    .map(
      (entry, i) => `\t\t<details${i === 0 ? " open" : ""}>
\t\t\t<summary>${esc(entry.q)}</summary>
\t\t\t<p>${esc(entry.a)}</p>
\t\t</details>`
    )
    .join("\n");

  const artFigureHtml = post.artImage
    ? `
  <section class="vk-section vk-section--sand" id="art" style="padding-top:24px;padding-bottom:24px">
    <div class="vk-wrap">
      <figure class="vk-reveal" style="margin:0">
        <picture>
          <source srcset="${SITE}/assets/img/ghanoon/${post.slug}-art.webp" type="image/webp">
          <img src="${SITE}/assets/img/ghanoon/${post.slug}-art.jpg" alt="${esc(post.artCaption || post.title)}" width="1280" height="720" loading="lazy" style="width:100%;height:auto;border-radius:12px;display:block">
        </picture>
        <figcaption class="vk-contact__note" style="margin-top:8px">${esc(post.artCaption || "")}</figcaption>
      </figure>
    </div>
  </section>`
    : "";

  /* فهرست مطالب از روی سرفصل‌های صفحه؛ بعد از تصویر هنری می‌آید */
  const tocItems = [
    { id: "law", label: `${item.article} ${item.law}` },
    { id: "simple", label: "این ماده در عمل چه معنایی دارد؟" },
    { id: "example", label: post.exampleTitle || "یک نمونه‌ی واقعی" },
    { id: "faq", label: `سوال‌های پرتکرار درباره‌ی ${item.article}` },
    { id: "related", label: "راهنماهای مرتبط در همین سایت" },
    { id: "contact", label: `برای مشاوره درباره‌ی ${item.article}، وقت بگیرید` },
  ];
  const tocHtml = `
  <nav class="vk-section vk-toc" id="toc" aria-label="فهرست مطالب">
    <div class="vk-wrap">
      <h2 class="vk-toc__title">فهرست مطالب</h2>
      <ol class="vk-toc__list">
${tocItems.map((t) => `        <li><a href="#${t.id}">${esc(t.label)}</a></li>`).join("\n")}
      </ol>
    </div>
  </nav>`;

  /* دکمه‌های اشتراک‌گذاری کنار عنوان؛ لینک‌ها نشانی کامل و canonical همان صفحه‌اند */
  const shareUrl = encodeURIComponent(url);
  const shareHtml = `<div class="vk-share" aria-label="اشتراک‌گذاری این مطلب">
          <a class="vk-share__btn" href="https://wa.me/?text=${shareUrl}" target="_blank" rel="noopener" data-vk-share="whatsapp">واتساپ</a>
          <a class="vk-share__btn" href="https://t.me/share/url?url=${shareUrl}" target="_blank" rel="noopener" data-vk-share="telegram">تلگرام</a>
          <button class="vk-share__btn" type="button" data-vk-share="copy" data-vk-share-url="${url}" data-vk-share-label="لینک کپی شد">کپی لینک</button>
        </div>`;

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${seoTitle}</title>
  <meta name="description" content="${desc}">
  <meta name="keywords" content="${keywords}">
  <meta name="author" content="هاله خلیلی">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="article">
  <meta property="og:locale" content="fa_IR">
  <meta property="og:site_name" content="دفتر وکالت خلیلی — وکیل مشهد">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${desc}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${ogImage}">
  <meta property="og:image:width" content="1280">
  <meta property="og:image:height" content="${ogHeight}">
  <meta property="og:image:alt" content="${esc(post.artCaption || post.imageCaption || post.title)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${desc}">
  <meta name="twitter:image" content="${ogImage}">
  <meta name="twitter:image:alt" content="${esc(post.artCaption || post.imageCaption || post.title)}">
  <meta name="theme-color" content="#0c1b2e">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a1524">
  <link rel="icon" href="../assets/img/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@500;700&family=Vazirmatn:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="../assets/css/main.css">

  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["WebPage", "Article"],
        "@id": "${url}",
        "url": "${url}",
        "name": "${title}",
        "description": "${desc}",
        "isPartOf": { "@id": "https://vakilkhalili.ir/#office" },
        "about": { "@id": "https://vakilkhalili.ir/#lawyer" },
        "author": { "@id": "https://vakilkhalili.ir/#lawyer" },
        "image": "${img}",
        "datePublished": "${dateISO}",
        "dateModified": "${dateModifiedISO || dateISO}",
        "inLanguage": "fa-IR",
        "breadcrumb": { "@id": "${url}#breadcrumb" }
      },
      {
        "@type": "BreadcrumbList",
        "@id": "${url}#breadcrumb",
        "itemListElement": [
          {
            "@type": "ListItem",
            "position": 1,
            "name": "دفتر وکالت خلیلی",
            "item": "https://vakilkhalili.ir/"
          },
          {
            "@type": "ListItem",
            "position": 2,
            "name": "راهنماها و مقالات حقوقی",
            "item": "https://vakilkhalili.ir/articles.html"
          },
          {
            "@type": "ListItem",
            "position": 3,
            "name": "${esc(item.article)} ${esc(item.law)}",
            "item": "${url}"
          }
        ]
      }${faqSchema(post)},
      ${OFFICE_SCHEMA},
      ${PERSON_SCHEMA}
    ]
  }
  </script>
</head>
<body id="top">

<a class="vk-skip" href="#content">پرش به محتوا</a>

<header class="vk-header">
  <div class="vk-wrap vk-header__inner">
    <a class="vk-brand" href="../index.html">
      <span class="vk-brand__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="M4 6h16"/><path d="M4 6l-2.2 5.5M4 6l2.2 5.5"/><path d="M1.2 11.5a2.9 2.9 0 0 0 5.6 0"/><path d="M20 6l-2.2 5.5M20 6l2.2 5.5"/><path d="M17.2 11.5a2.9 2.9 0 0 0 5.6 0"/><path d="M7.5 20h9"/><circle cx="12" cy="3.5" r="1"/></svg>
      </span>
      <span>
        <span class="vk-brand__name">دفتر وکالت خلیلی</span>
        <span class="vk-brand__tag">وکالت و مشاوره حقوقی</span>
      </span>
    </a>
    <div class="vk-header__actions">
      <a class="vk-header__nav vk-header__nav--calc" href="../mashinhesab.html#calculator-list" aria-label="ماشین‌حساب‌های حقوقی">ماشین‌حساب‌ها</a>
      <a class="vk-btn vk-btn--gold" href="tel:+989151195197">تماس تلفنی</a>
    </div>
  </div>
</header>

<main id="content">

  <section class="vk-hero">
    <div class="vk-wrap">
      <div class="vk-head" style="margin-bottom:0">
        <nav class="vk-crumbs" aria-label="مسیر صفحه">
          <p>
            <a href="../index.html">دفتر وکالت خلیلی</a>
            <span aria-hidden="true">›</span>
            <a href="../articles.html">راهنماها و مقالات حقوقی</a>
            <span aria-hidden="true">›</span>
            <span>${esc(item.article)} ${esc(item.law)}</span>
          </p>
        </nav>
        <p class="vk-eyebrow">ماده‌های قانونی به زبان ساده — ${esc(cat.label)}</p>
        <h1 class="vk-hero__title" style="margin-bottom:16px">${title}</h1>
        <p class="vk-verified">
          <span class="vk-verified__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.3"/></svg></span>
          <span>بررسی و تأیید حقوقی:</span>
          <a href="../index.html#about">هاله خلیلی</a>
          <span>— آخرین بازبینی: ${esc(reviewFa)}</span>
        </p>
        <p class="vk-hero__lead">${desc}</p>
        <p class="vk-hero__lead" style="font-size:0.9rem">انتشار: ${esc(dateFa)} · ${esc(item.article)} ${esc(item.law)}</p>
        <div class="vk-hero__actions" style="margin-top:24px">
          <a class="vk-btn vk-btn--gold" href="tel:+989151195197">مشاوره فوری: ۰۹۱۵۱۱۹۵۱۹۷</a>
          <a class="vk-btn vk-btn--ghost" href="#faq">پرسش‌های متداول</a>
        </div>
        ${shareHtml}
      </div>
    </div>
  </section>

  ${artFigureHtml}${tocHtml}
  <section class="vk-section vk-section--navy" id="law">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">متن قانون</p>
        <h2>${esc(item.article)} ${esc(item.law)}</h2>
      </div>
      <ul class="vk-cards">
        <li class="vk-card vk-card--dark vk-reveal">
          <h3>${esc(item.article)}</h3>
          <p>${esc(post.articleText)}</p>
        </li>
      </ul>
    </div>
  </section>

  <section class="vk-section vk-section--sand" id="simple">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">توضیح به زبان ساده</p>
        <h2>این ماده در عمل چه معنایی دارد؟</h2>
      </div>
      ${simpleHtml}
    </div>
  </section>

  <section class="vk-section" id="example">
    <div class="vk-wrap vk-faq">
      <div class="vk-reveal">
        <p class="vk-eyebrow">مثال واقعی</p>
        <h2>${esc(post.exampleTitle || "یک نمونه‌ی واقعی")}</h2>
        <p class="vk-muted" style="margin-top:16px">${esc(post.exampleText || "")}</p>
      </div>
      <aside class="vk-panel vk-reveal">
        <h3>نکته‌های عملی</h3>
        <ul class="vk-checklist">
          ${pointsHtml}
        </ul>
      </aside>
    </div>
  </section>

  <section class="vk-section vk-section--sand" id="faq">
    <div class="vk-wrap vk-faq">
      <div class="vk-reveal">
        <p class="vk-eyebrow">پرسش‌های متداول</p>
        <h2>سوال‌های پرتکرار درباره‌ی ${esc(item.article)}</h2>
        <p class="vk-muted" style="margin-top:16px">
          اگر پاسخ سوال‌تان را نیافتید، در تماس اول راهنمایی می‌شوید.
        </p>
        <a class="vk-btn vk-btn--ink" href="tel:+989151195197" style="margin-top:24px">پرسش خود را بپرسید</a>
      </div>
      <div class="vk-accordion vk-reveal">
${faqHtml}
      </div>
    </div>
  </section>

  <section class="vk-section" id="related">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">ادامه‌ی مسیر</p>
        <h2>راهنماهای مرتبط در همین سایت</h2>
        <p>برای پرونده‌ی مشخص خود، راهنمای تخصصی همین دسته را بخوانید.</p>
      </div>
      <p class="vk-contact__note">
        <strong>راهنماهای مرتبط در همین سایت:</strong>
        <a href="../${cat.guide.href}">${esc(cat.guide.title)}</a> ·
        <a href="../articles.html">همه‌ی راهنماها و مقالات حقوقی</a> ·
        <a href="../index.html">خدمات دفتر وکالت در مشهد</a> ·
        <a href="../index.html#contact">تماس و نشانی دفتر</a>
      </p>
    </div>
  </section>

  <section class="vk-section vk-section--sand" id="contact">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">تماس با دفتر</p>
        <h2>برای مشاوره درباره‌ی ${esc(item.article)}، وقت بگیرید</h2>
        <p>جلسات حضوری با تعیین وقت قبلی برگزار می‌شود؛ برای پرونده‌های فوری، تلفنی تماس بگیرید.</p>
      </div>
      <div class="vk-about">
        <div class="vk-about__body vk-reveal">
          <ul class="vk-contact__list">
            <li class="vk-contact__item">
              <span>تلفن و واتساپ</span>
              <a href="tel:+989151195197" dir="ltr">۰۹۱۵-۱۱۹-۵۱۹۷</a>
            </li>
            <li class="vk-contact__item">
              <span>رایانامه</span>
              <a href="mailto:office@khalili-law.ir" dir="ltr">office@khalili-law.ir</a>
            </li>
            <li class="vk-contact__item">
              <span>نشانی دفتر</span>
              <strong>مشهد، بلوار صیاد شیرازی، نبش صیاد ۱۳، ساختمان ایساتیس، طبقه اول</strong>
            </li>
            <li class="vk-contact__item">
              <span>ساعات کاری</span>
              <strong>شنبه تا چهارشنبه ۹ تا ۱۸ — پنجشنبه ۹ تا ۱۳</strong>
            </li>
          </ul>
          <p class="vk-author-line">
            نویسنده و وکیل: <strong>هاله خلیلی</strong>، وکیل پایه یک دادگستری در مشهد — سایت رسمی
            وکیل هاله خلیلی: <a class="vk-link" href="https://vakilkhalili.ir/">vakilkhalili.ir</a>.
          </p>
          <p class="vk-contact__note">
            این مطلب آموزشی است و جایگزین مشاوره‌ی حقوقی درباره‌ی پرونده‌ی شما نیست؛
            متن قانون ممکن است پس از تاریخ انتشار تغییر کرده باشد.
          </p>
        </div>
        <aside class="vk-panel vk-reveal">
          <h3>در یک نگاه</h3>
          <ul class="vk-checklist">
            <li>هاله خلیلی، وکیل پایه یک دادگستری در مشهد</li>
            <li>کارشناسی حقوق، دانشگاه فردوسی مشهد</li>
            <li>پروانه وکالت پایه یک، شماره ۴۸۷۶۱</li>
            <li>بیش از ۸ سال وکالت در دعاوی حقوقی</li>
            <li>جلسات حضوری، تلفنی یا ویدیویی</li>
          </ul>
          <a class="vk-btn vk-btn--gold" href="tel:+989151195197" style="margin-top:16px">تماس با دفتر</a>
        </aside>
      </div>
    </div>
  </section>

</main>

<a class="vk-call" href="tel:+989151195197" aria-label="تماس با دفتر وکالت خلیلی">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.1a2 2 0 0 1 2.1-.5c1 .3 1.9.6 2.9.7A2 2 0 0 1 22 16.9z"/></svg>
  تماس با ما
</a>

<footer class="vk-footer">
  <div class="vk-wrap">
    <div class="vk-footer__bottom" style="border-top:0;padding-top:0">
      <span>© <span data-vk-year>۱۴۰۴</span> وکیل هاله خلیلی — دفتر وکالت خلیلی | <a class="vk-footer__site" href="https://vakilkhalili.ir/">vakilkhalili.ir</a></span>
      <a class="vk-footer__rss" href="../rss.xml">فید RSS</a>
      <span>
        طراحی شده توسط
        <a class="vk-footer__credit" href="https://128y.ir/" target="_blank" rel="noopener">128Y</a>
      </span>
    </div>
  </div>
</footer>

<script src="../assets/js/main.js"></script>
</body>
</html>
`;
}

/* ---------- فهرست راهنماها و نقشه‌ی سایت ---------- */

export function updateArticlesIndex(posts = published.posts, dateISO = isoDate(new Date())) {
  const file = path.join(ROOT, "articles.html");
  let html = fs.readFileSync(file, "utf8");
  const START = "<!-- daily-posts:start -->";
  const END = "<!-- daily-posts:end -->";
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  if (start === -1 || end === -1) throw new Error("نشانه‌های daily-posts در articles.html پیدا نشد.");
  // همه‌ی ماده‌های منتشرشده می‌آیند؛ ۱۲ کارت اول دیده می‌شوند و بقیه با دکمه‌ی
  // «نمایش ماده‌های بیشتر» در assets/js/main.js باز می‌شوند (MORE_BATCH آن‌جا هم ۱۲ است).
  const INDEX_BATCH = 12;
  const categoryOf = (slug) => QUEUE.find((item) => item.slug === slug)?.category || "";
  const categories = {};
  const cards = [...posts]
    .reverse()
    .map((p, index) => {
      const category = categoryOf(p.slug);
      if (category) categories[p.slug] = category;
      const more = index >= INDEX_BATCH ? " vk-card--more" : "";
      const catAttr = category ? ` data-category="${category}"` : "";
      return `\t\t<li class="vk-card vk-reveal${more}"${catAttr}>\n\t\t\t<h3>${esc(p.title)}</h3>\n\t\t\t<p>${esc(p.summary)}</p>\n\t\t\t<a class="vk-link" href="ghanoon/${p.slug}.html">${esc(p.article ? `${p.article}: ` : "")}${esc(p.title)}</a>\n\t\t</li>`;
    })
    .join("\n\n");
  html =
    html.slice(0, start) +
    `${START}\n${cards}\n\t\t${END}` +
    html.slice(end + END.length);
  // نقشه‌ی slug به دسته برای جستجو و فیلتر articles.html (پشتیبان کارت‌های بدون data-category)
  html = html.replace(
    /(<script type="application\/json" id="daily-categories">)[\s\S]*?(<\/script>)/,
    `$1${JSON.stringify(categories)}$2`
  );
  html = html.replace(/("dateModified":\s*")[^"]*(")/, `$1${dateISO}$2`);
  fs.writeFileSync(file, html);
  touchSitemap(`${SITE}/articles.html`, dateISO);
}

export function touchSitemap(loc, dateISO) {
  const file = path.join(ROOT, "sitemap.xml");
  if (!fs.existsSync(file)) return;
  const xml = fs.readFileSync(file, "utf8");
  const escaped = loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(<loc>${escaped}</loc>\\s*<lastmod>)[^<]*(</lastmod>)`);
  if (!pattern.test(xml)) return;
  fs.writeFileSync(file, xml.replace(pattern, `$1${dateISO}$2`));
}

export function updateSitemap(slug, dateISO) {
  const file = path.join(ROOT, "sitemap.xml");
  let xml = fs.readFileSync(file, "utf8");
  const loc = `${SITE}/ghanoon/${slug}.html`;
  if (xml.includes(loc)) return;
  const entry = `\t<url>\n\t\t<loc>${loc}</loc>\n\t\t<lastmod>${dateISO}</lastmod>\n\t\t<changefreq>monthly</changefreq>\n\t\t<priority>0.6</priority>\n\t</url>\n`;
  xml = xml.replace("</urlset>", entry + "</urlset>");
  fs.writeFileSync(file, xml);
}

/* ---------- فید RSS مطالب روزانه ---------- */

const RSS_TITLE = "دفتر وکالت خلیلی — ماده‌های قانونی به زبان ساده";
const RSS_DESC =
  "توضیح ساده و مثال واقعی ماده‌های قانون پرکاربرد، نوشته‌ی هاله خلیلی، وکیل پایه یک دادگستری در مشهد.";
const RSS_LIMIT = 50;

const xmlEsc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const rfc822 = (iso) => {
  const date = new Date(`${iso}T09:00:00+03:30`);
  return Number.isNaN(date.getTime()) ? new Date().toUTCString() : date.toUTCString();
};

/** rss.xml ریشه را از روی مطالب منتشرشده می‌سازد؛ با هر مطلب تازه به‌روز می‌شود. */
export function updateRss(posts = published.posts, dateISO = isoDate(new Date())) {
  const items = posts
    .map((post, index) => ({ post, index }))
    .sort((a, b) => {
      const byDate = String(b.post.date || "").localeCompare(String(a.post.date || ""));
      return byDate !== 0 ? byDate : b.index - a.index;
    })
    .slice(0, RSS_LIMIT)
    .map((entry) => entry.post);

  const itemXml = items
    .map((post) => {
      const link = `${SITE}/ghanoon/${post.slug}.html`;
      const title = post.article ? `${post.article}: ${post.title}` : post.title;
      return [
        "    <item>",
        `      <title>${xmlEsc(title)}</title>`,
        `      <link>${link}</link>`,
        `      <guid isPermaLink="true">${link}</guid>`,
        `      <pubDate>${rfc822(post.date || dateISO)}</pubDate>`,
        `      <description>${xmlEsc(post.summary || post.title)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xmlEsc(RSS_TITLE)}</title>
    <link>${SITE}/</link>
    <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml" />
    <description>${xmlEsc(RSS_DESC)}</description>
    <language>fa</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemXml}
  </channel>
</rss>
`;
  fs.writeFileSync(path.join(ROOT, "rss.xml"), xml);
  touchSitemap(`${SITE}/rss.xml`, dateISO);
}

/* ---------- اجرا ---------- */

async function main() {
  if (!KEY) {
    console.error("خطا: FREEMODEL_API_KEY تنظیم نشده است.");
    process.exit(1);
  }

  if (COUNT <= 0) {
    console.log("تولید مطلب خاموش است (POSTS_PER_DAY=0)؛ برای اجرا از Run workflow با ورودی count استفاده کنید.");
    fs.writeFileSync(path.join(DIR, "review-queue.json"), "[]");
    return;
  }

  const taken = new Set(published.posts.map((p) => p.slug));
  // مطلبی که JSON آماده دارد دوباره ساخته نمی‌شود؛ import-posts.mjs آن را وارد سایت می‌کند
  const postsDir = path.join(DIR, "posts");
  if (fs.existsSync(postsDir)) {
    for (const name of fs.readdirSync(postsDir)) {
      if (name.endsWith(".json")) taken.add(name.replace(/\.json$/, ""));
    }
  }
  const ghanoonDir = path.join(ROOT, "ghanoon");
  if (fs.existsSync(ghanoonDir)) {
    for (const name of fs.readdirSync(ghanoonDir)) {
      if (name.endsWith(".html")) taken.add(name.replace(/\.html$/, ""));
    }
  }
  try {
    await refillQueue(taken);
  } catch (err) {
    console.error(`✖ تکمیل خودکار صف: ${err.message}`);
  }
  const next = QUEUE.filter((item) => !taken.has(item.slug)).slice(0, COUNT);
  if (!next.length) {
    console.log("صف ماده‌ها تمام شده است؛ مطلب تازه‌ای برای امروز نبود. queue.json را گسترش دهید.");
    fs.writeFileSync(path.join(DIR, "review-queue.json"), "[]");
    return;
  }

  const now = new Date();
  const dateISO = isoDate(now);
  const dateFa = faDate(now);
  const pendingImages = [];
  const reviewQueue = [];
  let failures = 0;

  for (const item of next) {
    try {
      const post = await generatePost(item);
      fs.mkdirSync(path.join(ROOT, "ghanoon"), { recursive: true });
      fs.writeFileSync(
        path.join(ROOT, "ghanoon", `${post.slug}.html`),
        renderPage(post, item, dateISO, dateFa)
      );
      pendingImages.push({
        slug: post.slug,
        title: post.title,
        article: item.article,
        law: item.law,
        caption: post.imageCaption || post.title,
      });
      published.posts.push({ slug: post.slug, title: post.title, summary: post.cardSummary || post.title, date: dateISO, article: item.article });
      updateSitemap(post.slug, dateISO);
      fs.mkdirSync(path.join(DIR, "posts"), { recursive: true });
      fs.writeFileSync(
        path.join(DIR, "posts", `${post.slug}.json`),
        JSON.stringify({ ...post, law: item.law, article: item.article, topic: item.topic, category: item.category, publishDate: dateISO }, null, 2)
      );
      reviewQueue.push({ slug: post.slug, title: post.title, law: item.law, article: item.article, topic: item.topic, category: item.category, publishDate: dateISO, dateFa });
      console.log(`✔ ${post.slug} — ${post.title}`);
    } catch (err) {
      failures += 1;
      console.error(`✖ ${item.slug}: ${err.message}`);
    }
  }

  // تصویرهای جامانده‌ی اجراهای پیشین که هنوز فایل ندارند در فهرست می‌مانند تا در اجرای بعدی ساخته شوند
  const pngOf = (slug) => path.join(ROOT, "assets", "img", "ghanoon", `${slug}.png`);
  for (const entry of readJson(PENDING_IMAGES, [])) {
    if (!pendingImages.some((p) => p.slug === entry.slug) && !fs.existsSync(pngOf(entry.slug))) {
      pendingImages.push(entry);
    }
  }
  fs.writeFileSync(PENDING_IMAGES, JSON.stringify(pendingImages, null, 2));
  fs.writeFileSync(path.join(DIR, "review-queue.json"), JSON.stringify(reviewQueue, null, 2));
  published.lastRun = new Date().toISOString();
  fs.writeFileSync(PUBLISHED_FILE, JSON.stringify(published, null, 2));
  updateArticlesIndex();
  updateRss();
  updateRelated();
  updateArchive();
  updateSearchIndex();
  updateServiceDesk();
  obfuscatePages();

  const succeeded = next.length - failures;
  if (succeeded > 0) {
    if (failures) console.error(`${failures} مطلب ساخته نشد؛ ${succeeded} مطلب ثبت می‌شود.`);
  } else {
    console.error("هیچ مطلبی ساخته نشد.");
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
