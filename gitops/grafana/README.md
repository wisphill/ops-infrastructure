# Grafana access

The private URL is https://grafana-internal.arowana-mark.ts.net. The
`grafana-tailscale` Ingress uses the shared [internal-ingress ProxyGroup](../clusters/apse2/local/tailscale/services/internal-ingress.yaml).
The public NGINX route and the private route both use the Grafana login.

Sync `tailscale-services` before `grafana`. Check both the group and the route
after changing the configuration.

```sh
kubectl get proxygroup internal-ingress
kubectl -n platform describe ingress grafana-tailscale
```

From a permitted tailnet device, verify both the login page and database health:

```sh
curl -fsSL -o /dev/null -w '%{http_code}\n' https://grafana-internal.arowana-mark.ts.net/
curl -fsS https://grafana-internal.arowana-mark.ts.net/api/health
```
