<?php
/**
 * Legal service catalog offered for order.
 *
 * Each service is either "fixed" (has a known price) or "estimate" (the price
 * is entered by the office after reviewing the request). Prices stay empty by
 * default so no unverified price is published; the office sets them through
 * the vk_legal_commerce_services filter or the estimate step.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Catalog {

	/**
	 * Default services.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function defaults(): array {
		return array(
			'doc-review'      => array(
				'id'            => 'doc-review',
				'title'         => 'بررسی سند و اظهارنظر حقوقی',
				'mode'          => 'estimate',
				'price'         => 0,
				'delivery_days' => 5,
				'description'   => 'مطالعه‌ی سند، ثبت نکته‌های حقوقی و ارائه‌ی نظر کارشناسی؛ مبلغ پس از مطالعه برآورد می‌شود.',
			),
			'petition'        => array(
				'id'            => 'petition',
				'title'         => 'تنظیم دادخواست، اظهارنامه یا لایحه',
				'mode'          => 'estimate',
				'price'         => 0,
				'delivery_days' => 4,
				'description'   => 'تنظیم متن دادخواست یا لایحه بر پایه‌ی مدارک و شرح شما؛ خروجی برای تأیید و امضا آماده می‌شود.',
			),
			'contract-review' => array(
				'id'            => 'contract-review',
				'title'         => 'بررسی و اصلاح قرارداد',
				'mode'          => 'estimate',
				'price'         => 0,
				'delivery_days' => 5,
				'description'   => 'بررسی قرارداد از نظر تعهدات، خطرها و شروط مبهم و پیشنهاد اصلاح متن.',
			),
			'legal-opinion'   => array(
				'id'            => 'legal-opinion',
				'title'         => 'اظهارنظر و مشاوره‌ی مکتوب',
				'mode'          => 'estimate',
				'price'         => 0,
				'delivery_days' => 6,
				'description'   => 'پاسخ مکتوب حقوقی به پرسش شما با بررسی اسناد پیوست.',
			),
		);
	}

	/**
	 * All services after the filter, normalized by id.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function all(): array {
		$services = apply_filters( 'vk_legal_commerce_services', self::defaults() );
		if ( ! is_array( $services ) ) {
			$services = self::defaults();
		}

		$out = array();
		foreach ( $services as $key => $service ) {
			if ( ! is_array( $service ) || empty( $service['title'] ) ) {
				continue;
			}

			$id            = (string) ( $service['id'] ?? $key );
			$mode          = isset( $service['mode'] ) && 'fixed' === $service['mode'] ? 'fixed' : 'estimate';
			$out[ $id ] = array(
				'id'            => $id,
				'title'         => sanitize_text_field( (string) $service['title'] ),
				'mode'          => $mode,
				'price'         => isset( $service['price'] ) ? absint( $service['price'] ) : 0,
				'delivery_days' => isset( $service['delivery_days'] ) ? absint( $service['delivery_days'] ) : 5,
				'description'   => isset( $service['description'] ) ? sanitize_textarea_field( (string) $service['description'] ) : '',
			);
		}

		return $out;
	}

	/**
	 * One service by id.
	 *
	 * @param string $id Service id.
	 * @return array<string, mixed>|null
	 */
	public static function get( string $id ): ?array {
		$all = self::all();

		return $all[ $id ] ?? null;
	}
}
