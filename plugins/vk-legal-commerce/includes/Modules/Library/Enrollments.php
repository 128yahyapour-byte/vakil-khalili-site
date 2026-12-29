<?php
/**
 * Course enrollments mirrored in vk_enrollments for the client portal.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Enrollments {

	const TABLE = 'vk_enrollments';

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
	 * Ensure an enrollment row exists for the user/course.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return int Enrollment id.
	 */
	public static function ensure( int $user_id, int $course_id ): int {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE user_id = %d AND course_id = %d LIMIT 1", $user_id, $course_id ) );
		if ( $id > 0 ) {
			return $id;
		}

		$now = gmdate( 'Y-m-d H:i:s' );
		$wpdb->insert(
			$table,
			array(
				'user_id'    => $user_id,
				'course_id'  => $course_id,
				'status'     => 'active',
				'progress'   => 0,
				'created_at' => $now,
				'updated_at' => $now,
			),
			array( '%d', '%d', '%s', '%d', '%s', '%s' )
		);

		return (int) $wpdb->insert_id;
	}

	/**
	 * Update progress and status of an enrollment.
	 *
	 * @param int    $user_id   User id.
	 * @param int    $course_id Course id.
	 * @param int    $progress  Progress percentage 0..100.
	 * @param string $status    active, completed or revoked.
	 * @return void
	 */
	public static function update( int $user_id, int $course_id, int $progress, string $status = 'active' ): void {
		global $wpdb;

		$status = in_array( $status, array( 'active', 'completed', 'revoked' ), true ) ? $status : 'active';
		self::ensure( $user_id, $course_id );

		$wpdb->update(
			self::table(),
			array(
				'progress'   => max( 0, min( 100, $progress ) ),
				'status'     => $status,
				'updated_at' => gmdate( 'Y-m-d H:i:s' ),
			),
			array(
				'user_id'   => $user_id,
				'course_id' => $course_id,
			),
			array( '%d', '%s', '%s' ),
			array( '%d', '%d' )
		);
	}

	/**
	 * Enrollment rows of a user.
	 *
	 * @param int $user_id User id.
	 * @return array<int, object>
	 */
	public static function for_user( int $user_id ): array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d ORDER BY id DESC", $user_id ) );
	}

	/**
	 * Mark an enrollment revoked for a refunded order.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return void
	 */
	public static function revoke( int $user_id, int $course_id ): void {
		global $wpdb;

		$wpdb->update(
			self::table(),
			array(
				'status'     => 'revoked',
				'updated_at' => gmdate( 'Y-m-d H:i:s' ),
			),
			array(
				'user_id'   => $user_id,
				'course_id' => $course_id,
			),
			array( '%s', '%s' ),
			array( '%d', '%d' )
		);
	}
}
