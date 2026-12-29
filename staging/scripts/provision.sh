#!/bin/sh
# راه‌اندازی سرویس‌ها و اجرای نصب وردپرس/ووکامرس در Staging.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck disable=SC1091
. "$SCRIPT_DIR/common.sh"

echo "[staging] بالا آوردن سرویس‌ها (MySQL، وردپرس PHP 8.2، Caddy با HTTPS، بکاپ خودکار)"
docker compose up -d --build

tries=0
until docker compose run --rm -T --entrypoint sh cli -c 'test -f /var/www/html/wp-config.php && test -f /var/www/html/wp-includes/version.php' >/dev/null 2>&1; do
	tries=$((tries + 1))
	if [ "$tries" -ge 90 ]; then
		docker compose logs --no-color --tail=120 || true
		fail "وردپرس در زمان مقرر آماده نشد."
	fi
	sleep 2
done

echo "[staging] نصب وردپرس، قالب vakil، افزونه‌ها، HPOS، محصول آزمایشی، درگاه تست و 2FA"
docker compose run --rm -T --entrypoint sh cli /scripts/provision-inner.sh

tries=0
until [ "$(curl -sS -k -o /dev/null -w '%{http_code}' "$STAGING_URL/" 2>/dev/null || true)" = "200" ]; do
	tries=$((tries + 1))
	if [ "$tries" -ge 60 ]; then
		docker compose logs --no-color --tail=120 || true
		fail "سایت روی HTTPS بالا نیامد."
	fi
	sleep 2
done

echo "[staging] آماده است: $STAGING_URL"
