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

  function documentsHtml(category) {
    var documents = Array.isArray(category.documents) ? category.documents : [];
    return documents
      .map(function (item) {
        return "<li>" + esc(item) + "</li>";
      })
      .join("");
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
      '<ul class="vk-checklist">' + documentsHtml(category) + "</ul>" +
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

    tabs.forEach(function (tab) {
      var active = tab.getAttribute("data-masir-cat") === category.id;
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
  }

  buildTabs();
  render(tabs[0].getAttribute("data-masir-cat"));
})();
