#!/usr/bin/env node
/**
 * ساخت و اعتبارسنجی مخزن دانش و کاتالوگ محصولات حقوقی (فاز ۲).
 *
 * ورودی:
 *   data/legal/taxonomy.json
 *   data/legal/catalog/*.json
 *   tools/daily-posts/posts/*.json
 *
 * خروجی (در حالت ساخت):
 *   data/legal/repository/catalog.json
 *   data/legal/repository/articles.json
 *   data/legal/repository/report.json
 *
 * اجرا:
 *   node tools/legaltech/build-repository.mjs
 *   node tools/legaltech/build-repository.mjs --check
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const LEGAL_DIR = path.join(ROOT, "data", "legal");
const CATALOG_DIR = path.join(LEGAL_DIR, "catalog");
const REPO_DIR = path.join(LEGAL_DIR, "repository");
const POSTS_DIR = path.join(ROOT, "tools", "daily-posts", "posts");
const GHANOON_DIR = path.join(ROOT, "ghanoon");
const CHECK_ONLY = process.argv.includes("--check");
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());

const CATALOG_FILES = [
  "contracts.json",
  "documents.json",
  "services.json",
  "library.json",
  "tools.json",
];

const issues = [];
const warnings = [];

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const clean = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
const unique = (list) => [...new Set(list.filter(Boolean))];
const faNum = (value) => String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
const isIsoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

function normalizeSource(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  return {
    type: sourceTypeIds.has(source.type) ? source.type : "unknown",
    name: clean(source.name),
    url: source.url ? clean(source.url) : null,
    retrievedAt: isIsoDate(source.retrievedAt) ? source.retrievedAt : null,
  };
}

function addIssue(file, message) {
  issues.push(`${file}: ${message}`);
}

function addWarning(file, message) {
  warnings.push(`${file}: ${message}`);
}

/* ---------- بارگذاری طبقه‌بندی ---------- */

const taxonomyFile = path.join(LEGAL_DIR, "taxonomy.json");
if (!fs.existsSync(taxonomyFile)) {
  console.error("طبقه‌بندی پیدا نشد: data/legal/taxonomy.json");
  process.exit(1);
}

const taxonomy = readJson(taxonomyFile);
const categoryIds = new Set((taxonomy.storeCategories || []).map((item) => item.id));
const legalFieldIds = new Set((taxonomy.legalFields || []).map((item) => item.id));
const audienceIds = new Set((taxonomy.audiences || []).map((item) => item.id));
const productTypeIds = new Set((taxonomy.productTypes || []).map((item) => item.id));
const statusIds = new Set((taxonomy.statuses || []).map((item) => item.id));
const copyrightStatusIds = new Set((taxonomy.copyrightStatuses || []).map((item) => item.id));
const legalValidityIds = new Set((taxonomy.legalValidity || []).map((item) => item.id));
const sourceTypeIds = new Set(["official_law", "official_portal", "academic", "licensed_publisher", "internal", "unknown"]);
const groupIds = {
  contract: new Set((taxonomy.contractGroups || []).map((item) => item.id)),
  legal_document: new Set((taxonomy.documentGroups || []).map((item) => item.id)),
  service: new Set((taxonomy.serviceGroups || []).map((item) => item.id)),
};

if (!categoryIds.size) addIssue("taxonomy.json", "هیچ دسته‌ی فروشگاهی ثبت نشده است");
if (!legalFieldIds.size) addIssue("taxonomy.json", "هیچ حوزه‌ی حقوقی ثبت نشده است");
if (!productTypeIds.size) addIssue("taxonomy.json", "هیچ نوع محصولی ثبت نشده است");

/* ---------- کاتالوگ ---------- */

const seenIds = new Set();
const seenTitles = new Map();
const catalog = [];
const byProductType = {};
const byCategory = {};
const byStatus = {};
const byCopyrightStatus = {};
const catalogTotals = { withDescription: 0, withSource: 0, withLastReviewedAt: 0 };
const seedCounts = {};

