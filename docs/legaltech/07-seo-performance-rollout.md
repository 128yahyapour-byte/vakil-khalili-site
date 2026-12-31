# سئو، کارایی و انتشار تدریجی (فاز نهایی)

این سند مراحل پایانی سئو، کارایی (Core Web Vitals)، دسترس‌پذیری و انتشار تدریجی سامانه‌ی اختصاصی Node را با امکان پایش خطا و بازگشت به نسخه‌ی قبل شرح می‌دهد. چک‌لیست عمومی انتشار در [05-release-checklist.md](05-release-checklist.md) آمده است.

## ۱. حفظ URLهای فعلی و ریدایرکت‌ها

نشانی همه‌ی صفحه‌های موجود (`.html` در ریشه، `ghanoon/` و `ghavanin/`) دست‌نخورده می‌ماند و سرور در `lib/seo/redirects.js` ریدایرکت‌های ۳۰۱ زیر را انجام می‌دهد؛ پارامترهای پرس‌وجو (مثل `?id=` صفحه‌ی محصول) در مقصد حفظ می‌شوند:

| نشانی قدیمی / کوتاه | مقصد (canonical) |
| --- | --- |
| `/index.html`، `/index.php`، `/home`، `/home/` | `/` |
| `/blog`، `/blog/` | `/articles.html` |
| `/feed`، `/feed/` | `/rss.xml` |
| `/sitemap` | `/sitemap.xml` |
| `/shop/` | `/shop.html` |
| `/ghanoon`، `/ghanoon/` | `/ghanoon-archive.html` |
| `/ghavanin`، `/ghavanin/` | `/ghavanin.html` |
| `/wp-login.php`، `/wp-admin` | `/admin.html` |
| هر فایل `.html` با اسلش پایانی (`/about.html/`) | همان فایل (`/about.html`) |
| هر نشانی بدون پسوند که فایل `.html` هم‌نام دارد (`/about`) | `/about.html` |

- `/admin` و `/account` مثل قبل با `302` به `/admin.html` و `/account.html` می‌روند تا نشست‌ها و تست‌های موجود نشکنند.
- ریدایرکت‌ها فقط برای `GET/HEAD` و پس از مسیرهای `/api/`، `/media/` اجرا می‌شوند و هدر `Cache-Control: public, max-age=86400` دارند.
- تست‌های ریدایرکت در `tests/seo-ops.test.cjs` هستند.

## ۲. اسکیما، sitemap و canonical

- **Schema محصول:** در `assets/js/shop.js` هنگام نمایش محصول منتشرشده، JSON-LD با `@graph` شامل `Product` (نام، توضیح، `sku`، برند، تصویر، `url`) همراه `Offer` (مبلغ به ریال، `priceCurrency: IRR`، `availability: InStock`، فروشنده) و `BreadcrumbList` (خانه › فروشگاه › محصول) در `<head>` تزریق می‌شود.
- **Article / FAQ / Breadcrumb:** اسکیمای صفحه‌های راهنما و ماده‌ها (Article/HowTo، FAQPage، BreadcrumbList، LegalService) و صفحه‌های اصلی/درباره/تعرفه/سامانه‌ها با ابزار بررسی سایت اعتبارسنجی می‌شود.
- **canonical:** ابزار `tools/agent/check-site.mjs` برای هر صفحه‌ی ایندکس‌پذیر بررسی می‌کند canonical دقیقاً برابر نشانی همان فایل (`https://vakilkhalili.ir/<path>`) باشد؛ صفحه‌ی اصلی canonical `https://vakilkhalili.ir/` دارد.
- **sitemap:** همان ابزار بررسی می‌کند هر صفحه‌ی ایندکس‌پذیر ریشه، `ghanoon/` و `ghavanin/` در `sitemap.xml` باشد، هیچ صفحه‌ی `noindex` در sitemap نباشد، همه‌ی نشانی‌های sitemap به فایل موجود برسند و در دامنه‌ی `https://vakilkhalili.ir` باشند. `rss.xml` (fید، نه صفحه) در sitemap نمی‌آید و در `robots.txt` بسته است.

## ۳. WebP و Core Web Vitals

