<?php
/**
 * Front-end contract builder page (/contracts/) and its exports.
 *
 * The builder is a single page: the template panel, the builder form and the
 * print/Word exports all live under /contracts/. Guests are sent to login;
 * every draft read is checked against ownership.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ContractPages {

	/**
	 * Register rewrite rules, the template filter, assets and export handler.
	 *
	 * @return void
	 */
	public static function register(): void {
		add_rewrite_rule( '^contracts/?$', 'index.php?vk_contract=builder', 'top' );
		add_filter( 'query_vars', array( self::class, 'query_vars' ) );
		add_filter( 'template_include', array( self::class, 'template' ), 99 );
		add_action( 'wp_enqueue_scripts', array( self::class, 'enqueue' ) );
		add_action( 'template_redirect', array( self::class, 'handle_exports' ) );
	}

	/**
	 * Expose the vk_contract query var.
	 *
	 * @param string[] $vars Registered query vars.
	 * @return string[]
	 */
	public static function query_vars( array $vars ): array {
		$vars[] = 'vk_contract';

		return $vars;
	}

	/**
	 * Enqueue builder assets only on the builder page.
	 *
	 * @return void
	 */
	public static function enqueue(): void {
		if ( 'builder' !== (string) get_query_var( 'vk_contract' ) ) {
			return;
		}

		wp_enqueue_style( 'vk-contracts', VK_LEGAL_COMMERCE_URL . 'assets/css/contracts.css', array(), VK_LEGAL_COMMERCE_VERSION );
		wp_enqueue_script( 'vk-contracts', VK_LEGAL_COMMERCE_URL . 'assets/js/contracts.js', array(), VK_LEGAL_COMMERCE_VERSION, true );
		wp_localize_script(
			'vk-contracts',
			'VK_CONTRACT',
			array(
				'rest'  => esc_url_raw( rest_url( 'vk/v1' ) ),
				'nonce' => wp_create_nonce( 'wp_rest' ),
				'url'   => esc_url_raw( home_url( '/contracts/' ) ),
			)
		);
	}

	/**
	 * Render the builder page when the query var is present.
	 *
	 * @param string $template Current template path.
	 * @return string
	 */
	public static function template( string $template ): string {
		if ( 'builder' !== (string) get_query_var( 'vk_contract' ) ) {
			return $template;
		}

		if ( ! is_user_logged_in() ) {
			wp_safe_redirect( wp_login_url( home_url( '/contracts/' ) ) );
			exit;
		}

		if ( ! current_user_can( 'vk_access_portal' ) ) {
			status_header( 403 );
			nocache_headers();
			wp_die( esc_html( 'حساب شما به قراردادساز دسترسی ندارد؛ با دفتر تماس بگیرید.' ), 'قراردادساز', array( 'response' => 403 ) );
		}

		ContractView::page( get_current_user_id() );

		return '';
	}

	/**
	 * Serve Word downloads and the printable PDF view.
	 *
	 * URLs: /contracts/?draft=ID&export=word — Word file download.
	 *       /contracts/?draft=ID&print=pdf   — print-ready A4 page (save as PDF).
	 *
	 * @return void
	 */
	public static function handle_exports(): void {
		if ( 'builder' !== (string) get_query_var( 'vk_contract' ) ) {
			return;
		}

		$draft_id = isset( $_GET['draft'] ) ? absint( wp_unslash( $_GET['draft'] ) ) : 0; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only export, ownership checked below.
		$format   = isset( $_GET['export'] ) ? sanitize_key( (string) wp_unslash( $_GET['export'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$print    = isset( $_GET['print'] ) ? sanitize_key( (string) wp_unslash( $_GET['print'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended

		if ( $draft_id <= 0 || ( '' === $format && '' === $print ) ) {
			return;
		}

		if ( ! is_user_logged_in() ) {
			auth_redirect();
		}

		$draft = Drafts::get( $draft_id );
		if ( null === $draft ) {
			wp_die( esc_html( 'پیش‌نویس پیدا نشد.' ), 'خروجی قرارداد', array( 'response' => 404 ) );
		}

		if ( ! Drafts::can_view( $draft, get_current_user_id() ) ) {
			wp_die( esc_html( 'به این سند دسترسی ندارید.' ), 'خروجی قرارداد', array( 'response' => 403 ) );
		}

		$rendered = is_array( $draft['rendered'] ) ? $draft['rendered'] : TemplateSchema::render( array(), array() );
		$meta     = array(
			'title' => (string) $draft['title'],
			'code'  => (string) $draft['code'],
			'date'  => date_i18n( 'Y/m/d' ),
			'site'  => (string) get_bloginfo( 'name' ),
		);

		if ( 'word' === $format ) {
			$filename = Exporter::filename( $meta, 'doc' );
			nocache_headers();
			header( 'Content-Type: application/msword; charset=utf-8' );
			header( 'Content-Disposition: attachment; filename="' . $filename . '"' );
			header( 'X-Content-Type-Options: nosniff' );
			echo Exporter::word( $rendered, $meta ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped while building in Exporter.
			exit;
		}

		if ( 'pdf' === $print ) {
			nocache_headers();
			header( 'Content-Type: text/html; charset=utf-8' );
			echo Exporter::print_html( $rendered, $meta ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped while building in Exporter.
			exit;
		}
	}
}
