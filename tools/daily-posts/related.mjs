#!/usr/bin/env node
/**
 * «مطالب مرتبط» خودکار و دوطرفه:
 * ۱) در هر صفحه‌ی ماده (ghanoon/*.html): سه تا پنج مطلب مرتبط از همان دسته (و در نبود
 *    به‌اندازه‌ی کافی، از موضوع مشابه) در بخش «راهنماهای مرتبط» درج می‌شود.
 * ۲) در هر صفحه‌ی راهنما (vakil-*.html): بخش «مطالب مرتبط» با ماده‌های روزانه‌ی همان دسته.
 * رابطه‌ی مرتبط‌بودن متقارن است و لینک‌های یک‌طرفه حذف می‌شوند تا پیوندها دوطرفه بمانند.
 *
 * اجرا:  node tools/daily-posts/related.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const GHANOON = path.join(ROOT, "ghanoon");
const POSTS = path.join(DIR, "posts");
const PUBLISHED = path.join(DIR, "published.json");

const START = "<!-- related-posts:start -->";
const END = "<!-- related-posts:end -->";
const MIN_RELATED = 3;
const MAX_RELATED = 5;

/** صفحه‌های راهنما و دسته‌ی هرکدام؛ صفحه‌ی «وکیل خانم» راهنمای عمومی است. */
const GUIDES = [
  { file: "vakil-khanevadeh-mashhad.html", category: "khanevadeh", title: "وکیل خانواده در مشهد" },
  { file: "vakil-keifari-mashhad.html", category: "keifari", title: "وکیل کیفری در مشهد" },
  { file: "vakil-hoghoghi-mashhad.html", category: "hoghoghi", title: "وکیل حقوقی و قراردادها در مشهد" },
  { file: "vakil-melki-mashhad.html", category: "melki", title: "وکیل ملکی و ثبتی در مشهد" },
  { file: "vakil-khan-mashhad.html", category: "", title: "وکیل خانم در مشهد" },
];

const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

/* ---------- رابطه‌ی متقارن مرتبط‌بودن ---------- */

const STOP = new Set([
  "قانون", "قانونی", "ماده", "ماده‌ی", "مواد", "و", "در", "به", "از", "که", "با", "برای", "تا", "را",
  "این", "آن", "یا", "هم", "چه", "چرا", "چگونه", "است", "هست", "شود", "کند", "پس", "هر", "یک",
]);

