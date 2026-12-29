<?php
/**
 * Contract document exporters: printable HTML (browser "Save as PDF"),
 * Word-compatible .doc file and plain text. Pure (no WordPress calls).
 *
 * @package VKLegalCommerce
 */

namespace VKLegalCommerce\Modules\Contracts;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Exporter {

	const NOTICE = 'این سند به‌صورت خودکار از قالب مصوب دفتر وکالت خلیلی ساخته شده است؛ متن آن آموزشی است و پیش از امضا باید با وکیل بازبینی شود.';

	/**
	 * Full contract text.
	 *
	 * @param array<string, mixed> $rendered Output of TemplateSchema::render().
	 * @return string
	 */
	public static function text( array $rendered ): string {
		return isset( $rendered['text'] ) ? (string) $rendered['text'] : '';
	}

	/**
	 * Safe download file name for the given extension.
	 *
	 * @param array<string, mixed> $meta Export meta (code, title, date, site).
	 * @param string               $ext  Extension without dot.
	 * @return string
	 */
	public static function filename( array $meta, string $ext ): string {
		$code = (string) preg_replace( '/[^A-Za-z0-9-]/', '', (string) ( $meta['code'] ?? '' ) );
		$base = '' !== $code ? 'contract-' . $code : 'contract';
		$ext  = (string) preg_replace( '/[^a-z0-9]/', '', strtolower( $ext ) );

		return $base . ( '' !== $ext ? '.' . $ext : '' );
	}

