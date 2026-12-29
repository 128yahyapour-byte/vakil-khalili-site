<?php
/**
 * WooCommerce bridge: link products to library items/courses, issue licenses
 * on paid orders and revoke them on refund/cancel.
 *
 * WooCommerce is optional; every method guards its existence so the plugin
 * stays healthy when the shop is not installed.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

use VKLegalCommerce\Core\AuditLog;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class WooCommerceBridge {

	const PRODUCT_LIBRARY_META = '_vk_library_item_id';
	const PRODUCT_COURSE_META  = '_vk_course_id';

	/**
	 * Register WooCommerce hooks.
	 *
	 * @return void
	 */
	public static function register(): void {
		add_action( 'woocommerce_product_options_general_product_data', array( self::class, 'product_fields' ) );
		add_action( 'woocommerce_process_product_meta', array( self::class, 'save_product_fields' ) );

		foreach ( array( 'processing', 'completed' ) as $status ) {
			add_action( 'woocommerce_order_status_' . $status, array( self::class, 'grant_order' ) );
		}
		foreach ( array( 'refunded', 'cancelled' ) as $status ) {
			add_action( 'woocommerce_order_status_' . $status, array( self::class, 'revoke_order' ) );
		}
	}

	/**
	 * Select fields on the product general tab.
	 *
	 * @return void
	 */
	public static function product_fields(): void {
		$items = get_posts(
			array(
				'post_type'      => ContentTypes::ITEM_TYPE,
				'post_status'    => array( 'publish', 'draft', 'private' ),
				'posts_per_page' => 200,
				'orderby'        => 'title',
				'order'          => 'ASC',
			)
		);
		$courses = get_posts(
			array(
				'post_type'      => ContentTypes::COURSE_TYPE,
				'post_status'    => array( 'publish', 'draft', 'private' ),
				'posts_per_page' => 200,
				'orderby'        => 'title',
				'order'          => 'ASC',
			)
		);

		global $post;
		$current_item   = $post ? (int) get_post_meta( (int) $post->ID, self::PRODUCT_LIBRARY_META, true ) : 0;
		$current_course = $post ? (int) get_post_meta( (int) $post->ID, self::PRODUCT_COURSE_META, true ) : 0;

		echo '<div class="options_group">';
		wp_nonce_field( 'vk_library_product', 'vk_library_product_nonce' );
		echo '<p class="form-field"><label for="vk_library_item_id">کتاب یا راهنمای کتابخانه</label>';
		echo '<select id="vk_library_item_id" name="vk_library_item_id"><option value="0">— بدون اتصال —</option>';
		foreach ( $items as $item ) {
			echo '<option value="' . esc_attr( (string) $item->ID ) . '"' . selected( $current_item, (int) $item->ID, false ) . '>' . esc_html( get_the_title( $item ) ) . '</option>';
		}
		echo '</select><span class="description">با پرداخت سفارش، لایسنس این کتاب برای خریدار صادر می‌شود.</span></p>';
		echo '<p class="form-field"><label for="vk_course_id">دوره‌ی آکادمی</label>';
		echo '<select id="vk_course_id" name="vk_course_id"><option value="0">— بدون اتصال —</option>';
		foreach ( $courses as $course ) {
			echo '<option value="' . esc_attr( (string) $course->ID ) . '"' . selected( $current_course, (int) $course->ID, false ) . '>' . esc_html( get_the_title( $course ) ) . '</option>';
		}
		echo '</select><span class="description">با پرداخت سفارش، دسترسی آکادمی و ثبت‌نام دوره برای خریدار صادر می‌شود.</span></p>';
		echo '</div>';
	}

	/**
	 * Save product links.
	 *
	 * @param int $post_id Product id.
	 * @return void
	 */
	public static function save_product_fields( int $post_id ): void {
		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return;
		}

		$nonce = isset( $_POST['vk_library_product_nonce'] ) ? sanitize_text_field( wp_unslash( (string) $_POST['vk_library_product_nonce'] ) ) : '';
		if ( '' === $nonce || ! wp_verify_nonce( $nonce, 'vk_library_product' ) ) {
			return;
		}

		foreach ( array(
			self::PRODUCT_LIBRARY_META => 'vk_library_item_id',
			self::PRODUCT_COURSE_META  => 'vk_course_id',
		) as $key => $field ) {
			$value = isset( $_POST[ $field ] ) ? absint( wp_unslash( $_POST[ $field ] ) ) : 0;
			if ( $value > 0 ) {
				update_post_meta( $post_id, $key, $value );
			} else {
				delete_post_meta( $post_id, $key );
			}
		}
	}

	/**
	 * Grant licenses/entitlements when an order is paid.
	 *
	 * @param int $order_id WooCommerce order id.
	 * @return void
	 */
	public static function grant_order( int $order_id ): void {
		if ( ! function_exists( 'wc_get_order' ) ) {
			return;
		}

		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			return;
		}

		$user_id = (int) $order->get_customer_id();
		$keys    = $order->get_meta( '_vk_license_keys' );
		$keys    = is_array( $keys ) ? $keys : array();
		$changed = false;

		foreach ( $order->get_items() as $item ) {
			$product_id = 0;
			if ( is_object( $item ) && method_exists( $item, 'get_product_id' ) ) {
				$product_id = (int) $item->get_product_id();
			}
			if ( $product_id <= 0 ) {
				continue;
			}

			$pairs = array(
				'library_item' => (int) get_post_meta( $product_id, self::PRODUCT_LIBRARY_META, true ),
				'course'       => (int) get_post_meta( $product_id, self::PRODUCT_COURSE_META, true ),
			);

			foreach ( $pairs as $item_type => $item_id ) {
				if ( $item_id <= 0 ) {
					continue;
				}

				$existing = Licenses::for_order_item( $order_id, $item_type, $item_id );
				if ( $existing ) {
					if ( $user_id > 0 && LicenseRules::can_activate( $existing, $user_id ) && ! Entitlements::has_access( $user_id, $item_type, $item_id ) ) {
						Entitlements::grant(
							$user_id,
							$item_type,
							$item_id,
							array(
								'order_id'   => $order_id,
								'license_id' => (int) $existing['id'],
								'source'     => 'purchase',
							)
						);
					}
					continue;
				}

				$license = Licenses::create( $user_id, $item_type, $item_id, $order_id, $product_id );
				if ( is_wp_error( $license ) ) {
					continue;
				}

				$keys[]  = array(
					'type' => $item_type,
					'item' => $item_id,
					'id'   => (int) $license['id'],
					'key'  => (string) $license['key'],
				);
				$changed = true;

				if ( $user_id > 0 ) {
					$activated = Licenses::activate_key( (string) $license['key'], $user_id );
					if ( is_wp_error( $activated ) ) {
						AuditLog::log(
							'library_license_auto_activate_failed',
							array(
								'object_type' => 'license',
								'object_id'   => (int) $license['id'],
							)
						);
					}
				}

				$order->add_order_note(
					sprintf(
						'کد فعال‌سازی %s (#%d): %s',
						'course' === $item_type ? 'دوره' : 'کتابخانه',
						$item_id,
						(string) $license['key']
					)
				);
			}
		}

		if ( $changed ) {
			$order->update_meta_data( '_vk_license_keys', $keys );
			$order->save();
		}
	}

	/**
	 * Revoke library/academy access when an order is refunded or cancelled.
	 *
	 * @param int $order_id WooCommerce order id.
	 * @return void
	 */
	public static function revoke_order( int $order_id ): void {
		Entitlements::revoke_for_order( $order_id );
	}
}
