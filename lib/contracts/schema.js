/* قراردادساز مرحله‌ای — قالب قرارداد، اعتبارسنجی مقادیر و جای‌گذاری متن (بدون وابستگی بیرونی)
 *
 * قالب: { id, title, description, intro, active, fields[], clauses[] }
 * فیلد: { id, label, type, step, required, placeholder, hint, options[] }
 * بند:  { id, title, text }  — متن بند می‌تواند جای‌نگهدار {{field_id}} داشته باشد.
 * مقدار خالی در متن قرارداد با «………………» پر می‌شود و چک‌باکس «بله» یا «خیر» می‌شود.
 */

"use strict";

const crypto = require("node:crypto");

const STEPS = ["parties", "subject", "special"];
const STEP_TITLES = {
  parties: "اطلاعات طرفین",
  subject: "موضوع قرارداد",
  special: "شروط اختصاصی",
};
const FIELD_TYPES = ["text", "textarea", "number", "select", "checkbox"];

const EMPTY_VALUE = "………………";
const CHECKBOX_YES = "بله";
const CHECKBOX_NO = "خیر";

const MAX_FIELDS = 60;
const MAX_CLAUSES = 40;
const MAX_TEXT = 2000;
const MAX_TEXTAREA = 8000;
const MAX_INTRO = 6000;
const MAX_CLAUSE_TEXT = 6000;

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const TEMPLATE_ID_RE = /^[a-z][a-z0-9-]{1,59}$/;
const FIELD_ID_RE = /^[a-z][a-z0-9_]{0,39}$/;
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/* فیلد همیشگیِ مرحله‌ی شروط اختصاصی؛ اگر قالب خودش فیلدی با همین شناسه داشته باشد، تکرار نمی‌شود */
const BUILTIN_FIELDS = [
  {
    id: "special_terms",
    label: "شروط اختصاصی",
    type: "textarea",
    step: "special",
    required: false,
    placeholder: "هر شرط یا توافق دیگری که می‌خواهید در قرارداد بیاید…",
    hint: "این متن عیناً در بخش شروط اختصاصی قرارداد درج می‌شود.",
    options: [],
  },
];

function cleanText(value, max) {
  const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max) : text;
}

function cleanBlock(value, max) {
  const text = String(value == null ? "" : value).replace(/\r\n/g, "\n").trim();
  return text.length > max ? text.slice(0, max) : text;
}

function latinDigits(value) {
  const fa = "۰۱۲۳۴۵۶۷۸۹";
  const ar = "٠١٢٣٤٥٦٧٨٩";
  return String(value == null ? "" : value).replace(/[۰-۹٠-٩]/g, (ch) => {
    let index = fa.indexOf(ch);
    if (index < 0) index = ar.indexOf(ch);
    return index < 0 ? ch : String(index);
  });
}

function fieldIdFromIndex(index) {
  return "field_" + (index + 1);
}

function clauseIdFromIndex(index) {
  return "clause_" + (index + 1);
}

function randomPart(length) {
  let out = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i += 1) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function documentCode(date) {
  const year = new Date(date || Date.now()).getFullYear();
  return "VKC-" + year + "-" + randomPart(6);
}

function reviewCode() {
  return "RV-" + randomPart(8);
}

