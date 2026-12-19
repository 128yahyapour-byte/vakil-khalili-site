#!/usr/bin/env node
/**
 * تولید تصویر اختصاصی با کنترل کیفیت بینایی:
 * ۱) مدل زبانی از روی متن مطلب یک «صحنه‌ی عینی و مشخص» انگلیسی می‌نویسد.
 * ۲) چند کاندید با دانه‌های متفاوت رندر می‌شود (با فاصله‌گذاری برای سقف نرخ سرویس).
 * ۳) مدل بینایی هر کاندید را با صحنه می‌سنجد؛ بهترین نگه داشته می‌شود و اگر زیر
 *    آستانه بود، با بازخورد داور دور دوم ساخته می‌شود.
 * ارائه‌دهنده با IMAGE_PROVIDER انتخاب می‌شود: pollinations (پیش‌فرض) یا freemodel.
 * استفاده: const { makeArt } = await import("./art.mjs")
 */
import fs from "node:fs";

const API_BASE = process.env.FREEMODEL_BASE_URL || "https://freemodel.in/v1";
const CHAT_MODEL = process.env.FREEMODEL_MODEL || "deepseek-v4.1-flash-1017";
const VISION_MODEL = process.env.FREEMODEL_VISION_MODEL || "claude-haiku-5.5";
const KEY = process.env.FREEMODEL_API_KEY;
const PROVIDER = process.env.IMAGE_PROVIDER || (process.env.CLOUDFLARE_API_TOKEN ? "cloudflare" : "pollinations");
const POLLINATIONS_TOKEN = process.env.POLLINATIONS_TOKEN || "";
const IMAGE_MODEL = process.env.FREEMODEL_IMAGE_MODEL || "";
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN || "";
const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || "";
const CF_MODEL = process.env.CLOUDFLARE_IMAGE_MODEL || "@cf/black-forest-labs/flux-1-schnell";

const STYLE =
  "Flat editorial vector illustration, minimalist and elegant, deep navy #0c1b2e background with warm gold #c2a055 and soft cream #faf9f6 accents, clean geometric shapes, generous negative space, single centered subject, absolutely no written words, no typography on any surface, documents decorated only with abstract placeholder lines, no watermark";

const SCENE_SYSTEM = `تو کارگردان هنری یک مجله‌ی حقوقی هستی. برای یک ماده‌ی قانونی باید «یک صحنه‌ی تصویری عینی و مشخص» انگلیسی پیشنهاد دهی که مطلب را تصویر کند.
قاعده‌ها:
- یک صحنه‌ی واحد با اشیای مشخص (مثلاً یک سند، یک کلید، یک خودرو، یک قلم، یک ترازو) و یک مکان ساده (میز کار، دفتر، خیابان).
- نمادین و ملموس باشد، نه انتزاعی؛ از تجمع چند روایت پرهیز کن.
- چهره‌ی انسان‌ها دیده نشود؛ دست‌ها فقط از پشت یا بی‌جزئیات.
- هیچ متن، حرف یا عدد خوانا در تصویر نباشد؛ سندها فقط با خطوط انتزاعی جای‌نگهدار تزئین شوند.
- اگر صحنه شامل سند یا کاغذ است، یا از پشت نشان داده شود یا بدون سرصفحه؛ مگر آنکه صحنه‌ی بدون سند و کاغذ (فقط اشیا: ترازو، سکه، کلید، مهر، پوشه) ممکن باشد که مقدم است.
خروجی: فقط JSON {"scene": "..." } با ۲۰ تا ۴۰ کلمه انگلیسی.`;

