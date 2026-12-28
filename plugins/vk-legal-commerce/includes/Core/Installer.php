<?php
/**
 * Activation, database schema and defaults.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Installer {

	/**
	 * Run on plugin activation.
	 *
	 * @return void
	 */
	public static function activate(): void {
		Roles::install();
		self::create_tables();

		if ( false === get_option( Settings::OPTION, false ) ) {
			add_option(
				Settings::OPTION,
				array(
					'currency'       => 'IRT',
					'staging_mode'   => 1,
					'legal_reviewer' => '',
					'support_email'  => get_option( 'admin_email' ),
				)
			);
		}

		update_option( 'vk_legal_commerce_db_version', VK_LEGAL_COMMERCE_VERSION );

		// Register the post types before flushing so their rules exist.
		PostTypes::register_repo_item();
		PostTypes::register_contract_template();
		PostTypes::register_contract_draft();
		flush_rewrite_rules();

		AuditLog::log(
			'plugin_activated',
			array(
				'meta' => array( 'version' => VK_LEGAL_COMMERCE_VERSION ),
			)
		);
	}

	/**
	 * Run on plugin deactivation. Data is preserved.
	 *
	 * @return void
	 */
	public static function deactivate(): void {
		flush_rewrite_rules();
	}

	/**
	 * Create plugin tables with dbDelta().
	 *
	 * @return void
	 */
	private static function create_tables(): void {
		global $wpdb;

		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$charset_collate = $wpdb->get_charset_collate();
		$prefix          = $wpdb->prefix;

		$tables = array();

		$tables[] = "CREATE TABLE {$prefix}vk_service_requests (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			order_id bigint(20) unsigned DEFAULT NULL,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			service_id bigint(20) unsigned NOT NULL DEFAULT 0,
			status varchar(40) NOT NULL DEFAULT 'new',
			assigned_to bigint(20) unsigned DEFAULT NULL,
			details longtext NULL,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY user_id (user_id),
			KEY status (status),
			KEY order_id (order_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_appointments (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			order_id bigint(20) unsigned DEFAULT NULL,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			service_type varchar(80) NOT NULL DEFAULT '',
			mode varchar(20) NOT NULL DEFAULT 'phone',
			starts_at datetime NOT NULL,
			status varchar(30) NOT NULL DEFAULT 'pending',
			notes longtext NULL,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY user_id (user_id),
			KEY starts_at (starts_at),
			KEY status (status)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_files (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			request_id bigint(20) unsigned DEFAULT NULL,
			order_id bigint(20) unsigned DEFAULT NULL,
			path varchar(255) NOT NULL DEFAULT '',
			original_name varchar(255) NOT NULL DEFAULT '',
			mime varchar(100) NOT NULL DEFAULT '',
			size bigint(20) unsigned NOT NULL DEFAULT 0,
			token_hash varchar(64) DEFAULT NULL,
			expires_at datetime DEFAULT NULL,
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY user_id (user_id),
			KEY request_id (request_id),
			KEY token_hash (token_hash)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_organizations (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			name varchar(190) NOT NULL DEFAULT '',
			owner_id bigint(20) unsigned NOT NULL DEFAULT 0,
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY owner_id (owner_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_organization_members (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			organization_id bigint(20) unsigned NOT NULL DEFAULT 0,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			role varchar(40) NOT NULL DEFAULT 'member',
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY organization_user (organization_id,user_id),
			KEY user_id (user_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_audit_log (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			event varchar(100) NOT NULL DEFAULT '',
			object_type varchar(50) NOT NULL DEFAULT '',
			object_id bigint(20) unsigned NOT NULL DEFAULT 0,
			ip varchar(45) NOT NULL DEFAULT '',
			meta longtext NULL,
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY event (event),
			KEY user_id (user_id),
			KEY created_at (created_at)
		) {$charset_collate};";

		foreach ( $tables as $sql ) {
			dbDelta( $sql );
		}
	}
}
