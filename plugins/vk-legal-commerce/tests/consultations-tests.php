<?php
/**
 * Framework-free tests for consultation booking: Jalali calendar, holidays,
 * free slots, status machine, access rules and reminder timing.
 *
 * The tested classes are pure; they load without WordPress so this runner
 * works with plain `php tests/consultations-tests.php` in CI before a staging
 * environment exists.
 *
 * @package VKLegalCommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

require __DIR__ . '/../includes/Modules/Consultations/Jalali.php';
require __DIR__ . '/../includes/Modules/Consultations/Holidays.php';
require __DIR__ . '/../includes/Modules/Consultations/Slots.php';
require __DIR__ . '/../includes/Modules/Consultations/Types.php';
require __DIR__ . '/../includes/Modules/Consultations/Statuses.php';
require __DIR__ . '/../includes/Modules/Consultations/Access.php';
require __DIR__ . '/../includes/Modules/Consultations/Reminders.php';

use VKLegalCommerce\Modules\Consultations\Access;
use VKLegalCommerce\Modules\Consultations\Holidays;
use VKLegalCommerce\Modules\Consultations\Jalali;
use VKLegalCommerce\Modules\Consultations\Reminders;
use VKLegalCommerce\Modules\Consultations\Slots;
use VKLegalCommerce\Modules\Consultations\Statuses;
use VKLegalCommerce\Modules\Consultations\Types;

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

/* ---------- تقویم شمسی ---------- */

$greg = Jalali::to_gregorian( 1405, 10, 9 );
check( 'jalali to gregorian', is_array( $greg ) && 2026 === $greg['gy'] && 12 === $greg['gm'] && 30 === $greg['gd'] );

$jal = Jalali::jdn_to_jalali( Jalali::g2d( 2026, 12, 30 ) );
check( 'gregorian to jalali', 1405 === $jal['jy'] && 10 === $jal['jm'] && 9 === $jal['jd'] );

$jdn = Jalali::g2d( 2026, 12, 30 );
check( 'weekday index of wednesday', 4 === Jalali::weekday_index( $jdn ) );
check( 'weekday name', 'چهارشنبه' === Jalali::weekday_name( 4 ) );
check( 'friday is index 6', 6 === Jalali::weekday_index( Jalali::g2d( 2026, 12, 25 ) ) );

check( 'month days first half', 31 === Jalali::month_days( 1405, 1 ) );
check( 'month days second half', 30 === Jalali::month_days( 1405, 7 ) );
check( 'leap year esfand has 30 days', 30 === Jalali::month_days( 1403, 12 ) );
check( 'normal year esfand has 29 days', 29 === Jalali::month_days( 1405, 12 ) );

$parsed = Jalali::parse( '۱۴۰۵/۱۰/۱۲' );
check( 'parse persian digits', is_array( $parsed ) && 1405 === $parsed['jy'] && 10 === $parsed['jm'] && 12 === $parsed['jd'] );
$parsed = Jalali::parse( '1405-10-12' );
check( 'parse latin digits', is_array( $parsed ) && 12 === $parsed['jd'] );
check( 'parse rejects month 13', null === Jalali::parse( '1405/13/01' ) );
check( 'parse rejects day past month end', null === Jalali::parse( '1405/12/' . ( Jalali::month_days( 1405, 12 ) + 1 ) ) );
check( 'parse rejects garbage', null === Jalali::parse( 'فردا' ) );

$formatted = Jalali::format( 1405, 10, 9 );
check( 'format includes weekday and persian digits', false !== strpos( $formatted, 'چهارشنبه' ) && false !== strpos( $formatted, 'دی' ) && false !== strpos( $formatted, '۱۴۰۵' ) );

$local = Jalali::local_datetime( 1405, 10, 9, 9, 0 );
check( 'local datetime converted to utc', null !== $local && '2026-12-30 05:30:00' === gmdate( 'Y-m-d H:i:s', $local->getTimestamp() ) );
check( 'format_utc in tehran time', 'چهارشنبه ۹ دی ۱۴۰۵ ساعت ۰۹:۰۰' === Jalali::format_utc( '2026-12-30 05:30:00' ) );

/* ---------- تعطیلات رسمی ---------- */

$years = Holidays::data();
check( 'holiday data records 1405', Holidays::has_year( $years, 1405 ) );
check( 'unrecorded year reported', ! Holidays::has_year( $years, 1404 ) );
check( 'holiday title found', null !== Holidays::title( $years, 1405, 1, 1 ) );
check( 'ordinary day is not holiday', null === Holidays::title( $years, 1405, 1, 14 ) );
check( 'custom holiday map respected', 'روز آزمایشی' === Holidays::title( array( 1405 => array( array( 'month' => 2, 'day' => 3, 'title' => 'روز آزمایشی' ) ) ), 1405, 2, 3 ) );

