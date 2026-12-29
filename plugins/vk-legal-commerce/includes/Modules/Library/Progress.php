<?php
/**
 * Lesson progress, quiz attempts and course completion state.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Progress {

	const PROGRESS_TABLE = 'vk_lesson_progress';
	const ATTEMPTS_TABLE = 'vk_quiz_attempts';

	/**
	 * Full name of a module table.
	 *
	 * @param string $table Short table name.
	 * @return string
	 */
	private static function table( string $table ): string {
		global $wpdb;

		return $wpdb->prefix . $table;
	}

	/**
	 * Completed lesson ids of a user in a course.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return int[]
	 */
	public static function completed_lesson_ids( int $user_id, int $course_id ): array {
		global $wpdb;
		$table = self::table( self::PROGRESS_TABLE );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT lesson_id FROM {$table} WHERE user_id = %d AND course_id = %d AND status = 'completed'",
				$user_id,
				$course_id
			)
		);

		return array_map( 'intval', (array) $ids );
	}

	/**
	 * Lesson ids whose quiz was passed at least once.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return int[]
	 */
	public static function passed_quiz_lesson_ids( int $user_id, int $course_id ): array {
		global $wpdb;
		$table = self::table( self::ATTEMPTS_TABLE );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT DISTINCT lesson_id FROM {$table} WHERE user_id = %d AND course_id = %d AND passed = 1",
				$user_id,
				$course_id
			)
		);

		return array_map( 'intval', (array) $ids );
	}

	/**
	 * Whether the user has passed a lesson quiz.
	 *
	 * @param int $user_id   User id.
	 * @param int $lesson_id Lesson id.
	 * @return bool
	 */
	public static function has_passed_quiz( int $user_id, int $lesson_id ): bool {
		global $wpdb;
		$table = self::table( self::ATTEMPTS_TABLE );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$id = $wpdb->get_var(
			$wpdb->prepare(
				"SELECT id FROM {$table} WHERE user_id = %d AND lesson_id = %d AND passed = 1 LIMIT 1",
				$user_id,
				$lesson_id
			)
		);

		return (int) $id > 0;
	}

	/**
	 * Latest quiz attempt of the user for a lesson.
	 *
	 * @param int $user_id   User id.
	 * @param int $lesson_id Lesson id.
	 * @return array<string, mixed>|null
	 */
	public static function latest_attempt( int $user_id, int $lesson_id ): ?array {
		global $wpdb;
		$table = self::table( self::ATTEMPTS_TABLE );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT * FROM {$table} WHERE user_id = %d AND lesson_id = %d ORDER BY id DESC LIMIT 1",
				$user_id,
				$lesson_id
			)
		);

		return $row ? (array) $row : null;
	}

	/**
	 * Mark a lesson complete (idempotent).
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @param int $lesson_id Lesson id.
	 * @return void
	 */
	private static function mark_lesson_complete( int $user_id, int $course_id, int $lesson_id ): void {
		global $wpdb;
		$table   = self::table( self::PROGRESS_TABLE );
		$now     = gmdate( 'Y-m-d H:i:s' );
		$existing = (int) $wpdb->get_var(
			$wpdb->prepare( "SELECT id FROM {$table} WHERE user_id = %d AND lesson_id = %d LIMIT 1", $user_id, $lesson_id )
		);

		if ( $existing > 0 ) {
			$wpdb->update(
				$table,
				array(
					'course_id'    => $course_id,
					'status'       => 'completed',
					'completed_at' => $now,
					'updated_at'   => $now,
				),
				array( 'id' => $existing ),
				array( '%d', '%s', '%s', '%s' ),
				array( '%d' )
			);
			return;
		}

		$wpdb->insert(
			$table,
			array(
				'user_id'      => $user_id,
				'course_id'    => $course_id,
				'lesson_id'    => $lesson_id,
				'status'       => 'completed',
				'seconds'      => 0,
				'completed_at' => $now,
				'created_at'   => $now,
				'updated_at'   => $now,
			),
			array( '%d', '%d', '%d', '%s', '%d', '%s', '%s', '%s' )
		);
	}

	/**
	 * Store a quiz attempt.
	 *
	 * @param int                  $user_id   User id.
	 * @param int                  $course_id Course id.
	 * @param int                  $lesson_id Lesson id.
	 * @param int                  $score     Score percentage.
	 * @param bool                 $passed    Whether the attempt passed.
	 * @param array<string, mixed> $answers   Sanitized submitted answers.
	 * @return int Attempt id.
	 */
	public static function record_attempt( int $user_id, int $course_id, int $lesson_id, int $score, bool $passed, array $answers ): int {
		global $wpdb;

		$safe_answers = array();
		foreach ( $answers as $key => $value ) {
			$safe_answers[ (string) $key ] = is_numeric( $value ) ? (int) $value : null;
		}

		$wpdb->insert(
			self::table( self::ATTEMPTS_TABLE ),
			array(
				'user_id'    => $user_id,
				'course_id'  => $course_id,
				'lesson_id'  => $lesson_id,
				'score'      => AcademyRules::clamp_percent( $score ),
				'passed'     => $passed ? 1 : 0,
				'answers'    => wp_json_encode( $safe_answers ),
				'created_at' => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%d', '%d', '%d', '%d', '%d', '%s', '%s' )
		);

		return (int) $wpdb->insert_id;
	}

	/**
	 * Course progress and eligibility state for the user.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return array<string, mixed>
	 */
	public static function course_state( int $user_id, int $course_id ): array {
		$lessons        = Courses::lessons( $course_id );
		$lesson_ids     = array_map( static fn( array $lesson ): int => (int) $lesson['id'], $lessons );
		$quiz_lesson_ids = Courses::quiz_lesson_ids( $course_id );
		$completed      = self::completed_lesson_ids( $user_id, $course_id );
		$passed_quizzes = self::passed_quiz_lesson_ids( $user_id, $course_id );

		$completed_count = count( array_intersect( $lesson_ids, $completed ) );
		$passed_quiz_count = count( array_intersect( $quiz_lesson_ids, $passed_quizzes ) );
		$total           = count( $lesson_ids );
		$percent         = AcademyRules::progress_percent( $completed_count, $total );
		$eligible        = AcademyRules::course_complete( $total, $completed_count, count( $quiz_lesson_ids ), $passed_quiz_count );
		$certificate     = Certificates::get( $user_id, $course_id );

		return array(
			'total'                => $total,
			'completed'            => $completed_count,
			'percent'              => $percent,
			'quiz_lessons'         => count( $quiz_lesson_ids ),
			'passed_quiz_lessons'  => $passed_quiz_count,
			'eligible'             => $eligible,
			'status'               => $eligible ? 'completed' : 'active',
			'completed_lesson_ids' => $completed,
			'passed_quiz_ids'      => $passed_quizzes,
			'certificate'          => $certificate ? Certificates::payload( $certificate ) : null,
		);
	}

	/**
	 * Recalculate the state, update vk_enrollments and issue the certificate
	 * when every condition is met.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @return array<string, mixed>
	 */
	public static function sync( int $user_id, int $course_id ): array {
		$state = self::course_state( $user_id, $course_id );

		Enrollments::ensure( $user_id, $course_id );
		Enrollments::update( $user_id, $course_id, (int) $state['percent'], (string) $state['status'] );

		if ( $state['eligible'] && empty( $state['certificate'] ) ) {
			$issued = Certificates::issue( $user_id, $course_id );
			if ( ! is_wp_error( $issued ) ) {
				$state['certificate'] = Certificates::payload( $issued );
			}
		}

		return $state;
	}

	/**
	 * Complete a lesson. A lesson with a quiz can only be completed after passing it.
	 *
	 * @param int $user_id   User id.
	 * @param int $course_id Course id.
	 * @param int $lesson_id Lesson id.
	 * @return array<string, mixed>|\WP_Error Course state.
	 */
	public static function complete_lesson( int $user_id, int $course_id, int $lesson_id ) {
		$lesson = Courses::get_lesson( $course_id, $lesson_id );
		if ( null === $lesson ) {
			return new \WP_Error( 'vk_lesson_not_found', 'درس پیدا نشد.', array( 'status' => 404 ) );
		}

		$questions = Courses::quiz_questions( $lesson_id );
		if ( ! empty( $questions ) && ! self::has_passed_quiz( $user_id, $lesson_id ) ) {
			return new \WP_Error( 'vk_quiz_required', 'برای تکمیل این درس ابتدا باید آزمون آن را با موفقیت بگذرانید.', array( 'status' => 409 ) );
		}

		self::mark_lesson_complete( $user_id, $course_id, $lesson_id );

		return self::sync( $user_id, $course_id );
	}

	/**
	 * Grade and record a quiz attempt, completing the lesson when passed.
	 *
	 * @param int                  $user_id   User id.
	 * @param int                  $course_id Course id.
	 * @param int                  $lesson_id Lesson id.
	 * @param array<string, mixed> $answers   Submitted answers (question id => option index).
	 * @return array<string, mixed>|\WP_Error
	 */
	public static function submit_quiz( int $user_id, int $course_id, int $lesson_id, array $answers ) {
		$lesson = Courses::get_lesson( $course_id, $lesson_id );
		if ( null === $lesson ) {
			return new \WP_Error( 'vk_lesson_not_found', 'درس پیدا نشد.', array( 'status' => 404 ) );
		}

		$questions = Courses::quiz_questions( $lesson_id );
		if ( empty( $questions ) ) {
			return new \WP_Error( 'vk_quiz_missing', 'این درس آزمون ندارد.', array( 'status' => 409 ) );
		}

		$result   = AcademyRules::grade_quiz( $questions, $answers, Courses::pass_score( $lesson_id ) );
		$attempt  = self::record_attempt( $user_id, $course_id, $lesson_id, (int) $result['score'], (bool) $result['passed'], $answers );

		if ( $result['passed'] ) {
			self::mark_lesson_complete( $user_id, $course_id, $lesson_id );
		}

		$state = self::sync( $user_id, $course_id );

		return array(
			'attempt_id' => $attempt,
			'result'     => $result,
			'state'      => $state,
		);
	}
}
