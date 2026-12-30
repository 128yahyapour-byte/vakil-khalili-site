<?php
/**
 * Access rules for consultation appointments (pure).
 *
 * Session information stays private to its owner and the office staff holding
 * the service-request capability. Kept free of WordPress calls so it can be
 * tested with plain PHP in CI.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Access {

	/**
	 * Capability that unlocks every appointment for office staff.
	 */
	private const STAFF_CAP = 'vk_manage_service_requests';

	/**
	 * Whether the viewer belongs to the office staff.
	 *
	 * @param string[] $viewer_caps Capabilities of the viewer.
	 * @return bool
	 */
	public static function is_staff( array $viewer_caps ): bool {
		return in_array( self::STAFF_CAP, $viewer_caps, true );
	}

	/**
	 * Whether the viewer may read an appointment.
	 *
	 * @param int      $owner_id    Owner user id.
	 * @param int      $viewer_id   Viewer user id.
	 * @param string[] $viewer_caps Capabilities of the viewer.
	 * @return bool
	 */
	public static function can_view( int $owner_id, int $viewer_id, array $viewer_caps ): bool {
		if ( $viewer_id <= 0 ) {
			return false;
		}

		return $owner_id === $viewer_id || self::is_staff( $viewer_caps );
	}

	/**
	 * Whether the viewer may cancel an appointment.
	 *
	 * Staff may cancel any cancellable appointment; the owner may cancel
	 * before the session starts.
	 *
	 * @param int      $owner_id    Owner user id.
	 * @param int      $viewer_id   Viewer user id.
	 * @param string[] $viewer_caps Capabilities of the viewer.
	 * @param string   $status      Current status.
	 * @param int      $starts_ts   Session start timestamp.
	 * @param int      $now_ts      Current timestamp.
	 * @return bool
	 */
	public static function can_cancel(
		int $owner_id,
		int $viewer_id,
		array $viewer_caps,
		string $status,
		int $starts_ts,
		int $now_ts
	): bool {
		if ( $viewer_id <= 0 ) {
			return false;
		}

		if ( ! Statuses::can_transition( $status, Statuses::CANCELLED ) ) {
			return false;
		}

		if ( self::is_staff( $viewer_caps ) ) {
			return true;
		}

		return $owner_id === $viewer_id && $starts_ts > $now_ts;
	}

	/**
	 * Whether the viewer may record the session result.
	 *
	 * @param string[] $viewer_caps Capabilities of the viewer.
	 * @return bool
	 */
	public static function can_record_result( array $viewer_caps ): bool {
		return self::is_staff( $viewer_caps );
	}
}
