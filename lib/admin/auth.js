"use strict";
/**
 * احراز هویت و نقش‌های پنل مدیریت اختصاصی (بدون وابستگی بیرونی).
 *
 * - رمز عبور با scrypt و نمک تصادفی ذخیره می‌شود (هیچ رمزی در فایل نیست).
 * - نشست با کوکی امضاشده‌ی HttpOnly/SameSite=Strict نگه داشته می‌شود؛ توکن CSRF
 *   داخل همان نشست امضاشده است و برای درخواست‌های تغییردهنده لازم است.
 * - محدودیت تلاش ورود: پنج تلاش ناموفق در پنجره‌ی ۱۵ دقیقه‌ای => قفل ۱۵ دقیقه‌ای.
 * - کاربر اول از متغیر محیطی ADMIN_PASSWORD (یا ADMIN_TOKEN) ساخته می‌شود.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const COOKIE_NAME = "vk_admin_session";
const ROLE_NAMES = { admin: "مدیر", editor: "ویرایشگر", support: "پشتیبان" };

const PERMISSIONS = {
  admin: new Set([
    "content:read", "content:write", "content:tasks",
    "shop:read", "shop:write", "payments:refund",
    "entities:write", "report:read", "audit:read",
    "backup", "users",
  ]),
  editor: new Set([
    "content:read", "content:write", "content:tasks",
    "shop:read", "report:read",
  ]),
  support: new Set(["content:read", "shop:read", "report:read"]),
};

function hasPermission(role, permission) {
  return Boolean(PERMISSIONS[role] && PERMISSIONS[role].has(permission));
}

function isRole(role) {
  return Object.prototype.hasOwnProperty.call(PERMISSIONS, role);
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function safeEqualText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) {
    /* زمان ثابت برای 길اه‌ی نابرابر هم انجام می‌شود */
    crypto.timingSafeEqual(left, left);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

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

/* هش ساختگی برای یکسان‌کردن زمان پاسخ وقتی کاربر وجود ندارد */
const DUMMY_HASH = hashPassword("dummy-password-not-used-anywhere");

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

