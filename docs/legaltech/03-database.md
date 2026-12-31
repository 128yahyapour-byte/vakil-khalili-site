# مدل داده و ذخیره‌سازی سامانه‌ی اختصاصی

نسخه: ۲.۰ — جایگزین پایگاه‌داده‌ی وردپرس/HPOS. داده‌ی اجرا در فایل‌های JSON با نوشتن اتمیک نگه داشته می‌شود و از وب سرو نمی‌شود.

## ۱. اصول

- **جداسازی داده‌ی عمومی و خصوصی:** فقط صفحه‌های ریشه و پوشه‌های `assets/`، `ghanoon/`، `ghavanin/` و `tools/daily-posts/posts/` از سرور استاتیک سرو می‌شوند. `DATA_DIR` هرگز از مسیر استاتیک سرو نمی‌شود.
- **نوشتن اتمیک:** همه‌ی ذخیره‌ها ابتدا در فایل موقت نوشته و سپس با `rename` جایگزین می‌شوند تا خرابی نیمه‌کاره رخ ندهد.
- **پوشه‌ی داده قابل تنظیم:** `DATA_DIR` (پیش‌فرض `./data`) روی دیسک پایدار؛ `CONTENT_ROOT` (پیش‌فرض ریشه‌ی پروژه) محل JSONها و صفحه‌های قابل ویرایش.
- **بدون رمز یا کلید در گیت:** `.gitignore` و `.dockerignore` داده‌ی زمان اجرا و `.env` را حذف می‌کنند.
- **حجم پایدار:** روی کانتینر بدون دیسک پایدار، داده‌ی نوشته‌شده با بازنشانی از بین می‌رود؛ از `docker-compose.yml` با mount یا `DATA_DIR` استفاده شود.

## ۲. فایل‌های داده‌ی پنل (`DATA_DIR/admin/`)

| فایل | ساختار | کاربرد |
| --- | --- | --- |
| `users.json` | `{ users: { username: { username, role, passwordHash, createdAt, updatedAt, passwordUpdatedAt } } }` | `passwordHash` با `scrypt$<salt>$<hash>`؛ نقش `admin/editor/support` |
| `session.key` | رشته‌ی ۶۴ نویسه‌ای هگز | کلید امضای نشست (اگر `SESSION_SECRET` نباشد)؛ مجوز ۶۰۰ |
| `<entity>.json` | `{ items: [ { id, createdAt, updatedAt?, ...فیلدها } ] }` | ۱۲ موجودیت مدیریتی |
| `audit.jsonl` | یک JSON در هر خط: `{ts, actor, action, entity, id, sensitive, detail}` | فقط‌افزودنی؛ `detail` با `adminRedact` پاک‌سازی می‌شود |
| `tasks.json` | `{ [taskId]: { at, ok, code, durationMs } }` | آخرین اجرای ابزارهای ساخت |
| `backups/before-restore-<timestamp>.json` | مثل بسته‌ی پشتیبان | نسخه‌ی خودکار پیش از هر بازیابی |

موجودیت‌های داخلی: `categories`، `knowledge`، `templates`، `services`، `consultations`، `customers`، `organizations`، `library`، `courses`، `tools`، `discounts`، `roles`.

## ۳. فایل‌های فروشگاه (`DATA_DIR/shop/`)

| فایل | ساختار | کاربرد |
| --- | --- | --- |
| `storefront.json` | `{ items: { [catalogId]: { price: {amount, currency}, file, published, approvedAt, approvedBy } } }` | تصمیم فروش هر محصول؛ فقط با قیمت مثبت و فایل موجود منتشر می‌شود |
| `orders.json` | `{ orders: { [code]: { code, status, totalIRR, currency, buyer, items, gateway, refId, createdAt, paidAt?, refundedAt? } } }` | سفارش‌ها، وضعیت پرداخت/بازگشت؛ در `.gitignore` |
| `secret.key` | هگز تصادفی | کلید HMAC لینک‌های دانلود؛ هرگز سرو یا پشتیبان نمی‌شود |
| `files/` | فایل‌های تحویل محصولات | بیرون از سرو عمومی؛ فقط با توکن امضاشده و زمان‌دار و برای سفارش پرداخت‌شده |

