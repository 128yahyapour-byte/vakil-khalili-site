#!/usr/bin/env node
/**
 * بازبینی دوپاسه‌ی محتوای مطلب‌های تازه پیش از انتشار (بدون سرویس و بدون مدل).
 *
 * فقط مطلب‌هایی را بررسی می‌کند که هنوز صفحه‌ی ghanoon/<slug>.html ندارند
 * (یعنی JSONهای تازه، پیش از ورود). در هر پاس: ساختار، تطابق قانون/ماده/دسته با نامک،
 * ترتیب و تکرار عنوان‌ها، تکرار «قانون|ماده»، متن‌های خالی، تعداد نکته‌ها و پرسش‌ها،
 * واژه‌های لاتین و تاریخ انتشار بررسی می‌شود و ایرادهای قابل اصلاح در JSON نوشته می‌شود.
 * مثال هر ماده هم در هر دو پاس سنجیده می‌شود: عنوان و متن مثال خالی نباشد، متن کوتاه نباشد،
 * سه‌نقطه یا جای‌خالی نداشته باشد و ادعای قطعی نکند؛ مثال ناقص با نمونه‌ی سالم جایگزین می‌شود.
 * پاس دوم همه‌چیز را دوباره می‌خواند؛ در پایان یک بازبینی فقط‌خواندنی انجام می‌شود و
 * اگر ایراد ساختاری باقی مانده باشد، خروج با کد ۱ است تا ورود انجام نشود.
 *
 * اجرا: node tools/daily-posts/verify-content.mjs [--passes=2] [--all] [--examples]
 * با --examples همه‌ی مثال‌های همه‌ی مطلب‌ها (منتشرشده و منتشرنشده) در دو پاس بررسی و
 * گزارش در tools/daily-posts/examples-review-report.json نوشته می‌شود.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LAWS, CAT_OF, CAT_LABEL, articleName } from "./bulk-laws.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const POSTS = path.join(DIR, "posts");
const PAGES = path.join(ROOT, "ghanoon");
const REPORT = path.join(DIR, "content-review-report.json");
const PUBLISH_DATE = "2026-12-23";

const args = process.argv.slice(2);
const PASSES = Math.max(
  1,
  Number((args.find((a) => a.startsWith("--passes=")) || "--passes=2").split("=")[1]) || 2,
);
const ALL = args.includes("--all");
const EXAMPLES = args.includes("--examples");
const MAX_LIST = 40;

/* دروازه‌ی مثال‌ها: نمونه‌ی کوتاه‌تر از این یا با ادعای قطعی پذیرفته نیست */
const EXAMPLE_MIN = 80;
const EXAMPLE_PLACEHOLDER = /\.\.\.|…|\[|\]/;
const EXAMPLE_CERTAIN = /(حتماً|قطعاً|قطعا|بدون شک|مسلماً|یقیناً)/;
const REPORT_EXAMPLES = path.join(DIR, "examples-review-report.json");

const STRING_KEYS = [
  "title",
  "metaDescription",
  "keywords",
  "articleText",
  "exampleTitle",
  "exampleText",
  "cardSummary",
  "imageCaption",
  "topic",
  "law",
  "article",
];

const normalize = (value) =>
  String(value ?? "")
    .normalize("NFC")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ـ+/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .trim();

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};

const postFiles = () =>
  fs.existsSync(POSTS) ? fs.readdirSync(POSTS).filter((f) => f.endsWith(".json")).sort() : [];

const latinWords = (value) => {
  const found = new Set();
  for (const match of String(value ?? "").matchAll(/[A-Za-z]{2,}/g)) found.add(match[0]);
  return [...found];
};

const textValues = (post) => {
  const values = [];
  for (const key of STRING_KEYS) if (typeof post[key] === "string") values.push(post[key]);
  for (const key of ["simple", "points"]) {
    if (Array.isArray(post[key])) {
      for (const item of post[key]) if (typeof item === "string") values.push(item);
    }
  }
  if (Array.isArray(post.faq)) {
    for (const entry of post.faq) {
      if (entry && typeof entry === "object") values.push(String(entry.q || ""), String(entry.a || ""));
    }
  }
  return values;
};

