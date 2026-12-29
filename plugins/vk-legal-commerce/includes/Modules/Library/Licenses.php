<?php
/**
 * License records: creation from WooCommerce purchases, lookup by key and
 * activation for a logged-in account.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

use VKLegalCommerce\Core\AuditLog;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Licenses {

	const TABLE = 'vk_library_licenses';

	/**
	 * Full table name.
	 *
	 * @return string
	 */
	private static function table(): string {
		global $wpdb;

		return $wpdb->prefix . self::TABLE;
	}

	/**
	 * Convert a DB row to an array.
	 *
	 * @param object|null $row Raw row.
	 * @return array<string, mixed>|null
	 */
	private static function to_array( ?object $row ): ?array {
		return $row ? (array) $row : null;
	}

	/**
	 * Get a license by id.
	 *
	 * @param int $id License id.
	 * @return array<string, mixed>|null
	 */
	public static function get( int $id ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return self::to_array( $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ) ) );
	}

	/**
	 * Find a license by its plaintext key (hashed for lookup).
	 *
	 * @param string $key Raw key.
	 * @return array<string, mixed>|null
	 */
	public static function find_by_key( string $key ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return self::to_array( $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE license_key_hash = %s", LicenseRules::hash( $key ) ) ) );
	}

	/**
	 * Existing license for one order line (prevents duplicate keys on repeated status hooks).
	 *
	 * @param int    $order_id  Order id.
	 * @param string $item_type library_item or course.
	 * @param int    $item_id   Item/course id.
	 * @return array<string, mixed>|null
	 */
	public static function for_order_item( int $order_id, string $item_type, int $item_id ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return self::to_array(
			$wpdb->get_row(
				$wpdb->prepare(
					"SELECT * FROM {$table} WHERE order_id = %d AND item_type = %s AND item_id = %d LIMIT 1",
					$order_id,
					$item_type,
					$item_id
				)
			)
		);
	}

	/**
	 * Create a pending license for a purchased item.
	 *
	 * When the buyer is known (logged-in customer), the license is activated
	 * for them straight away; guest orders stay pending until key activation.
	 *
	 * @param int    $user_id    Buyer user id (0 for guests).
	 * @param string $item_type  library_item or course.
	 * @param int    $item_id    Item/course id.
	 * @param int    $order_id   Order id.
	 * @param int    $product_id WooCommerce product id.
	 * @return array<string, mixed>|\WP_Error Created row with plain key under ['key'].
	 */
	public static function create( int $user_id, string $item_type, int $item_id, int $order_id = 0, int $product_id = 0 ) {
		global $wpdb;

		if ( ! in_array( $item_type, array( 'library_item', 'course' ), true ) || $item_id <= 0 ) {
			return new \WP_Error( 'vk_license_item', 'قلم قابل صدور لایسنس نامعتبر است.', array( 'status' => 400 ) );
		}

		$key    = LicenseRules::generate_key();
		$status = $user_id > 0 ? 'active' : 'pending';
		$now    = gmdate( 'Y-m-d H:i:s' );

		$ok = $wpdb->insert(
			self::table(),
			array(
				'user_id'          => max( 0, $user_id ),
				'order_id'         => $order_id > 0 ? $order_id : null,
				'product_id'       => max( 0, $product_id ),
				'item_type'        => $item_type,
				'item_id'          => $item_id,
				'license_key_hash' => LicenseRules::hash( $key ),
				'key_hint'         => LicenseRules::hint( $key ),
				'status'           => $status,
				'activated_at'     => 'active' === $status ? $now : null,
				'revoked_at'       => null,
				'created_at'       => $now,
				'updated_at'       => $now,
			),
			array( '%d', '%d', '%d', '%s', '%d', '%s', '%s', '%s', '%s', '%s', '%s', '%s' )
		);

		if ( ! $ok ) {
			return new \WP_Error( 'vk_license_db', 'ثبت لایسنس ممکن نشد.', array( 'status' => 500 ) );
		}

		$id  = (int) $wpdb->insert_id;
		$row = self::get( $id );
		if ( null === $row ) {
			return new \WP_Error( 'vk_license_db', 'لایسنس ساخته شد اما خوانده نشد.', array( 'status' => 500 ) );
		}
		$row['key'] = $key;

		AuditLog::log(
			'library_license_created',
			array(
				'object_type' => 'license',
				'object_id'   => $id,
				'meta'        => array(
					'item_type' => $item_type,
					'item_id'   => $item_id,
					'order_id'  => $order_id,
				),
			)
		);

		return $row;
	}

	/**
	 * Activate a license key for a logged-in user and grant its entitlement.
	 *
	 * @param string $key     Plain license key.
	 * @param int    $user_id Current user id.
	 * @return array<string, mixed>|\WP_Error
	 */
	public static function activate_key( string $key, int $user_id ) {
		if ( ! LicenseRules::is_valid_format( $key ) ) {
			return new \WP_Error( 'vk_license_format', 'قالب کد فعال‌سازی درست نیست.', array( 'status' => 400 ) );
		}

		$license = self::find_by_key( $key );
		if ( null === $license ) {
			return new \WP_Error( 'vk_license_not_found', 'کد فعال‌سازی پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! LicenseRules::can_activate( $license, $user_id ) ) {
			return new \WP_Error( 'vk_license_denied', 'این کد فعال‌سازی برای حساب دیگری فعال شده یا اعتبار ندارد.', array( 'status' => 403 ) );
		}

		$now = gmdate( 'Y-m-d H:i:s' );
		if ( 'active' !== (string) $license['status'] || (int) $license['user_id'] !== $user_id ) {
			global $wpdb;
			$wpdb->update(
				self::table(),
				array(
					'user_id'      => $user_id,
					'status'       => 'active',
					'activated_at' => $license['activated_at'] ? (string) $license['activated_at'] : $now,
					'updated_at'   => $now,
				),
				array( 'id' => (int) $license['id'] ),
				array( '%d', '%s', '%s', '%s' ),
				array( '%d' )
			);
			$license = self::get( (int) $license['id'] ) ?? $license;
		}

		$entitlement = Entitlements::grant(
			$user_id,
			(string) $license['item_type'],
			(int) $license['item_id'],
			array(
				'order_id'   => $license['order_id'] ? (int) $license['order_id'] : null,
				'license_id' => (int) $license['id'],
				'source'     => 'license_activation',
			)
		);
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		AuditLog::log(
			'library_license_activated',
			array(
				'object_type' => 'license',
				'object_id'   => (int) $license['id'],
				'meta'        => array(
					'item_type' => (string) $license['item_type'],
					'item_id'   => (int) $license['item_id'],
				),
			)
		);

		return array(
			'license'     => $license,
			'entitlement' => Entitlements::get( $entitlement ),
		);
	}

	/**
	 * Licenses of one user.
	 *
	 * @param int $user_id User id.
	 * @return array<int, array<string, mixed>>
	 */
	public static function for_user( int $user_id ): array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$rows = (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d ORDER BY id DESC", $user_id ) );

		return array_map( static fn( object $row ): array => (array) $row, $rows );
	}

	/**
	 * Licenses created for one order.
	 *
	 * @param int $order_id Order id.
	 * @return array<int, array<string, mixed>>
	 */
	public static function for_order( int $order_id ): array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$rows = (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE order_id = %d ORDER BY id ASC", $order_id ) );

		return array_map( static fn( object $row ): array => (array) $row, $rows );
	}

	/**
	 * Mark a license revoked.
	 *
	 * @param int $license_id License id.
	 * @return void
	 */
	public static function revoke( int $license_id ): void {
		global $wpdb;
		$now = gmdate( 'Y-m-d H:i:s' );

		$wpdb->update(
			self::table(),
			array(
				'status'     => 'revoked',
				'revoked_at' => $now,
				'updated_at' => $now,
			),
			array( 'id' => $license_id ),
			array( '%s', '%s', '%s' ),
			array( '%d' )
		);
	}
}
