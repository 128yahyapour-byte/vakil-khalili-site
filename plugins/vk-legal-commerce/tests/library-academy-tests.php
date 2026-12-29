<?php
/**
 * Framework-free tests for library/academy rules: license activation, buyer-only
 * access, signed file links, quiz grading (answers stripped), progress and
 * certificate eligibility.
 *
 * The tested classes are pure and load without WordPress, so this runner works
 * with plain `php tests/library-academy-tests.php` in CI.
 *
 * @package VKLegalCommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

require __DIR__ . '/../includes/Core/SignedUrl.php';
require __DIR__ . '/../includes/Modules/Library/LicenseRules.php';
require __DIR__ . '/../includes/Modules/Library/AccessRules.php';
require __DIR__ . '/../includes/Modules/Library/AcademyRules.php';

use VKLegalCommerce\Core\SignedUrl;
use VKLegalCommerce\Modules\Library\AccessRules;
use VKLegalCommerce\Modules\Library\AcademyRules;
use VKLegalCommerce\Modules\Library\LicenseRules;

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

/* ---------- کلید لایسنس ---------- */

$key = LicenseRules::generate_key();
check( 'license key format', (bool) preg_match( '/^VK(-[A-Z2-9]{4}){4}$/', $key ) );
check( 'generated key is valid format', LicenseRules::is_valid_format( $key ) );
check( 'lowercase key normalizes', LicenseRules::is_valid_format( strtolower( str_replace( '-', ' ', $key ) ) ) );
check( 'invalid prefix rejected', ! LicenseRules::is_valid_format( 'AB-1234-1234-1234-1234' ) );
check( 'short key rejected', ! LicenseRules::is_valid_format( 'VK-1234' ) );
check( 'hash is sha256 hex', (bool) preg_match( '/^[a-f0-9]{64}$/', LicenseRules::hash( $key ) ) );
check( 'hash ignores dashes and case', LicenseRules::hash( $key ) === LicenseRules::hash( strtolower( str_replace( '-', '', $key ) ) ) );
check( 'hint hides the key body', str_contains( LicenseRules::hint( $key ), '••••' ) && ! str_contains( LicenseRules::hint( $key ), substr( LicenseRules::normalize( $key ), 4, 8 ) ) );
check( 'two generated keys differ', LicenseRules::generate_key() !== LicenseRules::generate_key() );

/* ---------- فعال‌سازی لایسنس ---------- */

$pending_unbound = array( 'status' => 'pending', 'user_id' => 0, 'revoked_at' => null );
$pending_bound   = array( 'status' => 'pending', 'user_id' => 9, 'revoked_at' => null );
$active_owner    = array( 'status' => 'active', 'user_id' => 7, 'revoked_at' => null );
$active_other    = array( 'status' => 'active', 'user_id' => 9, 'revoked_at' => null );
$revoked         = array( 'status' => 'revoked', 'user_id' => 7, 'revoked_at' => '2026-12-01 00:00:00' );
$active_revoked  = array( 'status' => 'active', 'user_id' => 7, 'revoked_at' => '2026-12-01 00:00:00' );

check( 'pending unbound key activates for a user', LicenseRules::can_activate( $pending_unbound, 7 ) );
check( 'pending key bound to another user is denied', ! LicenseRules::can_activate( $pending_bound, 7 ) );
check( 'active key of same user is idempotent', LicenseRules::can_activate( $active_owner, 7 ) );
check( 'active key of another user is denied', ! LicenseRules::can_activate( $active_other, 7 ) );
check( 'revoked key is denied', ! LicenseRules::can_activate( $revoked, 7 ) );
check( 'revoked_at blocks activation', ! LicenseRules::can_activate( $active_revoked, 7 ) );
check( 'guest cannot activate a key', ! LicenseRules::can_activate( $pending_unbound, 0 ) );
check( 'missing license denied', ! LicenseRules::can_activate( null, 7 ) );
check( 'license active only for its owner', LicenseRules::is_active_for( $active_owner, 7 ) );
check( 'pending license is not active', ! LicenseRules::is_active_for( $pending_unbound, 7 ) );
check( 'other user cannot use active license', ! LicenseRules::is_active_for( $active_other, 7 ) );
check( 'revoked_at breaks active license', ! LicenseRules::is_active_for( $active_revoked, 7 ) );

