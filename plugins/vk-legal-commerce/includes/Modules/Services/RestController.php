<?php
/**
 * REST endpoints for ordering legal services and their document workflow.
 *
 * Every request endpoint checks authentication, ownership (Core Access rules)
 * or the staff capability before touching any data. Files are only exposed as
 * metadata and short-lived signed download links.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class RestController {

	/**
	 * Register routes under vk/v1.
	 *
	 * @return void
	 */
	public static function register_routes(): void {
		$auth = static function () {
			return is_user_logged_in();
		};

		$staff = static function () {
			return is_user_logged_in() && current_user_can( 'vk_manage_service_requests' );
		};

		register_rest_route(
			'vk/v1',
			'/services',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'list_services' ),
					'permission_callback' => '__return_true',
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'list_requests' ),
					'permission_callback' => $auth,
				),
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'create_request' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'get_request' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/messages',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'list_messages' ),
					'permission_callback' => $auth,
				),
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'send_message' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/documents',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'list_documents' ),
					'permission_callback' => $auth,
				),
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'upload_document' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/documents/(?P<file>\d+)/link',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'document_link' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/payment/checkout',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'create_checkout' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/payment/confirm',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'confirm_payment' ),
					'permission_callback' => $staff,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/assign',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'assign_request' ),
					'permission_callback' => $staff,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/estimate',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'estimate_request' ),
					'permission_callback' => $staff,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/request-info',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'request_info' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/deliver',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'deliver_request' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/approve',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'approve_request' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/service-requests/(?P<id>\d+)/invoice',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'get_invoice' ),
					'permission_callback' => $auth,
				),
			)
		);
	}

	/**
	 * Load the request named by the id parameter.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return array<string, mixed>|\WP_Error
	 */
	private static function load_request( \WP_REST_Request $request ) {
		$row = Requests::get( absint( $request->get_param( 'id' ) ) );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		return $row;
	}

	/**
	 * Require that the current user may read the request.
	 *
	 * @param array<string, mixed> $row Request row.
	 * @return true|\WP_Error
	 */
	private static function require_view( array $row ) {
		if ( ! Requests::can_view( $row, get_current_user_id() ) ) {
			return new \WP_Error( 'vk_request_forbidden', 'به این سفارش دسترسی ندارید.', array( 'status' => 403 ) );
		}

		return true;
	}

	/**
	 * Require that the current user may read the request's private files.
	 *
	 * @param array<string, mixed> $row Request row.
	 * @return true|\WP_Error
	 */
	private static function require_file_view( array $row ) {
		if ( ! Requests::can_view_file( $row, get_current_user_id() ) ) {
			return new \WP_Error( 'vk_file_forbidden', 'به مدارک این سفارش دسترسی ندارید.', array( 'status' => 403 ) );
		}

		return true;
	}

	/**
	 * Whether the current user acts as an expert on this request.
	 *
	 * @param array<string, mixed> $row Request row.
	 * @return bool
	 */
	private static function can_act_as_expert( array $row ): bool {
		$user_id = get_current_user_id();
		if ( $user_id <= 0 ) {
			return false;
		}

		if ( current_user_can( 'vk_manage_service_requests' ) ) {
			return true;
		}

		return null !== $row['assigned_to']
			&& (int) $row['assigned_to'] === $user_id
			&& user_can( $user_id, 'vk_review_documents' );
	}

	/**
	 * Author role of the current user for a request message.
	 *
	 * @param array<string, mixed> $row Request row.
	 * @return string
	 */
	private static function expert_role( array $row ): string {
		$user_id = get_current_user_id();

		return ( null !== $row['assigned_to'] && (int) $row['assigned_to'] === $user_id ) ? 'expert' : 'staff';
	}

	/**
	 * Formatted request response.
	 *
	 * @param int $id Request id.
	 * @return \WP_REST_Response|\WP_Error
	 */
	private static function request_response( int $id ) {
		$row = Requests::get( $id );
		if ( ! $row ) {
			return new \WP_Error( 'vk_request_not_found', 'سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		return rest_ensure_response( Requests::format( $row ) );
	}

	/**
	 * Public service catalog.
	 *
	 * @return \WP_REST_Response
	 */
	public static function list_services(): \WP_REST_Response {
		return rest_ensure_response( array_values( Catalog::all() ) );
	}

	/**
	 * Requests of the current customer, or all recent requests for staff.
	 *
	 * @return \WP_REST_Response
	 */
	public static function list_requests(): \WP_REST_Response {
		$rows = current_user_can( 'vk_manage_service_requests' )
			? Requests::list_recent( 100 )
			: Requests::list_for_user( get_current_user_id(), 100 );

		return rest_ensure_response( array_map( array( Requests::class, 'summarize' ), $rows ) );
	}

	/**
	 * Submit a new service request.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function create_request( \WP_REST_Request $request ) {
		$id = Requests::create(
			get_current_user_id(),
			(string) $request->get_param( 'service_id' ),
			array(
				'full_name'   => (string) $request->get_param( 'full_name' ),
				'phone'       => (string) $request->get_param( 'phone' ),
				'subject'     => (string) $request->get_param( 'subject' ),
				'description' => (string) $request->get_param( 'description' ),
				'national_id' => (string) $request->get_param( 'national_id' ),
			)
		);

		if ( is_wp_error( $id ) ) {
			return $id;
		}

		$row      = Requests::get( $id );
		$response = rest_ensure_response(
			array_merge(
				Requests::format( $row ),
				array( 'checkout_required' => Statuses::AWAITING_PAYMENT === $row['status'] )
			)
		);
		$response->set_status( 201 );

		return $response;
	}

	/**
	 * One request with its documents and correspondence.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function get_request( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		return rest_ensure_response( Requests::format( $row ) );
	}

	/**
	 * Messages of a request.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function list_messages( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		return rest_ensure_response( Requests::messages( (int) $row['id'] ) );
	}

	/**
	 * Add a message to the request correspondence.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function send_message( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		$user_id = get_current_user_id();
		if ( (int) $row['user_id'] === $user_id ) {
			$role = 'client';
		} elseif ( self::can_act_as_expert( $row ) ) {
			$role = self::expert_role( $row );
		} else {
			return new \WP_Error( 'vk_message_forbidden', 'اجازه‌ی ارسال پیام در این سفارش را ندارید.', array( 'status' => 403 ) );
		}

		$message_id = Requests::add_message( (int) $row['id'], $user_id, (string) $request->get_param( 'body' ), $role );
		if ( is_wp_error( $message_id ) ) {
			return $message_id;
		}

		$fresh = Requests::get( (int) $row['id'] );

		return rest_ensure_response(
			array(
				'id'           => $message_id,
				'status'       => (string) $fresh['status'],
				'status_label' => Statuses::label( (string) $fresh['status'] ),
			)
		);
	}

	/**
	 * Documents attached to a request.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function list_documents( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_file_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		return rest_ensure_response( PrivateStorage::for_request( (int) $row['id'] ) );
	}

	/**
	 * Upload a document into the request's private storage.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function upload_document( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_file_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		if ( in_array( $row['status'], array( Statuses::APPROVED, Statuses::CANCELLED, Statuses::REJECTED ), true ) ) {
			return new \WP_Error( 'vk_request_closed', 'سفارش بسته شده و امکان بارگذاری تازه نیست.', array( 'status' => 409 ) );
		}

		$params = $request->get_file_params();
		$file   = $params['document'] ?? null;
		if ( ! is_array( $file ) ) {
			return new \WP_Error( 'vk_file_missing', 'فایلی با نام document ارسال نشده است.', array( 'status' => 400 ) );
		}

		$file_id = PrivateStorage::store( (int) $row['user_id'], (int) $row['id'], $file );
		if ( is_wp_error( $file_id ) ) {
			return $file_id;
		}

		$stored = PrivateStorage::get( $file_id );

		return rest_ensure_response(
			array(
				'id'            => (int) $stored->id,
				'original_name' => (string) $stored->original_name,
				'mime'          => (string) $stored->mime,
				'size'          => (int) $stored->size,
				'created_at'    => (string) $stored->created_at,
			)
		);
	}

	/**
	 * Issue a time-limited signed link for a document of the request.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function document_link( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_file_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		$file = PrivateStorage::get( absint( $request->get_param( 'file' ) ) );
		if ( ! $file || (int) $file->request_id !== (int) $row['id'] ) {
			return new \WP_Error( 'vk_file_not_found', 'فایل در این سفارش پیدا نشد.', array( 'status' => 404 ) );
		}

		$link = PrivateStorage::signed_url( (int) $file->id, get_current_user_id(), 10 * MINUTE_IN_SECONDS );

		return rest_ensure_response( $link );
	}

	/**
	 * Start payment of a request through WooCommerce.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function create_checkout( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		$user_id = get_current_user_id();
		if ( (int) $row['user_id'] !== $user_id ) {
			return new \WP_Error( 'vk_checkout_forbidden', 'فقط مشتری سفارش می‌تواند پرداخت را آغاز کند.', array( 'status' => 403 ) );
		}

		$result = Payments::create_order_for_request( (int) $row['id'], $user_id );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( $result );
	}

	/**
	 * Confirm a manual or gateway payment (staff).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function confirm_payment( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$result = Requests::confirm_payment( (int) $row['id'], (string) $request->get_param( 'reference' ), get_current_user_id() );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return self::request_response( (int) $row['id'] );
	}

	/**
	 * Assign the request to an expert (staff).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function assign_request( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$result = Requests::assign( (int) $row['id'], absint( $request->get_param( 'expert_id' ) ), get_current_user_id() );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return self::request_response( (int) $row['id'] );
	}

	/**
	 * Record the price estimate (staff).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function estimate_request( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$result = Requests::estimate( (int) $row['id'], absint( $request->get_param( 'amount' ) ), get_current_user_id() );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return self::request_response( (int) $row['id'] );
	}

	/**
	 * Ask the customer for more information.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function request_info( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		if ( ! self::can_act_as_expert( $row ) ) {
			return new \WP_Error( 'vk_info_forbidden', 'فقط کارشناس مجاز می‌تواند اطلاعات تکمیلی بخواهد.', array( 'status' => 403 ) );
		}

		$result = Requests::request_info( (int) $row['id'], get_current_user_id(), (string) $request->get_param( 'note' ), self::expert_role( $row ) );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return self::request_response( (int) $row['id'] );
	}

	/**
	 * Deliver the result of the request.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function deliver_request( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		if ( ! self::can_act_as_expert( $row ) ) {
			return new \WP_Error( 'vk_deliver_forbidden', 'فقط کارشناس مجاز می‌تواند نتیجه را تحویل دهد.', array( 'status' => 403 ) );
		}

		$file_ids = $request->get_param( 'file_ids' );
		$file_ids = is_array( $file_ids ) ? array_map( 'absint', $file_ids ) : array();

		$result = Requests::deliver( (int) $row['id'], get_current_user_id(), (string) $request->get_param( 'note' ), $file_ids, self::expert_role( $row ) );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return self::request_response( (int) $row['id'] );
	}

	/**
	 * Customer approval of a delivered request.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function approve_request( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$invoice = Requests::approve( (int) $row['id'], get_current_user_id() );
		if ( is_wp_error( $invoice ) ) {
			return $invoice;
		}

		$fresh = Requests::get( (int) $row['id'] );

		return rest_ensure_response(
			array(
				'status'       => (string) $fresh['status'],
				'status_label' => Statuses::label( (string) $fresh['status'] ),
				'invoice'      => $invoice,
			)
		);
	}

	/**
	 * Invoice issued after customer approval.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function get_invoice( \WP_REST_Request $request ) {
		$row = self::load_request( $request );
		if ( is_wp_error( $row ) ) {
			return $row;
		}

		$can = self::require_view( $row );
		if ( is_wp_error( $can ) ) {
			return $can;
		}

		$invoice = Requests::invoice( (int) $row['id'] );
		if ( ! $invoice ) {
			return new \WP_Error( 'vk_invoice_missing', 'فاکتوری برای این سفارش صادر نشده است.', array( 'status' => 404 ) );
		}

		return rest_ensure_response( $invoice );
	}
}