const QC_SYSTEM = `تو داور کنترل کیفیت تصویر برای یک سایت رسمی حقوقی هستی.
به تو «موضوع تصویر» و خود تصویر داده می‌شود. بسنج:
- relevance (۰ تا ۱۰): تصویر تا چه اندازه همان موضوع را نشان می‌دهد؟
- quality (۰ تا ۱۰): تمیزی ترکیب‌بندی، هم‌خوانی با سبک وکتور سرمقاله‌ای سرمه‌ای/طلایی، نبود متن و واترمارک و عناصر نامرتبط.
- notes: ایرادها در یک جمله فارسی.
- improvedPrompt: اگر نمره زیر ۸ است، یک پرامپت انگلیسی بهتر برای همان موضوع که ایرادهای یادشده را برطرف کند (۲۰ تا ۴۰ کلمه).
قاعده سخت: اگر در تصویر واژه یا حرف لاتین خوانا دیده می‌شود، quality حداکثر ۳ باشد.
خروجی: فقط JSON {"relevance": n, "quality": n, "notes": "...", "improvedPrompt": "..."}`;

function parseLoose(text) {
  const match = String(text).match(/\{[\s\S]*\}/);
  const raw = match ? match[0] : text;
  try {
    return JSON.parse(raw.replace(/^```(?:json)?|```$/gm, "").trim());
  } catch {
    return null;
  }
}

let lastGenAt = 0;
async function spaced(minGapMs) {
  const wait = lastGenAt + minGapMs - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastGenAt = Date.now();
}

