#!/usr/bin/env node
/**
 * ترمیم سئوی یک‌باره و قابل تکرار (idempotent) برای صفحه‌های مطلب:
 * ۱) لینک «مقالات قانونی» در هدر هر صفحه‌ی ghanoon
 * ۲) تبدیل اسکیمای WebPage به WebPage+Article با author و image
 * ۳) لینک‌سازی داخلی میان مطلب‌های هم‌دسته (تا سه مطلب) در بلوک «راهنماهای مرتبط»
 * ۴) لنگرنام کارت‌های articles.html بر پایه‌ی شماره ماده + تیتر (به‌جای متن یکسان)
 * ۵) ثبت برچسب ماده در published.json تا بازتولیدهای بعدی هم همین لنگرها را بسازند
 * اجرا:  node tools/daily-posts/seo-patch.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");

const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const queue = JSON.parse(fs.readFileSync(path.join(DIR, "queue.json"), "utf8")).items;
const published = JSON.parse(fs.readFileSync(path.join(DIR, "published.json"), "utf8"));
const ghanoonDir = path.join(ROOT, "ghanoon");
const START = "<!-- daily-posts:start -->";
const END = "<!-- daily-posts:end -->";

/* ---------- ۱ تا ۳: صفحه‌های ghanoon ---------- */

for (const file of fs.readdirSync(ghanoonDir).filter((f) => f.endsWith(".html"))) {
  const slug = path.basename(file, ".html");
  const item = queue.find((entry) => entry.slug === slug);
  const file_ = path.join(ghanoonDir, file);
  let html = fs.readFileSync(file_, "utf8");
  const before = html;

  // ۱) لینک مقالات در هدر
  if (!html.includes("vk-header__nav")) {
    html = html.replace(
      `<div class="vk-header__actions">\n      <a class="vk-btn vk-btn--gold" href="tel:+989151195197">تماس تلفنی</a>`,
      `<div class="vk-header__actions">\n      <a class="vk-header__nav vk-header__nav--calc" href="../mashinhesab.html#calculator-list" aria-label="ماشین‌حساب‌های حقوقی">ماشین‌حساب‌ها</a>\n      <a class="vk-header__nav" href="../articles.html">مقالات قانونی</a>\n      <a class="vk-btn vk-btn--gold" href="tel:+989151195197">تماس تلفنی</a>`
    );
  }

  // ۲) اسکیمای Article
  html = html.replace(`"@type": "WebPage",`, `"@type": ["WebPage", "Article"],`);
  if (!html.includes(`"author": { "@id": "https://vakilkhalili.ir/#lawyer" },`)) {
    html = html.replace(
      `        "about": { "@id": "https://vakilkhalili.ir/#lawyer" },`,
      `        "about": { "@id": "https://vakilkhalili.ir/#lawyer" },\n        "author": { "@id": "https://vakilkhalili.ir/#lawyer" },\n        "image": "https://vakilkhalili.ir/assets/img/ghanoon/${slug}.png",`
    );
  }

  // ۳) لینک مطلب‌های هم‌دسته
  if (item) {
    const siblings = queue
      .filter((entry) => entry.category === item.category && entry.slug !== slug)
      .filter((entry) => fs.existsSync(path.join(ghanoonDir, `${entry.slug}.html`)))
      .slice(0, 3);
    if (siblings.length && !html.includes(`href="${siblings[0].slug}.html"`)) {
      const linksHtml = siblings.map((entry) => `<a href="${entry.slug}.html">${esc(entry.article)}: ${esc(entry.topic)}</a>`).join(" · ");
      html = html.replace(
        /(<strong>راهنماهای مرتبط در همین سایت:<\/strong>\s*<a href="\.\.\/vakil-[a-z-]+\.html">[^<]+<\/a>)/,
        `$1 · ${linksHtml}`
      );
    }
  }

  if (html !== before) {
    fs.writeFileSync(file_, html);
    console.log(`✔ سئوی صفحه به‌روز شد: ${slug}`);
  }
}

/* ---------- ۴ و ۵: لنگرهای articles.html و برچسب ماده در published.json ---------- */

let publishedChanged = false;
for (const post of published.posts) {
  const item = queue.find((entry) => entry.slug === post.slug);
  if (item && !post.article) {
    post.article = item.article;
    publishedChanged = true;
  }
}
if (publishedChanged) {
  fs.writeFileSync(path.join(DIR, "published.json"), JSON.stringify(published, null, 2));
}

const articlesFile = path.join(ROOT, "articles.html");
let articlesHtml = fs.readFileSync(articlesFile, "utf8");
const start = articlesHtml.indexOf(START);
const end = articlesHtml.indexOf(END);
if (start !== -1 && end !== -1) {
  const INDEX_BATCH = 12;
  const categoryOf = (slug) => queue.find((entry) => entry.slug === slug)?.category || "";
  const categories = {};
  const cards = [...published.posts]
    .reverse()
    .map((post, index) => {
      const label = post.article ? `${esc(post.article)}: ` : "";
      const more = index >= INDEX_BATCH ? " vk-card--more" : "";
      const category = categoryOf(post.slug);
      if (category) categories[post.slug] = category;
      const catAttr = category ? ` data-category="${category}"` : "";
      return `\t\t<li class="vk-card vk-reveal${more}"${catAttr}>\n\t\t\t<h3>${esc(post.title)}</h3>\n\t\t\t<p>${esc(post.summary)}</p>\n\t\t\t<a class="vk-link" href="ghanoon/${post.slug}.html">${label}${esc(post.title)}</a>\n\t\t</li>`;
    })
    .join("\n\n");
  let next = articlesHtml.slice(0, start) + `${START}\n${cards}\n\t\t${END}` + articlesHtml.slice(end + END.length);
  next = next.replace(
    /(<script type="application\/json" id="daily-categories">)[\s\S]*?(<\/script>)/,
    `$1${JSON.stringify(categories)}$2`
  );
  if (next !== articlesHtml) {
    fs.writeFileSync(articlesFile, next);
    console.log("✔ لنگرنام کارت‌های articles.html به‌روز شد.");
  }
}
