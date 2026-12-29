<?php
/**
 * In-portal notifications store.
 *
 * Other modules push notifications here; the portal lists and marks them read.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Notifications {

	/**
	 * Notifications table name.
	 *
	 * @return string
	 */
	public static function table(): string {
		global $wpdb;

		return $wpdb->prefix . 'vk_notifications';
	}

	/**
	 * Create a notification for one user.
	 *
	 * @param int    $user_id Recipient user id.
	 * @param string $type    Short event type key.
	 * @param string $title   Title.
	 * @param string $body    Body text.
	 * @param string $url     Optional portal URL.
	 * @return int Inserted id or 0.
	 */
	public static function push( int $user_id, string $type, string $title, string $body = '', string $url = '' ): int {
		global $wpdb;

		$user_id = absint( $user_id );
		if ( $user_id <= 0 ) {
			return 0;
		}

		$wpdb->insert(
			self::table(),
			array(
				'user_id'    => $user_id,
				'type'       => sanitize_key( $type ),
				'title'      => sanitize_text_field( $title ),
				'body'       => sanitize_textarea_field( $body ),
				'url'        => esc_url_raw( $url ),
				'created_at' => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%d', '%s', '%s', '%s', '%s', '%s' )
		);

		return (int) $wpdb->insert_id;
	}

	/**
	 * Latest notifications of a user.
	 *
	 * @param int  $user_id    User id.
	 * @param int  $limit      Maximum rows.
	 * @param bool $unread_only Only unread rows.
	 * @return array<int, object>
	 */
	public static function list_for( int $user_id, int $limit = 50, bool $unread_only = false ): array {
		global $wpdb;
		$table  = self::table();
		$sql    = "SELECT * FROM {$table} WHERE user_id = %d";
		$params = array( $user_id );

		if ( $unread_only ) {
			$sql     .= ' AND read_at IS NULL';
		}

		$sql .= ' ORDER BY id DESC LIMIT %d';
		$params[] = $limit;

		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- built above with %s/%d placeholders only.
		return (array) $wpdb->get_results( $wpdb->prepare( $sql, $params ) );
	}

	/**
	 * Count unread notifications of a user.
	 *
	 * @param int $user_id User id.
	 * @return int
	 */
	public static function unread_count( int $user_id ): int {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$table} WHERE user_id = %d AND read_at IS NULL", $user_id ) );
	}

	/**
	 * Mark notifications as read.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $ids     Notification ids; empty marks everything read.
	 * @return int Rows updated.
	 */
	public static function mark_read( int $user_id, array $ids = array() ): int {
		global $wpdb;
		$table = self::table();
		$ids   = array_filter( array_map( 'absint', $ids ) );
		$now   = gmdate( 'Y-m-d H:i:s' );

		if ( empty( $ids ) ) {
			$wpdb->query( $wpdb->prepare( "UPDATE {$table} SET read_at = %s WHERE user_id = %d AND read_at IS NULL", $now, $user_id ) );
			return (int) $wpdb->rows_affected;
		}

		$placeholders = implode( ', ', array_fill( 0, count( $ids ), '%d' ) );
		$params       = array_merge( array( $now, $user_id ), $ids );

		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- placeholders are generated %d list.
		$wpdb->query( $wpdb->prepare( "UPDATE {$table} SET read_at = %s WHERE user_id = %d AND id IN ({$placeholders})", $params ) );

		return $wpdb->rows_affected;
	}
}
