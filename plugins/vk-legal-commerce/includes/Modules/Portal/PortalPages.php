<?php
/**
 * Front-end portal pages (dashboard and sections).
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\Ownership;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PortalPages {

	/**
	 * Valid portal sections.
	 *
	 * @return string[]
	 */
	public static function sections(): array {
		return array(
			'dashboard',
			'purchases',
			'orders',
			'files',
			'contracts',
			'consultations',
			'courses',
			'messages',
			'notifications',
			'invoices',
			'security',
			'organization',
		);
	}

	/**
	 * Section titles.
	 *
	 * @return array<string, string>
	 */
	private static function titles(): array {
		return array(
			'dashboard'     => 'داشبورد مشتری',
			'purchases'     => 'خریدهای من',
			'orders'        => 'سفارش‌های خدمت',
			'files'         => 'فایل‌های من',
			'contracts'     => 'قراردادهای من',
			'consultations' => 'مشاوره‌های من',
			'courses'       => 'دوره‌های من',
			'messages'      => 'پیام‌ها',
			'notifications' => 'اعلان‌ها',
			'invoices'      => 'فاکتورها',
			'security'      => 'تنظیمات امنیتی',
			'organization'  => 'حساب سازمانی',
		);
	}

	/**
	 * Register rewrite rules and the template filter.
	 *
	 * @return void
	 */
	public static function register(): void {
		add_rewrite_rule( '^portal/?$', 'index.php?vk_portal=dashboard', 'top' );
		add_rewrite_rule( '^portal/([a-z-]+)/?$', 'index.php?vk_portal=$matches[1]', 'top' );
		add_filter( 'query_vars', array( self::class, 'query_vars' ) );
		add_filter( 'template_include', array( self::class, 'template' ), 99 );
		add_action( 'wp_enqueue_scripts', array( self::class, 'enqueue' ) );
	}

	/**
	 * Expose the vk_portal query var.
	 *
	 * @param string[] $vars Registered query vars.
	 * @return string[]
	 */
	public static function query_vars( array $vars ): array {
		$vars[] = 'vk_portal';

		return $vars;
	}

	/**
	 * Enqueue portal assets only on portal pages.
	 *
	 * @return void
	 */
	public static function enqueue(): void {
		if ( ! get_query_var( 'vk_portal' ) ) {
			return;
		}

		wp_enqueue_style( 'vk-portal', VK_LEGAL_COMMERCE_URL . 'assets/css/portal.css', array(), VK_LEGAL_COMMERCE_VERSION );
		wp_enqueue_script( 'vk-portal', VK_LEGAL_COMMERCE_URL . 'assets/js/portal.js', array(), VK_LEGAL_COMMERCE_VERSION, true );
		wp_localize_script(
			'vk-portal',
			'VK_PORTAL',
			array(
				'rest'  => esc_url_raw( rest_url( 'vk/v1' ) ),
				'nonce' => wp_create_nonce( 'wp_rest' ),
			)
		);
	}

	/**
	 * Render the portal when the query var is present.
	 *
	 * @param string $template Current template path.
	 * @return string
	 */
	public static function template( string $template ): string {
		$section = (string) get_query_var( 'vk_portal' );
		if ( '' === $section ) {
			return $template;
		}

		if ( ! in_array( $section, self::sections(), true ) ) {
			$section = 'dashboard';
		}

		if ( ! is_user_logged_in() ) {
			wp_safe_redirect( wp_login_url( home_url( add_query_arg( array(), $GLOBALS['wp']->request ?? '' ) ) ) );
			exit;
		}

		if ( ! current_user_can( 'vk_access_portal' ) ) {
			status_header( 403 );
			nocache_headers();
			wp_die( esc_html( 'حساب شما به پنل مشتری دسترسی ندارد؛ با دفتر تماس بگیرید.' ), 'دسترسی به پنل', array( 'response' => 403 ) );
		}

		require_once VK_LEGAL_COMMERCE_DIR . 'includes/Modules/Portal/PortalView.php';

		self::render( $section );

		return '';
	}

	/**
	 * Render a portal section.
	 *
	 * @param string $section Section slug.
	 * @return void
	 */
	private static function render( string $section ): void {
		$titles = self::titles();
		$user   = wp_get_current_user();
		?>
<!DOCTYPE html>
<html <?php language_attributes(); ?> dir="rtl">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title><?php echo esc_html( $titles[ $section ] ); ?> | پنل مشتری — دفتر وکالت خلیلی</title>
	<meta name="robots" content="noindex, nofollow">
	<?php wp_head(); ?>
</head>
<body class="vk-portal-body">
<div class="vk-portal">
	<header class="vk-portal__header">
		<div>
			<p class="vk-portal__brand">دفتر وکالت خلیلی — پنل مشتری</p>
			<h1><?php echo esc_html( $titles[ $section ] ); ?></h1>
			<p class="vk-portal__who">کاربر: <strong><?php echo esc_html( $user->display_name ); ?></strong></p>
		</div>
		<a class="vk-portal__btn" href="<?php echo esc_url( home_url( '/' ) ); ?>">بازگشت به سایت</a>
	</header>

	<nav class="vk-portal__nav" aria-label="بخش‌های پنل">
		<?php foreach ( self::sections() as $slug ) : ?>
			<a href="<?php echo esc_url( home_url( '/portal/' . $slug . '/' ) ); ?>"
				<?php echo $slug === $section ? 'aria-current="page" class="is-active"' : 'class="is-idle"'; ?>>
				<?php echo esc_html( $titles[ $slug ] ); ?>
			</a>
		<?php endforeach; ?>
	</nav>

	<main class="vk-portal__main">
		<?php PortalView::section( $section, (int) $user->ID ); ?>
	</main>

	<footer class="vk-portal__footer">
		<p>اطلاعات این پنل فقط برای حساب شماست؛ هر دسترسی با کنترل مالکیت بررسی می‌شود.</p>
		<a href="<?php echo esc_url( wp_logout_url( home_url( '/' ) ) ); ?>">خروج از حساب</a>
	</footer>
</div>
	<?php
	wp_footer();
	?>
</body>
</html>
		<?php
	}
}
