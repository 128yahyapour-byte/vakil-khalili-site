<?php
/**
 * Core module: settings and shared REST endpoints.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Core;

use VKLegalCommerce\Core\ModuleInterface;
use VKLegalCommerce\Core\Rest;
use VKLegalCommerce\Core\Settings;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class CoreModule implements ModuleInterface {

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'core';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_init', array( Settings::class, 'register' ) );
		add_action( 'admin_menu', array( Settings::class, 'add_page' ) );
		add_action( 'rest_api_init', array( Rest::class, 'register_routes' ) );

		if ( class_exists( '\VKLegalCommerce\Modules\Library\LibraryModule' ) ) {
			( new \VKLegalCommerce\Modules\Library\LibraryModule() )->register();
		}
	}
}
