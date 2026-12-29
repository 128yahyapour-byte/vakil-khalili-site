<?php
/**
 * Organization account data: members, roles and the separate purchase quota.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

use VKLegalCommerce\Core\AuditLog;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Organizations {

	/**
	 * Organizations table name.
	 *
	 * @return string
	 */
	public static function table(): string {
		global $wpdb;

		return $wpdb->prefix . 'vk_organizations';
	}

	/**
	 * Organization members table name.
	 *
	 * @return string
	 */
	public static function members_table(): string {
		global $wpdb;

		return $wpdb->prefix . 'vk_organization_members';
	}

	/**
	 * Organization purchase ledger table name.
	 *
	 * @return string
	 */
	public static function purchases_table(): string {
		global $wpdb;

		return $wpdb->prefix . 'vk_org_purchases';
	}

	/**
	 * Organizations the current user belongs to.
	 *
	 * @param int $user_id Optional user id; defaults to the current user.
	 * @return int[]
	 */
	public static function my_organization_ids( int $user_id = 0 ): array {
		$user_id = $user_id > 0 ? $user_id : get_current_user_id();
		if ( $user_id <= 0 ) {
			return array();
		}

		global $wpdb;
		$table = self::members_table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$rows = (array) $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT organization_id FROM {$table} WHERE user_id = %d", $user_id ) );

		return array_map( 'intval', $rows );
	}

	/**
	 * Get one organization row.
	 *
	 * @param int $id Organization id.
	 * @return object|null
	 */
	public static function get( int $id ): ?object {
		global $wpdb;
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ) );

		return $row ?: null;
	}

	/**
	 * Role of a user inside an organization.
	 *
	 * @param int $org_id  Organization id.
	 * @param int $user_id User id.
	 * @return string Empty when not a member.
	 */
	public static function role_of( int $org_id, int $user_id ): string {
		global $wpdb;
		$table = self::members_table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return (string) $wpdb->get_var( $wpdb->prepare( "SELECT role FROM {$table} WHERE organization_id = %d AND user_id = %d", $org_id, $user_id ) );
	}

	/**
	 * Create an organization owned by the current user.
	 *
	 * @param string $name Organization name.
	 * @return int|\WP_Error
	 */
	public static function create( string $name ) {
		$name = sanitize_text_field( $name );
		if ( mb_strlen( $name ) < 2 ) {
			return new \WP_Error( 'vk_org_invalid_name', 'نام سازمان باید دست‌کم دو نویسه باشد.' );
		}

		if ( ! current_user_can( 'vk_manage_organization' ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'اجازه‌ی ساخت حساب سازمانی را ندارید.' );
		}

		global $wpdb;
		$user_id = get_current_user_id();
		$now     = gmdate( 'Y-m-d H:i:s' );
		$wpdb->insert(
			self::table(),
			array( 'name' => $name, 'owner_id' => $user_id, 'created_at' => $now ),
			array( '%s', '%d', '%s' )
		);
		$org_id = (int) $wpdb->insert_id;

		$wpdb->insert(
			self::members_table(),
			array( 'organization_id' => $org_id, 'user_id' => $user_id, 'role' => 'owner', 'created_at' => $now ),
			array( '%d', '%d', '%s', '%s' )
		);

		AuditLog::log(
			'organization_created',
			array( 'object_type' => 'organization', 'object_id' => $org_id )
		);

		return $org_id;
	}

	/**
	 * Add an existing user to an organization.
	 *
	 * @param int    $org_id  Organization id.
	 * @param string $email   Member email (must be a WordPress user).
	 * @param string $role    Organization role.
	 * @return true|\WP_Error
	 */
	public static function add_member( int $org_id, string $email, string $role = 'member' ) {
		$user = get_user_by( 'email', $email );
		if ( ! $user ) {
			return new \WP_Error( 'vk_org_user_not_found', 'کاربری با این رایانامه پیدا نشد.' );
		}

		return self::add_member_by_user( $org_id, (int) $user->ID, $role );
	}

	/**
	 * Add a user to an organization by id.
	 *
	 * @param int    $org_id  Organization id.
	 * @param int    $user_id User id.
	 * @param string $role    Organization role.
	 * @param bool   $audit   Write an audit entry.
	 * @return true|\WP_Error
	 */
	public static function add_member_by_user( int $org_id, int $user_id, string $role = 'member', bool $audit = true ) {
		if ( ! in_array( $role, OrgRules::roles(), true ) ) {
			return new \WP_Error( 'vk_org_invalid_role', 'نقش سازمانی نامعتبر است.' );
		}

		if ( ! get_userdata( $user_id ) ) {
			return new \WP_Error( 'vk_org_user_not_found', 'کاربر پیدا نشد.' );
		}

		global $wpdb;
		$exists = self::role_of( $org_id, $user_id );
		if ( '' !== $exists ) {
			return new \WP_Error( 'vk_org_member_exists', 'این کاربر از قبل عضو سازمان است.' );
		}

		$wpdb->insert(
			self::members_table(),
			array(
				'organization_id' => $org_id,
				'user_id'         => $user_id,
				'role'            => $role,
				'created_at'      => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%d', '%d', '%s', '%s' )
		);

		if ( $audit ) {
			AuditLog::log(
				'organization_member_added',
				array(
					'object_type' => 'organization',
					'object_id'   => $org_id,
					'meta'        => array( 'member' => $user_id, 'role' => $role ),
				)
			);
		}

		return true;
	}

	/**
	 * Change the role of a member.
	 *
	 * @param int    $org_id      Organization id.
	 * @param int    $actor_id    Acting user id.
	 * @param int    $member_id   Member user id.
	 * @param string $new_role    New organization role.
	 * @return true|\WP_Error
	 */
	public static function change_role( int $org_id, int $actor_id, int $member_id, string $new_role ) {
		$actor_role  = self::role_of( $org_id, $actor_id );
		$target_role = self::role_of( $org_id, $member_id );

		if ( '' === $target_role ) {
			return new \WP_Error( 'vk_org_member_not_found', 'این کاربر عضو سازمان نیست.' );
		}

		if ( ! OrgRules::can_change_role( $actor_role, $target_role, $actor_id === $member_id ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'اجازه‌ی تغییر نقش این عضو را ندارید.' );
		}

		if ( ! in_array( $new_role, OrgRules::roles(), true ) ) {
			return new \WP_Error( 'vk_org_invalid_role', 'نقش سازمانی نامعتبر است.' );
		}

		global $wpdb;
		$wpdb->update(
			self::members_table(),
			array( 'role' => $new_role ),
			array( 'organization_id' => $org_id, 'user_id' => $member_id ),
			array( '%s' ),
			array( '%d', '%d' )
		);

		AuditLog::log(
			'organization_member_role_changed',
			array(
				'object_type' => 'organization',
				'object_id'   => $org_id,
				'meta'        => array( 'member' => $member_id, 'role' => $new_role ),
			)
		);

		return true;
	}

	/**
	 * Remove a member from an organization.
	 *
	 * @param int $org_id    Organization id.
	 * @param int $actor_id  Acting user id.
	 * @param int $member_id Member user id.
	 * @return true|\WP_Error
	 */
	public static function remove_member( int $org_id, int $actor_id, int $member_id ) {
		$actor_role  = self::role_of( $org_id, $actor_id );
		$target_role = self::role_of( $org_id, $member_id );

		if ( '' === $target_role ) {
			return new \WP_Error( 'vk_org_member_not_found', 'این کاربر عضو سازمان نیست.' );
		}

		if ( ! OrgRules::can_remove( $actor_role, $target_role, $actor_id === $member_id ) ) {
			return new \WP_Error( 'vk_org_forbidden', 'اجازه‌ی حذف این عضو را ندارید.' );
		}

		global $wpdb;
		$wpdb->delete(
			self::members_table(),
			array( 'organization_id' => $org_id, 'user_id' => $member_id ),
			array( '%d', '%d' )
		);

		AuditLog::log(
			'organization_member_removed',
			array(
				'object_type' => 'organization',
				'object_id'   => $org_id,
				'meta'        => array( 'member' => $member_id ),
			)
		);

		return true;
	}

	/**
	 * Members of an organization.
	 *
	 * @param int $org_id Organization id.
	 * @return array<int, object>
	 */
	public static function members( int $org_id ): array {
		global $wpdb;
		$table = self::members_table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return (array) $wpdb->get_results( $wpdb->prepare( "SELECT user_id, role, created_at FROM {$table} WHERE organization_id = %d ORDER BY role ASC, id ASC", $org_id ) );
	}

	/**
	 * Update the purchase quota of an organization.
	 *
	 * @param int    $org_id  Organization id.
	 * @param float  $amount  Quota amount; 0 means unlimited.
	 * @param string $period  'monthly' or 'yearly'.
	 * @return true|\WP_Error
	 */
	public static function update_quota( int $org_id, float $amount, string $period ) {
		if ( ! in_array( $period, array( 'monthly', 'yearly' ), true ) ) {
			return new \WP_Error( 'vk_org_invalid_period', 'دوره‌ی سهمیه باید ماهانه یا سالانه باشد.' );
		}

		global $wpdb;
		$wpdb->update(
			self::table(),
			array(
				'quota_amount' => max( 0, (int) round( $amount ) ),
				'quota_period' => $period,
			),
			array( 'id' => $org_id ),
			array( '%d', '%s' ),
			array( '%d' )
		);

		AuditLog::log(
			'organization_quota_updated',
			array(
				'object_type' => 'organization',
				'object_id'   => $org_id,
				'meta'        => array( 'amount' => (int) round( $amount ), 'period' => $period ),
			)
		);

		return true;
	}

	/**
	 * Ledger rows of an organization.
	 *
	 * @param int   $org_id Organization id.
	 * @param int   $limit  Maximum rows.
	 * @return array<int, object>
	 */
	public static function purchases( int $org_id, int $limit = 100 ): array {
		global $wpdb;
		$table = self::purchases_table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE organization_id = %d ORDER BY id DESC LIMIT %d", $org_id, $limit ) );
	}

	/**
	 * Amount spent in the current quota period.
	 *
	 * @param object $org Organization row.
	 * @return float
	 */
	public static function spent_in_period( object $org ): float {
		$rows = array_map(
			static fn( object $row ): array => array(
				'amount'     => (float) $row->amount,
				'created_at' => (string) $row->created_at,
			),
			self::purchases( (int) $org->id, 500 )
		);

		return OrgRules::spent_in_period( $rows, (string) $org->quota_period, OrgRules::period_key( (string) $org->quota_period ) );
	}

	/**
	 * Record a purchase against the organization quota.
	 *
	 * Purchases attributed to an organization draw from the organization
	 * quota, never from the personal account.
	 *
	 * @param int    $org_id    Organization id.
	 * @param int    $user_id   Buyer user id (must be a member).
	 * @param float  $amount    Purchase amount.
	 * @param int    $order_id  Related WooCommerce order or 0.
	 * @param string $note      Short note.
	 * @return int|\WP_Error Ledger row id.
	 */
	public static function record_purchase( int $org_id, int $user_id, float $amount, int $order_id = 0, string $note = '' ) {
		$org = self::get( $org_id );
		if ( ! $org ) {
			return new \WP_Error( 'vk_org_not_found', 'سازمان پیدا نشد.' );
		}

		if ( '' === self::role_of( $org_id, $user_id ) ) {
			return new \WP_Error( 'vk_org_not_member', 'خرید به سازمانی نسبت داده شد که کاربر عضو آن نیست.' );
		}

		$amount = round( $amount );
		if ( $amount <= 0 ) {
			return new \WP_Error( 'vk_org_invalid_amount', 'مبلغ خرید باید بزرگ‌تر از صفر باشد.' );
		}

		$spent = self::spent_in_period( $org );
		if ( ! OrgRules::allows_purchase( (float) $org->quota_amount, $spent, $amount ) ) {
			return new \WP_Error( 'vk_org_quota_exceeded', 'این خرید از سهمیه‌ی سازمان بیرون می‌زند.' );
		}

		global $wpdb;
		$wpdb->insert(
			self::purchases_table(),
			array(
				'organization_id' => $org_id,
				'user_id'         => $user_id,
				'order_id'        => $order_id,
				'amount'          => $amount,
				'note'            => sanitize_text_field( $note ),
				'created_at'      => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%d', '%d', '%d', '%d', '%s', '%s' )
		);

		AuditLog::log(
			'organization_purchase_recorded',
			array(
				'object_type' => 'organization',
				'object_id'   => $org_id,
				'meta'        => array( 'user' => $user_id, 'order' => $order_id ),
			)
		);

		return (int) $wpdb->insert_id;
	}

	/**
	 * Quota summary for REST responses.
	 *
	 * @param object $org Organization row.
	 * @return array<string, mixed>
	 */
	public static function quota_summary( object $org ): array {
		$spent = self::spent_in_period( $org );
		$left  = OrgRules::remaining( (float) $org->quota_amount, $spent );

		return array(
			'quota_amount' => (float) $org->quota_amount,
			'period'       => (string) $org->quota_period,
			'spent'        => $spent,
			'remaining'    => $left,
			'unlimited'    => null === $left,
		);
	}

	/**
	 * Organizations the user can manage (owner or manager).
	 *
	 * @param int $user_id User id.
	 * @return int[]
	 */
	public static function manageable_ids( int $user_id ): array {
		global $wpdb;
		$table  = self::members_table();
		$orgs   = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table names.
		$rows = (array) $wpdb->get_col(
			$wpdb->prepare(
				"SELECT m.organization_id FROM {$table} m INNER JOIN {$orgs} o ON o.id = m.organization_id
				 WHERE m.user_id = %d AND m.role IN ('owner','manager')",
				$user_id
			)
		);

		return array_map( 'intval', $rows );
	}
}
