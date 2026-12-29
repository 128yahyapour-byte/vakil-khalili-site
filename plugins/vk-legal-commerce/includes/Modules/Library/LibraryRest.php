<?php
/**
 * REST endpoints for the personal library and the academy (vk/v1/library/*,
 * vk/v1/academy/*).
 *
 * Catalogs are public without protected content. Every item content, lesson,
 * quiz, certificate and download link requires an active entitlement owned by
 * the logged-in purchaser; non-purchasers receive 403.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LibraryRest {

	/**
	 * Register routes under vk/v1.
	 *
	 * @return void
	 */
	public static function register_routes(): void {
		$auth = static function () {
			return is_user_logged_in();
		};

		$public_routes = array(
			'/library/items'    => array( self::class, 'catalog' ),
			'/academy/courses'  => array( self::class, 'course_catalog' ),
		);

		foreach ( $public_routes as $route => $callback ) {
			register_rest_route(
				'vk/v1',
				$route,
				array(
					array(
						'methods'             => \WP_REST_Server::READABLE,
						'callback'            => $callback,
						'permission_callback' => '__return_true',
					),
				)
			);
		}

		$auth_routes = array(
			'/library/activate' => array( self::class, 'activate', \WP_REST_Server::CREATABLE ),
			'/library'          => array( self::class, 'library', \WP_REST_Server::READABLE ),
		);

		foreach ( $auth_routes as $route => $definition ) {
			register_rest_route(
				'vk/v1',
				$route,
				array(
					array(
						'methods'             => $definition[2],
						'callback'            => array( $definition[0], $definition[1] ),
						'permission_callback' => $auth,
					),
				)
			);
		}

		register_rest_route(
			'vk/v1',
			'/library/items/(?P<id>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'item_detail' ),
					'permission_callback' => $auth,
					'args'                => array( 'id' => array( 'type' => 'integer', 'required' => true ) ),
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/library/items/(?P<id>\d+)/download-link',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'item_download_link' ),
					'permission_callback' => $auth,
					'args'                => array( 'id' => array( 'type' => 'integer', 'required' => true ) ),
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/academy/courses/(?P<id>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'course_detail' ),
					'permission_callback' => $auth,
					'args'                => array( 'id' => array( 'type' => 'integer', 'required' => true ) ),
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/academy/courses/(?P<id>\d+)/lessons/(?P<lesson>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'lesson_detail' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/academy/courses/(?P<id>\d+)/lessons/(?P<lesson>\d+)/complete',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'complete_lesson' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/academy/courses/(?P<id>\d+)/lessons/(?P<lesson>\d+)/quiz',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'submit_quiz' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/academy/courses/(?P<id>\d+)/certificate',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'certificate' ),
					'permission_callback' => $auth,
				),
			)
		);
	}

	/**
	 * Deny non-purchasers with a clear message.
	 *
	 * @param string $message Error message.
	 * @return \WP_Error
	 */
	private static function denied( string $message ): \WP_Error {
		return new \WP_Error( 'vk_library_denied', $message, array( 'status' => 403 ) );
	}

	/**
	 * Ensure the current user holds an active entitlement for an item/course.
	 *
	 * @param int    $user_id User id.
	 * @param string $type    library_item or course.
	 * @param int    $item_id Item/course id.
	 * @return array<string, mixed>|\WP_Error
	 */
	private static function require_entitlement( int $user_id, string $type, int $item_id ) {
		$entitlement = Entitlements::find( $user_id, $type, $item_id );
		if ( ! AccessRules::can_access_item( $entitlement, $user_id ) ) {
			return self::denied( 'فقط خریداران این محتوا به آن دسترسی دارند؛ ابتدا کد فعال‌سازی را وارد کنید.' );
		}

		return (array) $entitlement;
	}

	/**
	 * Public library catalog (no protected content).
	 *
	 * @return \WP_REST_Response
	 */
	public static function catalog(): \WP_REST_Response {
		return rest_ensure_response( array( 'items' => LibraryItems::catalog_for( get_current_user_id() ) ) );
	}

	/**
	 * Public academy catalog (no protected content).
	 *
	 * @return \WP_REST_Response
	 */
	public static function course_catalog(): \WP_REST_Response {
		return rest_ensure_response( array( 'items' => Courses::catalog_for( get_current_user_id() ) ) );
	}

	/**
	 * Activate a license key and grant its entitlement.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function activate( \WP_REST_Request $request ) {
		$key = sanitize_text_field( (string) $request->get_param( 'license_key' ) );
		if ( '' === trim( $key ) ) {
			return new \WP_Error( 'vk_license_empty', 'کد فعال‌سازی را وارد کنید.', array( 'status' => 400 ) );
		}

		$result = Licenses::activate_key( $key, get_current_user_id() );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$license = (array) $result['license'];

		return rest_ensure_response(
			array(
				'ok'      => true,
				'license' => array(
					'id'        => (int) $license['id'],
					'item_type' => (string) $license['item_type'],
					'item_id'   => (int) $license['item_id'],
					'status'    => (string) $license['status'],
					'key_hint'  => (string) $license['key_hint'],
				),
				'entitlement' => (int) $result['entitlement']['id'],
			)
		);
	}

	/**
	 * Personal library: only items the user owns.
	 *
	 * @return \WP_REST_Response
	 */
	public static function library(): \WP_REST_Response {
		$user_id = get_current_user_id();
		$items   = array();

		foreach ( Entitlements::active_for_user( $user_id, 'library_item' ) as $entitlement ) {
			$item = LibraryItems::get_published( (int) $entitlement['item_id'] );
			if ( null === $item ) {
				continue;
			}
			unset( $item['content'] );
			$item['entitlement'] = array(
				'id'         => (int) $entitlement['id'],
				'granted_at' => (string) $entitlement['granted_at'],
				'source'     => (string) $entitlement['source'],
			);
			$items[] = $item;
		}

		return rest_ensure_response( array( 'items' => $items ) );
	}

	/**
	 * Full content of one owned library item.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function item_detail( \WP_REST_Request $request ) {
		$user_id = get_current_user_id();
		$item_id = absint( $request->get_param( 'id' ) );
		$item    = LibraryItems::get_published( $item_id );
		if ( null === $item ) {
			return new \WP_Error( 'vk_library_item_not_found', 'کتاب یا راهنما پیدا نشد.', array( 'status' => 404 ) );
		}

		$entitlement = self::require_entitlement( $user_id, 'library_item', $item_id );
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		$item['content'] = wpautop( $item['content'] );

		return rest_ensure_response( $item );
	}

	/**
	 * Issue a short-lived signed download link for an owned item.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function item_download_link( \WP_REST_Request $request ) {
		$user_id = get_current_user_id();
		$item_id = absint( $request->get_param( 'id' ) );
		$item    = LibraryItems::get_published( $item_id );
		if ( null === $item ) {
			return new \WP_Error( 'vk_library_item_not_found', 'کتاب یا راهنما پیدا نشد.', array( 'status' => 404 ) );
		}

		$entitlement = self::require_entitlement( $user_id, 'library_item', $item_id );
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		if ( '' === LibraryItems::file_path( $item_id ) ) {
			return new \WP_Error( 'vk_library_no_file', 'برای این عنوان فایل دانلودی ثبت نشده است.', array( 'status' => 409 ) );
		}

		return rest_ensure_response( ProtectedFiles::item_url( $item_id, $user_id ) );
	}

	/**
	 * Owned course with outline and progress.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function course_detail( \WP_REST_Request $request ) {
		$user_id   = get_current_user_id();
		$course_id = absint( $request->get_param( 'id' ) );
		$course    = Courses::get_published( $course_id );
		if ( null === $course ) {
			return new \WP_Error( 'vk_course_not_found', 'دوره پیدا نشد.', array( 'status' => 404 ) );
		}

		$entitlement = self::require_entitlement( $user_id, 'course', $course_id );
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		$state   = Progress::course_state( $user_id, $course_id );
		$lessons = array();
		foreach ( Courses::lessons( $course_id ) as $lesson ) {
			$lesson['completed']   = in_array( (int) $lesson['id'], (array) $state['completed_lesson_ids'], true );
			$lesson['quiz_passed'] = in_array( (int) $lesson['id'], (array) $state['passed_quiz_ids'], true );
			unset( $lesson['course_id'] );
			$lessons[] = $lesson;
		}

		return rest_ensure_response(
			array(
				'id'          => $course_id,
				'title'       => (string) $course['title'],
				'summary'     => (string) $course['summary'],
				'description' => wpautop( (string) $course['description'] ),
				'level'       => (string) $course['level'],
				'duration'    => (string) $course['duration'],
				'lessons'     => $lessons,
				'progress'    => array(
					'total'               => (int) $state['total'],
					'completed'           => (int) $state['completed'],
					'percent'             => (int) $state['percent'],
					'quiz_lessons'        => (int) $state['quiz_lessons'],
					'passed_quiz_lessons' => (int) $state['passed_quiz_lessons'],
					'eligible'            => (bool) $state['eligible'],
					'status'              => (string) $state['status'],
				),
				'certificate' => $state['certificate'],
			)
		);
	}

	/**
	 * One owned lesson with protected video/attachment links and public quiz questions.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function lesson_detail( \WP_REST_Request $request ) {
		$user_id   = get_current_user_id();
		$course_id = absint( $request->get_param( 'id' ) );
		$lesson_id = absint( $request->get_param( 'lesson' ) );
		$course    = Courses::get_published( $course_id );
		if ( null === $course ) {
			return new \WP_Error( 'vk_course_not_found', 'دوره پیدا نشد.', array( 'status' => 404 ) );
		}

		$entitlement = self::require_entitlement( $user_id, 'course', $course_id );
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		$lesson = Courses::get_lesson( $course_id, $lesson_id );
		if ( null === $lesson ) {
			return new \WP_Error( 'vk_lesson_not_found', 'درس پیدا نشد.', array( 'status' => 404 ) );
		}

		$video = null;
		if ( '' !== Courses::video_path( $lesson_id ) ) {
			$video = ProtectedFiles::lesson_file_url( $lesson_id, 'video', $user_id );
			if ( ! is_wp_error( $video ) ) {
				$video['type'] = 'private';
			} else {
				$video = null;
			}
		} elseif ( '' !== Courses::video_url( $lesson_id ) ) {
			$video = array(
				'type' => 'external',
				'url'  => esc_url_raw( Courses::video_url( $lesson_id ) ),
			);
		}

		$attachment = null;
		if ( '' !== Courses::attachment_path( $lesson_id ) ) {
			$signed = ProtectedFiles::lesson_file_url( $lesson_id, 'attachment', $user_id );
			if ( ! is_wp_error( $signed ) ) {
				$attachment = array(
					'type'    => 'private',
					'name'    => Courses::attachment_name( $lesson_id ),
					'url'     => $signed['url'],
					'expires_at' => $signed['expires_at'],
				);
			}
		} elseif ( '' !== Courses::attachment_url( $lesson_id ) ) {
			$attachment = array(
				'type' => 'external',
				'name' => Courses::attachment_name( $lesson_id ),
				'url'  => esc_url_raw( Courses::attachment_url( $lesson_id ) ),
			);
		}

		$questions = Courses::quiz_questions( $lesson_id );
		$quiz      = null;
		if ( ! empty( $questions ) ) {
			$latest = Progress::latest_attempt( $user_id, $lesson_id );
			$quiz   = array(
				'questions'  => AcademyRules::public_questions( $questions ),
				'pass_score' => Courses::pass_score( $lesson_id ),
				'passed'     => Progress::has_passed_quiz( $user_id, $lesson_id ),
				'latest_score' => $latest ? (int) $latest['score'] : null,
			);
		}

		$completed_ids = Progress::completed_lesson_ids( $user_id, $course_id );

		return rest_ensure_response(
			array(
				'id'          => $lesson_id,
				'course_id'   => $course_id,
				'title'       => (string) $lesson['title'],
				'content'     => wpautop( (string) $lesson['content'] ),
				'duration'    => (string) $lesson['duration'],
				'completed'   => in_array( $lesson_id, $completed_ids, true ),
				'video'       => $video,
				'attachment'  => $attachment,
				'quiz'        => $quiz,
			)
		);
	}

	/**
	 * Mark a lesson complete (quiz lessons need a passed attempt first).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function complete_lesson( \WP_REST_Request $request ) {
		$user_id   = get_current_user_id();
		$course_id = absint( $request->get_param( 'id' ) );
		$lesson_id = absint( $request->get_param( 'lesson' ) );

		$entitlement = self::require_entitlement( $user_id, 'course', $course_id );
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		$state = Progress::complete_lesson( $user_id, $course_id, $lesson_id );
		if ( is_wp_error( $state ) ) {
			return $state;
		}

		return rest_ensure_response( array( 'ok' => true, 'state' => $state ) );
	}

	/**
	 * Submit a lesson quiz for grading.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function submit_quiz( \WP_REST_Request $request ) {
		$user_id   = get_current_user_id();
		$course_id = absint( $request->get_param( 'id' ) );
		$lesson_id = absint( $request->get_param( 'lesson' ) );

		$entitlement = self::require_entitlement( $user_id, 'course', $course_id );
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		$raw     = $request->get_param( 'answers' );
		$answers = array();
		if ( is_array( $raw ) ) {
			foreach ( $raw as $key => $value ) {
				$answers[ (string) $key ] = is_numeric( $value ) ? (int) $value : null;
			}
		}

		$result = Progress::submit_quiz( $user_id, $course_id, $lesson_id, $answers );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( array( 'ok' => true, 'attempt_id' => (int) $result['attempt_id'], 'result' => $result['result'], 'state' => $result['state'] ) );
	}

	/**
	 * Certificate of an owned completed course (issued when eligible).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function certificate( \WP_REST_Request $request ) {
		$user_id   = get_current_user_id();
		$course_id = absint( $request->get_param( 'id' ) );

		$entitlement = self::require_entitlement( $user_id, 'course', $course_id );
		if ( is_wp_error( $entitlement ) ) {
			return $entitlement;
		}

		$certificate = Certificates::get( $user_id, $course_id );
		if ( null === $certificate ) {
			$state = Progress::course_state( $user_id, $course_id );
			if ( empty( $state['eligible'] ) ) {
				return new \WP_Error( 'vk_certificate_not_eligible', 'هنوز همه‌ی درس‌ها و آزمون‌های دوره کامل نشده است.', array( 'status' => 409 ) );
			}

			$issued = Certificates::issue( $user_id, $course_id );
			if ( is_wp_error( $issued ) ) {
				return $issued;
			}
			$certificate = (array) $issued;
			Progress::sync( $user_id, $course_id );
		}

		return rest_ensure_response( Certificates::payload( (array) $certificate ) );
	}
}
