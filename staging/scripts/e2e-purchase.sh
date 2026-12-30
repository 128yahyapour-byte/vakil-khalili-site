#!/bin/sh
# خرید آزمایشی کامل از فروشگاه Staging: افزودن محصول به سبد، تسویه، پرداخت در درگاه تست و تأیید سفارش در HPOS.
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck disable=SC1091
. "$SCRIPT_DIR/common.sh"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
JAR="$TMP/cookies.txt"

jar_curl() {
	curl -sS -k --connect-timeout 10 --max-time 60 -c "$JAR" -b "$JAR" "$@"
}

echo "== خرید آزمایشی با درگاه تست =="

product_id=$(wpcli eval '$id = wc_get_product_id_by_sku( "VK-TEST-001" ); echo $id ? $id : 0;' | tr -d '\r\n')
[ "$product_id" != "0" ] || fail "محصول آزمایشی یافت نشد."
checkout_url=$(wpcli eval 'echo get_permalink( wc_get_page_id( "checkout" ) );' | tr -d '\r\n')
[ -n "$checkout_url" ] || fail "نشانی صفحه‌ی تسویه پیدا نشد."

# 1) افزودن محصول آزمایشی به سبد خرید (مهمان)
cart_status=$(jar_curl -L -o "$TMP/cart.html" -w '%{http_code}' "$STAGING_URL/?add-to-cart=$product_id&quantity=1")
[ "$cart_status" = "200" ] || fail "افزودن به سبد خرید ناموفق بود (HTTP $cart_status)."
grep -q 'محصول آزمایشی' "$TMP/cart.html" || fail "محصول آزمایشی در سبد خرید دیده نشد."
pass "محصول آزمایشی به سبد خرید اضافه شد"

# 2) صفحه‌ی تسویه و توکن پردازش
checkout_status=$(jar_curl -L -o "$TMP/checkout.html" -w '%{http_code}' "$checkout_url")
[ "$checkout_status" = "200" ] || fail "صفحه‌ی تسویه باز نشد (HTTP $checkout_status)."
nonce=$(grep -o '<input[^>]*name="woocommerce-process-checkout-nonce"[^>]*>' "$TMP/checkout.html" | head -n1 | grep -o 'value="[^"]*"' | cut -d'"' -f2)
[ -n "$nonce" ] || fail "توکن صفحه‌ی تسویه پیدا نشد (صفحه‌ی کلاسیک تسویه بارگذاری نشد؟)."
pass "صفحه‌ی تسویه بارگذاری شد"

# 3) ارسال فرم تسویه با درگاه آزمایشی
response=$(jar_curl -X POST "$STAGING_URL/?wc-ajax=checkout" \
	--data-urlencode "billing_first_name=آزمایشی" \
	--data-urlencode "billing_last_name=خریدار" \
	--data-urlencode "billing_country=US" \
	--data-urlencode "billing_address_1=1 Test Street" \
	--data-urlencode "billing_city=Testville" \
	--data-urlencode "billing_state=CA" \
	--data-urlencode "billing_postcode=90001" \
	--data-urlencode "billing_phone=5550001111" \
	--data-urlencode "billing_email=buyer@example.com" \
	--data-urlencode "payment_method=vk_test_gateway" \
	--data-urlencode "woocommerce-process-checkout-nonce=$nonce")
case "$response" in
	*'"result":"success"'*) ;;
	*)
		printf '%s\n' "$response" >&2
		fail "تسویه‌ی سفارش ناموفق بود."
		;;
esac

redirect=$(printf '%s' "$response" | sed 's#\\/#/#g' | grep -o '"redirect":"[^"]*"' | head -n1 | cut -d'"' -f4)
case "$redirect" in
	*vk_test_gateway=bank*) ;;
	*)
		printf '%s\n' "$response" >&2
		fail "نشانی درگاه آزمایشی در پاسخ تسویه نبود."
		;;
