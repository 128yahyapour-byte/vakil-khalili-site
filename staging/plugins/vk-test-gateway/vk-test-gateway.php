<?php
/**
 * Plugin Name: VK Test Payment Gateway (Staging)
 * Description: درگاه پرداخت آزمایشی برای محیط Staging؛ بدون اتصال به بانک، بدون کلید و با تأیید امضاشده‌ی سمت سرور.
 * Version: 1.0.0
 * Requires PHP: 8.2
 * Requires Plugins: woocommerce
 *
 * @package VKStaging
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Signature helper for the test gateway.
 */
class VK_Test_Gateway_Helper {

	/**
	 * Sign order + action with a salt derived from wp-config (not stored in the repo).
	 *
	 * @param int    $order_id  Order ID.
	 * @param string $order_key Order key.
	 * @param string $action    Action (pay|cancel|show).
	 * @return string
	 */
	public static function sign( int $order_id, string $order_key, string $action ): string {
		return hash_hmac( 'sha256', $order_id . '|' . $order_key . '|' . $action, wp_salt( 'vk_test_gateway' ) );
	}

	/**
	 * Gateway URL for an order and action.
	 *
	 * @param WC_Order $order  Order.
	 * @param string   $action Action.
	 * @return string
	 */
	public static function url( WC_Order $order, string $action ): string {
		return add_query_arg(
			array(
				'vk_test_gateway' => 'bank',
				'order'           => $order->get_id(),
				'key'             => $order->get_order_key(),
				'action'          => $action,
				'sig'             => self::sign( $order->get_id(), $order->get_order_key(), $action ),
			),
			home_url( '/' )
		);
	}
}

add_action(
	'plugins_loaded',
	static function () {
		if ( ! class_exists( 'WC_Payment_Gateway' ) ) {
			return;
		}

		/**
		 * Test payment gateway shown on the classic checkout.
		 */
		class VK_Test_Gateway extends WC_Payment_Gateway {

			/**
			 * Constructor.
			 */
			public function __construct() {
				$this->id                 = 'vk_test_gateway';
				$this->method_title       = 'درگاه پرداخت آزمایشی VK';
				$this->method_description = 'درگاه آزمایشی محیط Staging؛ پرداخت بدون اتصال به بانک و بدون پول واقعی.';
				$this->has_fields         = false;
				$this->supports           = array( 'products' );

				$this->init_form_fields();
				$this->init_settings();

				$this->title       = $this->get_option( 'title', 'درگاه پرداخت آزمایشی' );
				$this->description = $this->get_option( 'description', '' );

				add_action( 'woocommerce_update_options_payment_gateways_' . $this->id, array( $this, 'process_admin_options' ) );
			}

			/**
			 * Admin settings fields.
			 */
			public function init_form_fields() {
				$this->form_fields = array(
					'enabled'     => array(
						'title'   => 'فعال',
						'type'    => 'checkbox',
						'default' => 'yes',
					),
					'title'       => array(
						'title'   => 'عنوان',
						'type'    => 'text',
						'default' => 'درگاه پرداخت آزمایشی',
					),
					'description' => array(
						'title'   => 'توضیح',
						'type'    => 'textarea',
						'default' => 'پرداخت آزمایشی؛ هیچ پولی جابه‌جا نمی‌شود.',
					),
				);
			}

			/**
			 * Send the customer to the test bank page.
			 *
			 * @param int $order_id Order ID.
			 * @return array<string, string>
			 */
			public function process_payment( $order_id ) {
				$order = wc_get_order( $order_id );
				if ( ! $order ) {
					return array( 'result' => 'failure' );
				}

				$order->add_order_note( 'سفارش به درگاه پرداخت آزمایشی VK ارسال شد.' );

				return array(
					'result'   => 'success',
					'redirect' => VK_Test_Gateway_Helper::url( $order, 'pay' ),
				);
			}
		}

		add_filter(
			'woocommerce_payment_gateways',
			static function ( $gateways ) {
				$gateways[] = 'VK_Test_Gateway';
				return $gateways;
			}
		);
	}
);

/**
 * Handle the test bank page and its signed pay/cancel requests.
 */