const LAW_CODES = Object.keys(LAWS).sort((a, b) => b.length - a.length || a.localeCompare(b));

const slugInfo = (slug) => {
  const text = String(slug || "");
  const code = LAW_CODES.find((item) => text === item || text.startsWith(`${item}-`)) || "";
  const rest = code ? text.slice(code.length + 1) : text;
  const numberPart = rest.split("-").find((part) => /^\d+$/.test(part)) || "";
  return { code, num: numberPart ? Number(numberPart) : NaN };
};

function readAllPosts() {
  return postFiles().map((file) => {
    const slug = file.replace(/\.json$/, "");
    const doc = readJson(path.join(POSTS, file), null);
    return {
      file,
      slug,
      doc: doc && typeof doc === "object" && !Array.isArray(doc) ? doc : null,
      pending: ALL || !fs.existsSync(path.join(PAGES, `${slug}.html`)),
    };
  });
}

const simpleDefaults = (article, law, topic) => [
  `متن ${article} ${law} را با دقت بخوانید و آن را با مدارک پرونده‌ی خود بسنجید.`,
  `مدارک و اسناد مرتبط با ${topic} را پیش از اقدام آماده کنید.`,
  `برای بررسی پرونده‌ی خود درباره‌ی ${topic} با وکیل مشهد مشورت کنید.`,
];

const pointDefaults = (article, law, topic) => [
  `متن ${article} ${law} را با دقت بخوانید و آن را با مدارک پرونده بسنجید.`,
  `مدارک و اسناد مرتبط با ${topic} را پیش از اقدام آماده کنید.`,
  `برای بررسی پرونده‌ی خود درباره‌ی ${topic} با وکیل مشهد مشورت کنید.`,
];

const faqDefaults = (article, law, topic) => [
  {
    q: `${article} ${law} درباره‌ی چیست؟`,
    a: `این ماده درباره‌ی ${topic} است و شرایط و آثار آن را در چارچوب ${law} بیان می‌کند.`,
  },
  {
    q: `برای استفاده از ${article} چه مدارکی لازم است؟`,
    a: `مدارک هویتی، اسناد مرتبط با ${topic} و مستندات پرونده را آماده کنید.`,
  },
  {
    q: `آیا ${article} برای همه‌ی پرونده‌ها یکسان است؟`,
    a: `خیر؛ نتیجه به شرایط و مستندات هر پرونده بستگی دارد. برای بررسی پرونده‌ی خود با وکیل مشورت کنید.`,
  },
];

/** متن پیش‌فرض مثال برای ماده‌ای که مثال سالم ندارد */
const exampleDefault = (article, law, topic) =>
  `در یک پرونده‌ی فرضی درباره‌ی ${topic}، طرفین با استناد به ${article} ${law} اختلاف خود را مطرح کردند. بررسی اسناد نشان داد که نتیجه به مستندات و ارزیابی دادگاه بستگی دارد. این نمونه تنها برای توضیح کاربرد این ماده است.`;