esac

order_id=$(printf '%s' "$redirect" | sed -n 's/.*[?&]order=\([0-9][0-9]*\).*/\1/p')
[ -n "$order_id" ] || fail "شناسه‌ی سفارش از نشانی درگاه خوانده نشد."
pass "سفارش #$order_id ساخته شد و به درگاه آزمایشی رفت"

# 4) صفحه‌ی درگاه آزمایشی
bank_status=$(jar_curl -L -o "$TMP/bank.html" -w '%{http_code}' "$redirect")
[ "$bank_status" = "200" ] || fail "صفحه‌ی درگاه آزمایشی باز نشد (HTTP $bank_status)."
grep -q 'درگاه پرداخت آزمایشی' "$TMP/bank.html" || fail "صفحه‌ی درگاه آزمایشی محتوای مورد انتظار را ندارد."

value_of() {
	grep -o "name=\"$1\" value=\"[^\"]*\"" "$TMP/bank.html" | head -n1 | sed 's/.*value="\([^"]*\)".*/\1/'
}
form_order=$(value_of order)
form_key=$(value_of key)
form_action=$(value_of action)
form_sig=$(value_of sig)
[ -n "$form_order" ] && [ -n "$form_key" ] && [ -n "$form_sig" ] || fail "فیلدهای فرم درگاه آزمایشی پیدا نشد."
[ "$form_action" = "pay" ] || fail "فرم پرداخت موفق درگاه آزمایشی پیدا نشد."
pass "درگاه آزمایشی صفحه‌ی پرداخت را نشان داد"

# 5) کلیک روی «پرداخت موفق» (POST امضاشده)
result=$(jar_curl -L -o "$TMP/received.html" -w '%{http_code} %{url_effective}' "$STAGING_URL/" \
	--data-urlencode "vk_test_gateway=bank" \
	--data-urlencode "order=$form_order" \
	--data-urlencode "key=$form_key" \
	--data-urlencode "action=pay" \
	--data-urlencode "sig=$form_sig")
pay_code=${result%% *}
pay_url=${result#* }
[ "$pay_code" = "200" ] || fail "بازگشت از درگاه آزمایشی ناموفق بود (HTTP $pay_code)."
case "$pay_url" in
	*order-received*) ;;
	*) fail "پس از پرداخت به صفحه‌ی دریافت سفارش نرسیدیم ($pay_url)." ;;
esac
pass "پرداخت آزمایشی انجام شد و به صفحه‌ی سفارش برگشت"

# 6) تأیید سفارش و ذخیره‌شدن آن در HPOS
docker compose run --rm -T -e VK_TEST_ORDER_ID="$order_id" cli eval-file /scripts/verify-order.php || fail "تأیید سفارش ناموفق بود."

echo "خرید آزمایشی کامل با درگاه تست موفق بود (سفارش #$order_id)."

# 7) پرداخت ناموفق: انصراف کاربر در درگاه آزمایشی
echo "-- بررسی پرداخت ناموفق --"
JAR="$TMP/fail-cookies.txt"

fail_cart_status=$(jar_curl -L -o "$TMP/fail-cart.html" -w '%{http_code}' "$STAGING_URL/?add-to-cart=$product_id&quantity=1")
[ "$fail_cart_status" = "200" ] || fail "افزودن به سبد خرید برای پرداخت ناموفق ناموفق بود (HTTP $fail_cart_status)."
fail_checkout_status=$(jar_curl -L -o "$TMP/fail-checkout.html" -w '%{http_code}' "$checkout_url")
[ "$fail_checkout_status" = "200" ] || fail "صفحه‌ی تسویه‌ی دوم باز نشد (HTTP $fail_checkout_status)."
fail_nonce=$(grep -o '<input[^>]*name="woocommerce-process-checkout-nonce"[^>]*>' "$TMP/fail-checkout.html" | head -n1 | grep -o 'value="[^"]*"' | cut -d'"' -f2)
[ -n "$fail_nonce" ] || fail "توکن صفحه‌ی تسویه‌ی دوم پیدا نشد."

