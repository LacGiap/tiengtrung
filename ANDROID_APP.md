# Cài app Android qua APK

QR trong website tải file cài `ChineseLearningAI.apk`; app không mở URL website làm màn hình chính. Giao diện frontend được đóng gói trong APK. App gọi backend ở máy tính qua Wi‑Fi để đăng nhập và đồng bộ dữ liệu.

## Tạo APK trên Windows

1. Cài Android Studio cùng Android SDK (API 36 trở lên); script dùng JDK 17+ đi kèm Android Studio.
2. Kết nối máy tính vào Wi‑Fi mà điện thoại sẽ dùng.
3. Chạy `build_android_app.bat` ở thư mục dự án. Lệnh tạo APK debug và chép vào `frontend/public/downloads/chinese-learning-ai.apk`.
4. Chạy `start_chinese_learning_ai.bat`. Cho phép Python/Uvicorn truy cập mạng Riêng nếu Windows Firewall hỏi.
5. Đăng nhập website trên máy tính, mở **Tải App** rồi quét QR bằng điện thoại Android. Mở APK đã tải và xác nhận cài đặt.

Địa chỉ Wi‑Fi của máy tính được đóng vào cấu hình app khi build. Nếu đổi Wi‑Fi hoặc IP máy tính, hãy build lại APK. Điện thoại cần cùng mạng Wi‑Fi và backend cần đang chạy để đăng nhập, đồng bộ, nghe/nói với dịch vụ AI.

APK debug phù hợp cài thử trực tiếp. Phát hành lên Google Play cần tạo và bảo quản khóa ký phát hành riêng; không dùng khóa debug cho bản phát hành.
