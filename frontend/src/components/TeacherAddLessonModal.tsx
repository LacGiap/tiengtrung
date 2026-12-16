import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { API_URL, apiRequest } from "../services/api";
import type { TeacherLessonSummary } from "./TeacherAppLayout";
import TeacherCreateCourseModal from "./TeacherCreateCourseModal";

type TeacherCourse = {
  id: number;
  code: string;
  title: string;
  level: string;
  total_lessons: number;
  is_active: boolean;
};

type UploadedMaterial = {
  id: number;
  course_id: number;
  original_filename: string;
  size_bytes: number;
  page_count: number;
  created_at: string;
};

type Props = {
  open: boolean;
  initialMode?: "manual" | "pdf";
  onClose: () => void;
  onCreated?: (lesson: TeacherLessonSummary) => void;
};

const MAX_PDF_BYTES = 100 * 1024 * 1024;

export default function TeacherAddLessonModal({
  open,
  initialMode = "manual",
  onClose,
  onCreated,
}: Props) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"manual" | "pdf">(initialMode);
  const [courses, setCourses] = useState<TeacherCourse[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [courseId, setCourseId] = useState<number | null>(null);

  // Manual creation fields
  const [lessonNumber, setLessonNumber] = useState("");
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [estimatedMinutes, setEstimatedMinutes] = useState("20");
  const [openEditorAfter, setOpenEditorAfter] = useState(true);
  const [creating, setCreating] = useState(false);

  // PDF upload fields
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [existingMaterials, setExistingMaterials] = useState<UploadedMaterial[]>([]);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadedMaterial, setUploadedMaterial] = useState<UploadedMaterial | null>(null);
  const [pdfFlow, setPdfFlow] = useState<"smart" | "extract">("smart");

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [createCourseOpen, setCreateCourseOpen] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, open]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setError("");
    setSuccessMsg("");
    setLoadingCourses(true);
    apiRequest("/teacher/courses")
      .then((res) => {
        if (!live) return;
        const list = Array.isArray(res) ? (res as TeacherCourse[]) : [];
        setCourses(list);
        const preferred =
          list.find((c) => c.code === "HSK1_ED_2026") ??
          list.find((c) => c.code === "HSK1_NEW_3_0") ??
          list[0];
        if (preferred) setCourseId(preferred.id);
      })
      .catch((err) => {
        if (live) setError(err instanceof Error ? err.message : "Không tải được danh sách khóa học.");
      })
      .finally(() => {
        if (live) setLoadingCourses(false);
      });
    return () => {
      live = false;
    };
  }, [open]);

  // Load existing PDFs of the selected course when in PDF mode
  useEffect(() => {
    if (!open || mode !== "pdf" || !courseId) return;
    let live = true;
    apiRequest(`/teacher/courses/${courseId}/materials`)
      .then((res) => {
        if (live && Array.isArray(res)) setExistingMaterials(res as UploadedMaterial[]);
      })
      .catch(() => {
        if (live) setExistingMaterials([]);
      });
    return () => {
      live = false;
    };
  }, [open, mode, courseId]);

  if (!open) return null;

  async function handleManualSubmit(event: FormEvent) {
    event.preventDefault();
    if (!courseId || !title.trim() || creating) return;
    setCreating(true);
    setError("");
    setSuccessMsg("");
    try {
      const payload: Record<string, unknown> = {
        course_id: courseId,
        title: title.trim(),
        objective: objective.trim() || null,
        estimated_minutes: Number(estimatedMinutes) || 20,
      };
      if (lessonNumber.trim()) {
        payload.lesson_number = Number(lessonNumber);
      }

      const res = (await apiRequest("/teacher/lessons", {
        method: "POST",
        body: JSON.stringify(payload),
      })) as { message: string; lesson: TeacherLessonSummary };

      setSuccessMsg(res.message);
      window.dispatchEvent(new Event("clai:notifications-refresh"));
      onCreated?.(res.lesson);
      setTitle("");
      setObjective("");
      setLessonNumber("");

      if (openEditorAfter) {
        onClose();
        navigate(`/teacher/lessons/${res.lesson.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo bài học mới.");
    } finally {
      setCreating(false);
    }
  }

  async function handlePdfUpload(event: FormEvent) {
    event.preventDefault();
    if (!courseId || !pdfFile || uploadingPdf) return;
    setError("");
    setSuccessMsg("");

    if (!pdfFile.name.toLowerCase().endsWith(".pdf")) {
      setError("Vui lòng chọn tệp có định dạng .pdf.");
      return;
    }
    if (pdfFile.size > MAX_PDF_BYTES) {
      setError("Tệp PDF vượt quá giới hạn 100 MB.");
      return;
    }

    setUploadingPdf(true);
    try {
      const token = localStorage.getItem("access_token");
      const formData = new FormData();
      formData.append("file", pdfFile);

      const response = await fetch(`${API_URL}/teacher/courses/${courseId}/materials`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = data && typeof data.detail === "string" ? data.detail : `Tải PDF thất bại (HTTP ${response.status}).`;
        throw new Error(detail);
      }
      const createdMat = data as UploadedMaterial;
      setUploadedMaterial(createdMat);
      setExistingMaterials((prev) => [createdMat, ...prev]);
      setPdfFile(null);
      setSuccessMsg(`Đã tải lên “${createdMat.original_filename}” (${createdMat.page_count} trang). Đang mở trình trích xuất bài học...`);

      onClose();
      if (pdfFlow === "smart") {
        navigate(`/teacher/materials/${createdMat.id}/smart`);
      } else {
        navigate(`/teacher/materials/${createdMat.id}/extract`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải tệp PDF lên.");
    } finally {
      setUploadingPdf(false);
    }
  }

  return (
    <div className="tla-modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="tla-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tla-add-lesson-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="tla-modal-header">
          <div>
            <span className="tla-modal-eyebrow">THÊM HỌC LIỆU MỚI · TEACHER STUDIO</span>
            <h2 id="tla-add-lesson-title">Thêm bài học mới vào khóa học</h2>
          </div>
          <button type="button" className="tla-modal-close" onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        </header>

        {/* Mode Switcher Tabs: Manual vs PDF Upload */}
        <div className="tla-modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "manual"}
            className={`tla-modal-tab ${mode === "manual" ? "is-active" : ""}`}
            onClick={() => {
              setMode("manual");
              setError("");
              setSuccessMsg("");
            }}
          >
            <span>✎</span>
            <div>
              <strong>Tạo bài học thủ công</strong>
              <small>Nhập tên bài, mục tiêu rồi thêm từ vựng &amp; bài khóa</small>
            </div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "pdf"}
            className={`tla-modal-tab ${mode === "pdf" ? "is-active" : ""}`}
            onClick={() => {
              setMode("pdf");
              setError("");
              setSuccessMsg("");
            }}
          >
            <span>📄</span>
            <div>
              <strong>Đẩy giáo trình PDF lên</strong>
              <small>Tải tệp PDF lên để AI tự động trích xuất thành bài học</small>
            </div>
          </button>
        </div>

        {error && (
          <div className="tla-modal-error" role="alert">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="tla-modal-success" role="status">
            {successMsg}
          </div>
        )}

        {mode === "manual" ? (
          <form className="tla-modal-form" onSubmit={handleManualSubmit}>
            <div className="tla-form-row">
              <label className="tla-form-field tla-field-grow">
                <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span>Khóa học / Chủ đề nhận bài mới *</span>
                  <button
                    type="button"
                    onClick={() => setCreateCourseOpen(true)}
                    style={{
                      border: 0,
                      background: "transparent",
                      color: "#c83e31",
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    + Tạo khóa / chủ đề mới
                  </button>
                </span>
                <select
                  value={courseId ?? ""}
                  disabled={loadingCourses || creating}
                  onChange={(e) => setCourseId(Number(e.target.value))}
                  required
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.code}) {c.is_active ? "· Đang mở" : "· Bản nháp"}
                    </option>
                  ))}
                </select>
              </label>

              <label className="tla-form-field tla-field-short">
                <span>Số thứ tự bài</span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={lessonNumber}
                  onChange={(e) => setLessonNumber(e.target.value)}
                  placeholder="Tự động (+1)"
                  disabled={creating}
                />
              </label>

              <label className="tla-form-field tla-field-short">
                <span>Thời lượng (phút)</span>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(e.target.value)}
                  disabled={creating}
                />
              </label>
            </div>

            <label className="tla-form-field">
              <span>Tiêu đề bài học *</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Giao tiếp tại quầy thanh toán / 买东西..."
                required
                disabled={creating}
              />
            </label>

            <label className="tla-form-field">
              <span>Mục tiêu bài học (Objective)</span>
              <textarea
                rows={3}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Mô tả ngắn kỹ năng học viên đạt được sau bài học này..."
                disabled={creating}
              />
            </label>

            <label className="tla-form-checkbox">
              <input
                type="checkbox"
                checked={openEditorAfter}
                onChange={(e) => setOpenEditorAfter(e.target.checked)}
              />
              <span>Mở ngay trang biên tập chi tiết (Từ vựng, Ngữ pháp, Hội thoại, Câu hỏi) sau khi tạo</span>
            </label>

            <div className="tla-modal-footer">
              <button type="button" className="tla-btn-ghost" onClick={onClose} disabled={creating}>
                Hủy
              </button>
              <button type="submit" className="tla-btn-primary" disabled={creating || !title.trim() || !courseId}>
                {creating ? "Đang tạo bài học..." : "+ Tạo bài học nháp"}
              </button>
            </div>
          </form>
        ) : (
          <form className="tla-modal-form" onSubmit={handlePdfUpload}>
            <label className="tla-form-field">
              <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span>Chọn khóa học / Chủ đề để gắn giáo trình PDF *</span>
                <button
                  type="button"
                  onClick={() => setCreateCourseOpen(true)}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: "#c83e31",
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  + Tạo khóa / chủ đề mới
                </button>
              </span>
              <select
                value={courseId ?? ""}
                disabled={loadingCourses || uploadingPdf}
                onChange={(e) => setCourseId(Number(e.target.value))}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.code})
                  </option>
                ))}
              </select>
            </label>

            <label className="tla-pdf-dropzone">
              <input
                type="file"
                accept=".pdf,application/pdf"
                disabled={uploadingPdf}
                onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
              />
              <span className="tla-pdf-icon">📄</span>
              <strong>
                {pdfFile
                  ? `${pdfFile.name} (${(pdfFile.size / 1024 / 1024).toFixed(1)} MB)`
                  : "Bấm để chọn tệp giáo trình PDF từ máy tính"}
              </strong>
              <small>Hỗ trợ PDF tối đa 100 MB · Hệ thống tự đếm số trang &amp; chuẩn bị cho AI trích xuất</small>
            </label>

            <div className="tla-pdf-flow-choice">
              <span>Chế độ xử lý sau khi đẩy PDF lên:</span>
              <div className="tla-pdf-flow-options">
                <label className={pdfFlow === "smart" ? "is-checked" : ""}>
                  <input
                    type="radio"
                    name="pdfFlow"
                    checked={pdfFlow === "smart"}
                    onChange={() => setPdfFlow("smart")}
                  />
                  <div>
                    <strong>✨ Trích xuất thông minh bằng AI (Smart PDF)</strong>
                    <small>Quét từng trang PDF, AI tự nhận diện từ vựng, bài khóa, ngữ pháp và ghép vào bài học</small>
                  </div>
                </label>

                <label className={pdfFlow === "extract" ? "is-checked" : ""}>
                  <input
                    type="radio"
                    name="pdfFlow"
                    checked={pdfFlow === "extract"}
                    onChange={() => setPdfFlow("extract")}
                  />
                  <div>
                    <strong>📑 Chọn khoảng trang thủ công</strong>
                    <small>Chỉ định trang bắt đầu – kết thúc của một bài học cụ thể trong cuốn PDF</small>
                  </div>
                </label>
              </div>
            </div>

            {existingMaterials.length > 0 && (
              <div className="tla-existing-pdfs">
                <span>Hoặc dùng lại PDF đã đẩy lên trong khóa học này ({existingMaterials.length} tệp):</span>
                <div className="tla-existing-pdf-list">
                  {existingMaterials.slice(0, 3).map((mat) => (
                    <div key={mat.id} className="tla-existing-pdf-row">
                      <div>
                        <strong>{mat.original_filename}</strong>
                        <small>{mat.page_count} trang · {(mat.size_bytes / 1024 / 1024).toFixed(1)} MB</small>
                      </div>
                      <div className="tla-existing-pdf-btns">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            navigate(`/teacher/materials/${mat.id}/smart`);
                          }}
                        >
                          AI Trích xuất →
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            navigate(`/teacher/materials/${mat.id}/extract`);
                          }}
                        >
                          Chọn trang
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {uploadedMaterial && (
              <p className="tla-modal-success">
                Đã lưu PDF #{uploadedMaterial.id}: {uploadedMaterial.original_filename}
              </p>
            )}

            <div className="tla-modal-footer">
              <button type="button" className="tla-btn-ghost" onClick={onClose} disabled={uploadingPdf}>
                Đóng
              </button>
              <button type="submit" className="tla-btn-primary" disabled={!pdfFile || !courseId || uploadingPdf}>
                {uploadingPdf ? "Đang tải PDF lên..." : "Đẩy PDF lên & Mở trình trích xuất →"}
              </button>
            </div>
          </form>
        )}
      </section>

      <TeacherCreateCourseModal
        open={createCourseOpen}
        onClose={() => setCreateCourseOpen(false)}
        onCreated={(created) => {
          setCourses((prev) => [...prev, created]);
          setCourseId(created.id);
          setSuccessMsg(`Đã tạo khóa học "${created.title}" (${created.code}) và chọn sẵn cho bạn!`);
        }}
      />
    </div>
  );
}
