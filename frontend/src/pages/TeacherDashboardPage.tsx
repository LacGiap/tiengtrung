import { useEffect, useState } from "react";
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

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");


  useEffect(() => {
    const loadDashboard = async () => {
      try {
        setLoading(true);
        setError("");

        const [result, lessonsResult] = await Promise.all([
          apiRequest("/teacher/dashboard") as Promise<TeacherDashboardData>,
          apiRequest("/teacher/lessons").catch(() => []) as Promise<TeacherLessonSummary[]>,
        ]);

        setData(result);
        const list = Array.isArray(lessonsResult) ? lessonsResult : [];
        setLessons(list);
        if (list[0]) setPickedLessonId(list[0].id);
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
