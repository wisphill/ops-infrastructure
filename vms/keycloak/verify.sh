#!/usr/bin/env bash
set -euo pipefail
cd /opt/kc-clone
docker compose exec -T keycloak-postgres psql -U keycloak -d keycloak -v ON_ERROR_STOP=1 \
    -c 'SELECT name,login_theme,admin_theme,default_locale FROM realm ORDER BY name' \
    -c 'SELECT count(*) AS clients FROM client' -c 'SELECT count(*) AS users FROM user_entity'
docker compose up -d
host=keycloak.foolosophy.dev
for realm in master platform; do
    issuer="https://$host/realms/$realm"
    curl --noproxy '*' --resolve "$host:443:127.0.0.1" --cacert tls/cert.pem \
        -fsS --retry 90 --retry-delay 2 --retry-connrefused "$issuer/.well-known/openid-configuration" |
        jq -e --arg expected "$issuer" '.issuer == $expected'
done
