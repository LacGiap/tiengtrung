# ChineseLearningAI V6 — Xóa bản nháp, trích xuất bài học, kiểm duyệt & xuất bản

Bản vá **cho đúng dự án đang chạy ở `D:\ChineseLearningAI`**, dựa trên mã nguồn V5. Không phải một dự án mới.

## Đã bổ sung

- Trang **Giáo viên → Quản lý bài học**: cạnh **Xem chi tiết** có **Xóa bài học**. Phải nhập `XOA` để xác nhận. Server từ chối xóa bài **đã xuất bản**, đã có **lịch sử xuất bản**, **tiến độ học**, **kết quả nghe/quiz/ôn từ**, hoặc đã gắn **bản trích xuất/nhập PDF**. Nếu được xóa, nội dung thuộc bản nháp đó cũng bị xóa **vĩnh viễn**. Đây **không phải thùng rác**.
- Cuối trang danh sách có **Trích xuất bài học & kiểm duyệt xuất bản**. Chọn một bài từ khóa đang lọc để **xuất JSON** phục vụ đối chiếu, **chọn PDF & trang trích xuất** (bài theo giáo trình) hoặc vào **Kiểm tra & xuất bản**.
- Trang **Chi tiết bài**: sửa từng dòng hội thoại/bài đọc, gồm **chữ Hán, Pinyin, nghĩa Việt, tên nhân vật**, trước khi Teacher duyệt. Không có AI tự điền Pinyin thiếu.
- Bảng **Kiểm tra & xuất bản** phân biệt **giáo trình PDF** và **bài tự biên soạn** theo mã khóa học + loại dữ liệu nguồn: 15 chặng HSK 1 tự biên soạn và 30 bài thuộc 6 chủ đề **không bị yêu cầu phải có PDF**. Mọi bài vẫn phải có nội dung đủ yêu cầu và Teacher xác nhận thủ công.
- Bài đọc cũng phải có **Pinyin hợp lệ**. Các bài chuyên đề hiện có **0 điểm ngữ pháp**, do đó Teacher **phải thêm ngữ pháp** để đạt kiểm tra (nếu muốn xuất bản theo chuẩn hiện tại). Không tự động bật khóa học.

## Quan trọng: sao lưu trước khi làm

Sao lưu mã nguồn `D:\ChineseLearningAI` và PostgreSQL. Dự án này có 2 terminal độc lập:

- **Frontend:** PowerShell **bên trong VS Code**, thư mục `D:\ChineseLearningAI\frontend`, chạy `npm run dev`.
- **Backend:** PowerShell **riêng bên ngoài**, thư mục `D:\ChineseLearningAI\backend`, chạy `\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000`.

**Đừng** chép ZIP vào nhầm bản `D:\Tài_liệu_học_tập\doantotnghiep\ChineseLearningAI`. Tạm dừng cả frontend và backend bằng `Ctrl+C` trước khi giải nén.

## Cài bản cập nhật V6

1. Tải `ChineseLearningAI_V6_PATCH_XOA_TRICH_XUAT_XUAT_BAN.zip` và **di chuyển** file ZIP ra thẳng `D:\` (cùng cấp với thư mục `D:\ChineseLearningAI`).
2. Mở terminal trong VS Code và chạy:

```powershell
Test-Path 'D:\ChineseLearningAI_V6_PATCH_XOA_TRICH_XUAT_XUAT_BAN.zip'
```

Kết quả phải là `True`. Sau khi đã sao lưu, giải nén:

```powershell
Expand-Archive -LiteralPath 'D:\ChineseLearningAI_V6_PATCH_XOA_TRICH_XUAT_XUAT_BAN.zip' -DestinationPath 'D:\' -Force
```

**Không** giải nén vào `D:\ChineseLearningAI` vì ZIP đã có sẵn thư mục `ChineseLearningAI` ở cấp trên cùng. Không xóa `.env`, `.venv`, `node_modules`, PostgreSQL hay các thư mục hiện có.

3. Kiểm tra bản cập nhật đã vào đúng dự án:

```powershell
Select-String -Path 'D:\ChineseLearningAI\frontend\src\pages\TeacherLessonsPage.tsx' -Pattern 'Xóa bài học'
Select-String -Path 'D:\ChineseLearningAI\backend\app\routers\teacher_publication.py' -Pattern 'review_mode'
```

Cả hai lệnh phải in ra dòng mã nguồn tương ứng.

## Chạy lại 2 terminal

**PowerShell riêng – BACKEND:**

```powershell
cd D:\ChineseLearningAI\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**PowerShell trong VS Code – FRONTEND:**

```powershell
cd D:\ChineseLearningAI\frontend
npm run build
npm run dev
```

Nếu `npm run build` báo lỗi, chụp toàn bộ thông báo; không cần cài lại `requirements.txt` hoặc chạy lại import 45 bài.

## Thử nghiệm trong website

- Vào `http://localhost:5173/teacher/lessons` và bấm `Ctrl+Shift+R`.
- Bên cạnh **Xem chi tiết** sẽ có **Xóa bài học**. Hãy thử với một bài **nháp thử nghiệm** không có học viên; **không xóa 45 bài thật nếu còn cần**.
- Kéo xuống **cuối trang** → chọn bài → nút **Trích xuất nội dung bài (JSON)** để tải nội dung. Với bài giáo trình PDF sẽ xuất hiện thêm **Chọn PDF & trang trích xuất**, và đúng khóa học sẽ được chọn sẵn ở trang Quản lý giáo trình.
- Với 45 bài tự biên soạn, bấm **Kiểm tra & xuất bản bài học**. Nếu bảng kiểm tra báo thiếu Pinyin, trở lại **Xem chi tiết** → **Sửa / thêm Pinyin** cho từng dòng. Nếu báo thiếu ngữ pháp, dùng **+ Thêm ngữ pháp** trong chi tiết bài.
- Chỉ Teacher mới có thể đánh dấu đủ điều kiện và xuất bản; việc bấm nút trích xuất JSON **không** xuất bản bài.

## Kiểm tra đã thực hiện ở môi trường thử nghiệm

- Python/SQLAlchemy với cơ sở dữ liệu SQLite mô phỏng: nhập đủ 45 bài, 450 mục từ, 450 câu quiz; bảo vệ bài đã xuất bản; bảo vệ bài có lịch sử học viên; xóa nháp an toàn; nhập lại bài vừa xóa; xác định nguồn tự biên soạn và chặn bài còn thiếu Pinyin.
- Đã kiểm tra cú pháp TSX của các file frontend cập nhật.
- **Chưa chạy được build Vite đầy đủ** trong môi trường thử nghiệm vì không tải được dependencies từ cache npm. Cần chạy `npm run build` trên Windows của cậu; chưa kiểm tra trực tiếp PostgreSQL thật của cậu.

**Lưu ý chất lượng học liệu:** 45 bài là bản tự biên soạn, chưa được kiểm duyệt. Việc pass các quy tắc kỹ thuật không bảo đảm Pinyin, nghĩa hay câu đọc đúng về mặt ngôn ngữ; Teacher cần rà soát toàn bộ nội dung trước khi xuất bản. Giáo trình PDF cũ vẫn dùng quy trình trích xuất/nhập/duyệt cũ.
