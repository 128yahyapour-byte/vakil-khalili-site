"use strict";
/**
 * تست‌های یکپارچه‌ی حساب کاربری مشتریان:
 * ثبت‌نام/ورود امن، بازیابی رمز با ایمیل (SMTP آزمایشی واقعی)، مشاهده و دانلود خریدها،
 * اعمال مالکیت در API فروشگاه و نمایش کاربران و خریدهایشان در پنل مدیریت.
 * اجرا: node --test tests/accounts.test.cjs
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");

const REPO = path.resolve(__dirname, "..");
const SERVER = path.join(REPO, "server.js");
const PRODUCT_ID = "contract-residential-lease";
const FILE_CONTENT = "متن آزمایشی فایل قرارداد اجاره";

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function createFakeSmtp() {
  return new Promise((resolve, reject) => {
    const messages = [];
    const server = net.createServer((socket) => {
      socket.write("220 fake.local ESMTP\r\n");
      let buffer = "";
      let inData = false;
      let data = "";
      let authStep = 0;

      function processBuffer() {
        if (inData) return;
        let index;
        while ((index = buffer.indexOf("\r\n")) !== -1) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          const upper = line.toUpperCase();
          if (authStep === 1) {
            authStep = 2;
            socket.write("334 UGFzc3dvcmQ6\r\n");
          } else if (authStep === 2) {
            authStep = 0;
            socket.write("235 2.7.0 Authentication successful\r\n");
          } else if (upper.startsWith("EHLO")) {
            socket.write("250-fake.local\r\n250-AUTH LOGIN\r\n250 SIZE 10485760\r\n");
          } else if (upper === "AUTH LOGIN") {
            authStep = 1;
            socket.write("334 VXNlcm5hbWU6\r\n");
          } else if (upper.startsWith("MAIL FROM") || upper.startsWith("RCPT TO")) {
            socket.write("250 OK\r\n");
          } else if (upper === "DATA") {
            inData = true;
            socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
            return;
          } else if (upper === "QUIT") {
            socket.write("221 Bye\r\n");
            socket.end();
          } else {
            socket.write("250 OK\r\n");
          }
        }
      }

      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        if (inData) {
          const terminator = buffer.indexOf("\r\n.\r\n");
          if (terminator !== -1) {
            data += buffer.slice(0, terminator);
            buffer = buffer.slice(terminator + 5);
            inData = false;
            messages.push(data);
            data = "";
            socket.write("250 OK queued\r\n");
            processBuffer();
          }
          return;
        }
        processBuffer();
      });
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        messages,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function decodeMail(raw) {
  const separator = raw.indexOf("\r\n\r\n");
  assert.ok(separator > 0, "ایمیل باید سربرگ و بدنه داشته باشد");
  const headers = raw.slice(0, separator);
  const encoded = raw.slice(separator + 4).replace(/\r\n/g, "");
  return { headers, text: Buffer.from(encoded, "base64").toString("utf8") };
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
      const response = await fetch(baseUrl + "/api/account/session");
      if (response.status === 200) return;
    } catch (error) {
      /* صبر می‌کنیم */
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  throw new Error("سرور در زمان مقرر آماده نشد.");
}