/* ---------- زمان‌های آزاد ---------- */

$hours = array(
	0 => array(
		array( 'start' => '09:00', 'end' => '11:00' ),
	),
);

$before = strtotime( '2027-01-01 00:00:00 UTC' );
$saturday = array( 1405, 10, 12 );

$slots = Slots::day_slots( $saturday[0], $saturday[1], $saturday[2], 30, $hours, null, array(), $before );
check( 'four thirty-minute slots generated', 4 === count( $slots ) );
check( 'slots start on the hour', '09:00' === $slots[0]['time'] && '10:30' === $slots[3]['time'] );

$slots45 = Slots::day_slots( $saturday[0], $saturday[1], $saturday[2], 45, $hours, null, array(), $before );
check( 'forty-five minute slots fit the range', 2 === count( $slots45 ) && '09:45' === $slots45[1]['time'] );

$friday = array( 1405, 10, 11 );
check( 'friday is closed', array() === Slots::day_slots( $friday[0], $friday[1], $friday[2], 30, $hours, null, array(), $before ) );

check( 'holiday is closed', array() === Slots::day_slots( $saturday[0], $saturday[1], $saturday[2], 30, $hours, 'تعطیل رسمی', array(), $before ) );

check( 'overlap touching intervals', ! Slots::overlaps( 0, 30, 1800, 30 ) );
check( 'overlap partial intervals', Slots::overlaps( 0, 30, 900, 30 ) );
check( 'overlap contained interval', Slots::overlaps( 0, 45, 1800, 30 ) );

$booked_slot = Jalali::local_datetime( 1405, 10, 12, 9, 30 )->getTimestamp();
$free        = Slots::day_slots( $saturday[0], $saturday[1], $saturday[2], 30, $hours, null, array( array( 'ts' => $booked_slot, 'duration' => 30 ) ), $before );
check( 'booked slot removed', 3 === count( $free ) && '09:00' === $free[0]['time'] && '10:00' === $free[1]['time'] );

$booked_early = Jalali::local_datetime( 1405, 10, 12, 9, 15 )->getTimestamp();
$free_early   = Slots::day_slots( $saturday[0], $saturday[1], $saturday[2], 30, $hours, null, array( array( 'ts' => $booked_early, 'duration' => 30 ) ), $before );
check( 'overlapping booked interval blocks both slots', 2 === count( $free_early ) && '10:00' === $free_early[0]['time'] );

$now_at_0930  = Jalali::local_datetime( 1405, 10, 12, 9, 30 )->getTimestamp();
$future_slots = Slots::day_slots( $saturday[0], $saturday[1], $saturday[2], 30, $hours, null, array(), $now_at_0930 );
check( 'past slots excluded', 2 === count( $future_slots ) && '10:00' === $future_slots[0]['time'] );

$days = Slots::next_days( 1405, 10, 11, 2, 30, $hours, $years, array(), $before );
check( 'next days returns requested length', 2 === count( $days ) );
check( 'friday marked closed', true === $days[0]['closed'] && array() === $days[0]['slots'] && 'جمعه' === $days[0]['weekday'] );
check( 'saturday has slots', false === $days[1]['closed'] && 4 === count( $days[1]['slots'] ) );
check( 'day carries jalali labels', '۱۲' === $days[1]['day_label'] && 'دی' === $days[1]['month_label'] && '1405-10-12' === $days[1]['date'] );

$holiday_days = Slots::next_days( 1405, 1, 1, 1, 30, array( 0 => array( array( 'start' => '09:00', 'end' => '10:00' ) ) ), $years, array(), $before );
check( 'holiday day marked with title', null !== $holiday_days[0]['holiday'] && true === $holiday_days[0]['closed'] );

/* ---------- نوع جلسه و حوزه ---------- */

check( 'four fields', 4 === count( Types::fields() ) );
check( 'four session types', 4 === count( Types::modes() ) );
check( 'mode labels', 'تلفنی' === Types::mode_label( 'phone' ) && 'تصویری' === Types::mode_label( 'video' ) && 'متنی' === Types::mode_label( 'text' ) && 'سازمانی' === Types::mode_label( 'organization' ) );
check( 'video lasts 45 minutes', 45 === Types::mode_duration( 'video' ) );
check( 'unknown mode falls back to 30 minutes', 30 === Types::mode_duration( 'bogus' ) );
check( 'field validation', Types::is_valid_field( 'khanevadeh' ) && ! Types::is_valid_field( 'bogus' ) );
check( 'mode validation', Types::is_valid_mode( 'video' ) && ! Types::is_valid_mode( 'bogus' ) );
$catalog = Types::catalog( array( 'phone' => 500000 ) );
check( 'catalog carries fee', 500000 === $catalog['phone']['fee'] && 0 === $catalog['video']['fee'] );

