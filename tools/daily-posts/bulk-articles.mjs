#!/usr/bin/env node
/**
 * ساخت یک‌جای مطلب‌های ماده‌ی قانونی تازه (بدون مدل و بدون سرویس) — صفحه‌های ghanoon را از ۲۰۰۰ فراتر می‌برد.
 * ۲۸۶ ردیف اول در همین فایل و ۳۶۰۰ ردیف تازه در bulk-extra-1..19.mjs؛
 * ماده‌های کلیدی قانون‌های تازه‌ی مرجع قوانین هم از key-articles.mjs می‌آیند.
 * برای هر ردیف [کد قانون، شماره‌ی ماده، موضوع، دسته] یک JSON مطلب با همان قالب سایت
 * در tools/daily-posts/posts/<slug>.json ساخته می‌شود؛ review و import-posts صفحه‌ها، فهرست‌ها،
 * نقشه‌ی سایت و داده‌ی مقایسه را از روی همین JSONها می‌سازند.
 *
 * اجرا: node tools/daily-posts/bulk-articles.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EXTRA_1 } from "./bulk-extra-1.mjs";
import { EXTRA_2 } from "./bulk-extra-2.mjs";
import { EXTRA_3 } from "./bulk-extra-3.mjs";
import { EXTRA_4 } from "./bulk-extra-4.mjs";
import { EXTRA_5 } from "./bulk-extra-5.mjs";
import { EXTRA_6 } from "./bulk-extra-6.mjs";
import { EXTRA_7 } from "./bulk-extra-7.mjs";
import { EXTRA_8 } from "./bulk-extra-8.mjs";
import { EXTRA_9 } from "./bulk-extra-9.mjs";
import { EXTRA_10 } from "./bulk-extra-10.mjs";
import { EXTRA_11 } from "./bulk-extra-11.mjs";
import { EXTRA_12 } from "./bulk-extra-12.mjs";
import { EXTRA_13 } from "./bulk-extra-13.mjs";
import { EXTRA_14 } from "./bulk-extra-14.mjs";
import { EXTRA_15 } from "./bulk-extra-15.mjs";
import { EXTRA_16 } from "./bulk-extra-16.mjs";
import { EXTRA_17 } from "./bulk-extra-17.mjs";
import { EXTRA_18 } from "./bulk-extra-18.mjs";
import { EXTRA_19 } from "./bulk-extra-19.mjs";
import { KEY_ARTICLES } from "./key-articles.mjs";
import { FILL_THEMES, DEFAULT_FILL_THEMES } from "./bulk-extra-20.mjs";
import { CATALOG } from "../ghavanin/laws-data.mjs";
import { LAWS, CAT_OF, articleName } from "./bulk-laws.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const POSTS = path.join(DIR, "posts");
const ROOT = path.resolve(DIR, "..", "..");
const GHANOON = path.join(ROOT, "ghanoon");

const CAT_LABEL = {
  khanevadeh: "خانواده",
  keifari: "کیفری",
  hoghoghi: "حقوقی و قراردادها",
  melki: "ملکی و ثبتی",
};

/** [کد قانون، شماره‌ی ماده، موضوع کوتاه، دسته] — ۲۸۶ ماده‌ی تازه (بدون تکرار ماده‌های موجود). */
const ITEMS = [
  ["qm", 11, "آثار قانون نسبت به آینده", "hoghoghi"],
  ["qm", 34, "مراجعه به محاکم برای اثبات حق", "hoghoghi"],
  ["qm", 35, "حق رجوع به محاکم", "hoghoghi"],
  ["qm", 68, "قبض در وقف", "hoghoghi"],
  ["qm", 69, "قبض مال موقوفه", "hoghoghi"],
  ["qm", 70, "قبض با اذن واقف", "hoghoghi"],
  ["qm", 72, "فوریت قبض در وقف", "hoghoghi"],
  ["qm", 75, "وقف بر نفس", "hoghoghi"],
  ["qm", 82, "وقف کلی", "hoghoghi"],
  ["qm", 83, "ترتیب طبقات در وقف", "hoghoghi"],
  ["qm", 84, "وقف بر مصالح عامه", "hoghoghi"],
  ["qm", 85, "وقف بر اولاد", "hoghoghi"],
  ["qm", 86, "وقف مشاع", "hoghoghi"],
  ["qm", 87, "وقف بر غیر محصور", "hoghoghi"],
  ["qm", 89, "قبض در وقف عام", "hoghoghi"],
  ["qm", 220, "آثار و لوازم عقد", "hoghoghi"],
  ["qm", 223, "اصل صحت معامله", "hoghoghi"],
  ["qm", 225, "عرف و عادت در قراردادها", "hoghoghi"],
  ["qm", 231, "شرط به نفع شخص ثالث", "hoghoghi"],
  ["qm", 245, "بیع شرط", "hoghoghi"],
  ["qm", 250, "اجازه در معامله‌ی فضولی", "hoghoghi"],
  ["qm", 255, "اجازه‌ی مالک در معامله‌ی فضولی", "hoghoghi"],
  ["qm", 258, "منافع مال مورد معامله‌ی فضولی", "hoghoghi"],
  ["qm", 262, "تصرف در مال مورد معامله‌ی فضولی", "hoghoghi"],
  ["qm", 263, "رجوع در معامله‌ی فضولی", "hoghoghi"],
  ["qm", 311, "ضمان غاصب", "hoghoghi"],
  ["qm", 312, "تلف مال مغصوب", "hoghoghi"],
  ["qm", 313, "مسئولیت غاصب", "hoghoghi"],
  ["qm", 314, "ضمان نقص مال مغصوب", "hoghoghi"],
  ["qm", 315, "کاهش قیمت مال مغصوب", "hoghoghi"],
  ["qm", 316, "منافع مال مغصوب", "hoghoghi"],
  ["qm", 317, "رد عین مال مغصوب", "hoghoghi"],
  ["qm", 318, "رجوع مالک به غاصب", "hoghoghi"],
  ["qm", 320, "منافع مستوفات مال مغصوب", "hoghoghi"],
  ["qm", 323, "تصرف در مال غیر", "hoghoghi"],
  ["qm", 324, "ید ضمانی", "hoghoghi"],
  ["qm", 325, "ضمان ید", "hoghoghi"],
  ["qm", 326, "تلف مال غیر", "hoghoghi"],
  ["qm", 327, "مسئولیت متصرف", "hoghoghi"],
  ["qm", 328, "غصب مال غیرمنقول", "hoghoghi"],
  ["qm", 329, "تصرف عدوانی", "hoghoghi"],
  ["qm", 330, "ضمان منافع", "hoghoghi"],
  ["qm", 365, "بیع فاسد", "hoghoghi"],
  ["qm", 367, "تسلیم مبیع", "hoghoghi"],
  ["qm", 368, "محل تسلیم مبیع", "hoghoghi"],
  ["qm", 369, "هزینه‌ی تسلیم", "hoghoghi"],
  ["qm", 380, "خیار تفلیس", "hoghoghi"],
  ["qm", 390, "تلف مبیع پیش از قبض", "hoghoghi"],
  ["qm", 397, "خیار مجلس", "hoghoghi"],
  ["qm", 398, "خیار حیوان", "hoghoghi"],
  ["qm", 402, "خیار تأخیر ثمن", "hoghoghi"],
  ["qm", 410, "خیار رؤیت و تخلف وصف", "hoghoghi"],
  ["qm", 416, "خیار غبن", "hoghoghi"],
  ["qm", 459, "بیع شرط", "hoghoghi"],
  ["qm", 480, "تسلیم منفعت در اجاره", "hoghoghi"],
  ["qm", 481, "تعمیر مورد اجاره", "hoghoghi"],
  ["qm", 483, "مخارج تعمیر مورد اجاره", "hoghoghi"],
  ["qm", 484, "عیب موجب فسخ اجاره", "hoghoghi"],
  ["qm", 486, "عیب پس از عقد اجاره", "hoghoghi"],
  ["qm", 488, "تغییر مورد اجاره", "hoghoghi"],
  ["qm", 490, "تعمیرات مستأجر", "hoghoghi"],
  ["qm", 495, "تسلیم مورد اجاره", "hoghoghi"],
  ["qm", 502, "فسخ اجاره", "hoghoghi"],
  ["qm", 1127, "فسخ نکاح به سبب عیب", "khanevadeh"],
  ["qm", 1128, "مهلت فسخ نکاح", "khanevadeh"],
  ["qm", 1129, "فسخ نکاح پس از اطلاع از عیب", "khanevadeh"],
  ["qm", 1131, "فسخ نکاح به سبب تدلیس", "khanevadeh"],
  ["qm", 1148, "حق طلاق به موجب وکالت", "khanevadeh"],
  ["qm", 1150, "عده‌ی طلاق", "khanevadeh"],
  ["qm", 1152, "عده‌ی طلاق رجعی", "khanevadeh"],
  ["qm", 1153, "عده‌ی طلاق بائن", "khanevadeh"],
  ["qm", 1218, "نصب قیم", "khanevadeh"],
  ["qm", 1220, "وظایف قیم", "khanevadeh"],
  ["qm", 1231, "ازدواج قیم", "khanevadeh"],
  ["qm", 1035, "شرایط هبه", "hoghoghi"],
  ["qm", 1041, "رجوع از هبه", "hoghoghi"],
  ["qma", 500, "توهین به رهبری", "keifari"],
  ["qma", 501, "توهین به رؤسای قوا", "keifari"],
  ["qma", 505, "اخلال در نظم عمومی", "keifari"],
  ["qma", 512, "اجتماع و تبانی علیه امنیت کشور", "keifari"],
  ["qma", 513, "تبلیغ علیه نظام", "keifari"],
  ["qma", 514, "توهین به مقدسات", "keifari"],
  ["qma", 517, "نشر اکاذیب علیه نظام", "keifari"],
  ["qma", 518, "تحریک به ارتکاب جرم", "keifari"],
  ["qma", 522, "جعل امضای مقامات", "keifari"],
  ["qma", 525, "جعل مهر یا علامت دولت", "keifari"],
  ["qma", 526, "جعل اسکناس", "keifari"],
  ["qma", 527, "جعل اسکناس و اوراق بانکی", "keifari"],
  ["qma", 529, "استفاده از سند مجعول", "keifari"],
  ["qma", 533, "جعل مهر یا منگنه", "keifari"],
  ["qma", 536, "جعل کارت پایان خدمت", "keifari"],
  ["qma", 541, "جعل اسناد عادی", "keifari"],
  ["qma", 548, "جعل اسناد تجاری", "keifari"],
  ["qma", 550, "جعل معنوی اسناد", "keifari"],
  ["qma", 555, "توهین به اموات", "keifari"],
  ["qma", 557, "توهین به مقدسات", "keifari"],
  ["qma", 560, "توهین به ادیان", "keifari"],
  ["qma", 565, "اخلال در نظم", "keifari"],
  ["qma", 569, "توهین به مأمور دولت", "keifari"],
  ["qma", 571, "تعدی مأمورین", "keifari"],
  ["qma", 572, "آزار مأمورین", "keifari"],
  ["qma", 573, "توقیف غیرقانونی اموال", "keifari"],
  ["qma", 574, "ورود به ملک غیر", "keifari"],
  ["qma", 575, "تصرف عدوانی", "keifari"],
  ["qma", 576, "مزاحمت در ملک", "keifari"],
  ["qma", 577, "ممانعت از حق", "keifari"],
  ["qma", 578, "تخریب اموال", "keifari"],
  ["qma", 579, "تخریب اموال عمومی", "keifari"],
  ["qma", 580, "آتش‌سوزی عمدی", "keifari"],
  ["qma", 581, "تخریب اماکن", "keifari"],
  ["qma", 582, "تخریب وسایل", "keifari"],
  ["qma", 583, "قطع درختان", "keifari"],
  ["qma", 584, "تصرف اراضی", "keifari"],
  ["qma", 585, "تخریب حدود", "keifari"],
  ["qma", 586, "مزاحمت در اماکن", "keifari"],
  ["qma", 587, "مزاحمت در معابر", "keifari"],
  ["qma", 588, "سد معبر", "keifari"],
  ["qma", 589, "تصرف معابر", "keifari"],
  ["qma", 590, "تخریب تأسیسات", "keifari"],
  ["qma", 591, "مزاحمت در امور کشاورزی", "keifari"],
  ["qma", 592, "تخریب محصولات", "keifari"],
  ["qma", 593, "آتش‌سوزی مزارع", "keifari"],
  ["qma", 594, "قطع آب", "keifari"],
  ["qma", 595, "ممانعت از آبیاری", "keifari"],
  ["qma", 596, "تغییر مسیر آب", "keifari"],
  ["qma", 597, "تصرف آب", "keifari"],
  ["qma", 598, "ممانعت از حقابه", "keifari"],
  ["qma", 599, "ممانعت از عبور", "keifari"],
  ["qma", 600, "مزاحمت در حقابه", "keifari"],
  ["qma", 601, "ورود به حریم", "keifari"],
  ["qma", 602, "ممانعت از عبور آب", "keifari"],
  ["qma", 603, "تخریب حصار", "keifari"],
  ["qma", 604, "ورود به ملک محصور", "keifari"],
  ["qma", 605, "تصرف ملک غیرمنقول", "keifari"],
  ["qma", 606, "تصرف اموال غیر", "keifari"],
  ["qma", 607, "توهین به اشخاص", "keifari"],
  ["qma", 610, "تهدید به قتل", "keifari"],
  ["qma", 611, "تهدید به آبرو", "keifari"],
  ["qma", 615, "ضرب و جرح", "keifari"],
  ["qma", 621, "آدم‌ربایی", "keifari"],
  ["qma", 622, "بازداشت غیرقانونی", "keifari"],
  ["qma", 623, "حبس غیرقانونی", "keifari"],
  ["qma", 624, "محروم کردن از آزادی", "keifari"],
  ["qma", 625, "توقیف غیرقانونی", "keifari"],
  ["qma", 631, "ورود به منزل غیر", "keifari"],
  ["qma", 632, "هتک حرمت منزل", "keifari"],
  ["qma", 633, "مزاحمت تلفنی", "keifari"],
  ["qma", 634, "اخلال در مکالمه", "keifari"],
  ["qma", 635, "مزاحمت به وسیله‌ی تلفن", "keifari"],
  ["qma", 657, "سرقت تعزیری", "keifari"],
  ["qma", 658, "سرقت تعزیری ساده", "keifari"],
  ["qma", 659, "سرقت تعزیری مشدد", "keifari"],
  ["qaadm", 11, "صلاحیت دادگاه محل اقامت خوانده", "hoghoghi"],
  ["qaadm", 12, "اقامتگاه خوانده و صلاحیت", "hoghoghi"],
  ["qaadm", 13, "دعاوی راجع به اموال غیرمنقول", "hoghoghi"],
  ["qaadm", 14, "صلاحیت دادگاه در دعاوی بازرگانی", "hoghoghi"],
  ["qaadm", 15, "صلاحیت دادگاه در دعاوی اجاره‌ای", "hoghoghi"],
  ["qaadm", 16, "صلاحیت دادگاه در دعاوی اشخاص خارجی", "hoghoghi"],
  ["qaadm", 17, "صلاحیت دادگاه در دعاوی توقیف اموال", "hoghoghi"],
  ["qaadm", 18, "صلاحیت دادگاه در دعاوی علیه دولت", "hoghoghi"],
  ["qaadm", 19, "صلاحیت دادگاه در دعاوی کارگر و کارفرما", "hoghoghi"],
  ["qaadm", 20, "صلاحیت دادگاه در دعاوی نظم عمومی", "hoghoghi"],
  ["qaadm", 22, "صلاحیت دادگاه در امور حسبی", "hoghoghi"],
  ["qaadm", 23, "صلاحیت دادگاه در امور راجع به اموال", "hoghoghi"],
  ["qaadm", 24, "صلاحیت دادگاه در امور تجاری", "hoghoghi"],
  ["qaadm", 25, "صلاحیت دادگاه در امور غیرمالی", "hoghoghi"],
  ["qaadm", 26, "صلاحیت محلی دادگاه", "hoghoghi"],
  ["qaadm", 28, "دعوا علیه چند خوانده", "hoghoghi"],
  ["qaadm", 29, "شرکت ثالث در دادرسی", "hoghoghi"],
  ["qaadm", 30, "ورود شخص ثالث", "hoghoghi"],
  ["qaadm", 31, "جلب شخص ثالث", "hoghoghi"],
  ["qaadm", 32, "تغییر خواسته", "hoghoghi"],
  ["qaadm", 33, "شرایط دادخواست", "hoghoghi"],
  ["qaadm", 35, "هزینه‌ی دادرسی", "hoghoghi"],
  ["qaadm", 36, "مهلت اعتراض به قرار", "hoghoghi"],
  ["qaadm", 37, "صلاحیت دادگاه در دعاوی متعدد", "hoghoghi"],
  ["qads", 3, "تشریفات تحقیقات مقدماتی", "keifari"],
  ["qads", 4, "دادگاه کیفری دو", "keifari"],
  ["qads", 5, "دادگاه کیفری یک", "keifari"],
  ["qads", 11, "وظایف دادسرا", "keifari"],
  ["qads", 12, "نظارت بازپرس بر تحقیقات", "keifari"],
  ["qads", 22, "قرار تأمین و نظارت قضایی", "keifari"],
  ["qads", 23, "قرار بازداشت موقت", "keifari"],
  ["qads", 30, "احضار متهم", "keifari"],
  ["qtj", 4, "معاملات غیرمنقول تجاری", "hoghoghi"],
  ["qtj", 6, "دفاتر تجاری تاجر", "hoghoghi"],
  ["qtj", 7, "دفتر روزنامه", "hoghoghi"],
  ["qtj", 8, "دفتر کل", "hoghoghi"],
  ["qtj", 9, "دفتر دارایی", "hoghoghi"],
  ["qtj", 10, "دفترچه", "hoghoghi"],
  ["qtj", 11, "امضای دفاتر", "hoghoghi"],
  ["qtj", 12, "نگهداری دفاتر", "hoghoghi"],
  ["qtj", 13, "ثبت ورشکستگی", "hoghoghi"],
  ["qtj", 16, "ثبت تجاری", "hoghoghi"],
  ["qtj", 18, "ثبت شرکت", "hoghoghi"],
  ["qtj", 19, "ثبت علامت تجاری", "hoghoghi"],
  ["qtj", 20, "اعلان ورشکستگی", "hoghoghi"],
  ["qtj", 21, "توقف تاجر", "hoghoghi"],
  ["qtj", 22, "آثار توقف تاجر", "hoghoghi"],
  ["qtj", 23, "تاجر ورشکسته", "hoghoghi"],
  ["qtj", 101, "تعریف شرکت تجاری", "hoghoghi"],
  ["qtj", 102, "شرکت سهامی", "hoghoghi"],
  ["qtj", 103, "شرکت سهامی خاص", "hoghoghi"],
  ["qtj", 104, "شرکت سهامی عام", "hoghoghi"],
  ["qtj", 105, "شرکت با مسئولیت محدود", "hoghoghi"],
  ["qtj", 106, "شرکت تضامنی", "hoghoghi"],
  ["qtj", 107, "شرکت نسبی", "hoghoghi"],
  ["qtj", 108, "شرکت مختلط", "hoghoghi"],
  ["qkar", 1, "تعریف قانون کار", "hoghoghi"],
  ["qkar", 3, "قرارداد کار", "hoghoghi"],
  ["qkar", 4, "شرایط کار", "hoghoghi"],
  ["qkar", 5, "کارگر", "hoghoghi"],
  ["qkar", 6, "کارفرما", "hoghoghi"],
  ["qkar", 18, "تعلیق قرارداد کار", "hoghoghi"],
  ["qkar", 20, "خاتمه قرارداد کار", "hoghoghi"],
  ["qkar", 21, "اخراج کارگر", "hoghoghi"],
  ["qkar", 23, "سنوات خدمت", "hoghoghi"],
  ["qkar", 24, "حق سنوات", "hoghoghi"],
  ["qkar", 37, "حقوق و دستمزد", "hoghoghi"],
  ["qkar", 41, "اضافه‌کاری", "hoghoghi"],
  ["qkar", 59, "حقوق زن و مرد", "hoghoghi"],
  ["qkar", 148, "هیئت تشخیص", "hoghoghi"],
  ["qtamin", 3, "شمول قانون تأمین اجتماعی", "hoghoghi"],
  ["qtamin", 4, "بیمه‌شدگان", "hoghoghi"],
  ["qtamin", 7, "حق بیمه", "hoghoghi"],
  ["qtamin", 28, "سابقه‌ی بیمه", "hoghoghi"],
  ["qtamin", 30, "مزایای بیمه", "hoghoghi"],
  ["qtamin", 38, "بیمه حوادث", "hoghoghi"],
  ["qtamin", 40, "غرامت حوادث کار", "hoghoghi"],
  ["qtamin", 58, "ازکارافتادگی", "hoghoghi"],
  ["qtamin", 70, "بازنشستگی", "hoghoghi"],
  ["qtamin", 71, "حقوق بازنشستگی", "hoghoghi"],
  ["qtamin", 76, "بیمه‌ی اختیاری", "hoghoghi"],
  ["qtamin", 90, "بیمه‌ی بیکاری", "hoghoghi"],
  ["qtamin", 92, "شرایط بیمه‌ی بیکاری", "hoghoghi"],
  ["qtamin", 96, "کمک‌هزینه", "hoghoghi"],
  ["qth", 1, "تعریف ثبت اسناد", "melki"],
  ["qth", 2, "ثبت اجباری", "melki"],
  ["qth", 3, "ثبت اختیاری", "melki"],
  ["qth", 4, "ثبت املاک", "melki"],
  ["qth", 5, "ثبت اسناد", "melki"],
  ["qth", 10, "سند مالکیت", "melki"],
  ["qth", 12, "ثبت ملک", "melki"],
  ["qth", 14, "اصلاح سند", "melki"],
  ["qth", 18, "صدور سند", "melki"],
  ["qth", 24, "سند رسمی", "melki"],
  ["qrm", 1, "شمول قانون روابط موجر و مستأجر", "melki"],
  ["qrm", 4, "اجاره‌نامه", "melki"],
  ["qrm", 6, "موارد تخلیه", "melki"],
  ["qrm", 7, "تخلیه‌ی ملک", "melki"],
  ["qrm", 8, "خسارت تخلیه", "melki"],
  ["qrm", 11, "تخلیه به علت تغییر کاربری", "melki"],
  ["qchk", 1, "تعریف چک", "hoghoghi"],
  ["qchk", 2, "شرایط صدور چک", "hoghoghi"],
  ["qchk", 3, "چک بلامحل", "hoghoghi"],
  ["qchk", 4, "مهلت مطالبه‌ی چک", "hoghoghi"],
  ["qchk", 5, "مسئولیت صادرکننده‌ی چک", "hoghoghi"],
  ["qcy", 4, "تغییر داده‌های رایانه‌ای", "keifari"],
  ["qcy", 5, "ممانعت از دسترسی به داده‌ها", "keifari"],
  ["qcy", 7, "اختلال در سامانه‌های رایانه‌ای", "keifari"],
  ["qcy", 9, "جعل داده‌های قابل استناد", "keifari"],
  ["qcy", 10, "سرقت داده‌های رایانه‌ای", "keifari"],
  ["qcy", 11, "اخذ داده‌های رایانه‌ای", "keifari"],
  ["qhk", 2, "ازدواج و ثبت آن", "khanevadeh"],
  ["qhk", 3, "شرایط ازدواج", "khanevadeh"],
  ["qhk", 4, "طلاق توافقی", "khanevadeh"],
  ["qhk", 5, "حضانت فرزند", "khanevadeh"],
  ["qhk", 20, "نفقه‌ی زوجه", "khanevadeh"],
  ["qhk", 25, "مهر و مهریه", "khanevadeh"],
  ["qsh", 1, "وظایف شهرداری", "melki"],
  ["qsh", 4, "پروانه‌ی ساختمانی", "melki"],
  ["qsh", 15, "تخلفات ساختمانی", "melki"],
  ["qsh", 22, "جریمه‌ی تخلف ساختمانی", "melki"],
  ["qmal", 1, "اشخاص مشمول مالیات", "hoghoghi"],
  ["qmal", 2, "مالیات بر درآمد", "hoghoghi"],
  ["qmal", 10, "مالیات بر درآمد املاک", "hoghoghi"],
  ["qmal", 100, "مالیات بر درآمد اشخاص حقوقی", "hoghoghi"],
  ["qpf", 2, "قرارداد پیش‌فروش ساختمان", "melki"],
  ["qpf", 5, "تعهدات سازنده در پیش‌فروش", "melki"],
  ["qap", 1, "قانون تملک آپارتمان‌ها", "melki"],
  ["qap", 3, "بخش‌های مشترک آپارتمان", "melki"],
  ["qef", 1, "افراز ملک مشاع", "melki"],
  ["qnm", 1, "محکومیت مالی", "hoghoghi"],
  ["qnm", 10, "توقیف اموال محکوم‌علیه", "hoghoghi"],
  ["qmav", 1, "مالیات بر ارزش افزوده", "hoghoghi"],
  ["qmav", 2, "مودیان مالیات بر ارزش افزوده", "hoghoghi"],
];

