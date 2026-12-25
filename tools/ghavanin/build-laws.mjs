#!/usr/bin/env node
/**
 * مرجع قوانین کشور — ساخت صفحه‌ی هاب (ghavanin.html) و صفحه‌ی هر قانون (ghavanin/<slug>.html)
 * از داده‌ی درون مخزن (tools/ghavanin/laws-data.mjs) و مطلب‌های موجود ghanoon.
 *
 * بدون سرویس بیرونی و بدون مدل؛ خروجی‌ها:
 *   ghavanin.html و ghavanin/<slug>.html
 *   به‌روزرسانی sitemap.xml، site-map.html، assets/js/search-index.js
 *   افزودن پیوند «مرجع قوانین» به سربرگ صفحه‌های موجود (یک‌بار و idempotent)
 *
 * اجرا: node tools/ghavanin/build-laws.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CATEGORIES,
  CATALOG,
  GUIDE_PAGES,
  CALCULATORS,
  GUIDE_SUGGESTIONS,
  CALCULATOR_SUGGESTIONS,
  LAW_SUGGESTIONS,
  lawTimeline,
  lawValidity,
  lawSourceLabel,
} from "./laws-data.mjs";
import { LAWS, toEnDigits } from "../daily-posts/bulk-laws.mjs";
import { updateSearchIndex } from "../daily-posts/search-index.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const OUT_DIR = path.join(ROOT, "ghavanin");
const PAGES_DIR = path.join(ROOT, "ghanoon");
const POSTS_DIR = path.join(ROOT, "tools", "daily-posts", "posts");
const SITE = "https://vakilkhalili.ir";
const PHONE = "+989151195197";
const WHATSAPP = "989151195197";
const TELEGRAM = "https://t.me/+989151195197";
const OFFICIAL = [
  { label: "سامانه ملی قوانین و مقررات", href: "https://qavanin.ir/", note: "جستجوی متن رسمی" },
  { label: "مرکز پژوهش‌های مجلس", href: "https://rc.majlis.ir/fa/law", note: "پایگاه رسمی قوانین" },
];

const now = new Date();
const isoToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(now);
const faToday = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "long" }).format(now);
const faNum = (value) => String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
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

/* ---------- مطلب‌های ماده‌های موجود در سایت ---------- */

const postsByLaw = new Map();
if (fs.existsSync(POSTS_DIR)) {
  for (const file of fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith(".json")).sort()) {
    const post = readJson(path.join(POSTS_DIR, file), null);
    if (!post || typeof post !== "object" || !post.law) continue;
    const list = postsByLaw.get(post.law) || [];
    const article = String(post.article || "");
    const number = Number(toEnDigits(article.replace(/[^\d۰-۹]/g, "")));
    list.push({
      slug: String(post.slug || file.replace(/\.json$/, "")),
      article,
      number: Number.isFinite(number) ? number : 99999,
      title: String(post.title || post.topic || ""),
      topic: String(post.topic || post.title || ""),
      publishDate: String(post.publishDate || ""),
    });
    postsByLaw.set(post.law, list);
  }
}
for (const list of postsByLaw.values()) {
  list.sort((a, b) => a.number - b.number || a.slug.localeCompare(b.slug));
}

const ghanoonPages = fs.existsSync(PAGES_DIR)
  ? fs.readdirSync(PAGES_DIR).filter((f) => f.endsWith(".html")).length
  : 0;

/* ---------- قانون‌ها و دسته‌ها ---------- */

const CATEGORY_MAP = new Map(CATEGORIES.map((category) => [category.id, category]));
const laws = CATALOG.map((entry, index) => {
  const category = CATEGORY_MAP.get(entry.cat) || CATEGORIES[0];
  const matchLaw = entry.matchLaw || (entry.site ? LAWS[entry.site] : "") || entry.title;
  const posts = matchLaw ? postsByLaw.get(matchLaw) || [] : [];
  const yearEn = String(toEnDigits(entry.year || "")).replace(/\D/g, "");
  const amended = String(entry.amended || "").trim();
  return {
    ...entry,
    index,
    category,
    catLabel: category.label,
    matchLaw,
    posts,
    href: `ghavanin/${entry.slug}.html`,
    canonical: `${SITE}/ghavanin/${entry.slug}.html`,
    yearEn,
    yearNum: Number(yearEn) || 0,
    status: amended ? "amended" : "valid",
    totalNum: typeof entry.total === "number" ? entry.total : -1,
    timeline: lawTimeline(entry),
    validity: lawValidity(entry),
  };
});
const usedLaws = new Set(laws.map((law) => law.matchLaw).filter(Boolean));
for (const lawName of postsByLaw.keys()) {
  if (!usedLaws.has(lawName)) console.warn(`⚠ قانون مطلب‌های سایت در فهرست مرجع نیست: ${lawName}`);
}

const recentLaws = [...laws]
  .filter((law) => law.recent)
  .sort((a, b) => {
    const yearsA = Number(toEnDigits(a.amended || a.year || "۰")) || 0;
    const yearsB = Number(toEnDigits(b.amended || b.year || "۰")) || 0;
    return yearsB - yearsA || a.index - b.index;
  });
const lawsWithSite = laws.filter((law) => law.posts.length > 0).length;
const totalArticlesOnSite = laws.reduce((sum, law) => sum + law.posts.length, 0);
const categoryCounts = new Map(CATEGORIES.map((category) => [category.id, 0]));
for (const law of laws) categoryCounts.set(law.cat, (categoryCounts.get(law.cat) || 0) + 1);