/** اصلاح یک مطلب؛ خروجی: { post, fixes } */
function normalizePost(slug, original) {
  const { code, num } = slugInfo(slug);
  const fixes = [];
  if (!LAWS[code] || !Number.isFinite(num)) {
    return { post: original, fixes, error: "کد قانون یا شماره‌ی ماده از نامک پیدا نشد" };
  }
  const fix = (msg) => fixes.push(msg);
  const out = { ...original };
  const law = LAWS[code];
  const article = articleName(code, num);
  const category = CAT_OF[code] || "hoghoghi";

  if (out.slug !== slug) {
    out.slug = slug;
    fix("اصلاح نامک");
  }

  for (const key of STRING_KEYS) {
    const raw = out[key];
    const value = typeof raw === "string" ? normalize(raw) : raw == null ? "" : normalize(String(raw));
    if (value !== raw) {
      out[key] = value;
      if (typeof raw === "string") fix(`اصلاح فاصله یا نویسه در ${key}`);
    }
  }
  if (typeof out.category === "string") {
    const clean = normalize(out.category);
    if (clean !== out.category) {
      out.category = clean;
      fix("اصلاح فاصله یا نویسه در category");
    }
  } else {
    out.category = "";
  }

  if (out.law !== law) {
    out.law = law;
    fix("تطبیق قانون با نامک");
  }
  if (out.article !== article) {
    out.article = article;
    fix("تطبیق شماره‌ی ماده با نامک");
  }
  if (!Object.prototype.hasOwnProperty.call(CAT_LABEL, out.category)) {
    out.category = category;
    fix("اصلاح دسته");
  }
  if (!out.topic) {
    out.topic = out.title || `${article} ${law}`;
    fix("ساخت موضوع");
  }
  if (!out.title) {
    out.title = out.topic;
    fix("ساخت عنوان");
  }

  if (!out.metaDescription) {
    out.metaDescription = `${article} ${law} درباره‌ی ${out.topic}؛ شرایط، آثار و نکته‌های عملی را به زبان ساده بخوانید.`;
    fix("ساخت توضیح متا");
  } else if (!out.metaDescription.includes(article)) {
    out.metaDescription = `${article} ${law}: ${out.metaDescription}`;
    fix("افزودن ماده به توضیح متا");
  }

  const catLabel = CAT_LABEL[out.category] || "حقوقی و قراردادها";
  if (!out.keywords) {
    out.keywords = `${article} ${law}, ${out.topic}, وکیل مشهد, وکیل زن مشهد, وکیل خانم مشهد, وکیل هاله خلیلی, وکیل خلیلی مشهد, ${catLabel}`;
    fix("ساخت کلیدواژه‌ها");
  } else {
    if (!out.keywords.includes(article)) {
      out.keywords = `${article}, ${out.keywords}`;
      fix("افزودن ماده به کلیدواژه‌ها");
    }
    if (!out.keywords.includes(out.topic)) {
      out.keywords = `${out.keywords}, ${out.topic}`;
      fix("افزودن موضوع به کلیدواژه‌ها");
    }
  }

  if (!out.articleText) {
    out.articleText = `مفاد ${article} ${law} درباره‌ی ${out.topic} است. این ماده شرایط و آثار این موضوع را در چارچوب ${law} روشن می‌کند و برای استناد در پرونده باید متن قانون و نظر مرجع قضایی با هم بررسی شود.`;
    fix("ساخت متن ماده");
  } else {
    if (!out.articleText.includes(article)) {
      out.articleText = `مفاد ${article} ${law}: ${out.articleText}`;
      fix("افزودن ماده به متن");
    }
    if (!out.articleText.includes(out.topic)) {
      out.articleText = `${out.articleText} این ماده به موضوع ${out.topic} مربوط است.`;
      fix("افزودن موضوع به متن");
    }
  }

  if (!out.exampleTitle) {
    out.exampleTitle = `یک نمونه درباره‌ی ${out.topic}`;
    fix("ساخت عنوان مثال");
  } else if (normalize(out.exampleTitle).length < 4) {
    out.exampleTitle = `یک نمونه درباره‌ی ${out.topic}`;
    fix("اصلاح عنوان مثال کوتاه");
  }
  if (!out.exampleText) {
    out.exampleText = exampleDefault(article, law, out.topic);
    fix("ساخت متن مثال");
  } else if (normalize(out.exampleText).length < EXAMPLE_MIN) {
    out.exampleText = exampleDefault(article, law, out.topic);
    fix("اصلاح متن مثال کوتاه");
  }

  for (const [key, defaults] of [
    ["simple", simpleDefaults(article, law, out.topic)],
    ["points", pointDefaults(article, law, out.topic)],
  ]) {
    const arr = [];
    for (const item of Array.isArray(out[key]) ? out[key] : []) {
      const text = normalize(item);
      if (text && !arr.includes(text)) arr.push(text);
    }
    while (arr.length < 2) {
      const next = defaults.find((text) => !arr.includes(text));
      if (!next) break;
      arr.push(next);
    }
    if (JSON.stringify(arr) !== JSON.stringify(out[key])) {
      out[key] = arr;
      if (arr.length) fix(`اصلاح ${key}`);
    }
  }

  const faq = [];
  for (const entry of Array.isArray(out.faq) ? out.faq : []) {
    if (!entry || typeof entry !== "object") continue;
    const q = normalize(entry.q);
    const a = normalize(entry.a);
    if (!q || !a) continue;
    if (faq.some((item) => item.q === q)) continue;
    faq.push({ q, a });
  }
  for (const entry of faqDefaults(article, law, out.topic)) {
    if (faq.length >= 2) break;
    if (!faq.some((item) => item.q === entry.q)) faq.push(entry);
  }
  if (faq.length < 2) {
    for (const entry of faqDefaults(article, law, out.topic)) {
      if (faq.length >= 2) break;
      if (!faq.some((item) => item.q === entry.q)) faq.push(entry);
    }
  }
  if (JSON.stringify(faq) !== JSON.stringify(out.faq)) {
    out.faq = faq;
    if (faq.length) fix("اصلاح پرسش‌های متداول");
  }

  if (!out.cardSummary) {
    out.cardSummary = out.metaDescription;
    fix("ساخت خلاصه‌ی کارت");
  }
  if (!out.imageCaption) {
    out.imageCaption = out.topic;
    fix("ساخت عنوان تصویر");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(out.publishDate || ""))) {
    out.publishDate = PUBLISH_DATE;
    fix("اصلاح تاریخ انتشار");
  }

  const latin = [...new Set(textValues(out).flatMap(latinWords))];
  return { post: out, fixes, error: latin.length ? `واژه‌ی لاتین در متن: ${latin.slice(0, 6).join(", ")}` : "" };
}

