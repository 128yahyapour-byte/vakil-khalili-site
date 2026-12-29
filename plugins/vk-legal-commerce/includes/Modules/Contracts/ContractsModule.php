<?php
/**
 * Contracts module: contract templates edited in the admin panel, the stepped
 * contract builder with live preview, drafts with versioning, Word/PDF
 * exports, unique document codes and the expert review order with payment.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

use VKLegalCommerce\Core\ModuleInterface;
use VKLegalCommerce\Core\PostTypes;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ContractsModule implements ModuleInterface {

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'contracts';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'init', array( PostTypes::class, 'register_contract_template' ) );
		add_action( 'init', array( PostTypes::class, 'register_contract_draft' ) );

		add_action( 'init', array( ContractPages::class, 'register' ) );
		add_action( 'rest_api_init', array( ContractRest::class, 'register_routes' ) );

		add_action( 'add_meta_boxes', array( ContractAdmin::class, 'register_meta_boxes' ) );
		add_action( 'save_post_' . Templates::POST_TYPE, array( ContractAdmin::class, 'save_template' ), 10, 2 );
		add_action( 'admin_notices', array( ContractAdmin::class, 'admin_notices' ) );

		add_action( 'woocommerce_order_status_processing', array( ReviewOrders::class, 'on_order_status' ) );
		add_action( 'woocommerce_order_status_completed', array( ReviewOrders::class, 'on_order_status' ) );

		add_action( 'init', array( self::class, 'maybe_flush_rules' ), 99 );
	}

	/**
	 * Flush rewrite rules once per plugin version so the /contracts/ route
	 * exists on installs activated before this module was added.
	 *
	 * @return void
	 */
	public static function maybe_flush_rules(): void {
		$stored = (string) get_option( 'vk_contract_rewrite_version', '' );
		if ( VK_LEGAL_COMMERCE_VERSION === $stored ) {
			return;
		}

		flush_rewrite_rules( false );
		update_option( 'vk_contract_rewrite_version', VK_LEGAL_COMMERCE_VERSION );
	}
}
