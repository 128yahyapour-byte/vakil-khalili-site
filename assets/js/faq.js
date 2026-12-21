/* پرسش‌های متداول حقوقی — ساخت آکاردئون دسته‌ها، جستجوی زنده و فیلتر دسته */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_FAQ || {};
  var categories = Array.isArray(data.categories) ? data.categories : [];
  var items = Array.isArray(data.items) ? data.items : [];

  var listEl = doc.getElementById("faq-list");
  var chipsEl = doc.getElementById("faq-chips");
  var searchInput = doc.getElementById("faq-search");
  var statusEl = doc.getElementById("faq-status");
  var emptyEl = doc.getElementById("faq-empty");

  if (!listEl || !chipsEl || !categories.length || !items.length) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

  function toEnglishDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (digit) { return String(FA_DIGITS.indexOf(digit)); })
      .replace(/[٠-٩]/g, function (digit) { return String(AR_DIGITS.indexOf(digit)); });
  }

  function faNumber(value) {
    return String(value).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function normalize(text) {
    return toEnglishDigits(text)
      .toLowerCase()
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[ةۀ]/g, "ه")
      .replace(/[أإآ]/g, "ا")
      .replace(/[\u064B-\u065F\u0670]/g, "")
      .replace(/[.,،؛:!?؟«»"'()\[\]{}]/g, "")
      .replace(/[\s\u200c\u200e\u200f]+/g, "");
  }

  function findCategory(id) {
    for (var i = 0; i < categories.length; i += 1) {
      if (categories[i].id === id) return categories[i];
    }
    return null;
  }

  /* ---------- ساخت گروه‌ها و پرسش‌ها ---------- */

  var groups = {};
  var entries = [];
  var groupEls = [];

  categories.forEach(function (category) {
    if (!category || !category.id || !category.label) return;

    var catItems = items.filter(function (item) {
      return item && item.cat === category.id && item.q && item.a;
    });
    if (!catItems.length) return;

    var section = doc.createElement("section");
    section.className = "vk-faqpage__group";
    section.id = "faq-" + category.id;
    section.setAttribute("data-cat", category.id);

    var heading = doc.createElement("h2");
    heading.className = "vk-faqpage__group-title";
    var title = doc.createElement("span");
    title.textContent = category.label;
    var counter = doc.createElement("span");
    counter.className = "vk-faqpage__group-count";
    heading.appendChild(title);
    heading.appendChild(counter);

    var accordion = doc.createElement("div");
    accordion.className = "vk-accordion";

    catItems.forEach(function (item) {
      var details = doc.createElement("details");

      var summary = doc.createElement("summary");
      summary.textContent = item.q;
      details.appendChild(summary);

      var answer = doc.createElement("p");
      answer.textContent = item.a;
      details.appendChild(answer);

      if (item.href) {
        var link = doc.createElement("a");
        link.className = "vk-link";
        link.href = item.href;
        link.textContent = "بیشتر بخوانید";
        link.setAttribute("aria-label", "بیشتر بخوانید: " + item.q);
        if (item.label) link.title = item.label;
        details.appendChild(link);
      }

      accordion.appendChild(details);
      entries.push({
        cat: category.id,
        details: details,
        haystack: normalize(item.q + " " + item.a + " " + (item.label || ""))
      });
    });

    section.appendChild(heading);
    section.appendChild(accordion);
    listEl.appendChild(section);
    groups[category.id] = true;
    groupEls.push({ el: section, id: category.id, counter: counter });
  });

  /* ---------- تراشه‌های دسته ---------- */

  var chips = [];
  var activeCat = "";

  categories.forEach(function (category) {
    if (!category || !category.id || !category.label) return;
    if (!groups[category.id]) return;

    var chip = doc.createElement("button");
    chip.type = "button";
    chip.className = "vk-chip";
    chip.setAttribute("data-faq-cat", category.id);
    chip.setAttribute("aria-pressed", "false");
    chip.addEventListener("click", function () {
      activeCat = activeCat === category.id ? "" : category.id;
      applyFilter();
    });

    chipsEl.appendChild(chip);
    chips.push({ el: chip, id: category.id, label: category.label });
  });

  /* ---------- جستجو، فیلتر و شمارش ---------- */

  function applyFilter() {
    var query = searchInput ? searchInput.value : "";
    var tokens = query
      .trim()
      .split(/[\s\u200c]+/)
      .map(normalize)
      .filter(Boolean);

    var visible = 0;
    var perCat = {};
    var searchHits = {};

    entries.forEach(function (entry) {
      var textMatch = tokens.every(function (token) {
        return entry.haystack.indexOf(token) !== -1;
      });
      if (textMatch) {
        searchHits[entry.cat] = (searchHits[entry.cat] || 0) + 1;
      }
      var match = textMatch && (!activeCat || entry.cat === activeCat);
      entry.details.hidden = !match;
      if (match) {
        visible += 1;
        perCat[entry.cat] = (perCat[entry.cat] || 0) + 1;
      }
    });

    groupEls.forEach(function (group) {
      group.el.hidden = !perCat[group.id];
      group.counter.textContent = faNumber(perCat[group.id] || 0) + " پرسش";
    });

    chips.forEach(function (chip) {
      var count = searchHits[chip.id] || 0;
      chip.el.textContent = chip.label + " (" + faNumber(count) + ")";
      chip.el.setAttribute("aria-pressed", activeCat === chip.id ? "true" : "false");
    });

    if (statusEl) {
      statusEl.textContent = faNumber(visible) + (tokens.length ? " پرسش پیدا شد" : " پرسش حقوقی");
    }

    if (emptyEl) emptyEl.hidden = visible !== 0;
  }

  if (searchInput) {
    searchInput.addEventListener("input", applyFilter);
    searchInput.addEventListener("search", applyFilter);
  }

  applyFilter();
})();
