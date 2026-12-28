<?php
/**
 * Import normalized catalog JSON into vk_repo_item drafts.
 *
 * Usage: wp vk import-catalog <path-to-catalog.json> [--update]
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class CatalogImporter {

	/**
	 * WP-CLI command callback.
	 *
	 * @param array<int, string>   $args       Positional arguments.
	 * @param array<string, mixed> $assoc_args Flags.
	 * @return void
	 */
	public static function import( array $args, array $assoc_args ): void {
		if ( ! class_exists( '\WP_CLI' ) ) {
			return;
		}

		$file = isset( $args[0] ) ? (string) $args[0] : '';
		if ( '' === $file ) {
			$default = dirname( untrailingslashit( VK_LEGAL_COMMERCE_DIR ), 2 ) . '/data/legal/repository/catalog.json';
			$file    = $default;
		}

		if ( ! is_readable( $file ) ) {
			\WP_CLI::error( 'فایل کاتالوگ پیدا نشد: ' . $file );
			return;
		}

		$raw  = file_get_contents( $file );
		$data = json_decode( (string) $raw, true );

		if ( ! is_array( $data ) ) {
			\WP_CLI::error( 'ساختار JSON کاتالوگ نامعتبر است.' );
			return;
		}

		$update  = ! empty( $assoc_args['update'] );
		$created = 0;
		$updated = 0;
		$skipped = 0;

		foreach ( $data as $item ) {
			if ( ! is_array( $item ) || empty( $item['id'] ) || empty( $item['title'] ) ) {
				$skipped++;
				continue;
			}

			$repository_id = sanitize_key( (string) $item['id'] );
			$existing      = get_posts(
				array(
					'post_type'      => 'vk_repo_item',
					'post_status'    => 'any',
					'posts_per_page' => 1,
					'fields'         => 'ids',
					'meta_key'       => '_vk_repository_id',
					'meta_value'     => $repository_id,
					'no_found_rows'  => true,
				)
			);

			$meta = self::meta_for( $item );

			if ( ! empty( $existing ) ) {
				if ( ! $update ) {
					$skipped++;
					continue;
				}

				$post_id = (int) $existing[0];
				$result  = wp_update_post(
					array(
						'ID'           => $post_id,
						'post_title'   => sanitize_text_field( (string) $item['title'] ),
						'post_excerpt' => isset( $item['description'] ) && is_string( $item['description'] ) ? sanitize_textarea_field( $item['description'] ) : '',
					),
					true
				);

				if ( is_wp_error( $result ) ) {
					\WP_CLI::warning( $repository_id . ': ' . $result->get_error_message() );
					$skipped++;
					continue;
				}

				foreach ( $meta as $key => $value ) {
					update_post_meta( $post_id, $key, $value );
				}
				$updated++;
				continue;
			}

			$postarr = array(
				'post_type'   => 'vk_repo_item',
				'post_status' => 'draft',
				'post_title'  => sanitize_text_field( (string) $item['title'] ),
				'post_content' => '',
				'post_excerpt' => isset( $item['description'] ) && is_string( $item['description'] ) ? sanitize_textarea_field( $item['description'] ) : '',
				'meta_input'  => $meta,
			);

			$post_id = wp_insert_post( $postarr, true );
			if ( is_wp_error( $post_id ) ) {
				\WP_CLI::warning( $repository_id . ': ' . $post_id->get_error_message() );
				$skipped++;
				continue;
			}

			$created++;
		}

		AuditLog::log(
			'catalog_imported',
			array(
				'meta' => array(
					'created' => $created,
					'updated' => $updated,
					'skipped' => $skipped,
				),
			)
		);

		\WP_CLI::success(
			sprintf(
				'ایمپورت کاتالوگ پایان یافت: ساخته‌شده %d، به‌روزشده %d، ردشده %d. همه‌ی آیتم‌ها پیش‌نویس هستند.',
				$created,
				$updated,
				$skipped
			)
		);
	}

	/**
	 * Map catalog JSON fields to post meta.
	 *
	 * @param array<string, mixed> $item Catalog item.
	 * @return array<string, string>
	 */
	private static function meta_for( array $item ): array {
		$source   = isset( $item['source'] ) && is_array( $item['source'] ) ? $item['source'] : array();
		$approval = isset( $item['expertApproval'] ) && is_array( $item['expertApproval'] ) ? $item['expertApproval'] : array();

		return array(
			'_vk_repository_id'    => sanitize_key( (string) ( $item['id'] ?? '' ) ),
			'_vk_product_type'     => sanitize_key( (string) ( $item['productType'] ?? '' ) ),
			'_vk_category'         => sanitize_key( (string) ( $item['category'] ?? '' ) ),
			'_vk_group'            => sanitize_key( (string) ( $item['group'] ?? '' ) ),
			'_vk_legal_field'      => sanitize_key( (string) ( $item['legalField'] ?? '' ) ),
			'_vk_status'           => sanitize_key( (string) ( $item['status'] ?? 'discovered' ) ),
			'_vk_source_url'       => isset( $source['url'] ) ? esc_url_raw( (string) $source['url'] ) : '',
			'_vk_copyright_status' => sanitize_key( (string) ( $item['copyrightStatus'] ?? 'unknown' ) ),
			'_vk_expert_status'    => sanitize_key( (string) ( $approval['status'] ?? 'not_reviewed' ) ),
			'_vk_version'          => sanitize_text_field( (string) ( $item['version'] ?? '0.1.0' ) ),
			'_vk_last_reviewed_at' => isset( $item['lastReviewedAt'] ) ? sanitize_text_field( (string) $item['lastReviewedAt'] ) : '',
		);
	}
}
