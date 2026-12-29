<?php
/**
 * Admin meta boxes for library items, courses and lessons.
 *
 * Files are uploaded into the private library storage outside the web root;
 * editing the stored relative path is also possible. Quiz questions are
 * validated with AcademyRules before being saved as normalized JSON.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Library;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Admin {

	/**
	 * Register admin hooks.
	 *
	 * @return void
	 */
	public static function register(): void {
		add_action( 'add_meta_boxes', array( self::class, 'meta_boxes' ) );
		add_action( 'add_meta_boxes', array( self::class, 'course_lesson_box' ), 10, 2 );
		add_action( 'post_edit_form_tag', array( self::class, 'form_tag' ) );
		add_action( 'save_post_' . ContentTypes::ITEM_TYPE, array( self::class, 'save_item' ), 10, 2 );
		add_action( 'save_post_' . ContentTypes::COURSE_TYPE, array( self::class, 'save_course' ), 10, 2 );
		add_action( 'save_post_' . ContentTypes::LESSON_TYPE, array( self::class, 'save_lesson' ), 10, 2 );
	}

	/**
	 * Add meta boxes for library items and courses.
	 *
	 * @return void
	 */
	public static function meta_boxes(): void {
		add_meta_box( 'vk_library_item_box', 'مشخصات کتاب یا راهنما', array( self::class, 'item_box' ), ContentTypes::ITEM_TYPE, 'normal', 'high' );
		add_meta_box( 'vk_course_box', 'مشخصات دوره', array( self::class, 'course_box' ), ContentTypes::COURSE_TYPE, 'normal', 'high' );
		add_meta_box( 'vk_lesson_box', 'ویدیو، ضمیمه و آزمون درس', array( self::class, 'lesson_box' ), ContentTypes::LESSON_TYPE, 'normal', 'high' );
	}

	/**
	 * Add a box on course screens explaining lesson assignment.
	 *
	 * @param string       $post_type Current post type.
	 * @param \WP_Post|null $post      Current post.
	 * @return void
	 */
	public static function course_lesson_box( string $post_type, $post = null ): void {
		if ( ContentTypes::COURSE_TYPE !== $post_type ) {
			return;
		}
		add_meta_box(
			'vk_course_lessons_hint',
			'درس‌های این دوره',
			static function (): void {
				echo '<p>هر درس یک «درس» در منوی «درس‌های دوره» است؛ در ویرایش درس، دوره‌ی مربوط را انتخاب کنید. ترتیب درس‌ها با فیلد «ترتیب» در جعبه‌ی «ویژگی‌های صفحه» تعیین می‌شود.</p>';
			},
			ContentTypes::COURSE_TYPE,
			'side',
			'default'
		);
	}

	/**
	 * Add multipart encoding to our edit forms for uploads.
	 *
	 * @param \WP_Post|null $post Post being edited.
	 * @return void
	 */
	public static function form_tag( $post = null ): void {
		if ( $post instanceof \WP_Post && in_array( $post->post_type, array( ContentTypes::ITEM_TYPE, ContentTypes::LESSON_TYPE ), true ) ) {
			echo ' enctype="multipart/form-data"';
		}
	}

	/**
	 * Show and clear a save error for this post.
	 *
	 * @param int $post_id Post id.
	 * @return void
	 */
	private static function error_notice( int $post_id ): void {
		$key     = 'vk_library_admin_error_' . $post_id;
		$message = get_transient( $key );
		if ( ! is_string( $message ) || '' === $message ) {
			return;
		}
		delete_transient( $key );
		echo '<div class="notice notice-error inline"><p>' . esc_html( $message ) . '</p></div>';
	}

	/**
	 * Save error helper.
	 *
	 * @param int    $post_id Post id.
	 * @param string $message Message.
	 * @return void
	 */
	private static function set_error( int $post_id, string $message ): void {
		set_transient( 'vk_library_admin_error_' . $post_id, $message, 120 );
	}

	/**
	 * Whether the request may save our meta.
	 *
	 * @param int      $post_id Post id.
	 * @param \WP_Post $post    Post object.
	 * @return bool
	 */
	private static function can_save( int $post_id, $post ): bool {
		if ( defined( 'DOING_AUTOSAVE' ) && DOING_AUTOSAVE ) {
			return false;
		}
		if ( wp_is_post_revision( $post_id ) || ! $post instanceof \WP_Post ) {
			return false;
		}
		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return false;
		}

		$nonce = isset( $_POST['vk_library_meta_nonce'] ) ? sanitize_text_field( wp_unslash( (string) $_POST['vk_library_meta_nonce'] ) ) : '';

		return '' !== $nonce && (bool) wp_verify_nonce( $nonce, 'vk_library_meta' );
	}

	/**
	 * Handle an optional uploaded file for one meta key.
	 *
	 * @param int    $post_id Post id.
	 * @param string $field   File input field name.
	 * @param string $meta    Target meta key.
	 * @param string $kind    library, video or attachment.
	 * @param string $subdir  Private storage subdirectory.
	 * @return bool Whether an upload was processed without error.
	 */
	private static function handle_upload( int $post_id, string $field, string $meta, string $kind, string $subdir ): bool {
		if ( empty( $_FILES[ $field ] ) || ! is_array( $_FILES[ $field ] ) ) {
			return true;
		}

		$file = $_FILES[ $field ]; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- validated in store_upload.
		if ( isset( $file['error'] ) && UPLOAD_ERR_NO_FILE === (int) $file['error'] ) {
			return true;
		}

		$stored = ProtectedFiles::store_upload( $file, $subdir, $kind );
		if ( is_wp_error( $stored ) ) {
			self::set_error( $post_id, $stored->get_error_message() );
			return false;
		}

		update_post_meta( $post_id, $meta, $stored );
		return true;
	}

	/**
	 * Library item meta box.
	 *
	 * @param \WP_Post $post Post object.
	 * @return void
	 */
	public static function item_box( $post ): void {
		$item_id = (int) $post->ID;
		$kind    = LibraryItems::kind( $item_id );
		$version = (string) get_post_meta( $item_id, '_vk_library_version', true );
		$path    = LibraryItems::file_path( $item_id );

		wp_nonce_field( 'vk_library_meta', 'vk_library_meta_nonce' );
		echo '<div class="vk-library-box">';
		self::error_notice( $item_id );
		echo '<p><label for="vk_item_kind">نوع:</label><br>';
		echo '<select id="vk_item_kind" name="vk_item_kind">';
		foreach ( LibraryItems::kinds() as $value => $label ) {
			echo '<option value="' . esc_attr( $value ) . '"' . selected( $kind, $value, false ) . '>' . esc_html( $label ) . '</option>';
		}
		echo '</select></p>';
		echo '<p><label for="vk_library_version">نسخه:</label><br>';
		echo '<input id="vk_library_version" type="text" name="vk_library_version" value="' . esc_attr( '' !== $version ? $version : '0.1.0' ) . '"></p>';
		echo '<p><label for="vk_library_file_path">مسیر فایل در فضای خصوصی:</label><br>';
		echo '<input id="vk_library_file_path" class="widefat" type="text" name="vk_library_file_path" value="' . esc_attr( $path ) . '" placeholder="library/' . esc_attr( (string) $item_id ) . '/file.pdf"></p>';
		echo '<p><label for="vk_library_file_upload">یا بارگذاری فایل تازه:</label><br>';
		echo '<input id="vk_library_file_upload" type="file" name="vk_library_file_upload" accept=".pdf,.epub,.doc,.docx"></p>';
		echo '<p class="description">فایل‌ها بیرون از وب‌روت در پوشه‌ی خصوصی ذخیره می‌شوند و فقط با لینک امضاشده‌ی کوتاه‌مدت برای خریدار قابل دانلود هستند. فرمت‌های مجاز: pdf، epub، doc، docx.</p>';
		echo '</div>';
	}

	/**
	 * Course meta box.
	 *
	 * @param \WP_Post $post Post object.
	 * @return void
	 */
	public static function course_box( $post ): void {
		$course_id = (int) $post->ID;
		$level     = (string) get_post_meta( $course_id, '_vk_course_level', true );
		$duration  = (string) get_post_meta( $course_id, '_vk_course_duration', true );

		wp_nonce_field( 'vk_library_meta', 'vk_library_meta_nonce' );
		echo '<div class="vk-library-box">';
		self::error_notice( $course_id );
		echo '<p><label for="vk_course_level">سطح دوره:</label><br>';
		echo '<input id="vk_course_level" type="text" name="vk_course_level" value="' . esc_attr( $level ) . '" placeholder="مقدماتی، متوسط، پیشرفته"></p>';
		echo '<p><label for="vk_course_duration">مدت تقریبی:</label><br>';
		echo '<input id="vk_course_duration" type="text" name="vk_course_duration" value="' . esc_attr( $duration ) . '" placeholder="مثلاً ۴ ساعت"></p>';
		echo '<p class="description">توضیح دوره در ویرایشگر اصلی نوشته می‌شود.</p>';
		echo '</div>';
	}

	/**
	 * Lesson meta box.
	 *
	 * @param \WP_Post $post Post object.
	 * @return void
	 */
	public static function lesson_box( $post ): void {
		$lesson_id = (int) $post->ID;
		$parent_id = (int) $post->post_parent;
		$courses   = get_posts(
			array(
				'post_type'      => ContentTypes::COURSE_TYPE,
				'post_status'    => array( 'publish', 'draft', 'private' ),
				'posts_per_page' => 200,
				'orderby'        => 'title',
				'order'          => 'ASC',
			)
		);

		$quiz_raw = get_post_meta( $lesson_id, '_vk_quiz_questions', true );
		if ( is_array( $quiz_raw ) ) {
			$quiz_raw = wp_json_encode( $quiz_raw, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT );
		}

		wp_nonce_field( 'vk_library_meta', 'vk_library_meta_nonce' );
		echo '<div class="vk-library-box">';
		self::error_notice( $lesson_id );

		echo '<p><label for="vk_lesson_course">دوره‌ی مربوط:</label><br><select id="vk_lesson_course" name="vk_lesson_course">';
		echo '<option value="0">— بدون دوره —</option>';
		foreach ( $courses as $course ) {
			echo '<option value="' . esc_attr( (string) $course->ID ) . '"' . selected( $parent_id, (int) $course->ID, false ) . '>' . esc_html( get_the_title( $course ) ) . '</option>';
		}
		echo '</select></p>';

		echo '<p><label for="vk_lesson_duration">مدت درس:</label><br>';
		echo '<input id="vk_lesson_duration" type="text" name="vk_lesson_duration" value="' . esc_attr( (string) get_post_meta( $lesson_id, '_vk_lesson_duration', true ) ) . '" placeholder="مثلاً ۱۲ دقیقه"></p>';

		echo '<fieldset style="border:1px solid #dcdcde;padding:12px;margin:12px 0"><legend>ویدیو</legend>';
		echo '<p><label for="vk_video_path">مسیر ویدیوی خصوصی:</label><br>';
		echo '<input id="vk_video_path" class="widefat" type="text" name="vk_video_path" value="' . esc_attr( Courses::video_path( $lesson_id ) ) . '" placeholder="academy/' . esc_attr( (string) $lesson_id ) . '/video.mp4"></p>';
		echo '<p><label for="vk_video_upload">یا بارگذاری ویدیو:</label><br>';
		echo '<input id="vk_video_upload" type="file" name="vk_video_upload" accept=".mp4,.m4v,.webm,.mov"></p>';
		echo '<p><label for="vk_video_url">یا نشانی ویدیوی بیرونی:</label><br>';
		echo '<input id="vk_video_url" class="widefat" type="url" name="vk_video_url" value="' . esc_attr( Courses::video_url( $lesson_id ) ) . '"></p>';
		echo '</fieldset>';

		echo '<fieldset style="border:1px solid #dcdcde;padding:12px;margin:12px 0"><legend>ضمیمه</legend>';
		echo '<p><label for="vk_attachment_path">مسیر ضمیمه‌ی خصوصی:</label><br>';
		echo '<input id="vk_attachment_path" class="widefat" type="text" name="vk_attachment_path" value="' . esc_attr( Courses::attachment_path( $lesson_id ) ) . '"></p>';
		echo '<p><label for="vk_attachment_upload">یا بارگذاری ضمیمه:</label><br>';
		echo '<input id="vk_attachment_upload" type="file" name="vk_attachment_upload" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.zip,.txt"></p>';
		echo '<p><label for="vk_attachment_name">نام نمایشی ضمیمه:</label><br>';
		echo '<input id="vk_attachment_name" class="widefat" type="text" name="vk_attachment_name" value="' . esc_attr( Courses::attachment_name( $lesson_id ) ) . '"></p>';
		echo '<p><label for="vk_attachment_url">یا نشانی ضمیمه‌ی بیرونی:</label><br>';
		echo '<input id="vk_attachment_url" class="widefat" type="url" name="vk_attachment_url" value="' . esc_attr( Courses::attachment_url( $lesson_id ) ) . '"></p>';
		echo '</fieldset>';

		echo '<p><label for="vk_quiz_questions">آزمون درس (JSON):</label><br>';
		echo '<textarea id="vk_quiz_questions" class="widefat" rows="8" name="vk_quiz_questions" placeholder=\'[{"id":"q1","prompt":"...","options":["..."],"correct":0}]\'>' . esc_textarea( is_string( $quiz_raw ) ? $quiz_raw : '' ) . '</textarea></p>';
		echo '<p class="description">هر پرسش: id، prompt، دست‌کم دو گزینه در options و ایندکس گزینه‌ی درست در correct (از صفر). پاسخ درست هرگز در REST درس به دانشجو فرستاده نمی‌شود.</p>';
		echo '<p><label for="vk_pass_score">نمره‌ی قبولی آزمون (۰ تا ۱۰۰):</label><br>';
		echo '<input id="vk_pass_score" type="number" min="0" max="100" name="vk_pass_score" value="' . esc_attr( (string) Courses::pass_score( $lesson_id ) ) . '"></p>';
		echo '</div>';
	}

	/**
	 * Save library item.
	 *
	 * @param int      $post_id Post id.
	 * @param \WP_Post $post    Post object.
	 * @return void
	 */
	public static function save_item( int $post_id, $post ): void {
		if ( ! self::can_save( $post_id, $post ) ) {
			return;
		}

		$kind = isset( $_POST['vk_item_kind'] ) ? sanitize_key( (string) wp_unslash( $_POST['vk_item_kind'] ) ) : LibraryItems::KIND_EBOOK;
		$kinds = LibraryItems::kinds();
		if ( ! isset( $kinds[ $kind ] ) ) {
			$kind = LibraryItems::KIND_EBOOK;
		}
		update_post_meta( $post_id, '_vk_item_kind', $kind );

		$version = isset( $_POST['vk_library_version'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_library_version'] ) ) : '0.1.0';
		update_post_meta( $post_id, '_vk_library_version', '' !== $version ? $version : '0.1.0' );

		$path = isset( $_POST['vk_library_file_path'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_library_file_path'] ) ) : '';
		update_post_meta( $post_id, '_vk_library_file', ltrim( str_replace( '..', '', $path ), '/' ) );

		self::handle_upload( $post_id, 'vk_library_file_upload', '_vk_library_file', 'library', 'library/' . $post_id );
	}

	/**
	 * Save course fields.
	 *
	 * @param int      $post_id Post id.
	 * @param \WP_Post $post    Post object.
	 * @return void
	 */
	public static function save_course( int $post_id, $post ): void {
		if ( ! self::can_save( $post_id, $post ) ) {
			return;
		}

		$level    = isset( $_POST['vk_course_level'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_course_level'] ) ) : '';
		$duration = isset( $_POST['vk_course_duration'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_course_duration'] ) ) : '';
		update_post_meta( $post_id, '_vk_course_level', $level );
		update_post_meta( $post_id, '_vk_course_duration', $duration );
	}

	/**
	 * Save lesson fields and quiz.
	 *
	 * @param int      $post_id Post id.
	 * @param \WP_Post $post    Post object.
	 * @return void
	 */
	public static function save_lesson( int $post_id, $post ): void {
		if ( ! self::can_save( $post_id, $post ) ) {
			return;
		}

		global $wpdb;
		$course_id = isset( $_POST['vk_lesson_course'] ) ? absint( wp_unslash( $_POST['vk_lesson_course'] ) ) : 0;
		$course    = $course_id > 0 ? get_post( $course_id ) : null;
		if ( $course && ContentTypes::COURSE_TYPE === $course->post_type ) {
			if ( (int) $post->post_parent !== $course_id ) {
				$wpdb->update( $wpdb->posts, array( 'post_parent' => $course_id ), array( 'ID' => $post_id ), array( '%d' ), array( '%d' ) );
				clean_post_cache( $post_id );
			}
		} elseif ( 0 === $course_id && (int) $post->post_parent !== 0 ) {
			$wpdb->update( $wpdb->posts, array( 'post_parent' => 0 ), array( 'ID' => $post_id ), array( '%d' ), array( '%d' ) );
			clean_post_cache( $post_id );
		}

		$duration = isset( $_POST['vk_lesson_duration'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_lesson_duration'] ) ) : '';
		update_post_meta( $post_id, '_vk_lesson_duration', $duration );

		$video_path = isset( $_POST['vk_video_path'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_video_path'] ) ) : '';
		update_post_meta( $post_id, '_vk_video_path', ltrim( str_replace( '..', '', $video_path ), '/' ) );
		self::handle_upload( $post_id, 'vk_video_upload', '_vk_video_path', 'video', 'academy/' . $post_id );

		$video_url = isset( $_POST['vk_video_url'] ) ? esc_url_raw( (string) wp_unslash( $_POST['vk_video_url'] ) ) : '';
		update_post_meta( $post_id, '_vk_video_url', $video_url );

		$attachment_path = isset( $_POST['vk_attachment_path'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_attachment_path'] ) ) : '';
		update_post_meta( $post_id, '_vk_attachment_path', ltrim( str_replace( '..', '', $attachment_path ), '/' ) );
		self::handle_upload( $post_id, 'vk_attachment_upload', '_vk_attachment_path', 'attachment', 'academy/' . $post_id );

		$attachment_url = isset( $_POST['vk_attachment_url'] ) ? esc_url_raw( (string) wp_unslash( $_POST['vk_attachment_url'] ) ) : '';
		update_post_meta( $post_id, '_vk_attachment_url', $attachment_url );

		$attachment_name = isset( $_POST['vk_attachment_name'] ) ? sanitize_text_field( (string) wp_unslash( $_POST['vk_attachment_name'] ) ) : '';
		update_post_meta( $post_id, '_vk_attachment_name', $attachment_name );

		$pass_score = isset( $_POST['vk_pass_score'] ) ? absint( wp_unslash( $_POST['vk_pass_score'] ) ) : AcademyRules::PASS_SCORE;
		update_post_meta( $post_id, '_vk_pass_score', AcademyRules::clamp_percent( $pass_score ) );

		$raw = isset( $_POST['vk_quiz_questions'] ) ? trim( (string) wp_unslash( $_POST['vk_quiz_questions'] ) ) : '';
		if ( '' === $raw ) {
			delete_post_meta( $post_id, '_vk_quiz_questions' );
			return;
		}

		$decoded = json_decode( $raw, true );
		if ( JSON_ERROR_NONE !== json_last_error() || ! is_array( $decoded ) ) {
			self::set_error( $post_id, 'متن آزمون باید آرایه‌ی JSON معتبر باشد؛ تغییرات آزمون ذخیره نشد.' );
			return;
		}

		$clean = AcademyRules::sanitize_questions( $decoded );
		if ( empty( $clean ) ) {
			self::set_error( $post_id, 'هیچ پرسش معتبری در آزمون نبود (هر پرسش باید prompt، دو گزینه و ایندکس correct معتبر داشته باشد).' );
			return;
		}

		update_post_meta( $post_id, '_vk_quiz_questions', wp_json_encode( $clean, JSON_UNESCAPED_UNICODE ) );
	}
}
