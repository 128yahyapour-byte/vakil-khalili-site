<?php
/**
 * Builder page shell and bootstrap data for the contract builder.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

use VKLegalCommerce\Core\Settings;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ContractView {

	/**
	 * Bootstrap data embedded in the builder page.
	 *
	 * @param int $user_id Current user id.
	 * @return array<string, mixed>
	 */
	public static function bootstrap( int $user_id ): array {
		$active_draft = null;

		$draft_id = isset( $_GET['draft'] ) ? absint( wp_unslash( $_GET['draft'] ) ) : 0; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only view selection, ownership checked below.
		if ( $draft_id > 0 ) {
			$draft = Drafts::get( $draft_id );
			if ( null !== $draft && Drafts::can_view( $draft, $user_id ) ) {
				$active_draft = $draft;
			}
		}

		$active_template_id = null !== $active_draft ? (int) $active_draft['template_id'] : 0;
		if ( $active_template_id <= 0 && isset( $_GET['template'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only template selection.
			$active_template_id = absint( wp_unslash( $_GET['template'] ) );
		}

		return array(
			'templates'        => Templates::list_published(),
			'drafts'           => Drafts::list_for( $user_id ),
			'activeDraft'      => $active_draft,
			'activeTemplateId' => $active_template_id,
			'fee'              => ReviewOrders::fee(),
			'currency'         => (string) Settings::get( 'currency', 'IRT' ),
			'statusLabels'     => Drafts::status_labels(),
			'reviewLabels'     => ReviewOrders::status_labels(),
			'steps'            => TemplateSchema::steps(),
			'contractsUrl'     => home_url( '/contracts/' ),
			'portalUrl'        => home_url( '/portal/contracts/' ),
			'displayName'      => (string) wp_get_current_user()->display_name,
		);
	}

	/**
	 * Print the builder page.
	 *
	 * @param int $user_id Current user id.
	 * @return void
	 */
	public static function page( int $user_id ): void {
		$json = (string) wp_json_encode(
			self::bootstrap( $user_id ),
			JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
		);
		?>
<!DOCTYPE html>
<html <?php language_attributes(); ?> dir="rtl">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>قراردادساز حقوقی | دفتر وکالت خلیلی</title>
	<meta name="robots" content="noindex, nofollow">
	<?php wp_head(); ?>
</head>
<body class="vk-contract-body">
<div class="vk-contract">
	<header class="vk-contract__header">
		<div>
			<p class="vk-contract__brand">دفتر وکالت خلیلی — قراردادساز</p>
			<h1>قراردادساز حقوقی</h1>
			<p class="vk-contract__who">کاربر: <strong><?php echo esc_html( (string) wp_get_current_user()->display_name ); ?></strong></p>
		</div>
		<nav class="vk-contract__links" aria-label="پیوندهای قراردادساز">
			<a class="vk-contract__btn vk-contract__btn--ghost" href="<?php echo esc_url( home_url( '/portal/contracts/' ) ); ?>">قراردادهای من در پنل</a>
			<a class="vk-contract__btn vk-contract__btn--ghost" href="<?php echo esc_url( home_url( '/' ) ); ?>">بازگشت به سایت</a>
		</nav>
	</header>

	<main class="vk-contract__main" id="vk-contract-app">
		<p class="vk-contract__loading">در حال بارگذاری قراردادساز…</p>
	</main>

	<footer class="vk-contract__footer">
		<p>پیش‌نویس‌ها، کد سند و تاریخچه‌ی نسخه‌ها فقط برای حساب شماست و دسترسی‌ها در سرور بررسی می‌شود. متن نهایی پیش از امضا باید با وکیل بازبینی شود.</p>
		<a href="<?php echo esc_url( wp_logout_url( home_url( '/' ) ) ); ?>">خروج از حساب</a>
	</footer>
</div>
<script type="application/json" id="vk-contract-bootstrap"><?php echo $json; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON_HEX_TAG escapes HTML characters. ?></script>
<?php
		wp_footer();
		?>
</body>
</html>
		<?php
	}
}
