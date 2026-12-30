/* اعمال تنظیمات سراسری سایت (تلفن و شبکه‌های اجتماعی) روی همه‌ی صفحه‌ها.
   از assets/js/main.js بارگذاری می‌شود؛ بدون وابستگی بیرونی.
   تنظیمات از /api/site-settings خوانده می‌شود و پیوندهای tel:، wa.me، t.me،
   eitaa.me، ble.ir و اینستاگرام به‌همراه شماره‌ی نمایش‌داده‌شده به‌روز می‌شوند. */
(function () {
  "use strict";

  var doc = document;
  if (window.VK_SITE_SETTINGS_APPLIED) return;
  window.VK_SITE_SETTINGS_APPLIED = true;

  var OLD_PHONE_DIGITS = "09151195197";
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  var settings = null;
  var observer = null;
  var scheduled = false;
  var applying = false;

  function baseUrl() {
    var self = doc.currentScript || doc.querySelector('script[src*="assets/js/site-settings.js"]');
    var src = self && self.src ? self.src : "";
    var base = src ? src.replace(/assets\/js\/site-settings\.js(?:[?#].*)?$/, "") : "";
    if (base) return base;
    var canonical = doc.querySelector('link[rel="canonical"]');
    if (canonical && canonical.href) {
      try {
        return new URL("/", canonical.href).href;
      } catch (error) {
        /* نشانی نسبی */
      }
    }
    return /\/gh(?:anoon|avanin)\//.test(window.location.pathname || "") ? "../" : "";
  }

  function toEnglishDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (digit) {
        return String(FA_DIGITS.indexOf(digit));
      })
      .replace(/[٠-٩]/g, function (digit) {
        return String(AR_DIGITS.indexOf(digit));
      });
  }

  function digitClass(digit) {
    return "[" + digit + FA_DIGITS.charAt(Number(digit)) + AR_DIGITS.charAt(Number(digit)) + "]";
  }

  function looseDigits(digits) {
    return digits
      .split("")
      .map(digitClass)
      .join("[\\s\\-\\u2013\\u2014().]*");
  }

  function buildPhonePattern(digits) {
    return new RegExp("(^|[^0-9۰-۹٠-٩])(" + looseDigits(digits) + ")(?![0-9۰-۹٠-٩])", "g");
  }

  var localPhonePattern = buildPhonePattern(OLD_PHONE_DIGITS);
  var intlPhonePattern = buildPhonePattern("989151195197");
  var intlWithPlusPattern = new RegExp(
    "(^|[^0-9۰-۹٠-٩])(\\+?[\\s\\-]*" + looseDigits("989151195197") + ")(?![0-9۰-۹٠-٩])",
    "g"
  );

  function looksLikePhone(text) {
    var digits = toEnglishDigits(text).replace(/[^\d+]/g, "");
    if (!digits) return false;
    if (/^(?:\+98|0098|98|0)?9\d{9}$/.test(digits)) return true;
    return digits.replace(/^\+/, "") === "989151195197";
  }

  function replacePhoneText(text) {
    if (!text) return text;
    var next = String(text);
    if (!/[0-9۰-۹٠-٩]/.test(next)) return next;
    next = next.replace(intlWithPlusPattern, function (match, before) {
      return before + settings.phoneDisplay;
    });
    next = next.replace(intlPhonePattern, function (match, before) {
      return before + settings.phoneDisplay;
    });
    next = next.replace(localPhonePattern, function (match, before) {
      return before + settings.phoneDisplay;
    });
    return next;
  }

  function replacePhonesIn(root) {
    if (!root) return;
    var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var parent = node.parentNode;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE)$/.test(parent.nodeName)) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    var node;
    var nodes = [];
    while ((node = walker.nextNode())) nodes.push(node);
    for (var i = 0; i < nodes.length; i += 1) {
      var value = nodes[i].nodeValue;
      var next = replacePhoneText(value);
      if (next !== value) nodes[i].nodeValue = next;
    }
  }

  function rewriteAnchor(link) {
    var raw = link.getAttribute("href") || "";
    if (!raw) return;
    var updated = raw;

    if (/^tel:/i.test(raw)) {
      updated = "tel:" + settings.phoneTel;
    } else if (/^https?:\/\//i.test(raw)) {
      var url;
      try {
        url = new URL(raw, window.location.href);
      } catch (error) {
        return;
      }
      var host = url.hostname.toLowerCase().replace(/^www\./, "");
      var pathParts = url.pathname.split("/").filter(Boolean);
      if (host === "wa.me" || host === "api.whatsapp.com") {
        if (pathParts.length) {
          url.pathname = "/" + settings.whatsapp;
          updated = url.toString();
        }
      } else if (host === "t.me" || host === "telegram.me") {
        if (pathParts.length && pathParts[0] !== "share" && pathParts[0] !== "s") {
          url.pathname = "/" + settings.telegram;
          updated = url.toString();
        }
      } else if (host === "eitaa.me") {
        if (pathParts.length) {
          url.pathname = "/" + settings.eitaa;
          updated = url.toString();
        }
      } else if (host === "ble.ir") {
        if (pathParts.length) {
          url.pathname = "/" + settings.bale;
          updated = url.toString();
        }
      } else if (host === "instagram.com") {
        if (pathParts.length === 1) {
          url.pathname = "/" + settings.instagram + "/";
          updated = url.toString();
        }
      }
    }

    if (updated !== raw) link.setAttribute("href", updated);

    if (/^tel:/i.test(updated)) {
      var label = link.textContent || "";
      if (looksLikePhone(label)) link.textContent = settings.phoneDisplay;
    }
  }

  function applyNow() {
    if (!settings || !doc.body) return;
    applying = true;
    if (observer) observer.disconnect();
    try {
      var links = doc.querySelectorAll("a[href]");
      for (var i = 0; i < links.length; i += 1) rewriteAnchor(links[i]);
      replacePhonesIn(doc.body);
    } finally {
      applying = false;
      if (observer) {
        observer.observe(doc.body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["href"],
        });
      }
    }
  }

  function scheduleApply() {
    if (scheduled || applying) return;
    scheduled = true;
    window.requestAnimationFrame(function () {
      scheduled = false;
      applyNow();
    });
  }

  function startObserver() {
    if (observer || !window.MutationObserver || !doc.body) return;
    observer = new MutationObserver(function () {
      scheduleApply();
    });
    observer.observe(doc.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["href"],
    });
  }

  function applySettings(next) {
    if (!next || typeof next !== "object") return;
    if (!next.phoneTel || !next.phoneDisplay) return;
    settings = next;
    window.VK_SITE_SETTINGS = settings;
    applyNow();
    startObserver();
  }

  function init() {
    var base = baseUrl();
    fetch(base + "api/site-settings", {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (body) {
        if (body && body.ok && body.settings) applySettings(body.settings);
      })
      .catch(function () {
        /* روی میزبان بدون API (مثل GitHub Pages) مقدارهای ثابت صفحه می‌مانند. */
      });
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
  else init();
})();
