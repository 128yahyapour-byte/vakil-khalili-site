<?php
/**
 * Plugin Name:       VK Legal Commerce Engine
 * Description:       هسته‌ی پلتفرم LegalTech دفتر وکالت خلیلی: مخزن دانش، قراردادساز، خدمات حقوقی، مشاوره، کتابخانه و پورتال مشتری.
 * Version:           0.1.0
 * Requires at least: 6.5
 * Requires PHP:      8.2
 * Text Domain:       vk-legal-commerce
 * Domain Path:       /languages
 *
 * @package VKLegalCommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'VK_LEGAL_COMMERCE_VERSION', '0.1.0' );
define( 'VK_LEGAL_COMMERCE_FILE', __FILE__ );
define( 'VK_LEGAL_COMMERCE_DIR', plugin_dir_path( __FILE__ ) );
define( 'VK_LEGAL_COMMERCE_URL', plugin_dir_url( __FILE__ ) );

spl_autoload_register(
	static function ( $class ) {
		$prefix = 'VKLegalCommerce\\';
		if ( 0 !== strncmp( $class, $prefix, strlen( $prefix ) ) ) {
			return;
		}

		$relative = substr( $class, strlen( $prefix ) );
		$file     = VK_LEGAL_COMMERCE_DIR . 'includes/' . str_replace( '\\', '/', $relative ) . '.php';

		if ( is_readable( $file ) ) {
			require_once $file;
		}
	}
);

register_activation_hook( __FILE__, array( 'VKLegalCommerce\\Core\\Installer', 'activate' ) );
register_deactivation_hook( __FILE__, array( 'VKLegalCommerce\\Core\\Installer', 'deactivate' ) );

add_action(
	'plugins_loaded',
	static function () {
		VKLegalCommerce\Core\Plugin::instance()->boot();
	}
);
