#!/bin/sh
# بررسی‌های امنیتی سطح HTTP در Staging: دسترسی REST، لینک امضاشده و محدودیت ورود.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck disable=SC1091
. "$SCRIPT_DIR/common.sh"

echo "== بررسی‌های امنیتی Staging =="

# 1) مسیر نیازمند ورود برای کاربر واردنشده 401 می‌دهد.
me_code=$(curl -sS -k -o /dev/null -w '%{http_code}' --max-time 30 "$STAGING_URL/?rest_route=/vk/v1/me")
[ "$me_code" = "401" ] || fail "مسیر /vk/v1/me برای کاربر واردنشده باید 401 بدهد (کد $me_code)."
pass "REST /vk/v1/me بدون ورود 401 می‌دهد"

health_code=$(curl -sS -k -o /dev/null -w '%{http_code}' --max-time 30 "$STAGING_URL/?rest_route=/vk/v1/health")
[ "$health_code" = "200" ] || fail "مسیر سلامت عمومی باید 200 بدهد (کد $health_code)."
pass "REST /vk/v1/health عمومی است"

# 2) لینک دانلود با امضای نامعتبر/منقضی 403 می‌گیرد.
dl_code=$(curl -sS -k -o /dev/null -w '%{http_code}' --max-time 30 "$STAGING_URL/?vkdl=1&u=0&expires=1&sig=bad")
[ "$dl_code" = "403" ] || fail "لینک دانلود نامعتبر باید 403 بدهد (کد $dl_code)."
pass "لینک دانلود نامعتبر/منقضی 403 می‌گیرد"

# 3) محدودیت ورود: پنج تلاش ناموفق قفل می‌کند و تلاش ششم پیام قفل می‌دهد.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
JAR="$TMP/jar.txt"
LOCK_USER="locktest-$$-$(date +%s)"
LOCK_PHRASE='تلاش‌های ناموفق ورود بیش از حد مجاز'

curl -sS -k -c "$JAR" -b "$JAR" -o /dev/null --max-time 30 "$STAGING_URL/wp-login.php"

i=1
while [ "$i" -le 5 ]; do
	curl -sS -k -c "$JAR" -b "$JAR" -o "$TMP/try-$i.html" --max-time 30 \
		--data-urlencode "log=$LOCK_USER" \
		--data-urlencode "pwd=wrong-password-$i" \
		--data-urlencode "wp-submit=Log In" \
		--data-urlencode "testcookie=1" \
		"$STAGING_URL/wp-login.php"
	if grep -q "$LOCK_PHRASE" "$TMP/try-$i.html"; then
		fail "قفل ورود پیش از پنج تلاش ناموفق اعمال شد (تلاش $i)."
	fi
	i=$((i + 1))
done

curl -sS -k -c "$JAR" -b "$JAR" -o "$TMP/locked.html" --max-time 30 \
	--data-urlencode "log=$LOCK_USER" \
	--data-urlencode "pwd=wrong-password-6" \
	--data-urlencode "wp-submit=Log In" \
	--data-urlencode "testcookie=1" \
	"$STAGING_URL/wp-login.php"
grep -q "$LOCK_PHRASE" "$TMP/locked.html" || fail "پیام قفل ورود پس از پنج تلاش ناموفق نمایش داده نشد."
pass "محدودیت ورود پس از پنج تلاش ناموفق اعمال شد"

# 4) رویداد قفل ورود در جدول لاگ رویدادها ثبت شده است.
audit_count=$(wpcli eval 'global $wpdb; echo (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}vk_audit_log WHERE event = \x27login_locked\x27" );' | tr -d '\r\n')
[ "${audit_count:-0}" -ge 1 ] || fail "رویداد login_locked در لاگ رویدادها ثبت نشد."
pass "رویداد قفل ورود در لاگ رویدادها ثبت شد"

echo "بررسی‌های امنیتی Staging موفق بود."
