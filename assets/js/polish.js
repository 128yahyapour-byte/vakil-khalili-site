/* ==========================================================================
   جلوه‌های حرکتی و تعاملی لایه‌ی ۲ — بدون کتابخانه‌ی بیرونی
   بر پایه‌ی قواعد waterfall-entry / spring-pop / ambient-glow /
   stat-bars / svg-path-draw و راهنمای ui-ux-pro-max:
   - فقط transform و opacity (بدون تحمیل layout)
   - احترام کامل به prefers-reduced-motion
   - بدون تغییر داده یا ارسال درخواست
   ========================================================================== */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer =
    window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var hasIO = "IntersectionObserver" in window;

  root.classList.add("vk-js");

  /* کلاس صفحه‌ی اصلی برای چیدمان دو‌ردیفی سربرگ */
  if (doc.querySelector(".vk-demo-nav")) doc.body.classList.add("vk-home");

  /* ---------- شکوفایی نور پشت هیرو (ambient glow bloom) ---------- */

  function addAmbient(target) {
    if (!target || target.querySelector(".vk-ambient-glow")) return;
    var glow = doc.createElement("span");
    glow.className = "vk-ambient-glow";
    glow.setAttribute("aria-hidden", "true");
    target.insertBefore(glow, target.firstChild);
  }

  addAmbient(doc.querySelector(".vk-hero"));
  addAmbient(doc.querySelector(".vk-gh-hero"));

  /* ---------- طراحی مسیر SVG نشان ترازو (svg-path-draw) ---------- */

  (function drawBrandMark() {
    if (reduceMotion || typeof Element === "undefined" || !Element.prototype.animate) return;
    var svgs = doc.querySelectorAll(".vk-brand__mark svg");
    for (var s = 0; s < svgs.length; s += 1) {
      var shapes = svgs[s].querySelectorAll("path, circle, line, polyline, polygon, rect");
      for (var i = 0; i < shapes.length; i += 1) {
        var shape = shapes[i];
        if (!shape.getTotalLength || typeof shape.animate !== "function") continue;
        var len = 0;
        try {
          len = shape.getTotalLength();
        } catch (error) {
          len = 0;
        }
        if (!len || !isFinite(len)) continue;
        shape.style.strokeDasharray = String(len);
        shape.style.strokeDashoffset = String(len);
        try {
          shape.animate(
            [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
            {
              duration: 820,
              delay: 120 + i * 70,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              fill: "both"
            }
          );
        } catch (error) {
          shape.style.strokeDashoffset = "0";
        }
      }
    }
  })();

  /* ---------- شمارنده‌ی آمار فارسی (data-count و آمار مرجع قوانین) ---------- */

  (function countStats() {
    if (reduceMotion || !hasIO) return;
    var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

    function toEnDigits(value) {
      return String(value).replace(/[۰-۹]/g, function (digit) {
        return String(FA_DIGITS.indexOf(digit));
      });
    }

    function formatFa(value, suffix) {
      try {
        return value.toLocaleString("fa-IR") + suffix;
      } catch (error) {
        return String(value) + suffix;
      }
    }

    var nodes = [].slice.call(
      doc.querySelectorAll(
        ".vk-gh-stat strong, .vk-hero__meta-item strong, .vk-calc__stat strong, [data-vk-count]"
      )
    );
    var items = [];
    nodes.forEach(function (el) {
      if (el.hasAttribute("data-count") || el.getAttribute("data-vk-counted") === "1") return;
      var labelNode = el.nextElementSibling;
      var label = labelNode ? labelNode.textContent || "" : "";
      if (/سال|تصویب|اصلاح/.test(label)) return;
      var raw = (el.textContent || "").replace(/[٬،,]/g, "").trim();
      var match = raw.match(/^([0-9۰-۹]+)(\s*[+٪%])?$/);
      if (!match) return;
      var target = Number(toEnDigits(match[1]));
      if (!isFinite(target) || target <= 0) return;
      items.push({
        el: el,
        target: target,
        suffix: match[2] ? match[2].replace(/\s+/g, "") : ""
      });
    });
    if (!items.length) return;

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var item = entry.target.__vkCountItem;
          if (!item) return;
          observer.unobserve(entry.target);
          var el = item.el;
          if (el.getAttribute("data-vk-counted") === "1") return;
          el.setAttribute("data-vk-counted", "1");
          var started = null;
          var duration = 1200;
          el.textContent = formatFa(0, item.suffix);
          function step(timestamp) {
            if (started === null) started = timestamp;
            var t = Math.min(1, (timestamp - started) / duration);
            var eased = 1 - Math.pow(1 - t, 3);
            el.textContent = formatFa(Math.round(item.target * eased), item.suffix);
            if (t < 1) window.requestAnimationFrame(step);
          }
          window.requestAnimationFrame(step);
        });
      },
      { threshold: 0.55 }
    );

    items.forEach(function (item) {
      item.el.__vkCountItem = item;
      observer.observe(item.el);
    });
  })();

  /* ---------- موج لمس/کلیک روی دکمه‌ها و تراشه‌ها ---------- */

  (function ripple() {
    if (reduceMotion) return;
    var SELECTOR = ".vk-btn, .vk-chip, .vk-header__nav, .vk-tool, .vk-desk__opt";
    doc.addEventListener(
      "pointerdown",
      function (event) {
        if (event.button && event.button !== 0) return;
        var target = event.target;
        var host = target && target.closest ? target.closest(SELECTOR) : null;
        if (!host || host.disabled || host.getAttribute("aria-disabled") === "true") return;
        var rect = host.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var size = Math.max(rect.width, rect.height) * 1.7;
        var span = doc.createElement("span");
        span.className = "vk-ripple";
        span.setAttribute("aria-hidden", "true");
        span.style.width = size + "px";
        span.style.height = size + "px";
        span.style.left = event.clientX - rect.left + "px";
        span.style.top = event.clientY - rect.top + "px";
        host.appendChild(span);
        var remove = function () {
          if (span.parentNode) span.parentNode.removeChild(span);
        };
        span.addEventListener("animationend", remove);
        window.setTimeout(remove, 900);
      },
      { passive: true }
    );
  })();

  /* ---------- درخشش دنبال نشانگر روی کارت‌ها (بدون جابه‌جایی چیدمان) ---------- */

  (function spotlight() {
    if (!finePointer || reduceMotion) return;
    var SELECTOR = [
      ".vk-card",
      ".vk-panel",
      ".vk-quote",
      ".vk-calc",
      ".vk-form-card",
      ".vk-desk__box",
      ".vk-tool",
      ".vk-gh-card",
      ".vk-gh-recent__item a",
      ".vk-gh-article a",
      ".vk-gh-hit a"
    ].join(", ");
    var pending = null;
    var raf = 0;

    function paint() {
      raf = 0;
      if (!pending) return;
      var el = pending.el;
      var rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = Math.max(0, Math.min(100, ((pending.x - rect.left) / rect.width) * 100));
      var y = Math.max(0, Math.min(100, ((pending.y - rect.top) / rect.height) * 100));
      el.style.setProperty("--vk-glow-x", x.toFixed(1) + "%");
      el.style.setProperty("--vk-glow-y", y.toFixed(1) + "%");
    }

    doc.addEventListener(
      "pointermove",
      function (event) {
        var target = event.target;
        var el = target && target.closest ? target.closest(SELECTOR) : null;
        if (!el) {
          pending = null;
          return;
        }
        pending = { el: el, x: event.clientX, y: event.clientY };
        if (!raf) raf = window.requestAnimationFrame(paint);
      },
      { passive: true }
    );
  })();

  /* ---------- نشانه‌گذاری آماده‌بودن لایه برای استایل‌های وابسته ---------- */

  root.classList.add("vk-polished");
})();
