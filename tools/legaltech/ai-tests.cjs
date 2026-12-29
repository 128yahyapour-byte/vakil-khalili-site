"use strict";
/**
 * تست‌های موتور جستجوی معنایی، دستیار منبع‌محور و کنترل حریم خصوصی اسناد.
 * اجرا: node tools/legaltech/ai-tests.cjs
 */

const assert = require("node:assert/strict");
const engine = require("../../lib/ai-engine.js");
const { createAiApi } = require("../../lib/ai-http.js");

let checks = 0;
let failures = 0;

function test(name, fn) {
  try {
    fn();
    checks += 1;
  } catch (error) {
    failures += 1;
    console.error("FAIL: " + name + " — " + error.message);
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    checks += 1;
  } catch (error) {
    failures += 1;
    console.error("FAIL: " + name + " — " + error.message);
  }
}

function fakeResponse() {
  return {
    status: 0,
    body: null,
    writeHead(status) {
      this.status = status;
    },
    end(payload) {
      const text = Buffer.isBuffer(payload) ? payload.toString("utf8") : String(payload || "");
      try {
        this.body = JSON.parse(text);
      } catch (error) {
        this.body = text;
      }
    },
  };
}

function fakeRequest(method) {
  return { method, socket: { remoteAddress: "127.0.0.1" } };
}

function apiWith(body, llm) {
  return createAiApi({
    readBody: async () => (body === undefined ? "" : JSON.stringify(body)),
    llm,
  });
}

const sampleContract =
  "قرارداد اجاره واحد مسکونی بین موجر و مستأجر منعقد می‌شود. مدت اجاره دو سال است و مبلغ ودیعه ۱۵۰ میلیون تومان تعیین شد. " +
  "مستأجر متعهد است اجاره‌بها را هر ماه تا پنجم ماه بعد پرداخت کند. در صورت تأخیر بیش از پانزده روز، موجر حق فسخ دارد. " +
  "شماره تماس موجر ۰۹۱۵۱۲۳۴۵۶۷ است و ایمیل او landlord@example.com است. کد ملی موجر ۰۴۹۹۳۷۶۲۶۹ و شماره کارت ۶۰۳۷-۹۹۱۲-۳۴۵۶-۷۸۹۰ است.";

const sampleSecond =
  "قرارداد اجاره واحد تجاری بین موجر و مستأجر منعقد می‌شود. مدت اجاره یک سال است و مبلغ ودیعه ۵۰ میلیون تومان تعیین شد. " +
  "مستأجر متعهد است اجاره‌بها را هر ماه تا دهم ماه بعد پرداخت کند. در صورت تأخیر بیش از سی روز، موجر حق فسخ دارد و وجه التزام روزانه ۵۰۰ هزار تومان است.";

