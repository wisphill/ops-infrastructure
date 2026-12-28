# Keycloak

For a standalone Ubuntu server, see [Chạy Keycloak từ gói giải nén trên Ubuntu](ubuntu.md).

The local Argo CD app deploys one Keycloak instance and a PostgreSQL instance with a 10 GiB `local-path` volume. The intended public URL is `https://keycloak.foolosophy.dev`, following the cluster's existing ingress convention. Configure DNS and HTTPS termination at the existing edge before using it; the in-cluster ingress forwards HTTP. Restrict direct access to the Keycloak service and ensure the proxy overwrites forwarded headers. Change both `KC_HOSTNAME` and the ingress host if a different URL is wanted.

## Before syncing

Create the `keycloak` namespace and a Kubernetes Secret named `keycloak-credentials` in it, using your normal secret management process. It must contain the keys `db-password`, `admin-username`, and `admin-password`, with independently generated strong passwords. Do not commit plaintext credentials. Alternatively, add a SOPS-encrypted Secret and KSOPS generator as in `../oracle/manifests/`, and configure this application's source to use the KSOPS plugin. The pods cannot start until the Secret exists.

The PostgreSQL password is initialized only when the volume is first created. Changing the Secret later does not change the database password; rotate the PostgreSQL role password and the Secret together. Keycloak bootstrap credentials are used only to create the initial temporary administrator; create a permanent administrator and remove the temporary one after setup. Back up and test restoration of the PostgreSQL volume before relying on the service. This single-node deployment is not highly available.

## Okta LDAP federation

Okta's **LDAP Interface**, if enabled for the Okta organization, can be used as a Keycloak LDAP user federation provider. The separate Okta LDAP Agent is a different product. This repository cannot finish the connection without the organization's LDAP endpoint, directory schema, bind account, and credentials.

1. Enable Okta LDAP Interface, assign the intended users/groups, and create an appropriate dedicated read-only administrator bind account according to Okta's documentation. Check the account's sign-on policy, including MFA requirements, for non-interactive binds.
2. In the target Keycloak realm, choose **User federation → Add LDAP providers → ldap**. Use the Okta-provided LDAPS endpoint and port, the organization's users base DN, and the service account bind DN and password. Use TLS and validate the server certificate. Keep the credential out of Git.
3. Set **Edit mode** to **READ_ONLY**. Match the username, RDN, UUID, object classes and mappers to the actual Okta LDAP schema and application sign-in mapping; inspect the schema and test with a small assigned group rather than assuming Active Directory defaults. Enable pagination if syncing more than 1,000 entries. Test connection and authentication, then test user lookup and a real user login before expanding access.
4. Verify group mappings and account disablement behavior for the chosen import, cache and synchronization settings. Do not assume an LDAP sync immediately revokes existing Keycloak sessions.

### Current email trust setting

In the `platform` realm, the `okta-ldap` provider has **Trust Email** enabled
(`trustEmail=true`). Set it under **User federation → okta-ldap → Trust Email**
when recreating the provider. Keycloak trusts email addresses for all users from
this LDAP provider, so the Okta directory must supply verified, correct addresses.
The provider is configured in Keycloak's database, not by these manifests.

The provider maps LDAP `uid` to the Keycloak username and `mail` to email. For
`admin@foolosophy.dev`, the intended email is `fizz.uet@gmail.com`. The LDAP
`mail` attribute has returned multiple addresses for this account; ensure it
returns the intended address consistently. After changing the provider or its
mapping, check the user's email and `emailVerified` status in Keycloak and test
a fresh OpenMetadata login.

For OpenMetadata, realm `platform` has a confidential client `openmetadata`
using the standard authorization-code flow and callback
`https://openmetadata.foolosophy.dev/callback`. Configure its client secret in
the OpenMetadata namespace as described in `../openmetadata/READme.md`.

On 2026-12-15, user-event recording was enabled in `platform` for diagnosing
the OpenMetadata token endpoint's HTTP 400 response. The configured event types
were changed to only `CODE_TO_TOKEN_ERROR` and event expiration to 3,600 seconds;
the `jboss-logging` listener remained configured. Event recording remains
enabled until changed by an administrator. The observed 400 did not yield a
stored event, so its cause remains unconfirmed. Before enabling other event types
or turning off this diagnostic setting, review the realm's current settings.

Okta's interface only supports BIND, UNBIND and SEARCH, has a restricted schema, requires encrypted connections, and may report the application server IP for Okta Verify MFA. For browser SSO, consider configuring Okta as an OIDC identity provider in Keycloak instead: this delegates interactive login and policy enforcement to Okta and requires an Okta OIDC application and client credentials.

References: [Okta connection settings](https://help.okta.com/oie/en-us/content/Topics/directory/ldap-interface-connection-settings.htm), [Okta LDAP limitations](https://help.okta.com/en-us/Content/Topics/Directory/LDAP-interface-limitations.htm), [Keycloak LDAP federation](https://www.keycloak.org/docs/latest/server_admin/#_ldap), and [Keycloak reverse proxy configuration](https://www.keycloak.org/server/reverseproxy).

## Private ingress

The `keycloak-internal` Tailscale Ingress uses the shared `internal-ingress`
ProxyGroup. Keycloak retains `https://keycloak.foolosophy.dev` as its canonical
hostname and OIDC issuer. A request to the private hostname can therefore
return public URLs or redirect the browser to the public hostname. Validate
login and discovery before configuring an application to use a different issuer.
The tailnet policy must permit the proxy hosts to advertise the service and
permit intended clients to access it.

## Vietnamese sign-in and administration

Both `master` and `platform` use Keycloak’s built-in translations. In each
realm, enable internationalization under Realm settings → Localization and
select Vietnamese (vi) as the only supported language and the default.

Argo CD mounts the [VNA theme](manifests/vna/) at
`/opt/keycloak/themes/vna` using a generated ConfigMap. After the rollout,
select `vna` for both the login and admin console themes in each realm.
Keycloak stores these selections, locales and clients in its database.
Reapply them when creating fresh realms without a database restore.

## Governance Portal clients in platform

Keep browser sign-in separate from directory administration. The local
`governance-portal-local` client uses the standard flow, client authentication,
PKCE S256 and the exact callback `http://localhost:8000/auth/callback`.
Use the deployed backend callback for other environments.

For `governance-portal-directory`, enable client authentication and service
account roles. Disable standard flow, direct access grants and Full Scope
Allowed. Keep `roles` and `kc-admin-api` as default scopes. Assign the
`realm-management` roles `query-users`, `view-users` and `manage-users` in
both **Service account roles** and **Client scopes → dedicated scope → Scope**.
Omit `manage-users` in both places for a read-only directory. Supply the
client secret to the backend as `KEYCLOAK_DIRECTORY_CLIENT_SECRET`.
Check the effective roles in a fresh client credentials token after changes.

For external accounts, the creating administrator confirms the email and
shares the temporary password privately. Keep Update Password enabled and
Verify Email off as a default action. The portal requests UPDATE_PASSWORD
only for the new account. This workflow does not require SMTP.