/* فیلترهای پیشرفته: سال تصب، وضعیت، دارای ماده در سایت و مرتب‌سازی */
const filterYears = (() => {
  const counts = new Map();
  for (const law of laws) {
    if (!law.yearEn) continue;
    counts.set(law.yearEn, (counts.get(law.yearEn) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([en, count]) => ({ en, label: faNum(en), count }))
    .sort((a, b) => Number(b.en) - Number(a.en));
})();
const validCount = laws.filter((law) => law.status === "valid").length;
const amendedCount = laws.filter((law) => law.status === "amended").length;
const countOrder = [...laws].sort(
  (a, b) =>
    b.totalNum - a.totalNum ||
    b.posts.length - a.posts.length ||
    b.yearNum - a.yearNum ||
    a.index - b.index,
);
const countRanks = new Map(countOrder.map((law, rank) => [law.href, rank]));
for (const law of laws) law.countRank = countRanks.get(law.href) || 0;

const SHORT_LABELS = {
  qm: "قانون مدنی",
  qma: "مجازات اسلامی",
  qaadm: "آیین دادرسی مدنی",
  qads: "آیین دادرسی کیفری",
  qtj: "قانون تجارت",
  qkar: "قانون کار",
  qhk: "حمایت خانواده",
  qth: "ثبت اسناد",
  qmal: "مالیات مستقیم",
  qpf: "پیش‌فروش",
};

/* ---------- قالب‌های مشترک ---------- */

const headerHtml = (prefix, current = "") => {
  const navLink = (key, href, label, extra = "") => {
    const currentAttr = current === key ? ' aria-current="page"' : "";
    return `      <a class="vk-header__nav${extra}" href="${prefix}${href}"${currentAttr}>${label}</a>`;
  };
  return `<header class="vk-header">
  <div class="vk-wrap vk-header__inner">
    <a class="vk-brand" href="${prefix}index.html">
      <span class="vk-brand__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="M4 6h16"/><path d="M4 6l-2.2 5.5M4 6l2.2 5.5"/><path d="M1.2 11.5a2.9 2.9 0 0 0 5.6 0"/><path d="M20 6l-2.2 5.5M20 6l2.2 5.5"/><path d="M17.2 11.5a2.9 2.9 0 0 0 5.6 0"/><path d="M7.5 20h9"/><circle cx="12" cy="3.5" r="1"/></svg>
      </span>
      <span>
        <span class="vk-brand__name">دفتر وکالت خلیلی</span>
        <span class="vk-brand__tag">وکالت و مشاوره حقوقی</span>
      </span>
    </a>
    <div class="vk-header__actions">
${navLink("calc", "mashinhesab.html", "ماشین‌حساب‌ها", " vk-header__nav--calc")}
${navLink("reference", "ghavanin.html", "مرجع قوانین")}
${navLink("articles", "articles.html", "مقالات قانونی")}
      <a class="vk-btn vk-btn--gold" href="tel:${PHONE}">تماس تلفنی</a>
    </div>
  </div>
</header>`;
};

const footerHtml = (prefix) => `<a class="vk-call" href="tel:${PHONE}" aria-label="تماس با دفتر وکالت خلیلی">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.1a2 2 0 0 1 2.1-.5c1 .3 1.9.6 2.9.7A2 2 0 0 1 22 16.9z"/></svg>
  تماس با ما
</a>

<footer class="vk-footer">
  <div class="vk-wrap">
    <div class="vk-footer__bottom" style="border-top:0;padding-top:0">
      <span>© <span data-vk-year>۱۴۰۴</span> دفتر وکالت خلیلی — تمامی حقوق محفوظ است.</span>
      <a class="vk-footer__rss" href="${prefix}rss.xml">فید RSS</a>
      <span>
        طراحی شده توسط
        <a class="vk-footer__credit" href="https://128y.ir/" target="_blank" rel="noopener">128Y</a>
      </span>
    </div>
  </div>
</footer>`;

const verifiedHtml = (prefix) => `<p class="vk-verified vk-gh-verified">
  <span class="vk-verified__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.3"/></svg></span>
  <span>بررسی و تأیید حقوقی:</span>
  <a href="${prefix}index.html#about">هاله خلیلی</a>
  <span>— آخرین بازبینی: ${esc(faToday)}</span>
</p>`;

const officeSchema = {
  "@type": "LegalService",
  "@id": `${SITE}/#office`,
  name: "دفتر وکالت خلیلی — وکیل مشهد",
  url: `${SITE}/`,
  telephone: PHONE,
  email: "office@khalili-law.ir",
  image: `${SITE}/assets/img/portrait.jpg`,
  areaServed: { "@type": "City", name: "مشهد" },
  address: {
    "@type": "PostalAddress",
    streetAddress: "بلوار صیاد شیرازی، نبش صیاد ۱۳، ساختمان ایساتیس، طبقه اول",
    addressLocality: "مشهد",
    addressRegion: "خراسان رضوی",
    addressCountry: "IR",
  },
};
const personSchema = {
  "@type": "Person",
  "@id": `${SITE}/#lawyer`,
  name: "هاله خلیلی",
  jobTitle: "وکیل پایه یک دادگستری",
  image: `${SITE}/assets/img/portrait.jpg`,
  worksFor: { "@id": `${SITE}/#office` },
};
const faqSchema = (id, questions) => ({
  "@type": "FAQPage",
  "@id": id,
  mainEntity: questions.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
});

const pageHead = ({ prefix, title, description, keywords, canonical, graph, extra = "" }) => `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="keywords" content="${esc(keywords)}">
  <meta name="author" content="هاله خلیلی">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="fa_IR">
  <meta property="og:site_name" content="دفتر وکالت خلیلی — وکیل مشهد">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${SITE}/assets/img/portrait.jpg">
  <meta property="og:image:width" content="800">
  <meta property="og:image:height" content="967">
  <meta property="og:image:alt" content="هاله خلیلی — وکیل پایه یک دادگستری در مشهد">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${SITE}/assets/img/portrait.jpg">
  <meta name="twitter:image:alt" content="هاله خلیلی — وکیل پایه یک دادگستری در مشهد">
  <meta name="theme-color" content="#0c1b2e">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a1524">
  <link rel="icon" href="${prefix}assets/img/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@500;700&family=Vazirmatn:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="${prefix}assets/css/main.css">
  <link rel="stylesheet" href="${prefix}assets/css/ghavanin.css">
${extra}
  <script type="application/ld+json">
${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2)}
  </script>
</head>`;

const footScripts = (prefix, extra = "") => `  <script src="${prefix}assets/js/main.js"></script>
${extra}  <script src="${prefix}assets/js/ghavanin.js"></script>
</body>
</html>`;

const officialLinksHtml = () =>
  OFFICIAL.map(
    (item) =>
      `<a class="vk-btn vk-btn--ghost" href="${item.href}" target="_blank" rel="noopener">${esc(item.label)}</a>`,
  ).join("\n          ");

const whatsappUrl = (text) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;

/* ---------- صفحه‌ی هاب ---------- */

function buildHub() {
  const canonical = `${SITE}/ghavanin.html`;
  const title = "مرجع قوانین کشور | کتابخانه‌ی جامع قوانین ایران — دفتر وکالت خلیلی";
  const description =
    "مرجع قوانین کشور: فهرست دسته‌بندی‌شده‌ی قوانین پایه، اصلی و پرکاربرد ایران با جستجو، آخرین اصلاحات، تعداد ماده‌ها و پیوند به متن رسمی و صفحه‌های آموزشی.";
  const keywords =
    "مرجع قوانین کشور, قوانین ایران, قانون مدنی, قانون مجازات اسلامی, قانون تجارت, قانون کار, قانون مالیات, متن قوانین, وکیل مشهد";
  const faqs = [
    {
      q: "آیا متن قوانین در این مرجع رسمی است؟",
      a: "این صفحه فهرست و راهنمای آموزشی است؛ متن رسمی و آخرین اصلاحات را در سامانه‌ی ملی قوانین و مقررات و پایگاه مرکز پژوهش‌های مجلس بررسی کنید.",
    },
    {
      q: "متن ماده‌های یک قانون را از کجا ببینم؟",
      a: "در صفحه‌ی هر قانون، فهرست ماده‌های موجود در سایت و پیوند مستقیم به متن رسمی آمده است؛ برای هر ماده می‌توانید مطلب آموزشی سایت را باز کنید.",
    },
    {
      q: "آخرین به‌روزرسانی این مرجع چه زمانی است؟",
      a: `این فهرست در ${faToday} بازبینی شده است؛ تاریخ هر قانون کنار صفحه‌ی آن و در سربرگ صفحه‌ها نمایش داده می‌شود.`,
    },
    {
      q: "اگر قانون مورد نظرم در فهرست نبود چه کنم؟",
      a: "از دکمه‌ی پیشنهاد قانون در بخش تماس استفاده کنید؛ فهرست قوانین به‌مرور گسترش می‌یابد و قانون‌های تازه به آن اضافه می‌شوند.",
    },
  ];
  const graph = [
    {
      "@type": ["WebPage", "CollectionPage"],
      "@id": canonical,
      url: canonical,
      name: title,
      description,
      isPartOf: { "@id": `${SITE}/#office` },
      publisher: { "@id": `${SITE}/#office` },
      inLanguage: "fa-IR",
      dateModified: isoToday,
      breadcrumb: { "@id": `${canonical}#breadcrumb` },
      mainEntity: { "@id": `${canonical}#list` },
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${canonical}?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "ItemList",
      "@id": `${canonical}#list`,
      name: "فهرست قوانین کشور",
      numberOfItems: laws.length,
      itemListElement: laws.map((law, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: law.canonical,
        name: law.title,
      })),
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${canonical}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "دفتر وکالت خلیلی", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "مرجع قوانین کشور", item: canonical },
      ],
    },
    faqSchema(`${canonical}#faq`, faqs),
    officeSchema,
    personSchema,
  ];

  const quickLaws = laws.filter((law) =>
    ["qm", "qma", "qaadm", "qads", "qtj", "qkar", "qhk", "qth", "qmal", "qpf"].includes(law.slug),
  );
  const quickLinks = quickLaws
    .map(
      (law) =>
        `<a class="vk-chip" href="${law.href}">${esc(SHORT_LABELS[law.slug] || law.title)}</a>`,
    )
    .join("\n          ");
  const catChips = [
    `<button class="vk-chip" type="button" data-gh-cat="all" aria-pressed="true">همه <span class="vk-chip__num">${faNum(laws.length)}</span></button>`,
    ...CATEGORIES.map(
      (category) =>
        `<button class="vk-chip" type="button" data-gh-cat="${category.id}" aria-pressed="false">${esc(category.label)} <span class="vk-chip__num">${faNum(categoryCounts.get(category.id) || 0)}</span></button>`,
    ),
  ].join("\n            ");

  const yearOptions = [
    `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-year" id="gh-year-all" value="" checked><label class="vk-chip" for="gh-year-all">همه‌ی سال‌ها</label></span>`,
    ...filterYears.map(
      (year) =>
        `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-year" id="gh-year-${year.en}" value="${year.en}"><label class="vk-chip" for="gh-year-${year.en}">${year.label}<span class="vk-chip__num">${faNum(year.count)}</span></label></span>`,
    ),
  ].join("\n            ");

  const statusOptions = [
    `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-status" id="gh-status-all" value="all" checked><label class="vk-chip" for="gh-status-all">همه</label></span>`,
    `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-status" id="gh-status-valid" value="valid"><label class="vk-chip" for="gh-status-valid">معتبر<span class="vk-chip__num">${faNum(validCount)}</span></label></span>`,
    `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-status" id="gh-status-amended" value="amended"><label class="vk-chip" for="gh-status-amended">اصلاح‌شده<span class="vk-chip__num">${faNum(amendedCount)}</span></label></span>`,
  ].join("\n            ");

  const sortOptions = [
    `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-sort" id="gh-sort-new" value="new" checked><label class="vk-chip" for="gh-sort-new">تازه‌ترین</label></span>`,
    `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-sort" id="gh-sort-old" value="old"><label class="vk-chip" for="gh-sort-old">قدیمی‌ترین</label></span>`,
    `<span class="vk-gh-opt"><input class="vk-gh-radio" type="radio" name="gh-sort" id="gh-sort-count" value="count"><label class="vk-chip" for="gh-sort-count">بیشترین ماده</label></span>`,
  ].join("\n            ");

  /* فیلتر بدون جاوااسکریپت با :has برای مرورگرهایی که آن را پشتیبانی می‌کنند */
  const advCss = [
    ...filterYears.flatMap((year) => [
      `body:has(#gh-year-${year.en}:checked) [data-gh-item]:not([data-gh-year="${year.en}"]) { display: none; }`,
      `body:has(#gh-year-${year.en}:checked) [data-gh-group]:not(:has([data-gh-item][data-gh-year="${year.en}"])) { display: none; }`,
    ]),
    `body:has(#gh-status-valid:checked) [data-gh-item]:not([data-gh-status="valid"]) { display: none; }`,
    `body:has(#gh-status-valid:checked) [data-gh-group]:not(:has([data-gh-item][data-gh-status="valid"])) { display: none; }`,
    `body:has(#gh-status-amended:checked) [data-gh-item]:not([data-gh-status="amended"]) { display: none; }`,
    `body:has(#gh-status-amended:checked) [data-gh-group]:not(:has([data-gh-item][data-gh-status="amended"])) { display: none; }`,
    `body:has(#gh-site-only:checked) [data-gh-item][data-gh-site="0"] { display: none; }`,
    `body:has(#gh-site-only:checked) [data-gh-group]:not(:has([data-gh-item][data-gh-site="1"])) { display: none; }`,
    `body:has(#gh-sort-new:checked) .vk-gh-grid > [data-gh-item] { order: var(--gh-new, 0); }`,
    `body:has(#gh-sort-old:checked) .vk-gh-grid > [data-gh-item] { order: var(--gh-old, 0); }`,
    `body:has(#gh-sort-count:checked) .vk-gh-grid > [data-gh-item] { order: var(--gh-count, 0); }`,
  ].join("\n");
  const advStyle = `  <style id="ghavanin-adv-css">\n${advCss}\n  </style>`;

  const recentCards = recentLaws
    .map(
      (law) => `<li class="vk-gh-recent__item">
            <a href="${law.href}">
              <span class="vk-gh-badge vk-gh-badge--new">تازه / اصلاح مهم</span>
              <strong>${esc(law.title)}</strong>
              <span>${esc(law.year)} · ${esc(law.catLabel)}${law.amended ? ` · آخرین اصلاح ${esc(law.amended)}` : ""}</span>
            </a>
          </li>`,
    )
    .join("\n          ");

  const groupsHtml = CATEGORIES.map((category) => {
    const groupLaws = laws.filter((law) => law.cat === category.id);
    if (!groupLaws.length) return "";
    return `      <section class="vk-gh-group" id="cat-${category.id}" data-gh-group data-gh-cat="${category.id}" aria-labelledby="gh-cat-${category.id}">
        <div class="vk-gh-group__head">
          <div>
            <p class="vk-eyebrow">${esc(category.label)}</p>
            <h2 id="gh-cat-${category.id}">${esc(category.label)}</h2>
            <p>${esc(category.blurb)}</p>
          </div>
          <span class="vk-gh-group__count">${faNum(groupLaws.length)} قانون</span>
        </div>
        <ul class="vk-gh-grid">
${groupLaws.map((law) => lawCardHtml(law, "")).join("\n")}
        </ul>
      </section>`;
  }).join("\n\n");

  const faqHtml = faqs
    .map(
      (item) => `        <details class="vk-gh-faq__item">
          <summary>${esc(item.q)}</summary>
          <p>${esc(item.a)}</p>
        </details>`,
    )
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
${pageHead({ prefix: "", title, description, keywords, canonical, graph, extra: advStyle })}
<body id="top">

