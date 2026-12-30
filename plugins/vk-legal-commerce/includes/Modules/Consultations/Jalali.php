<?php
/**
 * Jalali (Shamsi) calendar helpers for consultation scheduling (pure).
 *
 * Kept free of WordPress calls so the scheduling rules can be tested with
 * plain PHP in CI. All office times are interpreted in Asia/Tehran.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Jalali {

	public const TIMEZONE = 'Asia/Tehran';

	/**
	 * Break points of the Iranian calendar in the jalaali algorithm.
	 */
	private const BREAKS = array(
		-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262,
		2324, 2394, 2456, 3178,
	);

	private const WEEKDAYS = array( 'شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه' );

	private const MONTHS = array(
		'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
		'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
	);

	/**
	 * Convert Persian and Arabic digits to Latin digits.
	 *
	 * @param string $text Input text.
	 * @return string
	 */
	public static function to_latin_digits( string $text ): string {
		return strtr(
			$text,
			array(
				'۰' => '0',
				'۱' => '1',
				'۲' => '2',
				'۳' => '3',
				'۴' => '4',
				'۵' => '5',
				'۶' => '6',
				'۷' => '7',
				'۸' => '8',
				'۹' => '9',
				'٠' => '0',
				'١' => '1',
				'٢' => '2',
				'٣' => '3',
				'٤' => '4',
				'٥' => '5',
				'٦' => '6',
				'٧' => '7',
				'٨' => '8',
				'٩' => '9',
			)
		);
	}

	/**
	 * Convert Latin digits to Persian digits.
	 *
	 * @param string $text Input text.
	 * @return string
	 */
	public static function fa_digits( string $text ): string {
		return strtr(
			$text,
			array(
				'0' => '۰',
				'1' => '۱',
				'2' => '۲',
				'3' => '۳',
				'4' => '۴',
				'5' => '۵',
				'6' => '۶',
				'7' => '۷',
				'8' => '۸',
				'9' => '۹',
			)
		);
	}

	/**
	 * Truncating integer division (same sign rules as the calendar algorithm).
	 *
	 * @param int $a Dividend.
	 * @param int $b Divisor.
	 * @return int
	 */
	private static function div( int $a, int $b ): int {
		return intdiv( $a, $b );
	}

	/**
	 * Remainder with the sign of the dividend.
	 *
	 * @param int $a Dividend.
	 * @param int $b Divisor.
	 * @return int
	 */
	private static function mod( int $a, int $b ): int {
		return $a - intdiv( $a, $b ) * $b;
	}

	/**
	 * Jalali calendar data of one year.
	 *
	 * @param int $jy Jalali year.
	 * @return array{leap:int, gy:int, march:int}|null
	 */
	public static function jal_cal( int $jy ): ?array {
		$bl    = count( self::BREAKS );
		$gy    = $jy + 621;
		$leap_j = -14;
		$jp    = self::BREAKS[0];
		$jump  = 0;

		if ( $jy < $jp || $jy >= self::BREAKS[ $bl - 1 ] ) {
			return null;
		}

		for ( $i = 1; $i < $bl; $i++ ) {
			$jm   = self::BREAKS[ $i ];
			$jump = $jm - $jp;
			if ( $jy < $jm ) {
				break;
			}
			$leap_j += self::div( $jump, 33 ) * 8 + self::div( self::mod( $jump, 33 ), 4 );
			$jp      = $jm;
		}

		$n       = $jy - $jp;
		$leap_j += self::div( $n, 33 ) * 8 + self::div( self::mod( $n, 33 ) + 3, 4 );
		if ( 4 === self::mod( $jump, 33 ) && 4 === $jump - $n ) {
			$leap_j += 1;
		}

		$leap_g = self::div( $gy, 4 ) - self::div( ( self::div( $gy, 100 ) + 1 ) * 3, 4 ) - 150;
		$march  = 20 + $leap_j - $leap_g;

		if ( $jump - $n < 6 ) {
			$n = $n - $jump + self::div( $jump + 4, 33 ) * 33;
		}

		$leap = self::mod( self::mod( $n + 1, 33 ) - 1, 4 );
		if ( -1 === $leap ) {
			$leap = 4;
		}

		return array( 'leap' => $leap, 'gy' => $gy, 'march' => $march );
	}

	/**
	 * Julian day number of a Gregorian date.
	 *
	 * @param int $gy Gregorian year.
	 * @param int $gm Gregorian month.
	 * @param int $gd Gregorian day.
	 * @return int
	 */
	public static function g2d( int $gy, int $gm, int $gd ): int {
		$d = self::div( ( $gy + self::div( $gm - 8, 6 ) + 100100 ) * 1461, 4 )
			+ self::div( 153 * self::mod( $gm + 9, 12 ) + 2, 5 )
			+ $gd - 34840408;

		return $d - self::div( self::div( $gy + 100100 + self::div( $gm - 8, 6 ), 100 ) * 3, 4 ) + 752;
	}

	/**
	 * Gregorian date of a Julian day number.
	 *
	 * @param int $jdn Julian day number.
	 * @return array{gy:int, gm:int, gd:int}
	 */
	public static function d2g( int $jdn ): array {
		$j = 4 * $jdn + 139361631;
		$j = $j + self::div( self::div( 4 * $jdn + 183187720, 146097 ) * 3, 4 ) * 4 - 3908;
		$i = self::div( self::mod( $j, 1461 ), 4 ) * 5 + 308;

		return array(
			'gy' => self::div( $j, 1461 ) - 100100 + self::div( 8 - ( self::mod( self::div( $i, 153 ), 12 ) + 1 ), 6 ),
			'gm' => self::mod( self::div( $i, 153 ), 12 ) + 1,
			'gd' => self::div( self::mod( $i, 153 ), 5 ) + 1,
		);
	}

	/**
	 * Julian day number of a Jalali date.
	 *
	 * @param int $jy Jalali year.
	 * @param int $jm Jalali month.
	 * @param int $jd Jalali day.
	 * @return int|null
	 */
	public static function jalali_to_jdn( int $jy, int $jm, int $jd ): ?int {
		$cal = self::jal_cal( $jy );
		if ( null === $cal ) {
			return null;
		}

		return self::g2d( $cal['gy'], 3, $cal['march'] ) + ( $jm - 1 ) * 31 - self::div( $jm, 7 ) * ( $jm - 7 ) + $jd - 1;
	}

	/**
	 * Jalali date of a Julian day number.
	 *
	 * @param int $jdn Julian day number.
	 * @return array{jy:int, jm:int, jd:int}
	 */
	public static function jdn_to_jalali( int $jdn ): array {
		$g   = self::d2g( $jdn );
		$jy  = $g['gy'] - 621;
		$start = self::jalali_to_jdn( $jy, 1, 1 );

		while ( null !== $start && $start > $jdn ) {
			$jy--;
			$start = self::jalali_to_jdn( $jy, 1, 1 );
		}

		$next = self::jalali_to_jdn( $jy + 1, 1, 1 );
		while ( null !== $next && $next <= $jdn ) {
			$jy++;
			$start = $next;
			$next  = self::jalali_to_jdn( $jy + 1, 1, 1 );
		}

		$jm = 1;
		while ( $jm < 12 && self::jalali_to_jdn( $jy, $jm + 1, 1 ) <= $jdn ) {
			$jm++;
		}

		$first = (int) self::jalali_to_jdn( $jy, $jm, 1 );

		return array(
			'jy' => $jy,
			'jm' => $jm,
			'jd' => $jdn - $first + 1,
		);
	}

	/**
	 * Gregorian date of a Jalali date.
	 *
	 * @param int $jy Jalali year.
	 * @param int $jm Jalali month.
	 * @param int $jd Jalali day.
	 * @return array{gy:int, gm:int, gd:int}|null
	 */
	public static function to_gregorian( int $jy, int $jm, int $jd ): ?array {
		$jdn = self::jalali_to_jdn( $jy, $jm, $jd );

		return null === $jdn ? null : self::d2g( $jdn );
	}

	/**
	 * Number of days of a Jalali month.
	 *
	 * @param int $jy Jalali year.
	 * @param int $jm Jalali month.
	 * @return int
	 */
	public static function month_days( int $jy, int $jm ): int {
		if ( $jm <= 6 ) {
			return 31;
		}
		if ( $jm <= 11 ) {
			return 30;
		}

		$cal = self::jal_cal( $jy );

		return ( null !== $cal && 0 === $cal['leap'] ) ? 30 : 29;
	}

	/**
	 * Weekday column of a Julian day number (0 = Saturday ... 6 = Friday).
	 *
	 * @param int $jdn Julian day number.
	 * @return int
	 */
	public static function weekday_index( int $jdn ): int {
		return self::mod( $jdn + 2, 7 );
	}

	/**
	 * Persian weekday name.
	 *
	 * @param int $index Weekday index 0..6.
	 * @return string
	 */
	public static function weekday_name( int $index ): string {
		return self::WEEKDAYS[ $index ] ?? '';
	}

	/**
	 * Persian month name.
	 *
	 * @param int $month Jalali month 1..12.
	 * @return string
	 */
	public static function month_name( int $month ): string {
		return self::MONTHS[ $month - 1 ] ?? '';
	}

	/**
	 * Parse a Jalali date string (۱۴۰۵/۱۰/۱۲ or 1405-10-12).
	 *
	 * @param string $value Raw date.
	 * @return array{jy:int, jm:int, jd:int}|null
	 */
	public static function parse( string $value ): ?array {
		$value = trim( self::to_latin_digits( $value ) );
		if ( ! preg_match( '/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/', $value, $m ) ) {
			return null;
		}

		$jy = (int) $m[1];
		$jm = (int) $m[2];
		$jd = (int) $m[3];

		if ( null === self::jal_cal( $jy ) || $jm < 1 || $jm > 12 ) {
			return null;
		}

		if ( $jd < 1 || $jd > self::month_days( $jy, $jm ) ) {
			return null;
		}

		return array( 'jy' => $jy, 'jm' => $jm, 'jd' => $jd );
	}

	/**
	 * Format a Jalali date in Persian digits.
	 *
	 * @param int  $jy           Jalali year.
	 * @param int  $jm           Jalali month.
	 * @param int  $jd           Jalali day.
	 * @param bool $with_weekday Include the weekday name.
	 * @return string
	 */
	public static function format( int $jy, int $jm, int $jd, bool $with_weekday = true ): string {
		$parts = array();
		$jdn   = self::jalali_to_jdn( $jy, $jm, $jd );

		if ( $with_weekday && null !== $jdn ) {
			$parts[] = self::weekday_name( self::weekday_index( $jdn ) );
		}

		$parts[] = self::fa_digits( (string) $jd ) . ' ' . self::month_name( $jm ) . ' ' . self::fa_digits( (string) $jy );

		return implode( ' ', $parts );
	}

	/**
	 * Today in the office timezone.
	 *
	 * @param int|null $timestamp Unix timestamp (tests pass a fixed time).
	 * @return array{jy:int, jm:int, jd:int}
	 */
	public static function today( ?int $timestamp = null ): array {
		$ts = $timestamp ?? time();
		$g  = ( new \DateTimeImmutable( '@' . $ts ) )->setTimezone( new \DateTimeZone( self::TIMEZONE ) );

		return self::jdn_to_jalali( self::g2d( (int) $g->format( 'Y' ), (int) $g->format( 'n' ), (int) $g->format( 'j' ) ) );
	}

	/**
	 * Local (Tehran) datetime of a Jalali date and clock time.
	 *
	 * @param int $jy    Jalali year.
	 * @param int $jm    Jalali month.
	 * @param int $jd    Jalali day.
	 * @param int $hour  Hour 0..23.
	 * @param int $minute Minute 0..59.
	 * @return \DateTimeImmutable|null
	 */
	public static function local_datetime( int $jy, int $jm, int $jd, int $hour, int $minute ): ?\DateTimeImmutable {
		$day = self::to_gregorian( $jy, $jm, $jd );
		if ( null === $day ) {
			return null;
		}

		$tz = new \DateTimeZone( self::TIMEZONE );
		$dt = \DateTimeImmutable::createFromFormat(
			'!Y-n-j G:i',
			sprintf( '%d-%d-%d %d:%02d', $day['gy'], $day['gm'], $day['gd'], $hour, $minute ),
			$tz
		);

		return false === $dt ? null : $dt;
	}

	/**
	 * Convert a stored UTC datetime to the office timezone.
	 *
	 * @param string $utc UTC datetime (Y-m-d H:i:s).
	 * @return \DateTimeImmutable|null
	 */
	public static function utc_to_local( string $utc ): ?\DateTimeImmutable {
		try {
			$dt = new \DateTimeImmutable( $utc, new \DateTimeZone( 'UTC' ) );
		} catch ( \Exception $e ) {
			return null;
		}

		return $dt->setTimezone( new \DateTimeZone( self::TIMEZONE ) );
	}

	/**
	 * Format a stored UTC datetime in Jalali with weekday and time.
	 *
	 * @param string $utc UTC datetime (Y-m-d H:i:s).
	 * @return string
	 */
	public static function format_utc( string $utc ): string {
		$local = self::utc_to_local( $utc );
		if ( null === $local ) {
			return $utc;
		}

		$jdn = self::g2d( (int) $local->format( 'Y' ), (int) $local->format( 'n' ), (int) $local->format( 'j' ) );
		$jal = self::jdn_to_jalali( $jdn );

		return self::weekday_name( self::weekday_index( $jdn ) ) . ' ' .
			self::fa_digits( (string) $jal['jd'] ) . ' ' . self::month_name( $jal['jm'] ) . ' ' .
			self::fa_digits( (string) $jal['jy'] ) . ' ساعت ' . self::fa_digits( $local->format( 'H:i' ) );
	}
}
