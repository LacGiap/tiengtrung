import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { API_URL, apiRequest } from "../services/api";
import "./TeacherMaterialsPage.css";

type TeacherCourse = {
  id: number;
  code: string;
  title: string;
  level: string;
  total_lessons: number;
  is_active: boolean;
};

type TeacherMaterial = {
  id: number;
  course_id: number;
  original_filename: string;
  size_bytes: number;
  page_count: number;
  sha256: string;
  created_at: string;
};

const MAX_PDF_BYTES = 100 * 1024 * 1024;

function getApiError(value: unknown, fallback: string): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "detail" in value &&
    typeof value.detail === "string"
  ) {
    return value.detail;
  }
  return fallback;
}

export default function TeacherMaterialsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as { courseId?: number; lessonId?: number } | null;
  const requestedCourseId = routeState?.courseId;
  const requestedLessonId = routeState?.lessonId;
  const [courses, setCourses] = useState<TeacherCourse[]>([]);
  const [courseId, setCourseId] = useState<number | null>(null);
  const [materials, setMaterials] = useState<TeacherMaterial[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    const loadCourses = async () => {
      try {
        const result = (await apiRequest("/teacher/courses")) as TeacherCourse[];
        if (!mounted) return;
        setCourses(result);
        const requested = result.find(course => course.id === requestedCourseId);
        const preferred = result.find((course) => course.code === "HSK1_NEW_3_0");
        setCourseId(requested?.id ?? preferred?.id ?? result[0]?.id ?? null);
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Không tải được khóa học.");
      } finally {
        if (mounted) setLoadingCourses(false);
      }
    };
    void loadCourses();
    return () => { mounted = false; };
  }, [requestedCourseId]);

  useEffect(() => {
    if (courseId === null) {
      setMaterials([]);
      return;
    }
    let mounted = true;
    setLoadingMaterials(true);
    setError("");
    void apiRequest(`/teacher/courses/${courseId}/materials`)
      .then((items) => { if (mounted) setMaterials(items as TeacherMaterial[]); })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : "Không tải được tài liệu.");
      })
      .finally(() => { if (mounted) setLoadingMaterials(false); });
    return () => { mounted = false; };
  }, [courseId]);

  const upload = async () => {
    if (courseId === null || !file || busy) return;
    setError("");
    setMessage("");
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Vui lòng chọn tệp PDF.");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setError("PDF vượt quá giới hạn 100 MB.");
      return;
    }

    setBusy(true);
    try {
      const token = localStorage.getItem("access_token");
      const body = new FormData();
      body.append("file", file);
      // Do NOT use apiRequest: it forces JSON Content-Type and breaks FormData.
      const response = await fetch(`${API_URL}/teacher/courses/${courseId}/materials`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body,
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(getApiError(result, `Tải PDF thất bại (HTTP ${response.status}).`));
      }
      setMessage("Đã tải PDF gốc thành công. Nội dung CHƯA được trích xuất hoặc xuất bản.");
      setFile(null);
      const input = document.getElementById("teacher-pdf-input") as HTMLInputElement | null;
      if (input) input.value = "";
      const items = (await apiRequest(`/teacher/courses/${courseId}/materials`)) as TeacherMaterial[];
      setMaterials(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải lên PDF.");
    } finally {
      setBusy(false);
    }
  };

  const preview = async (material: TeacherMaterial) => {
    setError("");
    // Open synchronously to avoid popup blockers after the async fetch.
    const viewer = window.open("", "_blank");
    if (!viewer) {
      setError("Trình duyệt chặn cửa sổ mới. Hãy cho phép popup rồi thử lại.");
      return;
    }
    try {
      const token = localStorage.getItem("access_token");
      const response = await fetch(`${API_URL}/teacher/materials/${material.id}/file`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        throw new Error(getApiError(data, "Không tải được PDF để xem."));
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      viewer.location.href = url;
      // Revoke later; the PDF viewer needs time to load the blob.
      window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    } catch (err) {
      viewer.close();
      setError(err instanceof Error ? err.message : "Không xem được PDF.");
    }
  };

  const currentCourse = courses.find((course) => course.id === courseId);

  return (
    <main className="teacher-materials">
      <header className="teacher-materials-header">
        <div>
          <p className="teacher-materials-kicker">TEACHER CENTER / HỌC LIỆU</p>
          <h1>Quản lý giáo trình</h1>
          <p>Tải PDF gốc để đối chiếu nội dung. Chỉ Teacher mới xem và quản lý được tài liệu.</p>
        </div>
        <button type="button" className="teacher-materials-back" onClick={() => navigate("/teacher/lessons")}>
          ← Quản lý bài học
        </button>
      </header>

      <section className="teacher-materials-panel">
        <label htmlFor="teacher-course-select">Khóa học nhận giáo trình</label>
        <select
          id="teacher-course-select"
          value={courseId ?? ""}
          disabled={loadingCourses || busy}
          onChange={(event) => {
            setCourseId(Number(event.target.value));
            setFile(null);
            setMessage("");
          }}
        >
          {courses.length === 0 && <option value="">Chưa có khóa học</option>}
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title} — {course.code} {course.is_active ? "" : "(Chưa kích hoạt)"}
            </option>
          ))}
        </select>
        {currentCourse && (
          <p className="teacher-materials-description">
            Khóa học: {currentCourse.code} · {currentCourse.total_lessons} bài · {currentCourse.is_active ? "Đang hoạt động" : "Chưa kích hoạt"}
          </p>
        )}
      </section>

      <section className="teacher-materials-panel">
        <h2>Tải nguyên cuốn PDF</h2>
        <p>Giới hạn 100 MB. Hệ thống sẽ kiểm tra tệp PDF, đếm trang và lưu bản gốc vào kho riêng của backend.</p>
        <label htmlFor="teacher-pdf-input">Chọn giáo trình PDF</label>
        <input
          id="teacher-pdf-input"
          type="file"
          accept=".pdf,application/pdf"
          disabled={busy || courseId === null}
          onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(""); }}
        />
        {file && <p className="teacher-materials-description">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>}
        <button type="button" className="teacher-materials-primary" disabled={!file || courseId === null || busy} onClick={() => void upload()}>
          {busy ? "Đang tải và kiểm tra PDF..." : "Tải PDF vào kho giáo trình"}
        </button>
        <p className="teacher-materials-notice">
          Tải lên KHÔNG đồng nghĩa xuất bản. Bước tiếp theo Teacher sẽ chọn trang, kiểm tra bản nháp và tự duyệt bài học.
        </p>
      </section>

      {message && <p className="teacher-materials-success" role="status">{message}</p>}
      {error && <p className="teacher-materials-error" role="alert">{error}</p>}

      <section className="teacher-materials-panel">
        <h2>Tài liệu đã tải lên</h2>
        {loadingMaterials ? (
          <p>Đang tải danh sách...</p>
        ) : materials.length === 0 ? (
          <p>Khóa học này chưa có PDF giáo trình.</p>
        ) : (
          <div className="teacher-materials-list">
            {materials.map((material) => (
              <article className="teacher-materials-item" key={material.id}>
                <div>
                  <strong>{material.original_filename}</strong>
                  <p>{material.page_count} trang · {(material.size_bytes / 1024 / 1024).toFixed(1)} MB</p>
                  <small>Đã lưu: {material.created_at ? new Date(material.created_at).toLocaleString("vi-VN") : "—"}</small>
                </div>
                <div className="teacher-materials-item-actions">
                  <button type="button" title="Trích xuất trang bất kỳ" onClick={() => navigate(`/teacher/materials/${material.id}/smart`)}>Trích xuất thông minh</button>
                  
                  <button type="button" onClick={() => void preview(material)}>Xem PDF gốc</button>
                  <button type="button" onClick={() => navigate(`/teacher/materials/${material.id}/extract`, { state: { lessonId: requestedLessonId } })}>
                    Chọn trang &amp; trích xuất
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
