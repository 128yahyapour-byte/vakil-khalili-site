<?php
/**
 * Security module: login rate limiting, audit log viewer.
 *
 * Failed logins are counted per hashed login+IP key in a transient. After
 * five failures inside fifteen minutes the login is locked for fifteen
 * minutes; a successful login clears the counter and failures during an
 * active lockout do not extend it. Lockouts are written to the audit log.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Security;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\LoginLimiter;
use VKLegalCommerce\Core\ModuleInterface;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SecurityModule implements ModuleInterface {

	/**
	 * User-facing lockout message (also asserted by staging checks).
	 */
	public const LOCKED_MESSAGE = 'تلاش‌های ناموفق ورود بیش از حد مجاز است؛ چند دقیقه‌ی دیگر دوباره تلاش کنید.';

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'security';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'admin_menu', array( AuditLog::class, 'add_admin_page' ) );
		add_filter( 'authenticate', array( self::class, 'check_lockout' ), 30, 3 );
		add_action( 'wp_login_failed', array( self::class, 'record_failure' ), 10, 1 );
		add_action( 'wp_login', array( self::class, 'clear_attempts' ), 10, 2 );
	}

	/**
	 * Client IP address used in the limiter key.
	 *
	 * Behind a reverse proxy configure the web server to set REMOTE_ADDR from
	 * the trusted proxy header (e.g. mod_remoteip); forwarded headers are not
	 * trusted blindly because clients can spoof them.
	 *
	 * @return string
	 */
	private static function client_ip(): string {
		if ( isset( $_SERVER['REMOTE_ADDR'] ) ) {
			return sanitize_text_field( wp_unslash( (string) $_SERVER['REMOTE_ADDR'] ) );
		}

		return '0.0.0.0';
	}

	/**
	 * Effective limits (filterable per site).
	 *
	 * @return array{max: int, window: int, lockout: int}
	 */
	private static function limits(): array {
		$max     = max( 1, min( 20, (int) apply_filters( 'vk_legal_commerce_login_max_attempts', LoginLimiter::MAX_ATTEMPTS ) ) );
		$window  = max( 60, (int) apply_filters( 'vk_legal_commerce_login_window', LoginLimiter::WINDOW ) );
		$lockout = max( 60, (int) apply_filters( 'vk_legal_commerce_login_lockout', LoginLimiter::LOCKOUT ) );

		return array(
			'max'     => $max,
			'window'  => $window,
			'lockout' => $lockout,
		);
	}

	/**
	 * Transient key for a login+IP pair.
	 *
	 * @param string $login Login.
	 * @param string $ip    IP address.
	 * @return string
	 */
	private static function transient_key( string $login, string $ip ): string {
		return 'vk_lf_' . LoginLimiter::key( $login, $ip );
	}

	/**
	 * Block authentication while the login is locked out.
	 *
	 * @param mixed  $user     User or error from earlier filters.
	 * @param string $username Submitted username.
	 * @param string $password Submitted password (unused).
	 * @return mixed
	 */
	public static function check_lockout( $user, $username, $password ) {
		$login = trim( (string) $username );
		if ( '' === $login ) {
			return $user;
		}

		$limits   = self::limits();
		$attempts = get_transient( self::transient_key( $login, self::client_ip() ) );
		$attempts = is_array( $attempts ) ? $attempts : array();

		if ( LoginLimiter::is_locked( $attempts, time(), $limits['max'], $limits['window'], $limits['lockout'] ) ) {
			return new \WP_Error( 'vk_login_locked', self::LOCKED_MESSAGE, array( 'status' => 429 ) );
		}

		return $user;
	}

	/**
	 * Record a failed login attempt and log the transition into lockout.
	 *
	 * @param string $username Submitted username.
	 * @return void
	 */
	public static function record_failure( $username ): void {
		$login = trim( (string) $username );
		if ( '' === $login ) {
			return;
		}

		$limits   = self::limits();
		$key      = self::transient_key( $login, self::client_ip() );
		$attempts = get_transient( $key );
		$attempts = is_array( $attempts ) ? $attempts : array();
		$was      = LoginLimiter::is_locked( $attempts, time(), $limits['max'], $limits['window'], $limits['lockout'] );
		$updated  = LoginLimiter::record_failure( $attempts, time(), $limits['window'], $limits['max'], $limits['lockout'] );

		set_transient( $key, $updated, max( $limits['window'], $limits['lockout'] ) + $limits['window'] );

		$now_locked = LoginLimiter::is_locked( $updated, time(), $limits['max'], $limits['window'], $limits['lockout'] );
		if ( $now_locked && ! $was ) {
			AuditLog::log(
				'login_locked',
				array(
					'object_type' => 'login',
					'meta'        => array(
						'attempts' => count( $updated ),
						'lockout'  => $limits['lockout'],
						'key'      => $key,
					),
				)
			);
		}
	}

	/**
	 * Clear the counter after a successful login.
	 *
	 * @param string         $user_login Logged-in username.
	 * @param \WP_User|mixed $user       User object (unused).
	 * @return void
	 */
	public static function clear_attempts( $user_login, $user = null ): void {
		$login = trim( (string) $user_login );
		if ( '' === $login ) {
			return;
		}

		delete_transient( self::transient_key( $login, self::client_ip() ) );
	}
}
