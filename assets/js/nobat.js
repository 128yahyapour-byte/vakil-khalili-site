/* رزرو نوبت مشاوره — سه گام، تقویم شمسی، تعطیلات رسمی و ساخت خلاصه‌ی درخواست
   همه‌چیز در مرورگر و بدون کتابخانه‌ی بیرونی و بدون ارسال داده. */
(function () {
  "use strict";

  var doc = document;
  var form = doc.getElementById("nobat-form");
  if (!form) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  var BREAKS = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262,
    2324, 2394, 2456, 3178
  ];
  var WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
  var MONTHS = [
    "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
    "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"
  ];
  var SLOTS_FULL = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
  var SLOTS_SHORT = ["09:00", "10:00", "11:00", "12:00"];
  var SITE_URL = "https://vakilkhalili.ir/nobat-mashhad.html";
  var WA_BASE = "https://wa.me/989151195197";
  var TG_BASE = "https://t.me/share/url";

  var stepsEl = doc.getElementById("nobat-steps");
  var stepEls = [].slice.call(form.querySelectorAll(".vk-nobat__step"));
  var stepItems = stepsEl ? [].slice.call(stepsEl.querySelectorAll("li[data-step]")) : [];

  var nameInput = doc.getElementById("nobat-name");
  var phoneInput = doc.getElementById("nobat-phone");
  var typeSelect = doc.getElementById("nobat-type");
  var summaryInput = doc.getElementById("nobat-summary-input");
  var dateInput = doc.getElementById("nobat-date");
  var calendarBox = doc.getElementById("nobat-calendar");
  var calendarNote = doc.getElementById("nobat-calendar-note");
  var timesBox = doc.getElementById("nobat-times");
  var timeHint = doc.getElementById("nobat-time-hint");

  var nameError = doc.getElementById("nobat-name-error");
  var phoneError = doc.getElementById("nobat-phone-error");
  var typeError = doc.getElementById("nobat-type-error");
  var urgencyError = doc.getElementById("nobat-urgency-error");
  var methodError = doc.getElementById("nobat-method-error");
  var dateError = doc.getElementById("nobat-date-error");
  var timeError = doc.getElementById("nobat-time-error");
  var summaryError = doc.getElementById("nobat-summary-error");

  var resultSection = doc.getElementById("nobat-result");
  var summaryBox = doc.getElementById("nobat-summary");
  var copyBtn = doc.getElementById("nobat-copy");
  var waLink = doc.getElementById("nobat-wa");
  var tgLink = doc.getElementById("nobat-tg");
  var editBtn = doc.getElementById("nobat-edit");
  var copiedMsg = doc.getElementById("nobat-copied");

  if (!nameInput || !phoneInput || !typeSelect || !dateInput || !calendarBox || !timesBox || !summaryInput) {
    return;
  }

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function toEnDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (digit) { return String(FA_DIGITS.indexOf(digit)); })
      .replace(/[٠-٩]/g, function (digit) { return String(AR_DIGITS.indexOf(digit)); });
  }

  function faDigits(text) {
    return String(text == null ? "" : text).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function fa2(value) {
    var str = String(value);
    if (str.length < 2) str = "0" + str;
    return faDigits(str);
  }

  function div(a, b) { return ~~(a / b); }
  function mod(a, b) { return a - ~~(a / b) * b; }

  /* ---------- تبدیل تاریخ جلالی (همان الگوریتم صفحه‌ی تبدیل تاریخ) ---------- */

  function jalCal(jy) {
    var bl = BREAKS.length;
    var gy = jy + 621;
    var leapJ = -14;
    var jp = BREAKS[0];
    var jump = 0;
    if (jy < jp || jy >= BREAKS[bl - 1]) return null;
    for (var i = 1; i < bl; i += 1) {
      var jm = BREAKS[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }
    var n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
    var leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    var march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    var leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { leap: leap, gy: gy, march: march };
  }

  function g2d(gy, gm, gd) {
    var d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
      div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  }

  function j2d(jy, jm, jd) {
    var cal = jalCal(jy);
    if (!cal) return NaN;
    return g2d(cal.gy, 3, cal.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  }

  function d2g(jdn) {
    var j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    var i = div(mod(j, 1461), 4) * 5 + 308;
    var gd = div(mod(i, 153), 5) + 1;
    var gm = mod(div(i, 153), 12) + 1;
    var gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return { gy: gy, gm: gm, gd: gd };
  }

  function jdnToJalali(jdn) {
    var g = d2g(jdn);
    var jy = g.gy - 621;
    var start = j2d(jy, 1, 1);
    while (start > jdn) {
      jy -= 1;
      start = j2d(jy, 1, 1);
    }
    var next = j2d(jy + 1, 1, 1);
    while (next <= jdn) {
      jy += 1;
      start = next;
      next = j2d(jy + 1, 1, 1);
    }
    var jm = 1;
    while (jm < 12 && j2d(jy, jm + 1, 1) <= jdn) jm += 1;
    var jd = jdn - j2d(jy, jm, 1) + 1;
    return { jy: jy, jm: jm, jd: jd };
  }

  function jalaliMonthDays(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    var cal = jalCal(jy);
    return cal && cal.leap === 0 ? 30 : 29;
  }

  function todayGregorian() {
    try {
      var parts = new Intl.DateTimeFormat("en-US-u-ca-gregory", {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        timeZone: "Asia/Tehran"
      }).formatToParts(new Date());
      var gy = NaN;
      var gm = NaN;
      var gd = NaN;
      parts.forEach(function (part) {
        if (part.type === "year") gy = parseInt(toEnDigits(part.value), 10);
        if (part.type === "month") gm = parseInt(toEnDigits(part.value), 10);
        if (part.type === "day") gd = parseInt(toEnDigits(part.value), 10);
      });
      if (!isNaN(gy) && !isNaN(gm) && !isNaN(gd)) return { gy: gy, gm: gm, gd: gd };
    } catch (error) {
      /* تاریخ دستگاه */
    }
    var now = new Date();
    return { gy: now.getFullYear(), gm: now.getMonth() + 1, gd: now.getDate() };
  }

  /* ---------- روز، جمعه، تعطیلات رسمی و بازه‌ی رزرو ---------- */

  function isFriday(jdn) {
    return mod(jdn, 7) === 4;
  }

  function weekdayCol(jdn) {
    return mod(jdn + 2, 7);
  }

  function weekdayOf(jdn) {
    return WEEKDAYS[weekdayCol(jdn)];
  }

  function dateText(jy, jm, jd) {
    return faDigits(jy) + "/" + fa2(jm) + "/" + fa2(jd);
  }

  function longDate(jdn) {
    var jal = jdnToJalali(jdn);
    return weekdayOf(jdn) + " " + faDigits(jal.jd) + " " + MONTHS[jal.jm - 1] + " " + faDigits(jal.jy);
  }

  function faTime(time) {
    var parts = String(time || "").split(":");
    var hour = parseInt(parts[0], 10);
    if (isNaN(hour)) return "";
    return faDigits(hour) + ":" + fa2(parts[1] || "00");
  }

  var todayG = todayGregorian();
  var todayJdn = g2d(todayG.gy, todayG.gm, todayG.gd);
  var minJdn = todayJdn + 1;
  var maxJdn = todayJdn + 30;

  var holidayData = window.VK_LEGAL_HOLIDAYS || {};
  var holidayYears = holidayData.years || {};
  var holidayMap = {};

  Object.keys(holidayYears).forEach(function (yearKey) {
    var jy = parseInt(toEnDigits(yearKey), 10);
    if (isNaN(jy) || !jalCal(jy)) return;
    var items = holidayYears[yearKey] || [];
    items.forEach(function (item) {
      if (!item || typeof item.month !== "number" || typeof item.day !== "number") return;
      if (item.month < 1 || item.month > 12 || item.day < 1) return;
      var jdn = j2d(jy, item.month, item.day);
      if (!isNaN(jdn)) holidayMap[jdn] = item.title || "تعطیل رسمی";
    });
  });

  var selectedJdn = NaN;
  var selectedTime = "";
  var resultText = "";
  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (error) {
    reduceMotion = false;
  }

  /* ---------- نمایش خطاها ---------- */

  function setInputError(input, errorEl, message) {
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
    if (errorEl) {
      errorEl.textContent = message || "";
      errorEl.hidden = !message;
    }
  }

  function setGroupError(errorEl, message) {
    if (errorEl) {
      errorEl.textContent = message || "";
      errorEl.hidden = !message;
    }
  }

  /* ---------- تقویم شمسی ---------- */

  function dayDisabledReason(jdn) {
    if (jdn < minJdn) return "پیش از فردا";
    if (jdn > maxJdn) return "بیش از ۳۰ روز آینده";
    if (isFriday(jdn)) return "جمعه — تعطیل هفتگی";
    if (holidayMap[jdn]) return "تعطیل رسمی: " + holidayMap[jdn];
    return "";
  }

  function paintCalendarSelection() {
    var buttons = calendarBox.querySelectorAll(".vk-calendar__day");
    for (var i = 0; i < buttons.length; i += 1) {
      var jdn = Number(buttons[i].getAttribute("data-jdn"));
      buttons[i].setAttribute("aria-pressed", jdn === selectedJdn ? "true" : "false");
    }
  }

  function renderCalendar() {
    clear(calendarBox);
    var start = jdnToJalali(minJdn);
    var end = jdnToJalali(maxJdn);
    var months = [];
    var y = start.jy;
    var m = start.jm;
    var guard = 0;
    while (guard < 18 && (y < end.jy || (y === end.jy && m <= end.jm))) {
      months.push({ jy: y, jm: m });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard += 1;
    }

    var grid = el("div", "vk-calendar__grid");
    months.forEach(function (month) {
      var box = el("div", "vk-calendar__month");
      box.appendChild(el("p", "vk-calendar__month-title", MONTHS[month.jm - 1] + " " + faDigits(month.jy)));

      var table = el("div", "vk-calendar__table");
      WEEKDAYS.forEach(function (name) {
        table.appendChild(el("span", "vk-calendar__weekday", name));
      });

      var firstJdn = j2d(month.jy, month.jm, 1);
      var firstCol = weekdayCol(firstJdn);
      for (var pad = 0; pad < firstCol; pad += 1) {
        table.appendChild(el("span", "vk-calendar__blank"));
      }

      var days = jalaliMonthDays(month.jy, month.jm);
      for (var day = 1; day <= days; day += 1) {
        var jdn = firstJdn + day - 1;
        var reason = dayDisabledReason(jdn);
        var dayName = weekdayOf(jdn);
        var button = el("button", "vk-calendar__day", faDigits(day));
        button.type = "button";
        button.setAttribute("data-jdn", String(jdn));
        button.setAttribute("aria-pressed", jdn === selectedJdn ? "true" : "false");
        button.setAttribute(
          "aria-label",
          dayName + " " + faDigits(day) + " " + MONTHS[month.jm - 1] + " " + faDigits(month.jy) +
            (reason ? "، " + reason : "")
        );
        if (reason) {
          button.disabled = true;
          button.title = reason;
          button.className += " is-off";
        } else {
          (function (targetJdn) {
            button.addEventListener("click", function () {
              selectJdn(targetJdn);
            });
          })(jdn);
        }
        table.appendChild(button);
      }

      box.appendChild(table);
      grid.appendChild(box);
    });
    calendarBox.appendChild(grid);

    if (calendarNote) {
      var missingYears = [];
      months.forEach(function (month) {
        if (!holidayYears[month.jy] && missingYears.indexOf(month.jy) === -1) {
          missingYears.push(month.jy);
        }
      });
      var note = "تعطیلات رسمی از داده‌ی محلی" +
        (holidayData.updatedOn ? " (آخرین به‌روزرسانی: " + holidayData.updatedOn + ")" : "") +
        " خوانده می‌شود.";
      if (missingYears.length) {
        note += " برای سال " + missingYears.map(faDigits).join("، ") +
          " تعطیلات رسمی ثبت نشده است؛ فقط جمعه‌ها غیرفعال شده‌اند.";
      }
      calendarNote.textContent = note;
    }
  }

  /* ---------- ساعت‌های مشاوره ---------- */

  function timesForJdn(jdn) {
    var col = weekdayCol(jdn);
    if (col === 6) return [];
    if (col === 5) return SLOTS_SHORT.slice();
    return SLOTS_FULL.slice();
  }

  function resetTimes(message) {
    selectedTime = "";
    clear(timesBox);
    setGroupError(timeError, "");
    if (timeHint) timeHint.textContent = message || "برای دیدن ساعت‌های آزاد، ابتدا روز را انتخاب کنید.";
  }

  function paintTimeSelection() {
    var buttons = timesBox.querySelectorAll(".vk-time");
    for (var i = 0; i < buttons.length; i += 1) {
      buttons[i].setAttribute(
        "aria-pressed",
        buttons[i].getAttribute("data-time") === selectedTime ? "true" : "false"
      );
    }
  }

  function populateTimes(jdn) {
    selectedTime = "";
    clear(timesBox);
    setGroupError(timeError, "");
    var slots = timesForJdn(jdn);
    if (!slots.length) {
      if (timeHint) timeHint.textContent = "این روز تعطیل است.";
      return;
    }
    slots.forEach(function (time) {
      var button = el("button", "vk-chip vk-time", faTime(time));
      button.type = "button";
      button.setAttribute("data-time", time);
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", "ساعت " + faTime(time) + " در " + longDate(jdn));
      button.addEventListener("click", function () {
        selectedTime = time;
        paintTimeSelection();
        setGroupError(timeError, "");
        if (timeHint) {
          var dayNote = weekdayCol(jdn) === 5 ? "پنجشنبه" : "شنبه تا چهارشنبه";
          timeHint.textContent = "ساعت انتخابی: " + faTime(time) + " — " + dayNote + ".";
        }
      });
      timesBox.appendChild(button);
    });
    if (timeHint) {
      timeHint.textContent = weekdayCol(jdn) === 5
        ? "ساعات کاری پنجشنبه: ۹ تا ۱۳."
        : "ساعات کاری شنبه تا چهارشنبه: ۹ تا ۱۸.";
    }
  }

  /* ---------- تاریخ: انتخاب و اعتبارسنجی ---------- */

  function clearDateSelection() {
    if (isNaN(selectedJdn)) return;
    selectedJdn = NaN;
    paintCalendarSelection();
    resetTimes();
  }

  function selectJdn(jdn) {
    var changed = selectedJdn !== jdn;
    selectedJdn = jdn;
    var jal = jdnToJalali(jdn);
    dateInput.value = dateText(jal.jy, jal.jm, jal.jd);
    setInputError(dateInput, dateError, "");
    paintCalendarSelection();
    if (changed) populateTimes(jdn);
  }

  function parseTypedDate(raw) {
    var clean = toEnDigits(raw).replace(/\s+/g, "").replace(/[\/\-\.]/g, "/");
    if (!clean) return { ok: false, empty: true, message: "روز مشاوره را انتخاب کنید." };
    var match = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (!match) {
      return {
        ok: false,
        message: "تاریخ را به شکل سال/ماه/روز وارد کنید؛ مثلاً ۱۴۰۵/۱۰/۰۵."
      };
    }
    var jy = parseInt(match[1], 10);
    var jm = parseInt(match[2], 10);
    var jd = parseInt(match[3], 10);
    var cal = jalCal(jy);
    if (!cal) {
      return { ok: false, message: "سال شمسی معتبر نیست؛ نمونه: ۱۴۰۵/۱۰/۰۵." };
    }
    if (jm < 1 || jm > 12) {
      return { ok: false, message: "ماه شمسی باید بین ۱ تا ۱۲ باشد." };
    }
    var monthDays = jalaliMonthDays(jy, jm);
    if (jd < 1 || jd > monthDays) {
      return {
        ok: false,
        message: "روز واردشده در این ماه معتبر نیست؛ در این ماه بین ۱ تا " + faDigits(monthDays) + " باشد."
      };
    }
    var jdn = j2d(jy, jm, jd);
    if (isNaN(jdn)) {
      return { ok: false, message: "تاریخ واردشده معتبر نیست؛ نمونه: ۱۴۰۵/۱۰/۰۵." };
    }
    if (jdn < minJdn || jdn > maxJdn) {
      return {
        ok: false,
        message: "تاریخ انتخابی بیرون از بازه‌ی رزرو است؛ از فردا تا ۳۰ روز آینده (تا " + longDate(maxJdn) + ") را انتخاب کنید."
      };
    }
    if (isFriday(jdn)) {
      return { ok: false, message: "روز جمعه دفتر تعطیل است؛ روز دیگری انتخاب کنید." };
    }
    if (holidayMap[jdn]) {
      return {
        ok: false,
        message: "این روز تعطیل رسمی است («" + holidayMap[jdn] + "»)؛ روز دیگری انتخاب کنید."
      };
    }
    return { ok: true, jdn: jdn, jy: jy, jm: jm, jd: jd };
  }

  function validateDateInput(rewrite, showEmpty) {
    var raw = dateInput.value.trim();
    if (!raw) {
      setInputError(dateInput, dateError, showEmpty ? "روز مشاوره را انتخاب کنید." : "");
      clearDateSelection();
      return false;
    }
    var parsed = parseTypedDate(raw);
    if (!parsed.ok) {
      setInputError(dateInput, dateError, parsed.message);
      clearDateSelection();
      return false;
    }
    if (rewrite) dateInput.value = dateText(parsed.jy, parsed.jm, parsed.jd);
    selectJdn(parsed.jdn);
    return true;
  }

  /* ---------- گام‌ها و اعتبارسنجی ---------- */

  var currentStep = 1;

  function showStep(step, focus) {
    currentStep = step;
    stepEls.forEach(function (fieldset) {
      fieldset.hidden = Number(fieldset.getAttribute("data-step")) !== step;
    });
    stepItems.forEach(function (item) {
      var itemStep = Number(item.getAttribute("data-step"));
      item.classList.toggle("is-current", itemStep === step);
      item.classList.toggle("is-done", itemStep < step);
      if (itemStep === step) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    if (focus) {
      var active = form.querySelector('.vk-nobat__step[data-step="' + step + '"]');
      var first = active
        ? active.querySelector("input:not([type='radio']), select, textarea, input[type='radio'], button")
        : null;
      if (first && typeof first.focus === "function") {
        try {
          first.focus();
        } catch (error) {
          /* تمرکز اختیاری است. */
        }
      }
    }
  }

  function normalizePhone(raw) {
    return toEnDigits(raw).replace(/[\s\-()]/g, "");
  }

  function validateName() {
    var value = nameInput.value.trim();
    var message = value.length < 2 ? "نام و نام خانوادگی را کامل بنویسید." : "";
    setInputError(nameInput, nameError, message);
    return !message;
  }

  function validatePhone() {
    var value = normalizePhone(phoneInput.value);
    var ok = /^(?:\+98|0098|98|0)?9\d{9}$/.test(value);
    setInputError(phoneInput, phoneError, ok ? "" : "شماره‌ی تماس را درست وارد کنید؛ مثلاً ۰۹۱۵۱۱۱۱۱۱۱.");
    return ok;
  }

  function validateType() {
    var ok = !!typeSelect.value;
    setInputError(typeSelect, typeError, ok ? "" : "نوع پرونده را انتخاب کنید.");
    return ok;
  }

  function validateUrgency() {
    var checked = form.querySelector('input[name="urgency"]:checked');
    setGroupError(urgencyError, checked ? "" : "سطح فوریت را انتخاب کنید.");
    return !!checked;
  }

  function validateSummary() {
    var ok = summaryInput.value.trim().length >= 10;
    setInputError(
      summaryInput,
      summaryError,
      ok ? "" : "شرح موضوع را کمی کامل‌تر بنویسید (حداقل ۱۰ نویسه)."
    );
    return ok;
  }

  function validateStep1() {
    var firstInvalid = null;
    if (!validateName()) firstInvalid = firstInvalid || nameInput;
    if (!validatePhone()) firstInvalid = firstInvalid || phoneInput;
    if (!validateType()) firstInvalid = firstInvalid || typeSelect;
    if (!validateUrgency()) {
      firstInvalid = firstInvalid || form.querySelector('input[name="urgency"]');
    }
    if (firstInvalid && typeof firstInvalid.focus === "function") {
      try {
        firstInvalid.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
      return false;
    }
    return true;
  }

  function validateStep2() {
    var firstInvalid = null;
    var method = form.querySelector('input[name="method"]:checked');
    setGroupError(methodError, method ? "" : "روش برگزاری مشاوره را انتخاب کنید.");
    if (!method) firstInvalid = firstInvalid || form.querySelector('input[name="method"]');

    var dateOk = validateDateInput(true, true);
    if (!dateOk) {
      firstInvalid = firstInvalid || dateInput;
      setGroupError(timeError, "");
    }

    if (dateOk && !selectedTime) {
      setGroupError(timeError, "ساعت مشاوره را انتخاب کنید.");
      firstInvalid = firstInvalid || timesBox.querySelector(".vk-time") || dateInput;
    } else if (dateOk) {
      setGroupError(timeError, "");
    }

    if (firstInvalid && typeof firstInvalid.focus === "function") {
      try {
        firstInvalid.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
      return false;
    }
    return true;
  }

  /* ---------- خلاصه‌ی درخواست ---------- */

  function typeLabel() {
    var option = typeSelect.options[typeSelect.selectedIndex];
    if (!option || !option.value) return "";
    return String(option.textContent || "").split("(")[0].trim() || option.textContent.trim();
  }

  function buildSummaryRows() {
    var urgency = form.querySelector('input[name="urgency"]:checked');
    var method = form.querySelector('input[name="method"]:checked');
    return [
      ["نام و نام خانوادگی", faDigits(nameInput.value.trim())],
      ["شماره تماس", faDigits(phoneInput.value.trim())],
      ["نوع پرونده", faDigits(typeLabel())],
      ["سطح فوریت", urgency ? urgency.value : ""],
      ["روش مشاوره", method ? method.value : ""],
      ["روز مشاوره", longDate(selectedJdn)],
      ["ساعت مشاوره", faTime(selectedTime)],
      ["شرح موضوع", faDigits(summaryInput.value.trim())]
    ];
  }

  function buildMessage(rows) {
    var lines = ["سلام، درخواست رزرو نوبت مشاوره از سایت vakilkhalili.ir", ""];
    rows.forEach(function (row) {
      lines.push(row[0] + ": " + row[1]);
    });
    lines.push("");
    lines.push("این درخواست با تأیید و تماس دفتر قطعی می‌شود.");
    return lines.join("\n");
  }

  function renderResult() {
    var rows = buildSummaryRows();
    clear(summaryBox);
    rows.forEach(function (row) {
      summaryBox.appendChild(el("dt", "", row[0]));
      summaryBox.appendChild(el("dd", "", row[1]));
    });

    resultText = buildMessage(rows);

    if (waLink) waLink.href = WA_BASE + "?text=" + encodeURIComponent(resultText);
    if (tgLink) {
      tgLink.href = TG_BASE + "?url=" + encodeURIComponent(SITE_URL) +
        "&text=" + encodeURIComponent(resultText);
    }
    if (copiedMsg) {
      copiedMsg.textContent = "";
      copiedMsg.hidden = true;
    }

    if (resultSection) {
      resultSection.hidden = false;
      try {
        resultSection.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
      try {
        resultSection.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      } catch (error) {
        resultSection.scrollIntoView();
      }
    }
  }

  function showCopied(message) {
    if (!copiedMsg) return;
    copiedMsg.textContent = message;
    copiedMsg.hidden = !message;
  }

  function fallbackCopy(text) {
    var area = doc.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    doc.body.appendChild(area);
    try {
      area.select();
    } catch (error) {
      /* انتخاب اختیاری است. */
    }
    var ok = false;
    try {
      ok = doc.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    doc.body.removeChild(area);
    showCopied(ok ? "خلاصه‌ی درخواست کپی شد." : "کپی خودکار ممکن نشد؛ خلاصه را دستی انتخاب و کپی کنید.");
  }

  /* ---------- رویدادها ---------- */

  var next1 = doc.getElementById("nobat-next-1");
  var prev2 = doc.getElementById("nobat-prev-2");
  var next2 = doc.getElementById("nobat-next-2");
  var prev3 = doc.getElementById("nobat-prev-3");

  if (next1) {
    next1.addEventListener("click", function () {
      if (validateStep1()) showStep(2, true);
    });
  }
  if (prev2) {
    prev2.addEventListener("click", function () {
      showStep(1, true);
    });
  }
  if (next2) {
    next2.addEventListener("click", function () {
      if (validateStep2()) showStep(3, true);
    });
  }
  if (prev3) {
    prev3.addEventListener("click", function () {
      showStep(2, true);
    });
  }

  nameInput.addEventListener("input", function () {
    if (nameInput.getAttribute("aria-invalid") === "true") validateName();
  });
  phoneInput.addEventListener("input", function () {
    if (phoneInput.getAttribute("aria-invalid") === "true") validatePhone();
  });
  typeSelect.addEventListener("change", function () {
    if (typeError && !typeError.hidden) validateType();
  });
  summaryInput.addEventListener("input", function () {
    if (summaryInput.getAttribute("aria-invalid") === "true") validateSummary();
  });
  [].slice.call(form.querySelectorAll('input[name="urgency"]')).forEach(function (radio) {
    radio.addEventListener("change", function () {
      if (urgencyError && !urgencyError.hidden) validateUrgency();
    });
  });
  [].slice.call(form.querySelectorAll('input[name="method"]')).forEach(function (radio) {
    radio.addEventListener("change", function () {
      setGroupError(methodError, "");
    });
  });

  dateInput.addEventListener("input", function () {
    var raw = dateInput.value.trim();
    if (!raw) {
      setInputError(dateInput, dateError, "");
      clearDateSelection();
      return;
    }
    if ((dateError && !dateError.hidden) || raw.length >= 8) {
      validateDateInput(false, false);
    }
  });
  dateInput.addEventListener("change", function () {
    if (dateInput.value.trim()) validateDateInput(true, false);
  });
  dateInput.addEventListener("blur", function () {
    if (dateInput.value.trim()) validateDateInput(true, false);
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (currentStep === 1) {
      if (validateStep1()) showStep(2, true);
      return;
    }
    if (currentStep === 2) {
      if (validateStep2()) showStep(3, true);
      return;
    }
    if (!validateSummary()) {
      summaryInput.focus();
      return;
    }
    if (!validateStep1()) {
      showStep(1, false);
      validateStep1();
      return;
    }
    renderResult();
  });

  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      if (!resultText) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(resultText).then(
          function () { showCopied("خلاصه‌ی درخواست کپی شد."); },
          function () { fallbackCopy(resultText); }
        );
      } else {
        fallbackCopy(resultText);
      }
    });
  }

  if (editBtn) {
    editBtn.addEventListener("click", function () {
      if (resultSection) resultSection.hidden = true;
      showStep(3, true);
      try {
        summaryInput.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
    });
  }

  /* ---------- انتخاب نوع پرونده از نشانی صفحه (?type=khanevadeh) ---------- */

  (function presetType() {
    if (!window.URLSearchParams) return;
    var params;
    try {
      params = new URLSearchParams(window.location.search || "");
    } catch (error) {
      return;
    }
    var raw = String(params.get("type") || "").trim();
    if (!raw) return;
    var key = raw.toLowerCase();
    var aliases = {
      family: "khanevadeh",
      khanevade: "khanevadeh",
      criminal: "keifari",
      civil: "hoghoghi",
      hoghughi: "hoghoghi",
      property: "melki",
      contract: "tejarat",
      contracts: "tejarat",
      inheritance: "ers",
      labor: "kar",
      labour: "kar",
      execution: "ejra",
      administrative: "edari",
      tax: "maliyat",
      appeal: "tajdidnazar"
    };
    if (aliases[key]) key = aliases[key];

    for (var i = 0; i < typeSelect.options.length; i += 1) {
      var option = typeSelect.options[i];
      if (!option.value) continue;
      var optionValue = option.value.toLowerCase();
      var optionText = String(option.textContent || "").trim();
      if (optionValue === key || optionText.indexOf(raw) === 0) {
        typeSelect.value = option.value;
        break;
      }
    }
  })();

  renderCalendar();
  resetTimes();
  showStep(1, false);
})();