<a class="vk-skip" href="#content">پرش به محتوا</a>

${headerHtml("", "reference")}

<main id="content">

  <section class="vk-gh-hero">
    <div class="vk-wrap vk-gh-hero__grid">
      <div class="vk-gh-hero__copy">
        <nav class="vk-crumbs vk-gh-crumbs" aria-label="مسیر صفحه">
          <p>
            <a href="index.html">دفتر وکالت خلیلی</a>
            <span aria-hidden="true">›</span>
            <span>مرجع قوانین کشور</span>
          </p>
        </nav>
        <p class="vk-eyebrow">مرجع قوانین کشور</p>
        <h1 class="vk-gh-hero__title">کتابخانه‌ی جامع قوانین ایران</h1>
        <p class="vk-gh-hero__lead">
          فهرست دسته‌بندی‌شده‌ی قوانین پایه، اصلی و پرکاربرد ایران؛ با جستجوی سریع، دسته‌بندی موضوعی،
          نمایش آخرین اصلاحات و پیوند مستقیم به متن رسمی. این مرجع برای یافتن سریع قانون، دیدن فهرست
          ماده‌های موجود در سایت و رسیدن به متن رسمی ساخته شده است.
        </p>
        <div class="vk-gh-hero__actions">
          <a class="vk-btn vk-btn--gold" href="#search">جستجو در قوانین</a>
          <a class="vk-btn vk-btn--ghost-light" href="#recent">تازه‌ترین قوانین</a>
          <a class="vk-btn vk-btn--ghost-light" href="tel:${PHONE}">مشاوره با دفتر</a>
        </div>
        ${verifiedHtml("")}
      </div>

      <aside class="vk-gh-hero__panel" aria-label="آمار مرجع قوانین">
        <p class="vk-gh-hero__panel-title">در یک نگاه</p>
        <ul class="vk-gh-stats">
          <li class="vk-gh-stat"><strong>${faNum(laws.length)}</strong><span>قانون در فهرست</span></li>
          <li class="vk-gh-stat"><strong>${faNum(totalArticlesOnSite)}</strong><span>صفحه‌ی ماده در سایت</span></li>
          <li class="vk-gh-stat"><strong>${faNum(lawsWithSite)}</strong><span>قانون دارای شرح ماده</span></li>
          <li class="vk-gh-stat"><strong>${faNum(ghanoonPages)}</strong><span>صفحه‌ی ماده‌ی منتشرشده</span></li>
          <li class="vk-gh-stat"><strong>${faNum(recentLaws.length)}</strong><span>قانون تازه یا اصلاح مهم</span></li>
        </ul>
        <p class="vk-gh-hero__panel-note">آخرین بازبینی فهرست: ${esc(faToday)}</p>
      </aside>
    </div>
  </section>

  <section class="vk-gh-quick" aria-labelledby="gh-quick-title">
    <div class="vk-wrap">
      <div class="vk-gh-quick__inner">
        <h2 id="gh-quick-title">قوانین کلیدی</h2>
        <div class="vk-gh-quick__links">
          ${quickLinks}
          <a class="vk-chip" href="articles.html">همه‌ی ماده‌های قانونی</a>
          <a class="vk-chip" href="ghanoon-archive.html">آرشیو ماده‌ها</a>
          <a class="vk-chip" href="#search">جستجوی ماده‌ها</a>
        </div>
      </div>
    </div>
  </section>

  <section class="vk-gh-search" id="search" aria-labelledby="gh-search-title">
    <div class="vk-wrap">
      <div class="vk-gh-search__panel">
        <div class="vk-gh-search__head">
          <p class="vk-eyebrow">جستجو و دسته‌بندی</p>
          <h2 id="gh-search-title">قانون مورد نظر را پیدا کنید</h2>
          <p>نام قانون، شماره‌ی ماده یا موضوع را بنویسید؛ هم قانون‌ها و هم ماده‌های موجود در سایت همان‌جا پیدا و فیلتر می‌شوند.</p>
        </div>
        <div class="vk-filter__bar">
          <label class="vk-filter__search" for="ghavanin-search">
            <span class="vk-filter__label">جستجوی قانون، ماده یا موضوع</span>
            <span class="vk-filter__field">
              <svg class="vk-filter__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
              <input class="vk-filter__input" id="ghavanin-search" type="search" placeholder="مثلاً چک، ارث، ماده ۵۶ قانون مدنی…" autocomplete="off" spellcheck="false" aria-describedby="ghavanin-status">
            </span>
          </label>
        <div class="vk-gh-hits" data-gh-hits hidden>
          <div class="vk-gh-hits__head">
            <p class="vk-eyebrow">ماده‌های قانونی</p>
            <p class="vk-gh-hits__status" role="status" aria-live="polite"><strong data-gh-hit-count>۰</strong> ماده در سایت پیدا شد.</p>
          </div>
          <ul class="vk-gh-hits__list" data-gh-hit-list></ul>
          <p class="vk-gh-hits__empty" data-gh-hit-empty hidden>ماده‌ای با این عبارت پیدا نشد؛ شماره‌ی ماده را به شکل «ماده ۵۶» بنویسید یا موضوع آن را جستجو کنید.</p>
          <div class="vk-gh-hits__more" data-gh-hit-more hidden>
            <button class="vk-chip" type="button" data-gh-hit-next>نمایش ماده‌های بیشتر</button>
          </div>
          <p class="vk-gh-hits__note">زیر هر نتیجه، عین متن ماده نمایش داده می‌شود؛ برای دیدن توضیح کامل و آرا و نظریات مرتبط، روی ماده بزنید. <a class="vk-link" href="articles.html">همه‌ی ماده‌های سایت</a> در بخش مقالات قانونی آمده است.</p>
        </div>
          <div class="vk-filter__chips" role="group" aria-label="دسته‌بندی قوانین">
            ${catChips}
          </div>
          <div class="vk-gh-search__tools">
            <label class="vk-gh-switch">
              <input type="checkbox" id="gh-site-only" data-gh-site-only>
              <span>دارای ماده در سایت</span>
            </label>
            <button class="vk-chip" type="button" data-gh-reset>پاک‌کردن فیلترها</button>
          </div>
          <div class="vk-gh-adv" aria-labelledby="gh-adv-title">
            <p class="vk-gh-adv__title" id="gh-adv-title">جستجوی پیشرفته</p>
            <div class="vk-gh-adv__row" role="group" aria-labelledby="gh-adv-year-label">
              <span class="vk-gh-adv__label" id="gh-adv-year-label">سال تصویب</span>
              <div class="vk-gh-adv__chips vk-gh-adv__chips--years">
            ${yearOptions}
              </div>
            </div>
            <div class="vk-gh-adv__row" role="group" aria-labelledby="gh-adv-status-label">
              <span class="vk-gh-adv__label" id="gh-adv-status-label">وضعیت قانون</span>
              <div class="vk-gh-adv__chips">
            ${statusOptions}
              </div>
            </div>
            <div class="vk-gh-adv__row" role="group" aria-labelledby="gh-adv-sort-label">
              <span class="vk-gh-adv__label" id="gh-adv-sort-label">مرتب‌سازی</span>
              <div class="vk-gh-adv__chips">
            ${sortOptions}
              </div>
            </div>
          </div>
          <p class="vk-filter__status" id="ghavanin-status" role="status" aria-live="polite">
            <strong data-gh-count>${faNum(laws.length)}</strong> قانون نمایش داده می‌شود.
          </p>
        </div>
      </div>
    </div>
  </section>

  <section class="vk-gh-section vk-gh-section--sand" id="recent" aria-labelledby="gh-recent-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">به‌روزترین‌ها</p>
        <h2 id="gh-recent-title">تازه‌ترین قوانین و اصلاحات مهم</h2>
        <p>قوانین تازه یا اصلاح‌شده‌ای که در فهرست مرجع قوانین بیشترین کاربرد را برای پرونده‌های امروز دارند.</p>
      </div>
      <ul class="vk-gh-recent">
        ${recentCards}
      </ul>
    </div>
  </section>

  <section class="vk-gh-section" id="directory" aria-labelledby="gh-directory-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">فهرست قوانین</p>
        <h2 id="gh-directory-title">همه‌ی قانون‌ها بر پایه‌ی موضوع</h2>
        <p>قوانین در ${faNum(CATEGORIES.length)} دسته‌ی اصلی چیده شده‌اند؛ با جستجو یا انتخاب دسته، فهرست را باریک کنید.</p>
      </div>
      <div class="vk-gh-empty" data-gh-empty hidden>
        <strong>قانونی با این فیلتر پیدا نشد.</strong>
        <p>عبارت دیگری را امتحان کنید، فیلترها را پاک کنید یا از دفتر بخواهید قانون مورد نظر شما بررسی شود.</p>
        <div class="vk-gh-empty__actions">
          <button class="vk-btn vk-btn--gold" type="button" data-gh-reset>پاک‌کردن فیلترها</button>
          <a class="vk-btn vk-btn--ghost" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent("سلام؛ در مرجع قوانین کشور دنبال این قانون بودم: ")}" target="_blank" rel="noopener">پرسش از دفتر</a>
        </div>
      </div>

