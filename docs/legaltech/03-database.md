# مستندات پایگاه‌داده و ذخیره‌سازی

نسخه‌ی سند: ۱.۰ — افزونه‌ی `VK Legal Commerce Engine` و ووکامرس با HPOS.

## ۱. اصول

- پیشوند جدول‌ها از `$wpdb->prefix` گرفته می‌شود (پیش‌فرض `wp_`).
- جدول‌های اختصاصی فقط در فعال‌سازی افزونه یا ارتقای نسخه با `dbDelta()` ساخته/به‌روز می‌شوند (`Core/Installer.php` و `Modules/Library/Schema.php`) و داده‌ی موجود حفظ می‌شود.
- همه‌ی جدول‌ها `utf8mb4` و موتور پیش‌فرض وردپرس دارند؛ کلیدهای اصلی `bigint unsigned AUTO_INCREMENT` و کلیدهای خارجی منطقی (بدون `FOREIGN KEY` سخت) هستند.
- داده‌ی حساس مشتری (مدارک بارگذاری‌شده، ویدیو و فایل‌ها) بیرون از پایگاه‌داده و بیرون از وب‌روت در `private_dir` (پیش‌فرض: پوشه‌ی `vk-legal-private` کنار ریشه‌ی وب) ذخیره می‌شود.

## ۲. جدول‌های اختصاصی افزونه

### هسته و پرونده‌های حقوقی (`Core/Installer.php`)

| جدول | ستون‌های کلیدی | کاربرد |
| --- | --- | --- |
| `wp_vk_service_requests` | `id`، `order_id`، `user_id`، `org_id`، `service_id`، `status`، `assigned_to`، `details`، `created_at`، `updated_at` | سفارش خدمات حقوقی؛ `details` شامل موضوع، توضیح، مبلغ برآورد، ارز و پیوست‌هاست؛ `order_id` به سفارش ووکامرس وصل می‌شود |
| `wp_vk_appointments` | `id`، `order_id`، `user_id`، `org_id`، `service_type`، `mode`، `starts_at`، `status`، `notes`، `details` | نوبت مشاوره‌ی آنلاین؛ `starts_at` به وقت UTC و `details` شامل تماس، موضوع، نتیجه و ارجاع پرداخت است |
| `wp_vk_files` | `id`، `user_id`، `request_id`، `order_id`، `org_id`، `path`، `original_name`، `mime`، `size`، `token_hash`، `expires_at` | فراداده‌ی فایل‌های خصوصی؛ مسیر نسبی داخل `private_dir` و توکن/انقضای لینک‌های زمان‌دار |
| `wp_vk_organizations` | `id`، `name`، `owner_id`، `quota_amount`، `quota_period`، `quota_reset_at`، `created_at` | حساب سازمانی و سهمیه‌ی خرید جدا از حساب شخصی |
| `wp_vk_organization_members` | `id`، `organization_id`، `user_id`، `role`، `created_at` (یکتای organization+user) | اعضا و نقش سازمان (`owner`/`manager`/`member`) |
| `wp_vk_org_purchases` | `id`، `organization_id`، `user_id`، `order_id`، `amount`، `note`، `created_at` | دفتر مصرف سهمیه‌ی خرید سازمانی |
| `wp_vk_messages` | `id`، `user_id`، `request_id`، `author_id`، `author_role`، `body`، `created_at`، `read_at` | مکاتبه‌ی سفارش خدمات |
| `wp_vk_notifications` | `id`، `user_id`، `type`، `title`، `body`، `url`، `created_at`، `read_at` | اعلان‌های درون‌پنل |
| `wp_vk_enrollments` | `id`، `user_id`، `course_id`، `status`، `progress`، `created_at`، `updated_at` | ثبت‌نام دوره‌ها |
| `wp_vk_audit_log` | `id`، `user_id`، `event`، `object_type`، `object_id`، `ip`، `meta`، `created_at` | لاگ فقط‌افزودنی رویدادهای حساس؛ `meta` با `AuditLog::redact_meta` پاک‌سازی می‌شود |

### کتابخانه و آکادمی (`Modules/Library/Schema.php`)

| جدول | ستون‌های کلیدی | کاربرد |
| --- | --- | --- |
| `wp_vk_library_licenses` | `id`، `user_id`، `order_id`، `product_id`، `item_type`، `item_id`، `license_key_hash`، `key_hint`، `status`، `activated_at`، `revoked_at` | کد فعال‌سازی؛ فقط هش SHA-256 کلید ذخیره می‌شود |
| `wp_vk_library_entitlements` | `id`، `user_id`، `item_type`، `item_id`، `order_id`، `license_id`، `source`، `status`، `granted_at`، `revoked_at` | دسترسی خریدار به کتاب/دوره |
| `wp_vk_lesson_progress` | `id`، `user_id`، `course_id`، `lesson_id`، `status`، `seconds`، `completed_at` | پیشرفت درس‌ها (یکتا برای user+lesson) |
| `wp_vk_quiz_attempts` | `id`، `user_id`، `course_id`، `lesson_id`، `score`، `passed`، `answers`، `created_at` | تلاش‌های آزمون و پاسخ‌های ارسالی |
| `wp_vk_certificates` | `id`، `user_id`، `course_id`، `code`، `issued_at` | گواهی پایان دوره با کد یکتا |

