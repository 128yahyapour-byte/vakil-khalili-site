#!/bin/sh
# ساخت فایل .env با رمزها و کلیدهای تصادفی — هیچ مقدار محرمانه‌ای در مخزن نیست.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$(dirname "$SCRIPT_DIR")"

if [ -f .env ] && [ "${1:-}" != "--force" ]; then
	echo "فایل .env از قبل وجود دارد. برای ساخت دوباره: sh scripts/init-env.sh --force"
	exit 0
fi

gen_secret() {
	bytes="$1"
	if command -v openssl >/dev/null 2>&1; then
		openssl rand -hex "$bytes"
	else
		head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
	fi
}

umask 077
cat > .env <<EOF
# ساخته‌شده با scripts/init-env.sh — این فایل در مخزن کامیت نمی‌شود.
STAGING_URL=https://localhost:8443
MYSQL_DATABASE=vakil_staging
MYSQL_USER=vakil
MYSQL_PASSWORD=$(gen_secret 16)
MYSQL_ROOT_PASSWORD=$(gen_secret 16)
WP_ADMIN_USER=admin
WP_ADMIN_PASSWORD=$(gen_secret 16)
WP_ADMIN_EMAIL=admin@vakil-staging.test
WP_ADMIN_2FA_ISSUER="Vakil Staging"
WORDPRESS_AUTH_KEY=$(gen_secret 32)
WORDPRESS_SECURE_AUTH_KEY=$(gen_secret 32)
WORDPRESS_LOGGED_IN_KEY=$(gen_secret 32)
WORDPRESS_NONCE_KEY=$(gen_secret 32)
WORDPRESS_AUTH_SALT=$(gen_secret 32)
WORDPRESS_SECURE_AUTH_SALT=$(gen_secret 32)
WORDPRESS_LOGGED_IN_SALT=$(gen_secret 32)
WORDPRESS_NONCE_SALT=$(gen_secret 32)
BACKUP_KEEP=7
BACKUP_INTERVAL_SECONDS=86400
EOF
chmod 600 .env

echo "فایل staging/.env با مقدارهای تصادفی ساخته شد."
