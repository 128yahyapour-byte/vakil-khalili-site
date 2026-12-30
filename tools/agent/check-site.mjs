#!/usr/bin/env node
/**
 * بررسی سلامت سایت: لینک‌های شکسته، تگ‌های لازم سئو، اسکیمای JSON-LD و نوع‌های ساختاری،
 * لینک‌های target="_blank" بدون rel="noopener"، تصویرهای og:image، هماهنگی sitemap.xml با فایل‌ها،
 * نشانه‌های articles.html، سلب‌مسئولیت صفحه‌های ماده‌ها، سلامت JSONهای خط تولید.
 *
 * خروج با کد ۱ فقط وقتی ایراد بازدارنده (error) باشد؛ هشدارها کد خروج را عوض نمی‌کنند.
 * اجرا:  node tools/agent/check-site.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodeHtml } from "../obfuscate/codec.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const DAILY = path.join(ROOT, "tools", "daily-posts");
const SITE = "https://vakilkhalili.ir";

const errors = [];
const warnings = [];
const rel = (p) => path.relative(ROOT, p);

const ann = (text) => text.replace(/%/g, "%25").replace(/\r?\n/g, " ");

function fail(message, file) {
  const text = file ? `${rel(file)}: ${message}` : message;
  errors.push(text);
  console.log(`::error${file ? ` file=${rel(file)}` : ""}::${ann(message)}`);
}

function warn(message) {
  warnings.push(message);
}

/* ماده‌هایی که تصویرشان هنوز در صف ساخت است: نبودن og:image برای آن‌ها خطا نیست */
const pendingImageSlugs = new Set(
  (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(DAILY, "pending-images.json"), "utf8"))
        .map((item) => (item && item.slug) || "")
        .filter(Boolean);
    } catch {
      return [];
    }
  })()
);

const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ---------- ابزارهای خواندن HTML ---------- */

function metaContent(html, attr, value) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    if (new RegExp(`\\b${attr}=["']${escapeRe(value)}["']`, "i").test(tag)) {
      const found = tag.match(/\bcontent=["']([\s\S]*?)["']/i);
      if (found) return found[1];
    }
  }
  return "";
}

function canonicalOf(html) {
  const tags = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of tags) {
    if (/\brel=["']canonical["']/i.test(tag)) {
      const found = tag.match(/\bhref=["']([^"']+)["']/i);
      if (found) return found[1];
    }
  }
  return "";
}

function refsOf(html) {
  const refs = new Set();
  for (const m of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) refs.add(m[1]);
  for (const m of html.matchAll(/\bsrcset=["']([^"']+)["']/gi)) {
    for (const part of m[1].split(",")) {
      const url = part.trim().split(/\s+/)[0];
      if (url) refs.add(url);
    }
  }
  return refs;
}

function splitRef(ref) {
  let rest = ref;
  if (rest.startsWith(SITE)) rest = rest.slice(SITE.length);
  const hash = rest.indexOf("#");
  const anchor = hash === -1 ? "" : rest.slice(hash + 1);
  let p = hash === -1 ? rest : rest.slice(0, hash);
  const q = p.indexOf("?");
  if (q !== -1) p = p.slice(0, q);
  return { pathPart: p, anchor };
}

/* ---------- بررسی لینک‌ها ---------- */

function checkRef(ref, file) {
  const raw = String(ref).trim();
  if (!raw) return;
  if (/^(mailto|tel|data|javascript):/i.test(raw)) return;
  if (raw.startsWith("//")) return;
  const sameSite = raw.startsWith(SITE);
  if (!sameSite && /^[a-z][a-z0-9+.-]*:/i.test(raw)) return; // دامنه‌ی بیرونی

  const { pathPart, anchor } = splitRef(raw);
  let target;
  if (sameSite || pathPart.startsWith("/")) {
    const inside = pathPart.replace(/^\/+/, "");
    target = inside ? path.join(ROOT, inside) : path.join(ROOT, "index.html");
  } else if (pathPart === "") {
    target = file;
  } else {
    target = path.resolve(path.dirname(file), pathPart);
  }

  const relative = path.relative(ROOT, target);
  if (relative.startsWith("..")) {
    fail(`لینک بیرون از مخزن: ${raw}`, file);
    return;
  }
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, "index.html");
  }
  if (!fs.existsSync(target)) {
    fail(`فایل مقصد وجود ندارد: ${raw}`, file);
    return;
  }
  if (anchor && /\.html?$/i.test(target)) {
    const targetHtml = fs.readFileSync(target, "utf8");
    const found = new RegExp(`\\b(?:id|name)=["']${escapeRe(anchor)}["']`, "i").test(targetHtml);
    if (!found) warn(`${rel(file)}: لنگر «${raw}» در مقصد پیدا نشد.`);
  }
}