${groupsHtml}
    </div>
  </section>

  <section class="vk-gh-section vk-gh-section--sand" id="guide" aria-labelledby="gh-guide-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">راهنمای استفاده</p>
        <h2 id="gh-guide-title">چطور از مرجع قوانین استفاده کنیم؟</h2>
      </div>
      <ul class="vk-gh-info-grid">
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۱</span>
          <h3>استناد درست بنویسید</h3>
          <p>در دادخواست، لایحه و قرارداد بنویسید «ماده … قانون …»؛ شماره‌ی ماده را همیشه از متن رسمی قانون بررسی کنید.</p>
        </li>
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۲</span>
          <h3>متن رسمی را ببینید</h3>
          <p>این فهرست راهنمای یافتن است؛ متن رسمی و آخرین اصلاحات را از سامانه‌ی ملی قوانین و مقررات و مرکز پژوهش‌های مجلس بگیرید.</p>
        </li>
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۳</span>
          <h3>آخرین اصلاحات را بررسی کنید</h3>
          <p>کنار هر قانون، سال تصویب و آخرین اصلاح ثبت‌شده آمده است؛ تاریخ بازبینی سایت هم در سربرگ همین صفحه ذکر شده است.</p>
        </li>
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۴</span>
          <h3>قانون تازه پیشنهاد دهید</h3>
          <p>اگر قانونی در فهرست نمی‌بینید، نام آن را برای دفتر بفرستید تا به فهرست اضافه شود و برای آن راهنما و ماده‌های قابل انتشار آماده شود.</p>
        </li>
      </ul>

      <div class="vk-gh-official">
        <div>
          <h3>پیوند به مراجع رسمی</h3>
          <p>پیش از استناد نهایی، متن رسمی قانون را در یکی از مراجع زیر بررسی کنید؛ این صفحه جایگاه آموزش و دسته‌بندی است.</p>
        </div>
        <div class="vk-gh-official__actions">
          ${officialLinksHtml()}
          <a class="vk-btn vk-btn--gold" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent("سلام؛ پیشنهاد قانون برای مرجع قوانین کشور: ")}" target="_blank" rel="noopener">پیشنهاد قانون</a>
        </div>
      </div>
    </div>
  </section>

  <section class="vk-gh-section" id="faq" aria-labelledby="gh-faq-title">
    <div class="vk-wrap vk-gh-faq">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">پرسش‌های پرتکرار</p>
        <h2 id="gh-faq-title">پرسش‌های متداول درباره‌ی مرجع قوانین</h2>
      </div>
      <div class="vk-gh-faq__list">
${faqHtml}
      </div>
    </div>
  </section>

  <section class="vk-gh-section vk-gh-section--sand" id="contact" aria-labelledby="gh-contact-title">
    <div class="vk-wrap">
      <div class="vk-gh-cta">
        <div>
          <p class="vk-eyebrow">تماس با دفتر</p>
          <h2 id="gh-contact-title">برای بررسی پرونده‌ی خود وقت بگیرید</h2>
          <p>اگر قانون یا ماده‌ی خاصی در پرونده‌ی شما مطرح است، پیش از اقدام با دفتر تماس بگیرید؛ جلسه‌ی حضوری با تعیین وقت قبلی برگزار می‌شود.</p>
        </div>
        <div class="vk-gh-cta__actions">
          <a class="vk-btn vk-btn--gold" href="tel:${PHONE}">تماس تلفنی</a>
          <a class="vk-btn vk-btn--ghost" href="${TELEGRAM}" target="_blank" rel="noopener">تلگرام دفتر</a>
          <a class="vk-btn vk-btn--ghost" href="https://wa.me/${WHATSAPP}" target="_blank" rel="noopener">واتساپ دفتر</a>
        </div>
      </div>
    </div>
  </section>