- **فشرده‌سازی پاسخ‌ها:** `server.js` برای دارایی‌های متنی (HTML/CSS/JS/JSON/XML/TXT/SVG بین ۱ کیلوبایت تا ۲ مگابایت) بر پایه‌ی `Accept-Encoding`، `br` یا `gzip` می‌فرستد، با کش درون‌حافظه‌ای (حداکثر ۱۲۰ نسخه) و هدر `Vary: Accept-Encoding`.
- **کش دارایی‌ها:** تصاویر، فونت‌ها و سایر فایل‌های غیرمتنی با `Cache-Control: public, max-age=604800` (۷ روز) و HTML/JS/CSS با `no-cache` سرو می‌شوند.
- **تصاویر:** پرتره با `<picture>` و منبع WebP (`assets/img/portrait.webp`، `fetchpriority="high"`، ابعاد مشخص) ارائه می‌شود؛ پوستر ویدئوی صفحه‌ی درباره WebP است؛ تصویر هنری ماده‌ها در `tools/daily-posts/generate.mjs` با `<picture>` (WebP + JPG)، ابعاد ۱۲۸۰×۷۲۰، `loading="lazy"` و `decoding="async"` ساخته می‌شود. ابزار بررسی سایت نبود `alt`، `width/height` یا `loading="lazy"`/`fetchpriority="high"` در تصاویر را خطا می‌داند.
- **ساخت WebP برای تصاویر تازه:** گردش‌کار `.github/workflows/optimize-images.yml` (اجرای دستی یا با تغییر تصاویر PNG/JPG در `assets/img/`) برای هر تصویر بدون نسخه‌ی WebP، فایل `.webp` می‌سازد و کامیت می‌کند؛ نسخه‌ی اصلی برای `og:image` حفظ می‌شود.
- **سایر بهینه‌سازی‌ها:** `preconnect` به Google Fonts، `display=swap`، `preload=none` برای ویدئو، حذف تصاویر خارج از صفحه با `loading="lazy"` و جلوگیری از جابه‌جایی چیدمان با ابعاد صریح.

## ۴. بررسی لینک‌ها و دسترس‌پذیری

ابزار `tools/agent/check-site.mjs` (در گردش‌کارهای `platform-tests.yml` و `site-check.yml`) این موارد را خطا (بازدارنده) می‌داند:

- نبود یا شکستگی لینک‌ها و `src`ها، لینک‌های `target="_blank"` بدون `rel="noopener"`، نبود `meta description`/`title`/`lang="fa"`/`dir="rtl"`/`charset`/`viewport`.
- تصاویر بدون `alt`، بدون `width/height` یا بدون `loading="lazy"`/`fetchpriority="high"`؛ `og:image` ناموجود؛ JSON-LD نامعتبر و نبود اسکیمای لازم صفحه‌های راهنما/صفحه‌ی اصلی/تعرفه/سامانه‌ها/درباره.
- کنترل‌های فرم (`input/select/textarea`) بدون `label` یا `aria-label`؛ پیوندها و دکمه‌های بدون نام قابل‌دسترس؛ نبود پیوند «پرش به محتوا» در صفحه‌های دارای هدر و شناسه‌های تکراری (هشدار).
- نبود صفحه در `sitemap.xml`، حضور صفحه‌ی `noindex` در sitemap، عدم تطابق `canonical` با نشانی صفحه و ناهماهنگی تاریخ «آخرین بازبینی» با `dateModified`.
- صفحه‌های `ghanoon/` و `ghavanin/` نیز در همین بررسی پوشش داده می‌شوند.

## ۵. پایش خطا و سلامت سرویس

- `GET /api/health` (عمومی): وضعیت سرویس را برای پایش‌گر بیرونی برمی‌گرداند: `200` با `{ ok: true, status: "ok", version, uptimeSeconds, time }` و در حالت افت شدید نرخ خطا `503` با `status: "degraded"`.
- `GET /api/admin/monitor` (نشست پنل با مجوز `report:read`): خلاصه‌ی پایش شامل تعداد درخواست‌ها، توزیع کدهای وضعیت، تعداد خطاهای ۵xx، خطاهای یک‌ساعت اخیر، درخواست‌های کند (بیش از یک ثانیه)، ۱۰ خطای اخیر و مصرف حافظه.
- خطاهای ۵xx و استثناها در `DATA_DIR/monitor/errors.jsonl` (JSONL، بدون داده‌ی شخصی؛ مسیر بدون پارامترهای پرس‌وجو) ثبت می‌شوند و با رسیدن به ۱ مگابایت به `errors.jsonl.1` می‌چرخند.
- لاگ عملیات پنل در `/api/admin/audit` مانند قبل برای رویدادهای حساس (ورود، تغییر کاربران، پرداخت، پشتیبان و …) فعال است.