/* ---------- بررسی یک صفحه ---------- */

const seen = { title: new Map(), canonical: new Map(), description: new Map() };

function remember(map, value, file, label) {
  if (!value) return;
  const previous = map.get(value);
  if (!previous) {
    map.set(value, rel(file));
    return;
  }
  if (label === "canonical") fail(`${label} تکراری با ${previous}: ${value}`, file);
  else warn(`${rel(file)}: ${label} تکراری با ${previous}`);
}

/* صفحات راهنما و صفحه‌های کلیدی که باید اسکیمای مشخص داشته باشند */
const GUIDE_PAGES = new Set([
  "vakil-behtar-mashhad.html",
  "vakil-edari-mashhad.html",
  "vakil-ejra-mashhad.html",
  "vakil-ers-mashhad.html",
  "vakil-hoghoghi-mashhad.html",
  "vakil-kar-mashhad.html",
  "vakil-keifari-mashhad.html",
  "vakil-khan-mashhad.html",
  "vakil-khanevadeh-mashhad.html",
  "vakil-maliyat-mashhad.html",
  "vakil-melki-mashhad.html",
  "vakil-tajdidnazar-mashhad.html",
  "vakil-tejarat-mashhad.html",
  "masir-parvande.html",
  "shoro.html",
  "arzyabi-parvande.html",
  "tarafe-vekalat.html",
  "vajename.html",
  "dadkhast-saz.html",
]);

const FAQ_GUIDES = new Set([
  "vakil-behtar-mashhad.html",
  "vakil-edari-mashhad.html",
  "vakil-ejra-mashhad.html",
  "vakil-ers-mashhad.html",
  "vakil-hoghoghi-mashhad.html",
  "vakil-kar-mashhad.html",
  "vakil-keifari-mashhad.html",
  "vakil-khan-mashhad.html",
  "vakil-khanevadeh-mashhad.html",
  "vakil-maliyat-mashhad.html",
  "vakil-melki-mashhad.html",
  "vakil-tajdidnazar-mashhad.html",
  "vakil-tejarat-mashhad.html",
  "masir-parvande.html",
  "shoro.html",
  "arzyabi-parvande.html",
  "tarafe-vekalat.html",
  "vajename.html",
  "dadkhast-saz.html",
]);

const faDate = (iso) =>
  new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "long" }).format(
    new Date(`${iso}T09:00:00+03:30`),
  );

function collectSchema(html) {
  const types = new Set();
  const modified = new Set();
  const ratings = [];
  let found = false;

  const walk = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    const type = value["@type"];
    if (typeof type === "string") types.add(type);
    else if (Array.isArray(type)) {
      for (const item of type) if (typeof item === "string") types.add(item);
    }
    if (typeof value.dateModified === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.dateModified)) {
      modified.add(value.dateModified);
    }
    if (value.aggregateRating && typeof value.aggregateRating === "object") {
      ratings.push(value.aggregateRating);
    }
    for (const child of Object.values(value)) walk(child);
  };

  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      found = true;
      walk(data);
    } catch {
      /* خطای JSON در جای دیگری گزارش می‌شود */
    }
  }
  return { types, modified, ratings, found };
}