/* ---------- دسترسی فقط برای خریدار ---------- */

$entitlement_owner = array( 'user_id' => 7, 'status' => 'active', 'revoked_at' => null );
$entitlement_new   = array( 'user_id' => 7, 'status' => 'revoked', 'revoked_at' => '2026-12-01 00:00:00' );
$entitlement_other = array( 'user_id' => 9, 'status' => 'active', 'revoked_at' => null );

check( 'owner can access library item', AccessRules::can_access_item( $entitlement_owner, 7 ) );
check( 'other user denied library item', ! AccessRules::can_access_item( $entitlement_owner, 8 ) );
check( 'revoked entitlement denied', ! AccessRules::can_access_item( $entitlement_new, 7 ) );
check( 'guest denied library item', ! AccessRules::can_access_item( $entitlement_owner, 0 ) );
check( 'missing entitlement denied', ! AccessRules::can_access_item( null, 7 ) );
check( 'download link works for purchaser', AccessRules::can_use_download_link( $entitlement_owner, 7, 7 ) );
check( 'download link issued to another user denied', ! AccessRules::can_use_download_link( $entitlement_owner, 7, 8 ) );
check( 'download link for another viewer denied', ! AccessRules::can_use_download_link( $entitlement_other, 7, 7 ) );
check( 'revoked buyer cannot download', ! AccessRules::can_use_download_link( $entitlement_new, 7, 7 ) );
check( 'guest cannot use download link', ! AccessRules::can_use_download_link( $entitlement_owner, 0, 0 ) );
check( 'entitled buyer can open course lesson', AccessRules::can_view_lesson( $entitlement_owner, 7, 12, 12 ) );
check( 'lesson of another course denied', ! AccessRules::can_view_lesson( $entitlement_owner, 7, 15, 12 ) );
check( 'non-buyer cannot open lesson', ! AccessRules::can_view_lesson( $entitlement_owner, 8, 12, 12 ) );

/* ---------- لینک امضاشده‌ی محافظت‌شده ---------- */

$secret = 'test-secret|vk-legal-library';
$now    = 1_800_000_000;
$signed = SignedUrl::sign( array( 'vkl' => 12, 'kind' => 'item', 'u' => 7 ), 600, $secret, $now );

check( 'library signed link verifies', SignedUrl::verify( $signed, $secret, $now + 10 ) );
check( 'library link expired', ! SignedUrl::verify( $signed, $secret, $now + 600 ) );
$tampered_id       = $signed;
$tampered_id['vkl'] = '13';
check( 'tampered library item rejected', ! SignedUrl::verify( $tampered_id, $secret, $now + 10 ) );
$tampered_user     = $signed;
$tampered_user['u'] = '8';
check( 'tampered library user rejected', ! SignedUrl::verify( $tampered_user, $secret, $now + 10 ) );
$tampered_kind      = $signed;
$tampered_kind['kind'] = 'video';
check( 'tampered lesson kind rejected', ! SignedUrl::verify( $tampered_kind, $secret, $now + 10 ) );
check( 'library link wrong secret rejected', ! SignedUrl::verify( $signed, 'other-secret', $now + 10 ) );

/* ---------- آزمون درس: پاک‌سازی، حذف پاسخ درست و نمره ---------- */

