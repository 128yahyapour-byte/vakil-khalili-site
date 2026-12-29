<?php
/**
 * Server-rendered portal sections.
 *
 * Every section filters rows through the shared Ownership rules before display.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\Ownership;
use VKLegalCommerce\Core\Settings;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PortalView {

	/**
	 * Render one portal section.
	 *
	 * @param string $section Section slug.
	 * @param int    $user_id Current user id.
	 * @return void
	 */
	public static function section( string $section, int $user_id ): void {
		$orgs = Organizations::my_organization_ids( $user_id );

		echo '<div class="vk-portal__panel" id="vk-portal-data" data-rest="' . esc_url( rest_url( 'vk/v1' ) ) . '">';

		switch ( $section ) {
			case 'dashboard':
				self::dashboard( $user_id, $orgs );
				break;
			case 'purchases':
				self::woo_section( 'خریدها از فروشگاه ووکامرس خوانده می‌شوند؛ تا راه‌اندازی فروشگاه فهرست خالی است.', 'purchases' );
				break;
			case 'invoices':
				self::woo_section( 'فاکتورها از سفارش‌های پرداخت‌شده‌ی فروشگاه ساخته می‌شوند؛ تا راه‌اندازی فروشگاه فهرست خالی است.', 'invoices' );
				break;
			case 'orders':
				self::orders( $user_id, $orgs );
				break;
			case 'files':
				self::files( $user_id, $orgs );
				break;
			case 'contracts':
				self::contracts( $user_id );
				break;
			case 'consultations':
				self::consultations( $user_id, $orgs );
				break;
			case 'courses':
				self::courses( $user_id );
				break;
			case 'messages':
				self::messages( $user_id );
				break;
			case 'notifications':
				self::notifications( $user_id );
				break;
			case 'security':
				self::security( $user_id );
				break;
			case 'organization':
				self::organization( $user_id );
				break;
		}

		echo '</div>';
	}

	/**
	 * Dashboard cards.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $orgs    Organization ids.
	 * @return void
	 */
	private static function dashboard( int $user_id, array $orgs ): void {
		$counts = PortalData::counts( $user_id, $orgs );
		$titles = array(
			'purchases'     => 'خریدها',
			'orders'        => 'سفارش‌ها',
			'files'         => 'فایل‌ها',
			'contracts'     => 'قراردادهای من',
			'consultations' => 'مشاوره‌ها',
			'courses'       => 'دوره‌ها',
			'messages'      => 'پیام‌ها',
			'notifications' => 'اعلان‌های خوانده‌نشده',
			'invoices'      => 'فاکتورها',
			'security'      => 'تنظیمات امنیتی',
		);

		echo '<h2>خلاصه‌ی حساب شما</h2>';
		echo '<ul class="vk-portal__cards">';
		foreach ( $titles as $slug => $title ) {
			$count = 'purchases' === $slug || 'invoices' === $slug ? null : ( $counts[ $slug ] ?? 0 );
			echo '<li class="vk-portal__card"><a href="' . esc_url( home_url( '/portal/' . $slug . '/' ) ) . '">';
			echo '<span class="vk-portal__card-title">' . esc_html( $title ) . '</span>';
			echo '<span class="vk-portal__card-count">' . esc_html( null === $count ? 'فروشگاه' : number_format_i18n( $count ) ) . '</span>';
			echo '</a></li>';
		}
		echo '</ul>';

		if ( empty( $orgs ) ) {
			echo '<p class="vk-portal__note">حساب سازمانی ندارید؛ برای ساخت آن به بخش «حساب سازمانی» بروید.</p>';
		} else {
			echo '<h2>سازمان‌های شما</h2><ul class="vk-portal__list">';
			foreach ( $orgs as $org_id ) {
				$org = Organizations::get( $org_id );
				if ( ! $org ) {
					continue;
				}
				$quota = Organizations::quota_summary( $org );
				echo '<li><strong>' . esc_html( (string) $org->name ) . '</strong> — ' .
					esc_html( 'سهمیه: ' . ( $quota['unlimited'] ? 'بی‌محدودیت' : number_format_i18n( (float) $quota['quota_amount'] ) . ' / مصرف ' . number_format_i18n( (float) $quota['spent'] ) ) ) .
					' <a href="' . esc_url( home_url( '/portal/organization/' ) ) . '">مدیریت</a></li>';
			}
			echo '</ul>';
		}
	}

	/**
	 * WooCommerce-backed sections without WooCommerce.
	 *
	 * @param string $note  Note text.
	 * @param string $field Data field the JS client should fetch.
	 * @return void
	 */
	private static function woo_section( string $note, string $field ): void {
		if ( class_exists( 'WooCommerce' ) ) {
			echo '<p class="vk-portal__note" data-vk-fetch="' . esc_attr( $field ) . '">در حال بارگذاری از فروشگاه…</p>';
			return;
		}

		echo '<p class="vk-portal__note">' . esc_html( $note ) . '</p>';
	}

	/**
	 * Service orders.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $orgs    Organization ids.
	 * @return void
	 */
	private static function orders( int $user_id, array $orgs ): void {
		$cap  = Ownership::staff_cap( 'orders' );
		$rows = array_filter(
			PortalData::orders( $user_id, $orgs ),
			static fn( object $row ): bool => Ownership::can_view( (int) $row->user_id, self::org_id( $row ), $cap )
		);

		echo '<h2>سفارش‌های خدمت</h2>';
		if ( empty( $rows ) ) {
			echo '<p class="vk-portal__note">سفارشی ثبت نشده است.</p>';
			return;
		}

		echo '<table class="vk-portal__table"><thead><tr><th>شناسه</th><th>وضعیت</th><th>سازمان</th><th>تاریخ</th></tr></thead><tbody>';
		foreach ( $rows as $row ) {
			echo '<tr><td>#' . esc_html( (string) $row->id ) . '</td><td>' . esc_html( (string) $row->status ) . '</td><td>' .
				esc_html( $row->org_id > 0 ? (string) ( Organizations::get( (int) $row->org_id )->name ?? '' ) : 'شخصی' ) . '</td><td>' .
				esc_html( self::fa_date( (string) $row->created_at ) ) . '</td></tr>';
		}
		echo '</tbody></table>';
	}

	/**
	 * Files with time-limited download links.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $orgs    Organization ids.
	 * @return void
	 */
	private static function files( int $user_id, array $orgs ): void {
		$cap  = Ownership::staff_cap( 'files' );
		$rows = array_filter(
			PortalData::files( $user_id, $orgs ),
			static fn( object $row ): bool => Ownership::can_view( (int) $row->user_id, self::org_id( $row ), $cap )
		);

		echo '<h2>فایل‌های من</h2>';
		if ( empty( $rows ) ) {
			echo '<p class="vk-portal__note">فایلی برای حساب شما ثبت نشده است.</p>';
			return;
		}

		echo '<ul class="vk-portal__list">';
		foreach ( $rows as $row ) {
			echo '<li data-vk-file="' . esc_attr( (string) $row->id ) . '">';
			echo '<strong>' . esc_html( (string) $row->original_name ) . '</strong> ';
			echo '<span class="vk-portal__muted">(' . esc_html( size_format( (int) $row->size ) ) . ' — ' . esc_html( self::fa_date( (string) $row->created_at ) ) . ')</span> ';
			if ( (int) $row->user_id === $user_id ) {
				echo '<button type="button" class="vk-portal__btn vk-portal__btn--small" data-vk-file-link="' . esc_attr( (string) $row->id ) . '">ساخت لینک دانلود</button>';
			}
			echo '<span class="vk-portal__linkbox" data-vk-link-box="' . esc_attr( (string) $row->id ) . '"></span>';
			echo '</li>';
		}
		echo '</ul>';
		echo '<p class="vk-portal__note">لینک دانلود ده دقیقه اعتبار دارد و فقط برای مالک فایل ساخته می‌شود.</p>';
	}

	/**
	 * Contract drafts owned by the user.
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function contracts( int $user_id ): void {
		$rows = PortalData::contracts( $user_id );

		echo '<h2>قراردادهای من</h2>';
		if ( empty( $rows ) ) {
			echo '<p class="vk-portal__note">پیش‌نویس قراردادی ذخیره نشده است.</p>';
			return;
		}

		echo '<ul class="vk-portal__list">';
		foreach ( $rows as $row ) {
			echo '<li><strong>' . esc_html( (string) $row['title'] ) . '</strong> ';
			echo '<span class="vk-portal__muted">' . esc_html( (string) $row['status'] . ( '' !== $row['code'] ? ' — کد ' . $row['code'] : '' ) . ' — ' . self::fa_date( (string) $row['updated'] ) ) . '</span></li>';
		}
		echo '</ul>';
	}

	/**
	 * Consultation appointments.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $orgs    Organization ids.
	 * @return void
	 */
	private static function consultations( int $user_id, array $orgs ): void {
		$cap  = Ownership::staff_cap( 'appointments' );
		$rows = array_filter(
			PortalData::appointments( $user_id, $orgs ),
			static fn( object $row ): bool => Ownership::can_view( (int) $row->user_id, self::org_id( $row ), $cap )
		);

		echo '<h2>مشاوره‌های من</h2>';
		if ( empty( $rows ) ) {
			echo '<p class="vk-portal__note">نوبت مشاوره‌ای ثبت نشده است.</p>';
			return;
		}

		echo '<table class="vk-portal__table"><thead><tr><th>زمان</th><th>شیوه</th><th>وضعیت</th><th>سازمان</th></tr></thead><tbody>';
		foreach ( $rows as $row ) {
			echo '<tr><td>' . esc_html( self::fa_date( (string) $row->starts_at ) ) . '</td><td>' . esc_html( (string) $row->mode ) . '</td><td>' .
				esc_html( (string) $row->status ) . '</td><td>' .
				esc_html( $row->org_id > 0 ? (string) ( Organizations::get( (int) $row->org_id )->name ?? '' ) : 'شخصی' ) . '</td></tr>';
		}
		echo '</tbody></table>';
	}

	/**
	 * Course enrollments.
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function courses( int $user_id ): void {
		$rows = PortalData::enrollments( $user_id );

		echo '<h2>دوره‌های من</h2>';
		if ( empty( $rows ) ) {
			echo '<p class="vk-portal__note">هنوز در دوره‌ای ثبت‌نام نکرده‌اید؛ بخش آکادمی پس از راه‌اندازی فعال می‌شود.</p>';
			return;
		}

		echo '<ul class="vk-portal__list">';
		foreach ( $rows as $row ) {
			echo '<li>دوره #' . esc_html( (string) $row->course_id ) . ' — ' . esc_html( (string) $row->status ) . ' — پیشرفت ' . esc_html( number_format_i18n( (int) $row->progress ) ) . '٪</li>';
		}
		echo '</ul>';
	}

	/**
	 * Messages with a send form.
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function messages( int $user_id ): void {
		$rows = PortalData::messages( $user_id );

		echo '<h2>پیام‌ها با دفتر</h2>';
		echo '<form id="vk-portal-message-form" class="vk-portal__form">';
		echo '<label for="vk-portal-message-body">پیام تازه به دفتر</label>';
		echo '<textarea id="vk-portal-message-body" rows="3" required></textarea>';
		echo '<button type="submit" class="vk-portal__btn">ارسال پیام</button>';
		echo '<span class="vk-portal__linkbox" id="vk-portal-message-status"></span>';
		echo '</form>';

		if ( empty( $rows ) ) {
			echo '<p class="vk-portal__note">پیامی نیست.</p>';
			return;
		}

		echo '<ul class="vk-portal__list">';
		foreach ( $rows as $row ) {
			echo '<li class="vk-portal__message vk-portal__message--' . esc_attr( (string) $row->author_role ) . '">';
			echo '<strong>' . esc_html( 'client' === $row->author_role ? 'شما' : 'دفتر' ) . '</strong> ';
			echo '<span class="vk-portal__muted">' . esc_html( self::fa_date( (string) $row->created_at ) . ( $row->request_id > 0 ? ' — سفارش #' . (string) $row->request_id : '' ) ) . '</span>';
			echo '<p>' . esc_html( (string) $row->body ) . '</p></li>';
		}
		echo '</ul>';
	}

	/**
	 * Notifications with a mark-read button.
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function notifications( int $user_id ): void {
		$rows = Notifications::list_for( $user_id );

		echo '<h2>اعلان‌ها</h2>';
		echo '<button type="button" class="vk-portal__btn" id="vk-portal-notifications-read">همه خوانده شد</button>';

		if ( empty( $rows ) ) {
			echo '<p class="vk-portal__note">اعلانی نیست.</p>';
			return;
		}

		echo '<ul class="vk-portal__list">';
		foreach ( $rows as $row ) {
			$unread = null === $row->read_at ? ' is-unread' : '';
			echo '<li class="vk-portal__notification' . esc_attr( $unread ) . '"><strong>' . esc_html( (string) $row->title ) . '</strong> ';
			echo '<span class="vk-portal__muted">' . esc_html( self::fa_date( (string) $row->created_at ) ) . '</span>';
			if ( '' !== (string) $row->body ) {
				echo '<p>' . esc_html( (string) $row->body ) . '</p>';
			}
			echo '</li>';
		}
		echo '</ul>';
	}

	/**
	 * Security settings: sessions, recent events and password change.
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function security( int $user_id ): void {
		$manager  = \WP_Session_Tokens::get_instance( $user_id );
		$token    = wp_get_session_token();
		$sessions = $manager->get_all();

		echo '<h2>تنظیمات امنیتی</h2>';
		echo '<p class="vk-portal__note">نشست‌های فعال شما. با دکمه‌ی زیر همه‌ی نشست‌های دیگر دستگاه‌ها بسته می‌شود.</p>';
		echo '<button type="button" class="vk-portal__btn" id="vk-portal-sessions-revoke">بستن نشست‌های دیگر</button>';
		echo '<span class="vk-portal__linkbox" id="vk-portal-sessions-status"></span>';
		echo '<ul class="vk-portal__list">';
		foreach ( $sessions as $session_token => $session ) {
			$login = isset( $session['login'] ) ? gmdate( 'Y-m-d H:i:s', (int) $session['login'] ) : '';
			echo '<li>' . ( $session_token === $token ? '<strong>نشست فعلی</strong>' : 'نشست دیگر' ) .
				' — ' . esc_html( self::fa_date( $login ) ) . '</li>';
		}
		echo '</ul>';

		echo '<h3>رویدادهای امنیتی اخیر</h3><ul class="vk-portal__list">';
		$events = 0;
		foreach ( AuditLog::recent( 200 ) as $row ) {
			if ( (int) $row->user_id !== $user_id ) {
				continue;
			}
			echo '<li>' . esc_html( (string) $row->event . ' — ' . self::fa_date( (string) $row->created_at ) ) . '</li>';
			if ( ++$events >= 10 ) {
				break;
			}
		}
		if ( 0 === $events ) {
			echo '<li class="vk-portal__muted">رویدادی ثبت نشده است.</li>';
		}
		echo '</ul>';

		echo '<h3>تغییر گذرواژه</h3>';
		echo '<form id="vk-portal-password-form" class="vk-portal__form">';
		echo '<label for="vk-portal-pass-current">گذرواژه‌ی کنونی</label>';
		echo '<input id="vk-portal-pass-current" type="password" autocomplete="current-password" required>';
		echo '<label for="vk-portal-pass-new">گذرواژه‌ی تازه (دست‌کم ۸ نویسه)</label>';
		echo '<input id="vk-portal-pass-new" type="password" autocomplete="new-password" minlength="8" required>';
		echo '<button type="submit" class="vk-portal__btn">تغییر گذرواژه</button>';
		echo '<span class="vk-portal__linkbox" id="vk-portal-password-status"></span>';
		echo '</form>';
		echo '<p class="vk-portal__note">پس از تغییر گذرواژه همه‌ی نشست‌ها بسته می‌شود و باید دوباره وارد شوید. ' .
			esc_html( 'پشتیبانی: ' . (string) Settings::get( 'support_email' ) ) . '</p>';
	}

	/**
	 * Organization account: members, roles and the separate purchase quota.
	 *
	 * @param int $user_id User id.
	 * @return void
	 */
	private static function organization( int $user_id ): void {
		$orgs = Organizations::my_organization_ids( $user_id );
		$can_create = user_can( $user_id, 'vk_manage_organization' );

		echo '<h2>حساب سازمانی</h2>';

		if ( empty( $orgs ) ) {
			echo '<p class="vk-portal__note">حساب سازمانی ندارید. حساب سازمانی سهمیه‌ی خرید جداگانه دارد و خریدهایش از حساب شخصی تفکیک می‌شود.</p>';
		}

		echo '<form id="vk-portal-org-create" class="vk-portal__form">';
		echo '<label for="vk-portal-org-name">ساخت سازمان تازه</label>';
		echo '<input id="vk-portal-org-name" type="text" required minlength="2" placeholder="مثلاً شرکت توسعه ساختمان پارس">';
		echo '<button type="submit" class="vk-portal__btn"' . ( $can_create ? '' : ' disabled' ) . '>ساخت سازمان</button>';
		echo '<span class="vk-portal__linkbox" id="vk-portal-org-status"></span>';
		echo '</form>';

		foreach ( $orgs as $org_id ) {
			$org = Organizations::get( $org_id );
			if ( ! $org ) {
				continue;
			}

			$my_role = Organizations::role_of( $org_id, $user_id );
			$can_manage = OrgRules::can_manage( $my_role );
			$quota = Organizations::quota_summary( $org );

			echo '<section class="vk-portal__org" data-vk-org="' . esc_attr( (string) $org_id ) . '">';
			echo '<h3>' . esc_html( (string) $org->name ) . '</h3>';
			echo '<p class="vk-portal__muted">نقش شما: ' . esc_html( self::role_fa( $my_role ) ) . '</p>';

			echo '<h4>سهمیه‌ی خرید سازمان (جدا از حساب شخصی)</h4>';
			echo '<p>' . esc_html( 'سقف: ' . ( $quota['unlimited'] ? 'بی‌محدودیت' : number_format_i18n( (float) $quota['quota_amount'] ) ) .
				' — دوره: ' . ( 'yearly' === $quota['period'] ? 'سالانه' : 'ماهانه' ) .
				' — مصرف این دوره: ' . number_format_i18n( (float) $quota['spent'] ) .
				' — باقی‌مانده: ' . ( $quota['unlimited'] ? '—' : number_format_i18n( (float) $quota['remaining'] ) ) ) . '</p>';

			if ( $can_manage ) {
				echo '<form class="vk-portal__form vk-portal__form--quota" data-vk-org-quota="' . esc_attr( (string) $org_id ) . '">';
				echo '<label>سقف سهمیه (۰ = بی‌محدودیت)</label>';
				echo '<input type="number" min="0" step="1" value="' . esc_attr( (string) $org->quota_amount ) . '">';
				echo '<label>دوره</label><select><option value="monthly"' . selected( 'monthly', $quota['period'], false ) . '>ماهانه</option>';
				echo '<option value="yearly"' . selected( 'yearly', $quota['period'], false ) . '>سالانه</option></select>';
				echo '<button type="submit" class="vk-portal__btn">ذخیره‌ی سهمیه</button>';
				echo '<span class="vk-portal__linkbox"></span>';
				echo '</form>';

				echo '<form class="vk-portal__form vk-portal__form--member" data-vk-org-add="' . esc_attr( (string) $org_id ) . '">';
				echo '<label>افزودن عضو (رایانامه)</label>';
				echo '<input type="email" required placeholder="member@example.com">';
				echo '<select><option value="member">عضو</option><option value="manager">مدیر</option></select>';
				echo '<button type="submit" class="vk-portal__btn">افزودن</button>';
				echo '<span class="vk-portal__linkbox"></span>';
				echo '</form>';
			}

			if ( $can_manage ) {
				echo '<h4>اعضا و نقش‌ها</h4><ul class="vk-portal__list">';
				foreach ( Organizations::members( $org_id ) as $member ) {
					$member_user = get_userdata( (int) $member->user_id );
					echo '<li data-vk-org-member="' . esc_attr( (string) $member->user_id ) . '">';
					echo '<strong>' . esc_html( $member_user ? $member_user->display_name : '#' . (string) $member->user_id ) . '</strong> — ';
					echo esc_html( self::role_fa( (string) $member->role ) );
					if ( 'owner' !== $member->role ) {
						echo ' <button type="button" class="vk-portal__btn vk-portal__btn--small" data-vk-org-remove="' . esc_attr( (string) $org_id ) . '" data-vk-member="' . esc_attr( (string) $member->user_id ) . '">حذف</button>';
					}
					echo '</li>';
				}
				echo '</ul>';

				echo '<h4>خریدهای ثبت‌شده‌ی این دوره</h4><ul class="vk-portal__list">';
				$purchases = Organizations::purchases( $org_id, 20 );
				if ( empty( $purchases ) ) {
					echo '<li class="vk-portal__muted">خریدی به سازمان نسبت داده نشده است.</li>';
				}
				foreach ( $purchases as $purchase ) {
					echo '<li>' . esc_html( number_format_i18n( (float) $purchase->amount ) . ' — ' . self::fa_date( (string) $purchase->created_at ) . ( '' !== $purchase->note ? ' — ' . $purchase->note : '' ) ) . '</li>';
				}
				echo '</ul>';
			} else {
				echo '<p class="vk-portal__note">اعضا و سهمیه فقط برای مدیر سازمان نمایش داده می‌شود.</p>';
			}

			echo '</section>';
		}

		if ( $can_create && empty( $orgs ) ) {
			echo '<p class="vk-portal__note">با ساخت سازمان، شما مالک آن می‌شوید و می‌توانید اعضا و سهمیه را مدیریت کنید.</p>';
		}
	}

	/**
	 * Persian display of an org role.
	 *
	 * @param string $role Role slug.
	 * @return string
	 */
	private static function role_fa( string $role ): string {
		$map = array(
			'owner'   => 'مالک',
			'manager' => 'مدیر',
			'member'  => 'عضو',
		);

		return $map[ $role ] ?? $role;
	}

	/**
	 * Organization id of a row or null.
	 *
	 * @param object $row Row.
	 * @return int|null
	 */
	private static function org_id( object $row ): ?int {
		return ( isset( $row->org_id ) && (int) $row->org_id > 0 ) ? (int) $row->org_id : null;
	}

	/**
	 * Localized date for display.
	 *
	 * @param string $value UTC datetime.
	 * @return string
	 */
	private static function fa_date( string $value ): string {
		if ( '' === trim( $value ) ) {
			return $value;
		}

		$local     = get_date_from_gmt( $value, 'Y-m-d H:i:s' );
		$timestamp = strtotime( $local );
		if ( false === $timestamp ) {
			return $value;
		}

		return date_i18n( 'Y/m/d H:i', $timestamp );
	}
}
