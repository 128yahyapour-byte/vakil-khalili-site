#!/usr/bin/env node
/**
 * آرشیو دسته‌بندی‌شده‌ی ماده‌ها: صفحه‌ی ghanoon-archive.html را از روی مطلب‌های
 * منتشرشده می‌سازد؛ نوار دسته‌ها با شمارنده، کارت‌های یک‌خطی هر ماده به تفکیک دسته
 * و در پایان هر دسته پیوند «همه‌ی مقاله‌های همین دسته». بدون جستجو و فیلتر.
 *
 * اجرا:  node tools/daily-posts/archive.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const GHANOON = path.join(ROOT, "ghanoon");
const POSTS = path.join(DIR, "posts");
const PUBLISHED = path.join(DIR, "published.json");
const SITE = "https://vakilkhalili.ir";
const PAGE = path.join(ROOT, "ghanoon-archive.html");
const URL_ = `${SITE}/ghanoon-archive.html`;

const CATEGORIES = [
  {
    key: "khanevadeh",
    label: "خانواده",
    eyebrow: "ماده‌های خانواده",
    lead: "مهریه، طلاق، نفقه و پرونده‌های خانواده؛ توضیح به زبان ساده با مثال واقعی.",
    guide: "vakil-khanevadeh-mashhad.html",
  },
  {
    key: "keifari",
    label: "کیفری",
    eyebrow: "ماده‌های کیفری",
    lead: "کلاهبرداری، خیانت در امانت، ضرب و جرح و حوادث رانندگی؛ متن ماده و پیامد آن.",
    guide: "vakil-keifari-mashhad.html",
  },
  {
    key: "hoghoghi",
    label: "حقوقی و قراردادها",
    eyebrow: "ماده‌های حقوقی و قراردادها",
    lead: "قراردادها، تعهدات، بیع و دعاوی مالی؛ آنچه پیش از امضا یا شکایت باید بدانید.",
    guide: "vakil-hoghoghi-mashhad.html",
  },
  {
    key: "melki",
    label: "ملکی و ثبتی",
    eyebrow: "ماده‌های ملکی و ثبتی",
    lead: "سند مالکیت، ثبت معاملات املاک، تخلیه و اجاره؛ پرونده‌های ملکی به زبان ساده.",
    guide: "vakil-melki-mashhad.html",
  },
];

const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const faNum = (value) => Number(value).toLocaleString("fa-IR");

const isoDate = (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date(date));

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

function touchSitemap(loc, dateISO) {
  const file = path.join(ROOT, "sitemap.xml");
  if (!fs.existsSync(file)) return;
  const xml = fs.readFileSync(file, "utf8");
  const escaped = loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(<loc>${escaped}</loc>\\s*<lastmod>)[^<]*(</lastmod>)`);
  if (!pattern.test(xml)) return;
  fs.writeFileSync(file, xml.replace(pattern, `$1${dateISO}$2`));
}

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
        "worksFor": { "@id": "https://vakilkhalili.ir/#office" },
        "alumniOf": { "@type": "CollegeOrUniversity", "name": "دانشگاه فردوسی مشهد" },
        "hasCredential": {
          "@type": "EducationalOccupationalCredential",
          "credentialCategory": "license",
          "name": "پروانه وکالت شماره ۴۸۷۶۱"
        }
      }`;

const TITLE = "آرشیو ماده‌های قانونی به تفکیک دسته | دفتر وکالت خلیلی — وکیل مشهد";
const DESCRIPTION =
  "همه‌ی ماده‌های قانونی منتشرشده‌ی دفتر وکالت هاله خلیلی در مشهد، در چهار دسته‌ی خانواده، کیفری، حقوقی و قراردادها، و ملکی و ثبتی؛ با شمارش هر دسته و لینک مستقیم به صفحه‌ی هر ماده.";

export function renderArchive(groups, total, dateISO) {
  const tabs = groups
    .map(
      (group) =>
        `      <a class="vk-archive__tab" href="#daste-${group.key}">${esc(group.label)} <span class="vk-archive__count">${faNum(
          group.posts.length
        )}</span></a>`
    )
    .join("\n");

  const sections = groups
    .map((group, index) => {
      const items = group.posts
        .map((post) => {
          const label = post.article ? `<strong>${esc(post.article)}</strong> ` : "";
          return `        <li class="vk-archive__item"><a href="ghanoon/${post.slug}.html">${label}${esc(post.title)}</a></li>`;
        })
        .join("\n");
      const classes = index % 2 === 0 ? "vk-section vk-section--sand" : "vk-section";
      return `  <section class="${classes}" id="daste-${group.key}">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">${esc(group.eyebrow)}</p>
        <h2>${esc(group.label)} — ${faNum(group.posts.length)} ماده</h2>
        <p>${esc(group.lead)}</p>
      </div>
      <ul class="vk-archive__list">
${items}
      </ul>
      <p class="vk-archive__more">
        <a class="vk-link" href="${group.guide}">همه‌ی مقاله‌های همین دسته</a>
      </p>
    </div>
  </section>
`;
    })
    .join("\n");

  const listItems = groups
    .map(
      (group, index) => `          {
            "@type": "ListItem",
            "position": ${index + 1},
            "url": "${SITE}/${group.guide}",
            "name": "${esc(group.label)}"
          }`
    )
    .join(",\n");

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(TITLE)}</title>
  <meta name="description" content="${esc(DESCRIPTION)}">
  <meta name="keywords" content="آرشیو ماده‌های قانونی, ماده‌های قانون مدنی, ماده‌های قانون مجازات اسلامی, قانون ثبت اسناد و املاک, وکیل خانواده مشهد, وکیل کیفری مشهد, وکیل حقوقی مشهد, وکیل ملکی مشهد">
  <meta name="author" content="هاله خلیلی">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
  <link rel="canonical" href="${URL_}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="fa_IR">
  <meta property="og:site_name" content="دفتر وکالت خلیلی — وکیل مشهد">
  <meta property="og:title" content="${esc(TITLE)}">
  <meta property="og:description" content="${esc(DESCRIPTION)}">
  <meta property="og:url" content="${URL_}">
  <meta property="og:image" content="${SITE}/assets/img/portrait.jpg">
  <meta property="og:image:width" content="800">
  <meta property="og:image:height" content="967">
  <meta property="og:image:alt" content="هاله خلیلی — وکیل پایه یک دادگستری در مشهد">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(TITLE)}">
  <meta name="twitter:description" content="${esc(DESCRIPTION)}">
  <meta name="twitter:image" content="${SITE}/assets/img/portrait.jpg">
  <meta name="twitter:image:alt" content="هاله خلیلی — وکیل پایه یک دادگستری در مشهد">
  <meta name="theme-color" content="#0c1b2e">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a1524">
  <link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@500;700&family=Vazirmatn:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/main.css">

  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": "${URL_}",
        "url": "${URL_}",
        "name": "${esc(TITLE)}",
        "description": "${esc(DESCRIPTION)}",
        "isPartOf": { "@id": "https://vakilkhalili.ir/#office" },
        "publisher": { "@id": "https://vakilkhalili.ir/#office" },
        "inLanguage": "fa-IR",
        "datePublished": "${dateISO}",
        "dateModified": "${dateISO}",
        "breadcrumb": { "@id": "${URL_}#breadcrumb" },
        "mainEntity": { "@id": "${URL_}#list" }
      },
      {
        "@type": "ItemList",
        "@id": "${URL_}#list",
        "name": "آرشیو دسته‌بندی‌شده‌ی ماده‌های قانونی",
        "numberOfItems": ${total},
        "itemListElement": [
${listItems}
        ]
      },
      {
        "@type": "BreadcrumbList",
        "@id": "${URL_}#breadcrumb",
        "itemListElement": [
          {
            "@type": "ListItem",
            "position": 1,
            "name": "دفتر وکالت خلیلی",
            "item": "${SITE}/"
          },
          {
            "@type": "ListItem",
            "position": 2,
            "name": "راهنماها و مقالات حقوقی",
            "item": "${SITE}/articles.html"
          },
          {
            "@type": "ListItem",
            "position": 3,
            "name": "آرشیو ماده‌های قانونی",
            "item": "${URL_}"
          }
        ]
      },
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
    <a class="vk-brand" href="index.html">
      <span class="vk-brand__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="M4 6h16"/><path d="M4 6l-2.2 5.5M4 6l2.2 5.5"/><path d="M1.2 11.5a2.9 2.9 0 0 0 5.6 0"/><path d="M20 6l-2.2 5.5M20 6l2.2 5.5"/><path d="M17.2 11.5a2.9 2.9 0 0 0 5.6 0"/><path d="M7.5 20h9"/><circle cx="12" cy="3.5" r="1"/></svg>
      </span>
      <span>
        <span class="vk-brand__name">دفتر وکالت خلیلی</span>
        <span class="vk-brand__tag">وکالت و مشاوره حقوقی</span>
      </span>
    </a>
    <div class="vk-header__actions">
      <a class="vk-header__nav vk-header__nav--calc" href="mashinhesab.html#calculator-list" aria-label="ماشین‌حساب‌های حقوقی">ماشین‌حساب‌ها</a>
      <a class="vk-header__nav" href="articles.html">مقالات قانونی</a>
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
            <a href="index.html">دفتر وکالت خلیلی</a>
            <span aria-hidden="true">›</span>
            <a href="articles.html">راهنماها و مقالات حقوقی</a>
            <span aria-hidden="true">›</span>
            <span>آرشیو ماده‌های قانونی</span>
          </p>
        </nav>
        <p class="vk-eyebrow">آرشیو ماده‌های قانونی</p>
        <h1 class="vk-hero__title" style="margin-bottom:16px">آرشیو ماده‌های قانونی به تفکیک دسته</h1>
        <p class="vk-hero__lead">
          همه‌ی ${faNum(total)} ماده‌ای که تا امروز منتشر شده، یک‌جا و به تفکیک دسته:
          خانواده، کیفری، حقوقی و قراردادها، ملکی و ثبتی. هر ماده یک خط عنوان دارد و با لینک
          به صفحه‌ی همان ماده باز می‌شود.
        </p>
        <div class="vk-hero__actions" style="margin-top:24px">
          <a class="vk-btn vk-btn--gold" href="tel:+989151195197">تماس با دفتر: ۰۹۱۵۱۱۹۵۱۹۷</a>
          <a class="vk-btn vk-btn--ghost" href="articles.html">راهنماهای حقوقی</a>
        </div>
      </div>
    </div>
  </section>

  <nav class="vk-archive__tabs" aria-label="دسته‌های ماده‌ها">
    <div class="vk-wrap vk-archive__tabs-inner">
${tabs}
    </div>
  </nav>

  <div class="vk-wrap vk-saved-filter" data-vk-saved-bar hidden>
    <div class="vk-filter__chips" role="group" aria-label="فیلتر صفحه‌های ذخیره‌شده">
      <button class="vk-chip" type="button" data-vk-saved-toggle aria-pressed="false">ذخیره‌شده‌ها <span class="vk-chip__num" data-vk-saved-count>۰</span></button>
    </div>
    <p class="vk-filter__status" data-vk-saved-status aria-live="polite" hidden></p>
  </div>

${sections}</main>

<a class="vk-call" href="tel:+989151195197" aria-label="تماس با دفتر وکالت خلیلی">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.1a2 2 0 0 1 2.1-.5c1 .3 1.9.6 2.9.7A2 2 0 0 1 22 16.9z"/></svg>
  تماس با ما
</a>

<footer class="vk-footer">
  <div class="vk-wrap">
    <div class="vk-footer__bottom" style="border-top:0;padding-top:0">
      <span>© <span data-vk-year>۱۴۰۴</span> دفتر وکالت خلیلی — تمامی حقوق محفوظ است.</span>
      <a class="vk-footer__rss" href="rss.xml">فید RSS</a>
      <span>
        طراحی شده توسط
        <a class="vk-footer__credit" href="https://128y.ir/" target="_blank" rel="noopener">128Y</a>
      </span>
    </div>
  </div>
</footer>

<script src="assets/js/main.js"></script>
</body>
</html>
`;
}

export function updateArchive() {
  const published = readJson(PUBLISHED, { posts: [] });
  const publishedPosts = Array.isArray(published.posts) ? published.posts : [];
  const dateOf = new Map(publishedPosts.map((p) => [p.slug, p.date || ""]));
  const articleOf = new Map(publishedPosts.map((p) => [p.slug, p.article || ""]));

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
        article: post.article || articleOf.get(slug) || "",
        category: post.category || "hoghoghi",
        date: post.publishDate || dateOf.get(slug) || "",
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.slug.localeCompare(b.slug));

  const groups = CATEGORIES.map((category) => ({
    ...category,
    posts: posts.filter((post) => post.category === category.key),
  }));
  const total = groups.reduce((sum, group) => sum + group.posts.length, 0);
  if (!total) {
    console.log("ماده‌ای برای آرشیو نیست.");
    return 0;
  }

  const dateISO = isoDate(new Date());
  fs.writeFileSync(PAGE, renderArchive(groups, total, dateISO));
  touchSitemap(URL_, dateISO);
  console.log(`✔ آرشیو به‌روز شد: ${faNum(total)} ماده در ${faNum(groups.length)} دسته`);
  return total;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  updateArchive();
}
