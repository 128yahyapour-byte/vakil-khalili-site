#!/usr/bin/env node
/**
 * جای‌گذاری تصویر اختصاصی نهایی در صفحه‌های مطلب:
 * درج figure با WebP/JPG، تعویض og:image و به‌روزرسانی JSON مطلب تا بازتولیدهای بعدی هم تصویر را نگه دارند.
 * اجرا:  node tools/daily-posts/patch-art.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const SITE = "https://vakilkhalili.ir";
const DONE = path.join(DIR, "art-done.json");
const MANIFEST = path.join(DIR, "art-manifest.json");

const escAttr = (value) =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const done = fs.existsSync(DONE) ? JSON.parse(fs.readFileSync(DONE, "utf8")) : [];
if (!done.length) {
  console.log("تصویری برای جای‌گذاری نیست.");
  process.exit(0);
}

const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : [];
const captionOf = (slug) => {
  const entry = manifest.find((item) => item.slug === slug);
  return (entry && entry.caption) || "";
};

for (const slug of done) {
  const file = path.join(ROOT, "ghanoon", `${slug}.html`);
  const jsonFile = path.join(DIR, "posts", `${slug}.json`);
  if (!fs.existsSync(file)) continue;

  // JSON مطلب به‌روز شود تا بازتولیدهای بعدی هم تصویر را نگه دارند
  if (fs.existsSync(jsonFile)) {
    const post = JSON.parse(fs.readFileSync(jsonFile, "utf8"));
    post.artImage = `${SITE}/assets/img/ghanoon/${slug}-art.jpg`;
    if (!post.artCaption) post.artCaption = captionOf(slug);
    fs.writeFileSync(jsonFile, JSON.stringify(post, null, 2));
  }

  let html = fs.readFileSync(file, "utf8");
  if (html.includes(`ghanoon/${slug}-art.webp`)) {
    console.log(`از قبل جای‌گذاری شده: ${slug}`);
    continue;
  }

  const caption = captionOf(slug);
  const figure = `  <section class="vk-section vk-section--sand" id="art" style="padding-top:24px;padding-bottom:24px">
    <div class="vk-wrap">
      <figure class="vk-reveal" style="margin:0">
        <picture>
          <source srcset="${SITE}/assets/img/ghanoon/${slug}-art.webp" type="image/webp">
          <img src="${SITE}/assets/img/ghanoon/${slug}-art.jpg" alt="${escAttr(caption)}" width="1280" height="720" loading="lazy" style="width:100%;height:auto;border-radius:12px;display:block">
        </picture>
        <figcaption class="vk-contact__note" style="margin-top:8px">${escAttr(caption)}</figcaption>
      </figure>
    </div>
  </section>

`;
  const anchor = `  <section class="vk-section vk-section--navy" id="law">`;
  if (!html.includes(anchor)) {
    console.error(`✖ ${slug}: جای درج تصویر پیدا نشد.`);
    continue;
  }
  html = html.replace(anchor, `${figure}${anchor}`);

  // og:image و twitter:image به تصویر اختصاصی
  for (const ext of ["png", "jpg"]) {
    html = html.split(`assets/img/ghanoon/${slug}.${ext}`).join(`assets/img/ghanoon/${slug}-art.jpg`);
  }
  html = html.split(`<meta property="og:image:height" content="800">`).join(`<meta property="og:image:height" content="720">`);

  fs.writeFileSync(file, html);
  console.log(`✔ تصویر در صفحه جای‌گذاری شد: ${slug}`);
}
