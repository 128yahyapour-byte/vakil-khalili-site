# مرجع API افزونه‌ی VK Legal Commerce

نسخه‌ی سند: ۱.۰ — هم‌راستا با نسخه‌ی افزونه و شاخه‌ی `feature/legaltech-foundation`.

## ۱. نشانی پایه و احراز هویت

- پایه‌ی REST: `/wp-json/vk/v1` (در نصب با پیوندهای ساده: `/?rest_route=/vk/v1/...`).
- احراز هویت مرورگر: کوکی ورود وردپرس + هدر `X-WP-Nonce` که در صفحه‌های پنل از `wp_create_nonce( 'wp_rest' )` تزریق می‌شود.
- سطوح دسترسی:
  - **عمومی**: بدون ورود (`permission_callback => __return_true`).
  - **کاربر واردشده**: `is_user_logged_in()`؛ سپس مالکیت یا نقش بررسی می‌شود.
  - **کارمند/پشتیبان**: قابلیت `vk_manage_service_requests`، `vk_review_documents` یا `vk_approve_legal_content` بسته به مسیر.
- خطاها با `WP_Error` و قالب `{ code, message, data: { status } }` برمی‌گردند؛ ۴۰۱ برای کاربر واردنشده، ۴۰۳ برای نبود مالکیت/قابلیت، ۴۰۴ برای پیدا نشدن منبع، ۴۰۹ برای وضعیت نامناسب (مثلاً پرداخت‌نشده) و ۴۲۹ برای قفل موقت ورود.

## ۲. هسته و مخزن دانش

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| GET | `/health` | عمومی | وضعیت سالم افزونه، نسخه‌ی پایگاه‌داده و فعال‌بودن ووکامرس (بدون افشای اطلاعات داخلی) |
| GET | `/me` | واردشده | شناسه، نام نمایشی، نقش‌ها و قابلیت دسترسی به پنل |
| GET | `/catalog` | عمومی | فهرست صفحه‌بندی‌شده‌ی آیتم‌های منتشرشده‌ی مخزن دانش با فیلترهای `search`، `product_type`، `category` |

## ۳. سفارش خدمات حقوقی (`Modules/Services`)

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| GET | `/services` | عمومی | کاتالوگ خدمات (ثابت/برآوردی) |
| GET/POST | `/service-requests` | واردشده | فهرست سفارش‌های خود یا ثبت سفارش تازه |
| GET | `/service-requests/{id}` | مالک/کارمند/عضو سازمان | جزئیات سفارش با کنترل مالکیت `Core/Ownership` و `Services/Access` |
| GET/POST | `/service-requests/{id}/messages` | مالک/کارمند | مکاتبه‌ی سفارش |
| GET/POST | `/service-requests/{id}/documents` | مالک/کارشناس | فهرست یا بارگذاری مدرک در فضای خصوصی |
| GET | `/service-requests/{id}/documents/{file}/link` | مالک/کارمند مجاز | صدور لینک امضاشده‌ی زمان‌دار (۱۰ دقیقه) برای همان کاربر |
| POST | `/service-requests/{id}/payment/checkout` | مالک | ایجاد/ادامه‌ی سفارش ووکامرس برای پرداخت |
| POST | `/service-requests/{id}/payment/confirm` | کارمند `vk_manage_service_requests` | تأیید دستی پرداخت آفلاین با کد پیگیری |
| POST | `/service-requests/{id}/assign` | کارمند | ارجاع به کارشناس دارای `vk_review_documents` |
| POST | `/service-requests/{id}/estimate` | کارمند | ثبت برآورد مبلغ و بردن وضعیت به «در انتظار پرداخت» |
| POST | `/service-requests/{id}/request-info` | کارمند/کارشناس | درخواست اطلاعات تکمیلی |
| POST | `/service-requests/{id}/deliver` | کارمند/کارشناس | تحویل نتیجه با پیوست |
| POST | `/service-requests/{id}/approve` | مالک | تأیید تحویل و صدور فاکتور |
| GET | `/service-requests/{id}/invoice` | مالک/کارمند | فاکتور سفارش |

دانلود فایل خصوصی خارج از REST و با لینک امضاشده انجام می‌شود:
`GET /?vkdl={file_id}&u={user_id}&expires={unix}&sig={hmac}` — امضا با `SignedUrl` (HMAC-SHA256 روی پارامترهای مرتب) و راز مشتق از `wp_salt('auth')`؛ لینک منقضی، دست‌کاری‌شده یا صادرشده برای کاربر دیگر با وضعیت ۴۰۳ رد می‌شود.

## ۴. قراردادساز (`Modules/Contracts`)

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| GET | `/contracts/templates` | عمومی | قالب‌های منتشرشده |
| GET | `/contracts/templates/{id}` | عمومی | تعریف یک قالب |
| GET/POST | `/contracts/drafts` | واردشده | پیش‌نویس‌های من / ساخت پیش‌نویس با کد یکتا |
| GET/POST | `/contracts/drafts/{id}` | مالک/کارمند (خواندن)، مالک (ویرایش) | دریافت یا ذخیره‌ی مقادیر و نسخه‌سازی |
| GET | `/contracts/drafts/{id}/versions/{v}` | مالک/کارمند | مشاهده‌ی نسخه‌ی تاریخی |
| POST | `/contracts/drafts/{id}/restore` | مالک | بازگشت به نسخه‌ی قبلی |
| POST | `/contracts/drafts/{id}/review` | مالک | سفارش بازبینی تخصصی با پرداخت ووکامرس |
| POST | `/contracts/drafts/{id}/review/confirm` | کارمند | تأیید دستی پرداخت بازبینی |
| POST | `/contracts/drafts/{id}/assist` | واردشده | پیشنهاد متن از فیلتر `vk_legal_commerce_contract_assist` (فقط پیشنهاد، بدون تغییر خودکار) |