</main>

${footerHtml("")}

${footScripts("", `  <script src="assets/js/law-text.js"></script>\n  <script src="assets/js/ghavanin-articles.js"></script>\n`)}`;
  return html;
}

function lawCardHtml(law, prefix) {
  const sortStyle = `--gh-new:${-law.yearNum};--gh-old:${law.yearNum};--gh-count:${law.countRank || 0}`;
  return `        <li class="vk-gh-card" data-gh-item data-gh-cat="${esc(law.cat)}" data-gh-site="${law.posts.length ? "1" : "0"}" data-gh-year="${esc(law.yearEn || "")}" data-gh-status="${esc(law.status || "valid")}" data-gh-total="${law.totalNum ?? -1}" data-gh-posts="${law.posts.length}" data-gh-search="${esc(`${law.title} ${law.summary} ${law.tags} ${law.year} ${law.amended} ${law.catLabel}`)}" style="${sortStyle}">
          <div class="vk-gh-card__top">
            <span class="vk-gh-card__cat">${esc(law.catLabel)}</span>
            ${law.recent ? '<span class="vk-gh-badge vk-gh-badge--new">تازه / اصلاح مهم</span>' : ""}
          </div>
          <h3 class="vk-gh-card__title"><a href="${prefix}${law.href}">${esc(law.title)}</a></h3>
          <p class="vk-gh-card__summary">${esc(law.summary)}</p>
          <p class="vk-gh-card__state">
            <span class="vk-gh-badge vk-gh-badge--status vk-gh-badge--${esc(law.validity.status)}">${esc(law.validity.label)}</span>
            <span class="vk-gh-card__change">${esc(law.validity.change)}</span>
          </p>
          <ul class="vk-gh-card__meta">
            ${law.year ? `<li><span>تصویب</span><strong>${esc(law.year)}</strong></li>` : ""}
            ${law.amended ? `<li><span>آخرین اصلاح</span><strong>${esc(law.amended)}</strong></li>` : ""}
            ${law.total ? `<li><span>تعداد ماده‌ها</span><strong>${faNum(law.total)}</strong></li>` : ""}
            <li><span>در سایت</span><strong>${law.posts.length ? `${faNum(law.posts.length)} صفحه` : "در حال تکمیل"}</strong></li>
          </ul>
          <div class="vk-gh-card__actions">
            <a class="vk-link" href="${prefix}${law.href}">مشاهده‌ی قانون و ماده‌ها</a>
            <a class="vk-gh-ext" href="${OFFICIAL[0].href}" target="_blank" rel="noopener">متن رسمی ↗</a>
          </div>
        </li>`;
}

/* ---------- پرونده‌ی مرتبط هر قانون: راهنماها و ماشین‌حساب‌ها ---------- */

const mashinhesabIds = (() => {
  try {
    const file = path.join(ROOT, "mashinhesab.html");
    const html = fs.readFileSync(file, "utf8");
    return new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]));
  } catch {
    return new Set();
  }
})();

const isGuideFile = (slug) =>
  typeof slug === "string" &&
  /^vakil-[a-z0-9-]+\.html$/.test(slug) &&
  fs.existsSync(path.join(ROOT, slug));

const isCalculator = (key) => {
  const item = CALCULATORS[key];
  if (!item || typeof item.href !== "string") return false;
  const parts = item.href.split("#");
  return parts[0] === "mashinhesab.html" && !!parts[1] && mashinhesabIds.has(parts[1]);
};

/** انتخاب خودکار راهنماها و ماشین‌حساب‌های مرتبط از فهرست laws-data.mjs */
function relatedSuggestions(law) {
  const override = LAW_SUGGESTIONS[law.slug] || {};
  const guideList = Array.isArray(override.guides)
    ? override.guides
    : GUIDE_SUGGESTIONS[law.cat] || [];
  const calculatorList = Array.isArray(override.calculators)
    ? override.calculators
    : CALCULATOR_SUGGESTIONS[law.cat] || [];

  const guides = [...new Set(guideList)].filter(isGuideFile).map((slug) => {
    const meta = GUIDE_PAGES[slug] || {};
    return {
      slug,
      title: String(meta.title || slug),
      note: String(meta.note || ""),
    };
  });

  const calculators = [...new Set(calculatorList)].filter(isCalculator).map((key) => {
    const item = CALCULATORS[key];
    return {
      key,
      title: String(item.title || key),
      note: String(item.note || ""),
      href: String(item.href),
    };
  });

  return { guides, calculators };
}

function lawLinksHtml(law) {
  const { guides, calculators } = relatedSuggestions(law);

  const guideItems = guides
    .map(
      (guide) => `            <li class="vk-gh-rel__item">
              <a href="../${esc(guide.slug)}">
                <strong>${esc(guide.title)}</strong>
                ${guide.note ? `<span>${esc(guide.note)}</span>` : ""}
              </a>
            </li>`,
    )
    .join("\n");

  const calculatorItems = calculators
    .map(
      (calculator) => `            <li class="vk-gh-rel__item">
              <a href="../${esc(calculator.href)}">
                <strong>${esc(calculator.title)}</strong>
                ${calculator.note ? `<span>${esc(calculator.note)}</span>` : ""}
              </a>
            </li>`,
    )
    .join("\n");

  const guideEmpty = `          <p class="vk-gh-rel__empty">
            <strong>راهنمای مرتبطی برای دسته‌ی «${esc(law.catLabel)}» ثبت نشده است.</strong>
            <span>هر وقت راهنمای تازه‌ای برای این دسته منتشر شود، به‌صورت خودکار همین‌جا پیشنهاد می‌شود؛ می‌توانید از فهرست راهنماها یا تماس با دفتر کمک بگیرید.</span>
          </p>`;

  const calculatorEmpty = `          <p class="vk-gh-rel__empty">
            <strong>ماشین‌حساب مناسبی برای ${esc(law.title)} تعیین نشده است.</strong>
            <span>فهرست ماشین‌حساب‌های حقوقی دفتر را ببینید یا برای بررسی پرونده با دفتر تماس بگیرید.</span>
          </p>`;

  return `  <section class="vk-gh-section" id="law-related-guides" aria-labelledby="gh-law-related-guides-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">پرونده‌ی مرتبط این قانون</p>
        <h2 id="gh-law-related-guides-title">راهنماها و ماشین‌حساب‌های مرتبط</h2>
        <p>این پیشنهادها به‌صورت خودکار بر پایه‌ی دسته‌ی همین قانون و فهرست تنظیم‌شده در داده‌ی مرجع ساخته می‌شوند؛ هرکدام به صفحه‌ی خودش می‌رود.</p>
      </div>
      <div class="vk-gh-rel">
        <div class="vk-gh-rel__block">
          <h3>راهنماهای مرتبط دسته‌ی «${esc(law.catLabel)}»</h3>
          ${
            guideItems
              ? `<ul class="vk-gh-rel__list">\n${guideItems}\n          </ul>`
              : guideEmpty
          }
        </div>
        <div class="vk-gh-rel__block">
          <h3>ماشین‌حساب‌های مناسب ${esc(law.title)}</h3>
          ${
            calculatorItems
              ? `<ul class="vk-gh-rel__list">\n${calculatorItems}\n          </ul>`
              : calculatorEmpty
          }
        </div>
      </div>
      <p class="vk-contact__note" style="margin-top:16px">
        اگر مورد مناسب پرونده‌ی خود را پیدا نکردید،
        <a href="../mashinhesab.html">همه‌ی ماشین‌حساب‌ها</a> ·
        <a href="../articles.html">راهنماهای حقوقی</a> ·
        <a href="tel:${PHONE}">تماس با دفتر</a>
      </p>
    </div>
  </section>`;
}

/* ---------- خط زمانی تصویب و اصلاحات هر قانون ---------- */

function historyTimelineHtml(law) {
  const events = Array.isArray(law.timeline) ? law.timeline : [];
  if (!events.length) return "";
  const items = events
    .map((event) => {
      const source = String(event.source || "");
      return `        <li class="vk-gh-timeline__item">
          <span class="vk-gh-timeline__dot" aria-hidden="true"></span>
          <p class="vk-gh-timeline__date">${esc(event.date)}</p>
          <h3 class="vk-gh-timeline__title">${esc(event.title)}</h3>
          ${event.note ? `<p class="vk-gh-timeline__note">${esc(event.note)}</p>` : ""}
          ${
            source
              ? `<a class="vk-gh-timeline__source" href="${esc(source)}" target="_blank" rel="noopener">منبع رسمی: ${esc(lawSourceLabel(source))} ↗</a>`
              : ""
          }
        </li>`;
    })
    .join("\n");
  return `  <section class="vk-gh-section vk-gh-section--sand" id="history" aria-labelledby="gh-law-history-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">تاریخچه و اعتبار</p>
        <h2 id="gh-law-history-title">تاریخچه‌ی تصویب و اصلاحات ${esc(law.title)}</h2>
        <p>خط زمانی تصویب، اصلاحات و نسخه‌های شناخته‌شده‌ی این قانون با تاریخ و منبع رسمی؛ پیش از استناد، متن روز را از همان مرجع رسمی بررسی کنید.</p>
      </div>
      <ol class="vk-gh-timeline">
