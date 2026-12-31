#!/usr/bin/env node
/* سامانه‌ی اختصاصی سایت وکالت خلیلی — سرور سایت، فروشگاه و پنل مدیریت (بدون وابستگی بیرونی)
 *
 * وظایف:
 *  ۱) سروکردن سایت استاتیک موجود با فهرست مجاز (روت‌های عمومی فقط).
 *  ۲) فروشگاه: محصولات فقط از آیتم‌های تأییدشده‌ی کاتالوگ data/legal ساخته می‌شوند؛
 *     انتشار فقط با تأیید قیمت واقعی در storefront و وجود فایل نهایی.
 *     پرداخت آنلاین زرین‌پال با تأیید سمت سرور، فاکتور، لینک دانلود امن زمان‌دار و سوابق خرید.
 *  ۳) پنل مدیریت اختصاصی (/admin.html): ورود با نام کاربری و رمز عبور (scrypt)، نشست
 *     امضاشده‌ی HttpOnly، CSRF، محدودیت تلاش ورود، نقش‌ها، مدیریت محتوای سایت، فروشگاه،
 *     گزارش، لاگ رویداد، پشتیبان‌گیری و بازیابی.
 *
 * داده‌های خصوصی (data/admin و data/shop و data/legal) هرگز سرو نمی‌شوند؛ فایل‌های فروش
 * فقط با توکن امضاشده و زمان‌دار ارسال می‌شوند. DATA_DIR و CONTENT_ROOT قابل تنظیم‌اند.
 */

"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { createAiApi } = require("./lib/ai-http.js");
const { createAuth, ROLE_NAMES } = require("./lib/admin/auth.js");
const { createContent, CATEGORIES } = require("./lib/admin/content.js");
const { createMediaSettings } = require("./lib/admin/media-settings.js");
const { createServiceOrders } = require("./lib/services/service-orders.js");
const { createContractsApi } = require("./lib/contracts/http.js");
const { createAccounts } = require("./lib/accounts/accounts.js");
const { createMailer } = require("./lib/mailer.js");
const { createRedirects } = require("./lib/seo/redirects.js");
const { createMonitor } = require("./lib/ops/monitor.js");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || process.argv[2] || 8080);
const HOST = "0.0.0.0";

/* داده‌ی کاتالوگ مخزن دانش در خود مخزن است؛ داده‌ی پنل و فروشگاه می‌تواند روی حجم پایدار باشد */
const DATA = path.join(ROOT, "data");
const STORE_ROOT = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : DATA;
const CONTENT_ROOT = process.env.CONTENT_ROOT ? path.resolve(process.env.CONTENT_ROOT) : ROOT;
const LEGAL = path.join(DATA, "legal", "repository", "catalog.json");
const SHOP = path.join(STORE_ROOT, "shop");
const STOREFRONT = path.join(SHOP, "storefront.json");
const ORDERS = path.join(SHOP, "orders.json");
const FILES = path.join(SHOP, "files");
const SECRET = path.join(SHOP, "secret.key");
const ADMIN_DIR = path.join(STORE_ROOT, "admin");

const APP_VERSION = process.env.APP_VERSION || "1.0.0";
const redirects = createRedirects({ root: ROOT });
const monitor = createMonitor({
  logFile: path.join(STORE_ROOT, "monitor", "errors.jsonl"),
  version: APP_VERSION,
});

/* وضعیت‌هایی که «آیتم تأییدشده» برای ساخت محصول محسوب می‌شوند */
const VERIFIED_STATUS = new Set([
  "source_verified",
  "copyright_verified",
  "draft_created",
  "legal_review_pending",
  "legally_approved",
  "ready_to_publish",
  "published",
]);
const SALE_TYPES = new Set(["contract", "legal_document"]);
const SALE_CATEGORIES = new Set(["ready-contracts", "legal-documents"]);

const DOWNLOAD_TTL = 15 * 60; /* ثانیه — لینک دانلود زمان‌دار */
const PREVIEW_CHARS = 4000;

/* ---------- ابزارهای کوچک ---------- */

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return fallback;
  }
}

function faNum(value) {
  try {
    return Number(value).toLocaleString("fa-IR");
  } catch (error) {
    return String(value);
  }
}

function escHtml(text) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function b64url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function hmac(payload) {
  return crypto.createHmac("sha256", secretKey()).update(payload).digest("base64url");
}

/* کلید امضا: در اولین اجرا ساخته و نگه داشته می‌شود (فایل خصوصی، خارج از سرو وب) */
let _secret = null;
function secretKey() {
  if (_secret) return _secret;
  try {
    _secret = fs.readFileSync(SECRET, "utf8").trim();
    if (_secret) return _secret;
  } catch (error) {
    /* ساخته می‌شود */
  }
  _secret = crypto.randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(SHOP, { recursive: true });
    fs.writeFileSync(SECRET, _secret, { mode: 0o600 });
  } catch (error) {
    /* اگر نوشته نشد، در حافظه می‌ماند (با هر بازگشت سرور عوض می‌شود) */
  }
  return _secret;
}

/* ---------- داده‌ی کاتالوگ و ویترین ---------- */

let catalogCache = null;
let catalogMtime = 0;

function loadCatalog() {
  try {
    const stat = fs.statSync(LEGAL);
    if (!catalogCache || stat.mtimeMs !== catalogMtime) {
      catalogCache = readJson(LEGAL, []);
      catalogMtime = stat.mtimeMs;
    }
  } catch (error) {
    catalogCache = catalogCache || [];
  }
  return catalogCache;
}

function loadStorefront() {
  return readJson(STOREFRONT, { items: {} });
}

function saveStorefront(storefront) {
  fs.mkdirSync(SHOP, { recursive: true });
  const tmp = STOREFRONT + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(storefront, null, 2));
  fs.renameSync(tmp, STOREFRONT);
}

/* فایل فروش یک محصول: باید داخل data/shop/files باشد */
function safeFileFor(meta) {
  if (!meta || !meta.file) return null;
  const clean = String(meta.file).replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.includes("..")) return null;
  const full = path.join(FILES, clean);
  if (!full.startsWith(FILES + path.sep)) return null;
  return full;
}

function fileExistsFor(meta) {
  const full = safeFileFor(meta);
  try {
    return full ? fs.statSync(full).isFile() : false;
  } catch (error) {
    return false;
  }
}

/* محصول منتشرشده = آیتم تأییدشده‌ی کاتالوگ + قیمت واقعی تأییدشده + فایل موجود */
function productState(item, meta) {
  if (!item || !SALE_TYPES.has(item.productType) || !SALE_CATEGORIES.has(item.category)) return null;
  if (!VERIFIED_STATUS.has(item.status)) return null;
  if (item.expertApproval && item.expertApproval.status === "rejected") return null;
  if (!meta) return { item, ready: false, reason: "no_decision" };
  const price = meta.price;
  const approved =
    meta.published === true &&
    price && Number.isInteger(price.amount) && price.amount > 0 &&
    (price.currency === "IRR" || price.currency === "IRT") &&
    meta.approvedAt;
  if (!approved) return { item, ready: false, reason: "price_not_approved" };
  if (!fileExistsFor(meta)) return { item, ready: false, reason: "file_missing" };
  return { item, ready: true, meta };
}

function verifiedCatalog() {
  return loadCatalog().filter(
    (item) =>
      SALE_TYPES.has(item.productType) &&
      SALE_CATEGORIES.has(item.category) &&
      VERIFIED_STATUS.has(item.status)
  );
}

function shopData() {
  const storefront = loadStorefront();
  const verified = verifiedCatalog();
  const published = [];
  const pending = [];
  for (const item of verified) {
    const state = productState(item, storefront.items && storefront.items[item.id]);
    if (state && state.ready) published.push(state);
    else pending.push({ id: item.id, reason: state ? state.reason : "unknown" });
  }
  return { storefront, verified, published, pending };
}

function publicProduct(state) {
  const item = state.item;
  const price = state.meta.price;
  return {
    id: item.id,
    title: item.title,
    productType: item.productType,
    category: item.category,
    group: item.group,
    legalField: item.legalField,
    audience: item.audience || [],
    description: item.description || "",
    keywords: item.keywords || [],
    version: item.version,
    lastReviewedAt: item.lastReviewedAt || null,
    status: item.status,
    limitations: item.limitations || "",
    source: item.source || null,
    price: { amount: price.amount, currency: price.currency },
  };
}

/* ---------- سفارش‌ها ---------- */

function loadOrders() {
  return readJson(ORDERS, { orders: {} });
}

function saveOrders(data) {
  fs.mkdirSync(SHOP, { recursive: true });
  const tmp = ORDERS + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, ORDERS);
}

function orderCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = crypto.randomBytes(16);
  for (let i = 0; i < 16; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function normalizePhone(value) {
  const fa = "۰۱۲۳۴۵۶۷۸۹";
  let text = String(value || "")
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
    .replace(/[^\d+]/g, "");
  if (/^\+98/.test(text)) text = "0" + text.slice(3);
  else if (/^98\d{10}$/.test(text)) text = "0" + text.slice(2);
  else if (/^9\d{9}$/.test(text)) text = "0" + text;
  return /^0\d{10}$/.test(text) ? text : null;
}

/* ---------- لینک دانلود امن زمان‌دار ---------- */

function issueDownloadToken(code, itemId, ttl, userId) {
  const data = { o: code, i: itemId, e: Math.floor(Date.now() / 1000) + (ttl || DOWNLOAD_TTL) };
  if (userId) data.u = String(userId);
  const payload = b64url(JSON.stringify(data));
  return payload + "." + hmac(payload);
}

function verifyDownloadToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch (error) {
    return null;
  }
  if (hmac(parts[0]) !== parts[1]) return null;
  if (!data || typeof data.e !== "number" || data.e < Math.floor(Date.now() / 1000)) return null;
  if (!data.o || !data.i) return null;
  return data;
}

/* ---------- درگاه پرداخت (زرین‌پال) — تأیید فقط سمت سرور ---------- */

const ZARINPAL_REQUEST = "https://payment.zarinpal.com/pg/v4/payment/request.json";
const ZARINPAL_VERIFY = "https://payment.zarinpal.com/pg/v4/payment/verify.json";
const ZARINPAL_START = "https://payment.zarinpal.com/pg/StartPay/";

function gatewayKey() {
  return (process.env.ZARINPAL_MERCHANT_ID || "").trim();
}

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify(body), "utf8");
    const request = http.request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": payload.length,
        Accept: "application/json",
      },
      timeout: 15000,
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        try {
          resolve({ status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        } catch (error) {
          resolve({ status: response.statusCode, body: null });
        }
      });
    });
    request.on("timeout", () => request.destroy(new Error("gateway_timeout")));
    request.on("error", reject);
    request.write(payload);
    request.end();
  });
}

function toIRR(price) {
  const amount = Number(price.amount) || 0;
  return price.currency === "IRT" ? amount * 10 : amount;
}

/* ---------- پاسخ‌های HTTP ---------- */

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const HTML_CSP =
  "default-src 'self'; " +
  "script-src 'self' 'unsafe-inline'; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com data:; " +
  "img-src 'self' data: https:; " +
  "connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'self'; " +
  "form-action 'self' https://wa.me https://t.me";

function sendJson(response, status, body, extraHeaders) {
  const payload = Buffer.from(JSON.stringify(body), "utf8");
  response.writeHead(status, Object.assign({}, SECURITY_HEADERS, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": payload.length,
  }, extraHeaders || {}));
  response.end(payload);
}

function sendHtml(response, status, text) {
  const payload = Buffer.from(text, "utf8");
  response.writeHead(status, Object.assign({}, SECURITY_HEADERS, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": HTML_CSP,
    "Content-Length": payload.length,
  }));
  response.end(payload);
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("payload_too_large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function originOf(request) {
  const proto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim()
    || (request.socket && request.socket.encrypted ? "https" : "http");
  const host = String(request.headers["x-forwarded-host"] || "").split(",")[0].trim()
    || String(request.headers.host || "").trim();
  if (!host) return null;
  return proto + "://" + host;
}

/* ---------- منطق API فروشگاه ---------- */

