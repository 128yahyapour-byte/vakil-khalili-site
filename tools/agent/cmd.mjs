#!/usr/bin/env node
/**
 * دستورهای عامل (agent cmd) — اجراکننده‌ی کارهای روزمره‌ی این مخزن از تب Actions.
 *
 * ورودی: process.argv یا متغیر AGENT_CMD (متن آزاد). متن=input
 *   status            گزارش وضعیت: صف، منتشرشده‌ها، تصویرها، تغییرات کامیت‌نشده، کلیدها
 *   check             بررسی سلامت سایت (لینک شکسته، سئو، اسکیما، sitemap، JSON)
 *   generate [n]      تولید n مطلب تازه از صف + ساخت تصویر اولیه
 *   review [slug…]    بازبینی هوشمند متن صفحه‌ها (پیش‌فرض: فهرست review-queue.json)
 *   seo               ترمیم سئوی صفحه‌های مطلب (seo-patch.mjs)
 *   related           مطالب مرتبط دوطرفه در صفحه‌های ماده و راهنما (related.mjs)
 *   archive           بازسازی آرشیو دسته‌بندی‌شده‌ی ماده‌ها (archive.mjs)
 *   obfuscate         رمزگذاری متن صفحه‌ها در HTML (obfuscate/encode.mjs)
 *   rebuild [slug…]   بازسازی صفحه‌های ghanoon/ از روی posts/*.json
 *   import            ورود مطلب‌های آماده‌ی posts/*.json به سایت (صفحه، فهرست، فید، آرشیو)
 *   instagram [publish] [slug…]  ساخت اسلایدهای کاروسل اینستاگرام و انتشار در پیج
 *   (هر چیز دیگر)     عیناً با bash اجرا می‌شود؛ مثال: ls ghanoon | wc -l
 *
 * متغیرها:
 *   AGENT_COMMIT=1|0  کامیت و پوش تغییرات (پیش‌فرض ۱)؛ انتشار با GitHub Pages خودکار است
 *   AGENT_MESSAGE     پیام کامیت
 *
 * گزارش‌های status و check در tools/agent/last-report.md نوشته و همیشه کامیت می‌شوند
 * تا عامل (agent) بتواند آن‌ها را بخواند.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const DAILY = path.join(ROOT, "tools", "daily-posts");
const REPORT = path.join(DIR, "last-report.md");

const COMMIT = process.env.AGENT_COMMIT !== "0";
const MESSAGE = (process.env.AGENT_MESSAGE || "").trim();

const ARG_CMD = process.argv.slice(2).join(" ").trim();
const INPUT = ARG_CMD || (process.env.AGENT_CMD || "").trim() || "status";
const tokens = INPUT.split(/\s+/);
const name = tokens[0].toLowerCase();
const args = tokens.slice(1);

const isoDate = (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date(date));
const faDate = (date) =>
  new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "long" }).format(new Date(date));
const faDateTime = (date) =>
  new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "medium", timeStyle: "short" }).format(
    new Date(date)
  );

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

const listDir = (dir, suffix = "") => {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => (suffix ? f.endsWith(suffix) : true))
      .sort();
  } catch {
    return [];
  }
};

/** خروجی استاندارد یک دستور را بی‌صدا می‌گیرد (برای git و گزارش‌ها). */
const cap = (argv) => {
  const r = spawnSync(argv[0], argv.slice(1), { cwd: ROOT, encoding: "utf8" });
  return ((r.stdout || "") + "").trim();
};

/* ---------- اجرای گام‌ها ---------- */

function runStep(command, cmdArgs, env = {}) {
  console.log(`\n$ ${command} ${cmdArgs.join(" ")}`);
  const r = spawnSync(command, cmdArgs, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.error) {
    console.error(`✖ اجرا نشد: ${r.error.message}`);
    return 1;
  }
  if (r.status !== 0) console.error(`✖ دستور با کد ${r.status} تمام شد.`);
  return r.status === 0 ? 0 : r.status || 1;
}

function runAll(steps) {
  for (const [command, cmdArgs, env] of steps) {
    const code = runStep(command, cmdArgs, env || {});
    if (code !== 0) return code;
  }
  return 0;
}

/* ---------- گزارش ---------- */

