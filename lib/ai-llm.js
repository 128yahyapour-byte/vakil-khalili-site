"use strict";
/**
 * اتصال اختیاری به مدل زبانی سازگار با OpenAI (FreeModel) برای دستیار هوشمند.
 * کلید فقط از متغیر محیطی خوانده می‌شود و هرگز در پاسخ‌ها یا لاگ‌ها نوشته نمی‌شود.
 */

const DEFAULT_BASE = "https://freemodel.in/v1";
const DEFAULT_MODEL = "deepseek-v4.1-flash-1017";

function apiKey() {
  return String(process.env.FREEMODEL_API_KEY || process.env.AI_API_KEY || "").trim();
}

function baseUrl() {
  return String(process.env.FREEMODEL_BASE_URL || DEFAULT_BASE).replace(/\/+$/, "");
}

function modelName() {
  return String(process.env.VK_AI_MODEL || process.env.FREEMODEL_MODEL || DEFAULT_MODEL).trim();
}

function enabled() {
  return Boolean(apiKey());
}

function status() {
  return {
    enabled: enabled(),
    provider: enabled() ? "FreeModel" : null,
    model: enabled() ? modelName() : null,
  };
}

/**
 * Send a chat completion request. Returns { ok, text } or { ok:false, error }.
 * Never logs request or response content.
 */
async function chat(messages, options = {}) {
  const key = apiKey();
  if (!key) return { ok: false, error: "not_configured" };
  if (!Array.isArray(messages) || !messages.length) return { ok: false, error: "bad_messages" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(options.timeoutMs) || 30000);
  try {
    const res = await fetch(baseUrl() + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body: JSON.stringify({
        model: modelName(),
        messages,
        temperature: Number.isFinite(options.temperature) ? options.temperature : 0.2,
        max_tokens: Number.isFinite(options.maxTokens) ? options.maxTokens : 700,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: "provider_" + res.status };
    const data = await res.json().catch(() => null);
    const content =
      data && data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content
        : "";
    const text = String(content || "").trim();
    return text ? { ok: true, text } : { ok: false, error: "empty_response" };
  } catch (error) {
    return { ok: false, error: "network" };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { enabled, status, chat, apiKey, baseUrl, modelName };