function categoriesSummary(verified, publishedCount) {
  const labels = {
    "ready-contracts": "قراردادهای آماده",
    "legal-documents": "اوراق قضایی و حقوقی",
  };
  const groups = {
    property: "قراردادهای ملکی",
    commercial: "قراردادهای تجاری",
    employment: "استخدام و منابع انسانی",
    technology: "فناوری و اینترنت",
    family: "خانواده و اشخاص",
    specialized: "قراردادهای تخصصی",
    civil: "دادخواست‌ها و درخواست‌های حقوقی",
    criminal: "اسناد کیفری",
    administrative: "دیوان عدالت اداری",
    registration: "اسناد ثبتی",
    enforcement: "اجرای احکام",
  };
  const categories = Object.keys(labels).map((id) => {
    const items = verified.filter((item) => item.category === id);
    const byGroup = {};
    for (const item of items) {
      byGroup[item.group] = (byGroup[item.group] || 0) + 1;
    }
    return {
      id,
      label: labels[id],
      verifiedCount: items.length,
      groups: Object.keys(byGroup).map((gid) => ({ id: gid, label: groups[gid] || gid, count: byGroup[gid] })),
    };
  });
  return { categories, publishedCount };
}

async function apiProducts(response) {
  const data = shopData();
  const summary = categoriesSummary(data.verified, data.published.length);
  sendJson(response, 200, {
    categories: summary.categories,
    published: data.published.map(publicProduct),
    pendingCount: data.pending.length,
  });
}

function apiProduct(response, id) {
  const data = shopData();
  const state = data.published.find((row) => row.item.id === id);
  if (!state) {
    const known = data.verified.some((item) => item.id === id);
    sendJson(response, known ? 409 : 404, {
      error: known ? "not_published" : "not_found",
      message: known
        ? "این آیتم در کاتالوگ تأییدشده است اما قیمت واقعی آن هنوز تأیید و فایل نهایی آن فراهم نشده؛ تا آن زمان قابل خرید نیست."
        : "این شناسه در کاتالوگ تأییدشده‌ی فروشگاه نیست.",
    });
    return;
  }
  sendJson(response, 200, { product: publicProduct(state), hasPreview: fileExistsFor(state.meta) });
}

function apiPreview(response, id) {
  const data = shopData();
  const state = data.published.find((row) => row.item.id === id);
  if (!state) {
    sendJson(response, 404, { error: "not_published", message: "پیش‌نمایش فقط برای محصولات منتشرشده در دسترس است." });
    return;
  }
  const full = safeFileFor(state.meta);
  try {
    const handle = fs.openSync(full, "r");
    const buffer = Buffer.alloc(PREVIEW_CHARS);
    const read = fs.readSync(handle, buffer, 0, PREVIEW_CHARS, 0);
    fs.closeSync(handle);
    const text = buffer.subarray(0, read).toString("utf8");
    sendJson(response, 200, { id, text, truncated: read >= PREVIEW_CHARS, contentType: "text/plain" });
  } catch (error) {
    sendJson(response, 503, { error: "preview_unavailable", message: "پیش‌نمایش این محصول در دسترس نیست." });
  }
}

/* =========================================================
   پنل مدیریت اختصاصی و گزارش‌ها — نشست امضاشده، نقش‌ها و CSRF
   ========================================================= */

const AUDIT_FILE = path.join(ADMIN_DIR, "audit.jsonl");

/* موجودیت‌های CRUD واقعی؛ هر کدام فایل JSON مستقل در data/admin دارد */
const ADMIN_ENTITIES = {
  categories: "دسته‌ها",
  knowledge: "مخزن دانش",
  templates: "قالب‌های قرارداد",
  services: "خدمات",
  consultations: "مشاوره‌ها",
  customers: "مشتریان",
  organizations: "سازمان‌ها",
  library: "کتابخانه",
  courses: "دوره‌ها",
  tools: "ابزارها",
  discounts: "تخفیف‌ها",
  roles: "نقش‌ها",
};

/* پاک‌سازی مقادیر حساس پیش از ثبت در لاگ */
function adminRedact(value, depth) {
  if (depth > 4) return "[…]";
  if (value == null) return value;
  if (typeof value === "string") return value.slice(0, 500);
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => adminRedact(item, (depth || 0) + 1));
  const out = {};
  let count = 0;
  for (const [key, item] of Object.entries(value)) {
    if (count >= 40) break;
    count += 1;
    if (/(pass(word)?|token|secret|csrf|cookie|authorization|apikey)/i.test(key) || /^key$/i.test(key)) {
      out[key] = "[redacted]";
    } else {
      out[key] = adminRedact(item, (depth || 0) + 1);
    }
  }
  return out;
}

function adminAudit(action, entity, id, detail, sensitive, actor) {
  try {
    fs.mkdirSync(ADMIN_DIR, { recursive: true });
    fs.appendFileSync(
      AUDIT_FILE,
      JSON.stringify({
        ts: new Date().toISOString(),
        actor: actor || "admin",
        action,
        entity: entity || null,
        id: id || null,
        sensitive: !!sensitive,
        detail: detail ? adminRedact(detail, 0) : null,
      }) + "\n"
    );
  } catch (error) {
    /* لاگ نباید جریان اصلی را بشکند */
  }
}

function adminEntityFile(name) {
  return path.join(ADMIN_DIR, name + ".json");
}

function adminLoadEntity(name) {
  const data = readJson(adminEntityFile(name), { items: [] });
  return Array.isArray(data.items) ? data.items : [];
}

function adminSaveEntity(name, items) {
  fs.mkdirSync(ADMIN_DIR, { recursive: true });
  const tmp = adminEntityFile(name) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ items }, null, 2));
  fs.renameSync(tmp, adminEntityFile(name));
}

const adminAuth = createAuth({
  adminDir: ADMIN_DIR,
  env: process.env,
  onEvent: (action, detail, actor) => adminAudit(action, "auth", null, detail, false, actor),
});

const adminContent = createContent({ siteRoot: CONTENT_ROOT, adminDir: ADMIN_DIR });

const mediaSettings = createMediaSettings({
  dataDir: STORE_ROOT,
  sendJson,
  securityHeaders: SECURITY_HEADERS,
});

const serviceOrders = createServiceOrders({
  dataDir: STORE_ROOT,
  sendJson,
  readBody,
  normalizePhone,
  hmac,
  audit: adminAudit,
  readJson,
  loadCatalog,
  verifiedStatuses: VERIFIED_STATUS,
});

const accounts = createAccounts({
  dataDir: path.join(STORE_ROOT, "accounts"),
  env: process.env,
});

const mailer = createMailer({
  dataDir: path.join(STORE_ROOT, "accounts"),
  env: process.env,
});

function adminStorageWritable() {
  try {
    fs.mkdirSync(ADMIN_DIR, { recursive: true });
    fs.accessSync(ADMIN_DIR, fs.constants.W_OK);
    return true;
  } catch (error) {
    return false;
  }
}

function adminCleanRecord(body) {
  const clean = {};
  for (const [key, value] of Object.entries(body || {})) {
    if (key === "id" || key === "createdAt") continue;
    if (typeof value === "string") clean[key] = value.slice(0, 4000);
    else if (typeof value === "number" || typeof value === "boolean") clean[key] = value;
    else if (value === null) clean[key] = null;
  }
  return clean;
}

/* عنوان رکورد: برچسب‌های فارسی فرم پنل هم پذیرفته می‌شود */
function adminRecordTitle(record) {
  if (!record) return "";
  return String(
    record.title || record.name || record.label ||
    record["عنوان"] || record["نام"] || record["نام سازمان"] ||
    record["عنوان نقش"] || ""
  ).trim();
}

function adminSalesStats() {
  const orders = loadOrders();
  const stats = { orders: 0, paid: 0, pending: 0, failed: 0, refunded: 0, verifying: 0, revenueIRR: 0, byMonth: {} };
  for (const code of Object.keys(orders.orders)) {
    const order = orders.orders[code];
    stats.orders += 1;
    stats[order.status] = (stats[order.status] || 0) + 1;
    if (order.status === "paid") {
      stats.revenueIRR += order.totalIRR || 0;
      const month = String(order.paidAt || order.createdAt || "").slice(0, 7);
      if (month) stats.byMonth[month] = (stats.byMonth[month] || 0) + (order.totalIRR || 0);
    }
  }
  return stats;
}

function adminOverview() {
  const entityCounts = {};
  for (const name of Object.keys(ADMIN_ENTITIES)) {
    entityCounts[name] = adminLoadEntity(name).length;
  }
  const shop = shopData();
  const aiStatus = typeof aiApi === "object" && typeof aiApi.status === "function" ? aiApi.status() : null;
  return {
    entities: entityCounts,
    products: {
      verified: shop.verified.length,
      published: shop.published.length,
      pending: shop.pending.length,
    },
    sales: adminSalesStats(),
    content: adminContent.stats(),
    system: {
      version: APP_VERSION,
      engine: "node",
      dataWritable: adminStorageWritable(),
      authConfigured: adminAuth.isConfigured(),
      users: adminAuth.countUsers(),
      aiEnabled: Boolean(aiStatus && aiStatus.enabled),
      serverTime: new Date().toISOString(),
    },
  };
}

function adminPaymentsList() {
  const orders = loadOrders();
  const rows = [];
  for (const code of Object.keys(orders.orders)) {
    const order = orders.orders[code];
    rows.push({
      code: order.code,
      buyerName: order.buyer && order.buyer.name ? order.buyer.name : "",
      buyerPhone: order.buyer && order.buyer.phone ? order.buyer.phone : "",
      totalIRR: order.totalIRR,
      currency: order.currency || "IRR",
      status: order.status,
      gateway: order.gateway || null,
      refId: order.refId || null,
      createdAt: order.createdAt,
      paidAt: order.paidAt || null,
      items: (order.items || []).map((line) => line.title),
    });
  }
  rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return rows;
}

function adminProductsList() {
  const data = shopData();
  return data.verified.map((item) => {
    const meta = (data.storefront.items && data.storefront.items[item.id]) || null;
    const state = productState(item, meta);
    return {
      id: item.id,
      title: item.title,
      category: item.category,
      group: item.group,
      status: item.status,
      version: item.version,
      lastReviewedAt: item.lastReviewedAt || null,
      price: meta && meta.price ? meta.price : null,
      file: meta && meta.file ? meta.file : null,
      fileExists: meta ? fileExistsFor(meta) : false,
      published: !!(state && state.ready),
      publishedReason: state && !state.ready ? state.reason : null,
      approvedAt: meta && meta.approvedAt ? meta.approvedAt : null,
      approvedBy: meta && meta.approvedBy ? meta.approvedBy : null,
    };
  });
}

function adminCan(response, session, permission) {
  if (adminAuth.hasPermission(session.role, permission)) return true;
  sendJson(response, 403, { error: "forbidden", message: "نقش شما اجازه‌ی این عملیات را ندارد." });
  return false;
}

