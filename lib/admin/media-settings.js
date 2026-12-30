"use strict";
/**
 * کتابخانه‌ی رسانه و تنظیمات سراسری سایت (بدون وابستگی بیرونی).
 *
 * - تصاویر در DATA_DIR/media/<id>.<ext> نگه داشته می‌شوند و فقط از مسیر
 *   /media/<id>.<ext> سرو می‌شوند؛ نوع فایل از روی پسوند و امضای بایت‌های
 *   ابتدای فایل بررسی می‌شود و حجم هر تصویر حداکثر ۵ مگابایت است.
 * - تنظیمات سراسری (تلفن و شبکه‌های اجتماعی) در DATA_DIR/site/settings.json
 *   ذخیره می‌شود و از /api/site-settings به‌صورت عمومی خوانده می‌شود.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

const IMAGE_TYPES = {
  ".jpg": { mime: "image/jpeg", magic: "jpeg" },
  ".jpeg": { mime: "image/jpeg", magic: "jpeg" },
  ".png": { mime: "image/png", magic: "png" },
  ".webp": { mime: "image/webp", magic: "webp" },
  ".gif": { mime: "image/gif", magic: "gif" },
};

const DEFAULT_SETTINGS = Object.freeze({
  phone: "09151195197",
  whatsapp: "halehkhalili",
  telegram: "+989151195197",
  eitaa: "09151195197",
  bale: "09151195197",
  instagram: "vakil_khalili",
});

function faDigits(value) {
  return String(value == null ? "" : value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

function enDigits(value) {
  return String(value == null ? "" : value)
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

function normalizePhoneValue(value) {
  let text = enDigits(String(value || "")).replace(/[^\d+]/g, "");
  if (/^\+98/.test(text)) text = "0" + text.slice(3);
  else if (/^0098/.test(text)) text = "0" + text.slice(4);
  else if (/^98\d{10}$/.test(text)) text = "0" + text.slice(2);
  else if (/^9\d{9}$/.test(text)) text = "0" + text;
  return /^0\d{10}$/.test(text) ? text : null;
}

function formatPhoneDisplay(phone) {
  return faDigits(phone.slice(0, 4) + "-" + phone.slice(4, 7) + "-" + phone.slice(7));
}

function stripMessengerUrl(value) {
  let text = String(value || "").trim();
  if (!text) return "";
  text = text.replace(
    /^(?:https?:\/\/)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com|t\.me|telegram\.me|eitaa\.me|ble\.ir|instagram\.com)\//i,
    ""
  );
  text = text.split(/[?#]/)[0];
  text = text.replace(/^\/+|\/+$/g, "");
  text = text.replace(/^@+/, "");
  return text.trim();
}

function parseWhatsapp(value) {
  const raw = stripMessengerUrl(value);
  if (!raw) return { error: "نام کاربری یا شماره‌ی واتساپ را وارد کنید." };
  const digits = enDigits(raw).replace(/^\+/, "");
  if (/^0?9\d{9}$/.test(digits)) return { value: "98" + digits.replace(/^0/, "") };
  if (/^989\d{9}$/.test(digits)) return { value: digits };
  if (/^\d{10,15}$/.test(digits)) return { value: digits };
  if (/^[A-Za-z][A-Za-z0-9._]{2,39}$/.test(raw)) return { value: raw };
  return { error: "واتساپ باید شماره‌ی معتبر (مثلاً 989151195197) یا نام کاربری (مثلاً halehkhalili) باشد." };
}

function parseTelegram(value) {
  const raw = stripMessengerUrl(value);
  if (!raw) return { error: "نام کاربری یا شماره‌ی تلگرام را وارد کنید." };
  const numeric = /^\+?(\d{10,15})$/.exec(enDigits(raw));
  if (numeric) {
    let digits = numeric[1];
    if (/^0?9\d{9}$/.test(digits)) digits = "98" + digits.replace(/^0/, "");
    else if (/^0098\d{10}$/.test(digits)) digits = digits.slice(2);
    else if (/^989\d{9}$/.test(digits)) {
      /* از قبل با پیش‌شماره‌ی بین‌المللی است */
    } else {
      return { error: "شماره‌ی تلگرام باید با پیش‌شماره‌ی کشور باشد؛ مثلاً +989151195197." };
    }
    return { value: "+" + digits };
  }
  if (/^[A-Za-z][A-Za-z0-9_]{2,31}$/.test(raw)) return { value: raw };
  return { error: "تلگرام باید نام کاربری (مثلاً channel) یا شماره با پیش‌شماره (مثلاً +989151195197) باشد." };
}

