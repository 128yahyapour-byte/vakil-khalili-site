<?php
/**
 * Security module: audit log viewer.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Security;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\ModuleInterface;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SecurityModule implements ModuleInterface {

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'security';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_menu', array( AuditLog::class, 'add_admin_page' ) );
	}
}
