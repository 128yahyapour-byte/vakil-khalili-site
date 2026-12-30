/* قراردادساز مرحله‌ای — API عمومی و مدیریتی روی سرور اختصاصی (بدون وابستگی بیرونی)
 *
 * ذخیره‌سازی در DATA_DIR/contracts:
 *   templates.json  قالب‌های قرارداد (ساخته‌شده در پنل مدیریت)
 *   config.json     هزینه‌ی بازبینی تخصصی (reviewFeeIRR)
 *   drafts.json     پیش‌نویس‌ها با کد یکتای VKC-YYYY-XXXXXX؛ توکن دسترسی فقط هش sha256 آن ذخیره می‌شود
 *   reviews.json    سفارش‌های بازبینی تخصصی با کد RV-XXXXXXXX و پرداخت زرین‌پال با تأیید سمت سرور
 *
 * داده‌ی پیش‌نویس فقط با توکن دسترسی برمی‌گردد؛ مسیرهای مدیریتی پشت نشست پنل و مجوز هستند.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const schema = require("./schema.js");
const exporter = require("./export.js");

const REVIEW_STATUS_LABELS = {
  awaiting_payment: "در انتظار پرداخت",
  pending: "در انتظار تأیید پرداخت",
  paid: "پرداخت‌شده",
  canceled: "لغوشده",
  failed: "پرداخت ناموفق",
};

const DRAFT_CODE_RE = /^VKC-\d{4}-[A-Z0-9]{6}$/;
const REVIEW_CODE_RE = /^RV-[A-Z0-9]{8}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function safeDecode(value) {
  try {
    return decodeURIComponent(String(value || ""));
  } catch (error) {
    return String(value || "");
  }
}

function createContractsApi(deps) {
  const dir = deps.dataDir;
  const templatesFile = path.join(dir, "templates.json");
  const configFile = path.join(dir, "config.json");
  const draftsFile = path.join(dir, "drafts.json");
  const reviewsFile = path.join(dir, "reviews.json");

  /* ---------- ذخیره‌سازی ---------- */

  function readStore(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(file, data) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }

  function loadTemplates() {
    const data = readStore(templatesFile, { items: [] });
    return Array.isArray(data.items) ? data.items : [];
  }

  function saveTemplates(items) {
    writeStore(templatesFile, { items });
  }

  function loadConfig() {
    const stored = readStore(configFile, {});
    const fee = Number(stored && stored.reviewFeeIRR);
    return {
      reviewFeeIRR: Number.isFinite(fee) && fee > 0 ? Math.floor(fee) : 0,
      updatedAt: stored && typeof stored.updatedAt === "string" ? stored.updatedAt : null,
    };
  }

  function saveConfig(config) {
    writeStore(configFile, config);
  }

  function loadDrafts() {
    const data = readStore(draftsFile, { drafts: {} });
    if (!data || typeof data !== "object" || !data.drafts || typeof data.drafts !== "object" || Array.isArray(data.drafts)) {
      return { drafts: {} };
    }
    return data;
  }

  function saveDrafts(data) {
    writeStore(draftsFile, data);
  }

  function loadReviews() {
    const data = readStore(reviewsFile, { reviews: {} });
    if (!data || typeof data !== "object" || !data.reviews || typeof data.reviews !== "object" || Array.isArray(data.reviews)) {
      return { reviews: {} };
    }
    return data;
  }

  function saveReviews(data) {
    writeStore(reviewsFile, data);
  }

  /* ---------- توکن پیش‌نویس ---------- */

  function newToken() {
    return crypto.randomBytes(24).toString("base64url");
  }

  function hashToken(token) {
    return crypto.createHash("sha256").update(String(token)).digest("hex");
  }

  function tokenMatches(draft, token) {
    if (!draft || !draft.tokenHash || !token) return false;
    let expected;
    try {
      expected = Buffer.from(String(draft.tokenHash), "hex");
    } catch (error) {
      return false;
    }
    const given = crypto.createHash("sha256").update(String(token)).digest();
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  }

  function tokenFrom(request, url, body) {
    const header = String(request.headers["x-contract-token"] || "").trim();
    if (header) return header;
    const query = url && url.searchParams ? url.searchParams.get("token") : "";
    if (query) return String(query).trim();
    if (body && typeof body.token === "string") return body.token.trim();
    return "";
  }

  /* ---------- نماها ---------- */

  function draftView(draft) {
    const values = draft.values || {};
    return {
      code: draft.code,
      templateId: draft.templateId,
      template: schema.publicTemplate(draft.template),
      values,
      rendered: schema.renderContract(draft.template, values),
      status: draft.status || "draft",
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
    };
  }

  function publicReview(review) {
    return {
      code: review.code,
      status: review.status,
      statusLabel: REVIEW_STATUS_LABELS[review.status] || review.status,
      feeIRR: review.feeIRR,
      createdAt: review.createdAt,
      paidAt: review.paidAt || null,
    };
  }

  function adminReviewRow(review) {
    return {
      code: review.code,
      draftCode: review.draftCode,
      draftTitle: review.draftTitle || "",
      feeIRR: review.feeIRR,
      status: review.status,
      statusLabel: REVIEW_STATUS_LABELS[review.status] || review.status,
      buyerName: review.buyer && review.buyer.name ? review.buyer.name : "",
      buyerPhone: review.buyer && review.buyer.phone ? review.buyer.phone : "",
      buyerEmail: review.buyer && review.buyer.email ? review.buyer.email : "",
      note: review.note || "",
      createdAt: review.createdAt,
      updatedAt: review.updatedAt || review.createdAt,
      paidAt: review.paidAt || null,
      canceledAt: review.canceledAt || null,
      refId: review.refId || null,
      paymentMethod: review.paymentMethod || null,
    };
  }

  function reviewCodesFor(draft) {
    return Array.isArray(draft.reviewCodes) ? draft.reviewCodes : [];
  }

  function findActiveReview(reviews, draft) {
    for (const code of reviewCodesFor(draft)) {
      const review = reviews.reviews[code];
      if (!review) continue;
      if (review.status === "awaiting_payment" || review.status === "pending" || review.status === "paid") return review;
    }
    return null;
  }

  /* ---------- خواندن بدنه‌ی JSON ---------- */

  async function readJsonBody(request, response, limit) {
    let raw;
    try {
      raw = await deps.readBody(request, limit);
    } catch (error) {
      const tooLarge = error && (error.code === "payload_too_large" || error.message === "payload_too_large");
      deps.sendJson(response, tooLarge ? 413 : 400, {
        error: tooLarge ? "payload_too_large" : "bad_request",
        message: tooLarge ? "حجم داده‌ی ارسالی بیش از حد مجاز است." : "درخواست نامعتبر است.",
      });
      return null;
    }
    if (!raw || !raw.trim()) return {};
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        deps.sendJson(response, 400, { error: "bad_request", message: "ساختار داده‌ی ارسالی نامعتبر است." });
        return null;
      }
      return parsed;
    } catch (error) {
      deps.sendJson(response, 400, { error: "bad_json", message: "ساختار داده‌ی ارسالی نامعتبر است." });
      return null;
    }
  }

  /* ---------- API عمومی ---------- */

  function listPublicTemplates(response) {
    const config = loadConfig();
    const items = loadTemplates()
      .filter((template) => template && template.active !== false)
      .map(schema.publicTemplate);
    deps.sendJson(response, 200, { items, reviewFeeIRR: config.reviewFeeIRR, currency: "IRR" });
  }

  async function createDraft(request, response) {
    const body = await readJsonBody(request, response, 64 * 1024);
    if (!body) return;

    const templateId = String(body.templateId || "").trim();
    const template = loadTemplates().find((item) => item && item.id === templateId);
    if (!template || template.active === false) {
      deps.sendJson(response, 404, { error: "template_not_found", message: "قالب قرارداد انتخاب‌شده پیدا نشد یا در دسترس نیست." });
      return;
    }

    const checked = schema.normalizeValues(template, body.values || {});
    if (!checked.ok) {
      deps.sendJson(response, 400, {
        error: "validation_error",
        message: "برخی فیلدها نیاز به اصلاح دارند.",
        errors: checked.errors,
      });
      return;
    }

    const drafts = loadDrafts();
    let code = "";
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = schema.documentCode();
      if (!drafts.drafts[candidate]) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      deps.sendJson(response, 500, { error: "code_failed", message: "ساخت کد سند ممکن نشد؛ دوباره تلاش کنید." });
      return;
    }

    const token = newToken();
    const now = new Date().toISOString();
    const draft = {
      code,
      templateId: template.id,
      template,
      values: checked.values,
      tokenHash: hashToken(token),
      status: "draft",
      reviewCodes: [],
      createdAt: now,
      updatedAt: now,
    };
    drafts.drafts[code] = draft;
    try {
      saveDrafts(drafts);
    } catch (error) {
      deps.sendJson(response, 500, { error: "storage_failed", message: "ذخیره‌ی پیش‌نویس ممکن نشد؛ دوباره تلاش کنید." });
      return;
    }
    deps.sendJson(response, 201, { ok: true, code, token, draft: draftView(draft) });
  }

  function draftOrFail(response, drafts, code) {
    if (!DRAFT_CODE_RE.test(code) || !drafts.drafts[code]) {
      deps.sendJson(response, 404, { error: "not_found", message: "پیش‌نویس پیدا نشد." });
      return null;
    }
    return drafts.drafts[code];
  }

  function draftResponse(response, draft) {
    const reviews = loadReviews();
    const items = reviewCodesFor(draft)
      .map((code) => reviews.reviews[code])
      .filter(Boolean)
      .map(publicReview);
    deps.sendJson(response, 200, { ok: true, draft: draftView(draft), reviews: items });
  }

  function getDraft(request, response, url, code) {
    const drafts = loadDrafts();
    const draft = draftOrFail(response, drafts, code);
    if (!draft) return;
    if (!tokenMatches(draft, tokenFrom(request, url, null))) {
      deps.sendJson(response, 403, { error: "invalid_token", message: "شناسه‌ی دسترسی پیش‌نویس معتبر نیست." });
      return;
    }
    draftResponse(response, draft);
  }

  async function updateDraft(request, response, url, code) {
    const body = await readJsonBody(request, response, 64 * 1024);
    if (!body) return;
    const drafts = loadDrafts();
    const draft = draftOrFail(response, drafts, code);
    if (!draft) return;
    if (!tokenMatches(draft, tokenFrom(request, url, body))) {
      deps.sendJson(response, 403, { error: "invalid_token", message: "شناسه‌ی دسترسی پیش‌نویس معتبر نیست." });
      return;
    }

    let template = draft.template;
    if (typeof body.templateId === "string" && body.templateId.trim() && body.templateId.trim() !== draft.templateId) {
      const next = loadTemplates().find((item) => item && item.id === body.templateId.trim());
      if (!next || next.active === false) {
        deps.sendJson(response, 404, { error: "template_not_found", message: "قالب قرارداد انتخاب‌شده پیدا نشد یا در دسترس نیست." });
        return;
      }
      template = next;
      draft.templateId = next.id;
      draft.template = next;
    }

    const inputValues = body.values !== undefined ? body.values : draft.values;
    const checked = schema.normalizeValues(template, inputValues || {});
    if (!checked.ok) {
      deps.sendJson(response, 400, {
        error: "validation_error",
        message: "برخی فیلدها نیاز به اصلاح دارند.",
        errors: checked.errors,
      });
      return;
    }

    draft.values = checked.values;
    draft.updatedAt = new Date().toISOString();
    drafts.drafts[code] = draft;
    try {
      saveDrafts(drafts);
    } catch (error) {
      deps.sendJson(response, 500, { error: "storage_failed", message: "ذخیره‌ی پیش‌نویس ممکن نشد؛ دوباره تلاش کنید." });
      return;
    }
    draftResponse(response, draft);
  }

  function exportDraft(request, response, url, code) {
    const drafts = loadDrafts();
    const draft = draftOrFail(response, drafts, code);
    if (!draft) return;
    if (!tokenMatches(draft, tokenFrom(request, url, null))) {
      deps.sendJson(response, 403, { error: "invalid_token", message: "شناسه‌ی دسترسی پیش‌نویس معتبر نیست." });
      return;
    }
    const format = String(url.searchParams.get("format") || "word").toLowerCase();
    if (format !== "word") {
      deps.sendJson(response, 400, { error: "unsupported_format", message: "قالب خروجی پشتیبانی نمی‌شود." });
      return;
    }
    const html = exporter.renderWordHtml({
      code: draft.code,
      rendered: schema.renderContract(draft.template, draft.values || {}),
      createdAt: draft.createdAt,
    });
    const payload = Buffer.from(html, "utf8");
    response.writeHead(
      200,
      Object.assign({}, deps.securityHeaders, {
        "Content-Type": "application/msword; charset=utf-8",
        "Content-Disposition": 'attachment; filename="contract-' + draft.code + '.doc"',
        "Cache-Control": "no-store",
        "Content-Length": payload.length,
      })
    );
    response.end(payload);
  }

  function printDraft(request, response, url, code) {
    const drafts = loadDrafts();
    const draft = draftOrFail(response, drafts, code);
    if (!draft) return;
    if (!tokenMatches(draft, tokenFrom(request, url, null))) {
      deps.sendJson(response, 403, { error: "invalid_token", message: "شناسه‌ی دسترسی پیش‌نویس معتبر نیست." });
      return;
    }
    const html = exporter.renderPrintHtml({
      code: draft.code,
      rendered: schema.renderContract(draft.template, draft.values || {}),
      createdAt: draft.createdAt,
      backUrl: "/contract.html",
    });
    deps.sendHtml(response, 200, html);
  }

  async function requestReview(request, response, url, code) {
    const body = await readJsonBody(request, response, 32 * 1024);
    if (!body) return;
    const drafts = loadDrafts();
    const draft = draftOrFail(response, drafts, code);
    if (!draft) return;
    const token = tokenFrom(request, url, body);
    if (!tokenMatches(draft, token)) {
      deps.sendJson(response, 403, { error: "invalid_token", message: "شناسه‌ی دسترسی پیش‌نویس معتبر نیست." });
      return;
    }

    const config = loadConfig();
    if (!(config.reviewFeeIRR > 0)) {
      deps.sendJson(response, 409, {
        error: "fee_not_set",
        message: "هزینه‌ی بازبینی تخصصی هنوز در پنل مدیریت تعیین نشده است.",
      });
      return;
    }

    const name = String(body.name || "").replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 120) {
      deps.sendJson(response, 400, { error: "validation_error", message: "نام و نام خانوادگی را کامل وارد کنید.", errors: { name: "نام و نام خانوادگی را کامل وارد کنید." } });
      return;
    }
    const phone = normalizePhone(body.phone);
    if (!phone) {
      deps.sendJson(response, 400, { error: "validation_error", message: "شماره‌ی موبایل معتبر وارد کنید.", errors: { phone: "شماره‌ی موبایل معتبر وارد کنید." } });
      return;
    }
    const email = String(body.email || "").trim();
    if (email && (email.length > 200 || !EMAIL_RE.test(email))) {
      deps.sendJson(response, 400, { error: "validation_error", message: "نشانی ایمیل معتبر وارد کنید.", errors: { email: "نشانی ایمیل معتبر وارد کنید." } });
      return;
    }
    const note = String(body.note || "").replace(/\r\n/g, "\n").trim().slice(0, 1000);

    const reviews = loadReviews();
    const existing = findActiveReview(reviews, draft);
    if (existing) {
      deps.sendJson(response, 409, {
        error: "already_requested",
        message: "برای این پیش‌نویس پیش‌تر سفارش بازبینی ثبت شده است.",
        review: publicReview(existing),
      });
      return;
    }

    let reviewCode = "";
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = schema.reviewCode();
      if (!reviews.reviews[candidate]) {
        reviewCode = candidate;
        break;
      }
    }
    if (!reviewCode) {
      deps.sendJson(response, 500, { error: "code_failed", message: "ساخت کد سفارش ممکن نشد؛ دوباره تلاش کنید." });
      return;
    }

    const now = new Date().toISOString();
    const feeIRR = config.reviewFeeIRR;
    const review = {
      code: reviewCode,
      draftCode: draft.code,
      draftTitle: draft.template && draft.template.title ? draft.template.title : "",
      feeIRR,
      status: "awaiting_payment",
      buyer: { name, phone, email },
      note,
      authority: null,
      refId: null,
      paymentMethod: null,
      createdAt: now,
      updatedAt: now,
      paidAt: null,
      canceledAt: null,
    };
    reviews.reviews[reviewCode] = review;

    const merchant = deps.gatewayKey();
    if (!merchant) {
      draft.reviewCodes = reviewCodesFor(draft).concat(reviewCode);
      draft.updatedAt = now;
      drafts.drafts[draft.code] = draft;
      saveDrafts(drafts);
      saveReviews(reviews);
      deps.sendJson(response, 201, {
        ok: true,
        code: reviewCode,
        status: review.status,
        feeIRR,
        message: "درگاه پرداخت آنلاین پیکربندی نشده است؛ سفارش بازبینی ثبت شد و دفتر برای هماهنگی پرداخت با شما تماس می‌گیرد.",
        review: publicReview(review),
      });
      return;
    }

    const origin = deps.originOf(request);
    if (!origin) {
      deps.sendJson(response, 400, { error: "bad_origin", message: "مبدأ درخواست مشخص نیست." });
      return;
    }

    /* سفارش پیش از تماس با درگاه ثبت می‌شود تا در صورت خطا از دست نرود */
    draft.reviewCodes = reviewCodesFor(draft).concat(reviewCode);
    draft.updatedAt = now;
    drafts.drafts[draft.code] = draft;
    saveDrafts(drafts);
    saveReviews(reviews);

    let gateway = null;
    try {
      gateway = await deps.postJson(deps.zarinpal.request, {
        merchant_id: merchant,
        amount: feeIRR,
        callback_url: origin + "/api/contracts/reviews/callback?review=" + encodeURIComponent(reviewCode),
        description: "بازبینی تخصصی قرارداد " + draft.code,
        metadata: { draft: draft.code, review: reviewCode },
      });
    } catch (error) {
      gateway = null;
    }
    const data = gateway && gateway.body && gateway.body.data;
    if (!gateway || gateway.status >= 400 || !data || Number(data.code) !== 100 || !data.authority) {
      review.updatedAt = new Date().toISOString();
      reviews.reviews[reviewCode] = review;
      saveReviews(reviews);
      deps.sendJson(response, 502, {
        error: "gateway_error",
        message: "اتصال به درگاه پرداخت برقرار نشد؛ سفارش ثبت شد و می‌توانید بعداً پرداخت را پیگیری کنید.",
        code: reviewCode,
        status: review.status,
        feeIRR,
        review: publicReview(review),
      });
      return;
    }
    review.status = "pending";
    review.authority = String(data.authority);
    review.updatedAt = new Date().toISOString();
    reviews.reviews[reviewCode] = review;
    saveReviews(reviews);
    deps.sendJson(response, 201, {
      ok: true,
      code: reviewCode,
      status: review.status,
      feeIRR,
      redirect: deps.zarinpal.start + review.authority,
      review: publicReview(review),
    });
  }

  async function reviewCallback(request, response, url) {
    const code = String(url.searchParams.get("review") || "").trim();
    const reviews = loadReviews();
    const review = REVIEW_CODE_RE.test(code) ? reviews.reviews[code] : null;
    if (!review) {
      deps.sendHtml(
        response,
        404,
        "<!doctype html><html lang='fa' dir='rtl'><meta charset='utf-8'><title>سفارش پیدا نشد</title><p>سفارش بازبینی پیدا نشد.</p><p><a href='/contract.html'>بازگشت به قراردادساز</a></p></html>"
      );
      return;
    }

    const back = "/contract.html?review=" + encodeURIComponent(code);
    if (review.status === "paid") {
      response.writeHead(302, Object.assign({}, deps.securityHeaders, { Location: back }));
      response.end();
      return;
    }

    const status = String(url.searchParams.get("Status") || url.searchParams.get("status") || "").toUpperCase();
    const authority = String(url.searchParams.get("Authority") || url.searchParams.get("authority") || review.authority || "");
    const now = new Date().toISOString();

    let paid = false;
    if (status === "OK" && authority) {
      const merchant = deps.gatewayKey();
      if (merchant) {
        let verify = null;
        try {
          verify = await deps.postJson(deps.zarinpal.verify, {
            merchant_id: merchant,
            amount: review.feeIRR,
            authority,
          });
        } catch (error) {
          verify = null;
        }
        const data = verify && verify.body && verify.body.data;
        const resultCode = data ? Number(data.code) : 0;
        if (data && (resultCode === 100 || resultCode === 101)) {
          paid = true;
          review.refId = data.ref_id != null ? String(data.ref_id) : "";
          review.paymentMethod = "zarinpal";
        }
      }
    }

    review.status = paid ? "paid" : "failed";
    review.updatedAt = now;
    if (paid) review.paidAt = now;
    reviews.reviews[code] = review;
    try {
      saveReviews(reviews);
    } catch (error) {
      /* پاسخ کاربر همچنان به صفحه‌ی قراردادساز برمی‌گردد */
    }

    response.writeHead(302, Object.assign({}, deps.securityHeaders, { Location: back }));
    response.end();
  }

  function publicReviewStatus(response, code) {
    if (!REVIEW_CODE_RE.test(code)) {
      deps.sendJson(response, 404, { error: "not_found", message: "سفارش بازبینی پیدا نشد." });
      return;
    }
    const reviews = loadReviews();
    const review = reviews.reviews[code];
    if (!review) {
      deps.sendJson(response, 404, { error: "not_found", message: "سفارش بازبینی پیدا نشد." });
      return;
    }
    deps.sendJson(response, 200, { ok: true, review: publicReview(review) });
  }

  async function handle(request, response, pathname, url) {
    const sub = pathname.slice("/api/contracts".length);
    const parts = sub.split("/").filter(Boolean).map(safeDecode);
    const method = request.method;

    if (parts.length === 0 || (parts.length === 1 && parts[0] === "")) {
      deps.sendJson(response, 404, { error: "not_found" });
      return;
    }

    if (parts[0] === "templates" && parts.length === 1 && method === "GET") {
      listPublicTemplates(response);
      return;
    }

    if (parts[0] === "drafts") {
      if (parts.length === 1 && method === "POST") {
        await createDraft(request, response);
        return;
      }
      if (parts.length === 2) {
        if (method === "GET") {
          getDraft(request, response, url, parts[1]);
          return;
        }
        if (method === "PUT") {
          await updateDraft(request, response, url, parts[1]);
          return;
        }
      }
      if (parts.length === 3 && parts[2] === "export" && method === "GET") {
        exportDraft(request, response, url, parts[1]);
        return;
      }
      if (parts.length === 3 && parts[2] === "print" && method === "GET") {
        printDraft(request, response, url, parts[1]);
        return;
      }
      if (parts.length === 3 && parts[2] === "review" && method === "POST") {
        await requestReview(request, response, url, parts[1]);
        return;
      }
    }

    if (parts[0] === "reviews") {
      if (parts.length === 2 && parts[1] === "callback" && method === "GET") {
        await reviewCallback(request, response, url);
        return;
      }
      if (parts.length === 2 && method === "GET") {
        publicReviewStatus(response, parts[1]);
        return;
      }
    }

    deps.sendJson(response, 404, { error: "not_found" });
  }

  /* ---------- API پنل مدیریت ---------- */

  async function admin(request, response, session, rest, url) {
    const method = request.method;
    const entity = rest[0] || "";
    const id = rest[1] ? safeDecode(rest[1]) : null;

    if (entity === "config" && !id) {
      if (method === "GET") {
        if (!deps.adminCan(response, session, "content:read")) return;
        const config = loadConfig();
        deps.sendJson(response, 200, { config, feeSet: config.reviewFeeIRR > 0, gatewayConfigured: Boolean(deps.gatewayKey()) });
        return;
      }
      if (method === "PUT") {
        if (!deps.adminCan(response, session, "entities:write")) return;
        const body = await deps.jsonBody(request, response, 8 * 1024);
        if (!body) return;
        const rawFee = body.reviewFeeIRR;
        const fee = Number(rawFee);
        if (
          rawFee === null ||
          rawFee === undefined ||
          rawFee === "" ||
          typeof rawFee === "boolean" ||
          !Number.isFinite(fee) ||
          !Number.isInteger(fee) ||
          fee < 0 ||
          fee > 10000000000
        ) {
          deps.sendJson(response, 400, {
            error: "invalid_fee",
            message: "هزینه‌ی بازبینی باید عددی صحیح و نامنفی (به ریال) باشد.",
          });
          return;
        }
        const config = { reviewFeeIRR: fee, updatedAt: new Date().toISOString() };
        saveConfig(config);
        deps.adminAudit("contracts.config.update", "contracts", "config", { reviewFeeIRR: fee }, false, session.username);
        deps.sendJson(response, 200, { ok: true, config, feeSet: fee > 0, gatewayConfigured: Boolean(deps.gatewayKey()) });
        return;
      }
    }

    if (entity === "templates") {
      if (!id && method === "GET") {
        if (!deps.adminCan(response, session, "content:read")) return;
        const items = loadTemplates()
          .slice()
          .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
        deps.sendJson(response, 200, { items });
        return;
      }
      if (!id && method === "POST") {
        if (!deps.adminCan(response, session, "entities:write")) return;
        const body = await deps.jsonBody(request, response, 256 * 1024);
        if (!body) return;
        const result = schema.normalizeTemplate(body);
        if (!result.ok) {
          deps.sendJson(response, 400, { error: "validation_error", message: "قالب قرارداد معتبر نیست.", errors: result.errors });
          return;
        }
        const templates = loadTemplates();
        if (templates.some((item) => item && item.id === result.template.id)) {
          deps.sendJson(response, 409, { error: "duplicate_id", message: "قالبی با این شناسه از قبل وجود دارد." });
          return;
        }
        const now = new Date().toISOString();
        const template = Object.assign({}, result.template, { createdAt: now, updatedAt: now });
        templates.push(template);
        saveTemplates(templates);
        deps.adminAudit("contracts.template.create", "contracts", template.id, { title: template.title }, false, session.username);
        deps.sendJson(response, 201, { ok: true, template });
        return;
      }
      if (id && method === "GET") {
        if (!deps.adminCan(response, session, "content:read")) return;
        const template = loadTemplates().find((item) => item && item.id === id);
        if (!template) {
          deps.sendJson(response, 404, { error: "not_found", message: "قالب قرارداد پیدا نشد." });
          return;
        }
        deps.sendJson(response, 200, { template });
        return;
      }
      if (id && method === "PUT") {
        if (!deps.adminCan(response, session, "entities:write")) return;
        const body = await deps.jsonBody(request, response, 256 * 1024);
        if (!body) return;
        const templates = loadTemplates();
        const index = templates.findIndex((item) => item && item.id === id);
        if (index === -1) {
          deps.sendJson(response, 404, { error: "not_found", message: "قالب قرارداد پیدا نشد." });
          return;
        }
        const payload = Object.assign({}, body, { id });
        const result = schema.normalizeTemplate(payload, { existingId: id });
        if (!result.ok) {
          deps.sendJson(response, 400, { error: "validation_error", message: "قالب قرارداد معتبر نیست.", errors: result.errors });
          return;
        }
        const previous = templates[index];
        const template = Object.assign({}, result.template, {
          createdAt: previous.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        templates[index] = template;
        saveTemplates(templates);
        deps.adminAudit("contracts.template.update", "contracts", id, { title: template.title }, false, session.username);
        deps.sendJson(response, 200, { ok: true, template });
        return;
      }
      if (id && method === "DELETE") {
        if (!deps.adminCan(response, session, "entities:write")) return;
        const templates = loadTemplates();
        const index = templates.findIndex((item) => item && item.id === id);
        if (index === -1) {
          deps.sendJson(response, 404, { error: "not_found", message: "قالب قرارداد پیدا نشد." });
          return;
        }
        const removed = templates.splice(index, 1)[0];
        saveTemplates(templates);
        deps.adminAudit("contracts.template.delete", "contracts", id, { title: removed.title }, false, session.username);
        deps.sendJson(response, 200, { ok: true });
        return;
      }
    }

    if (entity === "drafts") {
      if (!id && method === "GET") {
        if (!deps.adminCan(response, session, "content:read")) return;
        const drafts = loadDrafts();
        const reviews = loadReviews();
        const items = Object.keys(drafts.drafts)
          .map((code) => {
            const draft = drafts.drafts[code];
            const reviewCodes = reviewCodesFor(draft);
            const lastReview = reviewCodes.length ? reviews.reviews[reviewCodes[reviewCodes.length - 1]] : null;
            return {
              code: draft.code,
              templateId: draft.templateId,
              templateTitle: draft.template && draft.template.title ? draft.template.title : "",
              status: draft.status || "draft",
              reviewCount: reviewCodes.length,
              reviewStatus: lastReview ? lastReview.status : null,
              createdAt: draft.createdAt,
              updatedAt: draft.updatedAt,
            };
          })
          .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
        deps.sendJson(response, 200, { items });
        return;
      }
      if (id && method === "GET") {
        if (!deps.adminCan(response, session, "content:read")) return;
        const drafts = loadDrafts();
        const draft = draftOrFail(response, drafts, id);
        if (!draft) return;
        const reviews = loadReviews();
        const reviewItems = reviewCodesFor(draft)
          .map((code) => reviews.reviews[code])
          .filter(Boolean)
          .map(adminReviewRow);
        deps.sendJson(response, 200, {
          draft: {
            code: draft.code,
            templateId: draft.templateId,
            templateTitle: draft.template && draft.template.title ? draft.template.title : "",
            status: draft.status || "draft",
            values: draft.values || {},
            rendered: schema.renderContract(draft.template, draft.values || {}),
            reviews: reviewItems,
            createdAt: draft.createdAt,
            updatedAt: draft.updatedAt,
          },
        });
        return;
      }
    }

    if (entity === "reviews") {
      if (!id && method === "GET") {
        if (!deps.adminCan(response, session, "content:read")) return;
        const reviews = loadReviews();
        const items = Object.keys(reviews.reviews)
          .map((code) => adminReviewRow(reviews.reviews[code]))
          .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
        deps.sendJson(response, 200, { items });
        return;
      }
      if (id && method === "POST") {
        if (!deps.adminCan(response, session, "entities:write")) return;
        const body = await deps.jsonBody(request, response, 8 * 1024);
        if (!body) return;
        const action = String(body.action || "").trim();
        if (action !== "confirm" && action !== "cancel") {
          deps.sendJson(response, 400, { error: "bad_action", message: "عملیات درخواستی معتبر نیست." });
          return;
        }
        const reviews = loadReviews();
        const review = REVIEW_CODE_RE.test(id) ? reviews.reviews[id] : null;
        if (!review) {
          deps.sendJson(response, 404, { error: "not_found", message: "سفارش بازبینی پیدا نشد." });
          return;
        }
        const now = new Date().toISOString();
        if (action === "confirm") {
          if (review.status === "paid") {
            deps.sendJson(response, 409, { error: "already_paid", message: "این سفارش پیش‌تر پرداخت‌شده ثبت شده است." });
            return;
          }
          review.status = "paid";
          review.paidAt = now;
          review.paymentMethod = "manual";
          review.confirmedBy = session.username;
          review.updatedAt = now;
        } else {
          if (review.status === "paid") {
            deps.sendJson(response, 409, { error: "cannot_cancel_paid", message: "سفارش پرداخت‌شده را نمی‌توان لغو کرد." });
            return;
          }
          review.status = "canceled";
          review.canceledAt = now;
          review.updatedAt = now;
          review.canceledBy = session.username;
        }
        reviews.reviews[id] = review;
        saveReviews(reviews);
        deps.adminAudit(
          action === "confirm" ? "contracts.review.confirm" : "contracts.review.cancel",
          "contracts",
          id,
          { draftCode: review.draftCode, status: review.status, feeIRR: review.feeIRR },
          true,
          session.username
        );
        deps.sendJson(response, 200, { ok: true, review: adminReviewRow(review) });
        return;
      }
    }

    deps.sendJson(response, 404, { error: "not_found" });
  }

  return { handle, admin };
}

module.exports = { createContractsApi, REVIEW_STATUS_LABELS };
