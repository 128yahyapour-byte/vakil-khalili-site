<?php
/**
 * Framework-free tests for the contract builder core: template schema,
 * conditional fields, validation, rendering, document codes, exports and
 * access rules.
 *
 * The tested classes are pure; they load without WordPress so this runner
 * works with plain `php tests/contracts-tests.php` in CI before a staging
 * environment exists.
 *
 * @package VKLegalCommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

require __DIR__ . '/../includes/Modules/Contracts/TemplateSchema.php';
require __DIR__ . '/../includes/Modules/Contracts/DocumentCode.php';
require __DIR__ . '/../includes/Modules/Contracts/ContractAccess.php';
require __DIR__ . '/../includes/Modules/Contracts/Exporter.php';

use VKLegalCommerce\Modules\Contracts\ContractAccess;
use VKLegalCommerce\Modules\Contracts\DocumentCode;
use VKLegalCommerce\Modules\Contracts\Exporter;
use VKLegalCommerce\Modules\Contracts\TemplateSchema;

$failures = 0;
$checks   = 0;

function check( string $name, bool $condition ): void {
	global $failures, $checks;
	$checks++;
	if ( ! $condition ) {
		$failures++;
		echo "FAIL: {$name}\n";
	}
}

/* ---------- تعریف قالب: نرمال‌سازی و اعتبارسنجی ---------- */

$sample = TemplateSchema::sample_definition();

check( 'sample definition is valid', array() === TemplateSchema::validate_definition( $sample ) );

$normalized = TemplateSchema::normalize_definition(
	array(
		'description' => '  توضیح  ',
		'intro'       => '  مقدمه  ',
		'fields'      => array(
			array( 'id' => 'Party One', 'label' => 'طرف اول', 'type' => 'text', 'step' => 'parties', 'required' => 1 ),
			array( 'id' => 'party_one', 'label' => 'تکراری', 'type' => 'text', 'step' => 'parties' ),
			array( 'id' => 'bad_type', 'label' => 'نوع', 'type' => 'video', 'step' => 'nowhere' ),
			array( 'id' => 'pick', 'label' => 'انتخابی', 'type' => 'select', 'step' => 'subject', 'options' => array( ' الف ', 'ب', '', 'ب', array( 'x' ) ) ),
			array( 'id' => 'cond', 'label' => 'شرطی', 'type' => 'text', 'step' => 'general', 'show_if' => array( 'field' => 'pick', 'equals' => 'ب' ) ),
		),
		'clauses'     => array(
			array( 'id' => '', 'title' => 'ماده یک', 'text' => 'متن ماده' ),
			array( 'id' => '', 'type' => 'strange', 'text' => 'متن دیگر' ),
			array( 'id' => 'c1', 'type' => 'specific', 'title' => 'تکراری', 'text' => 'متن سوم' ),
		),
	)
);

check( 'id normalized to lowercase underscore', 'party_one' === $normalized['fields'][0]['id'] );
check( 'duplicate field id dropped', count( $normalized['fields'] ) === 4 );
check( 'unknown type falls back to text', 'text' === $normalized['fields'][1]['type'] );
check( 'unknown step falls back to subject', 'subject' === $normalized['fields'][1]['step'] );
check( 'boolean required normalized', true === $normalized['fields'][0]['required'] );
check( 'select options trimmed and unique', array( 'الف', 'ب' ) === $normalized['fields'][2]['options'] );
check( 'show_if condition normalized', array( 'field' => 'pick', 'equals' => 'ب' ) === $normalized['fields'][3]['show_if'] );
check( 'description trimmed', 'توضیح' === $normalized['description'] );
check( 'clause id defaults to c<position>', 'c1' === $normalized['clauses'][0]['id'] && 'c2' === $normalized['clauses'][1]['id'] );
check( 'invalid clause type falls back to general', 'general' === $normalized['clauses'][1]['type'] );
check( 'duplicate clause id (c1) dropped', count( $normalized['clauses'] ) === 2 );

check( 'no fields is an error', in_array( 'قالب باید دست‌کم یک فیلد داشته باشد.', TemplateSchema::validate_definition( array( 'fields' => array() ) ), true ) );

