<?php
/**
 * REST endpoints for organization accounts.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class OrgRest {

	/**
	 * Current user id.
	 *
	 * @return int
	 */
	private static function user_id(): int {
		return get_current_user_id();
	}

	/**
	 * List the organizations of the current user.
	 *
	 * @return \WP_REST_Response
	 */
	public static function list_orgs(): \WP_REST_Response {
		$items = array();

		foreach ( Organizations::my_organization_ids() as $org_id ) {
			$org = Organizations::get( $org_id );
			if ( ! $org ) {
				continue;
			}

			$items[] = self::org_payload( $org );
		}

		return rest_ensure_response( array( 'items' => $items ) );
	}

	/**
	 * Create an organization account.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function create_org( \WP_REST_Request $request ) {
		$org_id = Organizations::create( (string) $request->get_param( 'name' ) );
		if ( is_wp_error( $org_id ) ) {
			return $org_id;
		}

		$org = Organizations::get( $org_id );

		return rest_ensure_response( array( 'organization' => self::org_payload( $org ) ) );
	}

	/**
	 * Organization detail; members list only for managers.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function get_org( \WP_REST_Request $request ) {
		$org = self::org_or_error( absint( $request->get_param( 'id' ) ) );
		if ( is_wp_error( $org ) ) {
			return $org;
		}

		$my_role = Organizations::role_of( (int) $org->id, self::user_id() );
		$payload = self::org_payload( $org );
		$payload['my_role'] = $my_role;

		if ( OrgRules::can_manage( $my_role ) ) {
			$payload['members'] = self::members_payload( (int) $org->id );
		}

		return rest_ensure_response( $payload );
	}

	/**
	 * Update the purchase quota (owner or manager).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function update_quota( \WP_REST_Request $request ) {
		$org = self::org_or_error( absint( $request->get_param( 'id' ) ) );
		if ( is_wp_error( $org ) ) {
			return $org;
		}

		$my_role = Organizations::role_of( (int) $org->id, self::user_id() );
		if ( ! OrgRules::can_manage( $my_role ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'فقط مدیر سازمان سهمیه‌ی خرید را عوض می‌کند.', array( 'status' => 403 ) );
		}

		$amount = (float) $request->get_param( 'amount' );
		$period = (string) $request->get_param( 'period' );
		$result = Organizations::update_quota( (int) $org->id, $amount, $period );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$org = Organizations::get( (int) $org->id );

		return rest_ensure_response( array( 'quota' => Organizations::quota_summary( $org ) ) );
	}

	/**
	 * Members list (owner or manager).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function list_members( \WP_REST_Request $request ) {
		$org = self::org_or_error( absint( $request->get_param( 'id' ) ) );
		if ( is_wp_error( $org ) ) {
			return $org;
		}

		if ( ! OrgRules::can_manage( Organizations::role_of( (int) $org->id, self::user_id() ) ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'فهرست اعضا فقط برای مدیر سازمان است.', array( 'status' => 403 ) );
		}

		return rest_ensure_response( array( 'members' => self::members_payload( (int) $org->id ) ) );
	}

	/**
	 * Add a member by email (owner or manager).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function add_member( \WP_REST_Request $request ) {
		$org = self::org_or_error( absint( $request->get_param( 'id' ) ) );
		if ( is_wp_error( $org ) ) {
			return $org;
		}

		if ( ! OrgRules::can_manage( Organizations::role_of( (int) $org->id, self::user_id() ) ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'افزودن عضو فقط برای مدیر سازمان است.', array( 'status' => 403 ) );
		}

		$role = (string) $request->get_param( 'role' );
		if ( 'owner' === $role && 'owner' !== Organizations::role_of( (int) $org->id, self::user_id() ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'افزودن مالک تازه فقط برای مالک سازمان است.', array( 'status' => 403 ) );
		}

		$result = Organizations::add_member( (int) $org->id, (string) $request->get_param( 'email' ), '' !== $role ? $role : 'member' );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( array( 'members' => self::members_payload( (int) $org->id ) ) );
	}

	/**
	 * Change a member role.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function change_member_role( \WP_REST_Request $request ) {
		$org = self::org_or_error( absint( $request->get_param( 'id' ) ) );
		if ( is_wp_error( $org ) ) {
			return $org;
		}

		$result = Organizations::change_role(
			(int) $org->id,
			self::user_id(),
			absint( $request->get_param( 'user_id' ) ),
			(string) $request->get_param( 'role' )
		);
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( array( 'members' => self::members_payload( (int) $org->id ) ) );
	}

	/**
	 * Remove a member.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function remove_member( \WP_REST_Request $request ) {
		$org = self::org_or_error( absint( $request->get_param( 'id' ) ) );
		if ( is_wp_error( $org ) ) {
			return $org;
		}

		$result = Organizations::remove_member( (int) $org->id, self::user_id(), absint( $request->get_param( 'user_id' ) ) );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( array( 'members' => self::members_payload( (int) $org->id ) ) );
	}

	/**
	 * Record a purchase against the organization quota.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function record_purchase( \WP_REST_Request $request ) {
		$org = self::org_or_error( absint( $request->get_param( 'id' ) ) );
		if ( is_wp_error( $org ) ) {
			return $org;
		}

		$amount = (float) $request->get_param( 'amount' );
		if ( $amount <= 0 ) {
			return new \WP_Error( 'vk_org_invalid_amount', 'مبلغ خرید باید بزرگ‌تر از صفر باشد.', array( 'status' => 400 ) );
		}

		$result = Organizations::record_purchase(
			(int) $org->id,
			self::user_id(),
			$amount,
			absint( $request->get_param( 'order_id' ) ),
			(string) $request->get_param( 'note' )
		);
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$org = Organizations::get( (int) $org->id );

		return rest_ensure_response( array( 'quota' => Organizations::quota_summary( $org ) ) );
	}

	/**
	 * Organization row or 403 when the caller is not a member.
	 *
	 * @param int $org_id Organization id.
	 * @return object|\WP_Error
	 */
	private static function org_or_error( int $org_id ) {
		$org = Organizations::get( $org_id );
		if ( ! $org ) {
			return new \WP_Error( 'vk_org_not_found', 'سازمان پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( '' === Organizations::role_of( (int) $org->id, self::user_id() ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'شما عضو این سازمان نیستید.', array( 'status' => 403 ) );
		}

		return $org;
	}

	/**
	 * Build the REST payload of an organization.
	 *
	 * @param object $org Organization row.
	 * @return array<string, mixed>
	 */
	private static function org_payload( object $org ): array {
		return array(
			'id'        => (int) $org->id,
			'name'      => (string) $org->name,
			'owner_id'  => (int) $org->owner_id,
			'quota'     => Organizations::quota_summary( $org ),
			'my_role'   => Organizations::role_of( (int) $org->id, self::user_id() ),
			'can_manage' => OrgRules::can_manage( Organizations::role_of( (int) $org->id, self::user_id() ) ),
		);
	}

	/**
	 * Members payload with display names and roles.
	 *
	 * @param int $org_id Organization id.
	 * @return array<int, array<string, mixed>>
	 */
	private static function members_payload( int $org_id ): array {
		$members = array();
		foreach ( Organizations::members( $org_id ) as $row ) {
			$user = get_userdata( (int) $row->user_id );
			$members[] = array(
				'user_id'   => (int) $row->user_id,
				'name'      => $user ? $user->display_name : '',
				'email'     => $user ? $user->user_email : '',
				'role'      => (string) $row->role,
				'is_self'   => (int) $row->user_id === self::user_id(),
				'joined'    => (string) $row->created_at,
			);
		}

		return $members;
	}
}