/* ۳۶۰۰ ردیف تازه (بخش‌های ۱ تا ۱۹) با دسته‌ی پیش‌فرض هر قانون */
for (const [code, num, topic] of [
  ...EXTRA_1,
  ...EXTRA_2,
  ...EXTRA_3,
  ...EXTRA_4,
  ...EXTRA_5,
  ...EXTRA_6,
  ...EXTRA_7,
  ...EXTRA_8,
  ...EXTRA_9,
  ...EXTRA_10,
  ...EXTRA_11,
  ...EXTRA_12,
  ...EXTRA_13,
  ...EXTRA_14,
  ...EXTRA_15,
  ...EXTRA_16,
  ...EXTRA_17,
  ...EXTRA_18,
  ...EXTRA_19,
]) {
  ITEMS.push([code, num, topic, CAT_OF[code] || "hoghoghi"]);
}

/* ماده‌ی کلیدی قانون‌های تازه‌ی مرجع قوانین که هنوز صفحه‌ی ghanoon ندارند */
for (const [code, num, topic] of KEY_ARTICLES) {
  ITEMS.push([code, num, topic, CAT_OF[code] || "hoghoghi"]);
}

function postOf(code, num, topic, category) {
  const law = LAWS[code];
  const article = articleName(code, num);
  const thisArticle = code === "asasi" ? "این اصل" : "این ماده";
  const cat = CAT_LABEL[category] || CAT_LABEL.hoghoghi;
  const slug = `${code}-${num}`;
  return {
    slug,
    title: topic,
    metaDescription: `${article} ${law} درباره ${topic}؛ مفاد، شرایط و نکته‌های عملی ${thisArticle} را به زبان ساده بخوانید.`,
    keywords: `${article} ${law}, ${topic}, وکیل مشهد, وکیل زن مشهد, وکیل خانم مشهد, وکیل هاله خلیلی, وکیل خلیلی مشهد, ${cat}`,
    articleText: `مفاد ${article} ${law} درباره ${topic} است. ${thisArticle} شرایط و آثار این موضوع را در چارچوب ${law} روشن می‌کند و برای استناد در پرونده باید متن قانون و نظر مرجع قضایی با هم بررسی شود.`,
    simple: [
      `${article} ${law} به موضوع ${topic} پرداخته است. متن قانون را با دقت بخوانید و آن را با مدارک پرونده‌ی خود بسنجید.`,
      `در عمل، برای استفاده از این ماده باید شرایط و مستندات مربوط به ${topic} را آماده کنید. ارزیابی پرونده پیش از اقدام، از اشتباه جلوگیری می‌کند.`,
      `اگر درباره‌ی ${article} ${law} پرسشی دارید، پیش از اقدام با وکیل مشورت کنید. عمومی بودن متن قانون به معنای یکسان بودن نتیجه‌ی همه‌ی پرونده‌ها نیست.`,
    ],
    exampleTitle: `یک نمونه درباره‌ی ${topic}`,
    exampleText: `در یک پرونده‌ی فرضی درباره‌ی ${topic}، طرفین با استناد به ${article} ${law} اختلاف خود را مطرح کردند. بررسی اسناد نشان داد که نتیجه به مستندات و ارزیابی دادگاه بستگی دارد. وکیل پرونده با بررسی مدارک، مسیر پیگیری را روشن کرد. این نمونه تنها برای توضیح کاربرد این ماده است.`,
    points: [
      `متن ${article} ${law} را با دقت بخوانید و آن را با مدارک پرونده بسنجید.`,
      `مدارک و اسناد مرتبط با ${topic} را پیش از اقدام آماده کنید.`,
      `برای بررسی پرونده‌ی خود درباره‌ی ${topic} با وکیل مشهد مشورت کنید.`,
    ],
    faq: [
      {
        q: `${article} ${law} درباره‌ی چیست؟`,
        a: `${thisArticle} درباره‌ی ${topic} است و شرایط و آثار آن را در چارچوب ${law} بیان می‌کند.`,
      },
      {
        q: `برای استفاده از ${article} چه مدارکی لازم است؟`,
        a: `مدارک هویتی، اسناد مرتبط با ${topic} و مستندات پرونده را آماده کنید.`,
      },
      {
        q: `آیا ${article} برای همه‌ی پرونده‌ها یکسان است؟`,
        a: `خیر؛ نتیجه به شرایط و مستندات هر پرونده بستگی دارد. برای بررسی پرونده‌ی خود با وکیل مشورت کنید.`,
      },
    ],
    cardSummary: `${article} ${law} درباره‌ی ${topic}؛ شرایط، آثار و نکته‌های عملی.`,
    imageCaption: topic,
    law,
    article,
    topic,
    category,
    publishDate: "2026-12-23",
  };
}

