#!/usr/bin/env bash
set -euo pipefail
cd /opt/kc-clone
test ! -e .env
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 openssl curl jq
systemctl enable --now docker
install -Dm644 vna/login.properties theme/login/theme.properties
install -Dm644 vna/admin.properties theme/admin/theme.properties
install -Dm644 vna/vna.css theme/login/resources/css/vna.css
install -Dm644 vna/admin.css theme/admin/resources/admin.css
for asset in logo.svg favicon.ico; do
    install -Dm644 "vna/$asset" "theme/login/resources/img/$asset"
    install -Dm644 "vna/$asset" "theme/admin/resources/$asset"
done
docker compose version
umask 077
mkdir tls
openssl req -x509 -newkey rsa:2048 -nodes -days 90 -subj /CN=keycloak.foolosophy.dev \
    -addext subjectAltName=DNS:keycloak.foolosophy.dev -keyout tls/key.pem -out tls/cert.pem
openssl rand -hex 32 | sed 's/^/DB_PASSWORD=/' > .env
docker compose pull
docker compose up -d --wait keycloak-postgres
