/* نمودار شاخص سالانه‌ی بانک مرکزی — از داده‌ی محلی cb-index.js
   بدون کتابخانه و بدون ارسال داده؛ همه‌ی محاسبه‌ها و ساخت نمودار در مرورگر است. */
(function () {
  "use strict";

  var doc = document;
  var listEl = doc.getElementById("cbchart-bars");
  if (!listEl) return;

  var data = window.VK_CB_INDEX || {};
  var annual = data.annual || {};
  var scrollEl = doc.getElementById("cbchart-scroll");
  var readoutEl = doc.getElementById("cbchart-readout");
  var noteEl = doc.getElementById("cbchart-note");
  var hintEl = doc.getElementById("cbchart-hint");
  var legendEl = doc.getElementById("cbchart-legend");
  var legendCurrent = doc.getElementById("cbchart-legend-current");
  var legendBase = doc.getElementById("cbchart-legend-base");
  var baseOut = doc.getElementById("cbchart-base");
  var updatedOut = doc.getElementById("cbchart-updated");

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  var MIN_PERCENT = 4;

  function toEnDigits(text) {
    return String(text || "")
      .replace(/[۰-۹]/g, function (digit) { return String(FA_DIGITS.indexOf(digit)); })
      .replace(/[٠-٩]/g, function (digit) { return String(AR_DIGITS.indexOf(digit)); });
  }

  function faDigits(value) {
    return String(value).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function faValue(value) {
    if (typeof value !== "number" || !isFinite(value)) return "—";
    try {
      var out = value.toLocaleString("fa-IR", { maximumFractionDigits: 3 });
      return faDigits(toEnDigits(out)).replace(/,/g, "٬").replace(/\./g, "٫");
    } catch (error) {
      var rounded = Math.round(value * 1000) / 1000;
      return faDigits(String(rounded)).replace(".", "٫");
    }
  }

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
      /* اگر تقویم جلالی در مرورگر نبود، سال جاری تشخیص داده نمی‌شود. */
    }
    return 0;
  }

  var years = Object.keys(annual)
    .map(function (key) { return parseInt(toEnDigits(key), 10); })
    .filter(function (year) {
      return !isNaN(year) &&
        typeof annual[year] === "number" &&
        isFinite(annual[year]) &&
        annual[year] > 0;
    })
    .sort(function (a, b) { return a - b; });

  if (!years.length) {
    if (noteEl) {
      noteEl.textContent =
        "داده‌ی شاخص سالانه در دسترس نیست؛ نمودار رسم نشد. صفحه را دوباره باز کنید یا با دفتر تماس بگیرید.";
      noteEl.hidden = false;
    }
    if (scrollEl) scrollEl.hidden = true;
    if (hintEl) hintEl.hidden = true;
    if (legendEl) legendEl.hidden = true;
    if (readoutEl) readoutEl.textContent = "داده‌ای برای نمایش نیست.";
    return;
  }

  var minYear = years[0];
  var maxYear = years[years.length - 1];
  var maxValue = 0;
  years.forEach(function (year) {
    if (annual[year] > maxValue) maxValue = annual[year];
  });

  var nowYear = jalaliYearNow();
  var hasNow = nowYear > 0 && years.indexOf(nowYear) !== -1;
  var currentYear = hasNow ? nowYear : maxYear;

  var baseYear = parseInt(toEnDigits(data.baseYear), 10);
  var hasBase = !isNaN(baseYear) && years.indexOf(baseYear) !== -1;

  if (baseOut) {
    baseOut.textContent = hasBase
      ? faDigits(baseYear) + " = " + faValue(annual[baseYear])
      : (isNaN(baseYear) ? "—" : faDigits(baseYear) + " (در داده نیست)");
  }
  if (updatedOut) {
    var updatedRaw = data.updatedOn || data.updated || faDigits(maxYear);
    updatedOut.textContent = faDigits(toEnDigits(updatedRaw));
  }

  if (legendCurrent) {
    legendCurrent.textContent = hasNow
      ? "سال جاری (" + faDigits(nowYear) + ")"
      : "آخرین سال اعلامی (" + faDigits(maxYear) + ")";
  }
  if (legendBase) {
    if (hasBase) {
      legendBase.textContent =
        "سال مبنای محاسبه‌ها (" + faDigits(baseYear) + " = " + faValue(annual[baseYear]) + ")";
    } else if (legendBase.parentNode) {
      legendBase.parentNode.hidden = true;
    }
  }

  /* سال‌های جاافتاده در داده؛ برای آن‌ها ستون خالی ساخته نمی‌شود. */
  var gaps = [];
  var gapStart = null;
  for (var gy = minYear + 1; gy < maxYear; gy += 1) {
    var isMissing = !(typeof annual[gy] === "number" && isFinite(annual[gy]) && annual[gy] > 0);
    if (isMissing) {
      if (gapStart === null) gapStart = gy;
    } else if (gapStart !== null) {
      gaps.push([gapStart, gy - 1]);
      gapStart = null;
    }
  }
  if (gapStart !== null) gaps.push([gapStart, maxYear - 1]);

  var notes = [];
  if (gaps.length) {
    var gapText = gaps.map(function (range) {
      return range[0] === range[1]
        ? faDigits(range[0])
        : faDigits(range[0]) + " تا " + faDigits(range[1]);
    }).join("، ");
    notes.push(
      "سال‌های " + gapText + " در داده نیستند؛ برای آن‌ها ستون خالی نمایش داده نشده است."
    );
  }
  if (nowYear > 0 && !hasNow) {
    if (nowYear > maxYear) {
      notes.push(
        "شاخص سال " + faDigits(nowYear) + " (سال جاری) هنوز در داده‌ی بانک مرکزی نیست؛ نمودار تا سال " +
          faDigits(maxYear) + " است."
      );
    } else if (nowYear < minYear) {
      notes.push(
        "شاخص سال " + faDigits(nowYear) + " (سال جاری) در داده نیست؛ نمودار از سال " +
          faDigits(minYear) + " شروع می‌شود."
      );
    }
  }
  if (!isNaN(baseYear) && !hasBase) {
    notes.push("سال مبنای محاسبه‌ها (" + faDigits(baseYear) + ") در داده نیست.");
  }

  if (noteEl) {
    if (notes.length) {
      noteEl.textContent = notes.join(" ");
      noteEl.hidden = false;
    } else {
      noteEl.textContent = "";
      noteEl.hidden = true;
    }
  }

  function roleText(year) {
    var role = "";
    if (year === currentYear) role = hasNow ? "سال جاری" : "آخرین سال اعلامی";
    if (hasBase && year === baseYear) {
      role = role ? role + " و سال مبنای محاسبه‌ها" : "سال مبنای محاسبه‌ها";
    }
    return role;
  }

  function ariaLabelFor(year, value) {
    var role = roleText(year);
    return "سال " + faDigits(year) + (role ? " (" + role + ")" : "") +
      ": شاخص " + faValue(value);
  }

  function describe(year, value) {
    var role = roleText(year);
    return "سال " + faDigits(year) + " — شاخص " + faValue(value) +
      (role ? " (" + role + ")" : "");
  }

  /* ---------- ساخت ستون‌ها ---------- */

  var buttons = [];

  years.forEach(function (year) {
    var value = annual[year];
    var percent = (value / maxValue) * 100;
    if (percent < MIN_PERCENT) percent = MIN_PERCENT;
    percent = Math.round(percent * 100) / 100;
    var percentCss = String(percent) + "%";

    var item = doc.createElement("li");
    item.className = "vk-cbchart__item";

    var button = doc.createElement("button");
    button.type = "button";
    button.className = "vk-cbchart__bar";
    button.setAttribute("data-year", String(year));
    button.tabIndex = -1;
    button.setAttribute("aria-label", ariaLabelFor(year, value));
    button.setAttribute("aria-pressed", "false");

    var track = doc.createElement("span");
    track.className = "vk-cbchart__track";
    track.style.setProperty("--h", percentCss);

    var valueEl = doc.createElement("span");
    valueEl.className = "vk-cbchart__value";
    valueEl.setAttribute("aria-hidden", "true");
    valueEl.textContent = faValue(value);

    var column = doc.createElement("span");
    column.className = "vk-cbchart__column";
    column.style.height = percentCss;
    column.setAttribute("aria-hidden", "true");

    track.appendChild(valueEl);
    track.appendChild(column);

    var yearEl = doc.createElement("span");
    yearEl.className = "vk-cbchart__year";
    yearEl.setAttribute("aria-hidden", "true");
    yearEl.textContent = faDigits(year);

    button.appendChild(track);
    button.appendChild(yearEl);

    if (year === currentYear) button.classList.add("is-current");
    if (hasBase && year === baseYear) button.classList.add("is-base");

    item.appendChild(button);
    listEl.appendChild(item);
    buttons.push(button);
  });

  var selectedIndex = years.indexOf(currentYear);
  if (selectedIndex < 0) selectedIndex = buttons.length - 1;

  function select(index, focus) {
    if (index < 0 || index >= buttons.length) return;
    selectedIndex = index;
    buttons.forEach(function (button, i) {
      var on = i === index;
      button.classList.toggle("is-selected", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
      button.tabIndex = on ? 0 : -1;
    });
    if (readoutEl) readoutEl.textContent = describe(years[index], annual[years[index]]);
    if (focus) buttons[index].focus();
  }

  buttons.forEach(function (button, index) {
    button.addEventListener("click", function () {
      select(index, false);
    });
    button.addEventListener("focus", function () {
      select(index, false);
    });
  });

  listEl.addEventListener("keydown", function (event) {
    var target = event.target;
    if (!target || !target.classList || !target.classList.contains("vk-cbchart__bar")) return;
    var index = buttons.indexOf(target);
    if (index === -1) return;
    var next = -1;
    if (event.key === "ArrowRight") next = index + 1;
    else if (event.key === "ArrowLeft") next = index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    else return;
    if (next < 0 || next >= buttons.length) return;
    event.preventDefault();
    select(next, true);
  });

  select(selectedIndex, false);

  /* در صفحه‌ی کوچک، ستون سال جاری/آخرین سال در دید باشد */
  if (scrollEl) {
    var targetBtn = buttons[selectedIndex];
    if (targetBtn) {
      var targetRect = targetBtn.getBoundingClientRect();
      var scrollRect = scrollEl.getBoundingClientRect();
      var delta = targetRect.left - scrollRect.left - (scrollRect.width - targetRect.width) / 2;
      scrollEl.scrollLeft += delta;
    }
  }
})();
