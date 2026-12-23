#!/usr/bin/env node
/**
 * بررسی صفحه‌های «مرجع قوانین کشور» پس از ساخت:
 * وجود صفحه‌ها، یکتایی نامک/عنوان/canonical، سلامت JSON-LD، لینک‌های داخلی،
 * هماهنگی sitemap.xml و site-map.html و حضور در فهرست جستجو.
 *
 * اجرا: node tools/ghavanin/check-laws.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CATEGORIES, CATALOG, lawTimeline } from "./laws-data.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const SITE = "https://vakilkhalili.ir";
const OUT_DIR = path.join(ROOT, "ghavanin");
const errors = [];
const warnings = [];

const rel = (file) => path.relative(ROOT, file);
const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);

/* ---------- داده ---------- */

const categoryIds = new Set(CATEGORIES.map((category) => category.id));
const seenSlugs = new Set();
for (const entry of CATALOG) {
  if (!entry || !entry.slug) {
    fail("ردیف بدون slug در laws-data");
    continue;
  }
  if (!/^[a-z0-9-]+$/.test(entry.slug)) fail(`نامک نامعتبر: ${entry.slug}`);
  if (seenSlugs.has(entry.slug)) fail(`نامک تکراری: ${entry.slug}`);
  seenSlugs.add(entry.slug);
  if (!categoryIds.has(entry.cat)) fail(`${entry.slug}: دسته نامعتبر ${entry.cat}`);
  for (const key of ["title", "summary", "tags"]) {
    if (typeof entry[key] !== "string" || !entry[key].trim()) fail(`${entry.slug}: فیلد ${key} خالی است`);
  }
  const history = lawTimeline(entry);
  if (!Array.isArray(history) || !history.length) {
    fail(`${entry.slug}: خط زمانی تصویب و اصلاحات ندارد`);
    continue;
  }
  for (const event of history) {
    if (typeof event.date !== "string" || !/[۰-۹0-9]{4}/.test(event.date)) {
      fail(`${entry.slug}: تاریخ رویداد تاریخچه نامعتبر است`);
    }
    if (typeof event.title !== "string" || !event.title.trim()) fail(`${entry.slug}: عنوان رویداد تاریخچه خالی است`);
    if (typeof event.source !== "string" || !/^https:\/\//.test(event.source)) {
      fail(`${entry.slug}: منبع رسمی رویداد تاریخچه ثبت نشده است`);
    }
  }
}

/* ---------- صفحه‌ها ---------- */

const pages = [
  { file: path.join(ROOT, "ghavanin.html"), canonical: `${SITE}/ghavanin.html`, title: null },
  ...CATALOG.filter((entry) => entry && entry.slug).map((entry) => ({
    file: path.join(OUT_DIR, `${entry.slug}.html`),
    canonical: `${SITE}/ghavanin/${entry.slug}.html`,
    title: entry.title,
    isLaw: true,
  })),
];

const seenTitles = new Map();
const seenCanonicals = new Map();
const seenDescriptions = new Map();

const escRe = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function attr(html, pattern) {
  const match = html.match(pattern);
  return match ? match[1] : "";
}

