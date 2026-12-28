<?php
/**
 * Interface for VK Legal Commerce modules.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

interface ModuleInterface {

	/**
	 * Unique module identifier.
	 *
	 * @return string
	 */
	public function id(): string;

	/**
	 * Register hooks and services for this module.
	 *
	 * @return void
	 */
	public function register(): void;
}
