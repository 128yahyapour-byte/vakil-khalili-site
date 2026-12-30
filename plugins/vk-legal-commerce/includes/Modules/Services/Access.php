<?php
/**
 * Access rules for service requests and their private files (pure).
 *
 * Files may only be seen by the owner, the assigned expert, or a user holding
 * the document review capability. Kept free of WordPress calls so it can be
 * tested with plain PHP in CI.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Access {

	/**
	 * Whether the viewer may read a service request row itself.
	 *
	 * @param int      $owner_id    Owner user id of the request.
	 * @param int|null $assigned_to Expert assigned to the request.
	 * @param int      $viewer_id   Current user id.
	 * @param string[] $viewer_caps Capabilities of the viewer.
	 * @return bool
	 */
	public static function can_view_request( int $owner_id, ?int $assigned_to, int $viewer_id, array $viewer_caps ): bool {
		if ( $viewer_id > 0 && $owner_id === $viewer_id ) {
			return true;
		}

		if ( $viewer_id > 0 && null !== $assigned_to && (int) $assigned_to === $viewer_id ) {
			return true;
		}

		return $viewer_id > 0 && in_array( 'vk_manage_service_requests', $viewer_caps, true );
	}

	/**
	 * Whether the viewer may download a private document of the request.
	 *
	 * @param int      $owner_id    Owner user id of the request.
	 * @param int|null $assigned_to Expert assigned to the request.
	 * @param int      $viewer_id   Current user id.
	 * @param string[] $viewer_caps Capabilities of the viewer.
	 * @return bool
	 */
	public static function can_view_file( int $owner_id, ?int $assigned_to, int $viewer_id, array $viewer_caps ): bool {
		if ( $viewer_id > 0 && $owner_id === $viewer_id ) {
			return true;
		}

		if ( $viewer_id > 0 && null !== $assigned_to && (int) $assigned_to === $viewer_id ) {
			return true;
		}

		return $viewer_id > 0 && in_array( 'vk_review_documents', $viewer_caps, true );
	}
}
