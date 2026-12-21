/* مسیر پرونده — ساخت دسته‌ها و پنل از روی داده‌ی محلی assets/js/masir-parvande.js
   ساختار صفحه ثابت است؛ دسته‌ها، مراحل و مدارک فقط در فایل داده تغییر می‌کنند. */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_MASIR || {};
  var categories = Array.isArray(data.categories) ? data.categories : [];

  var tabsBox = doc.getElementById("masir-tabs");
  var panel = doc.getElementById("masir-panel");
  if (!tabsBox || !panel || !categories.length) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var tabs = [];
  var STORAGE_PREFIX = "vk-masir:checklist:";
  var savedChecks = {};
  var storageOk = probeStorage();

  function probeStorage() {
    try {
      var key = STORAGE_PREFIX + "__test__";
      window.localStorage.setItem(key, "1");
      window.localStorage.removeItem(key);
      return true;
    } catch (error) {
      return false;
    }
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function faNum(value) {
    return String(value).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function findCategory(id) {
    for (var i = 0; i < categories.length; i += 1) {
      if (categories[i].id === id) return categories[i];
    }
    return categories[0];
  }

  function buildTabs() {
    tabsBox.innerHTML = categories
      .map(function (category, index) {
        return (
          '<button class="vk-cat-btn" type="button" role="tab" ' +
          'id="masir-tab-' + esc(category.id) + '" ' +
          'aria-controls="masir-panel" aria-selected="' + (index === 0 ? "true" : "false") + '" ' +
          'tabindex="' + (index === 0 ? "0" : "-1") + '" ' +
          'data-masir-cat="' + esc(category.id) + '">' +
          '<span class="vk-cat-btn__title">' + esc(category.label) + "</span>" +
          '<span class="vk-cat-btn__hint">' + esc(category.hint || "") + "</span>" +
          "</button>"
        );
      })
      .join("");

    tabs = [].slice.call(tabsBox.querySelectorAll("[data-masir-cat]"));

    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () {
        render(tab.getAttribute("data-masir-cat"));
      });

      tab.addEventListener("keydown", function (event) {
        var next = null;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          var step = event.key === "ArrowLeft" ? 1 : -1;
          next = tabs[(index + step + tabs.length) % tabs.length];
        } else if (event.key === "Home") {
          next = tabs[0];
        } else if (event.key === "End") {
          next = tabs[tabs.length - 1];
        }
        if (!next) return;
        event.preventDefault();
        next.focus();
        render(next.getAttribute("data-masir-cat"));
      });
    });
  }

  function stepsHtml(category) {
    var steps = Array.isArray(category.steps) ? category.steps : [];
    return steps
      .map(function (step, index) {
        return (
          '<div class="vk-masir__step">' +
          '<span class="vk-masir__num">' + faNum(index + 1) + "</span>" +
          "<h3>" + esc(step.title) + "</h3>" +
          "<p>" + esc(step.text) + "</p>" +
          "</div>"
        );
      })
      .join("");
  }

  function cleanChecked(list, count) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i += 1) {
      var index = Number(list[i]);
      if (
        isFinite(index) &&
        Math.floor(index) === index &&
        index >= 0 &&
        index < count &&
        out.indexOf(index) === -1
      ) {
        out.push(index);
      }
    }
    return out;
  }

  function loadChecked(categoryId, count) {
    if (Object.prototype.hasOwnProperty.call(savedChecks, categoryId)) {
      return cleanChecked(savedChecks[categoryId], count);
    }

    var stored = [];
    if (storageOk) {
      var raw = null;
      try {
        raw = window.localStorage.getItem(STORAGE_PREFIX + categoryId);
      } catch (error) {
        storageOk = false;
      }
      if (raw) {
        try {
          stored = cleanChecked(JSON.parse(raw), count);
        } catch (error) {
          stored = [];
        }
      }
    }

    savedChecks[categoryId] = stored;
    return stored;
  }

  function saveChecked(categoryId, checked) {
    savedChecks[categoryId] = checked.slice();
    if (!storageOk) return;
    try {
      window.localStorage.setItem(
        STORAGE_PREFIX + categoryId,
        JSON.stringify(savedChecks[categoryId])
      );
    } catch (error) {
      storageOk = false;
    }
  }

  function documentsHtml(category) {
    var documents = Array.isArray(category.documents) ? category.documents : [];
    var checked = loadChecked(category.id, documents.length);
    var items = documents
      .map(function (item, index) {
        var inputId = "masir-doc-" + category.id + "-" + (index + 1);
        return (
          "<li>" +
          '<label class="vk-masir__chk" for="' + esc(inputId) + '">' +
          '<input type="checkbox" id="' + esc(inputId) + '" ' +
          'data-masir-doc="' + index + '"' +
          (checked.indexOf(index) !== -1 ? " checked" : "") + ">" +
          "<span>" + esc(item) + "</span>" +
          "</label>" +
          "</li>"
        );
      })
      .join("");

    return (
      '<p class="vk-masir__chk-count" data-masir-count aria-live="polite"></p>' +
      '<ul class="vk-checklist vk-masir__chk-list">' + items + "</ul>" +
      '<div class="vk-masir__chk-actions">' +
      '<button class="vk-masir__chk-clear" type="button" data-masir-clear>پاک‌کردن تیک‌ها</button>' +
      '<a class="vk-masir__chk-send" data-masir-send-wa href="https://wa.me/" target="_blank" rel="noopener" aria-label="ارسال چک‌لیست مدارک این دسته در واتساپ">ارسال چک‌لیست در واتساپ</a>' +
      "</div>" +
      '<p class="vk-masir__chk-note" data-masir-storage-note hidden>' +
      "مرورگر اجازه‌ی ذخیره‌ی محلی نمی‌دهد؛ تیک‌ها ذخیره نمی‌شوند و با بستن صفحه پاک می‌شوند." +
      "</p>"
    );
  }

  function bindChecklist(category) {
    var documents = Array.isArray(category.documents) ? category.documents : [];
    var boxes = [].slice.call(panel.querySelectorAll("[data-masir-doc]"));
    var countEl = panel.querySelector("[data-masir-count]");
    var clearBtn = panel.querySelector("[data-masir-clear]");
    var note = panel.querySelector("[data-masir-storage-note]");
    var sendLink = panel.querySelector("[data-masir-send-wa]");

    function checkedIndexes() {
      var list = [];
      boxes.forEach(function (box) {
        if (box.checked) list.push(Number(box.getAttribute("data-masir-doc")));
      });
      return list;
    }

    function checklistText() {
      var checked = checkedIndexes();
      var lines = [
        "چک‌لیست مدارک «" + (category.title || category.label) + "» — مسیر پرونده",
        faNum(checked.length) + " از " + faNum(documents.length) + " مدرک آماده",
        ""
      ];

      documents.forEach(function (item, index) {
        lines.push(
          faNum(index + 1) + ". " + item + " — " +
          (checked.indexOf(index) !== -1 ? "آماده" : "باقی‌مانده")
        );
      });

      var canonical = doc.querySelector('link[rel="canonical"]');
      var url =
        canonical && canonical.href
          ? canonical.href
          : String(window.location.href || "").split("#")[0];

      if (url) {
        lines.push("");
        lines.push(url);
      }

      return lines.join("\n");
    }

    function refreshSend() {
      if (!sendLink) return;
      sendLink.href = "https://wa.me/?text=" + encodeURIComponent(checklistText());
    }

    function update() {
      var list = checkedIndexes();
      if (countEl) {
        countEl.textContent = faNum(list.length) + " از " + faNum(documents.length) + " مدرک";
      }
      if (clearBtn) clearBtn.disabled = list.length === 0;
      if (note) note.hidden = storageOk;
      refreshSend();
    }

    boxes.forEach(function (box) {
      box.addEventListener("change", function () {
        saveChecked(category.id, checkedIndexes());
        update();
      });
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        boxes.forEach(function (box) {
          box.checked = false;
        });
        saveChecked(category.id, []);
        update();
      });
    }

    if (sendLink) {
      ["pointerenter", "mouseenter", "pointerdown", "mousedown", "focus", "touchstart", "click"].forEach(
        function (eventName) {
          sendLink.addEventListener(eventName, refreshSend);
        }
      );
    }

    update();
  }

  function guidesHtml(category) {
    var guides = Array.isArray(category.guides) ? category.guides : [];
    return guides
      .map(function (guide) {
        return '<a href="' + esc(guide.href) + '">' + esc(guide.title) + "</a>";
      })
      .join(" · ");
  }

  function calculatorHtml(category) {
    var calculator = category.calculator;
    if (!calculator || !calculator.href) return "";
    return (
      '<p class="vk-contact__note"><strong>ماشین‌حساب مرتبط:</strong> ' +
      '<a href="' + esc(calculator.href) + '">' + esc(calculator.title) + "</a></p>"
    );
  }

  function render(id) {
    var category = findCategory(id);
    if (!category) return;

    panel.setAttribute("aria-labelledby", "masir-tab-" + category.id);
    panel.innerHTML =
      '<div class="vk-masir__panel-head">' +
      '<p class="vk-eyebrow">مسیر پرونده — ' + esc(category.label) + "</p>" +
      "<h2>" + esc(category.title) + "</h2>" +
      '<p class="vk-muted">' + esc(category.summary) + "</p>" +
      "</div>" +
      '<div class="vk-masir__grid">' +
      '<div class="vk-masir__steps">' +
      '<span class="vk-masir__thread" aria-hidden="true"></span>' +
      stepsHtml(category) +
      "</div>" +
      '<aside class="vk-panel vk-masir__aside">' +
      "<h3>مدارک لازم</h3>" +
      documentsHtml(category) +
      '<a class="vk-btn vk-btn--gold" href="tel:09151195197">تماس با دفتر</a>' +
      "</aside>" +
      "</div>" +
      '<div class="vk-masir__next">' +
      '<p class="vk-contact__note"><strong>راهنماهای مرتبط:</strong> ' +
      guidesHtml(category) +
      "</p>" +
      calculatorHtml(category) +
      '<p class="vk-contact__note">' + esc(category.note || "") + "</p>" +
      '<a class="vk-btn vk-btn--ink" href="tel:09151195197">تماس و مشاوره</a>' +
      "</div>";

    bindChecklist(category);

    tabs.forEach(function (tab) {
      var active = tab.getAttribute("data-masir-cat") === category.id;
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
  }

  buildTabs();
  render(tabs[0].getAttribute("data-masir-cat"));
})();
