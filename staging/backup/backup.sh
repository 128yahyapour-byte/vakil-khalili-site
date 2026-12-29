#!/bin/sh
# بکاپ کامل پایگاه‌داده و فایل‌های Staging با نگهداری نسخه‌های چرخشی.
set -eu

: "${MYSQL_HOST:=db}"
: "${MYSQL_DATABASE:?MYSQL_DATABASE is required}"
: "${MYSQL_USER:?MYSQL_USER is required}"
: "${MYSQL_PASSWORD:?MYSQL_PASSWORD is required}"
: "${BACKUP_DIR:=/backups}"
: "${BACKUP_KEEP:=7}"

case "$BACKUP_KEEP" in
	''|*[!0-9]*) BACKUP_KEEP=7 ;;
esac
if [ "$BACKUP_KEEP" -lt 1 ]; then
	BACKUP_KEEP=1
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

if [ ! -f /var/www/html/wp-config.php ]; then
	echo "بکاپ ناموفق: wp-config.php هنوز ساخته نشده است." >&2
	exit 1
fi

DB_RAW="$BACKUP_DIR/.vakil-db-$STAMP.sql"
MYSQL_PWD="$MYSQL_PASSWORD" mysqldump \
	--host="$MYSQL_HOST" \
	--user="$MYSQL_USER" \
	--single-transaction \
	--quick \
	--routines \
	--triggers \
	--events \
	--default-character-set=utf8mb4 \
	"$MYSQL_DATABASE" > "$DB_RAW"
gzip -9 -c "$DB_RAW" > "$BACKUP_DIR/vakil-db-$STAMP.sql.gz.part"
rm -f "$DB_RAW"
mv "$BACKUP_DIR/vakil-db-$STAMP.sql.gz.part" "$BACKUP_DIR/vakil-db-$STAMP.sql.gz"

FILES_RAW="$BACKUP_DIR/.vakil-files-$STAMP.tar"
tar -cf "$FILES_RAW" -C /var/www/html wp-content wp-config.php
gzip -9 -c "$FILES_RAW" > "$BACKUP_DIR/vakil-files-$STAMP.tar.gz.part"
rm -f "$FILES_RAW"
mv "$BACKUP_DIR/vakil-files-$STAMP.tar.gz.part" "$BACKUP_DIR/vakil-files-$STAMP.tar.gz"

prune() {
	pattern="$1"
	count=0
	for file in $(ls -1t "$BACKUP_DIR"/$pattern 2>/dev/null); do
		count=$((count + 1))
		if [ "$count" -gt "$BACKUP_KEEP" ]; then
			rm -f "$file"
		fi
	done
}

prune 'vakil-db-*.sql.gz'
prune 'vakil-files-*.tar.gz'

echo "بکاپ انجام شد: $STAMP"