add_action(
	'template_redirect',
	static function () {
		if ( empty( $_REQUEST['vk_test_gateway'] ) || 'bank' !== $_REQUEST['vk_test_gateway'] ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- signed with HMAC below.
			return;
		}
		if ( ! function_exists( 'WC' ) || ! class_exists( 'WooCommerce' ) || ! class_exists( 'VK_Test_Gateway_Helper' ) ) {
			return;
		}

		$order_id = isset( $_REQUEST['order'] ) ? absint( $_REQUEST['order'] ) : 0; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$key      = isset( $_REQUEST['key'] ) ? sanitize_text_field( wp_unslash( $_REQUEST['key'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$order    = $order_id ? wc_get_order( $order_id ) : false;

		if ( ! $order || ! hash_equals( (string) $order->get_order_key(), $key ) ) {
			wp_die( 'سفارش یافت نشد یا نشانی درگاه معتبر نیست.', 'درگاه آزمایشی', array( 'response' => 400 ) );
		}

		$method = isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( (string) $_SERVER['REQUEST_METHOD'] ) : 'GET';

		if ( 'POST' === $method && ! empty( $_POST['action'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Missing -- signed with HMAC below.
			$action = sanitize_key( wp_unslash( $_POST['action'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Missing
			$sig    = isset( $_POST['sig'] ) ? sanitize_text_field( wp_unslash( $_POST['sig'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing
			$posted_order = isset( $_POST['order'] ) ? absint( $_POST['order'] ) : 0; // phpcs:ignore WordPress.Security.NonceVerification.Missing
			$posted_key   = isset( $_POST['key'] ) ? sanitize_text_field( wp_unslash( $_POST['key'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing

			if ( $posted_order !== $order->get_id() || ! hash_equals( (string) $order->get_order_key(), $posted_key ) ) {
				wp_die( 'شناسه‌ی سفارش در درخواست درگاه آزمایشی یکسان نیست.', 'درگاه آزمایشی', array( 'response' => 400 ) );
			}

			if ( ! hash_equals( VK_Test_Gateway_Helper::sign( $order->get_id(), $order->get_order_key(), $action ), $sig ) ) {
				wp_die( 'امضای درخواست درگاه آزمایشی معتبر نیست.', 'درگاه آزمایشی', array( 'response' => 400 ) );
			}

			if ( 'pay' === $action ) {
				if ( $order->is_paid() ) {
					wp_safe_redirect( $order->get_checkout_order_received_url() );
					exit;
				}

				$transaction_id = 'TEST-' . strtoupper( bin2hex( random_bytes( 6 ) ) );
				$order->add_order_note( 'پرداخت آزمایشی موفق — شناسه تراکنش: ' . $transaction_id );
				$order->payment_complete( $transaction_id );

				wp_safe_redirect( $order->get_checkout_order_received_url() );
				exit;
			}

			if ( 'cancel' === $action ) {
				$order->update_status( 'cancelled', 'انصراف کاربر در درگاه پرداخت آزمایشی.' );
				wp_safe_redirect( wc_get_checkout_url() );
				exit;
			}

			wp_die( 'عملیات درگاه آزمایشی نامعتبر است.', 'درگاه آزمایشی', array( 'response' => 400 ) );
		}

		status_header( 200 );
		nocache_headers();
		header( 'Content-Type: text/html; charset=utf-8' );

		$action_url = home_url( '/' );
		$sig_pay    = VK_Test_Gateway_Helper::sign( $order->get_id(), $order->get_order_key(), 'pay' );
		$sig_cancel = VK_Test_Gateway_Helper::sign( $order->get_id(), $order->get_order_key(), 'cancel' );
		$total      = wp_strip_all_tags( $order->get_formatted_order_total() );
		?>
<!doctype html>
<html lang="fa" dir="rtl">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>درگاه پرداخت آزمایشی</title>
	<style>
		body { font-family: sans-serif; background: #f5f3ef; color: #1c1917; margin: 0; padding: 24px; }
		main { max-width: 520px; margin: 0 auto; background: #fff; border: 1px solid #e7e5e4; border-radius: 16px; padding: 24px; }
		h1 { font-size: 1.25rem; margin: 0 0 8px; }
		p { line-height: 1.9; color: #57534e; }
		dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 16px 0; }
		dt { color: #78716c; }
		dd { margin: 0; font-weight: 700; }
		form { margin-top: 12px; }
		button { width: 100%; padding: 12px; font: inherit; border-radius: 10px; border: 0; cursor: pointer; }
		button.pay { background: #b48a3c; color: #fff; }
		button.cancel { background: #e7e5e4; color: #1c1917; }
	</style>
</head>
<body>
<main>
	<h1>درگاه پرداخت آزمایشی</h1>
	<p>این درگاه آزمایشی برای محیط Staging است و هیچ پول واقعی جابه‌جا نمی‌شود.</p>
	<dl>
		<dt>شماره سفارش</dt>
		<dd><?php echo esc_html( $order->get_order_number() ); ?></dd>
		<dt>مبلغ</dt>
		<dd><?php echo esc_html( $total ); ?></dd>
	</dl>
	<form method="post" action="<?php echo esc_url( $action_url ); ?>">
		<input type="hidden" name="vk_test_gateway" value="bank">
		<input type="hidden" name="order" value="<?php echo esc_attr( (string) $order->get_id() ); ?>">
		<input type="hidden" name="key" value="<?php echo esc_attr( $order->get_order_key() ); ?>">
		<input type="hidden" name="action" value="pay">
		<input type="hidden" name="sig" value="<?php echo esc_attr( $sig_pay ); ?>">
		<button type="submit" class="pay">پرداخت موفق</button>
	</form>
	<form method="post" action="<?php echo esc_url( $action_url ); ?>">
		<input type="hidden" name="vk_test_gateway" value="bank">
		<input type="hidden" name="order" value="<?php echo esc_attr( (string) $order->get_id() ); ?>">
		<input type="hidden" name="key" value="<?php echo esc_attr( $order->get_order_key() ); ?>">
		<input type="hidden" name="action" value="cancel">
		<input type="hidden" name="sig" value="<?php echo esc_attr( $sig_cancel ); ?>">
		<button type="submit" class="cancel">انصراف</button>
	</form>
</main>
</body>
</html>
		<?php
		exit;
	},
	1
);
