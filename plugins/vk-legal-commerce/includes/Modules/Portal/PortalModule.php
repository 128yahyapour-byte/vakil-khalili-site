<?php
/**
 * Client portal and organization management module.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

use VKLegalCommerce\Core\Installer;
use VKLegalCommerce\Core\ModuleInterface;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PortalModule implements ModuleInterface {

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'portal';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		// Database upgrade for installs activated before this module existed.
		add_action( 'plugins_loaded', array( Installer::class, 'maybe_upgrade' ) );

		add_action( 'init', array( PortalPages::class, 'register' ) );
		add_action( 'rest_api_init', array( PortalRest::class, 'register_routes' ) );
	}
}
