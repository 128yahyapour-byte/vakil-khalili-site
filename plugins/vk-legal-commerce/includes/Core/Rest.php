<?php
/**
 * Core REST API endpoints.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Rest {

	/**
	 * Register core routes under vk/v1.
	 *
	 * @return void
	 */
	public static function register_routes(): void {
		register_rest_route(
			'vk/v1',
			'/health',
			array(
				'methods'             => \WP_REST_Server::READABLE,
				'callback'            => array( self::class, 'health' ),
				'permission_callback' => '__return_true',
			)
		);

		register_rest_route(
			'vk/v1',
			'/me',
			array(
				'methods'             => \WP_REST_Server::READABLE,
				'callback'            => array( self::class, 'me' ),
				'permission_callback' => static function () {
					return is_user_logged_in();
				},
			)
		);
	}

	/**
	 * Public health response without server internals.
	 *
	 * @return \WP_REST_Response
	 */
	public static function health(): \WP_REST_Response {
		return rest_ensure_response(
			array(
				'ok'                 => true,
				'plugin_version'     => VK_LEGAL_COMMERCE_VERSION,
				'db_version'         => (string) get_option( 'vk_legal_commerce_db_version', '' ),
				'woocommerce_active' => class_exists( 'WooCommerce' ),
				'time'               => gmdate( 'c' ),
			)
		);
	}

	/**
	 * Current authenticated user summary.
	 *
	 * @return \WP_REST_Response
	 */
	public static function me(): \WP_REST_Response {
		$user = wp_get_current_user();

		return rest_ensure_response(
			array(
				'id'           => (int) $user->ID,
				'display_name' => (string) $user->display_name,
				'roles'        => array_values( (array) $user->roles ),
				'can_portal'   => current_user_can( 'vk_access_portal' ),
			)
		);
	}
}
