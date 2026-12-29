<?php
/**
 * Database schema for the library and academy module.
 *
 * Runs its own versioned upgrade so installs activated before this module
 * existed get the new tables without touching unrelated modules.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Schema {

	const VERSION = '1.0.0';
	const OPTION  = 'vk_library_db_version';

	/**
	 * Create/upgrade tables when the module version changed.
	 *
	 * @return void
	 */
	public static function maybe_install(): void {
		if ( self::VERSION === (string) get_option( self::OPTION, '' ) ) {
			return;
		}

		self::install();
		update_option( self::OPTION, self::VERSION );
		update_option( 'vk_library_flush_rules', 1 );
	}

	/**
	 * Create the module tables with dbDelta().
	 *
	 * @return void
	 */
	public static function install(): void {
		global $wpdb;

		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$charset_collate = $wpdb->get_charset_collate();
		$prefix          = $wpdb->prefix;
		$tables          = array();

		$tables[] = "CREATE TABLE {$prefix}vk_library_licenses (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			order_id bigint(20) unsigned DEFAULT NULL,
			product_id bigint(20) unsigned NOT NULL DEFAULT 0,
			item_type varchar(20) NOT NULL DEFAULT '',
			item_id bigint(20) unsigned NOT NULL DEFAULT 0,
			license_key_hash char(64) NOT NULL DEFAULT '',
			key_hint varchar(20) NOT NULL DEFAULT '',
			status varchar(20) NOT NULL DEFAULT 'pending',
			activated_at datetime DEFAULT NULL,
			revoked_at datetime DEFAULT NULL,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY license_key_hash (license_key_hash),
			KEY user_id (user_id),
			KEY order_id (order_id),
			KEY item (item_type,item_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_library_entitlements (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			item_type varchar(20) NOT NULL DEFAULT '',
			item_id bigint(20) unsigned NOT NULL DEFAULT 0,
			order_id bigint(20) unsigned DEFAULT NULL,
			license_id bigint(20) unsigned DEFAULT NULL,
			source varchar(30) NOT NULL DEFAULT 'purchase',
			status varchar(20) NOT NULL DEFAULT 'active',
			granted_at datetime NOT NULL,
			revoked_at datetime DEFAULT NULL,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY user_item (user_id,item_type,item_id),
			KEY item (item_type,item_id),
			KEY order_id (order_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_lesson_progress (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			course_id bigint(20) unsigned NOT NULL DEFAULT 0,
			lesson_id bigint(20) unsigned NOT NULL DEFAULT 0,
			status varchar(20) NOT NULL DEFAULT 'completed',
			seconds int(10) unsigned NOT NULL DEFAULT 0,
			completed_at datetime DEFAULT NULL,
			created_at datetime NOT NULL,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY user_lesson (user_id,lesson_id),
			KEY user_course (user_id,course_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_quiz_attempts (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			course_id bigint(20) unsigned NOT NULL DEFAULT 0,
			lesson_id bigint(20) unsigned NOT NULL DEFAULT 0,
			score int(11) NOT NULL DEFAULT 0,
			passed tinyint(1) NOT NULL DEFAULT 0,
			answers longtext NULL,
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY user_lesson (user_id,lesson_id),
			KEY user_course (user_id,course_id)
		) {$charset_collate};";

		$tables[] = "CREATE TABLE {$prefix}vk_certificates (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			course_id bigint(20) unsigned NOT NULL DEFAULT 0,
			code varchar(64) NOT NULL DEFAULT '',
			issued_at datetime NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY user_course (user_id,course_id),
			UNIQUE KEY code (code),
			KEY user_id (user_id)
		) {$charset_collate};";

		foreach ( $tables as $sql ) {
			dbDelta( $sql );
		}
	}
}
