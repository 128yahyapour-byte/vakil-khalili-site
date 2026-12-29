<?php
/**
 * Course and lesson repository over vk_course / vk_lesson posts.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Courses {

	/**
	 * Published course payload without lessons.
	 *
	 * @param int $course_id Course id.
	 * @return array<string, mixed>|null
	 */
	public static function get_published( int $course_id ): ?array {
		$post = get_post( $course_id );
		if ( ! $post || ContentTypes::COURSE_TYPE !== $post->post_type || 'publish' !== $post->post_status ) {
			return null;
		}

		return array(
			'id'          => $course_id,
			'title'       => get_the_title( $post ),
			'summary'     => wp_strip_all_tags( (string) get_the_excerpt( $post ) ),
			'description' => wp_kses_post( (string) $post->post_content ),
			'level'       => (string) get_post_meta( $course_id, '_vk_course_level', true ),
			'duration'    => (string) get_post_meta( $course_id, '_vk_course_duration', true ),
			'lessons'     => count( self::lessons( $course_id ) ),
		);
	}

	/**
	 * Published catalog for the academy storefront (no protected content).
	 *
	 * @param int $limit Maximum rows.
	 * @return array<int, array<string, mixed>>
	 */
	public static function list_published( int $limit = 100 ): array {
		$query = new \WP_Query(
			array(
				'post_type'      => ContentTypes::COURSE_TYPE,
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
				'id'      => (int) $post->ID,
				'title'   => get_the_title( $post ),
				'summary' => wp_strip_all_tags( (string) get_the_excerpt( $post ) ),
				'level'   => (string) get_post_meta( (int) $post->ID, '_vk_course_level', true ),
				'duration' => (string) get_post_meta( (int) $post->ID, '_vk_course_duration', true ),
				'lessons' => count( self::lessons( (int) $post->ID ) ),
			);
		}

		return $items;
	}

	/**
	 * Published catalog including ownership flag for the viewer.
	 *
	 * @param int $user_id Viewer id.
	 * @return array<int, array<string, mixed>>
	 */
	public static function catalog_for( int $user_id ): array {
		$items = self::list_published();
		foreach ( $items as $index => $item ) {
			$items[ $index ]['owned'] = $user_id > 0 && Entitlements::has_access( $user_id, 'course', (int) $item['id'] );
		}

		return $items;
	}

	/**
	 * Published lessons of a course ordered by menu_order.
	 *
	 * @param int $course_id Course id.
	 * @return array<int, array<string, mixed>>
	 */
	public static function lessons( int $course_id ): array {
		$query = new \WP_Query(
			array(
				'post_type'      => ContentTypes::LESSON_TYPE,
				'post_status'    => 'publish',
				'post_parent'    => $course_id,
				'posts_per_page' => 200,
				'orderby'        => array(
					'menu_order' => 'ASC',
					'ID'         => 'ASC',
				),
				'no_found_rows'  => true,
			)
		);

		$lessons = array();
		foreach ( $query->posts as $post ) {
			$id       = (int) $post->ID;
			$questions = self::quiz_questions( $id );
			$lessons[] = array(
				'id'             => $id,
				'course_id'      => $course_id,
				'title'          => get_the_title( $post ),
				'order'          => (int) $post->menu_order,
				'duration'       => (string) get_post_meta( $id, '_vk_lesson_duration', true ),
				'has_video'      => self::has_video( $id ),
				'has_attachment' => '' !== self::attachment_path( $id ) || '' !== self::attachment_url( $id ),
				'quiz_count'     => count( $questions ),
				'updated_at'     => (string) $post->post_modified_gmt,
			);
		}

		return $lessons;
	}

	/**
	 * One published lesson that belongs to the given course.
	 *
	 * @param int $course_id Course id.
	 * @param int $lesson_id Lesson id.
	 * @return array<string, mixed>|null
	 */
	public static function get_lesson( int $course_id, int $lesson_id ): ?array {
		$post = get_post( $lesson_id );
		if ( ! $post || ContentTypes::LESSON_TYPE !== $post->post_type || 'publish' !== $post->post_status ) {
			return null;
		}

		if ( (int) $post->post_parent !== $course_id ) {
			return null;
		}

		return array(
			'id'          => $lesson_id,
			'course_id'   => $course_id,
			'title'       => get_the_title( $post ),
			'content'     => wp_kses_post( (string) $post->post_content ),
			'duration'    => (string) get_post_meta( $lesson_id, '_vk_lesson_duration', true ),
			'updated_at'  => (string) $post->post_modified_gmt,
			'status'      => (string) $post->post_status,
		);
	}

	/**
	 * Private video path relative to the library private dir.
	 *
	 * @param int $lesson_id Lesson id.
	 * @return string
	 */
	public static function video_path( int $lesson_id ): string {
		return trim( (string) get_post_meta( $lesson_id, '_vk_video_path', true ) );
	}

	/**
	 * External video URL (optional fallback when no private file is set).
	 *
	 * @param int $lesson_id Lesson id.
	 * @return string
	 */
	public static function video_url( int $lesson_id ): string {
		return trim( (string) get_post_meta( $lesson_id, '_vk_video_url', true ) );
	}

	/**
	 * Whether a lesson has any video source.
	 *
	 * @param int $lesson_id Lesson id.
	 * @return bool
	 */
	public static function has_video( int $lesson_id ): bool {
		return '' !== self::video_path( $lesson_id ) || '' !== self::video_url( $lesson_id );
	}

	/**
	 * Private attachment path.
	 *
	 * @param int $lesson_id Lesson id.
	 * @return string
	 */
	public static function attachment_path( int $lesson_id ): string {
		return trim( (string) get_post_meta( $lesson_id, '_vk_attachment_path', true ) );
	}

	/**
	 * External attachment URL.
	 *
	 * @param int $lesson_id Lesson id.
	 * @return string
	 */
	public static function attachment_url( int $lesson_id ): string {
		return trim( (string) get_post_meta( $lesson_id, '_vk_attachment_url', true ) );
	}

	/**
	 * Attachment display name.
	 *
	 * @param int $lesson_id Lesson id.
	 * @return string
	 */
	public static function attachment_name( int $lesson_id ): string {
		$name = trim( (string) get_post_meta( $lesson_id, '_vk_attachment_name', true ) );

		return '' !== $name ? $name : basename( self::attachment_path( $lesson_id ) );
	}

	/**
	 * Sanitized quiz questions stored in post meta.
	 *
	 * @param int $lesson_id Lesson id.
	 * @return array<int, array<string, mixed>>
	 */
	public static function quiz_questions( int $lesson_id ): array {
		$raw = get_post_meta( $lesson_id, '_vk_quiz_questions', true );
		if ( is_string( $raw ) && '' !== trim( $raw ) ) {
			$raw = json_decode( $raw, true );
		}

		return AcademyRules::sanitize_questions( is_array( $raw ) ? $raw : array() );
	}

	/**
	 * Passing score of a lesson quiz.
	 *
	 * @param int $lesson_id Lesson id.
	 * @return int
	 */
	public static function pass_score( int $lesson_id ): int {
		$raw = get_post_meta( $lesson_id, '_vk_pass_score', true );

		return '' === $raw ? AcademyRules::PASS_SCORE : AcademyRules::clamp_percent( absint( $raw ) );
	}

	/**
	 * IDs of lessons that have a quiz.
	 *
	 * @param int $course_id Course id.
	 * @return int[]
	 */
	public static function quiz_lesson_ids( int $course_id ): array {
		$ids = array();
		foreach ( self::lessons( $course_id ) as $lesson ) {
			if ( (int) $lesson['quiz_count'] > 0 ) {
				$ids[] = (int) $lesson['id'];
			}
		}

		return $ids;
	}
}
