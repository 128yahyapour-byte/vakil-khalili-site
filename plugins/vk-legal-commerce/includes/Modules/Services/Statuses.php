<?php
/**
 * Service order status machine (pure, framework-free).
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Statuses {

	public const NEW_REQUEST      = 'new';
	public const AWAITING_PAYMENT = 'awaiting_payment';
	public const PAID             = 'paid';
	public const IN_REVIEW        = 'in_review';
	public const AWAITING_INFO    = 'awaiting_info';
	public const DELIVERED        = 'delivered';
	public const APPROVED         = 'approved';
	public const REJECTED         = 'rejected';
	public const CANCELLED        = 'cancelled';

	/**
	 * Persian labels for every status.
	 *
	 * @return array<string, string>
	 */
	public static function labels(): array {
		return array(
			self::NEW_REQUEST      => 'ثبت‌شده (در انتظار برآورد)',
			self::AWAITING_PAYMENT => 'در انتظار پرداخت',
			self::PAID             => 'پرداخت‌شده (در انتظار کارشناس)',
			self::IN_REVIEW        => 'در حال بررسی کارشناس',
			self::AWAITING_INFO    => 'در انتظار اطلاعات تکمیلی',
			self::DELIVERED        => 'تحویل‌شده (در انتظار تأیید)',
			self::APPROVED         => 'تأییدشده توسط مشتری',
			self::REJECTED         => 'ردشده',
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
			self::NEW_REQUEST      => array( self::AWAITING_PAYMENT, self::PAID, self::CANCELLED, self::REJECTED ),
			self::AWAITING_PAYMENT => array( self::PAID, self::NEW_REQUEST, self::CANCELLED, self::REJECTED ),
			self::PAID             => array( self::IN_REVIEW, self::CANCELLED, self::REJECTED ),
			self::IN_REVIEW        => array( self::AWAITING_INFO, self::DELIVERED, self::REJECTED, self::CANCELLED ),
			self::AWAITING_INFO    => array( self::IN_REVIEW, self::DELIVERED, self::CANCELLED ),
			self::DELIVERED        => array( self::APPROVED, self::IN_REVIEW, self::REJECTED ),
			self::APPROVED         => array(),
			self::REJECTED         => array( self::IN_REVIEW, self::CANCELLED ),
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
}
