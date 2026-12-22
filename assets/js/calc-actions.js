/* چاپ و کپی نتیجه‌ی ماشین‌حساب‌ها — بدون کتابخانه‌ی بیرونی و بدون ارسال داده */
(function () {
  "use strict";

  var doc = document;
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var PRINT_ID = "vk-print";
  var COPIED_MS = 3000;

  function clean(text) {
    return String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  }

  function toFaDigits(text) {
    return String(text == null ? "" : text).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function faDateNow() {
    try {
      return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "Asia/Tehran"
      }).format(new Date());
    } catch (error) {
      try {
        return new Date().toLocaleDateString("fa-IR");
      } catch (err) {
        return "";
      }
    }
  }

  /* متن یک عنصر با فاصله میان تکه‌ها، تا عدد و برچسب به هم نچسبند */
  function spacedText(node) {
    var parts = [];
    (function walk(current) {
      if (!current) return;
      if (current.nodeType === 3) {
        var piece = clean(current.nodeValue);
        if (piece) parts.push(piece);
        return;
      }
      if (current.nodeType !== 1) return;
      if (current.hidden) return;
      for (var i = 0; i < current.childNodes.length; i += 1) {
        walk(current.childNodes[i]);
      }
    })(node);
    return clean(parts.join(" "));
  }

  /* ---------- برچسب و ورودی‌های هر محاسبه‌گر ---------- */

  function fieldLabel(field) {
    if (!field) return "";
    var label = field.querySelector(".vk-field__label");
    if (label) return clean(label.textContent);
    var control = field.querySelector("input[id], select[id], textarea[id]");
    if (control && control.id) {
      var own = field.querySelector('label[for="' + control.id + '"]');
      if (own) return clean(own.textContent);
    }
    return "";
  }

  function controlLabel(field, control) {
    var own = "";
    if (control.id) {
      var label = field.querySelector('label[for="' + control.id + '"]');
      if (label) own = clean(label.textContent);
    }
    if (!own) own = clean(control.getAttribute("aria-label") || "");
    var group = fieldLabel(field);
    if (own && group && own !== group) return group + " — " + own;
    return own || group;
  }

  function collectInputs(article, form) {
    var rows = [];

    [].slice.call(form.querySelectorAll(".vk-field")).forEach(function (field) {
      if (field.hidden) return;

      var radios = [].slice.call(field.querySelectorAll('input[type="radio"]'));
      if (radios.length) {
        var checked = null;
        radios.forEach(function (radio) {
          if (radio.checked) checked = radio;
        });
        if (checked) {
          var radioWrap = checked.closest("label");
          var radioText = radioWrap ? clean(radioWrap.textContent) : clean(checked.value);
          rows.push({ label: fieldLabel(field) || "گزینه", value: radioText });
        }
        return;
      }

      var checkbox = field.querySelector('input[type="checkbox"]');
      if (checkbox) {
        if (checkbox.checked) {
          var boxWrap = checkbox.closest("label");
          rows.push({
            label: boxWrap ? clean(boxWrap.textContent) : controlLabel(field, checkbox),
            value: "بله"
          });
        }
        return;
      }

      [].slice.call(
        field.querySelectorAll('input[type="text"], input[type="number"], select, textarea')
      ).forEach(function (control) {
        if (control.disabled) return;
        var value = "";
        if (control.tagName === "SELECT") {
          var option = control.options[control.selectedIndex];
          value = option && option.value ? clean(option.textContent) : "";
        } else {
          value = clean(control.value);
        }
        if (!value) return;
        rows.push({ label: controlLabel(field, control) || "ورودی", value: value });
      });
    });

    /* دکمه‌های گزینشی (نوع جنایت، همسر، پدر و مادر) */
    [].slice.call(form.querySelectorAll('[aria-pressed="true"]')).forEach(function (button) {
      if (button.type === "submit") return;
      var text = clean(button.textContent);
      if (!text) return;
      rows.push({ label: fieldLabel(button.closest(".vk-field")) || "گزینه", value: text });
    });

    /* شمارنده‌های تعداد پسر و دختر در سهم‌الارث */
    [].slice.call(article.querySelectorAll(".vk-ers__counter")).forEach(function (counter) {
      var nameEl = counter.querySelector("span");
      var output = counter.querySelector("output");
      var name = clean(nameEl ? nameEl.textContent : "");
      var value = clean(output ? output.textContent : "");
      if (!name || !value) return;
      if (value === "۰" || value === "0") return;
      rows.push({ label: name, value: value });
    });

    /* مبلغ به حروف که زیر کادر مبلغ نوشته می‌شود */
    [].slice.call(form.querySelectorAll(".vk-amount-words")).forEach(function (wordsEl) {
      var text = clean(wordsEl.textContent);
      if (!text) return;
      var wordsId = wordsEl.id || "";
      var inputId = wordsId.replace(/-words$/, "");
      var inputEl = inputId ? doc.getElementById(inputId) : null;
      var labelText = "";
      if (inputEl) {
        var ownLabel = doc.querySelector('label[for="' + inputId + '"]');
        if (ownLabel) {
          var clone = ownLabel.cloneNode(true);
          var hint = clone.querySelector("span");
          if (hint) clone.removeChild(hint);
          labelText = clean(clone.textContent);
        }
      }
      if (!labelText) {
        var field = wordsEl.closest(".vk-field");
        labelText = field ? fieldLabel(field) : "";
      }
      rows.push({
        label: (labelText ? labelText + " — " : "") + "به حروف",
        value: clean(text.replace(/^به حروف:\s*/, ""))
      });
    });

    return rows;
  }

  /* ---------- متن نتیجه برای کپی و چاپ ---------- */

  function resultLines(result) {
    var lines = [];
    if (!result) return lines;

    function cellsOf(row) {
      return [].slice
        .call(row.children)
        .map(function (cell) { return clean(cell.textContent); })
        .filter(Boolean);
    }

    function tableLines(table) {
      var head = table.querySelector("thead tr");
      if (head) {
        var headCells = cellsOf(head);
        if (headCells.length) lines.push(headCells.join(" | "));
      }
      [].slice.call(table.querySelectorAll("tbody tr, tfoot tr")).forEach(function (row) {
        if (row.hidden) return;
        var cells = cellsOf(row);
        if (cells.length) lines.push(cells.join(" | "));
      });
    }

    function listLines(list) {
      [].slice.call(list.children).forEach(function (row) {
        if (row.hidden) return;
        var term = row.querySelector("dt");
        var value = row.querySelector("dd");
        var label = term ? clean(term.textContent) : "";
        var amount = value ? clean(value.textContent) : "";
        if (label || amount) lines.push(label + ": " + amount);
      });
    }

    [].slice.call(result.children).forEach(function (child) {
      if (child.hidden) return;
      var tag = child.tagName;
      if (tag === "TABLE") {
        tableLines(child);
        return;
      }
      if (tag === "DL") {
        listLines(child);
        return;
      }
      var text = spacedText(child);
      if (text) lines.push(text);
    });

    return lines;
  }

  function summaryText(article) {
    var lines = [];
    var kickerEl = article.querySelector(".vk-eyebrow");
    var titleEl = article.querySelector("h2");

    if (kickerEl) {
      var kicker = clean(kickerEl.textContent);
      if (kicker) lines.push(kicker);
    }
    lines.push(titleEl ? clean(titleEl.textContent) : "ماشین‌حساب قانونی");
    lines.push("");

    var form = article.querySelector("form");
    var rows = form ? collectInputs(article, form) : [];
    rows.forEach(function (row) {
      lines.push(row.label + ": " + toFaDigits(row.value));
    });
    if (rows.length) lines.push("");

    var result = article.querySelector(".vk-calc__result");
    lines.push("نتیجه:");
    var resultTexts = resultLines(result);
    if (resultTexts.length) {
      resultTexts.forEach(function (line) { lines.push(toFaDigits(line)); });
    } else {
      lines.push("—");
    }
    lines.push("");
    if (!article.hasAttribute("data-vk-no-rial") && lines.join(" ").indexOf("ریال") === -1) {
      lines.push("مبالغ به ریال است.");
    }

    var date = faDateNow();
    lines.push("تاریخ محاسبه: " + toFaDigits(date || ""));

    var note = article.querySelector(".vk-contact__note");
    if (note) {
      var noteText = spacedText(note);
      if (noteText) lines.push("سلب‌مسئولیت: " + toFaDigits(noteText));
    }

    return lines.join("\n");
  }

  /* ---------- شیت چاپ ---------- */

  function printSheet(article) {
    var sheet = doc.getElementById(PRINT_ID);
    if (!sheet) {
      sheet = doc.createElement("div");
      sheet.id = PRINT_ID;
      sheet.className = "vk-print";
      sheet.setAttribute("aria-hidden", "true");
      doc.body.appendChild(sheet);
    }
    while (sheet.firstChild) sheet.removeChild(sheet.firstChild);

    var kickerEl = article.querySelector(".vk-eyebrow");
    if (kickerEl) {
      var kicker = doc.createElement("p");
      kicker.className = "vk-print__kicker";
      kicker.textContent = clean(kickerEl.textContent);
      sheet.appendChild(kicker);
    }

    var title = doc.createElement("h1");
    title.className = "vk-print__title";
    var titleEl = article.querySelector("h2");
    title.textContent = titleEl ? clean(titleEl.textContent) : "ماشین‌حساب قانونی";
    sheet.appendChild(title);

    var form = article.querySelector("form");
    var rows = form ? collectInputs(article, form) : [];
    if (rows.length) {
      var list = doc.createElement("dl");
      list.className = "vk-print__inputs";
      rows.forEach(function (row) {
        var item = doc.createElement("div");
        item.className = "vk-print__row";
        var term = doc.createElement("dt");
        term.textContent = row.label;
        var value = doc.createElement("dd");
        value.textContent = toFaDigits(row.value);
        item.appendChild(term);
        item.appendChild(value);
        list.appendChild(item);
      });
      sheet.appendChild(list);
    }

    var result = article.querySelector(".vk-calc__result");
    if (result) {
      var box = doc.createElement("div");
      box.className = "vk-print__result";
      var copy = result.cloneNode(true);
      copy.hidden = false;
      copy.removeAttribute("role");
      copy.removeAttribute("aria-live");
      copy.removeAttribute("tabindex");
      box.appendChild(copy);
      if (!article.hasAttribute("data-vk-no-rial") && (box.textContent || "").indexOf("ریال") === -1) {
        var unitNote = doc.createElement("p");
        unitNote.className = "vk-print__note";
        unitNote.textContent = "مبالغ به ریال است.";
        box.appendChild(unitNote);
      }
      sheet.appendChild(box);
    }

    var date = doc.createElement("p");
    date.className = "vk-print__date";
    date.textContent = "تاریخ محاسبه: " + toFaDigits(faDateNow());
    sheet.appendChild(date);

    var note = article.querySelector(".vk-contact__note");
    if (note) {
      var noteEl = doc.createElement("p");
      noteEl.className = "vk-print__note";
      noteEl.textContent = "سلب‌مسئولیت: " + toFaDigits(spacedText(note));
      sheet.appendChild(noteEl);
    }
  }

  function doPrint(article) {
    if (typeof window.print !== "function") return;
    doc.documentElement.classList.add("vk-printing");
    printSheet(article);
    window.print();
  }

  window.addEventListener("afterprint", function () {
    doc.documentElement.classList.remove("vk-printing");
  });

  /* ---------- کپی در حافظه ---------- */

  function fallbackCopy(text) {
    var area = doc.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.setAttribute("aria-hidden", "true");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    doc.body.appendChild(area);
    area.select();
    var ok = false;
    try {
      ok = doc.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    doc.body.removeChild(area);
    return ok;
  }

  function doCopy(article, statusEl) {
    var text = summaryText(article);
    var timer = null;

    function show(message) {
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.hidden = false;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        statusEl.hidden = true;
        statusEl.textContent = "";
      }, COPIED_MS);
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        function () { show("کپی شد"); },
        function () {
          show(fallbackCopy(text) ? "کپی شد" : "کپی نشد؛ دوباره امتحان کنید.");
        }
      );
      return;
    }

    show(fallbackCopy(text) ? "کپی شد" : "کپی نشد؛ دوباره امتحان کنید.");
  }

  /* ---------- اشتراک‌گذاری در واتساپ و تلگرام ---------- */

  function pageUrl() {
    var canonical = doc.querySelector('link[rel="canonical"]');
    if (canonical && canonical.href) return canonical.href;
    return String(window.location.href || "").split("#")[0];
  }

  function shareUrls(article) {
    var url = pageUrl();
    var text = summaryText(article);
    return {
      whatsapp: "https://wa.me/?text=" + encodeURIComponent(url ? text + "\n" + url : text),
      telegram:
        "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text)
    };
  }

  /* ---------- افزودن آخرین روز مهلت به تقویم دستگاه (فایل ics) ---------- */

  function pad2(value) {
    var text = String(value);
    return text.length < 2 ? "0" + text : text;
  }

  function escapeIcsText(text) {
    return String(text == null ? "" : text)
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  function icsStampNow() {
    var now = new Date();
    return (
      now.getUTCFullYear() +
      pad2(now.getUTCMonth() + 1) +
      pad2(now.getUTCDate()) +
      "T" +
      pad2(now.getUTCHours()) +
      pad2(now.getUTCMinutes()) +
      pad2(now.getUTCSeconds()) +
      "Z"
    );
  }

  /* شکستن خط‌های ics تا ۷۵ بایت، بدون وابستگی بیرونی */
  function foldIcsLine(line) {
    var chunks = [];
    var current = "";
    var bytes = 0;
    var limit = 75;

    for (var i = 0; i < line.length; i += 1) {
      var ch = line.charAt(i);
      var code = line.charCodeAt(i);
      var size = 1;

      if (code > 0x7f) {
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < line.length) {
          var next = line.charCodeAt(i + 1);
          if (next >= 0xdc00 && next <= 0xdfff) {
            ch += line.charAt(i + 1);
            i += 1;
            size = 4;
          } else {
            size = 3;
          }
        } else {
          size = code > 0x7ff ? 3 : 2;
        }
      }

      if (bytes + size > limit && current) {
        chunks.push(current);
        current = "";
        bytes = 0;
        limit = 74;
      }
      current += ch;
      bytes += size;
    }

    if (current) chunks.push(current);
    return chunks.join("\r\n ");
  }

  function icsSourceName() {
    var heading = doc.querySelector("main h1") || doc.querySelector("h1");
    var name = heading ? clean(heading.textContent) : "";
    if (!name) name = clean(doc.title || "");
    return name || "ماشین‌حساب‌های حقوقی";
  }

  function buildMohlatIcs(result) {
    if (!result) return null;

    var greg = String(result.getAttribute("data-cal-greg") || "").split("-");
    var gy = parseInt(greg[0], 10);
    var gm = parseInt(greg[1], 10);
    var gd = parseInt(greg[2], 10);
    if (isNaN(gy) || isNaN(gm) || isNaN(gd)) return null;

    var date = new Date(Date.UTC(gy, gm - 1, gd, 12));
    if (
      isNaN(date.getTime()) ||
      date.getUTCFullYear() !== gy ||
      date.getUTCMonth() !== gm - 1 ||
      date.getUTCDate() !== gd
    ) {
      return null;
    }

    var startDate = String(gy) + pad2(gm) + pad2(gd);
    var nextDay = new Date(date.getTime() + 86400000);
    var endDate =
      nextDay.getUTCFullYear() + pad2(nextDay.getUTCMonth() + 1) + pad2(nextDay.getUTCDate());

    var typeLabel = clean(result.getAttribute("data-cal-type")) || "مهلت قانونی";
    var typeKey = clean(result.getAttribute("data-cal-key")).replace(/[^a-zA-Z0-9_-]/g, "");
    if (!typeKey) typeKey = "mohlat";

    var dateText;
    try {
      dateText = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC"
      }).format(date);
    } catch (error) {
      dateText = toFaDigits(String(gy) + "/" + pad2(gm) + "/" + pad2(gd));
    }

    var url = pageUrl();
    var title = "مهلت " + typeLabel + " — آخرین روز: " + dateText;
    var description =
      "یادآوری: این مهلت تخمینی و آموزشی است و جایگزین نظر مرجع قضایی نیست.\n" +
      "صفحه‌ی مبدأ: «" + icsSourceName() + "» (" + url + ")";

    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//vakilkhalili.ir//mashinhesab//FA",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:mohlat-" + typeKey + "-" + startDate + "@vakilkhalili.ir",
      "DTSTAMP:" + icsStampNow(),
      "DTSTART;VALUE=DATE:" + startDate,
      "DTEND;VALUE=DATE:" + endDate,
      "SUMMARY:" + escapeIcsText(title),
      "DESCRIPTION:" + escapeIcsText(description),
      "URL:" + escapeIcsText(url),
      "END:VEVENT",
      "END:VCALENDAR"
    ];

    return {
      text: lines.map(foldIcsLine).join("\r\n") + "\r\n",
      filename: "mohlat-" + typeKey + "-" + startDate + ".ics"
    };
  }

  function calendarUrlApi() {
    return window.URL || window.webkitURL || null;
  }

  function canMakeCalendar() {
    if (typeof window.Blob === "undefined") return false;
    var api = calendarUrlApi();
    if (!api || typeof api.createObjectURL !== "function") return false;
    var probe = doc.createElement("a");
    return "download" in probe;
  }

  function downloadIcs(text, filename) {
    try {
      var blob = new window.Blob([text], { type: "text/calendar;charset=utf-8" });
      var api = calendarUrlApi();
      var objectUrl = api.createObjectURL(blob);
      var link = doc.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      link.rel = "noopener";
      link.style.position = "fixed";
      link.style.top = "-1000px";
      doc.body.appendChild(link);
      link.click();
      doc.body.removeChild(link);
      window.setTimeout(function () {
        if (api && typeof api.revokeObjectURL === "function") api.revokeObjectURL(objectUrl);
      }, 2000);
      return true;
    } catch (error) {
      return false;
    }
  }

  /* ---------- افزودن دکمه‌ها کنار کادر نتیجه‌ی هر محاسبه‌گر ---------- */

  [].slice.call(doc.querySelectorAll(".vk-calc")).forEach(function (article) {
    var result = article.querySelector(".vk-calc__result");
    if (!result || !result.parentNode) return;

    var actions = doc.createElement("div");
    actions.className = "vk-calc__actions";
    actions.hidden = result.hidden;

    var printBtn = doc.createElement("button");
    printBtn.type = "button";
    printBtn.className = "vk-btn vk-btn--ghost vk-calc__action";
    printBtn.textContent = "چاپ نتیجه";
    printBtn.setAttribute("aria-label", "چاپ نتیجه‌ی این محاسبه");

    var copyBtn = doc.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "vk-btn vk-btn--ghost vk-calc__action";
    copyBtn.textContent = "کپی نتیجه";
    copyBtn.setAttribute("aria-label", "کپی خلاصه‌ی نتیجه‌ی این محاسبه");

    var whatsappLink = doc.createElement("a");
    whatsappLink.className = "vk-btn vk-btn--ghost vk-calc__action";
    whatsappLink.textContent = "اشتراک در واتساپ";
    whatsappLink.href = "https://wa.me/";
    whatsappLink.target = "_blank";
    whatsappLink.rel = "noopener";
    whatsappLink.setAttribute("aria-label", "اشتراک نتیجه‌ی این محاسبه در واتساپ");

    var telegramLink = doc.createElement("a");
    telegramLink.className = "vk-btn vk-btn--ghost vk-calc__action";
    telegramLink.textContent = "اشتراک در تلگرام";
    telegramLink.href = "https://t.me/share/url";
    telegramLink.target = "_blank";
    telegramLink.rel = "noopener";
    telegramLink.setAttribute("aria-label", "اشتراک نتیجه‌ی این محاسبه در تلگرام");

    /* دکمه‌ی افزودن آخرین روز مهلت به تقویم دستگاه؛ فقط برای محاسبه‌گر «مهلت‌های قانونی» */
    var calendarBtn = null;
    var calendarStatus = null;
    var calendarTimer = null;

    if (result.id === "mohlat-result") {
      calendarBtn = doc.createElement("button");
      calendarBtn.type = "button";
      calendarBtn.className = "vk-btn vk-btn--ghost vk-calc__action";
      calendarBtn.textContent = "افزودن به تقویم";
      calendarBtn.setAttribute("aria-label", "افزودن آخرین روز مهلت به تقویم دستگاه");

      calendarStatus = doc.createElement("p");
      calendarStatus.className = "vk-calc__copied";
      calendarStatus.setAttribute("role", "status");
      calendarStatus.setAttribute("aria-live", "polite");
      calendarStatus.hidden = true;

      var showCalendarStatus = function (message) {
        if (!calendarStatus) return;
        calendarStatus.textContent = message;
        calendarStatus.hidden = false;
        if (calendarTimer) window.clearTimeout(calendarTimer);
        calendarTimer = window.setTimeout(function () {
          calendarStatus.hidden = true;
          calendarStatus.textContent = "";
        }, 5000);
      };

      calendarBtn.addEventListener("click", function () {
        if (result.hidden) {
          showCalendarStatus("اول مهلت را محاسبه کنید.");
          return;
        }
        if (!canMakeCalendar()) {
          showCalendarStatus(
            "مرورگر شما ساخت یا دانلود فایل تقویم را پشتیبانی نمی‌کند؛ با مرورگر دیگری امتحان کنید."
          );
          return;
        }
        var ics = buildMohlatIcs(result);
        if (!ics) {
          showCalendarStatus("ساخت فایل تقویم ممکن نشد؛ دوباره مهلت را محاسبه کنید.");
          return;
        }
        if (!downloadIcs(ics.text, ics.filename)) {
          showCalendarStatus("ساخت یا دانلود فایل تقویم ممکن نشد؛ دوباره امتحان کنید.");
          return;
        }
        showCalendarStatus("فایل تقویم آماده شد؛ اگر دانلود شروع نشد دوباره بزنید.");
      });
    }

    function refreshShare() {
      var urls = shareUrls(article);
      whatsappLink.href = urls.whatsapp;
      telegramLink.href = urls.telegram;
    }

    ["pointerenter", "mouseenter", "pointerdown", "mousedown", "focus", "touchstart", "click"].forEach(
      function (eventName) {
        whatsappLink.addEventListener(eventName, refreshShare);
        telegramLink.addEventListener(eventName, refreshShare);
      }
    );

    var copied = doc.createElement("p");
    copied.className = "vk-calc__copied";
    copied.setAttribute("role", "status");
    copied.setAttribute("aria-live", "polite");
    copied.hidden = true;

    printBtn.addEventListener("click", function () {
      doPrint(article);
    });

    copyBtn.addEventListener("click", function () {
      doCopy(article, copied);
    });

    actions.appendChild(printBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(whatsappLink);
    actions.appendChild(telegramLink);
    if (calendarBtn) actions.appendChild(calendarBtn);
    actions.appendChild(copied);
    if (calendarStatus) actions.appendChild(calendarStatus);
    result.parentNode.insertBefore(actions, result.nextSibling);

    /* دکمه‌ها تا وقتی نتیجه‌ای نیست، دیده نمی‌شوند */
    if (window.MutationObserver) {
      new MutationObserver(function () {
        actions.hidden = result.hidden;
        if (!result.hidden) {
          refreshShare();
        } else if (calendarStatus) {
          calendarStatus.hidden = true;
          calendarStatus.textContent = "";
          if (calendarTimer) window.clearTimeout(calendarTimer);
        }
      }).observe(result, { attributes: true, attributeFilter: ["hidden"] });
    }
  });
})();
