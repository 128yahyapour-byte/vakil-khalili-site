<?php
/**
 * Data access for the client portal sections.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Portal;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PortalData {

	/**
	 * Table helper.
	 *
	 * @param string $name Short table name without prefix.
	 * @return string
	 */
	private static function table( string $name ): string {
		global $wpdb;

		return $wpdb->prefix . $name;
	}

	/**
	 * Personal service orders plus orders attributed to the user's organizations.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $org_ids Organization ids of the user.
	 * @param int   $limit   Maximum rows.
	 * @return array<int, object>
	 */
	public static function orders( int $user_id, array $org_ids, int $limit = 50 ): array {
		global $wpdb;
		$table   = self::table( 'vk_service_requests' );
		$org_sql = self::org_sql( $org_ids );

		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- org_sql only adds an IN(1) clause.
		return (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT * FROM {$table} WHERE (user_id = %d{$org_sql}) ORDER BY id DESC LIMIT %d",
				array_merge( array( $user_id ), $org_ids, array( $limit ) )
			)
		);
	}

	/**
	 * One service order without ownership filtering (caller checks ownership).
	 *
	 * @param int $id Row id.
	 * @return object|null
	 */
	public static function order( int $id ): ?object {
		global $wpdb;
		$table = self::table( 'vk_service_requests' );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ) );

		return $row ?: null;
	}

	/**
	 * Files owned by the user or attributed to their organizations.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $org_ids Organization ids of the user.
	 * @param int   $limit   Maximum rows.
	 * @return array<int, object>
	 */
	public static function files( int $user_id, array $org_ids, int $limit = 50 ): array {
		global $wpdb;
		$table   = self::table( 'vk_files' );
		$org_sql = self::org_sql( $org_ids );

		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- org_sql only adds an IN(1) clause.
		return (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT id, user_id, request_id, order_id, original_name, mime, size, expires_at, created_at FROM {$table}
				 WHERE (user_id = %d{$org_sql}) ORDER BY id DESC LIMIT %d",
				array_merge( array( $user_id ), $org_ids, array( $limit ) )
			)
		);
	}

	/**
	 * One file row without ownership filtering (caller checks ownership).
	 *
	 * @param int $id Row id.
	 * @return object|null
	 */
	public static function file( int $id ): ?object {
		global $wpdb;
		$table = self::table( 'vk_files' );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . $table . ' WHERE id = %d', $id ) );

		return $row ?: null;
	}

	/**
	 * Consultation appointments of the user or their organizations.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $org_ids Organization ids of the user.
	 * @param int   $limit   Maximum rows.
	 * @return array<int, object>
	 */
	public static function appointments( int $user_id, array $org_ids, int $limit = 50 ): array {
		global $wpdb;
		$table   = self::table( 'vk_appointments' );
		$org_sql = self::org_sql( $org_ids );

		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- org_sql only adds an IN(1) clause.
		return (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT * FROM {$table} WHERE (user_id = %d{$org_sql}) ORDER BY starts_at DESC LIMIT %d",
				array_merge( array( $user_id ), $org_ids, array( $limit ) )
			)
		);
	}

	/**
	 * One appointment row without ownership filtering (caller checks ownership).
	 *
	 * @param int $id Row id.
	 * @return object|null
	 */
	public static function appointment( int $id ): ?object {
		global $wpdb;
		$table = self::table( 'vk_appointments' );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ) );

		return $row ?: null;
	}

	/**
	 * Contract drafts owned by the user.
	 *
	 * @param int $user_id User id.
	 * @param int $limit   Maximum rows.
	 * @return array<int, array<string, mixed>>
	 */
	public static function contracts( int $user_id, int $limit = 50 ): array {
		$query = new \WP_Query(
			array(
				'post_type'      => 'vk_contract_draft',
				'author'         => $user_id,
				'post_status'    => array( 'draft', 'pending', 'private', 'publish' ),
				'posts_per_page' => $limit,
				'orderby'        => 'modified',
				'order'          => 'DESC',
				'fields'         => 'ids',
				'no_found_rows'  => true,
			)
		);

		$rows = array();
		foreach ( $query->posts as $post_id ) {
			$rows[] = array(
				'id'      => (int) $post_id,
				'title'   => get_the_title( $post_id ),
				'status'  => get_post_status( $post_id ),
				'code'    => (string) get_post_meta( $post_id, 'vk_contract_code', true ),
				'updated' => get_post_modified_time( 'Y-m-d H:i:s', true, $post_id ),
			);
		}

		return $rows;
	}

	/**
	 * Course enrollments of the user.
	 *
	 * @param int $user_id User id.
	 * @param int $limit   Maximum rows.
	 * @return array<int, object>
	 */
	public static function enrollments( int $user_id, int $limit = 50 ): array {
		global $wpdb;
		$table = self::table( 'vk_enrollments' );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d ORDER BY id DESC LIMIT %d", $user_id, $limit ) );
	}

	/**
	 * Messages of the user (own thread) or attached to a visible request.
	 *
	 * @param int   $user_id    User id.
	 * @param int   $request_id Optional service request id.
	 * @param int   $limit      Maximum rows.
	 * @return array<int, object>
	 */
	public static function messages( int $user_id, int $request_id = 0, int $limit = 100 ): array {
		global $wpdb;
		$table = self::table( 'vk_messages' );

		if ( $request_id > 0 ) {
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
			return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d AND request_id = %d ORDER BY id ASC LIMIT %d", $user_id, $request_id, $limit ) );
		}

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		return (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE user_id = %d ORDER BY id DESC LIMIT %d", $user_id, $limit ) );
	}

	/**
	 * Save a client message.
	 *
	 * @param int    $user_id    Client user id (thread owner).
	 * @param int    $author_id  Author user id.
	 * @param string $author_role 'client' or 'office'.
	 * @param string $body       Message body.
	 * @param int    $request_id Optional related service request.
	 * @return int Inserted id or 0.
	 */
	public static function add_message( int $user_id, int $author_id, string $author_role, string $body, int $request_id = 0 ): int {
		global $wpdb;

		$table  = self::table( 'vk_messages' );
		$author = in_array( $author_role, array( 'client', 'office' ), true ) ? $author_role : 'client';

		if ( $request_id > 0 ) {
			$wpdb->query(
				$wpdb->prepare(
					"INSERT INTO {$table} (user_id, request_id, author_id, author_role, body, created_at) VALUES (%d, %d, %d, %s, %s, %s)",
					$user_id,
					$request_id,
					$author_id,
					$author,
					sanitize_textarea_field( $body ),
					gmdate( 'Y-m-d H:i:s' )
				)
			);
		} else {
			$wpdb->query(
				$wpdb->prepare(
					"INSERT INTO {$table} (user_id, request_id, author_id, author_role, body, created_at) VALUES (%d, NULL, %d, %s, %s, %s)",
					$user_id,
					$author_id,
					$author,
					sanitize_textarea_field( $body ),
					gmdate( 'Y-m-d H:i:s' )
				)
			);
		}

		return (int) $wpdb->insert_id;
	}

	/**
	 * One message row without ownership filtering (caller checks ownership).
	 *
	 * @param int $id Row id.
	 * @return object|null
	 */
	public static function message( int $id ): ?object {
		global $wpdb;
		$table = self::table( 'vk_messages' );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted plugin table name.
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ) );

		return $row ?: null;
	}

	/**
	 * Section counts for the dashboard.
	 *
	 * @param int   $user_id User id.
	 * @param int[] $org_ids Organization ids of the user.
	 * @return array<string, int>
	 */
	public static function counts( int $user_id, array $org_ids ): array {
		global $wpdb;
		$org_sql = self::org_sql( $org_ids );

		$counts = array(
			'orders'        => 0,
			'files'         => 0,
			'contracts'     => count( self::contracts( $user_id, 500 ) ),
			'consultations' => 0,
			'courses'       => 0,
			'messages'      => 0,
			'notifications' => Notifications::unread_count( $user_id ),
			'organizations' => count( $org_ids ),
		);

		$queries = array(
			'orders'        => array( 'vk_service_requests', "user_id = %d{$org_sql}" ),
			'files'         => array( 'vk_files', "user_id = %d{$org_sql}" ),
			'consultations' => array( 'vk_appointments', "user_id = %d{$org_sql}" ),
			'messages'      => array( 'vk_messages', 'user_id = %d' ),
		);

		foreach ( $queries as $key => list( $table, $where ) ) {
			$full    = self::table( $table );
			$params  = array_merge( array( $user_id ), $org_ids );
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- trusted table name, org_sql adds %d placeholders only.
			$counts[ $key ] = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$full} WHERE {$where}", $params ) );
		}

		$counts['courses'] = (int) $wpdb->get_var(
			$wpdb->prepare( 'SELECT COUNT(*) FROM ' . self::table( 'vk_enrollments' ) . ' WHERE user_id = %d', $user_id )
		);

		return $counts;
	}

	/**
	 * Build an org membership IN() clause fragment starting with ' OR org_id IN ('.
	 *
	 * @param int[] $org_ids Organization ids.
	 * @return string SQL fragment (may be empty).
	 */
	private static function org_sql( array $org_ids ): string {
		$org_ids = array_filter( array_map( 'absint', $org_ids ) );
		if ( empty( $org_ids ) ) {
			return '';
		}

		$placeholders = implode( ', ', array_fill( 0, count( $org_ids ), '%d' ) );

		return " OR org_id IN ({$placeholders})";
	}
}