/* مسیرهای قدیمی مدیریت داده‌ها/فروشگاه — احراز هویت و CSRF در adminApi انجام شده است */
async function legacyAdminApi(request, response, pathname, url, session) {
  const parts = pathname.split("/").filter(Boolean); // ["api","admin",...]
  const rest = parts.slice(2); // entity / id / action
  const entity = rest[0] || "";
  const second = rest[1] ? decodeURIComponent(rest[1]) : null;
  const third = rest[2] ? decodeURIComponent(rest[2]) : null;

  if (entity === "report" && request.method === "GET") {
    if (!adminCan(response, session, "report:read")) return;
    sendJson(response, 200, { overview: adminOverview(), sales: adminSalesStats() });
    return;
  }

  if (entity === "audit" && request.method === "GET") {
    if (!adminCan(response, session, "audit:read")) return;
    let lines = [];
    try {
      lines = fs.readFileSync(AUDIT_FILE, "utf8").trim().split("\n").filter(Boolean).map((line) => {
        try {
          return JSON.parse(line);
        } catch (error) {
          return { ts: null, raw: line.slice(0, 200) };
        }
      });
    } catch (error) {
      lines = [];
    }
    sendJson(response, 200, { entries: lines.reverse().slice(0, 200) });
    return;
  }

  if (entity === "products") {
    if (request.method === "GET") {
      if (!adminCan(response, session, "shop:read")) return;
      sendJson(response, 200, { items: adminProductsList() });
      return;
    }
    if (request.method === "PUT" && second) {
      if (!adminCan(response, session, "shop:write")) return;
      let body;
      try {
        body = JSON.parse(await readBody(request, 32 * 1024) || "{}");
      } catch (error) {
        sendJson(response, 400, { error: "bad_request", message: "داده‌ی ارسالی نامعتبر است." });
        return;
      }
      const storefront = loadStorefront();
      storefront.items = storefront.items || {};
      const current = storefront.items[second] || {};
      const next = Object.assign({}, current);
      if (body.price && typeof body.price === "object") {
        const amount = Number(body.price.amount);
        const currency = body.price.currency === "IRR" ? "IRR" : "IRT";
        if (Number.isInteger(amount) && amount >= 0) next.price = { amount, currency };
      }
      if (typeof body.file === "string") next.file = body.file.replace(/\\/g, "/").replace(/^\/+/, "").slice(0, 200);
      if (typeof body.published === "boolean") {
        if (body.published && !(next.price && next.price.amount > 0)) {
          sendJson(response, 409, { error: "price_required", message: "انتشار فقط پس از ثبت قیمت واقعی تأییدشده ممکن است." });
          return;
        }
        next.published = body.published;
        next.approvedAt = body.published ? new Date().toISOString() : null;
        next.approvedBy = body.published ? "admin" : null;
      }
      storefront.items[second] = next;
      try {
        fs.mkdirSync(SHOP, { recursive: true });
        const tmp = STOREFRONT + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(storefront, null, 2));
        fs.renameSync(tmp, STOREFRONT);
      } catch (error) {
        sendJson(response, 500, { error: "storage_failed", message: "ذخیره‌سازی انجام نشد." });
        return;
      }
      const wasPublished = !!(current.published && current.price && current.price.amount > 0);
      adminAudit("product.update", "products", second, { published: !!next.published }, !!(next.published !== wasPublished));
      if (next.published !== wasPublished) adminAudit(next.published ? "product.publish" : "product.unpublish", "products", second, null, true);
      sendJson(response, 200, { ok: true });
      return;
    }
    if (request.method === "POST" || request.method === "DELETE") {
      sendJson(response, 405, {
        error: "not_supported",
        message: "محصولات فقط از آیتم‌های تأییدشده‌ی کاتالوگ ساخته می‌شوند و افزودن/حذف مستقل ندارند.",
      });
      return;
    }
  }

  if (entity === "payments" && request.method === "GET") {
    if (!adminCan(response, session, "shop:read")) return;
    sendJson(response, 200, { items: adminPaymentsList() });
    return;
  }
  if (entity === "payments" && request.method === "POST" && second) {
    if (!adminCan(response, session, "payments:refund")) return;
    let body;
    try {
      body = JSON.parse(await readBody(request, 8 * 1024) || "{}");
    } catch (error) {
      body = {};
    }
    if (body.action !== "refund") {
      sendJson(response, 400, { error: "bad_action", message: "تنها عملیات بازگشت وجه پشتیبانی می‌شود." });
      return;
    }
    const orders = loadOrders();
    const order = orders.orders[second];
    if (!order) {
      sendJson(response, 404, { error: "not_found", message: "پرداختی با این کد پیدا نشد." });
      return;
    }
    if (order.status !== "paid") {
      sendJson(response, 409, { error: "not_refundable", message: "فقط پرداخت موفق قابل بازگشت وجه است." });
      return;
    }
    order.status = "refunded";
    order.updatedAt = new Date().toISOString();
    order.refundedAt = order.updatedAt;
    orders.orders[second] = order;
    saveOrders(orders);
    adminAudit("payment.refund", "payments", second, { totalIRR: order.totalIRR }, true);
    sendJson(response, 200, { ok: true });
    return;
  }

  if (entity === "invoices" && request.method === "GET") {
    if (!adminCan(response, session, "shop:read")) return;
    const rows = adminPaymentsList().map((row) => ({
      code: row.code,
      buyerName: row.buyerName,
      buyerPhone: row.buyerPhone,
      totalIRR: row.totalIRR,
      status: row.status,
      createdAt: row.createdAt,
      items: row.items,
    }));
    sendJson(response, 200, { items: rows });
    return;
  }

  /* ---------- نوبت‌های مشاوره ---------- */

  if (entity === "nobat") {
    if (!second && request.method === "GET") {
      if (!adminCan(response, session, "shop:read")) return;
      const config = nobatConfig();
      const data = loadBookings();
      const rows = Object.keys(data.bookings || {})
        .map((code) => bookingView(code, data.bookings[code]))
        .sort((a, b) => {
          const ka = (Number(a.jy) || 0) * 10000 + (Number(a.jm) || 0) * 100 + (Number(a.jd) || 0);
          const kb = (Number(b.jy) || 0) * 10000 + (Number(b.jm) || 0) * 100 + (Number(b.jd) || 0);
          if (ka !== kb) return ka - kb;
          return String(a.time || "").localeCompare(String(b.time || ""));
        });
      sendJson(response, 200, {
        items: rows,
        statusLabels: {
          pending: bookingStatusText("pending"),
          approved: bookingStatusText("approved"),
          canceled: bookingStatusText("canceled"),
        },
        feeIRR: config.feeIRR,
      });
      return;
    }
    if (second && request.method === "POST") {
      if (!adminCan(response, session, "shop:write")) return;
      let body;
      try {
        body = JSON.parse(await readBody(request, 8 * 1024) || "{}");
      } catch (error) {
        body = {};
      }
      const action = body.action;
      if (action !== "approve" && action !== "cancel") {
        sendJson(response, 400, { error: "bad_action", message: "عملیات نامعتبر است؛ تأیید یا لغو را انتخاب کنید." });
        return;
      }
      const data = loadBookings();
      const booking = data.bookings && data.bookings[second];
      if (!booking) {
        sendJson(response, 404, { error: "not_found", message: "نوبتی با این کد پیدا نشد." });
        return;
      }
      const now = new Date().toISOString();
      if (action === "approve") {
        if (booking.status !== "pending") {
          sendJson(response, 409, { error: "bad_state", message: "فقط نوبتِ در انتظار تأیید قابل تأیید است." });
          return;
        }
        booking.status = "approved";
        booking.confirmedAt = now;
      } else {
        if (booking.status !== "pending" && booking.status !== "approved") {
          sendJson(response, 409, { error: "bad_state", message: "این نوبت از قبل لغو شده است." });
          return;
        }
        booking.status = "canceled";
        booking.canceledAt = now;
      }
      booking.updatedAt = now;
      data.bookings[second] = booking;
      saveBookings(data);
      adminAudit(action === "approve" ? "nobat.approve" : "nobat.cancel", "nobat", second, { status: booking.status }, true);
      sendJson(response, 200, { ok: true, record: bookingView(second, booking) });
      return;
    }
  }

  /* ---------- سفارش‌های خدمات حقوقی ---------- */

  if (entity === "service-orders") {
    if (!second && request.method === "GET") {
      if (!adminCan(response, session, "shop:read")) return;
      serviceOrders.adminList(response);
      return;
    }
    if (second && !third && request.method === "GET") {
      if (!adminCan(response, session, "shop:read")) return;
      serviceOrders.adminDetail(response, second);
      return;
    }
    if (second && third === "documents" && request.method === "POST") {
      if (!adminCan(response, session, "shop:write")) return;
      const body = await adminJsonBody(request, response, 16 * 1024 * 1024);
      if (!body) return;
      serviceOrders.adminUpload(response, second, body, session.username);
      return;
    }
    if (second && !third && request.method === "POST") {
      if (!adminCan(response, session, "shop:write")) return;
      const body = await adminJsonBody(request, response, 32 * 1024);
      if (!body) return;
      serviceOrders.adminAction(response, second, body, session.username);
      return;
    }
    sendJson(response, 405, { error: "method_not_allowed", message: "این عملیات برای سفارش خدمات پشتیبانی نمی‌شود." });
    return;
  }

  if (ADMIN_ENTITIES[entity]) {
    if (request.method === "GET") {
      if (!adminCan(response, session, "content:read")) return;
      sendJson(response, 200, { items: adminLoadEntity(entity) });
      return;
    }
    if (request.method === "POST") {
      if (!adminCan(response, session, "entities:write")) return;
      let body;
      try {
        body = JSON.parse(await readBody(request, 64 * 1024) || "{}");
      } catch (error) {
        sendJson(response, 400, { error: "bad_request", message: "داده‌ی ارسالی نامعتبر است." });
        return;
      }
      const record = adminCleanRecord(body);
      const title = adminRecordTitle(record);
      if (!title) {
        sendJson(response, 400, { error: "title_required", message: "عنوان رکورد لازم است." });
        return;
      }
      record.id = (entity + "-" + crypto.randomBytes(5).toString("hex")).toLowerCase();
      record.createdAt = new Date().toISOString();
      const items = adminLoadEntity(entity);
      items.push(record);
      adminSaveEntity(entity, items);
      adminAudit("create", entity, record.id, { title: title.slice(0, 120) });
      sendJson(response, 200, { ok: true, record });
      return;
    }
    if (request.method === "PUT" && second) {
      if (!adminCan(response, session, "entities:write")) return;
      let body;
      try {
        body = JSON.parse(await readBody(request, 64 * 1024) || "{}");
      } catch (error) {
        sendJson(response, 400, { error: "bad_request", message: "داده‌ی ارسالی نامعتبر است." });
        return;
      }
      const items = adminLoadEntity(entity);
      const index = items.findIndex((row) => row && row.id === second);
      if (index === -1) {
        sendJson(response, 404, { error: "not_found", message: "رکورد پیدا نشد." });
        return;
      }
      const record = Object.assign({}, items[index], adminCleanRecord(body));
      record.id = items[index].id;
      record.createdAt = items[index].createdAt;
      record.updatedAt = new Date().toISOString();
      items[index] = record;
      adminSaveEntity(entity, items);
      adminAudit("update", entity, second, { title: adminRecordTitle(record).slice(0, 120) });
      sendJson(response, 200, { ok: true, record });
      return;
    }
    if (request.method === "DELETE" && second) {
      if (!adminCan(response, session, "entities:write")) return;
      const items = adminLoadEntity(entity);
      const index = items.findIndex((row) => row && row.id === second);
      if (index === -1) {
        sendJson(response, 404, { error: "not_found", message: "رکورد پیدا نشد." });
        return;
      }
      const removed = items.splice(index, 1)[0];
      adminSaveEntity(entity, items);
      adminAudit(
        "delete",
        entity,
        second,
        { title: adminRecordTitle(removed).slice(0, 120) },
        true
      );
      sendJson(response, 200, { ok: true });
      return;
    }
  }

  sendJson(response, 404, { error: "not_found" });
}

function sendModuleResult(response, result) {
  if (result && result.body) {
    sendJson(response, result.status || 200, result.body);
    return;
  }
  const status = (result && result.status) || 500;
  const payload = {
    ok: false,
    error: (result && result.error) || "error",
    message: (result && result.message) || "عملیات انجام نشد.",
  };
  if (result && result.errors) payload.errors = result.errors;
  sendJson(response, status, payload);
}

async function adminJsonBody(request, response, limit) {
  let raw;
  try {
    raw = await readBody(request, limit);
  } catch (error) {
    const tooLarge = error && (error.code === "payload_too_large" || error.message === "payload_too_large");
    sendJson(response, tooLarge ? 413 : 400, {
      error: tooLarge ? "payload_too_large" : "bad_request",
      message: tooLarge ? "حجم داده‌ی ارسالی بیش از حد مجاز است." : "درخواست نامعتبر است.",
    });
    return null;
  }
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      sendJson(response, 400, { error: "bad_request", message: "ساختار داده‌ی ارسالی نامعتبر است." });
      return null;
    }
    return parsed;
  } catch (error) {
    sendJson(response, 400, { error: "bad_json", message: "ساختار داده‌ی ارسالی نامعتبر است." });
    return null;
  }
}

function collectBackup() {
  const entities = {};
  for (const name of Object.keys(ADMIN_ENTITIES)) entities[name] = adminLoadEntity(name);
  return {
    format: "vk-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    site: "vakilkhalili.ir",
    admin: { entities },
    shop: {
      storefront: loadStorefront(),
      orders: loadOrders(),
    },
  };
}

/* =========================================================
   API پنل مدیریت — ورود، نشست، نقش‌ها، محتوا، پشتیبان و فروشگاه
   ========================================================= */