	/**
	 * Escape text for HTML output.
	 *
	 * @param string $text Raw text.
	 * @return string
	 */
	public static function esc( string $text ): string {
		return htmlspecialchars( $text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8' );
	}

	/**
	 * Code and date line shown under the document title.
	 *
	 * @param array<string, mixed> $meta Export meta.
	 * @return string
	 */
	public static function meta_line( array $meta ): string {
		$parts = array();

		if ( ! empty( $meta['code'] ) ) {
			$parts[] = 'کد سند: ' . (string) $meta['code'];
		}
		if ( ! empty( $meta['date'] ) ) {
			$parts[] = 'تاریخ: ' . (string) $meta['date'];
		}

		return implode( ' — ', $parts );
	}

	/**
	 * Contract title for display.
	 *
	 * @param array<string, mixed> $rendered Rendered document.
	 * @param array<string, mixed> $meta     Export meta.
	 * @return string
	 */
	private static function title( array $rendered, array $meta ): string {
		$title = isset( $meta['title'] ) && is_scalar( $meta['title'] ) ? trim( (string) $meta['title'] ) : '';
		if ( '' === $title && isset( $rendered['title'] ) ) {
			$title = (string) $rendered['title'];
		}

		return '' !== $title ? $title : 'قرارداد';
	}

	/**
	 * HTML body blocks of the contract.
	 *
	 * @param array<string, mixed> $rendered Rendered document.
	 * @return string
	 */
	private static function body_html( array $rendered ): string {
		$html  = '';
		$intro = isset( $rendered['intro'] ) ? (string) $rendered['intro'] : '';

		if ( '' !== trim( $intro ) ) {
			$html .= '<p class="vk-doc__intro">' . nl2br( self::esc( $intro ), false ) . '</p>';
		}

		foreach ( isset( $rendered['blocks'] ) && is_array( $rendered['blocks'] ) ? $rendered['blocks'] : array() as $block ) {
			$title = isset( $block['title'] ) ? (string) $block['title'] : '';
			$text  = isset( $block['text'] ) ? (string) $block['text'] : '';
			if ( '' !== $title ) {
				$html .= '<h2>' . self::esc( $title ) . '</h2>';
			}
			$html .= '<p>' . nl2br( self::esc( $text ), false ) . '</p>';
		}

		return $html;
	}

	/**
	 * Print-ready A4 HTML page used for the PDF output (browser print/save as PDF).
	 *
	 * @param array<string, mixed> $rendered Rendered document.
	 * @param array<string, mixed> $meta     Export meta.
	 * @return string
	 */
	public static function print_html( array $rendered, array $meta ): string {
		$title     = self::title( $rendered, $meta );
		$meta_line = self::meta_line( $meta );
		$site      = isset( $meta['site'] ) && is_scalar( $meta['site'] ) ? trim( (string) $meta['site'] ) : '';

		$style = <<<'CSS'
@page { size: A4; margin: 18mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; padding: 24px; color: #1b2430; background: #f4f6f8;
	font-family: Vazirmatn, Tahoma, "Iranian Sans", "Segoe UI", sans-serif; line-height: 2; }
.vk-doc { max-width: 820px; margin: 0 auto; background: #fff; padding: 32px 36px;
	border: 1px solid #d8dee6; border-radius: 10px; }
.vk-doc__head { border-bottom: 2px solid #19406a; padding-bottom: 12px; margin-bottom: 20px; }
.vk-doc__site { margin: 0 0 6px; font-size: 0.85rem; color: #6b7787; }
.vk-doc h1 { margin: 0 0 6px; font-size: 1.5rem; }
.vk-doc__meta { margin: 0; font-size: 0.85rem; color: #4d5a68; }
.vk-doc h2 { margin: 22px 0 6px; font-size: 1.05rem; color: #12314f; }
.vk-doc p { margin: 0 0 10px; text-align: justify; }
.vk-doc__foot { margin-top: 28px; padding-top: 12px; border-top: 1px solid #d8dee6;
	font-size: 0.8rem; color: #6b7787; }
.vk-doc__bar { max-width: 820px; margin: 0 auto 14px; text-align: left; }
.vk-doc__bar button { background: #19406a; color: #fff; border: 0; border-radius: 6px;
	padding: 8px 16px; font: inherit; cursor: pointer; }
@media print {
	body { background: #fff; padding: 0; }
	.vk-doc { max-width: none; border: 0; border-radius: 0; padding: 0; }
	.vk-doc__bar { display: none; }
}
CSS;

		return '<!DOCTYPE html>' . "\n"
			. '<html lang="fa" dir="rtl">' . "\n"
			. '<head>' . "\n"
			. '<meta charset="utf-8">' . "\n"
			. '<meta name="viewport" content="width=device-width, initial-scale=1">' . "\n"
			. '<meta name="robots" content="noindex, nofollow">' . "\n"
			. '<title>' . self::esc( $title ) . '</title>' . "\n"
			. '<style>' . $style . '</style>' . "\n"
			. '</head>' . "\n"
			. '<body>' . "\n"
			. '<div class="vk-doc__bar"><button type="button" onclick="window.print()">چاپ / ذخیره به‌صورت PDF</button></div>' . "\n"
			. '<article class="vk-doc">' . "\n"
			. '<header class="vk-doc__head">' . "\n"
			. ( '' !== $site ? '<p class="vk-doc__site">' . self::esc( $site ) . '</p>' . "\n" : '' )
			. '<h1>' . self::esc( $title ) . '</h1>' . "\n"
			. ( '' !== $meta_line ? '<p class="vk-doc__meta">' . self::esc( $meta_line ) . '</p>' . "\n" : '' )
			. '</header>' . "\n"
			. self::body_html( $rendered ) . "\n"
			. '<footer class="vk-doc__foot">' . self::esc( self::NOTICE ) . '</footer>' . "\n"
			. '</article>' . "\n"
			. '<script>window.addEventListener("load", function () { window.print(); });</script>' . "\n"
			. '</body>' . "\n"
			. '</html>' . "\n";
	}

	/**
	 * Word-compatible HTML document (.doc) that Microsoft Word opens with full RTL layout.
	 *
	 * @param array<string, mixed> $rendered Rendered document.
	 * @param array<string, mixed> $meta     Export meta.
	 * @return string
	 */
	public static function word( array $rendered, array $meta ): string {
		$title     = self::title( $rendered, $meta );
		$meta_line = self::meta_line( $meta );
		$site      = isset( $meta['site'] ) && is_scalar( $meta['site'] ) ? trim( (string) $meta['site'] ) : '';

		$word_head = <<<'HTML'
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" dir="rtl" lang="fa">
<head>
<meta charset="utf-8">
<title>{TITLE}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
@page WordSection1 { size: 21cm 29.7cm; margin: 2cm 2cm 2cm 2cm; }
div.WordSection1 { page: WordSection1; }
body { font-family: Vazirmatn, Tahoma, "Times New Roman", serif; font-size: 12pt; line-height: 1.9; direction: rtl; text-align: right; }
h1 { font-size: 16pt; margin: 0 0 6pt; }
h2 { font-size: 13pt; margin: 14pt 0 4pt; }
p { margin: 0 0 8pt; text-align: justify; }
.vk-doc__meta { font-size: 9pt; color: #555555; }
.vk-doc__foot { margin-top: 20pt; padding-top: 6pt; border-top: 1px solid #999999; font-size: 9pt; color: #666666; }
</style>
</head>
<body>
<div class="WordSection1">
HTML;

		return str_replace( '{TITLE}', self::esc( $title ), $word_head ) . "\n"
			. ( '' !== $site ? '<p class="vk-doc__meta">' . self::esc( $site ) . '</p>' . "\n" : '' )
			. '<h1>' . self::esc( $title ) . '</h1>' . "\n"
			. ( '' !== $meta_line ? '<p class="vk-doc__meta">' . self::esc( $meta_line ) . '</p>' . "\n" : '' )
			. self::body_html( $rendered ) . "\n"
			. '<p class="vk-doc__foot">' . self::esc( self::NOTICE ) . '</p>' . "\n"
			. '</div>' . "\n"
			. '</body>' . "\n"
			. '</html>' . "\n";
	}
}
