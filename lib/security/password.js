"use strict";
/**
 * هش و بررسی رمز عبور با scrypt (بدون وابستگی بیرونی).
 * قالب ذخیره‌سازی: scrypt$<salt hex>$<hash hex>
 */

const crypto = require("node:crypto");

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return "scrypt$" + salt + "$" + derived;
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  try {
    const derived = crypto.scryptSync(String(password), parts[1], 64);
    const wanted = Buffer.from(parts[2], "hex");
    if (derived.length !== wanted.length) return false;
    return crypto.timingSafeEqual(derived, wanted);
  } catch (error) {
    return false;
  }
}

/**
 * اعتبارسنجی رمز تازه. در صورت معتبربودن null و در غیر این صورت پیام فارسی برمی‌گرداند.
 */
function validateNewPassword(password, contextValues) {
  const text = String(password == null ? "" : password);
  if (text.length < 10) return "رمز عبور باید دست‌کم ۱۰ نویسه باشد.";
  if (text.length > 200) return "رمز عبور بیش از حد بلند است.";
  const lowered = text.toLowerCase();
  for (const value of contextValues || []) {
    const candidate = String(value || "").trim().toLowerCase();
    if (candidate && lowered === candidate) return "رمز عبور نباید با مشخصات حساب یکی باشد.";
  }
  return null;
}

module.exports = { hashPassword, verifyPassword, validateNewPassword };
