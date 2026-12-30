#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
source_dir=../gitops/clusters/apse2/local/keycloak/manifests
[[ "$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')" == https://yuu:6443 ]]
kc() { kubectl -n keycloak "$@"; }
[[ "$(kc get deployment keycloak -o jsonpath='{.spec.template.spec.containers[0].image}')" == quay.io/keycloak/keycloak:26.8.4 ]]
[[ "$(kc get pod keycloak-postgres-0 -o jsonpath='{.spec.containers[0].image}')" == postgres:16.11 ]]
local_theme=$(kubectl kustomize "$source_dir" | awk '/^  name: keycloak-vna-/ {print $2}')
live_theme=$(kc get deployment keycloak -o jsonpath='{.spec.template.spec.volumes[?(@.name=="vna")].configMap.name}')
[[ -n "$local_theme" && "$local_theme" == "$live_theme" ]] || { echo 'VNA theme mismatch' >&2; exit 1; }
./guest.sh 'sudo mkdir -m 700 /opt/kc-clone'
COPYFILE_DISABLE=1 tar -cf - -C "$PWD/keycloak" compose.yaml nginx.conf install.sh verify.sh -C "$PWD/$source_dir" vna |
    ./guest.sh 'sudo tar -xf - --no-same-owner -C /opt/kc-clone'
./guest.sh 'sudo bash /opt/kc-clone/install.sh'
kc exec keycloak-postgres-0 -- pg_dump -U keycloak -d keycloak -Fc |
    ./guest.sh "sudo bash -c 'cd /opt/kc-clone && docker compose exec -T keycloak-postgres pg_restore --single-transaction --no-owner --no-privileges -U keycloak -d keycloak'"
./guest.sh 'sudo bash /opt/kc-clone/verify.sh'
