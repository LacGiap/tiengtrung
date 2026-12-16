import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { apiRequest } from "../services/api";
import TeacherAppLayout, { TeacherLessonSearchSelect, type TeacherLessonSummary } from "../components/TeacherAppLayout";
import TeacherAddLessonModal from "../components/TeacherAddLessonModal";
import "./TeacherDashboardPage.css";


type TeacherInfo = {
  id: number;
  email: string;
  full_name: string | null;
  role: string;
};

type TeacherDashboardData = {
  message: string;
  teacher: TeacherInfo;
  stats: {
    total_lessons: number;
  };
};


type TeacherAnnouncementItem = {
  id: number;
  author_name: string;
  title: string;
  message: string;
  action_url: string | null;
  action_label: string | null;
  created_at: string;
};

export default function TeacherDashboardPage() {
  const navigate = useNavigate();

  const [data, setData] =
    useState<TeacherDashboardData | null>(null);
  const [lessons, setLessons] =
    useState<TeacherLessonSummary[]>([]);
  const [pickedLessonId, setPickedLessonId] =
    useState<number | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalMode, setAddModalMode] = useState<"manual" | "pdf">("manual");

  // Teacher classroom broadcast state
  const [announcements, setAnnouncements] = useState<TeacherAnnouncementItem[]>([]);
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annTargetType, setAnnTargetType] = useState<"dashboard" | "picked_lesson" | "videos" | "review" | "roadmap">("picked_lesson");
  const [sendingAnn, setSendingAnn] = useState(false);
  const [annNotice, setAnnNotice] = useState("");

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");


  useEffect(() => {
    const loadDashboard = async () => {
      try {
        setLoading(true);
        setError("");

        const [result, lessonsResult, annResult] = await Promise.all([
          apiRequest("/teacher/dashboard") as Promise<TeacherDashboardData>,
          apiRequest("/teacher/lessons").catch(() => []) as Promise<TeacherLessonSummary[]>,
          apiRequest("/notifications/announcements").catch(() => []) as Promise<TeacherAnnouncementItem[]>,
        ]);

        setData(result);
        const list = Array.isArray(lessonsResult) ? lessonsResult : [];
        setLessons(list);
        if (list[0]) setPickedLessonId(list[0].id);
        setAnnouncements(Array.isArray(annResult) ? annResult : []);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Không thể tải trang giáo viên.";

        setError(message);
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, []);


  if (loading) {
    return (
      <div className="teacher-page">
        <div className="teacher-loading">
          Đang tải trang giáo viên...
        </div>
      </div>
    );
  }


  if (error || !data) {
    return (
      <div className="teacher-page">
        <div className="teacher-error-card">
          <h2>Không thể truy cập</h2>
          <p>
            {error ||
              "Bạn không có quyền truy cập trang này."}
          </p>

          <button
            type="button"
            onClick={() => navigate("/dashboard")}
          >
            Quay lại
          </button>
        </div>
      </div>
    );
  }


  const teacherName =
    data.teacher.full_name?.trim() ||
    data.teacher.email;
  const publishedCount = lessons.filter((l) => l.is_published).length;
  const draftCount = Math.max(0, lessons.length - publishedCount);
  const pickedLesson = lessons.find((l) => l.id === pickedLessonId) ?? lessons[0] ?? null;

  const handleSendAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim() || sendingAnn) return;
    setSendingAnn(true);
    setAnnNotice("");

    let actionUrl = "/dashboard";
    let actionLabel = "Xem ngay →";
    if (annTargetType === "picked_lesson" && pickedLesson) {
      actionUrl = `/learn/${pickedLesson.id}`;
      actionLabel = `Mở Bài ${pickedLesson.lesson_number} →`;
    } else if (annTargetType === "videos") {
      actionUrl = "/videos";
      actionLabel = "Xem Video →";
    } else if (annTargetType === "review") {
      actionUrl = "/review";
      actionLabel = "Ôn từ vựng →";
    } else if (annTargetType === "roadmap") {
      actionUrl = "/roadmap";
      actionLabel = "Mở lộ trình →";
    }

    try {
      const created = (await apiRequest("/notifications/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: annTitle.trim(),
          message: annMessage.trim(),
          action_url: actionUrl,
          action_label: actionLabel,
        }),
      })) as TeacherAnnouncementItem;
      setAnnouncements((prev) => [created, ...prev]);
      setAnnTitle("");
      setAnnMessage("");
      setAnnNotice("✓ Đã phát thông báo tới chuông 🔔 của toàn bộ học viên!");
      window.dispatchEvent(new Event("clai:notifications-refresh"));
    } catch (err) {
      setAnnNotice(err instanceof Error ? err.message : "Không gửi được thông báo.");
    } finally {
      setSendingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    try {
      await apiRequest(`/notifications/announcements/${id}`, { method: "DELETE" });
      setAnnouncements((prev) => prev.filter((item) => item.id !== id));
      window.dispatchEvent(new Event("clai:notifications-refresh"));
    } catch {
      /* ignore */
    }
  };

  return (
    <TeacherAppLayout teacherName={teacherName} lessons={lessons}>
      <div className="teacher-dashboard-inner">
        <header className="teacher-header">
          <div>
            <p className="teacher-eyebrow">
              TRUNG TÂM GIẢNG VIÊN · TEACHER STUDIO
            </p>

            <h1>
              Xin chào, {teacherName}
            </h1>

            <p>
              Quản lý nội dung học tập, tìm kiếm nhanh từng bài học và theo dõi thống kê quá trình học của người dùng.
            </p>
          </div>

          <div className="teacher-profile">
            <div className="teacher-avatar">
              师
            </div>

            <div>
              <strong>
                {teacherName}
              </strong>
              <span>
                Giảng viên
              </span>
            </div>
          </div>
        </header>

        <section className="teacher-stats">
          <article className="teacher-stat-card">
            <div className="teacher-stat-icon">
              课
            </div>

            <div>
              <span>Tổng bài học</span>
              <strong>
                {data.stats.total_lessons}
              </strong>
            </div>
          </article>

          <article className="teacher-stat-card">
            <div className="teacher-stat-icon">
              印
            </div>

            <div>
              <span>Đã xuất bản</span>
              <strong>{publishedCount}</strong>
            </div>
          </article>

          <article className="teacher-stat-card">
            <div className="teacher-stat-icon">
              稿
            </div>

            <div>
              <span>Bản nháp chờ duyệt</span>
              <strong>{draftCount}</strong>
            </div>
          </article>

          <article className="teacher-stat-card">
            <div className="teacher-stat-icon">
              AI
            </div>

            <div>
              <span>Trợ giảng AI 小语</span>
              <strong>Hoạt động</strong>
            </div>
          </article>
        </section>

        <section className="teacher-grid">
          <article className="teacher-panel teacher-panel-large">
            <div className="teacher-panel-heading">
              <div>
                <p className="teacher-eyebrow">
                  TÌM &amp; CHỌN NHANH BÀI HỌC
                </p>
                <h2>Mở hoặc kiểm duyệt bất kỳ bài học nào</h2>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="teacher-primary-button"
                  onClick={() => {
                    setAddModalMode("manual");
                    setAddModalOpen(true);
                  }}
                >
                  + Thêm bài học (Thủ công / PDF)
                </button>
                <button
                  type="button"
                  className="teacher-secondary-button"
                  onClick={() => navigate("/teacher/lessons")}
                >
                  Danh sách tất cả bài →
                </button>
              </div>
            </div>

            <div className="teacher-quick-finder">
              <p className="teacher-finder-desc">
                Gõ tên bài, số thứ tự bài hoặc lọc theo khóa học trong hộp tìm kiếm dưới đây để nhảy thẳng tới bài cần biên tập:
              </p>

              <TeacherLessonSearchSelect
                lessons={lessons}
                selectedId={pickedLesson?.id ?? null}
                onSelect={(item) => setPickedLessonId(item.id)}
              />

              {pickedLesson && (
                <div className="teacher-picked-card">
                  <div className="teacher-picked-info">
                    <span className="teacher-picked-course">
                      {pickedLesson.course_title || `Khóa #${pickedLesson.course_id}`}
                    </span>
                    <h3>
                      Bài {pickedLesson.lesson_number}: {pickedLesson.title}
                    </h3>
                    <p>{pickedLesson.objective || "Chưa có mô tả mục tiêu cho bài học này."}</p>
                  </div>
                  <div className="teacher-picked-actions">
                    <button
                      type="button"
                      className="teacher-primary-button"
                      onClick={() => navigate(`/teacher/lessons/${pickedLesson.id}`)}
                    >
                      Biên tập nội dung →
                    </button>
                    <button
                      type="button"
                      className="teacher-secondary-button"
                      onClick={() => navigate("/teacher/analytics")}
                    >
                      📊 Thống kê học viên
                    </button>
                  </div>
                </div>
              )}
            </div>
          </article>

          <article className="teacher-panel">
            <p className="teacher-eyebrow">
              THAO TÁC NHANH
            </p>

            <h2>Công cụ giảng viên</h2>

            <div className="teacher-actions">
              <button type="button" onClick={() => navigate("/teacher/lessons")}>
                <span>课</span>
                <div>
                  <strong>
                    Quản lý bài học
                  </strong>
                  <small>
                    Nội dung, từ vựng, ngữ pháp, bài khóa
                  </small>
                </div>
              </button>

              <button type="button" onClick={() => navigate("/teacher/materials")}>
                <span>书</span>
                <div>
                  <strong>
                    Quản lý giáo trình PDF
                  </strong>
                  <small>
                    Tải PDF &amp; trích xuất bài học bằng AI
                  </small>
                </div>
              </button>

              <button type="button" onClick={() => navigate("/teacher/analytics")}>
                <span>统</span>
                <div>
                  <strong>
                    Thống kê quá trình học
                  </strong>
                  <small>
                    Tiến độ học viên, điểm Quiz &amp; từ vựng SRS
                  </small>
                </div>
              </button>
            </div>
          </article>
        </section>

        <section className="teacher-panel teacher-broadcast-panel">
          <div className="teacher-panel-heading">
            <div>
              <p className="teacher-eyebrow">THÔNG BÁO LỚP HỌC · CHUÔNG HỌC VIÊN 🔔</p>
              <h2>Gửi thông báo trực tiếp tới học viên</h2>
            </div>
          </div>

          <form className="teacher-broadcast-form" onSubmit={(e) => void handleSendAnnouncement(e)}>
            <div className="teacher-broadcast-row">
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Tiêu đề thông báo (VD: Nhắc hoàn thành Bài 4 HSK 1 trước thứ Sáu)"
                maxLength={200}
                required
              />
              <select
                value={annTargetType}
                onChange={(e) => setAnnTargetType(e.target.value as typeof annTargetType)}
                aria-label="Đích đến khi học viên bấm vào thông báo"
              >
                <option value="picked_lesson">
                  {pickedLesson ? `🔗 Gắn tới Bài ${pickedLesson.lesson_number}: ${pickedLesson.title}` : "🔗 Gắn tới bài học đang chọn"}
                </option>
                <option value="roadmap">🗺️ Gắn tới Lộ trình HSK</option>
                <option value="videos">🎬 Gắn tới Video tình huống</option>
                <option value="review">🧠 Gắn tới Ôn tập từ vựng SRS</option>
                <option value="dashboard">🏠 Gắn tới Bảng học tập</option>
              </select>
            </div>

            <textarea
              rows={2}
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              placeholder="Nội dung chi tiết gửi đến học viên..."
              maxLength={1200}
              required
            />

            <div className="teacher-broadcast-foot">
              {annNotice && <span className="teacher-broadcast-notice">{annNotice}</span>}
              <button type="submit" className="teacher-primary-button" disabled={sendingAnn}>
                {sendingAnn ? "Đang gửi..." : "📢 Phát thông báo tới học viên"}
              </button>
            </div>
          </form>

          {announcements.length > 0 && (
            <div className="teacher-ann-history">
              <strong className="teacher-ann-history-title">Thông báo đã gửi gần đây ({announcements.length})</strong>
              <div className="teacher-ann-list">
                {announcements.slice(0, 5).map((ann) => (
                  <div key={ann.id} className="teacher-ann-item">
                    <div>
                      <strong>{ann.title}</strong>
                      <p>{ann.message}</p>
                    </div>
                    <button
                      type="button"
                      className="teacher-ann-del"
                      onClick={() => void handleDeleteAnnouncement(ann.id)}
                      title="Thu hồi thông báo này"
                    >
                      🗑️ Xóa
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <TeacherAddLessonModal
          open={addModalOpen}
          initialMode={addModalMode}
          onClose={() => setAddModalOpen(false)}
          onCreated={(created) => {
            setLessons((prev) => [...prev, created]);
            setPickedLessonId(created.id);
          }}
        />
      </div>
    </TeacherAppLayout>
  );
}
