/**
 * فهرست قانون‌ها و دسته‌ی ماده‌های خط تولید انبوه (بدون سرویس و بدون مدل).
 * هم bulk-articles.mjs و هم verify-content.mjs از همین فایل استفاده می‌کنند.
 * قانون‌های تازه‌ی مرجع قوانین هم از laws-data خوانده می‌شوند تا ماده‌های
 * کلیدی آن‌ها با نامک خودشان ساخته و به صفحه‌ی همان قانون پیوند شوند.
 */
import { CATALOG } from "../ghavanin/laws-data.mjs";

export const LAWS = {
  qm: "قانون مدنی",
  qma: "قانون مجازات اسلامی (کتاب تعزیرات)",
  qaadm: "قانون آیین دادرسی مدنی",
  qads: "قانون آیین دادرسی کیفری",
  qtj: "قانون تجارت",
  qkar: "قانون کار",
  qtamin: "قانون تأمین اجتماعی",
  qth: "قانون ثبت اسناد و املاک",
  qrm: "قانون روابط موجر و مستأجر ۱۳۷۶",
  qchk: "قانون صدور چک",
  qcy: "قانون جرایم رایانه‌ای",
  qhk: "قانون حمایت خانواده",
  qsh: "قانون شهرداری",
  qmal: "قانون مالیات‌های مستقیم",
  qpf: "قانون پیش‌فروش ساختمان",
  qap: "قانون تملک آپارتمان‌ها",
  qef: "قانون افراز و فروش املاک مشاع",
  qnm: "قانون نحوه اجرای محکومیت‌های مالی",
  qmav: "قانون مالیات بر ارزش افزوده",
};

/** دسته‌ی پیش‌فرض هر قانون برای ماده‌های تازه. */
export const CAT_OF = {
  qm: "hoghoghi",
  qma: "keifari",
  qaadm: "hoghoghi",
  qads: "keifari",
  qtj: "hoghoghi",
  qkar: "hoghoghi",
  qtamin: "hoghoghi",
  qth: "melki",
  qrm: "melki",
  qchk: "hoghoghi",
  qcy: "keifari",
  qhk: "khanevadeh",
  qsh: "melki",
  qmal: "hoghoghi",
  qpf: "melki",
  qap: "melki",
  qef: "melki",
  qnm: "hoghoghi",
  qmav: "hoghoghi",
};

/** دسته‌ی ماده‌های قانون‌های تازه بر پایه‌ی دسته‌ی مرجع قوانین. */
const POST_CATEGORY_OF_CAT = {
  asasi: "hoghoghi",
  madani: "hoghoghi",
  khanevadeh: "khanevadeh",
  keifari: "keifari",
  dadsari: "hoghoghi",
  tejarat: "hoghoghi",
  kar: "hoghoghi",
  melki: "melki",
  mali: "hoghoghi",
  edari: "hoghoghi",
  fanavari: "hoghoghi",
  mohit: "hoghoghi",
  behdasht: "hoghoghi",
  beynolmelal: "hoghoghi",
  daavari: "hoghoghi",
  omoomi: "hoghoghi",
};

for (const entry of CATALOG) {
  if (!entry || !entry.slug) continue;
  if (!LAWS[entry.slug]) LAWS[entry.slug] = entry.title;
  if (!CAT_OF[entry.slug]) CAT_OF[entry.slug] = POST_CATEGORY_OF_CAT[entry.cat] || "hoghoghi";
}

export const CAT_LABEL = {
  khanevadeh: "خانواده",
  keifari: "کیفری",
  hoghoghi: "حقوقی و قراردادها",
  melki: "ملکی و ثبتی",
};

export const faDigits = (value) =>
  String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

/** عنوان ماده برای صفحه‌ها و نامک‌ها؛ قانون اساسی «اصل» و بقیه «ماده» دارند. */
export const articleName = (code, num) =>
  `${code === "asasi" ? "اصل" : "ماده"} ${faDigits(num)}`;

export const toEnDigits = (value) =>
  String(value).replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
