#!/bin/sh
# بررسی‌های پذیرش محیط Staging: PHP/MySQL، قالب و افزونه‌ها، HPOS، SSL، 2FA، بکاپ و محصول آزمایشی.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck disable=SC1091
. "$SCRIPT_DIR/common.sh"

echo "== بررسی‌های پذیرش Staging =="

# 1) PHP 8.2+
php_version=$(wpcli eval 'echo PHP_VERSION;' | tr -d '\r\n')
wpcli eval 'exit( version_compare( PHP_VERSION, "8.2", ">=" ) ? 0 : 1 );' || fail "نسخه‌ی PHP کمتر از 8.2 است ($php_version)."
pass "PHP $php_version"

# 2) MySQL 8+
mysql_version=$(wpcli eval 'global $wpdb; echo (string) $wpdb->get_var( "SELECT VERSION()" );' | tr -d '\r\n')
wpcli eval 'global $wpdb; $v = (string) $wpdb->get_var( "SELECT VERSION()" ); preg_match( "/^[0-9]+(\.[0-9]+)?/", $v, $m ); exit( isset( $m[0] ) && version_compare( $m[0], "8.0", ">=" ) ? 0 : 1 );' || fail "نسخه‌ی MySQL کمتر از 8.0 است ($mysql_version)."
pass "MySQL $mysql_version"

# 3) WordPress, theme and plugins
wpcli core is-installed || fail "وردپرس نصب نشده است."
wpcli theme list --status=active --field=name | grep -qx 'vakil' || fail "قالب vakil فعال نیست."
pass "قالب vakil فعال است"
wpcli plugin is-active woocommerce || fail "WooCommerce فعال نیست."
wpcli plugin is-active vk-legal-commerce || fail "افزونه‌ی VK Legal Commerce Engine فعال نیست."
wpcli plugin is-active vk-test-gateway || fail "افزونه‌ی درگاه آزمایشی فعال نیست."
[ -n "$(wpcli option get vk_legal_commerce_db_version 2>/dev/null || true)" ] || fail "فعال‌سازی افزونه‌ی VK Legal Commerce جدول‌ها را نساخت."
pass "WooCommerce و VK Legal Commerce Engine و درگاه آزمایشی فعال‌اند"

# 4) HPOS
wpcli eval 'exit( \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled() ? 0 : 1 );' || fail "HPOS فعال نیست."
wpcli eval 'global $wpdb; $t = $wpdb->prefix . "wc_orders"; exit( $wpdb->get_var( $wpdb->prepare( "SHOW TABLES LIKE %s", $t ) ) === $t ? 0 : 1 );' || fail "جدول wc_orders وجود ندارد."
pass "HPOS فعال است و جدول wc_orders ساخته شده"

# 5) WordPress environment + SSL
wpcli eval 'exit( wp_get_environment_type() === "staging" ? 0 : 1 );' || fail "WP_ENVIRONMENT_TYPE برابر staging نیست."
wpcli eval 'exit( defined( "FORCE_SSL_ADMIN" ) && FORCE_SSL_ADMIN ? 0 : 1 );' || fail "FORCE_SSL_ADMIN فعال نیست."
home_url=$(wpcli option get home | tr -d '\r\n')
case "$home_url" in
	https://*) ;;
	*) fail "نشانی خانه HTTPS نیست ($home_url)." ;;