async function adminApi(request, response, pathname, url) {
  const parts = pathname.split("/").filter(Boolean); // ["api","admin",...]
  const rest = parts.slice(2);
  const entity = rest[0] || "";
  const second = rest[1] ? decodeURIComponent(rest[1]) : null;
  const third = rest[2] ? decodeURIComponent(rest[2]) : null;
  const fourth = rest[3] ? decodeURIComponent(rest[3]) : null;
  const method = request.method;

  /* ---------- ورود و خروج (بدون نشست) ---------- */

  if (entity === "auth" && second === "login" && method === "POST") {
    const body = await adminJsonBody(request, response, 8 * 1024);
    if (!body) return;
    const result = adminAuth.login({
      username: body.username,
      password: body.password,
      code: body.code,
      ip: adminAuth.clientIp(request, process.env),
      userAgent: String(request.headers["user-agent"] || ""),
    });
    if (!result.ok) {
      sendJson(response, result.status || 401, {
        error: result.error || "login_failed",
        message: result.message || "ورود ناموفق بود.",
        retryAfter: result.retryAfter,
        twoFactorRequired: result.twoFactorRequired ? true : undefined,
      });
      return;
    }
    sendJson(
      response,
      200,
      { ok: true, user: result.user, csrfToken: result.csrfToken, expiresAt: result.expiresAt },
      { "Set-Cookie": adminAuth.cookieFor(request, result.token) }
    );
    return;
  }

  if (entity === "auth" && second === "logout" && method === "POST") {
    const current = adminAuth.authenticate(request);
    if (current) adminAuth.logout(current);
    sendJson(response, 200, { ok: true }, { "Set-Cookie": adminAuth.clearCookieFor(request) });
    return;
  }

  /* ---------- احراز هویت بقیه‌ی مسیرها ---------- */

  const session = adminAuth.authenticate(request);
  if (!session) {
    sendJson(response, 401, {
      error: "unauthorized",
      message: "برای دسترسی به پنل مدیریت باید وارد شوید.",
      configured: adminAuth.isConfigured(),
    });
    return;
  }

  if (entity === "session" && method === "GET") {
    sendJson(response, 200, {
      ok: true,
      user: {
        username: session.username,
        role: session.role,
        roleLabel: session.roleLabel || ROLE_NAMES[session.role] || session.role,
        twoFactorEnabled: !!session.twoFactorEnabled,
      },
      csrfToken: session.csrfToken || "",
      via: session.via,
      configured: adminAuth.isConfigured(),
    });
    return;
  }

  const changing = !(method === "GET" || method === "HEAD" || method === "OPTIONS");
  if (changing && session.via === "cookie") {
    const given = String(request.headers["x-csrf-token"] || "");
    if (!given || given !== session.csrfToken) {
      sendJson(response, 403, { error: "csrf_failed", message: "نشان امنیتی درخواست معتبر نیست؛ صفحه را تازه کنید." });
      return;
    }
  }

  if (entity === "auth" && second === "password" && method === "POST") {
    const body = await adminJsonBody(request, response, 8 * 1024);
    if (!body) return;
    const result = adminAuth.changePassword(session, {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });
    if (!result.ok) {
      sendJson(response, result.status || 400, { error: result.error, message: result.message });
      return;
    }
    sendJson(
      response,
      200,
      { ok: true, user: result.user, csrfToken: result.csrfToken },
      { "Set-Cookie": adminAuth.cookieFor(request, result.token) }
    );
    return;
  }

  /* ---------- احراز دو مرحله‌ای (TOTP) و نشست‌های فعال ---------- */

  if (entity === "auth" && second === "2fa" && third === "setup" && method === "POST") {
    const body = await adminJsonBody(request, response, 8 * 1024);
    if (!body) return;
    const result = adminAuth.startTwoFactorSetup(session);
    if (!result.ok) {
      sendJson(response, result.status || 400, { error: result.error, message: result.message });
      return;
    }
    sendJson(response, 200, {
      ok: true,
      secret: result.secret,
      otpauthUri: result.otpauthUri,
      recoveryCode: result.recoveryCode,
    });
    return;
  }

  if (entity === "auth" && second === "2fa" && third === "enable" && method === "POST") {
    const body = await adminJsonBody(request, response, 8 * 1024);
    if (!body) return;
    const result = adminAuth.enableTwoFactor(session, { code: body.code });
    if (!result.ok) {
      sendJson(response, result.status || 400, { error: result.error, message: result.message });
      return;
    }
    sendJson(response, 200, { ok: true, user: result.user });
    return;
  }

  if (entity === "auth" && second === "sessions") {
    if (!third && method === "GET") {
      const result = adminAuth.listSessions(session);
      if (!result.ok) {
        sendJson(response, result.status || 400, { error: result.error, message: result.message });
        return;
      }
      sendJson(response, 200, { ok: true, items: result.items });
      return;
    }
    if (third && method === "DELETE") {
      const result = adminAuth.revokeSession(session, third);
      if (!result.ok) {
        sendJson(response, result.status || 400, { error: result.error, message: result.message });
        return;
      }
      sendJson(response, 200, { ok: true });
      return;
    }
  }

  if (entity === "overview" && method === "GET") {
    if (!adminCan(response, session, "report:read")) return;
    sendJson(response, 200, adminOverview());
    return;
  }

  if (entity === "monitor" && method === "GET") {
    if (!adminCan(response, session, "report:read")) return;
    sendJson(response, 200, {
      ok: true,
      health: { status: monitor.status(), time: new Date().toISOString() },
      monitor: monitor.snapshot(),
    });
    return;
  }

  /* ---------- کاربران و نقش‌ها (فقط مدیر) ---------- */

  if (entity === "users") {
    if (!adminCan(response, session, "users")) return;
    if (!second && method === "GET") {
      sendJson(response, 200, { items: adminAuth.listUsers() });
      return;
    }
    if (!second && method === "POST") {
      const body = await adminJsonBody(request, response, 8 * 1024);
      if (!body) return;
      const result = adminAuth.createUser({
        username: body.username,
        password: body.password,
        role: body.role,
        actor: session.username,
      });
      if (!result.ok) {
        sendJson(response, result.status || 400, { error: result.error, message: result.message });
        return;
      }
      sendJson(response, 201, { ok: true, user: result.user });
      return;
    }
    if (second && method === "PUT") {
      const body = await adminJsonBody(request, response, 8 * 1024);
      if (!body) return;
      const result = adminAuth.updateUser(second, {
        role: body.role,
        password: body.password,
        actor: session.username,
      });
      if (!result.ok) {
        sendJson(response, result.status || 400, { error: result.error, message: result.message });
        return;
      }
      sendJson(response, 200, { ok: true, user: result.user });
      return;
    }
    if (second && method === "DELETE") {
      const result = adminAuth.deleteUser(second, session);
      if (!result.ok) {
        sendJson(response, result.status || 400, { error: result.error, message: result.message });
        return;
      }
      sendJson(response, 200, { ok: true });
      return;
    }
  }

  /* ---------- کاربران سایت (حساب‌های مشتریان) و خریدهایشان ---------- */

  if (entity === "site-users" && method === "GET") {
    if (!adminCan(response, session, "shop:read")) return;
    if (!second) {
      sendJson(response, 200, { items: adminSiteUsers(url.searchParams.get("q") || "") });
      return;
    }
    const detail = adminSiteUserDetail(second);
    if (!detail) {
      sendJson(response, 404, { error: "not_found", message: "کاربر سایت پیدا نشد." });
      return;
    }
    sendJson(response, 200, detail);
    return;
  }

  /* ---------- مدیریت محتوای سایت ---------- */

  if (entity === "content") {
    if (second === "posts") {
      if (!third && method === "GET") {
        if (!adminCan(response, session, "content:read")) return;
        sendModuleResult(
          response,
          adminContent.listPosts({
            q: url.searchParams.get("q") || "",
            page: url.searchParams.get("page") || 1,
            limit: url.searchParams.get("limit") || 25,
            category: url.searchParams.get("category") || "",
            law: url.searchParams.get("law") || "",
          })
        );
        return;
      }
      if (!third && method === "POST") {
        if (!adminCan(response, session, "content:write")) return;
        const body = await adminJsonBody(request, response, 128 * 1024);
        if (!body) return;
        const result = adminContent.createPost(body);
        if (result.ok) {
          adminAudit(
            "content.post.create",
            "posts",
            result.body.post.slug,
            { title: result.body.post.title.slice(0, 120) },
            false,
            session.username
          );
        }
        sendModuleResult(response, result);
        return;
      }
      if (third && method === "GET") {
        if (!adminCan(response, session, "content:read")) return;
        sendModuleResult(response, adminContent.getPost(third));
        return;
      }
      if (third && method === "PUT") {
        if (!adminCan(response, session, "content:write")) return;
        const body = await adminJsonBody(request, response, 128 * 1024);
        if (!body) return;
        const result = adminContent.savePost(third, body);
        if (result.ok) {
          adminAudit(
            "content.post.update",
            "posts",
            third,
            { title: result.body.post.title.slice(0, 120) },
            false,
            session.username
          );
        }
        sendModuleResult(response, result);
        return;
      }
    }

    if (second === "pages") {
      if (!third && method === "GET") {
        if (!adminCan(response, session, "content:read")) return;
        sendModuleResult(response, adminContent.listPages({ q: url.searchParams.get("q") || "" }));
        return;
      }
      if (third && method === "PUT") {
        if (!adminCan(response, session, "content:write")) return;
        const body = await adminJsonBody(request, response, 16 * 1024);
        if (!body) return;
        const result = adminContent.savePageMeta(third, body);
        if (result.ok) {
          adminAudit("content.page.meta", "pages", third, { title: result.body.page.title.slice(0, 120) }, false, session.username);
        }
        sendModuleResult(response, result);
        return;
      }
    }

    if (second === "tasks") {
      if (!third && method === "GET") {
        if (!adminCan(response, session, "content:read")) return;
        sendModuleResult(response, adminContent.listTasks());
        return;
      }
      if (third && fourth === "run" && method === "POST") {
        if (!adminCan(response, session, "content:tasks")) return;
        const body = await adminJsonBody(request, response, 8 * 1024);
        if (body === null) return;
        const result = await adminContent.runTask(third, body || {});
        if (result && result.body) {
          adminAudit(
            "content.task.run",
            "tasks",
            third,
            { ok: result.body.ok, code: result.body.code, durationMs: result.body.durationMs },
            false,
            session.username
          );
        }
        sendModuleResult(response, result);
        return;
      }
    }
  }

  /* ---------- پشتیبان‌گیری و بازیابی ---------- */

  if (entity === "backup") {
    if (!adminCan(response, session, "backup")) return;
    if (!second && method === "GET") {
      const bundle = collectBackup();
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      sendJson(response, 200, bundle, {
        "Content-Disposition": 'attachment; filename="vakil-backup-' + stamp + '.json"',
      });
      return;
    }
    if (second === "restore" && method === "POST") {
      const body = await adminJsonBody(request, response, 8 * 1024 * 1024);
      if (!body) return;
      if (body.confirm !== "RESTORE") {
        sendJson(response, 400, { error: "confirm_required", message: "برای بازیابی باید عبارت RESTORE را وارد کنید." });
        return;
      }
      const bundle = body.bundle;
      if (!bundle || typeof bundle !== "object" || bundle.format !== "vk-backup" || bundle.version !== 1) {
        sendJson(response, 400, { error: "invalid_backup", message: "فایل پشتیبان معتبر نیست." });
        return;
      }
      const entities = bundle.admin && bundle.admin.entities;
      if (!entities || typeof entities !== "object" || Array.isArray(entities)) {
        sendJson(response, 400, { error: "invalid_backup", message: "بخش موجودیت‌های پشتیبان معتبر نیست." });
        return;
      }
      for (const [name, rows] of Object.entries(entities)) {
        if (!Object.prototype.hasOwnProperty.call(ADMIN_ENTITIES, name)) {
          sendJson(response, 400, { error: "invalid_backup", message: "موجودیت ناشناخته در پشتیبان: " + name });
          return;
        }
        if (!Array.isArray(rows) || rows.length > 5000 || rows.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
          sendJson(response, 400, { error: "invalid_backup", message: "ساختار رکوردهای پشتیبان معتبر نیست." });
          return;
        }
      }
      const storefront = bundle.shop && bundle.shop.storefront;
      const orders = bundle.shop && bundle.shop.orders;
      if (!storefront || typeof storefront !== "object" || Array.isArray(storefront) || !storefront.items || typeof storefront.items !== "object" || Array.isArray(storefront.items)) {
        sendJson(response, 400, { error: "invalid_backup", message: "بخش ویترین فروشگاه در پشتیبان معتبر نیست." });
        return;
      }
      if (!orders || typeof orders !== "object" || Array.isArray(orders) || !orders.orders || typeof orders.orders !== "object" || Array.isArray(orders.orders)) {
        sendJson(response, 400, { error: "invalid_backup", message: "بخش سفارش‌های فروشگاه در پشتیبان معتبر نیست." });
        return;
      }
      try {
        const backupDir = path.join(ADMIN_DIR, "backups");
        fs.mkdirSync(backupDir, { recursive: true });
        const snapshotName = "before-restore-" + Date.now() + ".json";
        fs.writeFileSync(
          path.join(backupDir, snapshotName),
          JSON.stringify(collectBackup(), null, 2),
          { mode: 0o600 }
        );
        for (const [name, rows] of Object.entries(entities)) adminSaveEntity(name, rows);
        saveStorefront(storefront);
        saveOrders(orders);
      } catch (error) {
        sendJson(response, 500, { error: "restore_failed", message: "بازیابی پشتیبان انجام نشد." });
        return;
      }
      adminAudit(
        "backup.restore",
        "backup",
        null,
        { entities: Object.keys(entities).length, orders: Object.keys(orders.orders).length },
        true,
        session.username
      );
      sendJson(response, 200, {
        ok: true,
        restored: {
          entities: Object.keys(entities).length,
          orders: Object.keys(orders.orders).length,
        },
      });
      return;
    }
  }

  /* ---------- کتابخانه‌ی رسانه و تنظیمات سراسری سایت ---------- */

  if (entity === "media") {
    if (!second && method === "GET") {
      if (!adminCan(response, session, "content:read")) return;
      sendModuleResult(response, mediaSettings.listMedia());
      return;
    }
    if (!second && method === "POST") {
      if (!adminCan(response, session, "content:write")) return;
      const body = await adminJsonBody(request, response, 8 * 1024 * 1024);
      if (!body) return;
      const result = mediaSettings.uploadMedia(body, session.username);
      if (result.body && result.body.ok && result.body.item) {
        adminAudit(
          "media.upload",
          "media",
          result.body.item.id,
          { name: result.body.item.name, size: result.body.item.size },
          false,
          session.username
        );
      }
      sendModuleResult(response, result);
      return;
    }
    if (second && !third && method === "DELETE") {
      if (!adminCan(response, session, "content:write")) return;
      const result = mediaSettings.removeMedia(second);
      if (result.body && result.body.ok) {
        adminAudit("media.delete", "media", second, null, true, session.username);
      }
      sendModuleResult(response, result);
      return;
    }
    sendJson(response, 405, { error: "method_not_allowed", message: "این عملیات برای کتابخانه‌ی رسانه پشتیبانی نمی‌شود." });
    return;
  }

  if (entity === "settings") {
    if (!second && method === "GET") {
      if (!adminCan(response, session, "content:read")) return;
      sendModuleResult(response, mediaSettings.getAdminSettings());
      return;
    }
    if (!second && method === "PUT") {
      if (!adminCan(response, session, "content:write")) return;
      const body = await adminJsonBody(request, response, 16 * 1024);
      if (!body) return;
      const result = mediaSettings.saveSettings(body, session.username);
      if (result.body && result.body.ok) {
        adminAudit("settings.update", "settings", null, { fields: Object.keys(body).slice(0, 12) }, false, session.username);
      }
      sendModuleResult(response, result);
      return;
    }
    sendJson(response, 405, { error: "method_not_allowed", message: "این عملیات برای تنظیمات سایت پشتیبانی نمی‌شود." });
    return;
  }

  /* ---------- قراردادساز مرحله‌ای ---------- */

  if (entity === "contracts") {
    await contractsApi.admin(request, response, session, rest.slice(1), url);
    return;
  }

  return legacyAdminApi(request, response, pathname, url, session);
}

