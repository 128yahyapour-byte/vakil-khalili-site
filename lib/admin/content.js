"use strict";
/**
 * مدیریت محتوای سایت از پنل اختصاصی:
 *  - فهرست، جستجو، خواندن، ویرایش و ایجاد ماده‌های قانونی (tools/daily-posts/posts/*.json)
 *  - فهرست و ویرایش عنوان/توضیح صفحه‌های ریشه (فایل‌های HTML دستی)
 *  - اجرای ابزارهای ساخت مجاز سایت (بازسازی صفحه‌ها، مرجع قوانین، مخزن دانش، بررسی سایت)
 *
 * همه‌ی نوشتن‌ها اتمیک است و هیچ مسیری بیرون از ریشه‌ی سایت قابل دسترسی نیست.
 */

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

const CATEGORIES = {
  khanevadeh: "خانواده",
  keifari: "کیفری",
  hoghoghi: "حقوقی",
  melki: "ملکی",
};

const TASKS = {
  "rebuild-pages": {
    label: "بازسازی صفحه‌های ماده‌های قانونی",
    description: "صفحه‌های ghanoon/*.html، فهرست مقالات، RSS، آرشیو و فهرست جستجو را از روی JSONها بازمی‌سازد. می‌توانید یک نشانی (slug) وارد کنید تا فقط همان ماده بازسازی شود.",
    script: "tools/agent/rebuild-pages.mjs",
    acceptsSlug: true,
    timeoutMs: 240000,
  },
  "build-laws": {
    label: "ساخت و به‌روزرسانی مرجع قوانین",
    description: "هاب مرجع قوانین و صفحه‌های ghavanin/*.html را از روی داده‌ی قوانین می‌سازد.",
    script: "tools/ghavanin/build-laws.mjs",
    acceptsSlug: false,
    timeoutMs: 180000,
  },
  "build-repository": {
    label: "ساخت خروجی مخزن دانش",
    description: "کاتالوگ و فهرست ماده‌های مخزن دانش را اعتبارسنجی و در data/legal/repository بازمی‌سازد.",
    script: "tools/legaltech/build-repository.mjs",
    acceptsSlug: false,
    timeoutMs: 120000,
  },
  "search-index": {
    label: "ساخت فهرست جستجوی سراسری",
    description: "فهرست جستجوی سریع مرورگر (assets/js/search-index.js) را از روی صفحه‌ها می‌سازد.",
    script: "tools/daily-posts/search-index.mjs",
    acceptsSlug: false,
    timeoutMs: 120000,
  },
  "check-site": {
    label: "بررسی سلامت سایت",
    description: "لینک‌های شکسته، تگ‌های سئو، اسکیما، sitemap و JSONهای خط تولید را بررسی می‌کند.",
    script: "tools/agent/check-site.mjs",
    acceptsSlug: false,
    timeoutMs: 180000,
  },
};

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,99}$/;
const PAGE_RE = /^[a-z0-9][a-z0-9-]*\.html$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function fail(status, error, message) {
  return { ok: false, status, error, message };
}

function cleanText(value) {
  return String(value == null ? "" : value).replace(/\r\n/g, "\n").trim();
}

function cleanSingleLine(value) {
  return cleanText(value).replace(/\s+/g, " ");
}

function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}

function normalizeSearch(value) {
  const fa = "۰۱۲۳۴۵۶۷۸۹";
  const ar = "٠١٢٣٤٥٦٧٨٩";
  return String(value == null ? "" : value)
    .toLowerCase()
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)))
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ً-ْٔ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(text) {
  return String(text == null ? "" : text)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function escapeText(text) {
  return String(text == null ? "" : text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(text) {
  return escapeText(text).replace(/"/g, "&quot;");
}

function metaTagContent(html, name) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const named = new RegExp("\\bname\\s*=\\s*[\"']" + name + "[\"']", "i").test(tag);
    if (!named) continue;
    const content = tag.match(/\bcontent\s*=\s*"([\s\S]*?)"/i) || tag.match(/\bcontent\s*=\s*'([\s\S]*?)'/i);
    if (content) return decodeEntities(content[1]);
  }
  return "";
}

function linkHref(html, rel) {
  const tags = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const matchRel = new RegExp("\\brel\\s*=\\s*[\"']" + rel + "[\"']", "i").test(tag);
    if (!matchRel) continue;
    const href = tag.match(/\bhref\s*=\s*"([^"]*)"/i) || tag.match(/\bhref\s*=\s*'([^']*)'/i);
    if (href) return decodeEntities(href[1]);
  }
  return "";
}

