#!/usr/bin/env node
/**
 * میز خدمت هوشمند در بالای صفحه‌های راهنما (vakil-*.html) و ماده‌های قانونی (ghanoon/*.html).
 *
 * کادر کوچک «الان چه کاری دارید؟» با چهار پیوند ساده (بدون جاوااسکریپت):
 *   «مهلت دارم»، «هزینه را نمی‌دانم»، «مدارک لازم را می‌خواهم»، «می‌خواهم اقدام کنم».
 * هر پیوند به بخش مرتبط همان صفحه، ماشین‌حساب مهلت‌ها/هزینه یا دکمه‌ی تماس می‌رود و
 * شرح هر گزینه بر پایه‌ی دسته و موضوع همان صفحه است.
 *
 * کادر بلافاصله بعد از هیرو و پیش از محتوای اصلی درج می‌شود (جای هیرو را نمی‌گیرد)،
 * با data-vk-plain نوشته می‌شود تا متنش رمزگذاری نشود و بدون جاوااسکریپت هم خوانا باشد.
 * idempotent است: صفحه‌ای که کادر را دارد دوباره تغییر نمی‌کند.
 *
 * اجرا:  node tools/daily-posts/service-desk.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const GHANOON = path.join(ROOT, "ghanoon");
const POSTS = path.join(DIR, "posts");

const START = "<!-- service-desk:start -->";
const END = "<!-- service-desk:end -->";
const PHONE = "tel:+989151195197";

const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const ICONS = {
  deadline:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  cost:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
  docs:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 12h6M9 16h4"/></svg>',
  action:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.1a2 2 0 0 1 2.1-.5c1 .3 1.9.6 2.9.7A2 2 0 0 1 22 16.9z"/></svg>',
};

const CATEGORY_LABEL = {
  khanevadeh: "خانواده",
  keifari: "کیفری",
  hoghoghi: "حقوقی و قراردادها",
  melki: "ملکی و ثبتی",
};

/** صفحه‌های قدیمی‌تر ghanoon که JSON مطلب ندارند؛ دسته و موضوع از عنوان خود صفحه. */
export const GHANOON_FALLBACK = {
  "qm-10-azadi": {
    article: "ماده ۱۰",
    law: "قانون مدنی",
    topic: "قراردادهای خصوصی",
    category: "hoghoghi",
  },
  "qm-1082-mehr": {
    article: "ماده ۱۰۸۲",
    law: "قانون مدنی",
    topic: "مالکیت مهر از لحظه عقد",
    category: "khanevadeh",
  },
  "qm-1085-mohralsaiqa": {
    article: "ماده ۱۰۸۵",
    law: "قانون مدنی",
    topic: "تعیین مهر و مهرالساقه",
    category: "khanevadeh",
  },
  "qma-674-kheyanat": {
    article: "ماده ۶۷۴",
    law: "قانون مجازات اسلامی (کتاب تعزیرات)",
    topic: "خیانت در امانت",
    category: "keifari",
  },
  "qma-740-kolahbordari": {
    article: "ماده ۷۴۰",
    law: "قانون مجازات اسلامی (کتاب تعزیرات)",
    topic: "کلاهبرداری",
    category: "keifari",
  },
  "qth-46-47-48-sabt": {
    article: "مواد ۴۶ تا ۴۸",
    law: "قانون ثبت اسناد و املاک",
    topic: "ثبت معاملات اموال غیرمنقول",
    category: "melki",
  },
};

