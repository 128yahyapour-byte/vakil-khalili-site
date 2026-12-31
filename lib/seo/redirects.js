/* ریدایرکت‌های حفظ URLهای فعلی و نشانی‌های قدیمی (بدون وابستگی بیرونی)
 *
 * هدف: نشانی‌های موجود سایت (فایل‌های .html) دست‌نخورده بمانند و در کنار آن:
 *  ۱) نشانی‌های قدیمی/کوتاه (index.php، home، blog، feed، sitemap، بدون پسوند) با ۳۰۱
 *     به نشانی canonical همان صفحه هدایت شوند؛
 *  ۲) اسلش پایانی نشانی فایل‌ها (/about.html/ و /about/) به نشانی canonical برگردد؛
 *  ۳) پارامترهای پرس‌وجو (مثل ?id=... در صفحه‌ی محصول) در ریدایرکت حفظ شوند.
 *
 * ریدایرکت‌های /admin و /account در server.js جداگانه (۳۰۲) انجام می‌شوند و اینجا تکرار نمی‌شوند.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

/* نشانی‌های قدیمی ثبت‌شده → نشانی canonical فعلی */
const LEGACY_REDIRECTS = Object.freeze({
  "/index.php": "/",
  "/index.html": "/",
  "/home": "/",
  "/home/": "/",
  "/blog": "/articles.html",
  "/blog/": "/articles.html",
  "/feed": "/rss.xml",
  "/feed/": "/rss.xml",
  "/sitemap": "/sitemap.xml",
  "/shop/": "/shop.html",
  "/ghanoon/": "/ghanoon-archive.html",
  "/ghanoon": "/ghanoon-archive.html",
  "/ghavanin/": "/ghavanin.html",
  "/wp-login.php": "/admin.html",
  "/wp-admin": "/admin.html",
  "/wp-admin/": "/admin.html",
});

function createRedirects(options) {
  const root = (options && options.root) || process.cwd();

  function isSafe(urlPath) {
    const clean = String(urlPath || "").replace(/^\/+/, "");
    if (!clean || clean.includes("\0")) return false;
    return !clean.split("/").some((segment) => segment === "..");
  }

  function fileExists(urlPath) {
    if (!isSafe(urlPath)) return false;
    try {
      return fs.statSync(path.join(root, urlPath.replace(/^\/+/, ""))).isFile();
    } catch (error) {
      return false;
    }
  }

  function redirect(location, search) {
    return { status: 301, location: location + (search || "") };
  }

  /* نشانی درخواستی را به ریدایرکت ۳۰۱ تبدیل می‌کند؛ در نبود ریدایرکت null برمی‌گرداند */
  function resolve(pathname, search) {
    if (typeof pathname !== "string" || pathname.charAt(0) !== "/") return null;
    if (pathname.startsWith("//")) return null;
    const query = typeof search === "string" && search.charAt(0) === "?" ? search : "";

    if (Object.prototype.hasOwnProperty.call(LEGACY_REDIRECTS, pathname)) {
      return redirect(LEGACY_REDIRECTS[pathname], query);
    }

    /* اسلش پایانی: /about.html/ → /about.html و /about/ → /about.html */
    if (pathname.length > 1 && pathname.endsWith("/")) {
      const trimmed = pathname.replace(/\/+$/, "");
      if (/\.html?$/i.test(trimmed)) {
        if (fileExists(trimmed)) return redirect(trimmed, query);
      } else if (fileExists(trimmed + ".html")) {
        return redirect(trimmed + ".html", query);
      }
      return null;
    }

    /* نشانی بدون پسوند که فایل .html هم‌نام دارد: /about → /about.html */
    if (pathname.length > 1 && !/\.[a-z0-9]{1,8}$/i.test(pathname)) {
      const asHtml = pathname + ".html";
      if (fileExists(asHtml)) return redirect(asHtml, query);
    }

    return null;
  }

  return { resolve, legacyMap: LEGACY_REDIRECTS };
}

module.exports = { createRedirects, LEGACY_REDIRECTS };
