import { useEffect, useMemo, useState, type DragEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import TeacherAppLayout from "../components/TeacherAppLayout";
import TeacherCreateCourseModal from "../components/TeacherCreateCourseModal";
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
  const [searchQuery, setSearchQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [createCourseOpen, setCreateCourseOpen] = useState(false);

  useEffect(() => {
    let mounted = true;
    const loadCourses = async () => {
      try {
        const result = (await apiRequest("/teacher/courses")) as TeacherCourse[];
        if (!mounted) return;
        setCourses(result);
        const requested = result.find((course) => course.id === requestedCourseId);
        const preferred =
          result.find((course) => course.code === "HSK1_ED_2026") ||
          result.find((course) => course.code === "HSK1_NEW_3_0");
        setCourseId(requested?.id ?? preferred?.id ?? result[0]?.id ?? null);
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Không tải được khóa học.");
      } finally {
        if (mounted) setLoadingCourses(false);
      }
    };
    void loadCourses();
    return () => {
      mounted = false;
    };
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
      .then((items) => {
        if (mounted) setMaterials(items as TeacherMaterial[]);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : "Không tải được tài liệu.");
      })
      .finally(() => {
        if (mounted) setLoadingMaterials(false);
      });
    return () => {
      mounted = false;
    };
  }, [courseId]);

  const selectPdfFile = (picked: File | null) => {
    setError("");
    setMessage("");
    if (!picked) {
      setFile(null);
      return;
    }
    if (!picked.name.toLowerCase().endsWith(".pdf")) {
      setError("Vui lòng chọn tệp định dạng PDF (.pdf).");
      return;
    }
    if (picked.size > MAX_PDF_BYTES) {
      setError("Tệp PDF vượt quá giới hạn tối đa 100 MB.");
      return;
    }
    setFile(picked);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (busy || courseId === null) return;
    const dropped = event.dataTransfer.files?.[0] ?? null;
    selectPdfFile(dropped);
  };

  const upload = async () => {
    if (courseId === null || !file || busy) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const token = localStorage.getItem("access_token");
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(`${API_URL}/teacher/courses/${courseId}/materials`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body,
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(getApiError(result, `Tải PDF thất bại (HTTP ${response.status}).`));
      }
      setMessage("Đã lưu giáo trình PDF vào kho học liệu. Bạn có thể trích xuất trang hoặc đối chiếu ngay bên phải.");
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
      window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    } catch (err) {
      viewer.close();
      setError(err instanceof Error ? err.message : "Không xem được PDF.");
    }
  };

  const currentCourse = courses.find((course) => course.id === courseId);
  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) => m.original_filename.toLowerCase().includes(q));
  }, [materials, searchQuery]);

  const totalPages = useMemo(
    () => materials.reduce((acc, m) => acc + (m.page_count || 0), 0),
    [materials]
  );

  return (
    <TeacherAppLayout>
      <div className="tm-page">
        {/* Clean Teacher Center Hero Header */}
        <header className="tm-hero">
          <div>
            <span className="tm-kicker">TRUNG TÂM GIẢNG VIÊN · KHO HỌC LIỆU</span>
            <h1>Quản lý học liệu &amp; Giáo trình PDF</h1>
            <p>
              Lưu trữ giáo trình PDF gốc theo từng khóa học, xem đối chiếu trực tiếp và chọn trang trích xuất thông minh bằng AI.
            </p>
          </div>
          <div className="tm-hero-actions">
            <button
              type="button"
              className="tm-btn tm-btn-primary"
              onClick={() => setCreateCourseOpen(true)}
            >
              + Tạo khóa học / Chủ đề mới
            </button>
            <button
              type="button"
              className="tm-btn tm-btn-outline"
              onClick={() => navigate("/teacher/lessons")}
            >
              ← Danh sách bài học
            </button>
          </div>
        </header>

        {/* Compact KPI Strip */}
        <section className="tm-stats-row" aria-label="Thống kê học liệu">
          <div className="tm-stat-card">
            <span>Khóa học trong hệ thống</span>
            <strong>{courses.length}</strong>
          </div>
          <div className="tm-stat-card">
            <span>Tệp PDF của khóa đang chọn</span>
            <strong>{materials.length}</strong>
          </div>
          <div className="tm-stat-card">
            <span>Tổng số trang PDF</span>
            <strong>{totalPages}</strong>
          </div>
        </section>

        {message && (
          <div className="tm-alert tm-alert-ok" role="status">
            <span>✓ {message}</span>
            <button type="button" onClick={() => setMessage("")}>×</button>
          </div>
        )}
        {error && (
          <div className="tm-alert tm-alert-err" role="alert">
            <span>⚠️ {error}</span>
            <button type="button" onClick={() => setError("")}>×</button>
          </div>
        )}

        {/* Two-Column Clean Workspace: Upload Left + Library Right */}
        <section className="tm-workspace">
          {/* LEFT: Course Selector + Drag & Drop PDF Uploader */}
          <div className="tm-card tm-upload-card">
            <div className="tm-card-head">
              <h2>1. Chọn khóa học &amp; Tải PDF</h2>
            </div>

            <div className="tm-field">
              <label htmlFor="teacher-course-select">Khóa học nhận tài liệu</label>
              <select
                id="teacher-course-select"
                className="tm-select"
                value={courseId ?? ""}
                disabled={loadingCourses || busy}
                onChange={(event) => {
                  setCourseId(Number(event.target.value));
                  setFile(null);
                  setMessage("");
                  setSearchQuery("");
                }}
              >
                {courses.length === 0 && <option value="">Chưa có khóa học</option>}
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title} ({course.code}) {course.is_active ? "" : "· Nháp"}
                  </option>
                ))}
              </select>

              {currentCourse && (
                <div className="tm-course-meta">
                  <span className="tm-meta-chip">{currentCourse.code}</span>
                  <span className="tm-meta-chip">{currentCourse.level}</span>
                  <span className={`tm-meta-chip ${currentCourse.is_active ? "is-live" : ""}`}>
                    {currentCourse.is_active ? "Đang hoạt động" : "Chưa kích hoạt"}
                  </span>
                </div>
              )}
            </div>

            <label
              htmlFor="teacher-pdf-input"
              className={`tm-dropzone ${dragActive ? "is-drag" : ""} ${file ? "has-file" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
            >
              <input
                id="teacher-pdf-input"
                type="file"
                accept=".pdf,application/pdf"
                disabled={busy || courseId === null}
                onChange={(event) => selectPdfFile(event.target.files?.[0] ?? null)}
              />
              <span className="tm-drop-icon" aria-hidden="true">
                {file ? "📑" : "📤"}
              </span>
              <strong>
                {file ? file.name : "Kéo thả tệp PDF vào đây hoặc bấm để chọn"}
              </strong>
              <small>
                {file
                  ? `Dung lượng: ${(file.size / 1024 / 1024).toFixed(2)} MB · Sẵn sàng tải lên`
                  : "Hỗ trợ định dạng .pdf · Dung lượng tối đa 100 MB"}
              </small>
            </label>

            <div className="tm-upload-actions">
              <button
                type="button"
                className="tm-btn tm-btn-primary"
                disabled={!file || courseId === null || busy}
                onClick={() => void upload()}
              >
                {busy ? "Đang tải & đếm trang PDF..." : "Tải PDF vào kho học liệu"}
              </button>
              {file && !busy && (
                <button
                  type="button"
                  className="tm-btn tm-btn-ghost"
                  onClick={() => selectPdfFile(null)}
                >
                  Bỏ chọn
                </button>
              )}
            </div>

            <p className="tm-hint-note">
              💡 Tải PDF lên kho chỉ dùng để lưu trữ &amp; trích xuất bản nháp — học viên sẽ không thấy cho đến khi Giảng viên duyệt xuất bản bài học.
            </p>
          </div>

          {/* RIGHT: Uploaded PDF Materials List */}
          <div className="tm-card tm-library-card">
            <div className="tm-card-head tm-card-head-row">
              <div>
                <h2>2. Giáo trình đã lưu ({filteredMaterials.length})</h2>
                <small>
                  {currentCourse ? currentCourse.title : "Chọn khóa học để xem học liệu"}
                </small>
              </div>
              {materials.length > 0 && (
                <input
                  type="search"
                  className="tm-search"
                  placeholder="Tìm tên file PDF..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              )}
            </div>

            {loadingMaterials ? (
              <div className="tm-empty-state">Đang tải danh sách giáo trình...</div>
            ) : filteredMaterials.length === 0 ? (
              <div className="tm-empty-state">
                <span className="tm-empty-icon" aria-hidden="true">📂</span>
                <strong>
                  {materials.length === 0
                    ? "Khóa học này chưa có giáo trình PDF nào"
                    : "Không tìm thấy tệp PDF phù hợp"}
                </strong>
                <p>
                  {materials.length === 0
                    ? "Hãy chọn file PDF ở khung bên trái để tải lên và bắt đầu trích xuất bài học."
                    : "Thử nhập lại từ khóa tên tệp khác."}
                </p>
              </div>
            ) : (
              <div className="tm-file-list">
                {filteredMaterials.map((material) => (
                  <article className="tm-file-card" key={material.id}>
                    <div className="tm-file-info">
                      <span className="tm-pdf-badge">PDF</span>
                      <div className="tm-file-text">
                        <strong>{material.original_filename}</strong>
                        <div className="tm-file-meta">
                          <span>{material.page_count} trang</span>
                          <span>·</span>
                          <span>{(material.size_bytes / 1024 / 1024).toFixed(1)} MB</span>
                          <span>·</span>
                          <span>
                            {material.created_at
                              ? new Date(material.created_at).toLocaleDateString("vi-VN")
                              : "—"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="tm-file-actions">
                      <button
                        type="button"
                        className="tm-act-primary"
                        onClick={() => navigate(`/teacher/materials/${material.id}/smart`)}
                      >
                        ✨ Trích xuất AI
                      </button>
                      <button
                        type="button"
                        className="tm-act-soft"
                        onClick={() =>
                          navigate(`/teacher/materials/${material.id}/extract`, {
                            state: { lessonId: requestedLessonId },
                          })
                        }
                      >
                        📑 Chọn trang
                      </button>
                      <button
                        type="button"
                        className="tm-act-outline"
                        onClick={() => void preview(material)}
                      >
                        👁️ Xem PDF
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        <TeacherCreateCourseModal
          open={createCourseOpen}
          onClose={() => setCreateCourseOpen(false)}
          onCreated={(created) => {
            setCourses((prev) => [...prev, created]);
            setCourseId(created.id);
            setMessage(`Đã tạo khóa học "${created.title}" (${created.code}). Bạn có thể tải PDF giáo trình lên ngay bây giờ!`);
          }}
        />
      </div>
    </TeacherAppLayout>
  );
}
