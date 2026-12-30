<?php
/**
 * Expert review orders for contract drafts, paid through the WooCommerce store.
 *
 * The review fee is configured by the office in the plugin settings (panel);
 * when it is zero no price is published and ordering is refused. Payment is
 * only confirmed on the server: either by the WooCommerce order status hook
 * or manually by staff with the payment reference.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\PaymentRules;
use VKLegalCommerce\Core\Settings;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ReviewOrders {

	/**
	 * Status labels of a review record.
	 *
	 * @return array<string, string>
	 */
	public static function status_labels(): array {
		return array(
			'awaiting_payment' => 'در انتظار پرداخت',
			'paid'             => 'پرداخت‌شده — در انتظار کارشناس',
			'reviewed'         => 'بازبینی انجام شد',
		);
	}

	/**
	 * Label of a review status.
	 *
	 * @param string $status Review status key.
	 * @return string
	 */
	public static function status_label( string $status ): string {
		$labels = self::status_labels();

		return $labels[ $status ] ?? $status;
	}

	/**
	 * Configured review fee in the store currency; 0 means not priced yet.
	 *
	 * @return int
	 */
	public static function fee(): int {
		$fee = (int) Settings::get( 'contract_review_fee', 0 );
		$fee = (int) apply_filters( 'vk_legal_commerce_contract_review_fee', $fee );

		return max( 0, $fee );
	}

	/**
	 * Whether WooCommerce can create orders on this site.
	 *
	 * @return bool
	 */
	public static function is_available(): bool {
		return class_exists( 'WooCommerce' ) && function_exists( 'wc_create_order' );
	}

	/**
	 * Order (or reuse) the expert review of a draft.
	 *
	 * @param int $draft_id Draft post id.
	 * @param int $user_id  Acting owner user id.
	 * @return array<string, mixed>|\WP_Error Checkout data.
	 */
	public static function create( int $draft_id, int $user_id ) {
		$draft = Drafts::get( $draft_id );
		if ( null === $draft ) {
			return new \WP_Error( 'vk_contract_not_found', 'پیش‌نویس پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! ContractAccess::can_edit( (int) $draft['owner'], $user_id ) ) {
			return new \WP_Error( 'vk_contract_forbidden', 'فقط مالک سند می‌تواند بازبینی تخصصی سفارش دهد.', array( 'status' => 403 ) );
		}

		$existing = is_array( $draft['review'] ) ? $draft['review'] : null;
		if ( null !== $existing ) {
			$status = (string) ( $existing['status'] ?? '' );

			if ( in_array( $status, array( 'paid', 'reviewed' ), true ) ) {
				return new \WP_Error( 'vk_contract_review_paid', 'پرداخت بازبینی این سند قبلاً انجام شده است.', array( 'status' => 409 ) );
			}

			if ( 'awaiting_payment' === $status ) {
				$order_id = (int) ( $existing['order_id'] ?? 0 );
				$url      = (string) ( $existing['payment_url'] ?? '' );
				if ( $order_id > 0 && function_exists( 'wc_get_order' ) ) {
					$order = wc_get_order( $order_id );
					if ( $order && method_exists( $order, 'is_paid' ) && ! $order->is_paid() ) {
						$url = (string) $order->get_checkout_payment_url();
					}
				}
				if ( '' !== $url ) {
					return array(
						'order_id'    => $order_id,
						'payment_url' => $url,
						'amount'      => (int) ( $existing['amount'] ?? 0 ),
						'status'      => 'awaiting_payment',
					);
				}
			}
		}

		$fee = self::fee();
		if ( $fee <= 0 ) {
			return new \WP_Error( 'vk_contract_review_fee', 'مبلغ بازبینی تخصصی هنوز در تنظیمات پنل تعیین نشده است.', array( 'status' => 409 ) );
		}

		if ( ! self::is_available() ) {
			return new \WP_Error( 'vk_contract_payment_unavailable', 'فروشگاه ووکامرس روی این سایت فعال نیست؛ پرداخت بازبینی را می‌توانید با پشتیبانی هماهنگ کنید.', array( 'status' => 503 ) );
		}

		$order = wc_create_order(
			array(
				'customer_id' => $user_id,
				'created_via' => 'vk-legal-contracts',
			)
		);
		if ( is_wp_error( $order ) ) {
			return $order;
		}

		$item = new \WC_Order_Item_Fee();
		$item->set_name( 'بازبینی تخصصی قرارداد — کد ' . (string) $draft['code'] );
		$item->set_amount( $fee );
		$item->set_total( $fee );
		$order->add_item( $item );
		$order->update_meta_data( '_vk_contract_draft_id', $draft_id );
		$order->update_meta_data( '_vk_contract_code', (string) $draft['code'] );
		$order->calculate_totals();
		$order->save();

		$record = array(
			'status'      => 'awaiting_payment',
			'order_id'    => (int) $order->get_id(),
			'amount'      => $fee,
			'currency'    => (string) Settings::get( 'currency', 'IRT' ),
			'payment_url' => (string) $order->get_checkout_payment_url(),
			'ordered_at'  => gmdate( 'Y-m-d H:i:s' ),
			'paid_at'     => null,
			'reference'   => '',
		);
		Drafts::save_review( $draft_id, $record, 'review_ordered' );

		AuditLog::log(
			'contract_review_ordered',
			array(
				'object_type' => 'contract_draft',
				'object_id'   => $draft_id,
				'meta'        => array(
					'order'  => (int) $record['order_id'],
					'amount' => $fee,
				),
			)
		);

		return array(
			'order_id'    => (int) $record['order_id'],
			'payment_url' => (string) $record['payment_url'],
			'amount'      => $fee,
			'status'      => 'awaiting_payment',
		);
	}

	/**
	 * Confirm a review payment when its WooCommerce order is paid.
	 *
	 * @param int $order_id WooCommerce order id.
	 * @return void
	 */
	public static function on_order_status( int $order_id ): void {
		if ( ! function_exists( 'wc_get_order' ) ) {
			return;
		}

		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			return;
		}

		// Failed, cancelled, on-hold or pending orders never confirm payment.
		if ( method_exists( $order, 'get_status' ) && ! PaymentRules::confirms( (string) $order->get_status() ) ) {
			return;
		}

		$draft_id = (int) $order->get_meta( '_vk_contract_draft_id' );
		if ( $draft_id <= 0 ) {
			return;
		}

		$draft = Drafts::get( $draft_id );
		if ( null === $draft || ! is_array( $draft['review'] ) ) {
			return;
		}

		$review = $draft['review'];
		if ( 'awaiting_payment' !== (string) ( $review['status'] ?? '' ) ) {
			return;
		}

		if ( (int) ( $review['order_id'] ?? 0 ) !== $order_id ) {
			return;
		}

		self::mark_paid( $draft_id, $review, 'wc-order:' . $order_id, 0 );
	}

	/**
	 * Manually confirm the payment of an awaiting review (staff, offline payment).
	 *
	 * @param int    $draft_id  Draft post id.
	 * @param string $reference Payment reference.
	 * @return array<string, mixed>|\WP_Error Updated draft payload.
	 */
	public static function confirm_manual( int $draft_id, string $reference ) {
		$draft = Drafts::get( $draft_id );
		if ( null === $draft ) {
			return new \WP_Error( 'vk_contract_not_found', 'پیش‌نویس پیدا نشد.', array( 'status' => 404 ) );
		}

		$review = is_array( $draft['review'] ) ? $draft['review'] : null;
		if ( null === $review || 'awaiting_payment' !== (string) ( $review['status'] ?? '' ) ) {
			return new \WP_Error( 'vk_contract_review_status', 'این سند در انتظار پرداخت بازبینی نیست.', array( 'status' => 409 ) );
		}

		$reference = sanitize_text_field( $reference );
		if ( '' === $reference ) {
			return new \WP_Error( 'vk_contract_review_reference', 'شماره‌ی پیگیری پرداخت را وارد کنید.', array( 'status' => 400 ) );
		}

		self::mark_paid( $draft_id, $review, $reference, get_current_user_id() );

		return Drafts::get( $draft_id );
	}

	/**
	 * Mark a review record as paid and log the event.
	 *
	 * @param int                  $draft_id    Draft post id.
	 * @param array<string, mixed> $review      Review record.
	 * @param string               $reference   Payment reference.
	 * @param int                  $confirmed_by User id of the staff member (0 for the gateway).
	 * @return void
	 */
	private static function mark_paid( int $draft_id, array $review, string $reference, int $confirmed_by ): void {
		$review['status']       = 'paid';
		$review['paid_at']      = gmdate( 'Y-m-d H:i:s' );
		$review['reference']    = $reference;
		$review['confirmed_by'] = $confirmed_by;

		Drafts::save_review( $draft_id, $review, 'review_paid' );

		AuditLog::log(
			'contract_review_paid',
			array(
				'object_type' => 'contract_draft',
				'object_id'   => $draft_id,
				'meta'        => array(
					'order'  => (int) ( $review['order_id'] ?? 0 ),
					'amount' => (int) ( $review['amount'] ?? 0 ),
					'manual' => $confirmed_by > 0,
				),
			)
		);
	}
}
