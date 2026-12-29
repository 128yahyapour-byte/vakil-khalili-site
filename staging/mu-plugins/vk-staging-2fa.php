<?php
/**
 * Plugin Name: VK Staging Two-Factor
 * Description: ورود دو مرحله‌ای (TOTP) برای حساب‌های مدیر در محیط Staging — بدون کلید در مخزن.
 * Version: 1.0.0
 * Requires PHP: 8.2
 *
 * @package VKStaging
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * TOTP (RFC 6238) implementation and login enforcement for administrators.
 */
class VK_Staging_TwoFactor {

	public const META_SECRET    = '_vk_staging_2fa_secret';
	public const META_LAST_STEP = '_vk_staging_2fa_last_step';
	public const PERIOD         = 30;
	public const DIGITS         = 6;

	/**
	 * Generate a new Base32 TOTP secret.
	 *
	 * @return string
	 */
	public static function generate_secret(): string {
		return self::base32_encode( random_bytes( 20 ) );
	}

	/**
	 * Current code for a secret, or for the given timestamp.
	 *
	 * @param string   $secret Base32 secret.
	 * @param int|null $time   Unix timestamp (defaults to now).
	 * @return string
	 */
	public static function code( string $secret, ?int $time = null ): string {
		$time = $time ?? time();

		return self::code_for_step( $secret, intdiv( $time, self::PERIOD ) );
	}

	/**
	 * Code for a specific TOTP time step.
	 *
	 * @param string $secret Base32 secret.
	 * @param int    $step   Time step.
	 * @return string
	 */
	private static function code_for_step( string $secret, int $step ): string {
		$key = self::base32_decode( $secret );
		if ( '' === $key ) {
			return '';
		}

		$counter = pack( 'N2', intdiv( $step, 4294967296 ), $step % 4294967296 );
		$hash    = hash_hmac( 'sha1', $counter, $key, true );
		$offset  = ord( $hash[19] ) & 0x0f;
		$value   = ( ( ord( $hash[ $offset ] ) & 0x7f ) << 24 )
			| ( ( ord( $hash[ $offset + 1 ] ) & 0xff ) << 16 )
			| ( ( ord( $hash[ $offset + 2 ] ) & 0xff ) << 8 )
			| ( ord( $hash[ $offset + 3 ] ) & 0xff );

		return str_pad( (string) ( $value % ( 10 ** self::DIGITS ) ), self::DIGITS, '0', STR_PAD_LEFT );
	}

	/**
	 * Current code for a user.
	 *
	 * @param int      $user_id User ID.
	 * @param int|null $time    Unix timestamp (defaults to now).
	 * @return string
	 */
	public static function code_for_user( int $user_id, ?int $time = null ): string {
		$secret = (string) get_user_meta( $user_id, self::META_SECRET, true );
		if ( '' === $secret ) {
			return '';
		}

		return self::code( $secret, $time );
	}

	/**
	 * Verify a submitted code for a user (window ±1 step, no replay).
	 *
	 * @param int      $user_id User ID.
	 * @param string   $code    Submitted code.
	 * @param int|null $time    Unix timestamp (defaults to now).
	 * @return bool
	 */
	public static function verify( int $user_id, string $code, ?int $time = null ): bool {
		$code = preg_replace( '/\D/', '', $code );
		if ( ! is_string( $code ) || strlen( $code ) !== self::DIGITS ) {
			return false;
		}

		$secret = (string) get_user_meta( $user_id, self::META_SECRET, true );
		if ( '' === $secret ) {
			return false;
		}

		$time = $time ?? time();
		$step = intdiv( $time, self::PERIOD );
		$last = (int) get_user_meta( $user_id, self::META_LAST_STEP, true );

		for ( $offset = -1; $offset <= 1; $offset++ ) {
			$candidate = $step + $offset;
			if ( $candidate <= $last ) {
				continue;
			}
			if ( hash_equals( self::code_for_step( $secret, $candidate ), $code ) ) {
				update_user_meta( $user_id, self::META_LAST_STEP, $candidate );
				return true;
			}
		}

		return false;
	}

