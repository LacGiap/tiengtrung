import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import TeacherAppLayout, { TeacherLessonSearchSelect } from "../components/TeacherAppLayout";
import TeacherAddLessonModal from "../components/TeacherAddLessonModal";
import "./TeacherLessonsPage.css";

type TeacherLesson = {
  id: number;
  course_id: number;
  course_code?: string;
  course_title?: string;
  lesson_number: number;
  title: string;
  objective: string | null;
  is_published?: boolean;
};

type LessonDeletionReview = {
  lesson_id: number;
  lesson_number: number;
  title: string;
  course_title: string;
  is_published: boolean;
  has_pdf_history: boolean;
  has_publication_audit: boolean;
  student_record_counts: Record<string, number>;
  blockers: string[];
  can_delete: boolean;
  can_reset_and_delete: boolean;
  has_learning_data: boolean;
  is_editorial: boolean;
  preservation_note: string;
  review_token: string;
};

type LegacyCourseReview = {
  course_id: number;
  course_code: string;
  course_title: string;
  lesson_count: number;
  lessons: { id: number; number: number; title: string; has_learning_data: boolean }[];
  student_record_counts: Record<string, number>;
  has_learning_data: boolean;
  preservation_note: string;
  review_token: string;
};

type ImportStats = {
  courses_created: number;
  courses_existing: number;
  lessons_created: number;
  lessons_existing: number;
  words_created: number;
  questions_created: number;
  open_ended_not_imported: number;
};

type ImportResponse = { message: string; summary: ImportStats };

const preferredCourse = "HSK1_ED_2026";

