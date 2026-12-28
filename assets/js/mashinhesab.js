/* ماشین‌حساب‌های حقوقی — محاسبه‌ها کاملاً در مرورگر و بدون ارسال داده */
(function () {
  "use strict";

  var doc = document;
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

  function toEnDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (d) { return String(FA_DIGITS.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); });
  }

  function parseNumber(text) {
    var clean = toEnDigits(text).replace(/[٬,،\s]/g, "");
    if (!/^\d+(?:\.\d+)?$/.test(clean)) return NaN;
    return parseFloat(clean);
  }

  function faNumber(value) {
    try {
      return Math.round(value).toLocaleString("fa-IR");
    } catch (error) {
      return String(Math.round(value));
    }
  }

  function faDecimal(value) {
    try {
      return value.toLocaleString("fa-IR", { maximumFractionDigits: 3 });
    } catch (error) {
      return String(value);
    }
  }

  function faYear(year) {
    return String(year).replace(/\d/g, function (d) { return FA_DIGITS[Number(d)]; });
  }

  var indexData = window.VK_CB_INDEX || {};
  var annual = indexData.annual || {};
  var years = Object.keys(annual)
    .map(Number)
    .filter(function (y) { return !isNaN(y); })
    .sort(function (a, b) { return a - b; });
  var minYear = years.length ? years[0] : 0;
  var maxYear = years.length ? years[years.length - 1] : 0;

  function readYear(field) {
    var raw = toEnDigits(field.value).trim();
    if (!/^\d{4}$/.test(raw)) return NaN;
    return parseInt(raw, 10);
  }

  /* ---------- مهریه به نرخ روز (تبصره ماده ۱۰۸۲ قانون مدنی) ---------- */

  /* تب‌های حالت مهریه: وجه نقد، سکه و حج */
  var mehriehTabs = [].slice.call(doc.querySelectorAll("[data-mehrieh-tab]"));

  if (mehriehTabs.length) {
    var selectMehriehTab = function (name, focus) {
      mehriehTabs.forEach(function (tab) {
        var active = tab.getAttribute("data-mehrieh-tab") === name;
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.setAttribute("tabindex", active ? "0" : "-1");
        var panel = doc.getElementById(tab.getAttribute("aria-controls"));
        if (panel) panel.hidden = !active;
        if (active && focus) tab.focus();
      });
    };

    mehriehTabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () {
        selectMehriehTab(tab.getAttribute("data-mehrieh-tab"), false);
      });
      tab.addEventListener("keydown", function (event) {
        var next = null;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          var step = event.key === "ArrowLeft" ? 1 : -1;
          next = mehriehTabs[(index + step + mehriehTabs.length) % mehriehTabs.length];
        } else if (event.key === "Home") {
          next = mehriehTabs[0];
        } else if (event.key === "End") {
          next = mehriehTabs[mehriehTabs.length - 1];
        }
        if (!next) return;
        event.preventDefault();
        selectMehriehTab(next.getAttribute("data-mehrieh-tab"), true);
      });
    });

    selectMehriehTab("cash", false);
  }

  var mehriehForm = doc.getElementById("mehrieh-form");

  if (mehriehForm) {
    var mehriehAmount = doc.getElementById("mehrieh-amount");
    var mehriehYear = doc.getElementById("mehrieh-year");
    var mehriehResult = doc.getElementById("mehrieh-result");
    var mehriehValue = doc.getElementById("mehrieh-value");
    var mehriehNote = doc.getElementById("mehrieh-note");

    /* سال شمسی امروز؛ مبنا شاخص «سال قبل از سال تأدیه» است (تبصره ماده ۱۰۸۲). */
    function jalaliYearNow() {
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
        /* اگر تقویم جلالی در مرورگر نبود، از آخرین سال جدول استفاده می‌شود. */
      }
      return 0;
    }

    var nowYear = jalaliYearNow();
    var cutoff = nowYear ? nowYear - 1 : maxYear;
    var refYear = 0;
    years.forEach(function (y) {
      if (y <= cutoff) refYear = y;
    });

    function mehriehSetError(errorId, field, message) {
      var error = doc.getElementById(errorId);
      if (error) {
        error.textContent = message || "";
        error.hidden = !message;
      }
      if (field) field.setAttribute("aria-invalid", message ? "true" : "false");
    }

    mehriehForm.addEventListener("submit", function (event) {
      event.preventDefault();
      mehriehSetError("mehrieh-amount-error", mehriehAmount, "");
      mehriehSetError("mehrieh-year-error", mehriehYear, "");

      var firstInvalid = null;
      var amount = parseNumber(mehriehAmount ? mehriehAmount.value : "");
      if (isNaN(amount) || amount <= 0) {
        mehriehSetError("mehrieh-amount-error", mehriehAmount, "مبلغ مهریه را به ریال و فقط به عدد وارد کنید.");
        firstInvalid = mehriehAmount;
      }

      var year = readYear(mehriehYear);
      if (!years.length || !refYear) {
        mehriehSetError(
          "mehrieh-year-error",
          mehriehYear,
          "جدول شاخص سالانه‌ی بانک مرکزی بارگذاری نشد؛ صفحه را دوباره باز کنید."
        );
        firstInvalid = firstInvalid || mehriehYear;
      } else if (isNaN(year)) {
        mehriehSetError(
          "mehrieh-year-error",
          mehriehYear,
          "سال عقد را به عدد چهاررقمی شمسی وارد کنید؛ مثلاً ۱۳۹۰."
        );
        firstInvalid = firstInvalid || mehriehYear;
      } else if (typeof annual[year] !== "number") {
        mehriehSetError(
          "mehrieh-year-error",
          mehriehYear,
          "شاخص سالانه‌ی سال " + faYear(year) + " در جدول بانک مرکزی نیست؛ سالی بین " +
            faYear(minYear) + " تا " + faYear(maxYear) + " وارد کنید."
        );
        firstInvalid = firstInvalid || mehriehYear;
      } else if (year > refYear) {
        mehriehSetError(
          "mehrieh-year-error",
          mehriehYear,
          "سال عقد باید تا سال " + faYear(refYear) + " باشد؛ ارزش مهریه‌ی سال‌های بعد با شاخص سالانه محاسبه نمی‌شود."
        );
        firstInvalid = firstInvalid || mehriehYear;
      }

      if (firstInvalid) {
        if (mehriehResult) mehriehResult.hidden = true;
        firstInvalid.focus();
        return;
      }

      var ratio = annual[refYear] / annual[year];
      if (mehriehValue) mehriehValue.textContent = faNumber(amount * ratio);
      if (mehriehNote) {
        mehriehNote.textContent =
          "نسبت شاخص سال " + faYear(refYear) + " (" + faDecimal(annual[refYear]) + ") به شاخص سال عقد " +
          faYear(year) + " (" + faDecimal(annual[year]) + "): " + faDecimal(ratio) +
          " — طبق تبصره ماده ۱۰۸۲ قانون مدنی، مهریه‌ی وجه رایج با همین نسبت به نرخ روز تبدیل می‌شود (مبالغ به ریال).";
      }

      if (mehriehResult) {
        mehriehResult.hidden = false;
        mehriehResult.focus();
      }
    });
  }

  /* ---------- مهریه به سکه و حج (همان تبصره ماده ۱۰۸۲؛ قیمت روز از فایل داده‌ی محلی) ---------- */

  (function () {
    var gold = window.VK_GOLD_HAJJ || {};

    function todayIso() {
      try {
        return new Intl.DateTimeFormat("en-CA", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          timeZone: "Asia/Tehran"
        }).format(new Date());
      } catch (error) {
        return "";
      }
    }

    function faDayLabel(iso, fallback) {
      if (fallback) return fallback;
      if (!iso) return "";
      try {
        return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
          year: "numeric",
          month: "long",
          day: "numeric",
          timeZone: "Asia/Tehran"
        }).format(new Date(iso + "T12:00:00+03:30"));
      } catch (error) {
        return iso;
      }
    }

    /* تاریخ و منبع قیمت؛ اگر قیمت امروز ثبت نشده باشد، صریح گفته می‌شود */
    function priceContext(info) {
      if (!info || typeof info.price !== "number") return "";
      var today = todayIso();
      var date = faDayLabel(info.date, info.dateFa);
      var text =
        "قیمت ثبت‌شده" +
        (date ? " در " + date : "") +
        (info.source ? " — منبع: " + info.source : "") +
        ".";
      if (today && info.date && info.date !== today) {
        text +=
          " قیمت امروز (" + faDayLabel(today) + ") ثبت نشده؛ از آخرین قیمت ثبت‌شده در " +
          (date || "تاریخ نامشخص") + " استفاده شد.";
      }
      return text;
    }

    function setFieldError(errorId, field, message) {
      var error = doc.getElementById(errorId);
      if (error) {
        error.textContent = message || "";
        error.hidden = !message;
      }
      if (field) field.setAttribute("aria-invalid", message ? "true" : "false");
    }

    function showResult(result) {
      if (!result) return;
      result.hidden = false;
      result.focus();
    }

    /* ---------- حالت سکه: نوع سکه، تعداد، قیمت روز هر سکه ---------- */

    var coinForm = doc.getElementById("mehrieh-coin-form");
    if (coinForm) {
      var coinType = doc.getElementById("mehrieh-coin-type");
      var coinCount = doc.getElementById("mehrieh-coin-count");
      var coinPrice = doc.getElementById("mehrieh-coin-price");
      var coinSource = doc.getElementById("mehrieh-coin-price-source");
      var coinResult = doc.getElementById("mehrieh-coin-result");
      var coinValue = doc.getElementById("mehrieh-coin-value");
      var coinNote = doc.getElementById("mehrieh-coin-note");

      var coinInfo = gold.coins || {};
      var coinPrices = coinInfo.prices || {};
      var coinLabels = { tamam: "سکه‌ی تمام", nim: "نیم سکه", rob: "ربع سکه" };

      function fillCoinPrice() {
        var type = coinType ? coinType.value : "tamam";
        var price = coinPrices[type];
        var context = priceContext(coinInfo);
        if (typeof price === "number") {
          if (coinPrice && coinPrice.getAttribute("data-vk-auto") !== "0") {
            coinPrice.value = faNumber(price);
            coinPrice.setAttribute("data-vk-auto", "1");
          }
          if (coinSource) coinSource.textContent = context;
        } else if (coinSource) {
          coinSource.textContent =
            "قیمت این نوع سکه در فایل داده‌ی محلی نیست؛ قیمت روز را خودتان وارد کنید و بعد بررسی کنید.";
        }
      }

      if (coinType) coinType.addEventListener("change", fillCoinPrice);
      if (coinPrice) {
        coinPrice.addEventListener("input", function () {
          coinPrice.setAttribute("data-vk-auto", "0");
        });
      }
      fillCoinPrice();

      if (coinCount && coinPrice) {
        coinForm.addEventListener("submit", function (event) {
          event.preventDefault();
          setFieldError("mehrieh-coin-count-error", coinCount, "");
          setFieldError("mehrieh-coin-price-error", coinPrice, "");

          var firstInvalid = null;
          var count = parseNumber(coinCount.value);
          if (isNaN(count) || count <= 0 || Math.floor(count) !== count) {
            setFieldError("mehrieh-coin-count-error", coinCount, "تعداد سکه را به عدد درست وارد کنید؛ مثلاً ۱۰۰.");
            firstInvalid = coinCount;
          }

          var price = parseNumber(coinPrice.value);
          if (isNaN(price) || price <= 0) {
            setFieldError("mehrieh-coin-price-error", coinPrice, "قیمت روز هر سکه را به ریال و فقط به عدد وارد کنید.");
            firstInvalid = firstInvalid || coinPrice;
          }

          if (firstInvalid) {
            if (coinResult) coinResult.hidden = true;
            firstInvalid.focus();
            return;
          }

          var label = coinLabels[coinType ? coinType.value : "tamam"] || "سکه";
          var total = count * price;
          if (coinValue) coinValue.textContent = faNumber(total);
          if (coinNote) {
            coinNote.textContent =
              faNumber(count) + " × " + label + " × " + faNumber(price) + " ریال = " + faNumber(total) +
              " ریال — " + priceContext(coinInfo);
          }
          showResult(coinResult);
        });
      }
    }

    /* ---------- حالت حج: قیمت روز حج تمتع و تعداد نفرات ---------- */

    var hajjForm = doc.getElementById("mehrieh-hajj-form");
    if (hajjForm) {
      var hajjCount = doc.getElementById("mehrieh-hajj-count");
      var hajjPrice = doc.getElementById("mehrieh-hajj-price");
      var hajjSource = doc.getElementById("mehrieh-hajj-price-source");
      var hajjResult = doc.getElementById("mehrieh-hajj-result");
      var hajjValue = doc.getElementById("mehrieh-hajj-value");
      var hajjNote = doc.getElementById("mehrieh-hajj-note");

      var hajjInfo = gold.hajj || {};
      var hajjContext = priceContext(hajjInfo);
      if (hajjPrice && typeof hajjInfo.price === "number") {
        hajjPrice.value = faNumber(hajjInfo.price);
      }
      if (hajjSource) {
        hajjSource.textContent =
          hajjContext ||
          "قیمت روز حج در فایل داده‌ی محلی نیست؛ قیمت روز را خودتان وارد کنید و بعد بررسی کنید.";
      }

      if (hajjCount && hajjPrice) {
        hajjForm.addEventListener("submit", function (event) {
          event.preventDefault();
          setFieldError("mehrieh-hajj-count-error", hajjCount, "");
          setFieldError("mehrieh-hajj-price-error", hajjPrice, "");

          var firstInvalid = null;
          var count = parseNumber(hajjCount.value);
          if (isNaN(count) || count <= 0 || Math.floor(count) !== count) {
            setFieldError("mehrieh-hajj-count-error", hajjCount, "تعداد نفرات را به عدد درست وارد کنید؛ مثلاً ۲.");
            firstInvalid = hajjCount;
          }

          var price = parseNumber(hajjPrice.value);
          if (isNaN(price) || price <= 0) {
            setFieldError("mehrieh-hajj-price-error", hajjPrice, "قیمت روز حج تمتع را به ریال و فقط به عدد وارد کنید.");
            firstInvalid = firstInvalid || hajjPrice;
          }

          if (firstInvalid) {
            if (hajjResult) hajjResult.hidden = true;
            firstInvalid.focus();
            return;
          }

          var total = count * price;
          if (hajjValue) hajjValue.textContent = faNumber(total);
          if (hajjNote) {
            hajjNote.textContent =
              faNumber(count) + " نفر × " + faNumber(price) + " ریال = " + faNumber(total) +
              " ریال — " + hajjContext;
          }
          showResult(hajjResult);
        });
      }
    }
  })();

  /* ---------- خسارت تأخیر تأدیه (ماده ۵۲۲ قانون آیین دادرسی مدنی) ---------- */

  var dalatForm = doc.getElementById("dalat-form");

  if (dalatForm) {
    var amountField = doc.getElementById("dalat-amount");
    var dueYear = doc.getElementById("dalat-due-year");
    var dueMonth = doc.getElementById("dalat-due-month");
    var payYear = doc.getElementById("dalat-pay-year");
    var payMonth = doc.getElementById("dalat-pay-month");
    var result = doc.getElementById("dalat-result");
    var principalOut = doc.getElementById("dalat-principal");
    var damageOut = doc.getElementById("dalat-damage");
    var totalOut = doc.getElementById("dalat-total");
    var noteOut = doc.getElementById("dalat-note");

    function setError(errorId, fields, message) {
      var error = doc.getElementById(errorId);
      if (error) {
        error.textContent = message || "";
        error.hidden = !message;
      }
      fields.forEach(function (field) {
        if (field) field.setAttribute("aria-invalid", message ? "true" : "false");
      });
    }

    function clearErrors() {
      setError("dalat-amount-error", [amountField], "");
      setError("dalat-due-error", [dueYear, dueMonth], "");
      setError("dalat-pay-error", [payYear, payMonth], "");
    }

    /* شاخص ماهانه‌ی بانک مرکزی (سال پایه ۱۳۹۵ = ۱۰۰) برای خسارت تأخیر تأدیه */
    var MONTH_NAMES = [
      "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
      "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"
    ];
    var monthlyTable = (window.VK_CB_MONTHLY && window.VK_CB_MONTHLY.monthly) || {};
    var monthlyYears = Object.keys(monthlyTable)
      .map(Number)
      .filter(function (year) { return !isNaN(year) && Array.isArray(monthlyTable[year]); })
      .sort(function (a, b) { return a - b; });
    var monthlyMin = monthlyYears.length ? monthlyYears[0] : 0;
    var monthlyMax = monthlyYears.length ? monthlyYears[monthlyYears.length - 1] : 0;

    function monthName(month) {
      return MONTH_NAMES[month - 1] || faNumber(month);
    }

    function monthIndex(year, month) {
      var row = monthlyTable[year];
      if (!Array.isArray(row)) return null;
      var value = row[month - 1];
      return typeof value === "number" ? value : null;
    }

    var monthlyUpdated = (window.VK_CB_MONTHLY && window.VK_CB_MONTHLY.updatedOn) || "";
    var latestHint = monthlyUpdated ? " (آخرین شاخص ثبت‌شده: " + monthlyUpdated + ")" : "";

    function yearValue(field, errorId, fields, label) {
      if (!monthlyYears.length) {
        setError(errorId, fields, "جدول شاخص ماهانه بارگذاری نشد؛ صفحه را دوباره باز کنید.");
        return NaN;
      }
      var year = readYear(field);
      if (isNaN(year)) {
        setError(errorId, fields, "سال " + label + " را به عدد چهاررقمی وارد کنید؛ مثلاً ۱۴۰۴.");
        return NaN;
      }
      if (!Array.isArray(monthlyTable[year])) {
        setError(
          errorId,
          fields,
          "شاخص ماهانه‌ی سال " + faYear(year) + " در جدول بانک مرکزی نیست؛ سالی بین " +
            faYear(monthlyMin) + " تا " + faYear(monthlyMax) + " وارد کنید."
        );
        return NaN;
      }
      return year;
    }

    dalatForm.addEventListener("submit", function (event) {
      event.preventDefault();
      clearErrors();

      var firstInvalid = null;
      var amount = parseNumber(amountField.value);

      if (isNaN(amount) || amount <= 0) {
        setError("dalat-amount-error", [amountField], "مبلغ دین را به ریال و فقط به عدد وارد کنید.");
        firstInvalid = amountField;
      }
      var dy = yearValue(dueYear, "dalat-due-error", [dueYear, dueMonth], "سررسید");
      var dm = dueMonth && dueMonth.value ? parseInt(dueMonth.value, 10) : NaN;
      var dueIndex = NaN;
      if (isNaN(dy)) {
        if (!firstInvalid) firstInvalid = dueYear;
      } else if (isNaN(dm) || dm < 1 || dm > 12) {
        setError("dalat-due-error", [dueYear, dueMonth], "ماه سررسید را انتخاب کنید.");
        if (!firstInvalid) firstInvalid = dueMonth;
        dm = NaN;
      } else {
        dueIndex = monthIndex(dy, dm);
        if (typeof dueIndex !== "number") {
          setError(
            "dalat-due-error",
            [dueYear, dueMonth],
            "شاخص ماه انتخاب‌شده برای تاریخ سررسید ثبت نشده است" + latestHint +
              "؛ ماه یا سال دیگری را انتخاب کنید."
          );
          if (!firstInvalid) firstInvalid = dueMonth;
          dm = NaN;
        }
      }

      var py = yearValue(payYear, "dalat-pay-error", [payYear, payMonth], "پرداخت");
      var pm = payMonth && payMonth.value ? parseInt(payMonth.value, 10) : NaN;
      if (isNaN(py)) {
        if (!firstInvalid) firstInvalid = payYear;
      } else if (isNaN(pm) || pm < 1 || pm > 12) {
        setError("dalat-pay-error", [payYear, payMonth], "ماه پرداخت را انتخاب کنید.");
        if (!firstInvalid) firstInvalid = payMonth;
        pm = NaN;
      }

      var dueOrder = !isNaN(dy) && !isNaN(dm) ? dy * 12 + (dm - 1) : NaN;
      var payOrder = !isNaN(py) && !isNaN(pm) ? py * 12 + (pm - 1) : NaN;

      if (!isNaN(dueOrder) && !isNaN(payOrder) && payOrder <= dueOrder) {
        setError(
          "dalat-pay-error",
          [payYear, payMonth],
          "تاریخ پرداخت باید بعد از تاریخ سررسید باشد."
        );
        if (!firstInvalid) firstInvalid = payYear;
      }

      var payIndex = NaN;
      if (!isNaN(py) && !isNaN(pm) && !isNaN(payOrder) && payOrder > dueOrder) {
        payIndex = monthIndex(py, pm);
        if (typeof payIndex !== "number") {
          setError(
            "dalat-pay-error",
            [payYear, payMonth],
            "شاخص ماه انتخاب‌شده برای تاریخ پرداخت ثبت نشده است" + latestHint +
              "؛ ماه یا سال دیگری را انتخاب کنید."
          );
          if (!firstInvalid) firstInvalid = payMonth;
        }
      }

      if (firstInvalid || doc.querySelector("#dalat-form [aria-invalid='true']")) {
        if (result) result.hidden = true;
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      if (typeof dueIndex !== "number" || typeof payIndex !== "number") {
        if (result) result.hidden = true;
        return;
      }

      var ratio = payIndex / dueIndex;
      var updated = amount * ratio;
      var damage = Math.max(0, updated - amount);
      var total = amount + damage;

      principalOut.textContent = faNumber(amount);
      damageOut.textContent = faNumber(damage);
      totalOut.textContent = faNumber(total);

      if (damage <= 0) {
        noteOut.textContent = "شاخص ماه پرداخت از شاخص ماه سررسید بیشتر نیست؛ خسارتی تعلق نمی‌گیرد.";
      } else {
        noteOut.textContent =
          "نسبت شاخص ماهانه‌ی " + monthName(pm) + " سال " + faYear(py) + " (" + faDecimal(payIndex) +
          ") به " + monthName(dm) + " سال " + faYear(dy) + " (" + faDecimal(dueIndex) + "): " +
          faDecimal(ratio) + " — بر پایه‌ی ماده ۵۲۲ قانون آیین دادرسی مدنی و رأی وحدت رویه‌ی ۸۵۰ (مبالغ به ریال؛ رقم نهایی را دادگاه یا اجرای احکام تعیین می‌کند).";
      }

      result.hidden = false;
      result.focus();
    });
  }

  /* ---------- ماشین‌حساب دیه (قانون مجازات اسلامی) ---------- */

  var diyahForm = doc.getElementById("diyah-form");

  if (diyahForm) {
    var diyahFull = doc.getElementById("diyah-full");
    var diyahRatio = doc.getElementById("diyah-ratio");
    var diyahCustomWrap = doc.getElementById("diyah-custom-wrap");
    var diyahCustom = doc.getElementById("diyah-custom");
    var diyahHaram = doc.getElementById("diyah-haram");
    var diyahResult = doc.getElementById("diyah-result");
    var diyahFinal = doc.getElementById("diyah-final");
    var diyahNote = doc.getElementById("diyah-note");
    var diyahType = "omd";

    /* پیش‌فرض دیه‌ی کامل از جدول سالانه‌ی فایل داده‌ی محلی (آخرین سال موجود) */
    var diyahTable = indexData.diyah || {};
    var diyahYears = Object.keys(diyahTable)
      .map(Number)
      .filter(function (y) { return !isNaN(y) && typeof diyahTable[y] === "number"; })
      .sort(function (a, b) { return a - b; });
    if (diyahYears.length && diyahFull) {
      var latestDiyahYear = diyahYears[diyahYears.length - 1];
      diyahFull.value = String(diyahTable[latestDiyahYear]);
      var yearHint = doc.getElementById("diyah-year-hint");
      if (yearHint) yearHint.textContent = "(آخرین رقم جدول: سال " + faYear(latestDiyahYear) + ")";
    }

    /* دکمه‌های گزینشی نوع جنایت */
    var diyahTypeBtns = [].slice.call(diyahForm.querySelectorAll("[data-diyah-type]"));
    diyahTypeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        diyahType = btn.getAttribute("data-diyah-type") || "omd";
        diyahTypeBtns.forEach(function (other) {
          other.classList.remove("vk-btn--gold");
          other.setAttribute("aria-pressed", "false");
        });
        btn.classList.add("vk-btn--gold");
        btn.setAttribute("aria-pressed", "true");
      });
    });
    /* دکمه پیش‌فرض را طلایی کنیم */
    if (diyahTypeBtns.length) {
      diyahTypeBtns[0].classList.add("vk-btn--gold");
    }

    /* نمایش/پنهان کردن ورودی درصد دلخواه */
    if (diyahRatio) {
      diyahRatio.addEventListener("change", function () {
        var isCustom = diyahRatio.value === "custom";
        if (diyahCustomWrap) diyahCustomWrap.style.display = isCustom ? "block" : "none";
        if (isCustom && diyahCustom) diyahCustom.focus();
      });
    }

    diyahForm.addEventListener("submit", function (event) {
      event.preventDefault();

      var fullAmount = parseNumber(diyahFull ? diyahFull.value : "");
      if (isNaN(fullAmount) || fullAmount <= 0) {
        if (diyahFull) {
          diyahFull.setAttribute("aria-invalid", "true");
          var err = doc.getElementById("diyah-full-error");
          if (err) { err.textContent = "دیه‌ی کامل را به ریال وارد کنید."; err.hidden = false; }
        }
        if (diyahResult) diyahResult.hidden = true;
        return;
      } else {
        if (diyahFull) diyahFull.setAttribute("aria-invalid", "false");
        var err2 = doc.getElementById("diyah-full-error");
        if (err2) err2.hidden = true;
      }

      var ratioValue = 1;
      if (diyahRatio && diyahRatio.value === "custom") {
        var customVal = parseNumber(diyahCustom ? diyahCustom.value : "");
        var customError = doc.getElementById("diyah-custom-error");
        if (isNaN(customVal) || customVal < 0 || customVal > 100) {
          if (diyahCustom) diyahCustom.setAttribute("aria-invalid", "true");
          if (customError) {
            customError.textContent = "درصد دلخواه را بین ۰ تا ۱۰۰ وارد کنید؛ مثلاً ۴۰.";
            customError.hidden = false;
          }
          if (diyahResult) diyahResult.hidden = true;
          if (diyahCustom) diyahCustom.focus();
          return;
        } else {
          if (diyahCustom) diyahCustom.setAttribute("aria-invalid", "false");
          if (customError) customError.hidden = true;
          ratioValue = customVal / 100;
        }
      } else if (diyahRatio) {
        ratioValue = parseFloat(diyahRatio.value) || 1;
      }

      var haram = diyahHaram && diyahHaram.checked;
      /* تغلیظ: اضافه شدن یک‌سوم */
      var multiplier = haram ? (4 / 3) : 1;
      var finalAmount = fullAmount * ratioValue * multiplier;

      if (diyahFinal) {
        diyahFinal.textContent = faNumber(finalAmount) + " ریال";
      }
      if (diyahNote) {
        var typeSentence = diyahType === "omd"
          ? "جنایت عمدی؛ اصل بر قصاص است و این رقم بر فرض توافق بر دیه است."
          : (diyahType === "shebh"
            ? "جنایت شبه‌عمد؛ دیه بر عهده‌ی خود مرتکب است."
            : "خطای محض؛ دیه بر عهده‌ی عاقله است.");
        var pct = faDecimal((ratioValue * 100));
        diyahNote.textContent =
          typeSentence + " نسبت: " + pct + "٪" + (haram ? " · ماه حرام (تغلیظ یک‌سوم)" : " · ماه غیرحرام");
      }

      if (diyahResult) {
        diyahResult.hidden = false;
        diyahResult.focus();
      }
    });
  }

  /* ---------- هزینه‌ی دادرسی (بند ۱۲ ماده ۳ قانون وصول برخی از درآمدهای دولت) ---------- */

  var feesForm = doc.getElementById("fees-form");

  if (feesForm) {
    var feesData = window.VK_COURT_FEES || {};
    var feesStages = feesData.stages || {};
    var feesAmount = doc.getElementById("fees-amount");
    var feesNonFinancial = doc.getElementById("fees-nonfinancial");
    var feesAmountError = doc.getElementById("fees-amount-error");
    var feesResult = doc.getElementById("fees-result");
    var feesFeeOut = doc.getElementById("fees-fee");
    var feesStampOut = doc.getElementById("fees-stamp");
    var feesFixedOut = doc.getElementById("fees-fixed");
    var feesTotalOut = doc.getElementById("fees-total");
    var feesNoteOut = doc.getElementById("fees-note");
    var feesYearOut = doc.getElementById("fees-year");
    var feesUpdatedOut = doc.getElementById("fees-updated");

    if (feesYearOut && feesData.year) feesYearOut.textContent = feesData.year;
    if (feesUpdatedOut && feesData.updatedOn) feesUpdatedOut.textContent = feesData.updatedOn;

    function feesStageKey() {
      var checked = feesForm.querySelector("input[name='fees-stage']:checked");
      return checked ? checked.value : "badvi";
    }

    function feesSetError(message) {
      if (feesAmountError) {
        feesAmountError.textContent = message || "";
        feesAmountError.hidden = !message;
      }
      if (feesAmount) feesAmount.setAttribute("aria-invalid", message ? "true" : "false");
    }

    if (feesNonFinancial && feesAmount) {
      feesNonFinancial.addEventListener("change", function () {
        feesAmount.disabled = feesNonFinancial.checked;
        feesSetError("");
        if (feesResult) feesResult.hidden = true;
      });
    }

    feesForm.addEventListener("submit", function (event) {
      event.preventDefault();
      feesSetError("");

      var stage = feesStages[feesStageKey()];
      if (!stage) {
        if (feesResult) feesResult.hidden = true;
        return;
      }

      var nonFinancial = !!(feesNonFinancial && feesNonFinancial.checked);
      var stamp = typeof feesData.stampPerSheet === "number" ? feesData.stampPerSheet : 0;
      var fee = 0;
      var fixed = 0;
      var percent = 0;
      var amount = 0;

      if (!nonFinancial) {
        amount = parseNumber(feesAmount ? feesAmount.value : "");
        if (isNaN(amount) || amount <= 0) {
          feesSetError("بهای خواسته را به ریال و فقط به عدد وارد کنید.");
          if (feesResult) feesResult.hidden = true;
          if (feesAmount) feesAmount.focus();
          return;
        }
        if (typeof stage.threshold === "number") {
          percent = amount <= stage.threshold ? stage.percentLow : stage.percentHigh;
        } else {
          percent = stage.percent;
        }
        if (typeof percent !== "number" || isNaN(percent)) percent = 0;
        fee = Math.round((amount * percent) / 100);
      } else {
        var nonFinancialRange = feesData.nonFinancial || {};
        fixed = typeof nonFinancialRange.max === "number" ? nonFinancialRange.max : 0;
      }

      var total = fee + fixed + stamp;

      if (feesFeeOut) feesFeeOut.textContent = nonFinancial ? "—" : faNumber(fee);
      if (feesStampOut) feesStampOut.textContent = faNumber(stamp);
      if (feesFixedOut) feesFixedOut.textContent = nonFinancial ? faNumber(fixed) : "—";
      if (feesTotalOut) feesTotalOut.textContent = faNumber(total);

      if (feesNoteOut) {
        if (nonFinancial) {
          var range = feesData.nonFinancial || {};
          var rangeText =
            typeof range.min === "number" && typeof range.max === "number"
              ? "دعوای غیرمالی؛ مبلغ ثابت طبق بخشنامه از " + faNumber(range.min) + " تا " + faNumber(range.max) +
                " ریال است و در این جدول سقف آن آمده."
              : "دعوای غیرمالی؛ مبلغ ثابت طبق بخشنامه است.";
          feesNoteOut.textContent = rangeText + " (مبالغ به ریال)";
        } else {
          feesNoteOut.textContent =
            stage.label + " · " + faDecimal(percent) + "٪ بهای خواسته · جمع کل: " + faNumber(total) + " ریال";
        }
      }

      if (feesResult) {
        feesResult.hidden = false;
        feesResult.focus();
      }
    });
  }

  /* ---------- سهم‌الارث (فروض، رد — قانون مدنی) ---------- */

  var ersForm = doc.getElementById("ers-form");

  if (ersForm) {
    var ersAmountField = doc.getElementById("ers-amount");
    var ersResult = doc.getElementById("ers-result");
    var ersRows = doc.getElementById("ers-rows");
    var ersNote = doc.getElementById("ers-note");
    var ersHeirsError = doc.getElementById("ers-heirs-error");
    var ersAmountError = doc.getElementById("ers-amount-error");
    var ersSonsOut = doc.getElementById("ers-sons");
    var ersDaughtersOut = doc.getElementById("ers-daughters");
    var ersSpouse = "";
    var ersFather = false;
    var ersMother = false;
    var ersSons = 0;
    var ersDaughters = 0;
    var ERS_MAX_CHILDREN = 20;

    function ersGcd(a, b) {
      while (b) {
        var temp = a % b;
        a = b;
        b = temp;
      }
      return a || 1;
    }

    function ersFraction(n, d) {
      if (!d) d = 1;
      var sign = d < 0 ? -1 : 1;
      n *= sign;
      d *= sign;
      var g = ersGcd(Math.abs(n), d);
      return { n: n / g, d: d / g };
    }

    function ersAdd(a, b) {
      return ersFraction(a.n * b.d + b.n * a.d, a.d * b.d);
    }

    function ersSub(a, b) {
      return ersFraction(a.n * b.d - b.n * a.d, a.d * b.d);
    }

    function ersMul(a, b) {
      return ersFraction(a.n * b.n, a.d * b.d);
    }

    function ersDiv(a, b) {
      return ersFraction(a.n * b.d, a.d * b.n);
    }

    function ersFaDigits(value) {
      return String(value).replace(/\d/g, function (d) { return FA_DIGITS[Number(d)]; });
    }

    function ersFormatFraction(value) {
      if (value.n === 0) return "۰";
      if (value.d === 1) return ersFaDigits(value.n);
      return ersFaDigits(value.n) + "/" + ersFaDigits(value.d);
    }

    function ersFormatPercent(value) {
      var percent = (value.n / value.d) * 100;
      try {
        return percent.toLocaleString("fa-IR", { maximumFractionDigits: 2 }) + "٪";
      } catch (error) {
        return ersFaDigits(Math.round(percent * 100) / 100) + "٪";
      }
    }

    function ersPaintCounts() {
      if (ersSonsOut) ersSonsOut.textContent = ersFaDigits(ersSons);
      if (ersDaughtersOut) ersDaughtersOut.textContent = ersFaDigits(ersDaughters);
      [].slice.call(ersForm.querySelectorAll("[data-ers-step]")).forEach(function (button) {
        var kind = button.getAttribute("data-ers-step");
        var delta = parseInt(button.getAttribute("data-ers-delta"), 10) || 0;
        var count = kind === "sons" ? ersSons : ersDaughters;
        button.disabled = delta < 0 ? count <= 0 : count >= ERS_MAX_CHILDREN;
      });
    }

    /* تراشه‌های همسر: زوج و زوجه ناهم‌زمان و قابل خاموش‌کردن */
    [].slice.call(ersForm.querySelectorAll("[data-ers-spouse]")).forEach(function (chip) {
      chip.addEventListener("click", function () {
        var value = chip.getAttribute("data-ers-spouse");
        ersSpouse = ersSpouse === value ? "" : value;
        [].slice.call(ersForm.querySelectorAll("[data-ers-spouse]")).forEach(function (other) {
          other.setAttribute(
            "aria-pressed",
            other.getAttribute("data-ers-spouse") === ersSpouse ? "true" : "false"
          );
        });
      });
    });

    [].slice.call(ersForm.querySelectorAll("[data-ers-parent]")).forEach(function (chip) {
      chip.addEventListener("click", function () {
        var value = chip.getAttribute("data-ers-parent");
        var on = chip.getAttribute("aria-pressed") !== "true";
        if (value === "father") ersFather = on;
        else ersMother = on;
        chip.setAttribute("aria-pressed", on ? "true" : "false");
      });
    });

    [].slice.call(ersForm.querySelectorAll("[data-ers-step]")).forEach(function (button) {
      button.addEventListener("click", function () {
        var kind = button.getAttribute("data-ers-step");
        var delta = parseInt(button.getAttribute("data-ers-delta"), 10) || 0;
        if (kind === "sons") {
          ersSons = Math.max(0, Math.min(ERS_MAX_CHILDREN, ersSons + delta));
        } else {
          ersDaughters = Math.max(0, Math.min(ERS_MAX_CHILDREN, ersDaughters + delta));
        }
        ersPaintCounts();
      });
    });

    ersPaintCounts();

    /* مبالغ: بزرگ‌ترین باقی‌مانده‌ها تا جمع مبلغ‌ها با ترکه بخواند */
    function ersAllocate(rows, total) {
      if (typeof total !== "number") return null;
      var sumShares = rows.reduce(function (sum, row) {
        return ersAdd(sum, row.share);
      }, ersFraction(0, 1));
      var assigned = Math.round(total * (sumShares.n / sumShares.d));
      var parts = rows.map(function (row) {
        var raw = total * (row.share.n / row.share.d);
        return { amount: Math.floor(raw), rest: raw - Math.floor(raw) };
      });
      var baseSum = parts.reduce(function (sum, part) { return sum + part.amount; }, 0);
      var diff = assigned - baseSum;
      var order = parts
        .map(function (part, index) { return index; })
        .sort(function (a, b) {
          return diff >= 0 ? parts[b].rest - parts[a].rest : parts[a].rest - parts[b].rest;
        });
      for (var i = 0; i < Math.abs(diff) && order.length; i += 1) {
        parts[order[i % order.length]].amount += diff >= 0 ? 1 : -1;
      }
      return parts.map(function (part) { return part.amount; });
    }

    function ersSetError(element, message, field) {
      if (element) {
        element.textContent = message || "";
        element.hidden = !message;
      }
      if (field) field.setAttribute("aria-invalid", message ? "true" : "false");
    }

    ersForm.addEventListener("submit", function (event) {
      event.preventDefault();
      ersSetError(ersAmountError, "", ersAmountField);
      ersSetError(ersHeirsError, "");

      var children = ersSons + ersDaughters;

      if (!ersSpouse && !ersFather && !ersMother && !children) {
        ersSetError(
          ersHeirsError,
          "دست‌کم یک وارث را انتخاب کنید؛ زوج یا زوجه، پدر، مادر، یا تعداد پسر و دختر."
        );
        if (ersResult) ersResult.hidden = true;
        var firstChip = ersForm.querySelector("[data-ers-spouse]");
        if (firstChip) firstChip.focus();
        return;
      }

      var total = null;
      var rawAmount = ersAmountField ? ersAmountField.value.trim() : "";
      if (rawAmount) {
        var parsed = parseNumber(rawAmount);
        if (isNaN(parsed) || parsed <= 0) {
          ersSetError(
            ersAmountError,
            "مبلغ ترکه را به ریال و فقط به عدد وارد کنید، یا برای محاسبه‌ی فقط درصد، خانه را خالی بگذارید.",
            ersAmountField
          );
          if (ersResult) ersResult.hidden = true;
          if (ersAmountField) ersAmountField.focus();
          return;
        }
        total = Math.round(parsed);
      }

      var one = ersFraction(1, 1);
      var spouseShare = ersFraction(0, 1);
      if (ersSpouse === "husband") spouseShare = children ? ersFraction(1, 4) : ersFraction(1, 2);
      else if (ersSpouse === "wife") spouseShare = children ? ersFraction(1, 8) : ersFraction(1, 4);

      var fatherShare = ersFraction(0, 1);
      var motherShare = ersFraction(0, 1);
      var notes = [];

      if (!children) {
        var remaining = ersSub(one, spouseShare);
        if (ersFather && ersMother) {
          motherShare = ersDiv(remaining, ersFraction(3, 1));
          fatherShare = ersSub(remaining, motherShare);
          notes.push(
            ersSpouse
              ? "مادر ثلث باقی‌مانده پس از سهم همسر را می‌برد و بقیه به پدر می‌رسد."
              : "مادر یک‌ثلث و پدر دو‌ثلث ترکه را می‌برند."
          );
        } else if (ersFather) {
          fatherShare = remaining;
        } else if (ersMother) {
          motherShare = remaining;
          notes.push(
            ersSpouse
              ? "سهم مادر شامل رد مازاد ترکه است؛ چون جز همسر، وارث دیگری وجود ندارد."
              : "مادر تنها وارث موجود است و همه‌ی ترکه را می‌برد."
          );
        } else if (ersSpouse) {
          notes.push(
            "زوج یا زوجه فقط فرض خود را می‌برد و مازاد ترکه به او نمی‌رسد؛ تعیین تکلیف بقیه با سایر ورثه یا مرجع قضایی است."
          );
        }
      }

      var childrenShare = ersFraction(0, 1);
      var weights = ersSons * 2 + ersDaughters;
      var noteSurplusAdded = false;
      if (children) {
        fatherShare = ersFather ? ersFraction(1, 6) : ersFraction(0, 1);
        motherShare = ersMother ? ersFraction(1, 6) : ersFraction(0, 1);

        if (ersSons > 0) {
          /* با وجود پسر، فرزندان عصبه‌اند و باقی ترکه را می‌برند */
          childrenShare = ersSub(ersSub(ersSub(one, spouseShare), fatherShare), motherShare);
        } else {
          /* فقط دختر: فرض، سپس رد مازاد یا نقص بر سهم دختر */
          var daughtersBase = ersDaughters === 1 ? ersFraction(1, 2) : ersFraction(2, 3);
          var parentsBase = ersAdd(fatherShare, motherShare);
          var baseSum = ersAdd(daughtersBase, parentsBase);
          var withSpouse = ersAdd(spouseShare, baseSum);

          if (withSpouse.n > withSpouse.d) {
            childrenShare = ersSub(ersSub(one, spouseShare), parentsBase);
            if (childrenShare.n < 0) childrenShare = ersFraction(0, 1);
            notes.push("مجموع فرض‌ها از ترکه بیشتر می‌شد؛ نقص، طبق ماده ۹۱۴، بر سهم دخترها وارد شد.");
          } else {
            childrenShare = daughtersBase;
            if (withSpouse.n < withSpouse.d) {
              var surplus = ersSub(one, withSpouse);
              childrenShare = ersAdd(childrenShare, ersMul(surplus, ersDiv(daughtersBase, baseSum)));
              fatherShare = ersAdd(fatherShare, ersMul(surplus, ersDiv(fatherShare, baseSum)));
              motherShare = ersAdd(motherShare, ersMul(surplus, ersDiv(motherShare, baseSum)));
              if (parentsBase.n > 0) noteSurplusAdded = true;
            }
          }
        }
      }
      if (noteSurplusAdded) {
        notes.push("مازاد ترکه پس از فرض‌ها به نسبت فرض میان ورثه (به‌جز همسر) تقسیم شد.");
      }

      var shareRows = [];
      if (ersSpouse && spouseShare.n > 0) {
        shareRows.push({ name: ersSpouse === "husband" ? "زوج" : "زوجه", share: spouseShare });
      }
      if (ersFather && fatherShare.n > 0) shareRows.push({ name: "پدر", share: fatherShare });
      if (ersMother && motherShare.n > 0) shareRows.push({ name: "مادر", share: motherShare });
      if (children && weights > 0 && childrenShare.n > 0) {
        var sonUnit = ersMul(childrenShare, ersFraction(2, weights));
        var daughterUnit = ersMul(childrenShare, ersFraction(1, weights));
        var sonIndex;
        var daughterIndex;
        for (sonIndex = 1; sonIndex <= ersSons; sonIndex += 1) {
          shareRows.push({
            name: ersSons === 1 ? "پسر" : "پسر " + ersFaDigits(sonIndex),
            share: sonUnit
          });
        }
        for (daughterIndex = 1; daughterIndex <= ersDaughters; daughterIndex += 1) {
          shareRows.push({
            name: ersDaughters === 1 ? "دختر" : "دختر " + ersFaDigits(daughterIndex),
            share: daughterUnit
          });
        }
      }

      var amounts = ersAllocate(shareRows, total);

      if (ersRows) {
        while (ersRows.firstChild) ersRows.removeChild(ersRows.firstChild);
        shareRows.forEach(function (row, index) {
          var tr = doc.createElement("tr");
          var values = [
            row.name,
            ersFormatFraction(row.share),
            ersFormatPercent(row.share),
            amounts ? faNumber(amounts[index]) : "—"
          ];
          values.forEach(function (text, cellIndex) {
            var cell = doc.createElement(cellIndex === 0 ? "th" : "td");
            if (cellIndex === 0) cell.setAttribute("scope", "row");
            cell.textContent = text;
            tr.appendChild(cell);
          });
          ersRows.appendChild(tr);
        });
      }

      if (ersNote) {
        var parts = notes.slice();
        if (typeof total === "number") {
          parts.push("مبلغ‌ها به ریال و بر پایه‌ی ترکه‌ی " + faNumber(total) + " ریال است.");
        } else {
          parts.push("برای دیدن مبلغ سهم‌ها، مبلغ ترکه را هم وارد کنید.");
        }
        ersNote.textContent = parts.join(" ");
      }

      if (ersResult) {
        ersResult.hidden = false;
        ersResult.focus();
      }
    });
  }

  /* ---------- مهلت‌های قانونی ---------- */

  var mohlatForm = doc.getElementById("mohlat-form");

  if (mohlatForm) {
    var mohlatData = window.VK_LEGAL_DEADLINES || {};
    var mohlatTypes = mohlatData.types || [];
    var mohlatYear = doc.getElementById("mohlat-year");
    var mohlatMonth = doc.getElementById("mohlat-month");
    var mohlatDay = doc.getElementById("mohlat-day");
    var mohlatAbroad = doc.getElementById("mohlat-abroad");
    var mohlatError = doc.getElementById("mohlat-date-error");
    var mohlatResult = doc.getElementById("mohlat-result");
    var mohlatDateOut = doc.getElementById("mohlat-date");
    var mohlatRemainOut = doc.getElementById("mohlat-remain");
    var mohlatBasisOut = doc.getElementById("mohlat-basis");
    var mohlatHolidayOut = doc.getElementById("mohlat-holiday");
    var mohlatGuideOut = doc.getElementById("mohlat-guide");

    /* تبدیل تاریخ جلالی به میلادی (الگوریتم jalaali-js) */
    function mlDiv(a, b) { return ~~(a / b); }
    function mlMod(a, b) { return a - ~~(a / b) * b; }
    var ML_BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

    function mlJalCal(jy) {
      var bl = ML_BREAKS.length;
      var gy = jy + 621;
      var leapJ = -14;
      var jp = ML_BREAKS[0];
      var jump = 0;
      if (jy < jp || jy >= ML_BREAKS[bl - 1]) return null;
      for (var i = 1; i < bl; i += 1) {
        var jm = ML_BREAKS[i];
        jump = jm - jp;
        if (jy < jm) break;
        leapJ = leapJ + mlDiv(jump, 33) * 8 + mlDiv(mlMod(jump, 33), 4);
        jp = jm;
      }
      var n = jy - jp;
      leapJ = leapJ + mlDiv(n, 33) * 8 + mlDiv(mlMod(n, 33) + 3, 4);
      if (mlMod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
      var leapG = mlDiv(gy, 4) - mlDiv((mlDiv(gy, 100) + 1) * 3, 4) - 150;
      var march = 20 + leapJ - leapG;
      if (jump - n < 6) n = n - jump + mlDiv(jump + 4, 33) * 33;
      var leap = mlMod(mlMod(n + 1, 33) - 1, 4);
      if (leap === -1) leap = 4;
      return { leap: leap, gy: gy, march: march };
    }

    function mlG2d(gy, gm, gd) {
      var d = mlDiv((gy + mlDiv(gm - 8, 6) + 100100) * 1461, 4) + mlDiv(153 * mlMod(gm + 9, 12) + 2, 5) + gd - 34840408;
      return d - mlDiv(mlDiv(gy + 100100 + mlDiv(gm - 8, 6), 100) * 3, 4) + 752;
    }

    function mlJ2d(jy, jm, jd) {
      var cal = mlJalCal(jy);
      if (!cal) return NaN;
      return mlG2d(cal.gy, 3, cal.march) + (jm - 1) * 31 - mlDiv(jm, 7) * (jm - 7) + jd - 1;
    }

    function mlD2g(jdn) {
      var j = 4 * jdn + 139361631;
      j = j + mlDiv(mlDiv(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
      var i = mlDiv(mlMod(j, 1461), 4) * 5 + 308;
      var gd = mlDiv(mlMod(i, 153), 5) + 1;
      var gm = mlMod(mlDiv(i, 153), 12) + 1;
      var gy = mlDiv(j, 1461) - 100100 + mlDiv(8 - gm, 6);
      return { gy: gy, gm: gm, gd: gd };
    }

    function mlMonthDays(jy, jm) {
      if (jm <= 6) return 31;
      if (jm <= 11) return 30;
      var cal = mlJalCal(jy);
      return cal && cal.leap === 0 ? 30 : 29;
    }

    function mlTodayJdn() {
      try {
        var parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
          year: "numeric",
          month: "numeric",
          day: "numeric",
          timeZone: "Asia/Tehran"
        }).formatToParts(new Date());
        var y = NaN;
        var m = NaN;
        var d = NaN;
        parts.forEach(function (part) {
          if (part.type === "year") y = parseInt(toEnDigits(part.value), 10);
          if (part.type === "month") m = parseInt(toEnDigits(part.value), 10);
          if (part.type === "day") d = parseInt(toEnDigits(part.value), 10);
        });
        if (isNaN(y) || isNaN(m) || isNaN(d)) return NaN;
        return mlJ2d(y, m, d);
      } catch (error) {
        return NaN;
      }
    }

    function mohlatSetError(message) {
      if (mohlatError) {
        mohlatError.textContent = message || "";
        mohlatError.hidden = !message;
      }
      [mohlatYear, mohlatMonth, mohlatDay].forEach(function (field) {
        if (field) field.setAttribute("aria-invalid", message ? "true" : "false");
      });
    }

    /* ---------- تعطیلات رسمی از فایل داده‌ی محلی (legal-holidays.js) ---------- */

    var mohlatHolidays = window.VK_LEGAL_HOLIDAYS || {};
    var mohlatHolidayYears = mohlatHolidays.years || {};
    var mohlatHolidayMap = {};
    var mohlatHolidayRanges = [];

    Object.keys(mohlatHolidayYears).forEach(function (yearKey) {
      var jy = parseInt(yearKey, 10);
      if (isNaN(jy)) return;
      var firstJdn = mlJ2d(jy, 1, 1);
      var afterJdn = mlJ2d(jy + 1, 1, 1);
      if (!isNaN(firstJdn) && !isNaN(afterJdn)) {
        mohlatHolidayRanges.push({ from: firstJdn, to: afterJdn - 1 });
      }
      var items = mohlatHolidayYears[yearKey] || [];
      items.forEach(function (item) {
        if (!item || typeof item.month !== "number" || typeof item.day !== "number") return;
        var jdn = mlJ2d(jy, item.month, item.day);
        if (isNaN(jdn)) return;
        mohlatHolidayMap[jdn] = item.title || "تعطیل رسمی";
      });
    });

    /* سال شمسی یک روز؛ برای پیام «سال در داده نیست» */
    function mohlatHolidayYearOf(jdn) {
      var greg = mlD2g(jdn);
      if (!greg || isNaN(greg.gy)) return NaN;
      var jy = greg.gy - 621;
      var guard = 0;
      while (guard < 8 && mlJ2d(jy, 1, 1) > jdn) { jy -= 1; guard += 1; }
      guard = 0;
      while (guard < 8 && mlJ2d(jy + 1, 1, 1) <= jdn) { jy += 1; guard += 1; }
      return jy;
    }

    /* آیا تعطیلات رسمی این روز در داده هست؟ */
    function mohlatHolidayCovered(jdn) {
      for (var i = 0; i < mohlatHolidayRanges.length; i += 1) {
        if (jdn >= mohlatHolidayRanges[i].from && jdn <= mohlatHolidayRanges[i].to) return true;
      }
      return false;
    }

    /* جمعه تعطیل رسمی هفتگی است (JDN % 7 === 4) */
    function mohlatIsFriday(jdn) {
      return ((jdn % 7) + 7) % 7 === 4;
    }

    mohlatForm.addEventListener("submit", function (event) {
      event.preventDefault();
      mohlatSetError("");

      var year = mohlatYear ? readYear(mohlatYear) : NaN;
      var month = mohlatMonth ? parseInt(mohlatMonth.value, 10) : NaN;
      var dayRaw = toEnDigits(mohlatDay ? mohlatDay.value : "").trim();
      var day = /^\d{1,2}$/.test(dayRaw) ? parseInt(dayRaw, 10) : NaN;
      var cal = !isNaN(year) ? mlJalCal(year) : null;
      var message = "";
      var focusField = mohlatYear;

      if (!mohlatYear || !mohlatMonth || !mohlatDay) {
        message = "خانه‌های تاریخ ابلاغ بارگذاری نشد؛ صفحه را دوباره باز کنید.";
      } else if (!cal) {
        message = "سال ابلاغ را به عدد چهاررقمی شمسی و در بازه‌ی جدول وارد کنید؛ مثلاً ۱۴۰۵.";
      } else if (isNaN(month) || month < 1 || month > 12) {
        message = "ماه ابلاغ را از فهرست انتخاب کنید.";
        focusField = mohlatMonth;
      } else if (isNaN(day) || day < 1 || day > mlMonthDays(year, month)) {
        message = "روز ابلاغ معتبر نیست؛ در این ماه بین ۱ تا " + faNumber(mlMonthDays(year, month)) + " باشد.";
        focusField = mohlatDay;
      }

      if (message) {
        mohlatSetError(message);
        if (mohlatResult) mohlatResult.hidden = true;
        if (focusField) focusField.focus();
        return;
      }

      var typeKey = "tajdid";
      var checked = mohlatForm.querySelector("input[name='mohlat-type']:checked");
      if (checked) typeKey = checked.value;
      var type = null;
      for (var t = 0; t < mohlatTypes.length; t += 1) {
        if (mohlatTypes[t].key === typeKey) type = mohlatTypes[t];
      }
      if (!type) {
        if (mohlatResult) mohlatResult.hidden = true;
        return;
      }

      var abroad = !!(mohlatAbroad && mohlatAbroad.checked);
      var days = abroad ? type.daysAbroad : type.daysDomestic;
      if (typeof days !== "number") days = type.days;
      if (typeof days !== "number" || isNaN(days) || days <= 0) {
        if (mohlatResult) mohlatResult.hidden = true;
        return;
      }

      var reportJdn = mlJ2d(year, month, day);
      var lastJdn = reportJdn + days;

      /* اگر آخرین روز مهلت تعطیل رسمی یا جمعه باشد، اولین روز کاری بعد از تعطیلات ملاک است */
      var holidaysCovered = mohlatHolidayCovered(lastJdn);
      var shifted = 0;
      if (holidaysCovered) {
        while (shifted < 30) {
          var isHoliday = mohlatIsFriday(lastJdn) || !!mohlatHolidayMap[lastJdn];
          if (!isHoliday) break;
          lastJdn += 1;
          shifted += 1;
          if (!mohlatHolidayCovered(lastJdn)) break;
        }
      }
      var missingYear = holidaysCovered ? NaN : mohlatHolidayYearOf(lastJdn);

      var lastGreg = mlD2g(lastJdn);
      var lastDate = new Date(Date.UTC(lastGreg.gy, lastGreg.gm - 1, lastGreg.gd, 12));
      var fullDate;
      try {
        fullDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
          dateStyle: "full",
          timeZone: "Asia/Tehran"
        }).format(lastDate);
      } catch (error) {
        try {
          var weekday = new Intl.DateTimeFormat("fa-IR", {
            weekday: "long",
            timeZone: "Asia/Tehran"
          }).format(lastDate);
          var jalaliDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
            year: "numeric",
            month: "long",
            day: "numeric",
            timeZone: "Asia/Tehran"
          }).format(lastDate);
          fullDate = weekday + " " + jalaliDate;
        } catch (error2) {
          var monthLabel = mohlatMonth.options[mohlatMonth.selectedIndex]
            ? mohlatMonth.options[mohlatMonth.selectedIndex].text
            : faNumber(month);
          fullDate =
            faNumber(day) + " " + monthLabel + " " + faYear(year) + " به‌اضافه‌ی " + faNumber(days) +
            " روز" + (abroad ? " (مقیم خارج از کشور)" : " (مقیم ایران)");
          if (holidaysCovered) {
            fullDate +=
              shifted > 0
                ? "؛ با احتساب تعطیلات رسمی، آخرین روز مهلت به " + faNumber(shifted) + " روز بعد منتقل شد."
                : "؛ با احتساب تعطیلات رسمی.";
          }
        }
      }
      if (mohlatDateOut) mohlatDateOut.textContent = fullDate;

      var todayJdn = mlTodayJdn();
      if (mohlatRemainOut) {
        if (isNaN(todayJdn)) {
          mohlatRemainOut.textContent = "تعداد روزهای باقی‌مانده تا امروز محاسبه نشد.";
        } else {
          var remain = lastJdn - todayJdn;
          if (remain > 0) {
            mohlatRemainOut.textContent = faNumber(remain) + " روز تا آخرین روز مهلت باقی است.";
          } else if (remain === 0) {
            mohlatRemainOut.textContent = "امروز آخرین روز مهلت است.";
          } else {
            mohlatRemainOut.textContent = "مهلت گذشته است؛ " + faNumber(-remain) + " روز از آخرین روز مهلت.";
          }
        }
      }
      if (mohlatBasisOut) {
        var modeText = abroad
          ? "حالت انتخابی: مقیم خارج از کشور؛ مدت مهلت دو ماه (" + faNumber(days) + " روز)."
          : "حالت انتخابی: مقیم ایران؛ مدت مهلت " + faNumber(days) + " روز.";
        mohlatBasisOut.textContent =
          (type.basis ? type.basis + " " : "") + modeText +
          (holidaysCovered ? " با احتساب تعطیلات رسمی." : "");
      }
      if (mohlatHolidayOut) {
        var holidayNote = "";
        if (!holidaysCovered) {
          var missingYearText = isNaN(missingYear) ? "" : " سال " + faYear(missingYear);
          holidayNote =
            "تعطیلات رسمی" + missingYearText +
            " در داده‌ی محلی نیست؛ این مهلت بدون احتساب تعطیلات رسمی محاسبه شد.";
        } else if (shifted > 0) {
          holidayNote =
            "با احتساب تعطیلات رسمی؛ چون آخرین روز مهلت تعطیل رسمی یا جمعه بود، " +
            faNumber(shifted) + " روز به اولین روز کاری بعد منتقل شد.";
        } else {
          holidayNote = "با احتساب تعطیلات رسمی؛ آخرین روز مهلت تعطیل رسمی نبود.";
        }
        mohlatHolidayOut.textContent = holidayNote;
        mohlatHolidayOut.hidden = false;
      }
      if (mohlatGuideOut) {
        mohlatGuideOut.setAttribute("href", type.guide || "articles.html");
        mohlatGuideOut.textContent = type.guideTitle || "راهنماها و مقالات حقوقی";
      }

      if (mohlatResult) {
        mohlatResult.setAttribute("data-cal-greg", lastGreg.gy + "-" + lastGreg.gm + "-" + lastGreg.gd);
        mohlatResult.setAttribute("data-cal-type", type.label || typeKey);
        mohlatResult.setAttribute("data-cal-key", typeKey);
        mohlatResult.hidden = false;
        mohlatResult.focus();
      }
    });
  }

  /* ---------- اقساط محکوم‌به ---------- */

  var aqsatForm = doc.getElementById("aqsat-form");

  if (aqsatForm) {
    var aqsatRules = window.VK_INSTALLMENT_RULES || {};
    var aqsatMax = typeof aqsatRules.maxInstallments === "number" ? aqsatRules.maxInstallments : 120;
    var aqsatFirstOffset =
      typeof aqsatRules.firstOffsetMonths === "number" ? aqsatRules.firstOffsetMonths : 0;
    var aqsatSteps = aqsatRules.steps || {};
    var aqsatAmount = doc.getElementById("aqsat-amount");
    var aqsatYear = doc.getElementById("aqsat-year");
    var aqsatMonth = doc.getElementById("aqsat-month");
    var aqsatDay = doc.getElementById("aqsat-day");
    var aqsatCount = doc.getElementById("aqsat-count");
    var aqsatStep = doc.getElementById("aqsat-step");
    var aqsatAmountError = doc.getElementById("aqsat-amount-error");
    var aqsatDateError = doc.getElementById("aqsat-date-error");
    var aqsatCountError = doc.getElementById("aqsat-count-error");
    var aqsatResult = doc.getElementById("aqsat-result");
    var aqsatRows = doc.getElementById("aqsat-rows");
    var aqsatTotalOut = doc.getElementById("aqsat-total");
    var aqsatNote = doc.getElementById("aqsat-note");

    function aqDiv(a, b) { return ~~(a / b); }
    function aqMod(a, b) { return a - ~~(a / b) * b; }
    var AQ_BREAKS = [
      -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262,
      2324, 2394, 2456, 3178
    ];

    /* بررسی سال جلالی و کبیسه بودن آن (الگوریتم jalaali-js) */
    function aqJalCal(jy) {
      var bl = AQ_BREAKS.length;
      var gy = jy + 621;
      var leapJ = -14;
      var jp = AQ_BREAKS[0];
      var jump = 0;
      if (jy < jp || jy >= AQ_BREAKS[bl - 1]) return null;
      for (var i = 1; i < bl; i += 1) {
        var jm = AQ_BREAKS[i];
        jump = jm - jp;
        if (jy < jm) break;
        leapJ = leapJ + aqDiv(jump, 33) * 8 + aqDiv(aqMod(jump, 33), 4);
        jp = jm;
      }
      var n = jy - jp;
      leapJ = leapJ + aqDiv(n, 33) * 8 + aqDiv(aqMod(n, 33) + 3, 4);
      if (aqMod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
      var leapG = aqDiv(gy, 4) - aqDiv((aqDiv(gy, 100) + 1) * 3, 4) - 150;
      var march = 20 + leapJ - leapG;
      if (jump - n < 6) n = n - jump + aqDiv(jump + 4, 33) * 33;
      var leap = aqMod(aqMod(n + 1, 33) - 1, 4);
      if (leap === -1) leap = 4;
      return { leap: leap, gy: gy, march: march };
    }

    function aqMonthDays(jy, jm) {
      if (jm <= 6) return 31;
      if (jm <= 11) return 30;
      var cal = aqJalCal(jy);
      return cal && cal.leap === 0 ? 30 : 29;
    }

    /* افزودن ماه به تاریخ؛ اگر روز در ماه مقصد نباشد، آخرین روز همان ماه می‌شود */
    function aqAddMonths(date, months) {
      var total = date.y * 12 + (date.m - 1) + months;
      var ny = Math.floor(total / 12);
      var nm = total - ny * 12 + 1;
      var nd = Math.min(date.d, aqMonthDays(ny, nm));
      return { y: ny, m: nm, d: nd };
    }

    function aqFa2(value) {
      var str = String(value);
      if (str.length < 2) str = "0" + str;
      return str.replace(/\d/g, function (d) { return FA_DIGITS[Number(d)]; });
    }

    function aqDateText(date) {
      return faYear(date.y) + "/" + aqFa2(date.m) + "/" + aqFa2(date.d);
    }

    function aqsatSetError(errorEl, fields, message) {
      if (errorEl) {
        errorEl.textContent = message || "";
        errorEl.hidden = !message;
      }
      fields.forEach(function (field) {
        if (field) field.setAttribute("aria-invalid", message ? "true" : "false");
      });
    }

    aqsatForm.addEventListener("submit", function (event) {
      event.preventDefault();
      aqsatSetError(aqsatAmountError, [aqsatAmount], "");
      aqsatSetError(aqsatDateError, [aqsatYear, aqsatMonth, aqsatDay], "");
      aqsatSetError(aqsatCountError, [aqsatCount], "");

      var firstInvalid = null;
      var amount = parseNumber(aqsatAmount ? aqsatAmount.value : "");
      var total = Math.round(amount);
      if (isNaN(amount) || amount <= 0 || total <= 0) {
        aqsatSetError(
          aqsatAmountError,
          [aqsatAmount],
          "مبلغ محکوم‌به را به ریال و فقط به عدد وارد کنید؛ مبلغ باید دست‌کم ۱ ریال باشد."
        );
        firstInvalid = aqsatAmount;
      }

      var year = aqsatYear ? readYear(aqsatYear) : NaN;
      var month = aqsatMonth ? parseInt(aqsatMonth.value, 10) : NaN;
      var dayRaw = toEnDigits(aqsatDay ? aqsatDay.value : "").trim();
      var day = /^\d{1,2}$/.test(dayRaw) ? parseInt(dayRaw, 10) : NaN;
      var cal = !isNaN(year) ? aqJalCal(year) : null;
      var dateMessage = "";
      var dateFocus = aqsatYear;

      if (!aqsatYear || !aqsatMonth || !aqsatDay) {
        dateMessage = "خانه‌های تاریخ قطعی‌شدن حکم بارگذاری نشد؛ صفحه را دوباره باز کنید.";
      } else if (!cal) {
        dateMessage =
          "سال قطعی‌شدن حکم را به عدد چهاررقمی شمسی و در بازه‌ی جدول وارد کنید؛ مثلاً ۱۴۰۵.";
      } else if (isNaN(month) || month < 1 || month > 12) {
        dateMessage = "ماه قطعی‌شدن حکم را از فهرست انتخاب کنید.";
        dateFocus = aqsatMonth;
      } else if (isNaN(day) || day < 1 || day > aqMonthDays(year, month)) {
        dateMessage =
          "روز قطعی‌شدن حکم معتبر نیست؛ در این ماه بین ۱ تا " +
          faNumber(aqMonthDays(year, month)) + " باشد.";
        dateFocus = aqsatDay;
      }
      if (dateMessage) {
        aqsatSetError(aqsatDateError, [aqsatYear, aqsatMonth, aqsatDay], dateMessage);
        if (!firstInvalid) firstInvalid = dateFocus;
      }

      var countRaw = toEnDigits(aqsatCount ? aqsatCount.value : "").trim();
      var count = /^\d+$/.test(countRaw) ? parseInt(countRaw, 10) : NaN;
      var countMessage = "";
      if (isNaN(count)) {
        countMessage = "تعداد اقساط را به عدد وارد کنید؛ مثلاً ۱۲.";
      } else if (count < 1) {
        countMessage = "تعداد اقساط باید دست‌کم ۱ باشد؛ صفر مجاز نیست.";
      } else if (count > aqsatMax) {
        countMessage =
          "تعداد اقساط بیشتر از سقف این ابزار است؛ حداکثر " + faNumber(aqsatMax) + " قسط.";
      }
      if (countMessage) {
        aqsatSetError(aqsatCountError, [aqsatCount], countMessage);
        if (!firstInvalid) firstInvalid = aqsatCount;
      }

      if (firstInvalid) {
        if (aqsatResult) aqsatResult.hidden = true;
        firstInvalid.focus();
        return;
      }

      var stepKey = aqsatStep ? aqsatStep.value : "monthly";
      var step = aqsatSteps[stepKey];
      var stepMonths =
        step && typeof step.months === "number"
          ? step.months
          : (stepKey === "bimonthly" ? 2 : 1);

      var base = Math.floor(total / count);
      var remainder = total - base * count;
      var start = { y: year, m: month, d: day };

      if (aqsatRows) {
        while (aqsatRows.firstChild) aqsatRows.removeChild(aqsatRows.firstChild);
        for (var i = 1; i <= count; i += 1) {
          var instAmount = i === count ? base + remainder : base;
          var instDate = aqAddMonths(start, aqsatFirstOffset + (i - 1) * stepMonths);
          var tr = doc.createElement("tr");
          var values = [faNumber(i), aqDateText(instDate), faNumber(instAmount)];
          values.forEach(function (text, cellIndex) {
            var cell = doc.createElement(cellIndex === 0 ? "th" : "td");
            if (cellIndex === 0) cell.setAttribute("scope", "row");
            cell.textContent = text;
            tr.appendChild(cell);
          });
          aqsatRows.appendChild(tr);
        }
      }

      if (aqsatTotalOut) aqsatTotalOut.textContent = faNumber(total);

      if (aqsatNote) {
        if (remainder > 0) {
          aqsatNote.textContent =
            "مبلغ بر تعداد اقساط بخش‌پذیر نیست؛ اختلاف " + faNumber(remainder) +
            " ریالی به قسط آخر اضافه شد.";
          aqsatNote.hidden = false;
        } else {
          aqsatNote.textContent = "";
          aqsatNote.hidden = true;
        }
      }

      if (aqsatResult) {
        aqsatResult.hidden = false;
        aqsatResult.focus();
      }
    });
  }
})();