async function apiCheckout(request, response) {
  const customer = accounts.authenticate(request);
  if (customer) {
    const csrf = String(request.headers["x-csrf-token"] || "");
    if (!csrf || csrf !== customer.csrfToken) {
      sendJson(response, 403, { error: "csrf_failed", message: "نشان امنیتی درخواست معتبر نیست؛ صفحه را تازه کنید." });
      return;
    }
  }
  let body;
  try {
    body = JSON.parse(await readBody(request, 64 * 1024) || "{}");
  } catch (error) {
    sendJson(response, 400, { error: "bad_request", message: "داده‌ی ارسالی نامعتبر است." });
    return;
  }

  const items = Array.isArray(body.items) ? body.items.filter((row) => row && typeof row.id === "string").slice(0, 20) : [];
  const buyer = body.buyer || {};
  const name = String(buyer.name || (customer ? customer.user.name : "") || "").trim().slice(0, 120);
  const phone = normalizePhone(buyer.phone) || (customer ? customer.user.phone : null);
  const email = customer
    ? customer.user.email
    : String(buyer.email || "").trim().toLowerCase().slice(0, 160);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  if (!items.length) {
    sendJson(response, 400, { error: "empty_cart", message: "سبد خرید خالی است." });
    return;
  }
  if (!name || !phone) {
    sendJson(response, 400, { error: "invalid_buyer", message: "نام و شماره‌ی تماس معتبر لازم است." });
    return;
  }
  if (email && !validEmail) {
    sendJson(response, 400, { error: "invalid_email", message: "رایانامه‌ی واردشده معتبر نیست." });
    return;
  }

  const data = shopData();
  const lines = [];
  for (const row of items) {
    const state = data.published.find((candidate) => candidate.item.id === row.id);
    if (!state) {
      sendJson(response, 409, {
        error: "unavailable_item",
        message: "یکی از آیتم‌های سبد دیگر قابل خرید نیست؛ سبد را به‌روز کنید.",
        itemId: row.id,
      });
      return;
    }
    lines.push({
      id: state.item.id,
      title: state.item.title,
      price: { amount: state.meta.price.amount, currency: state.meta.price.currency },
      priceIRR: toIRR(state.meta.price),
      qty: 1,
    });
  }
  /* آیتم تکراری در سبد فقط یک‌بار فروخته می‌شود */
  const unique = [];
  const seen = new Set();
  for (const line of lines) {
    if (seen.has(line.id)) continue;
    seen.add(line.id);
    unique.push(line);
  }
  const totalIRR = unique.reduce((sum, line) => sum + line.priceIRR, 0);
  if (totalIRR <= 0) {
    sendJson(response, 400, { error: "empty_cart", message: "مبلغ سفارش نامعتبر است." });
    return;
  }

  if (!gatewayKey()) {
    sendJson(response, 503, {
      error: "gateway_not_configured",
      message: "درگاه پرداخت هنوز تنظیم نشده است؛ پس از ثبت کلید درگاه، خرید آنلاین فعال می‌شود.",
    });
    return;
  }

  const origin = originOf(request);
  if (!origin) {
    sendJson(response, 400, { error: "bad_origin", message: "مبدأ درخواست مشخص نیست." });
    return;
  }

  const code = orderCode();
  const description = "خرید " + unique.length + " سند حقوقی — دفتر وکالت خلیلی";
  let gateway;
  try {
    gateway = await postJson(ZARINPAL_REQUEST, {
      merchant_id: gatewayKey(),
      amount: totalIRR,
      callback_url: origin + "/api/shop/payment/callback?order=" + encodeURIComponent(code),
      description: description.slice(0, 250),
    });
  } catch (error) {
    sendJson(response, 502, { error: "gateway_unreachable", message: "ارتباط با درگاه پرداخت برقرار نشد؛ کمی بعد دوباره تلاش کنید." });
    return;
  }

  const payload = gateway && gateway.body ? gateway.body : null;
  const authority = payload && payload.data && payload.data.authority;
  if (!authority) {
    sendJson(response, 502, {
      error: "gateway_rejected",
      message: "درگاه پرداخت درخواست را نپذیرفت؛ تنظیمات درگاه را بررسی کنید.",
      detail: payload && payload.errors ? payload.errors : null,
    });
    return;
  }

  const order = {
    code,
    createdAt: new Date().toISOString(),
    status: "pending",
    userId: customer ? customer.userId : null,
    buyer: { name, phone, email: email || null },
    items: unique,
    totalIRR,
    currency: "IRR",
    gateway: "zarinpal",
    authority,
    refId: null,
    paidAt: null,
  };
  const orders = loadOrders();
  orders.orders[code] = order;
  try {
    saveOrders(orders);
  } catch (error) {
    sendJson(response, 500, { error: "storage_failed", message: "ثبت سفارش ممکن نشد؛ دوباره تلاش کنید." });
    return;
  }
  sendJson(response, 200, { code, redirect: ZARINPAL_START + authority, totalIRR });
}

async function apiPaymentCallback(request, response, query) {
  const code = String(query.get("order") || "");
  const authority = String(query.get("Authority") || query.get("authority") || "");
  const status = String(query.get("Status") || query.get("status") || "").toUpperCase();
  const orders = loadOrders();
  const order = orders.orders[code];

  if (!order || order.gateway !== "zarinpal" || order.status !== "pending") {
    sendHtml(response, 404, "<!doctype html><meta charset='utf-8'><p>سفارش پیدا نشد یا قابل پرداخت نیست.</p><p><a href='/shop-history.html'>سوابق خرید</a></p>");
    return;
  }
  if (authority && order.authority && authority !== order.authority) {
    order.status = "failed";
    order.failReason = "authority_mismatch";
    orders.orders[code] = order;
    saveOrders(orders);
    sendHtml(response, 400, "<!doctype html><meta charset='utf-8'><p>شناسه‌ی پرداخت با سفارش هم‌خوان نیست.</p>");
    return;
  }

  if (status !== "OK") {
    order.status = "failed";
    order.failReason = "canceled_or_failed";
    order.updatedAt = new Date().toISOString();
    orders.orders[code] = order;
    saveOrders(orders);
    response.writeHead(302, { Location: "/shop-invoice.html?code=" + encodeURIComponent(code) });
    response.end();
    return;
  }

  if (!gatewayKey()) {
    order.status = "failed";
    order.failReason = "gateway_not_configured";
    orders.orders[code] = order;
    saveOrders(orders);
    response.writeHead(302, { Location: "/shop-invoice.html?code=" + encodeURIComponent(code) });
    response.end();
    return;
  }

  let verify;
  try {
    verify = await postJson(ZARINPAL_VERIFY, {
      merchant_id: gatewayKey(),
      amount: order.totalIRR,
      authority: authority || order.authority,
    });
  } catch (error) {
    /* پرداخت انجام شده اما تأیید ناموفق؛ سفارش در وضعیت بررسی می‌ماند تا دستی بررسی شود */
    order.status = "verifying";
    order.note = "verify_unreachable";
    order.updatedAt = new Date().toISOString();
    orders.orders[code] = order;
    saveOrders(orders);
    response.writeHead(302, { Location: "/shop-invoice.html?code=" + encodeURIComponent(code) });
    response.end();
    return;
  }

  const payload = verify && verify.body ? verify.body : null;
  const data = payload && payload.data ? payload.data : null;
  const code100 = data && (data.code === 100 || data.code === 101);
  if (code100) {
    order.status = "paid";
    order.refId = String(data.ref_id || "");
    order.paidAt = new Date().toISOString();
    order.verifyCode = data.code;
  } else {
    order.status = "failed";
    order.failReason = "verify_failed";
    order.verifyCode = data ? data.code : null;
  }
  order.updatedAt = new Date().toISOString();
  orders.orders[code] = order;
  saveOrders(orders);
  response.writeHead(302, { Location: "/shop-invoice.html?code=" + encodeURIComponent(code) });
  response.end();
}

function orderView(order) {
  return {
    code: order.code,
    status: order.status,
    createdAt: order.createdAt,
    paidAt: order.paidAt || null,
    updatedAt: order.updatedAt || null,
    buyer: { name: order.buyer && order.buyer.name ? order.buyer.name : "", phone: (order.buyer && order.buyer.phone ? order.buyer.phone : "").replace(/^(\d{4})(\d{3})(\d{4})$/, "$1•••$3") },
    items: order.items,
    totalIRR: order.totalIRR,
    currency: order.currency,
    refId: order.refId || null,
    failReason: order.failReason || null,
    note: order.note || null,
  };
}

function orderDownloadLinks(order, userId) {
  if (order.status !== "paid") return null;
  return order.items.map((line) => ({
    id: line.id,
    title: line.title,
    url: "/api/shop/download?token=" + encodeURIComponent(issueDownloadToken(order.code, line.id, DOWNLOAD_TTL, userId || null)),
    expiresInMinutes: DOWNLOAD_TTL / 60,
  }));
}

function apiOrder(request, response, code) {
  const orders = loadOrders();
  const order = orders.orders[String(code || "")];
  if (!order) {
    sendJson(response, 404, { error: "not_found", message: "سفارشی با این کد پیدا نشد." });
    return;
  }
  if (order.userId) {
    const customer = accounts.authenticate(request);
    if (!customer || customer.userId !== order.userId) {
      sendJson(response, 404, { error: "not_found", message: "سفارشی با این کد پیدا نشد." });
      return;
    }
  }
  const view = orderView(order);
  const downloads = orderDownloadLinks(order, order.userId || null);
  if (downloads) view.downloads = downloads;
  view.invoiceUrl = "/shop-invoice.html?code=" + encodeURIComponent(order.code);
  sendJson(response, 200, { order: view });
}

