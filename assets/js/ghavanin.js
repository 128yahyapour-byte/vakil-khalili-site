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
    var yearRadios = [].slice.call(doc.querySelectorAll('input[name="gh-year"]'));
    var statusRadios = [].slice.call(doc.querySelectorAll('input[name="gh-status"]'));
    var sortRadios = [].slice.call(doc.querySelectorAll('input[name="gh-sort"]'));

    function numberAttr(el, name, fallback) {
      var raw = el.getAttribute(name);
      if (raw === null || raw === "") return fallback;
      var value = Number(raw);
      return isNaN(value) ? fallback : value;
    }

    var entries = items.map(function (el, index) {
      return {
        el: el,
        index: index,
        cat: el.getAttribute("data-gh-cat") || "",
        site: el.getAttribute("data-gh-site") === "1",
        year: el.getAttribute("data-gh-year") || "",
        yearNum: numberAttr(el, "data-gh-year", 0),
        status: el.getAttribute("data-gh-status") || "valid",
        totalNum: numberAttr(el, "data-gh-total", -1),
        postsNum: numberAttr(el, "data-gh-posts", 0),
        search: normalize(el.getAttribute("data-gh-search") || el.textContent || "")
      };
    });
    var groupEntries = groups.map(function (el) {
      return { el: el, cat: el.getAttribute("data-gh-cat") || "", visible: 0 };
    });
    var gridEntries = [].slice.call(doc.querySelectorAll(".vk-gh-grid")).map(function (grid) {
      return {
        grid: grid,
        items: entries.filter(function (entry) { return entry.el.parentNode === grid; })
      };
    }).filter(function (grid) { return grid.items.length > 0; });

    /* ---------- ماده‌های قانونی: جستجو با همان کادر ---------- */

    var hitBox = doc.querySelector("[data-gh-hits]");
    var hitList = doc.querySelector("[data-gh-hit-list]");
    var hitCount = doc.querySelector("[data-gh-hit-count]");
    var hitEmpty = doc.querySelector("[data-gh-hit-empty]");
    var hitMore = doc.querySelector("[data-gh-hit-more]");
    var hitNext = doc.querySelector("[data-gh-hit-next]");
    var MAX_HITS = 12;

    var lawTitles = {};
    var lawCats = {};
    var lawOrder = {};
    for (var m = 0; m < items.length; m += 1) {
      var lawLink = items[m].querySelector(".vk-gh-card__title a");
      if (!lawLink) continue;
      var lawSlug = (lawLink.getAttribute("href") || "").replace(/^.*ghavanin\//, "").replace(/\.html$/, "");
      if (!lawSlug) continue;
      lawTitles[lawSlug] = (lawLink.textContent || "").trim();
      lawCats[lawSlug] = items[m].getAttribute("data-gh-cat") || "";
      if (lawOrder[lawSlug] === undefined) lawOrder[lawSlug] = m;
    }

    var articleRaw = window.VK_GHAVANIN_ARTICLES || [];
    var articleEntries = [];
    for (var n = 0; n < articleRaw.length; n += 1) {
      var row = articleRaw[n] || [];
      if (!row[3]) continue;
      var articleNumber = normalize(row[1] || "").replace(/[^0-9]/g, "");
      var titleRow = lawTitles[row[0]] || "";
      articleEntries.push({
        law: String(row[0] || ""),
        article: String(row[1] || ""),
        title: String(row[2] || ""),
        slug: String(row[3] || ""),
        number: articleNumber,
        lawTitle: normalize(titleRow),
        search: normalize(`${titleRow} ${row[1] || ""} ${row[2] || ""}`),
      });
    }

    var hitMatches = [];
    var hitShown = 0;

    function buildHit(entry) {
      var li = doc.createElement("li");
      li.className = "vk-gh-hit";
      var link = doc.createElement("a");
      link.href = "ghanoon/" + entry.slug + ".html";
      var law = doc.createElement("span");
      law.className = "vk-gh-hit__law";
      law.textContent = lawTitles[entry.law] || entry.law;
      var num = doc.createElement("strong");
      num.className = "vk-gh-hit__num";
      num.textContent = entry.article;
      var title = doc.createElement("span");
      title.className = "vk-gh-hit__title";
      title.textContent = entry.title;
      var text = doc.createElement("span");
      text.className = "vk-gh-hit__text";
      text.setAttribute("data-hit-text", "");
      var explain = doc.createElement("span");
      explain.className = "vk-gh-hit__explain";
      explain.setAttribute("data-hit-explain", "");
      explain.hidden = true;
      var example = doc.createElement("span");
      example.className = "vk-gh-hit__example";
      example.setAttribute("data-hit-example", "");
      example.hidden = true;
      link.appendChild(law);
      link.appendChild(num);
      link.appendChild(title);
      link.appendChild(text);
      link.appendChild(explain);
      link.appendChild(example);
      li.appendChild(link);
      return li;
    }

    var postCache = {};

    function truncate(text, limit) {
      var value = String(text || "").trim();
      if (!value) return "";
      if (value.length <= limit) return value;
      return value.slice(0, limit).replace(/\s+\S*$/, "") + "…";
    }

    /* پاک‌سازی «— ماده ۲۴۶» از انتهای موضوع در متن‌های انبوه */
    function tidyExample(text) {
      return String(text || "")
        .replace(/\s*[—–-]\s*(?:ماده|اصل)\s*[۰-۹0-9]+(?=\s*(?:[،,؛;.]|است|$))/g, "")
        .replace(/\s+([،,؛;])/g, "$1")
        .trim();
    }

    function applyHitLine(node, label, text) {
      if (!node || !text) return;
      while (node.firstChild) node.removeChild(node.firstChild);
      var strong = doc.createElement("strong");
      strong.textContent = label;
      var body = doc.createElement("span");
      body.textContent = text;
      node.appendChild(strong);
      node.appendChild(body);
      node.hidden = false;
    }

    function paintHitDetails(li, details) {
      if (!details) return;
      applyHitLine(li.querySelector("[data-hit-explain]"), "توضیح: ", details.explain);
      applyHitLine(li.querySelector("[data-hit-example]"), "مثال: ", details.example);
    }

    function fillHitDetails(li, entry) {
      var explainNode = li.querySelector("[data-hit-explain]");
      var exampleNode = li.querySelector("[data-hit-example]");
      if (!explainNode && !exampleNode) return;
      if (!entry || !entry.slug) return;
      var cached = postCache[entry.slug];
      if (cached === false) return;
      if (cached) {
        paintHitDetails(li, cached);
        return;
      }
      if (!window.fetch) return;
      window
        .fetch("tools/daily-posts/posts/" + encodeURIComponent(entry.slug) + ".json", {
          cache: "force-cache",
        })
        .then(function (res) {
          return res && res.ok ? res.json() : null;
        })
        .then(function (data) {
          if (!data || typeof data !== "object") {
            postCache[entry.slug] = false;
            return;
          }
          var source = data.articleText;
          if (!source && Array.isArray(data.simple) && data.simple.length) source = data.simple[0];
          if (!source) source = data.cardSummary;
          var details = {
            explain: truncate(tidyExample(source), 260),
            example: truncate(tidyExample(data.exampleText), 220),
          };
          if (!details.explain && !details.example) {
            postCache[entry.slug] = false;
            return;
          }
          postCache[entry.slug] = details;
          if (!doc.body.contains(li)) return;
          paintHitDetails(li, details);
        })
        .catch(function () {
          postCache[entry.slug] = false;
        });
    }

    function applyHitText(node, text) {
      if (!node) return;
      if (text) {
        node.textContent = text;
        node.className = "vk-gh-hit__text";
      } else {
        node.textContent = "متن این ماده در بانک قوانین سایت در دسترس نیست.";
        node.className = "vk-gh-hit__text vk-gh-hit__text--empty";
      }
    }

    function fillHitText(li, entry) {
      var node = li.querySelector("[data-hit-text]");
      if (!node) return;
      var api = window.VKLawText;
      if (!api || typeof api.getArticle !== "function") {
        node.hidden = true;
        return;
      }
      var titleNode = li.querySelector(".vk-gh-hit__title");
      function apply(text) {
        if (text && titleNode) titleNode.hidden = true;
        if (!text) {
          var note = typeof api.getMissingNote === "function" ? api.getMissingNote(entry.law, entry.number) : "";
          if (note) {
            node.textContent = note;
            node.className = "vk-gh-hit__text vk-gh-hit__text--empty";
            return;
          }
        }
        applyHitText(node, text);
      }
      var cached = typeof api.peek === "function" ? api.peek(entry.law, entry.number) : undefined;
      if (cached !== undefined) {
        apply(cached ? cached.text : null);
        return;
      }
      node.textContent = "در حال خواندن متن ماده…";
      node.className = "vk-gh-hit__text vk-gh-hit__text--loading";
      api.getArticle(entry.law, entry.number).then(function (res) {
        if (!doc.body.contains(li)) return;
        apply(res && res.text ? res.text : null);
      });
    }

    function paintHits() {
      if (!hitList) return;
      while (hitList.firstChild) hitList.removeChild(hitList.firstChild);
      var limit = Math.min(hitMatches.length, hitShown);
      for (var i = 0; i < limit; i += 1) {
        var li = buildHit(hitMatches[i]);
        hitList.appendChild(li);
        fillHitText(li, hitMatches[i]);
        fillHitDetails(li, hitMatches[i]);
      }
      if (hitMore) hitMore.hidden = limit >= hitMatches.length;
      if (hitEmpty) hitEmpty.hidden = !(hitMatches.length === 0 && normalize(input.value) !== "");
    }

    function setHits(list) {
      hitMatches = list;
      hitShown = Math.min(MAX_HITS, list.length);
      if (hitBox) hitBox.hidden = normalize(input.value) === "";
      if (hitCount) hitCount.textContent = faNum(list.length);
      paintHits();
    }

    var FILLER_WORDS = {
      "ماده": 1, "قانون": 1, "اصل": 1, "تبصره": 1, "بند": 1, "مکرر": 1,
      "شماره": 1, "ی": 1, "و": 1, "در": 1, "از": 1, "به": 1, "مربوط": 1
    };

    function parseQuery(raw) {
      var q = normalize(raw)
        .replace(/([^0-9 ])([0-9])/g, "$1 $2")
        .replace(/([0-9])([^0-9 ])/g, "$1 $2");
      var tokens = q.split(" ").filter(Boolean);
      var number = "";
      var words = [];
      for (var i = 0; i < tokens.length; i += 1) {
        var token = tokens[i];
        if (!number && /^[0-9]+$/.test(token)) {
          number = token;
          continue;
        }
        if (FILLER_WORDS[token]) continue;
        words.push(token);
      }
      var lawPhrase = "";
      if (words.length && /(?:^| )(?:ماده|اصل|قانون|تبصره)(?: |$)/.test(q)) {
        lawPhrase = normalize("قانون " + words.join(" "));
      }
      return { q: q, number: number || null, words: words, lawPhrase: lawPhrase };
    }

    function articleMatches(entry, parsed) {
      var i;
      if (parsed.number) {
        if (entry.number !== parsed.number) return false;
        for (i = 0; i < parsed.words.length; i += 1) {
          var word = parsed.words[i];
          if (entry.lawTitle.indexOf(word) === -1 && entry.search.indexOf(word) === -1) return false;
        }
        return true;
      }
      if (!parsed.words.length) return false;
      for (i = 0; i < parsed.words.length; i += 1) {
        if (entry.search.indexOf(parsed.words[i]) === -1) return false;
      }
      return true;
    }

    function hitScore(entry, parsed) {
      var score = 0;
      var i;
      if (parsed.lawPhrase && entry.lawTitle) {
        if (entry.lawTitle === parsed.lawPhrase) score += 100;
        else if (entry.lawTitle.indexOf(parsed.words.join(" ")) !== -1) score += 12;
        else {
          for (i = 0; i < parsed.words.length; i += 1) {
            if (entry.lawTitle.indexOf(parsed.words[i]) !== -1) score += 4;
          }
        }
      } else if (parsed.words.length) {
        for (i = 0; i < parsed.words.length; i += 1) {
          if (entry.lawTitle.indexOf(parsed.words[i]) !== -1) score += 4;
        }
      }
      if (parsed.number && entry.number === parsed.number) score += 5;
      return score;
    }

    if (hitNext) {
      hitNext.addEventListener("click", function () {
        hitShown = Math.min(hitMatches.length, hitShown + MAX_HITS);
        paintHits();
      });
    }

    var activeCat = "all";
    var onlySite = false;
    var activeYear = "";
    var activeStatus = "all";
    var sortMode = "new";

    function compareEntries(a, b) {
      if (sortMode === "old") return a.yearNum - b.yearNum || a.index - b.index;
      if (sortMode === "count") {
        return (
          b.totalNum - a.totalNum ||
          b.postsNum - a.postsNum ||
          b.yearNum - a.yearNum ||
          a.index - b.index
        );
      }
      return b.yearNum - a.yearNum || a.index - b.index;
    }

    function radioChecked(list, value) {
      for (var i = 0; i < list.length; i += 1) list[i].checked = list[i].value === value;
    }

    function bindRadios(list, onChange) {
      for (var i = 0; i < list.length; i += 1) {
        list[i].addEventListener("change", function () {
          if (!this.checked) return;
          onChange(this.value);
          apply();
          updateUrl();
        });
      }
    }

    function updateUrl() {
      if (!window.history || !window.history.replaceState) return;
      var params = new URLSearchParams(window.location.search);
      var q = input.value.trim();
      if (q) params.set("q", q);
      else params.delete("q");
      if (activeCat !== "all") params.set("cat", activeCat);
      else params.delete("cat");
      if (activeYear) params.set("year", activeYear);
      else params.delete("year");
      if (activeStatus !== "all") params.set("status", activeStatus);
      else params.delete("status");
      if (onlySite) params.set("site", "1");
      else params.delete("site");
      if (sortMode !== "new") params.set("sort", sortMode);
      else params.delete("sort");
      var query = params.toString();
      try {
        window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
      } catch (error) {
        /* در پیش‌نمایش‌های محدود، نادیده گرفته می‌شود */
      }
    }

    function apply() {
      var query = normalize(input.value);
      var parsed = parseQuery(input.value);
      var cardQuery = parsed.words.length ? parsed.words.join(" ") : "";
      var shown = 0;
      for (var i = 0; i < groupEntries.length; i += 1) groupEntries[i].visible = 0;

      for (var j = 0; j < entries.length; j += 1) {
        var entry = entries[j];
        var ok =
          (activeCat === "all" || entry.cat === activeCat) &&
          (!activeYear || entry.year === activeYear) &&
          (activeStatus === "all" || entry.status === activeStatus) &&
          (!onlySite || entry.site) &&
          matchesTokens(entry.search, cardQuery);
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

      for (var k = 0; k < gridEntries.length; k += 1) {
        var grid = gridEntries[k];
        var sorted = grid.items.slice().sort(compareEntries);
        for (var s = 0; s < sorted.length; s += 1) grid.grid.appendChild(sorted[s].el);
      }

      if (countEl) countEl.textContent = faNum(shown);
      if (empty) empty.hidden = shown !== 0;

      var scored = [];
      if (parsed.q) {
        for (var a = 0; a < articleEntries.length; a += 1) {
          var art = articleEntries[a];
          if (activeCat !== "all" && lawCats[art.law] !== activeCat) continue;
          if (!articleMatches(art, parsed)) continue;
          scored.push({ art: art, score: hitScore(art, parsed) });
        }
        if (parsed.lawPhrase) {
          var exactLaw = scored.filter(function (row) { return row.art.lawTitle === parsed.lawPhrase; });
          if (exactLaw.length) scored = exactLaw;
        }
        scored.sort(function (x, y) {
          return (
            y.score - x.score ||
            (lawOrder[x.art.law] || 0) - (lawOrder[y.art.law] || 0) ||
            (Number(x.art.number) || 0) - (Number(y.art.number) || 0)
          );
        });
      }
      setHits(scored.map(function (row) { return row.art; }));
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

    bindRadios(yearRadios, function (value) {
      activeYear = value || "";
    });
    bindRadios(statusRadios, function (value) {
      activeStatus = value || "all";
    });
    bindRadios(sortRadios, function (value) {
      sortMode = value || "new";
    });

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
        activeYear = "";
        activeStatus = "all";
        sortMode = "new";
        radioChecked(yearRadios, "");
        radioChecked(statusRadios, "all");
        radioChecked(sortRadios, "new");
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
    var initialYear = initial.get("year") || "";
    if (initialYear && yearRadios.some(function (radio) { return radio.value === initialYear; })) {
      activeYear = initialYear;
      radioChecked(yearRadios, initialYear);
    } else {
      activeYear = "";
      radioChecked(yearRadios, "");
    }
    var initialStatus = initial.get("status") || "all";
    if ((initialStatus === "valid" || initialStatus === "amended") && statusRadios.some(function (radio) { return radio.value === initialStatus; })) {
      activeStatus = initialStatus;
    } else {
      activeStatus = "all";
    }
    radioChecked(statusRadios, activeStatus);
    var initialSort = initial.get("sort") || "new";
    sortMode = initialSort === "old" || initialSort === "count" ? initialSort : "new";
    radioChecked(sortRadios, sortMode);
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
