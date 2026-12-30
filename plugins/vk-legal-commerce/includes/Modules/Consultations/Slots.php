<?php
/**
 * Available consultation slots inside the office working hours (pure).
 *
 * Working hours are given per weekday (0 = Saturday ... 6 = Friday) as a list
 * of clock ranges. Friday and recorded holidays are closed. Booked intervals
 * (any mode) block overlapping slots so one time is never sold twice.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Slots {

	/**
	 * Parse a clock value to minutes since midnight.
	 *
	 * @param string $value HH:MM.
	 * @return int|null
	 */
	public static function minutes( string $value ): ?int {
		$value = trim( Jalali::to_latin_digits( $value ) );
		if ( ! preg_match( '/^(\d{1,2}):(\d{2})$/', $value, $m ) ) {
			return null;
		}

		$hour   = (int) $m[1];
		$minute = (int) $m[2];
		if ( $hour > 23 || $minute > 59 ) {
			return null;
		}

		return $hour * 60 + $minute;
	}

	/**
	 * Whether two time intervals overlap.
	 *
	 * @param int $a_ts  Start of the first interval.
	 * @param int $a_dur Duration of the first interval in minutes.
	 * @param int $b_ts  Start of the second interval.
	 * @param int $b_dur Duration of the second interval in minutes.
	 * @return bool
	 */
	public static function overlaps( int $a_ts, int $a_dur, int $b_ts, int $b_dur ): bool {
		$a_dur = max( 1, $a_dur ) * 60;
		$b_dur = max( 1, $b_dur ) * 60;

		return $a_ts < $b_ts + $b_dur && $b_ts < $a_ts + $a_dur;
	}

	/**
	 * Free slots of one Jalali day for a session duration.
	 *
	 * @param int      $jy             Jalali year.
	 * @param int      $jm             Jalali month.
	 * @param int      $jd             Jalali day.
	 * @param int      $duration       Session duration in minutes.
	 * @param array    $working_hours  Ranges per weekday index.
	 * @param string|null $holiday_title Holiday title of the day or null.
	 * @param array    $booked         Booked intervals [ ['ts'=>int,'duration'=>int], ... ].
	 * @param int      $now_ts         Current timestamp; slots at or before it are past.
	 * @return array<int, array{time:string, ts:int, utc:string}>
	 */
	public static function day_slots(
		int $jy,
		int $jm,
		int $jd,
		int $duration,
		array $working_hours,
		?string $holiday_title,
		array $booked,
		int $now_ts
	): array {
		$duration = max( 1, $duration );
		$jdn      = Jalali::jalali_to_jdn( $jy, $jm, $jd );
		if ( null === $jdn ) {
			return array();
		}

		$weekday = Jalali::weekday_index( $jdn );

		// Friday is the weekly day off; recorded holidays are closed too.
		if ( 6 === $weekday ) {
			return array();
		}
		if ( null !== $holiday_title && '' !== $holiday_title ) {
			return array();
		}

		$ranges = isset( $working_hours[ $weekday ] ) && is_array( $working_hours[ $weekday ] ) ? $working_hours[ $weekday ] : array();
		$slots  = array();

		foreach ( $ranges as $range ) {
			if ( ! is_array( $range ) ) {
				continue;
			}
			$start = self::minutes( (string) ( $range['start'] ?? '' ) );
			$end   = self::minutes( (string) ( $range['end'] ?? '' ) );
			if ( null === $start || null === $end || $end <= $start ) {
				continue;
			}

			for ( $minute = $start; $minute + $duration <= $end; $minute += $duration ) {
				$local = Jalali::local_datetime( $jy, $jm, $jd, intdiv( $minute, 60 ), $minute % 60 );
				if ( null === $local ) {
					continue;
				}

				$ts = $local->getTimestamp();
				if ( $ts <= $now_ts ) {
					continue;
				}

				$taken = false;
				foreach ( $booked as $entry ) {
					if ( ! is_array( $entry ) ) {
						continue;
					}
					$entry_ts  = (int) ( $entry['ts'] ?? 0 );
					$entry_dur = (int) ( $entry['duration'] ?? $duration );
					if ( $entry_ts > 0 && self::overlaps( $ts, $duration, $entry_ts, $entry_dur ) ) {
						$taken = true;
						break;
					}
				}
				if ( $taken ) {
					continue;
				}

				$slots[ $ts ] = array(
					'time' => sprintf( '%02d:%02d', intdiv( $minute, 60 ), $minute % 60 ),
					'ts'   => $ts,
					'utc'  => gmdate( 'Y-m-d H:i:s', $ts ),
				);
			}
		}

		ksort( $slots );

		return array_values( $slots );
	}

	/**
	 * Consecutive days from a Jalali date with their free slots.
	 *
	 * @param int    $from_jy       First day Jalali year.
	 * @param int    $from_jm       First day Jalali month.
	 * @param int    $from_jd       First day Jalali day.
	 * @param int    $days          Number of days.
	 * @param int    $duration      Session duration in minutes.
	 * @param array  $working_hours Ranges per weekday index.
	 * @param array  $holiday_years Holiday map keyed by Jalali year.
	 * @param array  $booked        Booked intervals of the whole range.
	 * @param int    $now_ts        Current timestamp.
	 * @return array<int, array<string, mixed>>
	 */
	public static function next_days(
		int $from_jy,
		int $from_jm,
		int $from_jd,
		int $days,
		int $duration,
		array $working_hours,
		array $holiday_years,
		array $booked,
		int $now_ts
	): array {
		$from_jdn = Jalali::jalali_to_jdn( $from_jy, $from_jm, $from_jd );
		if ( null === $from_jdn ) {
			return array();
		}

		$days = max( 1, min( 60, $days ) );
		$out  = array();

		for ( $i = 0; $i < $days; $i++ ) {
			$jdn     = $from_jdn + $i;
			$jal     = Jalali::jdn_to_jalali( $jdn );
			$weekday = Jalali::weekday_index( $jdn );
			$holiday = Holidays::title( $holiday_years, $jal['jy'], $jal['jm'], $jal['jd'] );
			$ranges  = isset( $working_hours[ $weekday ] ) && is_array( $working_hours[ $weekday ] ) ? $working_hours[ $weekday ] : array();
			$closed  = ( 6 === $weekday ) || ( null !== $holiday ) || empty( $ranges );
			$slots   = $closed ? array() : self::day_slots( $jal['jy'], $jal['jm'], $jal['jd'], $duration, $working_hours, $holiday, $booked, $now_ts );

			$out[] = array(
				'date'          => sprintf( '%04d-%02d-%02d', $jal['jy'], $jal['jm'], $jal['jd'] ),
				'jy'            => $jal['jy'],
				'jm'            => $jal['jm'],
				'jd'            => $jal['jd'],
				'year'          => $jal['jy'],
				'weekday'       => Jalali::weekday_name( $weekday ),
				'weekday_index' => $weekday,
				'day_label'     => Jalali::fa_digits( (string) $jal['jd'] ),
				'month_label'   => Jalali::month_name( $jal['jm'] ),
				'year_label'    => Jalali::fa_digits( (string) $jal['jy'] ),
				'label'         => Jalali::format( $jal['jy'], $jal['jm'], $jal['jd'] ),
				'holiday'       => $holiday,
				'holiday_data'  => Holidays::has_year( $holiday_years, $jal['jy'] ),
				'closed'        => $closed,
				'slots'         => $slots,
			);
		}

		return $out;
	}
}
