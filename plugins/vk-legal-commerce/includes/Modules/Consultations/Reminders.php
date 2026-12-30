<?php
/**
 * SMS and email reminders for confirmed consultations.
 *
 * A WP-Cron tick (hourly) looks for confirmed sessions that start within the
 * configured lead time and have not been reminded yet. Email goes through
 * wp_mail(); SMS goes through the vk_legal_commerce_sms filter so the office
 * can connect any gateway without touching the module. In staging mode
 * nothing is actually sent and the attempt is recorded as "staged".
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\Settings;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Reminders {

	public const CRON_HOOK = 'vk_consult_reminder_tick';

	/**
	 * Reminder text of an appointment (pure).
	 *
	 * @param array<string, mixed> $row Appointment row.
	 * @return string
	 */
	public static function message( array $row ): string {
		$field = Types::field_label( (string) ( $row['service_type'] ?? '' ) );
		$mode  = Types::mode_label( (string) ( $row['mode'] ?? '' ) );
		$when  = Jalali::format_utc( (string) ( $row['starts_at'] ?? '' ) );

		return 'یادآوری جلسه‌ی مشاوره‌ی آنلاین: ' . $field . ' — ' . $mode . '، ' . $when .
			'. لطفاً در زمان مقرر آماده باشید. اطلاعات این جلسه محرمانه است.';
	}

	/**
	 * Whether a reminder must be sent for a row right now (pure).
	 *
	 * @param string $status       Appointment status.
	 * @param int    $starts_ts    Session start timestamp.
	 * @param int    $now_ts       Current timestamp.
	 * @param int    $lead_seconds Reminder lead time in seconds.
	 * @param bool   $already_sent Whether a reminder was already recorded.
	 * @return bool
	 */
	public static function should_send( string $status, int $starts_ts, int $now_ts, int $lead_seconds, bool $already_sent ): bool {
		if ( Statuses::CONFIRMED !== $status || $already_sent ) {
			return false;
		}

		if ( $starts_ts <= $now_ts ) {
			return false;
		}

		return $starts_ts <= $now_ts + max( 0, $lead_seconds );
	}

	/**
	 * Schedule the reminder tick once.
	 *
	 * @return void
	 */
	public static function ensure_scheduled(): void {
		if ( ! function_exists( 'wp_next_scheduled' ) || ! function_exists( 'wp_schedule_event' ) ) {
			return;
		}

		if ( ! wp_next_scheduled( self::CRON_HOOK ) ) {
			wp_schedule_event( time() + 60, 'hourly', self::CRON_HOOK );
		}
	}

	/**
	 * Cron callback.
	 *
	 * @return void
	 */
	public static function run(): void {
		self::send_due();
	}

	/**
	 * Send every reminder that is due and return how many were processed.
	 *
	 * @param int|null $now_ts Current timestamp (tests pass a fixed time).
	 * @return int
	 */
	public static function send_due( ?int $now_ts = null ): int {
		$now  = $now_ts ?? time();
		$lead = Config::reminder_lead_hours() * 3600;
		$rows = Appointments::upcoming_confirmed(
			gmdate( 'Y-m-d H:i:s', $now ),
			gmdate( 'Y-m-d H:i:s', $now + $lead )
		);

		$count = 0;
		foreach ( $rows as $row ) {
			$starts_ts = strtotime( (string) $row['starts_at'] . ' UTC' );
			if ( false === $starts_ts ) {
				continue;
			}

			if ( ! self::should_send( (string) $row['status'], $starts_ts, $now, $lead, self::already_sent( $row ) ) ) {
				continue;
			}

			self::send( $row, $now );
			$count++;
		}

		return $count;
	}

	/**
	 * Whether a reminder entry is already recorded on the row.
	 *
	 * @param array<string, mixed> $row Appointment row.
	 * @return bool
	 */
	public static function already_sent( array $row ): bool {
		$entries = isset( $row['details']['reminders'] ) && is_array( $row['details']['reminders'] ) ? $row['details']['reminders'] : array();
		foreach ( $entries as $entry ) {
			if ( is_array( $entry ) && 'reminder' === (string) ( $entry['kind'] ?? '' ) ) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Send one reminder over email and SMS and record both attempts.
	 *
	 * @param array<string, mixed> $row    Appointment row.
	 * @param int                  $now_ts Current timestamp.
	 * @return void
	 */
	private static function send( array $row, int $now_ts ): void {
		$text    = self::message( $row );
		$staging = 1 === (int) Settings::get( 'staging_mode', 0 );
		$at      = gmdate( 'Y-m-d H:i:s', $now_ts );
		$entries = array();

		$email = (string) ( $row['details']['email'] ?? '' );
		if ( '' === $email ) {
			$user  = get_userdata( (int) $row['user_id'] );
			$email = $user ? (string) $user->user_email : '';
		}

		if ( '' === $email ) {
			$entries[] = array( 'kind' => 'reminder', 'channel' => 'email', 'at' => $at, 'status' => 'missing' );
		} elseif ( $staging ) {
			$entries[] = array( 'kind' => 'reminder', 'channel' => 'email', 'at' => $at, 'status' => 'staged' );
		} else {
			$sent      = wp_mail( $email, 'یادآوری جلسه‌ی مشاوره — دفتر وکالت خلیلی', $text );
			$entries[] = array( 'kind' => 'reminder', 'channel' => 'email', 'at' => $at, 'status' => $sent ? 'sent' : 'failed' );
		}

		$phone = (string) ( $row['details']['phone'] ?? '' );
		if ( '' === $phone ) {
			$entries[] = array( 'kind' => 'reminder', 'channel' => 'sms', 'at' => $at, 'status' => 'missing' );
		} elseif ( $staging ) {
			$entries[] = array( 'kind' => 'reminder', 'channel' => 'sms', 'at' => $at, 'status' => 'staged' );
		} elseif ( ! has_filter( 'vk_legal_commerce_sms' ) ) {
			$entries[] = array( 'kind' => 'reminder', 'channel' => 'sms', 'at' => $at, 'status' => 'unconfigured' );
		} else {
			/**
			 * Sends one SMS through the office gateway; return true when sent.
			 *
			 * @param bool                 $sent    Default false.
			 * @param string               $phone   Recipient phone.
			 * @param string               $text    Message text.
			 * @param array<string, mixed> $context Appointment id and kind.
			 */
			$sent      = (bool) apply_filters(
				'vk_legal_commerce_sms',
				false,
				$phone,
				$text,
				array(
					'appointment_id' => (int) $row['id'],
					'kind'           => 'reminder',
				)
			);
			$entries[] = array( 'kind' => 'reminder', 'channel' => 'sms', 'at' => $at, 'status' => $sent ? 'sent' : 'failed' );
		}

		$fresh = Appointments::get( (int) $row['id'] );
		if ( ! $fresh ) {
			return;
		}

		$details     = $fresh['details'];
		$list        = isset( $details['reminders'] ) && is_array( $details['reminders'] ) ? $details['reminders'] : array();
		$details['reminders'] = array_slice( array_merge( $list, $entries ), -50 );

		Appointments::save( (int) $row['id'], (string) $fresh['status'], $details );

		AuditLog::log(
			'consultation_reminder',
			array(
				'object_type' => 'consultation',
				'object_id'   => (int) $row['id'],
			)
		);
	}
}
