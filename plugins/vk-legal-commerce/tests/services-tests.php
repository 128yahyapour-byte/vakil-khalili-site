<?php
/**
 * Framework-free tests for signed download links, the service order status
 * machine and the request/file access rules.
 *
 * The tested classes are pure; they load without WordPress so this runner
 * works with plain `php tests/services-tests.php` in CI before a staging
 * environment exists.
 *
 * @package VKLegalCommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

require __DIR__ . '/../includes/Core/SignedUrl.php';
require __DIR__ . '/../includes/Modules/Services/Statuses.php';
require __DIR__ . '/../includes/Modules/Services/Access.php';

use VKLegalCommerce\Core\SignedUrl;
use VKLegalCommerce\Modules\Services\Access;
use VKLegalCommerce\Modules\Services\Statuses;

$failures = 0;
$checks   = 0;

function check( string $name, bool $condition ): void {
	global $failures, $checks;
	$checks++;
	if ( ! $condition ) {
		$failures++;
		echo "FAIL: {$name}\n";
	}
}

/* ---------- لینک زمان‌دار فایل ---------- */

$secret = 'test-secret|vk-legal-files';
$now    = 1_800_000_000;
$signed = SignedUrl::sign( array( 'vkdl' => 42, 'u' => 7 ), 600, $secret, $now );

// لینک تازه و دست‌نخورده برای همان کاربر معتبر است.
check( 'signed link verifies', SignedUrl::verify( $signed, $secret, $now + 10 ) );
check( 'expiry set from ttl', (int) $signed['expires'] === $now + 600 );
check( 'signature present', '' !== (string) $signed['sig'] );

// لینک منقضی رد می‌شود (دقیقاً روی مرز انقضا هم منقضی است).
check( 'expired link rejected', ! SignedUrl::verify( $signed, $secret, $now + 600 ) );
check( 'link valid one second before expiry', SignedUrl::verify( $signed, $secret, $now + 599 ) );

// دست‌کاری شناسه فایل یا کاربر لینک را باطل می‌کند.
$tampered_file        = $signed;
$tampered_file['vkdl'] = '43';
check( 'tampered file id rejected', ! SignedUrl::verify( $tampered_file, $secret, $now + 10 ) );

$tampered_user     = $signed;
$tampered_user['u'] = '8';
check( 'tampered user id rejected', ! SignedUrl::verify( $tampered_user, $secret, $now + 10 ) );

// تغییر زمان انقضا بدون امضای تازه رد می‌شود.
$tampered_expiry            = $signed;
$tampered_expiry['expires'] = (string) ( $now + 99999 );
check( 'tampered expiry rejected', ! SignedUrl::verify( $tampered_expiry, $secret, $now + 10 ) );

// راز دیگر یا امضای حذف‌شده پذیرفته نیست.
check( 'wrong secret rejected', ! SignedUrl::verify( $signed, 'other-secret', $now + 10 ) );

$no_sig = $signed;
unset( $no_sig['sig'] );
check( 'missing signature rejected', ! SignedUrl::verify( $no_sig, $secret, $now + 10 ) );

// پارامتر اضافه‌ی دست‌کاری‌شده امضا را می‌شکند.
$extra             = $signed;
$extra['extra']    = '1';
check( 'added parameter rejected', ! SignedUrl::verify( $extra, $secret, $now + 10 ) );

/* ---------- گردش وضعیت سفارش ---------- */

check( 'all statuses labelled', count( Statuses::labels() ) === 9 );
check( 'known status valid', Statuses::is_valid( Statuses::DELIVERED ) );
check( 'unknown status invalid', ! Statuses::is_valid( 'shipped' ) );