fail_response=$(jar_curl -X POST "$STAGING_URL/?wc-ajax=checkout" \
	--data-urlencode "billing_first_name=آزمایشی" \
	--data-urlencode "billing_last_name=خریدار" \
	--data-urlencode "billing_country=US" \
	--data-urlencode "billing_address_1=2 Test Street" \
	--data-urlencode "billing_city=Testville" \
	--data-urlencode "billing_state=CA" \
	--data-urlencode "billing_postcode=90001" \
	--data-urlencode "billing_phone=5550002222" \
	--data-urlencode "billing_email=buyer2@example.com" \
	--data-urlencode "payment_method=vk_test_gateway" \
	--data-urlencode "woocommerce-process-checkout-nonce=$fail_nonce")
case "$fail_response" in
	*'"result":"success"'*) ;;
	*)
		printf '%s\n' "$fail_response" >&2
		fail "تسویه‌ی سفارش برای پرداخت ناموفق ناموفق بود."
		;;
esac

fail_redirect=$(printf '%s' "$fail_response" | sed 's#\\/#/#g' | grep -o '"redirect":"[^"]*"' | head -n1 | cut -d'"' -f4)
fail_order_id=$(printf '%s' "$fail_redirect" | sed -n 's/.*[?&]order=\([0-9][0-9]*\).*/\1/p')
[ -n "$fail_order_id" ] || fail "شناسه‌ی سفارش دوم خوانده نشد."

fail_bank_status=$(jar_curl -L -o "$TMP/fail-bank.html" -w '%{http_code}' "$fail_redirect")
[ "$fail_bank_status" = "200" ] || fail "صفحه‌ی درگاه برای پرداخت ناموفق باز نشد (HTTP $fail_bank_status)."
fail_order_field=$(grep -o 'name="order" value="[^"]*"' "$TMP/fail-bank.html" | head -n1 | cut -d'"' -f4)
fail_key_field=$(grep -o 'name="key" value="[^"]*"' "$TMP/fail-bank.html" | head -n1 | cut -d'"' -f4)
fail_cancel_sig=$(grep -o 'name="sig" value="[^"]*"' "$TMP/fail-bank.html" | sed -n '2p' | cut -d'"' -f4)
[ -n "$fail_order_field" ] && [ -n "$fail_key_field" ] && [ -n "$fail_cancel_sig" ] || fail "فیلدهای فرم انصراف درگاه پیدا نشد."

fail_result=$(jar_curl -L -o "$TMP/fail-return.html" -w '%{http_code}' "$STAGING_URL/" \
	--data-urlencode "vk_test_gateway=bank" \
	--data-urlencode "order=$fail_order_field" \
	--data-urlencode "key=$fail_key_field" \
	--data-urlencode "action=cancel" \
	--data-urlencode "sig=$fail_cancel_sig")
fail_code=${fail_result%% *}
[ "$fail_code" = "200" ] || fail "بازگشت از درگاه در حالت انصراف ناموفق بود (HTTP $fail_code)."

fail_status=$(wpcli eval '$o = wc_get_order('"$fail_order_id"'); echo $o ? $o->get_status() : "missing";' | tr -d '\r\n')
[ "$fail_status" = "cancelled" ] || fail "سفارش پرداخت‌نشده باید لغو شده باشد (وضعیت: $fail_status)."
fail_paid=$(wpcli eval '$o = wc_get_order('"$fail_order_id"'); echo ( $o && $o->is_paid() ) ? "yes" : "no";' | tr -d '\r\n')
[ "$fail_paid" = "no" ] || fail "سفارش لغوشده نباید پرداخت‌شده علامت بخورد."
pass "پرداخت ناموفق (انصراف) سفارش را لغو کرد و پرداخت‌شده نشد"
