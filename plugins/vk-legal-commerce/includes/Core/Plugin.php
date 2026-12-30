<?php
/**
 * Plugin bootstrapper and module registry.
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Core;

use VKLegalCommerce\Modules\Consultations\ConsultationsModule;
use VKLegalCommerce\Modules\Contracts\ContractsModule;
use VKLegalCommerce\Modules\Core\CoreModule;
use VKLegalCommerce\Modules\Portal\PortalModule;
use VKLegalCommerce\Modules\Repository\RepositoryModule;
use VKLegalCommerce\Modules\Security\SecurityModule;
use VKLegalCommerce\Modules\Services\ServicesModule;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Plugin {

	/**
	 * Singleton instance.
	 *
	 * @var self|null
	 */
	private static ?self $instance = null;

	/**
	 * Whether boot() has run.
	 *
	 * @var bool
	 */
	private bool $booted = false;

	/**
	 * Registered modules keyed by id.
	 *
	 * @var array<string, ModuleInterface>
	 */
	private array $modules = array();

	/**
	 * Get the singleton instance.
	 *
	 * @return self
	 */
	public static function instance(): self {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}

		return self::$instance;
	}

	/**
	 * Boot the plugin once.
	 *
	 * @return void
	 */
	public function boot(): void {
		if ( $this->booted ) {
			return;
		}

		$this->booted = true;

		load_plugin_textdomain(
			'vk-legal-commerce',
			false,
			dirname( plugin_basename( VK_LEGAL_COMMERCE_FILE ) ) . '/languages'
		);

		/**
		 * Filters the list of modules loaded by the plugin.
		 *
		 * @param ModuleInterface[] $modules Module instances.
		 */
		$modules = apply_filters( 'vk_legal_commerce_modules', $this->default_modules() );

		foreach ( $modules as $module ) {
			if ( ! $module instanceof ModuleInterface ) {
				continue;
			}

			$module_id = $module->id();
			if ( isset( $this->modules[ $module_id ] ) ) {
				continue;
			}

			$this->modules[ $module_id ] = $module;
			$module->register();
		}

		do_action( 'vk_legal_commerce_booted', $this );
	}

	/**
	 * Default module list for the core release.
	 *
	 * @return ModuleInterface[]
	 */
	private function default_modules(): array {
		$modules = array(
			new CoreModule(),
			new RepositoryModule(),
			new ContractsModule(),
			new SecurityModule(),
			new PortalModule(),
		);

		if ( class_exists( ServicesModule::class ) ) {
			$modules[] = new ServicesModule();
		}

		if ( class_exists( ConsultationsModule::class ) ) {
			$modules[] = new ConsultationsModule();
		}

		return $modules;
	}

	/**
	 * Get a registered module by id.
	 *
	 * @param string $id Module id.
	 * @return ModuleInterface|null
	 */
	public function get_module( string $id ): ?ModuleInterface {
		return $this->modules[ $id ] ?? null;
	}
}
