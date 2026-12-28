# OpenMetadata Governance Portal backend

Argo CD deploys this FastAPI backend to the `governance-portal` namespace. NGINX
serves external requests for `governance-portal-api.foolosophy.dev` and forwards
them to the ClusterIP Service on port 80.

The backend image is built from the `main` branch of
`wisphill/openmetata-governance-portal` and pushed as
`docker-registry.docker-registry.svc.cluster.local:5000/governance-portal/backend:main`.
The tag is deliberately paired with `imagePullPolicy: Always`; the build workflow
only restarts the Deployment after an explicit approval.

## Required secret

Before the Application can become healthy, create the encrypted SOPS Secret named
`openmetadata-governance-portal-backend-secrets` in the `governance-portal`
namespace. It must provide the required backend settings, including:

- `SESSION_SECRET`
- `KEYCLOAK_DIRECTORY_CLIENT_SECRET` for the separate `governance-portal-directory` service account
- `OIDC_CLIENT_SECRET` and the shared Keycloak client ID in `OIDC_CLIENT_ID`
- `APP_OPENMETADATA_BASE_URL` and `OM_ADMIN_BOT_TOKEN`
- `PORTAL_PUBLIC_URL`, `BACKEND_PUBLIC_URL`, and `CORS_ORIGINS`

For Oracle FREEPDB1, include these keys in the same SOPS Secret before
restarting the backend. The Deployment loads them through `envFrom`.

- `APP_SERVICE_ORACLE_LOCAL_PDBS_FREEPDB1_BOOTSTRAP_USER` (`OM_USER_BOOTSRAP`)
- `APP_SERVICE_ORACLE_LOCAL_PDBS_FREEPDB1_BOOTSTRAP_PASSWORD`
- `APP_SERVICE_ORACLE_LOCAL_PDBS_FREEPDB1_GOVERNED_VIEW_USER` (`OM_GOV_VIEWS`)
- `APP_SERVICE_ORACLE_LOCAL_PDBS_FREEPDB1_GOVERNED_VIEW_PASSWORD`

Set `BACKEND_PUBLIC_URL` and `OIDC_REDIRECT_URI` to
`https://governance-portal-api.foolosophy.dev` (the latter with `/auth/callback`),
and set `CORS_ORIGINS` to the deployed frontend origin. Keep credentials encrypted
with the repository's SOPS/AGE convention; do not commit plaintext values.

For `oracle_mos.tenant_1`, keep the following keys in the same encrypted
Secret. Both accounts belong to the TENANT_1 PDB hosting the TENANT_APP
schema. Sync the Secret before deploying the backend image with this target,
as startup verifies every configured PDB.

- `APP_SERVICE_ORACLE_MOS_PDBS_TENANT_1_BOOTSTRAP_USER` (`OM_USER_BOOTSRAP`)
- `APP_SERVICE_ORACLE_MOS_PDBS_TENANT_1_BOOTSTRAP_PASSWORD`
- `APP_SERVICE_ORACLE_MOS_PDBS_TENANT_1_GOVERNED_VIEW_USER` (`OM_GOV_VIEWS`)
- `APP_SERVICE_ORACLE_MOS_PDBS_TENANT_1_GOVERNED_VIEW_PASSWORD`

## User management

The ConfigMap enables user management for VDP Catalog administrators with
`APP_USER_MANAGEMENT_ENABLED=true`. The backend uses
`APP_KEYCLOAK_DIRECTORY_CLIENT_ID=governance-portal-directory` in the
`platform` realm. Enable service accounts for that client and grant
`realm-management` roles `query-users`, `view-users` and `manage-users`.
Keep the directory client secret in the encrypted backend Secret, separate
from the browser login client. VDP Catalog matches users by email.

After rotating the secret or changing only the ConfigMap, sync Argo CD and
restart the backend Deployment to reload its environment. Verify that the
new pod can query Keycloak and that an administrator can open User Management.

## Keycloak SSO

The backend uses the `platform` Keycloak realm and the same confidential
`openmetadata` client and client secret as OpenMetadata. The Keycloak client must
allow both `https://openmetadata.foolosophy.dev/callback` and
`https://governance-portal-api.foolosophy.dev/auth/callback` as redirect URIs.
The backend validates tokens for audience `openmetadata` and omits the login
prompt to allow an existing Keycloak session to be reused. Configuration values
use `APP_OIDC_ISSUER`, `APP_OIDC_CLIENT_ID`, `APP_OIDC_AUDIENCE`, and
`APP_OIDC_LOGIN_PROMPT`; credentials remain in the encrypted Secret. If the
shared client secret rotates, update both applications' secrets together.

### Local development

The `platform` realm has a separate confidential client named
`governance-portal-local`. It uses the authorization code flow with S256 PKCE
and accepts only `http://localhost:8000/auth/callback`. Direct grants, implicit
flow and service accounts are disabled. The backend handles token exchange,
so the client needs no browser web origins. This client lives in Keycloak's
database and must be recreated if the realm is rebuilt.

Use the local client's secret as `OIDC_CLIENT_SECRET` in the backend's ignored
`.env`. Keep the secret out of Vite and the deployed applications. Open the UI
at `http://localhost:5173` with `VITE_API_URL=http://localhost:8000`. Use
`localhost` consistently so the callback receives the portal session cookie.
