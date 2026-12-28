/* رزرو نوبت مشاوره — ثبت نام و موضوع پرونده، پرداخت آنلاین و اطلاع‌رسانی پیامکی به دفتر.
   پرداخت از طریق درگاه زیبال (assets/js/payment-config.js) و پیامک از طریق assets/js/sms-config.js انجام می‌شود. */
(function () {
  "use strict";

  var doc = document;
  var form = doc.getElementById("nobat-form");
  if (!form) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

  var nameInput = doc.getElementById("nobat-name");
  var subjectInput = doc.getElementById("nobat-subject");
  var nameError = doc.getElementById("nobat-name-error");
  var subjectError = doc.getElementById("nobat-subject-error");

  var resultSection = doc.getElementById("nobat-result");
  var summaryBox = doc.getElementById("nobat-summary");
  var editBtn = doc.getElementById("nobat-edit");
  var payBtn = doc.getElementById("nobat-pay-btn");
  var payAmountEl = doc.getElementById("nobat-pay-amount");
  var payStatus = doc.getElementById("nobat-pay-status");
  var payTestNote = doc.getElementById("nobat-pay-test");

  if (!nameInput || !subjectInput) return;

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function faDigits(text) {
    return String(text == null ? "" : text).replace(/\d/g, function (digit) {
      return FA_DIGITS[Number(digit)];
    });
  }

  function trimText(value) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  }

  var paymentConfig = window.VK_PAYMENT || {};
  var paymentAmountRial = Number(paymentConfig.amountRial) || 5000000;
  var paymentLabel = paymentConfig.amountLabel || "۵۰۰٬۰۰۰ تومان";
  var paymentMerchant = String(paymentConfig.zibalMerchant || "zibal");
  var paymentGatewayBase = String(paymentConfig.gatewayBase || "https://gateway.zibal.ir").replace(/\/+$/, "");
  var paymentTestMode = paymentConfig.testMode !== false;
  var pendingKey = "vk_nobat_pending_payment";

  var smsConfig = window.VK_SMS || {};
  var smsProvider = String(smsConfig.provider || "smsir").toLowerCase();
  var smsReceptor = String(smsConfig.receptor || "09151195197").trim();

  var currentRows = [];
  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (error) {
    reduceMotion = false;
  }

  if (payAmountEl && paymentConfig.amountLabel) {
    var labelText = String(paymentLabel);
    var unitIndex = labelText.lastIndexOf("تومان");
    if (unitIndex > 0) {
      clear(payAmountEl);
      payAmountEl.appendChild(doc.createTextNode(labelText.slice(0, unitIndex)));
      payAmountEl.appendChild(el("span", "", labelText.slice(unitIndex)));
    } else {
      payAmountEl.textContent = labelText;
    }
  }
  if (payTestNote) {
    payTestNote.hidden = !paymentTestMode;
  }

  /* ---------- خطاها و اعتبارسنجی ---------- */

  function setInputError(input, errorEl, message) {
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
    if (errorEl) {
      errorEl.textContent = message || "";
      errorEl.hidden = !message;
    }
  }

  function validateName() {
    var value = nameInput.value.trim();
    var message = value.length < 2 ? "نام و نام خانوادگی را کامل بنویسید." : "";
    setInputError(nameInput, nameError, message);
    return !message;
  }

  function validateSubject() {
    var value = subjectInput.value.trim();
    var message = value.length < 3 ? "موضوع پرونده را بنویسید." : "";
    setInputError(subjectInput, subjectError, message);
    return !message;
  }

  function validateForm() {
    var nameOk = validateName();
    var subjectOk = validateSubject();
    var firstInvalid = !nameOk ? nameInput : (!subjectOk ? subjectInput : null);
    if (firstInvalid && typeof firstInvalid.focus === "function") {
      try {
        firstInvalid.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
    }
    return nameOk && subjectOk;
  }

  /* ---------- خلاصه‌ی درخواست ---------- */

  function renderRows(rows) {
    clear(summaryBox);
    rows.forEach(function (row) {
      summaryBox.appendChild(el("dt", "", row[0]));
      summaryBox.appendChild(el("dd", "", row[1]));
    });
  }

  function setPayStatus(message, type) {
    if (!payStatus) return;
    payStatus.textContent = message || "";
    payStatus.hidden = !message;
    payStatus.classList.toggle("is-success", type === "success");
    payStatus.classList.toggle("is-error", type === "error");
  }

  function setPayButton(label, disabled, hidden) {
    if (!payBtn) return;
    payBtn.textContent = label || "ورود به درگاه پرداخت";
    payBtn.disabled = !!disabled;
    payBtn.hidden = !!hidden;
  }

  function resetPayBox() {
    setPayButton("ورود به درگاه پرداخت", false, false);
    if (editBtn) editBtn.hidden = false;
    setPayStatus("", "");
  }

  function showResultSection() {
    if (!resultSection) return;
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

  function renderResult() {
    var name = trimText(nameInput.value);
    var subject = trimText(subjectInput.value);
    var rows = [
      ["نام و نام خانوادگی", name],
      ["موضوع پرونده", subject],
      ["هزینه‌ی مشاوره", paymentLabel]
    ];
    currentRows = rows;
    renderRows(rows);
    resetPayBox();
    showResultSection();
  }

  /* ---------- ذخیره‌ی موقت در مرورگر ---------- */

  function savePending(data) {
    try {
      window.sessionStorage.setItem(pendingKey, JSON.stringify(data));
    } catch (error) {
      /* ذخیره‌ی محلی اختیاری است. */
    }
  }

  function readPending() {
    try {
      var raw = window.sessionStorage.getItem(pendingKey);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  /* ---------- پیامک اطلاع‌رسانی به دفتر ---------- */

  function smsIsConfigured() {
    if (smsProvider === "webhook") return !!String(smsConfig.endpoint || "").trim();
    if (!String(smsConfig.apiKey || "").trim()) return false;
    if (smsProvider === "smsir") return !!String(smsConfig.lineNumber || "").trim();
    return smsProvider === "kavenegar";
  }

  function buildSmsText(info) {
    var template = String(
      smsConfig.messageTemplate ||
        "درخواست مشاوره جدید از سایت{test} — نام: {name} — موضوع: {subject} — مبلغ: {amount} — کد پیگیری: {ref}"
    );
    var text = template
      .replace(/\{name\}/g, function () { return trimText(info.name).slice(0, 60) || "—"; })
      .replace(/\{subject\}/g, function () { return trimText(info.subject).slice(0, 120) || "—"; })
      .replace(/\{amount\}/g, function () { return paymentLabel; })
      .replace(/\{ref\}/g, function () { return info.ref ? faDigits(String(info.ref)) : "—"; })
      .replace(/\{test\}/g, function () { return paymentTestMode ? " (آزمایشی)" : ""; });
    return text.slice(0, 300);
  }

  function sendOfficeSms(info) {
    if (!smsIsConfigured()) {
      return Promise.resolve({ ok: false, skipped: "not-configured" });
    }
    if (typeof window.fetch !== "function") {
      return Promise.resolve({ ok: false, skipped: "no-fetch" });
    }
    var text = buildSmsText(info);
    var apiKey = String(smsConfig.apiKey || "").trim();

    if (smsProvider === "webhook") {
      return window.fetch(String(smsConfig.endpoint || "").trim(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          name: trimText(info.name),
          subject: trimText(info.subject),
          message: text,
          amountLabel: paymentLabel,
          trackId: info.trackId ? String(info.trackId) : "",
          refNumber: info.ref ? String(info.ref) : "",
          test: paymentTestMode
        })
      }).then(function (response) {
        return { ok: !!response.ok, status: response.status };
      }).catch(function (error) {
        return { ok: false, error: error };
      });
    }

    if (smsProvider === "smsir") {
      var line = String(smsConfig.lineNumber || "").trim();
      var lineNumber = /^\d+$/.test(line) ? Number(line) : line;
      return window.fetch("https://api.sms.ir/v1/send/bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "X-API-KEY": apiKey
        },
        body: JSON.stringify({
          lineNumber: lineNumber,
          messageText: text,
          mobiles: [smsReceptor]
        })
      }).then(function (response) {
        return response.json().then(function (data) {
          return { ok: !!response.ok && !!data && Number(data.status) === 1, data: data, status: response.status };
        }, function () {
          return { ok: false, status: response.status };
        });
      }).catch(function (error) {
        return { ok: false, error: error };
      });
    }

    if (smsProvider === "kavenegar") {
      var sender = String(smsConfig.sender || smsConfig.lineNumber || "").trim();
      var body = "receptor=" + encodeURIComponent(smsReceptor) + "&message=" + encodeURIComponent(text);
      if (sender) body += "&sender=" + encodeURIComponent(sender);
      return window.fetch("https://api.kavenegar.com/v1/" + encodeURIComponent(apiKey) + "/sms/send.json", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "Accept": "application/json"
        },
        body: body
      }).then(function (response) {
        return response.json().then(function (data) {
          var ok = !!response.ok && !!data && !!data.return && Number(data.return.status) === 200;
          return { ok: ok, data: data, status: response.status };
        }, function () {
          return { ok: false, status: response.status };
        });
      }).catch(function (error) {
        return { ok: false, error: error };
      });
    }

    return Promise.resolve({ ok: false, skipped: "unknown-provider" });
  }

  function notifyOfficeSms(info, pending) {
    if (pending && pending.smsAttempted) {
      return Promise.resolve({ ok: !!pending.smsSent, skipped: "already-attempted" });
    }
    return sendOfficeSms(info).then(function (result) {
      if (pending) {
        pending.smsAttempted = true;
        pending.smsSent = !!result.ok;
        savePending(pending);
      }
      return result;
    });
  }

  /* ---------- پرداخت ---------- */

  function startPayment() {
    if (!payBtn) return;
    if (!currentRows.length) {
      setPayStatus("ابتدا فرم درخواست مشاوره را ثبت کنید.", "error");
      return;
    }
    if (!validateForm()) {
      if (resultSection) resultSection.hidden = true;
      showStepFormFocus();
      return;
    }
    setPayStatus("", "");
    payBtn.disabled = true;
    payBtn.textContent = "در حال اتصال به درگاه…";

    var name = trimText(nameInput.value);
    var subject = trimText(subjectInput.value);
    var orderId = "VK-" + Date.now();
    var pending = {
      rows: currentRows.slice(),
      name: name,
      subject: subject,
      orderId: orderId,
      amountRial: paymentAmountRial,
      createdAt: Date.now()
    };
    savePending(pending);

    if (typeof window.fetch !== "function") {
      setPayButton("ورود به درگاه پرداخت", false, false);
      setPayStatus("مرورگر شما از اتصال به درگاه پرداخت پشتیبانی نمی‌کند؛ لطفاً با دفتر تماس بگیرید.", "error");
      return;
    }

    var callbackUrl = window.location.origin + window.location.pathname;
    var description = (
      (paymentConfig.paymentLabel || "مشاوره حقوقی") +
      " — " + name +
      " — " + subject
    ).slice(0, 100);

    window.fetch(paymentGatewayBase + "/v1/request", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        merchant: paymentMerchant,
        amount: paymentAmountRial,
        callbackUrl: callbackUrl,
        description: description,
        orderId: orderId
      })
    }).then(function (response) {
      return response.json();
    }).then(function (data) {
      if (data && Number(data.result) === 100 && data.trackId) {
        pending.trackId = String(data.trackId);
        savePending(pending);
        window.location.href = paymentGatewayBase + "/start/" + encodeURIComponent(data.trackId);
        return;
      }
      setPayButton("ورود به درگاه پرداخت", false, false);
      setPayStatus(
        "اتصال به درگاه پرداخت ممکن نشد" +
          (data && data.result != null ? " (کد " + faDigits(String(data.result)) + ")" : "") +
          "؛ لطفاً دوباره تلاش کنید.",
        "error"
      );
    }).catch(function () {
      setPayButton("ورود به درگاه پرداخت", false, false);
      setPayStatus("ارتباط با درگاه پرداخت برقرار نشد؛ اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "error");
    });
  }

  function showSuccess(options) {
    var ref = options.ref ? String(options.ref) : "";
    var paymentInfo = (paymentTestMode ? "پرداخت آزمایشی" : "پرداخت‌شده") +
      (ref ? " — کد پیگیری: " + faDigits(ref) : "");
    var displayRows = (options.rows || []).slice().concat([["وضعیت پرداخت", paymentInfo]]);
    renderRows(displayRows);
    if (payBtn) payBtn.hidden = true;
    if (editBtn) editBtn.hidden = true;
    if (resultSection) resultSection.hidden = false;
    showResultSection();

    var baseMessage = (paymentTestMode
      ? "پرداخت آزمایشی با موفقیت انجام شد"
      : "پرداخت با موفقیت انجام شد") +
      (ref ? "؛ کد پیگیری: " + faDigits(ref) : "") +
      ".";
    var initialMessage = baseMessage + " درخواست شما ثبت شد و اطلاع‌رسانی به دفتر در حال انجام است…";
    setPayStatus(initialMessage, "success");

    notifyOfficeSms({
      name: options.name,
      subject: options.subject,
      trackId: options.trackId,
      ref: ref
    }, options.pending).then(function (smsResult) {
      if (options.pending && !options.pending.paid) {
        options.pending.paid = true;
        if (ref) options.pending.refNumber = ref;
        options.pending.trackId = options.trackId ? String(options.trackId) : "";
        savePending(options.pending);
      }
      if (smsResult && smsResult.ok) {
        setPayStatus(
          baseMessage + " درخواست شما ثبت و از طریق پیامک به دفتر اطلاع داده شد. روز و ساعت مشاوره را وکیل تعیین می‌کند.",
          "success"
        );
      } else {
        setPayStatus(
          baseMessage + " درخواست شما ثبت شد. روز و ساعت مشاوره را وکیل تعیین می‌کند.",
          "success"
        );
      }
    });
  }

  function highlightEditForm() {
    if (resultSection) resultSection.hidden = true;
    showStepFormFocus();
  }

  function showStepFormFocus() {
    try {
      form.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    } catch (error) {
      form.scrollIntoView();
    }
    try {
      nameInput.focus();
    } catch (error) {
      /* تمرکز اختیاری است. */
    }
  }

  function markPaid(pending, trackId, ref) {
    if (!pending) return;
    pending.paid = true;
    pending.trackId = String(trackId);
    if (ref) pending.refNumber = String(ref);
    savePending(pending);
  }

  function handlePaymentReturn() {
    if (!window.URLSearchParams) return false;
    var params;
    try {
      params = new URLSearchParams(window.location.search || "");
    } catch (error) {
      return false;
    }
    var trackId = params.get("trackId");
    if (!trackId) return false;

    var pending = readPending();
    var baseRows = (pending && pending.rows && pending.rows.length)
      ? pending.rows.slice()
      : [["مبلغ مشاوره", paymentLabel]];
    if (!pending) {
      pending = {
        rows: baseRows.slice(),
        name: "",
        subject: "",
        trackId: String(trackId),
        createdAt: Date.now()
      };
      savePending(pending);
    }

    if (pending.paid && String(pending.trackId || "") === String(trackId)) {
      currentRows = baseRows;
      showSuccess({
        rows: baseRows,
        name: pending.name || "",
        subject: pending.subject || "",
        trackId: trackId,
        ref: pending.refNumber || "",
        pending: pending
      });
      return true;
    }

    currentRows = baseRows;
    renderRows(baseRows);
    showResultSection();
    setPayButton("در حال بررسی پرداخت…", true, false);
    setPayStatus("در حال بررسی نتیجه‌ی پرداخت…", "");

    if (typeof window.fetch !== "function") {
      setPayButton("ورود به درگاه پرداخت", false, false);
      setPayStatus("نتیجه‌ی پرداخت مشخص نشد؛ با دفتر تماس بگیرید.", "error");
      return true;
    }

    window.fetch(paymentGatewayBase + "/v1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ merchant: paymentMerchant, trackId: trackId })
    }).then(function (response) {
      return response.json();
    }).then(function (data) {
      var code = data && Number(data.result);
      if (code === 100 || code === 101) {
        var ref = data.refNumber || data.refnumber || (pending && pending.refNumber) || "";
        markPaid(pending, trackId, ref);
        showSuccess({
          rows: baseRows,
          name: pending ? pending.name : "",
          subject: pending ? pending.subject : "",
          trackId: trackId,
          ref: ref,
          pending: pending
        });
      } else {
        setPayButton("ورود به درگاه پرداخت", false, false);
        setPayStatus("پرداخت ناموفق بود یا لغو شد؛ می‌توانید دوباره تلاش کنید.", "error");
      }
    }).catch(function () {
      setPayButton("ورود به درگاه پرداخت", false, false);
      setPayStatus(
        "نتیجه‌ی پرداخت مشخص نشد؛ اگر مبلغی از حساب شما کسر شده، دوباره پرداخت نکنید و با دفتر تماس بگیرید.",
        "error"
      );
    });
    return true;
  }

  /* ---------- رویدادها ---------- */

  nameInput.addEventListener("input", function () {
    if (nameInput.getAttribute("aria-invalid") === "true") validateName();
  });
  subjectInput.addEventListener("input", function () {
    if (subjectInput.getAttribute("aria-invalid") === "true") validateSubject();
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (!validateForm()) return;
    renderResult();
  });

  if (payBtn) {
    payBtn.addEventListener("click", startPayment);
  }

  if (editBtn) {
    editBtn.addEventListener("click", highlightEditForm);
  }

  /* ---------- پیش‌پر کردن موضوع از نشانی صفحه (?type=...) ---------- */

  (function presetSubject() {
    if (!window.URLSearchParams || subjectInput.value.trim()) return;
    var params;
    try {
      params = new URLSearchParams(window.location.search || "");
    } catch (error) {
      return;
    }
    var raw = String(params.get("type") || "").trim().toLowerCase();
    if (!raw) return;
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
    var key = aliases[raw] || raw;
    var titles = {
      khanevadeh: "خانواده (طلاق، مهریه، نفقه، حضانت)",
      keifari: "کیفری",
      hoghoghi: "حقوقی و قراردادها",
      melki: "ملکی و ثبتی",
      tejarat: "تجاری و شرکت‌ها",
      ers: "ارث و وصیت",
      kar: "کار و تأمین اجتماعی",
      ejra: "اجرای احکام",
      edari: "اداری و دیوان عدالت",
      maliyat: "مالیاتی",
      tajdidnazar: "واخواهی، تجدیدنظر و فرجام",
      other: "سایر موضوع‌ها"
    };
    if (titles[key]) subjectInput.value = titles[key];
  })();

  handlePaymentReturn();
})();
