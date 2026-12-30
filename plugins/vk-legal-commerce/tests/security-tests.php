<?php
/**
 * 27 acceptance tests for security controls, payments, downloads, contract
 * builder, service orders, consultation booking, courses and the release gate.
 *
 * Framework-free: the tested rule classes load without WordPress so this
 * suite runs with plain `php tests/security-tests.php` in CI and gates
 * publishing to the main domain.
 *
 * @package VKLegalCommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

require __DIR__ . '/../includes/Core/Ownership.php';
require __DIR__ . '/../includes/Core/ModuleInterface.php';
require __DIR__ . '/../includes/Core/Roles.php';
require __DIR__ . '/../includes/Core/LoginLimiter.php';
require __DIR__ . '/../includes/Core/AuditLog.php';
require __DIR__ . '/../includes/Core/SignedUrl.php';
require __DIR__ . '/../includes/Core/PaymentRules.php';
require __DIR__ . '/../includes/Modules/Portal/OrgRules.php';
require __DIR__ . '/../includes/Modules/Services/Statuses.php';
require __DIR__ . '/../includes/Modules/Services/Access.php';
require __DIR__ . '/../includes/Modules/Consultations/Jalali.php';
require __DIR__ . '/../includes/Modules/Consultations/Holidays.php';
require __DIR__ . '/../includes/Modules/Consultations/Slots.php';
require __DIR__ . '/../includes/Modules/Consultations/Types.php';
require __DIR__ . '/../includes/Modules/Consultations/Statuses.php';
require __DIR__ . '/../includes/Modules/Consultations/Access.php';
require __DIR__ . '/../includes/Modules/Consultations/Reminders.php';
require __DIR__ . '/../includes/Modules/Contracts/TemplateSchema.php';
require __DIR__ . '/../includes/Modules/Contracts/DocumentCode.php';
require __DIR__ . '/../includes/Modules/Contracts/ContractAccess.php';
require __DIR__ . '/../includes/Modules/Contracts/Exporter.php';
require __DIR__ . '/../includes/Modules/Library/LicenseRules.php';
require __DIR__ . '/../includes/Modules/Library/AccessRules.php';
require __DIR__ . '/../includes/Modules/Library/AcademyRules.php';
require __DIR__ . '/../includes/Modules/Security/SecurityModule.php';

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\LoginLimiter;
use VKLegalCommerce\Core\Ownership;
use VKLegalCommerce\Core\PaymentRules;
use VKLegalCommerce\Core\Roles;
use VKLegalCommerce\Core\SignedUrl;
use VKLegalCommerce\Modules\Consultations\Access as ConsultAccess;
use VKLegalCommerce\Modules\Consultations\Holidays;
use VKLegalCommerce\Modules\Consultations\Jalali;
use VKLegalCommerce\Modules\Consultations\Reminders;
use VKLegalCommerce\Modules\Consultations\Slots;
use VKLegalCommerce\Modules\Consultations\Statuses as ConsultStatuses;
use VKLegalCommerce\Modules\Consultations\Types as ConsultTypes;
use VKLegalCommerce\Modules\Contracts\ContractAccess;
use VKLegalCommerce\Modules\Contracts\DocumentCode;
use VKLegalCommerce\Modules\Contracts\Exporter;
use VKLegalCommerce\Modules\Contracts\TemplateSchema;
use VKLegalCommerce\Modules\Library\AccessRules;
use VKLegalCommerce\Modules\Library\AcademyRules;
use VKLegalCommerce\Modules\Library\LicenseRules;
use VKLegalCommerce\Modules\Portal\OrgRules;
use VKLegalCommerce\Modules\Security\SecurityModule;
use VKLegalCommerce\Modules\Services\Access as ServiceAccess;
use VKLegalCommerce\Modules\Services\Statuses as ServiceStatuses;

$cases       = 0;
$failed      = 0;
$current_id  = '';
$current_err = 0;
$checks      = 0;

/**
 * Assertion inside a test case.
 *
 * @param string $name      Assertion name.
 * @param bool   $condition Result.
 * @return void
 */
function t_check( string $name, bool $condition ): void {
	global $current_id, $current_err, $checks;
	$checks++;
	if ( ! $condition ) {
		$current_err++;
		echo "    FAIL {$current_id}: {$name}\n";
	}
}

/**
 * Run one numbered acceptance test.
 *
 * @param string   $id    Test id (T01 … T27).
 * @param string   $title Short title.
 * @param callable $fn    Test body.
 * @return void
 */
function test_case( string $id, string $title, callable $fn ): void {
	global $cases, $failed, $current_id, $current_err;
	$cases++;
	$current_id  = $id;
	$current_err = 0;
	$fn();
	if ( $current_err > 0 ) {
		$failed++;
		echo "{$id} {$title} ... FAIL ({$current_err})\n";
	} else {
		echo "{$id} {$title} ... OK\n";
	}
}

/**
 * Read a repo file for the artifact checks.
 *
 * @param string $relative Path from repository root.
 * @return string Empty string when missing.
 */
function repo_file( string $relative ): string {
	$path = dirname( __DIR__, 3 ) . '/' . ltrim( $relative, '/' );

	return is_file( $path ) ? (string) file_get_contents( $path ) : '';
}

$repo_root = dirname( __DIR__, 3 );

/* T01 */
test_case(
	'T01',
	'نقش‌ها: تعریف شش نقش سفارشی با نام و قابلیت پایه',
	function () use ( $repo_root ) {
		$defs = Roles::definitions();
		t_check( 'six roles defined', 6 === count( $defs ) );
		foreach ( array( 'vk_client', 'vk_org_manager', 'vk_support', 'vk_reviewer', 'vk_legal_expert', 'vk_admin' ) as $slug ) {
			t_check( "role {$slug} defined", isset( $defs[ $slug ] ) );
			t_check( "role {$slug} has label", isset( $defs[ $slug ]['name'] ) && '' !== trim( (string) $defs[ $slug ]['name'] ) );
			t_check( "role {$slug} can read", ! empty( $defs[ $slug ]['caps']['read'] ) );
		}
		$admin_caps = array_keys( array_filter( $defs['vk_admin']['caps'] ) );
		foreach ( Roles::custom_caps() as $cap ) {
			t_check( "admin holds {$cap}", in_array( $cap, $admin_caps, true ) );
		}
		t_check( 'role definitions file exists', '' !== repo_file( 'plugins/vk-legal-commerce/includes/Core/Roles.php' ) );
	}
);

