<?php
/**
 * Payment bridge to WooCommerce for consultation appointments.
 *
 * WooCommerce is optional: when it is not active the plugin says so clearly
 * and the office can confirm a payment manually through REST or the admin
 * list.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\PaymentRules;
use VKLegalCommerce\Core\Settings;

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
	 * Start (or resume) the payment of an appointment through WooCommerce.
	 *
	 * @param int $appointment_id Appointment id.
	 * @param int $actor          Acting user id (the owner).
	 * @return array<string, mixed>|\WP_Error Checkout data.
	 */
	public static function create_checkout( int $appointment_id, int $actor ) {
		$row = Appointments::get( $appointment_id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_consult_not_found', 'نوبت مشاوره پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( (int) $row['user_id'] !== $actor ) {
			return new \WP_Error( 'vk_consult_checkout_forbidden', 'فقط صاحب نوبت می‌تواند پرداخت را آغاز کند.', array( 'status' => 403 ) );
		}

		if ( Statuses::AWAITING_PAYMENT !== $row['status'] ) {
			return new \WP_Error( 'vk_consult_payment_status', 'این نوبت در انتظار پرداخت نیست.', array( 'status' => 409 ) );
		}

		$amount = (int) ( $row['details']['amount'] ?? 0 );
		if ( $amount <= 0 ) {
			return new \WP_Error( 'vk_consult_payment_amount', 'مبلغ نوبت مشخص نشده است.', array( 'status' => 409 ) );
		}

		if ( ! self::is_available() ) {
			return new \WP_Error( 'vk_consult_payment_unavailable', 'فروشگاه ووکامرس روی این سایت فعال نیست؛ پرداخت را می‌توانید با پشتیبانی هماهنگ کنید.', array( 'status' => 503 ) );
		}

		if ( null !== $row['order_id'] && function_exists( 'wc_get_order' ) ) {
			$existing = wc_get_order( (int) $row['order_id'] );
			if ( $existing && ! ( method_exists( $existing, 'is_paid' ) && $existing->is_paid() ) ) {
				return array(
					'order_id'    => (int) $existing->get_id(),
					'payment_url' => (string) $existing->get_checkout_payment_url(),
					'amount'      => $amount,
					'currency'    => (string) ( $row['details']['currency'] ?? Settings::get( 'currency', 'IRT' ) ),
				);
			}
		}

		$order = wc_create_order(
			array(
				'customer_id' => (int) $row['user_id'],
				'created_via' => 'vk-legal-consultations',
			)
		);
		if ( is_wp_error( $order ) ) {
			return $order;
		}

		$title = 'مشاوره‌ی آنلاین — ' . Types::field_label( (string) $row['service_type'] ) . ' — ' .
			Types::mode_label( (string) $row['mode'] ) . ' — ' . Jalali::format_utc( (string) $row['starts_at'] );

		$item = new \WC_Order_Item_Fee();
		$item->set_name( $title );
		$item->set_amount( $amount );
		$item->set_total( $amount );
		$order->add_item( $item );
		$order->update_meta_data( '_vk_appointment_id', $appointment_id );
		$order->calculate_totals();
		$order->save();

		Appointments::attach_order( $appointment_id, (int) $order->get_id() );

		AuditLog::log(
			'consultation_checkout_created',
			array(
				'object_type' => 'consultation',
				'object_id'   => $appointment_id,
				'meta'        => array(
					'order'  => (int) $order->get_id(),
					'amount' => $amount,
				),
			)
		);

		return array(
			'order_id'    => (int) $order->get_id(),
			'payment_url' => (string) $order->get_checkout_payment_url(),
			'amount'      => $amount,
			'currency'    => (string) ( $row['details']['currency'] ?? Settings::get( 'currency', 'IRT' ) ),
		);
	}

	/**
	 * Confirm the appointment payment when its WooCommerce order is paid.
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

		$appointment_id = (int) $order->get_meta( '_vk_appointment_id' );
		if ( $appointment_id <= 0 ) {
			$found          = Appointments::find_by_order( $order_id );
			$appointment_id = $found ? (int) $found['id'] : 0;
		}
		if ( $appointment_id <= 0 ) {
			return;
		}

		$row = Appointments::get( $appointment_id );
		if ( ! $row ) {
			return;
		}

		if ( ! in_array( $row['status'], array( Statuses::AWAITING_PAYMENT, Statuses::CONFIRMED ), true ) ) {
			return;
		}

		if ( null !== $row['order_id'] && (int) $row['order_id'] !== $order_id ) {
			return;
		}

		Appointments::confirm_payment( $appointment_id, 'wc-order:' . $order_id, 0 );
	}

	/**
	 * Manually confirm a payment (staff, offline payment).
	 *
	 * @param int    $appointment_id Appointment id.
	 * @param string $reference      Payment reference.
	 * @return array<string, mixed>|\WP_Error Updated appointment payload.
	 */
	public static function confirm_manual( int $appointment_id, string $reference ) {
		$reference = sanitize_text_field( $reference );
		if ( '' === $reference ) {
			return new \WP_Error( 'vk_consult_payment_reference', 'شماره‌ی پیگیری پرداخت را وارد کنید.', array( 'status' => 400 ) );
		}

		$result = Appointments::confirm_payment( $appointment_id, $reference, get_current_user_id() );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$row = Appointments::get( $appointment_id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_consult_not_found', 'نوبت مشاوره پیدا نشد.', array( 'status' => 404 ) );
		}

		return Appointments::format( $row );
	}
}
