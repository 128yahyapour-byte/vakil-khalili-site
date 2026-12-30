<?php
/**
 * Ownership and access control rules shared by REST and portal pages.
 *
 * The evaluate() method is pure so it can be unit-tested without WordPress.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Ownership {

	/**
	 * Pure ownership decision.
	 *
	 * A row is visible when the viewer is its owner, holds the staff
	 * capability that manages this kind of resource, or is a member of the
	 * organization the row is attributed to.
	 *
	 * @param int      $owner_id        Owner user id of the row.
	 * @param int      $viewer_id       Current user id.
	 * @param int|null $row_org_id      Organization attributed to the row or null.
	 * @param int[]    $viewer_org_ids  Organizations the viewer belongs to.
	 * @param string[] $viewer_caps     Capabilities of the viewer.
	 * @param string   $staff_cap       Capability that unlocks this resource for staff.
	 * @return bool
	 */
	public static function evaluate(
		int $owner_id,
		int $viewer_id,
		?int $row_org_id,
		array $viewer_org_ids,
		array $viewer_caps,
		string $staff_cap
	): bool {
		if ( $viewer_id > 0 && $owner_id === $viewer_id ) {
			return true;
		}

		if ( $viewer_id > 0 && '' !== $staff_cap && in_array( $staff_cap, $viewer_caps, true ) ) {
			return true;
		}

		if ( $viewer_id > 0 && null !== $row_org_id && $row_org_id > 0 && in_array( $row_org_id, array_map( 'intval', $viewer_org_ids ), true ) ) {
			return true;
		}

		return false;
	}

	/**
	 * WordPress wrapper for evaluate().
	 *
	 * @param int      $owner_id   Owner user id.
	 * @param int|null $row_org_id Organization id or null.
	 * @param string   $staff_cap  Capability that unlocks the resource for staff.
	 * @return bool
	 */
	public static function can_view( int $owner_id, ?int $row_org_id, string $staff_cap ): bool {
		$allcaps = (array) ( wp_get_current_user()->allcaps ?? array() );

		return self::evaluate(
			$owner_id,
			get_current_user_id(),
			$row_org_id,
			Organizations::my_organization_ids(),
			array_keys( array_filter( $allcaps ) ),
			$staff_cap
		);
	}

	/**
	 * Staff capability per portal resource type.
	 *
	 * @param string $type Resource type: orders, appointments, files, messages.
	 * @return string
	 */
	public static function staff_cap( string $type ): string {
		$map = array(
			'orders'        => 'vk_manage_service_requests',
			'appointments'  => 'vk_manage_service_requests',
			'messages'      => 'vk_manage_service_requests',
			'files'         => 'vk_review_documents',
		);

		return $map[ $type ] ?? '';
	}
}
