"use strict";
/**
 * تست‌های یکپارچه‌ی سرور اختصاصی و پنل مدیریت (بدون وابستگی بیرونی).
 * سرور واقعی را با پوشه‌های موقت داده و محتوا اجرا می‌کند و HTTP را می‌آزماید.
 * اجرا: node --test tests/platform.test.cjs
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPO = path.resolve(__dirname, "..");
const SERVER = path.join(REPO, "server.js");

function samplePost(slug, overrides) {
  return Object.assign(
    {
      slug,
      title: "حق حبس — ماده ۲۸۸",
      metaDescription: "ماده ۲۸۸ قانون مدنی درباره حق حبس؛ مفاد و نکته‌های عملی این ماده به زبان ساده.",
      keywords: "ماده ۲۸۸ قانون مدنی, حق حبس, وکیل مشهد",
      articleText: "مفاد ماده ۲۸۸ قانون مدنی درباره حق حبس است و شرایط و آثار آن را روشن می‌کند.",
      simple: [
        "ماده ۲۸۸ قانون مدنی به موضوع حق حبس پرداخته است و متن قانون باید با دقت خوانده شود.",
        "در عمل باید شرایط و مستندات مربوط به حق حبس آماده شود و نتیجه به دادگاه بستگی دارد.",
      ],
      exampleTitle: "یک نمونه درباره حق حبس",
      exampleText: "در یک پرونده فرضی درباره حق حبس، طرفین با استناد به ماده ۲۸۸ قانون مدنی اختلاف خود را مطرح کردند و بررسی اسناد نشان داد نتیجه به مستندات بستگی دارد.",
      points: [
        "متن ماده ۲۸۸ قانون مدنی را با مدارک پرونده بسنجید.",
        "برای بررسی پرونده درباره حق حبس با وکیل مشورت کنید.",
      ],
      faq: [
        { q: "ماده ۲۸۸ درباره چیست؟", a: "این ماده درباره حق حبس است و شرایط و آثار آن را بیان می‌کند." },
        { q: "آیا نتیجه همه پرونده‌ها یکسان است؟", a: "خیر؛ نتیجه به شرایط و مستندات هر پرونده بستگی دارد." },
      ],
      cardSummary: "ماده ۲۸۸ قانون مدنی درباره حق حبس؛ شرایط و نکته‌های عملی.",
      imageCaption: "حق حبس",
      law: "قانون مدنی",
      article: "ماده ۲۸۸",
      topic: "حق حبس",
      category: "hoghoghi",
      publishDate: "2026-12-20",
    },
    overrides || {}
  );
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function buildFixture() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-platform-"));
  const dataDir = path.join(temp, "data");
  const contentRoot = path.join(temp, "content");

  write(path.join(dataDir, "shop", "storefront.json"), JSON.stringify({ items: {} }, null, 2));
  write(
    path.join(dataDir, "shop", "orders.json"),
    JSON.stringify(
      {
        orders: {
          ORDER1: {
            code: "ORDER1",
            status: "paid",
            totalIRR: 1200000,
            currency: "IRR",
            gateway: "zarinpal",
            refId: "REF-1",
            createdAt: "2026-01-02T10:00:00.000Z",
            paidAt: "2026-01-02T10:01:00.000Z",
            buyer: { name: "خریدار تست", phone: "09150000000", email: "test@example.com" },
            items: [{ id: "contract-test", title: "قرارداد نمونه", amountIRR: 1200000 }],
          },
        },
      },
      null,
      2
    )
  );
  write(path.join(dataDir, "shop", "secret.key"), "DO-NOT-INCLUDE-THIS-SECRET");

  const post1 = samplePost("qm-1082");
  const post2 = samplePost("qma-674", {
    title: "خیانت در امانت — ماده ۶۷۴",
    law: "قانون مجازات اسلامی",
    article: "ماده ۶۷۴",
    topic: "خیانت در امانت",
    category: "keifari",
    publishDate: "2026-12-21",
    metaDescription: "ماده ۶۷۴ قانون مجازات اسلامی درباره خیانت در امانت؛ مجازات و راه شکایت.",
  });
  write(path.join(contentRoot, "tools", "daily-posts", "posts", "qm-1082.json"), JSON.stringify(post1, null, 2));
  write(path.join(contentRoot, "tools", "daily-posts", "posts", "qma-674.json"), JSON.stringify(post2, null, 2));
  write(path.join(contentRoot, "ghanoon", "qm-1082.html"), "<!doctype html><title>صفحه تست</title><p>ok</p>");
  write(path.join(contentRoot, "ghanoon", "qma-674.html"), "<!doctype html><title>صفحه تست ۲</title><p>ok</p>");

  write(
    path.join(contentRoot, "tools", "agent", "rebuild-pages.mjs"),
    [
      'import fs from "node:fs";',
      'const slug = process.argv[2] || "all";',
      'fs.writeFileSync("rebuilt.txt", slug);',
      'console.log("rebuilt:" + slug);',
      'if (process.env.STUB_FAIL === "1") process.exit(2);',
    ].join("\n")
  );
  write(
    path.join(contentRoot, "index.html"),
    '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>صفحه اصلی تست</title><meta name="description" content="توضیح اصلی صفحه تست برای بررسی"><link rel="canonical" href="https://vakkil.ir/"></head><body>ok</body></html>'
  );
  write(
    path.join(contentRoot, "about.html"),
    '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>درباره وکیل تست</title><meta name="description" content="توضیح صفحه درباره برای بررسی پنل"><link rel="canonical" href="https://vakkil.ir/about.html"></head><body>ok</body></html>'
  );

  return { temp, dataDir, contentRoot };
}

function cookieOf(response) {
  const raw = typeof response.headers.getSetCookie === "function"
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

test("پلتفرم اختصاصی: احراز هویت، محتوا، فروشگاه، پشتیبان و امنیت", async (t) => {
  const fixture = buildFixture();
  const port = 18000 + Math.floor(Math.random() * 2000);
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
  child.stdout.on("data", (chunk) => { logs += String(chunk); });
  child.stderr.on("data", (chunk) => { logs += String(chunk); });

  t.after(() => {
    try { child.kill("SIGKILL"); } catch (error) { /* already gone */ }
    try { fs.rmSync(fixture.temp, { recursive: true, force: true }); } catch (error) { /* ignore */ }
  });

  await waitForServer(baseUrl);

  let adminCookie = "";
  let adminCsrf = "";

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
    try { json = JSON.parse(text); } catch (error) { json = null; }
    return { status: response.status, headers: response.headers, text, json };
  }

  async function login(username, password) {
    return request("POST", "/api/admin/auth/login", { body: { username, password } });
  }

  /* ---------- سرو صفحه‌ی پنل و امنیت پایه ---------- */

  const adminPage = await fetch(baseUrl + "/admin.html");
  assert.equal(adminPage.status, 200);
  const adminHtml = await adminPage.text();
  assert.match(adminHtml, /پنل مدیریت/);
  assert.equal(adminPage.headers.get("x-frame-options"), "DENY");
  assert.match(adminPage.headers.get("x-robots-tag") || "", /noindex/);

  const adminRedirect = await fetch(baseUrl + "/admin", { redirect: "manual" });
  assert.equal(adminRedirect.status, 302);
  assert.equal(adminRedirect.headers.get("location"), "/admin.html");

  const noSession = await request("GET", "/api/admin/session");
  assert.equal(noSession.status, 401);
  assert.equal(noSession.json.configured, true);

  /* ---------- ورود ---------- */

  const badLogin = await login("admin", "WrongPassword!");
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.json.error, "invalid_credentials");

  const goodLogin = await login("admin", "AdminStrong!1234");
  assert.equal(goodLogin.status, 200);
  assert.equal(goodLogin.json.ok, true);
  assert.equal(goodLogin.json.user.username, "admin");
  assert.equal(goodLogin.json.user.role, "admin");
  assert.ok(goodLogin.json.csrfToken.length > 10);
  adminCookie = cookieOf(goodLogin);
  adminCsrf = goodLogin.json.csrfToken;
  const rawSetCookie = typeof goodLogin.headers.getSetCookie === "function"
    ? goodLogin.headers.getSetCookie()[0]
    : goodLogin.headers.get("set-cookie");
  assert.match(rawSetCookie, /HttpOnly/);
  assert.match(rawSetCookie, /SameSite=Strict/);

  const session = await request("GET", "/api/admin/session", { cookie: adminCookie });
  assert.equal(session.status, 200);
  assert.equal(session.json.user.role, "admin");
  assert.equal(session.json.csrfToken, adminCsrf);

  /* ---------- CSRF ---------- */

  const noCsrf = await request("POST", "/api/admin/users", {
    cookie: adminCookie,
    body: { username: "editor1", password: "EditorPass!1234", role: "editor" },
  });
  assert.equal(noCsrf.status, 403);
  assert.equal(noCsrf.json.error, "csrf_failed");

  const createEditor = await request("POST", "/api/admin/users", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { username: "editor1", password: "EditorPass!1234", role: "editor" },
  });
  assert.equal(createEditor.status, 201);
  assert.equal(createEditor.json.user.role, "editor");

  const usersList = await request("GET", "/api/admin/users", { cookie: adminCookie });
  assert.equal(usersList.status, 200);
  assert.ok(usersList.json.items.some((u) => u.username === "editor1"));
  assert.ok(!JSON.stringify(usersList.json).includes("scrypt$"), "هش رمز نباید برگردد");

  /* ---------- نقش ویرایشگر ---------- */

  const editorLogin = await login("editor1", "EditorPass!1234");
  assert.equal(editorLogin.status, 200);
  const editorCookie = cookieOf(editorLogin);
  const editorCsrf = editorLogin.json.csrfToken;

  const editorPosts = await request("GET", "/api/admin/content/posts", { cookie: editorCookie });
  assert.equal(editorPosts.status, 200);

  const editorUsers = await request("POST", "/api/admin/users", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { username: "hacker1", password: "HackerPass!1234", role: "admin" },
  });
  assert.equal(editorUsers.status, 403);
  assert.equal(editorUsers.json.error, "forbidden");

  const editorProduct = await request("PUT", "/api/admin/products/anything", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { published: false },
  });
  assert.equal(editorProduct.status, 403);

  const editorBackup = await request("GET", "/api/admin/backup", { cookie: editorCookie });
  assert.equal(editorBackup.status, 403);

  const editorAudit = await request("GET", "/api/admin/audit", { cookie: editorCookie });
  assert.equal(editorAudit.status, 403);

  /* ---------- فهرست، جستجو، ویرایش و ایجاد ماده ---------- */

  const listAll = await request("GET", "/api/admin/content/posts?limit=25", { cookie: editorCookie });
  assert.equal(listAll.status, 200);
  assert.equal(listAll.json.total, 2);
  assert.equal(listAll.json.items.length, 2);

  const listSearch = await request("GET", "/api/admin/content/posts?q=" + encodeURIComponent("حق حبس"), { cookie: editorCookie });
  assert.equal(listSearch.status, 200);
  assert.equal(listSearch.json.total, 1);
  assert.equal(listSearch.json.items[0].slug, "qm-1082");

  const listCategory = await request("GET", "/api/admin/content/posts?category=keifari", { cookie: editorCookie });
  assert.equal(listCategory.status, 200);
  assert.equal(listCategory.json.total, 1);
  assert.equal(listCategory.json.items[0].slug, "qma-674");

  const pageOne = await request("GET", "/api/admin/content/posts?limit=1&page=1", { cookie: editorCookie });
  assert.equal(pageOne.status, 200);
  assert.equal(pageOne.json.pages, 2);
  assert.equal(pageOne.json.items.length, 1);

  const postDetail = await request("GET", "/api/admin/content/posts/qm-1082", { cookie: editorCookie });
  assert.equal(postDetail.status, 200);
  assert.equal(postDetail.json.post.slug, "qm-1082");
  assert.equal(postDetail.json.hasPage, true);

  const savePost = await request("PUT", "/api/admin/content/posts/qm-1082", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: Object.assign({}, postDetail.json.post, { title: "عنوان تازه ماده ۲۸۸" }),
  });
  assert.equal(savePost.status, 200);
  assert.equal(savePost.json.post.title, "عنوان تازه ماده ۲۸۸");
  const savedOnDisk = JSON.parse(fs.readFileSync(path.join(fixture.contentRoot, "tools", "daily-posts", "posts", "qm-1082.json"), "utf8"));
  assert.equal(savedOnDisk.title, "عنوان تازه ماده ۲۸۸");

  const invalidSave = await request("PUT", "/api/admin/content/posts/qm-1082", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: Object.assign({}, postDetail.json.post, { simple: ["فقط یک مورد"] }),
  });
  assert.equal(invalidSave.status, 400);
  assert.equal(invalidSave.json.error, "validation_error");

  const createPost = await request("POST", "/api/admin/content/posts", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: samplePost("test-new-post", { title: "ماده تازه آزمایشی", publishDate: "2026-12-22" }),
  });
  assert.equal(createPost.status, 201);
  assert.equal(createPost.json.post.slug, "test-new-post");
  assert.ok(fs.existsSync(path.join(fixture.contentRoot, "tools", "daily-posts", "posts", "test-new-post.json")));

  const duplicatePost = await request("POST", "/api/admin/content/posts", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: samplePost("test-new-post"),
  });
  assert.equal(duplicatePost.status, 409);

  const badSlug = await request("POST", "/api/admin/content/posts", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: samplePost("Bad Slug!"),
  });
  assert.equal(badSlug.status, 400);

  /* ---------- ابزارهای ساخت ---------- */

  const tasks = await request("GET", "/api/admin/content/tasks", { cookie: editorCookie });
  assert.equal(tasks.status, 200);
  assert.ok(tasks.json.items.some((task) => task.id === "rebuild-pages" && task.acceptsSlug));

  const runRebuild = await request("POST", "/api/admin/content/tasks/rebuild-pages/run", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { slug: "qm-1082" },
  });
  assert.equal(runRebuild.status, 200);
  assert.equal(runRebuild.json.ok, true);
  assert.match(runRebuild.json.stdout, /rebuilt:qm-1082/);
  assert.equal(fs.readFileSync(path.join(fixture.contentRoot, "rebuilt.txt"), "utf8"), "qm-1082");

  const runInvalidSlug = await request("POST", "/api/admin/content/tasks/rebuild-pages/run", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { slug: "../bad" },
  });
  assert.equal(runInvalidSlug.status, 400);

  const runUnknown = await request("POST", "/api/admin/content/tasks/no-such-task/run", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: {},
  });
  assert.equal(runUnknown.status, 404);

  const runMissing = await request("POST", "/api/admin/content/tasks/build-laws/run", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: {},
  });
  assert.equal(runMissing.status, 503);

  /* ---------- صفحه‌ها و سئو ---------- */

  const pages = await request("GET", "/api/admin/content/pages", { cookie: editorCookie });
  assert.equal(pages.status, 200);
  assert.ok(pages.json.items.some((p) => p.name === "index.html"));
  assert.equal(pages.json.stats.pages, 2);
  assert.equal(pages.json.stats.missingDescription, 0);

  const savePage = await request("PUT", "/api/admin/content/pages/index.html", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { title: "عنوان تازه صفحه اصلی", description: "توضیح تازه‌ی متای صفحه‌ی اصلی برای آزمون پنل." },
  });
  assert.equal(savePage.status, 200);
  const changedPage = fs.readFileSync(path.join(fixture.contentRoot, "index.html"), "utf8");
  assert.match(changedPage, /<title>عنوان تازه صفحه اصلی<\/title>/);
  assert.match(changedPage, /content="توضیح تازه‌ی متای صفحه‌ی اصلی برای آزمون پنل\."/);

  const badPage = await request("PUT", "/api/admin/content/pages/admin.html", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { title: "عنوان", description: "توضیح کافی برای آزمون صفحه." },
  });
  assert.equal(badPage.status, 400);

  /* ---------- داشبورد، فروشگاه، موجودیت‌ها ---------- */

  const overview = await request("GET", "/api/admin/overview", { cookie: adminCookie });
  assert.equal(overview.status, 200);
  assert.equal(overview.json.content.posts, 3);
  assert.equal(overview.json.system.authConfigured, true);
  assert.equal(overview.json.system.dataWritable, true);
  assert.equal(overview.json.sales.revenueIRR, 1200000);

  const products = await request("GET", "/api/admin/products", { cookie: adminCookie });
  assert.equal(products.status, 200);
  assert.ok(Array.isArray(products.json.items));

  const payments = await request("GET", "/api/admin/payments", { cookie: adminCookie });
  assert.equal(payments.status, 200);
  assert.equal(payments.json.items.length, 1);
  assert.equal(payments.json.items[0].code, "ORDER1");

  const refund = await request("POST", "/api/admin/payments/ORDER1", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "refund" },
  });
  assert.equal(refund.status, 200);
  const paymentsAfter = await request("GET", "/api/admin/payments", { cookie: adminCookie });
  assert.equal(paymentsAfter.json.items[0].status, "refunded");

  const createCategory = await request("POST", "/api/admin/categories", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { title: "دسته‌ی آزمایشی", status: "active" },
  });
  assert.equal(createCategory.status, 200);
  assert.ok(createCategory.json.record.id);

  const categories = await request("GET", "/api/admin/categories", { cookie: adminCookie });
  assert.equal(categories.json.items.length, 1);

  const editorCategory = await request("POST", "/api/admin/categories", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { title: "دسته غیرمجاز" },
  });
  assert.equal(editorCategory.status, 403);

  /* ---------- لاگ و پشتیبان ---------- */

  const audit = await request("GET", "/api/admin/audit", { cookie: adminCookie });
  assert.equal(audit.status, 200);
  const auditText = audit.text;
  assert.ok(audit.json.entries.some((entry) => entry.action === "login_failed"));
  assert.ok(audit.json.entries.some((entry) => entry.action === "login_success"));
  assert.ok(!auditText.includes("WrongPassword!"));
  assert.ok(!auditText.includes("AdminStrong!1234"));

  const backup = await request("GET", "/api/admin/backup", { cookie: adminCookie });
  assert.equal(backup.status, 200);
  assert.equal(backup.json.format, "vk-backup");
  assert.equal(backup.json.version, 1);
  assert.ok(backup.json.admin.entities.categories.length >= 1);
  assert.equal(backup.json.shop.orders.orders.ORDER1.status, "refunded");
  assert.ok(!backup.text.includes("DO-NOT-INCLUDE-THIS-SECRET"), "کلید خصوصی نباید در پشتیبان باشد");
  assert.ok(!backup.text.includes("scrypt$"), "هش رمز نباید در پشتیبان باشد");

  const restoreBadConfirm = await request("POST", "/api/admin/backup/restore", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { confirm: "yes", bundle: backup.json },
  });
  assert.equal(restoreBadConfirm.status, 400);

  const restoreBadBundle = await request("POST", "/api/admin/backup/restore", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { confirm: "RESTORE", bundle: { format: "other" } },
  });
  assert.equal(restoreBadBundle.status, 400);

  const restoreBundle = JSON.parse(backup.text);
  restoreBundle.admin.entities.categories = [{ id: "categories-restored", title: "بازگردانی‌شده", status: "active" }];
  const restore = await request("POST", "/api/admin/backup/restore", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { confirm: "RESTORE", bundle: restoreBundle },
  });
  assert.equal(restore.status, 200);
  assert.equal(restore.json.ok, true);
  const categoriesRestored = await request("GET", "/api/admin/categories", { cookie: adminCookie });
  assert.equal(categoriesRestored.json.items[0].title, "بازگردانی‌شده");
  const backupsDir = path.join(fixture.dataDir, "admin", "backups");
  assert.ok(fs.readdirSync(backupsDir).some((name) => name.startsWith("before-restore-")));

  /* ---------- تغییر رمز و نشست ---------- */

  const wrongCurrent = await request("POST", "/api/admin/auth/password", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { currentPassword: "NotCurrent!123", newPassword: "EditorPass!5678" },
  });
  assert.equal(wrongCurrent.status, 400);
  assert.equal(wrongCurrent.json.error, "wrong_password");

  const weakPassword = await request("POST", "/api/admin/auth/password", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { currentPassword: "EditorPass!1234", newPassword: "short" },
  });
  assert.equal(weakPassword.status, 400);

  const changedPassword = await request("POST", "/api/admin/auth/password", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { currentPassword: "EditorPass!1234", newPassword: "EditorNewPass!5678" },
  });
  assert.equal(changedPassword.status, 200);
  const newEditorCookie = cookieOf(changedPassword);
  assert.ok(newEditorCookie.length > 10);

  const oldSession = await request("GET", "/api/admin/session", { cookie: editorCookie });
  assert.equal(oldSession.status, 401);
  const newSession = await request("GET", "/api/admin/session", { cookie: newEditorCookie });
  assert.equal(newSession.status, 200);

  /* ---------- محدودیت تلاش ورود ---------- */

  const createLockUser = await request("POST", "/api/admin/users", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { username: "lockuser", password: "LockUserPass!123", role: "support" },
  });
  assert.equal(createLockUser.status, 201);
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const failed = await login("lockuser", "WrongPass!12345");
    assert.ok(failed.status === 401 || failed.status === 429);
    if (attempt === 5) assert.equal(failed.status, 429);
  }
  const lockedCorrect = await login("lockuser", "LockUserPass!123");
  assert.equal(lockedCorrect.status, 429);
  assert.equal(lockedCorrect.json.error, "login_locked");

  /* ---------- حذف کاربر و محافظت از مدیر آخر ---------- */

  const selfDelete = await request("DELETE", "/api/admin/users/admin", { cookie: adminCookie, csrf: adminCsrf });
  assert.equal(selfDelete.status, 409);

  const demoteLastAdmin = await request("PUT", "/api/admin/users/admin", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { role: "editor" },
  });
  assert.equal(demoteLastAdmin.status, 409);

  /* ---------- توکن API و خروج ---------- */

  const tokenOverview = await request("GET", "/api/admin/overview", { token: "api-test-token-0123456789" });
  assert.equal(tokenOverview.status, 200);
  const tokenSession = await request("GET", "/api/admin/session", { token: "api-test-token-0123456789" });
  assert.equal(tokenSession.status, 200);
  assert.equal(tokenSession.json.via, "token");

  const badToken = await request("GET", "/api/admin/overview", { token: "wrong-token" });
  assert.equal(badToken.status, 401);

  const logout = await request("POST", "/api/admin/auth/logout", { cookie: adminCookie, csrf: adminCsrf });
  assert.equal(logout.status, 200);
  const logoutCookie = typeof logout.headers.getSetCookie === "function"
    ? logout.headers.getSetCookie()[0]
    : logout.headers.get("set-cookie");
  assert.match(logoutCookie, /Max-Age=0/);
});

