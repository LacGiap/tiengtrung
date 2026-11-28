import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import TeacherAppLayout from "../components/TeacherAppLayout";
import "./TeacherStudentAnalyticsPage.css";

type RecentLessonProgress = {
  lesson_id: number;
  lesson_number: number;
  lesson_title: string;
  course_title: string;
  status: string;
  progress_percent: number;
  stage_label: string;
  updated_at: string | null;
};

type RecentQuizAttempt = {
  quiz_id: number;
  lesson_id: number;
  lesson_number: number;
  lesson_title: string;
  score: number;
  correct_count: number;
  total_questions: number;
  passed: boolean;
  created_at: string | null;
};

type StudentAnalyticsRow = {
  user_id: number;
  full_name: string;
  email: string;
  role: string;
  current_level: string | null;
  target_level: string | null;
  daily_minutes: number;
  learning_goal: string | null;
  completed_lessons_count: number;
  in_progress_lessons_count: number;
  total_touched_lessons: number;
  quiz_attempts_count: number;
  quiz_passed_count: number;
  avg_quiz_score: number;
  vocab_total_reviewed: number;
  vocab_mastered_count: number;
  vocab_learning_count: number;
  current_lesson_title: string;
  current_lesson_progress: number;
  last_active_at: string | null;
  recent_lessons: RecentLessonProgress[];
  recent_quizzes: RecentQuizAttempt[];
};

type LessonAnalyticsRow = {
  lesson_id: number;
  lesson_number: number;
  title: string;
  course_title: string;
  course_code: string;
  is_published: boolean;
  learners_count: number;
  completed_count: number;
  studying_count: number;
  avg_progress_percent: number;
  quiz_attempts_count: number;
  avg_quiz_score: number;
};

type AnalyticsOverview = {
  total_students: number;
  active_learners: number;
  total_lesson_completions: number;
  total_lessons_in_progress: number;
  total_quiz_attempts: number;
  overall_avg_quiz_score: number;
  total_vocab_reviewed: number;
  total_vocab_mastered: number;
};

type StudentAnalyticsResponse = {
  overview: AnalyticsOverview;
  students: StudentAnalyticsRow[];
  lessons: LessonAnalyticsRow[];
};