## ۳.۱. فایل‌های سفارش خدمات (`DATA_DIR/services/`)

| فایل | ساختار | کاربرد |
| --- | --- | --- |
| `orders.json` | `{ orders: { "SV-XXXXXX": { code, status, service, buyer:{name,phone,email}, subject, description, estimate, expert, documents[], messages[], history[], createdAt, updatedAt, deliveredAt?, completedAt?, cancelledAt? } } }` | سفارش‌های خدمات حقوقی؛ مجوز فایل ۶۰۰، نوشتن اتمیک؛ در `.gitignore` |
| `files/<orderCode>/<docId><ext>` | فایل خام مدرک یا نتیجه | خارج از سرو استاتیک؛ نام فایل تصادفی ۱۶ نویسه‌ی هگز؛ سقف ۱۰ مگابایت و ۲۰ مدرک برای هر طرف؛ دانلود فقط با توکن HMAC امضاشده‌ی ۱۵ دقیقه‌ای |
| `pricing.json` | `{ items: { [serviceId]: { amount, currency: "IRR"|"IRT", note? } } }` | تنظیم قیمت هر خدمت توسط دفتر؛ اگر نبود، برآورد با اعلام دفتر (`quote`) انجام می‌شود؛ هیچ قیمتی از پیش ساخته نمی‌شود |

- دسترسی مشتری به سفارش با کد سفارش + شماره‌ی تماس تأیید و توکن امضاشده‌ی ۲۴ ساعته صادر می‌شود؛ توکن دانلود مدرک جدا و ۱۵ دقیقه‌ای است و به کد سفارش و شناسه‌ی مدرک گره می‌خورد.
- مدارک فقط از طریق `/api/services/download` و پس از بررسی امضا، انقضا و تعلق به سفارش ارسال می‌شوند؛ سرو استاتیک فقط ریشه، `assets/`، `ghanoon/`، `ghavanin/` و `tools/daily-posts/posts/` را می‌دهد.
- گردش وضعیت: `new` → `quoted` → `in_progress` → `awaiting_documents` → `delivered` → `completed`؛ لغو `cancelled`. ارجاع به کارشناس نام کارشناس و راه تماس/توضیح را نگه می‌دارد.

## ۳.۵. حساب‌های کاربری مشتریان (`DATA_DIR/accounts/`)

| فایل | ساختار | کاربرد |
| --- | --- | --- |
| `users.json` | `{ users: { [id]: { id, name, email, emailLower, phone, passwordHash, createdAt, updatedAt, passwordUpdatedAt } } }` | حساب‌های ثبت‌نام‌شده‌ی مشتریان؛ `passwordHash` با `scrypt$<salt>$<hash>` و هرگز رمز خام |
| `resets.json` | `{ tokens: { [sha256(token)]: { userId, createdAtMs, createdAt, expiresAt } } }` | توکن‌های یک‌بارمصرف بازیابی رمز (۳۰ دقیقه)؛ توکن خام فقط در ایمیل است |
| `session.key` | رشته‌ی ۶۴ نویسه‌ای هگز | کلید امضای کوکی مشتری اگر `CUSTOMER_SESSION_SECRET`/`SESSION_SECRET` تنظیم نشده باشد |
| `audit.jsonl` | یک JSON در هر خط: `{ts, action, userId, detail}` | رویدادهای حساب (ثبت‌نام، ورود/قفل، درخواست/انجام بازیابی رمز، خطای ارسال ایمیل) بدون رمز یا توکن |
| `mail/outbox.jsonl` | `{at, to, subject, text}` | وقتی SMTP تنظیم نشده باشد ایمیل‌ها این‌جا ثبت می‌شوند (فقط آزمایش/توسعه) |

