/* پایش خطا و سلامت سرویس (بدون وابستگی بیرونی)
 *
 * شمارنده‌های درون‌حافظه‌ای برای پایش انتشار تدریجی نگه می‌دارد و خطاهای ۵۰۰ را
 * برای بررسی پس از حادثه در فایل JSONL (DATA_DIR/monitor/errors.jsonl) ثبت می‌کند.
 * هیچ داده‌ی شخصی ثبت نمی‌شود: فقط متد، مسیر بدون پارامترهای پرس‌وجو، کد وضعیت و پیام کوتاه.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MAX_RECENT = 40;
const WINDOW_MS = 60 * 60 * 1000; /* یک ساعت */
const LOG_LIMIT_BYTES = 1024 * 1024; /* یک مگابایت؛ پس از آن چرخش به errors.jsonl.1 */
const SLOW_MS = 1000;

function createMonitor(options) {
  const opts = options || {};
  const logFile = opts.logFile || null;
  const version = opts.version || "1.0.0";
  const startedAt = Date.now();
  const stats = { requests: 0, byStatus: {}, errors5xx: 0, slow: 0 };
  const recentErrors = [];
  let lastErrorAt = null;

  function cleanPath(value) {
    const raw = String(value == null ? "" : value).split("?")[0].split("#")[0];
    return raw.length > 300 ? raw.slice(0, 300) : raw;
  }

  function cleanMessage(value) {
    const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    return text.length > 200 ? text.slice(0, 200) : text || "error";
  }

  function appendLog(entry) {
    if (!logFile) return;
    try {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      try {
        const stat = fs.statSync(logFile);
        if (stat.size > LOG_LIMIT_BYTES) fs.renameSync(logFile, logFile + ".1");
      } catch (error) {
        /* فایل هنوز ساخته نشده است */
      }
      fs.appendFileSync(logFile, JSON.stringify(entry) + "\n");
    } catch (error) {
      /* ثبت لاگ نباید جریان اصلی را بشکند */
    }
  }

  function pushError(entry) {
    lastErrorAt = entry.ts;
    recentErrors.push(entry);
    while (recentErrors.length > MAX_RECENT) recentErrors.shift();
    appendLog(entry);
  }

  function recordRequest(info) {
    const source = info || {};
    const status = Number(source.status) || 0;
    stats.requests += 1;
    const key = String(status || "0");
    stats.byStatus[key] = (stats.byStatus[key] || 0) + 1;
    if (Number(source.durationMs) >= SLOW_MS) stats.slow += 1;
    if (status >= 500) {
      stats.errors5xx += 1;
      pushError({
        ts: new Date().toISOString(),
        method: String(source.method || "GET").slice(0, 10),
        path: cleanPath(source.path),
        status,
        message: "http_" + status,
        durationMs: Math.max(0, Math.round(Number(source.durationMs) || 0)),
      });
    }
  }

  /* خطای غیرمنتظره (exception) را برای بررسی ثبت می‌کند؛ شمارش ۵۰۰ در recordRequest انجام می‌شود */
  function recordException(error, info) {
    const source = info || {};
    pushError({
      ts: new Date().toISOString(),
      method: String(source.method || "GET").slice(0, 10),
      path: cleanPath(source.path),
      status: 500,
      message: cleanMessage(error && error.message ? error.message : error),
    });
  }

  function errorsWithin(windowMs) {
    const since = Date.now() - windowMs;
    return recentErrors.filter((entry) => {
      const time = Date.parse(entry.ts);
      return Number.isFinite(time) && time >= since;
    }).length;
  }

  function status() {
    const lastHour = errorsWithin(WINDOW_MS);
    if (lastHour >= 20) return "degraded";
    if (stats.requests >= 50 && lastHour / stats.requests >= 0.1) return "degraded";
    return "ok";
  }

  function snapshot() {
    const uptimeSeconds = Math.floor((Date.now() - startedAt) / 1000);
    let memory = null;
    try {
      memory = process.memoryUsage();
    } catch (error) {
      memory = null;
    }
    return {
      version,
      startedAt: new Date(startedAt).toISOString(),
      uptimeSeconds,
      status: status(),
      requests: stats.requests,
      errors5xx: stats.errors5xx,
      errorsLastHour: errorsWithin(WINDOW_MS),
      slowRequests: stats.slow,
      lastErrorAt,
      byStatus: Object.assign({}, stats.byStatus),
      recentErrors: recentErrors.slice(-10),
      memoryMB: memory ? Math.round((memory.rss / (1024 * 1024)) * 10) / 10 : null,
      node: process.version,
    };
  }

  return { recordRequest, recordException, snapshot, status };
}

module.exports = { createMonitor };
