"use strict";
/**
 * تست‌های یکپارچه‌ی سفارش خدمات حقوقی و بارگذاری امن مدارک (بدون وابستگی بیرونی).
 * سرور واقعی را با پوشه‌ی داده‌ی موقت اجرا می‌کند و HTTP را می‌آزماید:
 * انتخاب خدمت و برآورد قیمت، فضای خصوصی مدارک، لینک زمان‌دار، پیام‌ها،
 * گردش وضعیت، ارجاع به کارشناس، تحویل نتیجه و کنترل مالکیت در پنل مدیریت.
 * اجرا: node --test tests/services.test.cjs
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPO = path.resolve(__dirname, "..");
const SERVER = path.join(REPO, "server.js");

const PDF_SAMPLE = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n", "utf8");
const PDF_BASE64 = "data:application/pdf;base64," + PDF_SAMPLE.toString("base64");

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function buildFixture() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-services-"));
  const dataDir = path.join(temp, "data");
  const contentRoot = path.join(temp, "content");

  write(
    path.join(dataDir, "services", "pricing.json"),
    JSON.stringify(
      {
        items: {
          "service-contract-review": { amount: 500000, currency: "IRT", note: "قیمت آزمایشی خدمت" },
        },
      },
      null,
      2
    )
  );
  write(path.join(contentRoot, "index.html"), '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>تست</title><body>ok</body></html>');
  return { temp, dataDir, contentRoot };
}

function cookieOf(response) {
  const raw =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()[0]
      : response.headers.get("set-cookie");
  return raw ? raw.split(";")[0] : "";
}

async function waitForServer(baseUrl) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(baseUrl + "/api/admin/session");
      if (response.status === 401 || response.status === 200) return;
    } catch (error) {
      /* صبر می‌کنیم */
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  throw new Error("سرور در زمان مقرر آماده نشد.");
}

