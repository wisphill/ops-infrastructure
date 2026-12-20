# Forgejo Google OIDC

Forgejo's HTTP ingress uses the KEDA HTTP interceptor. After 300 seconds without
HTTP traffic, it can scale to zero; the next request waits for startup. At most
one replica is used with the local PVC. Scheduled tasks, webhooks, and Actions
processing cannot run while Forgejo is stopped. Direct Service traffic cannot
wake it. Verify web access and Git clone/push, including large uploads, after
the GitOps changes are synced; the interceptor is an additional HTTP hop.

Before committing or syncing this configuration, add the dedicated Forgejo
Google OAuth application's credentials to the encrypted Secret:

```sh
SOPS_AGE_KEY_FILE=sops-age-key.txt \
  sops edit gitops/forgejo/secrets/google-oidc.enc.yaml
```

Set `stringData.key` to the Google **Client ID** and `stringData.secret` to the
Google **Client Secret**. Do not commit either value outside this SOPS-encrypted
file.

Register this authorized redirect URI in the Google OAuth application:

```
https://forgejo.foolosophy.dev/user/oauth2/Google/callback
```

Public Forgejo registration remains disabled. The Google source will provision
only the token whose `email` claim equals `phi.pounce@gmail.com`.
