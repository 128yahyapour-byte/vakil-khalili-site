/* قراردادساز مرحله‌ای — انتخاب قالب، فرم مرحله‌ای، پیش‌نمایش زنده، ذخیره‌ی پیش‌نویس روی سرور،
   خروجی Word و صفحه‌ی چاپ (PDF) و سفارش بازبینی تخصصی با پرداخت.
   همه‌ی داده‌ها با fetch به همان سرور سایت فرستاده می‌شود و شناسه‌ی دسترسی پیش‌نویس فقط در این مرورگر می‌ماند. */
(function () {
  "use strict";

  var doc = document;
  var templatesBox = doc.getElementById("contract-templates");
  if (!templatesBox) return;

  var STEPS = ["parties", "subject", "special"];
  var STEP_TITLES = {
    parties: "اطلاعات طرفین",
    subject: "موضوع قرارداد",
    special: "شروط اختصاصی",
  };
  var EMPTY = "………………";
  var STORAGE_KEY = "vk_contract_draft_v1";
  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var REVIEW_LABELS = {
    awaiting_payment: "در انتظار پرداخت",
    pending: "در انتظار تأیید پرداخت",
    paid: "پرداخت‌شده",
    canceled: "لغوشده",
    failed: "پرداخت ناموفق",
  };

  var builderSection = doc.getElementById("contract-builder-section");
  var reviewSection = doc.getElementById("contract-review-section");
  var templatesStatus = doc.getElementById("contract-templates-status");
  var templateTitle = doc.getElementById("contract-template-title");
  var templateDesc = doc.getElementById("contract-template-desc");
  var stepsNav = doc.getElementById("contract-steps");
  var previewBox = doc.getElementById("contract-preview");
  var statusNode = doc.getElementById("contract-status");
  var draftInfo = doc.getElementById("contract-draft-info");
  var queryBanner = doc.getElementById("contract-query-banner");
  var feeNote = doc.getElementById("contract-fee-note");
  var reviewForm = doc.getElementById("contract-review-form");
  var reviewSubmit = doc.getElementById("contract-review-submit");
  var reviewStatus = doc.getElementById("contract-review-status");
  var reviewResult = doc.getElementById("contract-review-result");
  var saveBtn = doc.getElementById("contract-save");
  var wordBtn = doc.getElementById("contract-word");
  var printBtn = doc.getElementById("contract-print");
  var resetBtn = doc.getElementById("contract-reset");
  var reviewName = doc.getElementById("contract-review-name");
  var reviewPhone = doc.getElementById("contract-review-phone");
  var reviewEmail = doc.getElementById("contract-review-email");
  var reviewNote = doc.getElementById("contract-review-note");
  var reviewNameError = doc.getElementById("contract-review-name-error");
  var reviewPhoneError = doc.getElementById("contract-review-phone-error");

  var state = {
    templates: [],
    reviewFeeIRR: 0,
    template: null,
    values: {},
    draft: null,
    step: "parties",
    busy: false,
  };

  /* ---------- ابزارهای کوچک ---------- */

  function el(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null && text !== "") node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function faNum(value) {
    try {
      return Number(value).toLocaleString("fa-IR");
    } catch (error) {
      return String(value);
    }
  }

  function moneyIRR(amount) {
    return faNum(amount || 0) + " ریال";
  }

  function latinDigits(text) {
    var fa = "۰۱۲۳۴۵۶۷۸۹";
    var ar = "٠١٢٣٤٥٦٧٨٩";
    return String(text == null ? "" : text).replace(/[۰-۹٠-٩]/g, function (ch) {
      var index = fa.indexOf(ch);
      if (index < 0) index = ar.indexOf(ch);
      return index < 0 ? ch : String(index);
    });
  }

  function normalizePhone(value) {
    var raw = latinDigits(value).replace(/[\s\-()]/g, "");
    if (raw.indexOf("+98") === 0) raw = "0" + raw.slice(3);
    else if (raw.indexOf("0098") === 0) raw = "0" + raw.slice(4);
    else if (raw.indexOf("98") === 0 && raw.length === 12) raw = "0" + raw.slice(2);
    return /^09\d{9}$/.test(raw) ? raw : "";
  }

  function storageGet() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.code !== "string" || typeof parsed.token !== "string") return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function storageSave(draft) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ code: draft.code, token: draft.token }));
    } catch (error) {
      /* اگر مرورگر اجازه ندهد، پیش‌نویس تا پایان همین صفحه در حافظه می‌ماند */
    }
  }

  function storageClear() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* نادیده */
    }
  }

  function setStatus(message, isError) {
    if (!statusNode) return;
    statusNode.textContent = message || "";
    statusNode.style.color = isError ? "var(--vk-seal)" : "";
  }

  function setReviewStatus(message, isError) {
    if (!reviewStatus) return;
    reviewStatus.textContent = message || "";
    reviewStatus.style.color = isError ? "var(--vk-seal)" : "";
  }

  /* ---------- قالب و فیلدها ---------- */

  function fieldsOf() {
    return state.template && Array.isArray(state.template.fields) ? state.template.fields : [];
  }

  function fieldById(id) {
    var fields = fieldsOf();
    for (var i = 0; i < fields.length; i += 1) if (fields[i].id === id) return fields[i];
    return null;
  }

  function stepFields(step) {
    return fieldsOf().filter(function (field) {
      return field.step === step;
    });
  }

  function availableSteps() {
    var steps = STEPS.filter(function (step) {
      return stepFields(step).length > 0;
    });
    return steps.length ? steps : ["parties"];
  }

  function valueText(field, values) {
    if (field.type === "checkbox") return values[field.id] ? "بله" : "خیر";
    var raw = values[field.id] == null ? "" : String(values[field.id]).trim();
    return raw || EMPTY;
  }

  function fillPlaceholders(text, fields, values) {
    return String(text || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, function (all, id) {
      var found = null;
      for (var i = 0; i < fields.length; i += 1) {
        if (fields[i].id === id) {
          found = fields[i];
          break;
        }
      }
      if (!found) return EMPTY;
      return valueText(found, values);
    });
  }

  function renderClient(template, values) {
    var fields = template.fields || [];
    var groups = STEPS.map(function (step) {
      var rows = fields
        .filter(function (field) {
          return field.step === step;
        })
        .map(function (field) {
          return { id: field.id, label: field.label, type: field.type, value: valueText(field, values) };
        })
        .filter(function (row) {
          return row.type === "checkbox" || row.value !== EMPTY;
        });
      return { step: step, title: STEP_TITLES[step], rows: rows };
    }).filter(function (group) {
      return group.rows.length > 0;
    });
    return {
      title: template.title || "",
      intro: fillPlaceholders(template.intro || "", fields, values).trim(),
      groups: groups,
      clauses: (template.clauses || []).map(function (clause) {
        return {
          id: clause.id,
          title: clause.title,
          text: fillPlaceholders(clause.text, fields, values).trim(),
        };
      }),
    };
  }

  /* ---------- انتخاب قالب ---------- */

  function renderTemplates() {
    clear(templatesBox);
    if (!state.templates.length) {
      templatesStatus.hidden = false;
      templatesStatus.textContent = "هنوز قالبی برای قراردادساز در پنل مدیریت تعریف نشده است؛ به‌زودی قالب‌های قرارداد اضافه می‌شوند.";
      return;
    }
    templatesStatus.hidden = true;
    state.templates.forEach(function (template) {
      var card = el("li", "vk-contract-template");
      if (state.template && state.template.id === template.id) card.className += " is-active";
      card.appendChild(el("p", "vk-contract-template__title", template.title));
      if (template.description) card.appendChild(el("p", "vk-contract-template__desc", template.description));
      var meta = el(
        "p",
        "vk-contract-template__meta",
        faNum((template.fields || []).length) + " فیلد — " + faNum((template.clauses || []).length) + " بند"
      );
      card.appendChild(meta);
      var button = el("button", "vk-btn vk-btn--gold", state.template && state.template.id === template.id ? "ادامه‌ی همین قالب" : "انتخاب و شروع");
      button.type = "button";
      button.addEventListener("click", function () {
        selectTemplate(template, { values: {}, draft: null });
        setStatus("قالب «" + template.title + "» انتخاب شد. اطلاعات را مرحله‌به‌مرحله وارد کنید.");
      });
      card.appendChild(button);
      templatesBox.appendChild(card);
    });
  }

  function selectTemplate(template, options) {
    options = options || {};
    state.template = template;
    state.values = options.values && typeof options.values === "object" ? Object.assign({}, options.values) : {};
    state.draft = options.draft || null;
    state.step = availableSteps()[0];
    builderSection.hidden = false;
    renderTemplates();
    renderBuilder();
    renderPreview();
    updateReviewArea();
    if (state.draft) {
      draftInfo.textContent = "پیش‌نویس بازیابی‌شده — کد سند: " + state.draft.code;
    } else {
      draftInfo.textContent = "برای دریافت خروجی Word یا PDF و سفارش بازبینی، ابتدا پیش‌نویس را ذخیره کنید.";
    }
  }

  /* ---------- فرم مرحله‌ای ---------- */

  function renderBuilder() {
    var template = state.template;
    if (!template) return;
    templateTitle.textContent = template.title || "";
    templateDesc.textContent = template.description || "";
    renderSteps();
    STEPS.forEach(function (step) {
      var box = doc.getElementById("contract-step-" + step);
      if (!box) return;
      clear(box);
      var fields = stepFields(step);
      if (!fields.length) return;
      box.appendChild(el("h3", "vk-contract-step__heading", STEP_TITLES[step]));
      if (step === "parties") {
        box.appendChild(el("p", "vk-contract-step__hint", "نام، نشانی و مشخصات طرفین قرارداد را وارد کنید؛ فیلدهای ستاره‌دار الزامی‌اند."));
      } else if (step === "subject") {
        box.appendChild(el("p", "vk-contract-step__hint", "موضوع، مورد معامله و جزئیات اصلی قرارداد را وارد کنید."));
      } else {
        box.appendChild(el("p", "vk-contract-step__hint", "هر شرط یا توافق دیگری که می‌خواهید در قرارداد بیاید در این بخش بنویسید."));
      }
      fields.forEach(function (field) {
        box.appendChild(buildField(field));
      });
      var nav = el("div", "vk-contract-step__nav");
      box.appendChild(nav);
    });
    showStep(state.step);
  }

  function renderSteps() {
    clear(stepsNav);
    var steps = availableSteps();
    steps.forEach(function (step, index) {
      var button = el("button", "vk-contract-step-btn", faNum(index + 1) + ". " + STEP_TITLES[step]);
      button.type = "button";
      button.setAttribute("data-step", step);
      button.addEventListener("click", function () {
        showStep(step);
      });
      stepsNav.appendChild(button);
    });
  }

  function showStep(step) {
    var steps = availableSteps();
    if (steps.indexOf(step) === -1) step = steps[0];
    state.step = step;
    STEPS.forEach(function (name) {
      var box = doc.getElementById("contract-step-" + name);
      if (box) box.hidden = name !== step;
    });
    var buttons = stepsNav.querySelectorAll("[data-step]");
    for (var i = 0; i < buttons.length; i += 1) {
      var current = buttons[i].getAttribute("data-step") === step;
      if (current) buttons[i].setAttribute("aria-current", "step");
      else buttons[i].setAttribute("aria-current", "false");
    }
    var index = steps.indexOf(step);
    var prev = doc.getElementById("contract-prev-" + step);
    var next = doc.getElementById("contract-next-" + step);
    if (prev) prev.disabled = index === 0;
    if (next) next.disabled = index === steps.length - 1;
  }

  function buildField(field) {
    var wrapper = el("div", field.type === "textarea" ? "vk-field vk-field--full" : "vk-field");
    var inputId = "cf-" + field.id;

    if (field.type === "checkbox") {
      var label = el("label", "vk-contract-field--check");
      label.setAttribute("for", inputId);
      var check = doc.createElement("input");
      check.type = "checkbox";
      check.id = inputId;
      check.checked = !!state.values[field.id];
      check.addEventListener("change", function () {
        state.values[field.id] = check.checked;
        clearFieldError(field.id);
        renderPreview();
      });
      label.appendChild(check);
      label.appendChild(doc.createTextNode(field.label));
      wrapper.appendChild(label);
    } else {
      var labelNode = el("label", "", field.label + (field.required ? " *" : ""));
      labelNode.setAttribute("for", inputId);
      wrapper.appendChild(labelNode);
      var control;
      if (field.type === "textarea") {
        control = doc.createElement("textarea");
        control.rows = 4;
      } else if (field.type === "select") {
        control = doc.createElement("select");
        var empty = doc.createElement("option");
        empty.value = "";
        empty.textContent = "— انتخاب کنید —";
        control.appendChild(empty);
        (field.options || []).forEach(function (option) {
          var opt = doc.createElement("option");
          opt.value = option;
          opt.textContent = option;
          control.appendChild(opt);
        });
      } else {
        control = doc.createElement("input");
        control.type = "text";
        if (field.type === "number") {
          control.setAttribute("inputmode", "numeric");
          control.setAttribute("dir", "ltr");
        }
      }
      control.className = "vk-filter__input";
      control.id = inputId;
      if (field.placeholder) control.placeholder = field.placeholder;
      control.value = state.values[field.id] == null ? "" : String(state.values[field.id]);
      var onChange = function () {
        state.values[field.id] = control.value;
        clearFieldError(field.id);
        renderPreview();
      };
      control.addEventListener("input", onChange);
      control.addEventListener("change", onChange);
      wrapper.appendChild(control);
    }

    if (field.hint) wrapper.appendChild(el("p", "vk-field__help", field.hint));
    var error = el("p", "vk-field__error", "");
    error.id = inputId + "-error";
    error.hidden = true;
    wrapper.appendChild(error);

    var nav = el("div", "vk-contract-step__nav");
    var steps = availableSteps();
    var index = steps.indexOf(field.step);
    var prev = el("button", "vk-btn vk-btn--ghost", "مرحله‌ی قبل");
    prev.type = "button";
    prev.id = "contract-prev-" + field.step;
    prev.addEventListener("click", function () {
      if (index > 0) showStep(steps[index - 1]);
    });
    var next = el("button", "vk-btn vk-btn--gold", "مرحله‌ی بعد");
    next.type = "button";
    next.id = "contract-next-" + field.step;
    next.addEventListener("click", function () {
      if (index < steps.length - 1) showStep(steps[index + 1]);
    });
    nav.appendChild(prev);
    nav.appendChild(next);
    wrapper.appendChild(nav);
    if (field !== stepFields(field.step)[stepFields(field.step).length - 1]) nav.hidden = true;
    return wrapper;
  }

  function fieldErrorNode(id) {
    return doc.getElementById("cf-" + id + "-error");
  }

  function setFieldError(id, message) {
    var node = fieldErrorNode(id);
    if (!node) return;
    node.textContent = message || "";
    node.hidden = !message;
    var input = doc.getElementById("cf-" + id);
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
  }

  function clearFieldError(id) {
    setFieldError(id, "");
  }

  function clearAllErrors() {
    fieldsOf().forEach(function (field) {
      clearFieldError(field.id);
    });
  }

  function validateValues() {
    var errors = {};
    fieldsOf().forEach(function (field) {
      if (field.type === "checkbox") return;
      var text = state.values[field.id] == null ? "" : String(state.values[field.id]).trim();
      if (field.required && !text) {
        errors[field.id] = "تکمیل «" + field.label + "» الزامی است.";
        return;
      }
      if (!text) return;
      if (field.type === "number") {
        var number = latinDigits(text).replace(/[,٬\s]/g, "");
        if (!/^-?\d{1,18}$/.test(number)) errors[field.id] = "برای «" + field.label + "» عدد معتبر وارد کنید.";
      } else if (field.type === "select" && (field.options || []).indexOf(text) === -1) {
        errors[field.id] = "گزینه‌ی معتبر برای «" + field.label + "» انتخاب کنید.";
      }
    });
    return errors;
  }

  function applyErrors(errors) {
    clearAllErrors();
    var firstField = null;
    Object.keys(errors || {}).forEach(function (id) {
      setFieldError(id, errors[id]);
      if (!firstField) firstField = fieldById(id);
    });
    if (firstField) showStep(firstField.step);
    return !!firstField;
  }

  /* ---------- پیش‌نمایش زنده ---------- */

  function renderPreview() {
    clear(previewBox);
    if (!state.template) {
      previewBox.appendChild(el("p", "vk-contract-empty", "برای دیدن پیش‌نمایش، یک قالب قرارداد انتخاب کنید."));
      return;
    }
    var docModel = renderClient(state.template, state.values);
    previewBox.appendChild(el("p", "vk-contract-sheet__title", docModel.title || "قرارداد"));
    var metaText = state.draft ? "کد سند: " + state.draft.code : "پیش‌نمایش زنده — پیش‌نویس هنوز ذخیره نشده است";
    previewBox.appendChild(el("p", "vk-contract-sheet__meta", metaText));
    if (docModel.intro) {
      docModel.intro.split(/\n{2,}/).forEach(function (block) {
        if (block.trim()) previewBox.appendChild(el("p", "", block.trim()));
      });
    }
    docModel.groups.forEach(function (group) {
      previewBox.appendChild(el("h4", "", group.title));
      var list = doc.createElement("dl");
      group.rows.forEach(function (row) {
        list.appendChild(el("dt", "", row.label));
        list.appendChild(el("dd", "", row.value));
      });
      previewBox.appendChild(list);
    });
    docModel.clauses.forEach(function (clause) {
      var box = el("div", "vk-contract-sheet__clause");
      box.appendChild(el("h4", "", clause.title));
      clause.text.split(/\n{2,}/).forEach(function (block) {
        if (block.trim()) box.appendChild(el("p", "", block.trim()));
      });
      previewBox.appendChild(box);
    });
  }

  /* ---------- ذخیره‌ی پیش‌نویس و خروجی‌ها ---------- */

  async function apiJson(path, options) {
    options = options || {};
    var headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    var response;
    try {
      response = await fetch(path, {
        method: options.method || "GET",
        headers: headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        credentials: "same-origin",
      });
    } catch (error) {
      return { ok: false, status: 0, body: { message: "ارتباط با سرور برقرار نشد؛ اتصال خود را بررسی کنید." } };
    }
    var body = {};
    try {
      body = await response.json();
    } catch (error) {
      body = {};
    }
    return { ok: response.ok, status: response.status, body: body };
  }

  async function saveDraft() {
    if (state.busy || !state.template) return null;
    var errors = validateValues();
    if (Object.keys(errors).length) {
      applyErrors(errors);
      setStatus("برخی فیلدهای الزامی را کامل کنید.", true);
      return null;
    }
    clearAllErrors();
    state.busy = true;
    saveBtn.disabled = true;
    setStatus("در حال ذخیره‌ی پیش‌نویس…");
    var result;
    if (state.draft) {
      result = await apiJson("/api/contracts/drafts/" + encodeURIComponent(state.draft.code), {
        method: "PUT",
        body: { token: state.draft.token, values: state.values, templateId: state.template.id },
      });
    } else {
      result = await apiJson("/api/contracts/drafts", {
        method: "POST",
        body: { templateId: state.template.id, values: state.values },
      });
    }
    state.busy = false;
    saveBtn.disabled = false;

    if (result.ok && result.body && result.body.draft) {
      var draft = result.body.draft;
      if (!state.draft) {
        state.draft = { code: result.body.code, token: result.body.token };
        storageSave(state.draft);
      }
      state.values = draft.values || state.values;
      if (draft.template) state.template = draft.template;
      draftInfo.textContent = "کد سند: " + state.draft.code + " — پیش‌نویس ذخیره شد و در همین مرورگر بازیابی می‌شود.";
      renderPreview();
      updateReviewArea();
      setStatus("پیش‌نویس با کد " + state.draft.code + " ذخیره شد.");
      return state.draft;
    }

    if (result.status === 403) {
      storageClear();
      state.draft = null;
      updateReviewArea();
      setStatus("شناسه‌ی دسترسی پیش‌نویس معتبر نیست؛ دوباره ذخیره کنید.", true);
      return null;
    }
    if (result.body && result.body.errors) applyErrors(result.body.errors);
    setStatus((result.body && result.body.message) || "ذخیره‌ی پیش‌نویس ممکن نشد.", true);
    return null;
  }

  async function ensureDraft() {
    if (state.draft) return state.draft;
    return saveDraft();
  }

  async function downloadWord() {
    var draft = await ensureDraft();
    if (!draft) return;
    var url =
      "/api/contracts/drafts/" +
      encodeURIComponent(draft.code) +
      "/export?format=word&token=" +
      encodeURIComponent(draft.token);
    var link = doc.createElement("a");
    link.href = url;
    link.rel = "noopener";
    link.style.display = "none";
    doc.body.appendChild(link);
    link.click();
    doc.body.removeChild(link);
    setStatus("فایل Word با کد سند " + draft.code + " آماده‌ی دریافت است.");
  }

  async function openPrint() {
    var draft = await ensureDraft();
    if (!draft) return;
    var url = "/api/contracts/drafts/" + encodeURIComponent(draft.code) + "/print?token=" + encodeURIComponent(draft.token);
    var opened = null;
    try {
      opened = window.open(url, "_blank", "noopener");
    } catch (error) {
      opened = null;
    }
    if (!opened) {
      window.location.href = url;
      return;
    }
    setStatus("صفحه‌ی چاپ باز شد؛ با دکمه‌ی «چاپ / ذخیره به PDF» خروجی PDF بگیرید.");
  }

  function resetBuilder() {
    if (!state.template) return;
    if (state.draft && !window.confirm("با شروع دوباره، پیش‌نویس ذخیره‌شده از این مرورگر پاک می‌شود (کد سند: " + state.draft.code + "). ادامه می‌دهید؟")) {
      return;
    }
    storageClear();
    state.draft = null;
    state.values = {};
    clearAllErrors();
    renderBuilder();
    renderPreview();
    updateReviewArea();
    draftInfo.textContent = "برای دریافت خروجی Word یا PDF و سفارش بازبینی، ابتدا پیش‌نویس را ذخیره کنید.";
    setStatus("فرم برای قرارداد تازه آماده شد.");
  }

  /* ---------- سفارش بازبینی تخصصی ---------- */

  function updateReviewArea() {
    if (!reviewSection) return;
    reviewSection.hidden = !state.draft;
    if (feeNote) {
      if (state.reviewFeeIRR > 0) {
        feeNote.textContent = "هزینه‌ی بازبینی تخصصی: " + moneyIRR(state.reviewFeeIRR) + " — پس از ثبت سفارش به درگاه پرداخت هدایت می‌شوید (یا برای هماهنگی پرداخت با دفتر تماس می‌گیرید).";
      } else {
        feeNote.textContent = "هزینه‌ی بازبینی تخصصی هنوز در پنل مدیریت تعیین نشده است.";
      }
    }
    if (reviewSubmit) {
      reviewSubmit.disabled = !state.draft || !(state.reviewFeeIRR > 0);
    }
  }

  function showReviewResult(code, status, message) {
    if (!reviewResult) return;
    clear(reviewResult);
    reviewResult.hidden = false;
    reviewResult.appendChild(el("p", "", "کد سفارش بازبینی: " + code + " — وضعیت: " + (REVIEW_LABELS[status] || status || "—")));
    if (message) reviewResult.appendChild(el("p", "", message));
  }

  async function submitReview(event) {
    event.preventDefault();
    if (state.busy) return;
    if (reviewNameError) reviewNameError.hidden = true;
    if (reviewPhoneError) reviewPhoneError.hidden = true;

    var name = String(reviewName.value || "").replace(/\s+/g, " ").trim();
    var phone = normalizePhone(reviewPhone.value);
    var email = String(reviewEmail.value || "").trim();
    var note = String(reviewNote.value || "").trim();

    var invalid = false;
    if (name.length < 2) {
      if (reviewNameError) {
        reviewNameError.textContent = "نام و نام خانوادگی را کامل وارد کنید.";
        reviewNameError.hidden = false;
      }
      invalid = true;
    }
    if (!phone) {
      if (reviewPhoneError) {
        reviewPhoneError.textContent = "شماره‌ی موبایل معتبر وارد کنید (مثل ۰۹۱۵۱۲۳۴۵۶۷).";
        reviewPhoneError.hidden = false;
      }
      invalid = true;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setReviewStatus("نشانی ایمیل معتبر وارد کنید.", true);
      invalid = true;
    }
    if (invalid) return;

    setReviewStatus("در حال ثبت سفارش بازبینی…");
    var draft = await ensureDraft();
    if (!draft) {
      setReviewStatus("ابتدا پیش‌نویس را ذخیره کنید.", true);
      return;
    }

    state.busy = true;
    reviewSubmit.disabled = true;
    var result = await apiJson("/api/contracts/drafts/" + encodeURIComponent(draft.code) + "/review", {
      method: "POST",
      body: { token: draft.token, name: name, phone: phone, email: email, note: note },
    });
    state.busy = false;
    updateReviewArea();

    if (result.ok && result.body) {
      if (result.body.redirect) {
        setReviewStatus("در حال انتقال به درگاه پرداخت…");
        window.location.href = result.body.redirect;
        return;
      }
      setReviewStatus(result.body.message || "سفارش بازبینی ثبت شد.");
      showReviewResult(result.body.code, result.body.status, result.body.message || "");
      return;
    }
    if (result.body && result.body.review) {
      setReviewStatus(result.body.message || "سفارش بازبینی قبلاً ثبت شده است.", true);
      showReviewResult(result.body.review.code, result.body.review.status, result.body.message || "");
      return;
    }
    setReviewStatus((result.body && result.body.message) || "ثبت سفارش بازبینی ممکن نشد.", true);
  }

  async function showReviewQuery(code) {
    if (!queryBanner) return;
    queryBanner.hidden = false;
    queryBanner.textContent = "در حال بررسی وضعیت سفارش بازبینی " + code + "…";
    var result = await apiJson("/api/contracts/reviews/" + encodeURIComponent(code));
    if (!result.ok || !result.body || !result.body.review) {
      queryBanner.textContent = (result.body && result.body.message) || "سفارش بازبینی پیدا نشد.";
      return;
    }
    var review = result.body.review;
    var text = "وضعیت سفارش بازبینی " + review.code + ": " + (review.statusLabel || REVIEW_LABELS[review.status] || review.status);
    if (review.status === "paid") {
      text += " — پرداخت تأیید شد و دفتر قرارداد را بازبینی می‌کند.";
    } else if (review.status === "awaiting_payment" || review.status === "pending") {
      text += " — پس از تأیید پرداخت، بازبینی شروع می‌شود.";
    }
    queryBanner.textContent = text;
  }

  /* ---------- راه‌اندازی ---------- */

  async function loadTemplates() {
    var result = await apiJson("/api/contracts/templates");
    if (!result.ok || !result.body) {
      templatesStatus.hidden = false;
      templatesStatus.textContent = (result.body && result.body.message) || "دریافت قالب‌های قرارداد ممکن نشد؛ صفحه را تازه کنید.";
      return false;
    }
    state.templates = Array.isArray(result.body.items) ? result.body.items : [];
    state.reviewFeeIRR = Number(result.body.reviewFeeIRR) || 0;
    renderTemplates();
    return true;
  }

  async function restoreDraft() {
    var saved = storageGet();
    if (!saved) return;
    var result = await apiJson(
      "/api/contracts/drafts/" + encodeURIComponent(saved.code) + "?token=" + encodeURIComponent(saved.token)
    );
    if (!result.ok || !result.body || !result.body.draft) {
      storageClear();
      return;
    }
    var draft = result.body.draft;
    selectTemplate(draft.template, { values: draft.values || {}, draft: { code: saved.code, token: saved.token } });
    setStatus("پیش‌نویس ذخیره‌شده با کد " + saved.code + " بازیابی شد.");
  }

  async function init() {
    if (reviewSection) reviewSection.hidden = true;
    renderPreview();
    var ok = await loadTemplates();
    if (ok) await restoreDraft();

    var params = new URLSearchParams(window.location.search);
    var reviewCode = params.get("review");
    if (reviewCode) showReviewQuery(reviewCode);

    saveBtn.addEventListener("click", function () {
      saveDraft();
    });
    wordBtn.addEventListener("click", function () {
      downloadWord();
    });
    printBtn.addEventListener("click", function () {
      openPrint();
    });
    resetBtn.addEventListener("click", resetBuilder);
    if (reviewForm) reviewForm.addEventListener("submit", submitReview);
  }

  init();
})();
