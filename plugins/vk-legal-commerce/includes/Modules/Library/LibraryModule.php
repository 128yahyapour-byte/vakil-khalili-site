<?php
/**
 * Library and academy module: private e-books/guides with secure downloads
 * and a personal library, plus courses with lessons, video, attachments,
 * quizzes, progress tracking and completion certificates.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

use VKLegalCommerce\Core\ModuleInterface;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LibraryModule implements ModuleInterface {

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'library';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'plugins_loaded', array( Schema::class, 'maybe_install' ), 20 );
		add_action( 'init', array( ContentTypes::class, 'register' ) );
		add_action( 'init', array( LibraryPages::class, 'register' ) );
		add_action( 'wp_loaded', array( self::class, 'maybe_flush_rules' ) );
		add_action( 'rest_api_init', array( LibraryRest::class, 'register_routes' ) );
		add_action( 'template_redirect', array( ProtectedFiles::class, 'handle_download' ) );

		Admin::register();
		WooCommerceBridge::register();
	}

	/**
	 * Flush rewrite rules once after the module tables/rules are installed.
	 *
	 * @return void
	 */
	public static function maybe_flush_rules(): void {
		if ( ! get_option( 'vk_library_flush_rules' ) ) {
			return;
		}

		delete_option( 'vk_library_flush_rules' );
		flush_rewrite_rules();
	}
}
