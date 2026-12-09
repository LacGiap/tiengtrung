# Hướng dẫn Deploy ChineseLearningAI lên Cloud (Chạy 24/7 trên 4G/5G/mọi Wi-Fi)

Dự án đã được cấu hình trọn gói **1 dịch vụ duy nhất** (FastAPI API + Web React + PWA + tự tạo bảng PostgreSQL + tự nạp toàn bộ giáo trình HSK 1 & HSK 2).

## Cách nhanh & miễn phí nhất: Deploy lên Render.com (5 phút, không cần thẻ)

### Bước 1: Đẩy code mới lên GitHub
Mở terminal tại `d:\ChineseLearningAI` và chạy:
```bash
git add -A
git commit -m "Prepare cloud deployment (Docker, Render Blueprint, auto DB seed, mobile fixes)"
git push origin main
```

### Bước 2: Triển khai 1 chạm bằng Render Blueprint (`render.yaml`)
1. Vào **https://dashboard.render.com** → đăng nhập bằng tài khoản **GitHub**.
2. Bấm **New +** → chọn **Blueprint**.
3. Chọn repository **`LacGiap/tiengtrung`** (nhánh `main`).
4. Render sẽ tự đọc file `render.yaml` và tạo sẵn:
   - 1 database PostgreSQL miễn phí (`chinese-learning-ai-db`)
   - 1 Web Service chạy `Dockerfile` (`chinese-learning-ai`)
5. Khi Render hỏi biến môi trường, dán **Gemini API Key** của bạn vào ô `GEMINI_API_KEY` (còn `ANDROID_APK_URL` có thể để trống hoặc dán link GitHub Release sau).
6. Bấm **Apply** → đợi ~3–5 phút để Docker build xong.
7. Khi thấy trạng thái **Live**, bạn sẽ có 1 link HTTPS cố định vĩnh viễn dạng:
   `https://chinese-learning-ai.onrender.com`
   - Mở link đó trên máy tính hoặc điện thoại (4G/5G/bất kỳ Wi-Fi nào) đều học được ngay 24/7!
   - Toàn bộ 11 khóa học, 95 bài học HSK 1–2, 1.124 từ vựng, 492 bài tập đã tự động nạp sẵn vào database Cloud.
   - Tài khoản mẫu tạo sẵn lần đầu (có thể đổi hoặc đăng ký tài khoản mới bình thường):
     - Giáo viên: `teacher@chineseai.vn` / `Teacher123!`
     - Học viên: `hocvien@chineseai.vn` / `Student123!`

### Bước 3: Kết nối App Android APK với link Cloud cố định
Bạn có 2 cách siêu nhanh:
- **Cách nhanh 1 (không cần build lại APK):** Mở app Android, tại màn hình **Đăng nhập** bấm `⚙️ Đổi địa chỉ máy chủ` → dán link `https://chinese-learning-ai.onrender.com` → bấm **Lưu**.
- **Cách 2 (build APK Cloud 1 lần dùng vĩnh viễn để gửi thầy/bạn bè):**
  Chạy file `build_cloud_apk.bat` và nhập link `https://chinese-learning-ai.onrender.com`. File `frontend\public\downloads\chinese-learning-ai.apk` mới tạo ra sẽ gắn cứng link Cloud HTTPS, cài lên máy Android nào cũng chạy 24/7 bằng 4G/5G hay bất kỳ Wi-Fi nào!
  *(Mẹo thêm: Nếu bạn đăng file APK đó lên mục **Releases** trên GitHub `LacGiap/tiengtrung` rồi dán link tải vào biến `ANDROID_APK_URL` trên Render, nút QR Tải App trên web Cloud sẽ tự động cho mọi người quét tải APK trực tiếp!)*

---

## Phương án thay thế: Deploy lên Railway.app (nếu muốn không ngủ khi nhàn rỗi)
1. Vào **https://railway.app** → **New Project** → **Deploy from GitHub repo** → chọn `LacGiap/tiengtrung`.
2. Bấm **+ New** → **Database** → **Add PostgreSQL**.
3. Trong Service Web → tab **Variables**, thêm:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `JWT_SECRET_KEY` = một chuỗi bí mật dài bất kỳ
   - `GEMINI_API_KEY` = API key Gemini của bạn
   - `SERVE_FRONTEND` = `true`
4. Tab **Settings → Networking → Generate Domain** để lấy link `https://...up.railway.app`.