function checkBlankTargets(html, file) {
  for (const m of html.matchAll(/<a\b[^>]*\btarget=["']_blank["'][^>]*>/gi)) {
    const relAttr = (m[0].match(/\brel=["']([^"']*)["']/i) || [])[1] || "";
    if (!/\bnoopener\b/i.test(relAttr)) {
      fail('لینک target="_blank" بدون rel="noopener" است.', file);
    }
  }
}

function checkSchema(html, file, schema) {
  const name = path.basename(file);

  if (schema.ratings.length) {
    for (const rating of schema.ratings) {
      if (!rating.ratingValue || !(rating.reviewCount || rating.ratingCount)) {
        fail("aggregateRating بدون داده‌ی واقعی ثبت شده است؛ ratingValue و reviewCount/ratingCount لازم است.", file);
      }
    }
  } else if (schema.types.has("AggregateRating")) {
    fail("aggregateRating بدون داده‌ی واقعی ثبت شده است؛ ratingValue و reviewCount/ratingCount لازم است.", file);
  }

  if (GUIDE_PAGES.has(name)) {
    if (!schema.types.has("Article") && !schema.types.has("HowTo")) {
      fail("اسکیمای Article یا HowTo روی صفحه‌ی راهنما نیست.", file);
    }
    if (!schema.types.has("BreadcrumbList")) fail("اسکیمای BreadcrumbList روی صفحه‌ی راهنما نیست.", file);
    if (!schema.types.has("LegalService")) fail("اسکیمای LegalService روی صفحه‌ی راهنما نیست.", file);
    if (!schema.types.has("Person")) fail("اسکیمای Person روی صفحه‌ی راهنما نیست.", file);
  }
  if (FAQ_GUIDES.has(name) && !schema.types.has("FAQPage")) {
    fail("اسکیمای FAQPage روی صفحه‌ی راهنما نیست.", file);
  }
  if (name === "index.html") {
    if (!schema.types.has("WebSite")) fail("اسکیمای WebSite در صفحه‌ی اصلی نیست.", file);
    if (!schema.types.has("SearchAction")) fail("اسکیمای SearchAction در صفحه‌ی اصلی نیست.", file);
  }
  if (name === "tarafe-vekalat.html" && !schema.types.has("Service")) {
    fail("اسکیمای Service در صفحه‌ی تعرفه وکالت نیست.", file);
  }
  if (name === "samaneha.html" && !schema.types.has("ItemList")) {
    fail("اسکیمای ItemList در صفحه‌ی سامانه‌ها نیست.", file);
  }
  if (name === "about.html" && (!schema.types.has("AboutPage") || !schema.types.has("Person"))) {
    fail("اسکیمای AboutPage و Person در صفحه‌ی درباره‌ما کامل نیست.", file);
  }

  // تاریخ «آخرین بازبینی» دیده‌شده باید با dateModified اسکیما یکی باشد
  if (schema.modified.size && /vk-verified/.test(html)) {
    const match = decodeHtml(html).match(/آخرین بازبینی:\s*([^<—\n]+)/);
    if (!match) {
      warn(`${rel(file)}: تاریخ «آخرین بازبینی» در متن دیده‌شده پیدا نشد.`);
    } else {
      const expected = [...schema.modified].map((iso) => faDate(iso));
      const actual = match[1].trim();
      if (!expected.includes(actual)) {
        fail(`تاریخ «آخرین بازبینی» (${actual}) با dateModified (${expected.join("، ")}) نمی‌خواند.`, file);
      }
    }
  }
}

function checkPage(file) {
  const html = fs.readFileSync(file, "utf8");
  const isArticle = rel(file).startsWith(`ghanoon${path.sep}`);
  const is404 = path.basename(file) === "404.html";

  if (!/<html[^>]*\blang=["']fa["']/i.test(html)) warn(`${rel(file)}: lang="fa" در تگ html نیست.`);
  if (!/<html[^>]*\bdir=["']rtl["']/i.test(html)) warn(`${rel(file)}: dir="rtl" در تگ html نیست.`);
  if (!/<meta[^>]*\bcharset=/i.test(html)) warn(`${rel(file)}: meta charset نیست.`);
  if (!/<meta[^>]*name=["']viewport["']/i.test(html)) warn(`${rel(file)}: meta viewport نیست.`);

  const title = ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").trim();
  if (!title) fail("تگ title نیست یا خالی است.", file);
  const noindexPage = /noindex/i.test(metaContent(html, "name", "robots"));
  const description = metaContent(html, "name", "description").trim();
  if (!description && !noindexPage) fail("meta description نیست یا خالی است.", file);
  const canonical = canonicalOf(html).trim();
  if (!canonical) {
    if (!is404 && !noindexPage) fail("لینک canonical نیست.", file);
  } else if (!noindexPage && !canonical.startsWith(SITE)) {
    fail(`canonical بیرون از دامنه است: ${canonical}`, file);
  }

  if (!noindexPage) {
    remember(seen.title, title, file, "عنوان");
    remember(seen.canonical, canonical, file, "canonical");
    remember(seen.description, description, file, "توضیح متا");
  }

  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      JSON.parse(m[1]);
    } catch (err) {
      fail(`اسکیمای JSON-LD نامعتبر است: ${err.message}`, file);
    }
  }

  const schema = collectSchema(html);
  if (schema.found) checkSchema(html, file, schema);
  checkBlankTargets(html, file);

  // متن صفحه در کد HTML رمزگذاری شده (data-x)؛ برای بررسی، اول روشن میشود
  if (isArticle && !/جایگزین مشاوره/.test(decodeHtml(html))) {
    fail("سلب‌مسئولیت «آموزشی است و جایگزین مشاوره نیست» در صفحه نیست.", file);
  }

  const ogImage = metaContent(html, "property", "og:image").trim();
  if (ogImage && ogImage.startsWith(SITE)) {
    const target = path.join(ROOT, ogImage.slice(SITE.length).replace(/^\/+/, ""));
    if (!fs.existsSync(target)) {
      const sibling = target.replace(/\.(png|jpg)$/i, (ext) => (ext.toLowerCase() === ".png" ? ".jpg" : ".png"));
      if (target !== sibling && fs.existsSync(sibling)) {
        warn(`${rel(file)}: og:image با پسوند دیگری موجود است: ${ogImage}`);
      } else if (pendingImageSlugs.has(path.basename(target, ".png"))) {
        warn(`${rel(file)}: og:image هنوز ساخته نشده (در صف تصویر است): ${ogImage}`);
      } else {
        fail(`og:image وجود ندارد: ${ogImage}`, file);
      }
    }
  }

  for (const ref of refsOf(html)) {
    try {
      checkRef(ref, file);
    } catch (err) {
      fail(`بررسی لینک «${ref}» خطا داد: ${err.message}`, file);
    }
  }
}

/* ---------- اجرا ---------- */

const ghanoonDir = path.join(ROOT, "ghanoon");
const rootPages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();
const articlePages = fs.existsSync(ghanoonDir)
  ? fs.readdirSync(ghanoonDir).filter((f) => f.endsWith(".html")).sort()
  : [];
const pages = [...rootPages.map((f) => path.join(ROOT, f)), ...articlePages.map((f) => path.join(ghanoonDir, f))];

for (const file of pages) {
  try {
    checkPage(file);
  } catch (err) {
    fail(`بررسی صفحه خطا داد: ${err.message}`, file);
  }
}

// JSONهای خط تولید
const jsonShapes = [
  [path.join(DAILY, "queue.json"), (d) => (d && Array.isArray(d.items) ? null : "فیلد items باید آرایه باشد")],
  [path.join(DAILY, "published.json"), (d) => (d && Array.isArray(d.posts) ? null : "فیلد posts باید آرایه باشد")],
  [path.join(DAILY, "review-queue.json"), (d) => (Array.isArray(d) ? null : "باید آرایه باشد")],
  [path.join(DAILY, "pending-images.json"), (d) => (Array.isArray(d) ? null : "باید آرایه باشد")],
  [path.join(DAILY, "instagram-pending.json"), (d) => (Array.isArray(d) ? null : "باید آرایه باشد")],
  [
    path.join(DAILY, "instagram-published.json"),
    (d) => (d && Array.isArray(d.posts) ? null : "فیلد posts باید آرایه باشد"),
  ],
];
for (const [file, shape] of jsonShapes) {
  if (!fs.existsSync(file)) {
    warn(`${rel(file)} وجود ندارد.`);
    continue;
  }
  try {
    const problem = shape(JSON.parse(fs.readFileSync(file, "utf8")));
    if (problem) fail(`ساختار JSON نادرست است: ${problem}`, file);
  } catch (err) {
    fail(`JSON نامعتبر: ${err.message}`, file);
  }
}

// JSON مطلب‌ها
const postsDir = path.join(DAILY, "posts");
const postFiles = fs.existsSync(postsDir) ? fs.readdirSync(postsDir).filter((f) => f.endsWith(".json")).sort() : [];
for (const name of postFiles) {
  const file = path.join(postsDir, name);
  const slug = name.replace(/\.json$/, "");
  let post;
  try {
    post = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    fail(`JSON نامعتبر: ${err.message}`, file);
    continue;
  }
  for (const key of ["title", "metaDescription", "articleText", "exampleText", "cardSummary"]) {
    if (typeof post[key] !== "string" || !post[key].trim()) fail(`فیلد «${key}» خالی یا ناموجود است.`, file);
  }
  for (const key of ["simple", "points"]) {
    if (!Array.isArray(post[key]) || post[key].length < 2) {
      fail(`فیلد «${key}» باید آرایه‌ای با دست‌کم دو مورد باشد.`, file);
    }
  }
  if (!Array.isArray(post.faq) || post.faq.length < 2) {
    fail("فیلد faq باید دست‌کم دو پرسش داشته باشد.", file);
  }
  if (post.slug && post.slug !== slug) fail(`slug با نام فایل نمی‌خواند: ${post.slug}`, file);
  if (!fs.existsSync(path.join(ghanoonDir, `${slug}.html`))) {
    warn(`${rel(file)}: صفحه‌ی ghanoon/${slug}.html وجود ندارد.`);
  }
  const texts = [
    post.title,
    post.metaDescription,
    post.exampleTitle,
    post.exampleText,
    post.cardSummary,
    post.imageCaption,
    ...(Array.isArray(post.simple) ? post.simple : []),
    ...(Array.isArray(post.points) ? post.points : []),
    ...(Array.isArray(post.faq) ? post.faq.flatMap((entry) => [entry && entry.q, entry && entry.a]) : []),
  ];
  const latin = new Set();
  for (const text of texts) {
    if (typeof text !== "string") continue;
    for (const m of text.matchAll(/[A-Za-z]{2,}/g)) latin.add(m[0]);
  }
  if (latin.size) warn(`${rel(file)}: واژه‌ی لاتین در متن: ${[...latin].slice(0, 6).join(", ")}`);
}

// sitemap.xml
let sitemapCount = 0;
const sitemapFile = path.join(ROOT, "sitemap.xml");
if (!fs.existsSync(sitemapFile)) {
  fail("sitemap.xml وجود ندارد.");
} else {
  const xml = fs.readFileSync(sitemapFile, "utf8");
  const locs = [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map((m) => m[1].trim()).filter(Boolean);
  sitemapCount = locs.length;
  for (const loc of locs) {
    if (!loc.startsWith(SITE)) {
      warn(`sitemap: نشانی بیرون از دامنه: ${loc}`);
      continue;
    }
    const clean = loc
      .slice(SITE.length)
      .split("#")[0]
      .split("?")[0]
      .replace(/^\/+/, "");
    const target = clean ? path.join(ROOT, clean) : path.join(ROOT, "index.html");
    if (!fs.existsSync(target)) fail(`sitemap: فایل مقصد وجود ندارد: ${loc}`);
    else if (clean && !/\.(html|xml|txt)$/i.test(clean)) warn(`sitemap: مقصد صفحه‌ی html نیست: ${loc}`);
  }
  for (const name of articlePages) {
    if (!xml.includes(`${SITE}/ghanoon/${name}`)) fail(`صفحه‌ی ghanoon/${name} در sitemap.xml نیست.`);
  }
}

// articles.html
const articlesFile = path.join(ROOT, "articles.html");
if (!fs.existsSync(articlesFile)) {
  fail("articles.html وجود ندارد.");
} else {
  const html = fs.readFileSync(articlesFile, "utf8");
  for (const marker of ["<!-- daily-posts:start -->", "<!-- daily-posts:end -->"]) {
    if (!html.includes(marker)) fail(`نشانه‌ی «${marker}» در articles.html نیست.`, articlesFile);
  }
}

// هماهنگی published.json با فایل‌ها و تصویرها
const publishedDoc = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(DAILY, "published.json"), "utf8"));
  } catch {
    return { posts: [] };
  }
})();
const imgDir = path.join(ROOT, "assets", "img", "ghanoon");
const imgFiles = fs.existsSync(imgDir) ? fs.readdirSync(imgDir) : [];
const publishedList = Array.isArray(publishedDoc.posts) ? publishedDoc.posts : [];
for (const entry of publishedList) {
  if (!entry || !entry.slug) continue;
  if (!fs.existsSync(path.join(ghanoonDir, `${entry.slug}.html`))) {
    fail(`published.json: صفحه‌ی ghanoon/${entry.slug}.html وجود ندارد.`);
  }
  const hasBase = imgFiles.some((f) => f === `${entry.slug}.png` || f === `${entry.slug}.jpg`);
  if (!hasBase) warn(`published.json: تصویر پایه‌ی ${entry.slug} وجود ندارد.`);
}

/* ---------- گزارش ---------- */

const lines = [
  `بررسی سایت: ${pages.length} صفحه‌ی HTML، ${sitemapCount} نشانی sitemap، ${postFiles.length} JSON مطلب`,
  errors.length ? `✖ ${errors.length} ایراد بازدارنده` : "✔ ایراد بازدارنده‌ای نیست",
];
if (warnings.length) lines.push(`⚠ ${warnings.length} هشدار`);
for (const e of errors.slice(0, 60)) lines.push(`✖ ${e}`);
if (errors.length > 60) lines.push(`… و ${errors.length - 60} ایراد دیگر`);
for (const w of warnings.slice(0, 40)) lines.push(`⚠ ${w}`);
if (warnings.length > 40) lines.push(`… و ${warnings.length - 40} هشدار دیگر`);
for (const line of lines) console.log(line);

process.exit(errors.length ? 1 : 0);