$dup_errors = TemplateSchema::validate_definition(
	array(
		'fields' => array(
			array( 'id' => 'x', 'label' => 'یک', 'type' => 'text', 'step' => 'subject' ),
			array( 'id' => 'x', 'label' => 'دو', 'type' => 'text', 'step' => 'subject' ),
		),
	)
);
check( 'duplicate field id reported', count( $dup_errors ) === 1 && false !== strpos( $dup_errors[0], 'x' ) );

$type_errors = TemplateSchema::validate_definition(
	array(
		'fields' => array(
			array( 'id' => 'pick', 'label' => 'انتخابی', 'type' => 'select', 'step' => 'subject', 'options' => array() ),
			array( 'id' => 'bad', 'label' => 'بد', 'type' => 'video', 'step' => 'nowhere' ),
		),
	)
);
check( 'select without options reported', 3 <= count( $type_errors ) );
$joined = implode( ' ', $type_errors );
check( 'select options error text', false !== strpos( $joined, 'گزینه' ) );
check( 'unknown type error text', false !== strpos( $joined, 'نوع فیلد' ) );
check( 'unknown step error text', false !== strpos( $joined, 'مرحله' ) );

$cond_errors = TemplateSchema::validate_definition(
	array(
		'fields'  => array(
			array( 'id' => 'a', 'label' => 'الف', 'type' => 'text', 'step' => 'subject', 'show_if' => array( 'field' => 'missing', 'equals' => 'x' ) ),
			array( 'id' => 'b', 'label' => 'ب', 'type' => 'text', 'step' => 'subject', 'show_if' => array( 'field' => 'b', 'equals' => 'x' ) ),
		),
		'clauses' => array(
			array( 'id' => 'c1', 'type' => 'general', 'text' => 'متن', 'show_if' => array( 'field' => 'missing', 'equals' => 'x' ) ),
			array( 'id' => 'c2', 'type' => 'general', 'text' => '' ),
			array( 'id' => 'c3', 'type' => 'other', 'text' => 'متن' ),
		),
	)
);
$cond_joined = implode( ' ', $cond_errors );
check( 'show_if unknown field reported', false !== strpos( $cond_joined, 'ناموجود' ) );
check( 'self reference condition reported', false !== strpos( $cond_joined, 'خودش' ) );
check( 'empty clause text reported', false !== strpos( $cond_joined, 'متن ماده' ) || false !== strpos( $cond_joined, 'خالی' ) );
check( 'clause type error reported', false !== strpos( $cond_joined, 'general یا specific' ) );

/* ---------- فیلدهای شرطی ---------- */

$def = TemplateSchema::normalize_definition( $sample );

check( 'unconditional field visible', TemplateSchema::is_visible( $def['fields'][0], array() ) );

$penalty_field = null;
$penalty_clause = null;
foreach ( $def['fields'] as $field ) {
	if ( 'penalty_amount' === $field['id'] ) {
		$penalty_field = $field;
	}
}
foreach ( $def['clauses'] as $clause ) {
	if ( 'penalty' === $clause['id'] ) {
		$penalty_clause = $clause;
	}
}
check( 'conditional field found', null !== $penalty_field && null !== $penalty_clause );

check( 'conditional field hidden when unchecked', ! TemplateSchema::is_visible( $penalty_field, array( 'has_penalty' => '' ) ) );
check( 'conditional field shown when checked', TemplateSchema::is_visible( $penalty_field, array( 'has_penalty' => '1' ) ) );
check( 'conditional clause hidden when unchecked', ! TemplateSchema::is_visible( $penalty_clause, array() ) );
check( 'conditional clause shown when checked', TemplateSchema::is_visible( $penalty_clause, array( 'has_penalty' => '1' ) ) );

