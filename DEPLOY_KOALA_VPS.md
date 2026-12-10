# Hướng dẫn đẩy ChineseLearningAI lên `https://koala.chat4all.vn/` (VPS CyberPanel / OpenLiteSpeed)

## Bước 1: Đẩy code mới nhất từ máy tính lên GitHub
Mở PowerShell trong `d:\ChineseLearningAI`:
```powershell
git add -A
git commit -m "Deploy ready for koala.chat4all.vn (Docker Compose + full HSK1-2 seed + mobile fixes)"
git push origin main
```

---

## Bước 2: Cài & chạy Web + API + PostgreSQL trên VPS (`14.238.3.27`)
SSH vào VPS rồi chạy các lệnh sau:
```bash
# 1. Tải code về VPS
mkdir -p /opt/koala-chinese
cd /opt/koala-chinese
git clone https://github.com/LacGiap/tiengtrung.git .

# (Nếu sau này muốn cập nhật code mới chỉ cần chạy: git pull && docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build)

# 2. Tạo file cấu hình bảo mật và điền GEMINI_API_KEY + mật khẩu DB
cp .env.prod.example .env.prod
nano .env.prod
```
Trong `.env.prod`, đổi 3 dòng chính:
- `POSTGRES_PASSWORD=` (mật khẩu mạnh bất kỳ)
- `JWT_SECRET_KEY=` (chuỗi ngẫu nhiên dài >= 32 ký tự)
- `GEMINI_API_KEY=` (API key Gemini của bạn)

Sau đó khởi chạy toàn bộ hệ thống (PostgreSQL + FastAPI + React Web):
```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```
Kiểm tra nhanh trên VPS:
```bash
curl -s http://127.0.0.1:8010/health
# Kết quả: {"status":"ok"}
```
> **Tự động nạp dữ liệu:** Ngay lần chạy đầu tiên, hệ thống đã tự tạo toàn bộ bảng PostgreSQL và tự nạp sẵn đủ **11 khóa học, 95 bài học HSK 1–2, 1.124 từ vựng, 200 hội thoại, 492 bài tập** cùng 2 tài khoản khởi đầu:
> - Giáo viên: `teacher@chineseai.vn` / `Teacher123!`
> - Học viên: `hocvien@chineseai.vn` / `Student123!`

---

## Bước 3 (Tùy chọn): Chép toàn bộ tài khoản đang dùng + 5 video đã tải lên từ máy tính sang VPS
Nếu bạn muốn giữ nguyên **100% tài khoản, Xu, tiến độ học và 5 video tình huống** đang có trên máy tính Windows:

1. Trên máy tính Windows, chạy file **`export_deploy_data.bat`** (sẽ xuất ra thư mục `deploy_bundle\db_full.sql` và `deploy_bundle\videos\`).
2. Gửi thư mục đó lên VPS bằng `scp` (chạy trên PowerShell Windows):
   ```powershell
   scp -r d:\ChineseLearningAI\deploy_bundle root@14.238.3.27:/opt/koala-chinese/
   ```
3. Trên VPS, nạp DB và copy video vào đúng thư mục lưu trữ:
   ```bash
   cd /opt/koala-chinese
   cp -rf deploy_bundle/videos/* backend/storage/videos/
   docker exec -i koala-chinese-db psql -U chinese_learning_ai -d chinese_learning_ai < deploy_bundle/db_full.sql
   docker compose --env-file .env.prod -f docker-compose.prod.yml restart app
   ```

---

## Bước 4: Trỏ tên miền `https://koala.chat4all.vn/` vào cổng `8010` trong CyberPanel (OpenLiteSpeed)
1. Đăng nhập **CyberPanel** → **Websites** → **List Websites** → bấm **Manage** ở dòng `koala.chat4all.vn`.
2. Kéo xuống bấm **vHost Conf** (cấu hình OpenLiteSpeed của domain `koala.chat4all.vn`).
3. Thêm đoạn sau vào cuối file cấu hình (hoặc thay thế phần `context /` cũ nếu đang trỏ vào app test cũ):
   ```apache
   extprocessor koala_chinese_app {
     type                    proxy
     address                 127.0.0.1:8010
     maxConns                100
     pcKeepAliveTimeout      60
     initTimeout             60
     retryTimeout            0
     respBuffer              0
   }

   context / {
     type                    proxy
     handler                 koala_chinese_app
     addDefaultCharset       off
   }
   ```
4. Bấm **Save** → vào **Server Status → LiteSpeed Status → Graceful Restart** (hoặc trên SSH gõ `systemctl restart lsws`).
5. Mở trình duyệt vào **`https://koala.chat4all.vn/`** — toàn bộ Web học tiếng Trung AI, giáo trình HSK 1–2, AI gia sư, giọng đọc Edge Neural TTS và video tình huống sẽ chạy online 24/7!

*(Lưu ý: Nếu mục upload video trên 10 MB bị OpenLiteSpeed báo 413, tăng `Max Request Body Size` trong CyberPanel → Server Configuration → Tuning lên `100M`.)*