## ۵. رزرو مشاوره‌ی آنلاین (`Modules/Consultations`)

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| GET | `/consultations/types` | عمومی | حوزه‌ها، انواع جلسه، مدت و هزینه |
| GET | `/consultations/availability` | عمومی | زمان‌های آزاد با تقویم شمسی و تعطیلات |
| GET/POST | `/consultations` | واردشده | تاریخچه / رزرو نوبت |
| GET | `/consultations/{id}` | مالک/کارمند | جزئیات نوبت |
| POST | `/consultations/{id}/payment/checkout` | مالک | ایجاد پرداخت ووکامرس |
| POST | `/consultations/{id}/payment/confirm` | کارمند | تأیید دستی پرداخت |
| POST | `/consultations/{id}/cancel` | مالک (پیش از شروع)/کارمند | لغو نوبت |
| POST | `/consultations/{id}/result` | کارمند | ثبت نتیجه‌ی جلسه |

## ۶. کتابخانه و آکادمی (`Modules/Library`)

| متد | مسیر | دسترسی | کاربرد |
| --- | --- | --- | --- |
| GET | `/library/items` | عمومی | کاتالوگ کتاب‌ها و راهنماها بدون محتوای محافظت‌شده |
| GET | `/academy/courses` | عمومی | کاتالوگ دوره‌ها |
| POST | `/library/activate` | واردشده | فعال‌سازی کد لایسنس و ایجاد دسترسی خریدار |
| GET | `/library` | واردشده | کتابخانه‌ی شخصی خریدار |
| GET | `/library/items/{id}` | خریدار دارای دسترسی فعال | جزئیات و فایل کتاب/راهنما |
| POST | `/library/items/{id}/download-link` | خریدار | لینک امضاشده‌ی زمان‌دار دانلود |
| GET | `/academy/courses/{id}` | خریدار | دوره با درس‌ها (فقط خریدار) |
| GET | `/academy/courses/{id}/lessons/{lesson}` | خریدار | درس، ویدیو و پیوست‌ها با لینک امضاشده |
| POST | `/academy/courses/{id}/lessons/{lesson}/complete` | خریدار | تکمیل درس (درس آزمون‌دار نیازمند قبولی است) |
| POST | `/academy/courses/{id}/lessons/{lesson}/quiz` | خریدار | ارسال پاسخ آزمون؛ نمره‌دهی سمت سرور |
| GET | `/academy/courses/{id}/certificate` | خریدار واجد شرایط | گواهی پایان دوره با کد یکتا |

دانلود امن کتابخانه: `GET /?vkl={object_id}&kind=item|video|attachment&u={user_id}&expires={unix}&sig={hmac}`. امضا با `SignedUrl` بررسی می‌شود و در زمان دانلود، همان کاربر واردشده و دسترسی فعال خریدار دوباره کنترل می‌شود (۴۰۳ برای غیرمجاز/منقضی).

## ۷. پنل مشتری و سازمان‌ها (`Modules/Portal`)

| متد | مسیر | کاربرد |
| --- | --- | --- |
| GET | `/portal/summary`، `/portal/purchases`، `/portal/orders`، `/portal/files`، `/portal/contracts`، `/portal/consultations`، `/portal/courses`، `/portal/messages`، `/portal/notifications`، `/portal/invoices`، `/portal/security` | داده‌های پنل کاربر واردشده با کنترل مالکیت |
| POST | `/portal/messages`، `/portal/notifications/read` | ارسال پیام و خواندن اعلان‌ها |
| POST | `/portal/files/{id}/link`، GET `/portal/files/{id}/download` | لینک و دانلود فایل با کنترل مالکیت |
| POST | `/portal/security/sessions/revoke`، `/portal/security/password` | پایان نشست‌های دیگر و تغییر گذرواژه با گذرواژه‌ی فعلی |
| GET/POST | `/portal/organizations` | فهرست/ساخت سازمان |
| GET/PATCH | `/portal/organizations/{id}`، `/portal/organizations/{id}/quota` | جزئیات و سهمیه‌ی خرید سازمانی |
| GET/POST/PATCH/DELETE | `/portal/organizations/{id}/members`، `/portal/organizations/{id}/members/{user_id}` | مدیریت اعضا و نقش‌ها (مالک/مدیر) |
| POST | `/portal/organizations/{id}/purchases` | ثبت خرید سازمانی |

## ۸. قواعد مشترک امنیتی API

- همه‌ی خروجی‌ها با `esc_*` در صفحه‌ها و `wp_json_encode`/`rest_ensure_response` در API تولید می‌شوند؛ ورودی‌ها با `sanitize_*`، `absint` و اعتبارسنجی نوع/بازه پاک می‌شوند.
- کوئری‌های سفارشی با `$wpdb->prepare` یا APIهای وردپرس اجرا می‌شوند.
- هیچ مسیر REST یا دانلودی بدون بررسی مالکیت/قابلیت به داده‌ی خصوصی دسترسی نمی‌دهد.
- محدودیت تلاش ورود در `Modules/Security/SecurityModule` با کلاس خالص `Core/LoginLimiter` اعمال می‌شود.
- لاگ رویدادها در `wp_vk_audit_log` با پوشاندن رمز/توکن/کلید ثبت می‌شود (`AuditLog::redact_meta`).
