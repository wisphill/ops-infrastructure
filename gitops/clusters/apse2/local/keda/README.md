# Glance HTTP autoscaling

KEDA and its HTTP add-on keep their own pods running so that the interceptor
can receive a request while Glance has zero replicas. Traffic through the
Glance ingress goes to the interceptor, which starts Glance on demand. The
first request after inactivity can take longer. After 300 seconds without
traffic KEDA can scale Glance to zero; at most two Glance replicas are allowed.
Direct calls to the `glance` Service bypass the interceptor and cannot wake it.

## Initial rollout

The child Argo CD Applications reconcile independently; sync waves on resources
in Glance do not wait for other Applications. Roll out in stages to avoid
pointing the ingress at an interceptor that is not ready:

1. Commit and merge `keda/app.yaml` and its root kustomization entry. Wait for
   the `keda` Application and its pods to become healthy.
2. Commit and merge `keda/http-addon.yaml` and its root kustomization entry.
   Wait for the `keda-http-addon` Application and all HTTP add-on pods to
   become healthy.
3. Commit and merge the Glance changes. Check that the InterceptorRoute and
   ScaledObject report Ready, then test the public host after it has scaled to
   zero. Argo CD ignores changes to the Deployment replica count so KEDA owns it.

Useful checks:

```sh
kubectl -n keda get pods
kubectl -n glance get interceptorroute,scaledobject,hpa,deploy
kubectl -n glance describe scaledobject glance
curl -i --max-time 90 https://phil.foolosophy.dev/
```

The extra KEDA and HTTP add-on components consume RAM even when Glance is
stopped; scale-to-zero is not necessarily a memory saving for this small app.
