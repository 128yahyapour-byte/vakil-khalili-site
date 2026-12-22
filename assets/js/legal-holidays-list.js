/* فهرست تعطیلات رسمی سال — داده از assets/js/legal-holidays.js
   سال از خانه‌ی سالِ تاریخ ابلاغ واردشده یا سال جاری شمسی خوانده می‌شود؛ بدون کتابخانه‌ی
   بیرونی و بدون ارسال داده. */
(function () {
  "use strict";

  var doc = document;
  var data = window.VK_LEGAL_HOLIDAYS || {};
  var years = data.years || {};
  var wrapper = doc.getElementById("mohlat-holidays");
  var body = doc.getElementById("mohlat-holidays-body");
  var yearInput = doc.getElementById("mohlat-year");
  var form = doc.getElementById("mohlat-form");
  if (!wrapper || !body) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  var MONTHS = [
    "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
    "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"
  ];

  function toEnDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (d) { return String(FA_DIGITS.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); });
  }

  function faNumber(value) {
    return String(value).replace(/\d/g, function (d) { return FA_DIGITS[Number(d)]; });
  }

  function currentJalaliYear() {
    try {
      var parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        year: "numeric",
        timeZone: "Asia/Tehran"
      }).formatToParts(new Date());
      for (var i = 0; i < parts.length; i += 1) {
        if (parts[i].type === "year") {
          var year = parseInt(toEnDigits(parts[i].value), 10);
          if (!isNaN(year)) return year;
        }
      }
    } catch (error) {
      /* تقویم جلالی در مرورگر نیست */
    }
    return 0;
  }

  function typedYear() {
    if (!yearInput) return 0;
    var raw = toEnDigits(yearInput.value).trim();
    if (!/^\d{4}$/.test(raw)) return 0;
    var year = parseInt(raw, 10);
    if (year < 1300 || year > 1500) return 0;
    return year;
  }

  function yearOf() {
    return typedYear() || currentJalaliYear();
  }

  function sortedItems(list) {
    return list
      .filter(function (item) {
        return (
          item &&
          typeof item.month === "number" &&
          typeof item.day === "number" &&
          item.month >= 1 &&
          item.month <= 12
        );
      })
      .sort(function (a, b) {
        return (a.month - b.month) || (a.day - b.day);
      });
  }

  function addLine(className, text) {
    var line = doc.createElement("div");
    line.className = className;
    line.textContent = text;
    body.appendChild(line);
    return line;
  }

  function render() {
    while (body.firstChild) body.removeChild(body.firstChild);

    var year = yearOf();
    var list = year && Array.isArray(years[String(year)]) ? years[String(year)] : null;

    if (!year) {
      addLine(
        "vk-holidays__note",
        "سال شمسی امروز در این مرورگر خوانده نشد؛ لطفاً سال را در خانه‌ی «سال» تاریخ ابلاغ وارد کنید."
      );
    } else if (!list) {
      addLine("vk-holidays__year", "سال " + faNumber(year));
      addLine(
        "vk-holidays__note",
        "برای سال " + faNumber(year) + " در داده‌ی محلی تعطیلات رسمی ثبت نشده است؛ تا به‌روزرسانی داده، مهلت‌ها بدون احتساب تعطیلات محاسبه می‌شوند."
      );
    } else {
      addLine(
        "vk-holidays__year",
        "سال " + faNumber(year) + " — " + faNumber(list.length) + " تعطیل رسمی"
      );
      var listEl = doc.createElement("ul");
      listEl.className = "vk-holidays__list";
      sortedItems(list).forEach(function (item) {
        if (!item || typeof item.month !== "number" || typeof item.day !== "number") return;
        if (item.month < 1 || item.month > 12) return;
        var li = doc.createElement("li");
        li.className = "vk-holidays__item";
        var date = doc.createElement("span");
        date.className = "vk-holidays__date";
        date.textContent =
          faNumber(item.day) + " " + (MONTHS[item.month - 1] || faNumber(item.month)) + " " + faNumber(year);
        var title = doc.createElement("span");
        title.className = "vk-holidays__title";
        title.textContent = item.title || "تعطیل رسمی";
        li.appendChild(date);
        li.appendChild(title);
        listEl.appendChild(li);
      });
      body.appendChild(listEl);
    }

    addLine(
      "vk-holidays__source",
      "آخرین به‌روزرسانی: " + (data.updatedOn || "نامشخص") +
        " — منبع: " + (data.source || "داده‌ی محلی تعطیلات رسمی")
    );
    wrapper.hidden = false;
  }

  if (yearInput) {
    yearInput.addEventListener("input", render);
    yearInput.addEventListener("change", render);
  }
  if (form) form.addEventListener("submit", render);
  render();
})();
