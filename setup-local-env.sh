#!/bin/sh
set -eu

cd "$(dirname "$0")"
umask 077
set -C

create_env() {
    config_dir=$1
    if [ -e "$config_dir/.env" ]; then
        printf 'Using existing %s/.env\n' "$config_dir"
        return
    fi

    jwt_key=$(openssl rand -hex 32)
    totp_key=$(openssl rand -hex 32)
    {
        sed '/^JWT_SIGNING_KEY=$/d; /^TOTP_ENCRYPTION_KEY=$/d' "$config_dir/.env.example"
        printf '\nJWT_SIGNING_KEY=%s\nTOTP_ENCRYPTION_KEY=%s\n' "$jwt_key" "$totp_key"
    } > "$config_dir/.env"
    printf 'Created %s/.env\n' "$config_dir"
}

create_env suzume/api
create_env suzume_admin/api