	/**
	 * otpauth URI for authenticator apps.
	 *
	 * @param WP_User $user   User.
	 * @param string  $issuer Issuer label.
	 * @return string
	 */
	public static function provisioning_uri( WP_User $user, string $issuer = 'Vakil Staging' ): string {
		$secret = (string) get_user_meta( $user->ID, self::META_SECRET, true );
		$label  = rawurlencode( $issuer . ':' . $user->user_login );

		return 'otpauth://totp/' . $label . '?secret=' . rawurlencode( $secret )
			. '&issuer=' . rawurlencode( $issuer )
			. '&algorithm=SHA1&digits=' . self::DIGITS . '&period=' . self::PERIOD;
	}

	/**
	 * Base32 encode.
	 *
	 * @param string $bytes Raw bytes.
	 * @return string
	 */
	private static function base32_encode( string $bytes ): string {
		$alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
		$out      = '';
		$buffer   = 0;
		$bits     = 0;

		for ( $i = 0; $i < strlen( $bytes ); $i++ ) {
			$buffer = ( $buffer << 8 ) | ord( $bytes[ $i ] );
			$bits  += 8;
			while ( $bits >= 5 ) {
				$bits -= 5;
				$out  .= $alphabet[ ( $buffer >> $bits ) & 31 ];
			}
		}

		if ( $bits > 0 ) {
			$out .= $alphabet[ ( $buffer << ( 5 - $bits ) ) & 31 ];
		}

		return $out;
	}

	/**
	 * Base32 decode.
	 *
	 * @param string $secret Base32 secret.
	 * @return string
	 */
	private static function base32_decode( string $secret ): string {
		$alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
		$clean    = strtoupper( preg_replace( '/[^A-Z2-7]/i', '', $secret ) );
		$bits     = '';

		for ( $i = 0; $i < strlen( $clean ); $i++ ) {
			$position = strpos( $alphabet, $clean[ $i ] );
			if ( false === $position ) {
				continue;
			}
			$bits .= str_pad( decbin( $position ), 5, '0', STR_PAD_LEFT );
		}

		$bytes = '';
		for ( $i = 0; $i + 8 <= strlen( $bits ); $i += 8 ) {
			$bytes .= chr( (int) bindec( substr( $bits, $i, 8 ) ) );
		}

		return $bytes;
	}
}

/**
 * Add the code field to the login form.
 */
add_action(
	'login_form',
	static function () {
		echo '<p><label for="vk_2fa_code">کد تأیید دو مرحله‌ای (۶ رقم)</label>';
		echo '<input type="text" name="vk_2fa_code" id="vk_2fa_code" class="input" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" /></p>';
	}
);

/**
 * Require a valid TOTP code for administrator logins.
 */
add_filter(
	'authenticate',
	static function ( $user, $username, $password ) {
		if ( ! $user instanceof WP_User ) {
			return $user;
		}
		if ( ! user_can( $user, 'manage_options' ) ) {
			return $user;
		}

		$secret = (string) get_user_meta( $user->ID, VK_Staging_TwoFactor::META_SECRET, true );
		if ( '' === $secret ) {
			return new WP_Error( 'vk_2fa_not_enrolled', '<strong>خطا:</strong> کلید دو مرحله‌ای این حساب مدیر تنظیم نشده است.' );
		}

		$code = isset( $_POST['vk_2fa_code'] ) ? sanitize_text_field( wp_unslash( $_POST['vk_2fa_code'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing -- core login form handles nonce.
		if ( ! VK_Staging_TwoFactor::verify( $user->ID, $code ) ) {
			return new WP_Error( 'vk_2fa_invalid', '<strong>خطا:</strong> کد تأیید دو مرحله‌ای نادرست یا خالی است.' );
		}

		return $user;
	},
	50,
	3
);