function normalizeTemplate(input, options) {
  const opts = options || {};
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const errors = [];

  let id = typeof source.id === "string" ? source.id.trim().toLowerCase() : "";
  if (!id) id = opts.existingId || "tpl-" + randomPart(8).toLowerCase();
  if (!TEMPLATE_ID_RE.test(id)) {
    errors.push({
      field: "id",
      message: "شناسه‌ی قالب باید با حرف کوچک لاتین شروع شود و فقط شامل حروف کوچک لاتین، عدد و خط تیره باشد (۲ تا ۶۰ نویسه).",
    });
  }

  const title = cleanText(source.title, 200);
  if (title.length < 2) errors.push({ field: "title", message: "عنوان قالب را وارد کنید." });

  const description = cleanText(source.description, 600);
  const intro = cleanBlock(source.intro, MAX_INTRO);
  const active = !(source.active === false || source.active === "false" || source.active === 0 || source.active === "0");

  const rawFields = Array.isArray(source.fields) ? source.fields : [];
  if (rawFields.length > MAX_FIELDS) {
    errors.push({ field: "fields", message: "تعداد فیلدهای قالب بیش از حد مجاز (" + MAX_FIELDS + ") است." });
  }
  const fields = [];
  const fieldIds = new Set();
  rawFields.slice(0, MAX_FIELDS).forEach((raw, index) => {
    const item = raw && typeof raw === "object" ? raw : {};
    let fid = typeof item.id === "string" ? item.id.trim().toLowerCase() : "";
    if (!fid) fid = fieldIdFromIndex(index);
    if (!FIELD_ID_RE.test(fid)) {
      errors.push({
        field: "fields." + index + ".id",
        message: "شناسه‌ی فیلد «" + fid + "» باید با حرف کوچک لاتین شروع شود و فقط شامل حروف کوچک لاتین، عدد و زیرخط باشد.",
      });
    }
    if (fieldIds.has(fid)) {
      errors.push({ field: "fields." + index + ".id", message: "شناسه‌ی فیلد تکراری است: " + fid });
    }
    fieldIds.add(fid);

    const label = cleanText(item.label, 200);
    if (!label) errors.push({ field: "fields." + index + ".label", message: "عنوان فیلد شماره‌ی " + (index + 1) + " خالی است." });

    const type = String(item.type || "text").trim();
    if (FIELD_TYPES.indexOf(type) === -1) {
      errors.push({ field: "fields." + index + ".type", message: "نوع فیلد «" + (label || fid) + "» معتبر نیست." });
    }

    const step = String(item.step || "parties").trim();
    if (STEPS.indexOf(step) === -1) {
      errors.push({ field: "fields." + index + ".step", message: "مرحله‌ی فیلد «" + (label || fid) + "» معتبر نیست." });
    }

    let options = [];
    if (type === "select") {
      const rawOptions = Array.isArray(item.options) ? item.options : String(item.options || "").split(/[،,\n]/);
      options = rawOptions.map((option) => cleanText(option, 200)).filter(Boolean).slice(0, 50);
      if (!options.length) {
        errors.push({ field: "fields." + index + ".options", message: "فیلد انتخابی «" + (label || fid) + "» باید دست‌کم یک گزینه داشته باشد." });
      }
    }

    fields.push({
      id: fid,
      label,
      type,
      step,
      required: !!(item.required === true || item.required === "true" || item.required === "on"),
      placeholder: cleanText(item.placeholder, 200),
      hint: cleanText(item.hint, 400),
      options,
    });
  });

  /* شناسه‌هایی که در جای‌نگهدارها مجازند */
  const allowed = new Set(fields.map((field) => field.id));
  if (!allowed.has("special_terms")) allowed.add("special_terms");

  const checkPlaceholders = (text, where, label) => {
    const seen = new Set();
    for (const match of String(text || "").matchAll(PLACEHOLDER_RE)) {
      const name = match[1];
      if (seen.has(name)) continue;
      seen.add(name);
      if (!allowed.has(name)) {
        errors.push({
          field: where,
          message: "فیلد «" + name + "» در متن «" + label + "» تعریف نشده است.",
        });
      }
    }
  };

  if (intro) checkPlaceholders(intro, "intro", "مقدمه");

  const rawClauses = Array.isArray(source.clauses) ? source.clauses : [];
  if (!rawClauses.length) errors.push({ field: "clauses", message: "دست‌کم یک بند یا ماده برای قرارداد لازم است." });
  if (rawClauses.length > MAX_CLAUSES) {
    errors.push({ field: "clauses", message: "تعداد بندهای قرارداد بیش از حد مجاز (" + MAX_CLAUSES + ") است." });
  }
  const clauses = [];
  const clauseIds = new Set();
  rawClauses.slice(0, MAX_CLAUSES).forEach((raw, index) => {
    const item = raw && typeof raw === "object" ? raw : {};
    let cid = typeof item.id === "string" ? item.id.trim().toLowerCase() : "";
    if (!cid) cid = clauseIdFromIndex(index);
    if (!FIELD_ID_RE.test(cid)) {
      errors.push({
        field: "clauses." + index + ".id",
        message: "شناسه‌ی بند «" + cid + "» باید با حرف کوچک لاتین شروع شود و فقط شامل حروف کوچک لاتین، عدد و زیرخط باشد.",
      });
    }
    if (clauseIds.has(cid)) {
      errors.push({ field: "clauses." + index + ".id", message: "شناسه‌ی بند تکراری است: " + cid });
    }
    clauseIds.add(cid);

    const title = cleanText(item.title, 200) || "ماده " + (index + 1);
    const text = cleanBlock(item.text, MAX_CLAUSE_TEXT);
    if (!text) errors.push({ field: "clauses." + index + ".text", message: "متن بند «" + title + "» خالی است." });
    else checkPlaceholders(text, "clauses." + index + ".text", title);

    clauses.push({ id: cid, title, text });
  });

  return {
    ok: errors.length === 0,
    template: { id, title, description, intro, active, fields, clauses },
    errors,
  };
}

