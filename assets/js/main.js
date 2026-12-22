/* vakil — تعامل‌ها و جلوه‌های حرکتی (بدون وابستگی) */
(function () {
  "use strict";

  var doc = document;

  /* ---------- رمزگشایی متن صفحه‌ها (برای دیدن واضح در گوشی) ---------- */

  (function () {
    var KEY = [
      23, 71, 12, 44, 95, 8, 133, 61, 17, 202, 54, 9, 76, 180, 33, 6,
      141, 88, 25, 194, 3, 167, 59, 14, 112, 204, 47, 82, 19, 129, 66, 35
    ];

    function decode(text) {
      try {
        var binary = window.atob(String(text || ""));
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i) ^ KEY[i % KEY.length];
        }
        if (window.TextDecoder) return new TextDecoder("utf-8").decode(bytes);
        var out = "";
        for (var k = 0; k < bytes.length; k += 1) out += String.fromCharCode(bytes[k]);
        return decodeURIComponent(escape(out));
      } catch (error) {
        return "";
      }
    }

    var nodes = doc.querySelectorAll(".vk-x[data-x]");
    for (var n = 0; n < nodes.length; n += 1) {
      if (!nodes[n].textContent) nodes[n].textContent = decode(nodes[n].getAttribute("data-x"));
    }

    var attrs = ["placeholder", "title", "alt", "aria-label"];
    for (var a = 0; a < attrs.length; a += 1) {
      var attr = attrs[a];
      var list = doc.querySelectorAll("[data-x-" + attr + "]");
      for (var j = 0; j < list.length; j += 1) {
        list[j].setAttribute(attr, decode(list[j].getAttribute("data-x-" + attr)));
      }
    }
  })();

  var root = doc.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var hasIO = "IntersectionObserver" in window;

  /* بدون جاوااسکریپت هیچ متنی پنهان نمی‌شود؛ کلاس فقط با JS اضافه می‌شود */
  root.classList.add("vk-js");

  /* ---------- نوار پیشرفت اسکرول ---------- */

  var progress = doc.createElement("div");
  progress.className = "vk-progress";
  progress.setAttribute("aria-hidden", "true");
  doc.body.appendChild(progress);

  var progressQueued = false;

  function paintProgress() {
    progressQueued = false;
    var max = root.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    progress.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
  }

  function queueProgress() {
    if (progressQueued) return;
    progressQueued = true;
    window.requestAnimationFrame(paintProgress);
  }

  window.addEventListener("scroll", queueProgress, { passive: true });
  window.addEventListener("resize", queueProgress);
  paintProgress();

  /* ---------- منوی موبایل ---------- */

  var burger = doc.querySelector(".vk-burger");
  var nav = doc.querySelector(".vk-demo-nav");

  if (burger && nav) {
    burger.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      doc.body.classList.toggle("vk-menu-open", open);
    });

    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        nav.classList.remove("is-open");
        burger.setAttribute("aria-expanded", "false");
        doc.body.classList.remove("vk-menu-open");
      }
    });

    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && nav.classList.contains("is-open")) {
        nav.classList.remove("is-open");
        burger.setAttribute("aria-expanded", "false");
        doc.body.classList.remove("vk-menu-open");
        burger.focus();
      }
    });
  }

  /* ---------- سربرگ هنگام اسکرول ---------- */

  var header = doc.querySelector(".vk-header");

  function paintHeader() {
    if (header) {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    }
    queueProgress();
  }

  window.addEventListener("scroll", paintHeader, { passive: true });
  paintHeader();

  /* ---------- آیتم‌های بالای سایت: حذف آرشیو و افزودن ماشین‌حساب حقوقی ---------- */

  (function () {
    var actions = doc.querySelector(".vk-header__actions");
    if (!actions) return;

    var script = doc.currentScript;
    var base = script && script.src
      ? script.src.replace(/assets\/js\/main\.js(?:[?#].*)?$/, "")
      : "";
    if (!base) {
      var canonical = doc.querySelector('link[rel="canonical"]');
      if (canonical && canonical.href) {
        try {
          base = new URL("/", canonical.href).href;
        } catch (error) {
          base = "";
        }
      }
    }

    var archiveLink = actions.querySelector('.vk-header__nav[href$="ghanoon-archive.html"]');
    if (archiveLink && archiveLink.parentNode) {
      archiveLink.parentNode.removeChild(archiveLink);
    }

    if (!actions.querySelector('.vk-header__nav[href$="mashinhesab.html"]')) {
      var calcLink = doc.createElement("a");
      calcLink.className = "vk-header__nav";
      calcLink.href = base + "mashinhesab.html";
      calcLink.textContent = "ماشین‌حساب حقوقی";
      var phoneLink = actions.querySelector(".vk-btn");
      if (phoneLink && phoneLink.parentNode === actions) {
        actions.insertBefore(calcLink, phoneLink);
      } else {
        actions.appendChild(calcLink);
      }
    }
  })();

  /* ---------- سال پابرگ ---------- */

  var year = doc.querySelector("[data-vk-year]");
  if (year) {
    try {
      year.textContent = new Intl.DateTimeFormat("fa-IR", { year: "numeric" }).format(new Date());
    } catch (error) {
      /* سال پیش‌فرض در HTML می‌ماند */
    }
  }

  /* ---------- نوار اعتماد: دوبرابر کردن برای حلقه‌ی بی‌درز ---------- */

  var track = doc.querySelector(".vk-trust__track");
  var trustList = doc.querySelector(".vk-trust__list");

  if (track && trustList && !reduceMotion) {
    var clone = trustList.cloneNode(true);
    clone.setAttribute("aria-hidden", "true");
    track.appendChild(clone);
  }

  /* ---------- ورود بخش‌ها با پلّه‌بندی ---------- */

  var revealables = [].slice.call(doc.querySelectorAll(".vk-reveal"));

  if (hasIO && !reduceMotion) {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var siblings = [].slice.call(
            entry.target.parentElement ? entry.target.parentElement.children : []
          ).filter(function (el) { return el.classList.contains("vk-reveal"); });
          var index = Math.max(0, siblings.indexOf(entry.target));
          entry.target.style.setProperty("--vk-stagger", (index % 4) * 0.09 + "s");
          entry.target.classList.add("is-in");
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" }
    );
    revealables.forEach(function (el) { revealObserver.observe(el); });

    /* نخ طلایی بخش «روش کار» */
    var steps = doc.querySelector(".vk-steps");
    if (steps) {
      var stepsObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              steps.classList.add("is-in");
              stepsObserver.disconnect();
            }
          });
        },
        { threshold: 0.2 }
      );
      stepsObserver.observe(steps);
    }
  } else {
    revealables.forEach(function (el) { el.classList.add("is-in"); });
    var stepsNoIO = doc.querySelector(".vk-steps");
    if (stepsNoIO) stepsNoIO.classList.add("is-in");
  }

  /* ---------- شمارنده‌ی آمار (ارقام فارسی) ---------- */

  var counters = [].slice.call(doc.querySelectorAll("[data-count]"));

  function formatFa(value, suffix) {
    var text = value.toLocaleString("fa-IR");
    return suffix ? text + suffix : text;
  }

  if (hasIO && !reduceMotion && counters.length) {
    var counterObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          counterObserver.unobserve(el);
          var target = parseInt(el.getAttribute("data-count"), 10) || 0;
          var suffix = el.getAttribute("data-suffix") || "";
          var started = null;
          var duration = 1500;

          function step(timestamp) {
            if (started === null) started = timestamp;
            var t = Math.min(1, (timestamp - started) / duration);
            var eased = 1 - Math.pow(1 - t, 3);
            el.textContent = formatFa(Math.round(target * eased), suffix);
            if (t < 1) window.requestAnimationFrame(step);
          }

          window.requestAnimationFrame(step);
        });
      },
      { threshold: 0.6 }
    );
    counters.forEach(function (el) { counterObserver.observe(el); });
  }

  /* ---------- تیلت سه‌بعدی کارت پروانه (فقط نشانگر دقیق) ---------- */

  var tiltEl = doc.querySelector("[data-tilt]");

  if (tiltEl && finePointer && !reduceMotion) {
    var BASE_ROTATE = 2.2;

    tiltEl.addEventListener("pointermove", function (event) {
      var rect = tiltEl.getBoundingClientRect();
      var x = (event.clientX - rect.left) / rect.width - 0.5;
      var y = (event.clientY - rect.top) / rect.height - 0.5;
      tiltEl.style.transform =
        "rotate(" + BASE_ROTATE + "deg) rotateY(" + (x * -7).toFixed(2) +
        "deg) rotateX(" + (y * 7).toFixed(2) + "deg)";
    });

    tiltEl.addEventListener("pointerleave", function () {
      tiltEl.style.transform = "rotate(" + BASE_ROTATE + "deg)";
    });
  }

  /* ---------- پرسش‌های متداول: باز بودن یک پرسش در هر لحظه ---------- */

  var accordions = [].slice.call(doc.querySelectorAll(".vk-accordion details"));

  accordions.forEach(function (item) {
    item.addEventListener("toggle", function () {
      if (!item.open) return;
      accordions.forEach(function (other) {
        if (other !== item) other.open = false;
      });
    });
  });

  /* ---------- اسکلتون و نمایش نرم تصویر پرتره ---------- */

  var portrait = doc.querySelector(".vk-idcard__photo");
  var portraitLoading = doc.querySelector(".vk-idcard__loading");

  function portraitReady() {
    if (portrait) portrait.classList.add("is-loaded");
    if (portraitLoading) portraitLoading.classList.add("is-done");
  }

  if (portrait) {
    if (portrait.complete && portrait.naturalWidth > 0) {
      portraitReady();
    } else {
      portrait.addEventListener("load", portraitReady);
      portrait.addEventListener("error", portraitReady);
    }
  }

  /* ---------- فهرست ماده‌های قانونی: نمایش تدریجی با دکمه‌ی «بیشتر» ---------- */

  var MORE_BATCH = 12; // هم‌راستا با INDEX_BATCH در tools/daily-posts/generate.mjs
  var moreLists = [];

  [].slice.call(doc.querySelectorAll("[data-vk-more]")).forEach(function (wrap) {
    var list = doc.getElementById(wrap.getAttribute("data-vk-more"));
    var button = wrap.querySelector("[data-vk-more-btn]");
    var status = wrap.querySelector("[data-vk-more-status]");
    if (!list || !button) return;

    var cards = [].slice.call(list.querySelectorAll(".vk-card"));

    /* کارت‌های بعد از دسته‌ی اول فقط با جاوااسکریپت پنهان می‌شوند؛ بدون آن همه دیده می‌شوند */
    cards.forEach(function (card, index) {
      if (index >= MORE_BATCH) card.classList.add("vk-card--more");
    });

    if (!list.querySelector(".vk-card--more")) return;

    function faCount(value) {
      try {
        return value.toLocaleString("fa-IR");
      } catch (error) {
        return String(value);
      }
    }

    function updateMore() {
      var remaining = list.querySelectorAll(".vk-card--more").length;
      var shown = cards.length - remaining;
      if (status) {
        status.textContent =
          "نمایش " + faCount(shown) + " از " + faCount(cards.length) + " ماده";
        status.hidden = remaining === 0;
      }
      button.hidden = remaining === 0;
    }

    button.addEventListener("click", function () {
      var next = [].slice.call(list.querySelectorAll(".vk-card--more")).slice(0, MORE_BATCH);
      next.forEach(function (card) {
        card.classList.remove("vk-card--more");
        if (revealObserver) revealObserver.observe(card);
      });
      updateMore();
      if (button.hidden && next.length) {
        var link = next[0].querySelector("a");
        if (link) link.focus();
      }
    });

    wrap.hidden = false;
    updateMore();
    moreLists.push({ wrap: wrap, update: updateMore });
  });

  /* ---------- ذخیره برای خواندن بعدی: کلید جدا برای هر صفحه، بدون ارسال داده ---------- */

  var SAVED_PREFIX = "vk-saved-page:";
  var SAVED_UNAVAILABLE =
    "مرورگر اجازه‌ی ذخیره‌ی محلی را نمی‌دهد؛ این مطلب فقط تا بستن همین صفحه در حافظه می‌ماند و پس از بستن پاک می‌شود.";
  var savedMemory = {};
  var savedStore = (function () {
    try {
      var store = window.localStorage;
      var test = SAVED_PREFIX + "test";
      store.setItem(test, "1");
      store.removeItem(test);
      return store;
    } catch (error) {
      return null;
    }
  })();

  function savedNormalizeId(value) {
    var clean = String(value || "").split("?")[0].split("#")[0];
    var at = clean.indexOf("/ghanoon/");
    if (at !== -1) return "ghanoon/" + clean.slice(at + "/ghanoon/".length);
    var guide = clean.match(/(?:^|\/)(vakil-[^\/]+\.html)$/);
    if (guide) return guide[1];
    return clean.replace(/^\/+/, "");
  }

  function savedIs(id) {
    if (!id) return false;
    if (Object.prototype.hasOwnProperty.call(savedMemory, id)) return savedMemory[id];
    if (!savedStore) return false;
    try {
      return savedStore.getItem(SAVED_PREFIX + id) === "1";
    } catch (error) {
      return false;
    }
  }

  function savedWrite(id, on) {
    if (!id) return false;
    if (!savedStore) {
      savedMemory[id] = on;
      return false;
    }
    try {
      if (on) savedStore.setItem(SAVED_PREFIX + id, "1");
      else savedStore.removeItem(SAVED_PREFIX + id);
      delete savedMemory[id];
      return true;
    } catch (error) {
      savedMemory[id] = on;
      return false;
    }
  }

  function savedCardId(card) {
    if (!card || !card.querySelectorAll) return "";
    var links = card.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i += 1) {
      var href = links[i].getAttribute("href") || "";
      if (!/\.html(?:[?#]|$)/.test(href)) continue;
      var id = savedNormalizeId(href);
      if (/^vakil-[^\/]+\.html$/.test(id) || /^ghanoon\/[^\/]+\.html$/.test(id)) return id;
    }
    return "";
  }

  function savedNumber(value) {
    try {
      return Number(value).toLocaleString("fa-IR");
    } catch (error) {
      return String(value);
    }
  }

  /* دکمه‌ی «ذخیره برای بعد» کنار عنوان صفحه‌های راهنما و ماده */

  (function () {
    var canonical = doc.querySelector('link[rel="canonical"]');
    var url = canonical && canonical.href ? canonical.href : window.location.href;
    var path = "";
    try {
      path = savedNormalizeId(new URL(url, window.location.href).pathname);
    } catch (error) {
      path = savedNormalizeId(window.location.pathname || "");
    }
    if (!/^(?:vakil-[^\/]+\.html|ghanoon\/[^\/]+\.html)$/.test(path)) return;

    var title = doc.querySelector(".vk-hero__title");
    if (!title) return;

    var box = doc.createElement("div");
    box.className = "vk-save";

    var button = doc.createElement("button");
    button.type = "button";
    button.className = "vk-save__btn";
    button.setAttribute("aria-pressed", "false");
    button.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>' +
      '<span class="vk-save__label"></span>';

    var label = button.querySelector(".vk-save__label");
    var message = doc.createElement("p");
    message.className = "vk-save__msg";
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    message.hidden = true;

    function paint() {
      var on = savedIs(path);
      button.setAttribute("aria-pressed", on ? "true" : "false");
      label.textContent = on ? "ذخیره شد" : "ذخیره برای بعد";
    }

    if (!savedStore) {
      message.hidden = false;
      message.textContent = SAVED_UNAVAILABLE;
    }

    button.addEventListener("click", function () {
      var stored = savedWrite(path, !savedIs(path));
      message.hidden = stored;
      if (!stored) message.textContent = SAVED_UNAVAILABLE;
      paint();
    });

    paint();
    box.appendChild(button);
    box.appendChild(message);

    var actions = doc.querySelector(".vk-hero__actions");
    if (actions && actions.parentNode) {
      actions.parentNode.insertBefore(box, actions.nextSibling);
    } else if (title.parentNode) {
      title.parentNode.insertBefore(box, title.nextSibling);
    }
  })();

  /* ---------- جستجو و فیلتر مقاله‌ها: راهنماها و ماده‌های قانونی ---------- */

  var filterBar = doc.querySelector("[data-vk-filter]");

  if (filterBar) {
    var filterInput = filterBar.querySelector("[data-vk-filter-input]");
    var filterChips = [].slice.call(filterBar.querySelectorAll("[data-vk-filter-cat]"));
    var filterStatus = filterBar.querySelector("[data-vk-filter-status]");
    var filterSections = ["daily-posts", "guides"]
      .map(function (id) { return doc.getElementById(id); })
      .filter(function (section) { return !!section; });
    var savedToggle = filterBar.querySelector("[data-vk-saved-toggle]");
    var savedNum = savedToggle ? savedToggle.querySelector("[data-vk-saved-count]") : null;
    var savedOnly = false;

    function countSaved() {
      var count = 0;
      filterCards.forEach(function (entry) {
        if (savedIs(entry.id)) count += 1;
      });
      return count;
    }

    function normalizeFa(text) {
      return String(text || "")
        .toLowerCase()
        .replace(/[يى]/g, "ی")
        .replace(/ك/g, "ک")
        .replace(/[ةۀ]/g, "ه")
        .replace(/[أإآ]/g, "ا")
        .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
        .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
        .replace(/[\u064B-\u065F\u0670]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    }

    function faNumber(value) {
      try {
        return value.toLocaleString("fa-IR");
      } catch (error) {
        return String(value);
      }
    }

    var dailyCategories = {};
    var categoryData = doc.getElementById("daily-categories");

    if (categoryData) {
      try {
        dailyCategories = JSON.parse(categoryData.textContent || "{}") || {};
      } catch (error) {
        dailyCategories = {};
      }
    }

    function slugOf(card) {
      var link = card.querySelector('a[href*="ghanoon/"]');
      if (!link) return "";
      var href = link.getAttribute("href") || "";
      return href.slice(href.lastIndexOf("/") + 1).replace(/\.html$/, "");
    }

    var filterCards = [].slice.call(
      doc.querySelectorAll("#daily-posts-list .vk-card, #guides-list .vk-card")
    ).map(function (card) {
      var rawCategory = card.getAttribute("data-category") || dailyCategories[slugOf(card)] || "";
      return {
        card: card,
        section: card.closest ? card.closest("section") : null,
        id: savedCardId(card),
        cats: rawCategory.split(/\s+/).filter(Boolean),
        text: normalizeFa(card.textContent)
      };
    });

    var activeCategory = "all";

    function applyFilter() {
      var tokens = normalizeFa(filterInput ? filterInput.value : "").split(" ").filter(Boolean);
      var active = tokens.length > 0 || activeCategory !== "all" || savedOnly;
      var matches = 0;
      var hits = {};

      if (savedNum) savedNum.textContent = faNumber(countSaved());
      if (savedToggle) savedToggle.setAttribute("aria-pressed", savedOnly ? "true" : "false");

      filterCards.forEach(function (entry) {
        var sameCategory =
          activeCategory === "all" || entry.cats.indexOf(activeCategory) !== -1;
        var sameText = tokens.every(function (token) {
          return entry.text.indexOf(token) !== -1;
        });
        var sameSaved = !savedOnly || savedIs(entry.id);
        var hit = sameCategory && sameText && sameSaved;

        entry.card.classList.toggle("vk-card--filter-out", !hit);
        entry.card.classList.toggle("vk-card--filter-open", hit && active);
        if (hit && active) entry.card.classList.add("is-in");

        if (hit) {
          matches += 1;
          if (entry.section) hits[entry.section.id] = true;
        }
      });

      filterSections.forEach(function (section) {
        section.hidden = active && !hits[section.id];
      });

      moreLists.forEach(function (item) {
        item.wrap.hidden = active;
        if (!active) item.update();
      });

      if (filterStatus) {
        filterStatus.hidden = !active;
        if (!active) {
          filterStatus.textContent = "";
        } else if (matches) {
          filterStatus.textContent = faNumber(matches) + " نتیجه پیدا شد";
        } else if (savedOnly && !savedStore) {
          filterStatus.textContent =
            "مرورگر اجازه‌ی ذخیره‌ی محلی را نمی‌دهد؛ ذخیره‌شده‌ای در این مرورگر نگه داشته نمی‌شود.";
        } else if (savedOnly && countSaved() === 0) {
          filterStatus.textContent = "";
          filterStatus.appendChild(doc.createTextNode("هنوز مطلبی ذخیره نکرده‌اید؛ "));
          var guideLink = doc.createElement("a");
          guideLink.className = "vk-link";
          guideLink.href = "articles.html#guides";
          guideLink.textContent = "راهنماهای حقوقی";
          filterStatus.appendChild(guideLink);
          filterStatus.appendChild(
            doc.createTextNode(" را ببینید و با دکمه‌ی «ذخیره برای بعد» ذخیره کنید.")
          );
        } else {
          filterStatus.textContent =
            "موردی با این جستجو پیدا نشد؛ عبارت دیگری را امتحان کنید.";
        }
      }
    }

    if (savedToggle) {
      savedToggle.addEventListener("click", function () {
        savedOnly = !savedOnly;
        applyFilter();
      });
    }

    filterChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        activeCategory = chip.getAttribute("data-vk-filter-cat") || "all";
        filterChips.forEach(function (other) {
          other.setAttribute("aria-pressed", other === chip ? "true" : "false");
        });
        applyFilter();
      });
    });

    if (filterInput) {
      filterInput.addEventListener("input", applyFilter);
      filterInput.addEventListener("search", applyFilter);
    }

    filterBar.hidden = false;
    applyFilter();
  }

  /* ---------- فیلتر «ذخیره‌شده‌ها» در آرشیو ماده‌های قانونی ---------- */

  (function () {
    var bar = doc.querySelector("[data-vk-saved-bar]");
    if (!bar) return;

    var toggle = bar.querySelector("[data-vk-saved-toggle]");
    var num = toggle ? toggle.querySelector("[data-vk-saved-count]") : null;
    var status = bar.querySelector("[data-vk-saved-status]");
    if (!toggle) return;

    var items = [].slice.call(doc.querySelectorAll(".vk-archive__item")).map(function (item) {
      var link = item.querySelector("a[href]");
      return {
        item: item,
        id: link ? savedNormalizeId(link.getAttribute("href")) : "",
        section: item.closest ? item.closest("section") : null
      };
    }).filter(function (entry) { return !!entry.id; });

    var sections = [];
    items.forEach(function (entry) {
      if (entry.section && sections.indexOf(entry.section) === -1) sections.push(entry.section);
    });

    var savedOnly = false;

    function countSaved() {
      var total = 0;
      items.forEach(function (entry) {
        if (savedIs(entry.id)) total += 1;
      });
      return total;
    }

    function applySaved() {
      var total = countSaved();
      var matched = 0;
      var hits = {};

      items.forEach(function (entry) {
        var on = savedIs(entry.id);
        entry.item.hidden = savedOnly && !on;
        if (savedOnly && on) {
          matched += 1;
          if (entry.section) hits[entry.section.id] = true;
        }
      });

      sections.forEach(function (section) {
        section.hidden = savedOnly && !hits[section.id];
      });

      if (num) num.textContent = savedNumber(total);
      toggle.setAttribute("aria-pressed", savedOnly ? "true" : "false");

      if (status) {
        status.textContent = "";
        status.hidden = !savedOnly;
        if (!savedOnly) return;

        if (!savedStore) {
          status.textContent =
            "مرورگر اجازه‌ی ذخیره‌ی محلی را نمی‌دهد؛ ذخیره‌شده‌ای در این مرورگر نگه داشته نمی‌شود.";
        } else if (!total) {
          status.appendChild(doc.createTextNode("هنوز مطلبی ذخیره نکرده‌اید؛ "));
          var guideLink = doc.createElement("a");
          guideLink.className = "vk-link";
          guideLink.href = "articles.html";
          guideLink.textContent = "راهنماهای حقوقی";
          status.appendChild(guideLink);
          status.appendChild(
            doc.createTextNode(" را ببینید و با دکمه‌ی «ذخیره برای بعد» ذخیره کنید.")
          );
        } else {
          status.textContent = savedNumber(matched) + " مطلب ذخیره‌شده نمایش داده شد";
        }
      }
    }

    toggle.addEventListener("click", function () {
      savedOnly = !savedOnly;
      applySaved();
    });

    bar.hidden = false;
    applySaved();
  })();

  /* ---------- فهرست مطالب: اسکرول نرم و مشخص کردن بخش جاری ---------- */

  [].slice.call(doc.querySelectorAll(".vk-toc")).forEach(function (toc) {
    var links = [].slice.call(toc.querySelectorAll('a[href^="#"]'));
    if (!links.length) return;

    var sections = links
      .map(function (link) {
        return doc.getElementById(link.getAttribute("href").slice(1));
      })
      .filter(function (el) { return el; });

    function paintToc() {
      var current = null;
      sections.forEach(function (section) {
        if (section.getBoundingClientRect().top <= 120) current = section;
      });
      links.forEach(function (link) {
        var on = current && link.getAttribute("href") === "#" + current.id;
        if (on) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      });
    }

    var tocQueued = false;
    function queueToc() {
      if (tocQueued) return;
      tocQueued = true;
      window.requestAnimationFrame(function () {
        tocQueued = false;
        paintToc();
      });
    }

    links.forEach(function (link) {
      link.addEventListener("click", function (event) {
        var id = link.getAttribute("href").slice(1);
        var target = doc.getElementById(id);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        if (history.pushState) history.pushState(null, "", "#" + id);
      });
    });

    window.addEventListener("scroll", queueToc, { passive: true });
    window.addEventListener("resize", queueToc);
    paintToc();
  });

  /* ---------- دکمه‌های اشتراک‌گذاری: کپی لینک با پیام چند ثانیه‌ای ---------- */

  [].slice.call(doc.querySelectorAll('[data-vk-share="copy"]')).forEach(function (button) {
    var label = button.getAttribute("data-vk-share-label") || "لینک کپی شد";
    var original = button.textContent;
    var timer = null;

    function showCopied() {
      button.textContent = label;
      button.classList.add("is-copied");
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        button.textContent = original;
        button.classList.remove("is-copied");
        timer = null;
      }, 2500);
    }

    function fallbackCopy(text) {
      var field = doc.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.top = "-1000px";
      field.style.opacity = "0";
      doc.body.appendChild(field);
      field.select();
      var ok = false;
      try {
        ok = doc.execCommand("copy");
      } catch (error) {
        ok = false;
      }
      doc.body.removeChild(field);
      if (ok) showCopied();
    }

    button.addEventListener("click", function () {
      var text = button.getAttribute("data-vk-share-url") || window.location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(showCopied, function () {
          fallbackCopy(text);
        });
      } else {
        fallbackCopy(text);
      }
    });
  });

  /* ---------- فرم درخواست مشاوره: ساخت متن و ارسال با واتساپ یا تلگرام ---------- */

  var consultForm = doc.getElementById("consult-form");

  if (consultForm) {
    var consultResult = doc.getElementById("consult-result");
    var consultWa = doc.getElementById("consult-wa");
    var consultTg = doc.getElementById("consult-tg");
    var consultFields = ["consult-name", "consult-phone", "consult-type", "consult-subject"]
      .map(function (id) { return doc.getElementById(id); })
      .filter(function (field) { return field; });

    function validateConsultField(field) {
      var value = field.value.trim();
      var message = "";

      if (field.id === "consult-name") {
        if (value.length < 2) message = "نام و نام خانوادگی را کامل بنویسید.";
      } else if (field.id === "consult-phone") {
        var phone = value
          .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
          .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
          .replace(/[\s\-()]/g, "");
        if (!/^(?:\+98|0098|98|0)?9\d{9}$/.test(phone)) {
          message = "شماره‌ی تماس را درست وارد کنید؛ مثلاً ۰۹۱۵۱۱۱۱۱۱۱.";
        }
      } else if (field.id === "consult-type") {
        if (!value) message = "نوع پرونده را انتخاب کنید.";
      } else if (field.id === "consult-subject") {
        if (value.length < 10) message = "شرح موضوع را کمی کامل‌تر بنویسید (حداقل ۱۰ نویسه).";
      }

      var error = doc.getElementById(field.getAttribute("aria-describedby"));
      field.setAttribute("aria-invalid", message ? "true" : "false");
      if (error) {
        error.textContent = message;
        error.hidden = !message;
      }

      return !message;
    }

    consultFields.forEach(function (field) {
      var eventName = field.tagName === "SELECT" ? "change" : "input";
      field.addEventListener(eventName, function () {
        if (field.getAttribute("aria-invalid") === "true") validateConsultField(field);
      });
    });

    consultForm.addEventListener("submit", function (event) {
      event.preventDefault();

      var firstInvalid = null;

      consultFields.forEach(function (field) {
        if (!validateConsultField(field) && !firstInvalid) firstInvalid = field;
      });

      if (firstInvalid) {
        if (consultResult) consultResult.hidden = true;
        firstInvalid.focus();
        return;
      }

      var message = [
        "سلام، درخواست مشاوره از سایت vakilkhalili.ir",
        "",
        "نام: " + doc.getElementById("consult-name").value.trim(),
        "شماره تماس: " + doc.getElementById("consult-phone").value.trim(),
        "نوع پرونده: " + doc.getElementById("consult-type").value.trim(),
        "موضوع: " + doc.getElementById("consult-subject").value.trim()
      ].join("\n");

      var encoded = encodeURIComponent(message);

      if (consultWa) {
        consultWa.href = "https://wa.me/989151195197?text=" + encoded;
      }

      if (consultTg) {
        consultTg.href =
          "https://t.me/share/url?url=" +
          encodeURIComponent("https://vakilkhalili.ir/") +
          "&text=" + encoded;
      }

      if (consultResult) {
        consultResult.hidden = false;
        consultResult.focus();
      }
    });
  }

  /* ---------- جستجوی سریع سراسری (بدون کتابخانه‌ی بیرونی) ---------- */

  (function () {
    var actions = doc.querySelector(".vk-header__actions");
    if (!actions || !doc.body) return;

    var script = doc.currentScript;
    var base = "";
    if (script && script.src) {
      base = script.src.replace(/assets\/js\/main\.js(?:[?#].*)?$/, "");
    }

    function el(tag, className, text) {
      var node = doc.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function faNum(value) {
      try {
        return Number(value).toLocaleString("fa-IR");
      } catch (error) {
        return String(value);
      }
    }

    /* ---------- دکمه‌ی ذره‌بین کنار لینک «مقالات قانونی» ---------- */

    var button = doc.createElement("button");
    button.type = "button";
    button.className = "vk-search__btn";
    button.setAttribute("aria-label", "جستجوی سریع در سایت");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "vk-search");
    button.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

    var navLink = actions.querySelector(".vk-header__nav");
    if (navLink && navLink.nextSibling) {
      actions.insertBefore(button, navLink.nextSibling);
    } else if (navLink) {
      actions.appendChild(button);
    } else {
      actions.insertBefore(button, actions.firstChild);
    }

    /* ---------- پنل کشویی جستجو ---------- */

    var panel = el("div", "vk-search");
    panel.id = "vk-search";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "vk-search-label");

    var backdrop = el("div", "vk-search__backdrop");
    backdrop.setAttribute("data-vk-search-close", "");

    var box = el("div", "vk-search__panel");
    var form = el("form", "vk-search__form");
    form.setAttribute("role", "search");
    form.setAttribute("novalidate", "");

    var label = el("label", "vk-search__label", "جستجوی سریع در سایت");
    label.id = "vk-search-label";
    label.setAttribute("for", "vk-search-input");

    var row = el("div", "vk-search__row");
    var input = el("input", "vk-search__input");
    input.id = "vk-search-input";
    input.type = "search";
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("placeholder", "مثلاً مهریه، خسارت تأخیر، تجدیدنظر…");
    input.setAttribute("aria-describedby", "vk-search-status");

    var closeBtn = el("button", "vk-search__close", "بستن");
    closeBtn.type = "button";
    closeBtn.setAttribute("data-vk-search-close", "");

    row.appendChild(input);
    row.appendChild(closeBtn);
    form.appendChild(label);
    form.appendChild(row);

    var status = el("p", "vk-search__status");
    status.id = "vk-search-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    var results = el("ul", "vk-search__results");
    results.id = "vk-search-results";

    var empty = el("p", "vk-search__empty");
    empty.id = "vk-search-empty";
    empty.hidden = true;
    empty.appendChild(doc.createTextNode("چیزی با این عبارت پیدا نشد؛ عبارت دیگری را امتحان کنید یا "));
    var contact = el("a", "", "با دفتر تماس بگیرید");
    contact.href = "tel:+989151195197";
    empty.appendChild(contact);
    empty.appendChild(doc.createTextNode("."));

    box.appendChild(form);
    box.appendChild(status);
    box.appendChild(results);
    box.appendChild(empty);
    panel.appendChild(backdrop);
    panel.appendChild(box);
    doc.body.appendChild(panel);

    /* ---------- فهرست و جستجو ---------- */

    var index = null;
    var loading = false;
    var waiting = [];

    function ensureIndex(after) {
      if (index) {
        after(index);
        return;
      }
      waiting.push(after);
      if (loading) return;
      loading = true;
      var scriptNode = doc.createElement("script");
      scriptNode.src = base + "assets/js/search-index.js";
      scriptNode.async = true;
      scriptNode.onload = function () {
        loading = false;
        index = window.VK_SEARCH_INDEX || { items: [] };
        var callbacks = waiting;
        waiting = [];
        callbacks.forEach(function (callback) {
          callback(index);
        });
      };
      scriptNode.onerror = function () {
        loading = false;
        index = { items: [] };
        var callbacks = waiting;
        waiting = [];
        callbacks.forEach(function (callback) {
          callback(index);
        });
      };
      doc.head.appendChild(scriptNode);
    }

    var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
    var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

    /* یک‌به‌یک حرف‌ها را هم‌شکل می‌کند تا جای متن پیدا شده هم‌جای خودش بماند */
    function normalize(text) {
      return String(text || "")
        .toLowerCase()
        .replace(/ي/g, "ی")
        .replace(/ى/g, "ی")
        .replace(/ك/g, "ک")
        .replace(/ة/g, "ه")
        .replace(/ۀ/g, "ه")
        .replace(/[أإآ]/g, "ا")
        .replace(/[\u200c\u200d\u200e\u200f]/g, " ")
        .replace(/[۰-۹]/g, function (d) {
          return String(FA_DIGITS.indexOf(d));
        })
        .replace(/[٠-٩]/g, function (d) {
          return String(AR_DIGITS.indexOf(d));
        })
        .replace(/\s/g, " ");
    }

    function tokensOf(query) {
      return normalize(query).split(" ").filter(Boolean);
    }

    function titleMatches(item, tokens) {
      var title = normalize(item.title || "");
      for (var i = 0; i < tokens.length; i += 1) {
        if (title.indexOf(tokens[i]) === -1) return false;
      }
      return true;
    }

    function itemMatches(item, tokens) {
      var title = normalize(item.title || "");
      var text = normalize(item.text || "");
      for (var i = 0; i < tokens.length; i += 1) {
        if (title.indexOf(tokens[i]) === -1 && text.indexOf(tokens[i]) === -1) return false;
      }
      return true;
    }

    function snippetOf(item, tokens) {
      var text = String(item.text || "");
      var norm = normalize(text);
      var at = -1;
      for (var i = 0; i < tokens.length; i += 1) {
        var found = norm.indexOf(tokens[i]);
        if (found !== -1 && (at === -1 || found < at)) at = found;
      }
      if (at === -1) {
        return text.length > 130 ? text.slice(0, 130) + "…" : text;
      }
      var start = Math.max(0, at - 50);
      var end = Math.min(text.length, at + 90);
      return (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
    }

    function clearResults() {
      while (results.firstChild) results.removeChild(results.firstChild);
    }

    function render(items, tokens) {
      clearResults();
      if (!tokens.length) {
        status.textContent = "";
        empty.hidden = true;
        return;
      }
      if (!items.length) {
        status.textContent = "نتیجه‌ای پیدا نشد.";
        empty.hidden = false;
        return;
      }
      empty.hidden = true;
      var shown = items.slice(0, 10);
      status.textContent =
        faNum(items.length) +
        " نتیجه پیدا شد" +
        (items.length > shown.length ? "؛ نخستین " + faNum(shown.length) + " مورد نمایش داده می‌شود" : "") +
        ".";
      shown.forEach(function (item) {
        var li = el("li", "vk-search__result");
        var link = el("a", "vk-search__link");
        link.href = base + item.url;
        link.appendChild(el("span", "vk-search__type", item.typeLabel || ""));
        link.appendChild(el("strong", "vk-search__title", item.title || ""));
        link.appendChild(el("span", "vk-search__snippet", snippetOf(item, tokens)));
        li.appendChild(link);
        results.appendChild(li);
      });
    }

    function runSearch() {
      var tokens = tokensOf(input.value);
      if (!tokens.length) {
        render([], tokens);
        return;
      }
      ensureIndex(function (data) {
        var all = (data && data.items) || [];
        var matched = all.filter(function (item) {
          return itemMatches(item, tokens);
        });
        matched.sort(function (a, b) {
          var aTitle = titleMatches(a, tokens);
          var bTitle = titleMatches(b, tokens);
          if (aTitle === bTitle) return 0;
          return aTitle ? -1 : 1;
        });
        render(matched, tokens);
      });
    }

    function openSearch() {
      panel.hidden = false;
      button.setAttribute("aria-expanded", "true");
      input.focus();
      runSearch();
    }

    function closeSearch(returnFocus) {
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
      if (returnFocus) button.focus();
    }

    button.addEventListener("click", function () {
      if (panel.hidden) openSearch();
      else closeSearch(true);
    });

    panel.addEventListener("click", function (event) {
      var target = event.target;
      if (target && target.getAttribute && target.getAttribute("data-vk-search-close") !== null) {
        closeSearch(true);
      }
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var first = results.querySelector(".vk-search__link");
      if (first) window.location.href = first.getAttribute("href");
    });

    input.addEventListener("input", runSearch);

    doc.addEventListener("keydown", function (event) {
      if (!panel.hidden) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeSearch(true);
        }
        return;
      }
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      var target = event.target;
      var tag = target && target.tagName ? target.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (target && target.isContentEditable) return;
      event.preventDefault();
      openSearch();
    });
  })();

  /* ---------- نام وکیل و سایت در محتوای حقوقی ---------- */

  (function () {
    var name = "هاله خلیلی";
    var siteUrl = "https://vakilkhalili.ir/";
    var siteLabel = "vakilkhalili.ir";
    var scriptEl = doc.currentScript;
    var rootUrl = scriptEl && scriptEl.src
      ? scriptEl.src.replace(/assets\/js\/main\.js(?:[?#].*)?$/, "")
      : "";

    if (!rootUrl) {
      var canonical = doc.querySelector('link[rel="canonical"]');
      if (canonical && canonical.href) {
        try {
          rootUrl = new URL("/", canonical.href).href;
        } catch (error) {
          rootUrl = "";
        }
      }
    }

    if (!doc.querySelector('meta[name="author"]')) {
      var meta = doc.createElement("meta");
      meta.setAttribute("name", "author");
      meta.setAttribute("content", name);
      doc.head.appendChild(meta);
    }

    if (!doc.querySelector('link[rel="author"]')) {
      var authorLink = doc.createElement("link");
      authorLink.setAttribute("rel", "author");
      authorLink.href = siteUrl;
      doc.head.appendChild(authorLink);
    }

    var path = String(window.location.pathname || "");
    var legalPage =
      /\/ghanoon\//.test(path) ||
      /\/vakil-[^/]+\.html$/.test(path) ||
      /\/(?:articles|faq|vajename|mashinhesab|masir-parvande|shoro|ghanoon-archive)\.html$/.test(path);

    var footerBottom = doc.querySelector(".vk-footer__bottom");

    if (
      footerBottom &&
      footerBottom.textContent.indexOf(siteLabel) === -1 &&
      !footerBottom.querySelector(".vk-footer__author")
    ) {
      var footerLine = doc.createElement("p");
      footerLine.className = "vk-footer__author";
      footerLine.appendChild(doc.createTextNode("وکیل هاله خلیلی — سایت رسمی: "));
      var footerLink = doc.createElement("a");
      footerLink.href = siteUrl;
      footerLink.textContent = siteLabel;
      footerLink.setAttribute("aria-label", "سایت رسمی وکیل هاله خلیلی");
      footerLine.appendChild(footerLink);
      footerBottom.appendChild(footerLine);
    }

    if (footerBottom && !footerBottom.querySelector(".vk-footer__keywords")) {
      var keywordLine = doc.createElement("p");
      keywordLine.className = "vk-footer__keywords";
      keywordLine.appendChild(doc.createTextNode("جستجوهای پرتکرار: "));
      [
        { href: rootUrl + "index.html", label: "وکیل مشهد" },
        { href: rootUrl + "vakil-khan-mashhad.html", label: "وکیل زن مشهد" },
        { href: rootUrl + "vakil-khan-mashhad.html", label: "وکیل خانم مشهد" }
      ].forEach(function (item, index) {
        if (index) keywordLine.appendChild(doc.createTextNode(" · "));
        var link = doc.createElement("a");
        link.href = item.href;
        link.textContent = item.label;
        keywordLine.appendChild(link);
      });
      footerBottom.appendChild(keywordLine);
    }

    if (!legalPage) return;

    var contact = doc.getElementById("contact");
    var note = contact ? contact.querySelector(".vk-contact__note") : null;
    var host = note && note.parentNode ? note.parentNode : null;

    if (!host || host.querySelector(".vk-author-line")) return;

    var box = doc.createElement("p");
    box.className = "vk-author-line";
    box.appendChild(doc.createTextNode("نویسنده و وکیل: "));
    var strong = doc.createElement("strong");
    strong.textContent = name;
    box.appendChild(strong);
    box.appendChild(
      doc.createTextNode("، وکیل پایه یک دادگستری در مشهد — سایت رسمی وکیل هاله خلیلی: ")
    );
    var siteLink = doc.createElement("a");
    siteLink.className = "vk-link";
    siteLink.href = siteUrl;
    siteLink.textContent = siteLabel;
    siteLink.setAttribute("aria-label", "سایت رسمی وکیل هاله خلیلی");
    box.appendChild(siteLink);
    box.appendChild(doc.createTextNode("."));

    if (note) host.insertBefore(box, note);
    else host.appendChild(box);
  })();

  /* ---------- جلوگیری از استفاده و رونوشت از متن صفحه ---------- */

  (function () {
    var content = doc.querySelector("main");
    if (!content) return;

    content.addEventListener("copy", function (event) {
      var target = event.target;
      if (target && target.closest && target.closest("input, textarea, select")) return;
      event.preventDefault();
    });

    content.addEventListener("contextmenu", function (event) {
      var target = event.target;
      if (target && target.closest && target.closest("input, textarea, select")) return;
      event.preventDefault();
    });
  })();
})();