## ۳. نوع‌های محتوای سفارشی و متادیتا

- `vk_repo_item`: آیتم‌های مخزن دانش (پیش‌نویس/منتشرشده) با متای `_vk_product_type`، `_vk_category`، `_vk_group`، `_vk_legal_field`، `_vk_status`، `_vk_source_url`، `_vk_last_reviewed_at`، `_vk_version`.
- `vk_contract_template`: تعریف JSON قالب قرارداد (اعتبارسنجی‌شده با `TemplateSchema`).
- `vk_contract_draft`: پیش‌نویس خصوصی قرارداد با مالک، مقادیر، کد سند (`VKC-YYYY-XXXXXX`)، نسخه‌ها/تاریخچه و رکورد سفارش بازبینی در متا.
- برگه‌های وردپرس برای صفحه‌های `/portal/`، `/contracts/`، `/consult/`، `/library/`، `/academy/` و محتوای کوتاه‌کدهای فروشگاه.

## ۴. جدول‌های وردپرس و ووکامرس

- جدول‌های استاندارد وردپرس: `wp_options`، `wp_posts`/`wp_postmeta`، `wp_users`/`wp_usermeta`، `wp_terms`/`wp_term_taxonomy`/`wp_term_relationships`.
- ووکامرس با HPOS فعال: سفارش‌ها در `wp_wc_orders`، `wp_wc_orders_meta`، `wp_wc_order_addresses`، `wp_wc_order_operational_data` و `wp_wc_orders_meta` ذخیره می‌شوند؛ جدول‌های محصولات/مالیات/ارسال و نشست‌ها (`wp_woocommerce_sessions`) و اکشن‌شِدولر طبق استاندارد ووکامرس هستند.
- هیچ جدول یا ستونی از هسته‌ی وردپرس یا ووکامرس با تغییر مستقیم ساختار دست‌کاری نمی‌شود.

## ۵. گزینه‌ها، گذراها و تنظیمات

- `vk_legal_commerce_settings`: ارز، حالت Staging، بازبین حقوقی، ایمیل پشتیبانی، `private_dir`، هزینه‌ی بازبینی قرارداد، هزینه‌ی مشاوره و ساعات کاری.
- `vk_legal_commerce_db_version` و `vk_library_db_version`: نسخه‌ی اسکیمای هر بخش برای ارتقای خودکار.
- `vk_library_flush_rules`، `vk_contract_rewrite_version`، `vk_consult_rewrite`: پرچم‌های نوسازی یک‌باره‌ی قواعد بازنویسی.
- گذراهای محدودیت ورود با پیشوند `vk_lf_` و کلید هش‌شده‌ی ورود+IP؛ شامل فهرست زمان تلاش‌های ناموفق (حداکثر ۵ مقدار) با انقضای محدود.

## ۶. بکاپ و بازیابی

- بکاپ خودکار در Staging: سرویس `backup` هر `BACKUP_INTERVAL_SECONDS` (پیش‌فرض روزانه) با `mysqldump --single-transaction` از کل پایگاه‌داده و آرشیو `wp-content` و `wp-config.php` نسخه می‌سازد؛ نسخه‌ها با `BACKUP_KEEP` چرخش می‌یابند و فایل‌ها ابتدا با پسوند `.part` نوشته و سپس اتمیک جایگزین می‌شوند.
- تست بازیابی واقعی (`staging/scripts/restore-test.sh`): آخرین دامپ در پایگاه‌داده‌ی موقت با همان نام‌ها بازیابی می‌شود، تعداد جدول‌ها و شمار سفارش‌های `wp_wc_orders` با پایگاه‌داده‌ی اصلی مقایسه و فایل‌های `wp-config.php`، قالب `vakil` و افزونه بررسی می‌شوند؛ سپس پایگاه‌داده‌ی موقت و پوشه‌ی موقت حذف می‌شوند.
- برای محیط تولید: بکاپ روزانه‌ی پایگاه‌داده و فضای خصوصی، نگهداری چند نسخه، خروجی رمزگذاری‌شده بیرون از هاست و تست بازیابی زمان‌بندی‌شده (چک‌لیست انتشار).
- نگهداری داده: پیش‌نویس‌ها/نسخه‌ها و لاگ‌ها باید طبق سیاست نگهداری حذف شوند؛ محتوای اسناد و اطلاعات محرمانه در لاگ رویدادها ثبت نمی‌شود.
