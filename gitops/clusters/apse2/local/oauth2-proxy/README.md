# OAuth2 Proxy autoscaling

KEDA can scale OAuth2 Proxy to zero after 300 seconds without HTTP traffic.
Prometheus no longer uses this proxy. No ingress currently routes traffic to
the interceptor, so the proxy normally stays at zero. Direct requests to the
`oauth2-proxy` Service bypass the interceptor and cannot wake it.
Sync the Prometheus Tailscale ingress change before enabling this ScaledObject;
the old public Prometheus ingress depends on the proxy and cannot wake it.

To use it for another application, route that application's authentication
requests through the KEDA HTTP interceptor and configure a matching host in
the InterceptorRoute, along with the OAuth callback and cookie settings. Verify
the login flow from zero replicas before relying on it.
