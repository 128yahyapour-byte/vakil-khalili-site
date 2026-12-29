<?php
/**
 * Pure organization rules: member roles and purchase quota math.
 *
 * Kept framework-free so tests can run without WordPress.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class OrgRules {

	/**
	 * Allowed roles inside an organization.
	 *
	 * @return string[]
	 */
	public static function roles(): array {
		return array( 'owner', 'manager', 'member' );
	}

	/**
	 * Whether the member role may manage members and quota.
	 *
	 * @param string $role Organization role.
	 * @return bool
	 */
	public static function can_manage( string $role ): bool {
		return 'owner' === $role || 'manager' === $role;
	}

	/**
	 * Whether $actor_role may change the role of a member with $target_role.
	 *
	 * Rules: only owner may touch owners; managers may only change plain
	 * members; nobody changes their own role from here.
	 *
	 * @param string $actor_role  Role of the acting member.
	 * @param string $target_role Current role of the target member.
	 * @param bool   $is_self     Whether the target member is the actor.
	 * @return bool
	 */
	public static function can_change_role( string $actor_role, string $target_role, bool $is_self ): bool {
		if ( $is_self ) {
			return false;
		}

		if ( ! in_array( $target_role, self::roles(), true ) ) {
			return false;
		}

		if ( 'owner' === $target_role ) {
			return 'owner' === $actor_role;
		}

		return self::can_manage( $actor_role );
	}

	/**
	 * Whether $actor_role may remove the member with $target_role.
	 *
	 * Owners are permanent; they can only be removed by deactivating the
	 * organization itself (out of scope here).
	 *
	 * @param string $actor_role  Role of the acting member.
	 * @param string $target_role Current role of the target member.
	 * @param bool   $is_self     Whether the target member is the actor.
	 * @return bool
	 */
	public static function can_remove( string $actor_role, string $target_role, bool $is_self ): bool {
		if ( $is_self || 'owner' === $target_role ) {
			return false;
		}

		return self::can_manage( $actor_role );
	}

	/**
	 * Sum of purchases inside the current quota period.
	 *
	 * @param array<int, array{amount: float|int, created_at: string}> $purchases  Ledger rows (UTC timestamps).
	 * @param string                                                   $period     'monthly' or 'yearly'.
	 * @param string                                                   $period_key Period prefix, e.g. 2026-12 or 2026.
	 * @return float
	 */
	public static function spent_in_period( array $purchases, string $period, string $period_key ): float {
		$spent = 0.0;
		foreach ( $purchases as $row ) {
			$created = (string) ( $row['created_at'] ?? '' );
			if ( '' !== $period_key && str_starts_with( $created, $period_key ) ) {
				$spent += (float) ( $row['amount'] ?? 0 );
			}
		}

		return $spent;
	}

	/**
	 * Remaining quota; negative quota means unlimited (returns null).
	 *
	 * @param float|int $quota_amount Configured quota; 0 or less means unlimited.
	 * @param float     $spent        Amount already spent in the period.
	 * @return float|null Null when unlimited.
	 */
	public static function remaining( float|int $quota_amount, float $spent ): ?float {
		if ( $quota_amount <= 0 ) {
			return null;
		}

		return max( 0.0, (float) $quota_amount - $spent );
	}

	/**
	 * Whether a purchase of $amount fits in the quota.
	 *
	 * @param float|int $quota_amount Configured quota; 0 or less means unlimited.
	 * @param float     $spent        Amount already spent in the period.
	 * @param float     $amount       Requested purchase amount.
	 * @return bool
	 */
	public static function allows_purchase( float|int $quota_amount, float $spent, float $amount ): bool {
		$left = self::remaining( $quota_amount, $spent );
		if ( null === $left ) {
			return true;
		}

		return $amount <= $left;
	}

	/**
	 * Period key (UTC) for the given period type.
	 *
	 * @param string $period 'monthly' or 'yearly'.
	 * @return string
	 */
	public static function period_key( string $period ): string {
		if ( 'yearly' === $period ) {
			return gmdate( 'Y' );
		}

		return gmdate( 'Y-m' );
	}
}
