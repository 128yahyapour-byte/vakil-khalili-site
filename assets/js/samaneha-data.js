/* مرکز سامانه‌های قضایی و دولتی — داده‌ی صفحه‌ی samaneha.html
   برای افزودن یا اصلاح سامانه فقط همین فایل را ویرایش کنید؛ ساختار صفحه تغییری لازم ندارد.
   هر سامانه: id، group، name، domain، url، description، document، checked، checkedISO و security. */

window.VK_SAMANEHA = {
  updated: "۱ دی ۱۴۰۵",
  updatedISO: "2026-12-22",
  groups: [
    { id: "judicial", label: "قضایی" },
    { id: "police", label: "انتظامی" },
    { id: "financial", label: "مالی" },
    { id: "welfare", label: "رفاهی" },
    { id: "labor", label: "کار" }
  ],
  systems: [
    {
      id: "sana",
      group: "judicial",
      name: "ثنا",
      domain: "sana.adliran.ir",
      url: "https://sana.adliran.ir",
      description: "مشاهده‌ی ابلاغیه‌های قضایی و ورود به سامانه‌ی ابلاغ الکترونیک با رمز شخصی.",
      document: "کد ملی و شماره‌ی تلفن همراه ثبت‌شده",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "فقط از دامنه‌ی رسمی وارد شوید؛ رمز ثنا را در پیام‌رسان‌ها نفرستید."
    },
    {
      id: "adliran",
      group: "judicial",
      name: "عدل ایران",
      domain: "adliran.ir",
      url: "https://adliran.ir",
      description: "دسترسی به خدمات الکترونیک قضایی، مشاهده‌ی پرونده و پیگیری درخواست‌ها.",
      document: "کد ملی و شماره‌ی پرونده یا کد رهگیری درخواست",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "نشانی را دستی وارد کنید و به لینک‌های ناشناس پیام‌رسان‌ها اعتماد نکنید."
    },
    {
      id: "eblagh",
      group: "judicial",
      name: "ابلاغیه",
      domain: "eblagh.adliran.ir",
      url: "https://eblagh.adliran.ir",
      description: "مشاهده و دریافت ابلاغیه‌های الکترونیک قضایی و اطلاع از وقت جلسه.",
      document: "کد ملی و رمز شخصی ثنا",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "برای مشاهده‌ی ابلاغیه فقط از سامانه‌ی رسمی وارد شوید؛ لینک پیامکی را با دقت باز کنید."
    },
    {
      id: "tracking",
      group: "judicial",
      name: "پیگیری مرسوله",
      domain: "tracking.post.ir",
      url: "https://tracking.post.ir",
      description: "پیگیری وضعیت مرسوله‌های پستی با کد رهگیری.",
      document: "کد رهگیری مرسوله",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "کد رهگیری را فقط در سایت رسمی شرکت پست وارد کنید؛ به لینک‌های کوتاه ناشناس اعتماد نکنید."
    },
    {
      id: "plate",
      group: "police",
      name: "تعویض پلاک",
      domain: "nobatdehi.epolice.ir",
      url: "https://nobatdehi.epolice.ir",
      description: "نوبت‌دهی و پیگیری تعویض پلاک خودرو.",
      document: "کارت خودرو، شناسنامه و کارت ملی",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "نوبت را فقط از نشانی رسمی پلیس بگیرید؛ مشخصات کارت خودرو را در سایت‌های واسطه وارد نکنید."
    },
    {
      id: "sakha",
      group: "police",
      name: "سخا",
      domain: "sakha.epolice.ir",
      url: "https://sakha.epolice.ir",
      description: "خدمات الکترونیک پلیس و پیگیری درخواست‌های انتظامی.",
      document: "کد ملی و مدارک هویتی مرتبط با درخواست",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "برای ورود، نشانی رسمی را دستی وارد کنید و رمز یک‌بارمصرف را در اختیار دیگران نگذارید."
    },
    {
      id: "mytax",
      group: "financial",
      name: "مای تکس",
      domain: "my.tax.gov.ir",
      url: "https://my.tax.gov.ir",
      description: "درگاه ملی خدمات مالیاتی، مشاهده‌ی پرونده و پرداخت‌های مالیاتی.",
      document: "کد ملی و شماره‌ی پرونده یا کد اقتصادی",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "فقط از دامنه‌ی رسمی مالیاتی وارد شوید؛ اطلاعات حساب و کد اقتصادی را در پیام‌رسان‌ها نفرستید."
    },
    {
      id: "tax-return",
      group: "financial",
      name: "اظهارنامه مالیاتی",
      domain: "my.tax.gov.ir",
      url: "https://my.tax.gov.ir",
      description: "تنظیم و ارسال اظهارنامه‌ی مالیاتی و پیگیری تکالیف مالیاتی.",
      document: "کد ملی، شماره‌ی پرونده مالیاتی و اطلاعات درآمد",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "اطلاعات درآمد و حساب بانکی را فقط در سامانه‌ی رسمی وارد کنید؛ از لینک‌های پیامکی ناشناس وارد نشوید."
    },
    {
      id: "marriage-loan",
      group: "welfare",
      name: "وام ازدواج",
      domain: "ve.cbi.ir",
      url: "https://ve.cbi.ir",
      description: "ثبت‌نام و پیگیری وام ازدواج.",
      document: "شناسنامه‌ی زوجین و کد ملی",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "ثبت‌نام را فقط در نشانی رسمی بانک مرکزی انجام دهید؛ کد ملی و اطلاعات حساب را در سایت‌های واسطه وارد نکنید."
    },
    {
      id: "housing-loan",
      group: "welfare",
      name: "وام ودیعه مسکن",
      domain: "tem.mrud.ir",
      url: "https://tem.mrud.ir",
      description: "ثبت‌نام و پیگیری وام ودیعه‌ی مسکن.",
      document: "کد ملی و اطلاعات سکونت یا قرارداد اجاره",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "فقط از دامنه‌ی رسمی وزارت راه وارد شوید؛ اطلاعات قرارداد اجاره را در سایت‌های ناشناس وارد نکنید."
    },
    {
      id: "samah",
      group: "welfare",
      name: "سماح",
      domain: "samah.haj.ir",
      url: "https://samah.haj.ir",
      description: "ثبت‌نام و پیگیری سفر زیارتی سماح.",
      document: "کد ملی و شماره‌ی گذرنامه یا مدارک سفر",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "ثبت‌نام را فقط از دامنه‌ی رسمی سازمان حج انجام دهید؛ شماره‌ی گذرنامه را در پیام‌رسان‌ها نفرستید."
    },
    {
      id: "tamin",
      group: "labor",
      name: "تامین اجتماعی",
      domain: "eservices.tamin.ir",
      url: "https://eservices.tamin.ir",
      description: "خدمات بیمه‌ای، سابقه‌ی بیمه، بیمه‌ی بیکاری و امور بیمه‌شدگان.",
      document: "کد ملی و شماره‌ی بیمه یا سابقه‌ی بیمه",
      checked: "۱ دی ۱۴۰۵",
      checkedISO: "2026-12-22",
      security: "فقط از دامنه‌ی رسمی سازمان تامین اجتماعی وارد شوید؛ رمز و کد ملی را در پیام‌رسان‌ها نفرستید."
    }
  ]
};
