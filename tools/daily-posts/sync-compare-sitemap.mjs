#!/usr/bin/env node
/**
 * همگام‌سازی «نقشه‌ی سایت» و «داده‌ی مقایسه» با صفحه‌های ماده‌ی تازه.
 *
 * برای هر ghanoon/<slug>.html که در assets/js/compare-data.js یا site-map.html نیست:
 *   یک ردیف مقایسه (عنوان، موضوع، سه نکته، راهنما و ماشین‌حساب مرتبط بر پایه‌ی دسته و موضوع)
 *   و یک پیوند با توضیح کوتاه در نقشه‌ی سایت ساخته می‌شود؛ شمارنده‌ی ماده‌ها هم به‌روز می‌شود.
 * idempotent است: صفحه‌ای که در هر دو فهرست هست دوباره افزوده نمی‌شود.
 *
 * اجرا: node tools/daily-posts/sync-compare-sitemap.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GHANOON_FALLBACK } from "./service-desk.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const GHANOON = path.join(ROOT, "ghanoon");
const POSTS = path.join(DIR, "posts");
const COMPARE = path.join(ROOT, "assets", "js", "compare-data.js");
const SITEMAP_PAGE = path.join(ROOT, "site-map.html");

const META = {
  khanevadeh: {
    label: "خانواده",
    guide: { title: "وکیل خانواده در مشهد", href: "vakil-khanevadeh-mashhad.html" },
  },
  keifari: {
    label: "کیفری",
    guide: { title: "وکیل کیفری در مشهد", href: "vakil-keifari-mashhad.html" },
  },
  hoghoghi: {
    label: "حقوقی و قراردادها",
    guide: { title: "وکیل حقوقی و قراردادها در مشهد", href: "vakil-hoghoghi-mashhad.html" },
  },
  melki: {
    label: "ملکی و ثبتی",
    guide: { title: "وکیل ملکی و ثبتی در مشهد", href: "vakil-melki-mashhad.html" },
  },
};

const TOOL = {
  mohlat: { title: "ماشین‌حساب مهلت‌های قانونی", href: "mashinhesab.html#mohlat" },
  mehrieh: { title: "ماشین‌حساب مهریه به نرخ روز", href: "mashinhesab.html#mehrieh" },
  fees: { title: "ماشین‌حساب هزینه‌ی دادرسی", href: "mashinhesab.html#fees" },
  diyah: { title: "ماشین‌حساب دیه", href: "mashinhesab.html#diyah" },
  khesarat: { title: "ماشین‌حساب خسارت تأخیر تأدیه", href: "mashinhesab.html#khesarat" },
  ers: { title: "ماشین‌حساب سهم‌الارث", href: "mashinhesab.html#ers" },
  aqsat: { title: "ماشین‌حساب اقساط محکوم‌به", href: "mashinhesab.html#aqsat" },
};

const GUIDE = {
  ers: { title: "وکیل ارث و وصیت در مشهد", href: "vakil-ers-mashhad.html" },
  kar: { title: "وکیل کار و تأمین اجتماعی در مشهد", href: "vakil-kar-mashhad.html" },
  tejarat: { title: "وکیل تجاری و شرکت‌ها در مشهد", href: "vakil-tejarat-mashhad.html" },
  maliyat: { title: "وکیل مالیاتی در مشهد", href: "vakil-maliyat-mashhad.html" },
  ejra: { title: "وکیل اجرای احکام در مشهد", href: "vakil-ejra-mashhad.html" },
  edari: { title: "وکیل اداری و دیوان عدالت اداری در مشهد", href: "vakil-edari-mashhad.html" },
};

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

const escHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const jsString = (value) => JSON.stringify(String(value ?? ""));

const faNumber = (value) =>
  String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

/** راهنمای مرتبط و ماشین‌حساب مرتبط بر پایه‌ی دسته و موضوع همان ماده. */
function pickLinks(category, text) {
  const t = String(text || "");
  if (category === "khanevadeh") {
    const tool = /مهریه|مهر|نکاح|فسخ/.test(t)
      ? TOOL.mehrieh
      : /طلاق|عده/.test(t)
        ? TOOL.mohlat
        : TOOL.fees;
    return { guide: META.khanevadeh.guide, tool };
  }
  if (category === "keifari") {
    const tool = /دیه|ضرب|جرح|قتل|صدمه|جنایت|آسیب|شکستگی/.test(t) ? TOOL.diyah : TOOL.mohlat;
    return { guide: META.keifari.guide, tool };
  }
  if (category === "melki") {
    return { guide: META.melki.guide, tool: TOOL.fees };
  }
  if (/ارث|وصیت|ترکه|وراث|حصر وراثت/.test(t)) return { guide: GUIDE.ers, tool: TOOL.ers };
  if (/مالیات|برگه‌ی تشخیص|ارزش افزوده/.test(t)) return { guide: GUIDE.maliyat, tool: TOOL.mohlat };
  if (/قرارداد کار|قانون کار|کارگر|کارفرما|بیمه|تأمین اجتماعی|بیکاری|سنوات|دستمزد|اخراج|اضافه‌کاری|حوادث کار/.test(t)) {
    return { guide: GUIDE.kar, tool: /حوادث کار|دیه/.test(t) ? TOOL.diyah : TOOL.mohlat };
  }
  if (/چک|سفته|برات|قانون تجارت|شرکت|ورشکستگی|تاجر|معاملات تجاری|دفاتر تجاری/.test(t)) {
    return { guide: GUIDE.tejarat, tool: TOOL.khesarat };
  }
  if (/مستثنیات|اجرای حکم|اقساط|توقیف|اجراییه|محکوم‌به|مزایده|جلب/.test(t)) {
    return { guide: GUIDE.ejra, tool: TOOL.aqsat };
  }
  if (/دیوان عدالت|حقوق اداری|استخدام|هیئت‌های اداری|شکایت از ادار/.test(t)) {
    return { guide: GUIDE.edari, tool: TOOL.mohlat };
  }
  if (/خسارت تأخیر|تأخیر تأدیه|وجه التزام/.test(t)) {
    return { guide: META.hoghoghi.guide, tool: TOOL.khesarat };
  }
  return { guide: META.hoghoghi.guide, tool: TOOL.fees };
}

