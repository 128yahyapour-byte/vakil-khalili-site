# ابزارهای LegalTech

این پوشه اسکریپت‌های لایه‌ی داده و اعتبارسنجی پلتفرم را نگه می‌دارد. همه بدون وابستگی بیرونی و با Node.js 22 اجرا می‌شوند.

## `build-repository.mjs`

اعتبارسنجی کاتالوگ (`data/legal/catalog/*.json`) بر پایه‌ی `data/legal/taxonomy.json` و ساخت فهرست ساخت‌یافته از مطلب‌های ماده‌ها (`tools/daily-posts/posts/*.json`).

```bash
node tools/legaltech/build-repository.mjs          # اعتبارسنجی + نوشتن data/legal/repository/
node tools/legaltech/build-repository.mjs --check  # فقط اعتبارسنجی (مناسب CI)
```

خروجی‌ها:

- `data/legal/repository/catalog.json` — کاتالوگ نرمال‌شده (همه در وضعیت `discovered` تا زمانی که بازبینی و مجوز واقعی ثبت شود).
- `data/legal/repository/articles.json` — فهرست ساخت‌یافته‌ی ۵٬۴۶۲ مطلب ماده با وضعیت `legalValidity: needs_review` و `expertApproval: not_reviewed`.
- `data/legal/repository/report.json` — شمارش‌ها، خطاها و هشدارها.

در صورت وجود خطای ساختاری (شناسه‌ی تکراری، حوزه‌ی نامعتبر، فیلد خالی و مانند آن) خروج با کد ۱ انجام می‌شود.

## هوش مصنوعی و جستجوی معنایی

موتور محلی در `lib/ai-engine.js` و مسیرهای HTTP در `lib/ai-http.js` قرار دارند و صفحه‌ی `ai-assistant.html` از آن‌ها استفاده می‌کند:

- `GET /api/ai/status` — وضعیت حالت محلی/مدل بیرونی و شمار منابع.
- `POST /api/ai/search` — جستجوی معنایی در کاتالوگ و ماده‌های قانونی با منبع و تاریخ اعتبار.
- `POST /api/ai/contract` — پیشنهاد قرارداد از کاتالوگ بر پایه‌ی نیاز کاربر.
- `POST /api/ai/assist` — توضیح ساده بر پایه‌ی منابع با ذکر منبع و هشدار «نه نظر وکیل».
- `POST /api/ai/document/summarize` و `POST /api/ai/document/compare` — فقط با `consent: true`؛ متن در لاگ ذخیره نمی‌شود و پیش از ارسال به مدل بیرونی ایمیل، تلفن، کد ملی و شماره کارت حذف می‌شود.

مدل بیرونی اختیاری است (سازگار با OpenAI، پیش‌فرض FreeModel) و با متغیر محیطی `FREEMODEL_API_KEY` فعال می‌شود؛ بدون آن همه‌ی قابلیت‌ها در حالت محلی کار می‌کنند. تست‌ها:

```bash
node tools/legaltech/ai-tests.cjs
```

## کتابخانه‌ی رسانه و تنظیمات سراسری سایت

- `GET /api/admin/media` — فهرست تصاویر کتابخانه (نیاز به نشست پنل).
- `POST /api/admin/media` — بارگذاری تصویر به‌صورت base64 با بررسی پسوند، نوع اعلام‌شده، امضای بایت‌ها و سقف ۵ مگابایت؛ فایل‌ها در `DATA_DIR/media` ذخیره می‌شوند.
- `DELETE /api/admin/media/:id` — حذف تصویر و ثبت در لاگ عملیات.
- `GET /media/<id>.<ext>` — سرو عمومی تصویر با نوع تعیین‌شده‌ی سرور.
- `GET /api/admin/settings` و `PUT /api/admin/settings` — خواندن و ذخیره‌ی شماره‌ی تماس و شبکه‌های اجتماعی (واتساپ، تلگرام، ایتا، بله، اینستاگرام) در `DATA_DIR/site/settings.json`.
- `GET /api/site-settings` — تنظیمات عمومی برای اعمال در صفحه‌های سایت با `assets/js/site-settings.js`.

تست یکپارچه:

```bash
node --test tests/media-settings.test.cjs
```

## اجرا روی GitHub Actions

از تب Actions → «دستور عامل (agent cmd)» دستور زیر را اجرا کنید:

```bash
node tools/legaltech/build-repository.mjs
```

یا ورک‌فلوی `legaltech-check.yml` که با تغییرات `data/legal/` و `tools/legaltech/` اعتبارسنجی را اجرا می‌کند.
