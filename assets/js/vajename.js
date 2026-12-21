/* واژه‌نامه‌ی حقوقی — ساخت فهرست، جستجوی زنده و پرش به حروف */
(function () {
  "use strict";

  var doc = document;
  var listEl = doc.getElementById("vajename-list");
  var data = window.VK_VAJENAME;

  if (!listEl || !Array.isArray(data) || !data.length) return;

  var ALPHABET = [
    "ا", "ب", "پ", "ت", "ث", "ج", "چ", "ح", "خ", "د", "ذ", "ر", "ز", "ژ", "س",
    "ش", "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ک", "گ", "ل", "م", "ن", "و", "ه", "ی"
  ];

  var LETTER_IDS = {
    ا: "alef", ب: "be", پ: "pe", ت: "te", ث: "se", ج: "jim", چ: "che", ح: "he",
    خ: "khe", د: "dal", ذ: "zal", ر: "re", ز: "ze", ژ: "zhe", س: "sin", ش: "shin",
    ص: "sad", ض: "zad", ط: "ta", ظ: "za", ع: "eyn", غ: "qeyn", ف: "fe", ق: "qaf",
    ک: "kaf", گ: "gaf", ل: "lam", م: "mim", ن: "nun", و: "vav", ه: "heh", ی: "ye"
  };

  var searchInput = doc.getElementById("vajename-search");
  var statusEl = doc.getElementById("vajename-status");
  var emptyEl = doc.getElementById("vajename-empty");
  var lettersEl = doc.getElementById("vajename-letters");

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

  function toEnglishDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (d) { return String(FA_DIGITS.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); });
  }

  /* برای جستجو: یکسان‌سازی ی/ک، حذف اعراب، نشانه‌ها و نیم‌فاصله و فاصله‌ها */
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

  function faNumber(value) {
    try {
      return Number(value).toLocaleString("fa-IR");
    } catch (error) {
      return String(value);
    }
  }

  function letterOf(term) {
    var first = String(term || "").trim().charAt(0);
    return first === "آ" ? "ا" : first;
  }

  var items = data
    .filter(function (item) { return item && item.term && item.def; })
    .slice()
    .sort(function (a, b) { return a.term.localeCompare(b.term, "fa"); });

  /* ---------- ساخت گروه‌ها و کارت‌ها ---------- */

  var groups = {};
  var cardEntries = [];
  var groupEls = [];

  items.forEach(function (item) {
    var letter = letterOf(item.term);
    if (!groups[letter]) groups[letter] = [];
    groups[letter].push(item);
  });

  ALPHABET.forEach(function (letter) {
    var group = groups[letter];
    if (!group || !group.length) return;

    var id = "harf-" + (LETTER_IDS[letter] || "other");
    var section = doc.createElement("section");
    section.className = "vk-vajename__group";
    section.id = id;
    section.setAttribute("data-letter", letter);
    section.setAttribute("aria-labelledby", id + "-title");

    var heading = doc.createElement("h2");
    heading.className = "vk-vajename__letter-title";
    heading.id = id + "-title";
    var glyph = doc.createElement("span");
    glyph.className = "vk-vajename__glyph";
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = letter;
    var label = doc.createElement("span");
    label.className = "vk-vajename__letter-label";
    label.textContent = "واژه‌های حرف " + letter;
    heading.appendChild(glyph);
    heading.appendChild(label);

    var cards = doc.createElement("div");
    cards.className = "vk-vajename__cards";

    group.forEach(function (item) {
      var card = doc.createElement("article");
      card.className = "vk-term";

      var title = doc.createElement("h3");
      title.className = "vk-term__title";
      title.textContent = item.term;

      var definition = doc.createElement("p");
      definition.className = "vk-term__def";
      definition.textContent = item.def;

      card.appendChild(title);
      card.appendChild(definition);

      if (item.href) {
        var link = doc.createElement("a");
        link.className = "vk-link";
        link.href = item.href;
        link.textContent = "بیشتر";
        link.setAttribute("aria-label", "بیشتر: " + item.term);
        if (item.linkLabel) link.title = item.linkLabel;
        card.appendChild(link);
      }

      cards.appendChild(card);
      cardEntries.push({
        card: card,
        letter: letter,
        haystack: normalize(item.term + " " + item.def + " " + (item.linkLabel || ""))
      });
    });

    section.appendChild(heading);
    section.appendChild(cards);
    listEl.appendChild(section);
    groupEls.push(section);
  });

  /* ---------- فهرست حروف ---------- */

  var letterLinks = {};

  if (lettersEl) {
    ALPHABET.forEach(function (letter) {
      var link = doc.createElement("a");
      link.className = "vk-vajename__letter";
      link.href = "#harf-" + (LETTER_IDS[letter] || "other");
      link.setAttribute("data-letter", letter);
      link.textContent = letter;
      if (!groups[letter]) {
        link.classList.add("is-empty");
        link.setAttribute("aria-disabled", "true");
        link.setAttribute("tabindex", "-1");
      }
      lettersEl.appendChild(link);
      letterLinks[letter] = link;
    });
  }

  /* ---------- جستجو و شمارش ---------- */

  function applyFilter() {
    var query = searchInput ? searchInput.value : "";
    var tokens = query
      .trim()
      .split(/[\s\u200c]+/)
      .map(normalize)
      .filter(Boolean);

    var visible = 0;
    var lettersWithHits = {};

    cardEntries.forEach(function (entry) {
      var match = tokens.every(function (token) {
        return entry.haystack.indexOf(token) !== -1;
      });
      entry.card.hidden = !match;
      if (match) {
        visible += 1;
        lettersWithHits[entry.letter] = true;
      }
    });

    groupEls.forEach(function (group) {
      group.hidden = !lettersWithHits[group.getAttribute("data-letter")];
    });

    ALPHABET.forEach(function (letter) {
      var link = letterLinks[letter];
      if (!link || !groups[letter]) return;
      var empty = !lettersWithHits[letter];
      link.classList.toggle("is-empty", empty);
      if (empty) {
        link.setAttribute("aria-disabled", "true");
        link.setAttribute("tabindex", "-1");
      } else {
        link.removeAttribute("aria-disabled");
        link.removeAttribute("tabindex");
      }
    });

    if (statusEl) {
      statusEl.textContent = tokens.length
        ? faNumber(visible) + " اصطلاح پیدا شد"
        : faNumber(visible) + " اصطلاح حقوقی";
    }

    if (emptyEl) emptyEl.hidden = visible !== 0;
  }

  /* پرش به حرف هنگام خالی بودن گروه (با جستجوی فعال) جلوگیری شود */
  ALPHABET.forEach(function (letter) {
    var link = letterLinks[letter];
    if (!link) return;
    link.addEventListener("click", function (event) {
      if (link.classList.contains("is-empty")) event.preventDefault();
    });
  });

  if (searchInput) {
    searchInput.addEventListener("input", applyFilter);
    searchInput.addEventListener("search", applyFilter);
  }

  applyFilter();
})();
