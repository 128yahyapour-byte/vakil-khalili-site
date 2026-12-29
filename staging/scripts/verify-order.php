<?php
/**
 * Assert that the E2E test order was really paid through the test gateway and stored in HPOS.
 *
 * Environment: VK_TEST_ORDER_ID
 *
 * @package VKStaging
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit( 1 );
}

$order_id = absint( getenv( 'VK_TEST_ORDER_ID' ) );
if ( ! $order_id ) {
	fwrite( STDERR, "شناسه‌ی سفارش داده نشد.\n" );
	exit( 1 );
}

$order = wc_get_order( $order_id );
if ( ! $order ) {
	fwrite( STDERR, "سفارش $order_id یافت نشد.\n" );
	exit( 1 );
}

$errors = array();

if ( 'vk_test_gateway' !== $order->get_payment_method() ) {
	$errors[] = 'روش پرداخت سفارش vk_test_gateway نیست: ' . $order->get_payment_method();
}

if ( ! in_array( $order->get_status(), array( 'processing', 'completed' ), true ) ) {
	$errors[] = 'وضعیت سفارش پرداخت‌شده نیست: ' . $order->get_status();
}

$transaction_id = (string) $order->get_transaction_id();
if ( 0 !== strpos( $transaction_id, 'TEST-' ) ) {
	$errors[] = 'شناسه‌ی تراکنش آزمایشی ثبت نشده است: ' . $transaction_id;
}

$items = $order->get_items();
if ( 1 !== count( $items ) ) {
	$errors[] = 'سفارش باید یک قلم کالا داشته باشد.';
}

$product_id = (int) wc_get_product_id_by_sku( 'VK-TEST-001' );
if ( $product_id > 0 ) {
	$product = wc_get_product( $product_id );
	if ( ! $product || abs( (float) $order->get_total() - (float) $product->get_price() ) > 0.001 ) {
		$errors[] = 'مبلغ سفارش با قیمت محصول آزمایشی برابر نیست.';
	}
} else {
	$errors[] = 'محصول آزمایشی یافت نشد.';
}

if ( ! class_exists( '\Automattic\WooCommerce\Utilities\OrderUtil' ) || ! \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled() ) {
	$errors[] = 'HPOS فعال نیست.';
}

global $wpdb;
$table = $wpdb->prefix . 'wc_orders';
$row   = $wpdb->get_row( $wpdb->prepare( "SELECT id, status, payment_method, transaction_id FROM {$table} WHERE id = %d", $order_id ), ARRAY_A ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared

if ( ! $row ) {
	$errors[] = 'سفارش در جدول HPOS (wc_orders) ثبت نشده است.';
} else {
	$row_status = preg_replace( '/^wc-/', '', (string) $row['status'] );
	if ( ! in_array( $row_status, array( 'processing', 'completed' ), true ) ) {
		$errors[] = 'وضعیت ردیف HPOS پرداخت‌شده نیست: ' . $row['status'];
	}
	if ( 'vk_test_gateway' !== $row['payment_method'] ) {
		$errors[] = 'روش پرداخت ردیف HPOS درست نیست: ' . $row['payment_method'];
	}
}

if ( ! empty( $errors ) ) {
	fwrite( STDERR, "تأیید سفارش ناموفق بود:\n - " . implode( "\n - ", $errors ) . "\n" );
	exit( 1 );
}

echo "ORDER_ID={$order_id}\n";
echo 'STATUS=' . $order->get_status() . "\n";
echo 'PAYMENT_METHOD=' . $order->get_payment_method() . "\n";
echo 'TRANSACTION_ID=' . $transaction_id . "\n";
echo 'HPOS_ROW_STATUS=' . $row['status'] . "\n";
echo "ORDER_VERIFIED\n";