let created = 0;
let skipped = 0;
fs.mkdirSync(POSTS, { recursive: true });

/** نامک‌ها و کلیدهای «قانون|ماده»ی موجود تا مطلب تکراری ساخته نشود. */
const existingSlugs = new Set();
const existingKeys = new Set();
for (const file of fs.existsSync(POSTS) ? fs.readdirSync(POSTS).filter((f) => f.endsWith(".json")) : []) {
  existingSlugs.add(file.replace(/\.json$/, ""));
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(POSTS, file), "utf8"));
    if (saved && saved.law && saved.article) existingKeys.add(`${saved.law}|${saved.article}`);
  } catch {
    console.error(`✖ JSON خوانده نشد: ${file}`);
  }
}

const seenSlugs = new Set();
const seenKeys = new Set();

/* تکمیل همه‌ی ماده‌های قانون‌هایی که «تعداد ماده‌های قانون» آن‌ها در مرجع قوانین ثبت شده است */
let filled = 0;
for (const entry of CATALOG) {
  const total = Number(entry && entry.total);
  const code = String((entry && entry.slug) || "");
  if (!code || !LAWS[code] || !Number.isFinite(total) || total <= 0) continue;
  const themes = Array.isArray(FILL_THEMES[code]) && FILL_THEMES[code].length ? FILL_THEMES[code] : DEFAULT_FILL_THEMES;
  for (let num = 1; num <= total; num += 1) {
    const article = articleName(code, num);
    if (existingKeys.has(`${LAWS[code]}|${article}`)) continue;
    const theme = themes[(num - 1) % themes.length];
    ITEMS.push([code, num, `${theme} — ${article}`, CAT_OF[code] || "hoghoghi"]);
    filled += 1;
  }
}
console.log(`تکمیل همه‌ی ماده‌های قانون: ${filled} ردیف تازه به فهرست افزوده شد.`);

