#!/usr/bin/env node
/**
 * ورود مطلب‌های آماده (posts/<slug>.json) به سایت، بدون فراخوانی مدل.
 *
 * برای هر JSON که صفحه یا ردیف منتشرشده ندارد:
 *   صفحه‌ی ghanoon/<slug>.html ساخته می‌شود، به sitemap.xml اضافه می‌شود،
 *   در published.json ثبت می‌شود، در فهرست تصویرهای در انتظار می‌آید
 *   و در پایان articles.html، rss.xml، مطالب مرتبط، آرشیو و فهرست جستجو
 *   بازسازی و متن صفحه‌ها رمزگذاری می‌شود.
 *
 * اجرا:  node tools/daily-posts/import-posts.mjs
 * (idempotent است: مطلبی که صفحه و ردیف دارد دوباره ساخته نمی‌شود.)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage, updateArticlesIndex, updateSitemap, updateRss, isoDate, faDate } from "./generate.mjs";
import { updateRelated } from "./related.mjs";
import { updateArchive } from "./archive.mjs";
import { updateSearchIndex } from "./search-index.mjs";
import { obfuscatePages } from "../obfuscate/encode.mjs";
import { updateServiceDesk } from "./service-desk.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const POSTS = path.join(DIR, "posts");
const PAGES = path.join(ROOT, "ghanoon");
const PUBLISHED_FILE = path.join(DIR, "published.json");
const PENDING_IMAGES = path.join(DIR, "pending-images.json");

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

/** تاریخ کامل فارسی از تاریخ ISO؛ faDate خودش فقط شیء تاریخ می‌پذیرد. */
const faOf = (iso) => {
  const date = new Date(`${iso}T09:00:00+03:30`);
  return Number.isNaN(date.getTime()) ? faDate(new Date()) : faDate(date);
};

const published = readJson(PUBLISHED_FILE, { posts: [] });
if (!Array.isArray(published.posts)) published.posts = [];
const pendingImages = readJson(PENDING_IMAGES, []);
const pending = Array.isArray(pendingImages) ? pendingImages : [];

const today = isoDate(new Date());
const files = fs.existsSync(POSTS)
  ? fs.readdirSync(POSTS).filter((f) => f.endsWith(".json")).sort()
  : [];

let imported = 0;
let skipped = 0;

for (const file of files) {
  const slug = file.replace(/\.json$/, "");
  const post = readJson(path.join(POSTS, file), null);
  if (!post) {
    console.error(`✖ JSON خوانده نشد: ${slug}`);
    continue;
  }
  if (!Array.isArray(post.simple) || !post.simple.length || !post.articleText) {
    console.error(`✖ JSON ناقص است (simple یا articleText): ${slug}`);
    continue;
  }
  if (!post.law || !post.article) {
    console.error(`✖ قانون یا ماده در JSON نیست: ${slug}`);
    continue;
  }

  const pageFile = path.join(PAGES, `${slug}.html`);
  const entry = published.posts.find((p) => p.slug === slug);
  if (fs.existsSync(pageFile) && entry) {
    skipped += 1;
    continue;
  }

  const publishDate = post.publishDate || (entry && entry.date) || today;
  const dateFa = post.dateFa || faOf(publishDate);
  const item = {
    slug,
    law: post.law,
    article: post.article,
    topic: post.topic || "",
    category: post.category || "hoghoghi",
  };

  fs.mkdirSync(PAGES, { recursive: true });
  fs.writeFileSync(pageFile, renderPage({ ...post, slug }, item, publishDate, dateFa, publishDate));
  updateSitemap(slug, publishDate);

  if (!entry) {
    published.posts.push({
      slug,
      title: post.title,
      summary: post.cardSummary || post.title,
      date: publishDate,
      article: post.article,
    });
  }

  if (!pending.some((p) => p.slug === slug)) {
    pending.push({
      slug,
      title: post.title,
      article: post.article,
      law: post.law,
      caption: post.imageCaption || post.title,
    });
  }

  imported += 1;
  console.log(`✔ وارد شد: ghanoon/${slug}.html`);
}

/* میز خدمت هوشمند: کادر «الان چه کاری دارید؟» در صفحه‌های راهنما و ماده */
const desks = updateServiceDesk();

if (imported) {
  fs.writeFileSync(PUBLISHED_FILE, JSON.stringify(published, null, 2));
  fs.writeFileSync(PENDING_IMAGES, JSON.stringify(pending, null, 2));
  updateArticlesIndex(published.posts);
  updateRss(published.posts, today);
  updateRelated();
  updateArchive();
  updateSearchIndex();
}

if (imported || desks) obfuscatePages();

console.log(`ورود مطلب‌های آماده: ${imported} مطلب تازه، ${skipped} مطلب از قبل کامل.`);
if (!imported && !files.length) process.exit(1);
