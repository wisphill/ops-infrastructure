# OpenMetadata (local cluster)

| Argo CD Application        | Content                       | Sync wave |
|----------------------------|-------------------------------|-----------|
| `openmetadata-dependencies`| MySQL + OpenSearch            | 0         |
| `openmetadata`             | Server + UI (`values.yaml`)   | 1         |
| `openmetadata-ingestion`   | Ingestion CronJobs            | 2         |

UI: https://openmetadata.foolosophy.dev (Keycloak SSO).

## Oracle MOS ingestion

`oracle-metadata-ingestion` runs every five minutes and scans `TENANT_APP` and `OM_GOV_VIEWS` in
`oracle_mos.tenant_1`. The job uses the existing governed-view account and an
encrypted `oracle-mos-ingestion-secrets` Secret in this namespace. Rotate its
credentials together with the corresponding governance-portal Secret. Prefer a
dedicated read-only ingestion account once one is provisioned and verified.

Automatic soft deletion is disabled for MOS because this account may not see
every database object; an incomplete scan must not delete catalog entries.
This means source-side drops require separate reconciliation. The job also
preserves existing OpenMetadata descriptions and other curated metadata.
All three workflows run even if an earlier workflow fails; the job reports
failure if any workflow fails. After Argo CD sync, check
`kubectl -n openmetadata get jobs` and inspect the `oracle-metadata-ingestion`
job logs. Ingestion discovers views; publishing
a view as a data product remains a separate approval workflow.

## Keycloak SSO

The Helm values configure a confidential OIDC client in the `platform` realm at
`https://keycloak.foolosophy.dev`, with client ID `openmetadata`. These are intended
configuration names: create the realm and client in Keycloak before switching the
existing installation. Keycloak and OpenMetadata must both be reachable over HTTPS,
and OpenMetadata must trust Keycloak's TLS certificate.

1. Create the `platform` realm, configure its users (or Okta federation), and create
   an OpenID Connect client named `openmetadata`. Enable client authentication and
   the standard authorization-code flow. Set the valid redirect URI to
   `https://openmetadata.foolosophy.dev/callback` and the web origin to
   `https://openmetadata.foolosophy.dev`. Ensure tokens contain the user's email.
2. Create a Kubernetes Secret named `keycloak-oidc-secrets` in the `openmetadata`
   namespace, with keys `openmetadata-oidc-client-id` (`openmetadata`) and
   `openmetadata-oidc-client-secret` (the Keycloak-generated client secret). Use the
   existing SOPS/KSOPS workflow or your secret manager; do not commit plaintext. This
   separate Secret prevents the old Google credentials being used accidentally. If
   adding it to `secrets/secrets.enc.yaml`, edit the entire multi-document file with
   `sops edit` so its shared MAC remains valid. The Secret must exist before rollout.
3. Provision OpenMetadata users with the email returned by Keycloak. Self signup
   remains disabled; the configured registration domains are `gmail.com`,
   `sotatek.com`, and `foolosophy.dev`. See the Keycloak README for Okta LDAP
   mapping and email trust settings.
