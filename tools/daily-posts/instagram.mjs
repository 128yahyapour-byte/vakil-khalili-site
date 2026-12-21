#!/usr/bin/env node
/**
 * انتشار کاروسل اینستاگرام مطلب‌های ماده‌ی قانونی با Instagram Graph API.
 *
 * اسلایدها را render-instagram.py می‌سازد (assets/img/instagram/<slug>-01.jpg ...)
 * و فهرستشان را در instagram-pending.json می‌نویسد. این اسکریپت هر مطلبِ
 * منتشرنشده را به‌صورت کاروسل در پیج vakil_khalili منتشر می‌کند و در
 * instagram-published.json ثبت می‌کند تا دوباره منتشر نشود.
 *
 * کلیدها (secret مخزن GitHub — Settings → Secrets and variables → Actions):
 *   IG_USER_ID       شناسه‌ی IG User پیج (یا me) — از Graph API
 *   IG_ACCESS_TOKEN  توکن بلندمدت با مجوزهای instagram_basic و instagram_content_publish
 *
 * متغیرها:
 *   IG_DRY_RUN=1         فقط کپشن و نشانی تصویرها را نشان بده؛ چیزی منتشر نشود
 *   IG_WAIT_SECONDS=420  مهلت انتظار برای در دسترس شدن تصویرها روی سایت
 *   IG_GRAPH_BASE=…      پیش‌فرض https://graph.facebook.com/v23.0
 *                        (برای Instagram API with Instagram Login: https://graph.instagram.com/v23.0)
 *   SITE_URL=https://vakilkhalili.ir
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SITE = (process.env.SITE_URL || "https://vakilkhalili.ir").replace(/\/+$/, "");
const GRAPH = (process.env.IG_GRAPH_BASE || "https://graph.facebook.com/v23.0").replace(/\/+$/, "");
const IG_USER = (process.env.IG_USER_ID || "").trim();
const IG_TOKEN = (process.env.IG_ACCESS_TOKEN || "").trim();
const DRY = process.env.IG_DRY_RUN === "1";
const WAIT_MS = Math.max(0, Number(process.env.IG_WAIT_SECONDS || 420)) * 1000;

const PENDING_FILE = path.join(DIR, "instagram-pending.json");
const STATE_FILE = path.join(DIR, "instagram-published.json");
const POSTS_DIR = path.join(DIR, "posts");
const CAPTION_LIMIT = 2200;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");

const isoDate = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(date);

/* ---------- Instagram Graph API ---------- */

function apiError(res, body) {
  const message = body?.error?.message || JSON.stringify(body || {}).slice(0, 300);
  const code = body?.error?.code
    ? ` [کد ${body.error.code}${body.error.error_subcode ? `/${body.error.error_subcode}` : ""}]`
    : "";
  return new Error(`Instagram ${res.status}${code}: ${message}`);
}

async function igPost(endpoint, params) {
  const res = await fetch(`${GRAPH}/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, access_token: IG_TOKEN }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw apiError(res, data);
  return data;
}

async function igGet(endpoint, query = {}) {
  const url = `${GRAPH}/${endpoint}?${new URLSearchParams({ ...query, access_token: IG_TOKEN })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw apiError(res, data);
  return data;
}

async function retry(task, attempts = 3, delayMs = 6000) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (err) {
      lastError = err;
      if (attempt < attempts) {
        console.log(`  · تلاش ${attempt} ناموفق: ${err.message}`);
        await sleep(delayMs * attempt);
      }
    }
  }
  throw lastError;
}

/* ---------- آماده‌سازی تصویر و کانتینر ---------- */

/** تا وقتی تصویر روی سایت در دسترس نباشد صبر می‌کند؛ API اینستاگرام تصویر را از URL عمومی می‌گیرد. */
async function waitForImage(url, deadline) {
  let last = "";
  for (;;) {
    try {
      const res = await fetch(url, {
        headers: { "cache-control": "no-cache" },
        signal: AbortSignal.timeout(30000),
      });
      const type = (res.headers.get("content-type") || "").toLowerCase();
      try {
        await res.body?.cancel();
      } catch {
        // مهم نیست
      }
      if (res.ok && type.startsWith("image/")) return;
      last = `${res.status} ${type || "?"}`;
    } catch (err) {
      last = err.message;
    }
    if (Date.now() > deadline) throw new Error(`تصویر در نشانی ${url} در دسترس نیست (${last})`);
    await sleep(15000);
  }
}

async function waitForContainer(id, delayMs = 4000, attempts = 40) {
  let last = "";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const data = await retry(() => igGet(id, { fields: "status_code,status" }), 3, 4000);
    const code = data.status_code;
    if (code === "FINISHED" || code === "PUBLISHED") return;
    if (code === "ERROR" || code === "EXPIRED") {
      throw new Error(`کانتینر ${id} آماده نشد (${code}${data.status ? `: ${data.status}` : ""})`);
    }
    last = code || last;
    await sleep(delayMs);
  }
  throw new Error(`کانتینر ${id} در مهلت مقرر آماده نشد (آخرین وضعیت: ${last || "نامعلوم"})`);
}

async function publishCarousel(urls, caption) {
  if (urls.length === 1) {
    const container = await retry(() => igPost(`${IG_USER}/media`, { image_url: urls[0], caption }));
    await waitForContainer(container.id);
    const published = await igPost(`${IG_USER}/media_publish`, { creation_id: container.id });
    return published.id;
  }
  const children = [];
  for (const url of urls) {
    const child = await retry(() => igPost(`${IG_USER}/media`, { image_url: url, is_carousel_item: "true" }));
    children.push(child.id);
  }
  for (const id of children) await waitForContainer(id);
  const container = await retry(() =>
    igPost(`${IG_USER}/media`, { media_type: "CAROUSEL", children: children.join(","), caption })
  );
  await waitForContainer(container.id);
  const published = await igPost(`${IG_USER}/media_publish`, { creation_id: container.id });
  return published.id;
}