${items}
      </ol>
      <p class="vk-gh-timeline__validity">
        وضعیت اعتبار در این فهرست:
        <strong>${esc(law.validity.label)}</strong>
        ${law.amended ? `— آخرین تغییر ثبت‌شده: ${esc(law.amended)}` : "— اصلاح ثبت‌شده‌ای در این فهرست ندارد"}
      </p>
    </div>
  </section>`;
}

/* ---------- صفحه‌ی هر قانون ---------- */

function buildLawPage(law) {
  const prefix = "../";
  const title = `${law.title} | مرجع قوانین کشور — دفتر وکالت خلیلی`;
  const description = `${law.title}؛ ${law.summary} فهرست ماده‌های موجود در سایت، پیوند به متن رسمی و راهنمای استناد در مرجع قوانین کشور.`;
  const keywords = `${law.title}, ${law.tags}, مرجع قوانین کشور, متن رسمی قانون, وکیل مشهد, وکیل هاله خلیلی`;
  const faqs = [
    {
      q: `متن رسمی ${law.title} را از کجا ببینم؟`,
      a: `متن رسمی و آخرین اصلاحات ${law.title} را در سامانه‌ی ملی قوانین و مقررات و پایگاه مرکز پژوهش‌های مجلس بررسی کنید؛ پیوند هر دو در همین صفحه آمده است.`,
    },
    {
      q: `آیا همه‌ی ماده‌های ${law.title} در سایت توضیح داده شده است؟`,
      a: law.posts.length
        ? `در حال حاضر ${faNum(law.posts.length)} صفحه‌ی ماده از این قانون در سایت منتشر شده است؛ فهرست آنها در بخش «ماده‌های این قانون در سایت» آمده و این فهرست به‌مرور کامل‌تر می‌شود.`
        : `هنوز صفحه‌ای برای ماده‌های این قانون در سایت منتشر نشده است؛ فهرست قوانین و پیوند متن رسمی در دسترس است و می‌توانید از دفتر درخواست کنید.`,
    },
    {
      q: `برای استناد به ${law.title} چه فرمتی بنویسیم؟`,
      a: `در متن‌ها و لایحه‌ها بنویسید «ماده … ${law.title}» و شماره‌ی ماده را از متن رسمی بررسی کنید؛ این صفحه راهنمای آموزشی است و جای متن رسمی را نمی‌گیرد.`,
    },
  ];
  const graph = [
    {
      "@type": "WebPage",
      "@id": law.canonical,
      url: law.canonical,
      name: title,
      description,
      isPartOf: { "@id": `${SITE}/#office` },
      publisher: { "@id": `${SITE}/#office` },
      inLanguage: "fa-IR",
      dateModified: isoToday,
      breadcrumb: { "@id": `${law.canonical}#breadcrumb` },
      mainEntity: { "@id": `${law.canonical}#law` },
    },
    {
      "@type": "Legislation",
      "@id": `${law.canonical}#law`,
      name: law.title,
      legislationIdentifier: law.slug,
      legislationJurisdiction: "IR",
      legislationPassedBy: "مجلس شورای اسلامی",
      ...(law.year ? { legislationDate: law.year } : {}),
      url: law.canonical,
      isPartOf: { "@id": `${SITE}/ghavanin.html` },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${law.canonical}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "دفتر وکالت خلیلی", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "مرجع قوانین کشور", item: `${SITE}/ghavanin.html` },
        { "@type": "ListItem", position: 3, name: law.title, item: law.canonical },
      ],
    },
    faqSchema(`${law.canonical}#faq`, faqs),
    officeSchema,
    personSchema,
  ];

  const articlesHtml = law.posts.length
    ? `<section class="vk-gh-section" id="articles" aria-labelledby="gh-law-articles-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">شرح ماده‌های قانون</p>
        <h2 id="gh-law-articles-title">ماده‌های ${esc(law.title)} در سایت</h2>
        <p>در حال حاضر ${faNum(law.posts.length)} صفحه‌ی ماده از این قانون در سایت منتشر شده است؛ برای خواندن توضیح ساده و مثال هر ماده روی آن بزنید.</p>
      </div>
      <div class="vk-gh-lawfilter">
        <label class="vk-filter__search" for="law-articles-search">
          <span class="vk-filter__label">جستجو در ماده‌های این قانون</span>
          <span class="vk-filter__field">
            <svg class="vk-filter__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
            <input class="vk-filter__input" id="law-articles-search" type="search" placeholder="شماره‌ی ماده یا موضوع (مثلاً ۵۶، وقف، خیار…)" autocomplete="off" spellcheck="false" data-law-search>
          </span>
        </label>
        <p class="vk-filter__status" role="status" aria-live="polite"><strong data-law-count>${faNum(law.posts.length)}</strong> ماده نمایش داده می‌شود.</p>
      </div>
      <ul class="vk-gh-articles">
${law.posts
  .map((post) => {
    const label = post.topic || post.title || post.article;
    return `        <li class="vk-gh-article" data-law-article data-search="${esc(`${post.article} ${label} ${post.title}`)}">
          <a href="../ghanoon/${esc(post.slug)}.html">
            <strong>${esc(post.article)}</strong>
            <span>${esc(label)}</span>
            <i aria-hidden="true">خواندن توضیح</i>
          </a>
        </li>`;
  })
  .join("\n")}
      </ul>
      <p class="vk-gh-empty vk-gh-empty--inline" data-law-empty hidden>
        <strong>ماده‌ای با این عبارت پیدا نشد.</strong>
        <span>عبارت دیگری را امتحان کنید یا متن رسمی قانون را در سامانه‌ی ملی قوانین ببینید.</span>
      </p>
    </div>
  </section>`
    : `<section class="vk-gh-section" id="articles" aria-labelledby="gh-law-articles-title">
    <div class="vk-wrap">
      <div class="vk-gh-empty vk-gh-empty--law">
        <p class="vk-eyebrow">در حال تکمیل</p>
        <h2 id="gh-law-articles-title">ماده‌های ${esc(law.title)} در سایت</h2>
        <p>برای این قانون هنوز مطلب آموزشی در سایت منتشر نشده است. فهرست قانون و پیوند به متن رسمی در دسترس است؛ برای انتشار راهنمای ماده‌های این قانون یا بررسی پرونده با دفتر تماس بگیرید.</p>
        <div class="vk-gh-empty__actions">
          ${officialLinksHtml()}
          <a class="vk-btn vk-btn--gold" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`سلام؛ برای ${law.title} درخواست راهنما و بررسی دارم.`)}" target="_blank" rel="noopener">درخواست راهنما از دفتر</a>
        </div>
      </div>
    </div>
  </section>`;

  const related = laws
    .filter((other) => other.cat === law.cat && other.slug !== law.slug)
    .filter((other) => other.posts.length > 0 || other.recent)
    .slice(0, 4);
  const relatedHtml = related.length
    ? `<section class="vk-gh-section vk-gh-section--sand" id="related" aria-labelledby="gh-law-related-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">قوانین مرتبط</p>
        <h2 id="gh-law-related-title">از همین دسته ببینید</h2>
      </div>
      <ul class="vk-gh-grid vk-gh-grid--related">
${related.map((other) => lawCardHtml(other, "../")).join("\n")}
      </ul>
    </div>
  </section>`
    : "";

  const faqHtml = faqs
    .map(
      (item) => `        <details class="vk-gh-faq__item">
          <summary>${esc(item.q)}</summary>
          <p>${esc(item.a)}</p>
        </details>`,
    )
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
${pageHead({ prefix, title, description, keywords, canonical: law.canonical, graph })}
<body id="top">

<a class="vk-skip" href="#content">پرش به محتوا</a>

${headerHtml(prefix, "")}

