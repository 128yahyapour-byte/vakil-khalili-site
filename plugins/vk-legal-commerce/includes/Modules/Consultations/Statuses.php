<?php
/**
 * Consultation appointment status machine (pure, framework-free).
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Statuses {

	public const AWAITING_PAYMENT = 'awaiting_payment';
	public const CONFIRMED        = 'confirmed';
	public const COMPLETED        = 'completed';
	public const CANCELLED        = 'cancelled';

	/**
	 * Persian labels for every status.
	 *
	 * @return array<string, string>
	 */
	public static function labels(): array {
		return array(
			self::AWAITING_PAYMENT => 'در انتظار پرداخت',
			self::CONFIRMED        => 'رزروشده (پرداخت‌شده)',
			self::COMPLETED        => 'برگزارشده',
			self::CANCELLED        => 'لغوشده',
		);
	}

	/**
	 * Label of a status.
	 *
	 * @param string $status Status key.
	 * @return string
	 */
	public static function label( string $status ): string {
		$labels = self::labels();

		return $labels[ $status ] ?? $status;
	}

	/**
	 * Whether a status key is known.
	 *
	 * @param string $status Status key.
	 * @return bool
	 */
	public static function is_valid( string $status ): bool {
		return isset( self::labels()[ $status ] );
	}

	/**
	 * Allowed next statuses for each status.
	 *
	 * @return array<string, string[]>
	 */
	public static function transitions(): array {
		return array(
			self::AWAITING_PAYMENT => array( self::CONFIRMED, self::CANCELLED ),
			self::CONFIRMED        => array( self::COMPLETED, self::CANCELLED ),
			self::COMPLETED        => array(),
			self::CANCELLED        => array(),
		);
	}

	/**
	 * Whether the transition from one status to another is allowed.
	 *
	 * @param string $from Current status.
	 * @param string $to   Target status.
	 * @return bool
	 */
	public static function can_transition( string $from, string $to ): bool {
		$allowed = self::transitions();

		return isset( $allowed[ $from ] ) && in_array( $to, $allowed[ $from ], true );
	}

	/**
	 * Statuses whose rows hold their time slot.
	 *
	 * @return string[]
	 */
	public static function occupying(): array {
		return array( self::AWAITING_PAYMENT, self::CONFIRMED );
	}
}
