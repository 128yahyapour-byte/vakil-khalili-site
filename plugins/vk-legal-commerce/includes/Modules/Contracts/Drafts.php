<?php
/**
 * Contract drafts: private client documents built from templates, with
 * versioning and history, unique document codes and the review order record.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

use VKLegalCommerce\Core\AuditLog;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Drafts {

	const POST_TYPE    = 'vk_contract_draft';
	const MAX_VERSIONS = 50;

	const META_TEMPLATE = '_vk_contract_template_id';
	const META_CODE     = '_vk_contract_code';
	const META_VALUES   = '_vk_contract_values';
	const META_VERSIONS = '_vk_contract_versions';
	const META_VERSION  = '_vk_contract_version';
	const META_REVIEW   = '_vk_contract_review';
	const META_STATUS   = '_vk_contract_status';

	/**
	 * Draft post row.
	 *
	 * @param int $draft_id Draft post id.
	 * @return \WP_Post|null
	 */
	public static function post( int $draft_id ): ?\WP_Post {
		$post = get_post( $draft_id );
		if ( ! $post || self::POST_TYPE !== $post->post_type ) {
			return null;
		}

		return $post;
	}

	/**
	 * Status labels of a draft.
	 *
	 * @return array<string, string>
	 */
	public static function status_labels(): array {
		return array(
			'draft'          => 'پیش‌نویس',
			'review_ordered' => 'در انتظار پرداخت بازبینی',
			'review_paid'    => 'پرداخت‌شده — در انتظار کارشناس',
			'reviewed'       => 'بازبینی‌شده',
		);
	}

	/**
	 * Label of a draft status.
	 *
	 * @param string $status Status key.
	 * @return string
	 */
	public static function status_label( string $status ): string {
		$labels = self::status_labels();

		return $labels[ $status ] ?? $status;
	}

	/**
	 * Capabilities of a user (as required by the pure access rules).
	 *
	 * @param int $user_id User id.
	 * @return string[]
	 */
	public static function user_caps( int $user_id ): array {
		$user = get_userdata( $user_id );
		if ( ! $user ) {
			return array();
		}

		$allcaps = (array) ( $user->allcaps ?? array() );

		return array_keys( array_filter( $allcaps ) );
	}

	/**
	 * Whether the current viewer may read a draft payload.
	 *
	 * @param array<string, mixed> $draft     Draft payload.
	 * @param int                  $viewer_id Viewer user id.
	 * @return bool
	 */
	public static function can_view( array $draft, int $viewer_id ): bool {
		return ContractAccess::can_view( (int) $draft['owner'], $viewer_id, self::user_caps( $viewer_id ) );
	}

	/**
	 * Create a new draft owned by the user.
	 *
	 * @param int                  $user_id     Owner user id.
	 * @param int                  $template_id Template post id.
	 * @param array<string, mixed> $values      Raw form values.
	 * @return int|\WP_Error Draft id.
	 */
	public static function create( int $user_id, int $template_id, array $values ) {
		$template = Templates::get_published( $template_id );
		if ( null === $template ) {
			return new \WP_Error( 'vk_contract_template_not_found', 'قالب قرارداد انتخاب‌شده پیدا نشد یا منتشر نشده است.', array( 'status' => 404 ) );
		}

		$definition = $template['definition'];
		$clean      = TemplateSchema::sanitize_values( $definition, $values );
		$errors     = TemplateSchema::validate_values( $definition, $clean );
		if ( ! empty( $errors ) ) {
			return new \WP_Error(
				'vk_contract_invalid',
				'برخی فیلدها کامل یا درست نیستند.',
				array(
					'status' => 400,
					'errors' => $errors,
				)
			);
		}

		$code     = self::next_code();
		$now      = gmdate( 'Y-m-d H:i:s' );
		$rendered = TemplateSchema::render(
			$definition,
			$clean,
			array(
				'title' => (string) $template['title'],
				'code'  => $code,
			)
		);

		$versions = array(
			array(
				'v'      => 1,
				'at'     => $now,
				'by'     => $user_id,
				'note'   => 'ساخت پیش‌نویس',
				'values' => $clean,
				'hash'   => self::hash_values( $clean ),
			),
		);

		$post_id = wp_insert_post(
			array(
				'post_type'    => self::POST_TYPE,
				'post_status'  => 'private',
				'post_author'  => $user_id,
				'post_title'   => (string) $template['title'] . ' — ' . $code,
				'post_content' => (string) $rendered['text'],
				'post_name'    => strtolower( $code ),
			),
			true
		);

		if ( is_wp_error( $post_id ) ) {
			return $post_id;
		}

		$post_id = (int) $post_id;
		update_post_meta( $post_id, self::META_TEMPLATE, $template_id );
		update_post_meta( $post_id, self::META_CODE, $code );
		update_post_meta( $post_id, self::META_VALUES, wp_json_encode( $clean, JSON_UNESCAPED_UNICODE ) );
		update_post_meta( $post_id, self::META_VERSIONS, $versions );
		update_post_meta( $post_id, self::META_VERSION, 1 );
		update_post_meta( $post_id, self::META_STATUS, 'draft' );

		AuditLog::log(
			'contract_draft_created',
			array(
				'object_type' => 'contract_draft',
				'object_id'   => $post_id,
				'meta'        => array(
					'template' => $template_id,
					'code'     => $code,
				),
			)
		);

		return $post_id;
	}

	/**
	 * Save new values as a new version when they differ from the current ones.
	 *
	 * @param int                  $draft_id Draft post id.
	 * @param int                  $user_id  Owner user id.
	 * @param array<string, mixed> $values   Raw form values.
	 * @param string               $note     Short note for the history.
	 * @return array<string, mixed>|\WP_Error Updated draft payload.
	 */
	public static function update( int $draft_id, int $user_id, array $values, string $note = '' ) {
		$post = self::post( $draft_id );
		if ( null === $post ) {
			return new \WP_Error( 'vk_contract_not_found', 'پیش‌نویس پیدا نشد.', array( 'status' => 404 ) );
		}

		if ( ! ContractAccess::can_edit( (int) $post->post_author, $user_id ) ) {
			return new \WP_Error( 'vk_contract_forbidden', 'فقط مالک سند می‌تواند آن را ویرایش کند.', array( 'status' => 403 ) );
		}

		$template_id = (int) get_post_meta( $draft_id, self::META_TEMPLATE, true );
		$template    = Templates::get_any( $template_id );
		if ( null === $template ) {
			return new \WP_Error( 'vk_contract_template_unavailable', 'قالب این پیش‌نویس دیگر در دسترس نیست؛ با دفتر تماس بگیرید.', array( 'status' => 409 ) );
		}

		$definition = $template['definition'];
		$clean      = TemplateSchema::sanitize_values( $definition, $values );
		$errors     = TemplateSchema::validate_values( $definition, $clean );
		if ( ! empty( $errors ) ) {
			return new \WP_Error(
				'vk_contract_invalid',
				'برخی فیلدها کامل یا درست نیستند.',
				array(
					'status' => 400,
					'errors' => $errors,
				)
			);
		}

		$current = self::values( $draft_id );
		if ( self::hash_values( $current ) === self::hash_values( $clean ) ) {
			return self::get( $draft_id );
		}

		$versions = self::versions( $draft_id );
		$next     = (int) get_post_meta( $draft_id, self::META_VERSION, true ) + 1;
		$now      = gmdate( 'Y-m-d H:i:s' );

		$versions[] = array(
			'v'      => $next,
			'at'     => $now,
			'by'     => $user_id,
			'note'   => sanitize_text_field( $note ),
			'values' => $clean,
			'hash'   => self::hash_values( $clean ),
		);
		$versions = array_slice( $versions, -self::MAX_VERSIONS );

		$code     = (string) get_post_meta( $draft_id, self::META_CODE, true );
		$rendered = TemplateSchema::render(
			$definition,
			$clean,
			array(
				'title' => (string) $template['title'],
				'code'  => $code,
			)
		);

		update_post_meta( $draft_id, self::META_VALUES, wp_json_encode( $clean, JSON_UNESCAPED_UNICODE ) );
		update_post_meta( $draft_id, self::META_VERSIONS, $versions );
		update_post_meta( $draft_id, self::META_VERSION, $next );
		wp_update_post(
			array(
				'ID'           => $draft_id,
				'post_content' => (string) $rendered['text'],
			)
		);

		AuditLog::log(
			'contract_draft_version_saved',
			array(
				'object_type' => 'contract_draft',
				'object_id'   => $draft_id,
				'meta'        => array(
					'version' => $next,
					'code'    => $code,
				),
			)
		);

		return self::get( $draft_id );
	}

	/**
	 * Restore the values of an old version as a new version.
	 *
	 * @param int $draft_id Draft post id.
	 * @param int $user_id  Owner user id.
	 * @param int $version  Version number.
	 * @return array<string, mixed>|\WP_Error
	 */
	public static function restore( int $draft_id, int $user_id, int $version ) {
		$snapshot = self::version_snapshot( $draft_id, $version );
		if ( null === $snapshot ) {
			return new \WP_Error( 'vk_contract_version_not_found', 'نسخه‌ی انتخاب‌شده در تاریخچه نیست.', array( 'status' => 404 ) );
		}

		return self::update( $draft_id, $user_id, (array) $snapshot['values'], 'بازگشت به نسخه‌ی ' . $version );
	}

	/**
	 * One version snapshot.
	 *
	 * @param int $draft_id Draft post id.
	 * @param int $version  Version number.
	 * @return array<string, mixed>|null
	 */
	public static function version_snapshot( int $draft_id, int $version ): ?array {
		foreach ( self::versions( $draft_id ) as $row ) {
			if ( isset( $row['v'] ) && (int) $row['v'] === $version ) {
				return $row;
			}
		}

		return null;
	}

	/**
	 * Full draft payload for REST and the builder.
	 *
	 * @param int $draft_id Draft post id.
	 * @return array<string, mixed>|null
	 */
	public static function get( int $draft_id ): ?array {
		$post = self::post( $draft_id );
		if ( null === $post ) {
			return null;
		}

		$template_id = (int) get_post_meta( $draft_id, self::META_TEMPLATE, true );
		$template    = Templates::get_any( $template_id );
		$definition  = null !== $template ? $template['definition'] : TemplateSchema::normalize_definition( array() );
		$values      = self::values( $draft_id );
		$code        = (string) get_post_meta( $draft_id, self::META_CODE, true );
		$title       = null !== $template ? (string) $template['title'] : get_the_title( $post );
		$rendered    = TemplateSchema::render(
			$definition,
			$values,
			array(
				'title' => $title,
				'code'  => $code,
			)
		);

		$versions = array();
		foreach ( self::versions( $draft_id ) as $row ) {
			$versions[] = array(
				'v'    => (int) ( $row['v'] ?? 0 ),
				'at'   => (string) ( $row['at'] ?? '' ),
				'by'   => (int) ( $row['by'] ?? 0 ),
				'note' => (string) ( $row['note'] ?? '' ),
				'hash' => (string) ( $row['hash'] ?? '' ),
			);
		}

		$review = get_post_meta( $draft_id, self::META_REVIEW, true );

		return array(
			'id'          => (int) $post->ID,
			'owner'       => (int) $post->post_author,
			'title'       => $title,
			'code'        => $code,
			'template_id' => $template_id,
			'template'    => $template,
			'values'      => $values,
			'version'     => (int) get_post_meta( $draft_id, self::META_VERSION, true ),
			'versions'    => $versions,
			'status'      => (string) get_post_meta( $draft_id, self::META_STATUS, true ),
			'review'      => is_array( $review ) ? $review : null,
			'rendered'    => $rendered,
			'created_at'  => (string) $post->post_date_gmt,
			'updated_at'  => (string) $post->post_modified_gmt,
			'edit_url'    => add_query_arg( 'draft', (int) $post->ID, home_url( '/contracts/' ) ),
		);
	}

	/**
	 * Drafts of one user (summaries, newest first).
	 *
	 * @param int $user_id User id.
	 * @param int $limit   Maximum rows.
	 * @return array<int, array<string, mixed>>
	 */
	public static function list_for( int $user_id, int $limit = 50 ): array {
		$query = new \WP_Query(
			array(
				'post_type'      => self::POST_TYPE,
				'author'         => $user_id,
				'post_status'    => array( 'draft', 'pending', 'private', 'publish' ),
				'posts_per_page' => $limit,
				'orderby'        => 'modified',
				'order'          => 'DESC',
				'no_found_rows'  => true,
			)
		);

		$rows = array();
		foreach ( $query->posts as $post ) {
			$post_id = (int) $post->ID;
			$review  = get_post_meta( $post_id, self::META_REVIEW, true );
			$rows[]  = array(
				'id'          => $post_id,
				'title'       => get_the_title( $post ),
				'code'        => (string) get_post_meta( $post_id, self::META_CODE, true ),
				'status'      => (string) get_post_meta( $post_id, self::META_STATUS, true ),
				'version'     => (int) get_post_meta( $post_id, self::META_VERSION, true ),
				'review'      => is_array( $review ) ? (string) ( $review['status'] ?? '' ) : '',
				'updated_at'  => (string) $post->post_modified_gmt,
				'edit_url'    => add_query_arg( 'draft', $post_id, home_url( '/contracts/' ) ),
			);
		}

		return $rows;
	}

	/**
	 * Stored form values of a draft.
	 *
	 * @param int $draft_id Draft post id.
	 * @return array<string, string>
	 */
	public static function values( int $draft_id ): array {
		$raw = get_post_meta( $draft_id, self::META_VALUES, true );
		$out = array();

		if ( is_string( $raw ) && '' !== $raw ) {
			$data = json_decode( $raw, true );
			if ( is_array( $data ) ) {
				foreach ( $data as $key => $value ) {
					if ( is_scalar( $value ) ) {
						$out[ (string) $key ] = (string) $value;
					}
				}
			}
		}

		return $out;
	}

	/**
	 * Version snapshots of a draft (chronological).
	 *
	 * @param int $draft_id Draft post id.
	 * @return array<int, array<string, mixed>>
	 */
	public static function versions( int $draft_id ): array {
		$rows = get_post_meta( $draft_id, self::META_VERSIONS, true );
		if ( ! is_array( $rows ) ) {
			return array();
		}

		return array_values( array_filter( $rows, 'is_array' ) );
	}

	/**
	 * Save the review record and status of a draft.
	 *
	 * @param int                  $draft_id Draft post id.
	 * @param array<string, mixed> $review   Review record.
	 * @param string               $status   Draft status.
	 * @return void
	 */
	public static function save_review( int $draft_id, array $review, string $status ): void {
		update_post_meta( $draft_id, self::META_REVIEW, $review );
		update_post_meta( $draft_id, self::META_STATUS, sanitize_key( $status ) );
	}

	/**
	 * Stable hash of values used to detect changes.
	 *
	 * @param array<string, string> $values Values.
	 * @return string
	 */
	public static function hash_values( array $values ): string {
		ksort( $values );

		return hash( 'sha256', (string) wp_json_encode( $values ) );
	}

	/**
	 * Generate a document code not used by any draft yet.
	 *
	 * @return string
	 */
	private static function next_code(): string {
		$taken = static function ( string $code ): bool {
			$found = get_posts(
				array(
					'post_type'      => self::POST_TYPE,
					'post_status'    => 'any',
					'posts_per_page' => 1,
					'fields'         => 'ids',
					'no_found_rows'  => true,
					'meta_key'       => self::META_CODE, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- uniqueness check on one indexed meta key.
					'meta_value'     => $code, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value -- exact code lookup.
				)
			);

			return ! empty( $found );
		};

		return DocumentCode::generate( (int) gmdate( 'Y' ), $taken );
	}
}
