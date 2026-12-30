<?php
/**
 * Official Iranian holidays used by consultation scheduling (pure).
 *
 * The data mirrors the site's local holiday file (assets/js/legal-holidays.js);
 * a year that is not listed is treated as having no recorded holidays and the
 * booking page says so. The office can replace the data through the
 * vk_legal_commerce_consultation_holidays filter.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Consultations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Holidays {

	public const UPDATED_ON = '۳۰ آذر ۱۴۰۵';
	public const SOURCE     = 'تقویم رسمی ایران';

	/**
	 * Holidays of every recorded Jalali year.
	 *
	 * @return array<int, array<int, array{month:int, day:int, title:string}>>
	 */
	public static function data(): array {
		return array(
			1405 => array(
				array( 'month' => 1, 'day' => 1, 'title' => 'جشن نوروز و عید سعید فطر' ),
				array( 'month' => 1, 'day' => 2, 'title' => 'نوروز و عید سعید فطر (روز دوم)' ),
				array( 'month' => 1, 'day' => 3, 'title' => 'نوروز' ),
				array( 'month' => 1, 'day' => 4, 'title' => 'نوروز' ),
				array( 'month' => 1, 'day' => 12, 'title' => 'روز جمهوری اسلامی ایران' ),
				array( 'month' => 1, 'day' => 13, 'title' => 'روز طبیعت' ),
				array( 'month' => 1, 'day' => 25, 'title' => 'شهادت امام جعفر صادق (ع)' ),
				array( 'month' => 3, 'day' => 6, 'title' => 'عید سعید قربان' ),
				array( 'month' => 3, 'day' => 14, 'title' => 'رحلت حضرت امام خمینی و عید سعید غدیر خم' ),
				array( 'month' => 3, 'day' => 15, 'title' => 'قیام خونین ۱۵ خرداد' ),
				array( 'month' => 4, 'day' => 3, 'title' => 'تاسوعای حسینی' ),
				array( 'month' => 4, 'day' => 4, 'title' => 'عاشورای حسینی' ),
				array( 'month' => 5, 'day' => 13, 'title' => 'اربعین حسینی' ),
				array( 'month' => 5, 'day' => 21, 'title' => 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)' ),
				array( 'month' => 5, 'day' => 22, 'title' => 'شهادت امام رضا (ع)' ),
				array( 'month' => 5, 'day' => 30, 'title' => 'شهادت امام حسن عسکری (ع)' ),
				array( 'month' => 6, 'day' => 8, 'title' => 'میلاد پیامبر اکرم (ص) و امام جعفر صادق (ع)' ),
				array( 'month' => 8, 'day' => 22, 'title' => 'شهادت حضرت فاطمه زهرا (س)' ),
				array( 'month' => 10, 'day' => 2, 'title' => 'میلاد امیرالمؤمنین علی (ع) و روز پدر' ),
				array( 'month' => 10, 'day' => 16, 'title' => 'مبعث پیامبر اکرم (ص)' ),
				array( 'month' => 11, 'day' => 4, 'title' => 'میلاد حضرت مهدی (عج) و جشن نیمه شعبان' ),
				array( 'month' => 11, 'day' => 22, 'title' => 'پیروزی انقلاب اسلامی' ),
				array( 'month' => 12, 'day' => 9, 'title' => 'شهادت امیرالمؤمنین علی (ع)' ),
				array( 'month' => 12, 'day' => 19, 'title' => 'عید سعید فطر' ),
				array( 'month' => 12, 'day' => 20, 'title' => 'عید سعید فطر (روز دوم)' ),
				array( 'month' => 12, 'day' => 29, 'title' => 'روز ملی شدن صنعت نفت' ),
			),
		);
	}

	/**
	 * Title of the holiday on a Jalali date, or null.
	 *
	 * @param array<int, mixed> $years Holiday map keyed by Jalali year.
	 * @param int               $jy    Jalali year.
	 * @param int               $jm    Jalali month.
	 * @param int               $jd    Jalali day.
	 * @return string|null
	 */
	public static function title( array $years, int $jy, int $jm, int $jd ): ?string {
		if ( ! isset( $years[ $jy ] ) || ! is_array( $years[ $jy ] ) ) {
			return null;
		}

		foreach ( $years[ $jy ] as $item ) {
			if ( ! is_array( $item ) ) {
				continue;
			}
			if ( (int) ( $item['month'] ?? 0 ) === $jm && (int) ( $item['day'] ?? 0 ) === $jd ) {
				return '' !== (string) ( $item['title'] ?? '' ) ? (string) $item['title'] : 'تعطیل رسمی';
			}
		}

		return null;
	}

	/**
	 * Whether the holiday data of a year is recorded.
	 *
	 * @param array<int, mixed> $years Holiday map keyed by Jalali year.
	 * @param int               $jy    Jalali year.
	 * @return bool
	 */
	public static function has_year( array $years, int $jy ): bool {
		return isset( $years[ $jy ] ) && is_array( $years[ $jy ] );
	}
}
