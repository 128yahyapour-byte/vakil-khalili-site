#!/bin/sh
# نمایش نشانی otpauth برای افزودن حساب مدیر به برنامه‌ی احرازکننده (Authenticator).
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# shellcheck disable=SC1091
. "$SCRIPT_DIR/common.sh"

wpcli eval '$u = get_user_by( "login", getenv( "WP_ADMIN_USER" ) ); if ( ! $u ) { exit( 1 ); } echo VK_Staging_TwoFactor::provisioning_uri( $u, getenv( "WP_ADMIN_2FA_ISSUER" ) ?: "Vakil Staging" );'
echo ""
