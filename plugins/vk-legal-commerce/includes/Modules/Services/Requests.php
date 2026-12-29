<?php
/**
 * Service request repository: order flow, messages, invoices and history.
 *
 * The request row keeps its existing schema; the service snapshot, form
 * fields, estimate amount, payment reference, delivered files and invoice
 * live in the details JSON column.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\Settings;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Requests {

	/**
	 * Service request table name.
	 *
	 * @return string
	 */
	public static function table(): string {
		global $wpdb;

		return $wpdb->prefix . 'vk_service_requests';
	}

	/**
	 * Messages table name.
	 *
	 * @return string
	 */
	public static function messages_table(): string {
		global $wpdb;

		return $wpdb->prefix . 'vk_messages';
	}

	/**
	 * Normalize a raw row and decode its details JSON.
	 *
	 * @param array<string, mixed> $row Raw database row.
	 * @return array<string, mixed>
	 */
	private static function hydrate( array $row ): array {
		$details = json_decode( (string) ( $row['details'] ?? '' ), true );

		$row['id']          = (int) $row['id'];
		$row['order_id']    = (int) ( $row['order_id'] ?? 0 ) > 0 ? (int) $row['order_id'] : null;
		$row['user_id']     = (int) $row['user_id'];
		$row['org_id']      = (int) ( $row['org_id'] ?? 0 ) > 0 ? (int) $row['org_id'] : null;
		$row['service_id']  = (int) ( $row['service_id'] ?? 0 );
		$row['assigned_to'] = (int) ( $row['assigned_to'] ?? 0 ) > 0 ? (int) $row['assigned_to'] : null;
		$row['status']      = (string) $row['status'];
		$row['details']     = is_array( $details ) ? $details : array();
		$row['created_at']  = (string) $row['created_at'];
		$row['updated_at']  = (string) $row['updated_at'];

		return $row;
	}

	/**
	 * Get one service request by id.
	 *
	 * @param int $id Request id.
	 * @return array<string, mixed>|null
	 */
	public static function get( int $id ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ), ARRAY_A );

		return $row ? self::hydrate( $row ) : null;
	}

	/**
	 * Find the service request attached to a WooCommerce order.
	 *
	 * @param int $order_id Order id.
	 * @return array<string, mixed>|null
	 */
	public static function find_by_order( int $order_id ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE order_id = %d ORDER BY id DESC LIMIT 1", $order_id ) );

		return $id > 0 ? self::get( $id ) : null;
	}

	/**
	 * Validate and sanitize the order form fields.
	 *
	 * @param array<string, mixed> $input Raw form input.
	 * @return array<string, string>|\WP_Error
	 */
	private static function sanitize_form( array $input ) {
		$form = array(
			'full_name'   => sanitize_text_field( (string) ( $input['full_name'] ?? '' ) ),
			'phone'       => sanitize_text_field( (string) ( $input['phone'] ?? '' ) ),
			'subject'     => sanitize_text_field( (string) ( $input['subject'] ?? '' ) ),
			'description' => sanitize_textarea_field( (string) ( $input['description'] ?? '' ) ),
			'national_id' => sanitize_text_field( (string) ( $input['national_id'] ?? '' ) ),
		);

		if ( mb_strlen( $form['full_name'] ) < 2 ) {
			return new \WP_Error( 'vk_form_name', 'نام و نام خانوادگی را کامل بنویسید.', array( 'status' => 400 ) );
		}

		$digits = (string) preg_replace( '/[^0-9+]/', '', $form['phone'] );
		if ( strlen( $digits ) < 10 ) {
			return new \WP_Error( 'vk_form_phone', 'شماره‌ی تماس معتبر وارد کنید.', array( 'status' => 400 ) );
		}

		if ( mb_strlen( $form['subject'] ) < 3 ) {
			return new \WP_Error( 'vk_form_subject', 'موضوع درخواست را کوتاه‌تر از سه نویسه ننویسید.', array( 'status' => 400 ) );
		}

		if ( mb_strlen( $form['description'] ) < 10 ) {
			return new \WP_Error( 'vk_form_description', 'شرح درخواست باید دست‌کم ده نویسه باشد.', array( 'status' => 400 ) );
		}

		return $form;
	}

	/**
	 * Append one entry to the request history, keeping the latest entries.
	 *
	 * @param array<string, mixed> $details Details array (by reference).
	 * @param string               $from    Previous status.
	 * @param string               $to      New status.
	 * @param int                  $actor   Acting user id.
	 * @param string               $note    Short note.
	 * @return void
	 */
	private static function append_history( array &$details, string $from, string $to, int $actor, string $note = '' ): void {
		$history = isset( $details['history'] ) && is_array( $details['history'] ) ? $details['history'] : array();
		$history[] = array(
			'from' => $from,
			'to'   => $to,
			'by'   => $actor,
			'at'   => gmdate( 'Y-m-d H:i:s' ),
			'note' => sanitize_text_field( $note ),
		);

		$details['history'] = array_slice( $history, -200 );
	}

	/**
	 * Update a request row status, details and optional columns.
	 *
	 * @param int                  $id      Request id.
	 * @param string               $status  New status.
	 * @param array<string, mixed> $details Decoded details.
	 * @param array<string, mixed> $columns Extra columns: assigned_to or order_id.
	 * @return bool
	 */
	private static function save( int $id, string $status, array $details, array $columns = array() ): bool {
		global $wpdb;

		$data = array_merge(
			array(
				'status'     => $status,
				'details'    => wp_json_encode( $details, JSON_UNESCAPED_UNICODE ),
				'updated_at' => gmdate( 'Y-m-d H:i:s' ),
			),
			$columns
		);

		$formats = array();
		foreach ( array_keys( $data ) as $key ) {
			$formats[] = in_array( $key, array( 'assigned_to', 'order_id', 'org_id', 'user_id' ), true ) ? '%d' : '%s';
		}

		return false !== $wpdb->update( self::table(), $data, array( 'id' => $id ), $formats, array( '%d' ) );
	}

	/**
	 * Create a service request from the order form.
	 *
	 * @param int                  $user_id    Owner user id.
	 * @param string               $service_id Service id from the catalog.
	 * @param array<string, mixed> $input      Form input.
	 * @return int|\WP_Error Request id.
	 */
	public static function create( int $user_id, string $service_id, array $input ) {
		$service = Catalog::get( $service_id );
		if ( ! $service ) {
			return new \WP_Error( 'vk_service_unknown', 'خدمت انتخاب‌شده پیدا نشد.', array( 'status' => 400 ) );
		}

		$form = self::sanitize_form( $input );
		if ( is_wp_error( $form ) ) {
			return $form;
		}

		$amount = 'fixed' === $service['mode'] ? (int) $service['price'] : 0;
		$status = $amount > 0 ? Statuses::AWAITING_PAYMENT : Statuses::NEW_REQUEST;
		$now    = gmdate( 'Y-m-d H:i:s' );

		$details = array(
			'service'    => array(
				'id'            => (string) $service['id'],
				'title'         => (string) $service['title'],
				'mode'          => (string) $service['mode'],
				'price'         => (int) $service['price'],
				'delivery_days' => (int) $service['delivery_days'],
			),
			'form'       => $form,
			'amount'     => $amount,
			'currency'   => (string) Settings::get( 'currency', 'IRT' ),
			'payment'    => null,
			'invoice'    => null,
			'deliveries' => array(),
			'history'    => array(
				array(
					'from' => '',
					'to'   => $status,
					'by'   => $user_id,
					'at'   => $now,
					'note' => 'ثبت درخواست',
				),
			),
		);

		global $wpdb;
		$inserted = $wpdb->insert(
			self::table(),
			array(
				'order_id'    => 0,
				'user_id'     => $user_id,
				'org_id'      => 0,
				'service_id'  => 0,
				'status'      => $status,
				'assigned_to' => 0,
				'details'     => wp_json_encode( $details, JSON_UNESCAPED_UNICODE ),
				'created_at'  => $now,
				'updated_at'  => $now,
			),
			array( '%d', '%d', '%d', '%d', '%s', '%d', '%s', '%s', '%s' )
		);

		if ( ! $inserted ) {
			return new \WP_Error( 'vk_request_create_failed', 'ثبت درخواست ممکن نشد.', array( 'status' => 500 ) );
		}

		$id = (int) $wpdb->insert_id;

		AuditLog::log(
			'service_request_created',
			array(
				'object_type' => 'service_request',
				'object_id'   => $id,
				'meta'        => array(
					'service' => (string) $service['id'],
					'status'  => $status,
				),
			)
		);

		return $id;
	}

	/**
	 * Move a request to another status following the allowed transitions.
	 *
	 * @param int    $id    Request id.
	 * @param string $to    Target status.
	 * @param int    $actor Acting user id.
	 * @param string $note  Short history note.
	 * @return true|\WP_Error
	 */
	public static function set_status( int $id, string $to, int $actor, string $note = '' ) {
		if ( ! Statuses::is_valid( $to ) ) {
			return new \WP_Error( 'vk_status_invalid', 'وضعیت مقصد نامعتبر است.', array( 'status' => 400 ) );
		}

		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( $row['status'] === $to ) {
			return true;
		}

		if ( ! Statuses::can_transition( $row['status'], $to ) ) {
			return new \WP_Error( 'vk_status_transition', 'تغییر وضعیت از این مرحله به مرحله‌ی بعد مجاز نیست.', array( 'status' => 409 ) );
		}

		$details = $row['details'];
		self::append_history( $details, $row['status'], $to, $actor, $note );

		if ( ! self::save( $id, $to, $details ) ) {
			return new \WP_Error( 'vk_request_save_failed', 'ذخیره‌ی وضعیت ممکن نشد.', array( 'status' => 500 ) );
		}

		AuditLog::log(
			'service_request_status_changed',
			array(
				'object_type' => 'service_request',
				'object_id'   => $id,
				'meta'        => array(
					'from' => $row['status'],
					'to'   => $to,
				),
			)
		);

		return true;
	}

	/**
	 * Assign a request to a legal expert.
	 *
	 * @param int $id        Request id.
	 * @param int $expert_id Expert user id.
	 * @param int $actor     Acting user id.
	 * @return true|\WP_Error
	 */
	public static function assign( int $id, int $expert_id, int $actor ) {
		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! get_userdata( $expert_id ) ) {
			return new \WP_Error( 'vk_expert_not_found', 'کارشناس پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! user_can( $expert_id, 'vk_review_documents' ) ) {
			return new \WP_Error( 'vk_expert_cap', 'کاربر انتخاب‌شده دسترسی بررسی مدارک ندارد.', array( 'status' => 400 ) );
		}

		if ( ! in_array( $row['status'], array( Statuses::PAID, Statuses::IN_REVIEW, Statuses::AWAITING_INFO, Statuses::DELIVERED ), true ) ) {
			return new \WP_Error( 'vk_assign_status', 'سفارش در وضعیتی نیست که بتوان کارشناس به آن ارجاع داد.', array( 'status' => 409 ) );
		}

		$status  = Statuses::PAID === $row['status'] ? Statuses::IN_REVIEW : $row['status'];
		$details = $row['details'];
		self::append_history( $details, $row['status'], $status, $actor, 'ارجاع به کارشناس' );

		if ( ! self::save( $id, $status, $details, array( 'assigned_to' => $expert_id ) ) ) {
			return new \WP_Error( 'vk_request_save_failed', 'ذخیره‌ی ارجاع ممکن نشد.', array( 'status' => 500 ) );
		}

		AuditLog::log(
			'service_request_assigned',
			array(
				'object_type' => 'service_request',
				'object_id'   => $id,
				'meta'        => array( 'expert' => $expert_id ),
			)
		);

		return true;
	}

	/**
	 * Record the price estimate of a request and move it to awaiting payment.
	 *
	 * @param int $id     Request id.
	 * @param int $amount Amount in site currency.
	 * @param int $actor  Acting user id.
	 * @return true|\WP_Error
	 */
	public static function estimate( int $id, int $amount, int $actor ) {
		$amount = absint( $amount );
		if ( $amount <= 0 ) {
			return new \WP_Error( 'vk_estimate_amount', 'مبلغ برآورد باید بزرگ‌تر از صفر باشد.', array( 'status' => 400 ) );
		}

		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! in_array( $row['status'], array( Statuses::NEW_REQUEST, Statuses::AWAITING_PAYMENT ), true ) ) {
			return new \WP_Error( 'vk_estimate_status', 'برای این سفارش در این وضعیت نمی‌توان برآورد ثبت کرد.', array( 'status' => 409 ) );
		}

		$status                 = Statuses::NEW_REQUEST === $row['status'] ? Statuses::AWAITING_PAYMENT : $row['status'];
		$details                = $row['details'];
		$details['amount']      = $amount;
		$details['estimate']    = array(
			'amount' => $amount,
			'by'     => $actor,
			'at'     => gmdate( 'Y-m-d H:i:s' ),
		);
		self::append_history( $details, $row['status'], $status, $actor, 'ثبت برآورد' );

		if ( ! self::save( $id, $status, $details ) ) {
			return new \WP_Error( 'vk_request_save_failed', 'ذخیره‌ی برآورد ممکن نشد.', array( 'status' => 500 ) );
		}

		AuditLog::log(
			'service_request_estimated',
			array(
				'object_type' => 'service_request',
				'object_id'   => $id,
				'meta'        => array( 'amount' => $amount ),
			)
		);

		return true;
	}

	/**
	 * Mark a request as paid. Repeated gateway callbacks are idempotent.
	 *
	 * @param int    $id        Request id.
	 * @param string $reference Payment reference from the gateway or office.
	 * @param int    $actor     Acting user id (0 for gateway callbacks).
	 * @return true|\WP_Error
	 */
	public static function confirm_payment( int $id, string $reference, int $actor = 0 ) {
		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( in_array( $row['status'], array( Statuses::PAID, Statuses::IN_REVIEW, Statuses::AWAITING_INFO, Statuses::DELIVERED, Statuses::APPROVED ), true ) ) {
			return true;
		}

		if ( Statuses::AWAITING_PAYMENT !== $row['status'] ) {
			return new \WP_Error( 'vk_payment_status', 'این سفارش در انتظار پرداخت نیست.', array( 'status' => 409 ) );
		}

		if ( (int) ( $row['details']['amount'] ?? 0 ) <= 0 ) {
			return new \WP_Error( 'vk_payment_amount', 'مبلغ سفارش مشخص نشده است.', array( 'status' => 409 ) );
		}

		$details              = $row['details'];
		$details['payment']   = array(
			'reference'    => sanitize_text_field( $reference ),
			'confirmed_at' => gmdate( 'Y-m-d H:i:s' ),
			'confirmed_by' => $actor,
		);
		self::append_history( $details, $row['status'], Statuses::PAID, $actor, 'تأیید پرداخت' );

		if ( ! self::save( $id, Statuses::PAID, $details ) ) {
			return new \WP_Error( 'vk_request_save_failed', 'ذخیره‌ی پرداخت ممکن نشد.', array( 'status' => 500 ) );
		}

		AuditLog::log(
			'service_request_paid',
			array(
				'object_type' => 'service_request',
				'object_id'   => $id,
				'meta'        => array( 'reference' => sanitize_text_field( $reference ) ),
			)
		);

		return true;
	}

	/**
	 * Add a message to the request correspondence.
	 *
	 * A client reply while the request waits for more information moves it
	 * back to expert review.
	 *
	 * @param int    $id        Request id.
	 * @param int    $author_id Author user id.
	 * @param string $body      Message body.
	 * @param string $role      Author role: client, expert or staff.
	 * @return int|\WP_Error Message id.
	 */
	public static function add_message( int $id, int $author_id, string $body, string $role = 'client' ) {
		$body = trim( sanitize_textarea_field( $body ) );
		if ( mb_strlen( $body ) < 2 ) {
			return new \WP_Error( 'vk_message_empty', 'متن پیام را بنویسید.', array( 'status' => 400 ) );
		}

		if ( ! in_array( $role, array( 'client', 'expert', 'staff' ), true ) ) {
			$role = 'client';
		}

		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( 'client' === $role && Statuses::AWAITING_INFO === $row['status'] && Statuses::can_transition( $row['status'], Statuses::IN_REVIEW ) ) {
			$details = $row['details'];
			self::append_history( $details, $row['status'], Statuses::IN_REVIEW, $author_id, 'پاسخ مشتری به درخواست اطلاعات' );

			if ( self::save( $id, Statuses::IN_REVIEW, $details ) ) {
				AuditLog::log(
					'service_request_status_changed',
					array(
						'object_type' => 'service_request',
						'object_id'   => $id,
						'meta'        => array(
							'from' => $row['status'],
							'to'   => Statuses::IN_REVIEW,
						),
					)
				);
			}
		}

		global $wpdb;
		$wpdb->insert(
			self::messages_table(),
			array(
				'user_id'     => (int) $row['user_id'],
				'request_id'  => $id,
				'author_id'   => $author_id,
				'author_role' => $role,
				'body'        => $body,
				'created_at'  => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%d', '%d', '%d', '%s', '%s', '%s' )
		);

		$message_id = (int) $wpdb->insert_id;
		if ( $message_id <= 0 ) {
			return new \WP_Error( 'vk_message_failed', 'ثبت پیام ممکن نشد.', array( 'status' => 500 ) );
		}

		return $message_id;
	}

	/**
	 * Ask the client for more information and add the note as a message.
	 *
	 * @param int    $id        Request id.
	 * @param int    $author_id Author user id.
	 * @param string $note      Request text.
	 * @param string $role      Author role.
	 * @return true|\WP_Error
	 */
	public static function request_info( int $id, int $author_id, string $note, string $role = 'expert' ) {
		$note = trim( sanitize_textarea_field( $note ) );
		if ( mb_strlen( $note ) < 2 ) {
			return new \WP_Error( 'vk_info_note', 'متن درخواست اطلاعات تکمیلی را بنویسید.', array( 'status' => 400 ) );
		}

		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! in_array( $row['status'], array( Statuses::IN_REVIEW, Statuses::AWAITING_INFO ), true ) ) {
			return new \WP_Error( 'vk_info_status', 'درخواست اطلاعات تکمیلی در این وضعیت مجاز نیست.', array( 'status' => 409 ) );
		}

		if ( Statuses::IN_REVIEW === $row['status'] ) {
			$moved = self::set_status( $id, Statuses::AWAITING_INFO, $author_id, 'درخواست اطلاعات تکمیلی' );
			if ( is_wp_error( $moved ) ) {
				return $moved;
			}
		}

		$message = self::add_message( $id, $author_id, $note, $role );
		if ( is_wp_error( $message ) ) {
			return $message;
		}

		return true;
	}

	/**
	 * Deliver the result of a request and record the delivery.
	 *
	 * @param int    $id       Request id.
	 * @param int    $author   Acting expert or staff user id.
	 * @param string $note     Delivery note.
	 * @param int[]  $file_ids Private files attached to the delivery.
	 * @param string $role     Author role for the note message.
	 * @return true|\WP_Error
	 */
	public static function deliver( int $id, int $author, string $note, array $file_ids = array(), string $role = 'expert' ) {
		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! in_array( $row['status'], array( Statuses::IN_REVIEW, Statuses::AWAITING_INFO ), true ) ) {
			return new \WP_Error( 'vk_deliver_status', 'تحویل نتیجه در این وضعیت مجاز نیست.', array( 'status' => 409 ) );
		}

		$ids = array_values( array_unique( array_filter( array_map( 'absint', $file_ids ) ) ) );
		if ( ! empty( $ids ) ) {
			$attached = array_map(
				static fn( array $file ): int => (int) $file['id'],
				PrivateStorage::for_request( $id )
			);
			$extra = array_diff( $ids, $attached );
			if ( ! empty( $extra ) ) {
				return new \WP_Error( 'vk_deliver_file', 'برخی پیوست‌ها به این سفارش تعلق ندارند.', array( 'status' => 400 ) );
			}
		}

		$note = sanitize_textarea_field( $note );
		$moved = self::set_status( $id, Statuses::DELIVERED, $author, '' !== $note ? $note : 'تحویل نتیجه' );
		if ( is_wp_error( $moved ) ) {
			return $moved;
		}

		$fresh   = self::get( $id );
		$details = $fresh ? $fresh['details'] : array();
		$details['deliveries']   = isset( $details['deliveries'] ) && is_array( $details['deliveries'] ) ? $details['deliveries'] : array();
		$details['deliveries'][] = array(
			'note'  => $note,
			'files' => $ids,
			'by'    => $author,
			'at'    => gmdate( 'Y-m-d H:i:s' ),
		);

		if ( ! self::save( $id, Statuses::DELIVERED, $details ) ) {
			return new \WP_Error( 'vk_request_save_failed', 'ذخیره‌ی تحویل ممکن نشد.', array( 'status' => 500 ) );
		}

		if ( '' !== $note ) {
			$message = self::add_message( $id, $author, $note, $role );
			if ( is_wp_error( $message ) ) {
				return $message;
			}
		}

		AuditLog::log(
			'service_request_delivered',
			array(
				'object_type' => 'service_request',
				'object_id'   => $id,
				'meta'        => array( 'files' => count( $ids ) ),
			)
		);

		return true;
	}

	/**
	 * Customer approval of a delivered request and invoice issuance.
	 *
	 * @param int $id       Request id.
	 * @param int $owner_id Customer user id.
	 * @return array<string, mixed>|\WP_Error Invoice data.
	 */
	public static function approve( int $id, int $owner_id ) {
		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( (int) $row['user_id'] !== $owner_id ) {
			return new \WP_Error( 'vk_approve_forbidden', 'فقط مشتری می‌تواند نتیجه را تأیید کند.', array( 'status' => 403 ) );
		}

		if ( Statuses::DELIVERED !== $row['status'] ) {
			return new \WP_Error( 'vk_approve_status', 'سفارش در وضعیت تحویل‌شده نیست.', array( 'status' => 409 ) );
		}

		$moved = self::set_status( $id, Statuses::APPROVED, $owner_id, 'تأیید مشتری' );
		if ( is_wp_error( $moved ) ) {
			return $moved;
		}

		$fresh   = self::get( $id );
		$details = $fresh ? $fresh['details'] : array();
		$invoice = array(
			'number'    => sprintf( 'VK%s-%05d', gmdate( 'ym' ), $id ),
			'amount'    => (int) ( $details['amount'] ?? 0 ),
			'currency'  => (string) ( $details['currency'] ?? 'IRT' ),
			'issued_at' => gmdate( 'Y-m-d H:i:s' ),
			'paid_at'   => isset( $details['payment']['confirmed_at'] ) ? (string) $details['payment']['confirmed_at'] : null,
			'reference' => isset( $details['payment']['reference'] ) ? (string) $details['payment']['reference'] : '',
			'service'   => (string) ( $details['service']['title'] ?? '' ),
		);

		$details['invoice'] = $invoice;
		if ( ! self::save( $id, Statuses::APPROVED, $details ) ) {
			return new \WP_Error( 'vk_request_save_failed', 'صدور فاکتور ممکن نشد.', array( 'status' => 500 ) );
		}

		AuditLog::log(
			'service_request_approved',
			array(
				'object_type' => 'service_request',
				'object_id'   => $id,
				'meta'        => array( 'invoice' => $invoice['number'] ),
			)
		);

		return $invoice;
	}

	/**
	 * Invoice of a request, when issued.
	 *
	 * @param int $id Request id.
	 * @return array<string, mixed>|null
	 */
	public static function invoice( int $id ): ?array {
		$row = self::get( $id );

		return $row && isset( $row['details']['invoice'] ) && is_array( $row['details']['invoice'] ) ? $row['details']['invoice'] : null;
	}

	/**
	 * Attach a WooCommerce order to a request.
	 *
	 * @param int $id       Request id.
	 * @param int $order_id Order id.
	 * @return true|\WP_Error
	 */
	public static function attach_order( int $id, int $order_id ) {
		$row = self::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		$details             = $row['details'];
		$details['order_id'] = $order_id;

		if ( ! self::save( $id, $row['status'], $details, array( 'order_id' => $order_id ) ) ) {
			return new \WP_Error( 'vk_request_save_failed', 'اتصال سفارش فروشگاه ممکن نشد.', array( 'status' => 500 ) );
		}

		return true;
	}

	/**
	 * Correspondence of a request.
	 *
	 * @param int $id    Request id.
	 * @param int $limit Maximum messages.
	 * @return array<int, array<string, mixed>>
	 */
	public static function messages( int $id, int $limit = 200 ): array {
		global $wpdb;
		$table = self::messages_table();
		$limit = max( 1, min( 500, $limit ) );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare( "SELECT id, author_id, author_role, body, created_at, read_at FROM {$table} WHERE request_id = %d ORDER BY id ASC LIMIT %d", $id, $limit ),
			ARRAY_A
		);

		return array_map(
			static function ( array $message ): array {
				$user = get_userdata( (int) $message['author_id'] );

				return array(
					'id'          => (int) $message['id'],
					'author_id'   => (int) $message['author_id'],
					'author_role' => (string) $message['author_role'],
					'author_name' => $user ? (string) $user->display_name : '',
					'body'        => (string) $message['body'],
					'created_at'  => (string) $message['created_at'],
				);
			},
			$rows
		);
	}

	/**
	 * Requests owned by a user, newest first.
	 *
	 * @param int $user_id Owner user id.
	 * @param int $limit   Maximum rows.
	 * @return array<int, array<string, mixed>>
	 */
	public static function list_for_user( int $user_id, int $limit = 100 ): array {
		global $wpdb;
		$table = self::table();
		$limit = max( 1, min( 500, $limit ) );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d ORDER BY id DESC LIMIT %d", $user_id, $limit ),
			ARRAY_A
		);

		return array_map( array( self::class, 'hydrate' ), $rows );
	}

	/**
	 * Latest requests of all customers for the admin screen.
	 *
	 * @param int $limit Maximum rows.
	 * @return array<int, array<string, mixed>>
	 */
	public static function list_recent( int $limit = 100 ): array {
		global $wpdb;
		$table = self::table();
		$limit = max( 1, min( 500, $limit ) );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$table} ORDER BY id DESC LIMIT %d", $limit ),
			ARRAY_A
		);

		return array_map( array( self::class, 'hydrate' ), $rows );
	}

	/**
	 * Capabilities of a user, as required by the pure Access rules.
	 *
	 * @param int $user_id User id.
	 * @return string[]
	 */
	public static function user_caps( int $user_id ): array {
		$user = get_userdata( $user_id );
		if ( ! $user ) {
			return array();
		}

		$allcaps = (array) ( $user->allcaps ?? array() );

		return array_keys( array_filter( $allcaps ) );
	}

	/**
	 * Whether a user may read the request.
	 *
	 * @param array<string, mixed> $row       Request row.
	 * @param int                  $viewer_id Viewer user id.
	 * @return bool
	 */
	public static function can_view( array $row, int $viewer_id ): bool {
		return Access::can_view_request(
			(int) $row['user_id'],
			$row['assigned_to'],
			$viewer_id,
			self::user_caps( $viewer_id )
		);
	}

	/**
	 * Whether a user may download the private files of the request.
	 *
	 * @param array<string, mixed> $row       Request row.
	 * @param int                  $viewer_id Viewer user id.
	 * @return bool
	 */
	public static function can_view_file( array $row, int $viewer_id ): bool {
		return Access::can_view_file(
			(int) $row['user_id'],
			$row['assigned_to'],
			$viewer_id,
			self::user_caps( $viewer_id )
		);
	}

	/**
	 * Short request summary for list responses.
	 *
	 * @param array<string, mixed> $row Request row.
	 * @return array<string, mixed>
	 */
	public static function summarize( array $row ): array {
		$details = $row['details'];

		return array(
			'id'           => (int) $row['id'],
			'status'       => (string) $row['status'],
			'status_label' => Statuses::label( (string) $row['status'] ),
			'service'      => isset( $details['service'] ) && is_array( $details['service'] ) ? $details['service'] : null,
			'subject'      => (string) ( $details['form']['subject'] ?? '' ),
			'amount'       => (int) ( $details['amount'] ?? 0 ),
			'currency'     => (string) ( $details['currency'] ?? 'IRT' ),
			'assigned_to'  => $row['assigned_to'],
			'order_id'     => $row['order_id'],
			'created_at'   => (string) $row['created_at'],
			'updated_at'   => (string) $row['updated_at'],
		);
	}

	/**
	 * Full request response including form, payment, invoice and deliveries.
	 *
	 * @param array<string, mixed> $row Request row.
	 * @return array<string, mixed>
	 */
	public static function format( array $row ): array {
		$details = $row['details'];

		return array_merge(
			self::summarize( $row ),
			array(
				'form'       => isset( $details['form'] ) && is_array( $details['form'] ) ? $details['form'] : array(),
				'payment'    => $details['payment'] ?? null,
				'invoice'    => $details['invoice'] ?? null,
				'deliveries' => isset( $details['deliveries'] ) && is_array( $details['deliveries'] ) ? $details['deliveries'] : array(),
				'history'    => isset( $details['history'] ) && is_array( $details['history'] ) ? $details['history'] : array(),
				'documents'  => PrivateStorage::for_request( (int) $row['id'] ),
				'messages'   => self::messages( (int) $row['id'] ),
			)
		);
	}
}
