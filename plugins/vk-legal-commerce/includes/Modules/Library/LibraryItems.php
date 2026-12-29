<?php
/**
 * Library item repository over vk_library_item posts.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LibraryItems {

	const KIND_EBOOK = 'ebook';
	const KIND_GUIDE = 'guide';

	/**
	 * Allowed kinds and labels.
	 *
	 * @return array<string, string>
	 */
	public static function kinds(): array {
		return array(
			self::KIND_EBOOK => 'کتاب الکترونیکی',
			self::KIND_GUIDE => 'راهنمای حقوقی',
		);
	}

	/**
	 * Item kind from meta.
	 *
	 * @param int $item_id Item post id.
	 * @return string
	 */
	public static function kind( int $item_id ): string {
		$kind = (string) get_post_meta( $item_id, '_vk_item_kind', true );

		return isset( self::kinds()[ $kind ] ) ? $kind : self::KIND_EBOOK;
	}

	/**
	 * Relative path of the downloadable private file (inside PrivateFiles dir).
	 *
	 * @param int $item_id Item id.
	 * @return string
	 */
	public static function file_path( int $item_id ): string {
		return trim( (string) get_post_meta( $item_id, '_vk_library_file', true ) );
	}

	/**
	 * Version string.
	 *
	 * @param int $item_id Item id.
	 * @return string
	 */
	public static function version( int $item_id ): string {
		$version = trim( (string) get_post_meta( $item_id, '_vk_library_version', true ) );

		return '' !== $version ? $version : '0.1.0';
	}

	/**
	 * Published item payload for entitled readers (includes full content).
	 *
	 * @param int $item_id Item id.
	 * @return array<string, mixed>|null
	 */
	public static function get_published( int $item_id ): ?array {
		$post = get_post( $item_id );
		if ( ! $post || ContentTypes::ITEM_TYPE !== $post->post_type || 'publish' !== $post->post_status ) {
			return null;
		}

		return array(
			'id'           => $item_id,
			'title'        => get_the_title( $post ),
			'kind'         => self::kind( $item_id ),
			'kind_label'   => self::kinds()[ self::kind( $item_id ) ],
			'summary'      => wp_strip_all_tags( (string) get_the_excerpt( $post ) ),
			'content'      => wp_kses_post( (string) $post->post_content ),
			'version'      => self::version( $item_id ),
			'updated_at'   => (string) $post->post_modified_gmt,
			'downloadable' => '' !== self::file_path( $item_id ),
		);
	}

	/**
	 * Published catalog without protected content (title and public summary only).
	 *
	 * @param int $limit Maximum rows.
	 * @return array<int, array<string, mixed>>
	 */
	public static function list_published( int $limit = 100 ): array {
		$query = new \WP_Query(
			array(
				'post_type'      => ContentTypes::ITEM_TYPE,
				'post_status'    => 'publish',
				'posts_per_page' => $limit,
				'orderby'        => 'title',
				'order'          => 'ASC',
				'no_found_rows'  => true,
			)
		);

		$items = array();
		foreach ( $query->posts as $post ) {
			$items[] = array(
				'id'         => (int) $post->ID,
				'title'      => get_the_title( $post ),
				'kind'       => self::kind( (int) $post->ID ),
				'kind_label' => self::kinds()[ self::kind( (int) $post->ID ) ],
				'summary'    => wp_strip_all_tags( (string) get_the_excerpt( $post ) ),
			);
		}

		return $items;
	}

	/**
	 * Published catalog including whether the current user owns each item.
	 *
	 * @param int $user_id Viewer id (0 for guests).
	 * @return array<int, array<string, mixed>>
	 */
	public static function catalog_for( int $user_id ): array {
		$items = self::list_published();
		foreach ( $items as $index => $item ) {
			$items[ $index ]['owned'] = $user_id > 0 && Entitlements::has_access( $user_id, 'library_item', (int) $item['id'] );
		}

		return $items;
	}
}
