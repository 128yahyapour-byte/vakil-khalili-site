<?php
/**
 * Login attempt rate limiting (pure algorithm, framework-free).
 *
 * The Security module stores the attempt timestamps in a transient keyed by a
 * hashed login+IP pair; this class decides when a login is locked, for how
 * long, and prevents new failures from extending an active lockout.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class LoginLimiter {

	public const MAX_ATTEMPTS = 5;
	public const WINDOW       = 900;
	public const LOCKOUT      = 900;

	/**
	 * Deterministic, non-reversible key for a login and client IP.
	 *
	 * The raw username is never used as a transient/option key.
	 *
	 * @param string $login Login name or email entered in the form.
	 * @param string $ip    Client IP address.
	 * @return string 32 hex chars.
	 */
	public static function key( string $login, string $ip ): string {
		$normalized = strtolower( trim( $login ) ) . '|' . trim( $ip );

		return substr( hash_hmac( 'sha256', $normalized, 'vk-legal-commerce-login-limiter' ), 0, 32 );
	}

	/**
	 * Numeric, sorted list of attempt timestamps (optionally capped to now).
	 *
	 * @param array<int|string, mixed> $attempts Raw attempts.
	 * @param int|null                 $now      Upper bound (null keeps future values).
	 * @return int[]
	 */
	private static function sorted( array $attempts, ?int $now = null ): array {
		$clean = array();
		foreach ( $attempts as $attempt ) {
			if ( ! is_numeric( $attempt ) ) {
				continue;
			}
			$timestamp = (int) $attempt;
			if ( null === $now || $timestamp <= $now ) {
				$clean[] = $timestamp;
			}
		}
		sort( $clean );

		return $clean;
	}

	/**
	 * Keep only attempts inside the sliding window.
	 *
	 * @param array<int|string, mixed> $attempts Unix timestamps.
	 * @param int                      $now      Current timestamp.
	 * @param int                      $window   Window seconds.
	 * @return int[] Sorted timestamps.
	 */
	public static function normalize( array $attempts, int $now, int $window = self::WINDOW ): array {
		$window = max( 1, $window );
		$min    = $now - $window;

		return array_values(
			array_filter(
				self::sorted( $attempts, $now ),
				static function ( int $timestamp ) use ( $min ): bool {
					return $timestamp >= $min;
				}
			)
		);
	}

	/**
	 * Whether the login is currently locked.
	 *
	 * A lockout triggers when the last $max failures happened inside the
	 * sliding window, and lasts a full $lockout period after the last failure.
	 *
	 * @param array<int|string, mixed> $attempts Failure timestamps.
	 * @param int                      $now      Current timestamp.
	 * @param int                      $max      Failures needed to lock.
	 * @param int                      $window   Sliding window seconds.
	 * @param int                      $lockout  Lockout seconds after the last failure.
	 * @return bool
	 */
	public static function is_locked(
		array $attempts,
		int $now,
		int $max = self::MAX_ATTEMPTS,
		int $window = self::WINDOW,
		int $lockout = self::LOCKOUT
	): bool {
		$max     = max( 1, $max );
		$window  = max( 1, $window );
		$lockout = max( 1, $lockout );
		$sorted  = self::sorted( $attempts, $now );

		if ( count( $sorted ) < $max ) {
			return false;
		}

		$tail = array_slice( $sorted, -1 * $max );
		$last = (int) max( $tail );
		$from = (int) min( $tail );

		if ( ( $last - $from ) > $window ) {
			return false;
		}

		return $now < $last + $lockout;
	}

	/**
	 * Seconds remaining in the active lockout (0 when not locked).
	 *
	 * @param array<int|string, mixed> $attempts Failure timestamps.
	 * @param int                      $now      Current timestamp.
	 * @param int                      $max      Failures needed to lock.
	 * @param int                      $window   Sliding window seconds.
	 * @param int                      $lockout  Lockout seconds after the last failure.
	 * @return int
	 */
	public static function remaining(
		array $attempts,
		int $now,
		int $max = self::MAX_ATTEMPTS,
		int $window = self::WINDOW,
		int $lockout = self::LOCKOUT
	): int {
		if ( ! self::is_locked( $attempts, $now, $max, $window, $lockout ) ) {
			return 0;
		}

		$sorted = self::sorted( $attempts, $now );
		$tail   = array_slice( $sorted, -1 * max( 1, $max ) );
		$last   = (int) max( $tail );

		return max( 0, $last + max( 1, $lockout ) - $now );
	}

	/**
	 * Record a failed attempt. While locked the lockout is not extended.
	 *
	 * The returned list keeps at most $max timestamps, so state stays small.
	 *
	 * @param array<int|string, mixed> $attempts Failure timestamps.
	 * @param int                      $now      Current timestamp.
	 * @param int                      $window   Sliding window seconds.
	 * @param int                      $max      Failures needed to lock.
	 * @param int                      $lockout  Lockout seconds after the last failure.
	 * @return int[] Updated attempt timestamps.
	 */
	public static function record_failure(
		array $attempts,
		int $now,
		int $window = self::WINDOW,
		int $max = self::MAX_ATTEMPTS,
		int $lockout = self::LOCKOUT
	): array {
		$max    = max( 1, $max );
		$sorted = self::sorted( $attempts, $now );

		if ( self::is_locked( $sorted, $now, $max, $window, $lockout ) ) {
			return array_values( array_slice( $sorted, -1 * $max ) );
		}

		$sorted[] = $now;
		sort( $sorted );

		return array_values( array_slice( $sorted, -1 * $max ) );
	}
}
