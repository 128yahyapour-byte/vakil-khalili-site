/* رزرو نوبت مشاوره — انتخاب روز و ساعت از زمان‌های خالی دفتر، ثبت نوبت روی سرور،
   پرداخت اختیاری از درگاه زیبال (assets/js/payment-config.js) و بخش «نوبت‌های من». */
(function () {
  "use strict";

  var doc = document;
  var form = doc.getElementById("nobat-form");
  if (!form) return;

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

  var nameInput = doc.getElementById("nobat-name");
  var phoneInput = doc.getElementById("nobat-phone");
  var daysSelect = doc.getElementById("nobat-days");
  var timesBox = doc.getElementById("nobat-times");
  var timesStatus = doc.getElementById("nobat-times-status");
  var subjectInput = doc.getElementById("nobat-subject");
  var nameError = doc.getElementById("nobat-name-error");
  var phoneError = doc.getElementById("nobat-phone-error");
  var daysError = doc.getElementById("nobat-days-error");
  var timesError = doc.getElementById("nobat-times-error");
  var subjectError = doc.getElementById("nobat-subject-error");
  var submitBtn = doc.getElementById("nobat-submit");

  var resultSection = doc.getElementById("nobat-result");
  var summaryBox = doc.getElementById("nobat-summary");
  var editBtn = doc.getElementById("nobat-edit");
  var payBtn = doc.getElementById("nobat-pay-btn");
  var payAmountEl = doc.getElementById("nobat-pay-amount");
  var payStatus = doc.getElementById("nobat-pay-status");
  var payTestNote = doc.getElementById("nobat-pay-test");

  var minePhone = doc.getElementById("nobat-mine-phone");
  var mineBtn = doc.getElementById("nobat-mine-btn");
  var mineStatus = doc.getElementById("nobat-mine-status");
  var mineList = doc.getElementById("nobat-mine-list");

  if (!nameInput || !phoneInput || !subjectInput || !daysSelect || !timesBox) return;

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

  function latinDigits(text) {
    var fa = "۰۱۲۳۴۵۶۷۸۹";
    var ar = "٠١٢٣٤٥٦٧٨٩";
    return String(text == null ? "" : text).replace(/[۰-۹٠-٩]/g, function (ch) {
      var i = fa.indexOf(ch);
      if (i < 0) i = ar.indexOf(ch);
      return i < 0 ? ch : String(i);
    });
  }

  function trimText(value) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  }

  function normalizePhone(value) {
    var raw = latinDigits(value).replace(/[\s\-()]/g, "");
    if (raw.indexOf("+98") === 0) raw = "0" + raw.slice(3);
    else if (raw.indexOf("0098") === 0) raw = "0" + raw.slice(4);
    else if (raw.indexOf("98") === 0 && raw.length === 12) raw = "0" + raw.slice(2);
    return /^09\d{9}$/.test(raw) ? raw : "";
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
  var currentBooking = null; /* {code, phone, dateLabel, time, statusLabel} */
  var chosen = { time: "" };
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

  function validatePhone() {
    var value = normalizePhone(phoneInput.value);
    var message = value ? "" : "شماره‌ی موبایل معتبر وارد کنید (مثلاً ۰۹۱۵۱۱۹۵۱۹۷).";
    setInputError(phoneInput, phoneError, message);
    return !message;
  }

  function validateSubject() {
    var value = subjectInput.value.trim();
    var message = value.length < 3 ? "موضوع پرونده را بنویسید." : "";
    setInputError(subjectInput, subjectError, message);
    return !message;
  }

  function currentSlotChosen() {
    var value = String(daysSelect.value || "");
    if (!value || !chosen.time) return null;
    var parts = value.split("-");
    if (parts.length !== 3) return null;
    return { jy: Number(parts[0]), jm: Number(parts[1]), jd: Number(parts[2]), time: chosen.time };
  }

  function validateSlot() {
    var picked = currentSlotChosen();
    if (picked) {
      setInputError(daysSelect, daysError, "");
      if (timesError) {
        timesError.textContent = "";
        timesError.hidden = true;
      }
      return picked;
    }
    if (!String(daysSelect.value)) {
      setInputError(daysSelect, daysError, "روز جلسه را انتخاب کنید.");
      if (timesError) {
        timesError.textContent = "";
        timesError.hidden = true;
      }
    } else {
      setInputError(daysSelect, daysError, "");
      if (timesError) {
        timesError.textContent = "ساعت جلسه را از گزینه‌های بالا انتخاب کنید.";
        timesError.hidden = false;
      }
    }
    return null;
  }

  function validateForm() {
    var nameOk = validateName();
    var phoneOk = validatePhone();
    var subjectOk = validateSubject();
    var picked = validateSlot();
    var firstInvalid = !nameOk ? nameInput : (!phoneOk ? phoneInput : (!picked ? (String(daysSelect.value) ? timesBox : daysSelect) : (!subjectOk ? subjectInput : null)));
    if (firstInvalid && typeof firstInvalid.focus === "function") {
      try {
        firstInvalid.focus();
      } catch (error) {
        /* تمرکز اختیاری است. */
      }
    }
    return !!(nameOk && phoneOk && subjectOk && picked);
  }

  /* ---------- دریافت روزها و ساعت‌های خالی از سرور ---------- */

  function api(url, options) {
    if (typeof window.fetch !== "function") {
      return Promise.reject(new Error("no-fetch"));
    }
    return window.fetch(url, options);
  }

  function loadDays() {
    if (timesStatus) timesStatus.textContent = "در حال دریافت روزهای کاری…";
    api("/api/nobat/days", { headers: { "Accept": "application/json" } })
      .then(function (response) {
        return response.json();
      })
      .then(function (data) {
        clear(daysSelect);
        var days = (data && data.days) || [];
        if (!days.length) {
          daysSelect.appendChild(new Option("زمانی برای نوبت‌دهی موجود نیست", ""));
          daysSelect.disabled = true;
          if (timesStatus) timesStatus.textContent = "در حال حاضر روز کاری برای نوبت‌دهی موجود نیست.";
          return;
        }
        daysSelect.disabled = false;
        daysSelect.appendChild(new Option("یک روز انتخاب کنید", ""));
        days.forEach(function (day) {
          daysSelect.appendChild(new Option(day.label || "", day.jy + "-" + day.jm + "-" + day.jd));
        });
        if (timesStatus) timesStatus.textContent = "روز مورد نظر را انتخاب کنید تا ساعت‌های خالی نمایش داده شود.";
      })
      .catch(function () {
        if (timesStatus) timesStatus.textContent = "دریافت روزهای کاری ممکن نشد؛ اتصال اینترنت را بررسی کنید.";
      });
  }

  function loadSlots() {
    var value = String(daysSelect.value || "");
    clear(timesBox);
    chosen.time = "";
    if (timesError) {
      timesError.textContent = "";
      timesError.hidden = true;
    }
    if (!value) {
      if (timesStatus) timesStatus.textContent = "روز مورد نظر را انتخاب کنید تا ساعت‌های خالی نمایش داده شود.";
      return;
    }
    var parts = value.split("-");
    if (timesStatus) timesStatus.textContent = "در حال دریافت ساعت‌های خالی…";
    api("/api/nobat/slots?jy=" + encodeURIComponent(parts[0]) + "&jm=" + encodeURIComponent(parts[1]) + "&jd=" + encodeURIComponent(parts[2]), {
      headers: { "Accept": "application/json" }
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (data) {
        if (!data || !data.open) {
          if (timesStatus) timesStatus.textContent = (data && data.reason) || "این روز پذیرش ندارد.";
          return;
        }
        var slots = data.slots || [];
        if (!slots.length) {
          if (timesStatus) timesStatus.textContent = "برای این روز ساعت خالی مانده است؛ روز دیگری را انتخاب کنید.";
          return;
        }
        if (timesStatus) timesStatus.textContent = "یک ساعت را انتخاب کنید:";
        slots.forEach(function (time) {
          var chip = el("button", "vk-nobat__slot", faDigits(time));
          chip.type = "button";
          chip.setAttribute("aria-pressed", "false");
          chip.addEventListener("click", function () {
            chosen.time = time;
            var chips = timesBox.querySelectorAll(".vk-nobat__slot");
            for (var i = 0; i < chips.length; i += 1) {
              chips[i].classList.remove("is-selected");
              chips[i].setAttribute("aria-pressed", "false");
            }
            chip.classList.add("is-selected");
            chip.setAttribute("aria-pressed", "true");
            if (timesError) {
              timesError.textContent = "";
              timesError.hidden = true;
            }
            if (timesStatus) timesStatus.textContent = "ساعت انتخاب‌شده: " + faDigits(time);
          });
          timesBox.appendChild(chip);
        });
      })
      .catch(function () {
        if (timesStatus) timesStatus.textContent = "دریافت ساعت‌های خالی ممکن نشد؛ دوباره تلاش کنید.";
      });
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
    setPayButton("پرداخت هزینه (اختیاری)", false, false);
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
      ["شماره‌ی تماس", faDigits(normalizePhone(phoneInput.value))],
      ["روز جلسه", currentBooking ? currentBooking.dateLabel : ""],
      ["ساعت جلسه", currentBooking ? faDigits(currentBooking.time) : faDigits(chosen.time)],
      ["کد نوبت", currentBooking ? faDigits(currentBooking.code) : "—"],
      ["وضعیت نوبت", currentBooking ? currentBooking.statusLabel : ""],
      ["موضوع پرونده", subject]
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

  /* ---------- پیامک اطلاع‌رسانی به دفتر (در صورت تنظیم) ---------- */

  function smsIsConfigured() {
    if (smsProvider === "webhook") return !!String(smsConfig.endpoint || "").trim();
    if (!String(smsConfig.apiKey || "").trim()) return false;
    if (smsProvider === "smsir") return !!String(smsConfig.lineNumber || "").trim();
    return smsProvider === "kavenegar";
  }

  function buildSmsText(info) {
    var template = String(
      smsConfig.messageTemplate ||
        "نوبت مشاوره جدید از سایت{test} — نام: {name} — موضوع: {subject} — کد نوبت: {ref}"
    );
    var text = template
      .replace(/\{name\}/g, function () { return trimText(info.name).slice(0, 60) || "—"; })
      .replace(/\{subject\}/g, function () { return trimText(info.subject).slice(0, 120) || "—"; })
      .replace(/\{ref\}/g, function () { return info.ref ? String(info.ref) : "—"; })
      .replace(/\{test\}/g, function () { return paymentTestMode ? " (آزمایشی)" : ""; });
    return text.slice(0, 300);
  }

  function sendOfficeSms(info) {
    if (!smsIsConfigured()) {
      return Promise.resolve({ ok: false, skipped: "not-configured" });
    }
    var text = buildSmsText(info);
    var apiKey = String(smsConfig.apiKey || "").trim();

    if (smsProvider === "webhook") {
      return api(String(smsConfig.endpoint || "").trim(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          name: trimText(info.name),
          subject: trimText(info.subject),
          message: text,
          code: info.ref ? String(info.ref) : "",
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
      return api("https://api.sms.ir/v1/send/bulk", {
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
      return api("https://api.kavenegar.com/v1/" + encodeURIComponent(apiKey) + "/sms/send.json", {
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

  /* ---------- ثبت نوبت روی سرور ---------- */

  function submitBooking() {
    if (!validateForm()) return;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "در حال ثبت نوبت…";
    }
    var picked = currentSlotChosen();
    api("/api/nobat/book", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        name: trimText(nameInput.value),
        phone: normalizePhone(phoneInput.value),
        subject: trimText(subjectInput.value),
        jy: picked.jy,
        jm: picked.jm,
        jd: picked.jd,
        time: picked.time
      })
    })
      .then(function (response) {
        return response.json().then(function (data) {
          return { status: response.status, data: data };
        }, function () {
          return { status: response.status, data: null };
        });
      })
      .then(function (result) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "ثبت نوبت";
        }
        var data = result.data;
        if (result.status === 200 && data && data.ok) {
          currentBooking = {
            code: data.code,
            phone: normalizePhone(phoneInput.value),
            dateLabel: data.dateLabel || "",
            time: data.time || chosen.time,
            statusLabel: data.statusLabel || "در انتظار تأیید دفتر"
          };
          var pending = {
            code: data.code,
            name: trimText(nameInput.value),
            subject: trimText(subjectInput.value),
            amountRial: paymentAmountRial,
            createdAt: Date.now()
          };
          savePending(pending);
          renderResult();
          notifyOfficeSms({ name: pending.name, subject: pending.subject, ref: data.code }, pending);
          return;
        }
        if (result.status === 409 && data && data.error === "conflict") {
          if (timesError) {
            timesError.textContent = data.message || "این زمان تازه رزرو شده است؛ ساعت دیگری انتخاب کنید.";
            timesError.hidden = false;
          }
          chosen.time = "";
          loadSlots();
          return;
        }
        var message = (data && data.message) || "ثبت نوبت ممکن نشد؛ دوباره تلاش کنید.";
        if (timesError) {
          timesError.textContent = message;
          timesError.hidden = false;
        }
      })
      .catch(function () {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "ثبت نوبت";
        }
        if (timesError) {
          timesError.textContent = "ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.";
          timesError.hidden = false;
        }
      });
  }

  /* ---------- پرداخت ---------- */

  function startPayment() {
    if (!payBtn) return;
    if (!currentBooking || !currentBooking.code) {
      setPayStatus("ابتدا نوبت را ثبت کنید تا بتوانید هزینه را بپردازید.", "error");
      return;
    }
    setPayStatus("", "");
    payBtn.disabled = true;
    payBtn.textContent = "در حال اتصال به درگاه…";

    var name = trimText(nameInput.value);
    var subject = trimText(subjectInput.value);
    var orderId = "NB-" + String(currentBooking.code || "").replace(/[^A-Z0-9]/gi, "");
    var pending = readPending() || {};
    pending.code = currentBooking.code;
    pending.rows = currentRows.slice();
    pending.name = name;
    pending.subject = subject;
    pending.orderId = orderId;
    pending.amountRial = paymentAmountRial;
    pending.createdAt = Date.now();
    savePending(pending);

    if (typeof window.fetch !== "function") {
      setPayButton("پرداخت هزینه (اختیاری)", false, false);
      setPayStatus("مرورگر شما از اتصال به درگاه پرداخت پشتیبانی نمی‌کند؛ لطفاً با دفتر تماس بگیرید.", "error");
      return;
    }

    var callbackUrl = window.location.origin + window.location.pathname;
    var description = (
      (paymentConfig.paymentLabel || "مشاوره حقوقی") +
      " — نوبت " + currentBooking.code +
      " — " + name
    ).slice(0, 100);

    api(paymentGatewayBase + "/v1/request", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        merchant: paymentMerchant,
        amount: paymentAmountRial,
        callbackUrl: callbackUrl,
        description: description,
        orderId: orderId
      })
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (data) {
        if (data && Number(data.result) === 100 && data.trackId) {
          pending.trackId = String(data.trackId);
          savePending(pending);
          window.location.href = paymentGatewayBase + "/start/" + encodeURIComponent(data.trackId);
          return;
        }
        setPayButton("پرداخت هزینه (اختیاری)", false, false);
        setPayStatus(
          "اتصال به درگاه پرداخت ممکن نشد" +
            (data && data.result != null ? " (کد " + faDigits(String(data.result)) + ")" : "") +
            "؛ لطفاً دوباره تلاش کنید.",
          "error"
        );
      })
      .catch(function () {
        setPayButton("پرداخت هزینه (اختیاری)", false, false);
        setPayStatus("ارتباط با درگاه پرداخت برقرار نشد؛ اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "error");
      });
  }

  function registerPaymentOnServer(code, trackId) {
    if (!code || !trackId) return Promise.resolve({ ok: false, skipped: "no-code" });
    return api("/api/nobat/pay/" + encodeURIComponent(code), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ trackId: String(trackId) })
    })
      .then(function (response) {
        return response.json().then(function (data) {
          return { ok: !!response.ok && !!(data && data.ok), data: data, status: response.status };
        }, function () {
          return { ok: false, status: response.status };
        });
      })
      .catch(function () {
        return { ok: false, error: "network" };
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
    setPayStatus(baseMessage + " در حال ثبت پرداخت روی پرونده‌ی نوبت…", "success");

    registerPaymentOnServer(options.code, options.trackId).then(function (result) {
      var paidNote = baseMessage;
      if (result.ok) {
        paidNote += " پرداخت نوبت ثبت شد.";
      } else if (result.data && result.data.error === "verify_failed") {
        paidNote += " اما تأیید پرداخت در سرور انجام نشد؛ با دفتر تماس بگیرید.";
      } else {
        paidNote += " اما ثبت پرداخت روی پرونده‌ی نوبت ممکن نشد؛ کمی بعد وضعیت را در «نوبت‌های من» بررسی کنید.";
      }
      paidNote += " وضعیت نوبت شما در بخش «نوبت‌های من» قابل مشاهده است.";
      setPayStatus(paidNote, result.ok ? "success" : "error");
    });

    notifyOfficeSms({
      name: options.name,
      subject: options.subject,
      ref: options.code || ""
    }, options.pending);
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
        code: pending.code || "",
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
      setPayButton("پرداخت هزینه (اختیاری)", false, false);
      setPayStatus("نتیجه‌ی پرداخت مشخص نشد؛ با دفتر تماس بگیرید.", "error");
      return true;
    }

    api(paymentGatewayBase + "/v1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ merchant: paymentMerchant, trackId: trackId })
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (data) {
        var code = data && Number(data.result);
        if (code === 100 || code === 101) {
          var ref = data.refNumber || data.refnumber || (pending && pending.refNumber) || "";
          markPaid(pending, trackId, ref);
          showSuccess({
            rows: baseRows,
            name: pending ? pending.name : "",
            subject: pending ? pending.subject : "",
            code: pending ? pending.code || "" : "",
            trackId: trackId,
            ref: ref,
            pending: pending
          });
        } else {
          setPayButton("پرداخت هزینه (اختیاری)", false, false);
          setPayStatus("پرداخت ناموفق بود یا لغو شد؛ می‌توانید دوباره تلاش کنید.", "error");
        }
      })
      .catch(function () {
        setPayButton("پرداخت هزینه (اختیاری)", false, false);
        setPayStatus(
          "نتیجه‌ی پرداخت مشخص نشد؛ اگر مبلغی از حساب شما کسر شده، دوباره پرداخت نکنید و با دفتر تماس بگیرید.",
          "error"
        );
      });
    return true;
  }

  /* ---------- نوبت‌های من ---------- */

  var STATUS_LABELS = {
    pending: "در انتظار تأیید دفتر",
    approved: "تأییدشده",
    canceled: "لغوشده"
  };

  function setMineStatus(message, type) {
    if (!mineStatus) return;
    mineStatus.textContent = message || "";
    mineStatus.hidden = !message;
    mineStatus.classList.toggle("is-success", type === "success");
    mineStatus.classList.toggle("is-error", type === "error");
  }

  function renderMine(bookings) {
    if (!mineList) return;
    clear(mineList);
    if (!bookings.length) {
      mineList.appendChild(el("p", "vk-nobat__mine-empty", "با این شماره نوبتی ثبت نشده است."));
      return;
    }
    bookings.forEach(function (row) {
      var item = el("article", "vk-nobat__mine-item" + (row.reminderDue ? " is-reminder" : ""));
      var head = el("p", "vk-nobat__mine-head");
      head.appendChild(el("strong", "", "کد نوبت: " + faDigits(row.code || "")));
      head.appendChild(el("span", "vk-nobat__mine-badge is-" + (row.status || "pending"), row.statusLabel || STATUS_LABELS[row.status] || ""));
      item.appendChild(head);
      item.appendChild(el("p", "vk-nobat__mine-meta",
        (row.dateLabel || "") + " — ساعت " + faDigits(row.time || "") +
        (row.payment && row.payment.status === "paid" ? " — پرداخت‌شده" : " — پرداخت نشده (اختیاری)")));
      if (row.subject) {
        item.appendChild(el("p", "vk-nobat__mine-subject", row.subject));
      }
      if (row.reminderNote) {
        item.appendChild(el("p", "vk-nobat__mine-reminder", row.reminderNote));
      }
      mineList.appendChild(item);
    });
  }

  function loadMine() {
    if (!mineBtn) return;
    var phone = normalizePhone(minePhone ? minePhone.value : "");
    if (!phone) {
      setMineStatus("شماره‌ی موبایل معتبر وارد کنید (مثلاً ۰۹۱۵۱۱۹۵۱۹۷).", "error");
      return;
    }
    setMineStatus("در حال دریافت نوبت‌ها…", "");
    if (mineList) clear(mineList);
    api("/api/nobat/my?phone=" + encodeURIComponent(phone), { headers: { "Accept": "application/json" } })
      .then(function (response) {
        return response.json();
      })
      .then(function (data) {
        var rows = (data && data.bookings) || [];
        if (!rows.length) {
          setMineStatus("با این شماره نوبتی ثبت نشده است.", "");
          return;
        }
        setMineStatus(faDigits(String(rows.length)) + " نوبت پیدا شد.", "success");
        renderMine(rows);
      })
      .catch(function () {
        setMineStatus("دریافت نوبت‌ها ممکن نشد؛ اتصال اینترنت را بررسی کنید.", "error");
      });
  }

  /* ---------- رویدادها ---------- */

  nameInput.addEventListener("input", function () {
    if (nameInput.getAttribute("aria-invalid") === "true") validateName();
  });
  phoneInput.addEventListener("input", function () {
    if (phoneInput.getAttribute("aria-invalid") === "true") validatePhone();
  });
  subjectInput.addEventListener("input", function () {
    if (subjectInput.getAttribute("aria-invalid") === "true") validateSubject();
  });

  daysSelect.addEventListener("change", loadSlots);

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    submitBooking();
  });

  if (payBtn) {
    payBtn.addEventListener("click", startPayment);
  }

  if (editBtn) {
    editBtn.addEventListener("click", highlightEditForm);
  }

  if (mineBtn) {
    mineBtn.addEventListener("click", loadMine);
  }
  if (minePhone) {
    minePhone.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        loadMine();
      }
    });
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

  loadDays();
  handlePaymentReturn();
})();
