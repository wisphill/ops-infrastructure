# Grafana access

The `grafana-tailscale` Ingress exposes the existing Grafana service to the
Tailscale network using a dedicated HTTPS proxy. The requested machine name is
`grafana-internal`, so its expected address is
`https://grafana-internal.arowana-mark.ts.net`. The actual name can differ if a
machine with that name already exists. Check the Ingress address after Argo CD
syncs the change:

```sh
kubectl -n platform get ingress grafana-tailscale
kubectl -n platform describe ingress grafana-tailscale
```

The tailnet needs MagicDNS and HTTPS certificates enabled, and its access
policy must permit clients to reach the operator's `tag:k8s` proxy on TCP 443.
Grafana's own login still applies. The existing public ingress remains in place.
Argo CD tracks `main`, so a local edit takes effect after it reaches that branch
and the application syncs.
