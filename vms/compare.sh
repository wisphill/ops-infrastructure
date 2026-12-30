#!/usr/bin/env bash
# Compare stable configuration without printing individual records or secrets.
set -euo pipefail
cd "$(dirname "$0")"
[[ "$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')" == https://yuu:6443 ]]
query() {
    cat <<'SQL'
SELECT format(
  'SELECT %L, count(*), encode(sha256(convert_to(coalesce(string_agg(row_json, chr(10) ORDER BY row_json COLLATE "C"), ''''), ''UTF8'')), ''hex'') FROM (SELECT to_jsonb(t)::text AS row_json FROM public.%I AS t) s',
  tablename, tablename)
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename ~ '^(realm|client|component|authentication|authenticator|identity_provider|user_entity|user_attribute|user_role_mapping|keycloak_role|composite_role|credential|protocol_mapper|redirect_uris|web_origins|scope_mapping|keycloak_group|group_role_mapping|user_group_membership)'
ORDER BY tablename COLLATE "C"
\gexec
SQL
}
source_rows=$(query | kubectl -n keycloak exec -i keycloak-postgres-0 -- psql -XAt -v ON_ERROR_STOP=1 -U keycloak -d keycloak)
guest_rows=$(query | ./guest.sh "sudo bash -c 'cd /opt/kc-clone && docker compose exec -T keycloak-postgres psql -XAt -v ON_ERROR_STOP=1 -U keycloak -d keycloak'")
[[ -n "$source_rows" ]]
if [[ "$source_rows" != "$guest_rows" ]]; then
    printf '%s\n' "$source_rows" "$guest_rows" | sort | uniq -u | cut -d'|' -f1 | sort -u
    exit 1
fi
printf '%s\n' "$guest_rows" | cut -d'|' -f1,2
