<?php
/**
 * Payment bridge to WooCommerce for service requests.
 *
 * WooCommerce is optional: when it is not active the plugin reports that
 * clearly and the office can confirm a payment manually through REST.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\PaymentRules;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Payments {

	/**
	 * Whether WooCommerce can create orders on this site.
	 *
	 * @return bool
	 */
	public static function is_available(): bool {
		return class_exists( 'WooCommerce' ) && function_exists( 'wc_create_order' );
	}

	/**
	 * Create (or reuse) a WooCommerce order for a request awaiting payment.
	 *
	 * @param int $request_id Request id.
	 * @param int $actor      Acting user id.
	 * @return array<string, mixed>|\WP_Error Checkout data.
	 */
	public static function create_order_for_request( int $request_id, int $actor = 0 ) {
		$row = Requests::get( $request_id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( Statuses::AWAITING_PAYMENT !== $row['status'] ) {
			return new \WP_Error( 'vk_payment_status', 'سفارش در انتظار پرداخت نیست.', array( 'status' => 409 ) );
		}

		$amount = (int) ( $row['details']['amount'] ?? 0 );
		if ( $amount <= 0 ) {
			return new \WP_Error( 'vk_payment_amount', 'مبلغ سفارش هنوز برآورد نشده است.', array( 'status' => 409 ) );
		}

		if ( ! self::is_available() ) {
			return new \WP_Error( 'vk_payment_unavailable', 'فروشگاه ووکامرس روی این سایت فعال نیست؛ پرداخت را می‌توانید با پشتیبانی هماهنگ کنید.', array( 'status' => 503 ) );
		}

		if ( null !== $row['order_id'] && function_exists( 'wc_get_order' ) ) {
			$existing = wc_get_order( (int) $row['order_id'] );
			if ( $existing ) {
				return array(
					'order_id'    => (int) $existing->get_id(),
					'payment_url' => $existing->get_checkout_payment_url(),
					'amount'      => $amount,
				);
			}
		}

		$order = wc_create_order(
			array(
				'customer_id' => (int) $row['user_id'],
				'created_via' => 'vk-legal-commerce',
			)
		);
		if ( is_wp_error( $order ) ) {
			return $order;
		}

		$title = (string) ( $row['details']['service']['title'] ?? 'خدمت حقوقی' );

		$item = new \WC_Order_Item_Fee();
		$item->set_name( 'خدمت حقوقی: ' . $title );
		$item->set_amount( $amount );
		$item->set_total( $amount );
		$order->add_item( $item );
		$order->update_meta_data( '_vk_service_request_id', $request_id );
		$order->calculate_totals();
		$order->save();

		Requests::attach_order( $request_id, (int) $order->get_id() );

		AuditLog::log(
			'service_request_checkout_created',
			array(
				'object_type' => 'service_request',
				'object_id'   => $request_id,
				'meta'        => array(
					'order'  => (int) $order->get_id(),
					'amount' => $amount,
				),
			)
		);

		return array(
			'order_id'    => (int) $order->get_id(),
			'payment_url' => $order->get_checkout_payment_url(),
			'amount'      => $amount,
		);
	}

	/**
	 * Confirm a request payment when its WooCommerce order is paid.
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

		$request_id = (int) $order->get_meta( '_vk_service_request_id' );
		if ( $request_id <= 0 ) {
			return;
		}

		$row = Requests::get( $request_id );
		if ( ! $row ) {
			return;
		}

		if ( ! in_array( $row['status'], array( Statuses::AWAITING_PAYMENT, Statuses::PAID ), true ) ) {
			return;
		}

		Requests::confirm_payment( $request_id, 'wc-order:' . $order_id, 0 );
	}
}