export default function TeacherLessonsPage() {
  const navigate = useNavigate();
  const [lessons, setLessons] = useState<TeacherLesson[]>([]);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deletionReview, setDeletionReview] = useState<LessonDeletionReview | null>(null);
  const [deletionTarget, setDeletionTarget] = useState<TeacherLesson | null>(null);
  const [acceptStudentReset, setAcceptStudentReset] = useState(false);
  const [legacyReview, setLegacyReview] = useState<LegacyCourseReview | null>(null);
  const [legacyConfirmation, setLegacyConfirmation] = useState("");
  const [legacyAcceptStudentReset, setLegacyAcceptStudentReset] = useState(false);
  const [legacyLoading, setLegacyLoading] = useState(false);
  const [legacyError, setLegacyError] = useState("");
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionError, setDeletionError] = useState("");
  const [selectedLessonId, setSelectedLessonId] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalMode, setAddModalMode] = useState<"manual" | "pdf">("manual");
  const [togglingPublishId, setTogglingPublishId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const toggleLessonPublish = async (lesson: TeacherLesson) => {
    if (togglingPublishId !== null) return;
    setTogglingPublishId(lesson.id);
    setError("");
    setNotice("");
    try {
      const res = (await apiRequest(`/teacher/lessons/${lesson.id}/toggle-publish`, {
        method: "POST",
        body: JSON.stringify({ is_published: !lesson.is_published }),
      })) as { message: string; lesson_id: number; is_published: boolean };
      setLessons((prev) =>
        prev.map((item) =>
          item.id === lesson.id ? { ...item, is_published: res.is_published } : item
        )
      );
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái xuất bản.");
    } finally {
      setTogglingPublishId(null);
    }
  };

  const loadLessons = useCallback(async (selectEditorial = false) => {
    try {
      setLoading(true);
      setError("");
      const result = await apiRequest("/teacher/lessons") as TeacherLesson[];
      setLessons(result);
      if (selectEditorial && result.some(x => x.course_code === preferredCourse)) {
        setCourseFilter(preferredCourse);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách bài học.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadLessons(true); }, [loadLessons]);

  const courses = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of lessons) {
      const key = item.course_code || String(item.course_id);
      if (!map.has(key)) map.set(key, item.course_title || `Khóa ${item.course_id}`);
    }
    return Array.from(map).sort(([a], [b]) => {
      if (a === preferredCourse) return -1;
      if (b === preferredCourse) return 1;
      if (a.startsWith("CD_")) return -1;
      if (b.startsWith("CD_")) return 1;
      return a.localeCompare(b);
    });
  }, [lessons]);

  const filteredLessons = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase("vi");
    return lessons.filter(item => {
      const key = item.course_code || String(item.course_id);
      const statusMatch =
        statusFilter === "all" ||
        (statusFilter === "published" && Boolean(item.is_published)) ||
        (statusFilter === "draft" && !item.is_published);
      return statusMatch
        && (courseFilter === "all" || courseFilter === key)
        && (!keyword || `bài ${item.lesson_number} ${item.title} ${item.course_title || ""} ${item.objective || ""}`
          .toLocaleLowerCase("vi").includes(keyword));
    });
  }, [lessons, search, courseFilter, statusFilter]);

  const importLibrary = async () => {
    if (!window.confirm(
      "Nhập 15 chặng HSK 1 tự biên soạn và 30 bài chủ đề vào database dưới dạng NHÁP?\n\n" +
      "Các bài cũ được giữ nguyên. Không bài nào được tự động xuất bản."
    )) return;
    setImporting(true);
    setNotice("");
    setError("");
    try {
      const response = await apiRequest("/teacher/editorial-library-import", {
        method: "POST",
      }) as ImportResponse;
      const s = response.summary;
      setNotice(`Đã nhập ${s.lessons_created} bài nháp mới, ${s.words_created} mục từ, ` +
        `${s.questions_created} câu trắc nghiệm. ${s.lessons_existing} bài đã có được giữ nguyên. ` +
        "Các bài đọc/khóa còn thiếu Pinyin phải được Teacher kiểm duyệt trước khi xuất bản.");
      setSearch("");
      await loadLessons(true);
    } catch (err) {
      setError(`${err instanceof Error ? err.message : "Không thể nhập học liệu."} — Hãy kiểm tra backend V5 đang chạy đúng thư mục dự án, rồi thử lại.`);
    } finally {
      setImporting(false);
    }
  };

  const selectedLesson = filteredLessons.find(x => x.id === selectedLessonId) ?? filteredLessons[0];
  const isEditorialLesson = Boolean(selectedLesson?.course_code === "HSK1_ED_2026"
    || selectedLesson?.course_code?.startsWith("CD_"));

  const closeDeletionReview = () => {
    if (deletingId !== null) return;
    setDeletionReview(null);
    setDeletionTarget(null);
    setAcceptStudentReset(false);
    setDeletionError("");
  };

  const openDeletionReview = async (lesson: TeacherLesson) => {
    if (deletingId !== null || deletionLoading) return;
    setDeletionTarget(lesson);
    setDeletionReview(null);
    setDeletionError("");
    setAcceptStudentReset(false);
    setDeletionLoading(true);
    try {
      const result = await apiRequest(`/teacher/lessons/${lesson.id}/deletion-review`) as LessonDeletionReview;
      setDeletionReview(result);
    } catch (err) {
      setDeletionError(err instanceof Error ? err.message : "Không kiểm tra được bài học.");
    } finally {
      setDeletionLoading(false);
    }
  };

  const removeLesson = async () => {
    const review = deletionReview;
    if (!review || deletingId !== null) return;
    if (review.has_learning_data && !(review.can_reset_and_delete && acceptStudentReset)) return;
    const message = review.has_learning_data
      ? `XÓA VĨNH VIỄN Bài ${review.lesson_number}: ${review.title}?\n\n` +
        "Dữ liệu học viên thuộc bài này sẽ được đặt lại và không còn hiện trên website. " +
        "Phải có backup database trước khi làm.\n\nCác bài học khác vẫn được giữ nguyên."
      : `Xóa Bài ${review.lesson_number}: ${review.title} khỏi khóa học?\n\nHành động này không có nút hoàn tác.`;
    if (!window.confirm(message)) return;
    setDeletingId(review.lesson_id);
    setDeletionError("");
    setError(""); setNotice("");
    try {
      const result = await apiRequest(`/teacher/lessons/${review.lesson_id}/delete-reviewed`, {
        method: "POST",
        body: JSON.stringify({
          review_token: review.review_token,
          confirmation: `XOA ${review.lesson_id}`,
          reset_student_progress: review.has_learning_data && acceptStudentReset,
        }),
      }) as { message: string; archive_id: number };
      setLessons(current => current.filter(item => item.id !== review.lesson_id));
      setSelectedLessonId(current => current === review.lesson_id ? 0 : current);
      setNotice(result.message);
      setDeletionReview(null);
      setDeletionTarget(null);
      setAcceptStudentReset(false);
    } catch (err) {
      setDeletionError(err instanceof Error ? err.message : "Không thể xóa bài học.");
    } finally {
      setDeletingId(null);
    }
  };

  const selectedLegacyCourse = courseFilter === "all" || courseFilter === preferredCourse || courseFilter.startsWith("CD_")
    ? null : lessons.find(item => (item.course_code || String(item.course_id)) === courseFilter);

  const reviewLegacyCourse = async () => {
    if (!selectedLegacyCourse || legacyLoading) return;
    setLegacyLoading(true);
    setLegacyError("");
    setLegacyConfirmation("");
    setLegacyAcceptStudentReset(false);
    setLegacyReview(null);
    try {
      const response = await apiRequest(`/teacher/courses/${selectedLegacyCourse.course_id}/legacy-reset-review`) as LegacyCourseReview;
      setLegacyReview(response);
    } catch (err) {
      setLegacyError(err instanceof Error ? err.message : "Không thể kiểm tra khóa học cũ.");
    } finally {
      setLegacyLoading(false);
    }
  };

  const resetLegacyCourse = async () => {
    if (!legacyReview || legacyLoading || legacyConfirmation !== `XOA KHOA ${legacyReview.course_id}`
      || (legacyReview.has_learning_data && !legacyAcceptStudentReset)) return;
    if (!window.confirm(`Xác nhận dọn ${legacyReview.lesson_count} bài của khóa “${legacyReview.course_title}”?\n\n` +
      "Chỉ khóa đã chọn bị ảnh hưởng. Nếu có dữ liệu học viên, tiến độ thuộc khóa sẽ được đặt lại. " +
      "Hãy chắc chắn đã backup PostgreSQL.")) return;
    setLegacyLoading(true);
    setLegacyError(""); setNotice("");
    try {
      const response = await apiRequest(`/teacher/courses/${legacyReview.course_id}/legacy-reset`, {
        method: "POST",
        body: JSON.stringify({
          review_token: legacyReview.review_token,
          confirmation: legacyConfirmation,
          reset_student_progress: legacyReview.has_learning_data && legacyAcceptStudentReset,
        }),
      }) as { message: string; deleted_ids: number[] };
      const ids = new Set(response.deleted_ids);
      setLessons(current => current.filter(item => !ids.has(item.id)));
      setCourseFilter("all");
      setLegacyReview(null);
      setLegacyConfirmation("");
      setLegacyAcceptStudentReset(false);
      setSelectedLessonId(0);
      setNotice(response.message);
      await loadLessons();
    } catch (err) {
      setLegacyError(err instanceof Error ? err.message : "Không thể dọn khóa cũ; chưa có thay đổi nào được lưu.");
    } finally {
      setLegacyLoading(false);
    }
  };

  const exportLesson = async () => {
    if (!selectedLesson || exporting) return;
    setExporting(true); setError(""); setNotice("");
    try {
      const detail = await apiRequest(`/teacher/lessons/${selectedLesson.id}`);
      const blob = new Blob([JSON.stringify({
        exported_at: new Date().toISOString(),
        source: "ChineseLearningAI Teacher Center — dữ liệu hiện có, chưa chứng nhận chính thức",
        data: detail,
      }, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bai-${selectedLesson.id}-kiem-duyet.json`;
      document.body.appendChild(link);
      link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNotice(`Đã trích xuất nội dung bài “${selectedLesson.title}” thành file JSON để kiểm tra.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể trích xuất bài học.");
    } finally { setExporting(false); }
  };

  const published = filteredLessons.filter(x => x.is_published).length;
  return (
    <TeacherAppLayout lessons={lessons}>
      <div className="teacher-lessons-inner">
        <header className="teacher-lessons-header">
          <div>
            <p className="teacher-lessons-eyebrow">QUẢN LÝ NỘI DUNG · GIÁO TRÌNH &amp; CHỦ ĐỀ</p>
            <h1>Danh sách &amp; Tìm kiếm bài học</h1>
            <p>Tìm nhanh bất kỳ bài học nào, lọc theo khóa học/trạng thái và kiểm duyệt trước khi xuất bản.</p>
          </div>
          <div className="teacher-lessons-header-actions">
            <button
              type="button"
              className="teacher-header-pill"
              style={{ background: "#c83e31", color: "#fff", borderColor: "#c83e31" }}
              onClick={() => {
                setAddModalMode("manual");
                setAddModalOpen(true);
              }}
            >
              + Thêm bài học thủ công
            </button>
            <button
              type="button"
              className="teacher-header-pill"
              onClick={() => {
                setAddModalMode("pdf");
                setAddModalOpen(true);
              }}
            >
              📄 Đẩy PDF lên tạo bài học
            </button>
            <button type="button" className="teacher-header-pill is-green" onClick={() => navigate("/teacher/analytics")}>
              📊 Thống kê quá trình học
            </button>
          </div>
        </header>
        <section className="teacher-import-banner">
          <div>
            <strong>📚 Kho HSK 1 &amp; chủ đề mới</strong>
            <p>15 chặng HSK 1 (300 từ) + 6 khóa chuyên đề (30 bài). Nhập vào database để duyệt và biên tập trong Trung tâm Giảng viên. Không thay bài cũ, không tự mở khóa cho học viên.</p>
          </div>
          <button type="button" disabled={importing || loading} onClick={() => void importLibrary()}>
            {importing ? "Đang nhập..." : "Nhập 45 bài học nháp"}
          </button>
        </section>
        {notice && <p className="teacher-import-notice" role="status">{notice}</p>}
        {error && <p className="teacher-import-error" role="alert">{error} {error.includes("404") ? "Hãy khởi động lại backend sau khi chép bản V5." : ""}</p>}

        <section className="teacher-lessons-summary">
          <div><span>Tổng bài trong database</span><strong>{lessons.length}</strong></div>
          <div><span>Số khóa học</span><strong>{courses.length}</strong></div>
          <div><span>Trong bộ lọc: Xuất bản / Nháp</span><strong>{published} / {filteredLessons.length - published}</strong></div>
        </section>

        <section className="teacher-extract-panel" aria-labelledby="teacher-extract-title" style={{ marginTop: 0, marginBottom: 22 }}>
          <div className="teacher-extract-header">
            <div>
              <p className="teacher-lessons-eyebrow">TÌM &amp; XỬ LÝ NHANH TỪNG BÀI</p>
              <h2 id="teacher-extract-title">Tìm bài học để biên tập, trích xuất hoặc kiểm duyệt xuất bản</h2>
              <p>Gõ tên bài hoặc số bài vào ô chọn thông minh bên dưới thay vì phải cuộn tìm thủ công.</p>
            </div>
          </div>
          <div className="teacher-extract-controls">
            <label>Tìm &amp; chọn bài học cần xử lý</label>
            <TeacherLessonSearchSelect
              lessons={filteredLessons.length ? filteredLessons : lessons}
              selectedId={selectedLesson?.id ?? null}
              onSelect={(item) => setSelectedLessonId(item.id)}
              disabled={loading || !lessons.length}
            />
          </div>
          {selectedLesson && <>
            <p className="teacher-extract-hint">
              {isEditorialLesson
                ? "Bài tự biên soạn đã lưu trong database: không cần trích xuất PDF. Giảng viên kiểm tra Hán tự, Pinyin, nghĩa, hội thoại và bài luyện; ngữ pháp chỉ bắt buộc với bài HSK."
                : "Bài theo giáo trình PDF: vào Học liệu & PDF, chọn đúng khóa học và các trang liên quan để trích xuất; sau khi duyệt bản nháp mới xuất bản."}
            </p>
            <div className="teacher-extract-actions">
              <button type="button" className="teacher-review-button" onClick={() => navigate(`/teacher/lessons/${selectedLesson.id}`)}>
                Mở biên tập bài học này →
              </button>
              <button type="button" className="teacher-export-button" onClick={() => void exportLesson()} disabled={exporting}>
                {exporting ? "Đang trích xuất..." : "Tải nội dung bài (JSON)"}
              </button>
              {!isEditorialLesson && <button type="button" className="teacher-pdf-button"
                onClick={() => navigate("/teacher/materials", {
                  state: { courseId: selectedLesson.course_id, lessonId: selectedLesson.id },
                })}>
                Chọn PDF &amp; trang trích xuất
              </button>}
              <button
                type="button"
                className="teacher-publish-outline"
                disabled={togglingPublishId === selectedLesson.id}
                onClick={() => void toggleLessonPublish(selectedLesson)}
              >
                {togglingPublishId === selectedLesson.id
                  ? "Đang cập nhật..."
                  : selectedLesson.is_published
                    ? "Chuyển về Bản nháp"
                    : "✓ Xuất bản ngay cho học viên"}
              </button>
            </div>
          </>}
        </section>

        <section className="teacher-lessons-content">
          <div className="teacher-lessons-toolbar">
            <div><h2>Danh sách bài học</h2><p>{filteredLessons.length} bài đang hiển thị</p></div>
            <div className="teacher-lessons-filters">
              <select aria-label="Lọc theo khóa học" value={courseFilter} onChange={e => { setCourseFilter(e.target.value); setLegacyReview(null); setLegacyError(""); }}>
                <option value="all">Tất cả khóa học ({lessons.length})</option>
                {courses.map(([code, title]) => <option key={code} value={code}>{title}</option>)}
              </select>
              <select aria-label="Lọc theo trạng thái xuất bản" value={statusFilter} onChange={e => setStatusFilter(e.target.value as "all" | "published" | "draft")}>
                <option value="all">Mọi trạng thái</option>
                <option value="published">✓ Đã xuất bản</option>
                <option value="draft">Bản nháp chờ duyệt</option>
              </select>
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Gõ tên bài, mục tiêu hoặc số bài để lọc..." />
            </div>
          </div>
          {loading && <div className="teacher-lessons-state">Đang tải bài học...</div>}
          {!loading && !error && filteredLessons.length === 0 && <div className="teacher-lessons-state">Chưa có bài phù hợp. Bạn có thể đổi bộ lọc hoặc nhập học liệu mới ở phía trên.</div>}
          {!loading && filteredLessons.length > 0 && (
            <div className="teacher-lessons-list">
              {filteredLessons.map(lesson => <article key={lesson.id} className="teacher-lesson-row">
                <div className="teacher-lesson-number">{String(lesson.lesson_number).padStart(2, "0")}</div>
                <div className="teacher-lesson-info">
                  <div className="teacher-lesson-title-row">
                    <span>Bài {lesson.lesson_number}</span>
                    <h3>{lesson.title}</h3>
                  </div>
                  <p className="teacher-lesson-course-name">{lesson.course_title || `Khóa #${lesson.course_id}`}</p>
                  <p>{lesson.objective || "Chưa có mục tiêu bài học."}</p>
                  <span className={lesson.is_published ? "teacher-status is-published" : "teacher-status"}>
                    {lesson.is_published ? "✓ Đã xuất bản" : "Bản nháp · Chờ kiểm duyệt"}
                  </span>
                </div>
                <div className="teacher-lesson-actions">
                  <button type="button" onClick={() => navigate(`/teacher/lessons/${lesson.id}`)}>Biên tập chi tiết</button>
                  <button
                    type="button"
                    disabled={togglingPublishId === lesson.id}
                    onClick={() => void toggleLessonPublish(lesson)}
                  >
                    {togglingPublishId === lesson.id
                      ? "Đang lưu..."
                      : lesson.is_published
                        ? "Ẩn về nháp"
                        : "Xuất bản"}
                  </button>
                  <button type="button" className="teacher-lesson-delete"
                    disabled={deletingId !== null || deletionLoading}
                    title="Xóa một bài sau khi kiểm tra dữ liệu liên quan"
                    onClick={() => void openDeletionReview(lesson)}>
                    {deletingId === lesson.id ? "Đang xóa..." : "Xóa"}
                  </button>
                </div>
              </article>)}
            </div>
          )}
        </section>

        {deletionTarget && <div className="teacher-delete-backdrop" role="presentation" onClick={closeDeletionReview}>
          <section className="teacher-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="teacher-delete-title"
            onClick={event => event.stopPropagation()}>
            <div className="teacher-delete-topline">
              <h2 id="teacher-delete-title">Kiểm tra trước khi xóa bài học</h2>
              <button type="button" onClick={closeDeletionReview} disabled={deletingId !== null} aria-label="Đóng">×</button>
            </div>
            <p><strong>{deletionTarget.course_title} · Bài {deletionTarget.lesson_number}: {deletionTarget.title}</strong></p>
            {deletionLoading && <p role="status">Đang kiểm tra tiến độ, bài kiểm tra và dữ liệu liên quan...</p>}
            {deletionError && <p className="teacher-delete-error" role="alert">{deletionError}</p>}
            {deletionReview && <>
              <p className="teacher-delete-status">
                {deletionReview.can_delete
                  ? "✓ Bài chưa có dữ liệu học viên: có thể xóa sau xác nhận."
                  : deletionReview.can_reset_and_delete
                    ? "⚠ Có dữ liệu học viên: Giảng viên có thể chọn đặt lại riêng bài này để xóa."
                    : "⛔ Bài mới đã có dữ liệu học viên: không cho phép xóa kèm đặt lại tiến độ."}
              </p>
              <div className="teacher-delete-checks">
                <strong>Dữ liệu liên quan đến bài:</strong>
                {Object.entries(deletionReview.student_record_counts).map(([label, count]) =>
                  <div key={label}><span>{label}</span><strong>{count}</strong></div>)}
              </div>
              <p className="teacher-delete-note">
                {deletionReview.is_published ? "Bài đã xuất bản. " : "Bài chưa xuất bản. "}
                {deletionReview.has_pdf_history ? "Có lịch sử PDF. " : ""}
                {deletionReview.preservation_note}
              </p>
              {deletionReview.can_reset_and_delete && <label className="teacher-reset-checkbox">
                <input type="checkbox" checked={acceptStudentReset}
                  onChange={e => setAcceptStudentReset(e.target.checked)} />
                <span>Tôi đã sao lưu database và đồng ý <strong>xóa tiến độ, điểm kiểm tra và lịch sử ôn từ chỉ của bài này</strong>. Không xóa tài khoản học viên.</span>
              </label>}
              {deletionReview.has_learning_data && !deletionReview.can_reset_and_delete &&
                <p className="teacher-delete-error">Khóa HSK 1/chủ đề mới được bảo vệ: không được đặt lại dữ liệu học viên bằng chức năng dọn giáo trình cũ.</p>}
              <p className="teacher-delete-warning">Xóa không tự đánh lại số bài. Bản lưu nằm trong nhật ký nội bộ, không có nút khôi phục trực tiếp.</p>
              <div className="teacher-delete-controls">
                <button type="button" onClick={closeDeletionReview} disabled={deletingId !== null}>Đóng / Giữ bài</button>
                {(deletionReview.can_delete || deletionReview.can_reset_and_delete) &&
                  <button type="button" className="teacher-delete-danger"
                    disabled={deletingId !== null || (deletionReview.has_learning_data && !acceptStudentReset)}
                    onClick={() => void removeLesson()}>
                    {deletingId !== null ? "Đang xóa..." : deletionReview.has_learning_data ? "Đặt lại tiến độ & xóa bài" : "Xóa bài này"}
                  </button>}
              </div>
            </>}
          </section>
        </div>}

        <section className="teacher-legacy-cleanup" aria-labelledby="teacher-legacy-title">
          <h2 id="teacher-legacy-title">Dọn giáo trình cũ (chỉ khóa được chọn)</h2>
          <p>Chọn đúng một khóa cũ ở bộ lọc phía trên rồi nhấn kiểm tra. Không có nút “xóa tất cả database”.
            Các khóa HSK 1 tự biên soạn và 6 khóa chủ đề mới được bảo vệ khỏi việc dọn hàng loạt.</p>
          <button type="button" onClick={() => void reviewLegacyCourse()}
            disabled={!selectedLegacyCourse || legacyLoading || deletingId !== null}>
            {legacyLoading ? "Đang xử lý..." : "Kiểm tra dọn khóa đang chọn"}
          </button>
          {!selectedLegacyCourse && <p className="teacher-legacy-hint">Hãy chọn một khóa cũ cụ thể thay vì “Tất cả khóa học”.</p>}
          {legacyError && <p className="teacher-delete-error" role="alert">{legacyError}</p>}
          {legacyReview && <div className="teacher-legacy-review">
            <strong>{legacyReview.course_title} · {legacyReview.lesson_count} bài</strong>
            <p>Bài sẽ bị xóa: {legacyReview.lessons.map(item => `Bài ${item.number} (${item.title})`).join(", ")}.</p>
            <div className="teacher-delete-checks">
              <strong>Dữ liệu học viên bị đặt lại khi đồng ý:</strong>
              {Object.entries(legacyReview.student_record_counts).map(([label, count]) =>
                <div key={label}><span>{label}</span><strong>{count}</strong></div>)}
            </div>
            {legacyReview.has_learning_data && <label className="teacher-reset-checkbox">
              <input type="checkbox" checked={legacyAcceptStudentReset}
                onChange={event => setLegacyAcceptStudentReset(event.target.checked)}/>
              <span>Tôi đã sao lưu PostgreSQL và đồng ý xóa tiến độ chỉ của <strong>{legacyReview.course_title}</strong>.</span>
            </label>}
            <label htmlFor="legacy-cleanup-confirm">Để xác nhận dọn cả khóa, nhập <strong>XOA KHOA {legacyReview.course_id}</strong>:</label>
            <input id="legacy-cleanup-confirm" value={legacyConfirmation}
              onChange={event => setLegacyConfirmation(event.target.value)} autoComplete="off"
              placeholder={`XOA KHOA ${legacyReview.course_id}`}/>
            <p className="teacher-delete-warning">Thao tác dọn khóa gồm nhiều bài và không thể hoàn tác trực tiếp. Khóa cũ sẽ được ẩn khỏi danh sách khóa đang hoạt động.</p>
            <div className="teacher-delete-controls">
              <button type="button" disabled={legacyLoading} onClick={() => setLegacyReview(null)}>Hủy</button>
              <button type="button" className="teacher-delete-danger"
                disabled={legacyLoading || legacyConfirmation !== `XOA KHOA ${legacyReview.course_id}` ||
                  (legacyReview.has_learning_data && !legacyAcceptStudentReset)}
                onClick={() => void resetLegacyCourse()}>
                {legacyLoading ? "Đang dọn..." : `Xóa ${legacyReview.lesson_count} bài của khóa này`}
              </button>
            </div>
          </div>}
        </section>

        <TeacherAddLessonModal
          open={addModalOpen}
          initialMode={addModalMode}
          onClose={() => setAddModalOpen(false)}
          onCreated={(created) => {
            setLessons((prev) => [...prev, created]);
            setSelectedLessonId(created.id);
            setNotice(`Đã tạo Bài ${created.lesson_number}: ${created.title} (bản nháp).`);
          }}
        />
      </div>
    </TeacherAppLayout>
  );
}
