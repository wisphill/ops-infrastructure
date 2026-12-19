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