$raw_questions = array(
	array( 'id' => 'q1', 'prompt' => 'پرسش یک', 'options' => array( 'الف', 'ب', 'ج' ), 'correct' => 1 ),
	array( 'id' => 'q2', 'prompt' => 'گزینه کم', 'options' => array( 'تنها' ), 'correct' => 0 ),
	array( 'id' => 'q3', 'prompt' => '', 'options' => array( 'الف', 'ب' ), 'correct' => 0 ),
	array( 'id' => 'q4', 'prompt' => 'ایندکس بیرون', 'options' => array( 'الف', 'ب' ), 'correct' => 5 ),
	array( 'id' => 'q1', 'prompt' => 'شناسه تکراری', 'options' => array( 'الف', 'ب' ), 'correct' => 0 ),
);
$questions = AcademyRules::sanitize_questions( $raw_questions );
check( 'only well-formed quiz question kept', count( $questions ) === 1 );
check( 'quiz question has correct index server-side', (int) $questions[0]['correct'] === 1 );

$public = AcademyRules::public_questions( $questions );
check( 'public quiz hides correct index', ! array_key_exists( 'correct', $public[0] ) );
check( 'public quiz keeps options', count( $public[0]['options'] ) === 3 );

$q_two = array(
	array( 'id' => 'a', 'prompt' => 'اول', 'options' => array( '۱', '۲' ), 'correct' => 1 ),
	array( 'id' => 'b', 'prompt' => 'دوم', 'options' => array( '۱', '۲' ), 'correct' => 0 ),
);
$all_right = AcademyRules::grade_quiz( $q_two, array( 'a' => 1, 'b' => 0 ) );
check( 'full correct quiz scores 100', 100 === $all_right['score'] && $all_right['passed'] && 2 === $all_right['correct'] );
$half = AcademyRules::grade_quiz( $q_two, array( 'a' => 0, 'b' => 0 ) );
check( 'half correct quiz is 50 and not passed', 50 === $half['score'] && ! $half['passed'] );
$missing = AcademyRules::grade_quiz( $q_two, array( 'a' => 9 ) );
check( 'out-of-range and missing answers count wrong', 0 === $missing['score'] && ! $missing['passed'] );
$custom = AcademyRules::grade_quiz( $q_two, array( 'a' => 0, 'b' => 0 ), 40 );
check( 'custom pass score honoured', $custom['passed'] );
$empty = AcademyRules::grade_quiz( array(), array() );
check( 'empty quiz is not passed', 0 === $empty['total'] && ! $empty['passed'] );
check( 'passed boundary at 70', AcademyRules::passed( 70 ) && ! AcademyRules::passed( 69 ) );
check( 'pass score clamped', AcademyRules::passed( 100, 150 ) && ! AcademyRules::passed( 99, 120 ) );

/* ---------- پیشرفت و گواهی پایان دوره ---------- */

check( 'progress empty course is zero', 0 === AcademyRules::progress_percent( 0, 0 ) );
check( 'progress one of four is 25', 25 === AcademyRules::progress_percent( 1, 4 ) );
check( 'progress all lessons is 100', 100 === AcademyRules::progress_percent( 4, 4 ) );
check( 'progress clamps above 100', 100 === AcademyRules::progress_percent( 5, 4 ) );
check( 'progress never negative', 0 === AcademyRules::progress_percent( -2, 4 ) );

check( 'empty course never complete', ! AcademyRules::course_complete( 0, 0, 0, 0 ) );
check( 'partially completed course incomplete', ! AcademyRules::course_complete( 3, 2, 1, 1 ) );
check( 'missing quiz pass blocks completion', ! AcademyRules::course_complete( 3, 3, 1, 0 ) );
check( 'all lessons and quizzes complete', AcademyRules::course_complete( 3, 3, 1, 1 ) );
check( 'course without quiz completes on lessons', AcademyRules::course_complete( 2, 2, 0, 0 ) );

$code = AcademyRules::certificate_code( 7, 12, 1_700_000_000 );
check( 'certificate code format', (bool) preg_match( '/^VK-CERT-2023-7-12-[A-Z2-9]{6}$/', $code ) );
check( 'certificate codes are unique enough', AcademyRules::certificate_code( 7, 12 ) !== AcademyRules::certificate_code( 7, 12 ) );

echo "\n{$checks} بررسی، {$failures} شکست\n";
exit( $failures > 0 ? 1 : 0 );