## ۶. انتشار تدریجی، معیار توقف و بازگشت

۱. **دروازه‌های پیش از انتشار:** گردش‌کارهای `platform-tests.yml` (سینتکس، تست‌های یکپارچه شامل `tests/seo-ops.test.cjs` و بررسی سایت) و `site-check.yml` سبز باشند؛ هیچ خطای بازدارنده‌ای در `check-site` نباشد.

۲. **پیش‌نمایش:** نسخه روی محیط آزمایشی/پیش‌نمایش بالا بیاید و این موارد دستی بررسی شود: `GET /api/health`، بارگذاری صفحه‌ی اصلی و چند راهنما با کش خالی (فشرده‌سازی br/gzip در DevTools)، یک ریدایرکت نمونه (`/about` → `/about.html`)، صفحه‌ی محصول فروشگاه با JSON-LD معتبر (Rich Results Test) و نبود خطا در `DATA_DIR/monitor/errors.jsonl`.

۳. **انتشار محدود (Canary):** پیش از تغییر کامل DNS، TTL رکوردها را کوتاه کنید (مثلاً ۳۰۰ ثانیه) و ترافیک را ابتدا روی زیر‌دامنه یا بخش کوچکی از کاربران به سرور Node بدهید. اگر سایت عمومی روی GitHub Pages می‌ماند، تغییرات محتوا/سئو باید پیش از انتشار در همان شاخه‌ی `main` همگام شود.

۴. **پایش ۷۲ ساعته پس از انتشار:** `/api/health` هر دقیقه از بیرون پایش شود؛ `GET /api/admin/monitor` و `errors.jsonl` روزانه بررسی شود؛ نرخ خطای ۵xx، زمان پاسخ، پرداخت‌های زرین‌پال و ایندکس صفحه‌ها در Search Console (sitemap و canonical) رصد شود.

۵. **معیارهای توقف/بازگشت:** نرخ خطای ۵xx بیش از ۱٪ درخواست‌ها، بیش از ۲۰ خطای ۵xx در ساعت، اختلال درگاه پرداخت، افت شدید دسترسی، canonical/ریدایرکت اشتباه یا نشت داده. در این حالت:

   - **بازگشت فوری ترافیک:** DNS را به رکوردهای ذخیره‌شده‌ی GitHub Pages (سایت استاتیک سالم در `main`) برگردانید؛ TTL کوتاه این کار را سریع می‌کند.
   - **بازگشت کد سرور:** ایمیج/کامیت نسخه‌ی سالم قبلی را مستقر کنید (کامیت در `APP_VERSION` و تگ انتشار ثبت شده است). داده‌ی `DATA_DIR` دست‌نخورده می‌ماند و ریدایرکت‌های `lib/seo/redirects.js` را می‌توان با برگرداندن همان فایل به نسخه‌ی قبل خنثی کرد.
   - **بازگشت داده:** در صورت خرابی داده، از پشتیبان پنل (`POST /api/admin/backup/restore` با `confirm:"RESTORE"`) یا کپی `DATA_DIR` استفاده کنید؛ نسخه‌ی پیش از بازیابی در `DATA_DIR/admin/backups/` می‌ماند.
   - **پس از رفع:** `GET /api/health` و `monitor` باید `ok` باشند، تست‌ها و `check-site` دوباره اجرا شوند و گزارش حادثه ثبت شود.

۶. **سلب مسئولیت:** داده‌ها/کلیدها هرگز در مخزن کامیت نمی‌شوند؛ `ZARINPAL_MERCHANT_ID`، `ADMIN_PASSWORD` و `SMTP_*` فقط در محیط میزبان تنظیم می‌شوند.
