<?php
/**
 * REST endpoints for the contract builder (vk/v1/contracts/*).
 *
 * Templates are public; drafts belong to their owner and staff with the
 * service/review capabilities can read them for the expert review workflow.
 * Saving, versioning and rendering always run on the server; the AI
 * assistant only suggests text through the vk_legal_commerce_contract_assist
 * filter and never changes the document by itself.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ContractRest {

	/**
	 * Register routes under vk/v1.
	 *
	 * @return void
	 */
	public static function register_routes(): void {
		$auth = static function () {
			return is_user_logged_in();
		};

		$staff = static function () {
			return is_user_logged_in() && current_user_can( 'vk_manage_service_requests' );
		};

		register_rest_route(
			'vk/v1',
			'/contracts/templates',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'list_templates' ),
					'permission_callback' => '__return_true',
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/templates/(?P<id>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'get_template' ),
					'permission_callback' => '__return_true',
					'args'                => array(
						'id' => array( 'type' => 'integer', 'required' => true ),
					),
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/drafts',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'list_drafts' ),
					'permission_callback' => $auth,
				),
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'create_draft' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/drafts/(?P<id>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'get_draft' ),
					'permission_callback' => $auth,
					'args'                => array(
						'id' => array( 'type' => 'integer', 'required' => true ),
					),
				),
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'update_draft' ),
					'permission_callback' => $auth,
					'args'                => array(
						'id' => array( 'type' => 'integer', 'required' => true ),
					),
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/drafts/(?P<id>\d+)/versions/(?P<v>\d+)',
			array(
				array(
					'methods'             => \WP_REST_Server::READABLE,
					'callback'            => array( self::class, 'get_version' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/drafts/(?P<id>\d+)/restore',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'restore_version' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/drafts/(?P<id>\d+)/review',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'order_review' ),
					'permission_callback' => $auth,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/drafts/(?P<id>\d+)/review/confirm',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'confirm_review' ),
					'permission_callback' => $staff,
				),
			)
		);

		register_rest_route(
			'vk/v1',
			'/contracts/drafts/(?P<id>\d+)/assist',
			array(
				array(
					'methods'             => \WP_REST_Server::CREATABLE,
					'callback'            => array( self::class, 'assist' ),
					'permission_callback' => $auth,
				),
			)
		);
	}

	/**
	 * Published contract templates.
	 *
	 * @return \WP_REST_Response
	 */
	public static function list_templates(): \WP_REST_Response {
		return rest_ensure_response( array( 'items' => Templates::list_published() ) );
	}

	/**
	 * One published template.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function get_template( \WP_REST_Request $request ) {
		$template = Templates::get_published( absint( $request->get_param( 'id' ) ) );
		if ( null === $template ) {
			return new \WP_Error( 'vk_contract_template_not_found', 'قالب قرارداد پیدا نشد یا منتشر نشده است.', array( 'status' => 404 ) );
		}

		return rest_ensure_response( $template );
	}

	/**
	 * Drafts of the current user.
	 *
	 * @return \WP_REST_Response
	 */
	public static function list_drafts(): \WP_REST_Response {
		return rest_ensure_response( array( 'items' => Drafts::list_for( get_current_user_id() ) ) );
	}

	/**
	 * Create a draft from a template and values.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function create_draft( \WP_REST_Request $request ) {
		$template_id = absint( $request->get_param( 'template_id' ) );
		$values      = $request->get_param( 'values' );
		$values      = is_array( $values ) ? $values : array();

		$draft_id = Drafts::create( get_current_user_id(), $template_id, $values );
		if ( is_wp_error( $draft_id ) ) {
			return $draft_id;
		}

		return new \WP_REST_Response( Drafts::get( (int) $draft_id ), 201 );
	}

	/**
	 * One draft with its rendered document.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function get_draft( \WP_REST_Request $request ) {
		$draft = self::load_draft( $request );
		if ( is_wp_error( $draft ) ) {
			return $draft;
		}

		if ( ! Drafts::can_view( $draft, get_current_user_id() ) ) {
			return new \WP_Error( 'vk_contract_forbidden', 'به این پیش‌نویس دسترسی ندارید.', array( 'status' => 403 ) );
		}

		return rest_ensure_response( $draft );
	}

	/**
	 * Save new values; a new version is created when they changed.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function update_draft( \WP_REST_Request $request ) {
		$values = $request->get_param( 'values' );
		$values = is_array( $values ) ? $values : array();
		$note   = (string) $request->get_param( 'note' );

		$result = Drafts::update( absint( $request->get_param( 'id' ) ), get_current_user_id(), $values, $note );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( $result );
	}

	/**
	 * One version snapshot with its rendered document.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function get_version( \WP_REST_Request $request ) {
		$draft = self::load_draft( $request );
		if ( is_wp_error( $draft ) ) {
			return $draft;
		}

		if ( ! Drafts::can_view( $draft, get_current_user_id() ) ) {
			return new \WP_Error( 'vk_contract_forbidden', 'به این پیش‌نویس دسترسی ندارید.', array( 'status' => 403 ) );
		}

		$version  = absint( $request->get_param( 'v' ) );
		$snapshot = Drafts::version_snapshot( (int) $draft['id'], $version );
		if ( null === $snapshot ) {
			return new \WP_Error( 'vk_contract_version_not_found', 'نسخه‌ی انتخاب‌شده در تاریخچه نیست.', array( 'status' => 404 ) );
		}

		$definition = is_array( $draft['template'] ) ? $draft['template']['definition'] : TemplateSchema::normalize_definition( array() );
		$values     = isset( $snapshot['values'] ) && is_array( $snapshot['values'] ) ? array_map( 'strval', $snapshot['values'] ) : array();
		$rendered   = TemplateSchema::render(
			$definition,
			$values,
			array(
				'title' => (string) $draft['title'],
				'code'  => (string) $draft['code'],
			)
		);

		return rest_ensure_response(
			array(
				'version'  => (int) $snapshot['v'],
				'at'       => (string) $snapshot['at'],
				'note'     => (string) $snapshot['note'],
				'by'       => (int) $snapshot['by'],
				'values'   => $values,
				'rendered' => $rendered,
			)
		);
	}

	/**
	 * Restore an old version as a new version.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function restore_version( \WP_REST_Request $request ) {
		$draft = self::load_draft( $request );
		if ( is_wp_error( $draft ) ) {
			return $draft;
		}

		$result = Drafts::restore( (int) $draft['id'], get_current_user_id(), absint( $request->get_param( 'version' ) ) );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( $result );
	}

	/**
	 * Order the expert review of a draft with payment.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function order_review( \WP_REST_Request $request ) {
		$result = ReviewOrders::create( absint( $request->get_param( 'id' ) ), get_current_user_id() );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( $result );
	}

	/**
	 * Manually confirm an awaiting review payment (staff).
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function confirm_review( \WP_REST_Request $request ) {
		$result = ReviewOrders::confirm_manual( absint( $request->get_param( 'id' ) ), (string) $request->get_param( 'reference' ) );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( $result );
	}

	/**
	 * Assistant suggestions for one text field.
	 *
	 * The assistant only proposes text; the user inserts it and the saved
	 * contract is always rendered from the office-approved template.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function assist( \WP_REST_Request $request ) {
		$draft = self::load_draft( $request );
		if ( is_wp_error( $draft ) ) {
			return $draft;
		}

		if ( ! Drafts::can_view( $draft, get_current_user_id() ) ) {
			return new \WP_Error( 'vk_contract_forbidden', 'به این پیش‌نویس دسترسی ندارید.', array( 'status' => 403 ) );
		}

		$field_id = TemplateSchema::sanitize_id( (string) $request->get_param( 'field_id' ) );
		$field    = null;
		if ( is_array( $draft['template'] ) ) {
			foreach ( $draft['template']['definition']['fields'] as $candidate ) {
				if ( $candidate['id'] === $field_id ) {
					$field = $candidate;
					break;
				}
			}
		}

		$context = array(
			'draft_id'     => (int) $draft['id'],
			'template_id'  => (int) $draft['template_id'],
			'field_id'     => $field_id,
			'field_label'  => null !== $field ? (string) $field['label'] : '',
			'current_text' => sanitize_textarea_field( (string) $request->get_param( 'text' ) ),
			'code'         => (string) $draft['code'],
		);

		/**
		 * Filters assistant suggestions for one contract field.
		 *
		 * Return [ 'suggestions' => string[], 'message' => string ].
		 *
		 * @param array<string, mixed> $result  Empty array by default.
		 * @param array<string, mixed> $context Field context.
		 */
		$filtered = apply_filters( 'vk_legal_commerce_contract_assist', array(), $context );

		$suggestions = array();
		$message     = 'دستیار هوش مصنوعی هنوز به این سایت متصل نشده است؛ متنها از قالب مصوب دفتر ساخته می‌شوند و می‌توانید شروط اختصاصی را خودتان بنویسید.';

		if ( is_array( $filtered ) ) {
			if ( ! empty( $filtered['message'] ) && is_scalar( $filtered['message'] ) ) {
				$message = (string) $filtered['message'];
			}
			if ( ! empty( $filtered['suggestions'] ) && is_array( $filtered['suggestions'] ) ) {
				foreach ( $filtered['suggestions'] as $suggestion ) {
					if ( ! is_scalar( $suggestion ) ) {
						continue;
					}
					$suggestion = trim( sanitize_textarea_field( (string) $suggestion ) );
					if ( '' !== $suggestion && ! in_array( $suggestion, $suggestions, true ) ) {
						$suggestions[] = $suggestion;
					}
					if ( count( $suggestions ) >= 3 ) {
						break;
					}
				}
			}
		}

		return rest_ensure_response(
			array(
				'field_id'    => $field_id,
				'available'   => ! empty( $suggestions ),
				'suggestions' => $suggestions,
				'message'     => $message,
				'label'       => 'پیشنهاد دستیار — تصمیم و درج با شماست',
			)
		);
	}

	/**
	 * Load the draft named by the id parameter.
	 *
	 * @param \WP_REST_Request $request Request.
	 * @return array<string, mixed>|\WP_Error
	 */
	private static function load_draft( \WP_REST_Request $request ) {
		$draft = Drafts::get( absint( $request->get_param( 'id' ) ) );
		if ( null === $draft ) {
			return new \WP_Error( 'vk_contract_not_found', 'پیش‌نویس پیدا نشد.', array( 'status' => 404 ) );
		}

		return $draft;
	}
}
