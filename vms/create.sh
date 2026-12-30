#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
password=$(sed -n 's/^YUU_SUDO_PASSWORD=//p' .env)
[[ -n "$password" && "$password" != *$'\n'* ]] || { echo 'Set YUU_SUDO_PASSWORD in vms/.env' >&2; exit 1; }
mkdir -p .state
if [[ ! -f .state/id_ed25519 ]]; then
    ssh-keygen -q -t ed25519 -N '' -f .state/id_ed25519
fi
# sudo reads only its password from stdin. No password in argv or remote files.
script=$(base64 < prepare.sh | tr -d '\n')
read -r kind key _ < .state/id_ed25519.pub
[[ "$kind" == ssh-ed25519 && "$key" =~ ^[a-zA-Z0-9+/=]+$ ]]
printf '%s\n' "$password" | ssh -T -o BatchMode=yes yuu@yuu \
    "sudo -kS -p '' bash -c 'echo $script | base64 -d | bash -se -- $kind $key'"
unset password
for i in {1..90}; do
    if ./guest.sh 'cloud-init status --wait' 2>.state/ssh.log; then exit 0; fi
    sleep 2
done
cat .state/ssh.log >&2
exit 1
