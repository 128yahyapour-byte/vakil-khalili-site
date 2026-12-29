<?php
/**
 * Plugin settings page.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Settings {

	public const OPTION = 'vk_legal_commerce_settings';

	/**
	 * Default settings.
	 *
	 * @return array<string, mixed>
	 */
	public static function defaults(): array {
		return array(
			'currency'       => 'IRT',
			'staging_mode'   => 1,
			'legal_reviewer' => '',
			'support_email'  => (string) get_option( 'admin_email' ),
			'private_dir'    => '',
		);
	}

	/**
	 * Read one setting with defaults.
	 *
	 * @param string $key     Setting key.
	 * @param mixed  $default Fallback value.
	 * @return mixed
	 */
	public static function get( string $key, mixed $default = null ): mixed {
		$settings = wp_parse_args( (array) get_option( self::OPTION, array() ), self::defaults() );

		return array_key_exists( $key, $settings ) ? $settings[ $key ] : $default;
	}

	/**
	 * Register the setting with WordPress.
	 *
	 * @return void
	 */
	public static function register(): void {
		register_setting(
			'vk_legal_commerce',
			self::OPTION,
			array(
				'type'              => 'array',
				'default'           => self::defaults(),
				'sanitize_callback' => array( self::class, 'sanitize' ),
			)
		);
	}

	/**
	 * Sanitize settings input.
	 *
	 * @param mixed $input Raw input.
	 * @return array<string, mixed>
	 */
	public static function sanitize( mixed $input ): array {
		$input = is_array( $input ) ? $input : array();

		$currency = isset( $input['currency'] ) ? sanitize_key( (string) $input['currency'] ) : 'IRT';
		if ( ! in_array( $currency, array( 'IRT', 'IRR' ), true ) ) {
			$currency = 'IRT';
		}

		$email = isset( $input['support_email'] ) ? sanitize_email( (string) $input['support_email'] ) : '';
		if ( '' === $email ) {
			$email = (string) get_option( 'admin_email' );
		}

		return array(
			'currency'       => $currency,
			'staging_mode'   => empty( $input['staging_mode'] ) ? 0 : 1,
			'legal_reviewer' => isset( $input['legal_reviewer'] ) ? sanitize_text_field( (string) $input['legal_reviewer'] ) : '',
			'support_email'  => $email,
			'private_dir'    => isset( $input['private_dir'] ) ? self::sanitize_private_dir( (string) $input['private_dir'] ) : '',
		);
	}

	/**
	 * Normalize the private storage path.
	 *
	 * The path must be absolute and must not point inside the web root;
	 * portal file downloads are served from here.
	 *
	 * @param string $value Raw path input.
	 * @return string
	 */
	public static function sanitize_private_dir( string $value ): string {
		$value = trim( str_replace( '\\', '/', $value ) );
		if ( '' === $value || '/' !== $value[0] ) {
			return '';
		}

		$docroot = realpath( $_SERVER['DOCUMENT_ROOT'] ?? '' );
		$target  = realpath( $value );
		if ( $docroot && $target && str_starts_with( $target, $docroot ) ) {
			return '';
		}

		return untrailingslashit( $value );
	}

	/**
	 * Add the settings page under Settings.
	 *
	 * @return void
	 */
	public static function add_page(): void {
		add_options_page(
			'تنظیمات VK Legal Commerce',
			'VK Legal Commerce',
			'manage_options',
			'vk-legal-commerce',
			array( self::class, 'render' )
		);
	}

	/**
	 * Render the settings page.
	 *
	 * @return void
	 */
	public static function render(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		$settings = wp_parse_args( (array) get_option( self::OPTION, array() ), self::defaults() );
		?>
		<div class="wrap">
			<h1>تنظیمات پلتفرم LegalTech وکیل خلیلی</h1>
			<p>این تنظیمات پایه‌ی هسته‌ی افزونه است و در فازهای بعدی به درگاه پرداخت، پیامک و قالب قراردادساز متصل می‌شود.</p>
			<form method="post" action="options.php">
				<?php settings_fields( 'vk_legal_commerce' ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="vk-currency">واحد پول</label></th>
						<td>
							<select id="vk-currency" name="<?php echo esc_attr( self::OPTION ); ?>[currency]">
								<option value="IRT" <?php selected( $settings['currency'], 'IRT' ); ?>>تومان (IRT)</option>
								<option value="IRR" <?php selected( $settings['currency'], 'IRR' ); ?>>ریال (IRR)</option>
							</select>
						</td>
					</tr>
					<tr>
						<th scope="row">حالت آزمون</th>
						<td>
							<label for="vk-staging">
								<input id="vk-staging" type="checkbox" name="<?php echo esc_attr( self::OPTION ); ?>[staging_mode]" value="1" <?php checked( 1, (int) $settings['staging_mode'] ); ?>>
								فعال بودن حالت Staging (پرداخت و اعلان واقعی ارسال نمی‌شود)
							</label>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="vk-reviewer">بازبین حقوقی پیش‌فرض</label></th>
						<td>
							<input id="vk-reviewer" class="regular-text" type="text" name="<?php echo esc_attr( self::OPTION ); ?>[legal_reviewer]" value="<?php echo esc_attr( (string) $settings['legal_reviewer'] ); ?>">
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="vk-support-email">ایمیل پشتیبانی</label></th>
						<td>
							<input id="vk-support-email" class="regular-text" type="email" name="<?php echo esc_attr( self::OPTION ); ?>[support_email]" value="<?php echo esc_attr( (string) $settings['support_email'] ); ?>">
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="vk-private-dir">فضای خصوصی فایل‌ها</label></th>
						<td>
							<input id="vk-private-dir" class="regular-text code" type="text" name="<?php echo esc_attr( self::OPTION ); ?>[private_dir]" value="<?php echo esc_attr( (string) $settings['private_dir'] ); ?>" placeholder="/var/vk-private">
							<p class="description">مسیر مطلق بیرون از ریشه‌ی وب برای اسناد بارگذاری‌شده؛ خالی باشد، دانلود فایل‌ها در پنل مشتری غیرفعال می‌ماند.</p>
						</td>
					</tr>
				</table>
				<?php submit_button( 'ذخیره‌ی تنظیمات' ); ?>
			</form>
		</div>
		<?php
	}
}