function checkPage(page) {
  const { file, canonical, title: expectedTitle } = page;
  if (!fs.existsSync(file)) {
    fail(`صفحه ساخته نشده: ${rel(file)}`);
    return;
  }
  const html = fs.readFileSync(file, "utf8");

  const title = attr(html, /<title>([\s\S]*?)<\/title>/i).trim();
  const description = attr(html, /<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["']/i).trim();
  const canonicalAttr = attr(html, /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i).trim();
  if (!title) fail(`${rel(file)}: عنوان خالی است`);
  if (!description) fail(`${rel(file)}: توضیح متا خالی است`);
  if (canonicalAttr !== canonical) fail(`${rel(file)}: canonical برابر ${canonicalAttr} است، انتظار ${canonical}`);
  if (expectedTitle && !title.includes(expectedTitle)) warn(`${rel(file)}: عنوان شامل نام قانون نیست`);

  if (seenTitles.has(title)) fail(`${rel(file)}: عنوان تکراری با ${seenTitles.get(title)}`);
  else seenTitles.set(title, rel(file));
  if (seenCanonicals.has(canonicalAttr)) fail(`${rel(file)}: canonical تکراری با ${seenCanonicals.get(canonicalAttr)}`);
  else seenCanonicals.set(canonicalAttr, rel(file));
  if (seenDescriptions.has(description)) fail(`${rel(file)}: توضیح متا تکراری با ${seenDescriptions.get(description)}`);
  else seenDescriptions.set(description, rel(file));

  const scripts = html.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  if (!scripts.length) fail(`${rel(file)}: JSON-LD ندارد`);
  for (const block of scripts) {
    const body = block.replace(/^<script[^>]*>|<\/script>$/gi, "");
    try {
      const data = JSON.parse(body);
      const hasModified = /"dateModified"\s*:\s*"\d{4}-\d{2}-\d{2}"/.test(body);
      if (!hasModified) warn(`${rel(file)}: dateModified در اسکیما نیست`);
      if (!data || !data["@graph"]) warn(`${rel(file)}: اسکیما @graph ندارد`);
    } catch (error) {
      fail(`${rel(file)}: JSON-LD نامعتبر: ${error.message}`);
    }
  }

  if (/<h1\b/i.test(html) === false) fail(`${rel(file)}: h1 ندارد`);

  if (page.isLaw) {
    if (!html.includes('id="history"')) fail(`${rel(file)}: بخش تاریخچه‌ی تصویب و اصلاحات نیست`);
    if (!html.includes("vk-gh-timeline__item")) fail(`${rel(file)}: خط زمانی تاریخچه ساخته نشده است`);
    if (!/https:\/\/(?:qavanin\.ir|rc\.majlis\.ir)\//.test(html)) fail(`${rel(file)}: پیوند منبع رسمی در تاریخچه نیست`);
  }

  for (const match of html.matchAll(/<a\b[^>]*\btarget=["']_blank["'][^>]*>/gi)) {
    if (!/\brel=["'][^"']*noopener/i.test(match[0])) fail(`${rel(file)}: لینک _blank بدون noopener`);
  }

  const refs = new Set();
  for (const match of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) refs.add(match[1]);
  for (const ref of refs) {
    if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(ref)) continue;
    if (ref.startsWith("//")) continue;
    if (ref.startsWith("#")) continue;
    const clean = ref.split("#")[0].split("?")[0];
    if (!clean) continue;
    const target = clean.startsWith("/") ? path.join(ROOT, clean.replace(/^\/+/, "")) : path.resolve(path.dirname(file), clean);
    if (!fs.existsSync(target)) fail(`${rel(file)}: لینک وجود ندارد: ${ref}`);
  }
}

for (const page of pages) checkPage(page);

/* ---------- sitemap.xml ---------- */

const sitemapFile = path.join(ROOT, "sitemap.xml");
if (!fs.existsSync(sitemapFile)) fail("sitemap.xml وجود ندارد");
else {
  const xml = fs.readFileSync(sitemapFile, "utf8");
  for (const page of pages) {
    if (!xml.includes(`<loc>${page.canonical}</loc>`)) fail(`sitemap.xml: ${page.canonical} نیست`);
  }
}

/* ---------- site-map.html ---------- */

const siteMapFile = path.join(ROOT, "site-map.html");
if (!fs.existsSync(siteMapFile)) fail("site-map.html وجود ندارد");
else {
  const html = fs.readFileSync(siteMapFile, "utf8");
  if (!html.includes("ghavanin.html")) fail("site-map.html: پیوند ghavanin.html نیست");
  if (!html.includes(`id="sitemap-ghavanin"`)) fail("site-map.html: گروه مرجع قوانین نیست");
}

/* ---------- فهرست جستجو ---------- */

const searchFile = path.join(ROOT, "assets", "js", "search-index.js");
if (!fs.existsSync(searchFile)) fail("assets/js/search-index.js وجود ندارد");
else {
  const js = fs.readFileSync(searchFile, "utf8");
  if (!js.includes('"url": "ghavanin.html"')) fail("فهرست جستجو: مرجع قوانین نیست");
  for (const entry of CATALOG) {
    if (!js.includes(`"url": "ghavanin/${entry.slug}.html"`)) fail(`فهرست جستجو: ghavanin/${entry.slug}.html نیست`);
  }
}

/* ---------- فهرست ماده‌های مرجع در جستجوی هاب ---------- */

const articlesFile = path.join(ROOT, "assets", "js", "ghavanin-articles.js");
if (!fs.existsSync(articlesFile)) fail("assets/js/ghavanin-articles.js وجود ندارد");
else {
  const js = fs.readFileSync(articlesFile, "utf8");
  if (!js.includes("window.VK_GHAVANIN_ARTICLES")) fail("فهرست ماده‌های مرجع: داده در فایل نیست");
  if (!js.includes("ghavanin/build-laws")) warn("فهرست ماده‌های مرجع: یادداشت سازنده در فایل نیست");
}

const hubSearchFile = path.join(ROOT, "ghavanin.html");
if (fs.existsSync(hubSearchFile)) {
  const html = fs.readFileSync(hubSearchFile, "utf8");
  if (!html.includes("assets/js/ghavanin-articles.js")) fail("ghavanin.html: پیوند فهرست ماده‌های مرجع نیست");
  if (!html.includes("data-gh-hits")) fail("ghavanin.html: بخش نتیجه‌ی جستجوی ماده‌ها نیست");
  if (!html.includes("vk-filter__icon")) fail("ghavanin.html: نشان ذره‌بین در کادر جستجو نیست");
  if (!html.includes("vk-gh-card__state")) fail("ghavanin.html: نشان وضعیت اعتبار و آخرین تغییر کنار کارت قانون نیست");
  if (!html.includes("vk-gh-badge--status")) fail("ghavanin.html: نشان وضعیت اعتبار در کارت‌های قانون نیست");
  if (!html.includes("vk-gh-badge--amended")) fail("ghavanin.html: نشان «اصلاح‌شده» در کارت‌های قانون نیست");
}

/* ---------- گزارش ---------- */

console.log(`بررسی مرجع قوانین: ${CATALOG.length} قانون، ${pages.length} صفحه`);
if (warnings.length) {
  console.log(`⚠ ${warnings.length} هشدار`);
  for (const message of warnings.slice(0, 30)) console.log(`  - ${message}`);
}
if (errors.length) {
  console.log(`✖ ${errors.length} ایراد`);
  for (const message of errors.slice(0, 60)) console.log(`  - ${message}`);
  process.exit(1);
}
console.log("✔ ایراد بازدارنده‌ای در مرجع قوانین نیست.");