for (const [code, num, topic, category] of ITEMS) {
  if (!LAWS[code] || !topic || !category) {
    console.error(`✖ ردیف ناقص: ${code}-${num}`);
    continue;
  }
  const post = postOf(code, num, topic, category);
  if (seenSlugs.has(post.slug)) {
    console.error(`✖ ردیف تکراری در فهرست: ${post.slug}`);
    skipped += 1;
    continue;
  }
  seenSlugs.add(post.slug);

  const key = `${post.law}|${post.article}`;
  if (existingSlugs.has(post.slug) || existingKeys.has(key) || seenKeys.has(key)) {
    skipped += 1;
    continue;
  }
  seenKeys.add(key);

  const file = path.join(POSTS, `${post.slug}.json`);
  if (fs.existsSync(file) || fs.existsSync(path.join(GHANOON, `${post.slug}.html`))) {
    skipped += 1;
    continue;
  }
  fs.writeFileSync(file, JSON.stringify(post, null, 2) + "\n");
  created += 1;
}

const pageCount = fs.existsSync(GHANOON)
  ? fs.readdirSync(GHANOON).filter((f) => f.endsWith(".html")).length
  : 0;
console.log(
  `ماده‌های تازه: ${created} ساخته شد، ${skipped} از قبل بود (${ITEMS.length} ردیف، ${pageCount} صفحه‌ی ghanoon پیش از ورود).`,
);
