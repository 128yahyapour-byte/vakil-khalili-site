/**
 * فهرست قانون‌ها و دسته‌ی ماده‌های خط تولید انبوه (بدون سرویس و بدون مدل).
 * هم bulk-articles.mjs و هم verify-content.mjs از همین فایل استفاده می‌کنند.
 */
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

export const CAT_LABEL = {
  khanevadeh: "خانواده",
  keifari: "کیفری",
  hoghoghi: "حقوقی و قراردادها",
  melki: "ملکی و ثبتی",
};

export const faDigits = (value) =>
  String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

export const toEnDigits = (value) =>
  String(value).replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