/* T02 */
test_case(
	'T02',
	'نقش‌ها: تفکیک وظایف بین مشتری، پشتیبان، بازبین، کارشناس و مدیر',
	function () {
		$defs = Roles::definitions();
		$has  = static function ( string $role, string $cap ) use ( $defs ): bool {
			return ! empty( $defs[ $role ]['caps'][ $cap ] );
		};

		t_check( 'client has portal access', $has( 'vk_client', 'vk_access_portal' ) );
		t_check( 'client cannot manage requests', ! $has( 'vk_client', 'vk_manage_service_requests' ) );
		t_check( 'client cannot review documents', ! $has( 'vk_client', 'vk_review_documents' ) );
		t_check( 'client is not admin', ! $has( 'vk_client', 'manage_options' ) );

		t_check( 'org manager manages organization', $has( 'vk_org_manager', 'vk_manage_organization' ) );
		t_check( 'org manager cannot manage requests', ! $has( 'vk_org_manager', 'vk_manage_service_requests' ) );

		t_check( 'support manages requests', $has( 'vk_support', 'vk_manage_service_requests' ) );
		t_check( 'support cannot review documents', ! $has( 'vk_support', 'vk_review_documents' ) );
		t_check( 'support is not admin', ! $has( 'vk_support', 'manage_options' ) );

		t_check( 'reviewer reviews documents', $has( 'vk_reviewer', 'vk_review_documents' ) );
		t_check( 'reviewer manages catalog', $has( 'vk_reviewer', 'vk_manage_catalog' ) );
		t_check( 'reviewer cannot manage requests', ! $has( 'vk_reviewer', 'vk_manage_service_requests' ) );

		t_check( 'legal expert approves content', $has( 'vk_legal_expert', 'vk_approve_legal_content' ) );
		t_check( 'legal expert cannot manage requests', ! $has( 'vk_legal_expert', 'vk_manage_service_requests' ) );

		t_check( 'admin has manage_options', $has( 'vk_admin', 'manage_options' ) );
		t_check( 'admin manages requests', $has( 'vk_admin', 'vk_manage_service_requests' ) );

		foreach ( array( 'vk_client', 'vk_org_manager', 'vk_support', 'vk_reviewer', 'vk_legal_expert' ) as $role ) {
			t_check( "only admin has manage_options ({$role})", ! $has( $role, 'manage_options' ) );
		}
	}
);

/* T03 */
test_case(
	'T03',
	'مالکیت: مالک، کاربر بیگانه، کارمند مجاز و مهمان',
	function () {
		$client = array( 'read', 'vk_access_portal' );
		$staff  = array( 'read', 'vk_manage_service_requests' );
		$none   = array();

		t_check( 'owner sees own row', Ownership::evaluate( 5, 5, null, $none, $client, '' ) );
		t_check( 'stranger denied', ! Ownership::evaluate( 5, 9, null, $none, $client, '' ) );
		t_check( 'staff with right cap sees row', Ownership::evaluate( 5, 9, null, $none, $staff, 'vk_manage_service_requests' ) );
		t_check( 'staff with other cap denied', ! Ownership::evaluate( 5, 9, null, $none, $staff, 'vk_review_documents' ) );
		t_check( 'guest denied own-looking row', ! Ownership::evaluate( 5, 0, null, $none, $client, '' ) );
		t_check( 'guest with staff cap denied', ! Ownership::evaluate( 5, 0, null, $none, $staff, 'vk_manage_service_requests' ) );
		t_check( 'staff capability map for files', 'vk_review_documents' === Ownership::staff_cap( 'files' ) );
		t_check( 'unknown resource type has no staff cap', '' === Ownership::staff_cap( 'unknown' ) );
	}
);

/* T04 */
test_case(
	'T04',
	'مالکیت سازمانی: عضو سازمان، سازمان دیگر و قاعده‌های نقش سازمان',
	function () {
		$caps = array( 'read', 'vk_access_portal' );
		t_check( 'org member sees org row', Ownership::evaluate( 5, 9, 7, array( 7, 12 ), $caps, '' ) );
		t_check( 'other org denied', ! Ownership::evaluate( 5, 9, 3, array( 7, 12 ), $caps, '' ) );
		t_check( 'personal row needs ownership', ! Ownership::evaluate( 5, 9, null, array( 7 ), $caps, '' ) );
		t_check( 'guest never sees org row', ! Ownership::evaluate( 5, 0, 7, array( 7 ), $caps, '' ) );

		t_check( 'org owner manages', OrgRules::can_manage( 'owner' ) );
		t_check( 'org manager manages', OrgRules::can_manage( 'manager' ) );
		t_check( 'org member cannot manage', ! OrgRules::can_manage( 'member' ) );
		t_check( 'owner cannot change own role', ! OrgRules::can_change_role( 'owner', 'owner', true ) );
		t_check( 'manager cannot touch owner', ! OrgRules::can_change_role( 'manager', 'owner', false ) );
		t_check( 'owner cannot be removed', ! OrgRules::can_remove( 'owner', 'owner', false ) );
	}
);

/* T05 */
test_case(
	'T05',
	'محدودیت ورود: قفل پس از پنج تلاش ناموفق در پنجره‌ی مجاز',
	function () {
		$now      = 1_800_000_000;
		$attempts = array();

		for ( $i = 1; $i <= 4; $i++ ) {
			$attempts = LoginLimiter::record_failure( $attempts, $now - 50 + $i, 900, 5, 900 );
			t_check( "not locked after {$i} failures", ! LoginLimiter::is_locked( $attempts, $now, 5, 900, 900 ) );
		}

		$attempts = LoginLimiter::record_failure( $attempts, $now, 900, 5, 900 );
		t_check( 'locked after fifth failure', LoginLimiter::is_locked( $attempts, $now, 5, 900, 900 ) );
		t_check( 'remaining time positive', LoginLimiter::remaining( $attempts, $now, 5, 900, 900 ) > 0 );
		t_check( 'empty attempts never locked', ! LoginLimiter::is_locked( array(), $now, 5, 900, 900 ) );
		t_check( 'limiter defaults are five attempts', 5 === LoginLimiter::MAX_ATTEMPTS );
	}
);

/* T06 */
test_case(
	'T06',
	'محدودیت ورود: پایان قفل، حذف تلاش‌های قدیمی و عدم تمدید قفل',
	function () {
		$base = 1_800_000_000;
		$last = $base + 100;
		$list = array( $last - 400, $last - 300, $last - 200, $last - 100, $last );

		t_check( 'locked at last failure', LoginLimiter::is_locked( $list, $last, 5, 900, 900 ) );
		t_check( 'still locked one second before expiry', LoginLimiter::is_locked( $list, $last + 899, 5, 900, 900 ) );
		t_check( 'unlocked at expiry', ! LoginLimiter::is_locked( $list, $last + 900, 5, 900, 900 ) );
		t_check( 'remaining is zero after expiry', 0 === LoginLimiter::remaining( $list, $last + 900, 5, 900, 900 ) );

		$while_locked = LoginLimiter::record_failure( $list, $last + 200, 900, 5, 900 );
		t_check( 'attempt while locked does not extend list', count( $while_locked ) === 5 && max( $while_locked ) === $last );
		t_check( 'lock still ends at original time', ! LoginLimiter::is_locked( $while_locked, $last + 900, 5, 900, 900 ) );

		$old = array( $base - 1000, $base - 950, $base - 920 );
		t_check( 'old failures outside window ignored', ! LoginLimiter::is_locked( $old, $base, 5, 900, 900 ) );
		t_check( 'normalize prunes expired', array() === LoginLimiter::normalize( $old, $base, 900 ) );
	}
);