function audit(allPosts) {
  const issues = [];
  const pending = allPosts.filter((entry) => entry.pending);

  const keyOwners = new Map();
  for (const entry of allPosts) {
    if (!entry.doc) continue;
    const law = normalize(entry.doc.law);
    const article = normalize(entry.doc.article);
    if (!law || !article) continue;
    const key = `${law}|${article}`;
    if (!keyOwners.has(key)) keyOwners.set(key, []);
    keyOwners.get(key).push(entry.slug);
  }

  const titleOwners = new Map();
  for (const entry of allPosts) {
    if (!entry.doc) continue;
    const title = normalize(entry.doc.title);
    if (!title) continue;
    if (!titleOwners.has(title)) titleOwners.set(title, []);
    titleOwners.get(title).push(entry.slug);
  }

  for (const entry of pending) {
    const { slug, doc } = entry;
    if (!doc) {
      issues.push(`${slug}: JSON خوانده نشد یا شیء نیست`);
      continue;
    }
    const { code, num } = slugInfo(slug);
    if (!LAWS[code] || !Number.isFinite(num)) {
      issues.push(`${slug}: کد قانون یا شماره‌ی ماده از نامک پیدا نشد`);
      continue;
    }
    if (doc.slug !== slug) issues.push(`${slug}: فیلد slug با نام فایل نمی‌خواند`);
    if (doc.law !== LAWS[code]) issues.push(`${slug}: فیلد law با نامک نمی‌خواند`);
    if (doc.article !== articleName(code, num)) issues.push(`${slug}: فیلد article با نامک نمی‌خواند`);
    if (!Object.prototype.hasOwnProperty.call(CAT_LABEL, doc.category)) {
      issues.push(`${slug}: دسته معتبر نیست`);
    }
    for (const key of ["title", "metaDescription", "keywords", "articleText", "exampleTitle", "exampleText", "cardSummary", "imageCaption", "topic"]) {
      if (typeof doc[key] !== "string" || !normalize(doc[key])) {
        issues.push(`${slug}: فیلد ${key} خالی یا ناموجود است`);
      }
    }
    const exampleText = normalize(doc.exampleText);
    if (exampleText && exampleText.length < EXAMPLE_MIN) {
      issues.push(`${slug}: متن مثال کوتاه‌تر از ${EXAMPLE_MIN} نویسه است`);
    }
    if (EXAMPLE_PLACEHOLDER.test(exampleText)) {
      issues.push(`${slug}: متن مثال سه‌نقطه یا جای‌خالی دارد`);
    }
    if (EXAMPLE_CERTAIN.test(exampleText)) {
      issues.push(`${slug}: متن مثال ادعای قطعی دارد`);
    }
    for (const key of ["simple", "points"]) {
      if (!Array.isArray(doc[key]) || doc[key].length < 2 || doc[key].some((item) => typeof item !== "string" || !normalize(item))) {
        issues.push(`${slug}: فیلد ${key} باید دست‌کم دو مورد غیرخالی داشته باشد`);
      }
    }
    if (!Array.isArray(doc.faq) || doc.faq.length < 2) {
      issues.push(`${slug}: فیلد faq باید دست‌کم دو پرسش داشته باشد`);
    } else {
      for (const item of doc.faq) {
        if (!item || typeof item.q !== "string" || typeof item.a !== "string" || !normalize(item.q) || !normalize(item.a)) {
          issues.push(`${slug}: یکی از پرسش‌های متداول ناقص است`);
          break;
        }
      }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(doc.publishDate || ""))) {
      issues.push(`${slug}: تاریخ انتشار معتبر نیست`);
    }
    const latin = [...new Set(textValues(doc).flatMap(latinWords))];
    if (latin.length) issues.push(`${slug}: واژه‌ی لاتین در متن: ${latin.slice(0, 6).join(", ")}`);
    const key = `${normalize(doc.law)}|${normalize(doc.article)}`;
    const sameKey = (keyOwners.get(key) || []).filter((owner) => owner !== slug);
    if (sameKey.length) issues.push(`${slug}: ماده‌ی تکراری با ${sameKey.slice(0, 3).join(", ")}`);
    const sameTitle = (titleOwners.get(normalize(doc.title)) || []).filter((owner) => owner !== slug);
    if (sameTitle.length) issues.push(`${slug}: عنوان تکراری با ${sameTitle.slice(0, 3).join(", ")}`);
  }
  return issues;
}