test("سفارش خدمات حقوقی: ثبت، برآورد قیمت، مدارک خصوصی، پیام‌ها، ارجاع، تحویل و کنترل مالکیت", async (t) => {
  const fixture = buildFixture();
  const port = 20000 + Math.floor(Math.random() * 2000);
  const baseUrl = "http://127.0.0.1:" + port;
  const child = spawn(process.execPath, [SERVER], {
    cwd: REPO,
    env: Object.assign({}, process.env, {
      PORT: String(port),
      DATA_DIR: fixture.dataDir,
      CONTENT_ROOT: fixture.contentRoot,
      ADMIN_USER: "admin",
      ADMIN_PASSWORD: "AdminStrong!1234",
      ADMIN_TOKEN: "api-test-token-0123456789",
      SESSION_SECRET: "test-session-secret-0123456789abcdef",
      LOGIN_MAX_ATTEMPTS: "5",
      LOGIN_WINDOW_MS: "900000",
      LOGIN_LOCK_MS: "900000",
    }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => {
    logs += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    logs += String(chunk);
  });

  t.after(() => {
    try {
      child.kill("SIGKILL");
    } catch (error) {
      /* already gone */
    }
    try {
      fs.rmSync(fixture.temp, { recursive: true, force: true });
    } catch (error) {
      /* ignore */
    }
  });

  await waitForServer(baseUrl);

  async function request(method, route, options) {
    options = options || {};
    const headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    if (options.cookie) headers.Cookie = options.cookie;
    if (options.csrf) headers["X-CSRF-Token"] = options.csrf;
    if (options.token) headers["X-Admin-Token"] = options.token;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(baseUrl + route, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      redirect: "manual",
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (error) {
      json = null;
    }
    return { status: response.status, headers: response.headers, text, json };
  }

  async function login(username, password) {
    return request("POST", "/api/admin/auth/login", { body: { username, password } });
  }

  /* ---------- کاتالوگ خدمات و برآورد قیمت ---------- */

  const catalog = await request("GET", "/api/services/catalog");
  assert.equal(catalog.status, 200);
  const services = catalog.json.services || [];
  assert.ok(services.length >= 5, "فهرست خدمات تأییدشده باید برگردد");
  const fixedService = services.find((row) => row.id === "service-contract-review");
  const quoteService = services.find((row) => row.id === "service-property-contract-review");
  assert.ok(fixedService, "خدمت با قیمت تنظیم‌شده باید در فهرست باشد");
  assert.ok(quoteService, "خدمت بدون قیمت باید در فهرست باشد");
  assert.equal(fixedService.estimate.amount, 500000);
  assert.equal(fixedService.estimate.currency, "IRT");
  assert.equal(fixedService.pricingMode, "fixed");
  assert.equal(quoteService.estimate, null);
  assert.equal(quoteService.pricingMode, "quote");
  assert.ok(quoteService.description.length > 20, "شرح خدمت از کاتالوگ تأییدشده می‌آید");

  /* ---------- اعتبارسنجی ثبت سفارش ---------- */

  const badService = await request("POST", "/api/services/orders", {
    body: {
      serviceId: "no-such-service",
      name: "مشتری آزمایشی",
      phone: "09151112233",
      subject: "موضوع تست",
      description: "شرح کامل درخواست آزمایشی برای بررسی",
    },
  });
  assert.equal(badService.status, 400);
  assert.equal(badService.json.error, "invalid_service");

  const badPhone = await request("POST", "/api/services/orders", {
    body: {
      serviceId: "service-contract-review",
      name: "مشتری آزمایشی",
      phone: "12345",
      subject: "موضوع تست",
      description: "شرح کامل درخواست آزمایشی برای بررسی",
    },
  });
  assert.equal(badPhone.status, 400);
  assert.equal(badPhone.json.error, "invalid_phone");

  const shortDescription = await request("POST", "/api/services/orders", {
    body: {
      serviceId: "service-contract-review",
      name: "مشتری آزمایشی",
      phone: "09151112233",
      subject: "موضوع تست",
      description: "کوتاه",
    },
  });
  assert.equal(shortDescription.status, 400);
  assert.equal(shortDescription.json.error, "invalid_description");

  /* ---------- ثبت سفارش با قیمت ثابت (وضعیت برآورد قیمت) ---------- */

  const createA = await request("POST", "/api/services/orders", {
    body: {
      serviceId: "service-contract-review",
      name: "مشتری اول",
      phone: "۰۹۱۵۱۱۱۲۲۳۳",
      email: "buyer@example.com",
      subject: "بررسی قرارداد خرید",
      description: "قرارداد خرید خودرو را پیش از امضا می‌خواهم بررسی کنید.",
    },
  });
  assert.equal(createA.status, 200);
  assert.equal(createA.json.ok, true);
  assert.match(createA.json.code, /^SV-[A-Z0-9]{6}$/);
  const codeA = createA.json.code;
  const tokenA = createA.json.accessToken;
  assert.ok(tokenA && tokenA.length > 20);
  assert.equal(createA.json.order.status, "quoted");
  assert.equal(createA.json.order.estimate.amount, 500000);
  assert.equal(createA.json.order.buyer.phone, "0915•••2233");
  assert.equal(createA.json.order.availableActions.acceptQuote, true);

  /* ---------- ثبت سفارش بدون قیمت (نیازمند برآورد دفتر) ---------- */

  const createB = await request("POST", "/api/services/orders", {
    body: {
      serviceId: "service-property-contract-review",
      name: "مشتری دوم",
      phone: "09150000001",
      subject: "بررسی قرارداد ملکی",
      description: "قرارداد اجاره ملک را نیاز به بررسی دارم و سند هم پیوست می‌شود.",
    },
  });
  assert.equal(createB.status, 200);
  const codeB = createB.json.code;
  const tokenB = createB.json.accessToken;
  assert.equal(createB.json.order.status, "new");
  assert.equal(createB.json.order.estimate, null);
  assert.equal(createB.json.order.availableActions.acceptQuote, false);
  assert.equal(createB.json.order.availableActions.cancel, true);

  /* ---------- داده‌ی خصوصی بیرون از وب ---------- */

  const ordersFile = path.join(fixture.dataDir, "services", "orders.json");
  assert.ok(fs.existsSync(ordersFile), "فایل سفارش‌ها باید در پوشه‌ی خصوصی ساخته شود");
  assert.ok(fs.readFileSync(ordersFile, "utf8").includes(codeA));
  const staticOrders = await fetch(baseUrl + "/data/services/orders.json");
  assert.equal(staticOrders.status, 404, "داده‌ی سفارش‌ها نباید از مسیر استاتیک سرو شود");

  /* ---------- کنترل مالکیت مشتری ---------- */

  const wrongPhone = await request("POST", "/api/services/orders/" + codeA + "/access", {
    body: { phone: "09150000000" },
  });
  assert.equal(wrongPhone.status, 404);

  const accessA = await request("POST", "/api/services/orders/" + codeA + "/access", {
    body: { phone: "09151112233" },
  });
  assert.equal(accessA.status, 200);
  assert.equal(accessA.json.code, codeA);
  assert.equal(accessA.json.order.buyer.name, "مشتری اول");

  const noToken = await request("GET", "/api/services/orders/" + codeA);
  assert.equal(noToken.status, 401);
  assert.equal(noToken.json.error, "invalid_token");

  const wrongOrderToken = await request("GET", "/api/services/orders/" + codeB + "?token=" + encodeURIComponent(tokenA));
  assert.equal(wrongOrderToken.status, 403);
  assert.equal(wrongOrderToken.json.error, "forbidden");

  const withToken = await request("GET", "/api/services/orders/" + codeA + "?token=" + encodeURIComponent(tokenA));
  assert.equal(withToken.status, 200);
  assert.equal(withToken.json.order.code, codeA);
  assert.equal(withToken.json.order.documents.length, 0);

  /* ---------- بارگذاری مدارک در فضای خصوصی ---------- */

  const badFile = await request("POST", "/api/services/orders/" + codeA + "/documents", {
    body: { token: tokenA, name: "virus.exe", dataBase64: Buffer.from("MZ test").toString("base64") },
  });
  assert.equal(badFile.status, 400);
  assert.equal(badFile.json.error, "invalid_file");

  const fakePdf = await request("POST", "/api/services/orders/" + codeA + "/documents", {
    body: { token: tokenA, name: "fake.pdf", dataBase64: Buffer.from("not a pdf at all").toString("base64") },
  });
  assert.equal(fakePdf.status, 400);
  assert.equal(fakePdf.json.error, "invalid_file");

  const upload = await request("POST", "/api/services/orders/" + codeA + "/documents", {
    body: { token: tokenA, name: "قرارداد خرید.pdf", type: "application/pdf", dataBase64: PDF_BASE64 },
  });
  assert.equal(upload.status, 200);
  assert.equal(upload.json.document.kind, "customer");
  assert.match(upload.json.document.id, /^[a-f0-9]{16}$/);
  assert.equal(upload.json.order.documents.length, 1);
  const docId = upload.json.document.id;
  const storedDir = path.join(fixture.dataDir, "services", "files", codeA);
  assert.deepEqual(fs.readdirSync(storedDir), [docId + ".pdf"]);
  assert.equal(fs.readFileSync(path.join(storedDir, docId + ".pdf")).length, PDF_SAMPLE.length);

  const storedFile = await fetch(baseUrl + "/data/services/files/" + codeA + "/" + docId + ".pdf");
  assert.equal(storedFile.status, 404, "فایل مدارک نباید مستقیم از مسیر استاتیک سرو شود");

  /* ---------- لینک دانلود زمان‌دار ---------- */

  const orderWithLink = await request("GET", "/api/services/orders/" + codeA + "?token=" + encodeURIComponent(tokenA));
  const downloadUrl = orderWithLink.json.order.documents[0].downloadUrl;
  assert.ok(downloadUrl.startsWith("/api/services/download?token="));
  assert.equal(orderWithLink.json.order.documents[0].expiresInMinutes, 15);

  const download = await fetch(baseUrl + downloadUrl);
  assert.equal(download.status, 200);
  assert.match(download.headers.get("content-disposition") || "", /attachment/);
  assert.equal(download.headers.get("x-content-type-options"), "nosniff");
  const downloaded = Buffer.from(await download.arrayBuffer());
  assert.deepEqual(downloaded, PDF_SAMPLE);

  const tampered = await fetch(baseUrl + downloadUrl + "x");
  assert.equal(tampered.status, 403);

  /* ---------- پیام مشتری ---------- */

  const message = await request("POST", "/api/services/orders/" + codeA + "/messages", {
    body: { token: tokenA, text: "سلام، مدرک قرارداد بارگذاری شد." },
  });
  assert.equal(message.status, 200);
  assert.equal(message.json.order.messages.length, 1);
  assert.equal(message.json.order.messages[0].author, "customer");
  assert.equal(message.json.order.messages[0].authorLabel, "شما");

  const emptyMessage = await request("POST", "/api/services/orders/" + codeA + "/messages", {
    body: { token: tokenA, text: "   " },
  });
  assert.equal(emptyMessage.status, 400);

  /* ---------- پذیرش برآورد قیمت توسط مشتری ---------- */

  const acceptQuote = await request("POST", "/api/services/orders/" + codeA + "/actions", {
    body: { token: tokenA, action: "accept_quote" },
  });
  assert.equal(acceptQuote.status, 200);
  assert.equal(acceptQuote.json.order.status, "in_progress");

  const cancelInProgress = await request("POST", "/api/services/orders/" + codeA + "/actions", {
    body: { token: tokenA, action: "cancel" },
  });
  assert.equal(cancelInProgress.status, 409);
  assert.equal(cancelInProgress.json.error, "bad_state");

  const customerAdmin = await request("GET", "/api/admin/service-orders", { token: tokenA });
  assert.equal(customerAdmin.status, 401, "توکن مشتری نباید به پنل مدیریت دسترسی بدهد");

  /* ---------- پنل مدیریت: احراز هویت، نقش‌ها و CSRF ---------- */

  const adminNoSession = await request("GET", "/api/admin/service-orders");
  assert.equal(adminNoSession.status, 401);

  const adminLogin = await login("admin", "AdminStrong!1234");
  assert.equal(adminLogin.status, 200);
  const adminCookie = cookieOf(adminLogin);
  const adminCsrf = adminLogin.json.csrfToken;

  const createEditor = await request("POST", "/api/admin/users", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { username: "editor-svc", password: "EditorStrong!1234", role: "editor" },
  });
  assert.equal(createEditor.status, 201);
  const editorLogin = await login("editor-svc", "EditorStrong!1234");
  const editorCookie = cookieOf(editorLogin);
  const editorCsrf = editorLogin.json.csrfToken;

  const editorList = await request("GET", "/api/admin/service-orders", { cookie: editorCookie });
  assert.equal(editorList.status, 200, "نقش ویرایشگر اجازه‌ی مشاهده‌ی سفارش‌ها را دارد");

  const editorQuote = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { action: "quote", amount: 1000, currency: "IRT" },
  });
  assert.equal(editorQuote.status, 403, "ویرایشگر اجازه‌ی تغییر سفارش خدمات را ندارد");
  assert.equal(editorQuote.json.error, "forbidden");

  const noCsrfQuote = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: adminCookie,
    body: { action: "quote", amount: 12000000, currency: "IRR" },
  });
  assert.equal(noCsrfQuote.status, 403);
  assert.equal(noCsrfQuote.json.error, "csrf_failed");

  /* ---------- فهرست و جزئیات سفارش‌ها در پنل مدیریت ---------- */

  const adminList = await request("GET", "/api/admin/service-orders", { cookie: adminCookie });
  assert.equal(adminList.status, 200);
  const rowA = adminList.json.items.find((row) => row.code === codeA);
  const rowB = adminList.json.items.find((row) => row.code === codeB);
  assert.ok(rowA && rowB);
  assert.equal(rowA.buyerName, "مشتری اول");
  assert.equal(rowA.buyerPhone, "09151112233", "پنل مدیریت شماره‌ی کامل مالک سفارش را می‌بیند");
  assert.equal(rowA.documentsCount, 1);
  assert.equal(rowA.messagesCount, 1);

  const adminDetail = await request("GET", "/api/admin/service-orders/" + codeA, { cookie: adminCookie });
  assert.equal(adminDetail.status, 200);
  assert.equal(adminDetail.json.order.buyer.phone, "09151112233");
  assert.equal(adminDetail.json.order.buyer.email, "buyer@example.com");
  assert.equal(adminDetail.json.order.documents.length, 1);
  assert.equal(adminDetail.json.order.documents[0].uploadedByLabel, "مشتری");
  const adminDownload = await fetch(baseUrl + adminDetail.json.order.documents[0].downloadUrl);
  assert.equal(adminDownload.status, 200);
  assert.deepEqual(Buffer.from(await adminDownload.arrayBuffer()), PDF_SAMPLE);

  /* ---------- اعلام برآورد قیمت، تأیید مشتری و ارجاع به کارشناس ---------- */

  const quote = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "quote", amount: 12000000, currency: "IRR", note: "برآورد پس از بررسی اولیه" },
  });
  assert.equal(quote.status, 200);
  assert.equal(quote.json.order.status, "quoted");
  assert.equal(quote.json.order.estimate.amount, 12000000);
  assert.equal(quote.json.order.estimate.currency, "IRR");
  assert.equal(quote.json.order.estimate.source, "quote");

  const quoteVisible = await request("GET", "/api/services/orders/" + codeB + "?token=" + encodeURIComponent(tokenB));
  assert.equal(quoteVisible.status, 200);
  assert.equal(quoteVisible.json.order.estimate.amount, 12000000);
  assert.equal(quoteVisible.json.order.availableActions.acceptQuote, true);

  const acceptB = await request("POST", "/api/services/orders/" + codeB + "/actions", {
    body: { token: tokenB, action: "accept_quote" },
  });
  assert.equal(acceptB.status, 200);
  assert.equal(acceptB.json.order.status, "in_progress");

  const assign = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: {
      action: "assign",
      expertName: "کارشناس آزمایشی",
      expertContact: "داخلی ۱۲",
      expertNote: "بررسی سند مالکیت",
    },
  });
  assert.equal(assign.status, 200);
  assert.equal(assign.json.order.expert.name, "کارشناس آزمایشی");

  const assignedView = await request("GET", "/api/services/orders/" + codeB + "?token=" + encodeURIComponent(tokenB));
  assert.equal(assignedView.json.order.expert.name, "کارشناس آزمایشی");
  assert.equal(assignedView.json.order.expert.note, "بررسی سند مالکیت");

  /* ---------- درخواست مدارک تکمیلی و بارگذاری مشتری ---------- */

  const requestDocs = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "request_documents", note: "لطفاً تصویر سند مالکیت را بارگذاری کنید." },
  });
  assert.equal(requestDocs.status, 200);
  assert.equal(requestDocs.json.order.status, "awaiting_documents");

  const docsRequestedView = await request("GET", "/api/services/orders/" + codeB + "?token=" + encodeURIComponent(tokenB));
  assert.equal(docsRequestedView.json.order.status, "awaiting_documents");
  assert.ok(
    docsRequestedView.json.order.messages.some(
      (msg) => msg.author === "office" && msg.text.includes("سند مالکیت")
    ),
    "درخواست مدارک باید به‌عنوان پیام دفتر ثبت شود"
  );

  const uploadB = await request("POST", "/api/services/orders/" + codeB + "/documents", {
    body: { token: tokenB, name: "سند مالکیت.pdf", dataBase64: PDF_BASE64 },
  });
  assert.equal(uploadB.status, 200);
  assert.equal(uploadB.json.order.status, "awaiting_documents");
  assert.equal(uploadB.json.order.documents.length, 1);

  /* ---------- بارگذاری نتیجه و تحویل به مشتری ---------- */

  const deliverTooSoon = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "deliver", note: "بدون فایل نتیجه" },
  });
  assert.equal(deliverTooSoon.status, 409);
  assert.equal(deliverTooSoon.json.error, "result_required");

  const uploadResult = await request("POST", "/api/admin/service-orders/" + codeB + "/documents", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { name: "گزارش نهایی.pdf", type: "application/pdf", dataBase64: PDF_BASE64 },
  });
  assert.equal(uploadResult.status, 200);
  assert.equal(uploadResult.json.document.kind, "result");
  assert.equal(uploadResult.json.order.documents.length, 2);
  assert.equal(uploadResult.json.order.documents[1].uploadedByLabel, "دفتر");

  const deliver = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "deliver", note: "گزارش نهایی آماده و تحویل شد." },
  });
  assert.equal(deliver.status, 200);
  assert.equal(deliver.json.order.status, "delivered");
  assert.ok(deliver.json.order.deliveredAt);

  const deliveredView = await request("GET", "/api/services/orders/" + codeB + "?token=" + encodeURIComponent(tokenB));
  assert.equal(deliveredView.json.order.status, "delivered");
  assert.equal(deliveredView.json.order.availableActions.confirmDelivery, true);
  const resultDoc = deliveredView.json.order.documents.find((doc) => doc.kind === "result");
  assert.ok(resultDoc, "نتیجه‌ی کار باید در سفارش مشتری دیده شود");
  const resultDownload = await fetch(baseUrl + resultDoc.downloadUrl);
  assert.equal(resultDownload.status, 200);
  assert.deepEqual(Buffer.from(await resultDownload.arrayBuffer()), PDF_SAMPLE);

  const confirm = await request("POST", "/api/services/orders/" + codeB + "/actions", {
    body: { token: tokenB, action: "confirm_delivery" },
  });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.json.order.status, "completed");

  const officeMessage = await request("POST", "/api/admin/service-orders/" + codeB, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "message", text: "از همکاری شما سپاسگزاریم." },
  });
  assert.equal(officeMessage.status, 200);
  assert.ok(officeMessage.json.order.messages.some((msg) => msg.author === "office" && msg.text.includes("سپاسگزاریم")));

  /* ---------- لغو سفارش توسط مشتری ---------- */

  const createC = await request("POST", "/api/services/orders", {
    body: {
      serviceId: "service-contract-review",
      name: "مشتری سوم",
      phone: "09150000003",
      subject: "بررسی قرارداد اجاره",
      description: "قرارداد اجاره را نیاز به بررسی دارم؛ هنوز تصمیم نگرفته‌ام.",
    },
  });
  assert.equal(createC.status, 200);
  const codeC = createC.json.code;
  const tokenC = createC.json.accessToken;

  const cancelC = await request("POST", "/api/services/orders/" + codeC + "/actions", {
    body: { token: tokenC, action: "cancel", note: "انصراف از درخواست" },
  });
  assert.equal(cancelC.status, 200);
  assert.equal(cancelC.json.order.status, "cancelled");

  const messageAfterCancel = await request("POST", "/api/services/orders/" + codeC + "/messages", {
    body: { token: tokenC, text: "پیام پس از لغو" },
  });
  assert.equal(messageAfterCancel.status, 409);
  assert.equal(messageAfterCancel.json.error, "bad_state");

  /* ---------- سفارش‌های هر مشتری (بر پایه‌ی شماره‌ی تماس) ---------- */

  const mine = await request("POST", "/api/services/my", { body: { phone: "09151112233" } });
  assert.equal(mine.status, 200);
  assert.equal(mine.json.orders.length, 1);
  assert.equal(mine.json.orders[0].code, codeA);

  const mineOther = await request("POST", "/api/services/my", { body: { phone: "09150000001" } });
  assert.equal(mineOther.status, 200);
  assert.equal(mineOther.json.orders.length, 1);
  assert.equal(mineOther.json.orders[0].code, codeB);
  assert.equal(mineOther.json.orders[0].hasResult, true);

  /* ---------- صفحه‌ی عمومی خدمات ---------- */

  const page = await fetch(baseUrl + "/shop-services.html");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /سفارش خدمات حقوقی/);
  assert.match(page.headers.get("x-robots-tag") || "", /noindex/);
  const script = await fetch(baseUrl + "/assets/js/services.js");
  assert.equal(script.status, 200);

  /* ---------- لاگ مدیریت بدون افشای محتوای مدارک ---------- */

  const audit = await request("GET", "/api/admin/audit", { cookie: adminCookie });
  assert.equal(audit.status, 200);
  assert.ok(audit.json.entries.some((entry) => entry.action === "service.order.quote"));
  assert.ok(audit.json.entries.some((entry) => entry.action === "service.order.deliver"));
  assert.ok(!audit.text.includes("برآورد پس از بررسی اولیه"), "متن یادداشت برآورد نباید در لاگ ذخیره شود");
});