/* T07 */
test_case(
	'T07',
	'محدودیت ورود: کلید هش‌شده بدون نام کاربری و اتصال به IP و اتصال هوک‌ها',
	function () {
		$key = LoginLimiter::key( 'Ali.Rezaei', '203.0.113.7' );

		t_check( 'key is 32 hex chars', 1 === preg_match( '/^[a-f0-9]{32}$/', $key ) );
		t_check( 'key ignores case and spaces', LoginLimiter::key( '  ali.rezaei ', '203.0.113.7' ) === $key );
		t_check( 'key differs by ip', LoginLimiter::key( 'Ali.Rezaei', '203.0.113.8' ) !== $key );
		t_check( 'key differs by login', LoginLimiter::key( 'other', '203.0.113.7' ) !== $key );
		t_check( 'key hides raw login', false === strpos( $key, 'ali' ) );

		t_check( 'security module checks lockout', method_exists( SecurityModule::class, 'check_lockout' ) );
		t_check( 'security module records failures', method_exists( SecurityModule::class, 'record_failure' ) );
		t_check( 'security module clears failures', method_exists( SecurityModule::class, 'clear_attempts' ) );
		t_check( 'lockout message present', false !== strpos( SecurityModule::LOCKED_MESSAGE, 'ناموفق' ) );
	}
);

/* T08 */
test_case(
	'T08',
	'لینک دانلود زمان‌دار: امضا معتبر است و دقیقاً روی انقضا باطل می‌شود',
	function () {
		$secret = 'test-secret|vk-legal-files';
		$now    = 1_800_000_000;
		$signed = SignedUrl::sign( array( 'vkdl' => 42, 'u' => 7 ), 600, $secret, $now );

		t_check( 'fresh link verifies', SignedUrl::verify( $signed, $secret, $now + 10 ) );
		t_check( 'expiry set from ttl', (int) $signed['expires'] === $now + 600 );
		t_check( 'signature present', '' !== (string) $signed['sig'] );
		t_check( 'valid one second before expiry', SignedUrl::verify( $signed, $secret, $now + 599 ) );
		t_check( 'expired exactly at expiry', ! SignedUrl::verify( $signed, $secret, $now + 600 ) );
		t_check( 'expired after expiry', ! SignedUrl::verify( $signed, $secret, $now + 601 ) );
	}
);

/* T09 */
test_case(
	'T09',
	'لینک دانلود زمان‌دار: دست‌کاری شناسه، کاربر، انقضا و پارامتر اضافه رد می‌شود',
	function () {
		$secret = 'test-secret|vk-legal-files';
		$now    = 1_800_000_000;
		$signed = SignedUrl::sign( array( 'vkdl' => 42, 'u' => 7 ), 600, $secret, $now );

		$tampered = $signed;
		$tampered['vkdl'] = '43';
		t_check( 'tampered file id rejected', ! SignedUrl::verify( $tampered, $secret, $now + 10 ) );

		$tampered = $signed;
		$tampered['u'] = '8';
		t_check( 'tampered user rejected', ! SignedUrl::verify( $tampered, $secret, $now + 10 ) );

		$tampered = $signed;
		$tampered['expires'] = (string) ( $now + 99999 );
		t_check( 'tampered expiry rejected', ! SignedUrl::verify( $tampered, $secret, $now + 10 ) );

		$tampered = $signed;
		$tampered['extra'] = '1';
		t_check( 'added parameter rejected', ! SignedUrl::verify( $tampered, $secret, $now + 10 ) );

		t_check( 'wrong secret rejected', ! SignedUrl::verify( $signed, 'other-secret', $now + 10 ) );

		$no_sig = $signed;
		unset( $no_sig['sig'] );
		t_check( 'missing signature rejected', ! SignedUrl::verify( $no_sig, $secret, $now + 10 ) );
	}
);

/* T10 */
test_case(
	'T10',
	'لاگ رویداد: رمز، توکن و کلید پوشانده و متن بلند کوتاه می‌شود',
	function () {
		$long = str_repeat( 'ب', 400 );
		$raw  = array(
			'password'      => 'p@ssw0rd',
			'order_key'     => 'wc_order_secret',
			'attempts'      => 5,
			'amount'        => 1000,
			'note'          => $long,
			'nested'        => array(
				'license_key' => 'VK-AAAA-BBBB-CCCC-DDDD',
				'safe'        => 'ok',
			),
			'bearer_token'  => 'abc123',
			'object_sample' => new stdClass(),
		);

		$clean = AuditLog::redact_meta( $raw );

		t_check( 'password redacted', '[redacted]' === $clean['password'] );
		t_check( 'order key redacted', '[redacted]' === $clean['order_key'] );
		t_check( 'token redacted', '[redacted]' === $clean['bearer_token'] );
		t_check( 'nested license key redacted', '[redacted]' === $clean['nested']['license_key'] );
		t_check( 'nested safe value kept', 'ok' === $clean['nested']['safe'] );
		t_check( 'safe integer kept', 1000 === $clean['amount'] && 5 === $clean['attempts'] );
		$note_len = function_exists( 'mb_strlen' ) ? mb_strlen( $clean['note'] ) : strlen( $clean['note'] );
		t_check( 'long text truncated', $note_len <= 301 );
		t_check( 'no raw secret in encoded meta', false === strpos( (string) json_encode( $clean, JSON_UNESCAPED_UNICODE ), 'p@ssw0rd' ) );
		t_check( 'objects summarised', '[object]' === $clean['object_sample'] );

		$big = array();
		for ( $i = 0; $i < 60; $i++ ) {
			$big[ 'k' . $i ] = $i;
		}
		$capped = AuditLog::redact_meta( $big );
		t_check( 'meta size capped', ! empty( $capped['_truncated'] ) );
	}
);

