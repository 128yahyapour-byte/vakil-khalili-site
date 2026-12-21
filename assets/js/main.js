/* vakil — تعامل‌ها و جلوه‌های حرکتی (بدون وابستگی) */
(function () {
  "use strict";

  var doc = document;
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

  /* ---------- جستجو و فیلتر مقاله‌ها: راهنماها و ماده‌های قانونی ---------- */

  var filterBar = doc.querySelector("[data-vk-filter]");

  if (filterBar) {
    var filterInput = filterBar.querySelector("[data-vk-filter-input]");
    var filterChips = [].slice.call(filterBar.querySelectorAll("[data-vk-filter-cat]"));
    var filterStatus = filterBar.querySelector("[data-vk-filter-status]");
    var filterSections = ["daily-posts", "guides"]
      .map(function (id) { return doc.getElementById(id); })
      .filter(function (section) { return !!section; });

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
        cats: rawCategory.split(/\s+/).filter(Boolean),
        text: normalizeFa(card.textContent)
      };
    });

    var activeCategory = "all";

    function applyFilter() {
      var tokens = normalizeFa(filterInput ? filterInput.value : "").split(" ").filter(Boolean);
      var active = tokens.length > 0 || activeCategory !== "all";
      var matches = 0;
      var hits = {};

      filterCards.forEach(function (entry) {
        var sameCategory =
          activeCategory === "all" || entry.cats.indexOf(activeCategory) !== -1;
        var sameText = tokens.every(function (token) {
          return entry.text.indexOf(token) !== -1;
        });
        var hit = sameCategory && sameText;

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
        } else {
          filterStatus.textContent =
            "موردی با این جستجو پیدا نشد؛ عبارت دیگری را امتحان کنید.";
        }
      }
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
})();