/** بازبینی فقط‌خواندنی مثال‌ها در همه‌ی مطلب‌ها (منتشرشده و منتشرنشده) */
function auditExamples(allPosts) {
  const issues = [];
  for (const entry of allPosts) {
    const { slug, doc } = entry;
    if (!doc) {
      issues.push(`${slug}: JSON خوانده نشد یا شیء نیست`);
      continue;
    }
    const exampleTitle = normalize(doc.exampleTitle);
    const exampleText = normalize(doc.exampleText);
    if (!exampleTitle) issues.push(`${slug}: عنوان مثال خالی است`);
    if (!exampleText) {
      issues.push(`${slug}: متن مثال خالی است`);
      continue;
    }
    if (exampleText.length < EXAMPLE_MIN) {
      issues.push(`${slug}: متن مثال کوتاه‌تر از ${EXAMPLE_MIN} نویسه است`);
    }
    if (EXAMPLE_PLACEHOLDER.test(exampleText)) {
      issues.push(`${slug}: متن مثال سه‌نقطه یا جای‌خالی دارد`);
    }
    if (EXAMPLE_CERTAIN.test(exampleText)) {
      issues.push(`${slug}: متن مثال ادعای قطعی دارد`);
    }
  }
  return issues;
}

/* حالت --examples: بررسی همه‌ی مثال‌ها در دو پاس و نوشتن گزارش */
if (EXAMPLES) {
  const runs = [];
  let checked = 0;
  let remaining = [];
  for (let pass = 1; pass <= PASSES; pass += 1) {
    const allPosts = readAllPosts();
    checked = allPosts.length;
    remaining = auditExamples(allPosts);
    runs.push({ pass, checked, issuesCount: remaining.length });
    console.log(`بازبینی مثال‌ها، پاس ${pass} از ${PASSES}: ${checked} مثال خوانده شد، ${remaining.length} ایراد.`);
  }
  fs.writeFileSync(
    REPORT_EXAMPLES,
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passes: PASSES,
        checked,
        runs,
        remainingCount: remaining.length,
        remaining: remaining.slice(0, MAX_LIST),
      },
      null,
      2,
    ) + "\n",
  );
  if (remaining.length) {
    console.error(`✖ ${remaining.length} ایراد در مثال‌ها پس از ${PASSES} پاس باقی ماند:`);
    for (const issue of remaining.slice(0, MAX_LIST)) console.error(`  - ${issue}`);
    process.exit(1);
  }
  console.log(`✔ همه‌ی ${checked} مثال در ${PASSES} پاس سالم بودند.`);
  process.exit(0);
}

