"use strict";
/**
 * بررسی ساختار «چاپ این صفحه» برای صفحه‌های راهنما و ماده (بدون وابستگی بیرونی).
 * چون رفتار چاپ در مرورگر آزموده می‌شود، این تست ثابت‌های اصلی را می‌سنجد:
 * وجود دکمه و شیت چاپ، پنهان‌شدن بخش‌های غیرمطلوب، باقی‌ماندن شیت چاپ ماشین‌حساب‌ها
 * و سالم‌بودن CSS و صفحه‌های نمونه.
 * اجرا: node --test tests/page-print.test.cjs
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const REPO = path.resolve(__dirname, "..");

function read(relative) {
  return fs.readFileSync(path.join(REPO, relative), "utf8");
}

function hasBalancedBraces(css) {
  let depth = 0;
  for (const char of css) {
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

test("شیت چاپ تمیز راهنماها و ماده‌ها", () => {
  const mainJs = read("assets/js/main.js");
  const printCss = read("assets/css/page-print.css");
  const mainCss = read("assets/css/main.css");

  /* دکمه و شیت در main.js */
  assert.ok(mainJs.includes("چاپ این صفحه"), "دکمه‌ی چاپ این صفحه باید ساخته شود");
  assert.ok(mainJs.includes('printButton.className = "vk-save__btn vk-pageprint-btn"'));
  assert.ok(mainJs.includes("window.print()"), "چاپ باید با window.print انجام شود");
  assert.ok(mainJs.includes('printSheet.className = "vk-pageprint"'));
  assert.ok(mainJs.includes("page-print.css"), "شیت چاپ اختصاصی باید بارگذاری شود");
  assert.ok(mainJs.includes('addEventListener("beforeprint", refreshPagePrint)'));
  assert.ok(mainJs.includes('addEventListener("load", refreshPagePrint)'));

  /* محتوا و بخش‌های حذف‌شده */
  assert.ok(mainJs.includes("vk-pageprint__title"), "عنوان در شیت چاپ بیاید");
  assert.ok(mainJs.includes(".vk-verified"), "ردیف بررسی و تأیید حقوقی در شیت چاپ بیاید");
  assert.ok(mainJs.includes("vk-pageprint__note"), "یادداشت کاربر در شیت چاپ بیاید");
  assert.ok(mainJs.includes("منبع:"), "منبع در شیت چاپ بیاید");
  assert.ok(mainJs.includes("سلب مسئولیت:"), "سلب مسئولیت در شیت چاپ بیاید");
  assert.ok(mainJs.includes("نشانی صفحه:"), "نشانی صفحه در شیت چاپ بیاید");
  for (const selector of [
    ".vk-desk",
    ".vk-toc",
    ".vk-crumbs",
    "#related-posts",
    "#related",
    "#contact",
    ".vk-cta",
    "button",
    ".vk-btn",
  ]) {
    assert.ok(mainJs.includes(selector), "بخش غیرمطلوب باید از شیت چاپ حذف شود: " + selector);
  }
  assert.ok(mainJs.includes(".vk-share"), "دکمه‌های اشتراک‌گذاری در چاپ پنهان شوند");
  assert.ok(mainJs.includes(".vk-map__actions"), "دکمه‌های نقشه در چاپ پنهان شوند");
  assert.ok(mainJs.includes('details[d].setAttribute("open", "")'), "پرسش‌های بسته باید در چاپ باز شوند");

  /* CSS چاپ */
  assert.ok(hasBalancedBraces(printCss), "براکت‌های CSS نامتوازن است");
  assert.ok(printCss.includes("@media print"));
  assert.ok(printCss.includes("size: A4"), "شیت روی کاغذ A4 تنظیم شود");
  assert.ok(printCss.includes("html.vk-has-pageprint body > *:not(.vk-pageprint)"));
  assert.ok(printCss.includes(".vk-pageprint__note"));
  assert.ok(printCss.includes(".vk-pageprint__meta"));
  assert.ok(printCss.includes(".vk-pageprint__url a"));
  assert.ok(printCss.includes(".vk-pageprint .vk-steps__thread"), "خط تزئینی مراحل در چاپ پنهان شود");
  assert.ok(printCss.includes("color: #111111 !important"));
  assert.ok(!printCss.includes(".vk-print {"), "شیت چاپ ماشین‌حساب‌ها نباید بازنویسی شود");

  /* شیت چاپ ماشین‌حساب‌ها دست‌نخورده بماند */
  assert.ok(mainCss.includes("html.vk-printing body > *:not(.vk-print)"));
  assert.ok(mainCss.includes("html.vk-printing .vk-print"));

  /* صفحه‌های نمونه ساختار لازم را دارند */
  for (const page of ["vakil-khan-mashhad.html", "ghanoon/qm-1082-mehr.html"]) {
    const html = read(page);
    assert.ok(html.includes('<main id="content">'), "صفحه باید main#content داشته باشد: " + page);
    assert.ok(html.includes('class="vk-hero__title"'), "صفحه باید عنوان اصلی داشته باشد: " + page);
    assert.ok(html.includes('class="vk-verified"'), "صفحه باید ردیف بررسی و تأیید داشته باشد: " + page);
    assert.ok(html.includes("assets/js/main.js"), "صفحه باید main.js را بارگذاری کند: " + page);
  }
});
