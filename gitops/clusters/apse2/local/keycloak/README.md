# Keycloak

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

Okta's interface only supports BIND, UNBIND and SEARCH, has a restricted schema, requires encrypted connections, and may report the application server IP for Okta Verify MFA. For browser SSO, consider configuring Okta as an OIDC identity provider in Keycloak instead: this delegates interactive login and policy enforcement to Okta and requires an Okta OIDC application and client credentials.

References: [Okta connection settings](https://help.okta.com/oie/en-us/content/Topics/directory/ldap-interface-connection-settings.htm), [Okta LDAP limitations](https://help.okta.com/en-us/Content/Topics/Directory/LDAP-interface-limitations.htm), [Keycloak LDAP federation](https://www.keycloak.org/docs/latest/server_admin/#_ldap), and [Keycloak reverse proxy configuration](https://www.keycloak.org/server/reverseproxy).