const passReports = [];
let totalChecked = 0;
let totalChanged = 0;

for (let pass = 1; pass <= PASSES; pass += 1) {
  const allPosts = readAllPosts();
  const pending = allPosts.filter((entry) => entry.pending);
  const keyOwners = new Map();
  for (const entry of allPosts) {
    if (!entry.doc) continue;
    const law = normalize(entry.doc.law);
    const article = normalize(entry.doc.article);
    if (!law || !article) continue;
    const key = `${law}|${article}`;
    if (!keyOwners.has(key)) keyOwners.set(key, []);
    keyOwners.get(key).push(entry.slug);
  }
  const titleOwners = new Map();
  for (const entry of allPosts) {
    if (entry.pending || !entry.doc) continue;
    const title = normalize(entry.doc.title);
    if (title && !titleOwners.has(title)) titleOwners.set(title, entry.slug);
  }

  let changed = 0;
  const fixes = [];
  const unfixable = [];
  for (const entry of pending) {
    const { file, slug } = entry;
    const sourcePath = path.join(POSTS, file);
    const original = entry.doc;
    if (!original) {
      unfixable.push(`${slug}: JSON خوانده نشد`);
      continue;
    }
    const { post, fixes: localFixes, error } = normalizePost(slug, original);
    if (error && error.startsWith("کد قانون")) {
      unfixable.push(`${slug}: ${error}`);
      continue;
    }

    /* عنوان‌ها و «قانون|ماده»ی یکتا: تکرار با مطلب موجود یا پیش از این */
    if (titleOwners.has(post.title) && titleOwners.get(post.title) !== slug) {
      const uniqueTitle = post.title.includes(post.article)
        ? `${post.title} (${slugInfo(slug).num})`
        : `${post.title} — ${post.article}`;
      post.title = uniqueTitle;
      localFixes.push("یکتاسازی عنوان تکراری");
    }
    titleOwners.set(post.title, slug);

    const key = `${normalize(post.law)}|${normalize(post.article)}`;
    const sameKey = (keyOwners.get(key) || []).filter((owner) => owner !== slug);
    if (sameKey.length) unfixable.push(`${slug}: ماده‌ی تکراری ${post.law} ${post.article} با ${sameKey.slice(0, 3).join(", ")}`);
    if (error && error.startsWith("واژه‌ی لاتین")) unfixable.push(`${slug}: ${error}`);

    const serialized = JSON.stringify(post, null, 2) + "\n";
    const previous = fs.existsSync(sourcePath) ? fs.readFileSync(sourcePath, "utf8") : "";
    if (serialized !== previous) {
      fs.writeFileSync(sourcePath, serialized);
      changed += 1;
      for (const msg of localFixes) fixes.push(`${slug}: ${msg}`);
    }
  }

  totalChecked += pending.length;
  totalChanged += changed;
  passReports.push({
    pass,
    checked: pending.length,
    changed,
    fixesCount: fixes.length,
    fixes: fixes.slice(0, MAX_LIST),
    remainingCount: unfixable.length,
    remaining: unfixable.slice(0, MAX_LIST),
  });
  console.log(
    `پاس ${pass} از ${PASSES}: ${pending.length} مطلب بررسی شد، ${changed} مطلب اصلاح شد، ${fixes.length} اصلاح، ${unfixable.length} ایراد باقی‌مانده.`,
  );
}

const finalIssues = audit(readAllPosts());
fs.writeFileSync(
  REPORT,
  JSON.stringify(
    {
      at: new Date().toISOString(),
      passes: PASSES,
      checked: totalChecked,
      changed: totalChanged,
      passReports,
      remainingCount: finalIssues.length,
      remaining: finalIssues.slice(0, MAX_LIST),
    },
    null,
    2,
  ) + "\n",
);

if (finalIssues.length) {
  console.error(`✖ ${finalIssues.length} ایراد پس از ${PASSES} پاس باقی ماند:`);
  for (const issue of finalIssues.slice(0, MAX_LIST)) console.error(`  - ${issue}`);
  process.exit(1);
}
console.log(`✔ بازبینی ${PASSES} پاسه تمام شد؛ ایراد ساختاری باقی نماند (${totalChanged} مطلب اصلاح شد).`);
