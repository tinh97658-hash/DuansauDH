# Triển khai lên VPS CITAD — emps.sdh.vimaru.edu.vn

Runbook cho VPS thử nghiệm do CITAD cấp theo biên bản bàn giao
(08/12/2026). Nguyên tắc chung về cấu hình, migration và rollback vẫn theo
[deployment.md](deployment.md); tài liệu này chỉ mô tả phần khác biệt.

## Ràng buộc của môi trường

| Ràng buộc | Hệ quả khi triển khai |
|---|---|
| Không sudo, Docker rootless dưới tài khoản `sdh` | Mọi lệnh chạy bằng user; tự khởi động lại sau reboot cần linger hoặc cron `@reboot` |
| SSH chỉ qua jumpserver (MFA), không giữ khóa bí mật trên VPS | Không `git clone` bằng deploy key; đưa image lên bằng file bundle |
| HTTPS/TLS + WAF ở reverse proxy CITAD (máy khác) | Web bind địa chỉ LAN của VPS `<IP_LAN_VPS>:8080` (`WEB_BIND`), không bind loopback |
| Docker network chỉ dùng `172.31.x.x/24` | Không khai báo subnet khác; không sửa `daemon.json` |
| Đĩa 64 GB, không vượt 80% | Dọn image/backup cũ; `deploy.sh` và `backup-data.sh` cảnh báo/chặn |
| Bên B tự sao lưu dữ liệu ứng dụng | `backup-data.sh` + cron, mã hóa GPG, tải bản sao ra ngoài VPS |
| Cấm tunnel/VPN, cấm tắt giám sát/tường lửa/cập nhật tự động, không đụng tài khoản `citad` | Không dùng ngrok/cloudflared/SSH reverse tunnel trong bất kỳ bước nào |

SMTP và Google OAuth có thể để trống: app vẫn chạy, nút Google bị ẩn, API quên
mật khẩu trả `503` kèm hướng dẫn liên hệ quản trị viên. Quản trị viên đặt lại
mật khẩu trong màn hình quản lý tài khoản.

## 0. Gửi CITAD (bằng văn bản) trước khi triển khai

1. Xác nhận IP LAN của VPS (biên bản ghi hai giá trị khác nhau ở mục II và III).
2. Reverse proxy trỏ `emps.sdh.vimaru.edu.vn` → `http://<IP_LAN_VPS>:8080`;
   không cần cổng 8443.
3. Proxy phải **ghi đè** `X-Forwarded-For` bằng IP client, gửi
   `X-Forwarded-Proto: https`, giữ nguyên `Host`. Cho biết WAF có phải một hop
   HTTP riêng (thêm một mục vào `X-Forwarded-For`) hay không.
4. Giới hạn body tối thiểu 25 MB; timeout đọc ≥ 120 s (export/import Excel);
   bật HSTS tại proxy.
5. Nếu `loginctl enable-linger` bị từ chối: đề nghị bật linger cho `sdh`.
6. (Khi cần) mở egress tới `smtp` của trường cổng 587 và
   `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`.
7. Xác nhận cách tải file lên/xuống qua jumpserver (bundle ~ vài trăm MB,
   bản sao lưu).

## 1. Chuẩn bị một lần trên VPS

Đăng nhập qua jumpserver, đổi mật khẩu lần đầu, rồi kiểm tra:

```bash
docker info --format '{{.SecurityOptions}}'   # phải có name=rootless
docker compose version                         # cần hỗ trợ up --wait, run --pull
df -h ~                                        # dung lượng trống
uname -m                                       # x86_64 → build linux/amd64
```

### Docker tự chạy lại sau reboot

```bash
loginctl enable-linger            # không cần sudo nếu polkit mặc định cho phép
loginctl show-user "$USER" -p Linger   # mong đợi Linger=yes
systemctl --user enable docker
```

Nếu `Linger=no`/bị từ chối và CITAD chưa bật: dùng cron (chỉ chọn **một** cách):

```bash
systemctl --user disable --now docker
echo 'export DOCKER_HOST=unix://$HOME/.docker/run/docker.sock' >> ~/.bashrc
crontab -e
# thêm dòng:
@reboot bash $HOME/pgsms/scripts/start-docker-rootless.sh
```

Script nằm trong `~/pgsms/scripts/` sau lần `deploy.sh` đầu tiên; lần đầu có
thể chạy tay `bash ~/releases/pgsms-<tag>/scripts/vps/start-docker-rootless.sh`.

### File cấu hình bí mật (Cấp 5)

```bash
mkdir -p ~/pgsms ~/releases && chmod 700 ~/pgsms
```

Lần chạy `deploy.sh` đầu tiên tự tạo `~/pgsms/.env.production` (quyền 600) từ
mẫu rồi dừng. Sinh giá trị ngẫu nhiên ngay trên VPS:

