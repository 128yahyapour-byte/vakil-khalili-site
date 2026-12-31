"use strict";
/**
 * تست‌های سئو، کارایی و پایش سرویس:
 * ریدایرکت‌های حفظ URL، فشرده‌سازی br/gzip و کش دارایی‌ها، سلامت سرویس (/api/health)،
 * پایش پنل (/api/admin/monitor) و اسکیمای محصول فروشگاه.
 * اجرا: node --test tests/seo-ops.test.cjs
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const zlib = require("node:zlib");
const { spawn } = require("node:child_process");

const REPO = path.resolve(__dirname, "..");
const SERVER = path.join(REPO, "server.js");

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

test("سئو، کارایی و پایش: ریدایرکت، فشرده‌سازی، سلامت و اسکیمای محصول", async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-seo-"));
  const dataDir = path.join(temp, "data");
  const contentRoot = path.join(temp, "content");
  write(path.join(dataDir, "shop", "storefront.json"), JSON.stringify({ items: {} }, null, 2));
  write(path.join(dataDir, "shop", "orders.json"), JSON.stringify({ orders: {} }, null, 2));
  write(
    path.join(contentRoot, "index.html"),
    "<!doctype html><html lang='fa' dir='rtl'><head><meta charset='utf-8'><title>تست</title></head><body>ok</body></html>"
  );

  const port = 23000 + Math.floor(Math.random() * 2000);
  const child = spawn(process.execPath, [SERVER], {
    cwd: REPO,
    env: Object.assign({}, process.env, {
      PORT: String(port),
      DATA_DIR: dataDir,
      CONTENT_ROOT: contentRoot,
      ADMIN_USER: "admin",
      ADMIN_PASSWORD: "AdminStrong!1234",
      SESSION_SECRET: "test-session-secret-0123456789abcdef",
      ZARINPAL_MERCHANT_ID: "",
      APP_VERSION: "test-1.0",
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
      fs.rmSync(temp, { recursive: true, force: true });
    } catch (error) {
      /* ignore */
    }
  });

  function request(route, options) {
    options = options || {};
    return new Promise((resolve, reject) => {
      const headers = Object.assign({}, options.headers || {});
      if (headers.Accept === undefined && !(options.headers || {})["Accept-Encoding"]) {
        headers.Accept = "application/json";
      }
      const req = http.request(
        {
          host: "127.0.0.1",
          port,
          path: route,
          method: options.method || "GET",
          headers,
        },
        (res) => {
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => {
            const body = Buffer.concat(chunks);
            const text = body.toString("utf8");
            let json = null;
            try {
              json = JSON.parse(text);
            } catch (error) {
              json = null;
            }
            resolve({ status: res.statusCode, headers: res.headers, body, text, json });
          });
        }
      );
      req.on("error", reject);
      if (options.body !== undefined) {
        const payload = Buffer.from(JSON.stringify(options.body), "utf8");
        req.setHeader("Content-Type", "application/json");
        req.setHeader("Content-Length", payload.length);
        req.write(payload);
      }
      req.end();
    });
  }

  async function waitReady() {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        const res = await request("/api/health");
        if (res.status === 200) return;
      } catch (error) {
        /* هنوز بالا نیامده */
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    throw new Error("سرور در زمان مقرر آماده نشد: " + logs.slice(-400));
  }

  await waitReady();

  /* ---------- ریدایرکت‌های حفظ URL و نشانی‌های قدیمی ---------- */

  const redirects = [
    ["/index.html", "/"],
    ["/index.php", "/"],
    ["/home", "/"],
    ["/home/", "/"],
    ["/index.php?utm=1&x=2", "/?utm=1&x=2"],
    ["/about", "/about.html"],
    ["/about/", "/about.html"],
    ["/about.html/", "/about.html"],
    ["/blog", "/articles.html"],
    ["/feed", "/rss.xml"],
    ["/sitemap", "/sitemap.xml"],
    ["/shop/", "/shop.html"],
    ["/shop/?id=x", "/shop.html?id=x"],
    ["/ghavanin", "/ghavanin.html"],
    ["/ghanoon", "/ghanoon-archive.html"],
    ["/wp-login.php", "/admin.html"],
  ];
  for (const [from, to] of redirects) {
    const res = await request(from);
    assert.equal(res.status, 301, `ریدایرکت ۳۰۱ برای ${from}`);
    assert.equal(res.headers.location, to, `مقصد ریدایرکت ${from}`);
  }

  const adminRedirect = await request("/admin");
  assert.equal(adminRedirect.status, 302);
  assert.equal(adminRedirect.headers.location, "/admin.html");
  const accountRedirect = await request("/account");
  assert.equal(accountRedirect.status, 302);
  assert.equal(accountRedirect.headers.location, "/account.html");

  const direct = await request("/about.html");
  assert.equal(direct.status, 200);
  assert.match(direct.text, /<html/i);
  const rootPage = await request("/");
  assert.equal(rootPage.status, 200);
  assert.match(rootPage.text, /<title>/);
  const unknown = await request("/no-such-page-anywhere");
  assert.equal(unknown.status, 404);
  const apiUnknown = await request("/api/no-such-route");
  assert.equal(apiUnknown.status, 404);
  assert.equal(apiUnknown.json.error, "not_found");

  /* ---------- فشرده‌سازی br/gzip و کش دارایی‌ها ---------- */

  const gzipCss = await request("/assets/css/main.css", { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(gzipCss.status, 200);
  assert.equal(gzipCss.headers["content-encoding"], "gzip");
  assert.match(String(gzipCss.headers.vary || ""), /Accept-Encoding/i);
  assert.match(zlib.gunzipSync(gzipCss.body).toString("utf8"), /vk-/);

  const brCss = await request("/assets/css/main.css", { headers: { "Accept-Encoding": "br" } });
  assert.equal(brCss.status, 200);
  assert.equal(brCss.headers["content-encoding"], "br");
  assert.match(zlib.brotliDecompressSync(brCss.body).toString("utf8"), /vk-/);

  const plainCss = await request("/assets/css/main.css");
  assert.equal(plainCss.status, 200);
  assert.equal(plainCss.headers["content-encoding"], undefined);
  assert.match(plainCss.text, /vk-/);
  assert.match(String(plainCss.headers["cache-control"] || ""), /no-cache/);

  const gzipHtml = await request("/about.html", { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(gzipHtml.status, 200);
  assert.equal(gzipHtml.headers["content-encoding"], "gzip");
  assert.match(zlib.gunzipSync(gzipHtml.body).toString("utf8"), /<!DOCTYPE html>/i);

  const cachedImage = await request("/assets/img/portrait.webp");
  assert.equal(cachedImage.status, 200);
  assert.match(String(cachedImage.headers["cache-control"] || ""), /max-age=604800/);

  /* ---------- سلامت سرویس و پایش پنل ---------- */

  const health = await request("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.status, "ok");
  assert.equal(health.json.version, "test-1.0");
  assert.ok(health.json.uptimeSeconds >= 0);
  assert.ok(health.json.time);

  const noAuthMonitor = await request("/api/admin/monitor");
  assert.equal(noAuthMonitor.status, 401);

  const login = await request("/api/admin/auth/login", {
    method: "POST",
    body: { username: "admin", password: "AdminStrong!1234" },
  });
  assert.equal(login.status, 200);
  const rawCookie = login.headers["set-cookie"];
  const cookie = (Array.isArray(rawCookie) ? rawCookie[0] : String(rawCookie || "")).split(";")[0];
  assert.match(cookie, /^vk_admin_session=/);

  const monitorRes = await request("/api/admin/monitor", { headers: { Cookie: cookie } });
  assert.equal(monitorRes.status, 200);
  assert.equal(monitorRes.json.ok, true);
  assert.equal(monitorRes.json.health.status, "ok");
  assert.ok(monitorRes.json.monitor.requests >= 10);
  assert.equal(typeof monitorRes.json.monitor.errors5xx, "number");
  assert.ok(Array.isArray(monitorRes.json.monitor.recentErrors));
  assert.ok(Number(monitorRes.json.monitor.byStatus["404"] || 0) >= 1);
  assert.match(String(monitorRes.json.monitor.node || ""), /^v\d+/);

  /* ---------- اسکیمای محصول فروشگاه ---------- */

  const shopScript = fs.readFileSync(path.join(REPO, "assets", "js", "shop.js"), "utf8");
  assert.ok(shopScript.includes('"@type": "Product"'));
  assert.ok(shopScript.includes('"@type": "Offer"'));
  assert.ok(shopScript.includes('"@type": "BreadcrumbList"'));
  const productPage = await request("/shop-product.html");
  assert.equal(productPage.status, 200);
  assert.match(productPage.text, /assets\/js\/shop\.js/);
});
