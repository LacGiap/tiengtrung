# ChineseLearningAI V5 — Tích hợp học liệu mới vào Teacher Center

## Vì sao vẫn hiện 20–21 bài cũ?

V3/V4 chỉ thêm thư viện JSON + trang `/library`, chưa nhập nội dung vào PostgreSQL. Trang `/teacher/lessons` luôn đọc API `/teacher/lessons` từ backend, không tự đọc dữ liệu JSON của frontend. Trang `/roadmap` đọc khóa học `HSK1_NEW_3_0` và chỉ hiện bài đã được xuất bản.

V5 cập nhật cả backend và frontend. Teacher Center có nút **Nhập 45 bài học nháp** và bộ lọc khóa học.

## Chuẩn bị — rất quan trọng

- Sao lưu thư mục dự án và database PostgreSQL trước khi cập nhật.
- Xác định thư mục dự án **đang chạy**, ví dụ `D:\Tài_lịu_học_tập\doantotnghiep\ChineseLearningAI` (đường dẫn thực tế có thể khác).
- **Không** dùng launcher cũ trước đây: bản gốc có hai đường dẫn `D:\ChineseLearningAI` viết cứng. V5 kèm launcher mới nhận đường dẫn theo vị trí đặt file; chỉ chạy khi `backend\.venv` tồn tại.
- Đóng các terminal Vite và FastAPI cũ trước khi khởi động lại, tránh hai bản mã nguồn khác nhau chiếm các cổng 5173/8000.
- Database được backend đang chạy chọn từ `backend\.env`. Không gửi `.env` chứa mật khẩu/API key vào chat.

## Cài đặt V5 (dùng PowerShell ngay ở thư mục doantotnghiep)

1. Chép file `ChineseLearningAI_V5_GIAO_VIEN_NHAP_HOC_LIEU.zip` vào thư mục **cha** của dự án (chứa thư mục `ChineseLearningAI`).
2. Mở PowerShell tại thư mục cha. Chạy:

```powershell
Expand-Archive -Path '.\ChineseLearningAI_V5_GIAO_VIEN_NHAP_HOC_LIEU.zip' -DestinationPath '.' -Force
```

3. Kiểm tra tập tin V5 đã vào đúng thư mục:

```powershell
Test-Path '.\ChineseLearningAI\backend\app\routers\teacher_library_import.py'
Test-Path '.\ChineseLearningAI\backend\data\editorial_hsk1_topics_v2.json'
Test-Path '.\ChineseLearningAI\frontend\src\pages\TeacherLessonsPage.tsx'
```

Cả ba cần trả về `True`.

4. Khởi động lại backend FastAPI **của thư mục vừa cập nhật**. Nếu có `backend\.venv`, có thể chạy:

```powershell
cd '.\ChineseLearningAI\backend'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Mở terminal thứ hai (thư mục cha tương tự) cho frontend:

```powershell
cd '.\ChineseLearningAI\frontend'
npm run build
npm run dev
```

Hoặc dùng launcher `ChineseLearningAI\start_chinese_learning_ai.bat` mới khi đã tắt các cửa sổ backend/frontend cũ và `backend\.venv` đã có. **Nếu venv không có trong bản sao dự án, dùng Python backend đã cấu hình sẵn; không tự copy dữ liệu nhạy cảm.**

5. Trên trình duyệt mở `http://localhost:5173/teacher/lessons`, đăng nhập tài khoản Teacher.
6. Nhấn **Nhập 45 bài học nháp** và đồng ý xác nhận. Hệ thống nhập một lần, bấm lại sẽ không tạo trùng. Trang tự chuyển bộ lọc sang **HSK 1 — Bộ học liệu tự biên soạn**.
7. Thử chọn các khóa chuyên đề trong dropdown để thấy 5 bài mỗi khóa. Nhấn **Xem chi tiết** để xem từ vựng, ngữ pháp, hội thoại và trắc nghiệm.

## Kết quả dự kiến của lần nhập đầu tiên

- **7 khóa học nháp mới**: 1 khóa HSK 1 tự biên soạn + 6 khóa chuyên đề
- **45 bài học nháp**: 15 chặng HSK 1 + 30 bài chủ đề
- **450 mục từ**: 300 HSK 1 + 150 mục từ xuất hiện trong bài chủ đề
- **450 câu trắc nghiệm**: 300 HSK 1 + 150 chủ đề
- **30 điểm ngữ pháp**, **120 phần hội thoại/bài đọc**, **180 dòng nội dung**
- **120 hoạt động mở** (dịch và nghe) được giữ trong JSON để xử lý sau, không ép vào cơ chế chấm trắc nghiệm
- Bài học/khóa cũ và kết quả học viên **không bị thay đổi**.

Số thực tế có thể thấp hơn ở lần nhập tiếp theo do các bài mới đã có sẽ được bỏ qua.

## Phân biệt hai lộ trình HSK 1

- `HSK1_NEW_3_0`: dữ liệu NEW HSK 1 theo giáo trình gốc, có quy trình Teacher kiểm duyệt và xuất bản riêng. **V5 không ghi vào khóa này**, không tự mở khóa bài đang chờ duyệt.
- `HSK1_ED_2026`: tài liệu tự biên soạn 15 chặng từ bộ dữ liệu V2. Đây là một nguồn học nháp khác, không được tự nhận là bài tương ứng với 15 bài của giáo trình gốc.

**Không nhầm 30 bài tự biên soạn gộp thành 15 chặng với 15 bài trong PDF giáo trình.** Những bài còn thiếu Pinyin, tài liệu nguồn, minh chứng kiểm duyệt và audio chưa thể xuất bản qua quy trình hiện tại.

## Nếu trang Giáo viên vẫn chưa thay đổi

- Đảm bảo `http://127.0.0.1:8000/docs` có hai API mới: `GET /teacher/editorial-library-preview` và `POST /teacher/editorial-library-import`.
- Nếu thiếu, backend vẫn đang chạy **bản cũ** hoặc chưa restart.
- Nếu nút nhập báo lỗi 403, tài khoản phải có quyền Teacher.
- Nếu backend lỗi kết nối DB, kiểm tra cấu hình `.env` của backend và PostgreSQL; đừng gửi khóa bí mật trong ảnh.
- Nếu frontend không cập nhật, dùng `Ctrl + Shift + R` để tải lại trang, xác nhận Vite từ đúng thư mục và cổng 5173.

## Thử nhập trực tiếp bằng CLI (tùy chọn)

Khi API bị chặn nhưng backend đã cấu hình DB đúng:

```powershell
cd '.\ChineseLearningAI\backend'
.\.venv\Scripts\python.exe scripts\import_editorial_library.py
.\.venv\Scripts\python.exe scripts\import_editorial_library.py --apply
```

Lệnh đầu chỉ kiểm tra dữ liệu, không ghi database; lệnh thứ hai mới nhập bản nháp.