/* T11 */
test_case(
	'T11',
	'بکاپ و تست بازیابی: اسکریپت چرخشی، بکاپ اتمیک و تست بازیابی واقعی',
	function () use ( $repo_root ) {
		$backup  = repo_file( 'staging/backup/backup.sh' );
		$restore = repo_file( 'staging/scripts/restore-test.sh' );
		$compose = repo_file( 'staging/docker-compose.yml' );

		t_check( 'backup script exists', '' !== $backup );
		t_check( 'consistent dump flag', false !== strpos( $backup, '--single-transaction' ) );
		t_check( 'atomic backup files', false !== strpos( $backup, '.part' ) && false !== strpos( $backup, 'mv ' ) );
		t_check( 'backup retention kept', false !== strpos( $backup, 'BACKUP_KEEP' ) );
		t_check( 'db and files archived', false !== strpos( $backup, 'mysqldump' ) && false !== strpos( $backup, 'tar ' ) );

		t_check( 'restore script exists', '' !== $restore );
		t_check( 'restore uses a temporary database', false !== strpos( $restore, 'CREATE DATABASE' ) && false !== strpos( $restore, 'DROP DATABASE' ) );
		t_check( 'restore verifies orders table', false !== strpos( $restore, 'wc_orders' ) );
		t_check( 'restore extracts files', false !== strpos( $restore, 'tar -xzf' ) || false !== strpos( $restore, 'tar xzf' ) );

		t_check( 'backup service defined', false !== strpos( $compose, 'backup:' ) && false !== strpos( $compose, 'BACKUP_INTERVAL_SECONDS' ) );
		t_check( 'backups volume defined', false !== strpos( $compose, 'backups:/backups' ) );
	}
);

/* T12 */
test_case(
	'T12',
	'پرداخت موفق: سفارش خدمات با وضعیت پرداخت‌شده و پردازش‌شده تأیید می‌شود',
	function () {
		$caps = array( 'read', 'vk_access_portal' );

		t_check( 'processing confirms payment', PaymentRules::confirms( 'processing' ) );
		t_check( 'completed confirms payment', PaymentRules::confirms( 'completed' ) );
		t_check( 'prefixed wc-completed confirms payment', PaymentRules::confirms( 'wc-completed' ) );
		t_check( 'awaiting_payment + processing allowed', PaymentRules::allows_confirmation( ServiceStatuses::AWAITING_PAYMENT, array( ServiceStatuses::AWAITING_PAYMENT, ServiceStatuses::PAID ), 'processing' ) );
		t_check( 'awaiting_payment to paid transition', ServiceStatuses::can_transition( ServiceStatuses::AWAITING_PAYMENT, ServiceStatuses::PAID ) );
		t_check( 'paid request visible to owner', ServiceAccess::can_view_request( 5, 9, 5, $caps ) );
	}
);

/* T13 */
test_case(
	'T13',
	'پرداخت ناموفق: سفارش ناموفق یا لغوشده پرداخت را تأیید نمی‌کند',
	function () {
		foreach ( array( 'failed', 'cancelled', 'pending', 'on-hold', 'refunded', 'draft', '' ) as $status ) {
			t_check( "status '{$status}' does not confirm", ! PaymentRules::confirms( $status ) );
		}
		t_check( 'failed order does not confirm awaiting request', ! PaymentRules::allows_confirmation( ServiceStatuses::AWAITING_PAYMENT, array( ServiceStatuses::AWAITING_PAYMENT, ServiceStatuses::PAID ), 'failed' ) );
		t_check( 'paid request not confirmed by failed order', ! PaymentRules::allows_confirmation( ServiceStatuses::PAID, array( ServiceStatuses::AWAITING_PAYMENT, ServiceStatuses::PAID ), 'failed' ) );
		t_check( 'awaiting payment can be cancelled', ServiceStatuses::can_transition( ServiceStatuses::AWAITING_PAYMENT, ServiceStatuses::CANCELLED ) );
		t_check( 'unpaid request cannot jump to delivered', ! ServiceStatuses::can_transition( ServiceStatuses::AWAITING_PAYMENT, ServiceStatuses::DELIVERED ) );
		t_check( 'cancelled is final', ! ServiceStatuses::can_transition( ServiceStatuses::CANCELLED, ServiceStatuses::PAID ) );
	}
);

/* T14 */
test_case(
	'T14',
	'پرداخت موفق: لایسنس و دسترسی خریدار پس از پرداخت فعال می‌شود',
	function () {
		$pending = array( 'status' => 'pending', 'user_id' => 0, 'revoked_at' => null );
		$active  = array( 'status' => 'active', 'user_id' => 7, 'revoked_at' => null );
		$ent     = array( 'user_id' => 7, 'status' => 'active', 'revoked_at' => null );

		t_check( 'unbound pending key activates', LicenseRules::can_activate( $pending, 7 ) );
		t_check( 'active key is idempotent for owner', LicenseRules::can_activate( $active, 7 ) );
		t_check( 'active license belongs to purchaser', LicenseRules::is_active_for( $active, 7 ) );
		t_check( 'entitlement grants item access', AccessRules::can_access_item( $ent, 7 ) );
		t_check( 'entitlement grants lesson access', AccessRules::can_view_lesson( $ent, 7, 12, 12 ) );
	}
);

/* T15 */
test_case(
	'T15',
	'پرداخت ناموفق: لایسنس پرداخت‌نشده و مهمان دسترسی نمی‌گیرد',
	function () {
		$pending_other = array( 'status' => 'pending', 'user_id' => 9, 'revoked_at' => null );
		$revoked       = array( 'status' => 'revoked', 'user_id' => 7, 'revoked_at' => '2026-12-01 00:00:00' );
		$active_bad    = array( 'status' => 'active', 'user_id' => 7, 'revoked_at' => '2026-12-01 00:00:00' );
		$revoked_ent   = array( 'user_id' => 7, 'status' => 'active', 'revoked_at' => '2026-12-01 00:00:00' );

		t_check( 'guest cannot activate key', ! LicenseRules::can_activate( array( 'status' => 'pending', 'user_id' => 0, 'revoked_at' => null ), 0 ) );
		t_check( 'key bound to other user denied', ! LicenseRules::can_activate( $pending_other, 7 ) );
		t_check( 'revoked key cannot activate', ! LicenseRules::can_activate( $revoked, 7 ) );
		t_check( 'revoked_at breaks active license', ! LicenseRules::is_active_for( $active_bad, 7 ) );
		t_check( 'revoked entitlement denied', ! AccessRules::can_access_item( $revoked_ent, 7 ) );
		t_check( 'missing entitlement denied', ! AccessRules::can_access_item( null, 7 ) );
		t_check( 'guest denied item', ! AccessRules::can_access_item( array( 'user_id' => 0, 'status' => 'active', 'revoked_at' => null ), 0 ) );
	}
);

/* T16 */
test_case(
	'T16',
	'دانلود غیرمجاز: لینک خریدار برای کاربر دیگر یا مهمان کار نمی‌کند',
	function () {
		$ent = array( 'user_id' => 7, 'status' => 'active', 'revoked_at' => null );

		t_check( 'purchaser can download', AccessRules::can_use_download_link( $ent, 7, 7 ) );
		t_check( 'another logged-in user denied', ! AccessRules::can_use_download_link( $ent, 8, 7 ) );
		t_check( 'link issued to another user denied', ! AccessRules::can_use_download_link( $ent, 7, 8 ) );
		t_check( 'guest viewer denied', ! AccessRules::can_use_download_link( $ent, 0, 7 ) );
		t_check( 'guest link denied', ! AccessRules::can_use_download_link( $ent, 0, 0 ) );
		t_check( 'different buyer entitlement denied', ! AccessRules::can_use_download_link( array( 'user_id' => 9, 'status' => 'active', 'revoked_at' => null ), 7, 7 ) );
	}
);

