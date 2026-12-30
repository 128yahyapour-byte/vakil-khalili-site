"use strict";
/**
 * تست‌های یکپارچه‌ی کتابخانه‌ی رسانه و تنظیمات سراسری سایت (بدون وابستگی بیرونی).
 * سرور واقعی را با پوشه‌ی داده‌ی موقت اجرا می‌کند و HTTP را می‌آزماید:
 * بارگذاری امن تصویر (نوع، امضا و حجم)، سرو عمومی، حذف، ذخیره و اعمال تنظیمات
 * تلفن و شبکه‌های اجتماعی، کنترل دسترسی نقش‌ها، CSRF و ثبت در لاگ.
 * اجرا: node --test tests/media-settings.test.cjs
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPO = path.resolve(__dirname, "..");
const SERVER = path.join(REPO, "server.js");

const PNG_SAMPLE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl9Z0sAAAAASUVORK5CYII=",
  "base64"
);
const GIF_SAMPLE = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const PNG_BASE64 = "data:image/png;base64," + PNG_SAMPLE.toString("base64");
const GIF_BASE64 = "data:image/gif;base64," + GIF_SAMPLE.toString("base64");

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function buildFixture() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-media-"));
  const dataDir = path.join(temp, "data");
  const contentRoot = path.join(temp, "content");
  write(
    path.join(contentRoot, "index.html"),
    '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>تست</title><body>ok</body></html>'
  );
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

test("کتابخانه‌ی رسانه و تنظیمات سراسری سایت", async (t) => {
  const fixture = buildFixture();
  const port = 22000 + Math.floor(Math.random() * 2000);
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

  /* ---------- تنظیمات پیش‌فرض عمومی ---------- */

  const defaults = await request("GET", "/api/site-settings");
  assert.equal(defaults.status, 200);
  assert.equal(defaults.json.ok, true);
  assert.equal(defaults.json.settings.phone, "09151195197");
  assert.equal(defaults.json.settings.phoneDisplay, "۰۹۱۵-۱۱۹-۵۱۹۷");
  assert.equal(defaults.json.settings.phoneTel, "+989151195197");
  assert.equal(defaults.json.settings.whatsappUrl, "https://wa.me/halehkhalili");
  assert.equal(defaults.json.settings.telegramUrl, "https://t.me/+989151195197");
  assert.equal(defaults.json.settings.eitaaUrl, "https://eitaa.me/09151195197");
  assert.equal(defaults.json.settings.baleUrl, "https://ble.ir/09151195197");
  assert.equal(defaults.json.settings.instagramUrl, "https://www.instagram.com/vakil_khalili/");
  assert.equal(defaults.json.settings.updatedBy, undefined, "نام کاربر مدیر در پاسخ عمومی نیاید");

  /* ---------- دسترسی بدون نشست ---------- */

  assert.equal((await request("GET", "/api/admin/media")).status, 401);
  assert.equal((await request("GET", "/api/admin/settings")).status, 401);
  assert.equal(
    (await request("PUT", "/api/admin/settings", { body: { phone: "09151112233" } })).status,
    401
  );

  const adminLogin = await login("admin", "AdminStrong!1234");
  assert.equal(adminLogin.status, 200);
  const adminCookie = cookieOf(adminLogin);
  const adminCsrf = adminLogin.json.csrfToken;

  /* ---------- تنظیمات سراسری: اعتبارسنجی، CSRF و ذخیره ---------- */

  const settingsNoCsrf = await request("PUT", "/api/admin/settings", {
    cookie: adminCookie,
    body: { phone: "09151234567" },
  });
  assert.equal(settingsNoCsrf.status, 403);
  assert.equal(settingsNoCsrf.json.error, "csrf_failed");

  const badSettings = await request("PUT", "/api/admin/settings", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: {
      phone: "12345",
      whatsapp: "989120000000",
      telegram: "+989151195197",
      eitaa: "eitaa_test",
      bale: "bale_test",
      instagram: "new_page",
    },
  });
  assert.equal(badSettings.status, 400);
  assert.equal(badSettings.json.error, "invalid_settings");
  assert.ok(Array.isArray(badSettings.json.errors) && badSettings.json.errors.length > 0);

  const badMessenger = await request("PUT", "/api/admin/settings", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: {
      phone: "09151234567",
      whatsapp: "bad name!",
      telegram: "ok_channel",
      eitaa: "eitaa_test",
      bale: "bale_test",
      instagram: "new_page",
    },
  });
  assert.equal(badMessenger.status, 400);
  assert.equal(badMessenger.json.error, "invalid_settings");

  const saveSettings = await request("PUT", "/api/admin/settings", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: {
      phone: "۰۹۱۵۱۲۳۴۵۶۷",
      whatsapp: "https://wa.me/989120000000",
      telegram: "@shared_channel",
      eitaa: "@eitaa_test",
      bale: "https://ble.ir/bale_test",
      instagram: "https://www.instagram.com/new_page/",
    },
  });
  assert.equal(saveSettings.status, 200);
  assert.equal(saveSettings.json.settings.phone, "09151234567");
  assert.equal(saveSettings.json.settings.phoneDisplay, "۰۹۱۵-۱۲۳-۴۵۶۷");
  assert.equal(saveSettings.json.settings.phoneTel, "+989151234567");
  assert.equal(saveSettings.json.settings.whatsapp, "989120000000");
  assert.equal(saveSettings.json.settings.whatsappUrl, "https://wa.me/989120000000");
  assert.equal(saveSettings.json.settings.telegram, "shared_channel");
  assert.equal(saveSettings.json.settings.telegramUrl, "https://t.me/shared_channel");
  assert.equal(saveSettings.json.settings.eitaa, "eitaa_test");
  assert.equal(saveSettings.json.settings.eitaaUrl, "https://eitaa.me/eitaa_test");
  assert.equal(saveSettings.json.settings.bale, "bale_test");
  assert.equal(saveSettings.json.settings.baleUrl, "https://ble.ir/bale_test");
  assert.equal(saveSettings.json.settings.instagram, "new_page");
  assert.equal(saveSettings.json.settings.instagramUrl, "https://www.instagram.com/new_page/");
  assert.ok(saveSettings.json.settings.updatedAt);
  assert.equal(saveSettings.json.settings.updatedBy, "admin");

  const publicAfterSave = await request("GET", "/api/site-settings");
  assert.equal(publicAfterSave.status, 200);
  assert.equal(publicAfterSave.json.settings.phone, "09151234567");
  assert.equal(publicAfterSave.json.settings.whatsappUrl, "https://wa.me/989120000000");
  assert.equal(publicAfterSave.json.settings.updatedBy, undefined);
  const settingsFile = path.join(fixture.dataDir, "site", "settings.json");
  assert.ok(fs.existsSync(settingsFile), "تنظیمات باید در پوشه‌ی خصوصی سایت ذخیره شود");
  assert.equal(JSON.parse(fs.readFileSync(settingsFile, "utf8")).phone, "09151234567");
  const staticSettings = await fetch(baseUrl + "/data/site/settings.json");
  assert.equal(staticSettings.status, 404, "فایل تنظیمات نباید از مسیر استاتیک سرو شود");

  /* ---------- کتابخانه‌ی رسانه: بارگذاری، سرو، فهرست و حذف ---------- */

  const mediaListEmpty = await request("GET", "/api/admin/media", { cookie: adminCookie });
  assert.equal(mediaListEmpty.status, 200);
  assert.deepEqual(mediaListEmpty.json.items, []);

  const uploadNoCsrf = await request("POST", "/api/admin/media", {
    cookie: adminCookie,
    body: { name: "photo.png", type: "image/png", dataBase64: PNG_BASE64 },
  });
  assert.equal(uploadNoCsrf.status, 403);
  assert.equal(uploadNoCsrf.json.error, "csrf_failed");

  const badExt = await request("POST", "/api/admin/media", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { name: "note.txt", type: "text/plain", dataBase64: PNG_BASE64 },
  });
  assert.equal(badExt.status, 400);
  assert.equal(badExt.json.error, "invalid_image");

  const fakePng = await request("POST", "/api/admin/media", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: {
      name: "fake.png",
      type: "image/png",
      dataBase64: Buffer.from("not an image at all").toString("base64"),
    },
  });
  assert.equal(fakePng.status, 400);
  assert.equal(fakePng.json.error, "invalid_image");

  const wrongType = await request("POST", "/api/admin/media", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { name: "photo.png", type: "image/jpeg", dataBase64: PNG_BASE64 },
  });
  assert.equal(wrongType.status, 400);
  assert.equal(wrongType.json.error, "invalid_image");

  const tooLarge = Buffer.alloc(5 * 1024 * 1024 + 1);
  PNG_SAMPLE.copy(tooLarge);
  const oversized = await request("POST", "/api/admin/media", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { name: "large.png", type: "image/png", dataBase64: tooLarge.toString("base64") },
  });
  assert.equal(oversized.status, 400);
  assert.equal(oversized.json.error, "invalid_image");

  const uploadPng = await request("POST", "/api/admin/media", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { name: "photo.png", type: "image/png", dataBase64: PNG_BASE64 },
  });
  assert.equal(uploadPng.status, 201);
  const pngItem = uploadPng.json.item;
  assert.match(pngItem.id, /^[a-f0-9]{16}$/);
  assert.equal(pngItem.url, "/media/" + pngItem.id + ".png");
  assert.equal(pngItem.name, "photo.png");
  assert.equal(pngItem.mime, "image/png");
  assert.equal(pngItem.size, PNG_SAMPLE.length);
  assert.equal(pngItem.uploadedBy, "admin");

  const uploadGif = await request("POST", "/api/admin/media", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { name: "banner.gif", type: "image/gif", dataBase64: GIF_BASE64 },
  });
  assert.equal(uploadGif.status, 201);
  const gifItem = uploadGif.json.item;
  assert.equal(gifItem.mime, "image/gif");
  assert.equal(gifItem.url, "/media/" + gifItem.id + ".gif");

  const mediaList = await request("GET", "/api/admin/media", { cookie: adminCookie });
  assert.equal(mediaList.status, 200);
  assert.equal(mediaList.json.items.length, 2);
  assert.ok(mediaList.json.items.some((row) => row.id === pngItem.id));
  assert.ok(mediaList.json.items.some((row) => row.id === gifItem.id));
  assert.ok(fs.existsSync(path.join(fixture.dataDir, "media", pngItem.id + ".png")));
  assert.ok(fs.existsSync(path.join(fixture.dataDir, "media", "index.json")));

  const servedPng = await fetch(baseUrl + pngItem.url);
  assert.equal(servedPng.status, 200);
  assert.equal(servedPng.headers.get("content-type"), "image/png");
  assert.equal(servedPng.headers.get("x-content-type-options"), "nosniff");
  assert.match(servedPng.headers.get("content-disposition") || "", /inline/);
  assert.deepEqual(Buffer.from(await servedPng.arrayBuffer()), PNG_SAMPLE);

  const headPng = await fetch(baseUrl + pngItem.url, { method: "HEAD" });
  assert.equal(headPng.status, 200);
  assert.equal(headPng.headers.get("content-length"), String(PNG_SAMPLE.length));

  const servedGif = await fetch(baseUrl + gifItem.url);
  assert.equal(servedGif.status, 200);
  assert.equal(servedGif.headers.get("content-type"), "image/gif");
  assert.deepEqual(Buffer.from(await servedGif.arrayBuffer()), GIF_SAMPLE);

  const missingMedia = await fetch(baseUrl + "/media/0000000000000000.png");
  assert.equal(missingMedia.status, 404);
  const traversalMedia = await fetch(baseUrl + "/media/..%2f..%2fserver.js");
  assert.equal(traversalMedia.status, 404);
  const staticIndex = await fetch(baseUrl + "/data/media/index.json");
  assert.equal(staticIndex.status, 404, "فهرست تصاویر نباید از مسیر استاتیک سرو شود");

  const deleteNoCsrf = await request("DELETE", "/api/admin/media/" + gifItem.id, { cookie: adminCookie });
  assert.equal(deleteNoCsrf.status, 403);

  const deleteGif = await request("DELETE", "/api/admin/media/" + gifItem.id, {
    cookie: adminCookie,
    csrf: adminCsrf,
  });
  assert.equal(deleteGif.status, 200);
  assert.equal(deleteGif.json.ok, true);
  const gifAfterDelete = await fetch(baseUrl + gifItem.url);
  assert.equal(gifAfterDelete.status, 404);
  assert.equal(fs.existsSync(path.join(fixture.dataDir, "media", gifItem.id + ".gif")), false);

  const deleteAgain = await request("DELETE", "/api/admin/media/" + gifItem.id, {
    cookie: adminCookie,
    csrf: adminCsrf,
  });
  assert.equal(deleteAgain.status, 404);

  const mediaListAfter = await request("GET", "/api/admin/media", { cookie: adminCookie });
  assert.equal(mediaListAfter.json.items.length, 1);
  assert.equal(mediaListAfter.json.items[0].id, pngItem.id);

  /* ---------- نقش‌ها: پشتیبان فقط مشاهده، ویرایشگر تغییر ---------- */

  const createSupport = await request("POST", "/api/admin/users", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { username: "support-media", password: "SupportStrong!1234", role: "support" },
  });
  assert.equal(createSupport.status, 201);
  const supportLogin = await login("support-media", "SupportStrong!1234");
  const supportCookie = cookieOf(supportLogin);
  const supportCsrf = supportLogin.json.csrfToken;
  assert.equal((await request("GET", "/api/admin/media", { cookie: supportCookie })).status, 200);
  assert.equal((await request("GET", "/api/admin/settings", { cookie: supportCookie })).status, 200);
  const supportUpload = await request("POST", "/api/admin/media", {
    cookie: supportCookie,
    csrf: supportCsrf,
    body: { name: "photo.png", type: "image/png", dataBase64: PNG_BASE64 },
  });
  assert.equal(supportUpload.status, 403);
  const supportSettings = await request("PUT", "/api/admin/settings", {
    cookie: supportCookie,
    csrf: supportCsrf,
    body: { phone: "09151112233" },
  });
  assert.equal(supportSettings.status, 403);

  const createEditor = await request("POST", "/api/admin/users", {
    cookie: adminCookie,
    csrf: adminCsrf,
    body: { username: "editor-media", password: "EditorStrong!1234", role: "editor" },
  });
  assert.equal(createEditor.status, 201);
  const editorLogin = await login("editor-media", "EditorStrong!1234");
  const editorCookie = cookieOf(editorLogin);
  const editorCsrf = editorLogin.json.csrfToken;
  const editorUpload = await request("POST", "/api/admin/media", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: { name: "editor.png", type: "image/png", dataBase64: PNG_BASE64 },
  });
  assert.equal(editorUpload.status, 201);
  const editorSettings = await request("PUT", "/api/admin/settings", {
    cookie: editorCookie,
    csrf: editorCsrf,
    body: {
      phone: "09150000000",
      whatsapp: "989120000000",
      telegram: "+989151195197",
      eitaa: "eitaa_test",
      bale: "bale_test",
      instagram: "new_page",
    },
  });
  assert.equal(editorSettings.status, 200);
  assert.equal(editorSettings.json.settings.phone, "09150000000");

  /* ---------- ثبت در لاگ عملیات ---------- */

  const audit = await request("GET", "/api/admin/audit", { cookie: adminCookie });
  assert.equal(audit.status, 200);
  const actions = (audit.json.entries || []).map((entry) => entry.action);
  assert.ok(actions.includes("media.upload"));
  assert.ok(actions.includes("media.delete"));
  assert.ok(actions.includes("settings.update"));
  assert.ok(logs.length >= 0);
});
