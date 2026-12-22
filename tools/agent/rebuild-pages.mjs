#!/usr/bin/env node
/**
 * بازسازی صفحه‌های ghanoon/<slug>.html از روی JSON مطلب‌ها (posts/<slug>.json).
 *
 * با این کار تغییرِ قالب صفحه در generate.mjs (کلاس‌ها، ساختار، سئو) روی همه‌ی
 * صفحه‌های منتشرشده اعمال می‌شود، بدون آن‌که مطلب تازه‌ای تولید شود.
 *
 * اجرا:  node tools/agent/rebuild-pages.mjs [slug…]
 *   بدون slug: همه‌ی مطلب‌هایی که JSON دارند و صفحه‌شان موجود است بازسازی می‌شوند.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage, updateArticlesIndex, updateSitemap, updateRss, isoDate, faDate } from "../daily-posts/generate.mjs";
import { updateRelated } from "../daily-posts/related.mjs";
import { updateArchive } from "../daily-posts/archive.mjs";
import { updateSearchIndex } from "../daily-posts/search-index.mjs";
import { obfuscatePages } from "../obfuscate/encode.mjs";
import { updateServiceDesk } from "../daily-posts/service-desk.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const DAILY = path.join(ROOT, "tools", "daily-posts");
const POSTS = path.join(DAILY, "posts");
const PAGES = path.join(ROOT, "ghanoon");
const PUBLISHED_FILE = path.join(DAILY, "published.json");

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

const published = readJson(PUBLISHED_FILE, { posts: [] });
if (!Array.isArray(published.posts)) published.posts = [];

const today = isoDate(new Date());
const args = process.argv.slice(2).filter(Boolean);
const fromDisk = fs.existsSync(POSTS)
  ? fs.readdirSync(POSTS).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""))
  : [];
const slugs = args.length ? args : fromDisk;

let rebuilt = 0;
for (const slug of slugs) {
  const postFile = path.join(POSTS, `${slug}.json`);
  const post = readJson(postFile, null);
  if (!post) {
    console.error(`✖ JSON مطلب نیست: ${slug}`);
    continue;
  }
  if (!Array.isArray(post.simple) || !post.simple.length) {
    console.error(`✖ JSON ناقص است (simple): ${slug}`);
    continue;
  }
  if (!post.law || !post.article) {
    console.error(`⚠ قانون یا ماده در JSON نیست: ${slug} — بازسازی رد شد.`);
    continue;
  }
  const pageFile = path.join(PAGES, `${slug}.html`);
  if (!args.length && !fs.existsSync(pageFile)) continue;

  const entry = published.posts.find((p) => p.slug === slug);
  const publishDate = post.publishDate || (entry && entry.date) || today;
  const dateFa = post.dateFa || faDate(new Date(`${publishDate}T09:00:00+03:30`));
  const item = {
    slug,
    law: post.law || "",
    article: post.article || "",
    topic: post.topic || "",
    category: post.category || "hoghoghi",
  };

  fs.mkdirSync(PAGES, { recursive: true });
  fs.writeFileSync(pageFile, renderPage(post, item, publishDate, dateFa, today));
  updateSitemap(slug, publishDate);
  if (entry) {
    if (post.title) entry.title = post.title;
    if (post.cardSummary) entry.summary = post.cardSummary;
  }
  rebuilt += 1;
  console.log(`✔ بازسازی شد: ghanoon/${slug}.html`);
}

const desks = updateServiceDesk();

if (rebuilt) {
  fs.writeFileSync(PUBLISHED_FILE, JSON.stringify(published, null, 2));
  updateArticlesIndex(published.posts);
  updateRss(published.posts, today);
  updateRelated();
  updateArchive();
  updateSearchIndex();
}

if (rebuilt || desks) obfuscatePages();
console.log(`بازسازی صفحه‌ها تمام شد: ${rebuilt} از ${slugs.length}`);
if (!rebuilt && args.length) process.exit(1);