/* T17 */
test_case(
	'T17',
	'دانلود غیرمجاز: لینک منقضی، دست‌کاری‌شده و خریدار لغوشده رد می‌شود',
	function () {
		$secret = 'test-secret|vk-legal-library';
		$now    = 1_800_000_000;
		$signed = SignedUrl::sign( array( 'vkl' => 12, 'kind' => 'item', 'u' => 7 ), 600, $secret, $now );

		t_check( 'library link verifies', SignedUrl::verify( $signed, $secret, $now + 10 ) );
		t_check( 'expired library link rejected', ! SignedUrl::verify( $signed, $secret, $now + 600 ) );

		$tampered = $signed;
		$tampered['vkl'] = '13';
		t_check( 'tampered item rejected', ! SignedUrl::verify( $tampered, $secret, $now + 10 ) );

		$tampered = $signed;
		$tampered['u'] = '8';
		t_check( 'tampered buyer rejected', ! SignedUrl::verify( $tampered, $secret, $now + 10 ) );

		$tampered = $signed;
		$tampered['kind'] = 'video';
		t_check( 'tampered kind rejected', ! SignedUrl::verify( $tampered, $secret, $now + 10 ) );

		t_check( 'wrong secret rejected', ! SignedUrl::verify( $signed, 'other-secret', $now + 10 ) );

		$revoked = array( 'user_id' => 7, 'status' => 'active', 'revoked_at' => '2026-12-30 00:00:00' );
		t_check( 'revoked buyer download denied', ! AccessRules::can_use_download_link( $revoked, 7, 7 ) );
	}
);

/* T18 */
test_case(
	'T18',
	'قراردادساز: تعریف قالب، نرمال‌سازی و فیلدهای شرطی',
	function () {
		$sample = TemplateSchema::sample_definition();
		t_check( 'sample definition valid', array() === TemplateSchema::validate_definition( $sample ) );

		$normalized = TemplateSchema::normalize_definition(
			array(
				'fields' => array(
					array( 'id' => 'Party One', 'label' => 'طرف اول', 'type' => 'text', 'step' => 'parties', 'required' => 1 ),
					array( 'id' => 'party_one', 'label' => 'تکراری', 'type' => 'text', 'step' => 'parties' ),
					array( 'id' => 'pick', 'label' => 'انتخابی', 'type' => 'select', 'step' => 'subject', 'options' => array( ' الف ', 'ب', '', 'ب' ) ),
					array( 'id' => 'cond', 'label' => 'شرطی', 'type' => 'text', 'step' => 'general', 'show_if' => array( 'field' => 'pick', 'equals' => 'ب' ) ),
				),
			)
		);
		t_check( 'id normalized', 'party_one' === $normalized['fields'][0]['id'] );
		t_check( 'duplicate dropped', 3 === count( $normalized['fields'] ) );
		t_check( 'options trimmed unique', array( 'الف', 'ب' ) === $normalized['fields'][1]['options'] );
		t_check( 'show_if normalized', array( 'field' => 'pick', 'equals' => 'ب' ) === $normalized['fields'][2]['show_if'] );

		$def = TemplateSchema::normalize_definition( $sample );
		$penalty_field = null;
		foreach ( $def['fields'] as $field ) {
			if ( 'penalty_amount' === $field['id'] ) {
				$penalty_field = $field;
			}
		}
		t_check( 'conditional field found', null !== $penalty_field );
		t_check( 'conditional hidden when unchecked', null !== $penalty_field && ! TemplateSchema::is_visible( $penalty_field, array( 'has_penalty' => '' ) ) );
		t_check( 'conditional shown when checked', null !== $penalty_field && TemplateSchema::is_visible( $penalty_field, array( 'has_penalty' => '1' ) ) );
		t_check( 'in condition matches', TemplateSchema::is_visible( array( 'show_if' => array( 'field' => 'kind', 'in' => array( 'a', 'b' ) ) ), array( 'kind' => 'b' ) ) );
		t_check( 'in condition rejects other', ! TemplateSchema::is_visible( array( 'show_if' => array( 'field' => 'kind', 'in' => array( 'a', 'b' ) ) ), array( 'kind' => 'c' ) ) );
		t_check( 'empty fields rejected', count( TemplateSchema::validate_definition( array( 'fields' => array() ) ) ) > 0 );
	}
);

/* T19 */
test_case(
	'T19',
	'قراردادساز: پاک‌سازی، اعتبارسنجی و رندر سند',
	function () {
		$def   = TemplateSchema::normalize_definition( TemplateSchema::sample_definition() );
		$clean = TemplateSchema::sanitize_values(
			$def,
			array(
				'first_party_name'  => '  علی  ',
				'second_party_name' => 'مریم',
				'subject'           => 'اجاره‌ی ملک',
				'has_penalty'       => 'on',
				'penalty_amount'    => '۱۲۳۴۵',
				'unknown_field'     => 'نادیده',
			)
		);

		t_check( 'unknown field dropped', ! array_key_exists( 'unknown_field', $clean ) );
		t_check( 'value trimmed', 'علی' === $clean['first_party_name'] );
		t_check( 'checkbox normalized', '1' === $clean['has_penalty'] );
		t_check( 'persian number converted', '12345' === $clean['penalty_amount'] );

		$partial = TemplateSchema::sanitize_values( $def, array( 'first_party_name' => 'علی' ) );
		$errors  = TemplateSchema::validate_values( $def, $partial );
		t_check( 'required empty reported', isset( $errors['second_party_name'] ) && isset( $errors['subject'] ) );
		t_check( 'hidden conditional not required', ! isset( $errors['penalty_amount'] ) );

		$with_penalty               = $partial;
		$with_penalty['has_penalty'] = '1';
		t_check( 'visible conditional required', isset( TemplateSchema::validate_values( $def, $with_penalty )['penalty_amount'] ) );

		$values = array(
			'first_party_name'  => 'علی',
			'second_party_name' => 'مریم',
			'subject'           => 'موضوع <script>alert(1)</script>',
			'has_penalty'       => '1',
			'penalty_amount'    => '5000000',
			'special_terms'     => '',
		);
		$render = TemplateSchema::render( $def, $values, array( 'title' => 'قرارداد نمونه', 'code' => 'VKC-2026-ABCDEF' ) );
		$blocks = array_map( static fn( array $b ): string => (string) $b['id'], $render['blocks'] );

		t_check( 'title kept', 'قرارداد نمونه' === $render['title'] );
		t_check( 'code kept', 'VKC-2026-ABCDEF' === $render['code'] );
		t_check( 'visible clauses rendered', in_array( 'parties', $blocks, true ) && in_array( 'penalty', $blocks, true ) );
		t_check( 'placeholders filled', false !== strpos( $render['text'], 'طرف اول: علی' ) && false !== strpos( $render['text'], '5000000' ) );

		$plain_values               = $values;
		$plain_values['has_penalty'] = '';
		$plain                      = TemplateSchema::render( $def, $plain_values, array( 'title' => 'قرارداد' ) );
		t_check( 'hidden clause removed', ! in_array( 'penalty', array_map( static fn( array $b ): string => (string) $b['id'], $plain['blocks'] ), true ) );
		t_check( 'empty value placeholder shown', false !== strpos( $plain['text'], TemplateSchema::PLACEHOLDER ) );
	}
);

