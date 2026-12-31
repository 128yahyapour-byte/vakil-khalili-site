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
| GET | `/monitor` | `report:read` | پایش خطا و سلامت: `{ok,health:{status,time},monitor:{version,uptimeSeconds,requests,errors5xx,errorsLastHour,slowRequests,byStatus,recentErrors,memoryMB}}` (بدون داده‌ی شخصی) |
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

### ۶.۱. سفارش خدمات حقوقی و مدارک خصوصی

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| GET | `/api/services/catalog` | عمومی | فهرست خدمات تأییدشده‌ی کاتالوگ با شرح، محدودیت‌ها و برآورد قیمت (در صورت تنظیم در `DATA_DIR/services/pricing.json`)؛ در غیر این صورت `pricingMode: "quote"` |
| POST | `/api/services/orders` | عمومی | `{serviceId,name,phone,email?,subject,description}` → `{code,accessToken,order}`؛ سفارش با کد `SV-XXXXXX` در سرور ثبت می‌شود (با قیمت تنظیم‌شده وضعیت `quoted`، وگرنه `new`) |
| POST | `/api/services/orders/:code/access` | عمومی | `{phone}` → توکن دسترسی امضاشده‌ی ۲۴ ساعته برای مالک سفارش (تطبیق شماره‌ی تماس) |
| GET | `/api/services/orders/:code?token=...` | توکن مشتری | جزئیات سفارش، برآورد، کارشناس، مدارک با لینک دانلود ۱۵ دقیقه‌ای، پیام‌ها و روند |
| POST | `/api/services/orders/:code/actions` | توکن مشتری | `{token,action}`؛ `accept_quote`، `confirm_delivery`، `cancel` (فقط پیش از شروع) |
| POST | `/api/services/orders/:code/messages` | توکن مشتری | `{token,text}` پیام به دفتر |
| POST | `/api/services/orders/:code/documents` | توکن مشتری | `{token,name,type,dataBase64}` بارگذاری مدرک (حداکثر ۱۰ مگابایت؛ PDF، تصویر، Word، Excel، متن) در فضای خصوصی |
| GET | `/api/services/download?token=...` | لینک امضاشده | دانلود مدرک یا نتیجه با لینک ۱۵ دقیقه‌ای؛ توکن شامل کد سفارش و شناسه‌ی مدرک است |
| POST | `/api/services/my` | عمومی | `{phone}` → فهرست سفارش‌های همان شماره (بدون محتوای مدارک) |
| GET | `/api/admin/service-orders` | `shop:read` | فهرست سفارش‌ها همراه مالک (نام و شماره‌ی کامل)، خدمت، وضعیت، برآورد، کارشناس و شمارش مدارک |
| GET | `/api/admin/service-orders/:code` | `shop:read` | جزئیات کامل سفارش، مدارک با لینک دانلود زمان‌دار، پیام‌ها، تاریخچه و اقدام‌های مجاز |
| POST | `/api/admin/service-orders/:code` | `shop:write` | `{action}`؛ `quote` (`amount,currency,note`)، `assign` (`expertName,expertContact?,expertNote?`)، `start`، `request_documents` (`note`)، `deliver` (`note?` پس از بارگذاری نتیجه)، `complete`، `cancel` و `message` (`text`) |
| POST | `/api/admin/service-orders/:code/documents` | `shop:write` | بارگذاری فایل نتیجه (`name,type,dataBase64`) در فضای خصوصی برای تحویل به مشتری |

گردش وضعیت: `new` → `quoted` → `in_progress` → `awaiting_documents` → `delivered` → `completed`؛ لغو: `cancelled`. هر تغییر وضعیت در `history` سفارش و لاگ مدیریت ثبت می‌شود. مدارک بیرون از فهرست سرو استاتیک‌اند و دانلود فقط با توکن HMAC زمان‌دار و برای مالک سفارش یا دفتر ممکن است؛ مالکیت مشتری با تطبیق کد سفارش، شماره‌ی تماس و توکن دسترسی بررسی می‌شود.