test("حساب کاربری مشتریان: ثبت‌نام، بازیابی رمز، خریدها، مالکیت و پنل مدیریت", async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-accounts-"));
  const dataDir = path.join(temp, "data");
  const shopDir = path.join(dataDir, "shop");
  const smtp = await createFakeSmtp();

  write(
    path.join(shopDir, "storefront.json"),
    JSON.stringify(
      {
        items: {
          [PRODUCT_ID]: {
            price: { amount: 1200000, currency: "IRR" },
            file: PRODUCT_ID + ".txt",
            published: true,
            approvedAt: "2026-01-01T00:00:00.000Z",
            approvedBy: "admin",
          },
        },
      },
      null,
      2
    )
  );
  write(path.join(shopDir, "files", PRODUCT_ID + ".txt"), FILE_CONTENT);
  write(
    path.join(shopDir, "orders.json"),
    JSON.stringify(
      {
        orders: {
          GUESTPAID: {
            code: "GUESTPAID",
            status: "paid",
            totalIRR: 1200000,
            currency: "IRR",
            createdAt: "2026-01-05T10:00:00.000Z",
            paidAt: "2026-01-05T10:01:00.000Z",
            refId: "REF-GUEST-1",
            buyer: { name: "خریدار مهمان", phone: "09151111111", email: "guest@example.com" },
            items: [{ id: PRODUCT_ID, title: "قرارداد اجاره‌ی ملک مسکونی", price: { amount: 1200000, currency: "IRR" } }],
          },
          GUESTPENDING: {
            code: "GUESTPENDING",
            status: "pending",
            totalIRR: 1200000,
            currency: "IRR",
            createdAt: "2026-01-06T10:00:00.000Z",
            paidAt: null,
            refId: null,
            buyer: { name: "خریدار دوم", phone: "09152222222", email: "pending@example.com" },
            items: [{ id: PRODUCT_ID, title: "قرارداد اجاره‌ی ملک مسکونی", price: { amount: 1200000, currency: "IRR" } }],
          },
        },
      },
      null,
      2
    )
  );

  const port = 20000 + Math.floor(Math.random() * 2000);
  const baseUrl = "http://127.0.0.1:" + port;
  const child = spawn(process.execPath, [SERVER], {
    cwd: REPO,
    env: Object.assign({}, process.env, {
      PORT: String(port),
      DATA_DIR: dataDir,
      ADMIN_USER: "admin",
      ADMIN_PASSWORD: "AdminStrong!1234",
      SESSION_SECRET: "accounts-test-session-secret-0123456789",
      CUSTOMER_LOGIN_MAX_ATTEMPTS: "5",
      CUSTOMER_LOGIN_WINDOW_MS: "900000",
      CUSTOMER_LOGIN_LOCK_MS: "900000",
      CUSTOMER_RESET_COOLDOWN_MS: "0",
      PUBLIC_ORIGIN: "https://vakilkhalili.ir",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(smtp.port),
      SMTP_TLS: "0",
      SMTP_USER: "mailer-user",
      SMTP_PASS: "mailer-pass",
      SMTP_FROM: "دفتر وکالت خلیلی <no-reply@vakilkhalili.ir>",
      SMTP_TIMEOUT_MS: "5000",
    }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let childLogs = "";
  child.stdout.on("data", (chunk) => { childLogs += String(chunk); });
  child.stderr.on("data", (chunk) => { childLogs += String(chunk); });

  t.after(async () => {
    try { child.kill("SIGKILL"); } catch (error) { /* already gone */ }
    await smtp.close();
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch (error) { /* ignore */ }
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
      signal: AbortSignal.timeout(20000),
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch (error) { json = null; }
    return { status: response.status, headers: response.headers, text, json };
  }

  async function register(name, email, phone, password) {
    return request("POST", "/api/account/register", { body: { name, email, phone, password } });
  }

  async function login(email, password) {
    return request("POST", "/api/account/login", { body: { email, password } });
  }

  /* ---------- ثبت‌نام و ورود امن ---------- */

  const anonymousSession = await request("GET", "/api/account/session");
  assert.equal(anonymousSession.status, 200);
  assert.equal(anonymousSession.json.authenticated, false);

  const invalidPhone = await register("کاربر تست", "bad@example.com", "12345", "StrongPass!123");
  assert.equal(invalidPhone.status, 400);
  assert.equal(invalidPhone.json.error, "invalid_phone");

  const weak = await register("کاربر تست", "weak@example.com", "09150000001", "short");
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error, "weak_password");

  const registered = await register("مشتری مهمان‌سابق", "guest@example.com", "09151111111", "CustomerPass!123");
  assert.equal(registered.status, 201, childLogs);
  assert.equal(registered.json.ok, true);
  assert.equal(registered.json.user.email, "guest@example.com");
  assert.ok(registered.json.user.id);
  assert.ok(!JSON.stringify(registered.json).includes("passwordHash"));
  assert.ok(registered.json.csrfToken.length > 10);
  const ownerCookie = cookieOf(registered);
  assert.ok(ownerCookie.startsWith("vk_customer_session="));
  const rawCookie = typeof registered.headers.getSetCookie === "function"
    ? registered.headers.getSetCookie()[0]
    : registered.headers.get("set-cookie");
  assert.match(rawCookie, /HttpOnly/);
  assert.match(rawCookie, /SameSite=Lax/);

  const usersFileText = fs.readFileSync(path.join(dataDir, "accounts", "users.json"), "utf8");
  assert.ok(!usersFileText.includes("CustomerPass!123"), "رمز خام نباید در فایل کاربران باشد");
  assert.ok(usersFileText.includes("scrypt$"), "رمز باید با scrypt هش شده باشد");

  const duplicate = await register("تکراری", "GUEST@example.com", "09151111112", "CustomerPass!123");
  assert.equal(duplicate.status, 409);

  const ownerSession = await request("GET", "/api/account/session", { cookie: ownerCookie });
  assert.equal(ownerSession.status, 200);
  assert.equal(ownerSession.json.authenticated, true);
  assert.equal(ownerSession.json.user.email, "guest@example.com");

  /* ---------- خریدها و دانلود مجدد ---------- */

  const ownerOrders = await request("GET", "/api/account/orders", { cookie: ownerCookie });
  assert.equal(ownerOrders.status, 200);
  assert.equal(ownerOrders.json.orders.length, 1);
  const claimedOrder = ownerOrders.json.orders[0];
  assert.equal(claimedOrder.code, "GUESTPAID");
  assert.equal(claimedOrder.status, "paid");
  assert.ok(claimedOrder.invoiceUrl.includes("shop-invoice.html?code=GUESTPAID"));
  assert.equal(claimedOrder.downloads.length, 1);
  assert.ok(claimedOrder.downloads[0].url.startsWith("/api/shop/download?token="));
  assert.equal(claimedOrder.downloads[0].expiresInMinutes, 15);

  const ownerDetail = await request("GET", "/api/account/orders/GUESTPAID", { cookie: ownerCookie });
  assert.equal(ownerDetail.status, 200);
  assert.equal(ownerDetail.json.order.code, "GUESTPAID");

  const noCookieDetail = await request("GET", "/api/account/orders/GUESTPAID");
  assert.equal(noCookieDetail.status, 401);

  const noCookieOrders = await request("GET", "/api/account/orders");
  assert.equal(noCookieOrders.status, 401);

  /* ---------- کاربر دوم و کنترل مالکیت ---------- */

  const second = await register("کاربر دوم", "other@example.com", "09153333333", "OtherPass!1234");
  assert.equal(second.status, 201, childLogs);
  const otherCookie = cookieOf(second);

  const otherOrders = await request("GET", "/api/account/orders", { cookie: otherCookie });
  assert.equal(otherOrders.status, 200);
  assert.equal(otherOrders.json.orders.length, 0);

  const otherDetail = await request("GET", "/api/account/orders/GUESTPAID", { cookie: otherCookie });
  assert.equal(otherDetail.status, 404);

  const guestOrderPage = await request("GET", "/api/shop/order/GUESTPAID");
  assert.equal(guestOrderPage.status, 404, "سفارش متصل به حساب نباید بدون ورود دیده شود");

  const otherOrderPage = await request("GET", "/api/shop/order/GUESTPAID", { cookie: otherCookie });
  assert.equal(otherOrderPage.status, 404);

  const ownerOrderPage = await request("GET", "/api/shop/order/GUESTPAID", { cookie: ownerCookie });
  assert.equal(ownerOrderPage.status, 200);
  assert.equal(ownerOrderPage.json.order.code, "GUESTPAID");

  const pendingOrderPage = await request("GET", "/api/shop/order/GUESTPENDING");
  assert.equal(pendingOrderPage.status, 200, "سفارش مهمان بدون حساب همچنان با کد قابل پیگیری است");

  const historyGuest = await request("POST", "/api/shop/history", { body: { phone: "09151111111" } });
  assert.equal(historyGuest.status, 200);
  assert.equal(historyGuest.json.orders.length, 0, "سفارش‌های حساب‌دار نباید با شماره تلفن مهمان لو بروند");

  const historyOther = await request("POST", "/api/shop/history", { body: { phone: "09152222222" } });
  assert.equal(historyOther.status, 200);
  assert.equal(historyOther.json.orders.length, 1);
  assert.equal(historyOther.json.orders[0].code, "GUESTPENDING");

  const downloadUrl = claimedOrder.downloads[0].url;
  const downloadNoCookie = await fetch(baseUrl + downloadUrl, { signal: AbortSignal.timeout(20000) });
  assert.equal(downloadNoCookie.status, 403);
  const downloadOther = await fetch(baseUrl + downloadUrl, { headers: { Cookie: otherCookie }, signal: AbortSignal.timeout(20000) });
  assert.equal(downloadOther.status, 403);
  const downloadOwner = await fetch(baseUrl + downloadUrl, { headers: { Cookie: ownerCookie }, signal: AbortSignal.timeout(20000) });
  assert.equal(downloadOwner.status, 200);
  assert.equal(await downloadOwner.text(), FILE_CONTENT);

  /* ---------- بازیابی رمز با ایمیل ---------- */

  const forgotUnknown = await request("POST", "/api/account/forgot", { body: { email: "unknown@example.com" } });
  assert.equal(forgotUnknown.status, 200);
  assert.ok(forgotUnknown.json.message.includes("اگر این رایانامه ثبت شده باشد"));
  assert.equal(smtp.messages.length, 0);
  assert.ok(!forgotUnknown.text.includes("reset="), "پاسخ نباید وجود حساب را لو دهد");

  const forgot = await request("POST", "/api/account/forgot", { body: { email: "guest@example.com" } });
  assert.equal(forgot.status, 200);
  assert.ok(!forgot.text.includes("reset="), "پیوند بازیابی فقط در ایمیل می‌آید");
  assert.equal(smtp.messages.length, 1, childLogs);
  const mail = decodeMail(smtp.messages[0]);
  assert.match(mail.headers, /To: guest@example\.com/);
  assert.ok(mail.text.includes("https://vakilkhalili.ir/account.html?reset="));
  const tokenMatch = mail.text.match(/account\.html\?reset=([A-Za-z0-9_-]+)/);
  assert.ok(tokenMatch, "پیوند بازیابی باید در متن ایمیل باشد");
  const resetToken = tokenMatch[1];

  const resetsFileText = fs.readFileSync(path.join(dataDir, "accounts", "resets.json"), "utf8");
  assert.ok(!resetsFileText.includes(resetToken), "توکن خام بازیابی نباید ذخیره شود");

  const weakReset = await request("POST", "/api/account/reset", { body: { token: resetToken, newPassword: "short" } });
  assert.equal(weakReset.status, 400);
  assert.equal(weakReset.json.error, "weak_password");

  const badReset = await request("POST", "/api/account/reset", { body: { token: "wrong-token", newPassword: "NewCustomerPass!456" } });
  assert.equal(badReset.status, 400);

  const reset = await request("POST", "/api/account/reset", { body: { token: resetToken, newPassword: "NewCustomerPass!456" } });
  assert.equal(reset.status, 200);
  assert.equal(reset.json.ok, true);

  const reuseReset = await request("POST", "/api/account/reset", { body: { token: resetToken, newPassword: "AnotherPass!7890" } });
  assert.equal(reuseReset.status, 400);

  const oldSessionAfterReset = await request("GET", "/api/account/session", { cookie: ownerCookie });
  assert.equal(oldSessionAfterReset.status, 200);
  assert.equal(oldSessionAfterReset.json.authenticated, false, "تغییر رمز باید نشست قبلی را باطل کند");

  const oldPasswordLogin = await login("guest@example.com", "CustomerPass!123");
  assert.equal(oldPasswordLogin.status, 401);

  const newLogin = await login("guest@example.com", "NewCustomerPass!456");
  assert.equal(newLogin.status, 200);
  const newOwnerCookie = cookieOf(newLogin);

  const ordersAfterLogin = await request("GET", "/api/account/orders", { cookie: newOwnerCookie });
  assert.equal(ordersAfterLogin.json.orders.length, 1);

  /* ---------- پرداخت با حساب کاربری و CSRF ---------- */

  const checkoutNoCsrf = await request("POST", "/api/shop/checkout", {
    cookie: newOwnerCookie,
    body: { items: [{ id: PRODUCT_ID, quantity: 1 }], buyer: { name: "مشتری", phone: "09150000000", email: "other@example.com" } },
  });
  assert.equal(checkoutNoCsrf.status, 403);
  assert.equal(checkoutNoCsrf.json.error, "csrf_failed");

  /* ---------- محدودیت تلاش ورود ---------- */

  const lockAccount = await register("کاربر قفل", "lock@example.com", "09154444444", "LockPass!12345");
  assert.equal(lockAccount.status, 201);
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const failed = await login("lock@example.com", "WrongPass!999");
    assert.ok(failed.status === 401 || failed.status === 429);
    if (attempt === 5) assert.equal(failed.status, 429);
  }
  const lockedCorrect = await login("lock@example.com", "LockPass!12345");
  assert.equal(lockedCorrect.status, 429);
  assert.equal(lockedCorrect.json.error, "login_locked");

  /* ---------- خروج ---------- */

  const logout = await request("POST", "/api/account/logout", { cookie: newOwnerCookie });
  assert.equal(logout.status, 200);
  const logoutRaw = typeof logout.headers.getSetCookie === "function"
    ? logout.headers.getSetCookie()[0]
    : logout.headers.get("set-cookie");
  assert.match(logoutRaw, /Max-Age=0/);

  /* ---------- پنل مدیریت: کاربران سایت و خریدهایشان ---------- */

  const adminLogin = await request("POST", "/api/admin/auth/login", { body: { username: "admin", password: "AdminStrong!1234" } });
  assert.equal(adminLogin.status, 200);
  const adminCookie = cookieOf(adminLogin);

  const siteUsers = await request("GET", "/api/admin/site-users", { cookie: adminCookie });
  assert.equal(siteUsers.status, 200);
  assert.ok(siteUsers.json.items.length >= 3);
  const ownerRow = siteUsers.json.items.find((item) => item.email === "guest@example.com");
  assert.ok(ownerRow);
  assert.equal(ownerRow.orderCount, 1);
  assert.equal(ownerRow.paidCount, 1);
  assert.equal(ownerRow.totalPaidIRR, 1200000);

  const searchUsers = await request("GET", "/api/admin/site-users?q=" + encodeURIComponent("other@example.com"), { cookie: adminCookie });
  assert.equal(searchUsers.status, 200);
  assert.equal(searchUsers.json.items.length, 1);
  assert.equal(searchUsers.json.items[0].email, "other@example.com");

  const ownerAdminDetail = await request("GET", "/api/admin/site-users/" + encodeURIComponent(ownerRow.id), { cookie: adminCookie });
  assert.equal(ownerAdminDetail.status, 200);
  assert.equal(ownerAdminDetail.json.user.email, "guest@example.com");
  assert.equal(ownerAdminDetail.json.orders.length, 1);
  assert.equal(ownerAdminDetail.json.orders[0].code, "GUESTPAID");
  assert.equal(ownerAdminDetail.json.orders[0].status, "paid");
  assert.equal(ownerAdminDetail.json.orders[0].items[0].id, PRODUCT_ID);

  const noAdminAuth = await request("GET", "/api/admin/site-users");
  assert.equal(noAdminAuth.status, 401);

  /* ---------- صفحه‌ی حساب کاربری ---------- */

  const accountPage = await fetch(baseUrl + "/account.html", { signal: AbortSignal.timeout(20000) });
  assert.equal(accountPage.status, 200);
  const html = await accountPage.text();
  assert.match(html, /حساب کاربری من/);
  assert.match(accountPage.headers.get("x-robots-tag") || "", /noindex/);

  const accountRedirect = await fetch(baseUrl + "/account", { redirect: "manual", signal: AbortSignal.timeout(20000) });
  assert.equal(accountRedirect.status, 302);
  assert.equal(accountRedirect.headers.get("location"), "/account.html");
});
