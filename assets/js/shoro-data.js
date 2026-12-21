/* «از کجا شروع کنم؟» — داده‌ی سه انتخاب و کارت‌های پیشنهادی صفحه‌ی shoro.html.
   برای افزودن گزینه یا تغییر پیشنهادها فقط همین فایل را ویرایش کنید؛ ساختار صفحه تغییری لازم ندارد.
   کارت‌ها: { title, text, href }؛ در مرحله‌ی کار، {cat} با شناسه‌ی نوع مشکل جایگزین می‌شود. */

window.VK_SHORO = {
  updated: "آذر ۱۴۰۵",
  problems: [
    { id: "khanevadeh", label: "خانواده" },
    { id: "keifari", label: "کیفری" },
    { id: "hoghoghi", label: "حقوقی و قراردادها" },
    { id: "melki", label: "ملکی و ثبتی" }
  ],
  stages: [
    { id: "pre", label: "پیش از اقدام" },
    { id: "file", label: "شکایت یا دادخواست" },
    { id: "court", label: "در دادگاه" },
    { id: "enforce", label: "اجرای حکم" }
  ],
  needs: [
    { id: "path", label: "فهمیدن مسیر" },
    { id: "deadline", label: "مهلت‌ها" },
    { id: "cost", label: "هزینه" },
    { id: "docs", label: "مدارک" }
  ],
  categories: {
    khanevadeh: {
      guide: {
        title: "راهنمای وکیل خانواده در مشهد",
        text: "طلاق توافقی و یک‌طرفه، مهریه، نفقه و حضانت",
        href: "vakil-khanevadeh-mashhad.html"
      },
      path: {
        title: "مسیر پرونده‌های خانواده",
        text: "مراحل پرونده‌ی خانواده به ترتیب، از پیش از اقدام تا اجرای حکم",
        href: "masir-parvande.html#khanevadeh"
      },
      docs: {
        title: "مدارک لازم پرونده‌ی خانواده",
        text: "عقدنامه، شناسنامه، مدارک درآمد و مستندات نفقه و حضانت",
        href: "masir-parvande.html#khanevadeh"
      },
      cost: {
        title: "ماشین‌حساب هزینه‌ی دادرسی",
        text: "هزینه‌ی دادرسی دعاوی مالی و غیرمالی در مرحله‌های رسیدگی",
        href: "mashinhesab.html#fees"
      }
    },
    keifari: {
      guide: {
        title: "راهنمای وکیل کیفری در مشهد",
        text: "دفاع در پرونده‌های چک و سفته، کلاهبرداری، ضرب و جرح و حوادث رانندگی",
        href: "vakil-keifari-mashhad.html"
      },
      path: {
        title: "مسیر پرونده‌های کیفری",
        text: "مراحل پرونده‌ی کیفری به ترتیب، از پیش از اقدام تا اجرای حکم",
        href: "masir-parvande.html#keifari"
      },
      docs: {
        title: "مدارک لازم پرونده‌ی کیفری",
        text: "شرح شکایت، پیام‌ها و رسیدها، فیلم و عکس و گزارش پزشکی قانونی",
        href: "masir-parvande.html#keifari"
      },
      cost: {
        title: "ماشین‌حساب هزینه‌ی دادرسی",
        text: "هزینه‌ی شکایت کیفری و هزینه‌ی دادرسی در مرحله‌های رسیدگی",
        href: "mashinhesab.html#fees"
      }
    },
    hoghoghi: {
      guide: {
        title: "راهنمای وکیل حقوقی و قراردادها در مشهد",
        text: "مطالبه وجه، الزام به سند، فسخ و ابطال قرارداد و دعاوی شرکت‌ها",
        href: "vakil-hoghoghi-mashhad.html"
      },
      path: {
        title: "مسیر پرونده‌های حقوقی",
        text: "مراحل دعوای حقوقی به ترتیب، از پیش از اقدام تا اجرای حکم",
        href: "masir-parvande.html#hoghoghi"
      },
      docs: {
        title: "مدارک لازم پرونده‌ی حقوقی",
        text: "قرارداد، رسید پرداخت، مکاتبات و اظهارنامه",
        href: "masir-parvande.html#hoghoghi"
      },
      cost: {
        title: "ماشین‌حساب هزینه‌ی دادرسی",
        text: "هزینه‌ی دادرسی دعاوی مالی و غیرمالی در مرحله‌های رسیدگی",
        href: "mashinhesab.html#fees"
      }
    },
    melki: {
      guide: {
        title: "راهنمای وکیل ملکی و ثبتی در مشهد",
        text: "الزام به تنظیم سند، خلع ید و تخلیه، اجاره و دعاوی ثبتی",
        href: "vakil-melki-mashhad.html"
      },
      path: {
        title: "مسیر پرونده‌های ملکی و ثبتی",
        text: "مراحل پرونده‌ی ملکی به ترتیب، از پیش از اقدام تا اجرای حکم",
        href: "masir-parvande.html#melki"
      },
      docs: {
        title: "مدارک لازم پرونده‌ی ملکی",
        text: "سند مالکیت، قولنامه، اجاره‌نامه و استعلامات ثبتی",
        href: "masir-parvande.html#melki"
      },
      cost: {
        title: "ماشین‌حساب هزینه‌ی دادرسی",
        text: "هزینه‌ی دادرسی دعاوی مالی و غیرمالی در مرحله‌های رسیدگی",
        href: "mashinhesab.html#fees"
      }
    }
  },
  shared: {
    deadline: {
      title: "ماشین‌حساب مهلت‌های قانونی",
      text: "آخرین روز مهلت تجدیدنظرخواهی، فرجام‌خواهی و اعاده‌ی دادرسی",
      href: "mashinhesab.html#mohlat"
    },
    faq: {
      title: "پرسش‌های متداول حقوقی",
      text: "پاسخ کوتاه به پرسش‌های پرتکرار چهار دسته",
      href: "faq.html"
    }
  },
  stageCards: {
    pre: {
      title: "پیش از اقدام",
      text: "مراحل پیش از اقدام و چک‌لیست مدارک لازم",
      href: "masir-parvande.html#{cat}"
    },
    file: {
      title: "هزینه‌ی شکایت یا دادخواست",
      text: "هزینه‌ی دادرسی را پیش از ثبت محاسبه کنید",
      href: "mashinhesab.html#fees"
    },
    court: {
      title: "مهلت‌های در جریان دادگاه",
      text: "آخرین روز مهلت‌های قانونی از تاریخ ابلاغ",
      href: "mashinhesab.html#mohlat"
    },
    enforce: {
      title: "اقساط محکوم‌به",
      text: "جدول اقساط محکوم‌به و تاریخ هر قسط",
      href: "mashinhesab.html#aqsat"
    }
  }
};
