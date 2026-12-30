<?php
/**
 * Roles and capabilities for the LegalTech platform.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Roles {

	/**
	 * Install or update plugin roles and capabilities.
	 *
	 * @return void
	 */
	public static function install(): void {
		$roles = self::definitions();

		foreach ( $roles as $slug => $definition ) {
			$role = get_role( $slug );

			if ( null === $role ) {
				add_role( $slug, $definition['name'], $definition['caps'] );
				continue;
			}

			foreach ( array_keys( $definition['caps'] ) as $cap ) {
				$role->add_cap( $cap );
			}
		}

		$administrator = get_role( 'administrator' );
		if ( null !== $administrator ) {
			foreach ( self::custom_caps() as $cap ) {
				$administrator->add_cap( $cap );
			}
		}
	}

	/**
	 * Role and capability definitions (pure; shared by install() and tests).
	 *
	 * @return array<string, array{name: string, caps: array<string, bool>}>
	 */
	public static function definitions(): array {
		$post_caps = array_fill_keys(
			array(
				'edit_posts',
				'edit_others_posts',
				'edit_published_posts',
				'publish_posts',
				'read_private_posts',
				'delete_posts',
				'delete_others_posts',
				'delete_published_posts',
			),
			true
		);

		return array(
			'vk_client'       => array(
				'name' => 'مشتری حقوقی',
				'caps' => array(
					'read'             => true,
					'vk_access_portal' => true,
				),
			),
			'vk_org_manager'  => array(
				'name' => 'مدیر سازمان',
				'caps' => array(
					'read'                   => true,
					'vk_access_portal'       => true,
					'vk_manage_organization' => true,
				),
			),
			'vk_support'      => array(
				'name' => 'پشتیبان پلتفرم حقوقی',
				'caps' => array(
					'read'                       => true,
					'vk_access_portal'           => true,
					'vk_manage_service_requests' => true,
					'list_users'                 => true,
				),
			),
			'vk_reviewer'     => array(
				'name' => 'بازبین محتوا',
				'caps' => array_merge(
					array(
						'read'                => true,
						'upload_files'        => true,
						'vk_review_documents' => true,
						'vk_manage_catalog'   => true,
					),
					$post_caps
				),
			),
			'vk_legal_expert' => array(
				'name' => 'کارشناس حقوقی',
				'caps' => array_merge(
					array(
						'read'                     => true,
						'upload_files'             => true,
						'vk_approve_legal_content' => true,
						'vk_manage_catalog'        => true,
					),
					$post_caps
				),
			),
			'vk_admin'        => array(
				'name' => 'مدیر پلتفرم حقوقی',
				'caps' => array_merge(
					array(
						'read'                       => true,
						'manage_options'             => true,
						'upload_files'               => true,
						'list_users'                 => true,
						'vk_access_portal'           => true,
						'vk_manage_organization'     => true,
						'vk_manage_service_requests' => true,
						'vk_review_documents'        => true,
						'vk_approve_legal_content'   => true,
						'vk_manage_catalog'          => true,
					),
					$post_caps
				),
			),
		);
	}

	/**
	 * Custom capabilities implemented by the plugin.
	 *
	 * @return string[]
	 */
	public static function custom_caps(): array {
		return array(
			'vk_access_portal',
			'vk_manage_organization',
			'vk_manage_service_requests',
			'vk_review_documents',
			'vk_approve_legal_content',
			'vk_manage_catalog',
		);
	}
}
