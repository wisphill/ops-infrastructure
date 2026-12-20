# Grafana access and autoscaling

Grafana is available at https://grafana.foolosophy.dev. Its NGINX ingress
routes requests through the KEDA HTTP interceptor. After 300 seconds without
traffic Grafana can scale to zero; the next request starts it and may be slow.
Only one replica is allowed because Grafana uses a local PVC and database.
Grafana alert evaluation and other background jobs stop while it is scaled to
zero. Prometheus continues collecting metrics independently. Direct requests to
the `grafana` Service bypass the interceptor and cannot wake Grafana.

KEDA and its HTTP add-on must be healthy before syncing these changes. After
syncing, check the public route after Grafana has scaled to zero:

```sh
kubectl -n platform get interceptorroute,scaledobject,hpa,deploy
kubectl -n platform describe scaledobject grafana
curl -i --max-time 90 https://grafana.foolosophy.dev/
```
