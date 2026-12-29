<?php
/**
 * Private document storage outside the web root and signed download links.
 *
 * Uploaded files are stored in a directory outside the web root (the
 * private_dir setting, or the vk_legal_commerce_private_dir filter) and are
 * never served directly by the web server. A download always needs a valid,
 * unexpired signed link issued for the logged-in owner or authorized expert.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Services;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\Settings;
use VKLegalCommerce\Core\SignedUrl;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PrivateStorage {

	/**
	 * Allowed extensions and their MIME types.
	 *
	 * @return array<string, string>
	 */
	public static function allowed_mimes(): array {
		return array(
			'pdf'  => 'application/pdf',
			'jpg'  => 'image/jpeg',
			'jpeg' => 'image/jpeg',
			'png'  => 'image/png',
			'doc'  => 'application/msword',
			'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			'txt'  => 'text/plain',
		);
	}

	/**
	 * Absolute path of the private storage directory.
	 *
	 * The configured private_dir wins; otherwise a sibling of the web root
	 * named vk-legal-private is used. Filter with
	 * vk_legal_commerce_private_dir when the hosting layout differs.
	 *
	 * @return string
	 */
	public static function dir(): string {
		$configured = trim( (string) Settings::get( 'private_dir', '' ) );
		$default    = '' !== $configured ? $configured : dirname( ABSPATH ) . '/vk-legal-private';
		$filtered   = apply_filters( 'vk_legal_commerce_private_dir', $default );
		if ( ! is_string( $filtered ) || '' === trim( $filtered ) ) {
			$filtered = $default;
		}

		return untrailingslashit( str_replace( '\\', '/', trim( $filtered ) ) );
	}

	/**
	 * Create the directory and its deny-all guard files.
	 *
	 * @param string $dir Absolute directory path.
	 * @return bool
	 */
	private static function ensure_dir( string $dir ): bool {
		if ( ! wp_mkdir_p( $dir ) && ! is_dir( $dir ) ) {
			return false;
		}

		$index = $dir . '/index.php';
		if ( ! file_exists( $index ) ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- guard file in private storage.
			file_put_contents( $index, "<?php\n// Silence is golden.\n" );
		}

		$htaccess = $dir . '/.htaccess';
		if ( ! file_exists( $htaccess ) ) {
			$rules = "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n"
				. "<IfModule !mod_authz_core.c>\nOrder allow,deny\nDeny from all\n</IfModule>\n";
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents -- guard file in private storage.
			file_put_contents( $htaccess, $rules );
		}

		return true;
	}

	/**
	 * Store an uploaded document for a request and record it in vk_files.
	 *
	 * @param int                  $user_id    Owner user id shown in the portal.
	 * @param int                  $request_id Request id.
	 * @param array<string, mixed> $file       Entry from $_FILES or REST file params.
	 * @return int|\WP_Error File id.
	 */
	public static function store( int $user_id, int $request_id, array $file ) {
		if ( empty( $file['tmp_name'] ) || ! isset( $file['name'] ) ) {
			return new \WP_Error( 'vk_file_missing', 'فایلی ارسال نشده است.', array( 'status' => 400 ) );
		}

		if ( isset( $file['error'] ) && UPLOAD_ERR_OK !== (int) $file['error'] ) {
			return new \WP_Error( 'vk_file_upload_error', 'بارگذاری فایل کامل نشد.', array( 'status' => 400 ) );
		}

		$name = sanitize_file_name( (string) $file['name'] );
		$ext  = strtolower( (string) pathinfo( $name, PATHINFO_EXTENSION ) );
		$mimes = self::allowed_mimes();
		if ( '' === $ext || ! isset( $mimes[ $ext ] ) ) {
			return new \WP_Error( 'vk_file_type', 'نوع فایل مجاز نیست (pdf، jpg، png، doc، docx یا txt).', array( 'status' => 400 ) );
		}

		$tmp = (string) $file['tmp_name'];
		if ( ! is_file( $tmp ) ) {
			return new \WP_Error( 'vk_file_missing', 'فایل موقت پیدا نشد.', array( 'status' => 400 ) );
		}

		$size = (int) filesize( $tmp );
		$max  = (int) apply_filters( 'vk_legal_commerce_max_upload_bytes', 10 * 1024 * 1024 );
		if ( $size <= 0 ) {
			return new \WP_Error( 'vk_file_empty', 'فایل خالی است.', array( 'status' => 400 ) );
		}

		if ( $size > $max ) {
			return new \WP_Error( 'vk_file_too_large', 'حجم فایل از حد مجاز بیشتر است.', array( 'status' => 400 ) );
		}

		$relative_dir = 'requests/' . $request_id;
		$dir          = self::dir() . '/' . $relative_dir;
		if ( ! self::ensure_dir( $dir ) ) {
			return new \WP_Error( 'vk_storage_dir', 'ساخت فضای ذخیره‌سازی ممکن نشد.', array( 'status' => 500 ) );
		}

		$stored   = wp_generate_password( 32, false, false ) . '.' . $ext;
		$relative = $relative_dir . '/' . $stored;
		$target   = $dir . '/' . $stored;

		$moved = is_uploaded_file( $tmp ) ? move_uploaded_file( $tmp, $target ) : rename( $tmp, $target );
		if ( ! $moved ) {
			return new \WP_Error( 'vk_storage_write', 'ذخیره‌ی فایل ممکن نشد.', array( 'status' => 500 ) );
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_chmod -- private storage permissions.
		@chmod( $target, 0640 );

		global $wpdb;
		$wpdb->insert(
			$wpdb->prefix . 'vk_files',
			array(
				'user_id'       => $user_id,
				'request_id'    => $request_id,
				'order_id'      => 0,
				'org_id'        => 0,
				'path'          => $relative,
				'original_name' => $name,
				'mime'          => $mimes[ $ext ],
				'size'          => $size,
				'created_at'    => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%d', '%d', '%d', '%d', '%s', '%s', '%s', '%d', '%s' )
		);

		$file_id = (int) $wpdb->insert_id;
		if ( $file_id <= 0 ) {
			// phpcs:ignore WordPress.WP.AlternativeFunctions.unlink_unlink -- rollback of a private upload.
			@unlink( $target );

			return new \WP_Error( 'vk_storage_db', 'ثبت فایل ممکن نشد.', array( 'status' => 500 ) );
		}

		AuditLog::log(
			'file_uploaded',
			array(
				'object_type' => 'file',
				'object_id'   => $file_id,
				'meta'        => array(
					'request' => $request_id,
					'mime'    => $mimes[ $ext ],
					'size'    => $size,
				),
			)
		);

		return $file_id;
	}

	/**
	 * Get one file row.
	 *
	 * @param int $id File id.
	 * @return object|null
	 */
	public static function get( int $id ): ?object {
		global $wpdb;
		$table = $wpdb->prefix . 'vk_files';

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ) );

		return $row ?: null;
	}

	/**
	 * Files attached to a request.
	 *
	 * @param int $request_id Request id.
	 * @return array<int, array<string, mixed>>
	 */
	public static function for_request( int $request_id ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'vk_files';

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare( "SELECT id, user_id, request_id, original_name, mime, size, created_at FROM {$table} WHERE request_id = %d ORDER BY id ASC", $request_id )
		);

		return array_map(
			static fn( object $row ): array => array(
				'id'            => (int) $row->id,
				'original_name' => (string) $row->original_name,
				'mime'          => (string) $row->mime,
				'size'          => (int) $row->size,
				'created_at'    => (string) $row->created_at,
			),
			$rows
		);
	}

	/**
	 * Signing secret for download links.
	 *
	 * @return string
	 */
	private static function secret(): string {
		return wp_salt( 'auth' ) . '|vk-legal-files';
	}

	/**
	 * Issue a time-limited download link bound to one user.
	 *
	 * @param int $file_id File id.
	 * @param int $user_id User the link is issued to.
	 * @param int $ttl     Lifetime in seconds.
	 * @return array<string, string>
	 */
	public static function signed_url( int $file_id, int $user_id, int $ttl = 600 ): array {
		$ttl    = max( 30, $ttl );
		$params = SignedUrl::sign(
			array(
				'vkdl' => $file_id,
				'u'    => $user_id,
			),
			$ttl,
			self::secret()
		);

		$url = add_query_arg( $params, home_url( '/' ) );

		AuditLog::log(
			'service_file_link_issued',
			array(
				'object_type' => 'file',
				'object_id'   => $file_id,
				'meta'        => array( 'ttl' => $ttl ),
			)
		);

		return array(
			'url'        => $url,
			'expires_at' => gmdate( 'Y-m-d H:i:s', time() + $ttl ),
		);
	}

	/**
	 * Serve a private file for a valid signed link of the logged-in user.
	 *
	 * Hooked on template_redirect. Denies guests, other users, expired or
	 * tampered links and users who no longer may view the file, then streams
	 * the file from the private directory.
	 *
	 * @return void
	 */
	public static function handle_download(): void {
		if ( ! isset( $_GET['vkdl'] ) ) {
			return;
		}

		$params = array(
			'vkdl'    => absint( wp_unslash( $_GET['vkdl'] ) ),
			'u'       => isset( $_GET['u'] ) ? absint( wp_unslash( $_GET['u'] ) ) : 0,
			'expires' => isset( $_GET['expires'] ) ? absint( wp_unslash( $_GET['expires'] ) ) : 0,
			'sig'     => isset( $_GET['sig'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['sig'] ) ) : '',
		);

		if ( ! SignedUrl::verify( $params, self::secret() ) ) {
			wp_die( 'لینک دانلود نامعتبر یا منقضی شده است؛ لینک تازه بسازید.', 'دانلود فایل', array( 'response' => 403 ) );
		}

		$viewer_id = get_current_user_id();
		if ( $viewer_id <= 0 || $viewer_id !== $params['u'] ) {
			wp_die( 'برای استفاده از این لینک باید با همان حساب وارد شده باشید.', 'دانلود فایل', array( 'response' => 403 ) );
		}

		$file = self::get( $params['vkdl'] );
		if ( ! $file ) {
			wp_die( 'فایل پیدا نشد.', 'دانلود فایل', array( 'response' => 404 ) );
		}

		$request = (int) $file->request_id > 0 ? Requests::get( (int) $file->request_id ) : null;
		if ( $request ) {
			$allowed = Access::can_view_file(
				(int) $request['user_id'],
				$request['assigned_to'],
				$viewer_id,
				Requests::user_caps( $viewer_id )
			);
		} else {
			$allowed = (int) $file->user_id === $viewer_id
				|| in_array( 'vk_review_documents', Requests::user_caps( $viewer_id ), true );
		}

		if ( ! $allowed ) {
			wp_die( 'به این فایل دسترسی ندارید.', 'دانلود فایل', array( 'response' => 403 ) );
		}

		$base     = self::dir();
		$base_dir = realpath( $base );
		$target   = realpath( $base . '/' . ltrim( (string) $file->path, '/' ) );
		if ( ! $base_dir || ! $target || ! str_starts_with( $target, $base_dir . DIRECTORY_SEPARATOR ) || ! is_readable( $target ) ) {
			wp_die( 'فایل روی دیسک پیدا نشد.', 'دانلود فایل', array( 'response' => 404 ) );
		}

		AuditLog::log(
			'service_file_downloaded',
			array(
				'object_type' => 'file',
				'object_id'   => (int) $file->id,
			)
		);

		nocache_headers();
		header( 'Content-Type: ' . ( '' !== (string) $file->mime ? (string) $file->mime : 'application/octet-stream' ) );
		header( 'Content-Length: ' . (string) filesize( $target ) );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'Content-Disposition: attachment; filename="' . rawurlencode( (string) $file->original_name ) . '"; filename*=UTF-8\'\'' . rawurlencode( (string) $file->original_name ) );

		readfile( $target ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_readfile -- private storage outside the web root.
		exit;
	}
}
