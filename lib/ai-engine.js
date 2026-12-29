"use strict";
/**
 * موتور جستجوی معنایی و دستیار منبع‌محور مخزن دانش حقوقی (بدون وابستگی بیرونی).
 *
 * - جستجوی معنایی محلی: نرمال‌سازی فارسی، واژه‌نامه‌ی مفاهیم حقوقی، وزن‌دهی TF-IDF و شباهت برداری.
 * - دستیار انتخاب قرارداد و پاسخ‌گویی فقط بر پایه‌ی منابع موجود در مخزن؛ بدون ادعای نظر وکیل.
 * - خلاصه‌سازی و مقایسه‌ی متنی محلی برای اسناد کاربر (بدون ارسال به سرور).
 * - حذف شناسه‌های حساس پیش از ارسال متن به مدل بیرونی.
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const CATALOG_FILE = path.join(ROOT, "data", "legal", "repository", "catalog.json");
const ARTICLES_FILE = path.join(ROOT, "data", "legal", "repository", "articles.json");

const DISCLAIMER =
  "این پاسخ آموزشی و بر پایه‌ی منابع موجود در سایت است؛ جایگزین نظر وکیل و بررسی پرونده‌ی شما نیست.";
const PRIVACY_NOTE =
  "پرسش‌ها و متن اسناد در لاگ‌ها ذخیره نمی‌شوند. متن اسناد خصوصی فقط با تیک رضایت شما به سرور و مدل بیرونی می‌رسد و پیش از ارسال، ایمیل، شماره تلفن، کد ملی و شماره کارت حذف می‌شود.";

const STOPWORDS = new Set([
  "و", "در", "به", "از", "که", "این", "آن", "برای", "با", "را", "تا", "یا", "هم", "بر", "است", "هست",
  "شد", "شده", "شود", "بود", "بوده", "باشد", "باشند", "کرد", "کرده", "کند", "کنند", "می", "نمی",
  "یک", "دو", "چه", "چی", "چگونه", "چطور", "کجا", "کی", "آیا", "اگر", "اما", "ولی", "پس", "فقط",
  "من", "تو", "او", "ما", "شما", "آنها", "آن‌ها", "خود", "هر", "همه", "بعضی", "بیشتر", "کمتر",
  "مورد", "درباره", "مربوط", "طور", "گونه", "چون", "زیرا", "باید", "نباید", "می‌شود", "میشود",
]);

const CONCEPTS = [
  {
    id: "property",
    label: "املاک و ملک",
    terms: [
      "ملک", "املاک", "خانه", "آپارتمان", "مسکن", "زمین", "مغازه", "سند", "ملکی", "رهن", "اجاره",
      "مستأجر", "مستاجر", "موجر", "تخلیه", "سرقفلی", "مبایعه", "مبایعه‌نامه", "قولنامه", "پیش‌فروش",
      "پیش‌فروش", "مشارکت در ساخت", "سند رسمی", "سند مالکیت", "ثبت ملک", "وقف", "اراضی", "املاک مشاع",
    ],
  },
  {
    id: "commercial",
    label: "تجارت و شرکت‌ها",
    terms: [
      "شرکت", "تجارت", "تجاری", "سهام", "شریک", "شرکا", "بازرگانی", "توزیع", "نمایندگی", "عاملیت",
      "فرانچایز", "کالا", "تأمین", "تامین", "قرارداد تجاری", "ورشکستگی", "چک", "سفته", "برات",
      "انتقال سهام", "ثبت شرکت", "مدیرعامل", "بازرگان", "تاجر",
    ],
  },
  {
    id: "family",
    label: "خانواده",
    terms: [
      "خانواده", "طلاق", "مهریه", "مهر", "نفقه", "حضانت", "ملاقات", "ازدواج", "نکاح", "ارث", "وصیت",
      "انحصار وراثت", "زوجه", "زوج", "عقد", "فسخ نکاح", "طلاق توافقی", "ترکه", "سهم‌الارث", "سهم الارث",
    ],
  },
  {
    id: "labor",
    label: "کار و تأمین اجتماعی",
    terms: [
      "کار", "کارگر", "کارفرما", "استخدام", "حقوق", "دستمزد", "سنوات", "بیمه", "تأمین اجتماعی",
      "تامین اجتماعی", "اخراج", "قرارداد کار", "مرخصی", "عیدی", "اضافه‌کاری", "اضافه کاری", "بیکاری",
      "هیئت تشخیص", "هیئت حل اختلاف",
    ],
  },
  {
    id: "criminal",
    label: "کیفری",
    terms: [
      "کیفری", "جرم", "مجازات", "شکایت", "شکوائیه", "دادسرا", "دیه", "قصاص", "تعزیر", "کلاهبرداری",
      "سرقت", "ضرب", "جرح", "مواد مخدر", "بازداشت", "قرار تأمین", "ضابط", "متهم", "شاکی",
    ],
  },
  {
    id: "litigation",
    label: "دادرسی و اجرای حکم",
    terms: [
      "دعوا", "دادخواست", "دادگاه", "حکم", "رای", "رأی", "تجدیدنظر", "فرجام", "اعاده دادرسی",
      "واخواهی", "اجرای حکم", "اجراییه", "توقیف", "مطالبه", "خسارت", "تاخیر تادیه", "تأخیر تأدیه",
      "اعسار", "تقسیط", "دستور موقت", "تأمین خواسته", "تامین خواسته", "لایحه", "اظهارنامه",
    ],
  },
  {
    id: "traffic",
    label: "حوادث رانندگی",
    terms: ["تصادف", "رانندگی", "راننده", "خودرو", "وسیله نقلیه", "بیمه شخص ثالث", "پلاک", "سرعت مطمئنه"],
  },
  {
    id: "technology",
    label: "فناوری و کسب‌وکار دیجیتال",
    terms: [
      "نرم‌افزار", "نرم افزار", "استارتاپ", "استارت‌آپ", "فناوری", "اینترنت", "سایت", "وب‌سایت", "وب سایت",
      "داده", "سایبری", "حریم خصوصی", "مالکیت فکری", "برند", "کپی‌رایت", "کپی رایت", "فروشگاه اینترنتی",
      "قرارداد SaaS", "API", "هوش مصنوعی",
    ],
  },
  {
    id: "tax",
    label: "مالیات",
    terms: ["مالیات", "مالیاتی", "اظهارنامه", "ارزش افزوده", "مودی", "مؤدی", "هیئت حل اختلاف مالیاتی", "برگ تشخیص"],
  },
  {
    id: "admin",
    label: "اداری و دیوان عدالت",
    terms: ["اداری", "دیوان عدالت", "شهرداری", "استخدام کشوری", "بخشنامه", "مصوبه", "کمیسیون ماده"],
  },
  {
    id: "business",
    label: "کسب‌وکار و قرارداد",
    terms: [
      "کسب‌وکار", "کسب و کار", "استارتاپ", "استارت‌آپ", "سرمایه‌گذاری", "سرمایه گذاری", "قرارداد",
      "توافق‌نامه", "توافق نامه", "مشارکت", "مشاوره", "محرمانگی", "عدم رقابت", "NDA", "شرکا",
    ],
  },
  {
    id: "contract",
    label: "قراردادها",
    terms: [
      "قرارداد", "مبایعه‌نامه", "مبایعه نامه", "قولنامه", "صلح‌نامه", "صلح نامه", "تعهدنامه",
      "وکالت‌نامه", "وکالت نامه", "محرمانگی", "NDA", "فرانچایز", "نمایندگی", "پیمانکاری",
    ],
  },
];

const CONCEPT_LABEL = new Map(CONCEPTS.map((c) => [c.id, c.label]));

const SINGLE_TERM_CONCEPTS = new Map();
const PHRASE_CONCEPTS = [];
for (const concept of CONCEPTS) {
  for (const raw of concept.terms) {
    const norm = normalize(raw);
    if (!norm) continue;
    if (norm.includes(" ")) {
      PHRASE_CONCEPTS.push({ phrase: norm, concept: concept.id });
    } else {
      if (!SINGLE_TERM_CONCEPTS.has(norm)) SINGLE_TERM_CONCEPTS.set(norm, new Set());
      SINGLE_TERM_CONCEPTS.get(norm).add(concept.id);
    }
  }
}

const PRODUCT_TYPE_LABELS = {
  contract: "قرارداد",
  legal_document: "برگه‌ی حقوقی",
  service: "خدمت حقوقی",
  consultation: "مشاوره‌ی حقوقی",
  ebook: "کتاب الکترونیکی",
  guide: "راهنما",
  course: "دوره‌ی آموزشی",
  package: "بسته‌ی حقوقی",
  tool: "ابزار حقوقی",
  organization_product: "محصول سازمانی",
};

const STATUS_LABELS = {
  discovered: "کشف‌شده",
  research_pending: "نیازمند بررسی منبع",
  source_verified: "منبع راستی‌آزمایی‌شده",
  copyright_verified: "مجوز بررسی‌شده",
  draft_created: "پیش‌نویس تهیه‌شده",
  legal_review_pending: "نیازمند بازبینی حقوقی",
  legally_approved: "تأیید حقوقی‌شده",
  ready_to_publish: "آماده‌ی انتشار",
  published: "منتشرشده",
  needs_update: "نیازمند به‌روزرسانی",
  archived: "بایگانی‌شده",
};

const VALIDITY_LABELS = {
  valid: "معتبر",
  needs_review: "نیازمند بررسی حقوقی",
  unknown: "نامشخص",
  archived: "بایگانی",
};

function normalize(value) {
  return String(value == null ? "" : value)
    .replace(/[يى]/g, "ی")
    .replace(/[ك]/g, "ک")
    .replace(/[ۀة]/g, "ه")
    .replace(/[أإآ]/g, "ا")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[\u200c\u200e\u200f]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function tokensFor(value) {
  return normalize(value)
    .split(" ")
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

function conceptsForText(value) {
  const text = " " + normalize(value) + " ";
  const found = new Set();
  for (const token of text.trim().split(/\s+/)) {
    const ids = SINGLE_TERM_CONCEPTS.get(token);
    if (ids) for (const id of ids) found.add(id);
  }
  for (const item of PHRASE_CONCEPTS) {
    if (text.includes(" " + item.phrase + " ")) found.add(item.concept);
  }
  return found;
}

function addTextTerms(target, value, weight) {
  for (const token of tokensFor(value)) {
    target.set(token, (target.get(token) || 0) + weight);
  }
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

let cachedIndex = null;

function resetCache() {
  cachedIndex = null;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return fallback;
  }
}

function sourceOfCatalog(item) {
  const source = item && item.source && typeof item.source === "object" ? item.source : null;
  if (!source) {
    return { type: "internal", name: "کاتالوگ داخلی دفتر", url: null, retrievedAt: null };
  }
  return {
    type: source.type || "unknown",
    name: source.name || "منبع نامشخص",
    url: source.url || null,
    retrievedAt: source.retrievedAt || null,
  };
}

function buildDocFromCatalog(item) {
  const terms = new Map();
  addTextTerms(terms, item.title, 4.5);
  addTextTerms(terms, safeArray(item.keywords).join(" "), 3);
  addTextTerms(terms, item.description || "", 2);
  addTextTerms(terms, item.limitations || "", 0.5);
  addTextTerms(terms, item.category || "", 1);
  addTextTerms(terms, item.group || "", 1);
  addTextTerms(terms, item.legalField || "", 1.2);
  const conceptText = [
    item.title,
    item.description,
    safeArray(item.keywords).join(" "),
    item.legalField,
    item.category,
    item.group,
  ].join(" ");
  return {
    id: String(item.id || ""),
    kind: "catalog",
    productType: String(item.productType || ""),
    typeLabel: PRODUCT_TYPE_LABELS[item.productType] || "محصول حقوقی",
    title: String(item.title || ""),
    summary: String(item.description || "").slice(0, 420),
    description: String(item.description || ""),
    category: String(item.category || ""),
    group: String(item.group || ""),
    legalField: String(item.legalField || ""),
    keywords: safeArray(item.keywords).map(String),
    source: sourceOfCatalog(item),
    validityDate: item.lastReviewedAt || item.createdAt || null,
    validityStatus: item.legalValidity || "unknown",
    validityLabel: VALIDITY_LABELS[item.legalValidity] || "نامشخص",
    status: item.status || "discovered",
    statusLabel: STATUS_LABELS[item.status] || "کشف‌شده",
    url: null,
    terms,
    concepts: conceptsForText(conceptText),
  };
}

function buildDocFromArticle(item) {
  const terms = new Map();
  addTextTerms(terms, item.title, 4);
  addTextTerms(terms, item.law, 2.5);
  addTextTerms(terms, item.article, 2);
  addTextTerms(terms, item.topic, 3);
  addTextTerms(terms, safeArray(item.keywords).join(" "), 2.5);
  const conceptText = [item.title, item.topic, item.law, item.article, safeArray(item.keywords).join(" ")].join(" ");
  const slug = String(item.slug || "").replace(/[^a-z0-9-]/gi, "");
  return {
    id: String(item.id || "article:" + slug),
    kind: "article",
    productType: "article",
    typeLabel: "ماده و راهنمای قانونی",
    title: String(item.title || item.topic || item.article || "مطلب قانونی"),
    summary: String(item.summary || "").slice(0, 360),
    law: String(item.law || ""),
    article: String(item.article || ""),
    topic: String(item.topic || ""),
    category: String(item.category || ""),
    keywords: safeArray(item.keywords).map(String),
    source: {
      type: "official_law",
      name: [item.article, item.law].filter(Boolean).join(" ") || "قانون",
      url: "https://qavanin.ir/",
      retrievedAt: item.publishDate || null,
    },
    validityDate: item.publishDate || null,
    validityStatus: item.legalValidity || "needs_review",
    validityLabel: VALIDITY_LABELS[item.legalValidity] || "نیازمند بررسی حقوقی",
    status: item.status || "published",
    statusLabel: "مطلب آموزشی منتشرشده",
    url: slug ? "/ghanoon/" + slug + ".html" : null,
    terms,
    concepts: conceptsForText(conceptText),
  };
}

function buildIndex(catalog, articles) {
  const docs = [];
  for (const item of safeArray(catalog)) {
    if (!item || !item.id) continue;
    docs.push(buildDocFromCatalog(item));
  }
  for (const item of safeArray(articles)) {
    if (!item || !item.id) continue;
    const doc = buildDocFromArticle(item);
    if (!doc.url) continue;
    docs.push(doc);
  }

  const df = new Map();
  for (const doc of docs) {
    for (const term of doc.terms.keys()) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }
  const total = Math.max(1, docs.length);
  const idf = new Map();
  for (const [term, count] of df) {
    idf.set(term, 1 + Math.log(total / (count + 1)));
  }
  return { docs, idf, total };
}

function ensureIndex() {
  if (cachedIndex) return cachedIndex;
  const catalog = readJson(CATALOG_FILE, []);
  const articles = readJson(ARTICLES_FILE, []);
  cachedIndex = buildIndex(catalog, articles);
  return cachedIndex;
}

function queryVector(query) {
  const terms = new Map();
  const tokens = tokensFor(query);
  for (const token of tokens) terms.set(token, (terms.get(token) || 0) + 1);
  const concepts = conceptsForText(query);
  const queryNormalized = normalize(query);
  return { terms, tokens, concepts, queryNormalized };
}

function scoreDoc(doc, q, idf) {
  let score = 0;
  for (const [token, weight] of q.terms) {
    const docWeight = doc.terms.get(token);
    if (docWeight) {
      score += weight * docWeight * (idf.get(token) || 1);
    }
  }
  let sharedConcepts = 0;
  for (const concept of q.concepts) {
    if (doc.concepts.has(concept)) {
      sharedConcepts += 1;
      score += 3 * (idf.get(concept) || 1);
    }
  }
  if (q.queryNormalized) {
    const titleNorm = normalize(doc.title);
    if (titleNorm.includes(q.queryNormalized)) score += 12;
    else if (q.tokens.length > 1 && q.tokens.every((token) => titleNorm.includes(token))) score += 6;
  }
  return { score, sharedConcepts };
}

function publicResult(doc) {
  return {
    id: doc.id,
    kind: doc.kind,
    productType: doc.productType,
    typeLabel: doc.typeLabel,
    title: doc.title,
    summary: doc.summary,
    law: doc.law || null,
    article: doc.article || null,
    category: doc.category || null,
    source: doc.source,
    validityDate: doc.validityDate,
    validityStatus: doc.validityStatus,
    validityLabel: doc.validityLabel,
    status: doc.status,
    statusLabel: doc.statusLabel,
    url: doc.url,
  };
}

function search(query, options = {}) {
  const text = String(query || "").trim();
  if (text.length < 2) return [];
  const limit = Math.max(1, Math.min(20, Number(options.limit) || 8));
  const index = ensureIndex();
  const q = queryVector(text);
  if (!q.tokens.length && !q.concepts.size) return [];

  const minScore = Number.isFinite(options.minScore) ? options.minScore : 2;
  const results = [];
  for (const doc of index.docs) {
    if (options.kind && doc.kind !== options.kind) continue;
    if (options.productType && doc.productType !== options.productType) continue;
    if (options.categories && !options.categories.has(doc.category)) continue;
    const { score } = scoreDoc(doc, q, index.idf);
    if (score < minScore) continue;
    results.push({ doc, score });
  }
  results.sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title, "fa"));
  return results.slice(0, limit).map((row) => {
    const result = publicResult(row.doc);
    result.score = Math.round(row.score * 100) / 100;
    result.matchedConcepts = [...row.doc.concepts]
      .filter((id) => q.concepts.has(id))
      .map((id) => CONCEPT_LABEL.get(id))
      .filter(Boolean);
    return result;
  });
}

function contractRecommendations(need, options = {}) {
  const text = String(need || "").trim();
  if (text.length < 3) return [];
  const results = search(text, { ...options, kind: "catalog", productType: "contract", limit: options.limit || 3, minScore: 2.5 });
  return results.map((row) => ({
    ...row,
    reason:
      row.matchedConcepts && row.matchedConcepts.length
        ? "به نیاز شما در حوزه‌ی «" + row.matchedConcepts.join("، ") + "» نزدیک است."
        : "بر پایه‌ی واژه‌های نیاز شما با این قرارداد هم‌خوانی دارد.",
  }));
}

function assistantContext(question, options = {}) {
  const text = String(question || "").trim();
  const results = search(text, { limit: options.limit || 4, minScore: options.minScore || 2.2 });
  if (!results.length) {
    return { insufficient: true, results: [], contextText: "" };
  }
  const contextParts = results.map((row, index) => {
    return [
      "[منبع " + (index + 1) + "] " + row.title,
      row.summary || "",
      "منبع: " + (row.source && row.source.name ? row.source.name : "نامشخص"),
      "تاریخ اعتبار/بازبینی: " + (row.validityDate || "ثبت نشده") + " — " + row.validityLabel,
      row.url ? "نشانی: " + row.url : "",
    ]
      .filter(Boolean)
      .join("\n");
  });
  return { insufficient: false, results, contextText: contextParts.join("\n\n") };
}

function localAssistAnswer(question, results) {
  if (!results.length) {
    return "در منابع موجود سایت پاسخ روشنی برای این پرسش پیدا نشد؛ می‌توانید عبارت دیگری را جستجو کنید یا برای بررسی پرونده با دفتر تماس بگیرید.";
  }
  const lines = [
    "بر پایه‌ی منابع موجود در سایت، نزدیک‌ترین توضیح‌ها این‌ها هستند:",
    "",
  ];
  results.forEach((row, index) => {
    lines.push("منبع " + (index + 1) + ": " + row.title);
    if (row.summary) lines.push(row.summary);
    const sourceName = row.source && row.source.name ? row.source.name : "منبع نامشخص";
    lines.push("منبع رسمی: " + sourceName + " — تاریخ اعتبار: " + (row.validityDate || "ثبت نشده") + " — " + row.validityLabel);
    if (row.url) lines.push("نشانی: " + row.url);
    lines.push("");
  });
  lines.push("این توضیح خلاصه‌ی منابع موجود است و جایگزین بررسی پرونده توسط وکیل نیست.");
  return lines.join("\n");
}

/* ---------- خلاصه‌سازی و مقایسه‌ی محلی اسناد ---------- */

