<?php
/**
 * Append-only audit log for sensitive events.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class AuditLog {

	/**
	 * Full table name.
	 *
	 * @return string
	 */
	public static function table(): string {
		global $wpdb;

		return $wpdb->prefix . 'vk_audit_log';
	}

	/**
	 * Record an event. Never pass secrets or document contents in meta.
	 *
	 * @param string               $event Event identifier.
	 * @param array<string, mixed> $args  Optional object_type, object_id and sanitized meta.
	 * @return void
	 */
	public static function log( string $event, array $args = array() ): void {
		global $wpdb;

		$meta = null;
		if ( isset( $args['meta'] ) && is_array( $args['meta'] ) ) {
			$meta = wp_json_encode( $args['meta'] );
		}

		$ip = '';
		if ( isset( $_SERVER['REMOTE_ADDR'] ) ) {
			$ip = sanitize_text_field( wp_unslash( (string) $_SERVER['REMOTE_ADDR'] ) );
		}

		$wpdb->insert(
			self::table(),
			array(
				'user_id'     => get_current_user_id(),
				'event'       => sanitize_key( $event ),
				'object_type' => isset( $args['object_type'] ) ? sanitize_key( (string) $args['object_type'] ) : '',
				'object_id'   => isset( $args['object_id'] ) ? absint( $args['object_id'] ) : 0,
				'ip'          => substr( $ip, 0, 45 ),
				'meta'        => $meta,
				'created_at'  => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%d', '%s', '%s', '%d', '%s', '%s', '%s' )
		);
	}

	/**
	 * Get the most recent events.
	 *
	 * @param int $limit Maximum rows.
	 * @return array<int, object>
	 */
	public static function recent( int $limit = 100 ): array {
		global $wpdb;

		$limit = max( 1, min( 500, $limit ) );
		$table = self::table();

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- table name is trusted plugin prefix.
		return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} ORDER BY id DESC LIMIT %d", $limit ) );
	}

	/**
	 * Register the audit log viewer under Tools.
	 *
	 * @return void
	 */
	public static function add_admin_page(): void {
		add_management_page(
			'رویدادهای VK Legal Commerce',
			'رویدادهای VK',
			'manage_options',
			'vk-audit-log',
			array( self::class, 'render_admin_page' )
		);
	}

	/**
	 * Render the read-only audit log table.
	 *
	 * @return void
	 */
	public static function render_admin_page(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		$rows = self::recent( 200 );
		?>
		<div class="wrap">
			<h1>رویدادهای حساس پلتفرم</h1>
			<p>۲۰۰ رویداد آخر. محتوای اسناد و اطلاعات محرمانه در این جدول ثبت نمی‌شود.</p>
			<table class="widefat striped">
				<thead>
					<tr>
						<th>شناسه</th>
						<th>زمان (UTC)</th>
						<th>کاربر</th>
						<th>رویداد</th>
						<th>موضوع</th>
						<th>IP</th>
						<th>جزئیات</th>
					</tr>
				</thead>
				<tbody>
					<?php if ( empty( $rows ) ) : ?>
						<tr><td colspan="7">هنوز رویدادی ثبت نشده است.</td></tr>
					<?php else : ?>
						<?php foreach ( $rows as $row ) : ?>
							<?php $user = get_userdata( (int) $row->user_id ); ?>
							<tr>
								<td><?php echo esc_html( (string) $row->id ); ?></td>
								<td><?php echo esc_html( (string) $row->created_at ); ?></td>
								<td><?php echo esc_html( $user ? $user->display_name : 'مهمان' ); ?></td>
								<td><?php echo esc_html( (string) $row->event ); ?></td>
								<td><?php echo esc_html( trim( (string) $row->object_type . ' #' . (string) $row->object_id, ' #' ) ); ?></td>
								<td><?php echo esc_html( (string) $row->ip ); ?></td>
								<td><code><?php echo esc_html( (string) $row->meta ); ?></code></td>
							</tr>
						<?php endforeach; ?>
					<?php endif; ?>
				</tbody>
			</table>
		</div>
		<?php
	}
}
