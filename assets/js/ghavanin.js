/* ==========================================================================
   مرجع قوانین کشور — فیلتر زنده‌ی هاب و ماده‌های هر قانون، و کپی ارجاع
   بدون کتابخانه‌ی بیرونی، بدون ارسال داده و با کارکرد کامل بدون جاوااسکریپت.
   ========================================================================== */
(function () {
  "use strict";

  var doc = document;
  if (!doc) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var FA_TO_EN = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

  function faNum(value) {
    try {
      return Number(value).toLocaleString("fa-IR");
    } catch (error) {
      return String(value).replace(/\d/g, function (d) { return FA_DIGITS[Number(d)]; });
    }
  }

  function normalize(value) {
    return String(value == null ? "" : value)
      .replace(/[يى]/g, "ی")
      .replace(/[ك]/g, "ک")
      .replace(/[ۀة]/g, "ه")
      .replace(/[أإآ]/g, "ا")
      .replace(/[\u200c\u200e\u200f]/g, " ")
      .replace(/[۰-۹]/g, function (d) { return FA_TO_EN[d] || d; })
      .replace(/[\s\u00a0،؛,.;:!?؟\-_/\\()\[\]{}«»"'…]+/g, " ")
      .trim()
      .toLowerCase();
  }

  function matchesTokens(searchText, query) {
    if (!query) return true;
    var tokens = query.split(" ").filter(Boolean);
    for (var i = 0; i < tokens.length; i += 1) {
      if (searchText.indexOf(tokens[i]) === -1) return false;
    }
    return true;
  }

  /* ---------- هاب: جستجو و فیلتر دسته‌ها ---------- */

  (function hub() {
    var input = doc.getElementById("ghavanin-search");
    var items = [].slice.call(doc.querySelectorAll("[data-gh-item]"));
    if (!input || !items.length) return;

    var chips = [].slice.call(doc.querySelectorAll("button.vk-chip[data-gh-cat]"));
    var groups = [].slice.call(doc.querySelectorAll("[data-gh-group]"));
    var siteOnly = doc.querySelector("[data-gh-site-only]");
    var countEl = doc.querySelector("[data-gh-count]");
    var empty = doc.querySelector("[data-gh-empty]");
    var resets = [].slice.call(doc.querySelectorAll("[data-gh-reset]"));

    var entries = items.map(function (el) {
      return {
        el: el,
        cat: el.getAttribute("data-gh-cat") || "",
        site: el.getAttribute("data-gh-site") === "1",
        search: normalize(el.getAttribute("data-gh-search") || el.textContent || "")
      };
    });
    var groupEntries = groups.map(function (el) {
      return { el: el, cat: el.getAttribute("data-gh-cat") || "", visible: 0 };
    });

    var activeCat = "all";
    var onlySite = false;

    function updateUrl() {
      if (!window.history || !window.history.replaceState) return;
      var params = new URLSearchParams(window.location.search);
      var q = input.value.trim();
      if (q) params.set("q", q);
      else params.delete("q");
      if (activeCat !== "all") params.set("cat", activeCat);
      else params.delete("cat");
      if (onlySite) params.set("site", "1");
      else params.delete("site");
      var query = params.toString();
      try {
        window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
      } catch (error) {
        /* در پیش‌نمایش‌های محدود، نادیده گرفته می‌شود */
      }
    }

    function apply() {
      var query = normalize(input.value);
      var shown = 0;
      for (var i = 0; i < groupEntries.length; i += 1) groupEntries[i].visible = 0;

      for (var j = 0; j < entries.length; j += 1) {
        var entry = entries[j];
        var ok =
          (activeCat === "all" || entry.cat === activeCat) &&
          (!onlySite || entry.site) &&
          matchesTokens(entry.search, query);
        entry.el.hidden = !ok;
        if (ok) {
          shown += 1;
          for (var g = 0; g < groupEntries.length; g += 1) {
            if (groupEntries[g].cat === entry.cat) {
              groupEntries[g].visible += 1;
              break;
            }
          }
        }
      }

      for (var h = 0; h < groupEntries.length; h += 1) {
        groupEntries[h].el.hidden = groupEntries[h].visible === 0;
      }
      if (countEl) countEl.textContent = faNum(shown);
      if (empty) empty.hidden = shown !== 0;
    }

    function setCategory(cat) {
      activeCat = cat || "all";
      for (var i = 0; i < chips.length; i += 1) {
        chips[i].setAttribute("aria-pressed", chips[i].getAttribute("data-gh-cat") === activeCat ? "true" : "false");
      }
    }

    for (var c = 0; c < chips.length; c += 1) {
      chips[c].addEventListener("click", function () {
        setCategory(this.getAttribute("data-gh-cat"));
        apply();
        updateUrl();
      });
    }

    input.addEventListener("input", function () {
      apply();
      updateUrl();
    });

    input.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && input.value) {
        input.value = "";
        apply();
        updateUrl();
      }
    });

    if (siteOnly) {
      siteOnly.addEventListener("change", function () {
        onlySite = !!siteOnly.checked;
        apply();
        updateUrl();
      });
    }

    for (var r = 0; r < resets.length; r += 1) {
      resets[r].addEventListener("click", function () {
        input.value = "";
        if (siteOnly) siteOnly.checked = false;
        onlySite = false;
        setCategory("all");
        apply();
        updateUrl();
        input.focus();
      });
    }

    /* خواندن فیلتر از نشانی صفحه برای اشتراک‌گذاری */
    var initial = new URLSearchParams(window.location.search);
    var initialQ = initial.get("q") || "";
    var initialCat = initial.get("cat") || "all";
    if (initialQ) input.value = initialQ;
    if (initialCat !== "all" && chips.some(function (chip) { return chip.getAttribute("data-gh-cat") === initialCat; })) {
      setCategory(initialCat);
    }
    if (initial.get("site") === "1" && siteOnly) {
      siteOnly.checked = true;
      onlySite = true;
    }
    setCategory(activeCat);
    apply();
  })();

  /* ---------- صفحه‌ی قانون: جستجو در ماده‌ها ---------- */

  (function lawArticles() {
    var input = doc.querySelector("[data-law-search]");
    var items = [].slice.call(doc.querySelectorAll("[data-law-article]"));
    if (!input || !items.length) return;

    var countEl = doc.querySelector("[data-law-count]");
    var empty = doc.querySelector("[data-law-empty]");
    var entries = items.map(function (el) {
      return { el: el, search: normalize(el.getAttribute("data-search") || el.textContent || "") };
    });

    function apply() {
      var query = normalize(input.value);
      var shown = 0;
      for (var i = 0; i < entries.length; i += 1) {
        var ok = matchesTokens(entries[i].search, query);
        entries[i].el.hidden = !ok;
        if (ok) shown += 1;
      }
      if (countEl) countEl.textContent = faNum(shown);
      if (empty) empty.hidden = shown !== 0;
    }

    input.addEventListener("input", apply);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && input.value) {
        input.value = "";
        apply();
      }
    });
    apply();
  })();

  /* ---------- کپی ارجاع قانون ---------- */

  (function copyCitation() {
    var button = doc.querySelector("[data-law-copy]");
    if (!button) return;
    var status = doc.querySelector("[data-law-copy-status]");
    var timer = null;

    function setStatus(text) {
      if (!status) return;
      status.textContent = text;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () { status.textContent = ""; }, 3000);
    }

    function fallbackCopy(text) {
      try {
        var area = doc.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.top = "0";
        area.style.opacity = "0";
        doc.body.appendChild(area);
        area.select();
        doc.execCommand("copy");
        doc.body.removeChild(area);
        setStatus("ارجاع کپی شد.");
      } catch (error) {
        setStatus("کپی نشد؛ متن ارجاع را دستی انتخاب کنید.");
      }
    }

    button.addEventListener("click", function () {
      var text = button.getAttribute("data-law-label") || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { setStatus("ارجاع کپی شد."); },
          function () { fallbackCopy(text); }
        );
      } else {
        fallbackCopy(text);
      }
    });
  })();
})();