async function askChat(messages, { json = true, model = CHAT_MODEL, maxTokens = 2000, temperature = 0.3 } = {}) {
  const body = { model, messages, temperature, max_tokens: maxTokens };
  if (json) body.response_format = { type: "json_object" };
  const res = await fetch(`${API_BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
    body: JSON.stringify(body),
  });
  if (res.status === 400 && json) return askChat(messages, { json: false, model, maxTokens, temperature });
  if (!res.ok) throw new Error(`FreeModel ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

async function downloadImage(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
  const type = res.headers.get("content-type") || "";
  if (!res.ok) {
    console.log(`  · دانلود تصویر ناموفق: HTTP ${res.status} (${type})`);
    return null;
  }
  if (!type.startsWith("image/")) {
    console.log(`  · پاسخ تصویر نبود: ${type} (احتمالاً سقف نرخ یا مسدودی IP)`);
    return null;
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 20000) {
    console.log(`  · تصویر خیلی کوچک بود: ${buffer.length} بایت`);
    return null;
  }
  return { buffer, contentType: type.split(";")[0] };
}

async function pollinationsUrl(prompt, seed) {
  const url = new URL(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`);
  url.searchParams.set("width", "1280");
  url.searchParams.set("height", "720");
  url.searchParams.set("model", "flux");
  url.searchParams.set("nologo", "true");
  url.searchParams.set("enhance", "false");
  url.searchParams.set("seed", String(seed));
  return url.toString();
}

async function generateImage(prompt, seed) {
  if (PROVIDER === "cloudflare") {
    await spaced(6000);
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/ai/run/${CF_MODEL}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CF_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, steps: 4 }),
    });
    if (!res.ok) throw new Error(`Workers AI ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const b64 = data.result?.image;
    if (!b64) throw new Error("Workers AI پاسخ تصویر نداشت");
    return { buffer: Buffer.from(b64, "base64"), contentType: "image/jpeg" };
  }
  if (PROVIDER === "freemodel") {
    await spaced(6000);
    const res = await fetch(`${API_BASE}/images/generations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model: IMAGE_MODEL, prompt, size: "1280x720", n: 1 }),
    });
    if (!res.ok) throw new Error(`FreeModel images ${res.status}`);
    const data = await res.json();
    const item = data.data?.[0];
    if (item?.b64_json) return { buffer: Buffer.from(item.b64_json, "base64"), contentType: "image/png" };
    if (item?.url) return downloadImage(item.url);
    throw new Error("پاسخ تصویر FreeModel ناشناخته بود");
  }
  await spaced(52000); // سقف سرویس بی‌حساب: یک تصویر در ۴۵ ثانیه
  return downloadImage(pollinationsUrl(prompt, seed));
}

async function qcImage(image, subject) {
  try {
    const dataUrl = `data:${image.contentType};base64,${image.buffer.toString("base64")}`;
    const content = await askChat(
      [
        { role: "system", content: QC_SYSTEM },
        {
          role: "user",
          content: [
            { type: "text", text: `موضوع تصویر: ${subject}` },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      { json: true, model: VISION_MODEL, maxTokens: 900, temperature: 0 }
    );
    const parsed = parseLoose(content);
    if (!parsed || typeof parsed.relevance === "undefined") return null;
    return {
      relevance: Number(parsed.relevance) || 0,
      quality: Number(parsed.quality) || 0,
      notes: String(parsed.notes || ""),
      improvedPrompt: typeof parsed.improvedPrompt === "string" ? parsed.improvedPrompt : "",
    };
  } catch {
    return null;
  }
}

export async function makeArt({ subject, articleText = "", exampleText = "", rawPath }) {
  if (!KEY) throw new Error("FREEMODEL_API_KEY تنظیم نشده است");

  let scene = "";
  try {
    const content = await askChat([
      { role: "system", content: SCENE_SYSTEM },
      {
        role: "user",
        content: `موضوع ماده: ${subject}\nمتن ماده: ${(articleText || "").slice(0, 1500)}\nمثال: ${(exampleText || "").slice(0, 800)}\n\nصحنه‌ی تصویری را پیشنهاد بده.`,
      },
    ]);
    scene = parseLoose(content)?.scene || "";
  } catch {
    scene = "";
  }
  const baseSubject = (scene || subject || "legal editorial scene").trim();
  let prompt = `${baseSubject}. ${STYLE}`;

  const ROUNDS = Number(process.env.ART_ROUNDS || 2);
  const CANDIDATES = Number(process.env.ART_CANDIDATES || 3);
  const THRESHOLD = Number(process.env.ART_THRESHOLD || 7);

  let best = null;
  const bestOfRound = async (scenePrompt, candidates) => {
    for (let candidate = 0; candidate < candidates; candidate += 1) {
      const seed = Math.floor(Math.random() * 1e9);
      let image = null;
      try {
        image = await generateImage(`${scenePrompt}. ${STYLE}`, seed);
      } catch (err) {
        console.log(`  · خطای رندر (دانه ${seed}): ${err.message}`);
        image = null;
      }
      if (!image) continue;
      const qc = await qcImage(image, scenePrompt);
      const score = qc ? (qc.relevance || 0) * 0.7 + (qc.quality || 0) * 0.3 : 5;
      if (!best || score > best.score) best = { score, buffer: image.buffer, qc };
      if (best.score >= THRESHOLD) break;
    }
  };

  for (let round = 0; round < ROUNDS; round += 1) {
    await bestOfRound(prompt, CANDIDATES);
    if (best && best.score >= THRESHOLD) break;
    if (best?.qc?.improvedPrompt) prompt = `${best.qc.improvedPrompt}. ${STYLE}`;
  }

  // دور اضطراری: اگر بهترین هنوز زیر آستانه است، صحنهی کاملاً بدون سند و کاغذ ساخته میشود
  if (best && best.score < THRESHOLD) {
    try {
      const content = await askChat([
        { role: "system", content: SCENE_SYSTEM },
        {
          role: "user",
          content: `موضوع: ${baseSubject}\n\nبرای همین موضوع صحنهای پیشنهاد بده که هیچ سند، کاغذ، دفتر یا نوشتهای در آن نباشد؛ فقط اشیای نمادین حقوقی یا اشیای مرتبط با صحنه. اگر کاغذ لازم است، فقط پشت آن دیده شود.`,
        },
      ]);
      const fallbackScene = parseLoose(content)?.scene || "";
      if (fallbackScene) await bestOfRound(fallbackScene, CANDIDATES);
    } catch {
      // همان بهترین قبلی نگه داشته میشود
    }
  }

  if (!best) return { ok: false, score: 0, notes: "هیچ کاندیدی رندر نشد" };
  fs.writeFileSync(rawPath, best.buffer);
  return {
    ok: true,
    score: Number(best.score.toFixed(1)),
    notes: best.qc?.notes || "",
    scene: baseSubject,
  };
}
