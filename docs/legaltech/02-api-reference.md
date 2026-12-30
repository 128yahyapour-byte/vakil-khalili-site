# مرجع API سامانه‌ی اختصاصی (Node.js)

نسخه: ۲.۰ — جایگزین API افزونه‌ی وردپرس. قالب پاسخ‌ها JSON است؛ خطاها شکل `{ error, message }` (و در اعتبارسنجی `errors`) دارند. همه‌ی پاسخ‌های API با `Cache-Control: no-store` و هدرهای امنیتی برگردانده می‌شوند.

## ۱. احراز هویت

- **نشست مرورگر پنل:** کوکی `vk_admin_session` (امضای HMAC-SHA256، `HttpOnly`، `SameSite=Strict`، `Secure` در HTTPS، اعتبار پیش‌فرض ۸ ساعت). محتوای امضاشده: نام کاربری، نقش، توکن CSRF، انقضا و نسخه‌ی رمز عبور. با تغییر رمز، نشست‌های قبلی باطل می‌شوند.
- **CSRF:** همه‌ی درخواست‌های غیر GET/HEAD با نشست کوکی باید هدر `X-CSRF-Token` برابر توکن نشست داشته باشند؛ در غیر این صورت `403 csrf_failed`.
- **توکن API اسکریپتی:** در صورت تنظیم `ADMIN_TOKEN`، هدر `X-Admin-Token` یک نشست مدیر با `via: "token"` می‌سازد و CSRF لازم ندارد (برای اسکریپت‌های خودکار؛ با احتیاط استفاده شود).
- **نقش‌ها و مجوزها:** `admin` (همه)، `editor` (محتوا، ابزارها، مشاهده‌ی فروشگاه/گزارش)، `support` (فقط مشاهده‌ی محتوا/فروشگاه/گزارش).
- **محدودیت ورود:** ۵ تلاش ناموفق در پنجره‌ی ۱۵ دقیقه → قفل ۱۵ دقیقه؛ پاسخ `429` با `retryAfter`.

## ۲. مسیرهای ورود و نشست (`/api/admin`)

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| POST | `/auth/login` | عمومی | `{username,password}` → `{ok,user,csrfToken,expiresAt}` + Set-Cookie. خطاها: ۴۰۰، ۴۰۱، ۴۲۹، ۵۰۳ (حساب مدیر تنظیم نشده) |
| POST | `/auth/logout` | عمومی | پاک‌کردن کوکی نشست (`Max-Age=0`) |
| GET | `/session` | نشست | `{ok,user:{username,role,roleLabel},csrfToken,via,configured}` یا ۴۰۱ |
| POST | `/auth/password` | نشست کوکی + CSRF | `{currentPassword,newPassword}` → Set-Cookie تازه + `csrfToken`؛ نشست‌های قبلی باطل می‌شوند |

## ۳. داشبورد، کاربران، گزارش، لاگ

| متد | مسیر | مجوز | کاربرد |
| --- | --- | --- | --- |
| GET | `/overview` | `report:read` | آمار موجودیت‌ها، محصولات/فروش، محتوای سایت و `system` (نوشتنی‌بودن داده، احراز هویت، AI) |
| GET | `/report` | `report:read` | خلاصه‌ی داشبورد + فروش به تفکیک ماه |
| GET | `/audit` | `audit:read` | ۲۰۰ رویداد اخیر لاگ (مقادیر حساس پوشانده شده) |
| GET | `/users` | `users` | فهرست کاربران (بدون هش رمز) |
| POST | `/users` | `users` | `{username,password,role}` ساخت کاربر |
| PUT | `/users/:username` | `users` | تغییر `role` و/یا `password`؛ محافظت از آخرین مدیر |
| DELETE | `/users/:username` | `users` | حذف کاربر؛ نمی‌توان خود یا آخرین مدیر را حذف کرد |

## ۴. مدیریت محتوا (`/api/admin/content`)

