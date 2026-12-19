#!/usr/bin/env node
/**
 * بازسازی tools/daily-posts/posts/<slug>.json از صفحه‌ی موجود
 * (برای مطلب‌هایی که پیش از ذخیره‌ی JSON منتشر شده‌اند).
 * اجرا:  node tools/daily-posts/extract-post.mjs <slug>
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");

const slug = process.argv[2];
if (!slug) {
  console.error("استفاده: node extract-post.mjs <slug>");
  process.exit(1);
}

const html = fs.readFileSync(path.join(ROOT, "ghanoon", `${slug}.html`), "utf8");
const published = JSON.parse(fs.readFileSync(path.join(DIR, "published.json"), "utf8"));
const queue = JSON.parse(fs.readFileSync(path.join(DIR, "queue.json"), "utf8")).items;

const item = queue.find((entry) => entry.slug === slug);
if (!item) {
  console.error(`${slug} در queue.json نیست.`);
  process.exit(1);
}

const unescape = (text) =>
  String(text)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

const match = (pattern, fallback = "") => {
  const found = html.match(pattern);
  return found ? unescape(found[1]) : fallback;
};

const section = (id) => {
  const start = html.indexOf(`id="${id}"`);
  if (start === -1) return "";
  return html.slice(start, html.indexOf("</section>", start));
};

const title = match(/<h1 class="vk-hero__title"[^>]*>([\s\S]*?)<\/h1>/);
const metaDescription = match(/<meta name="description" content="([\s\S]*?)">/);
const keywords = match(/<meta name="keywords" content="([\s\S]*?)">/);
const imageCaption = match(/<meta property="og:image:alt" content="([\s\S]*?)">/);
const dateFa = match(/انتشار: ([^·]+?) ·/) || "";

const lawSection = section("law");
const articleText = match(/<h3>[^<]*<\/h3>\s*<p>([\s\S]*?)<\/p>/, lawSection.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? "");

const simpleSection = section("simple");
const simple = [...simpleSection.matchAll(/<p class="vk-muted"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => unescape(m[1])).filter(Boolean);

const exampleSection = section("example");
const exampleTitle = match(/<h2>([\s\S]*?)<\/h2>/, exampleSection);
const exampleText = (exampleSection.match(/<p class="vk-muted"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || "";
const points = [...exampleSection.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => unescape(m[1])).filter(Boolean);

const faqSection = section("faq");
const faq = [...faqSection.matchAll(/<details[^>]*>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)]
  .map((m) => ({ q: unescape(m[1]), a: unescape(m[2]) }))
  .filter((entry) => entry.q && entry.a);

const pubEntry = published.posts.find((entry) => entry.slug === slug);

const post = {
  slug,
  title,
  metaDescription,
  keywords,
  articleText,
  simple,
  exampleTitle,
  exampleText: unescape(exampleText),
  points,
  faq,
  cardSummary: pubEntry?.summary || title,
  imageCaption,
  law: item.law,
  article: item.article,
  topic: item.topic,
  category: item.category,
  publishDate: pubEntry?.date || "",
  dateFa: unescape(dateFa),
};

const target = path.join(DIR, "posts", `${slug}.json`);
fs.mkdirSync(path.join(DIR, "posts"), { recursive: true });
fs.writeFileSync(target, JSON.stringify(post, null, 2));
console.log(`✔ بازسازی شد: ${target}`);
