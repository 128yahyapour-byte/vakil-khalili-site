<?php
/**
 * License key rules for purchased library items and courses (pure).
 *
 * Keys are generated as VK-XXXX-XXXX-XXXX-XXXX and only their SHA-256 hash is
 * stored. Activation may bind an unbound pending key to the purchaser account,
 * while a key bound to another account never grants access.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class LicenseRules {

	const PREFIX   = 'VK';
	const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	const GROUPS   = 4;
	const GROUP_SIZE = 4;

	/**
	 * Generate a new random license key.
	 *
	 * @return string
	 */
	public static function generate_key(): string {
		$groups = array();
		for ( $g = 0; $g < self::GROUPS; $g++ ) {
			$part = '';
			for ( $i = 0; $i < self::GROUP_SIZE; $i++ ) {
				$part .= self::ALPHABET[ random_int( 0, strlen( self::ALPHABET ) - 1 ) ];
			}
			$groups[] = $part;
		}

		return self::PREFIX . '-' . implode( '-', $groups );
	}

	/**
	 * Normalize user input: uppercase alphanumerics only.
	 *
	 * @param string $key Raw key.
	 * @return string
	 */
	public static function normalize( string $key ): string {
		return (string) preg_replace( '/[^A-Z0-9]/', '', strtoupper( trim( $key ) ) );
	}

	/**
	 * Whether a key has the expected format.
	 *
	 * @param string $key Raw key.
	 * @return bool
	 */
	public static function is_valid_format( string $key ): bool {
		$normalized = self::normalize( $key );
		$length     = strlen( self::PREFIX ) + ( self::GROUPS * self::GROUP_SIZE );

		return strlen( $normalized ) === $length && str_starts_with( $normalized, self::PREFIX );
	}

	/**
	 * SHA-256 hash stored in the database.
	 *
	 * @param string $key Raw key.
	 * @return string
	 */
	public static function hash( string $key ): string {
		return hash( 'sha256', self::normalize( $key ) );
	}

	/**
	 * Masked hint safe to display next to an account.
	 *
	 * @param string $key Raw key.
	 * @return string
	 */
	public static function hint( string $key ): string {
		$normalized = self::normalize( $key );
		if ( strlen( $normalized ) < 6 ) {
			return '';
		}

		return substr( $normalized, 0, 2 ) . '-••••-' . substr( $normalized, -4 );
	}

	/**
	 * Whether a license row may be activated by this user.
	 *
	 * @param array<string, mixed>|null $license License row as array.
	 * @param int                       $user_id Viewer user id.
	 * @return bool
	 */
	public static function can_activate( ?array $license, int $user_id ): bool {
		if ( null === $license || $user_id <= 0 ) {
			return false;
		}

		$status = (string) ( $license['status'] ?? 'pending' );
		if ( ! in_array( $status, array( 'pending', 'active' ), true ) ) {
			return false;
		}

		if ( ! empty( $license['revoked_at'] ) ) {
			return false;
		}

		$bound = (int) ( $license['user_id'] ?? 0 );
		if ( $bound > 0 && $bound !== $user_id ) {
			return false;
		}

		return true;
	}

	/**
	 * Whether a license is active and belongs to this user.
	 *
	 * @param array<string, mixed>|null $license License row as array.
	 * @param int                       $user_id User id.
	 * @return bool
	 */
	public static function is_active_for( ?array $license, int $user_id ): bool {
		if ( null === $license || $user_id <= 0 ) {
			return false;
		}

		if ( 'active' !== (string) ( $license['status'] ?? '' ) ) {
			return false;
		}

		if ( ! empty( $license['revoked_at'] ) ) {
			return false;
		}

		return (int) ( $license['user_id'] ?? 0 ) === $user_id;
	}
}
