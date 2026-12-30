"use strict";
/**
 * سفارش خدمات حقوقی — ثبت سفارش، برآورد قیمت، مدارک خصوصی، پیام‌ها،
 * گردش وضعیت، ارجاع به کارشناس و تحویل نتیجه (بدون وابستگی بیرونی).
 *
 * - سفارش‌ها در DATA_DIR/services/orders.json و مدارک در DATA_DIR/services/files/<code>/
 *   نگه داشته می‌شوند؛ بیرون از فهرست سرو عمومی سایت و هرگز مستقیم سرو نمی‌شوند.
 * - دسترسی مشتری به سفارش با کد سفارش + شماره‌ی تماس تأیید و توکن امضاشده‌ی
 *   زمان‌دار (۲۴ ساعته) صادر می‌شود؛ دانلود مدارک و نتیجه فقط با لینک امضاشده‌ی
 *   زمان‌دار (۱۵ دقیقه‌ای) ممکن است.
 * - قیمتی از پیش ساخته نمی‌شود: برآورد هر خدمت فقط از فایل تنظیمات دفتر
 *   (DATA_DIR/services/pricing.json) خوانده می‌شود و در غیر آن با «برآورد دفتر»
 *   اعلام می‌شود.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ACCESS_TTL = 24 * 60 * 60; /* ثانیه — اعتبار توکن دسترسی مشتری */
const FILE_LINK_TTL = 15 * 60; /* ثانیه — اعتبار لینک دانلود امضاشده */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENTS = 20;
const MAX_MESSAGES = 200;
const UPLOAD_BODY_LIMIT = 16 * 1024 * 1024;

const STATUS_LABELS = {
  new: "ثبت‌شده — در انتظار بررسی دفتر",
  quoted: "برآورد قیمت اعلام‌شده",
  in_progress: "در حال انجام",
  awaiting_documents: "در انتظار مدارک تکمیلی",
  delivered: "نتیجه تحویل شد",
  completed: "تکمیل‌شده",
  cancelled: "لغوشده",
};

const ACTIVE_STATUSES = ["new", "quoted", "in_progress", "awaiting_documents"];
const UPLOAD_STATUSES = ["new", "quoted", "in_progress", "awaiting_documents"];
const RESULT_UPLOAD_STATUSES = ["new", "quoted", "in_progress", "awaiting_documents", "delivered"];

const CATEGORY_LABELS = {
  "review-services": "خدمات بررسی اسناد",
  "drafting-services": "خدمات تنظیم اسناد",
};

const EXT_TYPES = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".txt": "text/plain",
};

const ACTION_LABELS = {
  create: "ثبت سفارش",
  quote: "اعلام برآورد قیمت",
  accept_quote: "تأیید برآورد قیمت",
  assign: "ارجاع به کارشناس",
  start: "شروع انجام",
  request_documents: "درخواست مدارک تکمیلی",
  document: "بارگذاری مدرک",
  result: "بارگذاری نتیجه",
  message: "پیام",
  deliver: "تحویل نتیجه",
  confirm_delivery: "تأیید تحویل",
  cancel: "لغو سفارش",
};