const KEYWORDS = [
  "شرط", "تعهد", "مبلغ", "مدت", "فسخ", "جریمه", "وجه التزام", "پرداخت", "تحویل", "ضمانت", "خسارت",
  "فسخ", "اختیار", "مهلت", "تاریخ", "طرفین", "آدرس", "امضا", "تبصره", "ماده", "قانون", "دادگاه", "مالکیت",
];

function splitSentences(text) {
  return String(text || "")
    .replace(/\r/g, "")
    .split(/(?<=[.!؟?؛;])\s+|\n+/u)
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

function localSummary(text) {
  const source = String(text || "").trim();
  if (!source) {
    return { ok: false, error: "empty_text" };
  }
  const sentences = splitSentences(source);
  const words = tokensFor(source);
  const freq = new Map();
  for (const word of words) freq.set(word, (freq.get(word) || 0) + 1);

  const scored = sentences.map((sentence, index) => {
    const tokens = tokensFor(sentence);
    let score = 0;
    for (const token of tokens) score += freq.get(token) || 0;
    const normalized = normalize(sentence);
    for (const keyword of KEYWORDS) {
      if (normalized.includes(keyword)) score += 2;
    }
    return { sentence, index, score: score / Math.sqrt(Math.max(1, tokens.length)) };
  });

  const top = [...scored].sort((a, b) => b.score - a.score).slice(0, 5);
  const ordered = top.sort((a, b) => a.index - b.index);
  return {
    ok: true,
    mode: "local",
    summary: ordered.map((row) => row.sentence).join(" "),
    keyPoints: top.map((row) => row.sentence).slice(0, 5),
    sentenceCount: sentences.length,
    wordCount: words.length,
    note: "این خلاصه با روش محلی و بدون ارسال متن به سرویس بیرونی ساخته شده است.",
  };
}

function sentenceSimilarity(a, b) {
  const setA = new Set(tokensFor(a));
  const setB = new Set(tokensFor(b));
  if (!setA.size || !setB.size) return 0;
  let shared = 0;
  for (const token of setA) if (setB.has(token)) shared += 1;
  return shared / Math.max(setA.size, setB.size);
}

function localCompare(firstText, secondText) {
  const first = String(firstText || "").trim();
  const second = String(secondText || "").trim();
  if (!first || !second) {
    return { ok: false, error: "empty_text" };
  }
  const wordsA = new Set(tokensFor(first));
  const wordsB = new Set(tokensFor(second));
  const shared = [];
  for (const word of wordsA) if (wordsB.has(word)) shared.push(word);
  const onlyFirstTerms = [...wordsA].filter((word) => !wordsB.has(word)).slice(0, 20);
  const onlySecondTerms = [...wordsB].filter((word) => !wordsA.has(word)).slice(0, 20);
  const union = new Set([...wordsA, ...wordsB]);
  const similarity = union.size ? Math.round((shared.length / union.size) * 100) : 0;

  const sentencesA = splitSentences(first);
  const sentencesB = splitSentences(second);
  const uniqueA = [];
  const sharedSentences = [];
  for (const sentence of sentencesA) {
    const best = sentencesB.reduce((max, other) => Math.max(max, sentenceSimilarity(sentence, other)), 0);
    if (best >= 0.55) {
      if (sharedSentences.length < 5) sharedSentences.push(sentence);
    } else if (uniqueA.length < 6) {
      uniqueA.push(sentence);
    }
  }
  const uniqueB = [];
  for (const sentence of sentencesB) {
    const best = sentencesA.reduce((max, other) => Math.max(max, sentenceSimilarity(sentence, other)), 0);
    if (best < 0.55 && uniqueB.length < 6) uniqueB.push(sentence);
  }

  return {
    ok: true,
    mode: "local",
    similarity,
    sharedTerms: shared.slice(0, 20),
    onlyFirstTerms,
    onlySecondTerms,
    onlyFirst: uniqueA,
    onlySecond: uniqueB,
    shared: sharedSentences,
    note: "این مقایسه، مقایسه‌ی متنی خودکار است و ارزیابی حقوقی یا نظر وکیل نیست.",
  };
}

/* ---------- حذف شناسه‌های حساس پیش از ارسال به مدل بیرونی ---------- */

function isValidIranNationalId(digits) {
  if (!/^\d{10}$/.test(digits)) return false;
  if (/^(\d)\1{9}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(digits[i]) * (10 - i);
  const remainder = sum % 11;
  const check = Number(digits[9]);
  return remainder < 2 ? check === remainder : check === 11 - remainder;
}

function redactPII(text) {
  let out = String(text || "").replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
  out = out.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[ایمیل]");
  out = out.replace(/(?:\+98|0098|0)9\d{9}/g, "[شماره تلفن]");
  out = out.replace(/(?:\d[\s-]?){15}\d/g, (match) => {
    const digits = match.replace(/\D/g, "");
    return digits.length === 16 ? "[شماره کارت]" : match;
  });
  out = out.replace(/\b\d{10}\b/g, (match) => (isValidIranNationalId(match) ? "[کد ملی]" : match));
  return out;
}

module.exports = {
  DISCLAIMER,
  PRIVACY_NOTE,
  CONCEPTS,
  CONCEPT_LABEL,
  normalize,
  tokensFor,
  conceptsForText,
  buildIndex,
  ensureIndex,
  resetCache,
  search,
  contractRecommendations,
  assistantContext,
  localAssistAnswer,
  localSummary,
  localCompare,
  redactPII,
  splitSentences,
  PRODUCT_TYPE_LABELS,
  STATUS_LABELS,
  VALIDITY_LABELS,
  CATALOG_FILE,
  ARTICLES_FILE,
};
