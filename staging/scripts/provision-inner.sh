#!/bin/sh
# اجرای داخل کانتینر wp-cli: نصب وردپرس و آماده‌سازی قالب/افزونه‌ها.
set -eu

cd /var/www/html

: "${STAGING_URL:?STAGING_URL is required}"
: "${WP_ADMIN_USER:?WP_ADMIN_USER is required}"
: "${WP_ADMIN_PASSWORD:?WP_ADMIN_PASSWORD is required}"
: "${WP_ADMIN_EMAIL:?WP_ADMIN_EMAIL is required}"

echo "[provision] کپی قالب vakil از مخزن"
THEME_DIR="wp-content/themes/vakil"
mkdir -p "$THEME_DIR/assets/css" "$THEME_DIR/assets/js" "$THEME_DIR/assets/img"
cp /repo/style.css /repo/functions.php /repo/theme.json "$THEME_DIR/"
rm -rf "$THEME_DIR/templates" "$THEME_DIR/parts" "$THEME_DIR/patterns"
cp -R /repo/templates /repo/parts /repo/patterns "$THEME_DIR/"
cp /repo/assets/css/main.css "$THEME_DIR/assets/css/main.css"
cp /repo/assets/js/main.js "$THEME_DIR/assets/js/main.js"
cp /repo/assets/img/portrait.jpg "$THEME_DIR/assets/img/portrait.jpg"

echo "[provision] کپی افزونه‌ها و mu-plugin محیط Staging"
mkdir -p wp-content/plugins wp-content/mu-plugins
rm -rf wp-content/plugins/vk-legal-commerce wp-content/plugins/vk-test-gateway
cp -R /repo/plugins/vk-legal-commerce wp-content/plugins/vk-legal-commerce
cp -R /staging-plugins/vk-test-gateway wp-content/plugins/vk-test-gateway
cp /staging-mu-plugins/vk-staging-2fa.php wp-content/mu-plugins/vk-staging-2fa.php

if ! wp core is-installed 2>/dev/null; then
	echo "[provision] نصب هسته‌ی وردپرس"
	wp core install \
		--url="$STAGING_URL" \
		--title="دفتر وکالت خلیلی — فروشگاه آزمایشی" \
		--admin_user="$WP_ADMIN_USER" \
		--admin_password="$WP_ADMIN_PASSWORD" \
		--admin_email="$WP_ADMIN_EMAIL" \
		--skip-email
fi

wp option update home "$STAGING_URL" >/dev/null
wp option update siteurl "$STAGING_URL" >/dev/null
wp option update blogdescription "محیط Staging فروشگاه وکیل خلیلی" >/dev/null
wp option update timezone_string "Asia/Tehran" >/dev/null || true

echo "[provision] نصب و فعال‌سازی WooCommerce"
if ! wp plugin is-installed woocommerce 2>/dev/null; then
	wp plugin install woocommerce --version=11.4.1 --activate
else
	wp plugin activate woocommerce
fi

for plugin in vk-legal-commerce vk-test-gateway; do
	if ! wp plugin activate "$plugin"; then
		echo "[provision] فعال‌سازی $plugin ناموفق بود."
		wp plugin list --fields=name,status,version || true
		exit 1
	fi
	if ! wp plugin is-active "$plugin"; then
		echo "[provision] افزونه‌ی $plugin پس از فعال‌سازی در فهرست فعال‌ها نیست."
		wp plugin list --fields=name,status,version || true
		wp plugin get "$plugin" --format=json || true
		exit 1
	fi
	echo "[provision] افزونه‌ی $plugin فعال است."
done

wp theme activate vakil
wp theme list --status=active --field=name | grep -qx 'vakil' || {
	echo "[provision] قالب vakil فعال نشد."
	exit 1
}

echo "[provision] تنظیم HPOS، درگاه آزمایشی، محصول آزمایشی و 2FA مدیر"
wp eval-file /scripts/setup-site.php

wp cache flush
wp rewrite flush || true

echo "[provision] پیکربندی وردپرس تمام شد."