```bash
openssl rand -hex 24      # POSTGRES_PASSWORD
openssl rand -base64 48   # SESSION_SECRET
openssl rand -hex 32      # DATA_ENCRYPTION_KEY (64 ký tự hex)
nano ~/pgsms/.env.production
```

Các dòng cần sửa:

```dotenv
WEB_BIND=<IP_LAN_VPS>   # lấy bằng: hostname -I
WEB_PORT=8080
POSTGRES_PASSWORD=<sinh ở trên>
SESSION_SECRET=<sinh ở trên>
DATA_ENCRYPTION_KEY=<sinh ở trên>
SESSION_COOKIE_SECURE=true
TRUST_PROXY=2
FRONTEND_URL=https://emps.sdh.vimaru.edu.vn
API_PUBLIC_URL=https://emps.sdh.vimaru.edu.vn/api
ADMIN_EMAIL=<email quản trị>
ADMIN_PASSWORD=<mật khẩu tạm, xóa sau khi seed>
```

**Lưu `DATA_ENCRYPTION_KEY` vào kho mật khẩu của đơn vị, ngoài VPS.** Mất khóa
này thì PII đã mã hóa không giải mã được, kể cả khi còn bản sao lưu. Không gửi
file env qua chat/email, không đưa vào Git.

### Khóa GPG cho bản sao lưu

Trên máy tin cậy của người quản trị (Git Bash/Gpg4win), không phải VPS:

```bash
gpg --quick-generate-key "pgsms-backup <email-quan-tri>" rsa4096 encrypt 2y
gpg --armor --export pgsms-backup > pgsms-backup.pub.asc
```

Giữ khóa bí mật (kèm bản in/USB cất riêng). Tải **chỉ** file `.pub.asc` lên
VPS rồi:

```bash
gpg --import pgsms-backup.pub.asc && rm pgsms-backup.pub.asc
printf 'BACKUP_GPG_RECIPIENT=pgsms-backup\nBACKUP_KEEP_DAYS=7\n' > ~/pgsms/backup.conf
chmod 600 ~/pgsms/backup.conf
```

## 2. Đưa code lên VPS — chọn một trong hai cách

| | Cách A: bundle từ máy build | Cách B: `git pull` + build trên VPS |
|---|---|---|
| Cần egress từ VPS | Không | GitHub, Docker Hub, npm registry |
| Tải file qua jumpserver | Có (vài trăm MB mỗi bản) | Không |
| Tải CPU/RAM/đĩa của VPS | Thấp | Build vài phút, build cache vài GB |
| Code phải có trên GitHub | Không (build từ commit local) | Có: commit + push trước |

### Cách B: kéo code trên VPS

Repo public nên clone qua HTTPS, không cần khóa SSH/token trên VPS. Lần đầu
chỉ cần lấy script (sau đó script tự clone/pull vào `~/pgsms-src`):

```bash
curl -fsSL -o ~/build-on-vps.sh   https://raw.githubusercontent.com/tinh97658-hash/DuansauDH/master/scripts/vps/build-on-vps.sh
bash ~/build-on-vps.sh                 # clone/pull → build → deploy.sh
```

Các lần sau: `bash ~/pgsms-src/scripts/vps/build-on-vps.sh`. Script chỉ
fast-forward; nếu `~/pgsms-src` bị sửa tay thì dừng. `NO_DEPLOY=1` chỉ build,
`BRANCH=<nhánh>` để chọn nhánh. Sau bước này chuyển sang mục 3 (phần điền env).

### Cách A: đóng gói trên máy build

Từ commit đã qua CI, trên máy có Docker (Git Bash):

```bash
bash scripts/vps/build-bundle.sh          # tag = short SHA, hoặc truyền tag
```

Kết quả: `.local/release/pgsms-<tag>.tar` (image API/web/postgres + compose +
script + SHA256SUMS). Ghi lại SHA256 in ra cuối lệnh.

Tải file lên `~/releases/` qua chức năng truyền file của jumpserver, rồi so
`sha256sum ~/releases/pgsms-<tag>.tar` với giá trị đã ghi.

## 3. Triển khai lần đầu

Với cách B, `build-on-vps.sh` đã gọi `deploy.sh`; lần đầu nó dừng sau khi tạo
`.env.production` → điền theo mục 1 → chạy lại
`bash ~/releases/pgsms-<tag>/scripts/vps/deploy.sh ~/releases/pgsms-<tag>`.
Với cách A:

```bash
cd ~/releases && tar -xf pgsms-<tag>.tar
bash ~/releases/pgsms-<tag>/scripts/vps/deploy.sh ~/releases/pgsms-<tag>
# lần đầu: script tạo .env.production rồi dừng → điền như mục 1 → chạy lại
```