| متد | مسیر | مجوز | کاربرد |
| --- | --- | --- | --- |
| GET | `/posts?q=&category=&law=&page=&limit=` | `content:read` | فهرست صفحه‌بندی‌شده‌ی ماده‌های JSON (limit ≤ ۱۰۰، پیش‌فرض ۲۵) + `total,pages,laws` |
| POST | `/posts` | `content:write` | ایجاد ماده‌ی تازه با اعتبارسنجی کامل؛ `201` یا `409` برای نشانی تکراری |
| GET | `/posts/:slug` | `content:read` | JSON کامل ماده + `hasPage,pageModifiedAt` |
| PUT | `/posts/:slug` | `content:write` | ویرایش ماده با merge روی فیلدهای موجود؛ فیلدهای اجباری و محدودیت طول/تعداد اعتبارسنجی می‌شوند |
| GET | `/pages?q=` | `content:read` | فهرست صفحه‌های `.html` ریشه: عنوان، توضیح متا، canonical، noindex، editable + آمار کمبودها |
| PUT | `/pages/:name` | `content:write` | ویرایش `title` و `description` صفحه‌ی ریشه (به‌جز `admin.html`)؛ escape امن HTML |
| GET | `/tasks` | `content:read` | فهرست ابزارهای مجاز + آخرین اجرا |
| POST | `/tasks/:id/run` | `content:tasks` | اجرای ابزار مجاز؛ برای `rebuild-pages` بدنه‌ی `{slug}` اختیاری است. پاسخ: `{ok,task,code,stdout,stderr,durationMs,timedOut,truncated}` |

ابزارهای مجاز: `rebuild-pages`، `build-laws`، `build-repository`، `search-index`، `check-site`. هر ابزار فقط فایل اسکریپت ثابت خود را با `node` اجرا می‌کند؛ آرگومان تنها slug با الگوی `^[a-z0-9][a-z0-9-]{1,99}$` است.

## ۵. پشتیبان‌گیری

| متد | مسیر | مجوز | کاربرد |
| --- | --- | --- | --- |
| GET | `/backup` | `backup` | بسته‌ی JSON با `format:"vk-backup"`، `version:1`، `admin.entities` و `shop.storefront/orders` + هدر `Content-Disposition` |
| POST | `/backup/restore` | `backup` | `{confirm:"RESTORE", bundle}`؛ اعتبارسنجی ساختار، ذخیره‌ی خودکار نسخه‌ی فعلی در `backups/` و بازنویسی موجودیت‌ها/ویترین/سفارش‌ها |

## ۶. فروشگاه و داده‌های مدیریتی (فاز موجود)

| متد | مسیر | مجوز | کاربرد |
| --- | --- | --- | --- |
| GET | `/products` | `shop:read` | محصولات تأییدشده‌ی کاتالوگ + قیمت/فایل/انتشار |
| PUT | `/products/:id` | `shop:write` | ثبت قیمت/فایل/انتشار؛ انتشار بدون قیمت مثبت ممکن نیست |
| GET | `/payments` | `shop:read` | سفارش‌ها/پرداخت‌ها |
| POST | `/payments/:code` | `payments:refund` | `{action:"refund"}` فقط برای سفارش پرداخت‌شده |
| GET | `/invoices` | `shop:read` | فاکتورها |
| GET/POST/PUT/DELETE | `/<entity>[/:id]` | خواندن: `content:read` / نوشتن: `entities:write` | موجودیت‌های `categories, knowledge, templates, services, consultations, customers, organizations, library, courses, tools, discounts, roles` |

خطاهای رایج: `400 bad_request/validation_error`، `401 unauthorized`، `403 forbidden/csrf_failed`، `404 not_found`، `409` تعارض وضعیت/تکراری، `413 payload_too_large`، `429 login_locked`، `503` تنظیم‌نشده/اسکریپت ناموجود.

## ۷. API عمومی فروشگاه (`/api/shop`) و دستیار (`/api/ai`)

- `GET /api/shop/products`، `GET /api/shop/product/:id`، `GET /api/shop/preview/:id`
- `POST /api/shop/checkout` (ساخت سفارش و شروع پرداخت زرین‌پال)، `GET /api/shop/payment/callback` (تأیید سمت سرور)، `GET /api/shop/order/:code`، `POST /api/shop/history`، `GET /api/shop/download?token=...` (توکن HMAC ۱۵ دقیقه‌ای)
- `/api/ai/*`: جستجوی معنایی محلی، پرسش با منبع، خلاصه‌سازی/مقایسه‌ی سند با رضایت صریح؛ بدون ثبت محتوای درخواست‌ها.