4. After the credentials and values are synced, update the existing database-stored
   security configuration. Back up the current configuration securely and follow
   [Option A](#option-a-reset-the-stored-security-config-to-the-helm-values) below;
   that reset discards UI-only security settings. Verify the effective provider at
   `/api/v1/system/config/auth`, then test admin and regular user login and bot access.
   Keep a rollback copy of the old configuration and Google client until verified.

The OpenMetadata JWKS entry remains in `publicKeys` so OpenMetadata-issued bot
tokens can still be verified. See [Keycloak SSO for Kubernetes](https://docs.getcollate.io/deployment/security/keycloak/kubernetes).

### Local setup recorded on 2026-12-15

- The `platform` realm uses the `okta-ldap` user federation provider. Its
  `admin@foolosophy.dev` username resolves to `fizz.uet@gmail.com`; after enabling
  LDAP Trust Email, Keycloak reported the email as verified. The LDAP `mail`
  attribute returned multiple addresses, so confirm it returns the intended email
  consistently. The Keycloak README records the provider settings.
- `foolosophy.dev` was added to `allowedEmailRegistrationDomains` in the Helm
  values and the database-stored security configuration. OpenMetadata was
  restarted. `principalDomain` remains `gmail.com`, and `initialAdmins` remains
  `phi.pounce`.
- OpenMetadata user `fizz.uet` (`fizz.uet@gmail.com`) was created with admin
  access and the same direct team memberships as `phi.pounce`: `VNA_DGO`,
  `VNA_DataConsumers`, `VNA_DataOwners`, and `VNA_DataStewards`. Neither user
  had direct roles at the time. These are database changes, not user provisioning
  managed by this repository.
- An interactive login still returned HTTP 400 from the Keycloak token endpoint.
  The exact cause and an end-to-end successful login were not confirmed. Start a
  fresh login and inspect the Keycloak token error and OpenMetadata callback logs.
  Avoid logging authorization codes or tokens in troubleshooting notes.

## Governance portal catalog SSO

The governance portal backend and OpenMetadata use the same Keycloak realm and
confidential client. Opening VDP Catalog starts a new OpenMetadata login with `prompt=none`.
Reloading the embedded page can reuse a matching OpenMetadata session. The portal
checks the returned account email before connecting the iframe. The manual
reconnect button allows interactive login if Keycloak requires it.

Only explicit portal sign-out requests OM logout. The embedded bridge verifies
the parent origin and window before posting to `/api/v1/auth/logout` and
clearing OM auth storage. Gov independently ends the current Keycloak session using
the backend's refresh token. If Keycloak does not confirm logout, the portal
opens Keycloak's logout page for confirmation. This does not sign out separate
sessions on other devices.
Check the bridge against OM's ReauthGuard and SwTokenStorageUtils on upgrades.
Test with two accounts: open the catalog as A, sign out of the portal, check
that OM refresh no longer succeeds, then sign in as B and open VDP Catalog.
Verify the catalog shows B and that page reload does not sign B out.

Deploy the bridge, backend, and portal together. In dev the backend checks for
due sessions every minute and refreshes Keycloak SSO about every ten minutes
while the portal session is valid, even after the browser tab closes.
The legacy `POST /auth/sso/refresh` endpoint shares the same throttle.
Refreshes do not extend the portal cookie or its idle or maximum lifetime.
Expired sessions require a fresh login.
The additional trusted redirect remains
`https://openmetadata.foolosophy.dev/catalog-sso/callback.html`.

## Disable account registration (self signup)

New users must not be able to create their own account from the login page; accounts are created by
an admin only.

### Why this is a manual step

`values.yaml` sets `openmetadata.config.authentication.enableSelfSignup: false`
(env `AUTHENTICATION_ENABLE_SELF_SIGNUP`). OpenMetadata only reads the authentication config from
Helm/env on the **first** boot against an empty database; after that the config lives in the MySQL
`openmetadata_db` and later Helm/env changes are ignored
([open-metadata/OpenMetadata#26159](https://github.com/open-metadata/OpenMetadata/issues/26159)).

So:

- **Fresh install** (empty MySQL): the Helm value is applied automatically, nothing to do.
- **Existing install**: do one of the procedures below once. The setting then persists in the DB
  across pod restarts, Argo CD syncs and chart upgrades.

It cannot be done from the UI: `Settings > SSO` only lists SSO providers, each with its own
"Enable Self Signup" toggle, and has no entry for the basic (username/password) provider.

### Option A: Reset the stored security config to the Helm values

Deletes the auth config from the DB so the server re-seeds it from `values.yaml` on the next start.
Make sure `values.yaml` with `enableSelfSignup: false` is already synced by Argo CD.

```bash
kubectl -n openmetadata exec -it deploy/openmetadata -- \
  /opt/openmetadata/bootstrap/openmetadata-ops.sh remove-security-config

kubectl -n openmetadata rollout restart deploy/openmetadata
kubectl -n openmetadata rollout status deploy/openmetadata
```

> Any auth settings that were changed only in the UI (not in `values.yaml`) are lost by this reset.

### Option B: Edit only `enableSelfSignup` in the stored config

Keeps every other stored auth setting. Export the config, flip the flag, import it back:

```bash
kubectl -n openmetadata exec -it deploy/openmetadata -c openmetadata -- sh -c '
  OPS=/opt/openmetadata/bootstrap/openmetadata-ops.sh
  $OPS get-security-config -o /tmp/security.yaml &&
  sed -i "s/^  enableSelfSignup: true/  enableSelfSignup: false/" /tmp/security.yaml &&
  grep -n "enableSelfSignup" /tmp/security.yaml &&
  $OPS update-security-config -f /tmp/security.yaml &&
  rm -f /tmp/security.yaml'

kubectl -n openmetadata rollout restart deploy/openmetadata
```

`update-security-config` asks for confirmation; check the `grep` output shows
`enableSelfSignup: false` under `authenticationConfiguration` before confirming.

### Verify

1. Sign out (or open a private window) and load the login page: there must be no
   **Create Account** / **Sign up** link.
2. From the API (inside the pod; the public URL is behind a Cloudflare challenge):

   ```bash
   kubectl -n openmetadata exec deploy/openmetadata -c openmetadata -- \
     wget -qO- localhost:8585/api/v1/system/config/auth | jq .enableSelfSignup
   # false
   ```

   If this still says `true` while `printenv AUTHENTICATION_ENABLE_SELF_SIGNUP` in the pod says
   `false`, the DB copy was never updated: do Option A or B.

### Creating users afterwards

Admins add users from `Settings > Team & User Management > Users > Add User` (set a password, or let the user reset
it if SMTP is configured).

### Re-enabling

Set `enableSelfSignup: true` in `values.yaml`, let Argo CD sync, then run Option A (or Option B
with the `sed` reversed).

## Bot access

The former access-sync application has been removed. Existing OpenMetadata users, teams,
roles, policies, and bots remain in OpenMetadata and are no longer synchronized from Git.
The previous definitions are retained in `access/` for reference.

## Local backend access over Tailscale

The `openmetadata-internal` Ingress exposes the OpenMetadata API through the
shared `internal-ingress` ProxyGroup at
`https://openmetadata-internal.arowana-mark.ts.net`. Configure the local
backend with this URL and connect the machine to the tailnet. Browser access
and the `/catalog-sso` bridge continue to use
`https://openmetadata.foolosophy.dev` for the existing SSO callback.
