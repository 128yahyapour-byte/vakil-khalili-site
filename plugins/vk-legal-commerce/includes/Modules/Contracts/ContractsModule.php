<?php
/**
 * Contracts module: contract templates and client drafts.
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
	}
}
