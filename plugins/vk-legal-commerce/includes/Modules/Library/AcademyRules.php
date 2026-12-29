<?php
/**
 * Academy rules: quiz grading, progress and certificate eligibility (pure).
 *
 * Quiz questions are stored with a correct option index; public_questions()
 * removes the answer key before the lesson payload leaves the server.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class AcademyRules {

	const PASS_SCORE = 70;

	/**
	 * Clamp a percentage to 0..100.
	 *
	 * @param int $value Raw percentage.
	 * @return int
	 */
	public static function clamp_percent( int $value ): int {
		return max( 0, min( 100, $value ) );
	}

	/**
	 * Course progress percentage from completed lessons.
	 *
	 * @param int $completed Completed lessons.
	 * @param int $total     Total lessons.
	 * @return int
	 */
	public static function progress_percent( int $completed, int $total ): int {
		if ( $total <= 0 ) {
			return 0;
		}

		return self::clamp_percent( (int) round( ( max( 0, $completed ) / $total ) * 100 ) );
	}

	/**
	 * Validate and normalize quiz questions.
	 *
	 * Each question needs id, prompt, at least two distinct options and a
	 * correct option index inside the options range. Invalid questions are
	 * dropped instead of producing a broken quiz.
	 *
	 * @param mixed $raw Decoded JSON or array.
	 * @return array<int, array<string, mixed>>
	 */
	public static function sanitize_questions( mixed $raw ): array {
		if ( ! is_array( $raw ) ) {
			return array();
		}

		$clean = array();
		$seen  = array();
		$index = 0;

		foreach ( $raw as $question ) {
			$index++;
			if ( ! is_array( $question ) ) {
				continue;
			}

			$id = isset( $question['id'] ) && is_string( $question['id'] ) ? trim( $question['id'] ) : '';
			if ( '' === $id || ! preg_match( '/^[a-z0-9_-]{1,40}$/i', $id ) ) {
				$id = 'q' . $index;
			}
			if ( isset( $seen[ $id ] ) ) {
				continue;
			}

			$prompt = isset( $question['prompt'] ) ? trim( (string) $question['prompt'] ) : '';
			if ( '' === $prompt ) {
				continue;
			}

			$options = array();
			if ( isset( $question['options'] ) && is_array( $question['options'] ) ) {
				foreach ( $question['options'] as $option ) {
					if ( ! is_scalar( $option ) ) {
						continue;
					}
					$text = trim( (string) $option );
					if ( '' !== $text ) {
						$options[] = $text;
					}
				}
			}

			if ( count( $options ) < 2 ) {
				continue;
			}

			$correct = isset( $question['correct'] ) && is_numeric( $question['correct'] ) ? (int) $question['correct'] : -1;
			if ( $correct < 0 || $correct >= count( $options ) ) {
				continue;
			}

			$seen[ $id ] = true;
			$clean[]     = array(
				'id'      => $id,
				'prompt'  => $prompt,
				'options' => $options,
				'correct' => $correct,
			);
		}

		return $clean;
	}

	/**
	 * Questions safe to send to the student (no correct index).
	 *
	 * @param array<int, array<string, mixed>> $questions Sanitized questions.
	 * @return array<int, array<string, mixed>>
	 */
	public static function public_questions( array $questions ): array {
		$public = array();

		foreach ( $questions as $question ) {
			$public[] = array(
				'id'      => (string) $question['id'],
				'prompt'  => (string) $question['prompt'],
				'options' => array_values( (array) $question['options'] ),
			);
		}

		return $public;
	}

	/**
	 * Grade submitted answers (map of question id => selected option index).
	 *
	 * Missing, non-numeric or out-of-range answers count as wrong.
	 *
	 * @param array<int, array<string, mixed>> $questions Sanitized questions.
	 * @param array<string, mixed>             $answers   Submitted answers.
	 * @param int                              $pass_score Minimum passing percentage.
	 * @return array<string, mixed>
	 */
	public static function grade_quiz( array $questions, array $answers, int $pass_score = self::PASS_SCORE ): array {
		$total = count( $questions );
		if ( $total <= 0 ) {
			return array(
				'total'   => 0,
				'correct' => 0,
				'score'   => 0,
				'passed'  => false,
				'graded'  => array(),
			);
		}

		$correct = 0;
		$graded  = array();

		foreach ( $questions as $question ) {
			$id       = (string) $question['id'];
			$options  = (array) $question['options'];
			$expected = (int) $question['correct'];
			$raw      = array_key_exists( $id, $answers ) ? $answers[ $id ] : null;
			$chosen   = is_numeric( $raw ) ? (int) $raw : null;

			if ( null !== $chosen && ( $chosen < 0 || $chosen >= count( $options ) ) ) {
				$chosen = null;
			}

			$is_correct = null !== $chosen && $chosen === $expected;
			if ( $is_correct ) {
				$correct++;
			}

			$graded[ $id ] = array(
				'chosen'  => $chosen,
				'correct' => $is_correct,
			);
		}

		$score = (int) round( ( $correct / $total ) * 100 );

		return array(
			'total'   => $total,
			'correct' => $correct,
			'score'   => $score,
			'passed'  => self::passed( $score, $pass_score ),
			'graded'  => $graded,
		);
	}

	/**
	 * Whether a score reaches the passing mark.
	 *
	 * @param int $score      Score percentage.
	 * @param int $pass_score Minimum passing percentage.
	 * @return bool
	 */
	public static function passed( int $score, int $pass_score = self::PASS_SCORE ): bool {
		$pass_score = self::clamp_percent( $pass_score );

		return $score >= $pass_score;
	}

	/**
	 * Whether the whole course qualifies for a certificate.
	 *
	 * Every lesson must be completed and every lesson that has a quiz must be
	 * passed. A course without lessons is never complete.
	 *
	 * @param int $total_lessons        Total lessons of the course.
	 * @param int $completed_lessons    Lessons marked complete.
	 * @param int $quiz_lessons         Lessons that have a quiz.
	 * @param int $passed_quiz_lessons  Quiz lessons passed.
	 * @return bool
	 */
	public static function course_complete( int $total_lessons, int $completed_lessons, int $quiz_lessons, int $passed_quiz_lessons ): bool {
		if ( $total_lessons <= 0 || $completed_lessons < $total_lessons ) {
			return false;
		}

		if ( $quiz_lessons <= 0 ) {
			return true;
		}

		return $passed_quiz_lessons >= $quiz_lessons;
	}

	/**
	 * Unique-looking certificate code.
	 *
	 * @param int      $user_id   Holder user id.
	 * @param int      $course_id Course id.
	 * @param int|null $now       Current timestamp (tests).
	 * @return string
	 */
	public static function certificate_code( int $user_id, int $course_id, ?int $now = null ): string {
		$now     = $now ?? time();
		$random  = '';
		$alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
		for ( $i = 0; $i < 6; $i++ ) {
			$random .= $alphabet[ random_int( 0, strlen( $alphabet ) - 1 ) ];
		}

		return sprintf( 'VK-CERT-%s-%d-%d-%s', gmdate( 'Y', $now ), $user_id, $course_id, $random );
	}
}
