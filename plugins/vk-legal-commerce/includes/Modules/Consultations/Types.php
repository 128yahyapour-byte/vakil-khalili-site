<?php
/**
 * Consultation fields and session types (pure).
 *
 * Fees are not stored here: they are configured by the office in the plugin
 * settings and read by Config, so no price is published until the office sets
 * one.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Types {

	/**
	 * Legal fields a consultation can be booked for.
	 *
	 * @return array<string, string>
	 */
	public static function fields(): array {
		return array(
			'khanevadeh' => 'خانواده',
			'keifari'    => 'کیفری',
			'hoghoghi'   => 'حقوقی',
			'melki'      => 'ملکی',
		);
	}

	/**
	 * Session types with their duration in minutes.
	 *
	 * @return array<string, array{label:string, duration:int, description:string}>
	 */
	public static function modes(): array {
		return array(
			'phone'        => array(
				'label'       => 'تلفنی',
				'duration'    => 30,
				'description' => 'تماس صوتی در زمان مقرر؛ شماره‌ی تماس را در فرم بنویسید.',
			),
			'video'        => array(
				'label'       => 'تصویری',
				'duration'    => 45,
				'description' => 'جلسه‌ی ویدیویی آنلاین در زمان مقرر؛ هماهنگی نشانی جلسه با دفتر است.',
			),
			'text'         => array(
				'label'       => 'متنی',
				'duration'    => 30,
				'description' => 'پاسخ متنی به پرسش شما در زمان مقرر؛ شرح پرسش را کامل بنویسید.',
			),
			'organization' => array(
				'label'       => 'سازمانی',
				'duration'    => 60,
				'description' => 'جلسه‌ی مشاوره برای شرکت‌ها و سازمان‌ها با حضور نماینده‌ی قانونی.',
			),
		);
	}

	/**
	 * Label of a field id.
	 *
	 * @param string $field Field id.
	 * @return string
	 */
	public static function field_label( string $field ): string {
		$all = self::fields();

		return $all[ $field ] ?? $field;
	}

	/**
	 * Whether a field id is known.
	 *
	 * @param string $field Field id.
	 * @return bool
	 */
	public static function is_valid_field( string $field ): bool {
		return array_key_exists( $field, self::fields() );
	}

	/**
	 * Label of a session type.
	 *
	 * @param string $mode Session type id.
	 * @return string
	 */
	public static function mode_label( string $mode ): string {
		$all = self::modes();

		return $all[ $mode ]['label'] ?? $mode;
	}

	/**
	 * Duration of a session type in minutes (30 for unknown types).
	 *
	 * @param string $mode Session type id.
	 * @return int
	 */
	public static function mode_duration( string $mode ): int {
		$all = self::modes();

		return isset( $all[ $mode ] ) ? max( 1, (int) $all[ $mode ]['duration'] ) : 30;
	}

	/**
	 * Whether a session type id is known.
	 *
	 * @param string $mode Session type id.
	 * @return bool
	 */
	public static function is_valid_mode( string $mode ): bool {
		return array_key_exists( $mode, self::modes() );
	}

	/**
	 * Session types with their configured fee for public bootstrap/API output.
	 *
	 * @param array<string, int> $fees Fee per mode in site currency.
	 * @return array<string, array{label:string, duration:int, description:string, fee:int}>
	 */
	public static function catalog( array $fees ): array {
		$out = array();
		foreach ( self::modes() as $id => $mode ) {
			$out[ $id ] = array(
				'label'       => $mode['label'],
				'duration'    => (int) $mode['duration'],
				'description' => $mode['description'],
				'fee'         => max( 0, (int) ( $fees[ $id ] ?? 0 ) ),
			);
		}

		return $out;
	}
}
