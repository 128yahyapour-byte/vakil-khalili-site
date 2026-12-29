"use strict";
/**
 * مسیرهای API دستیار و جستجوی هوشمند (/api/ai/*).
 * حریم خصوصی: متن درخواست‌ها و اسناد در جایی ذخیره یا لاگ نمی‌شود.
 * ارسال سند خصوصی به سرور فقط با رضایت صریح (consent === true) پذیرفته می‌شود.
 */

const defaultEngine = require("./ai-engine.js");
const defaultLlm = require("./ai-llm.js");

const MAX_QUESTION = 600;
const MAX_SEARCH = 400;
const MAX_NEED = 600;
const MAX_DOC_TEXT = 20000;
const MAX_COMPARE_TEXT = 15000;

function cleanText(value) {
  return String(value == null ? "" : value).replace(/\r\n/g, "\n").trim();
}

function createAiApi(options = {}) {
  const send = options.sendJson || defaultSendJson;
  const read = options.readBody || defaultReadBody;
  const engine = options.engine || defaultEngine;
  const llm = options.llm || defaultLlm;
  const windowMs = Number(options.rateWindowMs) || 60000;
  const maxRequests = Number(options.rateMax) || 45;
  const hits = new Map();

  function defaultSendJson(response, status, body) {
    const payload = Buffer.from(JSON.stringify(body), "utf8");
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Length": payload.length,
    });
    response.end(payload);
  }

  function defaultReadBody(request, limit) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      request.on("data", (chunk) => {
        size += chunk.length;
        if (size > limit) {
          reject(Object.assign(new Error("payload_too_large"), { code: "payload_too_large" }));
          return;
        }
        chunks.push(chunk);
      });
      request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      request.on("error", reject);
    });
  }

  function rateAllowed(request) {
    const ip = (request && request.socket && request.socket.remoteAddress) || "unknown";
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((time) => now - time < windowMs);
    if (list.length >= maxRequests) {
      hits.set(ip, list);
      return false;
    }
    list.push(now);
    hits.set(ip, list);
    if (hits.size > 2000) {
      for (const [key, times] of hits) {
        if (!times.length || now - times[times.length - 1] > windowMs * 2) hits.delete(key);
      }
    }
    return true;
  }

  async function jsonBody(request, response, limit) {
    let raw;
    try {
      raw = await read(request, limit);
    } catch (error) {
      if (error && (error.code === "payload_too_large" || error.message === "payload_too_large")) {
        send(response, 413, { error: "payload_too_large", message: "حجم متن ارسالی بیش از حد مجاز است." });
        return null;
      }
      send(response, 400, { error: "bad_request", message: "درخواست نامعتبر است." });
      return null;
    }
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch (error) {
      send(response, 400, { error: "bad_json", message: "ساختار درخواست نامعتبر است." });
      return null;
    }
  }

  function aiStatus() {
    const status = typeof llm.status === "function" ? llm.status() : { enabled: typeof llm.enabled === "function" && llm.enabled() };
    return {
      enabled: Boolean(status.enabled),
      provider: status.provider || null,
      model: status.model || null,
    };
  }

  async function searchHandler(request, response) {
    const body = await jsonBody(request, response, 8 * 1024);
    if (!body) return;
    const query = cleanText(body.query);
    if (query.length < 2 || query.length > MAX_SEARCH) {
      send(response, 400, { error: "invalid_query", message: "عبارت جستجو باید بین ۲ تا ۴۰۰ نویسه باشد." });
      return;
    }
    const results = engine.search(query, { limit: 8 });
    send(response, 200, {
      ok: true,
      query,
      mode: "local_semantic",
      results,
      disclaimer: engine.DISCLAIMER,
      privacy: engine.PRIVACY_NOTE,
    });
  }

  function contractPrompt(need, recommendations) {
    const rows = recommendations.map((row, index) => {
      return [
        "[گزینه " + (index + 1) + "] " + row.title,
        row.summary || "",
        row.source && row.source.name ? "منبع: " + row.source.name : "",
        "تاریخ اعتبار: " + (row.validityDate || "ثبت نشده"),
      ]
        .filter(Boolean)
        .join("\n");
    });
    return [
      {
        role: "system",
        content:
          "تو دستیار انتخاب قرارداد در سایت دفتر وکالت خلیلی هستی. فقط با استفاده از گزینه‌های داده‌شده و به زبان فارسی پاسخ بده. " +
          "هرگز نظر حقوقی قطعی یا تضمین نتیجه نده و پاسخ را «نظر وکیل» معرفی نکن. اگر گزینه‌ها به نیاز کاربر نمی‌خورند صریح بگو. " +
          "در حداکثر ۳ جمله توضیح بده کدام گزینه مناسب‌تر است و چرا. به شماره‌ی گزینه‌ها و منبع اشاره کن.",
      },
      {
        role: "user",
        content: "نیاز کاربر:\n" + need + "\n\nگزینه‌های کاتالوگ:\n" + rows.join("\n\n") + "\n\nپاسخ کوتاه:",
      },
    ];
  }

  async function contractHandler(request, response) {
    const body = await jsonBody(request, response, 8 * 1024);
    if (!body) return;
    const need = cleanText(body.need);
    if (need.length < 3 || need.length > MAX_NEED) {
      send(response, 400, { error: "invalid_need", message: "شرح نیاز باید بین ۳ تا ۶۰۰ نویسه باشد." });
      return;
    }
    const recommendations = engine.contractRecommendations(need, { limit: 3 });
    if (!recommendations.length) {
      send(response, 200, {
        ok: true,
        mode: aiStatus().enabled ? "hybrid" : "local",
        need,
        recommendations: [],
        message: "برای این نیاز، قرارداد متناظری در کاتالوگ پیدا نشد؛ عبارت دیگری بنویسید یا با دفتر تماس بگیرید.",
        disclaimer: engine.DISCLAIMER,
      });
      return;
    }

    let assistantNote = "";
    let mode = "local";
    let fallbackNote = "";
    if (aiStatus().enabled) {
      const res = await llm.chat(contractPrompt(need, recommendations), { maxTokens: 350, temperature: 0.15 });
      if (res && res.ok) {
        assistantNote = res.text;
        mode = "hybrid";
      } else {
        fallbackNote = "ارتباط با مدل هوش مصنوعی برقرار نشد؛ انتخاب‌ها بر پایه‌ی رتبه‌بندی محلی نمایش داده می‌شوند.";
      }
    }
    send(response, 200, {
      ok: true,
      mode,
      need,
      recommendations,
      assistantNote,
      fallbackNote,
      answerLabel: "پیشنهاد دستیار (آموزشی، نه نظر وکیل)",
      disclaimer: engine.DISCLAIMER,
      privacy: engine.PRIVACY_NOTE,
    });
  }

  function assistPrompt(question, contextText) {
    return [
      {
        role: "system",
        content:
          "تو دستیار توضیح ساده‌ی منابع حقوقی در سایت دفتر وکالت خلیلی هستی. فقط بر پایه‌ی منابع داده‌شده پاسخ بده. " +
          "پاسخ را کوتاه، ساده و فارسی بنویس و کنار هر نکته منبع را با شماره‌ی «[منبع N]» ذکر کن. " +
          "اگر منابع برای پاسخ کافی نیستند صریح بگو. هرگز پاسخ را «نظر وکیل» یا مشاوره‌ی قطعی معرفی نکن و نتیجه‌ی پرونده را تضمین نکن.",
      },
      {
        role: "user",
        content: "پرسش کاربر:\n" + question + "\n\nمنابع موجود:\n" + contextText + "\n\nپاسخ:",
      },
    ];
  }

  async function assistHandler(request, response) {
    const body = await jsonBody(request, response, 8 * 1024);
    if (!body) return;
    const question = cleanText(body.question);
    if (question.length < 2 || question.length > MAX_QUESTION) {
      send(response, 400, { error: "invalid_question", message: "پرسش باید بین ۲ تا ۶۰۰ نویسه باشد." });
      return;
    }
    const ctx = engine.assistantContext(question, { limit: 4 });
    if (ctx.insufficient) {
      send(response, 200, {
        ok: true,
        insufficient: true,
        mode: aiStatus().enabled ? "hybrid" : "local",
        question,
        answer: "در منابع موجود سایت پاسخ روشنی برای این پرسش پیدا نشد؛ عبارت دیگری را جستجو کنید یا با دفتر تماس بگیرید.",
        sources: [],
        answerLabel: "پاسخ دستیار (آموزشی، نه نظر وکیل)",
        disclaimer: engine.DISCLAIMER,
      });
      return;
    }

    let answer = engine.localAssistAnswer(question, ctx.results);
    let mode = "local";
    let note = "پاسخ از خلاصه‌ی منابع محلی ساخته شده است.";
    if (aiStatus().enabled) {
      const res = await llm.chat(assistPrompt(question, ctx.contextText), { maxTokens: 600, temperature: 0.15 });
      if (res && res.ok) {
        answer = res.text;
        mode = "ai";
        note = "پاسخ با مدل زبانی و بر پایه‌ی منابع همین سایت ساخته شده و باید با متن منبع مقایسه شود.";
      } else {
        note = "ارتباط با مدل هوش مصنوعی برقرار نشد؛ پاسخ محلی بر پایه‌ی منابع نمایش داده می‌شود.";
      }
    }
    send(response, 200, {
      ok: true,
      insufficient: false,
      mode,
      question,
      answer,
      note,
      sources: ctx.results,
      answerLabel: "پاسخ دستیار (آموزشی، نه نظر وکیل)",
      disclaimer: engine.DISCLAIMER,
      privacy: engine.PRIVACY_NOTE,
    });
  }

  function consentError(response) {
    send(response, 400, {
      error: "consent_required",
      message: "برای ارسال متن سند به سرور، رضایت شما لازم است. تیک رضایت را بزنید یا از حالت محلی استفاده کنید.",
    });
  }

  function summarizePrompt(text) {
    return [
      {
        role: "system",
        content:
          "تو دستیار خلاصه‌سازی اسناد حقوقی هستی. متن را فقط خلاصه کن و به زبان فارسی ساده بنویس. " +
          "چهار تا شش نکته‌ی کلیدی شامل تعهدات، مبالغ، مدت‌ها، شروط فسخ و جریمه‌ها را فهرست کن. " +
          "هیچ نظر حقوقی قطعی یا توصیه‌ی وکالتی نده و در پایان بگو این خلاصه جایگزین بررسی سند توسط وکیل نیست.",
      },
      {
        role: "user",
        content: "متن سند:\n" + text + "\n\nخلاصه‌ی کمکی:",
      },
    ];
  }

  async function summarizeHandler(request, response) {
    const body = await jsonBody(request, response, 80 * 1024);
    if (!body) return;
    if (body.consent !== true) {
      consentError(response);
      return;
    }
    const text = cleanText(body.text);
    if (text.length < 20 || text.length > MAX_DOC_TEXT) {
      send(response, 400, { error: "invalid_text", message: "متن سند باید بین ۲۰ تا ۲۰۰۰۰ نویسه باشد." });
      return;
    }
    const local = engine.localSummary(text);
    if (!local.ok) {
      send(response, 400, { error: "invalid_text", message: "متن سند قابل خلاصه‌سازی نیست." });
      return;
    }

    let mode = "local";
    let summary = local.summary;
    let note = "مدل هوش مصنوعی پیکربندی نشده بود؛ خلاصه‌ی محلی محاسبه شد. متن در سرور ذخیره نشد.";
    let redactionApplied = false;

    if (aiStatus().enabled) {
      const redacted = engine.redactPII(text);
      redactionApplied = true;
      const res = await llm.chat(summarizePrompt(redacted), { maxTokens: 550, temperature: 0.15 });
      if (res && res.ok) {
        mode = "ai";
        summary = res.text;
        note = "خلاصه با مدل زبانی و با رضایت شما ساخته شد. ایمیل، شماره تلفن، کد ملی و شماره کارت پیش از ارسال حذف شده بود.";
      } else {
        note = "ارتباط با مدل هوش مصنوعی برقرار نشد؛ خلاصه‌ی محلی محاسبه شد. متن در سرور ذخیره نشد.";
      }
    }

    send(response, 200, {
      ok: true,
      mode,
      summary,
      keyPoints: local.keyPoints || [],
      sentenceCount: local.sentenceCount,
      wordCount: local.wordCount,
      redactionApplied,
      note,
      disclaimer: engine.DISCLAIMER,
      privacy: engine.PRIVACY_NOTE,
    });
  }

  function comparePrompt(first, second) {
    return [
      {
        role: "system",
        content:
          "تو دستیار مقایسه‌ی دو سند حقوقی هستی. فقط تفاوت‌ها و شباهت‌های متنی دو سند را به زبان فارسی ساده و کوتاه بیان کن. " +
          "هیچ ارزیابی حقوقی قطعی، توصیه‌ی وکالتی یا تضمین نتیجه نده. اگر متن‌ها برای مقایسه کافی نیستند بگو.",
      },
      {
        role: "user",
        content: "سند اول:\n" + first + "\n\nسند دوم:\n" + second + "\n\nمقایسه‌ی کمکی (تفاوت‌ها و شباهت‌های مهم):",
      },
    ];
  }

  async function compareHandler(request, response) {
    const body = await jsonBody(request, response, 120 * 1024);
    if (!body) return;
    if (body.consent !== true) {
      consentError(response);
      return;
    }
    const first = cleanText(body.first);
    const second = cleanText(body.second);
    if (
      first.length < 20 ||
      second.length < 20 ||
      first.length > MAX_COMPARE_TEXT ||
      second.length > MAX_COMPARE_TEXT
    ) {
      send(response, 400, { error: "invalid_text", message: "متن هر سند باید بین ۲۰ تا ۱۵۰۰۰ نویسه باشد." });
      return;
    }
    const local = engine.localCompare(first, second);
    if (!local.ok) {
      send(response, 400, { error: "invalid_text", message: "متن اسناد قابل مقایسه نیست." });
      return;
    }

    let mode = "local";
    let aiSummary = "";
    let note = "مدل هوش مصنوعی پیکربندی نشده بود؛ مقایسه‌ی محلی محاسبه شد. متن در سرور ذخیره نشد.";
    let redactionApplied = false;

    if (aiStatus().enabled) {
      const redactedFirst = engine.redactPII(first);
      const redactedSecond = engine.redactPII(second);
      redactionApplied = true;
      const res = await llm.chat(comparePrompt(redactedFirst, redactedSecond), { maxTokens: 550, temperature: 0.15 });
      if (res && res.ok) {
        mode = "ai";
        aiSummary = res.text;
        note = "مقایسه با مدل زبانی و با رضایت شما ساخته شد. ایمیل، شماره تلفن، کد ملی و شماره کارت پیش از ارسال حذف شده بود.";
      } else {
        note = "ارتباط با مدل هوش مصنوعی برقرار نشد؛ مقایسه‌ی محلی محاسبه شد. متن در سرور ذخیره نشد.";
      }
    }

    send(response, 200, {
      ok: true,
      mode,
      aiSummary,
      similarity: local.similarity,
      sharedTerms: local.sharedTerms,
      onlyFirstTerms: local.onlyFirstTerms,
      onlySecondTerms: local.onlySecondTerms,
      onlyFirst: local.onlyFirst,
      onlySecond: local.onlySecond,
      shared: local.shared,
      redactionApplied,
      note,
      disclaimer: engine.DISCLAIMER,
      privacy: engine.PRIVACY_NOTE,
    });
  }

  async function handle(request, response, pathname) {
    try {
      if (!rateAllowed(request)) {
        send(response, 429, { error: "rate_limited", message: "درخواست‌ها بیش از حد سریع است؛ کمی بعد دوباره تلاش کنید." });
        return;
      }

      if (pathname === "/api/ai/status" && request.method === "GET") {
        const index = engine.ensureIndex();
        const ai = aiStatus();
        send(response, 200, {
          ok: true,
          aiAvailable: ai.enabled,
          mode: ai.enabled ? "hybrid" : "local",
          provider: ai.provider,
          model: ai.model,
          repository: {
            total: index.docs.length,
            catalog: index.docs.filter((doc) => doc.kind === "catalog").length,
            articles: index.docs.filter((doc) => doc.kind === "article").length,
          },
          privacy: engine.PRIVACY_NOTE,
          disclaimer: engine.DISCLAIMER,
        });
        return;
      }
      if (pathname === "/api/ai/search" && request.method === "POST") {
        await searchHandler(request, response);
        return;
      }
      if (pathname === "/api/ai/contract" && request.method === "POST") {
        await contractHandler(request, response);
        return;
      }
      if (pathname === "/api/ai/assist" && request.method === "POST") {
        await assistHandler(request, response);
        return;
      }
      if (pathname === "/api/ai/document/summarize" && request.method === "POST") {
        await summarizeHandler(request, response);
        return;
      }
      if (pathname === "/api/ai/document/compare" && request.method === "POST") {
        await compareHandler(request, response);
        return;
      }
      if (pathname.startsWith("/api/ai/")) {
        send(response, 404, { error: "not_found", message: "این مسیر هوش مصنوعی پیدا نشد." });
        return;
      }
    } catch (error) {
      send(response, 500, { error: "ai_error", message: "خطای غیرمنتظره در سرویس هوش مصنوعی؛ دوباره تلاش کنید." });
    }
  }

  return handle;
}

module.exports = { createAiApi };