function validateSeed(file, item, index) {
  const where = `${file} [${index + 1}]`;
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    addIssue(where, "آیتم باید شیء باشد");
    return false;
  }
  const required = ["id", "title", "productType", "category", "group", "legalField", "audience"];
  let ok = true;
  for (const key of required) {
    if (item[key] === undefined || item[key] === null || item[key] === "") {
      addIssue(where, `فیلد الزامی «${key}» خالی است`);
      ok = false;
    }
  }
  if (!ok) return false;

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)) {
    addIssue(where, `شناسه‌ی «${item.id}» فقط باید حروف کوچک لاتین، عدد و خط تیره باشد`);
    ok = false;
  }
  if (seenIds.has(item.id)) {
    addIssue(where, `شناسه‌ی تکراری «${item.id}»`);
    ok = false;
  } else {
    seenIds.add(item.id);
  }

  const title = clean(item.title);
  if (title.length < 3) {
    addIssue(where, `عنوان «${item.id}» کوتاه است`);
    ok = false;
  }
  if (seenTitles.has(title)) {
    addIssue(where, `عنوان تکراری «${title}» (قبلاً در ${seenTitles.get(title)})`);
    ok = false;
  } else {
    seenTitles.set(title, where);
  }

  if (!productTypeIds.has(item.productType)) {
    addIssue(where, `نوع محصول نامعتبر: ${item.productType}`);
    ok = false;
  }
  if (!categoryIds.has(item.category)) {
    addIssue(where, `دسته‌ی نامعتبر: ${item.category}`);
    ok = false;
  }
  if (!legalFieldIds.has(item.legalField)) {
    addIssue(where, `حوزه‌ی حقوقی نامعتبر: ${item.legalField}`);
    ok = false;
  }
  if (!Array.isArray(item.audience) || !item.audience.length) {
    addIssue(where, "مخاطب (audience) باید آرایه‌ی غیرخالی باشد");
    ok = false;
  } else {
    for (const audience of item.audience) {
      if (!audienceIds.has(audience)) {
        addIssue(where, `مخاطب نامعتبر: ${audience}`);
        ok = false;
      }
    }
  }

  const groupSet = groupIds[item.productType];
  if (groupSet && !groupSet.has(item.group)) {
    addIssue(where, `گروه نامعتبر «${item.group}» برای ${item.productType}`);
    ok = false;
  }
  if (item.productType === "service" && !["drafting-services", "review-services"].includes(item.category)) {
    addIssue(where, `خدمت «${item.id}» باید در drafting-services یا review-services باشد`);
    ok = false;
  }
  if (item.keywords !== undefined && !Array.isArray(item.keywords)) {
    addIssue(where, "keywords باید آرایه باشد");
    ok = false;
  }
  if (item.status !== undefined && !statusIds.has(item.status)) {
    addIssue(where, `وضعیت نامعتبر: ${item.status}`);
    ok = false;
  }
  if (item.description !== undefined && item.description !== null && String(item.description).length > 2000) {
    addIssue(where, "شرح کاربرد از ۲۰۰۰ نویسه بلندتر است");
    ok = false;
  }
  if (item.limitations !== undefined && item.limitations !== null && String(item.limitations).length > 1000) {
    addIssue(where, "محدودیتها از ۱۰۰۰ نویسه بلندتر است");
    ok = false;
  }
  if (item.copyrightStatus !== undefined && !copyrightStatusIds.has(item.copyrightStatus)) {
    addIssue(where, `وضعیت مجوز نامعتبر: ${item.copyrightStatus}`);
    ok = false;
  }
  if (item.lastReviewedAt !== undefined && item.lastReviewedAt !== null && !isIsoDate(item.lastReviewedAt)) {
    addIssue(where, "تاریخ بازبینی باید به شکل YYYY-MM-DD باشد");
    ok = false;
  }
  if (item.price !== undefined && item.price !== null) {
    addIssue(where, "ثبت قیمت پیش از تأیید محصول مجاز نیست");
    ok = false;
  }
  if (item.salesStatus !== undefined && item.salesStatus !== "not_for_sale") {
    addIssue(where, "وضعیت فروش محصول تأییدنشده باید not_for_sale باشد");
    ok = false;
  }
  if (["ready_to_publish", "published"].includes(item.status)) {
    addIssue(where, "انتشار محصول تأییدنشده مجاز نیست");
    ok = false;
  }
  if ("legally_approved" === item.status && (!item.expertApproval || "approved" !== item.expertApproval.status)) {
    addIssue(where, "تأیید حقوقی بدون ثبت تأیید متخصص مجاز نیست");
    ok = false;
  }

  const verifiedStatus = ["source_verified", "copyright_verified"].includes(item.status);
  if (verifiedStatus) {
    const description = clean(item.description);
    if (description.length < 20) {
      addIssue(where, "برای وضعیت راستی‌آزمایی‌شده، شرح کاربرد الزامی است");
      ok = false;
    }
    if (!isIsoDate(item.lastReviewedAt)) {
      addIssue(where, "برای وضعیت راستی‌آزمایی‌شده، تاریخ بازبینی الزامی است");
      ok = false;
    }
    const source = item.source;
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      addIssue(where, "برای وضعیت راستی‌آزمایی‌شده، منبع رسمی الزامی است");
      ok = false;
    } else {
      if (!["official_law", "official_portal"].includes(source.type)) {
        addIssue(where, "برای وضعیت راستی‌آزمایی‌شده، نوع منبع باید رسمی باشد");
        ok = false;
      }
      if (!clean(source.name)) {
        addIssue(where, "نام منبع رسمی خالی است");
        ok = false;
      }
      if (!/^https:\/\//.test(String(source.url || ""))) {
        addIssue(where, "نشانی منبع رسمی باید https باشد");
        ok = false;
      }
      if (!isIsoDate(source.retrievedAt)) {
        addIssue(where, "تاریخ دریافت منبع رسمی نامعتبر است");
        ok = false;
      }
    }
  }
  if ("copyright_verified" === item.status) {
    if (!["official_public", "public_domain", "licensed", "internal_original"].includes(item.copyrightStatus)) {
      addIssue(where, "برای وضعیت مجوز راستی‌آزمایی‌شده، وضعیت مجوز باید مشخص باشد");
      ok = false;
    }
  }
  return ok;
}

