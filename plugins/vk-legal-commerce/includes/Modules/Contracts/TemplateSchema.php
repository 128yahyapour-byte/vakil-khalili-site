<?php
/**
 * Contract template schema: definition normalization, form validation and
 * contract rendering. Pure (no WordPress calls) so it can be unit-tested
 * with plain PHP in CI.
 *
 * A template definition is a plain array:
 *   description : string
 *   intro       : string  (optional preamble, supports {{field_id}})
 *   fields      : list of { id, label, type, step, required, placeholder, options, show_if }
 *   clauses     : list of { id, title, text, type (general|specific), show_if }
 *
 * Field and clause text may reference values with {{field_id}}. Conditional
 * fields and clauses declare show_if: { field, equals } or { field, in: [...] }.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class TemplateSchema {

	const STEPS = array(
		'parties'  => 'اطلاعات طرفین',
		'subject'  => 'موضوع قرارداد',
		'general'  => 'شروط عمومی',
		'specific' => 'شروط اختصاصی',
	);

	const FIELD_TYPES = array(
		'text'     => 'متن کوتاه',
		'textarea' => 'متن بلند',
		'number'   => 'عدد',
		'select'   => 'انتخابی',
		'checkbox' => 'تیک‌دنی',
	);

	const CLAUSE_TYPES = array( 'general', 'specific' );

	const PLACEHOLDER = '………………';

	const MAX_TEXT_LENGTH     = 2000;
	const MAX_TEXTAREA_LENGTH = 20000;

	/**
	 * Allowed form steps.
	 *
	 * @return array<string, string>
	 */
	public static function steps(): array {
		return self::STEPS;
	}

	/**
	 * Allowed field types.
	 *
	 * @return array<string, string>
	 */
	public static function field_types(): array {
		return self::FIELD_TYPES;
	}

	/**
	 * Convert Persian and Arabic digits to Latin digits.
	 *
	 * @param string $value Input text.
	 * @return string
	 */
	public static function to_latin_digits( string $value ): string {
		return strtr(
			$value,
			array(
				'۰' => '0',
				'۱' => '1',
				'۲' => '2',
				'۳' => '3',
				'۴' => '4',
				'۵' => '5',
				'۶' => '6',
				'۷' => '7',
				'۸' => '8',
				'۹' => '9',
				'٠' => '0',
				'١' => '1',
				'٢' => '2',
				'٣' => '3',
				'٤' => '4',
				'٥' => '5',
				'٦' => '6',
				'٧' => '7',
				'٨' => '8',
				'٩' => '9',
			)
		);
	}

	/**
	 * Normalize a field or clause identifier.
	 *
	 * @param string $id Raw id.
	 * @return string Lowercase id with only a-z, 0-9 and underscores, or ''.
	 */
	public static function sanitize_id( string $id ): string {
		$id = strtolower( trim( $id ) );
		$id = (string) preg_replace( '/[^a-z0-9_]+/', '_', $id );

		return trim( $id, '_' );
	}

	/**
	 * Normalize a show_if condition; returns null when unusable.
	 *
	 * @param mixed $condition Raw condition.
	 * @return array<string, mixed>|null
	 */
	public static function normalize_condition( mixed $condition ): ?array {
		if ( ! is_array( $condition ) ) {
			return null;
		}

		$field = self::sanitize_id( (string) ( $condition['field'] ?? '' ) );
		if ( '' === $field ) {
			return null;
		}

		if ( array_key_exists( 'in', $condition ) && is_array( $condition['in'] ) ) {
			$values = array();
			foreach ( $condition['in'] as $value ) {
				if ( is_scalar( $value ) ) {
					$values[] = (string) $value;
				}
			}

			return array(
				'field' => $field,
				'in'    => $values,
			);
		}

		if ( array_key_exists( 'equals', $condition ) ) {
			$expected = $condition['equals'];
			if ( is_bool( $expected ) || is_scalar( $expected ) ) {
				return array(
					'field'  => $field,
					'equals' => is_bool( $expected ) ? $expected : (string) $expected,
				);
			}
		}

		return null;
	}

	/**
	 * Normalize a raw template definition into the canonical structure.
	 *
	 * @param array<string, mixed> $raw Raw definition.
	 * @return array<string, mixed>
	 */
	public static function normalize_definition( array $raw ): array {
		$definition = array(
			'description' => isset( $raw['description'] ) && is_scalar( $raw['description'] ) ? trim( (string) $raw['description'] ) : '',
			'intro'       => isset( $raw['intro'] ) && is_scalar( $raw['intro'] ) ? trim( (string) $raw['intro'] ) : '',
			'fields'      => array(),
			'clauses'     => array(),
		);

		$seen_fields = array();
		foreach ( isset( $raw['fields'] ) && is_array( $raw['fields'] ) ? $raw['fields'] : array() as $field ) {
			if ( ! is_array( $field ) ) {
				continue;
			}
			$id = self::sanitize_id( (string) ( $field['id'] ?? '' ) );
			if ( '' === $id || isset( $seen_fields[ $id ] ) ) {
				continue;
			}
			$seen_fields[ $id ] = true;

			$type = (string) ( $field['type'] ?? 'text' );
			if ( ! isset( self::FIELD_TYPES[ $type ] ) ) {
				$type = 'text';
			}

			$step = (string) ( $field['step'] ?? 'subject' );
			if ( ! isset( self::STEPS[ $step ] ) ) {
				$step = 'subject';
			}

			$options = array();
			if ( 'select' === $type && isset( $field['options'] ) && is_array( $field['options'] ) ) {
				foreach ( $field['options'] as $option ) {
					if ( ! is_scalar( $option ) ) {
						continue;
					}
					$option = trim( (string) $option );
					if ( '' !== $option && ! in_array( $option, $options, true ) ) {
						$options[] = $option;
					}
				}
			}

			$definition['fields'][] = array(
				'id'          => $id,
				'label'       => isset( $field['label'] ) && is_scalar( $field['label'] ) ? trim( (string) $field['label'] ) : $id,
				'type'        => $type,
				'step'        => $step,
				'required'    => ! empty( $field['required'] ),
				'placeholder' => isset( $field['placeholder'] ) && is_scalar( $field['placeholder'] ) ? trim( (string) $field['placeholder'] ) : '',
				'options'     => $options,
				'show_if'     => self::normalize_condition( $field['show_if'] ?? null ),
			);
		}

		$seen_clauses = array();
		$position     = 0;
		foreach ( isset( $raw['clauses'] ) && is_array( $raw['clauses'] ) ? $raw['clauses'] : array() as $clause ) {
			if ( ! is_array( $clause ) ) {
				continue;
			}
			$position++;
			$id = self::sanitize_id( (string) ( $clause['id'] ?? '' ) );
			if ( '' === $id ) {
				$id = 'c' . $position;
			}
			if ( isset( $seen_clauses[ $id ] ) ) {
				continue;
			}
			$seen_clauses[ $id ] = true;

			$type = (string) ( $clause['type'] ?? 'general' );
			if ( ! in_array( $type, self::CLAUSE_TYPES, true ) ) {
				$type = 'general';
			}

			$definition['clauses'][] = array(
				'id'      => $id,
				'type'    => $type,
				'title'   => isset( $clause['title'] ) && is_scalar( $clause['title'] ) ? trim( (string) $clause['title'] ) : '',
				'text'    => isset( $clause['text'] ) && is_scalar( $clause['text'] ) ? trim( (string) $clause['text'] ) : '',
				'show_if' => self::normalize_condition( $clause['show_if'] ?? null ),
			);
		}

		return $definition;
	}

	/**
	 * Validate a raw template definition.
	 *
	 * @param array<string, mixed> $raw Raw definition.
	 * @return string[] List of human-readable errors (empty when valid).
	 */
	public static function validate_definition( array $raw ): array {
		$errors = array();
		$fields = isset( $raw['fields'] ) && is_array( $raw['fields'] ) ? $raw['fields'] : array();

		if ( empty( $fields ) ) {
			$errors[] = 'قالب باید دست‌کم یک فیلد داشته باشد.';
		}

		$known_fields = array();
		$position     = 0;
		foreach ( $fields as $field ) {
			$position++;
			if ( ! is_array( $field ) ) {
				$errors[] = 'فیلد شماره‌ی ' . $position . ' ساختار درست ندارد.';
				continue;
			}

			$id    = self::sanitize_id( (string) ( $field['id'] ?? '' ) );
			$label = '' !== $id ? $id : '#' . $position;

			if ( '' === $id ) {
				$errors[] = 'شناسه‌ی فیلد شماره‌ی ' . $position . ' خالی یا نامعتبر است (فقط حروف لاتین کوچک، عدد و _).';
			} elseif ( isset( $known_fields[ $id ] ) ) {
				$errors[] = 'شناسه‌ی فیلد «' . $id . '» تکراری است.';
			} else {
				$known_fields[ $id ] = true;
			}

			if ( '' === trim( (string) ( $field['label'] ?? '' ) ) ) {
				$errors[] = 'برچسب فیلد «' . $label . '» خالی است.';
			}

			$type = (string) ( $field['type'] ?? 'text' );
			if ( ! isset( self::FIELD_TYPES[ $type ] ) ) {
				$errors[] = 'نوع فیلد «' . $label . '» ناشناخته است: ' . $type;
			}

			$step = (string) ( $field['step'] ?? 'subject' );
			if ( ! isset( self::STEPS[ $step ] ) ) {
				$errors[] = 'مرحله‌ی فیلد «' . $label . '» ناشناخته است: ' . $step;
			}

			if ( 'select' === $type ) {
				$options = 0;
				foreach ( isset( $field['options'] ) && is_array( $field['options'] ) ? $field['options'] : array() as $option ) {
					if ( is_scalar( $option ) && '' !== trim( (string) $option ) ) {
						$options++;
					}
				}
				if ( 0 === $options ) {
					$errors[] = 'فیلد انتخابی «' . $label . '» باید دست‌کم یک گزینه داشته باشد.';
				}
			}
		}

		foreach ( $fields as $field ) {
			if ( ! is_array( $field ) || empty( $field['show_if'] ) ) {
				continue;
			}
			$self_id = self::sanitize_id( (string) ( $field['id'] ?? '' ) );
			$where   = '' !== $self_id ? 'فیلد «' . $self_id . '»' : 'یکی از فیلدها';
			$ref     = self::sanitize_id( (string) ( is_array( $field['show_if'] ) ? ( $field['show_if']['field'] ?? '' ) : '' ) );
			if ( null === self::normalize_condition( $field['show_if'] ) ) {
				$errors[] = 'شرط نمایش ' . $where . ' کامل نیست (کلید field و equals یا in لازم است).';
			} elseif ( ! isset( $known_fields[ $ref ] ) ) {
				$errors[] = 'شرط نمایش ' . $where . ' به فیلد ناموجود «' . $ref . '» اشاره می‌کند.';
			} elseif ( '' !== $self_id && $self_id === $ref ) {
				$errors[] = 'فیلد «' . $self_id . '» نمی‌تواند شرط نمایش خودش را تعیین کند.';
			}
		}

		$clauses     = isset( $raw['clauses'] ) && is_array( $raw['clauses'] ) ? $raw['clauses'] : array();
		$known_clause = array();
		$position     = 0;
		foreach ( $clauses as $clause ) {
			$position++;
			if ( ! is_array( $clause ) ) {
				$errors[] = 'ماده‌ی شماره‌ی ' . $position . ' ساختار درست ندارد.';
				continue;
			}
			$cid = self::sanitize_id( (string) ( $clause['id'] ?? '' ) );
			if ( '' !== $cid ) {
				if ( isset( $known_clause[ $cid ] ) ) {
					$errors[] = 'شناسه‌ی ماده‌ی «' . $cid . '» تکراری است.';
				}
				$known_clause[ $cid ] = true;
			}
			if ( '' === trim( (string) ( $clause['text'] ?? '' ) ) ) {
				$errors[] = 'متن ماده‌ی شماره‌ی ' . $position . ' خالی است.';
			}
			$ctype = (string) ( $clause['type'] ?? 'general' );
			if ( ! in_array( $ctype, self::CLAUSE_TYPES, true ) ) {
				$errors[] = 'نوع ماده‌ی شماره‌ی ' . $position . ' باید general یا specific باشد.';
			}
			if ( ! empty( $clause['show_if'] ) ) {
				if ( null === self::normalize_condition( $clause['show_if'] ) ) {
					$errors[] = 'شرط نمایش ماده‌ی شماره‌ی ' . $position . ' کامل نیست.';
				} else {
					$ref = self::sanitize_id( (string) ( $clause['show_if']['field'] ?? '' ) );
					if ( ! isset( $known_fields[ $ref ] ) ) {
						$errors[] = 'شرط نمایش ماده‌ی شماره‌ی ' . $position . ' به فیلد ناموجود «' . $ref . '» اشاره می‌کند.';
					}
				}
			}
		}

		return $errors;
	}

	/**
	 * Whether a field or clause is visible for the given values.
	 *
	 * @param array<string, mixed> $item   Field or clause with optional show_if.
	 * @param array<string, string> $values Current form values.
	 * @return bool
	 */
	public static function is_visible( array $item, array $values ): bool {
		$condition = isset( $item['show_if'] ) ? self::normalize_condition( $item['show_if'] ) : null;
		if ( null === $condition ) {
			return true;
		}

		$current = isset( $values[ $condition['field'] ] ) ? (string) $values[ $condition['field'] ] : '';

		if ( array_key_exists( 'in', $condition ) ) {
			return in_array( $current, array_map( 'strval', (array) $condition['in'] ), true );
		}

		if ( array_key_exists( 'equals', $condition ) ) {
			$expected = $condition['equals'];
			if ( is_bool( $expected ) ) {
				return ( ( '' !== $current && '0' !== $current ) ) === $expected;
			}

			return $current === (string) $expected;
		}

		return true;
	}

	/**
	 * Visible fields for the given values, in template order.
	 *
	 * @param array<string, mixed>  $definition Normalized definition.
	 * @param array<string, string> $values     Current form values.
	 * @return array<int, array<string, mixed>>
	 */
	public static function visible_fields( array $definition, array $values ): array {
		$out = array();
		foreach ( isset( $definition['fields'] ) ? $definition['fields'] : array() as $field ) {
			if ( self::is_visible( $field, $values ) ) {
				$out[] = $field;
			}
		}

		return $out;
	}

	/**
	 * Keep only template fields and normalize their values for storage.
	 *
	 * Invalid values are kept as entered so validate_values() can report them.
	 *
	 * @param array<string, mixed>              $definition Normalized definition.
	 * @param array<string, mixed>              $values     Raw form values.
	 * @return array<string, string>
	 */
	public static function sanitize_values( array $definition, array $values ): array {
		$clean = array();

		foreach ( isset( $definition['fields'] ) ? $definition['fields'] : array() as $field ) {
			$id  = (string) $field['id'];
			$raw = $values[ $id ] ?? '';

			if ( is_array( $raw ) || is_object( $raw ) ) {
				$raw = '';
			}

			$value = trim( (string) $raw );

			if ( 'checkbox' === $field['type'] ) {
				$value = in_array( strtolower( $value ), array( '1', 'on', 'true', 'yes', 'بله' ), true ) ? '1' : '';
			}

			if ( 'number' === $field['type'] ) {
				$value = trim( self::to_latin_digits( $value ) );
			}

			$limit = 'textarea' === $field['type'] ? self::MAX_TEXTAREA_LENGTH : self::MAX_TEXT_LENGTH;
			if ( function_exists( 'mb_substr' ) ) {
				$value = mb_substr( $value, 0, $limit );
			} else {
				$value = substr( $value, 0, $limit );
			}

			$clean[ $id ] = $value;
		}

		return $clean;
	}

	/**
	 * Validate sanitized values against the template.
	 *
	 * Hidden conditional fields are not validated.
	 *
	 * @param array<string, mixed>  $definition Normalized definition.
	 * @param array<string, string> $values     Sanitized values.
	 * @return array<string, string> Map of field id => error message.
	 */
	public static function validate_values( array $definition, array $values ): array {
		$errors = array();

		foreach ( self::visible_fields( $definition, $values ) as $field ) {
			$id       = (string) $field['id'];
			$value    = isset( $values[ $id ] ) ? (string) $values[ $id ] : '';
			$required = ! empty( $field['required'] );

			if ( 'checkbox' === $field['type'] ) {
				if ( $required && '1' !== $value ) {
					$errors[ $id ] = 'این گزینه باید علامت زده شود.';
				}
				continue;
			}

			if ( '' === $value ) {
				if ( $required ) {
					$errors[ $id ] = 'این فیلد الزامی است.';
				}
				continue;
			}

			if ( 'number' === $field['type'] && 1 !== preg_match( '/^-?\d+(\.\d+)?$/', self::to_latin_digits( $value ) ) ) {
				$errors[ $id ] = 'عدد معتبر وارد کنید.';
				continue;
			}

			if ( 'select' === $field['type'] ) {
				$options = isset( $field['options'] ) && is_array( $field['options'] ) ? array_map( 'strval', $field['options'] ) : array();
				if ( ! in_array( $value, $options, true ) ) {
					$errors[ $id ] = 'گزینه‌ی معتبر انتخاب کنید.';
				}
			}
		}

		return $errors;
	}

	/**
	 * Replace {{field_id}} placeholders with values.
	 *
	 * @param string                $text       Text with placeholders.
	 * @param array<string, mixed>  $definition Normalized definition.
	 * @param array<string, string> $values     Sanitized values.
	 * @return string
	 */
	public static function replace_placeholders( string $text, array $definition, array $values ): string {
		if ( false === strpos( $text, '{{' ) ) {
			return $text;
		}

		$fields = array();
		foreach ( isset( $definition['fields'] ) ? $definition['fields'] : array() as $field ) {
			$fields[ (string) $field['id'] ] = $field;
		}

		return (string) preg_replace_callback(
			'/\{\{\s*([a-z0-9_]+)\s*\}\}/',
			static function ( array $matches ) use ( $fields, $values ): string {
				$id = (string) $matches[1];
				if ( ! isset( $fields[ $id ] ) ) {
					return (string) $matches[0];
				}

				return self::display_value( $fields[ $id ], $values[ $id ] ?? '' );
			},
			$text
		);
	}

	/**
	 * Human-readable value used inside contract text.
	 *
	 * @param array<string, mixed> $field Field definition.
	 * @param mixed                $value Stored value.
	 * @return string
	 */
	public static function display_value( array $field, mixed $value ): string {
		$value = is_scalar( $value ) ? (string) $value : '';

		if ( 'checkbox' === $field['type'] ) {
			return '1' === $value ? 'بله' : 'خیر';
		}

		if ( '' === trim( $value ) ) {
			return self::PLACEHOLDER;
		}

		return trim( $value );
	}

	/**
	 * Render the contract document from a template and its values.
	 *
	 * @param array<string, mixed>  $definition Normalized definition.
	 * @param array<string, string> $values     Sanitized values.
	 * @param array<string, mixed>  $meta       Optional title and code.
	 * @return array<string, mixed>
	 */
	public static function render( array $definition, array $values, array $meta = array() ): array {
		$title = isset( $meta['title'] ) && is_scalar( $meta['title'] ) ? trim( (string) $meta['title'] ) : '';
		if ( '' === $title ) {
			$title = 'قرارداد';
		}

		$intro  = self::replace_placeholders( (string) ( $definition['intro'] ?? '' ), $definition, $values );
		$blocks = array();
		$lines  = array();

		if ( '' !== trim( $intro ) ) {
			$lines[] = $intro;
		}

		foreach ( isset( $definition['clauses'] ) ? $definition['clauses'] : array() as $clause ) {
			if ( ! self::is_visible( $clause, $values ) ) {
				continue;
			}

			$text    = self::replace_placeholders( (string) $clause['text'], $definition, $values );
			$heading = (string) $clause['title'];
			$blocks[] = array(
				'id'    => (string) $clause['id'],
				'type'  => (string) $clause['type'],
				'title' => $heading,
				'text'  => $text,
			);
			$lines[] = '' !== $heading ? $heading . "\n" . $text : $text;
		}

		return array(
			'title'  => $title,
			'code'   => isset( $meta['code'] ) && is_scalar( $meta['code'] ) ? (string) $meta['code'] : '',
			'intro'  => $intro,
			'blocks' => $blocks,
			'text'   => implode( "\n\n", $lines ),
		);
	}

	/**
	 * Sample template definition used by the admin panel and tests.
	 *
	 * @return array<string, mixed>
	 */
	public static function sample_definition(): array {
		return array(
			'description' => 'قالب نمونه برای قرارداد با شرط وجه التزام',
			'intro'       => 'این قرارداد در تاریخ ……………… میان طرفین زیر منعقد شد و طرفین با آگاهی کامل از مفاد آن را پذیرفتند.',
			'fields'      => array(
				array(
					'id'       => 'first_party_name',
					'label'    => 'نام طرف اول',
					'type'     => 'text',
					'step'     => 'parties',
					'required' => true,
				),
				array(
					'id'       => 'second_party_name',
					'label'    => 'نام طرف دوم',
					'type'     => 'text',
					'step'     => 'parties',
					'required' => true,
				),
				array(
					'id'       => 'subject',
					'label'    => 'موضوع قرارداد',
					'type'     => 'textarea',
					'step'     => 'subject',
					'required' => true,
				),
				array(
					'id'       => 'has_penalty',
					'label'    => 'شرط وجه التزام',
					'type'     => 'checkbox',
					'step'     => 'general',
					'required' => false,
				),
				array(
					'id'       => 'penalty_amount',
					'label'    => 'مبلغ وجه التزام (ریال)',
					'type'     => 'number',
					'step'     => 'general',
					'required' => true,
					'show_if'  => array(
						'field'  => 'has_penalty',
						'equals' => true,
					),
				),
				array(
					'id'       => 'special_terms',
					'label'    => 'شروط اختصاصی مورد توافق',
					'type'     => 'textarea',
					'step'     => 'specific',
					'required' => false,
				),
			),
			'clauses'     => array(
				array(
					'id'    => 'parties',
					'type'  => 'general',
					'title' => 'ماده ۱ — طرفین قرارداد',
					'text'  => 'طرف اول: {{first_party_name}} و طرف دوم: {{second_party_name}} با اراده و اختیار کامل این قرارداد را امضا کردند.',
				),
				array(
					'id'    => 'subject',
					'type'  => 'general',
					'title' => 'ماده ۲ — موضوع قرارداد',
					'text'  => 'موضوع قرارداد عبارت است از: {{subject}}',
				),
				array(
					'id'      => 'penalty',
					'type'    => 'specific',
					'title'   => 'ماده ۳ — وجه التزام',
					'text'    => 'در صورت تأخیر در انجام تعهد، متعهد مکلف است مبلغ {{penalty_amount}} ریال بهعنوان وجه التزام بپردازد.',
					'show_if' => array(
						'field'  => 'has_penalty',
						'equals' => true,
					),
				),
				array(
					'id'    => 'special',
					'type'  => 'specific',
					'title' => 'ماده ۴ — شروط اختصاصی',
					'text'  => '{{special_terms}}',
				),
			),
		);
	}
}