<main id="content">

  <section class="vk-gh-hero vk-gh-hero--law">
    <div class="vk-wrap vk-gh-hero__grid">
      <div class="vk-gh-hero__copy">
        <nav class="vk-crumbs vk-gh-crumbs" aria-label="مسیر صفحه">
          <p>
            <a href="../index.html">دفتر وکالت خلیلی</a>
            <span aria-hidden="true">›</span>
            <a href="../ghavanin.html">مرجع قوانین کشور</a>
            <span aria-hidden="true">›</span>
            <span>${esc(law.title)}</span>
          </p>
        </nav>
        <p class="vk-eyebrow">مرجع قوانین کشور — ${esc(law.catLabel)}</p>
        <h1 class="vk-gh-hero__title">${esc(law.title)}</h1>
        <p class="vk-gh-hero__lead">${esc(law.summary)}</p>
        <div class="vk-gh-chips">
          <span class="vk-gh-badge">${esc(law.catLabel)}</span>
          ${law.year ? `<span class="vk-gh-badge vk-gh-badge--soft">تصویب ${esc(law.year)}</span>` : ""}
          ${law.amended ? `<span class="vk-gh-badge vk-gh-badge--soft">آخرین اصلاح ${esc(law.amended)}</span>` : ""}
          ${law.recent ? '<span class="vk-gh-badge vk-gh-badge--new">تازه / اصلاح مهم</span>' : ""}
        </div>
        <div class="vk-gh-hero__actions">
          <a class="vk-btn vk-btn--gold" href="${OFFICIAL[0].href}" target="_blank" rel="noopener">متن رسمی در سامانه</a>
          <a class="vk-btn vk-btn--ghost-light" href="#articles">${law.posts.length ? "ماده‌های سایت" : "وضعیت در سایت"}</a>
          <button class="vk-btn vk-btn--ghost-light" type="button" data-law-copy data-law-label="${esc(`${law.title} — ${law.canonical}`)}">کپی ارجاع</button>
          <a class="vk-btn vk-btn--ghost-light" href="../ghavanin.html">همه‌ی قوانین</a>
        </div>
        <p class="vk-gh-copy-status" data-law-copy-status role="status" aria-live="polite"></p>
        ${verifiedHtml(prefix)}
      </div>

      <aside class="vk-gh-hero__panel" aria-label="مشخصات قانون">
        <p class="vk-gh-hero__panel-title">مشخصات در یک نگاه</p>
        <ul class="vk-gh-stats vk-gh-stats--law">
          <li class="vk-gh-stat"><strong>${law.total ? faNum(law.total) : "—"}</strong><span>تعداد ماده‌های قانون</span></li>
          <li class="vk-gh-stat"><strong>${faNum(law.posts.length)}</strong><span>صفحه‌ی ماده در سایت</span></li>
          <li class="vk-gh-stat"><strong>${law.year ? esc(law.year) : "—"}</strong><span>سال تصویب</span></li>
          <li class="vk-gh-stat"><strong>${law.amended ? esc(law.amended) : "—"}</strong><span>آخرین اصلاح ثبت‌شده</span></li>
        </ul>
        <p class="vk-gh-hero__panel-note">آخرین بازبینی سایت: ${esc(faToday)}</p>
      </aside>
    </div>
  </section>

  ${articlesHtml}

  <section class="vk-gh-section" id="cite" aria-labelledby="gh-law-cite-title">
    <div class="vk-wrap">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">استناد و متن رسمی</p>
        <h2 id="gh-law-cite-title">برای استفاده‌ی درست از این قانون</h2>
      </div>
      <ul class="vk-gh-info-grid">
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۱</span>
          <h3>شکل استناد</h3>
          <p>در دادخواست، لایحه یا قرارداد بنویسید «ماده … ${esc(law.title)}» و شماره‌ی ماده را با متن رسمی تطبیق دهید.</p>
        </li>
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۲</span>
          <h3>متن رسمی</h3>
          <p>آخرین متن و اصلاحات این قانون را از سامانه‌ی ملی قوانین و مقررات و مرکز پژوهش‌های مجلس بگیرید؛ پیوندها در پایین آمده است.</p>
        </li>
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۳</span>
          <h3>آخرین بازبینی</h3>
          <p>این صفحه در ${esc(faToday)} بازبینی شده است؛ اگر اصلاح تازه‌ای از این قانون منتشر شده باشد، پیش از استناد آن را بررسی کنید.</p>
        </li>
        <li class="vk-gh-info">
          <span class="vk-gh-info__num">۰۴</span>
          <h3>بررسی پرونده</h3>
          <p>اگر ماده‌ی خاصی از این قانون در پرونده‌ی شما مطرح است، پیش از اقدام با دفتر تماس بگیرید و مدارک را آماده کنید.</p>
        </li>
      </ul>
      <div class="vk-gh-official">
        <div>
          <h3>پیوند به مراجع رسمی</h3>
          <p>متن رسمی و اصلاحات ${esc(law.title)} را در یکی از مراجع زیر ببینید؛ این صفحه راهنمای آموزشی و دسته‌بندی است و جای متن رسمی را نمی‌گیرد.</p>
        </div>
        <div class="vk-gh-official__actions">
          ${officialLinksHtml()}
          <a class="vk-btn vk-btn--gold" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`سلام؛ درباره‌ی ${law.title} درخواست بررسی و راهنما دارم.`)}" target="_blank" rel="noopener">درخواست بررسی از دفتر</a>
        </div>
      </div>
    </div>
  </section>

  ${relatedHtml}

  ${lawLinksHtml(law)}

  ${historyTimelineHtml(law)}

  <section class="vk-gh-section vk-gh-section--sand" id="faq" aria-labelledby="gh-law-faq-title">
    <div class="vk-wrap vk-gh-faq">
      <div class="vk-head vk-reveal">
        <p class="vk-eyebrow">پرسش‌های پرتکرار</p>
        <h2 id="gh-law-faq-title">پرسش‌های متداول درباره‌ی ${esc(law.title)}</h2>
      </div>
      <div class="vk-gh-faq__list">
${faqHtml}
      </div>
    </div>
  </section>

  <section class="vk-gh-section" id="contact" aria-labelledby="gh-law-contact-title">
    <div class="vk-wrap">
      <div class="vk-gh-cta">
        <div>
          <p class="vk-eyebrow">تماس با دفتر</p>
          <h2 id="gh-law-contact-title">برای پرونده‌ی خود مشاوره بگیرید</h2>
          <p>جلسه‌ی حضوری با تعیین وقت قبلی برگزار می‌شود؛ برای بررسی سریع‌تر، اصل مدارک یا تصویر آن‌ها را همراه داشته باشید.</p>
        </div>
        <div class="vk-gh-cta__actions">
          <a class="vk-btn vk-btn--gold" href="tel:${PHONE}">تماس تلفنی</a>
          <a class="vk-btn vk-btn--ghost" href="${TELEGRAM}" target="_blank" rel="noopener">تلگرام دفتر</a>
          <a class="vk-btn vk-btn--ghost" href="https://wa.me/${WHATSAPP}" target="_blank" rel="noopener">واتساپ دفتر</a>
        </div>
      </div>
    </div>
  </section>

</main>

${footerHtml(prefix)}

${footScripts(prefix)}`;
  return html;
}

/* ---------- فهرست ماده‌های سایت برای جستجوی مرجع ---------- */

function writeArticlesIndex() {
  const rows = [];
  for (const law of laws) {
    for (const post of law.posts) {
      rows.push([law.slug, post.article, post.topic || post.title || post.article, post.slug]);
    }
  }
  const file = path.join(ROOT, "assets", "js", "ghavanin-articles.js");
  const js = `/* فهرست ماده‌های قانونی سایت برای جستجوی «مرجع قوانین کشور» — خودکار با build-laws ساخته می‌شود.
   ساختار هر ردیف: [نامک قانون، شماره‌ی ماده، موضوع ماده، نامک صفحه‌ی ماده]
   اجرا: node tools/ghavanin/build-laws.mjs */
