# Keycloak trên Ubuntu 24.04 ở Yuu

Chạy từ thư mục `vms` trên Mac. SSH qua Tailscale tới `yuu@yuu` (Ubuntu
WSL2 ở `E:\WSL\Ubuntu-24.04`). VM QEMU/KVM dùng 2 vCPU, RAM 3 GiB, đĩa
qcow2 tăng dần đến 20 GiB ở `/home/yuu/vms/keycloak`. Script kiểm tra
cùng filesystem với K3s trước khi cài đặt. Cần systemd, KVM hoạt động và
ít nhất 3 GiB RAM trống cho VM. Dịch vụ tự chạy khi WSL khởi động.

## Tạo VM

1. Nếu chưa có `.env`, chạy `(umask 077; cp -n .env.example .env)`.
   Điền mật khẩu sudo Linux của `yuu` sau `YUU_SUDO_PASSWORD=` trên
   một dòng, giữ nguyên ký tự đặc biệt, không thêm dấu nháy. SSH đến
   Yuu dùng khóa có sẵn. Không gửi mật khẩu qua chat.
2. Chạy `./create.sh`. Script cài QEMU trên Yuu và tạo khóa SSH cho
   VM ở `.state/` trên Mac. Giữ khóa này. Xóa giá trị mật khẩu sau khi tạo.
3. Kiểm tra bằng `./guest.sh 'hostname; free -h'`. Xem log boot bằng
   `ssh yuu@yuu 'tail -50 ~/vms/keycloak/console.log'`. Để tắt an toàn,
   chạy `./guest.sh 'sudo poweroff'`. Khởi động lại bằng
   `ssh -t yuu@yuu sudo systemctl start keycloak-vm`.

## Sao chép một lần

Chạy `./clone.sh` sau khi VM sẵn sàng. Cần kubectl có quyền đọc deployment,
pod và exec vào PostgreSQL tại https://yuu:6443. Script kiểm tra phiên bản
image và tên ConfigMap VNA, cài Docker Compose trong guest, truyền trực tiếp
pg_dump qua SSH vào PostgreSQL riêng, sau đó bật Keycloak và kiểm tra issuer.
Không ghi dump trên Mac. Không cần tạo admin mới. Mật khẩu DB mới chỉ lưu
trong guest. Bản sao chứa cả dữ liệu người dùng, khóa ký, secret client,
LDAP và phiên lưu trong DB. Bảo vệ VM như hệ thống gốc.

Script dừng nếu /opt/kc-clone đã tồn tại để tránh ghi đè. Nếu lỗi, kiểm tra
trạng thái trước khi tiếp tục. Không chạy Keycloak với DB chưa restore xong.

```sh
./guest.sh "sudo sh -c 'cd /opt/kc-clone && docker compose ps -a'"
# Kiểm tra lại sau khi restore thành công
./guest.sh 'sudo bash /opt/kc-clone/verify.sh'
```

Giữ issuer https://keycloak.foolosophy.dev như K8s. Nginx dùng chứng chỉ
tự ký 90 ngày, chỉ forward qua 127.0.0.1:18443 trên Yuu. Không thay DNS.
Để kiểm tra từ Mac, mở tunnel ở terminal riêng và dùng đúng endpoint sau.

```sh
ssh -N -L 127.0.0.1:18443:127.0.0.1:18443 yuu@yuu
```

```sh
./guest.sh 'sudo cat /opt/kc-clone/tls/cert.pem' > .state/cert.pem
curl --noproxy '*' --cacert .state/cert.pem \
  --connect-to keycloak.foolosophy.dev:443:127.0.0.1:18443 \
  https://keycloak.foolosophy.dev/realms/platform/.well-known/openid-configuration
```

Keycloak và PostgreSQL chỉ nối mạng Docker nội bộ. Okta LDAP và SMTP
không truy cập được từ bản sao. Không dùng token của bản sao với dịch vụ
thật vì cả hai dùng chung issuer và khóa ký. Trước khi chuyển lưu lượng,
cần đồng bộ lần cuối khi nguồn ngừng ghi, kiểm soát kết nối ra ngoài,
cấu hình TLS thật và kiểm thử đăng nhập. Không có đồng bộ liên tục.

## Đối chiếu với K8s

Chạy `./compare.sh` từ Mac sau khi clone. Script so sánh số dòng và SHA-256
của các bảng cấu hình realm, client, federation, luồng đăng nhập, người
dùng và phân quyền. Chỉ tên bảng và số dòng được in ra khi khớp. Nếu có
khác biệt, script in tên bảng cần kiểm tra và trả mã lỗi. Dữ liệu có thể
thay đổi sau thời điểm sao chép. Phiên và sự kiện không được đối chiếu.
