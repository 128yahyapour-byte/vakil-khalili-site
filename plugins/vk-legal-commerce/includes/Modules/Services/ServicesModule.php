<?php
/**
 * Legal services ordering module: catalog, requests, private documents and
 * the payment bridge.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

use VKLegalCommerce\Core\ModuleInterface;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ServicesModule implements ModuleInterface {

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'services';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'rest_api_init', array( RestController::class, 'register_routes' ) );
		add_action( 'admin_menu', array( Admin::class, 'add_menu' ) );
		add_action( 'template_redirect', array( PrivateStorage::class, 'handle_download' ) );
		add_action( 'woocommerce_order_status_processing', array( Payments::class, 'on_order_status' ) );
		add_action( 'woocommerce_order_status_completed', array( Payments::class, 'on_order_status' ) );
	}
}
