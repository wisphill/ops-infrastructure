# Prometheus access

Prometheus is exposed through the shared Tailscale ingress ProxyGroup at
https://prometheus-internal.arowana-mark.ts.net, not through public NGINX.
The tailnet policy must allow authorized clients to access the service and
auto-approve its advertisement, for example by adding
`"svc:prometheus-internal": ["tag:k8s"]` under `autoApprovers.services`.
Sync `tailscale-services` before Prometheus, then check the Ingress and test
the URL from an authorized tailnet device. Tailscale access replaces the
former GitHub OAuth login; Prometheus itself does not add a login here.

```sh
kubectl -n platform describe ingress prometheus-tailscale
```
