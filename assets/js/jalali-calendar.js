/* تقویم شمسی تعاملی برای ورودی‌های تاریخ صفحه‌ی ماشین‌حساب‌ها —
   بدون کتابخانه‌ی بیرونی و بدون ارسال داده. سه ورودی سال و ماه و روز
   همچنان کار می‌کنند و با تقویم هم‌گام می‌مانند. */
(function () {
  "use strict";

  var doc = document;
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

  function div(a, b) { return ~~(a / b); }
  function mod(a, b) { return a - ~~(a / b) * b; }

  /* ---------- تبدیل تاریخ جلالی (همان الگوریتم صفحه) ---------- */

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

  function todayJdn() {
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
      if (!isNaN(gy) && !isNaN(gm) && !isNaN(gd)) return g2d(gy, gm, gd);
    } catch (error) {
      /* تاریخ دستگاه */
    }
    var now = new Date();
    return g2d(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  function isFriday(jdn) {
    return mod(jdn, 7) === 4;
  }

  function weekdayCol(jdn) {
    return mod(jdn + 2, 7);
  }

  /* ---------- تعطیلات رسمی از فایل داده‌ی محلی ---------- */

  var holidays = window.VK_LEGAL_HOLIDAYS || {};
  var holidayMap = {};
  var holidayYears = {};

  Object.keys(holidays.years || {}).forEach(function (yearKey) {
    var jy = parseInt(toEnDigits(yearKey), 10);
    if (isNaN(jy) || !jalCal(jy)) return;
    holidayYears[jy] = true;
    var items = holidays.years[yearKey] || [];
    items.forEach(function (item) {
      if (!item || typeof item.month !== "number" || typeof item.day !== "number") return;
      if (item.month < 1 || item.month > 12) return;
      if (item.day < 1 || item.day > jalaliMonthDays(jy, item.month)) return;
      var jdn = j2d(jy, item.month, item.day);
      if (!isNaN(jdn)) holidayMap[jdn] = item.title || "تعطیل رسمی";
    });
  });

  /* ---------- ساخت تقویم برای هر گروه تاریخ ---------- */

  var labels = {
    tabdil: "تقویم شمسی تاریخ",
    mohlat: "تقویم شمسی تاریخ ابلاغ",
    aqsat: "تقویم شمسی تاریخ قطعی‌شدن حکم"
  };

  var today = todayJdn();
  var todayJalali = jdnToJalali(today);

  function setupCalendar(key, yearId, monthId, dayId) {
    var yearInput = doc.getElementById(yearId);
    var monthSelect = doc.getElementById(monthId);
    var dayInput = doc.getElementById(dayId);
    if (!yearInput || !monthSelect || !dayInput) return;

    var triple = yearInput.closest ? yearInput.closest(".vk-field__triple") : null;
    if (!triple || !triple.parentNode) return;
    if (triple.parentNode.querySelector('.vk-jcal[data-jcal-key="' + key + '"]')) return;

    var root = el("div", "vk-jcal");
    root.setAttribute("data-jcal-key", key);

    var bar = el("div", "vk-jcal__bar");
    var toggle = el("button", "vk-jcal__toggle", "انتخاب از تقویم");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    var panelId = "jcal-panel-" + key;
    toggle.setAttribute("aria-controls", panelId);
    bar.appendChild(toggle);

    var panel = el("div", "vk-jcal__panel");
    panel.id = panelId;
    panel.hidden = true;
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", labels[key] || "تقویم شمسی");

    var head = el("div", "vk-jcal__head");
    var prevBtn = el("button", "vk-jcal__nav", "ماه قبل");
    prevBtn.type = "button";
    prevBtn.setAttribute("aria-label", "ماه قبل");
    var title = el("strong", "vk-jcal__title");
    title.setAttribute("aria-live", "polite");
    var nextBtn = el("button", "vk-jcal__nav", "ماه بعد");
    nextBtn.type = "button";
    nextBtn.setAttribute("aria-label", "ماه بعد");
    head.appendChild(prevBtn);
    head.appendChild(title);
    head.appendChild(nextBtn);

    var table = el("table", "vk-jcal__table");
    var thead = el("thead");
    var headRow = el("tr");
    WEEKDAYS.forEach(function (name) {
      var th = el("th", "", name);
      th.scope = "col";
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = el("tbody");
    table.appendChild(tbody);

    var note = el("p", "vk-jcal__note");

    panel.appendChild(head);
    panel.appendChild(table);
    panel.appendChild(note);
    root.appendChild(bar);
    root.appendChild(panel);
    triple.parentNode.insertBefore(root, triple.nextSibling);

    var view = { jy: todayJalali.jy, jm: todayJalali.jm };
    var open = false;
    var selectedJdn = NaN;
    var dayMap = {};

    function dispatch(node, type) {
      try {
        node.dispatchEvent(new Event(type, { bubbles: true }));
      } catch (error) {
        try {
          var ev = doc.createEvent("Event");
          ev.initEvent(type, true, false);
          node.dispatchEvent(ev);
        } catch (error2) {
          /* رویداد اختیاری است. */
        }
      }
    }

    function readFields() {
      var yRaw = toEnDigits(yearInput.value).trim();
      var y = /^\d{4}$/.test(yRaw) ? parseInt(yRaw, 10) : NaN;
      var m = parseInt(monthSelect.value, 10);
      var dRaw = toEnDigits(dayInput.value).trim();
      var d = /^\d{1,2}$/.test(dRaw) ? parseInt(dRaw, 10) : NaN;
      var validYear = !isNaN(y) && !!jalCal(y);
      var hasMonth = !isNaN(m) && m >= 1 && m <= 12;
      var jdn = NaN;
      if (validYear && hasMonth && !isNaN(d) && d >= 1 && d <= jalaliMonthDays(y, m)) {
        jdn = j2d(y, m, d);
      }
      return { y: y, m: m, d: d, validYear: validYear, hasMonth: hasMonth, jdn: jdn };
    }

    function disabledReason(jdn) {
      if (jdn < today) return "پیش از امروز";
      if (isFriday(jdn)) return "جمعه";
      if (holidayMap[jdn]) return "تعطیل رسمی: " + holidayMap[jdn];
      return "";
    }

    function render() {
      if (!jalCal(view.jy) || view.jm < 1 || view.jm > 12) {
        view.jy = todayJalali.jy;
        view.jm = todayJalali.jm;
      }
      title.textContent = MONTHS[view.jm - 1] + " " + faDigits(view.jy);
      clear(tbody);
      dayMap = {};

      var firstJdn = j2d(view.jy, view.jm, 1);
      if (isNaN(firstJdn)) return;
      var firstCol = weekdayCol(firstJdn);
      var days = jalaliMonthDays(view.jy, view.jm);

      var row = el("tr");
      var col = 0;
      for (var pad = 0; pad < firstCol; pad += 1) {
        row.appendChild(el("td", "vk-jcal__blank"));
        col += 1;
      }

      for (var day = 1; day <= days; day += 1) {
        if (col === 7) {
          tbody.appendChild(row);
          row = el("tr");
          col = 0;
        }
        var jdn = firstJdn + day - 1;
        var reason = disabledReason(jdn);
        var dayName = WEEKDAYS[weekdayCol(jdn)];
        var cell = el("td");
        var button = el("button", "vk-jcal__day", faDigits(day));
        button.type = "button";
        button.setAttribute("data-jdn", String(jdn));
        button.setAttribute(
          "aria-label",
          dayName + " " + faDigits(day) + " " + MONTHS[view.jm - 1] + " " + faDigits(view.jy) +
            (reason ? "، " + reason : "")
        );
        if (reason) {
          button.disabled = true;
          button.title = reason;
        }
        if (jdn === selectedJdn) {
          button.classList.add("is-selected");
          button.setAttribute("aria-current", "date");
        }
        (function (targetJdn) {
          button.addEventListener("click", function () {
            choose(targetJdn);
          });
        })(jdn);
        dayMap[jdn] = button;
        cell.appendChild(button);
        row.appendChild(cell);
        col += 1;
      }

      while (col > 0 && col < 7) {
        row.appendChild(el("td", "vk-jcal__blank"));
        col += 1;
      }
      if (row.childNodes.length) tbody.appendChild(row);

      var noteText = "جمعه‌ها، تعطیلات رسمی و روزهای گذشته غیرقابل انتخاب‌اند.";
      if (!holidayYears[view.jy]) {
        noteText += " تعطیلات رسمی سال " + faDigits(view.jy) + " در داده‌ی محلی ثبت نشده است.";
      }
      note.textContent = noteText;
    }

    function syncFromFields() {
      var fields = readFields();
      if (fields.validYear && fields.hasMonth) {
        view.jy = fields.y;
        view.jm = fields.m;
      }
      selectedJdn = fields.jdn;
      if (open) render();
    }

    function choose(jdn) {
      var jal = jdnToJalali(jdn);
      if (!jal || !jalCal(jal.jy)) return;
      yearInput.value = String(jal.jy);
      monthSelect.value = String(jal.jm);
      dayInput.value = String(jal.jd);
      selectedJdn = jdn;
      view.jy = jal.jy;
      view.jm = jal.jm;
      dispatch(yearInput, "input");
      dispatch(yearInput, "change");
      dispatch(monthSelect, "change");
      dispatch(dayInput, "input");
      dispatch(dayInput, "change");
      closePanel(true);
    }

    function openPanel() {
      syncFromFields();
      render();
      panel.hidden = false;
      open = true;
      toggle.setAttribute("aria-expanded", "true");
      toggle.textContent = "بستن تقویم";
    }

    function closePanel(returnFocus) {
      panel.hidden = true;
      open = false;
      toggle.setAttribute("aria-expanded", "false");
      toggle.textContent = "انتخاب از تقویم";
      if (returnFocus) {
        try {
          toggle.focus();
        } catch (error) {
          /* تمرکز اختیاری است. */
        }
      }
    }

    function shiftMonth(delta) {
      var y = view.jy;
      var m = view.jm + delta;
      while (m < 1) {
        m += 12;
        y -= 1;
      }
      while (m > 12) {
        m -= 12;
        y += 1;
      }
      if (!jalCal(y)) return;
      view.jy = y;
      view.jm = m;
      render();
    }

    toggle.addEventListener("click", function () {
      if (open) closePanel(true);
      else openPanel();
    });

    prevBtn.addEventListener("click", function () {
      shiftMonth(-1);
    });

    nextBtn.addEventListener("click", function () {
      shiftMonth(1);
    });

    panel.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closePanel(true);
        return;
      }
      var target = event.target;
      if (!target || !target.classList || !target.classList.contains("vk-jcal__day")) return;
      var steps = {
        ArrowLeft: 1,
        ArrowRight: -1,
        ArrowUp: -7,
        ArrowDown: 7
      };
      if (!Object.prototype.hasOwnProperty.call(steps, event.key)) return;
      var step = steps[event.key];
      var current = parseInt(target.getAttribute("data-jdn"), 10);
      if (isNaN(current)) return;
      event.preventDefault();
      var next = current;
      for (var i = 0; i < 40; i += 1) {
        next += step;
        var button = dayMap[next];
        if (!button) break;
        if (!button.disabled) {
          try {
            button.focus();
          } catch (error) {
            /* تمرکز اختیاری است. */
          }
          break;
        }
      }
    });

    function onFieldChange() {
      syncFromFields();
    }
    yearInput.addEventListener("input", onFieldChange);
    yearInput.addEventListener("change", onFieldChange);
    monthSelect.addEventListener("change", onFieldChange);
    dayInput.addEventListener("input", onFieldChange);
    dayInput.addEventListener("change", onFieldChange);

    if (key === "tabdil") {
      var todayBtn = doc.getElementById("tabdil-today");
      if (todayBtn) {
        todayBtn.addEventListener("click", function () {
          window.setTimeout(syncFromFields, 0);
        });
      }
      [].slice.call(doc.querySelectorAll('input[name="tabdil-mode"]')).forEach(function (radio) {
        radio.addEventListener("change", function () {
          window.setTimeout(syncFromFields, 0);
        });
      });
    }

    syncFromFields();
  }

  function init() {
    setupCalendar("tabdil", "tabdil-jy", "tabdil-jm", "tabdil-jd");
    setupCalendar("mohlat", "mohlat-year", "mohlat-month", "mohlat-day");
    setupCalendar("aqsat", "aqsat-year", "aqsat-month", "aqsat-day");
  }

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