// مسیر اصلی: ثبت → برآورد/انتظار پرداخت → پرداخت → بررسی → تحویل → تأیید.
check( 'new to awaiting payment', Statuses::can_transition( Statuses::NEW_REQUEST, Statuses::AWAITING_PAYMENT ) );
check( 'new cannot jump to review', ! Statuses::can_transition( Statuses::NEW_REQUEST, Statuses::IN_REVIEW ) );
check( 'awaiting payment to paid', Statuses::can_transition( Statuses::AWAITING_PAYMENT, Statuses::PAID ) );
check( 'paid to in review', Statuses::can_transition( Statuses::PAID, Statuses::IN_REVIEW ) );
check( 'in review to awaiting info', Statuses::can_transition( Statuses::IN_REVIEW, Statuses::AWAITING_INFO ) );
check( 'awaiting info back to review', Statuses::can_transition( Statuses::AWAITING_INFO, Statuses::IN_REVIEW ) );
check( 'in review to delivered', Statuses::can_transition( Statuses::IN_REVIEW, Statuses::DELIVERED ) );
check( 'delivered to approved', Statuses::can_transition( Statuses::DELIVERED, Statuses::APPROVED ) );
check( 'delivered can return to review', Statuses::can_transition( Statuses::DELIVERED, Statuses::IN_REVIEW ) );

// وضعیت‌های پایانی بسته‌اند و انتقال نامعتبر رد می‌شود.
check( 'approved is final', array() === Statuses::transitions()[ Statuses::APPROVED ] );
check( 'cancelled is final', array() === Statuses::transitions()[ Statuses::CANCELLED ] );
check( 'approved cannot reopen', ! Statuses::can_transition( Statuses::APPROVED, Statuses::IN_REVIEW ) );
check( 'unknown transition rejected', ! Statuses::can_transition( Statuses::NEW_REQUEST, 'bogus' ) );

/* ---------- دسترسی به سفارش و فایل ---------- */

$client_caps = array( 'read', 'vk_access_portal' );
$staff_caps  = array( 'read', 'vk_access_portal', 'vk_manage_service_requests' );
$file_caps   = array( 'read', 'vk_manage_service_requests', 'vk_review_documents' );

// مالک سفارش و فایل‌هایش را می‌بیند.
check( 'owner views request', Access::can_view_request( 5, 9, 5, $client_caps ) );
check( 'owner views file', Access::can_view_file( 5, 9, 5, $client_caps ) );

// کارشناس ارجاع‌شده سفارش و فایل‌ها را می‌بیند.
check( 'assigned expert views request', Access::can_view_request( 5, 9, 9, $file_caps ) );
check( 'assigned expert views file', Access::can_view_file( 5, 9, 9, $file_caps ) );

// کاربر بیگانه (حتی با قابلیت پنل) دسترسی ندارد.
check( 'unrelated user denied request', ! Access::can_view_request( 5, 9, 11, $client_caps ) );
check( 'unrelated user denied file', ! Access::can_view_file( 5, 9, 11, $client_caps ) );

// مهمان (کاربر ۰) هیچ‌چیز نمی‌بیند، حتی اگر مالک سطر ۰ باشد.
check( 'guest denied request', ! Access::can_view_request( 5, 9, 0, $staff_caps ) );
check( 'guest denied file', ! Access::can_view_file( 5, 9, 0, $file_caps ) );

// پشتیبان با قابلیت مدیریت سفارش‌ها سفارش را می‌بیند ولی بدون قابلیت بررسی مدارک فایل را نه.
check( 'order staff views request', Access::can_view_request( 5, 9, 11, $staff_caps ) );
check( 'order staff without document cap denied file', ! Access::can_view_file( 5, 9, 11, $staff_caps ) );

// بازبین مدارک فایل را می‌بیند.
check( 'document reviewer views file', Access::can_view_file( 5, null, 11, $file_caps ) );

// سفارش بدون کارشناس: کاربر دیگر با قابلیت پشتیبانی سفارش را می‌بیند ولی فایل را فقط با قابلیت بازبینی.
check( 'unassigned request visible to staff', Access::can_view_request( 5, null, 11, $staff_caps ) );
check( 'unassigned file denied to order staff', ! Access::can_view_file( 5, null, 11, $staff_caps ) );

echo "\n{$checks} بررسی، {$failures} شکست\n";
exit( $failures > 0 ? 1 : 0 );