async function apiHistory(request, response) {
  let body;
  try {
    body = JSON.parse(await readBody(request, 16 * 1024) || "{}");
  } catch (error) {
    sendJson(response, 400, { error: "bad_request", message: "داده‌ی ارسالی نامعتبر است." });
    return;
  }
  const phone = normalizePhone(body.phone);
  if (!phone) {
    sendJson(response, 400, { error: "invalid_phone", message: "شماره‌ی تماس معتبر لازم است." });
    return;
  }
  const orders = loadOrders();
  const list = [];
  for (const code of Object.keys(orders.orders)) {
    const order = orders.orders[code];
    if (!order.userId && order.buyer && order.buyer.phone === phone) {
      list.push({
        code: order.code,
        status: order.status,
        createdAt: order.createdAt,
        totalIRR: order.totalIRR,
        titles: order.items.map((line) => line.title),
      });
    }
  }
  list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  sendJson(response, 200, { orders: list });
}

function apiDownload(request, response, query) {
  const data = verifyDownloadToken(query.get("token"));
  if (!data) {
    sendJson(response, 403, { error: "invalid_token", message: "لینک دانلود نامعتبر یا منقضی شده است؛ از فاکتور یا سوابق خرید لینک تازه بگیرید." });
    return;
  }
  const orders = loadOrders();
  const order = orders.orders[data.o];
  if (!order || order.status !== "paid" || !order.items.some((line) => line.id === data.i)) {
    sendJson(response, 403, { error: "not_entitled", message: "این سفارش قابل دانلود نیست." });
    return;
  }
  const ownerId = order.userId || data.u || null;
  if (ownerId) {
    const customer = accounts.authenticate(request);
    if (!customer || customer.userId !== String(ownerId)) {
      sendJson(response, 403, { error: "login_required", message: "برای دانلود این فایل با حساب خریدار وارد شوید." });
      return;
    }
  }
  const shop = shopData();
  const state = shop.published.find((row) => row.item.id === data.i);
  if (!state) {
    sendJson(response, 410, { error: "unavailable", message: "این محصول دیگر در ویترین نیست؛ با دفتر تماس بگیرید." });
    return;
  }
  const full = safeFileFor(state.meta);
  let stat;
  try {
    stat = fs.statSync(full);
  } catch (error) {
    sendJson(response, 410, { error: "file_missing", message: "فایل این محصول در دسترس نیست." });
    return;
  }
  const ext = path.extname(full).toLowerCase();
  const safeTitle = state.item.title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);
  response.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Length": stat.size,
    "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(safeTitle + ext),
    "Cache-Control": "no-store",
  });
  const stream = fs.createReadStream(full);
  stream.pipe(response);
  stream.on("error", () => response.destroy());
}

/* =========================================================
   نوبت مشاوره — ثبت واقعی روی سرور
   انتخاب زمان بر پایه‌ی ساعات کاری و تعطیلات، جلوگیری از تداخل،
   پرداخت اختیاری (زیبال با تأیید سمت سرور)، تأیید/لغو از پنل مدیریت،
   یادآوری و نمایش نوبت‌های هر مشتری.
   ========================================================= */

const NOBAT_DIR = path.join(DATA, "nobat");
const NOBAT_CONFIG = path.join(NOBAT_DIR, "config.json");
const NOBAT_BOOKINGS = path.join(NOBAT_DIR, "bookings.json");

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const WEEKDAY_LABELS = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
const MONTH_LABELS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

/* تقسیم صحیح به روش برش (مانند الگوریتم مرجع)؛ برای عملوندهای منفی هم درست است */
function div(a, b) { return Math.trunc(a / b); }
function mod(a, b) { return a - Math.trunc(a / b) * b; }

/* تبدیل شمسی↔میلادی (الگوریتم استاندارد جلالی) */
function jalCal(jy) {
  const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  const bl = breaks.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = breaks[0];
  let jm = 0, jump = 0, leap = 0, n = 0, i = 0;
  if (jy < jp || jy >= breaks[bl - 1]) return null;
  for (i = 1; i < bl; i += 1) {
    jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap: leap, gy: gy, march: march };
}

function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy: gy, gm: gm, gd: gd };
}

function j2d(jy, jm, jd) {
  const r = jalCal(jy);
  if (!r) return null;
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  if (!r) return null;
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm = 0, jd = 0;
  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { jy: jy, jm: jm, jd: jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { jy: jy, jm: jm, jd: jd };
}

function jalaliWeekday(jy, jm, jd) {
  const d = j2d(jy, jm, jd);
  if (d == null) return -1;
  const g = d2g(d);
  return new Date(Date.UTC(g.gy, g.gm - 1, g.gd)).getUTCDay(); // 0=یکشنبه … 6=شنبه
}

/* نگاشت رقم به فارسی بدون جداکننده (برای تاریخ‌ها) */
function faDigitsPlain(value) {
  return String(value == null ? "" : value).replace(/\d/g, function (digit) {
    return FA_DIGITS[Number(digit)];
  });
}

function jalaliLabel(jy, jm, jd) {
  const weekday = jalaliWeekday(jy, jm, jd);
  if (weekday < 0) return "";
  return WEEKDAY_LABELS[weekday] + " " + faDigitsPlain(jd) + " " + MONTH_LABELS[jm - 1] + " " + faDigitsPlain(jy);
}

function tehranNow() {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const get = function (type) {
      const found = parts.find(function (part) { return part.type === type; });
      return found ? Number(found.value) : 0;
    };
    return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second")));
  } catch (error) {
    return new Date();
  }
}

function nobatConfig() {
  const fallback = {
    workingHours: { start: "09:00", end: "18:00", slotMinutes: 60 },
    closedWeekdays: [4, 5],
    advanceDays: 30,
    minLeadMinutes: 120,
    feeIRR: 0,
    zibalMerchant: "zibal",
    zibalBase: "https://gateway.zibal.ir",
    holidays: []
  };
  const config = readJson(NOBAT_CONFIG, fallback);
  return Object.assign({}, fallback, config);
}

function loadBookings() {
  return readJson(NOBAT_BOOKINGS, { bookings: {} });
}

function saveBookings(data) {
  fs.mkdirSync(NOBAT_DIR, { recursive: true });
  const tmp = NOBAT_BOOKINGS + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, NOBAT_BOOKINGS);
}

function bookingCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "NB-";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function isHoliday(config, jy, jm, jd) {
  const found = (config.holidays || []).find(
    (row) => Number(row.jy) === jy && Number(row.jm) === jm && Number(row.jd) === jd
  );
  return found ? found.title || "تعطیل رسمی" : null;
}

function parseHHMM(text) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(text || "").trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function bookingStatusText(status) {
  if (status === "approved") return "تأییدشده";
  if (status === "canceled") return "لغوشده";
  return "در انتظار تأیید دفتر";
}

function bookingView(code, booking) {
  const config = nobatConfig();
  const view = {
    code: code,
    status: booking.status,
    statusLabel: bookingStatusText(booking.status),
    name: booking.name,
    phone: String(booking.phone || "").replace(/^(\d{4})(\d{3})(\d{4})$/, "$1•••$3"),
    subject: booking.subject,
    jy: booking.jy, jm: booking.jm, jd: booking.jd,
    dateLabel: jalaliLabel(booking.jy, booking.jm, booking.jd),
    time: booking.time,
    createdAt: booking.createdAt,
    payment: booking.payment ? {
      status: booking.payment.status,
      statusLabel: booking.payment.status === "paid" ? "پرداخت‌شده" : "پرداخت نشده (اختیاری)",
      amountIRR: booking.payment.amountIRR || 0,
      refId: booking.payment.refId || null
    } : null
  };
  if (booking.status === "approved") {
    const d = j2d(booking.jy, booking.jm, booking.jd);
    if (d != null) {
      const g = d2g(d);
      const sessionDate = new Date(Date.UTC(g.gy, g.gm - 1, g.gd, 12));
      const hoursAhead = (sessionDate.getTime() - tehranNow().getTime()) / 3600000;
      if (hoursAhead >= 0 && hoursAhead <= 48) {
        view.reminderDue = true;
        view.reminderNote = "جلسه تا ۴۸ ساعت آینده است؛ یادآوری به مشتری ضروری است.";
      } else if (hoursAhead > 48) {
        view.reminderNote = "پس از تأیید، نزدیک جلسه به مشتری یادآوری شود.";
      }
    }
  }
  if (booking.status === "canceled") view.canceledAt = booking.canceledAt || null;
  return view;
}

