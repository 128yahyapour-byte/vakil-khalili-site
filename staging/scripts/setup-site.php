<?php
/**
 * Staging setup: WooCommerce HPOS, classic cart/checkout, test gateway,
 * one test product and the admin TOTP secret.
 *
 * Run inside the cli container: wp eval-file /scripts/setup-site.php
 *
 * @package VKStaging
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit( 1 );
}

/**
 * Fail loudly with a clear message.
 *
 * @param bool   $condition Condition to check.
 * @param string $message   Message on failure.
 * @return void
 */
function vk_staging_require( bool $condition, string $message ): void {
	if ( $condition ) {
		return;
	}
	if ( class_exists( 'WP_CLI' ) ) {
		WP_CLI::error( $message );
	}
	fwrite( STDERR, $message . "\n" );
	exit( 1 );
}

vk_staging_require( class_exists( 'WooCommerce' ), 'WooCommerce فعال نیست.' );
vk_staging_require( class_exists( '\Automattic\WooCommerce\Utilities\OrderUtil' ), 'کلاس OrderUtil ووکامرس یافت نشد.' );

// 1) High-Performance Order Storage (HPOS).
$data_sync = wc_get_container()->get( \Automattic\WooCommerce\Internal\DataStores\Orders\DataSynchronizer::class );
if ( method_exists( $data_sync, 'check_orders_table_exists' ) && ! $data_sync->check_orders_table_exists() ) {
	$created = method_exists( $data_sync, 'create_database_tables' ) ? $data_sync->create_database_tables() : false;
	vk_staging_require( (bool) $created, 'ساخت جدول‌های HPOS ناموفق بود.' );
}
update_option( 'woocommerce_custom_orders_table_enabled', 'yes' );
update_option( 'woocommerce_custom_orders_table_data_sync_enabled', 'yes' );
$data_sync->check_orders_table_exists();
vk_staging_require(
	\Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled(),
	'HPOS فعال نشد.'
);

// 2) Store basics suited to a staging test purchase.
update_option( 'woocommerce_currency', 'IRR' );
update_option( 'woocommerce_default_country', 'IR:THR' );
update_option( 'woocommerce_allowed_countries', 'all' );
update_option( 'woocommerce_enable_guest_checkout', 'yes' );
update_option( 'woocommerce_enable_signup_and_login_from_checkout', 'no' );
update_option( 'woocommerce_enable_terms_and_conditions_checkout', 'no' );
update_option( 'woocommerce_calc_taxes', 'no' );
update_option( 'woocommerce_coming_soon', 'no' );
update_option( 'woocommerce_store_pages_only', 'no' );

// 3) Use classic cart/checkout shortcodes so any classic gateway (including the test one) works.
$pages = array(
	'cart'      => '[woocommerce_cart]',
	'checkout'  => '[woocommerce_checkout]',
	'myaccount' => '[woocommerce_my_account]',
);
foreach ( $pages as $page => $shortcode ) {
	$page_id = (int) wc_get_page_id( $page );
	if ( $page_id <= 0 || ! get_post( $page_id ) ) {
		$page_id = wp_insert_post(
			array(
				'post_title'   => ucfirst( $page ),
				'post_status'  => 'publish',
				'post_type'    => 'page',
				'post_content' => $shortcode,
			)
		);
		vk_staging_require( $page_id && ! is_wp_error( $page_id ), 'ساخت صفحه‌ی ' . $page . ' ناموفق بود.' );
		update_option( 'woocommerce_' . $page . '_page_id', $page_id );
		continue;
	}
	if ( false === strpos( (string) get_post_field( 'post_content', $page_id ), $shortcode ) ) {
		wp_update_post(
			array(
				'ID'           => $page_id,
				'post_content' => $shortcode,
			)
		);
	}
}

// 4) Enable the test gateway.
$gateway_settings = (array) get_option( 'woocommerce_vk_test_gateway_settings', array() );
$gateway_settings = array_merge(
	$gateway_settings,
	array(
		'enabled'     => 'yes',
		'title'       => 'درگاه پرداخت آزمایشی',
		'description' => 'پرداخت آزمایشی؛ هیچ پولی جابه‌جا نمی‌شود.',
	)
);
update_option( 'woocommerce_vk_test_gateway_settings', $gateway_settings );

// 5) One published test product (virtual so no shipping is needed).
$sku          = 'VK-TEST-001';
$existing_id  = (int) wc_get_product_id_by_sku( $sku );
$product_id   = 0;
if ( $existing_id > 0 ) {
	$product_id = $existing_id;
} else {
	$product = new WC_Product_Simple();
	$product->set_name( 'محصول آزمایشی فروشگاه (Staging)' );
	$product->set_sku( $sku );
	$product->set_slug( 'mahsul-azmayeshi' );
	$product->set_status( 'publish' );
	$product->set_catalog_visibility( 'visible' );
	$product->set_regular_price( '100000' );
	$product->set_virtual( true );
	$product->set_tax_status( 'none' );
	$product->set_stock_status( 'instock' );
	$product->update_meta_data( '_vk_staging_test_product', 'yes' );
	$product->save();
	$product_id = $product->get_id();
}
vk_staging_require( $product_id > 0, 'ساخت محصول آزمایشی ناموفق بود.' );

// 6) TOTP secret for the administrator account (stored in the database only).
vk_staging_require( class_exists( 'VK_Staging_TwoFactor' ), 'mu-plugin دو مرحله‌ای بارگذاری نشد.' );
$admin = get_user_by( 'login', getenv( 'WP_ADMIN_USER' ) ?: 'admin' );
vk_staging_require( $admin instanceof WP_User, 'حساب مدیر یافت نشد.' );
$secret = (string) get_user_meta( $admin->ID, VK_Staging_TwoFactor::META_SECRET, true );
if ( '' === $secret ) {
	update_user_meta( $admin->ID, VK_Staging_TwoFactor::META_SECRET, VK_Staging_TwoFactor::generate_secret() );
}
vk_staging_require(
	'' !== (string) get_user_meta( $admin->ID, VK_Staging_TwoFactor::META_SECRET, true ),
	'کلید دو مرحله‌ای تنظیم نشد.'
);

echo 'TEST_PRODUCT_ID=' . $product_id . "\n";
echo 'HPOS_ENABLED=' . ( \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled() ? 'yes' : 'no' ) . "\n";
echo '2FA_USER=' . $admin->user_login . "\n";
echo "SETUP_OK\n";