/* T20 */
test_case(
	'T20',
	'قراردادساز: کد یکتای سند، خروجی امن Word/PDF و دسترسی پیش‌نویس',
	function () {
		$code = DocumentCode::generate( 1405, null, static fn( int $n ): string => str_repeat( "\x00", $n ) );
		t_check( 'document code valid', DocumentCode::is_valid( $code ) && 1 === preg_match( '/^VKC-1405-A{6}$/', $code ) );
		t_check( 'invalid code rejected', ! DocumentCode::is_valid( 'VKC-1405-ABC' ) );
		t_check( 'code normalized', 'VKC-2026-ABCDEF' === DocumentCode::normalize( '  vkc-2026-abcdef ' ) );

		$def   = TemplateSchema::normalize_definition( TemplateSchema::sample_definition() );
		$render = TemplateSchema::render(
			$def,
			array(
				'first_party_name'  => 'علی',
				'second_party_name' => 'مریم',
				'subject'           => 'موضوع <script>alert(1)</script> & بررسی',
				'has_penalty'       => '1',
				'penalty_amount'    => '5000000',
				'special_terms'     => '',
			),
			array( 'title' => 'قرارداد <تست>', 'code' => 'VKC-2026-ABCDEF' )
		);
		$meta  = array( 'title' => 'قرارداد <تست>', 'code' => 'VKC-2026-ABCDEF', 'date' => '۱۴۰۵/۱۰/۰۹', 'site' => 'دفتر وکالت خلیلی' );
		$print = Exporter::print_html( $render, $meta );
		$word  = Exporter::word( $render, $meta );

		t_check( 'print html RTL', false !== strpos( $print, 'dir="rtl"' ) );
		t_check( 'print html A4 rule', false !== strpos( $print, '@page' ) );
		t_check( 'print html escapes script', false !== strpos( $print, '&lt;script&gt;alert(1)&lt;/script&gt;' ) && false === strpos( $print, '<script>alert(1)</script>' ) );
		t_check( 'print html notice', false !== strpos( $print, Exporter::NOTICE ) );
		t_check( 'word html section', false !== strpos( $word, 'WordSection1' ) && false !== strpos( $word, 'dir="rtl"' ) );
		t_check( 'word html escapes', false !== strpos( $word, '&lt;script&gt;' ) );
		t_check( 'filename uses code', 'contract-VKC-2026-ABCDEF.doc' === Exporter::filename( array( 'code' => 'VKC-2026-ABCDEF' ), 'doc' ) );
		t_check( 'filename sanitized', 'contract-VKC2026ABCDEF.doc' === Exporter::filename( array( 'code' => 'VKC/2026../ABCDEF' ), 'doc' ) );

		$client = array( 'read', 'vk_access_portal' );
		$staff  = array( 'read', 'vk_access_portal', 'vk_manage_service_requests' );
		t_check( 'owner edits draft', ContractAccess::can_edit( 5, 5 ) && ContractAccess::can_view( 5, 5, $client ) );
		t_check( 'other client denied', ! ContractAccess::can_edit( 5, 9 ) && ! ContractAccess::can_view( 5, 9, $client ) );
		t_check( 'staff views but cannot edit', ContractAccess::can_view( 5, 9, $staff ) && ! ContractAccess::can_edit( 5, 9 ) );
		t_check( 'guest denied draft', ! ContractAccess::can_view( 5, 0, $staff ) && ! ContractAccess::can_edit( 5, 0 ) );
	}
);

/* T21 */
test_case(
	'T21',
	'سفارش خدمات: گردش کامل ثبت تا تأیید و بسته‌بودن وضعیت‌های پایانی',
	function () {
		$path = array(
			array( ServiceStatuses::NEW_REQUEST, ServiceStatuses::AWAITING_PAYMENT ),
			array( ServiceStatuses::AWAITING_PAYMENT, ServiceStatuses::PAID ),
			array( ServiceStatuses::PAID, ServiceStatuses::IN_REVIEW ),
			array( ServiceStatuses::IN_REVIEW, ServiceStatuses::AWAITING_INFO ),
			array( ServiceStatuses::AWAITING_INFO, ServiceStatuses::IN_REVIEW ),
			array( ServiceStatuses::IN_REVIEW, ServiceStatuses::DELIVERED ),
			array( ServiceStatuses::DELIVERED, ServiceStatuses::APPROVED ),
		);
		foreach ( $path as $step ) {
			t_check( "transition {$step[0]} -> {$step[1]}", ServiceStatuses::can_transition( $step[0], $step[1] ) );
		}
		t_check( 'cannot skip review', ! ServiceStatuses::can_transition( ServiceStatuses::PAID, ServiceStatuses::DELIVERED ) );
		t_check( 'new cannot jump to review', ! ServiceStatuses::can_transition( ServiceStatuses::NEW_REQUEST, ServiceStatuses::IN_REVIEW ) );
		t_check( 'approved is final', array() === ServiceStatuses::transitions()[ ServiceStatuses::APPROVED ] );
		t_check( 'cancelled is final', array() === ServiceStatuses::transitions()[ ServiceStatuses::CANCELLED ] );
		t_check( 'nine statuses labelled', 9 === count( ServiceStatuses::labels() ) );
		t_check( 'unknown status invalid', ! ServiceStatuses::is_valid( 'shipped' ) );
	}
);

/* T22 */
test_case(
	'T22',
	'سفارش خدمات: دسترسی مالک، کارشناس ارجاعی و بازبین مدارک',
	function () {
		$client = array( 'read', 'vk_access_portal' );
		$staff  = array( 'read', 'vk_access_portal', 'vk_manage_service_requests' );
		$file   = array( 'read', 'vk_manage_service_requests', 'vk_review_documents' );

		t_check( 'owner sees request and file', ServiceAccess::can_view_request( 5, 9, 5, $client ) && ServiceAccess::can_view_file( 5, 9, 5, $client ) );
		t_check( 'assigned expert sees request and file', ServiceAccess::can_view_request( 5, 9, 9, $file ) && ServiceAccess::can_view_file( 5, 9, 9, $file ) );
		t_check( 'stranger denied both', ! ServiceAccess::can_view_request( 5, 9, 11, $client ) && ! ServiceAccess::can_view_file( 5, 9, 11, $client ) );
		t_check( 'guest denied both', ! ServiceAccess::can_view_request( 5, 9, 0, $staff ) && ! ServiceAccess::can_view_file( 5, 9, 0, $file ) );
		t_check( 'support sees request but not file', ServiceAccess::can_view_request( 5, 9, 11, $staff ) && ! ServiceAccess::can_view_file( 5, 9, 11, $staff ) );
		t_check( 'document reviewer sees file', ServiceAccess::can_view_file( 5, null, 11, $file ) );
		t_check( 'unassigned request visible to support', ServiceAccess::can_view_request( 5, null, 11, $staff ) );
	}
);