function createServiceOrders(options) {
  const sendJson = options.sendJson;
  const readBody = options.readBody;
  const normalizePhone = typeof options.normalizePhone === "function" ? options.normalizePhone : (value) => String(value || "");
  const hmac = options.hmac;
  const audit = typeof options.audit === "function" ? options.audit : function () {};
  const loadCatalog = typeof options.loadCatalog === "function" ? options.loadCatalog : () => [];
  const verifiedStatuses = options.verifiedStatuses instanceof Set ? options.verifiedStatuses : new Set();
  const readJson =
    typeof options.readJson === "function"
      ? options.readJson
      : function (file, fallback) {
          try {
            return JSON.parse(fs.readFileSync(file, "utf8"));
          } catch (error) {
            return fallback;
          }
        };

  const dataDir = options.dataDir;
  const servicesDir = path.join(dataDir, "services");
  const ordersFile = path.join(servicesDir, "orders.json");
  const pricingFile = path.join(servicesDir, "pricing.json");
  const filesDir = path.join(servicesDir, "files");

  /* ---------- ابزارهای کوچک ---------- */

  function fail(response, status, error, message) {
    sendJson(response, status, { error: error, message: message });
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function nowSec() {
    return Math.floor(Date.now() / 1000);
  }

  function safeEqual(a, b) {
    const left = Buffer.from(String(a));
    const right = Buffer.from(String(b));
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
  }

  function maskPhone(phone) {
    return String(phone || "").replace(/^(\d{4})(\d{3})(\d{4})$/, "$1•••$3");
  }

  function randomAlphabet(length) {
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let out = "";
    const bytes = crypto.randomBytes(length);
    for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
    return out;
  }

  function ensureDir(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  /* ---------- ذخیره‌سازی خصوصی ---------- */

  function loadOrders() {
    const data = readJson(ordersFile, { orders: {} });
    if (!data || typeof data !== "object" || !data.orders || typeof data.orders !== "object" || Array.isArray(data.orders)) {
      return { orders: {} };
    }
    return data;
  }

  function saveOrders(data) {
    ensureDir(servicesDir);
    const tmp = ordersFile + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, ordersFile);
  }

  function loadPricing() {
    const data = readJson(pricingFile, { items: {} });
    if (!data || typeof data !== "object" || !data.items || typeof data.items !== "object" || Array.isArray(data.items)) {
      return { items: {} };
    }
    return data;
  }

  function pricingFor(serviceId) {
    const items = loadPricing().items;
    const row = items && Object.prototype.hasOwnProperty.call(items, serviceId) ? items[serviceId] : null;
    if (!row || typeof row !== "object") return null;
    const amount = Number(row.amount);
    if (!Number.isInteger(amount) || amount <= 0) return null;
    return {
      amount: amount,
      currency: row.currency === "IRR" ? "IRR" : "IRT",
      note: String(row.note || "").slice(0, 300),
    };
  }

  /* ---------- کاتالوگ خدمات ---------- */

  function verifiedServices() {
    const all = loadCatalog();
    return (Array.isArray(all) ? all : []).filter(
      (item) => item && item.productType === "service" && verifiedStatuses.has(item.status)
    );
  }

  function findService(serviceId) {
    const id = String(serviceId || "");
    if (!id) return null;
    return verifiedServices().find((item) => item.id === id) || null;
  }

  function publicService(item) {
    const price = pricingFor(item.id);
    return {
      id: item.id,
      title: item.title,
      description: item.description || "",
      category: item.category,
      categoryLabel: CATEGORY_LABELS[item.category] || item.category,
      legalField: item.legalField || "",
      audience: item.audience || [],
      keywords: item.keywords || [],
      limitations: item.limitations || "",
      source: item.source || null,
      lastReviewedAt: item.lastReviewedAt || null,
      estimate: price ? { amount: price.amount, currency: price.currency, note: price.note || "" } : null,
      pricingMode: price ? "fixed" : "quote",
    };
  }

  /* ---------- توکن امضاشده ---------- */

  function issueToken(payload, ttl) {
    const body = Object.assign({}, payload, { e: nowSec() + ttl });
    const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
    return encoded + "." + hmac(encoded);
  }

  function verifyToken(token, type) {
    const parts = String(token || "").split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    if (!safeEqual(parts[1], hmac(parts[0]))) return null;
    let data;
    try {
      data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    } catch (error) {
      return null;
    }
    if (!data || typeof data !== "object") return null;
    if (data.typ !== type) return null;
    if (typeof data.e !== "number" || data.e < nowSec()) return null;
    if (typeof data.o !== "string" || !data.o) return null;
    return data;
  }

  function accessTokenFor(code) {
    return issueToken({ typ: "svc-access", o: code }, ACCESS_TTL);
  }

  function fileLink(code, docId, via) {
    const token = issueToken({ typ: "svc-file", o: code, d: docId, w: via }, FILE_LINK_TTL);
    return "/api/services/download?token=" + encodeURIComponent(token);
  }

  /* ---------- رکورد سفارش ---------- */

  function findOrder(orders, code) {
    const key = String(code || "");
    if (!key || !Object.prototype.hasOwnProperty.call(orders.orders, key)) return null;
    const order = orders.orders[key];
    return order && typeof order === "object" ? order : null;
  }

  function touch(order) {
    order.updatedAt = nowIso();
  }

  function addEvent(order, by, action, fromStatus, toStatus, note, actor, visible) {
    order.history = Array.isArray(order.history) ? order.history : [];
    order.history.push({
      at: nowIso(),
      by: by,
      actor: actor || null,
      action: action,
      from: fromStatus || null,
      to: toStatus || null,
      note: note ? String(note).slice(0, 1000) : null,
      visible: visible !== false,
    });
    if (order.history.length > 200) order.history = order.history.slice(-200);
  }

  function addMessage(order, author, name, text, actor) {
    order.messages = Array.isArray(order.messages) ? order.messages : [];
    if (order.messages.length >= MAX_MESSAGES) return null;
    const message = {
      id: crypto.randomBytes(6).toString("hex"),
      at: nowIso(),
      author: author,
      name: name || null,
      text: String(text).slice(0, 2000),
      actor: actor || null,
    };
    order.messages.push(message);
    return message;
  }

  function documentLimitReached(order, kind) {
    const docs = Array.isArray(order.documents) ? order.documents : [];
    return docs.filter((doc) => doc && doc.kind === kind).length >= MAX_DOCUMENTS;
  }

  function safeDownloadName(doc) {
    let name = String(doc.name || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim();
    if (!name) name = "document" + doc.ext;
    if (!/\.[a-z0-9]{1,5}$/i.test(name)) name += doc.ext;
    return name.slice(0, 120);
  }

  function documentPath(orderCode, doc) {
    if (!/^SV-[A-Z0-9]{6}$/.test(String(orderCode || ""))) return null;
    if (!doc || !/^[a-f0-9]{16}$/.test(String(doc.id || ""))) return null;
    if (!Object.prototype.hasOwnProperty.call(EXT_TYPES, doc.ext)) return null;
    const full = path.join(filesDir, orderCode, doc.id + doc.ext);
    if (!full.startsWith(filesDir + path.sep)) return null;
    return full;
  }

  /* ---------- بارگذاری فایل ---------- */

  function startsWithBytes(buffer, bytes) {
    if (!buffer || buffer.length < bytes.length) return false;
    for (let i = 0; i < bytes.length; i += 1) {
      if (buffer[i] !== bytes[i]) return false;
    }
    return true;
  }

  function magicMatches(ext, buffer) {
    if (ext === ".pdf") return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
    if (ext === ".jpg" || ext === ".jpeg") return startsWithBytes(buffer, [0xff, 0xd8, 0xff]);
    if (ext === ".png") return startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (ext === ".webp") {
      return buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
        buffer.subarray(8, 12).toString("latin1") === "WEBP";
    }
    if (ext === ".heic") return buffer.length >= 12 && buffer.subarray(4, 8).toString("latin1") === "ftyp";
    if (ext === ".doc" || ext === ".xls") return startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    if (ext === ".docx" || ext === ".xlsx") return startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04]);
    if (ext === ".txt") return !buffer.includes(0);
    return false;
  }

  function decodeUpload(body) {
    const name = String((body && body.name) || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 160);
    if (!name) return { error: "نام فایل لازم است." };
    const ext = path.extname(name).toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(EXT_TYPES, ext)) {
      return { error: "فرمت فایل مجاز نیست؛ فقط PDF، تصویر، Word، Excel یا متن." };
    }
    let raw = String((body && body.dataBase64) || "");
    const comma = raw.indexOf(",");
    if (/^data:[^,]*;base64,/i.test(raw) && comma !== -1) raw = raw.slice(comma + 1);
    raw = raw.replace(/\s+/g, "");
    if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
      return { error: "داده‌ی فایل نامعتبر است." };
    }
    let buffer;
    try {
      buffer = Buffer.from(raw, "base64");
    } catch (error) {
      return { error: "داده‌ی فایل نامعتبر است." };
    }
    if (!buffer || !buffer.length) return { error: "فایل خالی است." };
    if (buffer.length > MAX_FILE_BYTES) return { error: "حجم هر فایل حداکثر ۱۰ مگابایت است." };
    if (!magicMatches(ext, buffer)) return { error: "محتوای فایل با پسوند آن نمی‌خواند." };
    return {
      buffer: buffer,
      name: name,
      ext: ext,
      size: buffer.length,
      contentType: EXT_TYPES[ext],
    };
  }

  function saveDocument(order, upload, kind, by, actor) {
    const dir = path.join(filesDir, order.code);
    ensureDir(dir);
    const id = crypto.randomBytes(8).toString("hex");
    const file = path.join(dir, id + upload.ext);
    fs.writeFileSync(file, upload.buffer, { mode: 0o600 });
    const doc = {
      id: id,
      kind: kind,
      name: upload.name,
      ext: upload.ext,
      size: upload.size,
      contentType: upload.contentType,
      uploadedAt: nowIso(),
      uploadedBy: by,
      actor: actor || null,
    };
    order.documents = Array.isArray(order.documents) ? order.documents : [];
    order.documents.push(doc);
    return doc;
  }

  /* ---------- نمایش سفارش ---------- */

  function documentView(order, doc, via) {
    return {
      id: doc.id,
      kind: doc.kind,
      kindLabel: doc.kind === "result" ? "نتیجه‌ی کار" : "مدرک مشتری",
      name: doc.name,
      ext: doc.ext,
      size: doc.size,
      uploadedAt: doc.uploadedAt,
      downloadUrl: fileLink(order.code, doc.id, via),
      expiresInMinutes: FILE_LINK_TTL / 60,
    };
  }

  function visibleHistory(order, forAdmin) {
    const history = Array.isArray(order.history) ? order.history : [];
    return history
      .filter((entry) => entry && (forAdmin || entry.visible !== false))
      .map((entry) => ({
        at: entry.at,
        by: entry.by,
        actor: forAdmin ? entry.actor || null : undefined,
        action: entry.action,
        actionLabel: ACTION_LABELS[entry.action] || entry.action,
        fromLabel: entry.from ? STATUS_LABELS[entry.from] || entry.from : null,
        toLabel: entry.to ? STATUS_LABELS[entry.to] || entry.to : null,
        note: entry.note || null,
      }));
  }

  function estimateView(order) {
    if (!order.estimate) return null;
    return {
      amount: order.estimate.amount,
      currency: order.estimate.currency,
      note: order.estimate.note || "",
      source: order.estimate.source || "quote",
      setAt: order.estimate.setAt || null,
    };
  }

  function expertView(order) {
    if (!order.expert) return null;
    return {
      name: order.expert.name,
      contact: order.expert.contact || null,
      note: order.expert.note || null,
    };
  }

  function customerView(order) {
    const status = order.status;
    const docs = Array.isArray(order.documents) ? order.documents : [];
    const messages = Array.isArray(order.messages) ? order.messages : [];
    return {
      code: order.code,
      status: status,
      statusLabel: STATUS_LABELS[status] || status,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt || order.createdAt,
      deliveredAt: order.deliveredAt || null,
      completedAt: order.completedAt || null,
      cancelledAt: order.cancelledAt || null,
      service: {
        id: order.service && order.service.id,
        title: order.service && order.service.title,
        category: order.service && order.service.category,
        categoryLabel: order.service ? CATEGORY_LABELS[order.service.category] || order.service.category : null,
      },
      buyer: { name: order.buyer && order.buyer.name, phone: maskPhone(order.buyer && order.buyer.phone) },
      subject: order.subject,
      description: order.description,
      estimate: estimateView(order),
      expert: expertView(order),
      documents: docs.map((doc) => documentView(order, doc, "customer")),
      messages: messages.map((message) => ({
        id: message.id,
        at: message.at,
        author: message.author,
        authorLabel: message.author === "office" ? "دفتر" : "شما",
        text: message.text,
      })),
      history: visibleHistory(order, false),
      availableActions: {
        acceptQuote: status === "quoted",
        confirmDelivery: status === "delivered",
        cancel: status === "new" || status === "quoted",
        uploadDocument: UPLOAD_STATUSES.indexOf(status) !== -1,
        message: status !== "cancelled",
      },
      accessExpiresInMinutes: ACCESS_TTL / 60,
    };
  }

  function adminOrderView(order) {
    const status = order.status;
    const docs = Array.isArray(order.documents) ? order.documents : [];
    const messages = Array.isArray(order.messages) ? order.messages : [];
    const hasResult = docs.some((doc) => doc && doc.kind === "result");
    return {
      code: order.code,
      status: status,
      statusLabel: STATUS_LABELS[status] || status,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt || order.createdAt,
      deliveredAt: order.deliveredAt || null,
      completedAt: order.completedAt || null,
      cancelledAt: order.cancelledAt || null,
      service: order.service || null,
      buyer: {
        name: order.buyer && order.buyer.name,
        phone: order.buyer && order.buyer.phone,
        email: order.buyer && order.buyer.email ? order.buyer.email : null,
      },
      subject: order.subject,
      description: order.description,
      estimate: order.estimate
        ? Object.assign({}, estimateView(order), { setBy: order.estimate.setBy || null })
        : null,
      expert: order.expert
        ? Object.assign({}, expertView(order), {
            assignedAt: order.expert.assignedAt || null,
            assignedBy: order.expert.assignedBy || null,
          })
        : null,
      documents: docs.map((doc) =>
        Object.assign({}, documentView(order, doc, "office"), {
          uploadedBy: doc.uploadedBy || "customer",
          uploadedByLabel: doc.uploadedBy === "office" ? "دفتر" : "مشتری",
          actor: doc.actor || null,
        })
      ),
      messages: messages.map((message) => ({
        id: message.id,
        at: message.at,
        author: message.author,
        authorLabel: message.author === "office" ? "دفتر" : "مشتری",
        name: message.name || null,
        actor: message.actor || null,
        text: message.text,
      })),
      history: visibleHistory(order, true),
      availableActions: {
        quote: ["new", "quoted", "awaiting_documents"].indexOf(status) !== -1,
        assign: ACTIVE_STATUSES.indexOf(status) !== -1,
        start: ["new", "quoted", "awaiting_documents"].indexOf(status) !== -1,
        requestDocuments: ACTIVE_STATUSES.indexOf(status) !== -1,
        deliver: (status === "in_progress" || status === "awaiting_documents") && hasResult,
        complete: status === "delivered",
        cancel: ACTIVE_STATUSES.indexOf(status) !== -1,
        uploadResult: RESULT_UPLOAD_STATUSES.indexOf(status) !== -1,
        message: status !== "cancelled",
      },
      hasResultDocument: hasResult,
    };
  }

  function adminRowView(order) {
    const docs = Array.isArray(order.documents) ? order.documents : [];
    return {
      code: order.code,
      status: order.status,
      statusLabel: STATUS_LABELS[order.status] || order.status,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt || order.createdAt,
      serviceId: order.service ? order.service.id : null,
      serviceTitle: order.service ? order.service.title : null,
      buyerName: order.buyer && order.buyer.name,
      buyerPhone: order.buyer && order.buyer.phone,
      subject: order.subject,
      estimate: order.estimate ? { amount: order.estimate.amount, currency: order.estimate.currency } : null,
      expertName: order.expert && order.expert.name ? order.expert.name : null,
      documentsCount: docs.length,
      resultCount: docs.filter((doc) => doc && doc.kind === "result").length,
      messagesCount: Array.isArray(order.messages) ? order.messages.length : 0,
    };
  }

  /* ---------- خواندن بدنه ---------- */

  async function jsonBody(request, response, limit) {
    let raw;
    try {
      raw = await readBody(request, limit || 64 * 1024);
    } catch (error) {
      fail(response, 413, "payload_too_large", "حجم داده‌ی ارسالی بیش از حد مجاز است.");
      return null;
    }
    try {
      const parsed = JSON.parse(raw || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("shape");
      return parsed;
    } catch (error) {
      fail(response, 400, "bad_request", "داده‌ی ارسالی نامعتبر است.");
      return null;
    }
  }

  function requireOrder(orders, code, response) {
    const order = findOrder(orders, code);
    if (!order) {
      fail(response, 404, "not_found", "سفارشی با این کد پیدا نشد.");
      return null;
    }
    return order;
  }

  function requireOwnerToken(order, token, response) {
    const data = verifyToken(token, "svc-access");
    if (!data) {
      fail(response, 401, "invalid_token", "نشانی دسترسی نامعتبر یا منقضی شده است؛ دوباره با کد سفارش و شماره‌ی تماس وارد شوید.");
      return false;
    }
    if (data.o !== order.code) {
      fail(response, 403, "forbidden", "دسترسی به این سفارش مجاز نیست.");
      return false;
    }
    return true;
  }

  /* ---------- API عمومی خدمات ---------- */

  function sendCatalog(response) {
    const services = verifiedServices().map(publicService);
    sendJson(response, 200, {
      services: services,
      pricingNote:
        "برآورد هر خدمت یا از تنظیمات قیمت دفتر خوانده می‌شود یا پس از بررسی درخواست توسط دفتر اعلام می‌شود؛ هیچ قیمتی به‌صورت خودکار ساخته نمی‌شود.",
      fileNote: "حجم هر فایل حداکثر ۱۰ مگابایت؛ فرمت‌های مجاز: PDF، تصویر، Word، Excel و متن.",
    });
  }

  async function createOrder(request, response) {
    const body = await jsonBody(request, response, 64 * 1024);
    if (!body) return;
    const service = findService(body.serviceId);
    if (!service) {
      fail(response, 400, "invalid_service", "خدمت انتخاب‌شده در فهرست خدمات تأییدشده نیست.");
      return;
    }
    const name = String(body.name || "").trim().slice(0, 120);
    const phone = normalizePhone(body.phone);
    const email = String(body.email || "").trim().toLowerCase().slice(0, 160);
    const subject = String(body.subject || "").trim().slice(0, 200);
    const description = String(body.description || "").trim().slice(0, 4000);
    if (name.length < 2) {
      fail(response, 400, "invalid_name", "نام و نام خانوادگی را کامل بنویسید.");
      return;
    }
    if (!phone) {
      fail(response, 400, "invalid_phone", "شماره‌ی موبایل معتبر لازم است.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fail(response, 400, "invalid_email", "رایانامه‌ی واردشده معتبر نیست.");
      return;
    }
    if (subject.length < 3) {
      fail(response, 400, "invalid_subject", "موضوع درخواست را بنویسید.");
      return;
    }
    if (description.length < 10) {
      fail(response, 400, "invalid_description", "شرح درخواست را کامل‌تر بنویسید (دست‌کم ۱۰ نویسه).");
      return;
    }

    const orders = loadOrders();
    let code = "";
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = "SV-" + randomAlphabet(6);
      if (!orders.orders[candidate]) {
        code = candidate;
        break;
      }
    }
    if (!code) code = "SV-" + randomAlphabet(6);
    if (orders.orders[code]) {
      fail(response, 503, "code_unavailable", "ثبت سفارش ممکن نشد؛ کمی بعد دوباره تلاش کنید.");
      return;
    }

    const price = pricingFor(service.id);
    const now = nowIso();
    const order = {
      code: code,
      createdAt: now,
      updatedAt: now,
      status: price ? "quoted" : "new",
      service: {
        id: service.id,
        title: service.title,
        category: service.category,
        legalField: service.legalField || "",
      },
      buyer: { name: name, phone: phone, email: email || null },
      subject: subject,
      description: description,
      estimate: price
        ? {
            amount: price.amount,
            currency: price.currency,
            note: price.note || "",
            source: "service_price",
            setAt: now,
            setBy: "service_price",
          }
        : null,
      expert: null,
      documents: [],
      messages: [],
      history: [],
      deliveredAt: null,
      completedAt: null,
      cancelledAt: null,
    };
    addEvent(order, "system", "create", null, order.status, null, null, true);
    orders.orders[code] = order;
    try {
      saveOrders(orders);
    } catch (error) {
      fail(response, 500, "storage_failed", "ثبت سفارش ممکن نشد؛ دوباره تلاش کنید.");
      return;
    }
    audit("service.order.create", "service-orders", code, { serviceId: service.id, status: order.status });
    sendJson(response, 200, {
      ok: true,
      code: code,
      accessToken: accessTokenFor(code),
      expiresInMinutes: ACCESS_TTL / 60,
      order: customerView(order),
    });
  }

  async function accessOrder(request, response, code) {
    const body = await jsonBody(request, response, 8 * 1024);
    if (!body) return;
    const phone = normalizePhone(body.phone);
    if (!phone) {
      fail(response, 400, "invalid_phone", "شماره‌ی موبایل معتبر لازم است.");
      return;
    }
    const orders = loadOrders();
    const order = findOrder(orders, code);
    if (!order || !order.buyer || order.buyer.phone !== phone) {
      fail(response, 404, "not_found", "سفارشی با این کد و شماره‌ی تماس پیدا نشد.");
      return;
    }
    sendJson(response, 200, {
      ok: true,
      code: order.code,
      accessToken: accessTokenFor(order.code),
      expiresInMinutes: ACCESS_TTL / 60,
      order: customerView(order),
    });
  }

  function getOrder(response, code, query) {
    const orders = loadOrders();
    const order = requireOrder(orders, code, response);
    if (!order) return;
    if (!requireOwnerToken(order, query.get("token"), response)) return;
    sendJson(response, 200, { order: customerView(order) });
  }

  async function customerAction(request, response, code) {
    const body = await jsonBody(request, response, 16 * 1024);
    if (!body) return;
    const orders = loadOrders();
    const order = requireOrder(orders, code, response);
    if (!order) return;
    if (!requireOwnerToken(order, body.token, response)) return;
    const action = String(body.action || "");
    const note = body.note != null ? String(body.note).trim().slice(0, 500) : "";
    const from = order.status;
    if (action === "accept_quote") {
      if (from !== "quoted") {
        fail(response, 409, "bad_state", "در این وضعیت برآوردی برای تأیید وجود ندارد.");
        return;
      }
      order.status = "in_progress";
      addEvent(order, "customer", "accept_quote", from, order.status, null, order.buyer.name, true);
    } else if (action === "confirm_delivery") {
      if (from !== "delivered") {
        fail(response, 409, "bad_state", "فقط سفارش تحویل‌شده قابل تأیید دریافت است.");
        return;
      }
      order.status = "completed";
      order.completedAt = nowIso();
      addEvent(order, "customer", "confirm_delivery", from, order.status, null, order.buyer.name, true);
    } else if (action === "cancel") {
      if (from !== "new" && from !== "quoted") {
        fail(response, 409, "bad_state", "لغو مشتری فقط پیش از شروع انجام ممکن است؛ با دفتر تماس بگیرید.");
        return;
      }
      order.status = "cancelled";
      order.cancelledAt = nowIso();
      addEvent(order, "customer", "cancel", from, order.status, note || null, order.buyer.name, true);
    } else {
      fail(response, 400, "bad_action", "عملیات نامعتبر است.");
      return;
    }
    touch(order);
    orders.orders[order.code] = order;
    try {
      saveOrders(orders);
    } catch (error) {
      fail(response, 500, "storage_failed", "ذخیره‌سازی انجام نشد؛ دوباره تلاش کنید.");
      return;
    }
    audit("service.order." + action, "service-orders", order.code, { status: order.status });
    sendJson(response, 200, { ok: true, order: customerView(order) });
  }

  async function addCustomerMessage(request, response, code) {
    const body = await jsonBody(request, response, 16 * 1024);
    if (!body) return;
    const orders = loadOrders();
    const order = requireOrder(orders, code, response);
    if (!order) return;
    if (!requireOwnerToken(order, body.token, response)) return;
    if (order.status === "cancelled") {
      fail(response, 409, "bad_state", "سفارش لغو شده است و پیام تازه نمی‌پذیرد.");
      return;
    }
    const text = String(body.text || "").trim().slice(0, 2000);
    if (!text) {
      fail(response, 400, "invalid_message", "متن پیام را بنویسید.");
      return;
    }
    const message = addMessage(order, "customer", order.buyer.name, text);
    if (!message) {
      fail(response, 409, "message_limit", "تعداد پیام‌های این سفارش به سقف رسیده است.");
      return;
    }
    touch(order);
    orders.orders[order.code] = order;
    saveOrders(orders);
    sendJson(response, 200, { ok: true, order: customerView(order) });
  }

  async function uploadCustomerDocument(request, response, code) {
    const body = await jsonBody(request, response, UPLOAD_BODY_LIMIT);
    if (!body) return;
    const orders = loadOrders();
    const order = requireOrder(orders, code, response);
    if (!order) return;
    if (!requireOwnerToken(order, body.token, response)) return;
    if (UPLOAD_STATUSES.indexOf(order.status) === -1) {
      fail(response, 409, "bad_state", "در این وضعیت امکان بارگذاری مدرک نیست.");
      return;
    }
    if (documentLimitReached(order, "customer")) {
      fail(response, 409, "document_limit", "تعداد مدارک بارگذاری‌شده به سقف رسیده است.");
      return;
    }
    const upload = decodeUpload(body);
    if (upload.error) {
      fail(response, 400, "invalid_file", upload.error);
      return;
    }
    const doc = saveDocument(order, upload, "customer", "customer", null);
    addEvent(order, "customer", "document", order.status, order.status, doc.name, order.buyer.name, true);
    touch(order);
    orders.orders[order.code] = order;
    saveOrders(orders);
    sendJson(response, 200, {
      ok: true,
      document: documentView(order, doc, "customer"),
      order: customerView(order),
    });
  }

  async function myOrders(request, response) {
    const body = await jsonBody(request, response, 16 * 1024);
    if (!body) return;
    const phone = normalizePhone(body.phone);
    if (!phone) {
      fail(response, 400, "invalid_phone", "شماره‌ی موبایل معتبر لازم است.");
      return;
    }
    const orders = loadOrders();
    const rows = [];
    for (const code of Object.keys(orders.orders)) {
      const order = orders.orders[code];
      if (!order || !order.buyer || order.buyer.phone !== phone) continue;
      rows.push({
        code: order.code,
        status: order.status,
        statusLabel: STATUS_LABELS[order.status] || order.status,
        serviceTitle: order.service && order.service.title,
        subject: order.subject,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt || order.createdAt,
        estimate: order.estimate ? { amount: order.estimate.amount, currency: order.estimate.currency } : null,
        hasResult: Array.isArray(order.documents) && order.documents.some((doc) => doc && doc.kind === "result"),
      });
    }
    rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    sendJson(response, 200, { orders: rows });
  }

  function download(response, query) {
    const data = verifyToken(query.get("token"), "svc-file");
    if (!data || !data.d) {
      fail(response, 403, "invalid_token", "لینک دانلود نامعتبر یا منقضی شده است؛ از صفحه‌ی سفارش لینک تازه بگیرید.");
      return;
    }
    const orders = loadOrders();
    const order = findOrder(orders, data.o);
    if (!order) {
      fail(response, 404, "not_found", "سفارش پیدا نشد.");
      return;
    }
    const docs = Array.isArray(order.documents) ? order.documents : [];
    const doc = docs.find((item) => item && item.id === data.d);
    if (!doc) {
      fail(response, 404, "not_found", "مدرک پیدا نشد.");
      return;
    }
    const full = documentPath(order.code, doc);
    if (!full) {
      fail(response, 404, "not_found", "مدرک پیدا نشد.");
      return;
    }
    let stat;
    try {
      stat = fs.statSync(full);
    } catch (error) {
      fail(response, 410, "file_missing", "فایل این مدرک در دسترس نیست.");
      return;
    }
    const safeName = safeDownloadName(doc);
    if (data.w === "office") {
      audit("service.file.download", "service-orders", order.code, { document: doc.id }, false);
    }
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": stat.size,
      "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(safeName),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    const stream = fs.createReadStream(full);
    stream.pipe(response);
    stream.on("error", () => response.destroy());
  }

  /* ---------- API پنل مدیریت ---------- */

  function adminList(response) {
    const orders = loadOrders();
    const items = Object.keys(orders.orders)
      .map((code) => orders.orders[code])
      .filter((order) => order && typeof order === "object")
      .map(adminRowView);
    items.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    sendJson(response, 200, { items: items, statusLabels: STATUS_LABELS });
  }

  function adminDetail(response, code) {
    const orders = loadOrders();
    const order = requireOrder(orders, code, response);
    if (!order) return;
    sendJson(response, 200, {
      order: adminOrderView(order),
      statusLabels: STATUS_LABELS,
      actionLabels: ACTION_LABELS,
    });
  }

  function adminAction(response, code, body, actor) {
    const orders = loadOrders();
    const order = requireOrder(orders, code, response);
    if (!order) return;
    const action = String(body.action || "");
    const from = order.status;
    const username = actor || "admin";

    if (action === "message") {
      const text = String(body.text || "").trim().slice(0, 2000);
      if (!text) {
        fail(response, 400, "invalid_message", "متن پیام را بنویسید.");
        return;
      }
      if (!addMessage(order, "office", "دفتر", text, username)) {
        fail(response, 409, "message_limit", "تعداد پیام‌های این سفارش به سقف رسیده است.");
        return;
      }
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.message", "service-orders", order.code, null, false, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    if (action === "quote") {
      if (["new", "quoted", "awaiting_documents"].indexOf(from) === -1) {
        fail(response, 409, "bad_state", "در این وضعیت امکان اعلام برآورد قیمت نیست.");
        return;
      }
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 1000000000000) {
        fail(response, 400, "invalid_amount", "مبلغ برآورد باید عدد صحیح مثبت باشد.");
        return;
      }
      const currency = body.currency === "IRR" ? "IRR" : "IRT";
      const note = String(body.note || "").trim().slice(0, 500);
      const now = nowIso();
      order.estimate = {
        amount: amount,
        currency: currency,
        note: note,
        source: "quote",
        setAt: now,
        setBy: username,
      };
      order.status = "quoted";
      addEvent(order, "office", "quote", from, "quoted", note || null, username, true);
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.quote", "service-orders", order.code, { amount: amount, currency: currency }, true, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    if (action === "assign") {
      if (ACTIVE_STATUSES.indexOf(from) === -1) {
        fail(response, 409, "bad_state", "در این وضعیت امکان ارجاع به کارشناس نیست.");
        return;
      }
      const expertName = String(body.expertName || "").trim().slice(0, 120);
      if (expertName.length < 2) {
        fail(response, 400, "invalid_expert", "نام کارشناس را بنویسید.");
        return;
      }
      const contact = String(body.expertContact || "").trim().slice(0, 120);
      const note = String(body.expertNote || "").trim().slice(0, 500);
      const now = nowIso();
      order.expert = {
        name: expertName,
        contact: contact || null,
        note: note || null,
        assignedAt: now,
        assignedBy: username,
      };
      addEvent(order, "office", "assign", from, from, expertName, username, true);
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.assign", "service-orders", order.code, { expert: expertName }, false, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    if (action === "start") {
      if (["new", "quoted", "awaiting_documents"].indexOf(from) === -1) {
        fail(response, 409, "bad_state", "شروع انجام در این وضعیت ممکن نیست.");
        return;
      }
      order.status = "in_progress";
      addEvent(order, "office", "start", from, "in_progress", null, username, true);
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.start", "service-orders", order.code, { status: order.status }, false, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    if (action === "request_documents") {
      if (ACTIVE_STATUSES.indexOf(from) === -1) {
        fail(response, 409, "bad_state", "در این وضعیت امکان درخواست مدارک نیست.");
        return;
      }
      const note = String(body.note || "").trim().slice(0, 1000);
      if (note.length < 3) {
        fail(response, 400, "invalid_note", "متن درخواست مدارک را بنویسید.");
        return;
      }
      order.status = "awaiting_documents";
      addEvent(order, "office", "request_documents", from, "awaiting_documents", note, username, true);
      addMessage(order, "office", "دفتر", note, username);
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.request_documents", "service-orders", order.code, { status: order.status }, false, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    if (action === "deliver") {
      if (from !== "in_progress" && from !== "awaiting_documents") {
        fail(response, 409, "bad_state", "تحویل نتیجه در این وضعیت ممکن نیست.");
        return;
      }
      const docs = Array.isArray(order.documents) ? order.documents : [];
      if (!docs.some((doc) => doc && doc.kind === "result")) {
        fail(response, 409, "result_required", "ابتدا فایل نتیجه را بارگذاری کنید.");
        return;
      }
      const note = String(body.note || "").trim().slice(0, 1000);
      order.status = "delivered";
      order.deliveredAt = nowIso();
      addEvent(order, "office", "deliver", from, "delivered", note || null, username, true);
      if (note) addMessage(order, "office", "دفتر", note, username);
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.deliver", "service-orders", order.code, { status: order.status }, true, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    if (action === "complete") {
      if (from !== "delivered") {
        fail(response, 409, "bad_state", "فقط سفارش تحویل‌شده قابل تکمیل است.");
        return;
      }
      order.status = "completed";
      order.completedAt = nowIso();
      addEvent(order, "office", "confirm_delivery", from, "completed", null, username, true);
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.complete", "service-orders", order.code, { status: order.status }, false, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    if (action === "cancel") {
      if (ACTIVE_STATUSES.indexOf(from) === -1) {
        fail(response, 409, "bad_state", "این سفارش در وضعیت قابل لغو نیست.");
        return;
      }
      const note = String(body.note || "").trim().slice(0, 500);
      order.status = "cancelled";
      order.cancelledAt = nowIso();
      addEvent(order, "office", "cancel", from, "cancelled", note || null, username, true);
      touch(order);
      orders.orders[order.code] = order;
      saveOrders(orders);
      audit("service.order.cancel", "service-orders", order.code, { status: order.status }, true, username);
      sendJson(response, 200, { ok: true, order: adminOrderView(order) });
      return;
    }

    fail(response, 400, "bad_action", "عملیات نامعتبر است.");
  }

  function adminUpload(response, code, body, actor) {
    const orders = loadOrders();
    const order = requireOrder(orders, code, response);
    if (!order) return;
    if (RESULT_UPLOAD_STATUSES.indexOf(order.status) === -1) {
      fail(response, 409, "bad_state", "در این وضعیت امکان بارگذاری نتیجه نیست.");
      return;
    }
    if (documentLimitReached(order, "result")) {
      fail(response, 409, "document_limit", "تعداد فایل‌های نتیجه به سقف رسیده است.");
      return;
    }
    const upload = decodeUpload(body);
    if (upload.error) {
      fail(response, 400, "invalid_file", upload.error);
      return;
    }
    const doc = saveDocument(order, upload, "result", "office", actor || "admin");
    addEvent(order, "office", "result", order.status, order.status, doc.name, actor || "admin", true);
    touch(order);
    orders.orders[order.code] = order;
    try {
      saveOrders(orders);
    } catch (error) {
      fail(response, 500, "storage_failed", "ذخیره‌سازی انجام نشد؛ دوباره تلاش کنید.");
      return;
    }
    audit("service.order.upload", "service-orders", order.code, { document: doc.id, kind: "result" }, false, actor);
    sendJson(response, 200, {
      ok: true,
      document: documentView(order, doc, "office"),
      order: adminOrderView(order),
    });
  }

  /* ---------- مسیریابی عمومی ---------- */

  async function handlePublic(request, response, pathname, url) {
    const parts = pathname.split("/").filter(Boolean); // ["api","services",...]
    const rest = parts.slice(2).map((part) => {
      try {
        return decodeURIComponent(part);
      } catch (error) {
        return part;
      }
    });
    const method = request.method;

    if (rest.length === 1 && rest[0] === "catalog" && method === "GET") {
      sendCatalog(response);
      return;
    }
    if (rest.length === 1 && rest[0] === "my" && method === "POST") {
      await myOrders(request, response);
      return;
    }
    if (rest.length === 1 && rest[0] === "download" && method === "GET") {
      download(response, url.searchParams);
      return;
    }
    if (rest[0] === "orders") {
      if (rest.length === 1 && method === "POST") {
        await createOrder(request, response);
        return;
      }
      const code = rest[1] || "";
      if (rest.length === 2 && method === "GET") {
        getOrder(response, code, url.searchParams);
        return;
      }
      if (rest.length === 3 && rest[2] === "access" && method === "POST") {
        await accessOrder(request, response, code);
        return;
      }
      if (rest.length === 3 && rest[2] === "actions" && method === "POST") {
        await customerAction(request, response, code);
        return;
      }
      if (rest.length === 3 && rest[2] === "messages" && method === "POST") {
        await addCustomerMessage(request, response, code);
        return;
      }
      if (rest.length === 3 && rest[2] === "documents" && method === "POST") {
        await uploadCustomerDocument(request, response, code);
        return;
      }
    }
    fail(response, 404, "not_found", "مسیر درخواستی پیدا نشد.");
  }

  return {
    handlePublic: handlePublic,
    adminList: adminList,
    adminDetail: adminDetail,
    adminAction: adminAction,
    adminUpload: adminUpload,
    statusLabels: STATUS_LABELS,
  };
}

module.exports = { createServiceOrders };