/* ---------- کپشن ---------- */

const CATEGORY_TAGS = {
  khanevadeh: ["#وکیل_خانواده", "#طلاق", "#مهریه", "#نفقه"],
  keifari: ["#وکیل_کیفری", "#دعاوی_کیفری", "#شکایت_کیفری"],
  hoghoghi: ["#وکیل_حقوقی", "#قرارداد", "#دعاوی_حقوقی"],
  melki: ["#وکیل_ملکی", "#ملک", "#اجاره"],
};

function buildCaption(post, slug) {
  const lines = [];
  if (post.title) lines.push(post.title);
  const articleLine = [post.article, post.law].filter(Boolean).join(" ").trim();
  const lead = [articleLine, post.cardSummary].filter(Boolean).join("\n").trim();
  if (lead) {
    lines.push("");
    lines.push(lead);
  }
  const points = (Array.isArray(post.points) ? post.points : []).slice(0, 3).map(String);
  if (points.length) {
    lines.push("");
    lines.push("در این اسلایدها می‌خوانید:");
    for (const point of points) lines.push(`• ${point}`);
  }
  lines.push("");
  lines.push("متن کامل، مثال‌ها و پرسش‌های متداول در سایت:");
  lines.push(`${SITE}/ghanoon/${slug}.html`);
  lines.push("");
  lines.push("دفتر وکالت خلیلی — مشاوره: ۰۹۱۵-۱۱۹-۵۱۹۷");
  lines.push("این مطلب آموزشی است و جایگزین مشاوره‌ی حقوقی درباره‌ی پرونده‌ی شما نیست.");
  lines.push("");
  const tags = [
    "#وکیل_مشهد",
    "#هاله_خلیلی",
    ...(CATEGORY_TAGS[post.category] || CATEGORY_TAGS.hoghoghi),
    "#آموزش_حقوقی",
  ];
  lines.push(tags.join(" "));
  const caption = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return caption.length > CAPTION_LIMIT ? `${caption.slice(0, CAPTION_LIMIT - 1)}…` : caption;
}

/* ---------- اجرا ---------- */

function readState() {
  if (!fs.existsSync(STATE_FILE)) return { posts: [] };
  const data = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  if (!data || !Array.isArray(data.posts)) {
    throw new Error("instagram-published.json ساختار درستی ندارد (posts باید آرایه باشد).");
  }
  return data;
}

async function main() {
  const pending = readJson(PENDING_FILE, []);
  const entries = Array.isArray(pending) ? pending : [];
  if (!entries.length) {
    console.log("اسلایدی برای انتشار در اینستاگرام آماده نیست (instagram-pending.json خالی است).");
    return 0;
  }

  const state = readState();
  const done = new Set(state.posts.map((p) => p.slug));
  const queue = entries.filter(
    (entry) => entry?.slug && !done.has(entry.slug) && Array.isArray(entry.images) && entry.images.length
  );
  if (!queue.length) {
    console.log("همه‌ی مطلب‌های این فهرست قبلاً در اینستاگرام منتشر شده‌اند.");
    return 0;
  }

  if (!DRY && (!IG_USER || !IG_TOKEN)) {
    console.log("IG_USER_ID یا IG_ACCESS_TOKEN تنظیم نشده است؛ انتشار در اینستاگرام رد شد.");
    return 0;
  }

  let failures = 0;
  for (const entry of queue) {
    const slug = entry.slug;
    const post = readJson(path.join(POSTS_DIR, `${slug}.json`), entry);
    const caption = buildCaption(post, slug);
    const urls = entry.images.map((img) => `${SITE}/${String(img).replace(/^\/+/, "")}`);

    if (DRY) {
      console.log(`\n— ${slug} (${urls.length} اسلاید) — اجرای آزمایشی`);
      for (const url of urls) console.log(`  ${url}`);
      console.log(caption);
      console.log("");
      continue;
    }

    try {
      // بار دیگر: شاید این مطلب را انتشار دستی دیگری (مثلاً کاروسل فردا) زده باشد.
      const fresh = readJson(STATE_FILE, { posts: [] });
      if (fresh.posts.some((p) => p.slug === slug)) {
        console.log(`· ${slug} قبلاً منتشر شده؛ رد شد.`);
        continue;
      }
      const deadline = Date.now() + WAIT_MS;
      for (const url of urls) await waitForImage(url, deadline);
      const mediaId = await publishCarousel(urls, caption);
      let permalink = "";
      try {
        permalink = (await igGet(mediaId, { fields: "permalink" })).permalink || "";
      } catch {
        permalink = "";
      }
      state.posts.push({
        slug,
        mediaId,
        permalink,
        date: post.publishDate || entry.date || isoDate(new Date()),
        publishedAt: new Date().toISOString(),
      });
      writeJson(STATE_FILE, state);
      console.log(`✔ ${slug} در اینستاگرام منتشر شد${permalink ? ` — ${permalink}` : ""}`);
    } catch (err) {
      failures += 1;
      console.error(`✖ ${slug}: ${err.message}`);
    }
  }
  return failures ? 1 : 0;
}

main()
  .then((code) => process.exit(code || 0))
  .catch((err) => {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  });
