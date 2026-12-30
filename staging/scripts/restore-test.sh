#!/bin/sh
# تست بازیابی واقعی: آخرین بکاپ در یک پایگاه‌داده‌ی موقت بازیابی و بررسی می‌شود.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck disable=SC1091
. "$SCRIPT_DIR/common.sh"

echo "== تست بازیابی بکاپ =="

docker compose exec -T backup /usr/local/bin/backup.sh >/dev/null || fail "ساخت بکاپ تازه ناموفق بود."

docker compose exec -T backup sh -s <<'INNER'
set -eu

SQL_CLIENT=mysql
command -v mysql >/dev/null 2>&1 || SQL_CLIENT=mariadb

run_sql() {
	MYSQL_PWD="$MYSQL_PASSWORD" "$SQL_CLIENT" --host="$MYSQL_HOST" --user="$MYSQL_USER" --default-character-set=utf8mb4 "$@"
}

DB_FILE=$(ls -1t /backups/vakil-db-*.sql.gz | head -n1)
FILES_FILE=$(ls -1t /backups/vakil-files-*.tar.gz | head -n1)
test -s "$DB_FILE"
test -s "$FILES_FILE"

TEST_DB="${MYSQL_DATABASE}_restore_test"
run_sql -e "DROP DATABASE IF EXISTS \`$TEST_DB\`; CREATE DATABASE \`$TEST_DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
gzip -dc "$DB_FILE" | run_sql "$TEST_DB"

orig_tables=$(run_sql -N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$MYSQL_DATABASE'")
restored_tables=$(run_sql -N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$TEST_DB'")
[ "$orig_tables" = "$restored_tables" ]
[ "$restored_tables" -ge 10 ]

ORDERS_TABLE=$(run_sql -N -B -e "SELECT table_name FROM information_schema.tables WHERE table_schema='$TEST_DB' AND table_name LIKE '%wc_orders' ORDER BY table_name LIMIT 1")
[ -n "$ORDERS_TABLE" ]
orig_orders=$(run_sql -N -B "$MYSQL_DATABASE" -e "SELECT COUNT(*) FROM \`$ORDERS_TABLE\`")
restored_orders=$(run_sql -N -B "$TEST_DB" -e "SELECT COUNT(*) FROM \`$ORDERS_TABLE\`")
[ "$orig_orders" = "$restored_orders" ]

PREFIX=${ORDERS_TABLE%wc_orders}
options_count=$(run_sql -N -B "$TEST_DB" -e "SELECT COUNT(*) FROM \`${PREFIX}options\` WHERE option_name IN ('siteurl','home')")
[ "$options_count" = "2" ]

rm -rf /tmp/vk-restore-test
mkdir -p /tmp/vk-restore-test
tar -xzf "$FILES_FILE" -C /tmp/vk-restore-test
test -s /tmp/vk-restore-test/wp-config.php
test -s /tmp/vk-restore-test/wp-content/themes/vakil/style.css
test -d /tmp/vk-restore-test/wp-content/plugins/vk-legal-commerce

run_sql -e "DROP DATABASE \`$TEST_DB\`"
rm -rf /tmp/vk-restore-test

echo "RESTORE_TEST_OK tables=$restored_tables orders=$restored_orders"
INNER

pass "بازیابی بکاپ در پایگاه‌داده‌ی موقت و پوشه‌ی فایل‌ها تأیید شد"