/* ---------- وضعیت نوبت ---------- */

check( 'four statuses labelled', 4 === count( Statuses::labels() ) );
check( 'awaiting payment can be confirmed', Statuses::can_transition( Statuses::AWAITING_PAYMENT, Statuses::CONFIRMED ) );
check( 'awaiting payment can be cancelled', Statuses::can_transition( Statuses::AWAITING_PAYMENT, Statuses::CANCELLED ) );
check( 'awaiting payment cannot complete', ! Statuses::can_transition( Statuses::AWAITING_PAYMENT, Statuses::COMPLETED ) );
check( 'confirmed can complete', Statuses::can_transition( Statuses::CONFIRMED, Statuses::COMPLETED ) );
check( 'confirmed can cancel', Statuses::can_transition( Statuses::CONFIRMED, Statuses::CANCELLED ) );
check( 'confirmed cannot go back to awaiting', ! Statuses::can_transition( Statuses::CONFIRMED, Statuses::AWAITING_PAYMENT ) );
check( 'completed is final', array() === Statuses::transitions()[ Statuses::COMPLETED ] );
check( 'cancelled is final', array() === Statuses::transitions()[ Statuses::CANCELLED ] );
check( 'only unpaid and confirmed hold slots', array( Statuses::AWAITING_PAYMENT, Statuses::CONFIRMED ) === Statuses::occupying() );

/* ---------- دسترسی و حریم خصوصی ---------- */

$client_caps = array( 'read', 'vk_access_portal' );
$staff_caps  = array( 'read', 'vk_access_portal', 'vk_manage_service_requests' );

check( 'owner views own appointment', Access::can_view( 5, 5, $client_caps ) );
check( 'staff views any appointment', Access::can_view( 5, 9, $staff_caps ) );
check( 'stranger denied', ! Access::can_view( 5, 11, $client_caps ) );
check( 'guest denied', ! Access::can_view( 0, 0, $staff_caps ) );

$starts = 2_000_000_000;
$now    = $starts - 3600;

check( 'owner cancels before start', Access::can_cancel( 5, 5, $client_caps, Statuses::CONFIRMED, $starts, $now ) );
check( 'owner cannot cancel after start', ! Access::can_cancel( 5, 5, $client_caps, Statuses::CONFIRMED, $starts, $starts + 60 ) );
check( 'staff cancels after start', Access::can_cancel( 5, 9, $staff_caps, Statuses::CONFIRMED, $starts, $starts + 60 ) );
check( 'stranger cannot cancel', ! Access::can_cancel( 5, 11, $client_caps, Statuses::CONFIRMED, $starts, $now ) );
check( 'completed cannot be cancelled', ! Access::can_cancel( 5, 9, $staff_caps, Statuses::COMPLETED, $starts, $now ) );
check( 'already cancelled cannot be cancelled', ! Access::can_cancel( 5, 9, $staff_caps, Statuses::CANCELLED, $starts, $now ) );

check( 'staff records result', Access::can_record_result( $staff_caps ) );
check( 'client cannot record result', ! Access::can_record_result( $client_caps ) );

/* ---------- یادآوری ---------- */

$lead = 24 * 3600;
check( 'reminder sent within lead time', Reminders::should_send( Statuses::CONFIRMED, $now + 3600, $now, $lead, false ) );
check( 'reminder not repeated', ! Reminders::should_send( Statuses::CONFIRMED, $now + 3600, $now, $lead, true ) );
check( 'unpaid appointment not reminded', ! Reminders::should_send( Statuses::AWAITING_PAYMENT, $now + 3600, $now, $lead, false ) );
check( 'past session not reminded', ! Reminders::should_send( Statuses::CONFIRMED, $now - 60, $now, $lead, false ) );
check( 'too far session not reminded yet', ! Reminders::should_send( Statuses::CONFIRMED, $now + $lead + 3600, $now, $lead, false ) );

$message = Reminders::message(
	array(
		'service_type' => 'khanevadeh',
		'mode'         => 'video',
		'starts_at'    => '2026-12-30 05:30:00',
	)
);
check( 'reminder text names field and mode', false !== strpos( $message, 'خانواده' ) && false !== strpos( $message, 'تصویری' ) );
check( 'reminder text carries jalali time', false !== strpos( $message, 'چهارشنبه ۹ دی ۱۴۰۵ ساعت ۰۹:۰۰' ) );
check( 'reminder text states privacy', false !== strpos( $message, 'محرمانه' ) );

echo "\n{$checks} بررسی، {$failures} شکست\n";
exit( $failures > 0 ? 1 : 0 );
