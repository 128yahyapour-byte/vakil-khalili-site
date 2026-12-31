"use strict";
/**
 * حساب‌های کاربری مشتریان سایت (بدون وابستگی بیرونی).
 *
 * - رمز عبور با scrypt و نمک تصادفی ذخیره می‌شود؛ هرگز رمز خام نگه داشته نمی‌شود.
 * - نشست با کوکی امضاشده‌ی HttpOnly/SameSite=Lax (برای بازگشت از درگاه پرداخت) و
 *   اتصال به نسخه‌ی رمز کاربر؛ تغییر رمز همه‌ی نشست‌های قبلی را باطل می‌کند.
 * - بازیابی رمز با توکن یک‌بارمصرف هش‌شده و انقضای ۳۰ دقیقه‌ای؛ توکن خام فقط در ایمیل می‌رود.
 * - محدودیت تلاش ورود: ۵ تلاش ناموفق در ۱۵ دقیقه => قفل ۱۵ دقیقه‌ای بر پایه‌ی ایمیل+IP.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { hashPassword, verifyPassword, validateNewPassword } = require("../security/password.js");

const COOKIE_NAME = "vk_customer_session";
const RESET_TTL_MS = 30 * 60 * 1000;

const DUMMY_HASH = hashPassword("customer-dummy-password-not-used");

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function safeEqualText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function normalizeEmail(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function isValidEmail(email) {
  return email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function normalizePhone(value) {
  let digits = String(value == null ? "" : value).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  digits = digits.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  digits = digits.replace(/\D/g, "");
  if (digits.startsWith("0098")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("98") && digits.length === 12) digits = "0" + digits.slice(2);
  if (digits.startsWith("9") && digits.length === 10) digits = "0" + digits;
  return digits;
}

function isValidPhone(phone) {
  return /^09\d{9}$/.test(phone);
}

function parseCookies(header) {
  const out = {};
  const text = String(header || "");
  if (!text) return out;
  for (const part of text.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch (error) {
      out[key] = value;
    }
  }
  return out;
}

function isSecureRequest(request) {
  if (request.socket && request.socket.encrypted) return true;
  const proto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return proto === "https";
}

function clientIp(request, env) {
  if (env && env.TRUST_PROXY === "1") {
    const forwarded = String(request.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (forwarded) return forwarded;
  }
  return (request.socket && request.socket.remoteAddress) || "unknown";
}

function createAccounts(options) {
  const env = (options && options.env) || process.env;
  const dataDir = (options && options.dataDir) || path.join(process.cwd(), "data", "accounts");
  const usersFile = path.join(dataDir, "users.json");
  const resetsFile = path.join(dataDir, "resets.json");
  const keyFile = path.join(dataDir, "session.key");
  const auditFile = path.join(dataDir, "audit.jsonl");

  const lockWindowMs = Number(env.CUSTOMER_LOGIN_WINDOW_MS) > 0 ? Number(env.CUSTOMER_LOGIN_WINDOW_MS) : 15 * 60 * 1000;
  const lockMs = Number(env.CUSTOMER_LOGIN_LOCK_MS) > 0 ? Number(env.CUSTOMER_LOGIN_LOCK_MS) : 15 * 60 * 1000;
  const maxAttempts = Number(env.CUSTOMER_LOGIN_MAX_ATTEMPTS) > 0 ? Number(env.CUSTOMER_LOGIN_MAX_ATTEMPTS) : 5;
  const sessionTtlSec = Number(env.CUSTOMER_SESSION_TTL_SECONDS) > 0 ? Number(env.CUSTOMER_SESSION_TTL_SECONDS) : 30 * 24 * 60 * 60;
  const resetCooldownMs = Number(env.CUSTOMER_RESET_COOLDOWN_MS) >= 0 && env.CUSTOMER_RESET_COOLDOWN_MS !== undefined
    ? Number(env.CUSTOMER_RESET_COOLDOWN_MS)
    : 60 * 1000;

  const lockState = new Map();
  const resetRate = new Map();
  let secretCache = null;

  function ensureDir() {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  function readJson(file, fallback) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeJson(file, value) {
    ensureDir();
    const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  function readUsers() {
    const data = readJson(usersFile, { users: {} });
    return data.users && typeof data.users === "object" ? data.users : {};
  }

  function writeUsers(users) {
    writeJson(usersFile, { users });
  }

  function readResets() {
    const data = readJson(resetsFile, { tokens: {} });
    const tokens = data.tokens && typeof data.tokens === "object" ? data.tokens : {};
    const now = Date.now();
    let changed = false;
    for (const [hash, entry] of Object.entries(tokens)) {
      if (!entry || typeof entry !== "object" || !entry.userId || !entry.expiresAt || entry.expiresAt <= now) {
        delete tokens[hash];
        changed = true;
      }
    }
    if (changed) writeJson(resetsFile, { tokens });
    return tokens;
  }

  function writeResets(tokens) {
    writeJson(resetsFile, { tokens });
  }

  function getSecret() {
    if (secretCache) return secretCache;
    const own = String(env.CUSTOMER_SESSION_SECRET || "").trim();
    if (own.length >= 16) {
      secretCache = own;
      return secretCache;
    }
    const shared = String(env.SESSION_SECRET || "").trim();
    if (shared.length >= 16) {
      secretCache = crypto.createHmac("sha256", shared).update("vk-customer-session").digest("hex");
      return secretCache;
    }
    try {
      const stored = fs.readFileSync(keyFile, "utf8").trim();
      if (stored.length >= 32) {
        secretCache = stored;
        return secretCache;
      }
    } catch (error) {
      /* ساخته می‌شود */
    }
    secretCache = crypto.randomBytes(32).toString("hex");
    try {
      ensureDir();
      fs.writeFileSync(keyFile, secretCache, { mode: 0o600 });
    } catch (error) {
      /* فقط در حافظه */
    }
    return secretCache;
  }

  function signPayload(payload) {
    const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const signature = crypto.createHmac("sha256", getSecret()).update(encoded).digest("base64url");
    return encoded + "." + signature;
  }

  function verifySigned(token) {
    const parts = String(token || "").split(".");
    if (parts.length !== 2) return null;
    const expected = crypto.createHmac("sha256", getSecret()).update(parts[0]).digest("base64url");
    if (!safeEqualText(parts[1], expected)) return null;
    try {
      const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
      return payload && typeof payload === "object" ? payload : null;
    } catch (error) {
      return null;
    }
  }

  function publicUser(user) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      createdAt: user.createdAt || null,
      updatedAt: user.updatedAt || null,
    };
  }

  function findUserByEmail(users, email) {
    const target = normalizeEmail(email);
    for (const user of Object.values(users)) {
      if (normalizeEmail(user.email) === target) return user;
    }
    return null;
  }

  function audit(action, userId, detail) {
    try {
      ensureDir();
      fs.appendFileSync(
        auditFile,
        JSON.stringify({
          ts: new Date().toISOString(),
          action,
          userId: userId || null,
          detail: detail || null,
        }) + "\n",
        { mode: 0o600 }
      );
    } catch (error) {
      /* لاگ نباید جریان اصلی را متوقف کند */
    }
  }

  function issueSession(user) {
    const payload = {
      u: user.id,
      c: crypto.randomBytes(18).toString("base64url"),
      e: Math.floor(Date.now() / 1000) + sessionTtlSec,
      p: user.passwordUpdatedAt || "",
    };
    return {
      token: signPayload(payload),
      csrfToken: payload.c,
      expiresAt: payload.e,
    };
  }

  function cookieFor(request, token) {
    const parts = [
      COOKIE_NAME + "=" + token,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      "Max-Age=" + sessionTtlSec,
    ];
    if (isSecureRequest(request)) parts.push("Secure");
    return parts.join("; ");
  }

  function clearCookieFor(request) {
    const parts = [COOKIE_NAME + "=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
    if (isSecureRequest(request)) parts.push("Secure");
    return parts.join("; ");
  }

  function authenticate(request) {
    const cookies = parseCookies(request.headers.cookie);
    const raw = cookies[COOKIE_NAME];
    if (!raw) return null;
    const payload = verifySigned(raw);
    if (!payload || typeof payload.u !== "string") return null;
    if (typeof payload.e !== "number" || payload.e * 1000 <= Date.now()) return null;
    const users = readUsers();
    const user = users[payload.u];
    if (!user) return null;
    if ((user.passwordUpdatedAt || "") !== (payload.p || "")) return null;
    return {
      userId: user.id,
      user: publicUser(user),
      csrfToken: String(payload.c || ""),
      expiresAt: payload.e,
    };
  }

  function register(input) {
    const name = String((input && input.name) || "").trim().replace(/\s+/g, " ");
    const email = normalizeEmail(input && input.email);
    const phone = normalizePhone(input && input.phone);
    const password = String((input && input.password) || "");

    if (name.length < 2 || name.length > 80) {
      return { ok: false, status: 400, error: "invalid_name", message: "نام و نام خانوادگی باید بین ۲ تا ۸۰ نویسه باشد." };
    }
    if (!isValidEmail(email)) {
      return { ok: false, status: 400, error: "invalid_email", message: "نشانی رایانامه معتبر نیست." };
    }
    if (!isValidPhone(phone)) {
      return { ok: false, status: 400, error: "invalid_phone", message: "شماره تماس باید به شکل ۰۹xxxxxxxxx باشد." };
    }
    const passwordError = validateNewPassword(password, [email, name, phone]);
    if (passwordError) {
      return { ok: false, status: 400, error: "weak_password", message: passwordError };
    }

    const users = readUsers();
    if (findUserByEmail(users, email)) {
      return { ok: false, status: 409, error: "email_exists", message: "این رایانامه از پیش ثبت شده است؛ وارد شوید یا رمز را بازیابی کنید." };
    }

    const stamp = new Date().toISOString();
    const user = {
      id: "u_" + crypto.randomBytes(8).toString("hex"),
      name,
      email,
      emailLower: email,
      phone,
      passwordHash: hashPassword(password),
      createdAt: stamp,
      updatedAt: stamp,
      passwordUpdatedAt: stamp,
    };
    users[user.id] = user;
    writeUsers(users);
    audit("register", user.id, { email });
    return { ok: true, user: publicUser(user) };
  }

  function checkLock(key) {
    const entry = lockState.get(key);
    if (!entry) return { locked: false, retryAfter: 0 };
    const now = Date.now();
    if (entry.lockedUntil && entry.lockedUntil > now) {
      return { locked: true, retryAfter: Math.ceil((entry.lockedUntil - now) / 1000) };
    }
    if (entry.lockedUntil && entry.lockedUntil <= now) {
      lockState.delete(key);
      return { locked: false, retryAfter: 0 };
    }
    entry.fails = (entry.fails || []).filter((time) => now - time < lockWindowMs);
    if (!entry.fails.length) lockState.delete(key);
    return { locked: false, retryAfter: 0 };
  }

  function registerFailure(key) {
    const now = Date.now();
    const entry = lockState.get(key) || { fails: [], lockedUntil: 0 };
    entry.fails = (entry.fails || []).filter((time) => now - time < lockWindowMs);
    entry.fails.push(now);
    if (entry.fails.length >= maxAttempts) {
      entry.lockedUntil = now + lockMs;
      entry.fails = [];
    }
    lockState.set(key, entry);
    return entry;
  }

  function login(input) {
    const email = normalizeEmail(input && input.email);
    const password = String((input && input.password) || "");
    const ip = String((input && input.ip) || "unknown");
    if (!email || !password) {
      return { ok: false, status: 400, error: "missing_credentials", message: "رایانامه و رمز عبور را وارد کنید." };
    }
    const key = sha256(ip + "|" + email).slice(0, 32);
    const lock = checkLock(key);
    if (lock.locked) {
      audit("login_locked", null, { email, retryAfter: lock.retryAfter });
      return { ok: false, status: 429, error: "login_locked", message: "تلاش‌های ناموفق زیاد است؛ ورود موقتاً قفل شد. کمی بعد دوباره تلاش کنید.", retryAfter: lock.retryAfter };
    }
    const users = readUsers();
    const user = findUserByEmail(users, email);
    const valid = user ? verifyPassword(password, user.passwordHash) : (verifyPassword(password, DUMMY_HASH) && false);
    if (!valid) {
      const entry = registerFailure(key);
      const lockedNow = entry.lockedUntil > Date.now();
      audit("login_failed", user ? user.id : null, { email, locked: lockedNow });
      if (lockedNow) {
        return { ok: false, status: 429, error: "login_locked", message: "تلاش‌های ناموفق زیاد است؛ ورود موقتاً قفل شد.", retryAfter: Math.ceil((entry.lockedUntil - Date.now()) / 1000) };
      }
      return { ok: false, status: 401, error: "invalid_credentials", message: "رایانامه یا رمز عبور نادرست است." };
    }
    lockState.delete(key);
    const session = issueSession(user);
    audit("login_success", user.id, { email });
    return { ok: true, user: publicUser(user), token: session.token, csrfToken: session.csrfToken, expiresAt: session.expiresAt };
  }

  function requestReset(input) {
    const email = normalizeEmail(input && input.email);
    const ip = String((input && input.ip) || "unknown");
    if (!isValidEmail(email)) {
      return { ok: false, status: 400, error: "invalid_email", message: "نشانی رایانامه معتبر نیست." };
    }

    const rateKey = sha256(ip + "|" + email).slice(0, 32);
    const now = Date.now();
    const history = (resetRate.get(rateKey) || []).filter((time) => now - time < 60 * 60 * 1000);
    if (history.length >= 5) {
      return { ok: true, sent: false, message: "اگر این رایانامه ثبت شده باشد، پیوند بازیابی رمز به آن ارسال می‌شود." };
    }
    history.push(now);
    resetRate.set(rateKey, history);

    const users = readUsers();
    const user = findUserByEmail(users, email);
    if (!user) {
      audit("password_reset_requested", null, { email, existing: false });
      return { ok: true, sent: false, message: "اگر این رایانامه ثبت شده باشد، پیوند بازیابی رمز به آن ارسال می‌شود." };
    }

    const tokens = readResets();
    const previous = Object.entries(tokens).find((entry) => entry[1] && entry[1].userId === user.id);
    const lastSent = previous && previous[1] ? Number(previous[1].createdAtMs || 0) : 0;
    if (resetCooldownMs > 0 && lastSent && now - lastSent < resetCooldownMs) {
      return { ok: true, sent: false, message: "اگر این رایانامه ثبت شده باشد، پیوند بازیابی رمز به آن ارسال می‌شود." };
    }
    for (const [hash, entry] of Object.entries(tokens)) {
      if (entry && entry.userId === user.id) delete tokens[hash];
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = sha256(token);
    tokens[tokenHash] = { userId: user.id, createdAtMs: now, createdAt: new Date(now).toISOString(), expiresAt: now + RESET_TTL_MS };
    writeResets(tokens);
    audit("password_reset_requested", user.id, { email, existing: true });
    return {
      ok: true,
      sent: true,
      token,
      user: publicUser(user),
      expiresInMinutes: Math.round(RESET_TTL_MS / 60000),
      message: "اگر این رایانامه ثبت شده باشد، پیوند بازیابی رمز به آن ارسال می‌شود.",
    };
  }

  function resetPassword(input) {
    const token = String((input && input.token) || "").trim();
    const password = String((input && input.password) || "");
    if (!token) {
      return { ok: false, status: 400, error: "invalid_token", message: "پیوند بازیابی رمز نامعتبر یا منقضی شده است." };
    }
    const users = readUsers();
    const tokens = readResets();
    const tokenHash = sha256(token);
    const entry = tokens[tokenHash];
    if (!entry || !entry.userId || !entry.expiresAt || entry.expiresAt <= Date.now()) {
      return { ok: false, status: 400, error: "invalid_token", message: "پیوند بازیابی رمز نامعتبر یا منقضی شده است." };
    }
    const user = users[entry.userId];
    if (!user) {
      return { ok: false, status: 400, error: "invalid_token", message: "پیوند بازیابی رمز نامعتبر یا منقضی شده است." };
    }
    const passwordError = validateNewPassword(password, [user.email, user.name, user.phone]);
    if (passwordError) {
      return { ok: false, status: 400, error: "weak_password", message: passwordError };
    }
    const stamp = new Date().toISOString();
    user.passwordHash = hashPassword(password);
    user.passwordUpdatedAt = stamp;
    user.updatedAt = stamp;
    users[user.id] = user;
    writeUsers(users);
    delete tokens[tokenHash];
    for (const [hash, other] of Object.entries(tokens)) {
      if (other && other.userId === user.id) delete tokens[hash];
    }
    writeResets(tokens);
    audit("password_reset", user.id, { email: user.email });
    return { ok: true, user: publicUser(user) };
  }

  function listUsers() {
    return Object.values(readUsers())
      .map(publicUser)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }

  function getUser(id) {
    const user = readUsers()[String(id || "")];
    return user ? publicUser(user) : null;
  }

  return {
    COOKIE_NAME,
    register,
    login,
    authenticate,
    issueSession: (userId) => {
      const user = readUsers()[String(userId || "")];
      return user ? issueSession(user) : null;
    },
    cookieFor,
    clearCookieFor,
    clientIp,
    isSecureRequest,
    requestReset,
    resetPassword,
    listUsers,
    getUser,
    normalizeEmail,
    normalizePhone,
    audit,
  };
}

module.exports = { createAccounts, COOKIE_NAME, normalizeEmail, normalizePhone, isValidEmail, isValidPhone };