function setReport(heading, lines) {
  const text = [`# ${heading}`, "", ...lines].join("\n");
  fs.writeFileSync(REPORT, text + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
  console.log(text);
}

function statusLines() {
  const L = [];
  L.push(`- زمان تهران: ${faDateTime(new Date())}`);
  L.push("");

  L.push("## مخزن");
  const branch = cap(["git", "rev-parse", "--abbrev-ref", "HEAD"]);
  L.push(`- شاخه: ${branch || "?"}`);
  for (const line of cap(["git", "log", "-3", "--pretty=format:%h %ad %s", "--date=short"]).split("\n")) {
    if (line.trim()) L.push(`- ${line}`);
  }
  const ahead = Number(cap(["git", "rev-list", "--count", "origin/main..HEAD"]) || "0");
  const behind = Number(cap(["git", "rev-list", "--count", "HEAD..origin/main"]) || "0");
  L.push(`- نسبت به origin/main: ${ahead} جلو، ${behind} عقب`);
  const changes = cap(["git", "status", "--short"]).split("\n").filter(Boolean);
  L.push(changes.length ? `- تغییرات کامیت‌نشده: ${changes.length} فایل` : "- تغییرات کامیت‌نشده: ندارد");
  for (const line of changes.slice(0, 30)) L.push(`  - ${line}`);
  L.push("");

  L.push("## صف و مطلب‌ها");
  const published = readJson(path.join(DAILY, "published.json"), { posts: [] });
  const publishedList = Array.isArray(published.posts) ? published.posts : [];
  const publishedSlugs = new Set(publishedList.map((p) => p.slug));
  const queueDoc = readJson(path.join(DAILY, "queue.json"), { items: [] });
  const queue = Array.isArray(queueDoc.items) ? queueDoc.items : [];
  const remaining = queue.filter((item) => !publishedSlugs.has(item.slug));
  L.push(`- صف: ${queue.length} ماده — باقی‌مانده: ${remaining.length}`);
  for (const item of remaining.slice(0, 6)) {
    L.push(`  - ${item.slug} — ${item.article || ""} ${item.law || ""} (${item.topic || ""})`);
  }
  const reviewQueue = readJson(path.join(DAILY, "review-queue.json"), []);
  const reviewList = Array.isArray(reviewQueue) ? reviewQueue.map((i) => i.slug) : [];
  L.push(`- در انتظار بازبینی: ${reviewList.length}${reviewList.length ? ` — ${reviewList.join("، ")}` : ""}`);
  const pending = readJson(path.join(DAILY, "pending-images.json"), []);
  const pendingList = Array.isArray(pending) ? pending.map((i) => i.slug) : [];
  L.push(`- در انتظار تصویر پایه: ${pendingList.length}${pendingList.length ? ` — ${pendingList.join("، ")}` : ""}`);
  L.push("");

  L.push("## فایل‌ها");
  const pageSlugs = listDir(path.join(ROOT, "ghanoon"), ".html").map((f) => f.slice(0, -5));
  const postSlugs = listDir(path.join(DAILY, "posts"), ".json").map((f) => f.slice(0, -5));
  const imgDir = path.join(ROOT, "assets", "img", "ghanoon");
  const imgFiles = listDir(imgDir);
  const baseImages = new Set(
    imgFiles
      .filter((f) => /\.(png|jpg)$/i.test(f) && !f.includes("-art"))
      .map((f) => f.replace(/\.(png|jpg)$/i, ""))
  );
  L.push(
    `- صفحه‌های ghanoon/: ${pageSlugs.length} — JSON مطلب‌ها: ${postSlugs.length} — تصویر پایه: ${baseImages.size}`
  );
  L.push(`- منتشرشده در published.json: ${publishedList.length} — آخرین اجرا: ${published.lastRun || "—"}`);

  const missingPage = publishedList.filter((p) => !pageSlugs.includes(p.slug)).map((p) => p.slug);
  const missingJson = publishedList.filter((p) => !postSlugs.includes(p.slug)).map((p) => p.slug);
  const missingBase = publishedList.filter((p) => !baseImages.has(p.slug)).map((p) => p.slug);
  const orphanJson = postSlugs.filter((s) => !pageSlugs.includes(s));
  const orphanPage = pageSlugs.filter((s) => !publishedSlugs.has(s));

  if (missingPage.length) L.push(`- بی‌صفحه: ${missingPage.join("، ")}`);
  if (missingJson.length) L.push(`- بی‌JSON: ${missingJson.join("، ")}`);
  if (missingBase.length) L.push(`- بی‌تصویر پایه: ${missingBase.join("، ")}`);
  if (orphanJson.length) L.push(`- JSON بی‌صفحه: ${orphanJson.join("، ")}`);
  if (orphanPage.length) L.push(`- صفحه‌ی بیرون از published.json: ${orphanPage.join("، ")}`);
  L.push("");

  L.push("## کلیدها و تنظیم‌ها");
  L.push(`- FREEMODEL_API_KEY: ${process.env.FREEMODEL_API_KEY ? "✔ تنظیم شده" : "— تنظیم نشده"}`);
  L.push(
    `- میزبانی: GitHub Pages (دامنه vakilkhalili.ir از فایل CNAME) — هر push روی main منتشر می‌شود`
  );
  L.push(
    `- CLOUDFLARE_API_TOKEN: ${process.env.CLOUDFLARE_API_TOKEN ? "✔" : "—"} — CLOUDFLARE_ACCOUNT_ID: ${
      process.env.CLOUDFLARE_ACCOUNT_ID ? "✔" : "—"
    }`
  );
  L.push(
    `- IG_USER_ID: ${process.env.IG_USER_ID ? "✔ تنظیم شده" : "— تنظیم نشده"} — IG_ACCESS_TOKEN: ${
      process.env.IG_ACCESS_TOKEN ? "✔ تنظیم شده" : "— تنظیم نشده"
    }`
  );

  const igState = readJson(path.join(DAILY, "instagram-published.json"), { posts: [] });
  const igList = Array.isArray(igState.posts) ? igState.posts : [];
  const igPending = readJson(path.join(DAILY, "instagram-pending.json"), []);
  const igPendingList = Array.isArray(igPending) ? igPending.map((i) => i.slug) : [];
  L.push(
    `- اینستاگرام: ${igList.length} کاروسل منتشرشده — در انتظار انتشار: ${igPendingList.length}${
      igPendingList.length ? ` — ${igPendingList.join("، ")}` : ""
    }`
  );
  L.push(
    `- مدل پیش‌فرض: ${process.env.FREEMODEL_MODEL || "deepseek-v4.1-flash-1017"} — ارائه‌دهنده‌ی تصویر: ${
      process.env.IMAGE_PROVIDER || "pollinations"
    }`
  );
  return L;
}

/* ---------- دستورها ---------- */

function doStatus() {
  setReport("وضعیت سایت", statusLines());
  return 0;
}

function doCheck() {
  const r = spawnSync("node", [path.join(DIR, "check-site.mjs")], { cwd: ROOT, encoding: "utf8", env: process.env });
  const out = `${r.stdout || ""}${r.stderr || ""}`;
  const lines = out.split("\n").filter((line) => line.trim() && !line.startsWith("::"));
  setReport("بررسی سلامت سایت", lines);
  return r.status === 0 ? 0 : r.status || 1;
}

function doGenerate(cmdArgs) {
  const count = Math.max(1, Math.min(10, Number(cmdArgs[0]) || 3));
  return runAll([
    ["node", [path.join(DAILY, "generate.mjs")], { POSTS_PER_DAY: String(count) }],
    ["python", [path.join(DAILY, "render-image.py")], {}],
  ]);
}

function doReview(cmdArgs) {
  const slugs = cmdArgs.filter(Boolean);
  if (slugs.length && !setReviewQueue(slugs)) return 1;
  return runAll([["node", [path.join(DAILY, "review.mjs")], {}]]);
}

function doSeo() {
  return runAll([["node", [path.join(DAILY, "seo-patch.mjs")], {}]]);
}

function doRelated() {
  return runAll([["node", [path.join(DAILY, "related.mjs")], {}]]);
}

function doArchive() {
  return runAll([["node", [path.join(DAILY, "archive.mjs")], {}]]);
}

function doObfuscate() {
  return runAll([["node", [path.join(ROOT, "tools", "obfuscate", "encode.mjs")], {}]]);
}

function doRebuild(cmdArgs) {
  return runAll([["node", [path.join(DIR, "rebuild-pages.mjs"), ...cmdArgs.filter(Boolean)], {}]]);
}

/** ورود مطلب‌های آماده‌ی posts/*.json به سایت (بدون فراخوانی مدل). */
function doImport() {
  return runAll([["node", [path.join(DAILY, "import-posts.mjs")], {}]]);
}

/** ساخت اسلایدهای اینستاگرام (و با publish، انتشار کاروسل در پیج). */
function doInstagram(cmdArgs) {
  const rest = cmdArgs.filter(Boolean);
  const publish = rest.includes("publish");
  const slugs = rest.filter((a) => a !== "publish");
  const slidesEnv = slugs.length ? { INSTAGRAM_SLUGS: slugs.join(",") } : {};
  const steps = [["python", [path.join(DAILY, "render-instagram.py")], slidesEnv]];
  if (publish) {
    // تصویرها باید کمی بعد از push روی دامنه در دسترس باشند؛ instagram.mjs خودش صبر می‌کند.
    steps.push(["node", [path.join(DAILY, "instagram.mjs")], {}]);
  }
  return runAll(steps);
}

/** دستور آزاد: عیناً با bash اجرا می‌شود (با دسترسی به secret‌ها). */
function doRaw() {
  return runStep("bash", ["-lc", INPUT], {});
}

/** فهرست بازبینی را از روی JSON مطلب‌ها برای slug‌های داده‌شده می‌سازد. */
function setReviewQueue(slugs) {
  const published = readJson(path.join(DAILY, "published.json"), { posts: [] });
  const publishedList = Array.isArray(published.posts) ? published.posts : [];
  const entries = [];
  for (const slug of slugs) {
    const file = path.join(DAILY, "posts", `${slug}.json`);
    if (!fs.existsSync(file)) {
      console.error(`✖ JSON مطلب نیست: ${slug} — اول «extract ${slug}» را اجرا کنید.`);
      continue;
    }
    const post = readJson(file, {});
    const pub = publishedList.find((p) => p.slug === slug);
    const publishDate = post.publishDate || (pub && pub.date) || isoDate(new Date());
    entries.push({
      slug,
      title: post.title || (pub && pub.title) || slug,
      law: post.law || "",
      article: post.article || "",
      topic: post.topic || "",
      category: post.category || "hoghoghi",
      publishDate,
      dateFa: post.dateFa || faDate(publishDate),
    });
  }
  if (!entries.length) return false;
  fs.writeFileSync(path.join(DAILY, "review-queue.json"), JSON.stringify(entries, null, 2));
  console.log(`فهرست بازبینی تنظیم شد: ${entries.map((e) => e.slug).join("، ")}`);
  return true;
}

/* ---------- کامیت، پوش و انتشار ---------- */

function commitAndPush(message, onlyReport = false) {
  runStep("git", ["config", "user.name", "github-actions[bot]"]);
  runStep("git", ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  runStep("git", ["fetch", "origin", "main"]);
  const behind = Number(cap(["git", "rev-list", "--count", "HEAD..origin/main"]) || "0");
  if (behind > 0) {
    console.log(`شاخه ${behind} کامیت از origin/main عقب است؛ rebase می‌شود.`);
    const rb = spawnSync("git", ["rebase", "--autostash", "origin/main"], { cwd: ROOT, stdio: "inherit" });
    if (rb.status !== 0) {
      console.error("✖ rebase با origin/main شکست خورد؛ تغییرات را دستی بررسی کنید.");
      return false;
    }
  }
  runStep("git", onlyReport ? ["add", "--", path.relative(ROOT, REPORT)] : ["add", "-A"]);
  const staged = cap(["git", "diff", "--cached", "--name-only"]);
  if (!staged) {
    console.log("چیزی برای کامیت نبود.");
    return true;
  }
  console.log(`فایل‌های کامیت:\n${staged}`);
  const commit = spawnSync("git", ["commit", "-m", message], { cwd: ROOT, encoding: "utf8" });
  console.log(((commit.stdout || "") + (commit.stderr || "")).trim());
  if (commit.status !== 0) {
    console.error("✖ کامیت نشد.");
    return false;
  }
  const push = spawnSync("git", ["push", "origin", "HEAD:main"], { cwd: ROOT, encoding: "utf8" });
  console.log(((push.stdout || "") + (push.stderr || "")).trim());
  if (push.status !== 0) {
    console.error("✖ پوش نشد؛ اگر شاخه عقب است یک‌بار دیگر دستور را اجرا کنید.");
    return false;
  }
  console.log("✔ کامیت و پوش شد.");
  return true;
}

function printHelp() {
  console.log(
    [
      "دستورهای عامل:",
      "  status           گزارش وضعیت سایت و خط تولید",
      "  check            بررسی سلامت سایت (لینک، سئو، اسکیما، sitemap، JSON)",
      "  generate [n]     تولید n مطلب تازه از صف + تصویر اولیه (پیش‌فرض ۳)",
      "  review [slug…]   بازبینی هوشمند متن صفحه‌ها",
      "  seo              ترمیم سئوی صفحه‌های مطلب (seo-patch.mjs)",
      "  related          مطالب مرتبط دوطرفه در صفحه‌های ماده و راهنما (related.mjs)",
      "  archive          بازسازی آرشیو دسته‌بندی‌شده‌ی ماده‌ها (archive.mjs)",
      "  obfuscate        رمزگذاری متن صفحه‌ها در HTML (obfuscate/encode.mjs)",
      "  rebuild [slug…]  بازسازی صفحه‌های ghanoon/ از روی posts/*.json",
      "  instagram [publish] [slug…]  اسلایدهای کاروسل اینستاگرام (با publish: انتشار در پیج)",
      "  <bash>           هر دستور دیگری عیناً با bash اجرا می‌شود",
      "",
      "متغیرها: AGENT_COMMIT=1|0، AGENT_MESSAGE=…",
    ].join("\n")
  );
}

/* ---------- اجرا ---------- */

const REPORT_PRESETS = new Set(["status", "check"]);
let code = 0;
let defaultMessage = "تغییرات دستور عامل";

if (["help", "-h", "--help"].includes(name)) {
  printHelp();
  process.exit(0);
} else if (name === "status") {
  defaultMessage = "گزارش وضعیت سایت (دستور عامل)";
  code = doStatus();
} else if (name === "check") {
  defaultMessage = "بررسی سلامت سایت (دستور عامل)";
  code = doCheck();
} else if (name === "generate") {
  defaultMessage = "مطلب تازه با دستور عامل";
  code = doGenerate(args);
} else if (name === "review") {
  defaultMessage = "بازبینی مطلب‌ها با دستور عامل";
  code = doReview(args);
} else if (name === "seo") {
  defaultMessage = "ترمیم سئوی مطلب‌ها (دستور عامل)";
  code = doSeo();
} else if (name === "related") {
  defaultMessage = "مطالب مرتبط دوطرفه (دستور عامل)";
  code = doRelated();
} else if (name === "archive") {
  defaultMessage = "بازسازی آرشیو دسته‌بندی‌شده‌ی ماده‌ها (دستور عامل)";
  code = doArchive();
} else if (name === "obfuscate") {
  defaultMessage = "رمزگذاری متن صفحه‌ها در HTML (دستور عامل)";
  code = doObfuscate();
} else if (name === "rebuild") {
  defaultMessage = "بازسازی صفحه‌های ماده‌ها (دستور عامل)";
  code = doRebuild(args);
} else if (name === "import") {
  defaultMessage = "ورود مطلب‌های آماده به سایت (دستور عامل)";
  code = doImport();
} else if (name === "instagram") {
  defaultMessage = "اسلایدهای کاروسل اینستاگرام";
  code = doInstagram(args);
} else {
  defaultMessage = "تغییرات دستور عامل";
  code = doRaw();
}

const finalMessage = MESSAGE || defaultMessage;

if (REPORT_PRESETS.has(name)) {
  // گزارش همیشه کامیت می‌شود تا عامل بتواند بخواندش؛ بقیه‌ی تغییرات با AGENT_COMMIT
  if (!commitAndPush(finalMessage, !COMMIT)) code = code || 1;
} else if (COMMIT) {
  if (code === 0) {
    if (!commitAndPush(finalMessage, false)) code = 1;
  } else {
    console.log("دستور با خطا تمام شد؛ تغییری کامیت نشد.");
  }
}

process.exit(code);
