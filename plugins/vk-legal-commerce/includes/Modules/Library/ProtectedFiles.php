<?php
/**
 * Private storage and signed, time-limited streaming for library downloads,
 * lesson videos and lesson attachments.
 *
 * Files live outside the web root (the private_dir setting or the sibling
 * vk-legal-private directory) with deny-all guard files. A download always
 * requires a valid HMAC link issued to the purchaser, the same logged-in user
 * and an active entitlement checked again at download time.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

use VKLegalCommerce\Core\AuditLog;
use VKLegalCommerce\Core\Settings;
use VKLegalCommerce\Core\SignedUrl;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ProtectedFiles {

	/**
	 * Allowed extensions and MIME types for e-books and guides.
	 *
	 * @return array<string, string>
	 */
	public static function library_mimes(): array {
		return array(
			'pdf'  => 'application/pdf',
			'epub' => 'application/epub+zip',
			'doc'  => 'application/msword',
			'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		);
	}

	/**
	 * Allowed video extensions and MIME types.
	 *
	 * @return array<string, string>
	 */
	public static function video_mimes(): array {
		return array(
			'mp4'  => 'video/mp4',
			'm4v'  => 'video/mp4',
			'webm' => 'video/webm',
			'mov'  => 'video/quicktime',
		);
	}

	/**
	 * Allowed attachment extensions and MIME types.
	 *
	 * @return array<string, string>
	 */
	public static function attachment_mimes(): array {
		return array(
			'pdf'  => 'application/pdf',
			'jpg'  => 'image/jpeg',
			'jpeg' => 'image/jpeg',
			'png'  => 'image/png',
			'doc'  => 'application/msword',
			'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			'zip'  => 'application/zip',
			'txt'  => 'text/plain',
		);
	}

	/**
	 * Absolute private storage directory (shared with the service files).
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
	 * Create a directory inside the private storage with guard files.
	 *
	 * @param string $dir Absolute directory.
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
	 * Store an uploaded library file outside the web root.
	 *
	 * @param array<string, mixed> $file   Entry from $_FILES.
	 * @param string               $subdir Relative subdirectory (e.g. library/12).
	 * @param string               $kind   library, video or attachment.
	 * @return string|\WP_Error Relative path inside the private directory.
	 */
	public static function store_upload( array $file, string $subdir, string $kind = 'library' ) {
		if ( empty( $file['tmp_name'] ) || ! isset( $file['name'] ) ) {
			return new \WP_Error( 'vk_library_file_missing', 'فایلی ارسال نشده است.', array( 'status' => 400 ) );
		}

		if ( isset( $file['error'] ) && UPLOAD_ERR_OK !== (int) $file['error'] ) {
			return new \WP_Error( 'vk_library_upload_error', 'بارگذاری فایل کامل نشد.', array( 'status' => 400 ) );
		}

		$maps = array(
			'library'    => self::library_mimes(),
			'video'      => self::video_mimes(),
			'attachment' => self::attachment_mimes(),
		);
		$map  = $maps[ $kind ] ?? $maps['library'];

		$name = sanitize_file_name( (string) $file['name'] );
		$ext  = strtolower( (string) pathinfo( $name, PATHINFO_EXTENSION ) );
		if ( '' === $ext || ! isset( $map[ $ext ] ) ) {
			return new \WP_Error( 'vk_library_file_type', 'نوع فایل مجاز نیست.', array( 'status' => 400 ) );
		}

		$tmp = (string) $file['tmp_name'];
		if ( ! is_file( $tmp ) ) {
			return new \WP_Error( 'vk_library_file_missing', 'فایل موقت پیدا نشد.', array( 'status' => 400 ) );
		}

		$size = (int) filesize( $tmp );
		if ( $size <= 0 ) {
			return new \WP_Error( 'vk_library_file_empty', 'فایل خالی است.', array( 'status' => 400 ) );
		}

		$max = (int) apply_filters( 'vk_legal_commerce_library_max_bytes', 'video' === $kind ? 200 * 1024 * 1024 : 50 * 1024 * 1024 );
		if ( $size > $max ) {
			return new \WP_Error( 'vk_library_file_large', 'حجم فایل از حد مجاز بیشتر است.', array( 'status' => 400 ) );
		}

		$clean_subdir = trim( (string) preg_replace( '/[^a-z0-9_\/-]/i', '', str_replace( '\\', '/', $subdir ) ), '/' );
		if ( '' === $clean_subdir || str_contains( $clean_subdir, '..' ) ) {
			$clean_subdir = 'library';
		}

		$dir = self::dir() . '/' . $clean_subdir;
		if ( ! self::ensure_dir( $dir ) ) {
			return new \WP_Error( 'vk_library_dir', 'ساخت فضای ذخیره‌سازی ممکن نشد.', array( 'status' => 500 ) );
		}

		$stored   = wp_generate_password( 32, false, false ) . '.' . $ext;
		$relative = $clean_subdir . '/' . $stored;
		$target   = $dir . '/' . $stored;

		$moved = is_uploaded_file( $tmp ) ? move_uploaded_file( $tmp, $target ) : rename( $tmp, $target );
		if ( ! $moved ) {
			return new \WP_Error( 'vk_library_write', 'ذخیره‌ی فایل ممکن نشد.', array( 'status' => 500 ) );
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_chmod -- private storage permissions.
		@chmod( $target, 0640 );

		return $relative;
	}

	/**
	 * Signing secret.
	 *
	 * @return string
	 */
	private static function secret(): string {
		return wp_salt( 'auth' ) . '|vk-legal-library';
	}

	/**
	 * Signed download link for a purchased library item.
	 *
	 * @param int $item_id Item id.
	 * @param int $user_id Purchaser user id.
	 * @param int $ttl     Lifetime seconds.
	 * @return array<string, string>
	 */
	public static function item_url( int $item_id, int $user_id, int $ttl = 600 ): array {
		$ttl  = max( 30, $ttl );
		$urls = self::signed_url( $item_id, 'item', $user_id, $ttl );

		AuditLog::log(
			'library_item_link_issued',
			array(
				'object_type' => 'library_item',
				'object_id'   => $item_id,
				'meta'        => array( 'ttl' => $ttl ),
			)
		);

		return $urls;
	}

	/**
	 * Signed link for a lesson video or attachment.
	 *
	 * @param int    $lesson_id Lesson id.
	 * @param string $kind      video or attachment.
	 * @param int    $user_id   Purchaser user id.
	 * @param int    $ttl       Lifetime seconds.
	 * @return array<string, string>|\WP_Error
	 */
	public static function lesson_file_url( int $lesson_id, string $kind, int $user_id, int $ttl = 600 ) {
		if ( ! in_array( $kind, array( 'video', 'attachment' ), true ) ) {
			return new \WP_Error( 'vk_library_kind', 'نوع فایل نامعتبر است.', array( 'status' => 400 ) );
		}

		$ttl  = max( 30, $ttl );
		$urls = self::signed_url( $lesson_id, $kind, $user_id, $ttl );

		AuditLog::log(
			'lesson_file_link_issued',
			array(
				'object_type' => 'lesson',
				'object_id'   => $lesson_id,
				'meta'        => array(
					'kind' => $kind,
					'ttl'  => $ttl,
				),
			)
		);

		return $urls;
	}

	/**
	 * Build signed URL params.
	 *
	 * @param int    $object_id Item or lesson id.
	 * @param string $kind      item, video or attachment.
	 * @param int    $user_id   User id.
	 * @param int    $ttl       Lifetime seconds.
	 * @return array<string, string>
	 */
	private static function signed_url( int $object_id, string $kind, int $user_id, int $ttl ): array {
		$params = SignedUrl::sign(
			array(
				'vkl'  => $object_id,
				'kind' => $kind,
				'u'    => $user_id,
			),
			$ttl,
			self::secret()
		);

		return array(
			'url'        => add_query_arg( $params, home_url( '/' ) ),
			'expires_at' => gmdate( 'Y-m-d H:i:s', time() + $ttl ),
		);
	}

	/**
	 * Resolve and validate a private file path.
	 *
	 * @param string $relative Relative path.
	 * @return string|false Absolute path or false.
	 */
	private static function resolve( string $relative ) {
		$relative = ltrim( trim( $relative ), '/' );
		if ( '' === $relative ) {
			return false;
		}

		$base   = realpath( self::dir() );
		$target = realpath( self::dir() . '/' . $relative );

		if ( ! $base || ! $target || ! str_starts_with( $target, $base . DIRECTORY_SEPARATOR ) || ! is_file( $target ) || ! is_readable( $target ) ) {
			return false;
		}

		return $target;
	}

	/**
	 * MIME type lookup by extension.
	 *
	 * @param string $path Absolute path.
	 * @return string
	 */
	private static function mime_for( string $path ): string {
		$ext  = strtolower( (string) pathinfo( $path, PATHINFO_EXTENSION ) );
		$maps = array_merge( self::library_mimes(), self::video_mimes(), self::attachment_mimes() );

		return $maps[ $ext ] ?? 'application/octet-stream';
	}

	/**
	 * Serve signed library/lesson files on template_redirect.
	 *
	 * @return void
	 */
	public static function handle_download(): void {
		if ( ! isset( $_GET['vkl'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- signed link carries its own HMAC.
			return;
		}

		$params = array(
			'vkl'     => absint( wp_unslash( $_GET['vkl'] ) ), // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			'kind'    => isset( $_GET['kind'] ) ? sanitize_key( (string) wp_unslash( $_GET['kind'] ) ) : '', // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			'u'       => isset( $_GET['u'] ) ? absint( wp_unslash( $_GET['u'] ) ) : 0, // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			'expires' => isset( $_GET['expires'] ) ? absint( wp_unslash( $_GET['expires'] ) ) : 0, // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			'sig'     => isset( $_GET['sig'] ) ? sanitize_text_field( (string) wp_unslash( $_GET['sig'] ) ) : '', // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		);

		if ( ! SignedUrl::verify( $params, self::secret() ) ) {
			wp_die( esc_html( 'لینک دانلود نامعتبر یا منقضی شده است؛ لینک تازه بسازید.' ), 'دانلود فایل', array( 'response' => 403 ) );
		}

		$viewer = get_current_user_id();
		if ( $viewer <= 0 || $viewer !== $params['u'] ) {
			wp_die( esc_html( 'برای استفاده از این لینک باید با همان حساب خریدار وارد شده باشید.' ), 'دانلود فایل', array( 'response' => 403 ) );
		}

		$kind     = $params['kind'];
		$object   = $params['vkl'];
		$relative = '';
		$filename = '';
		$inline   = false;
		$ranges   = false;

		if ( 'item' === $kind ) {
			$item = LibraryItems::get_published( $object );
			if ( null === $item ) {
				wp_die( esc_html( 'کتاب یا راهنما پیدا نشد.' ), 'دانلود فایل', array( 'response' => 404 ) );
			}

			$entitlement = Entitlements::find( $viewer, 'library_item', $object );
			if ( ! AccessRules::can_use_download_link( $entitlement, $viewer, $params['u'] ) ) {
				wp_die( esc_html( 'فقط خریدار این کتاب به دانلود دسترسی دارد.' ), 'دانلود فایل', array( 'response' => 403 ) );
			}

			$relative = LibraryItems::file_path( $object );
			$filename = sanitize_file_name( $item['title'] ) . '.' . pathinfo( $relative, PATHINFO_EXTENSION );
		} elseif ( in_array( $kind, array( 'video', 'attachment' ), true ) ) {
			$lesson = get_post( $object );
			if ( ! $lesson || ContentTypes::LESSON_TYPE !== $lesson->post_type || 'publish' !== $lesson->post_status ) {
				wp_die( esc_html( 'درس پیدا نشد.' ), 'دانلود فایل', array( 'response' => 404 ) );
			}

			$course_id = (int) $lesson->post_parent;
			if ( null === Courses::get_published( $course_id ) ) {
				wp_die( esc_html( 'دوره پیدا نشد.' ), 'دانلود فایل', array( 'response' => 404 ) );
			}

			$entitlement = Entitlements::find( $viewer, 'course', $course_id );
			if ( ! AccessRules::can_use_download_link( $entitlement, $viewer, $params['u'] ) ) {
				wp_die( esc_html( 'فقط خریدار این دوره به محتوای درس دسترسی دارد.' ), 'دانلود فایل', array( 'response' => 403 ) );
			}

			if ( 'video' === $kind ) {
				$relative = Courses::video_path( $object );
				$filename = sanitize_file_name( get_the_title( $lesson ) ) . '.' . pathinfo( $relative, PATHINFO_EXTENSION );
				$inline   = true;
				$ranges   = true;
			} else {
				$relative = Courses::attachment_path( $object );
				$filename = Courses::attachment_name( $object );
			}
		} else {
			wp_die( esc_html( 'نوع فایل نامعتبر است.' ), 'دانلود فایل', array( 'response' => 400 ) );
		}

		$target = self::resolve( $relative );
		if ( false === $target ) {
			wp_die( esc_html( 'فایل روی دیسک پیدا نشد.' ), 'دانلود فایل', array( 'response' => 404 ) );
		}

		AuditLog::log(
			'library_file_downloaded',
			array(
				'object_type' => 'lesson' === $kind ? 'lesson' : 'library_item',
				'object_id'   => $object,
				'meta'        => array( 'kind' => $kind ),
			)
		);

		self::stream( $target, self::mime_for( $target ), '' !== $filename ? $filename : basename( $target ), $inline, $ranges );
	}

	/**
	 * Stream a file with no-cache headers and optional byte ranges for video.
	 *
	 * @param string $target   Absolute path.
	 * @param string $mime     MIME type.
	 * @param string $filename Download name.
	 * @param bool   $inline   Inline disposition when true.
	 * @param bool   $ranges   Honour HTTP Range requests.
	 * @return void
	 */
	private static function stream( string $target, string $mime, string $filename, bool $inline, bool $ranges ): void {
		$size  = (int) filesize( $target );
		$start = 0;
		$end   = $size > 0 ? $size - 1 : 0;

		nocache_headers();
		header( 'Content-Type: ' . $mime );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'Content-Disposition: ' . ( $inline ? 'inline' : 'attachment' ) . '; filename="' . rawurlencode( $filename ) . '"; filename*=UTF-8\'\'' . rawurlencode( $filename ) );

		if ( $ranges ) {
			header( 'Accept-Ranges: bytes' );
		}

		$range = isset( $_SERVER['HTTP_RANGE'] ) ? (string) $_SERVER['HTTP_RANGE'] : '';
		if ( $ranges && '' !== $range && preg_match( '/^bytes=(\d*)-(\d*)$/', $range, $match ) ) {
			if ( '' !== $match[1] ) {
				$start = (int) $match[1];
			} elseif ( '' !== $match[2] ) {
				$start = max( 0, $size - (int) $match[2] );
			}
			if ( '' !== $match[2] && '' !== $match[1] ) {
				$end = min( $end, (int) $match[2] );
			}
			if ( $start < 0 || $start > $end || $start >= $size ) {
				status_header( 416 );
				header( 'Content-Range: bytes */' . $size );
				exit;
			}
			status_header( 206 );
			header( 'Content-Range: bytes ' . $start . '-' . $end . '/' . $size );
		}

		$length = $end - $start + 1;
		header( 'Content-Length: ' . $length );

		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fopen -- streaming a private file.
		$handle = fopen( $target, 'rb' );
		if ( false === $handle ) {
			return;
		}

		if ( $start > 0 ) {
			fseek( $handle, $start ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fseek
		}

		$remaining = $length;
		while ( $remaining > 0 && ! feof( $handle ) ) {
			$chunk = fread( $handle, (int) min( 65536, $remaining ) ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fread
			if ( false === $chunk || '' === $chunk ) {
				break;
			}
			echo $chunk; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- binary stream.
			$remaining -= strlen( $chunk );
		}

		fclose( $handle ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
		exit;
	}
}
