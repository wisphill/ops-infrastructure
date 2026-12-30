#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
exec ssh -T -o BatchMode=yes -o ConnectTimeout=5 -o IdentitiesOnly=yes \
    -o UserKnownHostsFile=.state/known_hosts -o StrictHostKeyChecking=accept-new \
    -i .state/id_ed25519 -J yuu@yuu -p 22222 ubuntu@127.0.0.1 "$@"