function nobatDays(response) {
  const config = nobatConfig();
  const now = tehranNow();
  const todayJdn = g2d(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const days = [];
  for (let offset = 0; offset <= Number(config.advanceDays || 30); offset += 1) {
    const jdn = todayJdn + offset;
    const j = d2j(jdn);
    if (!j) continue;
    const weekday = jalaliWeekday(j.jy, j.jm, j.jd);
    if ((config.closedWeekdays || []).indexOf(weekday) !== -1) continue;
    const holiday = isHoliday(config, j.jy, j.jm, j.jd);
    if (holiday) continue;
    days.push({
      jy: j.jy, jm: j.jm, jd: j.jd,
      label: jalaliLabel(j.jy, j.jm, j.jd),
      weekdayLabel: WEEKDAY_LABELS[weekday]
    });
    if (days.length >= 20) break;
  }
  sendJson(response, 200, { days: days, feeIRR: config.feeIRR || 0 });
}

function nobatSlots(response, query) {
  const config = nobatConfig();
  const jy = Number(query.get("jy"));
  const jm = Number(query.get("jm"));
  const jd = Number(query.get("jd"));
  if (!jy || !jm || !jd || jm < 1 || jm > 12 || jd < 1 || jd > 31) {
    sendJson(response, 400, { error: "bad_date", message: "تاریخ نامعتبر است." });
    return;
  }
  const weekday = jalaliWeekday(jy, jm, jd);
  if (weekday < 0) {
    sendJson(response, 400, { error: "bad_date", message: "تاریخ نامعتبر است." });
    return;
  }
  const holiday = isHoliday(config, jy, jm, jd);
  if ((config.closedWeekdays || []).indexOf(weekday) !== -1) {
    sendJson(response, 200, { open: false, reason: "روز تعطیل هفته است." });
    return;
  }
  if (holiday) {
    sendJson(response, 200, { open: false, reason: "تعطیل رسمی: " + holiday });
    return;
  }

  const now = tehranNow();
  const todayJdn = g2d(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const jdn = j2d(jy, jm, jd);
  if (jdn == null || jdn < todayJdn || jdn > todayJdn + Number(config.advanceDays || 30)) {
    sendJson(response, 200, { open: false, reason: "این تاریخ در بازه‌ی مجاز نوبت‌دهی نیست." });
    return;
  }
  const isToday = jdn === todayJdn;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const start = parseHHMM(config.workingHours.start);
  const end = parseHHMM(config.workingHours.end);
  const step = Number(config.workingHours.slotMinutes) || 60;
  if (start == null || end == null || end <= start) {
    sendJson(response, 200, { open: false, reason: "ساعات کاری تنظیم نشده است." });
    return;
  }

  const bookings = loadBookings();
  const taken = {};
  for (const code of Object.keys(bookings.bookings)) {
    const booking = bookings.bookings[code];
    if (booking.status === "canceled") continue;
    if (Number(booking.jy) === jy && Number(booking.jm) === jm && Number(booking.jd) === jd) {
      taken[booking.time] = true;
    }
  }

  const free = [];
  for (let minutes = start; minutes + step <= end; minutes += step) {
    const time = String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    if (taken[time]) continue;
    if (isToday && minutes < nowMinutes + Number(config.minLeadMinutes || 0)) continue;
    free.push(time);
  }
  sendJson(response, 200, {
    open: true,
    slots: free,
    label: jalaliLabel(jy, jm, jd),
    feeIRR: config.feeIRR || 0
  });
}

async function nobatBook(request, response) {
  let body;
  try {
    body = JSON.parse(await readBody(request, 32 * 1024) || "{}");
  } catch (error) {
    sendJson(response, 400, { error: "bad_request", message: "داده‌ی ارسالی نامعتبر است." });
    return;
  }

  const name = String(body.name || "").trim().slice(0, 120);
  const phone = normalizePhone(body.phone);
  const subject = String(body.subject || "").trim().slice(0, 500);
  const jy = Number(body.jy), jm = Number(body.jm), jd = Number(body.jd);
  const time = /^\d{2}:\d{2}$/.test(String(body.time || "")) ? String(body.time) : "";

  if (name.length < 2) {
    sendJson(response, 400, { error: "invalid_name", message: "نام و نام خانوادگی را کامل بنویسید." });
    return;
  }
  if (!phone) {
    sendJson(response, 400, { error: "invalid_phone", message: "شماره‌ی موبایل معتبر لازم است." });
    return;
  }
  if (subject.length < 3) {
    sendJson(response, 400, { error: "invalid_subject", message: "موضوع پرونده را بنویسید." });
    return;
  }
  if (!time) {
    sendJson(response, 400, { error: "invalid_time", message: "ساعت جلسه را انتخاب کنید." });
    return;
  }

  /* بازبینی قواعد روز و ساعت در سرور (ساعات کاری، تعطیلات، تداخل) */
  const config = nobatConfig();
  const weekday = jalaliWeekday(jy, jm, jd);
  if (weekday < 0 || (config.closedWeekdays || []).indexOf(weekday) !== -1 || isHoliday(config, jy, jm, jd)) {
    sendJson(response, 409, { error: "closed_day", message: "این روز تعطیل است؛ روز دیگری انتخاب کنید." });
    return;
  }
  const start = parseHHMM(config.workingHours.start);
  const end = parseHHMM(config.workingHours.end);
  const step = Number(config.workingHours.slotMinutes) || 60;
  const [hours, minutes] = time.split(":").map(Number);
  const slotMinutes = hours * 60 + minutes;
  if (start == null || end == null || slotMinutes < start || slotMinutes + step > end || (slotMinutes - start) % step !== 0) {
    sendJson(response, 409, { error: "outside_hours", message: "این ساعت خارج از ساعات کاری دفتر است." });
    return;
  }

  /* جلوگیری از تداخل: هر روز و ساعت فقط یک نوبت فعال */
  const bookings = loadBookings();
  for (const code of Object.keys(bookings.bookings)) {
    const existing = bookings.bookings[code];
    if (existing.status === "canceled") continue;
    if (Number(existing.jy) === jy && Number(existing.jm) === jm && Number(existing.jd) === jd && existing.time === time) {
      sendJson(response, 409, {
        error: "conflict",
        message: "این زمان تازه رزرو شده است؛ لطفاً ساعت دیگری انتخاب کنید.",
      });
      return;
    }
  }

  const code = bookingCode();
  bookings.bookings[code] = {
    code: code,
    createdAt: new Date().toISOString(),
    status: "pending",
    name: name,
    phone: phone,
    subject: subject,
    jy: jy, jm: jm, jd: jd,
    time: time,
    payment: {
      status: "unpaid",
      amountIRR: Number(config.feeIRR) || 0,
      refId: null
    }
  };
  saveBookings(bookings);
  adminAudit("nobat.book", "nobat", code, { date: jy + "/" + jm + "/" + jd, time: time });

  sendJson(response, 200, {
    ok: true,
    code: code,
    status: "pending",
    statusLabel: bookingStatusText("pending"),
    dateLabel: jalaliLabel(jy, jm, jd),
    time: time,
    feeIRR: Number(config.feeIRR) || 0
  });
}

async function nobatPay(request, response, code) {
  let body;
  try {
    body = JSON.parse(await readBody(request, 8 * 1024) || "{}");
  } catch (error) {
    body = {};
  }
  const trackId = String(body.trackId || "").trim();
  if (!trackId) {
    sendJson(response, 400, { error: "bad_request", message: "شناسه‌ی پرداخت لازم است." });
    return;
  }
  const bookings = loadBookings();
  const booking = bookings.bookings[String(code || "")];
  if (!booking) {
    sendJson(response, 404, { error: "not_found", message: "نوبتی با این کد پیدا نشد." });
    return;
  }
  if (booking.status === "canceled") {
    sendJson(response, 409, { error: "canceled", message: "این نوبت لغو شده است." });
    return;
  }
  if (booking.payment && booking.payment.status === "paid") {
    sendJson(response, 200, { ok: true, already: true });
    return;
  }

  const config = nobatConfig();
  const base = String(config.zibalBase || "https://gateway.zibal.ir").replace(/\/+$/, "");
  let verify;
  try {
    verify = await postJson(base + "/v1/verify", {
      merchant: String(config.zibalMerchant || "zibal"),
      trackId: trackId
    });
  } catch (error) {
    sendJson(response, 502, { error: "gateway_unreachable", message: "تأیید پرداخت در سرور ممکن نشد؛ کمی بعد دوباره تلاش کنید." });
    return;
  }
  const payload = verify && verify.body ? verify.body : null;
  const result = payload ? Number(payload.result) : null;
  if (result !== 100 && result !== 101) {
    sendJson(response, 409, {
      error: "verify_failed",
      message: "پرداخت در سرور تأیید نشد؛ اگر مبلغ کسر شده با دفتر تماس بگیرید.",
    });
    return;
  }

  booking.payment.status = "paid";
  booking.payment.refId = String(payload.refNumber || payload.refnumber || trackId);
  booking.paidAt = new Date().toISOString();
  bookings.bookings[String(code)] = booking;
  saveBookings(bookings);
  adminAudit("nobat.pay", "nobat", String(code), { refId: booking.payment.refId });
  sendJson(response, 200, { ok: true, status: "paid", refId: booking.payment.refId });
}

function nobatMine(response, query) {
  const phone = normalizePhone(query.get("phone"));
  if (!phone) {
    sendJson(response, 400, { error: "invalid_phone", message: "شماره‌ی موبایل معتبر لازم است." });
    return;
  }
  const bookings = loadBookings();
  const rows = [];
  for (const code of Object.keys(bookings.bookings)) {
    const booking = bookings.bookings[code];
    if (booking.phone !== phone) continue;
    rows.push(bookingView(code, booking));
  }
  rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  sendJson(response, 200, { bookings: rows });
}

/* ---------- سرو سایت استاتیک (فهرست مجاز) ---------- */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
};

const PUBLIC_DIRS = ["assets", "ghanoon", "ghavanin", path.join("tools", "daily-posts", "posts")];

/* ---------- فشرده‌سازی و کش دارایی‌های متنی (Core Web Vitals) ---------- */

const COMPRESSIBLE_EXT = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg", ".xml", ".txt"]);
const COMPRESSION_MIN_BYTES = 1024;
const COMPRESSION_MAX_BYTES = 2 * 1024 * 1024;
const COMPRESSION_CACHE_MAX = 120;
const compressionCache = new Map();

function compressedAsset(full, relative, stat, encoding) {
  const key = relative + ":" + stat.mtimeMs + ":" + stat.size + ":" + encoding;
  const cached = compressionCache.get(key);
  if (cached) return cached;
  const raw = fs.readFileSync(full);
  const body =
    encoding === "br"
      ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
      : zlib.gzipSync(raw, { level: 6 });
  if (compressionCache.size >= COMPRESSION_CACHE_MAX) {
    const oldest = compressionCache.keys().next().value;
    if (oldest !== undefined) compressionCache.delete(oldest);
  }
  compressionCache.set(key, body);
  return body;
}

function pickEncoding(request) {
  const header = String(request.headers["accept-encoding"] || "").toLowerCase();
  if (!header) return "";
  if (/(^|[\s,])br($|[\s,;])/.test(header)) return "br";
  if (/(^|[\s,])gzip($|[\s,;])/.test(header)) return "gzip";
  return "";
}

function serveStatic(request, response, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch (error) {
    response.writeHead(400).end();
    return;
  }
  const clean = path.normalize(decoded).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
  if (clean.includes("..")) {
    sendHtml(response, 404, "<!doctype html><meta charset='utf-8'><title>۴۰۴</title><p>صفحه پیدا نشد.</p><p><a href='/'>صفحه‌ی اصلی</a></p>");
    return;
  }

  const full = path.join(ROOT, clean);
  const relative = path.relative(ROOT, full);
  if (relative.startsWith("..")) {
    sendHtml(response, 404, "<!doctype html><meta charset='utf-8'><title>۴۰۴</title><p>صفحه پیدا نشد.</p><p><a href='/'>صفحه‌ی اصلی</a></p>");
    return;
  }

  let stat;
  try {
    stat = fs.statSync(full);
  } catch (error) {
    sendHtml(response, 404, "<!doctype html><meta charset='utf-8'><title>۴۰۴</title><p>صفحه پیدا نشد.</p><p><a href='/'>صفحه‌ی اصلی</a></p>");
    return;
  }
  if (stat.isDirectory()) {
    sendHtml(response, 404, "<!doctype html><meta charset='utf-8'><title>۴۰۴</title><p>صفحه پیدا نشد.</p><p><a href='/'>صفحه‌ی اصلی</a></p>");
    return;
  }

  const first = relative.split(path.sep)[0];
  const ext = path.extname(full).toLowerCase();
  const topPublic = relative.indexOf(path.sep) === -1 && [".html", ".xml", ".txt"].includes(ext);
  const dirPublic = PUBLIC_DIRS.some((dir) => relative.startsWith(dir + path.sep));
  if (!topPublic && !dirPublic) {
    sendHtml(response, 404, "<!doctype html><meta charset='utf-8'><title>۴۰۴</title><p>صفحه پیدا نشد.</p><p><a href='/'>صفحه‌ی اصلی</a></p>");
    return;
  }

  const headers = Object.assign({}, SECURITY_HEADERS, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control":
      ext === ".html" || ext === ".js" || ext === ".css" || ext === ".mjs"
        ? "no-cache"
        : "public, max-age=604800",
  });
  if (ext === ".html") headers["Content-Security-Policy"] = HTML_CSP;
  if (relative === "admin.html" || relative === "account.html" || relative.startsWith("shop")) {
    headers["X-Robots-Tag"] = "noindex, nofollow";
  }
  const compressible =
    COMPRESSIBLE_EXT.has(ext) && stat.size >= COMPRESSION_MIN_BYTES && stat.size <= COMPRESSION_MAX_BYTES;
  if (compressible) {
    headers["Vary"] = "Accept-Encoding";
    const encoding = pickEncoding(request);
    if (encoding) {
      try {
        const body = compressedAsset(full, relative, stat, encoding);
        headers["Content-Encoding"] = encoding;
        headers["Content-Length"] = body.length;
        response.writeHead(200, headers);
        response.end(request.method === "HEAD" ? undefined : body);
        return;
      } catch (error) {
        /* در صورت خطای فشرده‌سازی، فایل خام ارسال می‌شود */
      }
    }
  }
  response.writeHead(200, headers);
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  const stream = fs.createReadStream(full);
  stream.pipe(response);
  stream.on("error", () => response.destroy());
}

/* ---------- حساب کاربری مشتریان سایت ---------- */

function accountOrigin(request) {
  const configured = String(process.env.PUBLIC_ORIGIN || "").trim();
  if (configured) return configured.replace(/\/+$/, "");
  const trust = process.env.TRUST_PROXY === "1";
  const forwardedProto = trust ? String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim() : "";
  const forwardedHost = trust ? String(request.headers["x-forwarded-host"] || "").split(",")[0].trim() : "";
  const proto = forwardedProto || ((request.socket && request.socket.encrypted) ? "https" : "http");
  const host = forwardedHost || String(request.headers.host || "").trim();
  return host ? proto + "://" + host : "";
}

function linkOrdersToAccount(user) {
  const email = accounts.normalizeEmail(user.email);
  if (!email) return 0;
  const orders = loadOrders();
  let changed = 0;
  for (const code of Object.keys(orders.orders)) {
    const order = orders.orders[code];
    if (!order || order.userId || !order.buyer) continue;
    if (accounts.normalizeEmail(order.buyer.email) === email) {
      order.userId = user.id;
      order.updatedAt = new Date().toISOString();
      changed += 1;
    }
  }
  if (changed) saveOrders(orders);
  return changed;
}

function accountOrderView(order) {
  const view = orderView(order);
  const downloads = orderDownloadLinks(order, order.userId || null);
  if (downloads) view.downloads = downloads;
  view.invoiceUrl = "/shop-invoice.html?code=" + encodeURIComponent(order.code);
  return view;
}

function accountOrdersFor(userId) {
  return Object.values(loadOrders().orders)
    .filter((order) => order && order.userId === userId)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .map(accountOrderView);
}