function clientIp(request, env) {
  const trust = env && env.TRUST_PROXY === "1";
  if (trust) {
    const forwarded = String(request.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (forwarded) return forwarded;
  }
  return (request.socket && request.socket.remoteAddress) || "unknown";
}

function isSecureRequest(request) {
  if (request.socket && request.socket.encrypted) return true;
  const proto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return proto === "https";
}

function createAuth(options) {
  const env = options.env || process.env;
  const adminDir = options.adminDir;
  const onEvent = typeof options.onEvent === "function" ? options.onEvent : function () {};
  const now = typeof options.now === "function" ? options.now : () => Date.now();

  const usersFile = path.join(adminDir, "users.json");
  const keyFile = path.join(adminDir, "session.key");
  const loginWindowMs = Number(env.LOGIN_WINDOW_MS) > 0 ? Number(env.LOGIN_WINDOW_MS) : 15 * 60 * 1000;
  const loginLockMs = Number(env.LOGIN_LOCK_MS) > 0 ? Number(env.LOGIN_LOCK_MS) : 15 * 60 * 1000;
  const loginMaxAttempts = Number(env.LOGIN_MAX_ATTEMPTS) > 0 ? Number(env.LOGIN_MAX_ATTEMPTS) : 5;
  const sessionTtlSec = Number(env.SESSION_TTL_SECONDS) > 0 ? Number(env.SESSION_TTL_SECONDS) : 8 * 60 * 60;

  const lockState = new Map();
  let secretCache = null;
  let usersCache = null;

  function ensureDir() {
    fs.mkdirSync(adminDir, { recursive: true });
  }

  function readUsers() {
    if (usersCache) return usersCache;
    try {
      const parsed = JSON.parse(fs.readFileSync(usersFile, "utf8"));
      usersCache = parsed && parsed.users && typeof parsed.users === "object" ? parsed.users : {};
    } catch (error) {
      usersCache = {};
    }
    return usersCache;
  }

  function writeUsers(users) {
    ensureDir();
    const tmp = usersFile + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({ users }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, usersFile);
    usersCache = users;
  }

  function getSecret() {
    if (secretCache) return secretCache;
    const fromEnv = String(env.SESSION_SECRET || "").trim();
    if (fromEnv.length >= 16) {
      secretCache = fromEnv;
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
      /* اگر نوشته نشد، فقط در حافظه می‌ماند */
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
      username: user.username,
      role: user.role,
      roleLabel: ROLE_NAMES[user.role] || user.role,
      createdAt: user.createdAt || null,
      updatedAt: user.updatedAt || null,
    };
  }

  function createSessionToken(user) {
    const ttl = sessionTtlSec;
    const payload = {
      u: user.username,
      r: user.role,
      c: crypto.randomBytes(18).toString("base64url"),
      e: Math.floor(now() / 1000) + ttl,
      p: user.passwordUpdatedAt || "",
    };
    return { token: signPayload(payload), csrfToken: payload.c, expiresAt: payload.e };
  }

  function bootstrap() {
    ensureDir();
    const users = readUsers();
    const exists = Object.keys(users).length > 0;
    if (exists) return { configured: true, users: Object.keys(users).length, created: false };

    const password = String(env.ADMIN_PASSWORD || env.ADMIN_TOKEN || "");
    if (password.length < 8) {
      return { configured: false, users: 0, created: false };
    }
    const username = String(env.ADMIN_USER || "admin").trim().toLowerCase() || "admin";
    const stamp = new Date(now()).toISOString();
    users[username] = {
      username,
      role: "admin",
      passwordHash: hashPassword(password),
      createdAt: stamp,
      updatedAt: stamp,
      passwordUpdatedAt: stamp,
    };
    writeUsers(users);
    onEvent("bootstrap", { username }, username);
    return { configured: true, users: 1, created: true };
  }

  function isConfigured() {
    return Object.keys(readUsers()).length > 0;
  }

  function checkLock(key) {
    const entry = lockState.get(key);
    if (!entry) return { locked: false, retryAfter: 0 };
    const current = now();
    if (entry.lockedUntil && entry.lockedUntil > current) {
      return { locked: true, retryAfter: Math.ceil((entry.lockedUntil - current) / 1000) };
    }
    if (entry.lockedUntil && entry.lockedUntil <= current) {
      lockState.delete(key);
      return { locked: false, retryAfter: 0 };
    }
    entry.fails = (entry.fails || []).filter((time) => current - time < loginWindowMs);
    if (!entry.fails.length) lockState.delete(key);
    return { locked: false, retryAfter: 0 };
  }

  function registerFailure(key) {
    const current = now();
    const entry = lockState.get(key) || { fails: [], lockedUntil: 0 };
    entry.fails = (entry.fails || []).filter((time) => current - time < loginWindowMs);
    entry.fails.push(current);
    if (entry.fails.length >= loginMaxAttempts) {
      entry.lockedUntil = current + loginLockMs;
      entry.fails = [];
    }
    lockState.set(key, entry);
    if (lockState.size > 5000) {
      for (const [k, value] of lockState) {
        if (!value.lockedUntil || value.lockedUntil < current) lockState.delete(k);
      }
    }
    return entry;
  }

  function login(input) {
    const username = String(input.username || "").trim().toLowerCase();
    const password = String(input.password || "");
    const ip = String(input.ip || "unknown");
    if (!username || !password) {
      return { ok: false, status: 400, error: "missing_credentials", message: "نام کاربری و رمز عبور را وارد کنید." };
    }
    const users = readUsers();
    if (!Object.keys(users).length) {
      return { ok: false, status: 503, error: "not_configured", message: "حساب مدیر هنوز تنظیم نشده است." };
    }

    const key = sha256(ip + "|" + username).slice(0, 32);
    const lock = checkLock(key);
    if (lock.locked) {
      onEvent("login_locked", { username, ip, retryAfter: lock.retryAfter }, username);
      return {
        ok: false,
        status: 429,
        error: "login_locked",
        message: "تلاش‌های ناموفق زیاد است؛ ورود موقتاً قفل شد. کمی بعد دوباره تلاش کنید.",
        retryAfter: lock.retryAfter,
      };
    }

    const user = users[username];
    const valid = user ? verifyPassword(password, user.passwordHash) : verifyPassword(password, DUMMY_HASH) && false;
    if (!valid) {
      const entry = registerFailure(key);
      const lockedNow = entry.lockedUntil > now();
      onEvent("login_failed", { username, ip, locked: lockedNow }, username);
      if (lockedNow) {
        return {
          ok: false,
          status: 429,
          error: "login_locked",
          message: "تلاش‌های ناموفق زیاد است؛ ورود موقتاً قفل شد.",
          retryAfter: Math.ceil((entry.lockedUntil - now()) / 1000),
        };
      }
      return { ok: false, status: 401, error: "invalid_credentials", message: "نام کاربری یا رمز عبور نادرست است." };
    }

    lockState.delete(key);
    const session = createSessionToken(user);
    onEvent("login_success", { username, ip }, username);
    return {
      ok: true,
      variant: "cookie",
      token: session.token,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      user: publicUser(user),
    };
  }

  function authenticate(request) {
    const apiToken = String(env.ADMIN_TOKEN || "").trim();
    const givenToken = String(request.headers["x-admin-token"] || "").trim();
    if (apiToken && givenToken && safeEqualText(givenToken, apiToken)) {
      return { username: "api-token", role: "admin", roleLabel: ROLE_NAMES.admin, via: "token", csrfToken: "" };
    }
    const cookies = parseCookies(request.headers.cookie);
    const raw = cookies[COOKIE_NAME];
    if (!raw) return null;
    const payload = verifySigned(raw);
    if (!payload || typeof payload.u !== "string" || typeof payload.r !== "string") return null;
    if (typeof payload.e !== "number" || payload.e * 1000 <= now()) return null;
    const user = readUsers()[payload.u];
    if (!user) return null;
    if ((user.passwordUpdatedAt || "") !== (payload.p || "")) return null;
    if (user.role !== payload.r) return null;
    return {
      username: user.username,
      role: user.role,
      roleLabel: ROLE_NAMES[user.role] || user.role,
      via: "cookie",
      csrfToken: String(payload.c || ""),
      expiresAt: payload.e,
    };
  }

  function cookieFor(request, token) {
    const parts = [
      COOKIE_NAME + "=" + token,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      "Max-Age=" + sessionTtlSec,
    ];
    if (isSecureRequest(request)) parts.push("Secure");
    return parts.join("; ");
  }

  function clearCookieFor(request) {
    const parts = [COOKIE_NAME + "=", "Path=/", "HttpOnly", "SameSite=Strict", "Max-Age=0"];
    if (isSecureRequest(request)) parts.push("Secure");
    return parts.join("; ");
  }

  function validateUsername(username) {
    return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(username);
  }

  function validateNewPassword(password, username) {
    const text = String(password || "");
    if (text.length < 10) return "رمز عبور باید دست‌کم ۱۰ نویسه باشد.";
    if (text.length > 200) return "رمز عبور بیش از حد بلند است.";
    if (username && text.toLowerCase() === username.toLowerCase()) return "رمز عبور نباید با نام کاربری یکی باشد.";
    return null;
  }

  function listUsers() {
    return Object.values(readUsers()).map(publicUser);
  }

  function createUser(input) {
    const username = String(input.username || "").trim().toLowerCase();
    if (!validateUsername(username)) {
      return { ok: false, status: 400, error: "invalid_username", message: "نام کاربری باید ۳ تا ۳۲ نویسه‌ی لاتین کوچک، رقم، نقطه، خط تیره یا زیرخط باشد." };
    }
    const role = String(input.role || "editor");
    if (!isRole(role)) {
      return { ok: false, status: 400, error: "invalid_role", message: "نقش انتخاب‌شده معتبر نیست." };
    }
    const passwordError = validateNewPassword(input.password, username);
    if (passwordError) return { ok: false, status: 400, error: "weak_password", message: passwordError };
    const users = readUsers();
    if (users[username]) {
      return { ok: false, status: 409, error: "user_exists", message: "این نام کاربری از پیش ثبت شده است." };
    }
    const stamp = new Date(now()).toISOString();
    users[username] = {
      username,
      role,
      passwordHash: hashPassword(input.password),
      createdAt: stamp,
      updatedAt: stamp,
      passwordUpdatedAt: stamp,
    };
    writeUsers(users);
    onEvent("user_create", { username, role }, input.actor || "admin");
    return { ok: true, user: publicUser(users[username]) };
  }

  function adminCount(users, excluding) {
    return Object.values(users).filter((user) => user.role === "admin" && user.username !== excluding).length;
  }

  function updateUser(username, input) {
    const target = String(username || "").toLowerCase();
    const users = readUsers();
    const user = users[target];
    if (!user) return { ok: false, status: 404, error: "not_found", message: "کاربر پیدا نشد." };
    const next = Object.assign({}, user);
    if (typeof input.role === "string") {
      if (!isRole(input.role)) return { ok: false, status: 400, error: "invalid_role", message: "نقش انتخاب‌شده معتبر نیست." };
      if (user.role === "admin" && input.role !== "admin" && adminCount(users, target) === 0) {
        return { ok: false, status: 409, error: "last_admin", message: "دست‌کم یک مدیر باید باقی بماند." };
      }
      next.role = input.role;
    }
    if (typeof input.password === "string" && input.password !== "") {
      const passwordError = validateNewPassword(input.password, target);
      if (passwordError) return { ok: false, status: 400, error: "weak_password", message: passwordError };
      next.passwordHash = hashPassword(input.password);
      next.passwordUpdatedAt = new Date(now()).toISOString();
    }
    next.updatedAt = new Date(now()).toISOString();
    users[target] = next;
    writeUsers(users);
    onEvent("user_update", { username: target, role: next.role, passwordChanged: Boolean(input.password) }, input.actor || "admin");
    return { ok: true, user: publicUser(next) };
  }

  function deleteUser(username, actor) {
    const target = String(username || "").toLowerCase();
    const users = readUsers();
    const user = users[target];
    if (!user) return { ok: false, status: 404, error: "not_found", message: "کاربر پیدا نشد." };
    if (actor && actor.username === target) {
      return { ok: false, status: 409, error: "self_delete", message: "نمی‌توانید حساب خودتان را حذف کنید." };
    }
    if (user.role === "admin" && adminCount(users, target) === 0) {
      return { ok: false, status: 409, error: "last_admin", message: "دست‌کم یک مدیر باید باقی بماند." };
    }
    delete users[target];
    writeUsers(users);
    onEvent("user_delete", { username: target }, (actor && actor.username) || "admin");
    return { ok: true };
  }

  function changePassword(session, input) {
    if (!session || session.via !== "cookie") {
      return { ok: false, status: 403, error: "session_required", message: "برای تغییر رمز باید با نام کاربری وارد شده باشید." };
    }
    const users = readUsers();
    const user = users[session.username];
    if (!user) return { ok: false, status: 404, error: "not_found", message: "کاربر پیدا نشد." };
    if (!verifyPassword(input.currentPassword || "", user.passwordHash)) {
      return { ok: false, status: 400, error: "wrong_password", message: "رمز عبور فعلی نادرست است." };
    }
    const passwordError = validateNewPassword(input.newPassword, user.username);
    if (passwordError) return { ok: false, status: 400, error: "weak_password", message: passwordError };
    const stamp = new Date(now()).toISOString();
    user.passwordHash = hashPassword(input.newPassword);
    user.passwordUpdatedAt = stamp;
    user.updatedAt = stamp;
    users[user.username] = user;
    writeUsers(users);
    onEvent("password_change", { username: user.username }, user.username);
    const sessionNext = createSessionToken(user);
    return { ok: true, token: sessionNext.token, csrfToken: sessionNext.csrfToken, expiresAt: sessionNext.expiresAt, user: publicUser(user) };
  }

  function countUsers() {
    return Object.keys(readUsers()).length;
  }

  return {
    COOKIE_NAME,
    ROLE_NAMES,
    bootstrap,
    isConfigured,
    login,
    authenticate,
    hasPermission,
    clientIp,
    isSecureRequest,
    parseCookies,
    cookieFor,
    clearCookieFor,
    listUsers,
    createUser,
    updateUser,
    deleteUser,
    changePassword,
    countUsers,
    createSessionFor: (username) => {
      const user = readUsers()[String(username || "").toLowerCase()];
      return user ? createSessionToken(user) : null;
    },
    _internal: { hashPassword, verifyPassword, readUsers, sha256 },
  };
}

module.exports = { createAuth, hasPermission, ROLE_NAMES, COOKIE_NAME, parseCookies, clientIp, isSecureRequest };
