#!/bin/sh
# توابع مشترک اسکریپت‌های Staging (از مسیر scripts/ فراخوانی می‌شود)
set -eu

if [ -z "${SCRIPT_DIR:-}" ]; then
	SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
fi
STAGING_DIR=$(dirname "$SCRIPT_DIR")
cd "$STAGING_DIR"

if [ ! -f .env ]; then
	echo "فایل .env وجود ندارد. نخست scripts/init-env.sh را اجرا کنید." >&2
	exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

wpcli() {
	docker compose run --rm -T cli "$@"
}

pass() {
	printf '[OK] %s\n' "$1"
}

fail() {
	printf '[FAIL] %s\n' "$1" >&2
	exit 1
}

url_host_port() {
	host_port=${STAGING_URL#https://}
	host_port=${host_port#http://}
	host_port=${host_port%%/*}
	printf '%s' "$host_port"
}