function parseChannel(value, label) {
  const raw = stripMessengerUrl(value);
  if (!raw) return { error: "نام کاربری یا شماره‌ی " + label + " را وارد کنید." };
  const text = enDigits(raw).replace(/^\+/, "");
  if (/^[A-Za-z][A-Za-z0-9_]{2,39}$/.test(text)) return { value: text };
  if (/^0?9\d{9}$/.test(text) || /^989\d{9}$/.test(text) || /^\d{5,15}$/.test(text)) {
    return { value: text };
  }
  return { error: "نام کاربری " + label + " باید حروف لاتین، عدد یا زیرخط باشد." };
}

function parseInstagram(value) {
  const raw = stripMessengerUrl(value);
  if (!raw) return { error: "نام کاربری اینستاگرام را وارد کنید." };
  if (/^[A-Za-z0-9._]{2,30}$/.test(raw) && !/^\.+$/.test(raw)) return { value: raw };
  return { error: "نام کاربری اینستاگرام فقط حروف لاتین، عدد، نقطه و زیرخط باشد." };
}

function startsWithBytes(buffer, bytes) {
  if (!buffer || buffer.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buffer[i] !== bytes[i]) return false;
  }
  return true;
}

function magicMatches(kind, buffer) {
  if (kind === "jpeg") return startsWithBytes(buffer, [0xff, 0xd8, 0xff]);
  if (kind === "png") return startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (kind === "gif") {
    const head = buffer.length >= 6 ? buffer.subarray(0, 6).toString("latin1") : "";
    return head === "GIF87a" || head === "GIF89a";
  }
  if (kind === "webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
      buffer.subarray(8, 12).toString("latin1") === "WEBP"
    );
  }
  return false;
}

