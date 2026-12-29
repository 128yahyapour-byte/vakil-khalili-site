<?php
/**
 * Signed, time-limited URL parameters (pure, framework-free).
 *
 * A link carries its payload (file id, user id), an expiry timestamp and an
 * HMAC of the sorted payload. verify() rejects tampered, expired or
 * wrong-secret links. Kept free of WordPress calls so it can be tested with
 * plain PHP in CI.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class SignedUrl {

	/**
	 * Sign params and return them with expires and sig added.
	 *
	 * @param array<string, string|int> $params Params to sign.
	 * @param int                       $ttl    Lifetime in seconds.
	 * @param string                    $secret Signing secret.
	 * @param int|null                  $now    Current timestamp (tests).
	 * @return array<string, string>
	 */
	public static function sign( array $params, int $ttl, string $secret, ?int $now = null ): array {
		$now    = $now ?? time();
		$params = array_map( 'strval', $params );
		unset( $params['sig'] );
		$params['expires'] = (string) ( $now + max( 1, $ttl ) );
		ksort( $params );
		$params['sig'] = hash_hmac( 'sha256', self::payload( $params ), $secret );

		return $params;
	}

	/**
	 * Verify a signed parameter set.
	 *
	 * @param array<string, string|int> $params Params including expires and sig.
	 * @param string                    $secret Signing secret.
	 * @param int|null                  $now    Current timestamp (tests).
	 * @return bool
	 */
	public static function verify( array $params, string $secret, ?int $now = null ): bool {
		$now = $now ?? time();

		$sig = isset( $params['sig'] ) ? (string) $params['sig'] : '';
		if ( '' === $sig ) {
			return false;
		}

		$expires = isset( $params['expires'] ) ? (int) $params['expires'] : 0;
		if ( $expires <= $now ) {
			return false;
		}

		$check = array_map( 'strval', $params );
		unset( $check['sig'] );
		ksort( $check );

		$expected = hash_hmac( 'sha256', self::payload( $check ), $secret );

		return hash_equals( $expected, $sig );
	}

	/**
	 * Canonical payload of key=value pairs joined by "&".
	 *
	 * @param array<string, string> $params Sorted params without sig.
	 * @return string
	 */
	private static function payload( array $params ): string {
		$parts = array();
		foreach ( $params as $key => $value ) {
			if ( 'sig' === $key ) {
				continue;
			}
			$parts[] = $key . '=' . $value;
		}

		return implode( '&', $parts );
	}
}
