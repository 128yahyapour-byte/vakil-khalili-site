<?php
/**
 * Course completion certificates (issued only when every lesson and quiz is done).
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

use VKLegalCommerce\Core\AuditLog;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Certificates {

	const TABLE = 'vk_certificates';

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
	 * Certificate row of a user/course.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return array<string, mixed>|null
	 */
	public static function get( int $user_id, int $course_id ): ?array {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d AND course_id = %d LIMIT 1", $user_id, $course_id ) );

		return $row ? (array) $row : null;
	}

	/**
	 * Issue a certificate if not issued yet (idempotent).
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return array<string, mixed>|\WP_Error
	 */
	public static function issue( int $user_id, int $course_id ) {
		global $wpdb;

		if ( $user_id <= 0 || $course_id <= 0 ) {
			return new \WP_Error( 'vk_certificate_args', 'اطلاعات گواهی نامعتبر است.', array( 'status' => 400 ) );
		}

		$existing = self::get( $user_id, $course_id );
		if ( $existing ) {
			return $existing;
		}

		$table = self::table();
		$now   = gmdate( 'Y-m-d H:i:s' );

		for ( $attempt = 0; $attempt < 3; $attempt++ ) {
			$code = AcademyRules::certificate_code( $user_id, $course_id );
			$ok   = $wpdb->insert(
				$table,
				array(
					'user_id'   => $user_id,
					'course_id' => $course_id,
					'code'      => $code,
					'issued_at' => $now,
				),
				array( '%d', '%d', '%s', '%s' )
			);

			if ( $ok ) {
				$id = (int) $wpdb->insert_id;
				AuditLog::log(
					'library_certificate_issued',
					array(
						'object_type' => 'certificate',
						'object_id'   => $id,
						'meta'        => array(
							'user'   => $user_id,
							'course' => $course_id,
						),
					)
				);

				return self::get( $user_id, $course_id ) ?? array(
					'id'        => $id,
					'user_id'   => $user_id,
					'course_id' => $course_id,
					'code'      => $code,
					'issued_at' => $now,
				);
			}
		}

		return new \WP_Error( 'vk_certificate_db', 'صدور گواهی ممکن نشد.', array( 'status' => 500 ) );
	}

	/**
	 * Public payload of a certificate.
	 *
	 * @param array<string, mixed> $certificate Certificate row.
	 * @return array<string, mixed>
	 */
	public static function payload( array $certificate ): array {
		$user   = get_userdata( (int) $certificate['user_id'] );
		$course = get_post( (int) $certificate['course_id'] );

		return array(
			'code'        => (string) $certificate['code'],
			'issued_at'   => (string) $certificate['issued_at'],
			'user_id'     => (int) $certificate['user_id'],
			'course_id'   => (int) $certificate['course_id'],
			'holder_name' => $user ? (string) $user->display_name : '',
			'course_title' => $course ? get_the_title( $course ) : '',
		);
	}
}