function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return fallback;
  }
}

function createContent(options) {
  const siteRoot = path.resolve(options.siteRoot || process.cwd());
  const adminDir = options.adminDir ? path.resolve(options.adminDir) : null;
  const postsDir = path.join(siteRoot, "tools", "daily-posts", "posts");
  const publishedFile = path.join(siteRoot, "tools", "daily-posts", "published.json");
  const ghanoonDir = path.join(siteRoot, "ghanoon");
  const tasksStateFile = adminDir ? path.join(adminDir, "tasks.json") : null;

  let postsIndex = null;
  let pagesCache = null;
  let busyTask = null;
  let lastRuns = (() => {
    try {
      return tasksStateFile ? readJsonSafe(tasksStateFile, {}) : {};
    } catch (error) {
      return {};
    }
  })();

  function invalidate() {
    postsIndex = null;
    pagesCache = null;
  }

  /* ---------- ماده‌های قانونی ---------- */

  function loadPostsIndex() {
    if (postsIndex) return postsIndex;
    const items = [];
    let files = [];
    try {
      files = fs.readdirSync(postsDir).filter((name) => name.endsWith(".json"));
    } catch (error) {
      files = [];
    }
    for (const file of files) {
      const slug = file.replace(/\.json$/, "");
      const data = readJsonSafe(path.join(postsDir, file), null);
      if (!data || typeof data !== "object") continue;
      items.push({
        slug,
        title: cleanSingleLine(data.title || ""),
        law: cleanSingleLine(data.law || ""),
        article: cleanSingleLine(data.article || ""),
        topic: cleanSingleLine(data.topic || ""),
        category: String(data.category || ""),
        publishDate: String(data.publishDate || ""),
        hasPage: fs.existsSync(path.join(ghanoonDir, slug + ".html")),
        search: normalizeSearch([slug, data.title, data.law, data.article, data.topic].join(" ")),
      });
    }
    items.sort((a, b) => {
      if (a.publishDate !== b.publishDate) return a.publishDate < b.publishDate ? 1 : -1;
      return a.title.localeCompare(b.title, "fa");
    });
    postsIndex = items;
    return postsIndex;
  }

  function listPosts(input) {
    const query = normalizeSearch(input.q || "");
    const words = query ? query.split(" ").filter(Boolean) : [];
    const category = String(input.category || "").trim();
    const law = String(input.law || "").trim();
    const limit = Math.min(Math.max(Number(input.limit) || 25, 1), 100);
    let page = Math.max(Number(input.page) || 1, 1);
    let rows = loadPostsIndex();
    if (category) rows = rows.filter((row) => row.category === category);
    if (law) rows = rows.filter((row) => row.law === law);
    if (words.length) {
      rows = rows.filter((row) => words.every((word) => row.search.includes(word)));
    }
    const total = rows.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    if (page > pages) page = pages;
    const start = (page - 1) * limit;
    const items = rows.slice(start, start + limit).map((row) => ({
      slug: row.slug,
      title: row.title,
      law: row.law,
      article: row.article,
      topic: row.topic,
      category: row.category,
      categoryLabel: CATEGORIES[row.category] || row.category,
      publishDate: row.publishDate,
      hasPage: row.hasPage,
    }));
    const laws = new Set();
    for (const row of loadPostsIndex()) if (row.law) laws.add(row.law);
    return {
      ok: true,
      status: 200,
      body: { items, total, page, pages, limit, laws: [...laws].sort((a, b) => a.localeCompare(b, "fa")) },
    };
  }

  function validatePost(input, slug) {
    const errors = [];
    const post = { slug };
    const source = input && typeof input === "object" ? input : {};

    function takeString(key, label, max, required) {
      if (!(key in source)) {
        if (required) errors.push(label + " لازم است.");
        return undefined;
      }
      const value = cleanText(source[key]);
      if (!value) {
        if (required) errors.push(label + " لازم است.");
        return "";
      }
      if (value.length > max) errors.push(label + " بیش از " + max + " نویسه است.");
      return value;
    }

    const textFields = [
      ["title", "عنوان", 300, true],
      ["law", "نام قانون", 160, true],
      ["article", "شماره ماده", 120, true],
      ["topic", "موضوع", 300, false],
      ["metaDescription", "توضیح متا", 500, true],
      ["cardSummary", "خلاصه کارت", 600, true],
      ["articleText", "متن ماده", 20000, true],
      ["exampleTitle", "عنوان نمونه", 400, true],
      ["exampleText", "متن نمونه", 20000, true],
      ["imageCaption", "عنوان تصویر", 500, false],
    ];
    for (const [key, label, max, required] of textFields) {
      const value = takeString(key, label, max, required);
      if (value !== undefined) post[key] = value;
    }

    if ("keywords" in source) {
      let keywords = source.keywords;
      if (Array.isArray(keywords)) keywords = keywords.map(cleanSingleLine).filter(Boolean).join(", ");
      keywords = cleanText(keywords);
      if (keywords.length > 2000) errors.push("کلیدواژه‌ها بیش از ۲۰۰۰ نویسه است.");
      post.keywords = keywords;
    }

    if ("category" in source) {
      const category = String(source.category || "").trim();
      if (!CATEGORIES[category]) errors.push("دسته‌بندی معتبر نیست.");
      post.category = category;
    } else {
      errors.push("دسته‌بندی لازم است.");
    }

    if ("publishDate" in source && cleanText(source.publishDate)) {
      const date = cleanText(source.publishDate);
      if (!DATE_RE.test(date)) errors.push("تاریخ انتشار باید به شکل YYYY-MM-DD باشد.");
      post.publishDate = date;
    } else if ("publishDate" in source) {
      post.publishDate = "";
    }

    if ("dateFa" in source) {
      const dateFa = cleanSingleLine(source.dateFa);
      if (dateFa.length > 80) errors.push("تاریخ نمایشی بیش از حد بلند است.");
      post.dateFa = dateFa;
    }

    function stringList(key, label, min, maxItems, maxLen) {
      if (!(key in source)) {
        if (min > 0) errors.push(label + " لازم است.");
        return;
      }
      if (!Array.isArray(source[key])) {
        errors.push(label + " باید آرایه باشد.");
        return;
      }
      const list = source[key].map(cleanText).filter(Boolean);
      if (list.length < min) errors.push(label + " باید دست‌کم " + min + " مورد داشته باشد.");
      if (list.length > maxItems) errors.push(label + " بیش از حد مجاز است.");
      if (list.some((row) => row.length > maxLen)) errors.push(label + " موردی بیش از " + maxLen + " نویسه دارد.");
      post[key] = list;
    }

    stringList("simple", "توضیح ساده", 2, 30, 5000);
    stringList("points", "نکته‌ها", 2, 30, 3000);

    if (!("faq" in source)) {
      errors.push("پرسش‌های متداول لازم است.");
    } else if (!Array.isArray(source.faq)) {
      errors.push("پرسش‌های متداول باید آرایه باشد.");
    } else {
      const faq = [];
      for (const entry of source.faq) {
        if (!entry || typeof entry !== "object") continue;
        const q = cleanText(entry.q);
        const a = cleanText(entry.a);
        if (!q && !a) continue;
        if (!q || !a) errors.push("هر پرسش متداول باید هم پرسش و هم پاسخ داشته باشد.");
        if (q.length > 2000 || a.length > 4000) errors.push("متن پرسش یا پاسخ بیش از حد بلند است.");
        if (q || a) faq.push({ q, a });
      }
      if (faq.length < 2) errors.push("دست‌کم دو پرسش متداول لازم است.");
      if (faq.length > 30) errors.push("تعداد پرسش‌های متداول بیش از حد مجاز است.");
      post.faq = faq;
    }

    if (errors.length) {
      return { ok: false, status: 400, error: "validation_error", message: errors[0], errors, post: null };
    }
    return { ok: true, post };
  }

  function getPost(slug) {
    if (!SLUG_RE.test(String(slug || ""))) {
      return fail(400, "invalid_slug", "نشانی ماده معتبر نیست.");
    }
    const file = path.join(postsDir, slug + ".json");
    const post = readJsonSafe(file, null);
    if (!post || typeof post !== "object") {
      return fail(404, "not_found", "این ماده در پوشه‌ی JSONها پیدا نشد.");
    }
    const pageFile = path.join(ghanoonDir, slug + ".html");
    let pageModifiedAt = null;
    try {
      pageModifiedAt = fs.statSync(pageFile).mtime.toISOString();
    } catch (error) {
      pageModifiedAt = null;
    }
    return { ok: true, status: 200, body: { post, hasPage: fs.existsSync(pageFile), pageModifiedAt } };
  }

  function savePost(slug, input) {
    if (!SLUG_RE.test(String(slug || ""))) {
      return fail(400, "invalid_slug", "نشانی ماده معتبر نیست.");
    }
    const file = path.join(postsDir, slug + ".json");
    const existing = readJsonSafe(file, null);
    if (!existing || typeof existing !== "object") {
      return fail(404, "not_found", "این ماده پیدا نشد.");
    }
    const mergedInput = Object.assign({}, existing, input || {});
    delete mergedInput.slug;
    const checked = validatePost(mergedInput, slug);
    if (!checked.ok) return checked;
    /* فیلدهای اضافه‌ی شناخته‌نشده‌ی قدیمی حفظ می‌شوند */
    const next = Object.assign({}, existing, checked.post, { slug });
    if (!next.publishDate) delete next.publishDate;
    atomicWrite(file, JSON.stringify(next, null, 2) + "\n");
    invalidate();
    return { ok: true, status: 200, body: { post: next } };
  }

  function createPost(input) {
    const source = input && typeof input === "object" ? input : {};
    const slug = String(source.slug || "").trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      return fail(400, "invalid_slug", "نشانی (slug) باید با حروف کوچک لاتین، رقم و خط تیره باشد (۲ تا ۱۰۰ نویسه).");
    }
    const file = path.join(postsDir, slug + ".json");
    if (fs.existsSync(file)) {
      return fail(409, "already_exists", "ماده‌ای با این نشانی از پیش وجود دارد.");
    }
    const body = Object.assign({}, source);
    delete body.slug;
    if (!("publishDate" in body) || !cleanText(body.publishDate)) {
      body.publishDate = new Date().toISOString().slice(0, 10);
    }
    const checked = validatePost(body, slug);
    if (!checked.ok) return checked;
    const post = Object.assign({ slug }, checked.post, { slug });
    atomicWrite(file, JSON.stringify(post, null, 2) + "\n");
    invalidate();
    return { ok: true, status: 201, body: { post } };
  }

  /* ---------- صفحه‌های ریشه ---------- */

  function parsePageMeta(name, html) {
    const title = decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").trim();
    const description = metaTagContent(html, "description");
    const canonical = linkHref(html, "canonical");
    const robots = metaTagContent(html, "robots");
    const noindex = /noindex/i.test(robots);
    return { title, description, canonical, robots, noindex };
  }

  function loadPages() {
    if (pagesCache) return pagesCache;
    let files = [];
    try {
      files = fs.readdirSync(siteRoot).filter((name) => name.endsWith(".html")).sort();
    } catch (error) {
      files = [];
    }
    const items = [];
    for (const name of files) {
      const file = path.join(siteRoot, name);
      let stat;
      try {
        stat = fs.statSync(file);
      } catch (error) {
        continue;
      }
      if (!stat.isFile()) continue;
      let html = "";
      try {
        /* فقط ابتدای صفحه برای متادیتا کافی است */
        const handle = fs.openSync(file, "r");
        const buffer = Buffer.alloc(20000);
        const read = fs.readSync(handle, buffer, 0, 20000, 0);
        fs.closeSync(handle);
        html = buffer.subarray(0, read).toString("utf8");
      } catch (error) {
        html = "";
      }
      const meta = parsePageMeta(name, html);
      items.push({
        name,
        title: meta.title,
        description: meta.description,
        canonical: meta.canonical,
        robots: meta.robots,
        noindex: meta.noindex,
        editable: name !== "admin.html",
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
    }
    pagesCache = items;
    return pagesCache;
  }

  function listPages(input) {
    const query = normalizeSearch((input && input.q) || "");
    const words = query ? query.split(" ").filter(Boolean) : [];
    let rows = loadPages();
    if (words.length) {
      rows = rows.filter((row) => {
        const hay = normalizeSearch([row.name, row.title, row.description].join(" "));
        return words.every((word) => hay.includes(word));
      });
    }
    const noindex = rows.filter((row) => row.noindex).length;
    const missingDescription = rows.filter((row) => !row.noindex && !row.description).length;
    const missingCanonical = rows.filter((row) => !row.noindex && !row.canonical).length;
    return {
      ok: true,
      status: 200,
      body: {
        items: rows,
        total: rows.length,
        stats: { pages: loadPages().length, noindex, missingDescription, missingCanonical },
      },
    };
  }

  function replaceMetaTag(html, name, content) {
    const tagRe = /<meta\b[^>]*>/gi;
    let found = false;
    const replaced = html.replace(tagRe, (tag) => {
      if (!new RegExp("\\bname\\s*=\\s*[\"']" + name + "[\"']", "i").test(tag)) return tag;
      found = true;
      const escaped = escapeAttr(content);
      if (/\bcontent\s*=\s*"[^"]*"/i.test(tag)) {
        return tag.replace(/\bcontent\s*=\s*"[^"]*"/i, 'content="' + escaped + '"');
      }
      if (/\bcontent\s*=\s*'[^']*'/i.test(tag)) {
        return tag.replace(/\bcontent\s*=\s*'[^']*'/i, 'content="' + escaped + '"');
      }
      return tag.replace(/\s*\/?>$/, ' content="' + escaped + '" />');
    });
    if (found) return replaced;
    const tag = '<meta name="' + name + '" content="' + escapeAttr(content) + '">';
    if (/<\/title>/i.test(replaced)) return replaced.replace(/<\/title>/i, "</title>\n  " + tag);
    if (/<\/head>/i.test(replaced)) return replaced.replace(/<\/head>/i, "  " + tag + "\n</head>");
    return replaced;
  }

  function savePageMeta(name, input) {
    const fileName = String(name || "");
    if (!PAGE_RE.test(fileName) || fileName === "admin.html") {
      return fail(400, "invalid_page", "این صفحه قابل ویرایش از پنل نیست.");
    }
    const file = path.join(siteRoot, fileName);
    if (!fs.existsSync(file)) return fail(404, "not_found", "این صفحه پیدا نشد.");
    const source = input && typeof input === "object" ? input : {};
    const title = cleanSingleLine(source.title);
    const description = cleanSingleLine(source.description);
    if (title.length < 3 || title.length > 250) {
      return fail(400, "validation_error", "عنوان صفحه باید بین ۳ تا ۲۵۰ نویسه باشد.");
    }
    if (description.length < 10 || description.length > 500) {
      return fail(400, "validation_error", "توضیح متا باید بین ۱۰ تا ۵۰۰ نویسه باشد.");
    }
    if (/[<>]/.test(title) || /[<>]/.test(description)) {
      return fail(400, "validation_error", "عنوان و توضیح نباید شامل < یا > باشند.");
    }
    let html;
    try {
      html = fs.readFileSync(file, "utf8");
    } catch (error) {
      return fail(500, "read_failed", "خواندن صفحه ممکن نشد.");
    }
    if (/<title[^>]*>[\s\S]*?<\/title>/i.test(html)) {
      html = html.replace(/<title[^>]*>[\s\S]*?<\/title>/i, "<title>" + escapeText(title) + "</title>");
    } else {
      return fail(400, "no_title", "این صفحه تگ title ندارد و از پنل قابل ویرایش نیست.");
    }
    html = replaceMetaTag(html, "description", description);
    atomicWrite(file, html);
    invalidate();
    return {
      ok: true,
      status: 200,
      body: { page: { name: fileName, title, description, ...parsePageMeta(fileName, html) } },
    };
  }

  /* ---------- ابزارهای ساخت ---------- */

  function publicTasks() {
    return Object.keys(TASKS).map((id) => ({
      id,
      label: TASKS[id].label,
      description: TASKS[id].description,
      acceptsSlug: !!TASKS[id].acceptsSlug,
      lastRun: lastRuns[id] || null,
    }));
  }

  function saveLastRuns() {
    if (!tasksStateFile) return;
    try {
      fs.mkdirSync(path.dirname(tasksStateFile), { recursive: true });
      atomicWrite(tasksStateFile, JSON.stringify(lastRuns, null, 2));
    } catch (error) {
      /* ثبت تاریخچه نباید اجرای ابزار را متوقف کند */
    }
  }

  function runTask(id, input) {
    const task = TASKS[id];
    if (!task) return Promise.resolve(fail(404, "unknown_task", "ابزار درخواستی وجود ندارد."));
    if (busyTask) {
      return Promise.resolve(fail(409, "task_busy", "یک ابزار دیگر در حال اجراست؛ تا پایان آن صبر کنید."));
    }
    const scriptPath = path.resolve(siteRoot, task.script);
    const relative = path.relative(siteRoot, scriptPath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      return Promise.resolve(fail(400, "invalid_script", "مسیر ابزار معتبر نیست."));
    }
    if (!fs.existsSync(scriptPath)) {
      return Promise.resolve(fail(503, "script_missing", "فایل این ابزار در نسخه‌ی مستقرشده موجود نیست."));
    }
    const args = [];
    if (task.acceptsSlug && input && input.slug) {
      const slug = String(input.slug).trim();
      if (!SLUG_RE.test(slug)) return Promise.resolve(fail(400, "invalid_slug", "نشانی ماده معتبر نیست."));
      args.push(slug);
    }
    busyTask = id;
    const started = Date.now();
    return new Promise((resolve) => {
      execFile(
        process.execPath,
        [scriptPath, ...args],
        { cwd: siteRoot, timeout: task.timeoutMs, maxBuffer: 8 * 1024 * 1024, env: process.env },
        (error, stdout, stderr) => {
          busyTask = null;
          invalidate();
          const code = error && typeof error.code === "number" ? error.code : error ? 1 : 0;
          const timedOut = Boolean(error && error.killed);
          const limit = 20000;
          let out = String(stdout || "");
          let err = String(stderr || "");
          const truncated = out.length > limit || err.length > limit;
          if (out.length > limit) out = out.slice(0, limit) + "\n…";
          if (err.length > limit) err = err.slice(0, limit) + "\n…";
          const result = {
            ok: code === 0,
            task: id,
            code,
            timedOut,
            stdout: out,
            stderr: err,
            truncated,
            durationMs: Date.now() - started,
            at: new Date().toISOString(),
          };
          lastRuns[id] = { at: result.at, ok: result.ok, code, durationMs: result.durationMs };
          saveLastRuns();
          resolve({ ok: true, status: 200, body: result });
        }
      );
    });
  }

  function stats() {
    function countFiles(dir, ext) {
      try {
        return fs.readdirSync(dir).filter((name) => name.endsWith(ext)).length;
      } catch (error) {
        return 0;
      }
    }
    return {
      posts: countFiles(postsDir, ".json"),
      ghanoonPages: countFiles(ghanoonDir, ".html"),
      pages: countFiles(siteRoot, ".html"),
      laws: countFiles(path.join(siteRoot, "ghavanin"), ".html"),
    };
  }

  return {
    CATEGORIES,
    TASKS,
    invalidate,
    stats,
    listPosts,
    getPost,
    savePost,
    createPost,
    listPages,
    savePageMeta,
    listTasks: () => ({ ok: true, status: 200, body: { items: publicTasks() } }),
    runTask,
  };
}

module.exports = { createContent, CATEGORIES, TASKS, SLUG_RE };