async function main() {
  engine.resetCache();
  const index = engine.ensureIndex();
  test("index loads catalog and articles", () => {
    assert.ok(index.docs.length > 5000, "مخزن باید بیش از ۵۰۰۰ سند داشته باشد");
    assert.ok(index.docs.some((doc) => doc.kind === "catalog"));
    assert.ok(index.docs.some((doc) => doc.kind === "article"));
  });

  test("semantic search finds lease contract", () => {
    const results = engine.search("اجاره مغازه تجاری", { limit: 8 });
    assert.ok(results.length > 0, "باید نتیجه وجود داشته باشد");
    assert.ok(
      results.some((row) => row.productType === "contract" && row.id.includes("lease")),
      "باید قرارداد اجاره در نتایج باشد",
    );
  });

  test("semantic search expands concepts for startup", () => {
    const results = engine.search("استارتاپ و سرمایه‌گذاری", { limit: 8 });
    assert.ok(results.length > 0);
    assert.ok(results.some((row) => row.matchedConcepts.includes("کسب‌وکار و قرارداد")));
  });

  test("article results include source and validity date", () => {
    const results = engine.search("مهریه ازدواج", { limit: 8 });
    assert.ok(results.length > 0);
    for (const row of results) {
      assert.ok(row.source && row.source.name, "منبع باید نام داشته باشد");
      if (row.kind === "article") {
        assert.ok(row.validityDate, "تاریخ اعتبار باید ذکر شود");
        assert.equal(row.validityStatus, "needs_review");
      }
    }
  });

  test("contract recommendations only return contracts", () => {
    const rows = engine.contractRecommendations("برای اجاره مغازه چه قراردادی لازم دارم؟");
    assert.ok(rows.length > 0);
    for (const row of rows) {
      assert.equal(row.productType, "contract");
      assert.ok(row.reason);
      assert.ok(row.source && row.source.name);
    }
  });

  test("assistant context refuses unsupported question", () => {
    const ctx = engine.assistantContext("zzzz qqqq xyzabc");
    assert.equal(ctx.insufficient, true);
  });

  test("assistant answer mentions source and not a lawyer opinion", () => {
    const ctx = engine.assistantContext("مهریه به نرخ روز چگونه محاسبه می‌شود؟");
    assert.equal(ctx.insufficient, false);
    assert.ok(ctx.results.length > 0);
    const answer = engine.localAssistAnswer("مهریه", ctx.results);
    assert.ok(answer.includes("منبع"));
    assert.ok(answer.includes("جایگزین بررسی پرونده"));
  });

  test("local summary stays shorter and has key points", () => {
    const result = engine.localSummary(sampleContract);
    assert.equal(result.ok, true);
    assert.equal(result.mode, "local");
    assert.ok(result.keyPoints.length > 0);
    assert.ok(result.summary.length > 0 && result.summary.length <= sampleContract.length);
  });

  test("local comparison reports similarity and differences", () => {
    const same = engine.localCompare(sampleContract, sampleContract);
    assert.ok(same.similarity >= 90);
    const diff = engine.localCompare(sampleContract, sampleSecond);
    assert.ok(diff.similarity < 90);
    assert.ok(diff.onlyFirst.length > 0 || diff.onlySecond.length > 0);
  });

  test("PII redaction removes email phone national id and card", () => {
    const redacted = engine.redactPII(sampleContract);
    assert.ok(!redacted.includes("landlord@example.com"));
    assert.ok(!redacted.includes("۰۹۱۵۱۲۳۴۵۶۷"));
    assert.ok(!redacted.includes("۰۴۹۹۳۷۶۲۶۹"));
    assert.ok(!redacted.includes("۶۰۳۷-۹۹۱۲-۳۴۵۶-۷۸۹۰"));
    assert.ok(!redacted.includes("09151234567"));
    assert.ok(redacted.includes("[ایمیل]") || redacted.includes("[شماره تلفن]"));
  });

  const mockLlm = {
    calls: [],
    status() {
      return { enabled: true, provider: "Mock", model: "mock-model" };
    },
    async chat(messages) {
      this.calls.push(messages);
      return { ok: true, text: "پاسخ آزمایشی از مدل" };
    },
  };

  await testAsync("status endpoint reports modes and counts", async () => {
    const api = createAiApi({ readBody: async () => "", llm: mockLlm });
    const res = fakeResponse();
    await api(fakeRequest("GET"), res, "/api/ai/status");
    assert.equal(res.status, 200);
    assert.equal(res.body.aiAvailable, true);
    assert.ok(res.body.repository.catalog >= 217);
    assert.ok(res.body.repository.articles > 5000);
    assert.ok(res.body.disclaimer.includes("نظر وکیل"));
  });

  await testAsync("search endpoint returns source-grounded results", async () => {
    const api = apiWith({ query: "مبایعه نامه خرید خانه" });
    const res = fakeResponse();
    await api(fakeRequest("POST"), res, "/api/ai/search");
    assert.equal(res.status, 200);
    assert.ok(res.body.results.length > 0);
    assert.ok(res.body.results.every((row) => row.source && row.source.name));
  });

  await testAsync("assistant endpoint uses model and returns sources", async () => {
    const llm = { calls: [], status: mockLlm.status, chat: mockLlm.chat };
    const api = apiWith({ question: "مهریه به نرخ روز چگونه محاسبه می‌شود؟" }, llm);
    const res = fakeResponse();
    await api(fakeRequest("POST"), res, "/api/ai/assist");
    assert.equal(res.status, 200);
    assert.equal(res.body.mode, "ai");
    assert.ok(res.body.sources.length > 0);
    assert.ok(res.body.disclaimer.includes("جایگزین نظر وکیل"));
    assert.ok(llm.calls.length === 1);
    const promptText = llm.calls[0].map((message) => message.content).join("\n");
    assert.ok(promptText.includes("منبع"));
  });

  await testAsync("document summary requires explicit consent", async () => {
    const llm = { calls: [], status: mockLlm.status, chat: mockLlm.chat };
    const api = apiWith({ text: sampleContract, consent: false }, llm);
    const res = fakeResponse();
    await api(fakeRequest("POST"), res, "/api/ai/document/summarize");
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "consent_required");
    assert.equal(llm.calls.length, 0);
  });

  await testAsync("document summary redacts PII and is not logged", async () => {
    const llm = { calls: [], status: mockLlm.status, chat: mockLlm.chat };
    const logs = [];
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;
    console.log = (...args) => logs.push(args);
    console.warn = (...args) => logs.push(args);
    console.error = (...args) => logs.push(args);
    try {
      const api = apiWith({ text: sampleContract, consent: true }, llm);
      const res = fakeResponse();
      await api(fakeRequest("POST"), res, "/api/ai/document/summarize");
      assert.equal(res.status, 200);
      assert.equal(res.body.mode, "ai");
      assert.equal(res.body.redactionApplied, true);
      assert.ok(res.body.disclaimer.includes("نظر وکیل"));
      assert.equal(llm.calls.length, 1);
      const sent = llm.calls[0].map((message) => message.content).join("\n");
      assert.ok(!sent.includes("landlord@example.com"));
      assert.ok(!sent.includes("۰۹۱۵۱۲۳۴۵۶۷"));
      assert.ok(!sent.includes("۰۴۹۹۳۷۶۲۶۹"));
      assert.ok(!sent.includes("۶۰۳۷-۹۹۱۲-۳۴۵۶-۷۸۹۰"));
      assert.ok(sent.includes("[ایمیل]"));
      assert.equal(logs.length, 0, "متن یا اطلاعات سند نباید در لاگ ثبت شود");
    } finally {
      console.log = originalLog;
      console.warn = originalWarn;
      console.error = originalError;
    }
  });

  await testAsync("document compare requires consent and returns local diff", async () => {
    const api = apiWith({ first: sampleContract, second: sampleSecond, consent: true });
    const res = fakeResponse();
    await api(fakeRequest("POST"), res, "/api/ai/document/compare");
    assert.equal(res.status, 200);
    assert.ok(typeof res.body.similarity === "number");
    assert.ok(res.body.disclaimer.includes("نظر وکیل"));
  });

  if (failures) {
    console.error("\n" + failures + " تست ناموفق از " + (checks + failures));
    process.exit(1);
  }
  console.log("✔ " + checks + " تست دستیار و جستجوی هوشمند موفق بود.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
