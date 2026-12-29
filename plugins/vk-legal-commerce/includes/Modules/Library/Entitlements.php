<?php
/**
 * Entitlements: the single source of truth for "who bought what".
 *
 * Only an active entitlement owned by the viewing user grants access to an
 * item or course. WooCommerce order hooks create entitlements via Licenses and
 * activation; refunds revoke them.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

use VKLegalCommerce\Core\AuditLog;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Entitlements {

	const TABLE = 'vk_library_entitlements';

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
	 * Get an entitlement by id.
	 *
	 * @param int $id Entitlement id.
	 * @return array<string, mixed>|null
	 */
	public static function get( int $id ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ) );

		return $row ? (array) $row : null;
	}

	/**
	 * Find the entitlement of one user for one item.
	 *
	 * @param int    $user_id   User id.
	 * @param string $item_type library_item or course.
	 * @param int    $item_id   Item/course id.
	 * @return array<string, mixed>|null
	 */
	public static function find( int $user_id, string $item_type, int $item_id ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT * FROM {$table} WHERE user_id = %d AND item_type = %s AND item_id = %d LIMIT 1",
				$user_id,
				$item_type,
				$item_id
			)
		);

		return $row ? (array) $row : null;
	}

	/**
	 * Whether the user currently has access to an item/course.
	 *
	 * @param int    $user_id   User id.
	 * @param string $item_type library_item or course.
	 * @param int    $item_id   Item/course id.
	 * @return bool
	 */
	public static function has_access( int $user_id, string $item_type, int $item_id ): bool {
		return AccessRules::is_active_entitlement( self::find( $user_id, $item_type, $item_id ), $user_id );
	}

	/**
	 * Grant access to a user (idempotent).
	 *
	 * @param int                  $user_id   User id.
	 * @param string               $item_type library_item or course.
	 * @param int                  $item_id   Item/course id.
	 * @param array<string, mixed> $args      order_id, license_id, source.
	 * @return int|\WP_Error Entitlement id.
	 */
	public static function grant( int $user_id, string $item_type, int $item_id, array $args = array() ) {
		global $wpdb;

		if ( $user_id <= 0 || ! in_array( $item_type, array( 'library_item', 'course' ), true ) || $item_id <= 0 ) {
			return new \WP_Error( 'vk_entitlement_args', 'اطلاعات دسترسی نامعتبر است.', array( 'status' => 400 ) );
		}

		$now      = gmdate( 'Y-m-d H:i:s' );
		$existing = self::find( $user_id, $item_type, $item_id );
		$order_id = isset( $args['order_id'] ) ? absint( $args['order_id'] ) : 0;
		$license  = isset( $args['license_id'] ) ? absint( $args['license_id'] ) : 0;
		$source   = isset( $args['source'] ) ? sanitize_key( (string) $args['source'] ) : 'purchase';

		if ( $existing ) {
			$wpdb->update(
				self::table(),
				array(
					'status'     => 'active',
					'revoked_at' => null,
					'order_id'   => $order_id > 0 ? $order_id : $existing['order_id'],
					'license_id' => $license > 0 ? $license : $existing['license_id'],
					'updated_at' => $now,
				),
				array( 'id' => (int) $existing['id'] ),
				array( '%s', '%s', '%d', '%d', '%s' ),
				array( '%d' )
			);
			$id = (int) $existing['id'];
		} else {
			$wpdb->insert(
				self::table(),
				array(
					'user_id'    => $user_id,
					'item_type'  => $item_type,
					'item_id'    => $item_id,
					'order_id'   => $order_id > 0 ? $order_id : null,
					'license_id' => $license > 0 ? $license : null,
					'source'     => '' !== $source ? $source : 'purchase',
					'status'     => 'active',
					'granted_at' => $now,
					'revoked_at' => null,
					'created_at' => $now,
					'updated_at' => $now,
				),
				array( '%d', '%s', '%d', '%d', '%d', '%s', '%s', '%s', '%s', '%s', '%s' )
			);
			$id = (int) $wpdb->insert_id;
		}

		if ( $id <= 0 ) {
			return new \WP_Error( 'vk_entitlement_db', 'ثبت دسترسی ممکن نشد.', array( 'status' => 500 ) );
		}

		self::ensure_portal_cap( $user_id );
		if ( 'course' === $item_type ) {
			Enrollments::ensure( $user_id, $item_id );
		}

		AuditLog::log(
			'library_entitlement_granted',
			array(
				'object_type' => 'entitlement',
				'object_id'   => $id,
				'meta'        => array(
					'user' => $user_id,
					'type' => $item_type,
					'item' => $item_id,
				),
			)
		);

		return $id;
	}

	/**
	 * Active entitlements of a user, newest first.
	 *
	 * @param int         $user_id   User id.
	 * @param string|null $item_type Optional type filter.
	 * @return array<int, array<string, mixed>>
	 */
	public static function active_for_user( int $user_id, ?string $item_type = null ): array {
		global $wpdb;
		$table = self::table();

		if ( null !== $item_type ) {
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
			$rows = (array) $wpdb->get_results(
				$wpdb->prepare(
					"SELECT * FROM {$table} WHERE user_id = %d AND item_type = %s AND status = 'active' AND revoked_at IS NULL ORDER BY id DESC",
					$user_id,
					$item_type
				)
			);
		} else {
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
			$rows = (array) $wpdb->get_results(
				$wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d AND status = 'active' AND revoked_at IS NULL ORDER BY id DESC", $user_id )
			);
		}

		return array_map( static fn( object $row ): array => (array) $row, $rows );
	}

	/**
	 * Revoke every entitlement created by a refunded/cancelled order.
	 *
	 * @param int $order_id Order id.
	 * @return void
	 */
	public static function revoke_for_order( int $order_id ): void {
		global $wpdb;
		$now = gmdate( 'Y-m-d H:i:s' );

		foreach ( Licenses::for_order( $order_id ) as $license ) {
			Licenses::revoke( (int) $license['id'] );

			$user_id = (int) $license['user_id'];
			if ( $user_id <= 0 ) {
				continue;
			}

			$still_active = false;
			foreach ( Licenses::for_user( $user_id ) as $other ) {
				if ( (int) $other['id'] === (int) $license['id'] ) {
					continue;
				}
				if ( (string) $other['item_type'] === (string) $license['item_type'] && (int) $other['item_id'] === (int) $license['item_id'] && LicenseRules::is_active_for( $other, $user_id ) ) {
					$still_active = true;
					break;
				}
			}

			if ( $still_active ) {
				continue;
			}

			$wpdb->update(
				self::table(),
				array(
					'status'     => 'revoked',
					'revoked_at' => $now,
					'updated_at' => $now,
				),
				array(
					'user_id'   => $user_id,
					'item_type' => (string) $license['item_type'],
					'item_id'   => (int) $license['item_id'],
				),
				array( '%s', '%s', '%s' ),
				array( '%d', '%s', '%d' )
			);

			if ( 'course' === (string) $license['item_type'] ) {
				Enrollments::revoke( $user_id, (int) $license['item_id'] );
			}

			AuditLog::log(
				'library_entitlement_revoked',
				array(
					'object_type' => 'license',
					'object_id'   => (int) $license['id'],
					'meta'        => array(
						'user' => $user_id,
						'type' => (string) $license['item_type'],
						'item' => (int) $license['item_id'],
					),
				)
			);
		}
	}

	/**
	 * Give a purchaser access to the client portal without changing their role.
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function ensure_portal_cap( int $user_id ): void {
		$user = get_userdata( $user_id );
		if ( $user && ! user_can( $user, 'vk_access_portal' ) ) {
			$user->add_cap( 'vk_access_portal' );
		}
	}
}