/* T23 */
test_case(
	'T23',
	'رزرو مشاوره: تقویم شمسی، تعطیلات، زمان‌های آزاد و جلوگیری از تداخل',
	function () {
		$greg = Jalali::to_gregorian( 1405, 10, 9 );
		t_check( 'jalali to gregorian', is_array( $greg ) && 2026 === $greg['gy'] && 12 === $greg['gm'] && 30 === $greg['gd'] );
		$jal = Jalali::jdn_to_jalali( Jalali::g2d( 2026, 12, 30 ) );
		t_check( 'gregorian to jalali', 1405 === $jal['jy'] && 10 === $jal['jm'] && 9 === $jal['jd'] );
		t_check( 'friday weekday', 6 === Jalali::weekday_index( Jalali::g2d( 2026, 12, 25 ) ) );
		t_check( 'invalid jalali rejected', null === Jalali::parse( '1405/13/01' ) && null === Jalali::parse( 'فردا' ) );

		$years = Holidays::data();
		t_check( 'holidays cover 1405', Holidays::has_year( $years, 1405 ) );
		t_check( 'unrecorded year reported', ! Holidays::has_year( $years, 1404 ) );
		t_check( 'holiday title found', null !== Holidays::title( $years, 1405, 1, 1 ) );

		$hours = array( 0 => array( array( 'start' => '09:00', 'end' => '11:00' ) ) );
		$before = strtotime( '2027-01-01 00:00:00 UTC' );
		$sat    = array( 1405, 10, 12 );
		t_check( 'four 30-minute slots', 4 === count( Slots::day_slots( $sat[0], $sat[1], $sat[2], 30, $hours, null, array(), $before ) ) );
		$friday = array( 1405, 10, 11 );
		t_check( 'friday closed', array() === Slots::day_slots( $friday[0], $friday[1], $friday[2], 30, $hours, null, array(), $before ) );
		t_check( 'holiday closed', array() === Slots::day_slots( $sat[0], $sat[1], $sat[2], 30, $hours, 'تعطیل رسمی', array(), $before ) );

		$booked = Jalali::local_datetime( 1405, 10, 12, 9, 30 )->getTimestamp();
		$free   = Slots::day_slots( $sat[0], $sat[1], $sat[2], 30, $hours, null, array( array( 'ts' => $booked, 'duration' => 30 ) ), $before );
		t_check( 'booked slot removed', 3 === count( $free ) && '09:00' === $free[0]['time'] && '10:00' === $free[1]['time'] );
		$past = Slots::day_slots( $sat[0], $sat[1], $sat[2], 30, $hours, null, array(), Jalali::local_datetime( 1405, 10, 12, 9, 30 )->getTimestamp() );
		t_check( 'past slots excluded', 2 === count( $past ) && '10:00' === $past[0]['time'] );
		t_check( 'four session types', 4 === count( ConsultTypes::modes() ) );
	}
);

/* T24 */
test_case(
	'T24',
	'رزرو مشاوره: وضعیت، لغو، دسترسی و یادآوری محرمانه',
	function () {
		t_check( 'awaiting payment to confirmed', ConsultStatuses::can_transition( ConsultStatuses::AWAITING_PAYMENT, ConsultStatuses::CONFIRMED ) );
		t_check( 'confirmed to completed', ConsultStatuses::can_transition( ConsultStatuses::CONFIRMED, ConsultStatuses::COMPLETED ) );
		t_check( 'awaiting payment cannot complete', ! ConsultStatuses::can_transition( ConsultStatuses::AWAITING_PAYMENT, ConsultStatuses::COMPLETED ) );
		t_check( 'completed is final', array() === ConsultStatuses::transitions()[ ConsultStatuses::COMPLETED ] );
		t_check( 'only unpaid and confirmed occupy slots', array( ConsultStatuses::AWAITING_PAYMENT, ConsultStatuses::CONFIRMED ) === ConsultStatuses::occupying() );

		$client = array( 'read', 'vk_access_portal' );
		$staff  = array( 'read', 'vk_access_portal', 'vk_manage_service_requests' );
		t_check( 'owner views appointment', ConsultAccess::can_view( 5, 5, $client ) );
		t_check( 'staff views appointment', ConsultAccess::can_view( 5, 9, $staff ) );
		t_check( 'stranger denied appointment', ! ConsultAccess::can_view( 5, 11, $client ) );
		t_check( 'guest denied appointment', ! ConsultAccess::can_view( 0, 0, $staff ) );

		$starts = 2_000_000_000;
		$now    = $starts - 3600;
		t_check( 'owner cancels before start', ConsultAccess::can_cancel( 5, 5, $client, ConsultStatuses::CONFIRMED, $starts, $now ) );
		t_check( 'owner cannot cancel after start', ! ConsultAccess::can_cancel( 5, 5, $client, ConsultStatuses::CONFIRMED, $starts, $starts + 60 ) );
		t_check( 'staff cancels after start', ConsultAccess::can_cancel( 5, 9, $staff, ConsultStatuses::CONFIRMED, $starts, $starts + 60 ) );
		t_check( 'completed cannot be cancelled', ! ConsultAccess::can_cancel( 5, 9, $staff, ConsultStatuses::COMPLETED, $starts, $now ) );
		t_check( 'staff records result', ConsultAccess::can_record_result( $staff ) && ! ConsultAccess::can_record_result( $client ) );

		$lead = 24 * 3600;
		t_check( 'confirmed session reminded in lead time', Reminders::should_send( ConsultStatuses::CONFIRMED, $now + 3600, $now, $lead, false ) );
		t_check( 'reminder not repeated', ! Reminders::should_send( ConsultStatuses::CONFIRMED, $now + 3600, $now, $lead, true ) );
		t_check( 'unpaid session not reminded', ! Reminders::should_send( ConsultStatuses::AWAITING_PAYMENT, $now + 3600, $now, $lead, false ) );
		$message = Reminders::message(
			array(
				'service_type' => 'khanevadeh',
				'mode'         => 'video',
				'starts_at'    => '2026-12-30 05:30:00',
			)
		);
		t_check( 'reminder names field, mode and privacy', false !== strpos( $message, 'خانواده' ) && false !== strpos( $message, 'تصویری' ) && false !== strpos( $message, 'محرمانه' ) );
	}
);