function normalizeItem(item) {
  return {
    id: item.id,
    title: clean(item.title),
    productType: item.productType,
    category: item.category,
    group: item.group,
    legalField: item.legalField,
    audience: unique(item.audience || []),
    description: item.description ? clean(item.description) : null,
    keywords: unique((item.keywords || []).map(clean)),
    jurisdiction: taxonomy.jurisdiction || "IR",
    language: taxonomy.language || "fa",
    source: normalizeSource(item.source),
    copyrightStatus: copyrightStatusIds.has(item.copyrightStatus) ? item.copyrightStatus : "not_created",
    createdAt: item.createdAt || taxonomy.updatedAt || "2026-12-23",
    lastReviewedAt: isIsoDate(item.lastReviewedAt) ? item.lastReviewedAt : null,
    version: item.version || "0.1.0",
    legalValidity: legalValidityIds.has(item.legalValidity) ? item.legalValidity : "unknown",
    expertApproval: { status: "not_reviewed", reviewer: null, date: null },
    file: null,
    salesStatus: "not_for_sale",
    price: null,
    status: statusIds.has(item.status) ? item.status : "discovered",
    limitations: item.limitations ? clean(item.limitations) : null,
  };
}

for (const fileName of CATALOG_FILES) {
  const file = path.join(CATALOG_DIR, fileName);
  if (!fs.existsSync(file)) {
    addIssue(fileName, "فایل کاتالوگ پیدا نشد");
    continue;
  }
  let seeds;
  try {
    seeds = readJson(file);
  } catch (error) {
    addIssue(fileName, `JSON نامعتبر: ${error.message}`);
    continue;
  }
  if (!Array.isArray(seeds)) {
    addIssue(fileName, "محتوای فایل باید آرایه باشد");
    continue;
  }
  seedCounts[fileName] = seeds.length;
  seeds.forEach((seed, index) => {
    if (!validateSeed(fileName, seed, index)) return;
    const item = normalizeItem(seed);
    catalog.push(item);
    byProductType[item.productType] = (byProductType[item.productType] || 0) + 1;
    byCategory[item.category] = (byCategory[item.category] || 0) + 1;
    byStatus[item.status] = (byStatus[item.status] || 0) + 1;
    byCopyrightStatus[item.copyrightStatus] = (byCopyrightStatus[item.copyrightStatus] || 0) + 1;
    if (item.description) catalogTotals.withDescription += 1;
    if (item.source) catalogTotals.withSource += 1;
    if (item.lastReviewedAt) catalogTotals.withLastReviewedAt += 1;
  });
}

/* ---------- مطلب‌های موجود ماده‌ها ---------- */

const articles = [];
const articlesByCategory = {};
const articlesByLaw = {};
let postsWithPage = 0;
let postsWithoutPage = 0;
let postsWithExample = 0;
let postsWithoutExample = 0;
const missingPageSlugs = [];

