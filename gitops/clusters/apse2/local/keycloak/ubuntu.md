# Chạy Keycloak từ gói giải nén trên Ubuntu

Hướng dẫn cho một máy Ubuntu Server 24.04 LTS dùng Bash, OpenJDK 21,
PostgreSQL cục bộ, systemd và Nginx. Ví dụ dùng Keycloak 26.8.4 để khớp
với [bản triển khai của dự án](manifests/keycloak.yaml). Thay
`sso.example.com` bằng tên miền thật ở tất cả các bước. DNS phải trỏ về máy
này và Nginx cần có chứng chỉ TLS hợp lệ cho tên miền đó.

**Nếu đã giải nén**, bỏ qua phần tải và kiểm tra tệp ở bước 1. Dùng thư mục
chứa `bin/kc.sh` làm nguồn cho bước 2. Nếu đã có dịch vụ đang chạy, sao lưu
PostgreSQL và thư mục `conf/` trước khi thay đổi. Bỏ qua các bước tạo mới
database và admin khi dùng lại dữ liệu. Không chạy đồng thời hai bản độc lập
trên cùng database.

## 1. Chuẩn bị máy và bộ cài

Chạy các lệnh từ thư mục chứa tài liệu này trong repo `ops-infrastructure`.
Nếu máy không có repo, chép cả thư mục `manifests/vna/` sang máy và giữ
nguyên đường dẫn tương đối. Dùng cùng phiên Bash cho các bước dưới đây.

```bash
sudo apt update
sudo apt install -y openjdk-21-jdk-headless postgresql nginx curl unzip jq
java -version
sudo systemctl enable --now postgresql
```

