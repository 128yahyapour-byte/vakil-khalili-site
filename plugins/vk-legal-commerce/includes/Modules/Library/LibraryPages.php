<?php
/**
 * Front-end routes /library/ and /academy/ for the personal library and academy.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LibraryPages {

	/**
	 * Register rewrite rules, assets and template filter.
	 *
	 * @return void
	 */
	public static function register(): void {
		add_rewrite_rule( '^library/?$', 'index.php?vk_library=library', 'top' );
		add_rewrite_rule( '^academy/?$', 'index.php?vk_library=academy', 'top' );
		add_filter( 'query_vars', array( self::class, 'query_vars' ) );
		add_filter( 'template_include', array( self::class, 'template' ), 99 );
		add_action( 'wp_enqueue_scripts', array( self::class, 'enqueue' ) );
	}

	/**
	 * Expose the vk_library query var.
	 *
	 * @param string[] $vars Query vars.
	 * @return string[]
	 */
	public static function query_vars( array $vars ): array {
		$vars[] = 'vk_library';

		return $vars;
	}

	/**
	 * Current section or empty string.
	 *
	 * @return string
	 */
	private static function section(): string {
		$section = (string) get_query_var( 'vk_library' );

		return in_array( $section, array( 'library', 'academy' ), true ) ? $section : '';
	}

	/**
	 * Enqueue library assets only on its pages.
	 *
	 * @return void
	 */
	public static function enqueue(): void {
		if ( '' === self::section() ) {
			return;
		}

		wp_enqueue_style( 'vk-library', VK_LEGAL_COMMERCE_URL . 'assets/css/library.css', array(), VK_LEGAL_COMMERCE_VERSION );
		wp_enqueue_script( 'vk-library', VK_LEGAL_COMMERCE_URL . 'assets/js/library.js', array(), VK_LEGAL_COMMERCE_VERSION, true );
		wp_localize_script(
			'vk-library',
			'VK_LIBRARY',
			array(
				'rest'  => esc_url_raw( rest_url( 'vk/v1' ) ),
				'nonce' => wp_create_nonce( 'wp_rest' ),
			)
		);
	}

	/**
	 * Render the library/academy page when its query var is present.
	 *
	 * @param string $template Template path.
	 * @return string
	 */
	public static function template( string $template ): string {
		$section = self::section();
		if ( '' === $section ) {
			return $template;
		}

		if ( ! is_user_logged_in() ) {
			wp_safe_redirect( wp_login_url( home_url( '/' . $section . '/' ) ) );
			exit;
		}

		LibraryView::page( $section, get_current_user_id() );

		return '';
	}
}