function cleanFileName(name) {
  const base = path.basename(String(name || "").replace(/\\/g, "/"));
  return base.replace(/[\u0000-\u001f\u007f"]/g, "").trim().slice(0, 160);
}

function createMediaSettings(deps) {
  const dataDir = deps.dataDir;
  const sendJson = deps.sendJson;
  const securityHeaders = deps.securityHeaders || {};
  const mediaDir = path.join(dataDir, "media");
  const indexFile = path.join(mediaDir, "index.json");
  const settingsDir = path.join(dataDir, "site");
  const settingsFile = path.join(settingsDir, "settings.json");

  function readJson(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      return fallback;
    }
  }

  function writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  /* ---------- کتابخانه‌ی تصاویر ---------- */

  function loadMediaItems() {
    const data = readJson(indexFile, { items: [] });
    const items = data && Array.isArray(data.items) ? data.items : [];
    return items.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        /^[a-f0-9]{16}$/.test(String(item.id || "")) &&
        Object.prototype.hasOwnProperty.call(IMAGE_TYPES, String(item.ext || ""))
    );
  }

  function saveMediaItems(items) {
    writeJson(indexFile, { items });
  }

  function mediaUrl(item) {
    return "/media/" + item.id + item.ext;
  }

  function mediaView(item) {
    return {
      id: item.id,
      name: item.name || item.id + item.ext,
      ext: item.ext,
      mime: item.mime || IMAGE_TYPES[item.ext].mime,
      size: item.size || 0,
      url: mediaUrl(item),
      uploadedAt: item.uploadedAt || null,
      uploadedBy: item.uploadedBy || null,
    };
  }

  function listMedia() {
    const items = loadMediaItems()
      .map(mediaView)
      .sort((a, b) => String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")));
    return { status: 200, body: { ok: true, items } };
  }

  function decodeImage(body) {
    const name = cleanFileName(body && body.name);
    if (!name) return { error: "نام فایل لازم است." };
    const ext = path.extname(name).toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(IMAGE_TYPES, ext)) {
      return { error: "فرمت تصویر مجاز نیست؛ فقط JPG، PNG، WebP یا GIF." };
    }
    const type = IMAGE_TYPES[ext];
    let raw = String((body && body.dataBase64) || "");
    const comma = raw.indexOf(",");
    if (/^data:[^,]*;base64,/i.test(raw) && comma !== -1) raw = raw.slice(comma + 1);
    raw = raw.replace(/\s+/g, "");
    if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
      return { error: "داده‌ی تصویر نامعتبر است." };
    }
    let buffer;
    try {
      buffer = Buffer.from(raw, "base64");
    } catch (error) {
      return { error: "داده‌ی تصویر نامعتبر است." };
    }
    if (!buffer || !buffer.length) return { error: "فایل خالی است." };
    if (buffer.length > MAX_IMAGE_BYTES) return { error: "حجم تصویر حداکثر ۵ مگابایت است." };
    const claimed = String((body && (body.type || body.mime)) || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (claimed && claimed !== "application/octet-stream" && claimed !== type.mime) {
      return { error: "نوع فایل با پسوند تصویر نمی‌خواند." };
    }
    if (!magicMatches(type.magic, buffer)) {
      return { error: "محتوای فایل با تصویر بودن آن نمی‌خواند." };
    }
    return { buffer, name, ext, mime: type.mime, size: buffer.length };
  }

  function uploadMedia(body, actor) {
    const decoded = decodeImage(body || {});
    if (decoded.error) return { status: 400, error: "invalid_image", message: decoded.error };
    const id = crypto.randomBytes(8).toString("hex");
    const file = id + decoded.ext;
    try {
      fs.mkdirSync(mediaDir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(mediaDir, file), decoded.buffer, { mode: 0o600 });
    } catch (error) {
      return { status: 500, error: "storage_failed", message: "ذخیره‌ی تصویر انجام نشد." };
    }
    const item = {
      id,
      ext: decoded.ext,
      mime: decoded.mime,
      size: decoded.size,
      name: decoded.name,
      uploadedAt: new Date().toISOString(),
      uploadedBy: actor || null,
    };
    try {
      const items = loadMediaItems();
      items.unshift(item);
      saveMediaItems(items);
    } catch (error) {
      try {
        fs.unlinkSync(path.join(mediaDir, file));
      } catch (ignored) {
        /* پاک‌سازی اختیاری است */
      }
      return { status: 500, error: "storage_failed", message: "ذخیره‌ی فهرست تصاویر انجام نشد." };
    }
    return { status: 201, body: { ok: true, item: mediaView(item) } };
  }

  function removeMedia(id) {
    const key = String(id || "");
    if (!/^[a-f0-9]{16}$/.test(key)) {
      return { status: 404, error: "not_found", message: "تصویر پیدا نشد." };
    }
    const items = loadMediaItems();
    const index = items.findIndex((item) => item.id === key);
    if (index === -1) return { status: 404, error: "not_found", message: "تصویر پیدا نشد." };
    const item = items[index];
    const full = path.join(mediaDir, item.id + item.ext);
    if (!full.startsWith(mediaDir + path.sep)) {
      return { status: 400, error: "invalid_path", message: "مسیر تصویر نامعتبر است." };
    }
    try {
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch (error) {
      return { status: 500, error: "delete_failed", message: "حذف فایل تصویر انجام نشد." };
    }
    items.splice(index, 1);
    try {
      saveMediaItems(items);
    } catch (error) {
      return { status: 500, error: "storage_failed", message: "به‌روزرسانی فهرست تصاویر انجام نشد." };
    }
    return { status: 200, body: { ok: true, removed: mediaView(item) } };
  }

  function serveMedia(request, response, pathname) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "method_not_allowed", message: "این متد برای تصاویر پشتیبانی نمی‌شود." });
      return;
    }
    let raw;
    try {
      raw = decodeURIComponent(pathname.slice("/media/".length));
    } catch (error) {
      sendJson(response, 404, { error: "not_found", message: "تصویر پیدا نشد." });
      return;
    }
    if (!/^[a-f0-9]{16}\.(?:jpe?g|png|webp|gif)$/.test(raw)) {
      sendJson(response, 404, { error: "not_found", message: "تصویر پیدا نشد." });
      return;
    }
    const item = loadMediaItems().find((row) => row.id + row.ext === raw);
    if (!item) {
      sendJson(response, 404, { error: "not_found", message: "تصویر پیدا نشد." });
      return;
    }
    const full = path.join(mediaDir, item.id + item.ext);
    if (!full.startsWith(mediaDir + path.sep)) {
      sendJson(response, 404, { error: "not_found", message: "تصویر پیدا نشد." });
      return;
    }
    let stat;
    try {
      stat = fs.statSync(full);
    } catch (error) {
      sendJson(response, 404, { error: "not_found", message: "تصویر پیدا نشد." });
      return;
    }
    if (!stat.isFile()) {
      sendJson(response, 404, { error: "not_found", message: "تصویر پیدا نشد." });
      return;
    }
    const headers = Object.assign({}, securityHeaders, {
      "Content-Type": item.mime || IMAGE_TYPES[item.ext].mime,
      "Content-Length": stat.size,
      "Cache-Control": "public, max-age=86400",
      "Content-Disposition": 'inline; filename="' + item.id + item.ext + '"',
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      response.writeHead(200, headers);
      response.end();
      return;
    }
    response.writeHead(200, headers);
    const stream = fs.createReadStream(full);
    stream.on("error", () => response.destroy());
    stream.pipe(response);
  }

  /* ---------- تنظیمات سراسری ---------- */

  function loadStoredSettings() {
    const data = readJson(settingsFile, {});
    const out = Object.assign({}, DEFAULT_SETTINGS, { updatedAt: null, updatedBy: null });
    if (!data || typeof data !== "object" || Array.isArray(data)) return out;
    const phone = normalizePhoneValue(data.phone);
    if (phone) out.phone = phone;
    if (data.whatsapp) {
      const parsed = parseWhatsapp(data.whatsapp);
      if (parsed.value) out.whatsapp = parsed.value;
    }
    if (data.telegram) {
      const parsed = parseTelegram(data.telegram);
      if (parsed.value) out.telegram = parsed.value;
    }
    if (data.eitaa) {
      const parsed = parseChannel(data.eitaa, "ایتا");
      if (parsed.value) out.eitaa = parsed.value;
    }
    if (data.bale) {
      const parsed = parseChannel(data.bale, "بله");
      if (parsed.value) out.bale = parsed.value;
    }
    if (data.instagram) {
      const parsed = parseInstagram(data.instagram);
      if (parsed.value) out.instagram = parsed.value;
    }
    if (typeof data.updatedAt === "string") out.updatedAt = data.updatedAt;
    if (typeof data.updatedBy === "string") out.updatedBy = data.updatedBy;
    return out;
  }

  function publicSettingsView(settings) {
    return {
      phone: settings.phone,
      phoneDisplay: formatPhoneDisplay(settings.phone),
      phoneTel: "+98" + settings.phone.slice(1),
      whatsapp: settings.whatsapp,
      whatsappUrl: "https://wa.me/" + encodeURIComponent(settings.whatsapp),
      telegram: settings.telegram,
      telegramUrl: "https://t.me/" + settings.telegram,
      eitaa: settings.eitaa,
      eitaaUrl: "https://eitaa.me/" + encodeURIComponent(settings.eitaa),
      bale: settings.bale,
      baleUrl: "https://ble.ir/" + encodeURIComponent(settings.bale),
      instagram: settings.instagram,
      instagramUrl: "https://www.instagram.com/" + encodeURIComponent(settings.instagram) + "/",
    };
  }

  function adminSettingsView(settings) {
    return Object.assign(publicSettingsView(settings), {
      updatedAt: settings.updatedAt || null,
      updatedBy: settings.updatedBy || null,
    });
  }

  function publicPayload() {
    return { ok: true, settings: publicSettingsView(loadStoredSettings()) };
  }

  function getAdminSettings() {
    return { status: 200, body: { ok: true, settings: adminSettingsView(loadStoredSettings()) } };
  }

  function saveSettings(body, actor) {
    const current = loadStoredSettings();
    const input = body && typeof body === "object" ? body : {};
    const errors = [];
    const phone = normalizePhoneValue(input.phone !== undefined ? input.phone : current.phone);
    if (!phone) errors.push({ field: "phone", message: "شماره‌ی تلفن معتبر نیست؛ نمونه: ۰۹۱۵۱۱۹۵۱۹۷" });
    const whatsapp = parseWhatsapp(input.whatsapp !== undefined ? input.whatsapp : current.whatsapp);
    if (!whatsapp.value) errors.push({ field: "whatsapp", message: whatsapp.error });
    const telegram = parseTelegram(input.telegram !== undefined ? input.telegram : current.telegram);
    if (!telegram.value) errors.push({ field: "telegram", message: telegram.error });
    const eitaa = parseChannel(input.eitaa !== undefined ? input.eitaa : current.eitaa, "ایتا");
    if (!eitaa.value) errors.push({ field: "eitaa", message: eitaa.error });
    const bale = parseChannel(input.bale !== undefined ? input.bale : current.bale, "بله");
    if (!bale.value) errors.push({ field: "bale", message: bale.error });
    const instagram = parseInstagram(input.instagram !== undefined ? input.instagram : current.instagram);
    if (!instagram.value) errors.push({ field: "instagram", message: instagram.error });
    if (errors.length) {
      return { status: 400, error: "invalid_settings", message: errors[0].message, errors };
    }
    const next = {
      phone,
      whatsapp: whatsapp.value,
      telegram: telegram.value,
      eitaa: eitaa.value,
      bale: bale.value,
      instagram: instagram.value,
      updatedAt: new Date().toISOString(),
      updatedBy: actor || null,
    };
    try {
      writeJson(settingsFile, next);
    } catch (error) {
      return { status: 500, error: "storage_failed", message: "ذخیره‌ی تنظیمات انجام نشد." };
    }
    return { status: 200, body: { ok: true, settings: adminSettingsView(next) } };
  }

  return {
    listMedia,
    uploadMedia,
    removeMedia,
    serveMedia,
    publicPayload,
    getAdminSettings,
    saveSettings,
    defaults: DEFAULT_SETTINGS,
  };
}

module.exports = { createMediaSettings, DEFAULT_SETTINGS, MAX_IMAGE_BYTES };
