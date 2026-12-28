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

## اجرا روی GitHub Actions

از تب Actions → «دستور عامل (agent cmd)» دستور زیر را اجرا کنید:

```bash
node tools/legaltech/build-repository.mjs
```

یا ورک‌فلوی `legaltech-check.yml` که با تغییرات `data/legal/` و `tools/legaltech/` اعتبارسنجی را اجرا می‌کند.