/* T25 */
test_case(
	'T25',
	'دوره: پاک‌سازی آزمون، نمره‌دهی، پیشرفت و شرایط گواهی',
	function () {
		$raw = array(
			array( 'id' => 'q1', 'prompt' => 'پرسش', 'options' => array( 'الف', 'ب', 'ج' ), 'correct' => 1 ),
			array( 'id' => 'q2', 'prompt' => 'گزینه کم', 'options' => array( 'تنها' ), 'correct' => 0 ),
			array( 'id' => 'q1', 'prompt' => 'تکراری', 'options' => array( 'الف', 'ب' ), 'correct' => 0 ),
		);
		$questions = AcademyRules::sanitize_questions( $raw );
		t_check( 'only valid unique question kept', 1 === count( $questions ) );
		t_check( 'correct index kept server-side', 1 === (int) $questions[0]['correct'] );
		$public = AcademyRules::public_questions( $questions );
		t_check( 'public quiz hides answer', ! array_key_exists( 'correct', $public[0] ) );

		$quiz = array(
			array( 'id' => 'a', 'prompt' => 'اول', 'options' => array( '۱', '۲' ), 'correct' => 1 ),
			array( 'id' => 'b', 'prompt' => 'دوم', 'options' => array( '۱', '۲' ), 'correct' => 0 ),
		);
		$all  = AcademyRules::grade_quiz( $quiz, array( 'a' => 1, 'b' => 0 ) );
		t_check( 'full correct scores 100', 100 === $all['score'] && $all['passed'] );
		$half = AcademyRules::grade_quiz( $quiz, array( 'a' => 0, 'b' => 0 ) );
		t_check( 'half correct fails', 50 === $half['score'] && ! $half['passed'] );
		$missing = AcademyRules::grade_quiz( $quiz, array( 'a' => 9 ) );
		t_check( 'missing and invalid answers wrong', 0 === $missing['score'] );
		t_check( 'pass boundary at 70', AcademyRules::passed( 70 ) && ! AcademyRules::passed( 69 ) );

		t_check( 'progress 1 of 4 is 25', 25 === AcademyRules::progress_percent( 1, 4 ) );
		t_check( 'progress clamps above 100', 100 === AcademyRules::progress_percent( 5, 4 ) );
		t_check( 'empty course incomplete', ! AcademyRules::course_complete( 0, 0, 0, 0 ) );
		t_check( 'missing quiz pass blocks completion', ! AcademyRules::course_complete( 3, 3, 1, 0 ) );
		t_check( 'all lessons and quiz complete', AcademyRules::course_complete( 3, 3, 1, 1 ) );
	}
);

/* T26 */
test_case(
	'T26',
	'دوره: دسترسی فقط خریدار، لغو دسترسی و گواهی پایان دوره',
	function () {
		$active  = array( 'user_id' => 7, 'status' => 'active', 'revoked_at' => null );
		$other   = array( 'user_id' => 9, 'status' => 'active', 'revoked_at' => null );
		$revoked = array( 'user_id' => 7, 'status' => 'active', 'revoked_at' => '2026-12-30 00:00:00' );

		t_check( 'buyer opens course item', AccessRules::can_access_item( $active, 7 ) );
		t_check( 'other user denied item', ! AccessRules::can_access_item( $active, 8 ) );
		t_check( 'revoked buyer denied item', ! AccessRules::can_access_item( $revoked, 7 ) );
		t_check( 'guest denied item', ! AccessRules::can_access_item( $active, 0 ) );
		t_check( 'buyer opens own course lesson', AccessRules::can_view_lesson( $active, 7, 12, 12 ) );
		t_check( 'lesson of other course denied', ! AccessRules::can_view_lesson( $active, 7, 15, 12 ) );
		t_check( 'non-buyer denied lesson', ! AccessRules::can_view_lesson( $active, 8, 12, 12 ) );
		t_check( 'other buyer download link denied', ! AccessRules::can_use_download_link( $other, 7, 7 ) );
		t_check( 'revoked buyer download denied', ! AccessRules::can_use_download_link( $revoked, 7, 7 ) );

		$code = AcademyRules::certificate_code( 7, 12, 1_700_000_000 );
		t_check( 'certificate code format', 1 === preg_match( '/^VK-CERT-2023-7-12-[A-Z2-9]{6}$/', $code ) );
		t_check( 'certificate codes unique', $code !== AcademyRules::certificate_code( 7, 12, 1_700_000_000 ) );
	}
);

/* T27 */
test_case(
	'T27',
	'انتشار مرحله‌ای: مستندات فنی، API، پایگاه‌داده و چک‌لیست بازگشت آماده است',
	function () use ( $repo_root ) {
		$api      = repo_file( 'docs/legaltech/02-api-reference.md' );
		$db       = repo_file( 'docs/legaltech/03-database.md' );
		$security = repo_file( 'docs/legaltech/04-security-and-tests.md' );
		$release  = repo_file( 'docs/legaltech/05-release-checklist.md' );
		$gate     = repo_file( '.github/workflows/legaltech-security.yml' );
		$staging  = repo_file( '.github/workflows/wordpress-staging.yml' );

		t_check( 'api reference exists', '' !== $api && false !== strpos( $api, 'vk/v1' ) && false !== strpos( $api, '/service-requests' ) );
		t_check( 'database doc exists', '' !== $db && false !== strpos( $db, 'vk_service_requests' ) && false !== strpos( $db, 'wc_orders' ) && false !== strpos( $db, 'vk_audit_log' ) );
		t_check( 'security doc exists with test matrix', '' !== $security && false !== strpos( $security, 'T27' ) && false !== strpos( $security, 'محدودیت ورود' ) && false !== strpos( $security, 'بکاپ' ) );
		t_check( 'release checklist exists', '' !== $release && false !== strpos( $release, 'بازگشت' ) && false !== strpos( $release, 'main' ) );
		t_check( 'test gate workflow exists', '' !== $gate && false !== strpos( $gate, 'security-tests.php' ) && false !== strpos( $gate, 'run-tests.php' ) );
		t_check( 'staging workflow runs restore and security checks', false !== strpos( $staging, 'restore-test.sh' ) && false !== strpos( $staging, 'security-check.sh' ) );
		t_check( 'release checklist requires all tests green', false !== strpos( $release, 'سبز' ) && false !== strpos( $release, 'دامنه' ) );
		t_check( 'static site files exist', is_file( $repo_root . '/index.html' ) && is_file( $repo_root . '/sitemap.xml' ) );
	}
);

if ( 27 !== $cases ) {
	echo "FAIL: expected 27 test cases, ran {$cases}\n";
	$failed++;
}

echo "\n{$cases} تست پذیرش، {$checks} بررسی، {$failed} شکست\n";
exit( $failed > 0 ? 1 : 0 );