const CATEGORY_NOTES = {
  khanevadeh: {
    deadline: "مهلت اعتراض و تجدیدنظر را بسنجید",
    cost: "هزینه‌ی دادرسی خانواده را برآورد کنید",
    docs: "مدارک پرونده‌ی خانواده و نکته‌های عملی",
  },
  keifari: {
    deadline: "مهلت شکایت و تجدیدنظر را بسنجید",
    cost: "هزینه‌ی دادرسی و وکالت را برآورد کنید",
    docs: "مدارک شکایت و مستندات همین ماده",
  },
  hoghoghi: {
    deadline: "مهلت‌های قانونی و تجدیدنظر را بسنجید",
    cost: "هزینه‌ی دادرسی و وکالت را برآورد کنید",
    docs: "مدارک، اسناد و نکته‌های عملی همین ماده",
  },
  melki: {
    deadline: "مهلت اعتراض و تجدیدنظر را بسنجید",
    cost: "هزینه‌ی دادرسی و کارشناسی را برآورد کنید",
    docs: "سند، مدارک ثبتی و نکته‌های عملی",
  },
};

/** تنظیمات میز خدمت هر صفحه‌ی راهنما؛ بر پایه‌ی بخش‌ها و موضوع همان صفحه. */
const GUIDES = {
  "vakil-khanevadeh-mashhad.html": {
    hint: "راهنمای پرونده‌های خانواده در مشهد",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت اعتراض و تجدیدنظر را بسنجید" },
    cost: { href: "#cost", note: "هزینه و تعرفه‌ی پرونده‌ی خانواده" },
    docs: { href: "#route", note: "مدارک جلسه‌ی اول و مراحل پرونده" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-keifari-mashhad.html": {
    hint: "راهنمای پرونده‌های کیفری در مشهد",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت شکایت و تجدیدنظر کیفری" },
    cost: { href: "#cost", note: "هزینه‌ی دادرسی و وکالت" },
    docs: { href: "#route", note: "مدارک شکایت و مستندات پرونده" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-hoghoghi-mashhad.html": {
    hint: "راهنمای دعاوی حقوقی و قراردادها در مشهد",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت‌های قانونی و تجدیدنظر" },
    cost: { href: "#cost", note: "هزینه‌ی دادرسی و وکالت" },
    docs: { href: "#route", note: "مدارک، اسناد و قراردادها" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-melki-mashhad.html": {
    hint: "راهنمای پرونده‌های ملکی و ثبتی در مشهد",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت اعتراض، تجدیدنظر و اجرا" },
    cost: { href: "#cost", note: "هزینه‌ی دادرسی و کارشناسی" },
    docs: { href: "#route", note: "سند، مدارک ثبتی و استعلام" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-ers-mashhad.html": {
    hint: "راهنمای ارث، وصیت و انحصار وراثت",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت اعتراض و اقدام‌های قانونی" },
    cost: { href: "#cost", note: "هزینه‌ی پرونده و مالیات بر ارث" },
    docs: { href: "#route", note: "گواهی حصر وراثت و مدارک ترکه" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-kar-mashhad.html": {
    hint: "راهنمای قرارداد کار، سنوات و بیمه",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت شکایت در هیئت‌های کار" },
    cost: { href: "mashinhesab.html#fees", note: "هزینه‌ی دادرسی و وکالت" },
    docs: { href: "#documents", note: "مدارک کار، فیش‌ها و قرارداد" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-tejarat-mashhad.html": {
    hint: "راهنمای حقوق تجارت و شرکت‌ها",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت واخواست و شکایت چک" },
    cost: { href: "mashinhesab.html#fees", note: "هزینه‌ی دادرسی و وکالت" },
    docs: { href: "#madarek", note: "ثبت شرکت، دفاتر و اسناد تجاری" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-ejra-mashhad.html": {
    hint: "راهنمای اجرای احکام و مزایده",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت اعتراض و اقدام اجرایی" },
    cost: { href: "mashinhesab.html#fees", note: "هزینه‌ی اجرا و کارشناسی" },
    docs: { href: "#madarek", note: "مدارک اجراییه، توقیف و مزایده" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-edari-mashhad.html": {
    hint: "راهنمای حقوق اداری و دیوان عدالت اداری",
    deadline: { href: "#divan", note: "مهلت شکایت در دیوان عدالت اداری" },
    cost: { href: "mashinhesab.html#fees", note: "هزینه‌ی دادرسی و وکالت" },
    docs: { href: "#madarek", note: "مدارک شکایت، آرا و مستندات اداری" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-maliyat-mashhad.html": {
    hint: "راهنمای دعاوی مالیاتی",
    deadline: { href: "#objection", note: "مهلت اعتراض به برگه‌ی تشخیص" },
    cost: { href: "mashinhesab.html#fees", note: "هزینه‌ی دادرسی و وکالت" },
    docs: { href: "#docs", note: "دفاتر، اسناد و فاکتورهای مالی" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-tajdidnazar-mashhad.html": {
    hint: "راهنمای واخواهی، تجدیدنظر و فرجام",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت واخواهی، تجدیدنظر و فرجام" },
    cost: { href: "#steps", note: "مدارک و هزینه‌ی هر مسیر" },
    docs: { href: "#steps", note: "مدارک ابلاغیه و دادخواست" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت مشاوره" },
  },
  "vakil-behtar-mashhad.html": {
    hint: "راهنمای انتخاب وکیل در مشهد",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت‌های قانونی پرونده‌ی خود را بسنجید" },
    cost: { href: "mashinhesab.html#fees", note: "هزینه‌ی دادرسی را برآورد کنید" },
    docs: { href: "#contact", note: "بررسی اسناد و مدارک پرونده" },
    action: { href: PHONE, note: "تماس با دفتر برای مشاوره" },
  },
  "vakil-khan-mashhad.html": {
    hint: "راهنمای انتخاب وکیل خانم در مشهد",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت‌های قانونی پرونده را بسنجید" },
    cost: { href: "#cost", note: "هزینه‌ی وکالت، شفاف و کتبی" },
    docs: { href: "#process", note: "مراحل همکاری و مدارک لازم" },
    action: { href: PHONE, note: "تماس با دفتر و تعیین وقت" },
  },
};

const OPTIONS = [
  { key: "deadline", label: "مهلت دارم", icon: ICONS.deadline },
  { key: "cost", label: "هزینه را نمی‌دانم", icon: ICONS.cost },
  { key: "docs", label: "مدارک لازم را می‌خواهم", icon: ICONS.docs },
  { key: "action", label: "می‌خواهم اقدام کنم", icon: ICONS.action },
];

/** HTML کادر میز خدمت؛ لینک‌ها ساده‌اند و بدون جاوااسکریپت کار می‌کنند. */
export function renderServiceDesk(config) {
  const items = OPTIONS.map((option) => {
    const target = config[option.key] || {};
    return `          <li>
            <a class="vk-desk__opt" href="${esc(target.href || "#contact")}">
              <span class="vk-desk__ic" aria-hidden="true">${option.icon}</span>
              <span class="vk-desk__txt">
                <strong>${option.label}</strong>
                <span>${esc(target.note || "")}</span>
              </span>
            </a>
          </li>`;
  }).join("\n");
  return `  ${START}
  <nav class="vk-desk" id="desk" aria-label="الان چه کاری دارید؟" data-vk-plain>
    <div class="vk-wrap">
      <div class="vk-desk__box">
        <p class="vk-desk__title">الان چه کاری دارید؟</p>
        <p class="vk-desk__hint">${esc(config.hint || "")}</p>
        <ul class="vk-desk__list">
${items}
        </ul>
      </div>
    </div>
  </nav>
  ${END}`;
}

/** تنظیمات میز خدمت برای یک صفحه‌ی ماده؛ بر پایه‌ی دسته و موضوع همان ماده. */
export function ghanoonDesk(item) {
  const category = item.category || "hoghoghi";
  const notes = CATEGORY_NOTES[category] || CATEGORY_NOTES.hoghoghi;
  const subject = [item.article, item.law].filter(Boolean).join(" ");
  const hint = subject && item.topic ? `${subject} — ${item.topic}` : subject || item.topic || CATEGORY_LABEL[category] || "";
  return {
    hint,
    deadline: { href: "../mashinhesab.html#mohlat", note: notes.deadline },
    cost: { href: "../mashinhesab.html#fees", note: notes.cost },
    docs: { href: "#example", note: notes.docs },
    action: { href: PHONE, note: "تماس با دفتر برای بررسی پرونده" },
  };
}

/** تنظیمات عمومی برای صفحه‌ی راهنمای تازه که در فهرست بالا نیست. */
function fallbackGuide(html) {
  const ids = new Set(Array.from(html.matchAll(/<section[^>]*\bid="([^"]+)"/g)).map((m) => m[1]));
  const docs = ["documents", "madarek", "docs", "route", "steps", "process", "example"].find((id) => ids.has(id));
  return {
    hint: "راهنمای عمومی پرونده‌های حقوقی در مشهد",
    deadline: { href: "mashinhesab.html#mohlat", note: "مهلت‌های قانونی را بسنجید" },
    cost: { href: ids.has("cost") ? "#cost" : "mashinhesab.html#fees", note: "هزینه‌ی دادرسی و وکالت را برآورد کنید" },
    docs: { href: docs ? `#${docs}` : "masir-parvande.html", note: "مدارک و مراحل پرونده" },
    action: { href: PHONE, note: "تماس با دفتر برای بررسی پرونده" },
  };
}

function insertAfterHero(html, block) {
  const hero = '<section class="vk-hero">';
  const start = html.indexOf(hero);
  if (start === -1) return null;
  const end = html.indexOf("</section>", start);
  if (end === -1) return null;
  const at = end + "</section>".length;
  return `${html.slice(0, at)}\n\n${block}${html.slice(at)}`;
}

const readJson = (file, fallback) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

/** برداشتن کادر قبلی (اگر باشد) برای جای‌گذاری دوباره در صفحه‌های اصلاحی. */
function stripDesk(html) {
  const pattern = new RegExp(`\\n*[ \\t]*${START}[\\s\\S]*?${END}[ \\t]*\\n*`, "g");
  return html.replace(pattern, "\n\n");
}

/** افزودن کادر میز خدمت به صفحه‌های راهنما و ماده که هنوز ندارند. */
export function updateServiceDesk() {
  let changed = 0;

  for (const name of fs.readdirSync(ROOT).filter((f) => /^vakil-.*\.html$/.test(f)).sort()) {
    const file = path.join(ROOT, name);
    const html = fs.readFileSync(file, "utf8");
    if (html.includes(START)) continue;
    const config = GUIDES[name] || fallbackGuide(html);
    const next = insertAfterHero(html, renderServiceDesk(config));
    if (!next) {
      console.error(`✖ جای هیرو پیدا نشد: ${name}`);
      continue;
    }
    fs.writeFileSync(file, next);
    changed += 1;
    console.log(`✔ میز خدمت: ${name}`);
  }

  if (fs.existsSync(GHANOON)) {
    for (const name of fs.readdirSync(GHANOON).filter((f) => f.endsWith(".html")).sort()) {
      const file = path.join(GHANOON, name);
      const slug = name.replace(/\.html$/, "");
      const html = fs.readFileSync(file, "utf8");
      const force = Object.prototype.hasOwnProperty.call(GHANOON_FALLBACK, slug);
      const hasDesk = html.includes(START);
      if (hasDesk && !force) continue;
      const base = hasDesk ? stripDesk(html) : html;
      const post = readJson(path.join(POSTS, `${slug}.json`), null) || GHANOON_FALLBACK[slug] || {};
      const item = {
        slug,
        article: post.article || "",
        law: post.law || "",
        topic: post.topic || "",
        category: post.category || "hoghoghi",
      };
      const next = insertAfterHero(base, renderServiceDesk(ghanoonDesk(item)));
      if (!next) {
        console.error(`✖ جای هیرو پیدا نشد: ghanoon/${name}`);
        continue;
      }
      fs.writeFileSync(file, next);
      changed += 1;
      console.log(`✔ میز خدمت: ghanoon/${name}`);
    }
  }

  console.log(`میز خدمت هوشمند: ${changed} صفحه به‌روز شد`);
  return changed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  updateServiceDesk();
}
