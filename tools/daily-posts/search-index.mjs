#!/usr/bin/env node
/**
 * ساخت فهرست جستجوی سریع سراسری (assets/js/search-index.js):
 * عنوان و توضیح صفحه‌های راهنما، ماده‌های ghanoon، آرشیو ماده‌ها، ماشین‌حساب‌ها،
 * واژه‌نامه، مسیر پرونده، پرسش‌ها و مرکز سامانه‌ها را از خود صفحه‌ها می‌خواند تا با هر ماده‌ی تازه به‌روز شود.
 *
 * اجرا:  node tools/daily-posts/search-index.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decodeHtml, stripVkHtml } from "../obfuscate/codec.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const GHANOON = path.join(ROOT, "ghanoon");
const GHAVANIN = path.join(ROOT, "ghavanin");
const OUT = path.join(ROOT, "assets", "js", "search-index.js");

const TYPES = {
  guide: "راهنمای پرونده",
  ghanoon: "ماده‌ی قانونی",
  archive: "آرشیو ماده‌ها",
  tool: "ماشین‌حساب حقوقی",
  glossary: "واژه‌نامه‌ی حقوقی",
  path: "مسیر پرونده",
  faq: "پرسش و پاسخ",
  systems: "مرکز سامانه‌ها",
  assessment: "ارزیابی آمادگی پرونده",
  reference: "مرجع قوانین کشور",
  law: "قانون کشور",
};

const OTHER_PAGES = [
  ["ghanoon-archive.html", "archive"],
  ["mashinhesab.html", "tool"],
  ["vajename.html", "glossary"],
  ["masir-parvande.html", "path"],
  ["arzyabi-parvande.html", "assessment"],
  ["ghavanin.html", "reference"],
  ["faq.html", "faq"],
  ["samaneha.html", "systems"],
];

const decode = (text) =>
  String(text || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

function reviewDate(html) {
  const modified = html.match(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})"/i);
  if (modified) return modified[1];
  const published = html.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})"/i);
  return published ? published[1] : "";
}

function readMinutes(html) {
  const main = html.match(/<main\b[\s\S]*?<\/main>/i);
  const text = stripVkHtml(main ? main[0] : html);
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

function pageEntry(file, type, url) {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) return null;
  const html = fs.readFileSync(full, "utf8");
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const meta = html.match(/<meta[^>]*name=["']description["'][^>]*>/i);
  const desc = meta ? (meta[0].match(/content=["']([\s\S]*?)["']/i) || [])[1] : "";
  // عنوان ممکن است در کد HTML رمزگذاری شده باشد (data-x)؛ اول روشن میشود
  const title = decode(decodeHtml((h1 && h1[1]) || (titleTag && titleTag[1]) || ""));
  if (!title) return null;
  return {
    type,
    typeLabel: TYPES[type] || "",
    title,
    text: decode(desc || ""),
    url,
    readMin: readMinutes(html),
    reviewISO: reviewDate(html),
  };
}

export function updateSearchIndex() {
  const entries = [];

  // صفحه‌های راهنما
  for (const name of fs.readdirSync(ROOT).filter((f) => /^vakil-.*\.html$/.test(f)).sort()) {
    const entry = pageEntry(name, "guide", name);
    if (entry) entries.push(entry);
  }

  // ماده‌های ghanoon
  if (fs.existsSync(GHANOON)) {
    for (const name of fs.readdirSync(GHANOON).filter((f) => f.endsWith(".html")).sort()) {
      const entry = pageEntry(`ghanoon/${name}`, "ghanoon", `ghanoon/${name}`);
      if (entry) entries.push(entry);
    }
  }

  // صفحه‌های مرجع قوانین کشور
  if (fs.existsSync(GHAVANIN)) {
    for (const name of fs.readdirSync(GHAVANIN).filter((f) => f.endsWith(".html")).sort()) {
      const entry = pageEntry(`ghavanin/${name}`, "law", `ghavanin/${name}`);
      if (entry) entries.push(entry);
    }
  }

  // آرشیو ماده‌ها، ماشین‌حساب‌ها، واژه‌نامه، مسیر پرونده، پرسش‌ها و مرکز سامانه‌ها
  for (const [file, type] of OTHER_PAGES) {
    const entry = pageEntry(file, type, file);
    if (entry) entries.push(entry);
  }

  const dateISO = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());
  const js = `/* فهرست جستجوی سریع سراسری — خودکار با اجرای روزانه و بازسازی صفحه‌ها به‌روز می‌شود.
   ساختار هر مورد: type (نوع صفحه)، typeLabel، title، text (توضیح صفحه)، url، readMin و reviewISO.
   اجرا: node tools/daily-posts/search-index.mjs */
window.VK_SEARCH_INDEX = ${JSON.stringify({ updatedISO: dateISO, items: entries }, null, 2)};
`;
  fs.writeFileSync(OUT, js);
  console.log(`✔ فهرست جستجو به‌روز شد: ${entries.length} صفحه`);
  return entries.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  updateSearchIndex();
}