$in_condition = array( 'show_if' => array( 'field' => 'kind', 'in' => array( 'a', 'b' ) ) );
check( 'in condition matches listed value', TemplateSchema::is_visible( $in_condition, array( 'kind' => 'b' ) ) );
check( 'in condition rejects other value', ! TemplateSchema::is_visible( $in_condition, array( 'kind' => 'c' ) ) );
check( 'in condition empty value rejected', ! TemplateSchema::is_visible( $in_condition, array() ) );
check( 'equals condition strict string compare', ! TemplateSchema::is_visible( array( 'show_if' => array( 'field' => 'kind', 'equals' => '1' ) ), array( 'kind' => '01' ) ) );
check( 'malformed condition is visible', TemplateSchema::is_visible( array( 'show_if' => array( 'nonsense' => true ) ), array() ) );

/* ---------- پاک‌سازی و اعتبارسنجی مقدارها ---------- */

$clean = TemplateSchema::sanitize_values(
	$def,
	array(
		'first_party_name' => '  علی  ',
		'second_party_name' => 'مریم',
		'subject'          => 'اجاره‌ی ملک',
		'has_penalty'      => 'on',
		'penalty_amount'   => '۱۲۳۴۵',
		'unknown_field'    => 'نادیده',
	)
);
check( 'unknown field dropped', ! array_key_exists( 'unknown_field', $clean ) );
check( 'value trimmed', 'علی' === $clean['first_party_name'] );
check( 'checkbox on normalized to 1', '1' === $clean['has_penalty'] );
check( 'persian digits converted for number', '12345' === $clean['penalty_amount'] );

$partial = TemplateSchema::sanitize_values( $def, array( 'first_party_name' => 'علی' ) );
$errors  = TemplateSchema::validate_values( $def, $partial );
check( 'required empty field reported', isset( $errors['second_party_name'] ) && isset( $errors['subject'] ) );
check( 'filled required field accepted', ! isset( $errors['first_party_name'] ) );
check( 'hidden conditional field not required', ! isset( $errors['penalty_amount'] ) );

$with_penalty          = $partial;
$with_penalty['has_penalty'] = '1';
$errors_penalty        = TemplateSchema::validate_values( $def, $with_penalty );
check( 'visible conditional field becomes required', isset( $errors_penalty['penalty_amount'] ) );

$bad_number                    = $with_penalty;
$bad_number['penalty_amount']  = '۱۲abc';
$errors_number                 = TemplateSchema::validate_values( $def, $bad_number );
check( 'invalid number rejected', isset( $errors_number['penalty_amount'] ) && false !== strpos( $errors_number['penalty_amount'], 'عدد' ) );

$select_def = TemplateSchema::normalize_definition(
	array(
		'fields' => array(
			array( 'id' => 'kind', 'label' => 'نوع', 'type' => 'select', 'step' => 'subject', 'options' => array( 'الف', 'ب' ), 'required' => true ),
			array( 'id' => 'agree', 'label' => 'تأیید', 'type' => 'checkbox', 'step' => 'general', 'required' => true ),
		),
	)
);
check( 'empty required select reported', isset( TemplateSchema::validate_values( $select_def, array( 'kind' => '', 'agree' => '1' ) )['kind'] ) );
check( 'invalid select option reported', isset( TemplateSchema::validate_values( $select_def, array( 'kind' => 'ج', 'agree' => '1' ) )['kind'] ) );
check( 'valid select option accepted', ! isset( TemplateSchema::validate_values( $select_def, array( 'kind' => 'الف', 'agree' => '1' ) )['kind'] ) );
check( 'required checkbox must be checked', isset( TemplateSchema::validate_values( $select_def, array( 'kind' => 'الف', 'agree' => '' ) )['agree'] ) );
check( 'checked checkbox accepted', array() === TemplateSchema::validate_values( $select_def, array( 'kind' => 'الف', 'agree' => '1' ) ) );

/* ---------- جای‌گذاری و رندر سند ---------- */

$values = array(
	'first_party_name'  => 'علی',
	'second_party_name' => 'مریم',
	'subject'           => 'اجاره‌ی یک واحد مسکونی',
	'has_penalty'       => '1',
	'penalty_amount'    => '5000000',
	'special_terms'     => '',
);

