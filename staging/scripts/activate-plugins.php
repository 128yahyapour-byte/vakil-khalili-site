<?php
/**
 * Activate the staging plugins with full error reporting.
 *
 * Run inside the cli container: wp eval-file /scripts/activate-plugins.php
 *
 * @package VKStaging
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit( 1 );
}

require_once ABSPATH . 'wp-admin/includes/plugin.php';

$plugins = array(
	'vk-legal-commerce/vk-legal-commerce.php',
	'vk-test-gateway/vk-test-gateway.php',
);

foreach ( $plugins as $plugin ) {
	if ( is_plugin_active( $plugin ) ) {
		echo "ACTIVE_ALREADY {$plugin}\n";
		continue;
	}

	$result = activate_plugin( $plugin );
	if ( is_wp_error( $result ) ) {
		$data = $result->get_error_data();
		$extra = is_string( $data ) ? $data : wp_json_encode( $data );
		fwrite( STDERR, "ACTIVATION_FAILED {$plugin}: " . $result->get_error_code() . ' ' . $result->get_error_message() . ' | ' . $extra . "\n" );
		exit( 1 );
	}

	if ( ! is_plugin_active( $plugin ) ) {
		fwrite( STDERR, "NOT_ACTIVE_AFTER_ACTIVATION {$plugin} | active_plugins=" . wp_json_encode( get_option( 'active_plugins', array() ) ) . "\n" );
		exit( 1 );
	}

	echo "ACTIVATED {$plugin}\n";
}
