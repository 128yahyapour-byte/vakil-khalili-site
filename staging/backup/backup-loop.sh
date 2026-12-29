#!/bin/sh
# اجرای خودکار بکاپ: یک نسخه در شروع و سپس هر BACKUP_INTERVAL_SECONDS ثانیه.
set -u

INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
case "$INTERVAL" in
	''|*[!0-9]*) INTERVAL=86400 ;;
esac
if [ "$INTERVAL" -lt 5 ]; then
	INTERVAL=5
fi

while true; do
	/usr/local/bin/backup.sh || echo "بکاپ ناموفق بود؛ تلاش بعدی در ${INTERVAL} ثانیه." >&2
	sleep "$INTERVAL"
done
