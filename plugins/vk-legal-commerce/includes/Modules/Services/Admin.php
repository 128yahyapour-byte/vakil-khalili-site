<?php
/**
 * Admin list screen for legal service requests.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Admin {

	/**
	 * Add the requests page to the admin menu.
	 *
	 * @return void
	 */
	public static function add_menu(): void {
		add_menu_page(
			'سفارش‌های خدمات حقوقی',
			'سفارش‌های خدمات',
			'vk_manage_service_requests',
			'vk-service-requests',
			array( self::class, 'render' ),
			'dashicons-clipboard',
			26
		);
	}

	/**
	 * Render the read-only requests table.
	 *
	 * @return void
	 */
	public static function render(): void {
		if ( ! current_user_can( 'vk_manage_service_requests' ) ) {
			return;
		}

		$rows = Requests::list_recent( 100 );
		?>
		<div class="wrap">
			<h1>سفارش‌های خدمات حقوقی</h1>
			<p>۱۰۰ سفارش آخر. بارگذاری مدارک در فضای خصوصی بیرون از وب‌روت انجام می‌شود و دانلود فقط با لینک زمان‌دار و مجوز مالک یا کارشناس است.</p>
			<table class="widefat striped">
				<thead>
					<tr>
						<th>شناسه</th>
						<th>مشتری</th>
						<th>خدمت</th>
						<th>موضوع</th>
						<th>وضعیت</th>
						<th>مبلغ</th>
						<th>کارشناس</th>
						<th>تاریخ ثبت (UTC)</th>
					</tr>
				</thead>
				<tbody>
					<?php if ( empty( $rows ) ) : ?>
						<tr><td colspan="8">هنوز سفارشی ثبت نشده است.</td></tr>
					<?php else : ?>
						<?php foreach ( $rows as $row ) : ?>
							<?php
							$customer = get_userdata( (int) $row['user_id'] );
							$expert   = null !== $row['assigned_to'] ? get_userdata( (int) $row['assigned_to'] ) : null;
							$details  = $row['details'];
							$summary  = Requests::summarize( $row );
							?>
							<tr>
								<td><?php echo esc_html( '#' . (string) $row['id'] ); ?></td>
								<td><?php echo esc_html( $customer ? (string) $customer->display_name : '—' ); ?></td>
								<td><?php echo esc_html( (string) ( $summary['service']['title'] ?? '—' ) ); ?></td>
								<td><?php echo esc_html( (string) ( $details['form']['subject'] ?? '—' ) ); ?></td>
								<td><?php echo esc_html( Statuses::label( (string) $row['status'] ) ); ?></td>
								<td><?php echo esc_html( number_format( (int) ( $details['amount'] ?? 0 ) ) ); ?></td>
								<td><?php echo esc_html( $expert ? (string) $expert->display_name : '—' ); ?></td>
								<td><?php echo esc_html( (string) $row['created_at'] ); ?></td>
							</tr>
						<?php endforeach; ?>
					<?php endif; ?>
				</tbody>
			</table>
		</div>
		<?php
	}
}
