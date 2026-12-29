<?php
/**
 * Framework-free tests for portal ownership and organization rules.
 *
 * The tested classes are pure; they load without WordPress so this runner
 * works with plain `php tests/run-tests.php` in CI before a staging
 * environment exists.
 *
 * @package VKLegalCommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

require __DIR__ . '/../includes/Core/Ownership.php';
require __DIR__ . '/../includes/Modules/Portal/OrgRules.php';

use VKLegalCommerce\Core\Ownership;
use VKLegalCommerce\Modules\Portal\OrgRules;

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

/* ---------- کنترل مالکیت ---------- */

$no_orgs = array();
// فهرست نام قابلیت‌ها (همان‌طور که از allcaps به evaluate داده می‌شود).
$caps          = array( 'read', 'vk_access_portal' );
$staff_orders  = array( 'read', 'vk_manage_service_requests' );
$staff_files   = array( 'read', 'vk_review_documents' );
$org_ids       = array( 7, 12 );

// مالک سطر همان کاربر است؛ همیشه می‌بیند.
check( 'owner sees own row', Ownership::evaluate( 5, 5, null, $no_orgs, $caps, '' ) );

// کاربر دیگری نمی‌بیند.
check( 'other user denied', ! Ownership::evaluate( 5, 9, null, $no_orgs, $caps, '' ) );

// پشتیبان با قابلیت staff سفارش را می‌بیند.
check( 'staff sees orders', Ownership::evaluate( 5, 9, null, $no_orgs, $staff_orders, 'vk_manage_service_requests' ) );

// قابلیت staff یک نوع، دسترسی به نوع دیگر نمی‌دهد.
check( 'wrong staff cap denied', ! Ownership::evaluate( 5, 9, null, $no_orgs, $staff_orders, 'vk_review_documents' ) );

// بازبین فایل‌ها فقط با قابلیت درست.
check( 'file staff sees files', Ownership::evaluate( 5, 9, null, $no_orgs, $staff_files, 'vk_review_documents' ) );

// عضو سازمان سطر attributed به سازمان خودش را می‌بیند.
check( 'org member sees org row', Ownership::evaluate( 5, 9, 7, $org_ids, $caps, '' ) );

// عضو سازمان دیگر سازمان ۳ را نمی‌بیند.
check( 'other org denied', ! Ownership::evaluate( 5, 9, 3, $org_ids, $caps, '' ) );

// سطر بدون سازمان هرگز با عضویت سازمانی باز نمی‌شود.
check( 'personal row needs ownership', ! Ownership::evaluate( 5, 9, null, $org_ids, $caps, '' ) );

// مهمان (کاربر ۰) هیچ‌چیز نمی‌بیند.
check( 'guest denied', ! Ownership::evaluate( 5, 0, 7, array( 7 ), $caps, '' ) );

/* ---------- نقش‌های سازمان ---------- */

check( 'owner manages', OrgRules::can_manage( 'owner' ) );
check( 'manager manages', OrgRules::can_manage( 'manager' ) );
check( 'member does not manage', ! OrgRules::can_manage( 'member' ) );

// تغییر نقش: مالک همه را می‌تواند عوض کند به‌جز خودش.
check( 'owner changes manager role', OrgRules::can_change_role( 'owner', 'manager', false ) );
check( 'owner cannot change self', ! OrgRules::can_change_role( 'owner', 'owner', true ) );
check( 'manager changes member role', OrgRules::can_change_role( 'manager', 'member', false ) );
check( 'manager cannot touch owner', ! OrgRules::can_change_role( 'manager', 'owner', false ) );
check( 'member cannot manage roles', ! OrgRules::can_change_role( 'member', 'member', false ) );
check( 'invalid role rejected', ! OrgRules::can_change_role( 'owner', 'superboss', false ) );

// حذف عضو: مالک حذف‌نشدنی است؛ خودحذفی مجاز نیست.
check( 'manager removes member', OrgRules::can_remove( 'manager', 'member', false ) );
check( 'owner not removable', ! OrgRules::can_remove( 'owner', 'owner', false ) );
check( 'self removal denied', ! OrgRules::can_remove( 'manager', 'member', true ) );

/* ---------- سهمیه‌ی خرید سازمانی ---------- */

$ledger = array(
	array( 'amount' => 100, 'created_at' => '2026-12-05 10:00:00' ),
	array( 'amount' => 250, 'created_at' => '2026-12-20 10:00:00' ),
	array( 'amount' => 999, 'created_at' => '2026-11-01 10:00:00' ),
);

check( 'monthly spent sums same month', 350.0 === OrgRules::spent_in_period( $ledger, 'monthly', '2026-12' ) );
check( 'yearly spent sums same year', 1349.0 === OrgRules::spent_in_period( $ledger, 'yearly', '2026' ) );
check( 'other month empty', 0.0 === OrgRules::spent_in_period( $ledger, 'monthly', '2027-01' ) );

// سهمیه ۵۰۰ با مصرف ۳۵۰: خرید ۱۰۰ می‌گنجد، خرید ۲۰۰ نمی‌گنجد.
check( 'purchase within quota', OrgRules::allows_purchase( 500, 350, 100 ) );
check( 'purchase over quota', ! OrgRules::allows_purchase( 500, 350, 200 ) );

// سهمیه صفر یعنی بی‌محدودیت.
check( 'zero quota unlimited', null === OrgRules::remaining( 0, 900 ) );
check( 'unlimited allows anything', OrgRules::allows_purchase( 0, 900, 99999 ) );

// باقی‌مانده هرگز منفی نمی‌شود.
check( 'remaining clamped', 0.0 === OrgRules::remaining( 500, 700 ) );

// کلید دوره: ماهانه و سالانه.
check( 'monthly period key', preg_match( '/^\d{4}-\d{2}$/', OrgRules::period_key( 'monthly' ) ) === 1 );
check( 'yearly period key', preg_match( '/^\d{4}$/', OrgRules::period_key( 'yearly' ) ) === 1 );

echo "\n{$checks} بررسی، {$failures} شکست\n";
exit( $failures > 0 ? 1 : 0 );