function compareEntry(slug, post) {
  const category = post.category || "hoghoghi";
  const meta = META[category] || META.hoghoghi;
  const law = String(post.law || "").trim();
  const lawShort = law.replace(/\s*\(کتاب تعزیرات\)\s*/g, "").trim() || law;
  const article = String(post.article || "").trim();
  const topic = String(post.topic || post.title || "").trim();
  const caption = String(post.imageCaption || "").trim() || topic;
  const title = `${topic} — ${article} ${lawShort}`.trim();
  const topicLine = `${meta.label} — ${caption} — ${article} ${law}`.trim();

  const points = (Array.isArray(post.points) ? post.points : []).filter((p) => typeof p === "string" && p.trim());
  const simple = (Array.isArray(post.simple) ? post.simple : []).filter((p) => typeof p === "string" && p.trim());
  for (const extra of simple) {
    if (points.length >= 3) break;
    if (!points.includes(extra)) points.push(extra);
  }
  while (points.length < 3) points.push(`${article} ${law}`);

  const links = pickLinks(category, `${topic} ${post.title || ""} ${caption} ${article} ${law}`);
  return `    {
      url: ${jsString(`ghanoon/${slug}.html`)},
      kind: "ماده",
      title: ${jsString(title)},
      topic: ${jsString(topicLine)},
      points: [
${points
  .slice(0, 3)
  .map((point) => `        ${jsString(point)},`)
  .join("\n")}
      ],
      guide: { title: ${jsString(links.guide.title)}, href: ${jsString(links.guide.href)} },
      tool: { title: ${jsString(links.tool.title)}, href: ${jsString(links.tool.href)} }
    }`;
}