function formatDateTime(iso: string | null) {
  if (!iso) return "Chưa có hoạt động";
  try {
    const dt = new Date(iso);
    return dt.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function TeacherStudentAnalyticsPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<StudentAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState<"all" | "active" | "inactive">("all");
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<"students" | "lessons">("students");

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      setError("");
      const res = (await apiRequest("/teacher/student-analytics")) as StudentAnalyticsResponse;
      setData(res);
      if (res.students.length > 0 && selectedUserId === null) {
        setSelectedUserId(res.students[0].user_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải dữ liệu thống kê học viên.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, []);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLocaleLowerCase("vi");
    return data.students.filter((st) => {
      const hasActivity =
        st.completed_lessons_count > 0 ||
        st.in_progress_lessons_count > 0 ||
        st.quiz_attempts_count > 0 ||
        st.vocab_total_reviewed > 0;
      if (activityFilter === "active" && !hasActivity) return false;
      if (activityFilter === "inactive" && hasActivity) return false;
      if (!q) return true;
      return `${st.full_name} ${st.email} ${st.current_lesson_title}`
        .toLocaleLowerCase("vi")
        .includes(q);
    });
  }, [data, search, activityFilter]);

  const selectedStudent = useMemo(() => {
    if (!filteredStudents.length) return data?.students[0] ?? null;
    return (
      filteredStudents.find((s) => s.user_id === selectedUserId) ??
      filteredStudents[0] ??
      null
    );
  }, [filteredStudents, data, selectedUserId]);

  return (
    <TeacherAppLayout>
      <div className="tsa-page">
        <header className="tsa-header">
          <div>
            <p className="tsa-eyebrow">THỐNG KÊ HỌC TẬP · LEARNER ANALYTICS</p>
            <h1>Thống kê quá trình học của người dùng</h1>
            <p>
              Theo dõi chi tiết tiến độ bài học, điểm kiểm tra Quiz, số lượng từ vựng đã thuộc (SRS) và mức độ chuyên cần của từng học viên.
            </p>
          </div>
          <div className="tsa-header-actions">
            <button
              type="button"
              className="tsa-refresh-btn"
              onClick={() => void loadAnalytics()}
              disabled={loading}
            >
              ↻ Làm mới số liệu
            </button>
            <button
              type="button"
              className="tsa-primary-btn"
              onClick={() => navigate("/teacher/lessons")}
            >
              Quản lý bài học →
            </button>
          </div>
        </header>

        {loading && <div className="tsa-state-card">Đang tổng hợp dữ liệu quá trình học của người dùng...</div>}

        {error && (
          <div className="tsa-error-card" role="alert">
            <strong>Không thể tải thống kê:</strong> {error}
          </div>
        )}

        {!loading && data && (
          <>
            {/* Overview KPI Cards */}
            <section className="tsa-kpi-grid">
              <article className="tsa-kpi-card">
                <div className="tsa-kpi-icon is-red">学</div>
                <div>
                  <span>Tổng học viên / Đang học</span>
                  <strong>
                    {data.overview.total_students}{" "}
                    <small>({data.overview.active_learners} hoạt động)</small>
                  </strong>
                </div>
              </article>

              <article className="tsa-kpi-card">
                <div className="tsa-kpi-icon is-green">成</div>
                <div>
                  <span>Lượt hoàn thành bài học</span>
                  <strong>
                    {data.overview.total_lesson_completions}{" "}
                    <small>({data.overview.total_lessons_in_progress} đang học dở)</small>
                  </strong>
                </div>
              </article>

              <article className="tsa-kpi-card">
                <div className="tsa-kpi-icon is-amber">词</div>
                <div>
                  <span>Từ vựng ôn tập (SRS)</span>
                  <strong>
                    {data.overview.total_vocab_reviewed}{" "}
                    <small>({data.overview.total_vocab_mastered} từ đã thuộc)</small>
                  </strong>
                </div>
              </article>

              <article className="tsa-kpi-card">
                <div className="tsa-kpi-icon is-blue">试</div>
                <div>
                  <span>Điểm Quiz trung bình</span>
                  <strong>
                    {data.overview.overall_avg_quiz_score}%{" "}
                    <small>({data.overview.total_quiz_attempts} lượt làm bài)</small>
                  </strong>
                </div>
              </article>
            </section>

            {/* View Switcher Tabs */}
            <div className="tsa-tabs">
              <button
                type="button"
                className={activeTab === "students" ? "is-active" : ""}
                onClick={() => setActiveTab("students")}
              >
                👤 Tiến độ từng người dùng ({data.students.length})
              </button>
              <button
                type="button"
                className={activeTab === "lessons" ? "is-active" : ""}
                onClick={() => setActiveTab("lessons")}
              >
                📚 Thống kê theo bài học ({data.lessons.length})
              </button>
            </div>

            {activeTab === "students" ? (
              <section className="tsa-split-layout">
                {/* Left Column: Student Table / List */}
                <div className="tsa-list-panel">
                  <div className="tsa-list-toolbar">
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Tìm theo tên học viên, email hoặc bài đang học..."
                    />
                    <select
                      value={activityFilter}
                      onChange={(e) => setActivityFilter(e.target.value as "all" | "active" | "inactive")}
                      aria-label="Lọc theo trạng thái hoạt động"
                    >
                      <option value="all">Tất cả ({data.students.length})</option>
                      <option value="active">Đã có tiến độ học</option>
                      <option value="inactive">Chưa bắt đầu học</option>
                    </select>
                  </div>

                  {filteredStudents.length === 0 ? (
                    <div className="tsa-empty-box">Không tìm thấy học viên nào khớp với bộ lọc.</div>
                  ) : (
                    <div className="tsa-student-list">
                      {filteredStudents.map((st) => {
                        const isSelected = selectedStudent?.user_id === st.user_id;
                        return (
                          <button
                            key={st.user_id}
                            type="button"
                            className={`tsa-student-item ${isSelected ? "is-selected" : ""}`}
                            onClick={() => setSelectedUserId(st.user_id)}
                          >
                            <div className="tsa-student-avatar">
                              {st.full_name.slice(0, 1).toUpperCase()}
                            </div>
                            <div className="tsa-student-main">
                              <div className="tsa-student-top">
                                <strong>{st.full_name}</strong>
                                <span className="tsa-level-pill">
                                  {st.current_level || "HSK 1"} → {st.target_level || "HSK 2"}
                                </span>
                              </div>
                              <small className="tsa-student-email">{st.email}</small>
                              <div className="tsa-student-current">
                                <span>Đang học: {st.current_lesson_title}</span>
                                <b>{st.current_lesson_progress}%</b>
                              </div>
                              <div className="tsa-mini-bar">
                                <div
                                  className="tsa-mini-bar-fill"
                                  style={{ width: `${Math.min(100, st.current_lesson_progress)}%` }}
                                />
                              </div>
                            </div>
                            <div className="tsa-student-metrics">
                              <div>
                                <b>{st.completed_lessons_count}</b>
                                <small>Bài xong</small>
                              </div>
                              <div>
                                <b>{st.vocab_total_reviewed}</b>
                                <small>Từ vựng</small>
                              </div>
                              <div>
                                <b>{st.avg_quiz_score}%</b>
                                <small>Điểm TB</small>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right Column: Detailed Learner Journey */}
                <aside className="tsa-detail-panel">
                  {selectedStudent ? (
                    <>
                      <div className="tsa-detail-head">
                        <div className="tsa-detail-avatar">
                          {selectedStudent.full_name.slice(0, 1).toUpperCase()}
                        </div>
                        <div>
                          <span className="tsa-eyebrow">HỒ SƠ TIẾN ĐỘ HỌC VIÊN</span>
                          <h2>{selectedStudent.full_name}</h2>
                          <p>
                            {selectedStudent.email} · Hoạt động gần nhất:{" "}
                            <strong>{formatDateTime(selectedStudent.last_active_at)}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="tsa-detail-stats-row">
                        <div className="tsa-detail-stat">
                          <span>Bài đã hoàn thành</span>
                          <strong>{selectedStudent.completed_lessons_count} bài</strong>
                          <small>{selectedStudent.in_progress_lessons_count} bài đang học dở</small>
                        </div>
                        <div className="tsa-detail-stat">
                          <span>Từ vựng đã ôn</span>
                          <strong>{selectedStudent.vocab_total_reviewed} từ</strong>
                          <small>{selectedStudent.vocab_mastered_count} từ đã thuộc vững</small>
                        </div>
                        <div className="tsa-detail-stat">
                          <span>Kết quả làm Quiz</span>
                          <strong>{selectedStudent.avg_quiz_score}%</strong>
                          <small>
                            Đạt {selectedStudent.quiz_passed_count}/{selectedStudent.quiz_attempts_count} lượt
                          </small>
                        </div>
                      </div>

                      {selectedStudent.learning_goal && (
                        <div className="tsa-goal-banner">
                          <strong>🎯 Mục tiêu học tập:</strong> {selectedStudent.learning_goal} (
                          {selectedStudent.daily_minutes} phút/ngày)
                        </div>
                      )}

                      <div className="tsa-detail-section">
                        <h3>Tiến độ các bài học gần đây</h3>
                        {selectedStudent.recent_lessons.length === 0 ? (
                          <p className="tsa-muted">Học viên này chưa bắt đầu bài học nào.</p>
                        ) : (
                          <div className="tsa-progress-list">
                            {selectedStudent.recent_lessons.map((lp) => (
                              <div key={lp.lesson_id} className="tsa-progress-row">
                                <div className="tsa-progress-info">
                                  <div>
                                    <strong>
                                      Bài {lp.lesson_number}: {lp.lesson_title}
                                    </strong>
                                    <small>{lp.course_title}</small>
                                  </div>
                                  <span
                                    className={`tsa-stage-badge ${
                                      lp.progress_percent >= 100 ? "is-done" : "is-doing"
                                    }`}
                                  >
                                    {lp.stage_label} · {lp.progress_percent}%
                                  </span>
                                </div>
                                <div className="tsa-progress-bar">
                                  <div
                                    className="tsa-progress-bar-fill"
                                    style={{ width: `${Math.min(100, lp.progress_percent)}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="tsa-detail-section">
                        <h3>Lịch sử làm bài kiểm tra (Quiz)</h3>
                        {selectedStudent.recent_quizzes.length === 0 ? (
                          <p className="tsa-muted">Chưa có lượt làm bài kiểm tra nào.</p>
                        ) : (
                          <div className="tsa-quiz-list">
                            {selectedStudent.recent_quizzes.map((qz) => (
                              <div key={qz.quiz_id} className="tsa-quiz-row">
                                <div>
                                  <strong>
                                    Bài {qz.lesson_number}: {qz.lesson_title}
                                  </strong>
                                  <small>{formatDateTime(qz.created_at)}</small>
                                </div>
                                <div className="tsa-quiz-score">
                                  <span className={qz.passed ? "is-pass" : "is-fail"}>
                                    {qz.score}% ({qz.correct_count}/{qz.total_questions} câu)
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="tsa-empty-box">Chọn một học viên ở danh sách bên trái để xem chi tiết.</div>
                  )}
                </aside>
              </section>
            ) : (
              /* Lessons Engagement Table */
              <section className="tsa-lessons-panel">
                <div className="tsa-lessons-head">
                  <div>
                    <h2>Mức độ tương tác &amp; kết quả học theo từng bài</h2>
                    <p>Giúp giảng viên nhận biết bài học nào có nhiều học viên tham gia hoặc bài nào có điểm Quiz thấp cần bổ sung ví dụ.</p>
                  </div>
                </div>
                <div className="tsa-table-wrap">
                  <table className="tsa-table">
                    <thead>
                      <tr>
                        <th>Bài học</th>
                        <th>Khóa học</th>
                        <th>Học viên tham gia</th>
                        <th>Đã hoàn thành</th>
                        <th>Tiến độ TB</th>
                        <th>Số lượt Quiz</th>
                        <th>Điểm Quiz TB</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.lessons.map((item) => (
                        <tr key={item.lesson_id}>
                          <td>
                            <strong>
                              Bài {item.lesson_number}: {item.title}
                            </strong>
                          </td>
                          <td>{item.course_title}</td>
                          <td>
                            <b>{item.learners_count}</b> học viên
                          </td>
                          <td>
                            <span className="tsa-pill-done">{item.completed_count} hoàn thành</span>
                            {item.studying_count > 0 && (
                              <span className="tsa-pill-doing"> · {item.studying_count} đang học</span>
                            )}
                          </td>
                          <td>
                            <div className="tsa-table-progress">
                              <div className="tsa-mini-bar">
                                <div
                                  className="tsa-mini-bar-fill"
                                  style={{ width: `${Math.min(100, item.avg_progress_percent)}%` }}
                                />
                              </div>
                              <span>{item.avg_progress_percent}%</span>
                            </div>
                          </td>
                          <td>{item.quiz_attempts_count} lượt</td>
                          <td>
                            <strong
                              style={{
                                color:
                                  item.quiz_attempts_count === 0
                                    ? "#78716c"
                                    : item.avg_quiz_score >= 70
                                      ? "#15803d"
                                      : "#c83e31",
                              }}
                            >
                              {item.quiz_attempts_count > 0 ? `${item.avg_quiz_score}%` : "—"}
                            </strong>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="tsa-link-btn"
                              onClick={() => navigate(`/teacher/lessons/${item.lesson_id}`)}
                            >
                              Xem bài →
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </TeacherAppLayout>
  );
}