function adminSiteUsers(search) {
  const query = String(search || "").trim().toLowerCase();
  const orders = Object.values(loadOrders().orders);
  let users = accounts.listUsers();
  if (query) {
    users = users.filter((user) => [user.id, user.name, user.email, user.phone].join(" ").toLowerCase().includes(query));
  }
  return users.map((user) => {
    let orderCount = 0;
    let paidCount = 0;
    let totalPaidIRR = 0;
    let lastOrderAt = null;
    for (const order of orders) {
      if (!order || order.userId !== user.id) continue;
      orderCount += 1;
      if (!lastOrderAt || String(order.createdAt || "") > lastOrderAt) lastOrderAt = order.createdAt || null;
      if (order.status === "paid") {
        paidCount += 1;
        totalPaidIRR += Number(order.totalIRR || 0);
      }
    }
    return Object.assign({}, user, { orderCount, paidCount, totalPaidIRR, lastOrderAt });
  });
}

function adminSiteUserDetail(userId) {
  const user = accounts.getUser(userId);
  if (!user) return null;
  const orders = Object.values(loadOrders().orders)
    .filter((order) => order && order.userId === user.id)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .map((order) => ({
      code: order.code,
      status: order.status,
      totalIRR: order.totalIRR,
      createdAt: order.createdAt,
      paidAt: order.paidAt || null,
      refId: order.refId || null,
      buyer: order.buyer || null,
      items: order.items || [],
      invoiceUrl: "/shop-invoice.html?code=" + encodeURIComponent(order.code),
    }));
  return { user, orders };
}

async function accountApi(request, response, pathname) {
  const parts = pathname.split("/").filter(Boolean); // ["api","account",...]
  const action = parts[2] || "";
  const second = parts[3] ? decodeURIComponent(parts[3]) : null;
  const method = request.method;

  if (action === "register" && method === "POST") {
    const body = await adminJsonBody(request, response, 16 * 1024);
    if (!body) return;
    const result = accounts.register({ name: body.name, email: body.email, phone: body.phone, password: body.password });
    if (!result.ok) {
      sendJson(response, result.status || 400, { error: result.error, message: result.message });
      return;
    }
    linkOrdersToAccount(result.user);
    const session = accounts.issueSession(result.user.id);
    if (!session) {
      sendJson(response, 500, { error: "session_failed", message: "ساخت نشست ممکن نشد." });
      return;
    }
    accounts.audit("login_success", result.user.id, { email: result.user.email, via: "register" });
    sendJson(
      response,
      201,
      { ok: true, authenticated: true, user: result.user, csrfToken: session.csrfToken, expiresAt: session.expiresAt },
      { "Set-Cookie": accounts.cookieFor(request, session.token) }
    );
    return;
  }

  if (action === "login" && method === "POST") {
    const body = await adminJsonBody(request, response, 16 * 1024);
    if (!body) return;
    const result = accounts.login({
      email: body.email,
      password: body.password,
      ip: accounts.clientIp(request, process.env),
    });
    if (!result.ok) {
      sendJson(response, result.status || 401, {
        error: result.error || "login_failed",
        message: result.message || "ورود ناموفق بود.",
        retryAfter: result.retryAfter,
      });
      return;
    }
    linkOrdersToAccount(result.user);
    sendJson(
      response,
      200,
      { ok: true, authenticated: true, user: result.user, csrfToken: result.csrfToken, expiresAt: result.expiresAt },
      { "Set-Cookie": accounts.cookieFor(request, result.token) }
    );
    return;
  }

  if (action === "logout" && method === "POST") {
    sendJson(response, 200, { ok: true }, { "Set-Cookie": accounts.clearCookieFor(request) });
    return;
  }

  if (action === "session" && method === "GET") {
    const customer = accounts.authenticate(request);
    if (!customer) {
      sendJson(response, 200, { authenticated: false });
      return;
    }
    sendJson(response, 200, {
      authenticated: true,
      user: customer.user,
      csrfToken: customer.csrfToken,
      expiresAt: customer.expiresAt,
    });
    return;
  }

  if (action === "forgot" && method === "POST") {
    const body = await adminJsonBody(request, response, 8 * 1024);
    if (!body) return;
    const result = accounts.requestReset({ email: body.email, ip: accounts.clientIp(request, process.env) });
    if (!result.ok) {
      sendJson(response, result.status || 400, { error: result.error, message: result.message });
      return;
    }
    if (result.sent) {
      const origin = accountOrigin(request);
      const link = origin + "/account.html?reset=" + encodeURIComponent(result.token);
      const text = [
        "سلام " + result.user.name + "،",
        "",
        "برای بازیابی رمز حساب کاربری در سایت دفتر وکالت خلیلی، روی پیوند زیر بزنید:",
        link,
        "",
        "این پیوند تا " + result.expiresInMinutes + " دقیقه معتبر است و فقط یک بار قابل استفاده است.",
        "اگر این درخواست را شما نداده‌اید، این ایمیل را نادیده بگیرید.",
        "",
        "دفتر وکالت هاله خلیلی — vakilkhalili.ir",
      ].join("\n");
      try {
        await mailer.sendMail({
          to: result.user.email,
          subject: "بازیابی رمز عبور حساب کاربری — دفتر وکالت خلیلی",
          text,
        });
      } catch (error) {
        accounts.audit("password_reset_mail_failed", result.user.id, {
          error: String((error && error.message) || error).slice(0, 160),
        });
      }
    }
    sendJson(response, 200, { ok: true, message: result.message });
    return;
  }

  if (action === "reset" && method === "POST") {
    const body = await adminJsonBody(request, response, 16 * 1024);
    if (!body) return;
    const result = accounts.resetPassword({ token: body.token, password: body.newPassword || body.password });
    if (!result.ok) {
      sendJson(response, result.status || 400, { error: result.error, message: result.message });
      return;
    }
    sendJson(response, 200, { ok: true, message: "رمز عبور با موفقیت تغییر کرد؛ اکنون با رمز تازه وارد شوید." });
    return;
  }

  if (action === "orders" && method === "GET") {
    const customer = accounts.authenticate(request);
    if (!customer) {
      sendJson(response, 401, { error: "unauthorized", message: "برای مشاهده‌ی سفارش‌ها ابتدا وارد شوید." });
      return;
    }
    linkOrdersToAccount(customer.user);
    if (!second) {
      sendJson(response, 200, { orders: accountOrdersFor(customer.userId) });
      return;
    }
    const order = loadOrders().orders[second];
    if (!order || order.userId !== customer.userId) {
      sendJson(response, 404, { error: "not_found", message: "سفارشی با این کد در حساب شما پیدا نشد." });
      return;
    }
    sendJson(response, 200, { order: accountOrderView(order) });
    return;
  }

  sendJson(response, 404, { error: "not_found", message: "مسیر درخواستی پیدا نشد." });
}

/* ---------- مسیریابی ---------- */

const aiApi = createAiApi({ sendJson, readBody });

const contractsApi = createContractsApi({
  dataDir: path.join(STORE_ROOT, "contracts"),
  securityHeaders: SECURITY_HEADERS,
  sendJson,
  sendHtml,
  readBody,
  postJson,
  gatewayKey,
  originOf,
  zarinpal: { request: ZARINPAL_REQUEST, verify: ZARINPAL_VERIFY, start: ZARINPAL_START },
  jsonBody: adminJsonBody,
  adminCan,
  adminAudit,
});

const server = http.createServer(async (request, response) => {
  let url;
  try {
    url = new URL(request.url, "http://internal");
  } catch (error) {
    response.writeHead(400).end();
    return;
  }
  const pathname = url.pathname;
  const startedAtMs = Date.now();
  response.on("finish", () => {
    monitor.recordRequest({
      method: request.method,
      path: pathname,
      status: response.statusCode,
      durationMs: Date.now() - startedAtMs,
    });
  });

  try {
    if (pathname === "/api/health" && (request.method === "GET" || request.method === "HEAD")) {
      const healthStatus = monitor.status();
      sendJson(response, healthStatus === "ok" ? 200 : 503, {
        ok: healthStatus === "ok",
        status: healthStatus,
        version: APP_VERSION,
        uptimeSeconds: monitor.snapshot().uptimeSeconds,
        time: new Date().toISOString(),
      });
      return;
    }
    if (pathname.startsWith("/api/ai/")) {
      await aiApi(request, response, pathname);
      return;
    }
    if (pathname === "/api/nobat/days" && request.method === "GET") {
      nobatDays(response);
      return;
    }
    if (pathname === "/api/nobat/slots" && request.method === "GET") {
      nobatSlots(response, url.searchParams);
      return;
    }
    if (pathname === "/api/nobat/book" && request.method === "POST") {
      await nobatBook(request, response);
      return;
    }
    if (pathname.startsWith("/api/nobat/pay/") && request.method === "POST") {
      await nobatPay(request, response, decodeURIComponent(pathname.slice("/api/nobat/pay/".length)));
      return;
    }
    if (pathname === "/api/nobat/my" && request.method === "GET") {
      nobatMine(response, url.searchParams);
      return;
    }
    if (pathname.startsWith("/api/nobat/")) {
      sendJson(response, 404, { error: "not_found" });
      return;
    }
    if (pathname === "/api/contracts" || pathname.startsWith("/api/contracts/")) {
      await contractsApi.handle(request, response, pathname, url);
      return;
    }
    if (pathname.startsWith("/api/services/")) {
      await serviceOrders.handlePublic(request, response, pathname, url);
      return;
    }
    if (pathname === "/api/site-settings" && request.method === "GET") {
      sendJson(response, 200, mediaSettings.publicPayload());
      return;
    }
    if (pathname.startsWith("/media/")) {
      mediaSettings.serveMedia(request, response, pathname);
      return;
    }
    if (pathname.startsWith("/api/account/")) {
      await accountApi(request, response, pathname);
      return;
    }
    if (pathname.startsWith("/api/admin/")) {
      await adminApi(request, response, pathname, url);
      return;
    }
    if (pathname === "/api/shop/products" && request.method === "GET") {
      apiProducts(response);
      return;
    }
    if (pathname.startsWith("/api/shop/product/") && request.method === "GET") {
      apiProduct(response, pathname.slice("/api/shop/product/".length));
      return;
    }
    if (pathname.startsWith("/api/shop/preview/") && request.method === "GET") {
      apiPreview(response, pathname.slice("/api/shop/preview/".length));
      return;
    }
    if (pathname === "/api/shop/checkout" && request.method === "POST") {
      await apiCheckout(request, response);
      return;
    }
    if (pathname === "/api/shop/payment/callback" && request.method === "GET") {
      await apiPaymentCallback(request, response, url.searchParams);
      return;
    }
    if (pathname.startsWith("/api/shop/order/") && request.method === "GET") {
      apiOrder(request, response, pathname.slice("/api/shop/order/".length));
      return;
    }
    if (pathname === "/api/shop/history" && request.method === "POST") {
      await apiHistory(request, response);
      return;
    }
    if (pathname === "/api/shop/download" && request.method === "GET") {
      apiDownload(request, response, url.searchParams);
      return;
    }
    if (pathname.startsWith("/api/")) {
      sendJson(response, 404, { error: "not_found" });
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405).end();
      return;
    }
    if (pathname === "/admin" || pathname === "/admin/") {
      response.writeHead(302, Object.assign({}, SECURITY_HEADERS, { Location: "/admin.html" }));
      response.end();
      return;
    }
    if (pathname === "/account" || pathname === "/account/") {
      response.writeHead(302, Object.assign({}, SECURITY_HEADERS, { Location: "/account.html" }));
      response.end();
      return;
    }
    const jump = redirects.resolve(pathname, url.search);
    if (jump) {
      response.writeHead(
        jump.status,
        Object.assign({}, SECURITY_HEADERS, {
          Location: jump.location,
          "Cache-Control": "public, max-age=86400",
        })
      );
      response.end();
      return;
    }
    const page = pathname === "/" ? "/index.html" : pathname;
    serveStatic(request, response, page);
  } catch (error) {
    monitor.recordException(error, { method: request.method, path: pathname });
    try {
      sendJson(response, 500, { error: "server_error", message: "خطای غیرمنتظره؛ دوباره تلاش کنید." });
    } catch (ignored) {
      /* پاسخ از قبل بسته شده */
    }
  }
});

server.listen(PORT, HOST, () => {
  /* کلید امضا و حساب مدیر اول (در صورت تنظیم متغیر محیطی) آماده می‌شوند */
  secretKey();
  const boot = adminAuth.bootstrap();
  const data = shopData();
  process.stdout.write(
    "vakil server on " + HOST + ":" + PORT +
    " — verified catalog items: " + data.verified.length +
    " — published products: " + data.published.length +
    " — admin configured: " + (boot.configured ? "yes" : "no") + "\n"
  );
});