## ۷. حساب کاربری مشتریان (`/api/account`)

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| POST | `/register` | عمومی | `{name,email,phone,password}` → `201`، ساخت حساب با رمز scrypt و نشست؛ رایانامه باید یکتا باشد؛ سفارش‌های مهمان با همان رایانامه به حساب متصل می‌شوند |
| POST | `/login` | عمومی | `{email,password}` → نشست؛ پس از ۵ تلاش ناموفق در ۱۵ دقیقه، ورود ۱۵ دقیقه قفل می‌شود (`429 login_locked`) |
| POST | `/logout` | عمومی | پاک‌کردن کوکی نشست (`Max-Age=0`) |
| GET | `/session` | عمومی | `{authenticated:false}` یا `{authenticated:true,user,csrfToken,expiresAt}` |
| POST | `/forgot` | عمومی | `{email}` → همیشه پاسخ عمومی `200` (بدون لو دادن وجود حساب)؛ در صورت وجود حساب، پیوند یک‌بارمصرف ۳۰ دقیقه‌ای به ایمیل ارسال می‌شود |
| POST | `/reset` | عمومی | `{token,newPassword}` → تغییر رمز، باطل‌شدن همه‌ی نشست‌های قبلی و مصرف‌شدن توکن؛ توکن خام فقط در ایمیل است و در سرور هش SHA-256 آن ذخیره می‌شود |
| GET | `/orders` | نشست مشتری | فهرست فقط سفارش‌های همان کاربر با اقلام، وضعیت، فاکتور و برای سفارش پرداخت‌شده لینک‌های دانلود ۱۵ دقیقه‌ای متصل به همان کاربر |
| GET | `/orders/:code` | نشست مشتری | جزئیات سفارش متعلق به همان کاربر؛ برای سفارش کاربر دیگر `404` |

- نشست مشتری کوکی `vk_customer_session` (HMAC-SHA256، `HttpOnly`، `SameSite=Lax` برای بازگشت از درگاه پرداخت، `Secure` در HTTPS، اعتبار پیش‌فرض ۳۰ روز) است و به نسخه‌ی رمز کاربر گره خورده است.
- تغییر رمز یا بازیابی رمز، همه‌ی نشست‌های قبلی را باطل می‌کند.
- در `/api/shop/checkout` اگر کاربر وارد شده باشد، هدر `X-CSRF-Token` نشست مشتری لازم است؛ سفارش به حساب همان کاربر متصل می‌شود و رایانامه‌ی خریدار از حساب گرفته می‌شود.
- `GET /api/shop/order/:code` برای سفارش‌های متصل به حساب فقط با نشست همان کاربر قابل مشاهده است (`404` برای دیگران/مهمان)؛ سفارش مهمان بدون حساب همچنان با کد قابل پیگیری است. `POST /api/shop/history` نیز فقط سفارش‌های مهمان (بدون حساب) را برمی‌گرداند.
- دانلود `/api/shop/download?token=...`: اگر سفارش به حساب متصل باشد یا توکن شامل شناسه‌ی کاربر باشد، نشست همان کاربر لازم است (`403 login_required`).
- در پنل مدیریت: `GET /api/admin/site-users?q=` (فهرست کاربران سایت با شمار سفارش/پرداخت و مجموع خرید) و `GET /api/admin/site-users/:id` (اطلاعات کاربر و سفارش‌هایش) با مجوز `shop:read`.

خطاهای رایج: `400 bad_request/validation_error`، `401 unauthorized`، `403 forbidden/csrf_failed`، `404 not_found`، `409` تعارض وضعیت/تکراری، `413 payload_too_large`، `429 login_locked`، `503` تنظیم‌نشده/اسکریپت ناموجود.

## ۸. API عمومی فروشگاه (`/api/shop`) و دستیار (`/api/ai`)

- `GET /api/shop/products`، `GET /api/shop/product/:id`، `GET /api/shop/preview/:id`
- `POST /api/shop/checkout` (ساخت سفارش و شروع پرداخت زرین‌پال)، `GET /api/shop/payment/callback` (تأیید سمت سرور)، `GET /api/shop/order/:code`، `POST /api/shop/history`، `GET /api/shop/download?token=...` (توکن HMAC ۱۵ دقیقه‌ای)
- `GET /api/health`: سلامت سرویس برای پایش‌گر بیرونی؛ `200` با `{ok:true,status:"ok",version,uptimeSeconds,time}` یا `503` در حالت `degraded`؛ بدون داده‌ی شخصی.
- `/api/ai/*`: جستجوی معنایی محلی، پرسش با منبع، خلاصه‌سازی/مقایسه‌ی سند با رضایت صریح؛ بدون ثبت محتوای درخواست‌ها.

## ۹. ریدایرکت‌ها و کش استاتیک

- ریدایرکت‌های حفظ URL و نشانی‌های کوتاه/قدیمی در `lib/seo/redirects.js` تعریف شده‌اند (۳۰۱ برای `GET/HEAD`، با حفظ query string)؛ `/admin` و `/account` با ۳۰۲ به فایل‌های `.html` می‌روند.
- دارایی‌های متنی استاتیک با `br`/`gzip` (بر پایه‌ی `Accept-Encoding`) و `Vary: Accept-Encoding` فشرده می‌شوند؛ تصاویر و فونت‌ها `Cache-Control: public, max-age=604800` و HTML/JS/CSS `no-cache` دارند. جزئیات در [07-seo-performance-rollout.md](07-seo-performance-rollout.md).
