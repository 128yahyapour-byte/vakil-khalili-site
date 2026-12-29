<?php
/**
 * Access rules for library items, courses and their signed download links (pure).
 *
 * Content is only for the purchaser: an active entitlement owned by the
 * viewing user is required for every item, lesson, quiz, certificate and
 * signed file link.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class AccessRules {

	/**
	 * Whether an entitlement row is active and belongs to the user.
	 *
	 * @param array<string, mixed>|null $entitlement Entitlement row.
	 * @param int                       $user_id     Viewer user id.
	 * @return bool
	 */
	public static function is_active_entitlement( ?array $entitlement, int $user_id ): bool {
		if ( null === $entitlement || $user_id <= 0 ) {
			return false;
		}

		if ( (int) ( $entitlement['user_id'] ?? 0 ) !== $user_id ) {
			return false;
		}

		if ( 'active' !== (string) ( $entitlement['status'] ?? '' ) ) {
			return false;
		}

		return empty( $entitlement['revoked_at'] );
	}

	/**
	 * Whether the viewer may read a library item or course.
	 *
	 * @param array<string, mixed>|null $entitlement Entitlement row.
	 * @param int                       $user_id     Viewer user id.
	 * @return bool
	 */
	public static function can_access_item( ?array $entitlement, int $user_id ): bool {
		return self::is_active_entitlement( $entitlement, $user_id );
	}

	/**
	 * Whether a signed file download may be served to the viewer.
	 *
	 * The link is issued to the purchaser; the viewer must be that same user
	 * and must still hold an active entitlement at download time.
	 *
	 * @param array<string, mixed>|null $entitlement Entitlement row.
	 * @param int                       $viewer_id   Logged-in viewer id.
	 * @param int                       $link_user   User id embedded in the signed link.
	 * @return bool
	 */
	public static function can_use_download_link( ?array $entitlement, int $viewer_id, int $link_user ): bool {
		if ( $viewer_id <= 0 || $link_user <= 0 || $viewer_id !== $link_user ) {
			return false;
		}

		return self::is_active_entitlement( $entitlement, $viewer_id );
	}

	/**
	 * Whether a lesson belongs to the entitled course the viewer may open.
	 *
	 * @param array<string, mixed>|null $course_entitlement Entitlement of the course.
	 * @param int                       $user_id            Viewer user id.
	 * @param int                       $lesson_course_id   Parent course id of the lesson.
	 * @param int                       $course_id          Requested course id.
	 * @return bool
	 */
	public static function can_view_lesson( ?array $course_entitlement, int $user_id, int $lesson_course_id, int $course_id ): bool {
		if ( $lesson_course_id <= 0 || $course_id <= 0 || $lesson_course_id !== $course_id ) {
			return false;
		}

		return self::is_active_entitlement( $course_entitlement, $user_id );
	}
}
