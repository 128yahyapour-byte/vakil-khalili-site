<?php
/**
 * Admin panel screens for contract templates and drafts.
 *
 * Templates are defined and edited here as a validated JSON definition
 * (fields, steps, clauses, conditional display) with a live structure help
 * block; invalid definitions are rejected and the previous valid definition
 * is kept.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ContractAdmin {

	/**
	 * Register meta boxes on both contract post types.
	 *
	 * @return void
	 */
	public static function register_meta_boxes(): void {
		add_meta_box(
			'vk-contract-definition',
			'تعریف قالب قرارداد (فیلدها، شرط‌ها و مواد)',
			array( self::class, 'render_definition_box' ),
			Templates::POST_TYPE,
			'normal',
			'high'
		);

		add_meta_box(
			'vk-contract-draft-info',
			'اطلاعات سند قرارداد',
			array( self::class, 'render_draft_box' ),
			Drafts::POST_TYPE,
			'side',
			'default'
		);
	}

	/**
	 * Render the template definition editor.
	 *
	 * @param \WP_Post $post Template post.
	 * @return void
	 */
	public static function render_definition_box( \WP_Post $post ): void {
		$raw    = Templates::raw_definition( (int) $post->ID );
		$value  = '' !== $raw ? $raw : Templates::sample_json();
		$errors = get_post_meta( (int) $post->ID, Templates::ERROR_KEY, true );

		wp_nonce_field( 'vk_contract_definition', 'vk_contract_nonce' );
		?>
		<p>ساختار قالب را به صورت JSON بنویسید. هر قالب چهار مرحله دارد: <code>parties</code> (طرفین)، <code>subject</code> (موضوع)، <code>general</code> (شروط عمومی) و <code>specific</code> (شروط اختصاصی).</p>
		<p>در متن مقدمه و مواد می‌توانید از مقدار فیلدها با <code>{{field_id}}</code> استفاده کنید. برای فیلدها یا مواد شرطی، <code>show_if</code> را با <code>{"field":"شناسه","equals":true}</code> یا <code>{"field":"شناسه","in":["الف","ب"]}</code> بنویسید.</p>
		<p>فیلدها: <code>{"id","label","type","step","required","placeholder","options","show_if"}</code> — نوع‌ها: <code>text</code>، <code>textarea</code>، <code>number</code>، <code>select</code>، <code>checkbox</code>.</p>
		<p>مواد: <code>{"id","type":"general|specific","title","text","show_if"}</code>.</p>
		<p>این قالب‌ها را دفتر تعریف می‌کند؛ هوش مصنوعی فقط دستیار پیشنهاد متن است و متن نهایی از همین قالب مصوب ساخته می‌شود.</p>
		<?php if ( is_array( $errors ) && ! empty( $errors ) ) : ?>
			<div class="notice notice-error inline">
				<p><strong>آخرین ذخیره پذیرفته نشد؛ تعریف معتبر قبلی حفظ شد:</strong></p>
				<ul>
					<?php foreach ( $errors as $error ) : ?>
						<li><?php echo esc_html( (string) $error ); ?></li>
					<?php endforeach; ?>
				</ul>
			</div>
		<?php endif; ?>
		<textarea name="vk_contract_definition" id="vk-contract-definition" rows="18" class="large-text code" dir="ltr" spellcheck="false"><?php echo esc_textarea( $value ); ?></textarea>
		<?php
	}

	/**
	 * Render read-only information of a draft.
	 *
	 * @param \WP_Post $post Draft post.
	 * @return void
	 */
	public static function render_draft_box( \WP_Post $post ): void {
		$draft_id = (int) $post->ID;
		$code     = (string) get_post_meta( $draft_id, Drafts::META_CODE, true );
		$status   = (string) get_post_meta( $draft_id, Drafts::META_STATUS, true );
		$version  = (int) get_post_meta( $draft_id, Drafts::META_VERSION, true );
		$template = Templates::get_any( (int) get_post_meta( $draft_id, Drafts::META_TEMPLATE, true ) );
		$review   = get_post_meta( $draft_id, Drafts::META_REVIEW, true );

		echo '<p><strong>کد یکتای سند:</strong> <code>' . esc_html( $code ) . '</code></p>';
		echo '<p><strong>قالب:</strong> ' . esc_html( null !== $template ? (string) $template['title'] : '—' ) . '</p>';
		echo '<p><strong>وضعیت:</strong> ' . esc_html( Drafts::status_label( $status ) ) . '</p>';
		echo '<p><strong>نسخه‌ی جاری:</strong> ' . esc_html( (string) $version ) . '</p>';

		if ( is_array( $review ) ) {
			echo '<hr><p><strong>سفارش بازبینی تخصصی:</strong> ' . esc_html( ReviewOrders::status_label( (string) ( $review['status'] ?? '' ) ) ) . '</p>';
			if ( ! empty( $review['amount'] ) ) {
				echo '<p>مبلغ: ' . esc_html( number_format( (int) $review['amount'] ) ) . ' ' . esc_html( (string) ( $review['currency'] ?? '' ) ) . '</p>';
			}
			if ( ! empty( $review['order_id'] ) ) {
				echo '<p>سفارش فروشگاه: <code>#' . esc_html( (string) (int) $review['order_id'] ) . '</code></p>';
			}
			if ( ! empty( $review['reference'] ) ) {
				echo '<p>شماره‌ی پیگیری پرداخت: <code>' . esc_html( (string) $review['reference'] ) . '</code></p>';
			}
		} else {
			echo '<p class="description">هنوز بازبینی تخصصی سفارش داده نشده است.</p>';
		}

		$versions = Drafts::versions( $draft_id );
		echo '<hr><p><strong>تاریخچه‌ی نسخه‌ها (' . esc_html( (string) count( $versions ) ) . '):</strong></p><ul>';
		$listed = array_slice( array_reverse( $versions ), 0, 10 );
		foreach ( $listed as $row ) {
			echo '<li>نسخه‌ی ' . esc_html( (string) (int) ( $row['v'] ?? 0 ) ) . ' — ' . esc_html( (string) ( $row['at'] ?? '' ) ) . ( ! empty( $row['note'] ) ? ' — ' . esc_html( (string) $row['note'] ) : '' ) . '</li>';
		}
		echo '</ul>';
		echo '<p><a href="' . esc_url( add_query_arg( 'draft', $draft_id, home_url( '/contracts/' ) ) ) . '">ویرایش در قراردادساز</a></p>';
	}

	/**
	 * Save the template definition submitted from the meta box.
	 *
	 * @param int      $post_id Post id.
	 * @param \WP_Post $post    Post object.
	 * @return void
	 */
	public static function save_template( int $post_id, \WP_Post $post ): void {
		if ( Templates::POST_TYPE !== $post->post_type ) {
			return;
		}
		if ( defined( 'DOING_AUTOSAVE' ) && DOING_AUTOSAVE ) {
			return;
		}
		if ( wp_is_post_revision( $post_id ) ) {
			return;
		}

		$nonce = isset( $_POST['vk_contract_nonce'] ) ? sanitize_text_field( wp_unslash( (string) $_POST['vk_contract_nonce'] ) ) : '';
		if ( '' === $nonce || ! wp_verify_nonce( $nonce, 'vk_contract_definition' ) ) {
			return;
		}

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return;
		}

		$raw    = isset( $_POST['vk_contract_definition'] ) ? (string) wp_unslash( $_POST['vk_contract_definition'] ) : '';
		$result = Templates::save_definition( (int) $post_id, $raw );

		if ( is_wp_error( $result ) ) {
			$data   = $result->get_error_data();
			$errors = is_array( $data ) && isset( $data['errors'] ) && is_array( $data['errors'] ) ? $data['errors'] : array( $result->get_error_message() );
			update_post_meta( (int) $post_id, Templates::ERROR_KEY, array_map( 'strval', $errors ) );
		}
	}

	/**
	 * Show rejected definition errors on the template edit screen.
	 *
	 * @return void
	 */
	public static function admin_notices(): void {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( null === $screen || 'post' !== $screen->base || Templates::POST_TYPE !== $screen->post_type ) {
			return;
		}

		$post_id = isset( $_GET['post'] ) ? absint( wp_unslash( $_GET['post'] ) ) : 0; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only notice.
		if ( $post_id <= 0 ) {
			return;
		}

		$errors = get_post_meta( $post_id, Templates::ERROR_KEY, true );
		if ( ! is_array( $errors ) || empty( $errors ) ) {
			return;
		}

		echo '<div class="notice notice-error"><p><strong>تعریف قالب ذخیره نشد؛ تعریف معتبر قبلی دست‌نخورده ماند:</strong></p><ul>';
		foreach ( $errors as $error ) {
			echo '<li>' . esc_html( (string) $error ) . '</li>';
		}
		echo '</ul></div>';
	}
}