window.VK_GHAVANIN_ARTICLES = ${JSON.stringify(rows)};
`;
  fs.writeFileSync(file, js);
  return rows.length;
}

/* ---------- نوشتن صفحه‌ها ---------- */

fs.mkdirSync(OUT_DIR, { recursive: true });
const written = [];
const hubFile = path.join(ROOT, "ghavanin.html");
fs.writeFileSync(hubFile, buildHub());
written.push("ghavanin.html");
for (const law of laws) {
  const file = path.join(OUT_DIR, `${law.slug}.html`);
  fs.writeFileSync(file, buildLawPage(law));
  written.push(`ghavanin/${law.slug}.html`);
}
console.log(`✔ مرجع قوانین: ${faNum(laws.length)} قانون در ${faNum(written.length)} صفحه ساخته شد.`);

const articlesIndexed = writeArticlesIndex();
console.log(`✔ فهرست ماده‌های مرجع: ${faNum(articlesIndexed)} ماده برای جستجوی صفحه‌ی مرجع.`);

/* ---------- sitemap.xml ---------- */

function updateSitemap() {
  const file = path.join(ROOT, "sitemap.xml");
  if (!fs.existsSync(file)) return 0;
  let xml = fs.readFileSync(file, "utf8");
  let changed = 0;
  const entries = [
    { loc: `${SITE}/ghavanin.html`, priority: "0.9", freq: "weekly" },
    ...laws.map((law) => ({ loc: law.canonical, priority: "0.7", freq: "monthly" })),
  ];
  for (const entry of entries) {
    const locEsc = entry.loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existing = new RegExp(`(<loc>${locEsc}</loc>\\s*<lastmod>)[^<]*(</lastmod>)`);
    if (existing.test(xml)) {
      const next = xml.replace(existing, `$1${isoToday}$2`);
      if (next !== xml) {
        xml = next;
        changed += 1;
      }
      continue;
    }
    const block = `\t<url>\n\t\t<loc>${entry.loc}</loc>\n\t\t<lastmod>${isoToday}</lastmod>\n\t\t<changefreq>${entry.freq}</changefreq>\n\t\t<priority>${entry.priority}</priority>\n\t</url>\n`;
    xml = xml.replace("</urlset>", block + "</urlset>");
    changed += 1;
  }
  if (changed) fs.writeFileSync(file, xml);
  return changed;
}
const sitemapChanged = updateSitemap();
console.log(`✔ sitemap.xml: ${faNum(sitemapChanged)} مورد به‌روز شد.`);

/* ---------- site-map.html ---------- */

function updateSiteMapPage() {
  const file = path.join(ROOT, "site-map.html");
  if (!fs.existsSync(file)) return false;
  let html = fs.readFileSync(file, "utf8");
  const startMarker = "<!-- ghavanin:sitemap:start -->";
  const endMarker = "<!-- ghavanin:sitemap:end -->";
  const anchor = '<section class="vk-panel vk-sitemap__group vk-reveal" aria-labelledby="sitemap-tools">';
  if (!html.includes(anchor)) return false;
  const items = laws
    .map(
      (law) => `            <li>
              <a href="${law.href}">${esc(law.title)}</a>
              <p>${esc(law.summary)}</p>
            </li>`,
    )
    .join("\n");
  const group = `${startMarker}
        <section class="vk-panel vk-sitemap__group vk-reveal" aria-labelledby="sitemap-ghavanin">
          <div class="vk-sitemap__head">
            <h2 id="sitemap-ghavanin">مرجع قوانین کشور</h2>
            <span class="vk-sitemap__count">${faNum(laws.length)} قانون</span>
          </div>
          <ul class="vk-sitemap__list">
            <li>
              <a href="ghavanin.html">کتابخانه‌ی جامع قوانین ایران</a>
              <p>فهرست دسته‌بندی‌شده‌ی قوانین، جستجو، تازه‌ترین اصلاحات و پیوند به متن رسمی.</p>
            </li>
${items}
          </ul>
        </section>
        ${endMarker}
        `;
  if (html.includes(startMarker) && html.includes(endMarker)) {
    const start = html.indexOf(startMarker);
    const end = html.indexOf(endMarker) + endMarker.length;
    html = html.slice(0, start) + group + html.slice(end);
  } else {
    html = html.replace(anchor, group + anchor);
  }
  fs.writeFileSync(file, html);
  return true;
}
const siteMapTouched = updateSiteMapPage();
console.log(`✔ site-map.html: ${siteMapTouched ? "گروه مرجع قوانین به‌روز شد." : "به‌روزرسانی نشد."}`);

/* ---------- پیوند «مرجع قوانین» در سربرگ صفحه‌های موجود ---------- */

function patchNavigation() {
  const navPattern = /^([ \t]*)<a class="vk-header__nav" href="(\.\.\/)?articles\.html">مقالات قانونی<\/a>[ \t]*$/m;
  const calcActionsPattern = /(<div class="vk-header__actions">\s*\n[ \t]*<a class="vk-header__nav[^>]*vk-header__nav--calc[^>]*>[\s\S]*?<\/a>\n)([ \t]*)/;
  const actionsPattern = /(<div class="vk-header__actions">\s*\n)([ \t]*)/;
  const targets = [];
  for (const name of fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort()) {
    targets.push({ file: path.join(ROOT, name), prefix: "" });
  }
  if (fs.existsSync(PAGES_DIR)) {
    for (const name of fs.readdirSync(PAGES_DIR).filter((f) => f.endsWith(".html")).sort()) {
      targets.push({ file: path.join(PAGES_DIR, name), prefix: "../" });
    }
  }
  let touched = 0;
  for (const { file, prefix } of targets) {
    let html = fs.readFileSync(file, "utf8");
    if (html.includes(`href="${prefix}ghavanin.html"`)) continue;
    const link = `<a class="vk-header__nav" href="${prefix}ghavanin.html">مرجع قوانین</a>`;
    if (navPattern.test(html)) {
      html = html.replace(navPattern, (match, indent) => `${indent}${link}\n${match}`);
    } else if (calcActionsPattern.test(html)) {
      html = html.replace(calcActionsPattern, (match, head, indent) => `${head}${indent}${link}\n${indent}`);
    } else if (actionsPattern.test(html)) {
      html = html.replace(actionsPattern, (match, head, indent) => `${head}${indent}${link}\n${indent}`);
    } else {
      continue;
    }
    fs.writeFileSync(file, html);
    touched += 1;
  }
  return touched;
}
const navTouched = patchNavigation();
console.log(`✔ سربرگ صفحه‌ها: ${faNum(navTouched)} صفحه پیوند «مرجع قوانین» گرفت.`);

/* ---------- پیوند هر صفحه‌ی ماده به قانون خودش در مرجع قوانین ---------- */

function patchLawReferenceBar() {
  const bySlug = [...laws].sort((a, b) => b.slug.length - a.slug.length);
  let touched = 0;
  for (const name of fs.readdirSync(PAGES_DIR).filter((f) => f.endsWith(".html")).sort()) {
    const file = path.join(PAGES_DIR, name);
    const html = fs.readFileSync(file, "utf8");
    if (html.includes("data-lawref")) continue;
    const law = bySlug.find((item) => name.startsWith(`${item.slug}-`));
    if (!law) continue;
    if (!html.includes('<main id="content">')) continue;
    const bar = `<div class="vk-lawref" data-lawref>
  <div class="vk-wrap">
    <p class="vk-contact__note" style="margin:0">این ماده بخشی از <a href="../${law.href}"><strong>${esc(law.title)}</strong></a> است؛ <a href="../${law.href}#articles">همه‌ی ماده‌های این قانون</a> · <a href="../ghavanin.html">مرجع قوانین</a> · <a href="../ghanoon-archive.html">آرشیو ماده‌ها</a> · <a href="../articles.html">همه‌ی ماده‌های سایت</a></p>
  </div>
</div>
`;
    fs.writeFileSync(file, html.replace('<main id="content">', `<main id="content">\n${bar}`));
    touched += 1;
  }
  return touched;
}
const lawRefTouched = patchLawReferenceBar();
console.log(`✔ پیوند صفحه‌های ماده به مرجع قوانین: ${faNum(lawRefTouched)} صفحه.`);

/* ---------- فهرست جستجوی سراسری ---------- */

try {
  const entries = updateSearchIndex();
  console.log(`✔ فهرست جستجو: ${faNum(entries)} صفحه (شامل مرجع قوانین).`);
} catch (error) {
  console.warn(`⚠ به‌روزرسانی فهرست جستجو انجام نشد: ${error.message}`);
}

/* ---------- بررسی نهایی ---------- */

const missingLinks = [];
for (const law of laws) {
  if (!fs.existsSync(path.join(OUT_DIR, `${law.slug}.html`))) missingLinks.push(law.slug);
  for (const post of law.posts) {
    if (!fs.existsSync(path.join(PAGES_DIR, `${post.slug}.html`))) missingLinks.push(`ghanoon/${post.slug}.html`);
  }
}
if (missingLinks.length) {
  console.error(`✖ فایل‌های گم‌شده: ${missingLinks.slice(0, 20).join("، ")}`);
  process.exit(1);
}
console.log(`✔ بررسی نهایی: همه‌ی ${faNum(laws.length)} صفحه‌ی قانون و پیوندهای ماده‌ها موجودند.`);
