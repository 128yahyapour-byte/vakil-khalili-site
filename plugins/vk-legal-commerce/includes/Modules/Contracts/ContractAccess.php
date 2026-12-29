<?php
/**
 * Access rules for contract drafts (pure, framework-free).
 *
 * Drafts are private to their owner; staff who manage service requests or
 * review documents may read them (for the expert review workflow).
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class ContractAccess {

	/**
	 * Capabilities that let staff read any draft.
	 *
	 * @return string[]
	 */
	public static function staff_caps(): array {
		return array( 'vk_manage_service_requests', 'vk_review_documents', 'vk_approve_legal_content' );
	}

	/**
	 * Whether the viewer may read a draft.
	 *
	 * @param int      $owner_id    Owner user id.
	 * @param int      $viewer_id   Viewer user id.
	 * @param string[] $viewer_caps Capabilities of the viewer.
	 * @return bool
	 */
	public static function can_view( int $owner_id, int $viewer_id, array $viewer_caps ): bool {
		if ( $viewer_id > 0 && $owner_id === $viewer_id ) {
			return true;
		}

		if ( $viewer_id <= 0 ) {
			return false;
		}

		return count( array_intersect( self::staff_caps(), $viewer_caps ) ) > 0;
	}

	/**
	 * Whether the viewer may edit a draft (owner only).
	 *
	 * @param int $owner_id  Owner user id.
	 * @param int $viewer_id Viewer user id.
	 * @return bool
	 */
	public static function can_edit( int $owner_id, int $viewer_id ): bool {
		return $viewer_id > 0 && $owner_id === $viewer_id;
	}
}