Kiểm tra Java đang chọn là 21. Nếu cần tải mới, lấy bản ZIP từ
[trang phát hành 26.8.4](https://github.com/keycloak/keycloak/releases/tag/26.8.4).
Mã SHA-256 dưới đây chỉ áp dụng cho tệp ZIP này.

```bash
(
  set -e
  cd /var/tmp
  curl -fL -o keycloak-26.8.4.zip https://github.com/keycloak/keycloak/releases/download/26.8.4/keycloak-26.8.4.zip
  echo '4e9aad1a4beed29335f2b4e0880cbf63409c9e87ec99ae2de89a44870e88b1d0  keycloak-26.8.4.zip' | sha256sum -c -
  unzip -q keycloak-26.8.4.zip
)
```

## 2. Tạo tài khoản hệ điều hành và đặt bộ cài

Ví dụ dùng `/opt/keycloak` làm thư mục chạy. Nếu đã giải nén ở đó, bỏ qua
lệnh `cp`. Với bộ cài ở nơi khác, sửa `kc_source` và chỉ sao chép khi
`/opt/keycloak` chưa tồn tại.

```bash
kc_source=/var/tmp/keycloak-26.8.4
id keycloak || sudo useradd --system --user-group --home-dir /opt/keycloak --shell /usr/sbin/nologin keycloak
if ! sudo test -e /opt/keycloak; then
  sudo cp -aT "$kc_source" /opt/keycloak
fi
sudo chown -R root:keycloak /opt/keycloak
sudo chmod 750 /opt/keycloak/bin/kc.sh
sudo install -d -o keycloak -g keycloak -m 750 /opt/keycloak/data
sudo /opt/keycloak/bin/kc.sh --version
```

## 3. Khởi tạo PostgreSQL

Chỉ chạy một lần cho database mới. Lệnh đầu hỏi mật khẩu hai lần. Dùng mật
khẩu ngẫu nhiên dài, lưu trong kho bí mật và dùng lại ở bước 5. Nên chọn
chuỗi chữ và số ngẫu nhiên ít nhất 32 ký tự để tránh lỗi diễn giải ký tự
đặc biệt trong tệp môi trường.

```bash
sudo -u postgres createuser --pwprompt --no-superuser --no-createdb --no-createrole keycloak
sudo -u postgres createdb --owner=keycloak --encoding=UTF8 --template=template0 keycloak
psql -h 127.0.0.1 -U keycloak -d keycloak -W -c 'SELECT current_user, current_database();'
```

Kết quả cần trả về `keycloak` cho cả hai cột. Keycloak tự tạo các bảng khi
khởi động. Nếu chuyển từ Kubernetes, khôi phục bản sao PostgreSQL đã kiểm
tra trước lần khởi động đầu tiên. Chỉ sao chép tệp theme sẽ không mang theo
realm, người dùng, client hoặc phân quyền.

## 4. Cài theme Vietnam Airlines và build

Các tệp [vna](manifests/vna/) dùng chung với Kubernetes. Cần đổi tên hai
tệp properties và đặt logo, favicon vào đúng thư mục của từng theme.
Chạy từ thư mục chứa hướng dẫn này.

```bash
(
  set -e
  theme=/opt/keycloak/themes/vna
  sudo install -Dm644 manifests/vna/login.properties "$theme/login/theme.properties"
  sudo install -Dm644 manifests/vna/admin.properties "$theme/admin/theme.properties"
  sudo install -Dm644 manifests/vna/vna.css "$theme/login/resources/css/vna.css"
  sudo install -Dm644 manifests/vna/admin.css "$theme/admin/resources/admin.css"
  for asset in logo.svg favicon.ico; do
    sudo install -Dm644 "manifests/vna/$asset" "$theme/login/resources/img/$asset"
    sudo install -Dm644 "manifests/vna/$asset" "$theme/admin/resources/$asset"
  done
)
sudo /opt/keycloak/bin/kc.sh build --db=postgres --health-enabled=true
sudo chown -R keycloak:keycloak /opt/keycloak/data
sudo -u keycloak /opt/keycloak/bin/kc.sh --version
```

Build khi dịch vụ đang dừng. Chạy lại sau khi đổi phiên bản, provider hoặc
tùy chọn build. Không truyền mật khẩu vào lệnh build.

## 5. Cấu hình máy chủ và systemd

Sửa `/opt/keycloak/conf/keycloak.conf` bằng `sudoedit`. Giữ mỗi khóa một lần.
Nginx trên cùng máy nhận HTTPS và chuyển tiếp HTTP qua loopback.

```properties
db=postgres
db-url=jdbc:postgresql://127.0.0.1:5432/keycloak
db-username=keycloak
hostname=https://sso.example.com
http-enabled=true
http-host=127.0.0.1
http-port=8080
proxy-headers=xforwarded
proxy-trusted-addresses=127.0.0.1
http-management-port=9000
cache=local
```

Tạo tệp biến môi trường cho systemd. Chỉ tạo tệp trống nếu chưa tồn tại.

```bash
sudo install -d -m 700 /etc/keycloak
sudo test -e /etc/keycloak/keycloak.env || sudo install -m 600 /dev/null /etc/keycloak/keycloak.env
sudoedit /etc/keycloak/keycloak.env
```

Thay các giá trị trong dấu `<…>` bằng mật khẩu riêng biệt. Hai dòng
`KC_BOOTSTRAP_ADMIN_*` chỉ dùng để khởi tạo realm `master` mới.

```dotenv
KC_DB_PASSWORD=<mật khẩu PostgreSQL ở bước 3>
KC_BOOTSTRAP_ADMIN_USERNAME=bootstrap-admin
KC_BOOTSTRAP_ADMIN_PASSWORD=<mật khẩu quản trị tạm>
```

Tạo `/etc/systemd/system/keycloak.service` bằng `sudoedit`.

```ini
[Unit]
Description=Keycloak
Wants=network-online.target postgresql.service
After=network-online.target postgresql.service

[Service]
Type=simple
User=keycloak
Group=keycloak
WorkingDirectory=/opt/keycloak
EnvironmentFile=/etc/keycloak/keycloak.env
ExecStart=/opt/keycloak/bin/kc.sh start --optimized
Restart=on-failure
RestartSec=10s
TimeoutStopSec=90s
NoNewPrivileges=true
PrivateTmp=true
UMask=0027

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemd-analyze verify /etc/systemd/system/keycloak.service
sudo systemctl daemon-reload
sudo systemctl enable --now keycloak
sudo systemctl status keycloak --no-pager
curl -fsS --retry 30 --retry-connrefused --retry-delay 2 http://127.0.0.1:9000/health/ready
```

Đợi `status` là `UP`. Nếu dịch vụ chưa sẵn sàng, xem
`sudo journalctl -u keycloak -n 100 --no-pager`. Chỉ mở cổng HTTPS 443
cho người dùng. Giữ 8080, 9000 và 5432 ngoài mạng công cộng.

## 6. Đặt Nginx phía trước Keycloak

Ví dụ giả định đã có chứng chỉ và khóa riêng tại các đường dẫn bên dưới.
Thay tên miền và đường dẫn theo máy thật. Tạo
`/etc/nginx/sites-available/keycloak` bằng `sudoedit`.

```nginx
server {
    listen 443 ssl;
    server_name sso.example.com;
    ssl_certificate /etc/letsencrypt/live/sso.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/sso.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $server_name;
        proxy_set_header X-Forwarded-Host $server_name;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Port 443;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Prefix "";
    }
}
```

```bash
sudo ln -sfn /etc/nginx/sites-available/keycloak /etc/nginx/sites-enabled/keycloak
sudo nginx -t && sudo systemctl reload nginx
kc_public=https://sso.example.com
curl -fsS "$kc_public/realms/master/.well-known/openid-configuration" | jq -r '.issuer'
```

Issuer phải là `https://sso.example.com/realms/master`. Nếu thấy HTTP,
localhost hoặc cổng 8080, kiểm tra `hostname` và các header do Nginx ghi đè.

## 7. Hoàn tất thiết lập trên Admin Console

1. Vào `https://sso.example.com/admin/master/console/`. Với database mới,
   đăng nhập bằng admin tạm. Tạo quản trị viên lâu dài trong `master`,
   gán realm role `admin`, đặt mật khẩu và thử đăng nhập ở cửa sổ riêng.
   Khi đã kiểm tra quyền quản trị, dùng tài khoản mới xóa `bootstrap-admin`.
   Xóa hai dòng `KC_BOOTSTRAP_ADMIN_*` trong tệp môi trường, giữ
   `KC_DB_PASSWORD` rồi chạy `sudo systemctl restart keycloak`.
2. Tạo realm `platform` nếu chưa có. Trong cả hai realm, chọn `vna` cho
   **Login theme** và **Admin console theme**. Bật đa ngôn ngữ, đặt `vi`
   làm ngôn ngữ duy nhất và mặc định. Dùng bản dịch có sẵn.
3. Trong `platform`, tạo [hai client cho Portal](README.md#governance-portal-clients-in-platform).
   Client đăng nhập dùng PKCE S256 và callback HTTPS thực tế của backend.
   Client `governance-portal-directory` dùng service account. Kiểm tra scope
   mặc định `kc-admin-api`, gán `query-users`, `view-users`, `manage-users`
   của `realm-management` ở cả **Service account roles** và **Scope** của
   dedicated client scope khi **Full Scope Allowed** tắt.
4. Với tài khoản ngoài do admin tạo, tắt **Verify email** trong **Login**,
   giữ **Update Password** được bật trong **Authentication → Required actions**.
   Không đặt `VERIFY_EMAIL` làm hành động mặc định. Admin xác nhận địa chỉ
   khi tạo, sao chép mật khẩu tạm và gửi riêng. Người dùng đổi mật khẩu ở
   lần đăng nhập đầu tiên. Luồng này không cần SMTP.

## 8. Kết nối và kiểm tra Portal

Đặt các biến sau trên **backend Governance Portal**, thay tên miền và client
đăng nhập bằng giá trị đã đăng ký. Không đưa chúng vào service Keycloak.

```dotenv
APP_OIDC_ISSUER=https://sso.example.com/realms/platform
APP_OIDC_CLIENT_ID=governance-portal
APP_OIDC_REDIRECT_URI=https://portal.example.com/auth/callback
APP_USER_MANAGEMENT_ENABLED=true
APP_KEYCLOAK_DIRECTORY_CLIENT_ID=governance-portal-directory
APP_OPENMETADATA_USER_LOOKUP_FIELD=email
```

Cấp riêng `OIDC_CLIENT_SECRET`, `KEYCLOAK_DIRECTORY_CLIENT_SECRET` và
`OM_ADMIN_BOT_TOKEN` cho backend qua kho bí mật. Khởi động lại backend.
Kiểm tra issuer từ máy chạy backend, thay tên miền như ở bước 6.

```bash
kc_public=https://sso.example.com
curl -fsS "$kc_public/realms/platform/.well-known/openid-configuration" |
  jq -e --arg expected "$kc_public/realms/platform" '.issuer == $expected'
```

Đăng nhập Portal bằng admin OpenMetadata. Kiểm tra logo, tiếng Việt, danh
sách người dùng và nhóm. Trên môi trường thử, tạo một tài khoản, gán nhóm,
đổi mật khẩu tạm và kiểm tra lại thành viên nhóm. Nếu tra cứu được nhưng
Keycloak trả 403 lúc tạo, kiểm tra `manage-users` ở cả hai vị trí trong bước 7.
Nếu thiếu theme, đối chiếu đường dẫn ở bước 4 và khởi động lại Keycloak.

## Tài liệu Keycloak

- [Cấu hình và chạy bản đã build](https://www.keycloak.org/server/configuration)
- [Thiết lập reverse proxy](https://www.keycloak.org/server/reverseproxy)
- [Khởi tạo và khôi phục quyền quản trị](https://www.keycloak.org/server/bootstrap-admin-recovery)
- [Kiểm tra trạng thái dịch vụ](https://www.keycloak.org/observability/health)