check( 'display value for checkbox yes', 'بله' === TemplateSchema::display_value( array( 'type' => 'checkbox' ), '1' ) );
check( 'display value for checkbox no', 'خیر' === TemplateSchema::display_value( array( 'type' => 'checkbox' ), '' ) );
check( 'empty value shows placeholder', TemplateSchema::PLACEHOLDER === TemplateSchema::display_value( array( 'type' => 'text' ), '   ' ) );
check( 'placeholder replaced', 'طرف: علی' === TemplateSchema::replace_placeholders( 'طرف: {{first_party_name}}', $def, $values ) );
check( 'unknown placeholder kept', '{{nope}}' === TemplateSchema::replace_placeholders( '{{nope}}', $def, $values ) );

$rendered_penalty = TemplateSchema::render( $def, $values, array( 'title' => 'قرارداد نمونه', 'code' => 'VKC-2026-ABCDEF' ) );
$block_ids        = array_map( static fn( array $b ): string => (string) $b['id'], $rendered_penalty['blocks'] );

check( 'rendered title kept', 'قرارداد نمونه' === $rendered_penalty['title'] );
check( 'rendered code kept', 'VKC-2026-ABCDEF' === $rendered_penalty['code'] );
check( 'all visible clauses rendered', in_array( 'parties', $block_ids, true ) && in_array( 'penalty', $block_ids, true ) && in_array( 'special', $block_ids, true ) );
check( 'placeholder filled in clause text', false !== strpos( $rendered_penalty['text'], 'طرف اول: علی' ) && false !== strpos( $rendered_penalty['text'], '5000000' ) );
check( 'empty field rendered with placeholder', false !== strpos( $rendered_penalty['text'], TemplateSchema::PLACEHOLDER ) );

$no_penalty_values          = $values;
$no_penalty_values['has_penalty'] = '';
$rendered_plain             = TemplateSchema::render( $def, $no_penalty_values, array( 'title' => 'قرارداد نمونه' ) );
$plain_ids                  = array_map( static fn( array $b ): string => (string) $b['id'], $rendered_plain['blocks'] );
check( 'hidden clause removed from render', ! in_array( 'penalty', $plain_ids, true ) );
check( 'visible clauses remain', in_array( 'parties', $plain_ids, true ) && in_array( 'subject', $plain_ids, true ) );

/* ---------- کد یکتای سند ---------- */

$code = DocumentCode::generate( 1405, null, static fn( int $n ): string => str_repeat( "\x00", $n ) );
check( 'document code format', 1 === preg_match( '/^VKC-1405-A{6}$/', $code ) && DocumentCode::is_valid( $code ) );
check( 'document code is valid', DocumentCode::is_valid( $code ) );
check( 'invalid document code rejected', ! DocumentCode::is_valid( 'VKC-1405-ABC' ) && ! DocumentCode::is_valid( 'ABC-1405-ABCDEF' ) );
check( 'document code normalized', 'VKC-2026-ABCDEF' === DocumentCode::normalize( '  vkc-2026-abcdef ' ) );

$fixed = DocumentCode::random_code( 2026, static fn( int $n ): string => "\x00\x01\x02\x03\x04\x05" );
check( 'alphabet mapping is deterministic', 'VKC-2026-ABCDEF' === $fixed );

$taken_once = false;
$unique     = DocumentCode::generate(
	2026,
	static function ( string $candidate ) use ( &$taken_once ): bool {
		if ( ! $taken_once ) {
			$taken_once = true;
			return true;
		}

		return false;
	},
	static fn( int $n ): string => random_bytes( $n )
);
check( 'taken code retried until unique', $taken_once && DocumentCode::is_valid( $unique ) );

$always_taken = DocumentCode::generate( 2026, static fn( string $candidate ): bool => true, static fn( int $n ): string => str_repeat( "\x07", $n ) );
check( 'generator stops after bounded tries', DocumentCode::is_valid( $always_taken ) );

/* ---------- خروجی Word و PDF (HTML چاپی) ---------- */

