#!/usr/bin/env bash
# همگام‌سازی محتوای تازه‌ی vakil-khalili-site با پوشه‌ی vakil/ مخزن nan-tart
# و پوش آن — nan-tart فقط «محل آماده» (staging) است، نه مسیر انتشار.
#
# مالکیت انتشار (قطعی): استقرار دامنه vakilkhalili.ir از ایمیج پلتفرم انجام می‌شود
# (Cloudflare + Worker tart-router در اختیار پلتفرم است) و دیپلوی خودکار گیت‌هاب از اپ
# قطع شده است. چت وکیل هرگز مستقیم روی دامنه استقرار نمی‌زند؛ تغییرات باید به کپی
# store-sites/vakil در مخزن پلتفرم برسد و همگام‌سازی نهایی را چت پلتفرم انجام می‌دهد.
# نیازمندی: secret NAN_TART_PAT (توکن fine-grained با Contents: Read and write برای nan-tart)
set -euo pipefail

if [ -z "${NAN_TART_PAT:-}" ]; then
  echo "NAN_TART_PAT تنظیم نشده است؛ همگام‌سازی رد شد."
  exit 0
fi

SRC="$GITHUB_WORKSPACE"
git clone --depth 1 "https://x-access-token:${NAN_TART_PAT}@github.com/128yahyapour-byte/nan-tart.git" /tmp/nan-tart

DST=/tmp/nan-tart/vakil
rm -rf "$DST"
mkdir -p "$DST"
cp "$SRC/index.html" "$SRC/articles.html" "$SRC/404.html" "$SRC/robots.txt" "$SRC/sitemap.xml" "$DST/"
cp -r "$SRC/assets" "$DST/assets"
cp -r "$SRC/ghanoon" "$DST/ghanoon"
for f in "$SRC"/vakil-*.html; do cp "$f" "$DST/"; done

cd /tmp/nan-tart
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A
git commit -m "${SYNC_MESSAGE:-همگام‌سازی خودکار سایت وکیل خلیلی از vakil-khalili-site}" || echo "nothing to commit"
git push
