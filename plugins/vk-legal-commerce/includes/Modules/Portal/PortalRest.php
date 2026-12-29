<?php
/**
 * REST endpoints for the client portal.
 *
 * Every endpoint checks authentication, the portal capability and the
 * ownership of the requested row before touching any data.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\Ownership;
use VKLegalCommerce\Core\Settings;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PortalRest {

	/**
	 * Register routes under vk/v1/portal.
	 *
	 * @return void
	 */
	public static function register_routes(): void {
		$auth = static function () {
			return is_user_logged_in() && current_user_can( 'vk_access_portal' );
		};

		$routes = array(
			'/portal/summary'            => array( self::class, 'summary' ),
			'/portal/purchases'          => array( self::class, 'purchases' ),
			'/portal/orders'             => array( self::class, 'orders' ),
			'/portal/files'              => array( self::class, 'files' ),
			'/portal/contracts'          => array( self::class, 'contracts' ),
			'/portal/consultations'      => array( self::class, 'consultations' ),
			'/portal/courses'            => array( self::class, 'courses' ),
			'/portal/messages'           => array( self::class, 'messages' ),
			'/portal/notifications'      => array( self::class, 'notifications' ),
			'/portal/invoices'           => array( self::class, 'invoices' ),
			'/portal/security'           => array( self::class, 'security' ),
			'/portal/organizations'      => array( OrgRest::class, 'list_orgs' ),
		);

		foreach ( $routes as $route => $callback ) {
			register_rest_route(
				'vk/v1',
				$route,
				array(
					array(
						'methods'             => \WP_REST_Server::READABLE,
						'callback'            => $callback,
						'permission_callback' => $auth,
					),
				)
			);
		}

		$write_routes = array(
			'/portal/messages'                  => array( self::class, 'send_message' ),
			'/portal/notifications/read'        => array( self::class, 'mark_notifications_read' ),
			'/portal/security/sessions/revoke'  => array( self::class, 'revoke_sessions' ),
			'/portal/security/password'         => array( self::class, 'change_password' ),
			'/portal/organizations'             => array( OrgRest::class, 'create_org' ),
		);

		foreach ( $write_routes as $route => $callback ) {
			register_rest_route(
				'vk/v1',
				$route,
				array(
					array(
						'methods'             => \WP_REST_Server::CREATABLE,
						'callback'            => $callback,
						'permission_callback' => $auth,
					),
				)
			);
		}

		register_rest_route(
			'vk/v1',
			'/portal/files/(?P<id>\d+)/link',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'issue_file_link' ),
					'permission_callback' => $auth,
					'args'                => array(
						'id' => array( 'type' => 'integer', 'required' => true ),
					),
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/portal/files/(?P<id>\d+)/download',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'download_file' ),
					'permission_callback' => static function () {
						return is_user_logged_in() && current_user_can( 'vk_access_portal' );
					},
					'args'                => array(
						'id'    => array( 'type' => 'integer', 'required' => true ),
						'token' => array( 'type' => 'string', 'required' => true ),
					),
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/portal/organizations/(?P<id>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( OrgRest::class, 'get_org' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/portal/organizations/(?P<id>\d+)/quota',
			array(
				array(
					'methods'             => 'PATCH',
					'callback'            => array( OrgRest::class, 'update_quota' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/portal/organizations/(?P<id>\d+)/members',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( OrgRest::class, 'list_members' ),
					'permission_callback' => $auth,
				),
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( OrgRest::class, 'add_member' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/portal/organizations/(?P<id>\d+)/members/(?P<user_id>\d+)',
			array(
				array(
					'methods'             => 'PATCH',
					'callback'            => array( OrgRest::class, 'change_member_role' ),
					'permission_callback' => $auth,
				),
				array(
					'methods'             => \WP_REST_Server::DELETABLE,
					'callback'            => array( OrgRest::class, 'remove_member' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/portal/organizations/(?P<id>\d+)/purchases',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( OrgRest::class, 'record_purchase' ),
					'permission_callback' => $auth,
				),
			)
		);
	}

	/**
	 * Current user id.
	 *
	 * @return int
	 */
	private static function user_id(): int {
		return get_current_user_id();
	}

	/**
	 * Organization ids of the current user.
	 *
	 * @return int[]
	 */
	private static function my_orgs(): array {
		return Organizations::my_organization_ids();
	}

	/**
	 * Dashboard summary with per-section counts.
	 *
	 * @return \WP_REST_Response
	 */
	public static function summary(): \WP_REST_Response {
		$user_id = self::user_id();
		$orgs    = self::my_orgs();
		$counts  = PortalData::counts( $user_id, $orgs );

		$quotas = array();
		foreach ( $orgs as $org_id ) {
			$org = Organizations::get( $org_id );
			if ( $org ) {
				$quotas[] = array(
					'id'    => (int) $org->id,
					'name'  => (string) $org->name,
					'quota' => Organizations::quota_summary( $org ),
				);
			}
		}

		return rest_ensure_response(
			array(
				'user'          => array(
					'id'           => $user_id,
					'display_name' => wp_get_current_user()->display_name,
				),
				'counts'        => $counts,
				'organizations' => $quotas,
			)
		);
	}

	/**
	 * Purchases from WooCommerce; empty when WooCommerce is inactive.
	 *
	 * @return \WP_REST_Response
	 */
	public static function purchases(): \WP_REST_Response {
		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'wc_get_orders' ) ) {
			return rest_ensure_response( array( 'items' => array(), 'note' => 'woocommerce_missing' ) );
		}

		$items = array();
		$orders = wc_get_orders(
			array(
				'limit'      => 50,
				'customer'   => self::user_id(),
				'orderby'    => 'date',
				'order'      => 'DESC',
			)
		);

		foreach ( $orders as $order ) {
			$items[] = array(
				'id'     => $order->get_id(),
				'number' => $order->get_order_number(),
				'date'   => $order->get_date_created() ? $order->get_date_created()->date( 'Y-m-d H:i:s' ) : '',
				'total'  => (float) $order->get_total(),
				'status' => $order->get_status(),
				'items'  => count( $order->get_items() ),
				'url'    => $order->get_view_order_url(),
			);
		}

		return rest_ensure_response( array( 'items' => $items, 'note' => '' ) );
	}

	/**
	 * Service orders the user is allowed to see.
	 *
	 * @return \WP_REST_Response
	 */
	public static function orders(): \WP_REST_Response {
		$rows = PortalData::orders( self::user_id(), self::my_orgs() );
		$cap  = Ownership::staff_cap( 'orders' );

		return rest_ensure_response( array( 'items' => self::filter_rows( $rows, $cap, 'portal_order_denied' ) ) );
	}

	/**
	 * Files the user is allowed to see.
	 *
	 * @return \WP_REST_Response
	 */
	public static function files(): \WP_REST_Response {
		$rows = PortalData::files( self::user_id(), self::my_orgs() );
		$cap  = Ownership::staff_cap( 'files' );

		return rest_ensure_response( array( 'items' => self::filter_rows( $rows, $cap, 'portal_file_denied' ) ) );
	}

	/**
	 * Contract drafts owned by the user.
	 *
	 * @return \WP_REST_Response
	 */
	public static function contracts(): \WP_REST_Response {
		return rest_ensure_response(
			array(
				'items' => PortalData::contracts( self::user_id() ),
				'note'  => 'ownership_owner_only',
			)
		);
	}

	/**
	 * Consultation appointments the user is allowed to see.
	 *
	 * @return \WP_REST_Response
	 */
	public static function consultations(): \WP_REST_Response {
		$rows = PortalData::appointments( self::user_id(), self::my_orgs() );
		$cap  = Ownership::staff_cap( 'appointments' );

		return rest_ensure_response( array( 'items' => self::filter_rows( $rows, $cap, 'portal_appointment_denied' ) ) );
	}

	/**
	 * Course enrollments of the user.
	 *
	 * @return \WP_REST_Response
	 */
	public static function courses(): \WP_REST_Response {
		$rows = array();
		foreach ( PortalData::enrollments( self::user_id() ) as $row ) {
			$rows[] = array(
				'course_id' => (int) $row->course_id,
				'status'    => (string) $row->status,
				'progress'  => (int) $row->progress,
				'updated'   => (string) $row->updated_at,
			);
		}

		return rest_ensure_response( array( 'items' => $rows ) );
	}

	/**
	 * Messages of the user.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function messages( \WP_REST_Request $request ) {
		$request_id = absint( $request->get_param( 'request_id' ) );
		$cap        = Ownership::staff_cap( 'messages' );

		if ( $request_id > 0 ) {
			$order = PortalData::order( $request_id );
			if ( ! $order || ! Ownership::can_view( (int) $order->user_id, $order->org_id > 0 ? (int) $order->org_id : null, $cap ) ) {
				return new \WP_Error( 'portal_order_denied', 'به این سفارش دسترسی ندارید.', array( 'status' => 403 ) );
			}

			$rows = PortalData::messages( self::user_id(), $request_id );
		} else {
			$rows = PortalData::messages( self::user_id() );
		}

		$items = array();
		foreach ( $rows as $row ) {
			$items[] = array(
				'id'          => (int) $row->id,
				'request_id'  => (int) $row->request_id,
				'author_role' => (string) $row->author_role,
				'author'      => self::author_name( (int) $row->author_id ),
				'body'        => (string) $row->body,
				'created_at'  => (string) $row->created_at,
			);
		}

		return rest_ensure_response( array( 'items' => $items ) );
	}

	/**
	 * Send a message from the client to the office.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function send_message( \WP_REST_Request $request ) {
		$body       = sanitize_textarea_field( (string) $request->get_param( 'body' ) );
		$request_id = absint( $request->get_param( 'request_id' ) );

		if ( mb_strlen( $body ) < 2 ) {
			return new \WP_Error( 'portal_message_empty', 'متن پیام را بنویسید.', array( 'status' => 400 ) );
		}

		if ( $request_id > 0 ) {
			$order = PortalData::order( $request_id );
			if ( ! $order || (int) $order->user_id !== self::user_id() ) {
				return new \WP_Error( 'portal_order_denied', 'به این سفارش دسترسی ندارید.', array( 'status' => 403 ) );
			}
		}

		$id = PortalData::add_message( self::user_id(), self::user_id(), 'client', $body, $request_id );
		if ( $id > 0 ) {
			AuditLog::log(
				'portal_message_sent',
				array( 'object_type' => 'message', 'object_id' => $id )
			);
		}

		return rest_ensure_response( array( 'id' => $id, 'ok' => true ) );
	}

	/**
	 * Notifications of the user.
	 *
	 * @return \WP_REST_Response
	 */
	public static function notifications(): \WP_REST_Response {
		$items = array();
		foreach ( Notifications::list_for( self::user_id() ) as $row ) {
			$items[] = array(
				'id'         => (int) $row->id,
				'type'       => (string) $row->type,
				'title'      => (string) $row->title,
				'body'       => (string) $row->body,
				'url'        => (string) $row->url,
				'read'       => null !== $row->read_at,
				'created_at' => (string) $row->created_at,
			);
		}

		return rest_ensure_response( array( 'items' => $items, 'unread' => Notifications::unread_count( self::user_id() ) ) );
	}

	/**
	 * Mark notifications as read.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response
	 */
	public static function mark_notifications_read( \WP_REST_Request $request ): \WP_REST_Response {
		$ids   = array_filter( array_map( 'absint', (array) $request->get_param( 'ids' ) ) );
		$marks = Notifications::mark_read( self::user_id(), $ids );

		return rest_ensure_response( array( 'updated' => $marks ) );
	}

	/**
	 * Invoices derived from WooCommerce orders; empty without WooCommerce.
	 *
	 * @return \WP_REST_Response
	 */
	public static function invoices(): \WP_REST_Response {
		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'wc_get_orders' ) ) {
			return rest_ensure_response( array( 'items' => array(), 'note' => 'woocommerce_missing' ) );
		}

		$items = array();
		$orders = wc_get_orders(
			array(
				'limit'    => 50,
				'customer' => self::user_id(),
				'status'   => array( 'wc-completed', 'wc-processing', 'wc-paid' ),
			)
		);

		foreach ( $orders as $order ) {
			$items[] = array(
				'number'   => $order->get_order_number(),
				'date'     => $order->get_date_paid() ? $order->get_date_paid()->date( 'Y-m-d H:i:s' ) : (string) $order->get_date_created(),
				'total'    => (float) $order->get_total(),
				'tax'      => (float) $order->get_total_tax(),
				'currency' => $order->get_currency(),
				'status'   => $order->get_status(),
				'url'      => $order->get_view_order_url(),
			);
		}

		return rest_ensure_response( array( 'items' => $items, 'note' => '' ) );
	}

	/**
	 * Security settings data: sessions and recent security events.
	 *
	 * @return \WP_REST_Response
	 */
	public static function security(): \WP_REST_Response {
		$user    = wp_get_current_user();
		$manager = \WP_Session_Tokens::get_instance( (int) $user->ID );
		$token   = wp_get_session_token();
		$sessions = array();

		foreach ( $manager->get_all() as $session_token => $session ) {
			$sessions[] = array(
				'current'  => $session_token === $token,
				'login'    => isset( $session['login'] ) ? gmdate( 'Y-m-d H:i:s', (int) $session['login'] ) : '',
				'ip'       => (string) ( $session['ip'] ?? '' ),
				'ua'       => self::short_ua( (string) ( $session['ua'] ?? '' ) ),
			);
		}

		$events = array();
		foreach ( AuditLog::recent( 100 ) as $row ) {
			if ( (int) $row->user_id !== (int) $user->ID ) {
				continue;
			}

			$events[] = array(
				'event'      => (string) $row->event,
				'created_at' => (string) $row->created_at,
				'ip'         => (string) $row->ip,
			);
			if ( count( $events ) >= 20 ) {
				break;
			}
		}

		return rest_ensure_response(
			array(
				'sessions'      => $sessions,
				'events'        => $events,
				'can_2fa'       => false,
				'support_email' => (string) Settings::get( 'support_email' ),
			)
		);
	}

	/**
	 * Revoke every session except the current one.
	 *
	 * @return \WP_REST_Response
	 */
	public static function revoke_sessions(): \WP_REST_Response {
		$manager = \WP_Session_Tokens::get_instance( self::user_id() );
		$manager->destroy_other_sessions( wp_get_session_token() );

		AuditLog::log( 'portal_sessions_revoked' );

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * Change the account password.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function change_password( \WP_REST_Request $request ) {
		$user    = wp_get_current_user();
		$current = (string) $request->get_param( 'current_password' );
		$new     = (string) $request->get_param( 'new_password' );

		if ( ! wp_check_password( $current, $user->user_pass, (int) $user->ID ) ) {
			return new \WP_Error( 'portal_password_wrong', 'گذرواژه‌ی کنونی درست نیست.', array( 'status' => 403 ) );
		}

		if ( mb_strlen( $new ) < 8 ) {
			return new \WP_Error( 'portal_password_short', 'گذرواژه‌ی تازه باید دست‌کم ۸ نویسه باشد.', array( 'status' => 400 ) );
		}

		wp_set_password( $new, (int) $user->ID );
		\WP_Session_Tokens::get_instance( (int) $user->ID )->destroy_all();
		AuditLog::log( 'portal_password_changed' );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'message' => 'گذرواژه عوض شد؛ برای ادامه دوباره وارد شوید.',
			)
		);
	}

	/**
	 * Issue a short-lived download link for an owned file.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function issue_file_link( \WP_REST_Request $request ) {
		$file = PortalData::file( absint( $request->get_param( 'id' ) ) );
		if ( ! $file ) {
			return new \WP_Error( 'portal_file_not_found', 'فایل پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( (int) $file->user_id !== self::user_id() ) {
			return new \WP_Error( 'portal_file_denied', 'فقط مالک فایل می‌تواند لینک دانلود بسازد.', array( 'status' => 403 ) );
		}

		$token = wp_generate_password( 32, false, false );
		global $wpdb;
		$expires = gmdate( 'Y-m-d H:i:s', time() + 10 * MINUTE_IN_SECONDS );

		$wpdb->update(
			$wpdb->prefix . 'vk_files',
			array(
				'token_hash' => hash( 'sha256', $token ),
				'expires_at' => $expires,
			),
			array( 'id' => (int) $file->id ),
			array( '%s', '%s' ),
			array( '%d' )
		);

		AuditLog::log(
			'portal_file_link_issued',
			array( 'object_type' => 'file', 'object_id' => (int) $file->id )
		);

		$url = rest_url( sprintf( 'vk/v1/portal/files/%d/download', (int) $file->id ) );
		$url = add_query_arg( 'token', $token, $url );

		return rest_ensure_response(
			array(
				'url'        => $url,
				'expires_at' => $expires,
			)
		);
	}

	/**
	 * Stream a private file for its owner with a valid, unexpired token.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_Error|void Sends the file and exits on success.
	 */
	public static function download_file( \WP_REST_Request $request ) {
		$file = PortalData::file( absint( $request->get_param( 'id' ) ) );
		if ( ! $file ) {
			return new \WP_Error( 'portal_file_not_found', 'فایل پیدا نشد.', array( 'status' => 404 ) );
		}

		$is_owner   = (int) $file->user_id === self::user_id();
		$is_allowed = Ownership::can_view( (int) $file->user_id, (int) $file->org_id > 0 ? (int) $file->org_id : null, Ownership::staff_cap( 'files' ) );

		if ( ! $is_allowed ) {
			return new \WP_Error( 'portal_file_denied', 'به این فایل دسترسی ندارید.', array( 'status' => 403 ) );
		}

		$token = (string) $request->get_param( 'token' );
		if ( '' === $token || ! $file->token_hash || ! $file->expires_at || gmdate( 'Y-m-d H:i:s' ) > (string) $file->expires_at || ! hash_equals( (string) $file->token_hash, hash( 'sha256', $token ) ) ) {
			return new \WP_Error( 'portal_file_link_invalid', 'لینک دانلود نامعتبر یا منقضی شده است؛ لینک تازه بسازید.', array( 'status' => 403 ) );
		}

		$base = rtrim( (string) Settings::get( 'private_dir', '' ), '/' );
		if ( '' === $base ) {
			return new \WP_Error( 'portal_storage_missing', 'فضای خصوصی فایل‌ها در تنظیمات پیکربندی نشده است.', array( 'status' => 500 ) );
		}

		$base_dir = realpath( $base );
		$target   = realpath( $base . '/' . ltrim( (string) $file->path, '/' ) );
		if ( ! $base_dir || ! $target || ! str_starts_with( $target, $base_dir . DIRECTORY_SEPARATOR ) || ! is_readable( $target ) ) {
			return new \WP_Error( 'portal_file_missing', 'فایل روی دیسک پیدا نشد.', array( 'status' => 404 ) );
		}

		AuditLog::log(
			'portal_file_downloaded',
			array( 'object_type' => 'file', 'object_id' => (int) $file->id )
		);

		nocache_headers();
		header( 'Content-Type: ' . ( '' !== (string) $file->mime ? (string) $file->mime : 'application/octet-stream' ) );
		header( 'Content-Length: ' . filesize( $target ) );
		header( 'Content-Disposition: attachment; filename="' . rawurlencode( (string) $file->original_name ) . '"' );

		readfile( $target ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_readfile -- private storage outside the web root.
		exit;
	}

	/**
	 * Filter rows the current user may not see.
	 *
	 * @param object[] $rows        Raw rows.
	 * @param string   $staff_cap   Staff capability that unlocks the type.
	 * @param string   $error_code  Unused; kept for logging context.
	 * @return array<int, object>
	 */
	private static function filter_rows( array $rows, string $staff_cap, string $error_code ): array {
		unset( $error_code );

		$user_id = self::user_id();
		$orgs    = self::my_orgs();
		$allcaps = (array) ( wp_get_current_user()->allcaps ?? array() );
		$caps    = array_keys( array_filter( $allcaps ) );

		return array_values(
			array_filter(
				$rows,
				static function ( object $row ) use ( $user_id, $orgs, $caps, $staff_cap ): bool {
					$org_id = ( isset( $row->org_id ) && (int) $row->org_id > 0 ) ? (int) $row->org_id : null;

					return Ownership::evaluate( (int) $row->user_id, $user_id, $org_id, $orgs, $caps, $staff_cap );
				}
			)
		);
	}

	/**
	 * Display name of a message author without leaking more than needed.
	 *
	 * @param int $author_id Author user id.
	 * @return string
	 */
	private static function author_name( int $author_id ): string {
		$user = get_userdata( $author_id );

		return $user ? $user->display_name : '';
	}

	/**
	 * Shorten a user agent for the security panel.
	 *
	 * @param string $ua User agent string.
	 * @return string
	 */
	private static function short_ua( string $ua ): string {
		$ua = sanitize_text_field( $ua );

		return mb_substr( $ua, 0, 80 );
	}
}
