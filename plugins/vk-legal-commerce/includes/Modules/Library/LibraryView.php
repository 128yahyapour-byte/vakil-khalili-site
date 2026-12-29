<?php
/**
 * Server-rendered shells for /library/ and /academy/. All protected content is
 * fetched through entitlement-checked REST endpoints by assets/js/library.js.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LibraryView {

	/**
	 * Render the full page document.
	 *
	 * @param string $section library or academy.
	 * @param int    $user_id Current user id.
	 * @return void
	 */
	public static function page( string $section, int $user_id ): void {
		$user  = wp_get_current_user();
		$title = 'library' === $section ? 'کتابخانه‌ی من' : 'آکادمی حقوقی من';
		?>
<!DOCTYPE html>
<html <?php language_attributes(); ?> dir="rtl">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title><?php echo esc_html( $title ); ?> | دفتر وکالت خلیلی</title>
	<meta name="robots" content="noindex, nofollow">
	<?php wp_head(); ?>
</head>
<body class="vk-library-body">
<div class="vk-library">
	<header class="vk-library__header">
		<div>
			<p class="vk-library__brand">دفتر وکالت خلیلی — پلتفرم حقوقی</p>
			<h1><?php echo esc_html( $title ); ?></h1>
			<p class="vk-library__who">کاربر: <strong><?php echo esc_html( (string) $user->display_name ); ?></strong></p>
		</div>
		<nav class="vk-library__nav" aria-label="بخش‌ها">
			<a href="<?php echo esc_url( home_url( '/library/' ) ); ?>" class="<?php echo 'library' === $section ? 'is-active' : ''; ?>">کتابخانه‌ی من</a>
			<a href="<?php echo esc_url( home_url( '/academy/' ) ); ?>" class="<?php echo 'academy' === $section ? 'is-active' : ''; ?>">آکادمی من</a>
			<a href="<?php echo esc_url( home_url( '/portal/' ) ); ?>">پنل مشتری</a>
			<a href="<?php echo esc_url( home_url( '/' ) ); ?>">سایت</a>
		</nav>
	</header>

	<main class="vk-library__main">
		<section class="vk-library__activate">
			<h2>فعال‌سازی کد خرید</h2>
			<p>کد فعال‌سازی (VK-…) را که پس از خرید دریافت کرده‌اید وارد کنید تا کتاب یا دوره به حساب شما اضافه شود.</p>
			<form data-vk-license-form>
				<label for="vk-license-key">کد فعال‌سازی</label>
				<div class="vk-library__inline">
					<input id="vk-license-key" name="license_key" type="text" autocomplete="off" placeholder="VK-XXXX-XXXX-XXXX-XXXX" required>
					<button type="submit">فعال‌سازی</button>
				</div>
				<p class="vk-library__status" data-vk-license-status role="status"></p>
			</form>
		</section>

		<?php if ( 'library' === $section ) : ?>
			<section data-vk-library-view>
				<h2>کتاب‌ها و راهنماهای من</h2>
				<?php self::library_list( $user_id ); ?>
				<div class="vk-library__reader" data-vk-reader></div>
			</section>
		<?php else : ?>
			<section data-vk-academy-view>
				<h2>دوره‌های من</h2>
				<?php self::academy_list( $user_id ); ?>
				<div class="vk-library__course" data-vk-course-view></div>
				<div class="vk-library__lesson" data-vk-lesson-view></div>
			</section>
		<?php endif; ?>
	</main>

	<footer class="vk-library__footer">
		<p>دسترسی فقط برای خریدار و با حساب همان کاربر است؛ محتوای محافظت‌شده از مسیرهای امضاشده و کوتاه‌مدت تحویل می‌شود.</p>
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

	/**
	 * Render owned library items (metadata only; content is loaded via REST).
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function library_list( int $user_id ): void {
		$rows = Entitlements::active_for_user( $user_id, 'library_item' );
		if ( empty( $rows ) ) {
			echo '<p class="vk-library__empty">هنوز کتاب یا راهنمایی در کتابخانه‌ی شما نیست؛ پس از خرید، کد فعال‌سازی را وارد کنید.</p>';
			return;
		}

		echo '<ul class="vk-library__items">';
		foreach ( $rows as $entitlement ) {
			$item = LibraryItems::get_published( (int) $entitlement['item_id'] );
			if ( null === $item ) {
				continue;
			}
			echo '<li class="vk-library__item" data-vk-library-item="' . esc_attr( (string) $item['id'] ) . '">';
			echo '<p class="vk-library__kind">' . esc_html( (string) $item['kind_label'] ) . '</p>';
			echo '<h3>' . esc_html( (string) $item['title'] ) . '</h3>';
			if ( '' !== $item['summary'] ) {
				echo '<p>' . esc_html( (string) $item['summary'] ) . '</p>';
			}
			echo '<div class="vk-library__actions">';
			echo '<button type="button" data-vk-item-read="' . esc_attr( (string) $item['id'] ) . '">مطالعه</button>';
			if ( ! empty( $item['downloadable'] ) ) {
				echo '<button type="button" data-vk-item-download="' . esc_attr( (string) $item['id'] ) . '">دانلود امن</button>';
			}
			echo '</div><p class="vk-library__status" data-vk-item-status></p>';
			echo '</li>';
		}
		echo '</ul>';
	}

	/**
	 * Render owned courses (metadata only; lessons are loaded via REST).
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function academy_list( int $user_id ): void {
		$rows = Entitlements::active_for_user( $user_id, 'course' );
		if ( empty( $rows ) ) {
			echo '<p class="vk-library__empty">هنوز در دوره‌ای ثبت‌نام نشده‌اید؛ پس از خرید دوره، کد فعال‌سازی را وارد کنید.</p>';
			return;
		}

		echo '<ul class="vk-library__items">';
		foreach ( $rows as $entitlement ) {
			$course = Courses::get_published( (int) $entitlement['item_id'] );
			if ( null === $course ) {
				continue;
			}
			$state = Progress::course_state( $user_id, (int) $course['id'] );
			echo '<li class="vk-library__item" data-vk-course-item="' . esc_attr( (string) $course['id'] ) . '">';
			echo '<h3>' . esc_html( (string) $course['title'] ) . '</h3>';
			if ( '' !== $course['summary'] ) {
				echo '<p>' . esc_html( (string) $course['summary'] ) . '</p>';
			}
			echo '<div class="vk-library__progress" aria-label="پیشرفت دوره"><span style="width:' . esc_attr( (string) (int) $state['percent'] ) . '%"></span></div>';
			echo '<p class="vk-library__muted">پیشرفت: ' . esc_html( number_format_i18n( (int) $state['percent'] ) ) . '٪ — ' . esc_html( (int) $state['completed'] . ' از ' . (int) $state['total'] . ' درس' ) . '</p>';
			echo '<div class="vk-library__actions"><button type="button" data-vk-course-open="' . esc_attr( (string) $course['id'] ) . '">ورود به دوره</button></div>';
			echo '</li>';
		}
		echo '</ul>';
	}
}
