/* تبدیل تاریخ شمسی و میلادی — کاملاً در مرورگر و با همان الگوریتم جلالی صفحه
   بدون کتابخانه‌ی بیرونی و بدون ارسال داده. */
(function () {
  "use strict";

  var doc = document;
  var form = doc.getElementById("tabdil-form");
  if (!form) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  var BREAKS = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262,
    2324, 2394, 2456, 3178
  ];
  var WEEKDAYS = ["دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه", "یکشنبه"];

  var jalaliFields = doc.getElementById("tabdil-jalali-fields");
  var gregorianFields = doc.getElementById("tabdil-gregorian-fields");
  var jyField = doc.getElementById("tabdil-jy");
  var jmField = doc.getElementById("tabdil-jm");
  var jdField = doc.getElementById("tabdil-jd");
  var gyField = doc.getElementById("tabdil-gy");
  var gmField = doc.getElementById("tabdil-gm");
  var gdField = doc.getElementById("tabdil-gd");
  var errorEl = doc.getElementById("tabdil-error");
  var resultEl = doc.getElementById("tabdil-result");
  var jalaliOut = doc.getElementById("tabdil-jalali-out");
  var gregorianOut = doc.getElementById("tabdil-gregorian-out");
  var jalaliDay = doc.getElementById("tabdil-jalali-day");
  var gregorianDay = doc.getElementById("tabdil-gregorian-day");
  var todayBtn = doc.getElementById("tabdil-today");

  function toEnDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (digit) { return String(FA_DIGITS.indexOf(digit)); })
      .replace(/[٠-٩]/g, function (digit) { return String(AR_DIGITS.indexOf(digit)); });
  }

  function faDigits(text) {
    return String(text).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function faYear(year) {
    return String(year).replace(/\d/g, function (digit) {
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
    var d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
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

  function gregorianLeap(gy) {
    return (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  }

  function gregorianMonthDays(gy, gm) {
    if (gm === 2) return gregorianLeap(gy) ? 29 : 28;
    if (gm === 4 || gm === 6 || gm === 9 || gm === 11) return 30;
    return 31;
  }

  function readYear(field) {
    var raw = toEnDigits(field ? field.value : "").trim();
    if (!/^\d{4}$/.test(raw)) return NaN;
    return parseInt(raw, 10);
  }

  function readDay(field) {
    var raw = toEnDigits(field ? field.value : "").trim();
    if (!/^\d{1,2}$/.test(raw)) return NaN;
    return parseInt(raw, 10);
  }

  function weekdayName(jdn) {
    return WEEKDAYS[mod(jdn, 7)];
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
      if (!isNaN(gy) && !isNaN(gm) && !isNaN(gd)) {
        return { gy: gy, gm: gm, gd: gd };
      }
    } catch (error) {
      /* اگر تقویم مرورگر در دسترس نبود، تاریخ دستگاه استفاده می‌شود. */
    }
    var now = new Date();
    return { gy: now.getFullYear(), gm: now.getMonth() + 1, gd: now.getDate() };
  }

  function todayJdn() {
    var g = todayGregorian();
    return g2d(g.gy, g.gm, g.gd);
  }

  function currentMode() {
    var checked = form.querySelector('input[name="tabdil-mode"]:checked');
    return checked ? checked.value : "j2g";
  }

  function clearError() {
    if (errorEl) {
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
    [jyField, jmField, jdField, gyField, gmField, gdField].forEach(function (field) {
      if (field) field.setAttribute("aria-invalid", "false");
    });
  }

  function setError(message, fields) {
    if (errorEl) {
      errorEl.textContent = message || "";
      errorEl.hidden = !message;
    }
    [jyField, jmField, jdField, gyField, gmField, gdField].forEach(function (field) {
      if (!field) return;
      var invalid = message && fields && fields.indexOf(field) !== -1;
      field.setAttribute("aria-invalid", invalid ? "true" : "false");
    });
  }

  function paintMode(focusYear) {
    var mode = currentMode();
    if (jalaliFields) jalaliFields.hidden = mode !== "j2g";
    if (gregorianFields) gregorianFields.hidden = mode !== "g2j";
    clearError();
    if (resultEl) resultEl.hidden = true;
    var focusField = mode === "j2g" ? jyField : gyField;
    if (focusYear && focusField && typeof focusField.focus === "function") {
      try {
        focusField.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
    }
  }

  function dateText(year, month, day) {
    return faYear(year) + "/" + fa2(month) + "/" + fa2(day);
  }

  function convert() {
    clearError();
    var mode = currentMode();
    var jdn = NaN;
    var jal = null;
    var greg = null;
    var firstInvalid = null;

    if (mode === "j2g") {
      var jy = readYear(jyField);
      var jm = jmField ? parseInt(jmField.value, 10) : NaN;
      var jd = readDay(jdField);
      var cal = !isNaN(jy) ? jalCal(jy) : null;

      if (!cal) {
        setError("سال شمسی را به عدد چهاررقمی و در بازه‌ی تقویم جلالی وارد کنید؛ مثلاً ۱۴۰۵.", [jyField]);
        firstInvalid = jyField;
      } else if (isNaN(jm) || jm < 1 || jm > 12) {
        setError("ماه شمسی را از فهرست انتخاب کنید.", [jmField]);
        firstInvalid = jmField;
      } else if (isNaN(jd) || jd < 1 || jd > jalaliMonthDays(jy, jm)) {
        setError("روز شمسی معتبر نیست؛ در این ماه بین ۱ تا " + faDigits(jalaliMonthDays(jy, jm)) + " باشد.", [jdField]);
        firstInvalid = jdField;
      } else {
        jdn = j2d(jy, jm, jd);
        greg = d2g(jdn);
        jal = { jy: jy, jm: jm, jd: jd };
      }
    } else {
      var gy = readYear(gyField);
      var gm = gmField ? parseInt(gmField.value, 10) : NaN;
      var gd = readDay(gdField);

      if (isNaN(gy) || gy < 1900 || gy > 2100) {
        setError("سال میلادی را به عدد چهاررقمی بین ۱۹۰۰ تا ۲۱۰۰ وارد کنید.", [gyField]);
        firstInvalid = gyField;
      } else if (isNaN(gm) || gm < 1 || gm > 12) {
        setError("ماه میلادی را از فهرست انتخاب کنید.", [gmField]);
        firstInvalid = gmField;
      } else if (isNaN(gd) || gd < 1 || gd > gregorianMonthDays(gy, gm)) {
        setError("روز میلادی معتبر نیست؛ در این ماه بین ۱ تا " + faDigits(gregorianMonthDays(gy, gm)) + " باشد.", [gdField]);
        firstInvalid = gdField;
      } else {
        jdn = g2d(gy, gm, gd);
        jal = jdnToJalali(jdn);
        greg = { gy: gy, gm: gm, gd: gd };
      }
    }

    if (firstInvalid) {
      if (resultEl) resultEl.hidden = true;
      if (firstInvalid && typeof firstInvalid.focus === "function") {
        try {
          firstInvalid.focus();
        } catch (error) {
          /* تمرکز اختیاری است. */
        }
      }
      return;
    }

    if (!jal || !greg) {
      if (resultEl) resultEl.hidden = true;
      return;
    }

    var dayName = weekdayName(jdn);
    if (jalaliOut) jalaliOut.textContent = dateText(jal.jy, jal.jm, jal.jd);
    if (gregorianOut) gregorianOut.textContent = dateText(greg.gy, greg.gm, greg.gd);
    if (jalaliDay) jalaliDay.textContent = dayName;
    if (gregorianDay) gregorianDay.textContent = dayName;

    if (resultEl) {
      resultEl.hidden = false;
      try {
        resultEl.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
    }
  }

  [].slice.call(form.querySelectorAll('input[name="tabdil-mode"]')).forEach(function (input) {
    input.addEventListener("change", function () {
      paintMode(true);
    });
  });

  if (todayBtn) {
    todayBtn.addEventListener("click", function () {
      var mode = currentMode();
      var jdn = todayJdn();
      var g = d2g(jdn);
      var j = jdnToJalali(jdn);

      if (mode === "j2g") {
        if (jyField) jyField.value = String(j.jy);
        if (jmField) jmField.value = String(j.jm);
        if (jdField) jdField.value = String(j.jd);
      } else {
        if (gyField) gyField.value = String(g.gy);
        if (gmField) gmField.value = String(g.gm);
        if (gdField) gdField.value = String(g.gd);
      }
      convert();
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    convert();
  });

  paintMode(false);
})();