export function syncCompareAndSitemap() {
  if (!fs.existsSync(GHANOON)) return 0;
  const slugs = fs
    .readdirSync(GHANOON)
    .filter((name) => name.endsWith(".html"))
    .map((name) => name.replace(/\.html$/, ""))
    .sort();

  const metaOf = (slug) => {
    const saved = readJson(path.join(POSTS, `${slug}.json`), null);
    if (saved && saved.title) return saved;
    return GHANOON_FALLBACK[slug] || null;
  };

  let compareChanged = false;
  let sitemapChanged = false;

  /* ---------- compare-data.js ---------- */
  if (fs.existsSync(COMPARE)) {
    let text = fs.readFileSync(COMPARE, "utf8");
    const missing = slugs.filter((slug) => !text.includes(`ghanoon/${slug}.html`));
    if (missing.length) {
      const entries = [];
      for (const slug of missing) {
        const post = metaOf(slug);
        if (!post) {
          console.error(`⚠ داده‌ی موضوع نیست: ${slug}`);
          continue;
        }
        entries.push(compareEntry(slug, post));
      }
      if (entries.length) {
        const tail = "\n  ]\n};";
        const at = text.lastIndexOf(tail);
        if (at === -1) {
          console.error("✖ انتهای آرایه‌ی compare-data پیدا نشد.");
        } else {
          const head = text.slice(0, at).replace(/\s+$/, "");
          const comma = /\}\s*$/.test(head) ? "," : "";
          text = `${head}${comma}\n${entries.join(",\n")}\n  ]\n};${text.slice(at + tail.length)}`;
          fs.writeFileSync(COMPARE, text);
          compareChanged = true;
          console.log(`✔ داده‌ی مقایسه: ${entries.length} ردیف تازه افزوده شد.`);
        }
      }
    } else {
      console.log("داده‌ی مقایسه از قبل کامل است.");
    }
  }

  /* ---------- site-map.html ---------- */
  if (fs.existsSync(SITEMAP_PAGE)) {
    let html = fs.readFileSync(SITEMAP_PAGE, "utf8");
    const missing = slugs.filter((slug) => !html.includes(`ghanoon/${slug}.html`));
    const items = [];
    for (const slug of missing) {
      const post = metaOf(slug);
      if (!post) continue;
      const summary = post.cardSummary || post.metaDescription || post.title || "";
      items.push(`            <li>
              <a href="ghanoon/${slug}.html">${escHtml(post.title || slug)}</a>
              <p>${escHtml(summary)}</p>
            </li>`);
    }
    if (items.length) {
      const mark = html.indexOf('id="sitemap-laws"');
      const ulStart = mark === -1 ? -1 : html.indexOf('<ul class="vk-sitemap__list">', mark);
      const ulEnd = ulStart === -1 ? -1 : html.indexOf("</ul>", ulStart);
      if (ulEnd === -1) {
        console.error("✖ فهرست ماده‌های نقشه‌ی سایت پیدا نشد.");
      } else {
        html = `${html.slice(0, ulEnd)}${items.join("\n")}\n          ${html.slice(ulEnd)}`;
        sitemapChanged = true;
        console.log(`✔ نقشه‌ی سایت: ${items.length} پیوند تازه افزوده شد.`);
      }
    } else {
      console.log("پیوندهای نقشه‌ی سایت از قبل کامل است.");
    }

    const mark = html.indexOf('id="sitemap-laws"');
    const countStart = mark === -1 ? -1 : html.indexOf('<span class="vk-sitemap__count">', mark);
    const countEnd = countStart === -1 ? -1 : html.indexOf("</span>", countStart);
    if (countStart !== -1 && countEnd !== -1) {
      const next = `${html.slice(0, countStart)}<span class="vk-sitemap__count">${faNumber(slugs.length)} صفحه${html.slice(countEnd)}`;
      if (next !== html) {
        html = next;
        sitemapChanged = true;
      }
    }
    if (sitemapChanged) fs.writeFileSync(SITEMAP_PAGE, html);
  }

  if (!compareChanged && !sitemapChanged) {
    console.log("نقشه‌ی سایت و داده‌ی مقایسه از قبل همگام‌اند.");
  }
  return slugs.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  syncCompareAndSitemap();
}
