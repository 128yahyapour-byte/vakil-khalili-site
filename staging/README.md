# محیط Staging فروشگاه وردپرس

این پوشه یک محیط کامل و قابل‌تکرار Staging برای فروشگاه وردپرس/ووکامرس دفتر وکالت خلیلی می‌سازد. سایت استاتیک زنده دست‌نخورده می‌ماند و هیچ فایل آن تغییر نمی‌کند.

## چه چیزی ساخته می‌شود

| مورد | پیاده‌سازی |
| --- | --- |
| PHP و MySQL | وردپرس روی PHP 8.2 (`wordpress:7.2.0-php8.2-apache`) و MySQL 8.0 |
| SSL | Caddy روی `https://localhost:8443` با TLS و گواهی داخلی؛ `FORCE_SSL_ADMIN` فعال است |
| قالب `vakil` | از همین مخزن کپی و فعال می‌شود (بدون کپی فایل‌های اضافه‌ی سایت استاتیک) |
| VK Legal Commerce Engine | از `plugins/vk-legal-commerce` کپی و فعال می‌شود |
| WooCommerce با HPOS | نسخه‌ی 11.4.1؛ HPOS فعال و جدول‌های `wc_orders` ساخته می‌شود |
| بکاپ خودکار | سرویس `backup`: `mysqldump` + آرشیو `wp-content` و `wp-config.php`، چرخش نسخه‌ها با `BACKUP_KEEP` و سرویس زمان‌بندی‌شده |
| 2FA مدیر | mu-plugin سبک TOTP (RFC 6238) برای ورود حساب مدیر؛ کلید در پایگاه‌داده ساخته می‌شود |
| محصول آزمایشی | یک محصول ساده و مجازی با SKU `VK-TEST-001` و قیمت ۱۰۰٬۰۰۰ ریال |
| درگاه تست | افزونه‌ی `vk-test-gateway`: صفحه‌ی پرداخت آزمایشی با امضای HMAC سمت سرور، بدون اتصال به بانک و بدون کلید |

هیچ رمز یا کلیدی در مخزن نیست: فایل `staging/.env` با `scripts/init-env.sh` به‌صورت تصادفی ساخته می‌شود و در `.gitignore` قرار دارد. کلید 2FA در پایگاه‌داده و کلیدهای امضای نشست در `wp-config.php` داخل حجم داکر نگهداری می‌شوند.

## راه‌اندازی

پیش‌نیاز: Docker و Docker Compose نسخه‌ی ۲.

```sh
cd staging
sh scripts/init-env.sh
sh scripts/provision.sh
```

پس از پایان:

- نشانی سایت: `https://localhost:8443` (گواهی داخلی Caddy است؛ در مرورگر می‌توانید گواهی را بپذیرید یا با `docker compose exec caddy caddy trust` ریشه‌ی آن را به سیستم اضافه کنید).
- پیشخوان: `https://localhost:8443/wp-admin/`
- نام کاربری و رمز مدیر در `staging/.env` است (`WP_ADMIN_USER` و `WP_ADMIN_PASSWORD`).
- برای افزودن حساب مدیر به برنامه‌ی احرازکننده (Authenticator) و دیدن نشانی `otpauth://`:

```sh
sh scripts/show-2fa.sh
```

ورود مدیر بدون کد شش‌رقمی TOTP ممکن نیست.

## بررسی‌ها و خرید آزمایشی

```sh
sh scripts/verify.sh          # PHP/MySQL، قالب و افزونه‌ها، HPOS، SSL، 2FA، بکاپ و محصول آزمایشی
sh scripts/security-check.sh  # دسترسی REST، لینک امضاشده و محدودیت ورود
sh scripts/e2e-purchase.sh    # خرید کامل: سبد، تسویه، درگاه تست و تأیید سفارش در HPOS
sh scripts/restore-test.sh    # بازیابی واقعی آخرین بکاپ در پایگاه‌داده‌ی موقت و پوشه‌ی موقت
```

`e2e-purchase.sh` یک سفارش واقعی مهمان می‌سازد، آن را به صفحه‌ی درگاه آزمایشی می‌برد، دکمه‌ی «پرداخت موفق» را می‌زند و سپس سفارش را از نظر روش پرداخت، شناسه‌ی تراکنش `TEST-…`، وضعیت پرداخت‌شده و ثبت‌شدن در جدول `wc_orders` بررسی می‌کند.

هر دو اسکریپت همین‌ها را در گردش‌کار `.github/workflows/wordpress-staging.yml` نیز اجرا می‌کنند و در پایان بررسی می‌شود که هیچ فایلی بیرون از `staging/` در مخزن ساخته یا تغییر نکرده باشد.

## بکاپ

سرویس `backup` در شروع و سپس هر `BACKUP_INTERVAL_SECONDS` ثانیه (پیش‌فرض روزانه) بکاپ می‌گیرد و نسخه‌های قدیمی‌تر از `BACKUP_KEEP` را پاک می‌کند. فایل‌ها در حجم داکر `vakil-staging_backups` هستند. برای بکاپ فوری:

```sh
docker compose exec backup /usr/local/bin/backup.sh
```

## درگاه آزمایشی و 2FA

- افزونه‌ی درگاه آزمایشی فقط برای Staging است و نباید روی سایت زنده فعال شود.
- mu-plugin دو مرحله‌ای در `mu-plugins/vk-staging-2fa.php` است و ورود کاربران دارای `manage_options` را با کد TOTP (پنجره‌ی ±۳۰ ثانیه و جلوگیری از استفاده‌ی مجدد) بررسی می‌کند.
- برای محیط Staging با دامنه‌ی واقعی، در `caddy/Caddyfile` نشانی `localhost:8443` را به دامنه تغییر دهید و `tls internal` را بردارید تا Caddy گواهی عمومی بگیرد.

## توقف و پاک‌سازی

```sh
docker compose down        # توقف بدون حذف داده‌ها
docker compose down -v     # توقف و حذف کامل حجم‌های Staging
```
