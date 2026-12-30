#!/usr/bin/env bash
set -euo pipefail
test "$(hostname -s | tr A-Z a-z)" = yuu
test -c /dev/kvm
test "$(stat -c %d /home/yuu)" = "$(stat -c %d /var/lib/rancher/k3s)"
dir=/home/yuu/vms/keycloak
unit=/etc/systemd/system/keycloak-vm.service
if [[ -f "$unit" ]]; then
    grep -qx '# managed by ops-infrastructure/vms' "$unit"
    grep -Fqx "  - $1 $2" "$dir/user-data"
    systemctl start keycloak-vm
    exit
fi
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    qemu-system-x86 qemu-utils cloud-image-utils genisoimage seabios curl
# All files under the user's home are created without root privileges.
runuser -u yuu -- bash -se -- "$dir" "$1" "$2" <<'SETUP'
set -euo pipefail
umask 077
mkdir -p "$1"
cd "$1"
test ! -e disk.qcow2
url=https://cloud-images.ubuntu.com/noble/current
img=noble-server-cloudimg-amd64.img
curl -fsSL --retry 3 "$url/SHA256SUMS" -o SHA256SUMS
curl -fsSL --retry 3 "$url/$img" -o "$img"
awk -v f="$img" '$2==f || $2=="*"f' SHA256SUMS | sha256sum -c -
qemu-img resize -f qcow2 "$img" 20G
cat > user-data <<CLOUD
#cloud-config
hostname: kc-ubuntu
ssh_pwauth: false
ssh_authorized_keys:
  - $2 $3
CLOUD
cloud-localds seed.img user-data
mv "$img" disk.qcow2
SETUP
cat > "$unit" <<UNIT
# managed by ops-infrastructure/vms
[Unit]
Description=Keycloak Ubuntu VM
After=network.target
[Service]
User=yuu
SupplementaryGroups=kvm
WorkingDirectory=$dir
ExecStart=/usr/bin/qemu-system-x86_64 -enable-kvm -cpu host -smp 2 -m 3072 -display none -serial file:console.log -drive file=disk.qcow2,format=qcow2,if=virtio -drive file=seed.img,format=raw,readonly=on,media=cdrom -nic user,model=virtio-net-pci,hostfwd=tcp:127.0.0.1:22222-:22,hostfwd=tcp:127.0.0.1:18443-:443
Restart=on-failure
NoNewPrivileges=yes
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now keycloak-vm
