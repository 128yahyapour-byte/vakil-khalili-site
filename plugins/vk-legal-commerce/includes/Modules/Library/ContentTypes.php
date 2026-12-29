<?php
/**
 * Content types for the library and academy: e-books/guides, courses and
 * lessons. All are private (public=false, show_in_rest=false) so their content
 * is only exposed by the module's entitlement-checked REST endpoints.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ContentTypes {

	const ITEM_TYPE   = 'vk_library_item';
	const COURSE_TYPE = 'vk_course';
	const LESSON_TYPE = 'vk_lesson';

	/**
	 * Labels for a private content type.
	 *
	 * @param string $singular Singular label.
	 * @param string $plural   Plural label.
	 * @return array<string, string>
	 */
	private static function labels( string $singular, string $plural ): array {
		return array(
			'name'               => $plural,
			'singular_name'      => $singular,
			'menu_name'          => $plural,
			'add_new'            => 'افزودن تازه',
			'add_new_item'       => 'افزودن ' . $singular,
			'edit_item'          => 'ویرایش ' . $singular,
			'new_item'           => $singular . ' تازه',
			'view_item'          => 'مشاهده‌ی ' . $singular,
			'search_items'       => 'جستجوی ' . $plural,
			'not_found'          => 'موردی یافت نشد',
			'not_found_in_trash' => 'موردی در زباله‌دان نیست',
		);
	}

	/**
	 * Register all library/academy post types.
	 *
	 * @return void
	 */
	public static function register(): void {
		register_post_type(
			self::ITEM_TYPE,
			array(
				'labels'              => self::labels( 'کتاب یا راهنما', 'کتابخانه‌ی دیجیتال' ),
				'public'              => false,
				'publicly_queryable'  => false,
				'show_ui'             => true,
				'show_in_menu'        => true,
				'show_in_rest'        => false,
				'supports'            => array( 'title', 'editor', 'excerpt', 'thumbnail', 'revisions' ),
				'menu_icon'           => 'dashicons-book',
				'menu_position'       => 59,
				'capability_type'     => 'post',
				'map_meta_cap'        => true,
				'rewrite'             => false,
				'query_var'           => false,
				'exclude_from_search' => true,
			)
		);

		register_post_type(
			self::COURSE_TYPE,
			array(
				'labels'              => self::labels( 'دوره‌ی آموزشی', 'آکادمی حقوقی' ),
				'public'              => false,
				'publicly_queryable'  => false,
				'show_ui'             => true,
				'show_in_menu'        => true,
				'show_in_rest'        => false,
				'supports'            => array( 'title', 'editor', 'excerpt', 'thumbnail', 'revisions' ),
				'menu_icon'           => 'dashicons-welcome-learn-more',
				'menu_position'       => 60,
				'capability_type'     => 'post',
				'map_meta_cap'        => true,
				'rewrite'             => false,
				'query_var'           => false,
				'exclude_from_search' => true,
			)
		);

		register_post_type(
			self::LESSON_TYPE,
			array(
				'labels'              => self::labels( 'درس', 'درس‌های دوره' ),
				'public'              => false,
				'publicly_queryable'  => false,
				'show_ui'             => true,
				'show_in_menu'        => true,
				'show_in_rest'        => false,
				'supports'            => array( 'title', 'editor', 'thumbnail', 'page-attributes', 'revisions' ),
				'menu_icon'           => 'dashicons-media-video',
				'menu_position'       => 61,
				'capability_type'     => 'post',
				'map_meta_cap'        => true,
				'rewrite'             => false,
				'query_var'           => false,
				'exclude_from_search' => true,
			)
		);
	}
}
