<?php
/**
 * Unique contract document codes (pure, framework-free).
 *
 * Format: VKC-<year>-<6 chars> using an unambiguous alphabet.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class DocumentCode {

	const PREFIX   = 'VKC';
	const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	const LENGTH   = 6;
	const MAX_TRIES = 25;

	/**
	 * Generate a unique document code.
	 *
	 * @param int                $year     Four digit year.
	 * @param callable|null      $is_taken Callback receiving a code, true when already used.
	 * @param callable|null      $bytes    Random byte callback (tests); receives the byte count.
	 * @return string
	 */
	public static function generate( int $year, ?callable $is_taken = null, ?callable $bytes = null ): string {
		$code = self::random_code( $year, $bytes );

		for ( $try = 0; $try < self::MAX_TRIES; $try++ ) {
			$candidate = 0 === $try ? $code : self::random_code( $year, $bytes );
			if ( null === $is_taken || ! $is_taken( $candidate ) ) {
				return $candidate;
			}
			$code = $candidate;
		}

		return $code;
	}

	/**
	 * Build one random code without checking uniqueness.
	 *
	 * @param int           $year  Four digit year.
	 * @param callable|null $bytes Random byte callback (tests).
	 * @return string
	 */
	public static function random_code( int $year, ?callable $bytes = null ): string {
		$year = $year > 0 ? $year : (int) gmdate( 'Y' );
		$raw  = null !== $bytes ? (string) $bytes( self::LENGTH ) : random_bytes( self::LENGTH );
		$size = strlen( $raw );
		$len  = strlen( self::ALPHABET );
		$out  = '';

		for ( $i = 0; $i < self::LENGTH; $i++ ) {
			$byte = $i < $size ? ord( $raw[ $i ] ) : 0;
			$out .= self::ALPHABET[ $byte % $len ];
		}

		return sprintf( '%s-%04d-%s', self::PREFIX, $year, $out );
	}

	/**
	 * Whether a string is a well-formed document code.
	 *
	 * @param string $code Code.
	 * @return bool
	 */
	public static function is_valid( string $code ): bool {
		return 1 === preg_match( '/^VKC-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{' . self::LENGTH . '}$/', $code );
	}

	/**
	 * Normalize user-entered code.
	 *
	 * @param string $code Code.
	 * @return string
	 */
	public static function normalize( string $code ): string {
		return strtoupper( trim( $code ) );
	}
}
