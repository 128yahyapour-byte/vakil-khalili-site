<?php
/**
 * Custom post types for the LegalTech platform.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PostTypes {

	/**
	 * Build a standard labels array.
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
	 * Register the legal knowledge repository item post type.
	 *
	 * @return void
	 */
	public static function register_repo_item(): void {
		register_post_type(
			'vk_repo_item',
			array(
				'labels'          => self::labels( 'آیتم مخزن دانش', 'مخزن دانش حقوقی' ),
				'public'          => false,
				'show_ui'         => true,
				'show_in_menu'    => true,
				'show_in_rest'    => true,
				'supports'        => array( 'title', 'editor', 'excerpt', 'revisions' ),
				'menu_icon'       => 'dashicons-book-alt',
				'menu_position'   => 56,
				'capability_type' => 'post',
				'map_meta_cap'    => true,
				'rewrite'         => false,
				'query_var'       => false,
			)
		);
	}

	/**
	 * Register contract template post type.
	 *
	 * @return void
	 */
	public static function register_contract_template(): void {
		register_post_type(
			'vk_contract_template',
			array(
				'labels'          => self::labels( 'قالب قرارداد', 'قالب‌های قرارداد' ),
				'public'          => false,
				'show_ui'         => true,
				'show_in_menu'    => true,
				'show_in_rest'    => true,
				'supports'        => array( 'title', 'editor', 'revisions' ),
				'menu_icon'       => 'dashicons-media-text',
				'menu_position'   => 57,
				'capability_type' => 'post',
				'map_meta_cap'    => true,
				'rewrite'         => false,
				'query_var'       => false,
			)
		);
	}

	/**
	 * Register private contract drafts created by clients.
	 *
	 * @return void
	 */
	public static function register_contract_draft(): void {
		register_post_type(
			'vk_contract_draft',
			array(
				'labels'          => self::labels( 'پیش‌نویس قرارداد', 'پیش‌نویس‌های قرارداد' ),
				'public'          => false,
				'show_ui'         => true,
				'show_in_menu'    => true,
				'show_in_rest'    => false,
				'supports'        => array( 'title', 'editor', 'revisions' ),
				'menu_icon'       => 'dashicons-edit-page',
				'menu_position'   => 58,
				'capability_type' => 'post',
				'map_meta_cap'    => true,
				'rewrite'         => false,
				'query_var'       => false,
			)
		);
	}
}
