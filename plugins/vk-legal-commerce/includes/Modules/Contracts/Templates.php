<?php
/**
 * Contract templates: repository over the vk_contract_template post type.
 *
 * Templates are defined and edited in the WordPress admin panel; the JSON
 * definition lives in post meta and every save is validated by
 * TemplateSchema before it is stored.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

use VKLegalCommerce\Core\AuditLog;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Templates {

	const POST_TYPE = 'vk_contract_template';
	const META_KEY  = '_vk_contract_definition';
	const ERROR_KEY = '_vk_contract_definition_error';

	/**
	 * Normalized definition of a template.
	 *
	 * @param int $template_id Template post id.
	 * @return array<string, mixed>
	 */
	public static function definition( int $template_id ): array {
		$raw  = get_post_meta( $template_id, self::META_KEY, true );
		$data = is_string( $raw ) && '' !== trim( $raw ) ? json_decode( $raw, true ) : array();

		return TemplateSchema::normalize_definition( is_array( $data ) ? $data : array() );
	}

	/**
	 * Raw JSON definition exactly as stored (for the admin editor).
	 *
	 * @param int $template_id Template post id.
	 * @return string
	 */
	public static function raw_definition( int $template_id ): string {
		$raw = get_post_meta( $template_id, self::META_KEY, true );

		return is_string( $raw ) ? $raw : '';
	}

	/**
	 * Sample definition as pretty JSON for the admin editor.
	 *
	 * @return string
	 */
	public static function sample_json(): string {
		return (string) wp_json_encode( TemplateSchema::sample_definition(), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES );
	}

	/**
	 * Validate and store a definition JSON string.
	 *
	 * @param int    $template_id Template post id.
	 * @param string $json        Raw JSON from the admin editor.
	 * @return true|\WP_Error
	 */
	public static function save_definition( int $template_id, string $json ) {
		$decoded = json_decode( $json, true );
		if ( ! is_array( $decoded ) ) {
			return new \WP_Error( 'vk_contract_json', 'متن قالب باید یک شیء JSON معتبر باشد.', array( 'status' => 400 ) );
		}

		$errors = TemplateSchema::validate_definition( $decoded );
		if ( ! empty( $errors ) ) {
			return new \WP_Error( 'vk_contract_definition', implode( ' ', $errors ), array( 'status' => 400, 'errors' => $errors ) );
		}

		$normalized = TemplateSchema::normalize_definition( $decoded );
		update_post_meta( $template_id, self::META_KEY, wp_json_encode( $normalized, JSON_UNESCAPED_UNICODE ) );
		delete_post_meta( $template_id, self::ERROR_KEY );

		AuditLog::log(
			'contract_template_saved',
			array(
				'object_type' => 'contract_template',
				'object_id'   => $template_id,
				'meta'        => array(
					'fields'  => count( $normalized['fields'] ),
					'clauses' => count( $normalized['clauses'] ),
				),
			)
		);

		return true;
	}

	/**
	 * Template payload regardless of post status (used by existing drafts).
	 *
	 * @param int $template_id Template post id.
	 * @return array<string, mixed>|null
	 */
	public static function get_any( int $template_id ): ?array {
		$post = get_post( $template_id );
		if ( ! $post || self::POST_TYPE !== $post->post_type ) {
			return null;
		}

		return self::payload( $post );
	}

	/**
	 * Published template payload.
	 *
	 * @param int $template_id Template post id.
	 * @return array<string, mixed>|null
	 */
	public static function get_published( int $template_id ): ?array {
		$post = get_post( $template_id );
		if ( ! $post || self::POST_TYPE !== $post->post_type || 'publish' !== $post->post_status ) {
			return null;
		}

		return self::payload( $post );
	}

	/**
	 * All published templates for the builder panel.
	 *
	 * @param int $limit Maximum rows.
	 * @return array<int, array<string, mixed>>
	 */
	public static function list_published( int $limit = 100 ): array {
		$query = new \WP_Query(
			array(
				'post_type'      => self::POST_TYPE,
				'post_status'    => 'publish',
				'posts_per_page' => $limit,
				'orderby'        => 'title',
				'order'          => 'ASC',
				'no_found_rows'  => true,
			)
		);

		$items = array();
		foreach ( $query->posts as $post ) {
			$items[] = self::payload( $post );
		}

		return $items;
	}

	/**
	 * Build the public payload of one template.
	 *
	 * @param \WP_Post $post Template post.
	 * @return array<string, mixed>
	 */
	private static function payload( \WP_Post $post ): array {
		$id         = (int) $post->ID;
		$definition = self::definition( $id );

		return array(
			'id'          => $id,
			'title'       => get_the_title( $post ),
			'slug'        => (string) $post->post_name,
			'description' => (string) $definition['description'],
			'definition'  => $definition,
			'updated_at'  => (string) $post->post_modified_gmt,
		);
	}
}
