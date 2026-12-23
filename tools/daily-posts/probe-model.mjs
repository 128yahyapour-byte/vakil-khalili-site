#!/usr/bin/env node
/** آزمایش کوتاه مدل‌های رایگان FreeModel برای پاسخ JSON؛ فقط برای عیب‌یابی. */
import { spawnSync } from "node:child_process";

const KEY = process.env.FREEMODEL_API_KEY;
const API = process.env.FREEMODEL_BASE_URL || "https://freemodel.in/v1";
const prompt =
  'فقط یک JSON با کلید items و یک آیتم {"slug":"q-test-1","law":"قانون مدنی","article":"ماده ۱","topic":"آزمون","category":"hoghoghi"} بده.';
const probes = [
  ["claude-haiku-5.5", false],
  ["claude-haiku-5.5", true],
  ["gpt-6.2-astra", true],
  ["glm-5.3-flash", true],
  ["deepseek-v4.1-flash-1017", true],
];

for (const [model, jsonMode] of probes) {
  const body = { model, messages: [{ role: "user", content: prompt }], max_tokens: 300 };
  if (jsonMode) body.response_format = { type: "json_object" };
  const started = Date.now();
  const r = spawnSync(
    "curl",
    [
      "-sS",
      "-m",
      "60",
      "--connect-timeout",
      "15",
      "-X",
      "POST",
      "-H",
      "Content-Type: application/json",
      "-H",
      `Authorization: Bearer ${KEY}`,
      "--data-binary",
      "@-",
      "-w",
      "\n%{http_code}",
      `${API}/chat/completions`,
    ],
    { input: JSON.stringify(body), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
  );
  const out = r.stdout || "";
  const idx = out.lastIndexOf("\n");
  const status = idx === -1 ? "" : out.slice(idx + 1).trim();
  const text = idx === -1 ? out : out.slice(0, idx);
  let summary = "";
  try {
    const data = JSON.parse(text);
    if (data && data.error) summary = `ERR ${JSON.stringify(data.error)}`;
    else summary = String(data?.choices?.[0]?.message?.content ?? "");
  } catch {
    summary = `RAW ${text}`;
  }
  const ms = Date.now() - started;
  console.log(`${model} json=${jsonMode} http=${status} ${ms}ms: ${summary.replace(/\s+/g, " ").slice(0, 200)}`);
}
