# Tailscale Kubernetes Operator

The parent cluster Application installs the pinned Tailscale operator Helm chart
into the `tailscale` namespace. The chart expects an existing Secret named
`operator-oauth` with `TAILSCALE_CLIENT_ID` and `TAILSCALE_CLIENT_SECRET` keys; it does not create
that Secret when the Helm OAuth values are empty. The operator pod cannot start
until the Secret exists.

1. Open [Tailscale Trust credentials](https://login.tailscale.com/admin/settings/oauth),
   select **Credential**, then **OAuth**. Give the credential a name such as
   `kubernetes-operator`.
2. Select write access to **General / Services**, **Devices / Core**, and
   **Keys / Auth Keys**. Under tags, select `tag:k8s-operator`. If it is not
   available, first add the following entries to the existing `tagOwners`
   section in [Tailscale access controls](https://login.tailscale.com/admin/acls):

   ```json
   "tag:k8s-operator": [],
   "tag:k8s": ["tag:k8s-operator"]
   ```

   Preserve existing policy entries. Return to the credential form, select the
   tag, and generate the credential. Save both the client ID and secret securely;
   the secret cannot be copied again after closing the credential page. See the
   [operator installation guide](https://tailscale.com/docs/kubernetes-operator/install-operator).
3. From the repository root, open the encrypted Secret in zsh:

   ```zsh
   export SOPS_AGE_KEY_FILE=./sops-age-key.txt
   sops gitops/clusters/apse2/local/tailscale/secrets/secrets.enc.yaml
   ```

   Fill in `stringData.TAILSCALE_CLIENT_ID` and `stringData.TAILSCALE_CLIENT_SECRET`, then save and
   close the editor. SOPS encrypts the saved values for Git.

4. Push the infrastructure change to the revision tracked by the cluster parent
   Application. Check `kubectl -n argocd get application tailscale-operator` and
   `kubectl -n tailscale rollout status deployment/operator`, then confirm that
   `tailscale-operator` appears in the Tailscale machines list.

After the operator is working, create an annotated ExternalName Service for the
Mac using the [egress guide](https://tailscale.com/docs/kubernetes-operator/egress).
The tailnet policy must allow `tag:k8s` to reach the Mac's Oracle listener.
The operator changes that Service's `spec.externalName`, so an Argo CD-managed
Service must ignore that field and respect ignored differences during sync.
The Mac's Oracle listener must accept connections from the tailnet interface.

## Shared private HTTPS ingress

The `tailscale-services` application manages the `internal-ingress` ProxyGroup
and its ProxyClass. Two pods serve all attached HTTP applications. Both pods
currently run on one node, so a node outage affects both.

For each private application, add an Ingress in its own namespace using
[Grafana](../../../../grafana/ingress-tailscale.yaml) as a template. Set
`ingressClassName: tailscale` and the annotation
`tailscale.com/proxy-group: internal-ingress`. Choose a unique short hostname
under `spec.tls.hosts` and point the backend at the application's Service.
Omitting the annotation creates a dedicated proxy. Enable MagicDNS and HTTPS
and check that tailnet policy permits access to the service on TCP 443.

Before moving an existing hostname, configure a [service auto-approver](https://tailscale.com/docs/kubernetes-operator/reference/rbac)
in the tailnet policy. Under `autoApprovers.services`, add a rule for each
service, for example `"svc:grafana-internal": ["tag:k8s"]`. This allows
the proxies to advertise the service. Client access is controlled separately.
Check the Ingress address and test HTTPS from a tailnet client after migration.

The shared proxies use `TS_DEBUG_MTU=1140` to leave room for encapsulation
on the 1230-byte pod network. Recheck HTTPS after operator or network changes.

Oracle is exposed as a TCP Tailscale Service named `oracle-internal` through
the shared ProxyGroup. Its expected DSN from a tailnet client is
`oracle-internal.arowana-mark.ts.net:1521/FREEPDB1`. The Keycloak Ingress uses
`keycloak-internal.arowana-mark.ts.net` and retains Keycloak's existing
canonical public hostname. Configure service auto-approvers and access policy
for each service before expecting tailnet connectivity.
