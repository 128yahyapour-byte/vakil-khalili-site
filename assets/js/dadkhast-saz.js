/* دادخواست‌ساز مرحله‌ای — ساخت متن نمونه در مرورگر، بدون ثبت‌نام، بدون کتابخانه و بدون ارسال داده */
(function () {
  "use strict";

  var doc = document;
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  var DISCLAIMER = "این متن نمونه است و باید با وکیل بازبینی شود.";
  var COPIED_MS = 3000;
  var PRINT_ID = "vk-print";
  var OFFICE_WA = "https://wa.me/989151195197";

  var TEMPLATES = {
    motalebe: {
      label: "مطالبه وجه",
      demand: "مطالبه وجه",
      placeholder: "مثلاً: مطالبه‌ی مبلغ چک به شماره‌ی … که در تاریخ … سررسید شده و پرداخت نشده است."
    },
    sanad: {
      label: "الزام به تنظیم سند",
      demand: "الزام به تنظیم سند رسمی",
      placeholder: "مثلاً: فروشنده‌ی ملک به تعهد خود در قولنامه‌ی تاریخ … برای حضور در دفتر اسناد عمل نکرده است."
    },
    "khale-yad": {
      label: "خلع ید/تخلیه",
      demand: "خلع ید / تخلیه",
      placeholder: "مثلاً: ملک به سند رسمی خواهان است و خوانده بدون اذن در آن تصرف دارد؛ یا ملک اجاره‌ای پس از پایان قرارداد تخلیه نشده است."
    }
  };

  function clean(text) {
    return String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  }

  function toEnDigits(text) {
    return String(text == null ? "" : text)
      .replace(/[۰-۹]/g, function (digit) { return String(FA_DIGITS.indexOf(digit)); })
      .replace(/[٠-٩]/g, function (digit) { return String(AR_DIGITS.indexOf(digit)); });
  }

  function toFaDigits(text) {
    return String(text == null ? "" : text).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function digitsOf(text) {
    return toEnDigits(text).replace(/\D/g, "");
  }

  function formatAmount(text) {
    var digits = digitsOf(text).replace(/^0+(?=\d)/, "");
    if (!digits) return "";
    return toFaDigits(digits.replace(/\B(?=(\d{3})+(?!\d))/g, "٬"));
  }

  function multiLine(text) {
    return String(text == null ? "" : text)
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map(function (line) { return clean(line); })
      .filter(Boolean)
      .join("\n");
  }

  function pageUrl() {
    var canonical = doc.querySelector('link[rel="canonical"]');
    if (canonical && canonical.href) return canonical.href;
    return String(window.location.href || "").split("#")[0];
  }

  var article = doc.querySelector(".vk-calc");
  var form = doc.getElementById("dadkhast-form");
  if (!article || !form) return;

  var result = doc.getElementById("dadkhast-result");
  var textEl = doc.getElementById("dadkhast-text");
  var actions = doc.getElementById("dadkhast-actions");
  var copiedEl = doc.getElementById("dadkhast-copied");
  var copyBtn = doc.getElementById("dadkhast-copy");
  var printBtn = doc.getElementById("dadkhast-print");
  var reviewLink = doc.getElementById("dadkhast-review");
  var quoteLink = doc.getElementById("dadkhast-quote");
  var plaintiffInput = doc.getElementById("dadkhast-plaintiff");
  var defendantInput = doc.getElementById("dadkhast-defendant");
  var courtInput = doc.getElementById("dadkhast-court");
  var amountInput = doc.getElementById("dadkhast-amount");
  var descInput = doc.getElementById("dadkhast-desc");
  var attachmentsInput = doc.getElementById("dadkhast-attachments");

  var currentText = "";
  var copiedTimer = null;

  function templateKey() {
    var checked = form.querySelector('input[name="template"]:checked');
    return checked && TEMPLATES[checked.value] ? checked.value : "motalebe";
  }

  function currentTemplate() {
    return TEMPLATES[templateKey()];
  }

  /* ---------- خطاهای روشن روی همان فیلد ---------- */

  function fail(input, errorId, message) {
    var errorEl = doc.getElementById(errorId);
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
    if (input) input.setAttribute("aria-invalid", "true");
  }

  function pass(input, errorId) {
    var errorEl = doc.getElementById(errorId);
    if (errorEl) {
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
    if (input) input.removeAttribute("aria-invalid");
  }

  function validate() {
    var valid = true;
    var firstInvalid = null;

    function bad(input, errorId, message) {
      fail(input, errorId, message);
      valid = false;
      if (!firstInvalid) firstInvalid = input;
    }

    if (!plaintiffInput || !multiLine(plaintiffInput.value)) {
      bad(plaintiffInput, "dadkhast-plaintiff-error", "مشخصات خواهان را وارد کنید.");
    } else {
      pass(plaintiffInput, "dadkhast-plaintiff-error");
    }

    if (!defendantInput || !multiLine(defendantInput.value)) {
      bad(defendantInput, "dadkhast-defendant-error", "مشخصات خوانده را وارد کنید.");
    } else {
      pass(defendantInput, "dadkhast-defendant-error");
    }

    if (!courtInput || !clean(courtInput.value)) {
      bad(courtInput, "dadkhast-court-error", "مرجع رسیدگی را انتخاب کنید.");
    } else {
      pass(courtInput, "dadkhast-court-error");
    }

    var amountDigits = amountInput ? digitsOf(amountInput.value) : "";
    if (!amountDigits) {
      bad(amountInput, "dadkhast-amount-error", "بهای خواسته را به عدد وارد کنید.");
    } else if (Number(amountDigits) <= 0) {
      bad(amountInput, "dadkhast-amount-error", "بهای خواسته باید بیشتر از صفر باشد.");
    } else {
      pass(amountInput, "dadkhast-amount-error");
    }

    if (!descInput || !multiLine(descInput.value)) {
      bad(descInput, "dadkhast-desc-error", "شرح مختصر دادخواست را وارد کنید.");
    } else {
      pass(descInput, "dadkhast-desc-error");
    }

    return { valid: valid, firstInvalid: firstInvalid };
  }

  /* ---------- ساخت متن نمونه ---------- */

  function buildText() {
    var tpl = currentTemplate();
    var plaintiff = multiLine(plaintiffInput ? plaintiffInput.value : "");
    var defendant = multiLine(defendantInput ? defendantInput.value : "");
    var court = clean(courtInput ? courtInput.value : "");
    var amount = formatAmount(amountInput ? amountInput.value : "");
    var desc = multiLine(descInput ? descInput.value : "");
    var attachments = multiLine(attachmentsInput ? attachmentsInput.value : "");

    var lines = [];
    lines.push("بسمه تعالی");
    lines.push("");
    lines.push("ریاست محترم " + court);
    lines.push("");
    lines.push("خواهان: " + plaintiff);
    lines.push("");
    lines.push("خوانده: " + defendant);
    lines.push("");
    lines.push("بهای خواسته: " + amount + " ریال");
    lines.push("");
    lines.push("خواسته: " + tpl.demand);
    lines.push("");
    lines.push("شرح دادخواست:");
    lines.push(desc);
    lines.push("");
    lines.push("پیوست‌ها:");

    if (attachments) {
      lines.push(
        attachments
          .split("\n")
          .map(function (item, index) {
            return toFaDigits(String(index + 1)) + ". " + item;
          })
          .join("\n")
      );
    } else {
      lines.push("—");
    }

    lines.push("");
    lines.push("با تقدیم احترام");
    lines.push("امضا: ______________");
    lines.push("");
    lines.push("یادآوری: " + DISCLAIMER);

    return toFaDigits(lines.join("\n"));
  }

  /* ---------- نمایش نتیجه و دکمه‌ها ---------- */

  function resetResult() {
    currentText = "";
    if (result) result.hidden = true;
    if (actions) actions.hidden = true;
    if (copiedEl) {
      copiedEl.hidden = true;
      copiedEl.textContent = "";
    }
    if (copiedTimer) {
      window.clearTimeout(copiedTimer);
      copiedTimer = null;
    }
  }

  function showCopied(message) {
    if (!copiedEl) return;
    copiedEl.textContent = message;
    copiedEl.hidden = false;
    if (copiedTimer) window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(function () {
      copiedEl.hidden = true;
      copiedEl.textContent = "";
    }, COPIED_MS);
  }

  /* ---------- واتساپ: درخواست بررسی و متن استعلام قیمت ---------- */

  function shareHref() {
    var tpl = currentTemplate();
    var url = pageUrl();
    var body =
      "سلام؛ در دادخواست‌ساز مرحله‌ای برای قالب «" + tpl.label + "» متن نمونه آماده کردم. " +
      "لطفاً برای بررسی و بازبینی دادخواست وقت مشاوره بدهید.\n\n" +
      (currentText || "متن هنوز تولید نشده است.") +
      "\n\n" + url;

    return OFFICE_WA + "?text=" + encodeURIComponent(toFaDigits(body));
  }

  function refreshShare() {
    if (reviewLink) reviewLink.href = shareHref();
  }

  /* خلاصه‌ی موضوع برای پنجره‌ی «استعلام قیمت بدون تعهد» */
  function quotePreset() {
    var tpl = currentTemplate();
    var plaintiff = clean(plaintiffInput ? plaintiffInput.value : "");
    var defendant = clean(defendantInput ? defendantInput.value : "");
    var amount = formatAmount(amountInput ? amountInput.value : "");
    var desc = clean(descInput ? descInput.value : "");

    var parts = ["دادخواست " + tpl.label];
    if (plaintiff) parts.push("خواهان: " + plaintiff);
    if (defendant) parts.push("خوانده: " + defendant);
    if (amount) parts.push("بهای خواسته: " + amount + " ریال");
    if (desc) parts.push("شرح: " + desc);

    var text = parts.join("؛ ");
    if (text.length > 280) text = text.slice(0, 280) + "…";
    return text;
  }

  /* ---------- کپی متن ---------- */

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

  function copyCurrent() {
    if (!currentText) {
      showCopied("اول متن دادخواست را تولید کنید.");
      return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(currentText).then(
        function () { showCopied("کپی شد"); },
        function () {
          showCopied(fallbackCopy(currentText) ? "کپی شد" : "کپی نشد؛ دوباره امتحان کنید.");
        }
      );
      return;
    }
    showCopied(fallbackCopy(currentText) ? "کپی شد" : "کپی نشد؛ دوباره امتحان کنید.");
  }

  /* ---------- چاپ مرورگر (ذخیره‌ی PDF) ---------- */

  function buildPrintSheet() {
    var sheet = doc.getElementById(PRINT_ID);
    if (!sheet) {
      sheet = doc.createElement("div");
      sheet.id = PRINT_ID;
      sheet.className = "vk-print";
      sheet.setAttribute("aria-hidden", "true");
      doc.body.appendChild(sheet);
    }
    while (sheet.firstChild) sheet.removeChild(sheet.firstChild);

    var title = doc.createElement("h1");
    title.className = "vk-print__title";
    title.textContent = "دادخواست نمونه — " + currentTemplate().label;
    sheet.appendChild(title);

    var body = doc.createElement("div");
    body.className = "vk-dadkhast__text";
    body.textContent = currentText;
    sheet.appendChild(body);
  }

  function printCurrent() {
    if (!currentText) {
      showCopied("اول متن دادخواست را تولید کنید.");
      return;
    }
    if (typeof window.print !== "function") {
      showCopied("مرورگر شما چاپ را پشتیبانی نمی‌کند؛ متن را کپی کنید.");
      return;
    }
    doc.documentElement.classList.add("vk-printing");
    buildPrintSheet();
    window.print();
  }

  window.addEventListener("afterprint", function () {
    doc.documentElement.classList.remove("vk-printing");
  });

  /* ---------- راهنمای همان موضوع و جای‌نگهدارها ---------- */

  function updateTemplateUI() {
    var key = templateKey();
    var tpl = TEMPLATES[key];

    [].slice.call(doc.querySelectorAll("[data-dadkhast-guide]")).forEach(function (link) {
      link.hidden = link.getAttribute("data-dadkhast-guide") !== key;
    });
    [].slice.call(doc.querySelectorAll("[data-dadkhast-law]")).forEach(function (link) {
      link.hidden = link.getAttribute("data-dadkhast-law") !== key;
    });

    if (descInput && tpl) descInput.setAttribute("placeholder", tpl.placeholder);
  }

  /* ---------- رویدادها ---------- */

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var check = validate();
    if (!check.valid) {
      resetResult();
      if (check.firstInvalid && typeof check.firstInvalid.focus === "function") {
        check.firstInvalid.focus();
      }
      return;
    }

    currentText = buildText();

    if (textEl) textEl.textContent = currentText;
    if (result) {
      result.hidden = false;
      if (typeof result.focus === "function") result.focus();
    }
    if (actions) actions.hidden = false;
    refreshShare();
  });

  [].slice.call(form.querySelectorAll('input[name="template"]')).forEach(function (radio) {
    radio.addEventListener("change", function () {
      updateTemplateUI();
      if (result && !result.hidden) resetResult();
    });
  });

  [
    [plaintiffInput, "dadkhast-plaintiff-error"],
    [defendantInput, "dadkhast-defendant-error"],
    [courtInput, "dadkhast-court-error"],
    [amountInput, "dadkhast-amount-error"],
    [descInput, "dadkhast-desc-error"]
  ].forEach(function (pair) {
    var input = pair[0];
    var errorId = pair[1];
    if (!input) return;
    ["input", "change"].forEach(function (eventName) {
      input.addEventListener(eventName, function () {
        pass(input, errorId);
      });
    });
  });

  if (copyBtn) copyBtn.addEventListener("click", copyCurrent);
  if (printBtn) printBtn.addEventListener("click", printCurrent);

  if (reviewLink) {
    ["pointerenter", "mouseenter", "pointerdown", "mousedown", "focus", "touchstart", "click"].forEach(
      function (eventName) {
        reviewLink.addEventListener(eventName, refreshShare);
      }
    );
  }

  if (quoteLink) {
    quoteLink.addEventListener("click", function () {
      quoteLink.setAttribute("data-vk-price-service", "دادخواست — " + currentTemplate().label);
      quoteLink.setAttribute("data-vk-price-subject", quotePreset());
    });
  }

  updateTemplateUI();
  refreshShare();
})();