esac
http_code=$(curl -sS -k -o /dev/null -w '%{http_code}' --max-time 30 "$STAGING_URL/")
[ "$http_code" = "200" ] || fail "سایت روی HTTPS پاسخ 200 نداد (کد $http_code)."
host_port=$(url_host_port)
if command -v openssl >/dev/null 2>&1 && [ -n "$host_port" ]; then
	host=${host_port%%:*}
	port=${host_port##*:}
	if [ "$host" = "$port" ]; then
		port=443
	fi
	echo | openssl s_client -connect "${host}:${port}" -servername "$host" 2>/dev/null | grep -q 'BEGIN CERTIFICATE' || fail "گواهی TLS روی ${host}:${port} ارائه نشد."
fi
pass "SSL برقرار است ($home_url)"

# 6) REST health of the plugin
health=$(curl -sS -k --max-time 30 "$STAGING_URL/?rest_route=/vk/v1/health")
printf '%s' "$health" | grep -q '"ok":true' || fail "پاسخ /vk/v1/health نامعتبر است: $health"
printf '%s' "$health" | grep -q '"woocommerce_active":true' || fail "افزونه WooCommerce در health دیده نمی‌شود."
pass "REST افزونه‌ی VK Legal Commerce پاسخ سالم می‌دهد"

# 7) Test product
wpcli eval '$id = wc_get_product_id_by_sku( "VK-TEST-001" ); if ( ! $id ) { exit( 1 ); } $p = wc_get_product( $id ); exit( $p && $p->is_type( "simple" ) && $p->get_status() === "publish" ? 0 : 1 );' || fail "محصول آزمایشی منتشرشده یافت نشد."
pass "محصول آزمایشی منتشر شده است"

# 8) Test gateway registered and enabled
wpcli eval '$g = WC()->payment_gateways()->payment_gateways(); exit( isset( $g["vk_test_gateway"] ) ? 0 : 1 );' || fail "درگاه آزمایشی در ووکامرس ثبت نشده است."
wpcli eval '$s = (array) get_option( "woocommerce_vk_test_gateway_settings", array() ); exit( ( $s["enabled"] ?? "" ) === "yes" ? 0 : 1 );' || fail "درگاه آزمایشی فعال نیست."
pass "درگاه پرداخت آزمایشی ثبت و فعال است"

# 9) Automatic backups
tries=0
while ! docker compose exec -T backup sh -c 'ls /backups/vakil-db-*.sql.gz >/dev/null 2>&1'; do
	tries=$((tries + 1))
	[ "$tries" -gt 60 ] && fail "سرویس بکاپ خودکار هیچ نسخه‌ای نساخت."
	sleep 2
done
docker compose exec -T backup /usr/local/bin/backup.sh >/dev/null || fail "اجرای بکاپ ناموفق بود."
docker compose exec -T backup sh -c 'f=$(ls -1t /backups/vakil-db-*.sql.gz | head -n1); test -s "$f" && gzip -dc "$f" | grep -q "CREATE TABLE.*wc_orders"' || fail "فایل بکاپ پایگاه‌داده معتبر نیست یا جدول سفارش‌ها را ندارد."
docker compose exec -T backup sh -c 'f=$(ls -1t /backups/vakil-files-*.tar.gz | head -n1); test -s "$f" && tar -tzf "$f" | grep -q "wp-content/themes/vakil/style.css"' || fail "بکاپ فایل‌ها قالب vakil را ندارد."
docker compose exec -T backup sh -c 'f=$(ls -1t /backups/vakil-files-*.tar.gz | head -n1); tar -tzf "$f" | grep -q "wp-config.php"' || fail "بکاپ فایل‌ها wp-config.php را ندارد."
pass "بکاپ خودکار پایگاه‌داده و فایل‌ها سالم است"

# 10) Admin 2FA over HTTP
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
JAR="$TMP/jar.txt"

wpcli eval 'exit( class_exists( "VK_Staging_TwoFactor" ) ? 0 : 1 );' || fail "mu-plugin دو مرحله‌ای بارگذاری نشده است."
admin_has_secret=$(wpcli eval '$u = get_user_by( "login", getenv( "WP_ADMIN_USER" ) ); echo ( $u && get_user_meta( $u->ID, "_vk_staging_2fa_secret", true ) ) ? "yes" : "no";' | tr -d '\r\n')
[ "$admin_has_secret" = "yes" ] || fail "کلید دو مرحله‌ای برای حساب مدیر ثبت نشده است."

curl -sS -k -c "$JAR" -b "$JAR" -o "$TMP/login.html" "$STAGING_URL/wp-login.php"
login_status=$(curl -sS -k -c "$JAR" -b "$JAR" -o "$TMP/no2fa.html" -w '%{http_code}' \
	--data-urlencode "log=$WP_ADMIN_USER" \
	--data-urlencode "pwd=$WP_ADMIN_PASSWORD" \
	--data-urlencode "wp-submit=Log In" \
	--data-urlencode "redirect_to=$STAGING_URL/wp-admin/" \
	--data-urlencode "testcookie=1" \
	"$STAGING_URL/wp-login.php")
[ "$login_status" = "200" ] || fail "ورود بدون کد 2FA باید فرم ورود را با خطا برگرداند (HTTP $login_status)."
grep -q 'کد تأیید دو مرحله‌ای' "$TMP/no2fa.html" || fail "پیام خطای 2FA در صفحه‌ی ورود دیده نشد."
if grep -q 'wordpress_logged_in' "$JAR"; then
	fail "بدون کد 2FA نشست مدیر ساخته شد."
fi
pass "ورود مدیر بدون کد 2FA رد شد"

# اگر کد همین بازه‌ی ۳۰ ثانیه‌ای قبلاً مصرف شده، تا بازه‌ی بعدی صبر می‌کنیم.
last_step=$(wpcli eval '$u = get_user_by( "login", getenv( "WP_ADMIN_USER" ) ); echo (int) get_user_meta( $u->ID, "_vk_staging_2fa_last_step", true );' | tr -d '\r\n')
now_step=$(( $(date +%s) / 30 ))
if [ "${last_step:-0}" -ge "$now_step" ]; then
	sleep $(( 31 - ($(date +%s) % 30) ))
fi
totp=$(wpcli eval 'echo VK_Staging_TwoFactor::code_for_user( (int) get_user_by( "login", getenv( "WP_ADMIN_USER" ) )->ID );' | tr -d '\r\n')
case "$totp" in
	[0-9][0-9][0-9][0-9][0-9][0-9]) ;;
	*) fail "کد دو مرحله‌ای تولید نشد." ;;
esac

login_status=$(curl -sS -k -c "$JAR" -b "$JAR" -o "$TMP/with2fa.html" -w '%{http_code}' \
	--data-urlencode "log=$WP_ADMIN_USER" \
	--data-urlencode "pwd=$WP_ADMIN_PASSWORD" \
	--data-urlencode "vk_2fa_code=$totp" \
	--data-urlencode "wp-submit=Log In" \
	--data-urlencode "redirect_to=$STAGING_URL/wp-admin/" \
	--data-urlencode "testcookie=1" \
	"$STAGING_URL/wp-login.php")
[ "$login_status" = "302" ] || [ "$login_status" = "303" ] || fail "ورود با کد 2FA ناموفق بود (HTTP $login_status)."
grep -q 'wordpress_logged_in' "$JAR" || fail "نشست مدیر پس از کد 2FA ساخته نشد."
admin_final=$(curl -sS -k -L -b "$JAR" -o "$TMP/admin.html" -w '%{url_effective}' "$STAGING_URL/wp-admin/")
case "$admin_final" in
	*wp-login.php*) fail "نشست مدیر معتبر نبود." ;;
	*wp-admin*) ;;
	*) fail "دسترسی به پیشخوان برقرار نشد ($admin_final)." ;;
esac
pass "ورود مدیر با کد 2FA و نشست پیشخوان برقرار شد"

echo "همه‌ی بررسی‌های پذیرش Staging موفق بود."
