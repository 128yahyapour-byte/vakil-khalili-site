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
	 * Upgrade tables, roles and rewrite rules when the version moved on.
	 *
	 * Runs on every request until the stored version matches; dbDelta() is
	 * idempotent, so existing installs activated before the portal module
	 * get the new tables and columns without losing data.
	 *
	 * @return void
	 */
	public static function maybe_upgrade(): void {
		$stored = (string) get_option( 'vk_legal_commerce_db_version', '' );
		if ( VK_LEGAL_COMMERCE_VERSION === $stored ) {
			return;
		}

		Roles::install();
		self::create_tables();
		update_option( 'vk_legal_commerce_db_version', VK_LEGAL_COMMERCE_VERSION );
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
			org_id bigint(20) unsigned DEFAULT NULL,
			service_id bigint(20) unsigned NOT NULL DEFAULT 0,
			status varchar(40) NOT NULL DEFAULT 'new',
			assigned_to bigint(20) unsigned DEFAULT NULL,
			details longtext NULL,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY user_id (user_id),
			KEY status (status),
			KEY order_id (order_id),
			KEY org_id (org_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_appointments (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			order_id bigint(20) unsigned DEFAULT NULL,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			org_id bigint(20) unsigned DEFAULT NULL,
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
			KEY status (status),
			KEY org_id (org_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_files (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			request_id bigint(20) unsigned DEFAULT NULL,
			order_id bigint(20) unsigned DEFAULT NULL,
			org_id bigint(20) unsigned DEFAULT NULL,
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
			KEY token_hash (token_hash),
			KEY org_id (org_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_organizations (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			name varchar(190) NOT NULL DEFAULT '',
			owner_id bigint(20) unsigned NOT NULL DEFAULT 0,
			quota_amount bigint(20) unsigned NOT NULL DEFAULT 0,
			quota_period varchar(20) NOT NULL DEFAULT 'monthly',
			quota_reset_at datetime DEFAULT NULL,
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

		$tables[] = "CREATE TABLE {$prefix}vk_messages (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			request_id bigint(20) unsigned DEFAULT NULL,
			author_id bigint(20) unsigned NOT NULL DEFAULT 0,
			author_role varchar(20) NOT NULL DEFAULT 'client',
			body longtext NULL,
			created_at datetime NOT NULL,
			read_at datetime DEFAULT NULL,
			PRIMARY KEY  (id),
			KEY user_id (user_id),
			KEY request_id (request_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_notifications (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			type varchar(40) NOT NULL DEFAULT '',
			title varchar(190) NOT NULL DEFAULT '',
			body text NULL,
			url varchar(255) NOT NULL DEFAULT '',
			created_at datetime NOT NULL,
			read_at datetime DEFAULT NULL,
			PRIMARY KEY  (id),
			KEY user_id (user_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_enrollments (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			course_id bigint(20) unsigned NOT NULL DEFAULT 0,
			status varchar(30) NOT NULL DEFAULT 'active',
			progress int(11) NOT NULL DEFAULT 0,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY user_id (user_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_org_purchases (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			organization_id bigint(20) unsigned NOT NULL DEFAULT 0,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			order_id bigint(20) unsigned DEFAULT NULL,
			amount bigint(20) unsigned NOT NULL DEFAULT 0,
			note varchar(190) NOT NULL DEFAULT '',
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY organization_id (organization_id),
			KEY user_id (user_id)
		) {$charset_collate};";

		foreach ( $tables as $sql ) {
			dbDelta( $sql );
		}
	}
}
