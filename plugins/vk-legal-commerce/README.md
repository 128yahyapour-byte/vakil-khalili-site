# VK Legal Commerce Engine

افزونه‌ی اختصاصی پلتفرم LegalTech دفتر وکالت خلیلی. این نسخه (۰.۱.۰) هسته‌ی فاز ۳ است و شامل این بخش‌هاست:

- ثبت ماژول‌ها با `ModuleInterface` و فیلتر `vk_legal_commerce_modules`.
- نقش‌ها و قابلیت‌ها: `vk_client`، `vk_org_manager`، `vk_support`، `vk_reviewer`، `vk_legal_expert`، `vk_admin`.
- نوع‌های محتوای سفارشی: `vk_repo_item` (مخزن دانش)، `vk_contract_template` (قالب قرارداد)، `vk_contract_draft` (پیش‌نویس خصوصی قرارداد).
- جدول‌های اختصاصی در فعال‌سازی: درخواست خدمات، نوبت مشاوره، فایل‌ها، سازمان‌ها و اعضا، گزارش رویداد.
- REST API با namespace `vk/v1`: `GET /health`، `GET /me`، `GET /catalog`.
- صفحه‌ی تنظیمات در پیشخوان → تنظیمات → VK Legal Commerce.
- نمایش گزارش رویدادهای حساس در ابزارها → رویدادهای VK.
- دستور WP-CLI برای ایمپورت کاتالوگ به‌صورت پیش‌نویس:

```bash
wp vk import-catalog /path/to/data/legal/repository/catalog.json
wp vk import-catalog /path/to/data/legal/repository/catalog.json --update
```

ورودی دستور، فایل `catalog.json` ساخته‌شده با `node tools/legaltech/build-repository.mjs` است. هیچ آیتمی به‌صورت خودکار منتشر نمی‌شود و همه‌ی آیتم‌ها با وضعیت `draft` ساخته می‌شوند.

## نصب

پوشه‌ی `plugins/vk-legal-commerce` را در مسیر `wp-content/plugins/vk-legal-commerce` هاست وردپرس قرار دهید (یا محتوای آن را zip و از پیشخوان نصب کنید)، سپس فعال کنید. فعال‌سازی جدول‌ها و نقش‌ها را می‌سازد.

## وضعیت تست

این کد هنوز روی یک نصب وردپرس واقعی اجرا یا تست نشده است؛ چون هاست وردپرس/Staging در دسترس نیست. ورک‌فلو `legaltech-php.yml` پس از push، سینتکس همه‌ی فایل‌های PHP را با `php -l` می‌سنجد. پیش از استفاده روی محیط واقعی، فعال‌سازی و تست‌های پایه روی Staging الزامی است.

## ماژول‌های بعدی

قراردادساز، سفارش خدمات و بارگذاری امن اسناد، رزرو مشاوره، پنل مشتری و سازمان، کتابخانه و آکادمی، گزارش‌ها و درگاه پرداخت در فازهای بعدی به همین ساختار ماژولار اضافه می‌شوند.
