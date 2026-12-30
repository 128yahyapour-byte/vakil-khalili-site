<?php
/**
 * Pure rules for confirming payments from WooCommerce order statuses.
 *
 * Only paid statuses (processing/completed) may confirm a service request,
 * consultation, contract review or entitlement. Failed, cancelled, pending,
 * on-hold or refunded orders must never mark an order as paid.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class PaymentRules {

	/**
	 * WooCommerce statuses that mean the payment succeeded.
	 *
	 * @var string[]
	 */
	public const CONFIRMING_STATUSES = array( 'processing', 'completed' );

	/**
	 * Whether a WooCommerce order status confirms a successful payment.
	 *
	 * Accepts both 'processing' and the prefixed 'wc-processing' form.
	 *
	 * @param string|null $woo_status Order status.
	 * @return bool
	 */
	public static function confirms( ?string $woo_status ): bool {
		$status = strtolower( trim( (string) $woo_status ) );
		if ( 0 === strpos( $status, 'wc-' ) ) {
			$status = substr( $status, 3 );
		}

		return in_array( $status, self::CONFIRMING_STATUSES, true );
	}

	/**
	 * Whether a record in one of the allowed statuses may be confirmed.
	 *
	 * @param string      $current_status         Current status of the request/appointment/review.
	 * @param string[]    $allowed_current_status Allowed current statuses.
	 * @param string|null $woo_status             WooCommerce order status.
	 * @return bool
	 */
	public static function allows_confirmation( string $current_status, array $allowed_current_status, ?string $woo_status ): bool {
		return in_array( $current_status, $allowed_current_status, true ) && self::confirms( $woo_status );
	}
}
