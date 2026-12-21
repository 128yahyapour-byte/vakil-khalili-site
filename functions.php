<?php
/**
 * vakil — راه‌اندازی قالب بلوکی
 *
 * @package vakil
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * پشتیبانی‌ها و ویژگی‌های قالب.
 */
function vakil_setup() {
	load_theme_textdomain( 'vakil', get_template_directory() . '/languages' );

	add_theme_support( 'wp-block-styles' );
	add_theme_support( 'responsive-embeds' );
	add_theme_support( 'custom-logo', array( 'height' => 64, 'width' => 64, 'flex-height' => true, 'flex-width' => true ) );
	add_theme_support( 'html5', array( 'search-form', 'gallery', 'caption', 'style', 'script' ) );
}
add_action( 'after_setup_theme', 'vakil_setup' );

/**
 * دسته‌بندی الگوهای قالب.
 */
function vakil_pattern_categories() {
	register_block_pattern_category(
		'vakil',
		array( 'label' => __( 'وکیل', 'vakil' ) )
	);

	register_block_pattern_category(
		'vakil-sections',
		array( 'label' => __( 'بخش‌های سایت وکیل', 'vakil' ) )
	);
}
add_action( 'init', 'vakil_pattern_categories' );

/**
 * بارگذاری فونت و استایل‌ها.
 */
function vakil_assets() {
	$version = wp_get_theme()->get( 'Version' );
	$dir     = get_template_directory();
	$uri     = get_template_directory_uri();

	wp_enqueue_style(
		'vakil-fonts',
		'https://fonts.googleapis.com/css2?family=Vazirmatn:wght@300;400;500;600;700;800&display=swap',
		array(),
		null
	);

	wp_enqueue_style( 'vakil-style', get_stylesheet_uri(), array( 'vakil-fonts' ), $version );

	wp_enqueue_style(
		'vakil-main',
		$uri . '/assets/css/main.css',
		array( 'vakil-style' ),
		file_exists( $dir . '/assets/css/main.css' ) ? (string) filemtime( $dir . '/assets/css/main.css' ) : $version
	);

	wp_enqueue_script(
		'vakil-main',
		$uri . '/assets/js/main.js',
		array(),
		file_exists( $dir . '/assets/js/main.js' ) ? (string) filemtime( $dir . '/assets/js/main.js' ) : $version,
		true
	);
}
add_action( 'wp_enqueue_scripts', 'vakil_assets' );


/**
 * سئوی پایه: عنوان، توضیح، Open Graph و داده‌ی ساختاریافته برای صفحه‌ی نخست.
 * اگر افزونه‌ی سئو نصب باشد، عنوان و توضیح آن اولویت دارد.
 */
function vakil_seo_title_tag() {
	add_theme_support( 'title-tag' );
}
add_action( 'after_setup_theme', 'vakil_seo_title_tag' );

function vakil_seo_meta() {
	if ( ! is_front_page() ) {
		return;
	}

	$name        = get_bloginfo( 'name' );
	$description = get_bloginfo( 'description' );
	$url         = home_url( '/' );
	$image       = get_theme_file_uri( 'assets/img/portrait.jpg' );
	$phone       = '+989151195197';

	printf( '<meta name="description" content="%s">' . "\n", esc_attr( $description ) );
	printf( '<meta name="author" content="هاله خلیلی">' . "\n" );
	printf( '<meta name="keywords" content="%s">' . "\n", esc_attr( 'وکیل مشهد، وکیل زن مشهد، وکیل هاله خلیلی، هاله خلیلی، بهترین وکیل مشهد، وکیل پایه یک مشهد، وکیل خانواده مشهد، وکیل کیفری مشهد' ) );
	printf( '<link rel="canonical" href="%s">' . "\n", esc_url( $url ) );
	printf( '<link rel="author" href="%s">' . "\n", esc_url( $url ) );
	printf( '<meta property="og:type" content="website">' . "\n" );
	printf( '<meta property="og:locale" content="fa_IR">' . "\n" );
	printf( '<meta property="og:site_name" content="%s">' . "\n", esc_attr( $name ) );
	printf( '<meta property="og:title" content="%s">' . "\n", esc_attr( wp_get_document_title() ) );
	printf( '<meta property="og:description" content="%s">' . "\n", esc_attr( $description ) );
	printf( '<meta property="og:url" content="%s">' . "\n", esc_url( $url ) );
	printf( '<meta property="og:image" content="%s">' . "\n", esc_url( $image ) );
	printf( '<meta name="twitter:card" content="summary_large_image">' . "\n" );

	$schema = array(
		'@context' => 'https://schema.org',
		'@graph'   => array(
			array(
				'@type'       => 'LegalService',
				'@id'         => $url . '#office',
				'name'        => $name,
				'description' => $description,
				'url'         => $url,
				'telephone'   => $phone,
				'image'       => $image,
				'areaServed'  => array(
					'@type' => 'City',
					'name'  => 'مشهد',
				),
				'address'     => array(
					'@type'           => 'PostalAddress',
					'streetAddress'   => 'بلوار صیاد شیرازی، نبش صیاد ۱۳، ساختمان ایساتیس، طبقه اول',
					'addressLocality' => 'مشهد',
					'addressRegion'   => 'خراسان رضوی',
					'addressCountry'  => 'IR',
				),
				'employee'    => array(
					'@id' => $url . '#lawyer',
				),
			),
			array(
				'@type'    => 'Person',
				'@id'      => $url . '#lawyer',
				'name'     => 'هاله خلیلی',
				'jobTitle' => 'وکیل پایه یک دادگستری',
				'alumniOf' => array(
					'@type' => 'CollegeOrUniversity',
					'name'  => 'دانشگاه فردوسی مشهد',
				),
				'worksFor' => array(
					'@id' => $url . '#office',
				),
			),
		),
	);

	echo '<script type="application/ld+json">' . wp_json_encode( $schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n";
}
add_action( 'wp_head', 'vakil_seo_meta' );