test("قراردادساز مرحله‌ای: قالب، پیش‌نویس، خروجی Word و PDF و بازبینی تخصصی", async (t) => {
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
      ZARINPAL_MERCHANT_ID: "",
    }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => { logs += String(chunk); });
  child.stderr.on("data", (chunk) => { logs += String(chunk); });

  t.after(() => {
    try { child.kill("SIGKILL"); } catch (error) { /* already gone */ }
    try { fs.rmSync(fixture.temp, { recursive: true, force: true }); } catch (error) { /* ignore */ }
  });

  await waitForServer(baseUrl);

  async function request(method, route, options) {
    options = options || {};
    const headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    if (options.cookie) headers.Cookie = options.cookie;
    if (options.csrf) headers["X-CSRF-Token"] = options.csrf;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(baseUrl + route, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      redirect: "manual",
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch (error) { json = null; }
    return { status: response.status, headers: response.headers, text, json };
  }

  async function login(username, password) {
    return request("POST", "/api/admin/auth/login", { body: { username, password } });
  }

  const adminLogin = await login("admin", "AdminStrong!1234");
  assert.equal(adminLogin.status, 200);
  const adminCookie = cookieOf(adminLogin);
  const adminCsrf = adminLogin.json.csrfToken;

  const templateA = {
    id: "test-lease",
    title: "قرارداد اجاره‌ی آزمایشی",
    description: "قالب آزمایشی برای آزمون قراردادساز",
    active: true,
    intro: "این قرارداد در تاریخ تنظیم و بین طرفین منعقد شد.",
    fields: [
      { id: "full_name", label: "نام و نام خانوادگی", type: "text", step: "parties", required: true },
      { id: "national_id", label: "کد ملی", type: "text", step: "parties", required: false },
      { id: "property_address", label: "نشانی ملک", type: "textarea", step: "subject", required: true },
      { id: "delivery_date", label: "تاریخ تحویل", type: "text", step: "subject", required: false },
      { id: "deposit", label: "ودیعه (ریال)", type: "number", step: "subject", required: false },
      { id: "contract_type", label: "نوع قرارداد", type: "select", step: "subject", required: false, options: ["اجاره", "بیع"] },
      { id: "has_guarantee", label: "دارای ضمانت", type: "checkbox", step: "special", required: false },
    ],
    clauses: [
      { id: "clause_parties", title: "ماده ۱ — طرفین", text: "این قرارداد بین {{full_name}} با کد ملی {{national_id}} منعقد شد." },
      { id: "clause_subject", title: "ماده ۲ — موضوع", text: "موضوع قرارداد {{contract_type}} ملک به نشانی {{property_address}} است؛ تاریخ تحویل {{delivery_date}} و ودیعه {{deposit}} ریال می‌باشد." },
      { id: "clause_guarantee", title: "ماده ۳ — ضمانت", text: "ضمانت: {{has_guarantee}}\n\nشروط اختصاصی: {{special_terms}}" },
    ],
  };
  const templateB = {
    id: "test-sale",
    title: "قالب غیرفعال آزمایشی",
    active: false,
    fields: [{ id: "buyer", label: "خریدار", type: "text", step: "parties", required: false }],
    clauses: [{ id: "clause_buyer", title: "بند خریدار", text: "خریدار: {{buyer}}" }],
  };

  /* ---------- قالب‌ها در پنل مدیریت ---------- */

  const emptyTemplates = await request("GET", "/api/contracts/templates");
  assert.equal(emptyTemplates.status, 200);
  assert.equal(emptyTemplates.json.items.length, 0);
  assert.equal(emptyTemplates.json.reviewFeeIRR, 0);

  const invalidTemplate = await request("POST", "/api/admin/contracts/templates", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { id: "bad-template", title: "بدون بند", fields: templateA.fields, clauses: [] },
  });
  assert.equal(invalidTemplate.status, 400);
  assert.equal(invalidTemplate.json.error, "validation_error");
  assert.ok(Array.isArray(invalidTemplate.json.errors) && invalidTemplate.json.errors.length > 0);

  const unknownPlaceholder = await request("POST", "/api/admin/contracts/templates", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: {
      id: "bad-placeholder",
      title: "قالب با جای‌نگهدار ناشناخته",
      fields: [{ id: "full_name", label: "نام", type: "text", step: "parties" }],
      clauses: [{ id: "c1", title: "بند", text: "نام: {{missing_field}}" }],
    },
  });
  assert.equal(unknownPlaceholder.status, 400);
  assert.equal(unknownPlaceholder.json.error, "validation_error");

  const createA = await request("POST", "/api/admin/contracts/templates", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: templateA,
  });
  assert.equal(createA.status, 201);
  assert.equal(createA.json.template.id, "test-lease");
  assert.equal(createA.json.template.fields.length, 7);

  const duplicateA = await request("POST", "/api/admin/contracts/templates", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: templateA,
  });
  assert.equal(duplicateA.status, 409);
  assert.equal(duplicateA.json.error, "duplicate_id");

  const createB = await request("POST", "/api/admin/contracts/templates", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: templateB,
  });
  assert.equal(createB.status, 201);

  const adminTemplates = await request("GET", "/api/admin/contracts/templates", { cookie: adminCookie });
  assert.equal(adminTemplates.status, 200);
  assert.equal(adminTemplates.json.items.length, 2);

  const adminTemplateDetail = await request("GET", "/api/admin/contracts/templates/test-lease", { cookie: adminCookie });
  assert.equal(adminTemplateDetail.status, 200);
  assert.equal(adminTemplateDetail.json.template.title, templateA.title);

  const publicTemplates = await request("GET", "/api/contracts/templates");
  assert.equal(publicTemplates.status, 200);
  assert.equal(publicTemplates.json.items.length, 1);
  assert.equal(publicTemplates.json.items[0].id, "test-lease");
  assert.ok(
    publicTemplates.json.items[0].fields.some((field) => field.id === "special_terms" && field.step === "special"),
    "فیلد شروط اختصاصی باید در قالب عمومی باشد"
  );

  /* ---------- ایجاد و ویرایش پیش‌نویس ---------- */

  const missingRequired = await request("POST", "/api/contracts/drafts", {
    body: { templateId: "test-lease", values: { property_address: "مشهد" } },
  });
  assert.equal(missingRequired.status, 400);
  assert.equal(missingRequired.json.error, "validation_error");
  assert.ok(missingRequired.json.errors.full_name);

  const badNumber = await request("POST", "/api/contracts/drafts", {
    body: { templateId: "test-lease", values: { full_name: "علی رضایی", property_address: "مشهد", deposit: "abc" } },
  });
  assert.equal(badNumber.status, 400);
  assert.ok(badNumber.json.errors.deposit);

  const badSelect = await request("POST", "/api/contracts/drafts", {
    body: { templateId: "test-lease", values: { full_name: "علی رضایی", property_address: "مشهد", contract_type: "نامعتبر" } },
  });
  assert.equal(badSelect.status, 400);
  assert.ok(badSelect.json.errors.contract_type);

  const unknownTemplate = await request("POST", "/api/contracts/drafts", {
    body: { templateId: "no-such-template", values: {} },
  });
  assert.equal(unknownTemplate.status, 404);
  assert.equal(unknownTemplate.json.error, "template_not_found");

  const createDraft = await request("POST", "/api/contracts/drafts", {
    body: {
      templateId: "test-lease",
      values: {
        full_name: "علی رضایی",
        property_address: "مشهد، خیابان آزمایش، پلاک ۱",
        has_guarantee: true,
        contract_type: "اجاره",
        deposit: "120000",
      },
    },
  });
  assert.equal(createDraft.status, 201);
  const draftCode = createDraft.json.code;
  const draftToken = createDraft.json.token;
  assert.match(draftCode, /^VKC-\d{4}-[A-Z0-9]{6}$/);
  assert.ok(draftToken.length >= 24);
  assert.equal(createDraft.json.draft.values.full_name, "علی رضایی");
  assert.match(createDraft.json.draft.rendered.text, /علی رضایی/);
  assert.match(createDraft.json.draft.rendered.text, /بله/);
  assert.match(createDraft.json.draft.rendered.text, /………………/);
  assert.match(createDraft.json.draft.rendered.text, /ودیعه 120000 ریال/);

  const draftsFile = path.join(fixture.dataDir, "contracts", "drafts.json");
  const draftsDisk = fs.readFileSync(draftsFile, "utf8");
  assert.ok(draftsDisk.includes(draftCode));
  assert.ok(!draftsDisk.includes(draftToken), "توکن دسترسی نباید خام در فایل ذخیره شود");
  assert.ok(draftsDisk.includes("tokenHash"));

  const createDraft2 = await request("POST", "/api/contracts/drafts", {
    body: { templateId: "test-lease", values: { full_name: "سارا محمدی", property_address: "تهران" } },
  });
  assert.equal(createDraft2.status, 201);
  assert.notEqual(createDraft2.json.code, draftCode);

  const noToken = await request("GET", "/api/contracts/drafts/" + draftCode);
  assert.equal(noToken.status, 403);
  assert.equal(noToken.json.error, "invalid_token");

  const wrongToken = await request("GET", "/api/contracts/drafts/" + draftCode + "?token=wrong-token");
  assert.equal(wrongToken.status, 403);

  const getDraft = await request("GET", "/api/contracts/drafts/" + draftCode + "?token=" + encodeURIComponent(draftToken));
  assert.equal(getDraft.status, 200);
  assert.equal(getDraft.json.draft.code, draftCode);
  assert.match(getDraft.json.draft.rendered.text, /علی رضایی/);

  const unknownDraft = await request("GET", "/api/contracts/drafts/VKC-2020-ZZZZZZ?token=" + encodeURIComponent(draftToken));
  assert.equal(unknownDraft.status, 404);

  const updateWrongToken = await request("PUT", "/api/contracts/drafts/" + draftCode, {
    body: { token: "wrong-token", values: { full_name: "نام تازه", property_address: "مشهد" } },
  });
  assert.equal(updateWrongToken.status, 403);

  const updateDraft = await request("PUT", "/api/contracts/drafts/" + draftCode, {
    body: {
      token: draftToken,
      values: {
        full_name: "علی رضایی",
        property_address: "مشهد، خیابان آزمایش، پلاک ۱",
        has_guarantee: false,
        special_terms: "شرط ویژه‌ی آزمایشی",
        deposit: "120000",
      },
    },
  });
  assert.equal(updateDraft.status, 200);
  assert.match(updateDraft.json.draft.rendered.text, /خیر/);
  assert.match(updateDraft.json.draft.rendered.text, /شرط ویژه‌ی آزمایشی/);
  assert.equal(updateDraft.json.draft.values.has_guarantee, false);

  const updateInvalid = await request("PUT", "/api/contracts/drafts/" + draftCode, {
    body: { token: draftToken, values: { property_address: "مشهد" } },
  });
  assert.equal(updateInvalid.status, 400);
  assert.ok(updateInvalid.json.errors.full_name);

  /* ---------- خروجی Word و صفحه‌ی چاپ ---------- */

  const wordExport = await request(
    "GET",
    "/api/contracts/drafts/" + draftCode + "/export?format=word&token=" + encodeURIComponent(draftToken)
  );
  assert.equal(wordExport.status, 200);
  assert.match(wordExport.headers.get("content-type") || "", /msword/);
  assert.match(wordExport.headers.get("content-disposition") || "", new RegExp("contract-" + draftCode + "\\.doc"));
  assert.match(wordExport.text, /xmlns:w=/);
  assert.match(wordExport.text, /dir="rtl"/);
  assert.ok(wordExport.text.includes(draftCode));
  assert.match(wordExport.text, /علی رضایی/);
  assert.match(wordExport.text, /شرط ویژه‌ی آزمایشی/);

  const wordWrongToken = await request(
    "GET",
    "/api/contracts/drafts/" + draftCode + "/export?format=word&token=wrong"
  );
  assert.equal(wordWrongToken.status, 403);

  const printPage = await request(
    "GET",
    "/api/contracts/drafts/" + draftCode + "/print?token=" + encodeURIComponent(draftToken)
  );
  assert.equal(printPage.status, 200);
  assert.match(printPage.headers.get("content-type") || "", /text\/html/);
  assert.match(printPage.text, /@page/);
  assert.match(printPage.text, /window\.print/);
  assert.ok(printPage.text.includes(draftCode));
  assert.match(printPage.text, /علی رضایی/);

  /* ---------- هزینه و سفارش بازبینی تخصصی ---------- */

  const feeNotSet = await request("POST", "/api/contracts/drafts/" + draftCode + "/review", {
    body: { token: draftToken, name: "خریدار تست", phone: "09150000000" },
  });
  assert.equal(feeNotSet.status, 409);
  assert.equal(feeNotSet.json.error, "fee_not_set");

  const badFee = await request("PUT", "/api/admin/contracts/config", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { reviewFeeIRR: -5 },
  });
  assert.equal(badFee.status, 400);
  assert.equal(badFee.json.error, "invalid_fee");

  const setFee = await request("PUT", "/api/admin/contracts/config", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { reviewFeeIRR: 500000 },
  });
  assert.equal(setFee.status, 200);
  assert.equal(setFee.json.config.reviewFeeIRR, 500000);

  const badReviewName = await request("POST", "/api/contracts/drafts/" + draftCode + "/review", {
    body: { token: draftToken, name: "ا", phone: "09150000000" },
  });
  assert.equal(badReviewName.status, 400);

  const badReviewPhone = await request("POST", "/api/contracts/drafts/" + draftCode + "/review", {
    body: { token: draftToken, name: "خریدار تست", phone: "12345" },
  });
  assert.equal(badReviewPhone.status, 400);

  const createReview = await request("POST", "/api/contracts/drafts/" + draftCode + "/review", {
    body: { token: draftToken, name: "خریدار تست", phone: "09150000000", note: "لطفاً بند ضمانت بررسی شود." },
  });
  assert.equal(createReview.status, 201);
  const reviewCode = createReview.json.code;
  assert.match(reviewCode, /^RV-[A-Z0-9]{8}$/);
  assert.equal(createReview.json.status, "awaiting_payment");
  assert.match(createReview.json.message, /درگاه/);
  assert.ok(!JSON.stringify(createReview.json.review).includes("09150000000"));
  assert.ok(!JSON.stringify(createReview.json.review).includes("خریدار تست"));

  const duplicateReview = await request("POST", "/api/contracts/drafts/" + draftCode + "/review", {
    body: { token: draftToken, name: "خریدار تست", phone: "09150000000" },
  });
  assert.equal(duplicateReview.status, 409);
  assert.equal(duplicateReview.json.error, "already_requested");

  const publicReview = await request("GET", "/api/contracts/reviews/" + reviewCode);
  assert.equal(publicReview.status, 200);
  assert.equal(publicReview.json.review.status, "awaiting_payment");
  assert.ok(!publicReview.text.includes("09150000000"));
  assert.ok(!publicReview.text.includes("خریدار تست"));

  const missingReview = await request("GET", "/api/contracts/reviews/RV-AAAAAAAA");
  assert.equal(missingReview.status, 404);

  /* ---------- پنل مدیریت: پیش‌نویس‌ها و تأیید بازبینی ---------- */

  const adminDraftList = await request("GET", "/api/admin/contracts/drafts", { cookie: adminCookie });
  assert.equal(adminDraftList.status, 200);
  assert.ok(adminDraftList.json.items.some((item) => item.code === draftCode));

  const adminDraftDetail = await request("GET", "/api/admin/contracts/drafts/" + draftCode, { cookie: adminCookie });
  assert.equal(adminDraftDetail.status, 200);
  assert.match(adminDraftDetail.json.draft.rendered.text, /علی رضایی/);
  assert.ok(!JSON.stringify(adminDraftDetail.json).includes("tokenHash"));
  assert.ok(!JSON.stringify(adminDraftDetail.json).includes(draftToken));

  const adminReviews = await request("GET", "/api/admin/contracts/reviews", { cookie: adminCookie });
  assert.equal(adminReviews.status, 200);
  assert.equal(adminReviews.json.items.length, 1);
  assert.equal(adminReviews.json.items[0].code, reviewCode);
  assert.equal(adminReviews.json.items[0].buyerName, "خریدار تست");
  assert.equal(adminReviews.json.items[0].buyerPhone, "09150000000");
  assert.equal(adminReviews.json.items[0].feeIRR, 500000);
  assert.equal(adminReviews.json.items[0].draftCode, draftCode);

  const editorCreate = await request("POST", "/api/admin/users", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { username: "contract-editor", password: "EditorPass!1234", role: "editor" },
  });
  assert.equal(editorCreate.status, 201);
  const editorLogin = await login("contract-editor", "EditorPass!1234");
  assert.equal(editorLogin.status, 200);
  const editorCookie = cookieOf(editorLogin);
  const editorCsrf = editorLogin.json.csrfToken;

  const editorList = await request("GET", "/api/admin/contracts/templates", { cookie: editorCookie });
  assert.equal(editorList.status, 200);

  const editorTemplate = await request("POST", "/api/admin/contracts/templates", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: {
      id: "editor-template",
      title: "قالب ویرایشگر",
      fields: [],
      clauses: [{ id: "c1", title: "بند", text: "متن آزمایشی" }],
    },
  });
  assert.equal(editorTemplate.status, 403);
  assert.equal(editorTemplate.json.error, "forbidden");

  const confirmReview = await request("POST", "/api/admin/contracts/reviews/" + reviewCode, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "confirm" },
  });
  assert.equal(confirmReview.status, 200);
  assert.equal(confirmReview.json.review.status, "paid");

  const publicAfterConfirm = await request("GET", "/api/contracts/reviews/" + reviewCode);
  assert.equal(publicAfterConfirm.status, 200);
  assert.equal(publicAfterConfirm.json.review.status, "paid");
  assert.ok(publicAfterConfirm.json.review.paidAt);

  const confirmAgain = await request("POST", "/api/admin/contracts/reviews/" + reviewCode, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "confirm" },
  });
  assert.equal(confirmAgain.status, 409);
  assert.equal(confirmAgain.json.error, "already_paid");

  const createReview2 = await request("POST", "/api/contracts/drafts/" + createDraft2.json.code + "/review", {
    body: { token: createDraft2.json.token, name: "سارا محمدی", phone: "09151112233" },
  });
  assert.equal(createReview2.status, 201);
  const cancelReview = await request("POST", "/api/admin/contracts/reviews/" + createReview2.json.code, {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { action: "cancel" },
  });
  assert.equal(cancelReview.status, 200);
  assert.equal(cancelReview.json.review.status, "canceled");

  const callbackUnknown = await request("GET", "/api/contracts/reviews/callback?review=RV-NOTFOUND1");
  assert.equal(callbackUnknown.status, 404);
  assert.match(callbackUnknown.text, /پیدا نشد/);

  const audit = await request("GET", "/api/admin/audit", { cookie: adminCookie });
  assert.equal(audit.status, 200);
  assert.ok(audit.json.entries.some((entry) => entry.action === "contracts.template.create"));
  assert.ok(audit.json.entries.some((entry) => entry.action === "contracts.review.confirm"));
  assert.ok(!audit.text.includes("09150000000"), "شماره‌ی تماس در لاگ نباید خام ثبت شود");

  /* ---------- ویرایش و حذف قالب ---------- */

  const updatedTemplate = await request("PUT", "/api/admin/contracts/templates/test-lease", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: Object.assign({}, templateA, { title: "قرارداد اجاره‌ی آزمایشی (ویرایش‌شده)" }),
  });
  assert.equal(updatedTemplate.status, 200);
  assert.equal(updatedTemplate.json.template.title, "قرارداد اجاره‌ی آزمایشی (ویرایش‌شده)");

  const deleteTemplate = await request("DELETE", "/api/admin/contracts/templates/test-sale", {
    cookie: adminCookie,
    csrf: adminCsrf,
  });
  assert.equal(deleteTemplate.status, 200);
  const templatesAfterDelete = await request("GET", "/api/admin/contracts/templates", { cookie: adminCookie });
  assert.equal(templatesAfterDelete.json.items.length, 1);

  const oldDraftStillWorks = await request("GET", "/api/contracts/drafts/" + draftCode + "?token=" + encodeURIComponent(draftToken));
  assert.equal(oldDraftStillWorks.status, 200);
  assert.match(oldDraftStillWorks.json.draft.rendered.text, /علی رضایی/);

  const unknownPublicRoute = await request("GET", "/api/contracts/unknown");
  assert.equal(unknownPublicRoute.status, 404);
  assert.equal(unknownPublicRoute.json.error, "not_found");

  const page = await fetch(baseUrl + "/contract.html");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /قراردادساز مرحله‌ای/);
  assert.match(html, /assets\/js\/contract\.js/);
});