سفارش‌های فروشگاه (`DATA_DIR/shop/orders.json`) پس از ورود یا ثبت‌نام با تطبیق رایانامه‌ی خریدار، فیلد `userId` می‌گیرند؛ سفارش‌های ثبت‌شده در حالت ورود نیز از ابتدا با `userId` ذخیره می‌شوند. `secret.key` و پوشه‌ی `files/` در `DATA_DIR/shop/` دست‌نخورده می‌مانند.

## ۴. داده‌ی محتوا (`CONTENT_ROOT/`)

| مسیر | ساختار | یادداشت |
| --- | --- | --- |
| `tools/daily-posts/posts/<slug>.json` | `slug, title, law, article, topic, category, publishDate, metaDescription, cardSummary, articleText, simple[], points[], exampleTitle, exampleText, faq[{q,a}], keywords, imageCaption` | منبع اصلی ماده‌ها؛ `category` در `khanevadeh/keifari/hoghoghi/melki` |
| `tools/daily-posts/published.json` | `{ posts: [...] }` | فهرست انتشار برای articles/RSS/آرشیو |
| `ghanoon/<slug>.html` | صفحه‌ی تولیدشده | با ابزار `rebuild-pages` ساخته می‌شود |
| `ghavanin/` + `ghavanin.html` | خروجی مرجع قوانین | با `build-laws` ساخته می‌شود |
| `*.html` ریشه | صفحه‌های دستی سایت | عنوان/توضیح متا از پنل قابل ویرایش؛ متن اصلی دست‌نخورده |
| `data/legal/repository/catalog.json` | کاتالوگ نرمال‌شده | ورودی فروشگاه؛ در مخزن نگه داشته می‌شود |

## ۵. اعتبارسنجی و قواعد ویرایش ماده

- طول‌های مجاز: عنوان ≤۳۰۰، قانون ≤۱۶۰، ماده ≤۱۲۰، موضوع ≤۳۰۰، توضیح متا ≤۵۰۰، خلاصه کارت ≤۶۰۰، متن ماده/نمونه ≤۲۰۰۰۰، هر بند ≤۵۰۰۰، هر نکته ≤۳۰۰۰، هر پرسش/پاسخ ≤۲۰۰۰/۴۰۰۰ نویسه.
- `simple` و `points` هر یک دست‌کم ۲ مورد؛ `faq` دست‌کم ۲ پرسش با پاسخ؛ `category` فقط یکی از چهار دسته؛ `publishDate` اختیاری با قالب `YYYY-MM-DD`؛ slug با الگوی `^[a-z0-9][a-z0-9-]{1,99}$`.
- ویرایش، فیلدهای ناشناخته‌ی قدیمی JSON را حذف نمی‌کند؛ فیلدهای ارسالی جایگزین و سپس کل سند اعتبارسنجی می‌شود.
- صفحه‌های ریشه: عنوان ۳–۲۵۰ و توضیح متا ۱۰–۵۰۰ نویسه، بدون `<`/`>`؛ `admin.html` قابل ویرایش نیست.

## ۶. پشتیبان‌گیری و بازیابی

- خروجی پنل: `{ format:"vk-backup", version:1, exportedAt, site, admin:{entities}, shop:{storefront, orders} }` — بدون `users.json`، `secret.key`، لاگ و فایل‌های خصوصی.
- بازیابی فقط با `confirm: "RESTORE"`؛ ساختار همه‌ی موجودیت‌ها و سفارش‌ها پیش از نوشتن بررسی می‌شود؛ نسخه‌ی فعلی در `DATA_DIR/admin/backups/` ذخیره می‌شود.
- فایل‌های محصول در `data/shop/files/` و کلید `secret.key` باید با بکاپ دیسک جداگانه نگهداری شوند.
- برای انتقال بین سرورها: `DATA_DIR` پایدار را منتقل کنید یا از خروجی پنل + فایل‌های `data/shop/files` استفاده کنید.