function templateFields(template) {
  const fields = Array.isArray(template && template.fields) ? template.fields.slice() : [];
  if (!fields.some((field) => field.id === "special_terms")) {
    fields.push(Object.assign({}, BUILTIN_FIELDS[0]));
  }
  return fields;
}

function publicTemplate(template) {
  return {
    id: template.id,
    title: template.title,
    description: template.description || "",
    intro: template.intro || "",
    fields: templateFields(template),
    clauses: (template.clauses || []).map((clause) => ({
      id: clause.id,
      title: clause.title,
      text: clause.text,
    })),
  };
}

function fieldValueText(field, values) {
  if (field.type === "checkbox") {
    return values[field.id] ? CHECKBOX_YES : CHECKBOX_NO;
  }
  const value = values[field.id];
  const text = value == null ? "" : String(value).trim();
  return text ? text : EMPTY_VALUE;
}

function normalizeValues(template, raw) {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const values = {};
  const errors = {};
  const fields = templateFields(template);

  for (const field of fields) {
    const input = Object.prototype.hasOwnProperty.call(source, field.id) ? source[field.id] : undefined;

    if (field.type === "checkbox") {
      values[field.id] = !!(
        input === true ||
        input === "true" ||
        input === "on" ||
        input === "1" ||
        input === 1 ||
        input === "بله"
      );
      continue;
    }

    let text = input == null ? "" : String(input).replace(/\r\n/g, "\n").trim();

    if (field.type === "number" && text) {
      text = latinDigits(text).replace(/[,٬\s]/g, "");
      if (!/^-?\d{1,18}$/.test(text)) {
        errors[field.id] = "برای «" + field.label + "» عدد معتبر وارد کنید.";
        continue;
      }
    }

    if (field.type === "select" && text && (field.options || []).indexOf(text) === -1) {
      errors[field.id] = "گزینه‌ی انتخابی برای «" + field.label + "» معتبر نیست.";
      continue;
    }

    const max = field.type === "textarea" ? MAX_TEXTAREA : MAX_TEXT;
    if (text.length > max) {
      errors[field.id] = "متن «" + field.label + "» طولانی‌تر از حد مجاز است.";
      continue;
    }

    if (field.required && !text) {
      errors[field.id] = "تکمیل «" + field.label + "» الزامی است.";
      continue;
    }

    values[field.id] = text;
  }

  return { ok: Object.keys(errors).length === 0, values, errors };
}

function fillPlaceholders(text, fields, values) {
  return String(text || "").replace(PLACEHOLDER_RE, (all, id) => {
    const field = fields.find((item) => item.id === id);
    if (!field) return EMPTY_VALUE;
    return fieldValueText(field, values);
  });
}

function renderContract(template, values) {
  const vals = values && typeof values === "object" ? values : {};
  const fields = templateFields(template);

  const groups = STEPS.map((step) => {
    const rows = fields
      .filter((field) => field.step === step)
      .map((field) => ({
        id: field.id,
        label: field.label,
        type: field.type,
        value: fieldValueText(field, vals),
      }))
      .filter((row) => row.type === "checkbox" || row.value !== EMPTY_VALUE);
    return { step, title: STEP_TITLES[step], rows };
  }).filter((group) => group.rows.length > 0);

  const intro = fillPlaceholders(template.intro || "", fields, vals).trim();

  const clauses = (template.clauses || []).map((clause) => ({
    id: clause.id,
    title: clause.title,
    text: fillPlaceholders(clause.text, fields, vals).trim(),
  }));

  const lines = [];
  if (template.title) lines.push(template.title);
  if (intro) lines.push("", intro);
  for (const group of groups) {
    lines.push("", "— " + group.title + " —");
    for (const row of group.rows) lines.push(row.label + ": " + row.value);
  }
  for (const clause of clauses) {
    lines.push("", "■ " + clause.title, clause.text);
  }

  return {
    title: template.title || "",
    intro,
    groups,
    clauses,
    text: lines.join("\n").trim(),
  };
}

module.exports = {
  STEPS,
  STEP_TITLES,
  FIELD_TYPES,
  EMPTY_VALUE,
  CHECKBOX_YES,
  CHECKBOX_NO,
  BUILTIN_FIELDS,
  documentCode,
  reviewCode,
  normalizeTemplate,
  templateFields,
  publicTemplate,
  normalizeValues,
  renderContract,
  fillPlaceholders,
};