if (fs.existsSync(POSTS_DIR)) {
  const files = fs.readdirSync(POSTS_DIR).filter((name) => name.endsWith(".json")).sort();
  for (const name of files) {
    const file = path.join(POSTS_DIR, name);
    let post;
    try {
      post = readJson(file);
    } catch (error) {
      addWarning(name, `JSON نامعتبر: ${error.message}`);
      continue;
    }
    if (!post || typeof post !== "object") continue;

    const slug = clean(post.slug || name.replace(/\.json$/, ""));
    if (!slug) {
      addWarning(name, "slug خالی است");
      continue;
    }
    const pageExists = fs.existsSync(path.join(GHANOON_DIR, `${slug}.html`));
    if (pageExists) postsWithPage += 1;
    else {
      postsWithoutPage += 1;
      if (missingPageSlugs.length < 50) missingPageSlugs.push(slug);
    }

    const simple = Array.isArray(post.simple) ? post.simple.map(clean).filter(Boolean) : [];
    const summary = clean(post.cardSummary || simple[0] || post.articleText || "").slice(0, 320);
    const exampleTitle = clean(post.exampleTitle);
    const exampleText = clean(post.exampleText);
    const hasExample = Boolean(exampleTitle && exampleText);
    if (hasExample) postsWithExample += 1;
    else postsWithoutExample += 1;

    const keywordList = unique(
      clean(post.keywords)
        .split(/[,،]/)
        .map((word) => word.trim())
        .filter(Boolean),
    );

    const category = clean(post.category) || "other";
    articlesByCategory[category] = (articlesByCategory[category] || 0) + 1;
    const lawName = clean(post.law) || "نامشخص";
    articlesByLaw[lawName] = (articlesByLaw[lawName] || 0) + 1;

    articles.push({
      id: `article:${slug}`,
      slug,
      title: clean(post.title || post.topic),
      law: lawName,
      article: clean(post.article),
      category,
      topic: clean(post.topic),
      summary,
      url: `https://vakilkhalili.ir/ghanoon/${slug}.html`,
      publishDate: post.publishDate || null,
      hasExample,
      exampleTitle: exampleTitle || null,
      keywords: keywordList,
      pageExists,
      publicationStatus: pageExists ? "published_educational" : "draft",
      status: pageExists ? "published" : "draft_created",
      jurisdiction: taxonomy.jurisdiction || "IR",
      language: taxonomy.language || "fa",
      copyrightStatus: "internal_original",
      legalValidity: "needs_review",
      expertApproval: { status: "not_reviewed", reviewer: null, date: null },
      source: null,
    });
  }
} else {
  addWarning("tools/daily-posts/posts", "پوشه‌ی مطلب‌ها پیدا نشد");
}

/* ---------- گزارش ---------- */

const report = {
  generatedAt: new Date().toISOString(),
  generator: "tools/legaltech/build-repository.mjs",
  mode: CHECK_ONLY ? "check" : "build",
  today: TODAY,
  catalog: {
    total: catalog.length,
    seedFiles: seedCounts,
    byProductType,
    byCategory,
    byStatus,
    byCopyrightStatus,
    withDescription: catalogTotals.withDescription,
    withSource: catalogTotals.withSource,
    withLastReviewedAt: catalogTotals.withLastReviewedAt,
    issues: issues.length,
  },
  articles: {
    total: articles.length,
    withPage: postsWithPage,
    withoutPage: postsWithoutPage,
    withExample: postsWithExample,
    withoutExample: postsWithoutExample,
    byCategory: articlesByCategory,
    byLaw: articlesByLaw,
    legalValidity: { needs_review: articles.length },
    expertApproval: { not_reviewed: articles.length },
    missingPageSamples: missingPageSlugs,
  },
  issues,
  warnings,
};

/* ---------- خروجی ---------- */

function printSummary() {
  console.log("— مخزن دانش و کاتالوگ حقوقی —");
  console.log(`آیتم‌های کاتالوگ: ${faNum(catalog.length)}`);
  console.log(
    `شرح کاربرد: ${faNum(catalogTotals.withDescription)}، منبع: ${faNum(catalogTotals.withSource)}، تاریخ بازبینی: ${faNum(catalogTotals.withLastReviewedAt)}`,
  );
  console.log(
    `وضعیت‌ها: کشف‌شده ${faNum(byStatus.discovered || 0)}، منبع راستی‌آزمایی‌شده ${faNum(byStatus.source_verified || 0)}، مجوز بررسی‌شده ${faNum(byStatus.copyright_verified || 0)}`,
  );
  console.log(
    `مطلب‌های ماده: ${faNum(articles.length)} (صفحه دارند: ${faNum(postsWithPage)}، بدون صفحه: ${faNum(postsWithoutPage)})`,
  );
  console.log(`مثال دارند: ${faNum(postsWithExample)}، بدون مثال: ${faNum(postsWithoutExample)}`);
  console.log(`خطاها: ${faNum(issues.length)} — هشدارها: ${faNum(warnings.length)}`);
  if (issues.length) {
    for (const issue of issues.slice(0, 30)) console.error("  ✗ " + issue);
    if (issues.length > 30) console.error(`  ... و ${faNum(issues.length - 30)} خطای دیگر`);
  }
  if (warnings.length) {
    for (const warning of warnings.slice(0, 10)) console.warn("  ! " + warning);
    if (warnings.length > 10) console.warn(`  ... و ${faNum(warnings.length - 10)} هشدار دیگر`);
  }
}

if (!CHECK_ONLY) {
  fs.mkdirSync(REPO_DIR, { recursive: true });
  fs.writeFileSync(path.join(REPO_DIR, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(REPO_DIR, "articles.json"), JSON.stringify(articles) + "\n", "utf8");
  fs.writeFileSync(path.join(REPO_DIR, "report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
}

printSummary();
if (!CHECK_ONLY) console.log("خروجی در data/legal/repository/ نوشته شد.");
if (issues.length) process.exit(1);
