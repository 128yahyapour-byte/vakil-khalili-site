<?php
/**
 * Repository module: legal knowledge repository CPT, catalog API and importer.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Repository;

use VKLegalCommerce\Core\CatalogImporter;
use VKLegalCommerce\Core\ModuleInterface;
use VKLegalCommerce\Core\PostTypes;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class RepositoryModule implements ModuleInterface {

	/**
	 * Module id.
	 *
	 * @return string
	 */
	public function id(): string {
		return 'repository';
	}

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'init', array( PostTypes::class, 'register_repo_item' ) );
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );

		if ( defined( 'WP_CLI' ) && WP_CLI ) {
			\WP_CLI::add_command( 'vk import-catalog', array( CatalogImporter::class, 'import' ) );
		}
	}

	/**
	 * Register catalog REST route.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		register_rest_route(
			'vk/v1',
			'/catalog',
			array(
				'methods'             => \WP_REST_Server::READABLE,
				'callback'            => array( $this, 'catalog' ),
				'permission_callback' => '__return_true',
				'args'                => array(
					'page'         => array(
						'type'              => 'integer',
						'default'           => 1,
						'minimum'           => 1,
						'sanitize_callback' => 'absint',
					),
					'per_page'     => array(
						'type'              => 'integer',
						'default'           => 20,
						'minimum'           => 1,
						'maximum'           => 50,
						'sanitize_callback' => 'absint',
					),
					'search'       => array(
						'type'              => 'string',
						'default'           => '',
						'sanitize_callback' => 'sanitize_text_field',
					),
					'product_type' => array(
						'type'              => 'string',
						'default'           => '',
						'sanitize_callback' => 'sanitize_key',
					),
					'category'     => array(
						'type'              => 'string',
						'default'           => '',
						'sanitize_callback' => 'sanitize_key',
					),
				),
			)
		);
	}

	/**
	 * List published repository items.
	 *
	 * @param \WP_REST_Request $request REST request.
	 * @return \WP_REST_Response
	 */
	public function catalog( \WP_REST_Request $request ): \WP_REST_Response {
		$page         = max( 1, (int) $request->get_param( 'page' ) );
		$per_page     = min( 50, max( 1, (int) $request->get_param( 'per_page' ) ) );
		$search       = (string) $request->get_param( 'search' );
		$product_type = (string) $request->get_param( 'product_type' );
		$category     = (string) $request->get_param( 'category' );

		$meta_query = array();
		if ( '' !== $product_type ) {
			$meta_query[] = array(
				'key'   => '_vk_product_type',
				'value' => $product_type,
			);
		}
		if ( '' !== $category ) {
			$meta_query[] = array(
				'key'   => '_vk_category',
				'value' => $category,
			);
		}

		$args = array(
			'post_type'           => 'vk_repo_item',
			'post_status'         => 'publish',
			'posts_per_page'      => $per_page,
			'paged'               => $page,
			's'                   => $search,
			'orderby'             => 'title',
			'order'               => 'ASC',
			'ignore_sticky_posts' => true,
		);

		if ( ! empty( $meta_query ) ) {
			$args['meta_query'] = $meta_query; // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query
		}

		$query = new \WP_Query( $args );
		$items = array();

		foreach ( $query->posts as $post ) {
			$post_id = (int) $post->ID;
			$items[] = array(
				'id'               => $post_id,
				'repository_id'    => (string) get_post_meta( $post_id, '_vk_repository_id', true ),
				'title'            => get_the_title( $post ),
				'summary'          => wp_strip_all_tags( get_the_excerpt( $post ) ),
				'product_type'     => (string) get_post_meta( $post_id, '_vk_product_type', true ),
				'category'         => (string) get_post_meta( $post_id, '_vk_category', true ),
				'group'            => (string) get_post_meta( $post_id, '_vk_group', true ),
				'legal_field'      => (string) get_post_meta( $post_id, '_vk_legal_field', true ),
				'status'           => (string) get_post_meta( $post_id, '_vk_status', true ),
				'source_url'       => (string) get_post_meta( $post_id, '_vk_source_url', true ),
				'last_reviewed_at' => (string) get_post_meta( $post_id, '_vk_last_reviewed_at', true ),
				'version'          => (string) get_post_meta( $post_id, '_vk_version', true ),
			);
		}

		return rest_ensure_response(
			array(
				'items'    => $items,
				'total'    => (int) $query->found_posts,
				'page'     => $page,
				'per_page' => $per_page,
			)
		);
	}
}