$html_values = $values;
$html_values['subject'] = 'موضوع <script>alert(1)</script> & بررسی';
$html_render            = TemplateSchema::render( $def, $html_values, array( 'title' => 'قرارداد <تست>', 'code' => 'VKC-2026-ABCDEF' ) );
$print                  = Exporter::print_html( $html_render, array( 'title' => 'قرارداد <تست>', 'code' => 'VKC-2026-ABCDEF', 'date' => '۱۴۰۵/۱۰/۰۹', 'site' => 'دفتر وکالت خلیلی' ) );
$word                   = Exporter::word( $html_render, array( 'title' => 'قرارداد <تست>', 'code' => 'VKC-2026-ABCDEF', 'date' => '۱۴۰۵/۱۰/۰۹' ) );

check( 'print html is RTL', false !== strpos( $print, 'dir="rtl"' ) );
check( 'print html triggers browser print', false !== strpos( $print, 'window.print()' ) );
check( 'print html has A4 page rule', false !== strpos( $print, '@page' ) );
check( 'print html escapes title', false !== strpos( $print, 'قرارداد &lt;تست&gt;' ) && false === strpos( $print, 'قرارداد <تست>' ) );
check( 'print html escapes script in values', false !== strpos( $print, '&lt;script&gt;alert(1)&lt;/script&gt;' ) && false === strpos( $print, '<script>alert(1)</script>' ) );
check( 'print html contains meta line', false !== strpos( $print, 'VKC-2026-ABCDEF' ) && false !== strpos( $print, '۱۴۰۵/۱۰/۰۹' ) );
check( 'print html contains notice', false !== strpos( $print, Exporter::NOTICE ) );
check( 'print html contains clauses', false !== strpos( $print, 'ماده ۱ — طرفین قرارداد' ) );

check( 'word html has Word section', false !== strpos( $word, 'WordSection1' ) && false !== strpos( $word, 'urn:schemas-microsoft-com:office:word' ) );
check( 'word html is RTL', false !== strpos( $word, 'dir="rtl"' ) );
check( 'word html escapes values', false !== strpos( $word, '&lt;script&gt;alert(1)&lt;/script&gt;' ) && false === strpos( $word, '<script>alert(1)</script>' ) );
check( 'word html contains code', false !== strpos( $word, 'VKC-2026-ABCDEF' ) );

check( 'filename uses code', 'contract-VKC-2026-ABCDEF.doc' === Exporter::filename( array( 'code' => 'VKC-2026-ABCDEF' ), 'doc' ) );
check( 'filename sanitizes code', 'contract-VKC2026ABCDEF.doc' === Exporter::filename( array( 'code' => 'VKC/2026../ABCDEF' ), 'doc' ) );
check( 'filename fallback without code', 'contract.html' === Exporter::filename( array( 'code' => '' ), 'html' ) );
check( 'meta line joins code and date', 'کد سند: VKC-2026-ABCDEF — تاریخ: ۱۴۰۵/۱۰/۰۹' === Exporter::meta_line( array( 'code' => 'VKC-2026-ABCDEF', 'date' => '۱۴۰۵/۱۰/۰۹' ) ) );

/* ---------- دسترسی به پیش‌نویس ---------- */

$client = array( 'read', 'vk_access_portal' );
$staff  = array( 'read', 'vk_access_portal', 'vk_manage_service_requests' );
$expert = array( 'read', 'vk_review_documents' );

check( 'owner views own draft', ContractAccess::can_view( 5, 5, $client ) );
check( 'owner edits own draft', ContractAccess::can_edit( 5, 5 ) );
check( 'other client denied', ! ContractAccess::can_view( 5, 9, $client ) && ! ContractAccess::can_edit( 5, 9 ) );
check( 'staff views any draft', ContractAccess::can_view( 5, 9, $staff ) );
check( 'staff cannot edit client draft', ! ContractAccess::can_edit( 5, 9 ) );
check( 'reviewer with document cap views', ContractAccess::can_view( 5, 9, $expert ) );
check( 'guest denied', ! ContractAccess::can_view( 5, 0, $staff ) && ! ContractAccess::can_edit( 5, 0 ) );
check( 'staff capability list is not empty', count( ContractAccess::staff_caps() ) >= 2 );

echo "\n{$checks} بررسی، {$failures} شکست\n";
exit( $failures > 0 ? 1 : 0 );