`deploy.sh` kiểm tra SHA256, Docker rootless, biến bắt buộc, ngưỡng đĩa; nạp
image; ghi `API_IMAGE`/`WEB_IMAGE` theo tag; sao lưu nếu DB đang chạy; chạy
migration; khởi động API/web; gọi `/api/health/ready`.

Kiểm tra network nằm trong dải được phép:

```bash
docker network inspect pgsms-prod_default --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'
# phải là 172.31.x.0/24
```

Khởi tạo dữ liệu nền (chỉ với database mới):

```bash
cd ~/pgsms
C="docker compose --env-file .env.production -f compose.prod.yaml"
$C run --rm --pull never migrate node dist/database/seed-common.js
$C run --rm --pull never migrate node dist/database/seed-auth.js
$C run --rm --pull never migrate node dist/database/seed-admin.js
sed -i 's/^ADMIN_PASSWORD=.*/ADMIN_PASSWORD=/' .env.production
```

Không chạy seed demo/bulk/realistic-test. Đây là vùng thử nghiệm phục vụ đánh
giá an toàn: không đưa PII thật của học viên lên khi chưa có văn bản cho phép.

## 4. Kiểm tra sau triển khai

- `curl -fsS http://<IP_LAN_VPS>:8080/api/health/ready` trên VPS và
  `https://emps.sdh.vimaru.edu.vn/api/health/ready` từ ngoài.
- Đăng nhập admin; DevTools → cookie `pgsms.sid` có `Secure`, `HttpOnly`.
  Không đăng nhập được/cookie không được set → proxy thiếu
  `X-Forwarded-Proto: https`.
- Nhật ký đăng nhập/audit ghi đúng IP công cộng của bạn. Nếu thấy IP proxy
  CITAD → WAF là hop riêng, tăng `TRUST_PROXY` lên 3; nếu thấy IP do client tự
  đặt được (thử header `X-Forwarded-For` giả) → giảm và báo CITAD ghi đè header.
  Sửa env xong chạy `$C up -d --no-build --force-recreate --wait api`.
- Upload rồi tải lại tệp ~20 MB; thử export/import Excel (WAF/timeout).
- `docker compose ... ps` đều `healthy`; reboot thử (phối hợp CITAD) để xác
  nhận stack tự lên.

## 5. Sao lưu định kỳ

```bash
bash ~/pgsms/scripts/backup-data.sh       # chạy thử một lần
crontab -e
30 1 * * * bash $HOME/pgsms/scripts/backup-data.sh >> $HOME/pgsms-backups/backup.log 2>&1
```

Bản sao lưu nằm ở `~/pgsms-backups/` (`db-*.dump.gpg`, `uploads-*.tar.gz.gpg`,
`SHA256SUMS-*`), giữ 7 ngày. Ít nhất hằng tuần tải về máy quản trị qua
jumpserver và lưu ở nơi độc lập. Thử restore định kỳ trên máy khác:

```bash
gpg --decrypt db-<stamp>.dump.gpg > db.dump
pg_restore --clean --if-exists --no-owner -d <db_thử> db.dump
gpg --decrypt uploads-<stamp>.tar.gz.gpg | tar -tzf - | head
```

Restore trên VPS: dừng `api web`, chép `db.dump` vào container `db`
(`docker compose cp`) rồi `pg_restore`; uploads giải nén vào volume qua
`$C run --rm --no-deps -T --entrypoint tar api -xzf - -C /app`. Cần cùng
`DATA_ENCRYPTION_KEY` với lúc sao lưu.

## 6. Cập nhật và rollback

Cập nhật: cách B chạy lại `build-on-vps.sh`; cách A lặp lại mục 2 → 3 với tag
mới. `deploy.sh` tự sao lưu trước migrate.

Rollback khi schema còn tương thích với bản cũ:

```bash
cd ~/pgsms
cp .env.production.prev .env.production          # API_IMAGE/WEB_IMAGE bản trước
cp compose.prod.yaml.prev compose.prod.yaml
$C up -d --no-build --pull never --force-recreate --wait api web
```

Schema không tương thích: restore DB + uploads từ bản sao lưu ngay trước khi
deploy, rồi chạy image cũ. Không mặc định `migrate down`.

Dọn đĩa (giữ image đang chạy và bản ngay trước):

```bash
docker image ls 'pgsms-*'
docker image rm pgsms-api:<tag-cũ> pgsms-web:<tag-cũ>
docker builder prune -f
rm -rf ~/releases/pgsms-<tag-cũ> ~/releases/pgsms-<tag-cũ>.tar
```

Không dùng `down -v`, `volume prune` hay `system prune --volumes`.