const wordsOf = (text) =>
  String(text || "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2 && !STOP.has(word));

function score(a, b) {
  let value = 0;
  if (a.category === b.category) value += 6;
  if (a.law && a.law === b.law) value += 2;
  const theirs = new Set(wordsOf(`${b.topic} ${b.title}`));
  for (const word of new Set(wordsOf(`${a.topic} ${a.title}`))) {
    if (theirs.has(word)) value += 1;
  }
  return value;
}

/* ---------- HTML ---------- */

const cardHtml = (post, hrefPrefix) => {
  const label = post.article ? `${post.article}: ${post.title}` : post.title;
  return `\t\t<li class="vk-card vk-reveal">
\t\t\t<h3>${esc(label)}</h3>
\t\t\t<p>${esc(post.summary)}</p>
\t\t\t<a class="vk-link" href="${hrefPrefix}${post.slug}.html">خواندن توضیح این ماده</a>
\t\t</li>`;
};

const listHtml = (items, hrefPrefix) =>
  `      ${START}\n      <ul class="vk-cards">\n${items.map((post) => cardHtml(post, hrefPrefix)).join("\n\n")}\n      </ul>\n      ${END}`;

export function updateRelated() {
  const published = readJson(PUBLISHED, { posts: [] });
  const publishedDates = new Map((published.posts || []).map((p) => [p.slug, p.date || ""]));

  const posts = fs
    .readdirSync(POSTS)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const post = readJson(path.join(POSTS, f), null);
      if (!post) return null;
      const slug = f.replace(/\.json$/, "");
      if (!fs.existsSync(path.join(GHANOON, `${slug}.html`))) return null;
      return {
        slug,
        title: post.title || slug,
        summary: post.cardSummary || post.title || "",
        category: post.category || "hoghoghi",
        topic: post.topic || "",
        article: post.article || "",
        date: post.publishDate || publishedDates.get(slug) || "",
      };
    })
    .filter(Boolean);

  /** تازه‌ترین مطلب اول */
  const newestFirst = (a, b) => String(b.date).localeCompare(String(a.date)) || a.slug.localeCompare(b.slug);
  const ordered = [...posts].sort(newestFirst);
  const bySlug = new Map(posts.map((post) => [post.slug, post]));

  const links = new Map(ordered.map((post) => [post.slug, new Set()]));

  for (const post of ordered) {
    const ranked = ordered
      .filter((other) => other.slug !== post.slug)
      .map((other) => ({ slug: other.slug, weight: score(post, other) }))
      .filter((entry) => entry.weight > 0)
      .sort((a, b) => b.weight - a.weight || newestFirst(bySlug.get(a.slug), bySlug.get(b.slug)));
    const sameCategory = ranked.filter((entry) => bySlug.get(entry.slug).category === post.category);
    const similar = ranked.filter((entry) => bySlug.get(entry.slug).category !== post.category);
    const list = links.get(post.slug);
    for (const entry of sameCategory) {
      if (list.size >= MAX_RELATED) break;
      list.add(entry.slug);
    }
    // اگر هم‌دسته‌ها کمتر از سه مورد بودند، از موضوع مشابه پر می‌شود
    for (const entry of similar) {
      if (list.size >= MIN_RELATED) break;
      list.add(entry.slug);
    }
  }

  // پیوندها دوطرفه شوند: لینک متقابل (در صورت جا داشتن) اضافه و لینک بی‌جواب حذف می‌شود
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const [from, targets] of links) {
      for (const to of [...targets]) {
        const back = links.get(to);
        if (!back) continue;
        if (!back.has(from) && back.size < MAX_RELATED) {
          back.add(from);
          changed = true;
        }
      }
    }
    for (const [from, targets] of links) {
      for (const to of [...targets]) {
        const back = links.get(to);
        if (!back || !back.has(from)) {
          targets.delete(to);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  const relatedOf = (slug) =>
    [...(links.get(slug) || [])]
      .map((other) => ({ slug: other, weight: score(bySlug.get(slug), bySlug.get(other)) }))
      .sort((a, b) => b.weight - a.weight || newestFirst(bySlug.get(a.slug), bySlug.get(b.slug)))
      .map((entry) => bySlug.get(entry.slug));

  let touched = 0;

  /* ---------- صفحه‌های ماده ---------- */

  for (const post of ordered) {
    const file = path.join(GHANOON, `${post.slug}.html`);
    let html = fs.readFileSync(file, "utf8");
    const before = html;
    const items = relatedOf(post.slug);
    if (!items.length) continue;

    // لینک‌های موردی که پیش‌تر داخل پاراگراف بلوک مرتبط درج شده بودند، برداشته می‌شوند
    const sectionStart = html.indexOf(`<section class="vk-section" id="related">`);
    if (sectionStart !== -1) {
      const sectionEnd = html.indexOf("</section>", sectionStart);
      const section = html.slice(sectionStart, sectionEnd);
      html =
        html.slice(0, sectionStart) +
        section.replace(/\s·\s<a href="[a-z0-9-]+\.html">[^<]*<\/a>/g, "") +
        html.slice(sectionEnd);
    }

    const block = listHtml(items, "");
    const blockStart = html.indexOf(START);
    const blockEnd = html.indexOf(END);
    if (blockStart !== -1 && blockEnd !== -1) {
      html = html.slice(0, blockStart) + block + html.slice(blockEnd + END.length);
    } else {
      const anchor = `      <p class="vk-contact__note">`;
      const at = html.indexOf(anchor);
      if (at === -1) {
        console.error(`✖ ${post.slug}: جای درج مطالب مرتبط پیدا نشد.`);
        continue;
      }
      html = html.slice(0, at) + `${block}\n` + html.slice(at);
    }

    if (html !== before) {
      fs.writeFileSync(file, html);
      touched += 1;
      console.log(`✔ مطالب مرتبط ${post.slug}: ${items.map((entry) => entry.slug).join("، ")}`);
    }
  }

  /* ---------- صفحه‌های راهنما ---------- */

  const guideBlock = (guide) => {
    const items =
      guide.category === "" ? ordered.slice(0, 6) : ordered.filter((post) => post.category === guide.category);
    if (!items.length) return "";
    const heading = guide.category === "" ? "تازه‌ترین ماده‌های قانونی" : "ماده‌های قانونی این دسته";
    const lead =
      guide.category === ""
        ? "توضیح ساده و مثال واقعی تازه‌ترین ماده‌های قانون، به قلم دفتر وکالت خلیلی در مشهد."
        : `توضیح ساده و مثال واقعی ماده‌های مرتبط با ${esc(guide.title)}، به قلم دفتر وکالت خلیلی.`;
    return `  <section class="vk-section" id="related-posts">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">مطالب مرتبط</p>
        <h2>${heading}</h2>
        <p>${lead}</p>
      </div>
${listHtml(items, "ghanoon/")}
    </div>
  </section>

`;
  };

  for (const guide of GUIDES) {
    const file = path.join(ROOT, guide.file);
    if (!fs.existsSync(file)) {
      console.error(`✖ صفحه‌ی راهنما نیست: ${guide.file}`);
      continue;
    }
    let html = fs.readFileSync(file, "utf8");
    const before = html;
    const block = guideBlock(guide);
    if (!block) continue;

    const sectionStart = html.indexOf(`<section class="vk-section" id="related-posts">`);
    if (sectionStart !== -1) {
      const sectionEnd = html.indexOf("</section>", sectionStart);
      const tail = sectionEnd === -1 ? sectionStart : sectionEnd + "</section>".length;
      const after = tail < html.length && html.slice(tail, tail + 2) === "\n\n" ? tail + 2 : tail;
      html = html.slice(0, sectionStart) + block + html.slice(after);
    } else {
      const anchor = `  <section class="vk-section" id="faq">`;
      const at = html.indexOf(anchor);
      if (at === -1) {
        console.error(`✖ ${guide.file}: جای درج بخش مطالب مرتبط پیدا نشد.`);
        continue;
      }
      html = html.slice(0, at) + block + html.slice(at);
    }

    if (html !== before) {
      fs.writeFileSync(file, html);
      touched += 1;
      console.log(`✔ مطالب مرتبط در ${guide.file}`);
    }
  }

  console.log(`مطالب مرتبط به‌روز شد: ${touched} صفحه`);
  return touched;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  updateRelated();
}
