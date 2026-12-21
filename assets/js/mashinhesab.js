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

    function yearValue(field, errorId, fields, label) {
      if (!years.length) {
        setError(errorId, fields, "جدول شاخص سالانه بارگذاری نشد؛ صفحه را دوباره باز کنید.");
        return NaN;
      }
      var year = readYear(field);
      if (isNaN(year)) {
        setError(errorId, fields, "سال " + label + " را به عدد چهاررقمی وارد کنید؛ مثلاً ۱۴۰۲.");
        return NaN;
      }
      if (typeof annual[year] !== "number") {
        setError(
          errorId,
          fields,
          "شاخص سالانه‌ی سال " + faYear(year) + " در جدول بانک مرکزی نیست؛ سالی بین " +
            faYear(minYear) + " تا " + faYear(maxYear) + " وارد کنید."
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
      if (isNaN(dy)) {
        if (!firstInvalid) firstInvalid = dueYear;
      } else if (!dueMonth.value) {
        setError("dalat-due-error", [dueYear, dueMonth], "ماه سررسید را انتخاب کنید.");
        if (!firstInvalid) firstInvalid = dueMonth;
        dy = NaN;
      }

      var py = yearValue(payYear, "dalat-pay-error", [payYear, payMonth], "پرداخت");
      if (isNaN(py)) {
        if (!firstInvalid) firstInvalid = payYear;
      } else if (!payMonth.value) {
        setError("dalat-pay-error", [payYear, payMonth], "ماه پرداخت را انتخاب کنید.");
        if (!firstInvalid) firstInvalid = payMonth;
        py = NaN;
      }

      if (!isNaN(dy) && !isNaN(py) && dueMonth.value && payMonth.value) {
        var dueOrder = dy * 12 + (parseInt(dueMonth.value, 10) - 1);
        var payOrder = py * 12 + (parseInt(payMonth.value, 10) - 1);
        if (payOrder < dueOrder) {
          setError(
            "dalat-pay-error",
            [payYear, payMonth],
            "تاریخ پرداخت پیش از سررسید است؛ تاریخ پرداخت باید بعد از سررسید باشد."
          );
          if (!firstInvalid) firstInvalid = payYear;
        }
      }

      if (firstInvalid || doc.querySelector("#dalat-form [aria-invalid='true']")) {
        if (result) result.hidden = true;
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      var dueIndex = annual[dy];
      var payIndex = annual[py];
      var ratio = payIndex / dueIndex;
      var principal = Math.round(amount);
      var totalRounded = Math.round(amount * ratio);
      var damage = totalRounded - principal;

      principalOut.textContent = faNumber(principal);
      damageOut.textContent = faNumber(damage);
      totalOut.textContent = faNumber(totalRounded);

      if (dy === py) {
        noteOut.textContent =
          "سال سررسید و سال پرداخت یکی است؛ بر پایه‌ی شاخص سالانه، خسارتی تعلق نمی‌گیرد.";
      } else {
        noteOut.textContent =
          "نسبت شاخص سال " + faYear(py) + " به سال " + faYear(dy) + ": " + faDecimal(ratio) + " (مبالغ به ریال)";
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
})();
