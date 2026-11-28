/** V16.1 — Six real topic courses on the Student home page.
 * Uses only published lesson IDs from /catalog/courses; never exposes drafts.
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import topicOffice from "../assets/topics/topic-office.jpg"; // 1. Chủ đề — Văn phòng
import topicFactory from "../assets/topics/topic-factory.jpg"; // 2. Chủ đề — Nhà máy & sản xuất
import topicLogistics from "../assets/topics/topic-logistics.jpg"; // 3. Chủ đề — Kho vận & Logistics
import topicBusiness from "../assets/topics/topic-business.jpg"; // 4. Chủ đề — Kinh doanh
import topicRestaurant from "../assets/topics/topic-restaurant.jpg"; // 5. Chủ đề — Nhà hàng & dịch vụ
import topicTravel from "../assets/topics/topic-travel.jpg"; // 6. Chủ đề — Du lịch
import "./TopicSpotlight.css";

type CatalogLesson = {
  id: number | null;
  lesson_number: number;
  title: string;
  available: boolean;
  estimated_minutes: number | null;
};
type TopicCourse = {
  id: number | null;
  code: string;
  title: string;
  description: string;
  category: "topic" | "hsk";
  icon: string;
  planned_lessons: number;
  published_lessons: number;
  is_active: boolean;
  lessons: CatalogLesson[];
};
type CatalogResponse = { courses: TopicCourse[] };

const OrderedTopicPhotos = [
  topicOffice,
  topicFactory,
  topicLogistics,
  topicBusiness,
  topicRestaurant,
  topicTravel,
];

const art: Record<string, string> = {
  CD_VANPHONG_26: topicOffice,
  CD_NHAMAY_26: topicFactory,
  CD_KHOVAN_26: topicLogistics,
  CD_KINHDOANH_26: topicBusiness,
  CD_NHAHANG_26: topicRestaurant,
  CD_DULICH_26: topicTravel,
};
const icons: Record<string, string> = {
  CD_VANPHONG_26: "💼",
  CD_NHAMAY_26: "🏭",
  CD_KHOVAN_26: "📦",
  CD_KINHDOANH_26: "🤝",
  CD_NHAHANG_26: "🍽️",
  CD_DULICH_26: "✈️",
};

export default function TopicSpotlight() {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<TopicCourse[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiRequest("/catalog/courses") as CatalogResponse;
      if (!Array.isArray(response?.courses)) throw new Error("Dữ liệu thư viện không hợp lệ.");
      // Only real courses in the database. No placeholder courses or invented lessons.
      setCourses(response.courses.filter(course => course.category === "topic" && course.id !== null));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải danh sách khóa học.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const ready = courses.reduce((sum, c) => sum + c.published_lessons, 0);

  return (
    <section className="cla-section cla-topic-live-section" id="cla-topics" aria-labelledby="cla-topics-title">
      <div className="cla-section-heading cla-topic-live-heading">
        <div>
          <span className="cla-eyebrow">HỌC THEO NGÀNH NGHỀ VÀ TÌNH HUỐNG</span>
          <h2 id="cla-topics-title">Chủ đề phổ biến</h2>
          <p>Khám phá các khóa chủ đề thật. Bài được Teacher xuất bản sẽ mở để học ngay.</p>
        </div>
        <button className="cla-topic-library-link" type="button" onClick={() => navigate("/library")}>
          Xem thư viện khóa học <span aria-hidden="true">→</span>
        </button>
      </div>
      {!loading && !error && courses.length > 0 && <div className="cla-topic-counters" aria-live="polite">
        <span>📚 {courses.length} khóa chủ đề</span>
        <span>✅ {ready} bài có thể học</span>
        {ready === 0 && <span>🔒 Chưa có bài được mở</span>}
      </div>}
      {loading && <p className="cla-topic-message" role="status">Đang tải sáu khóa chủ đề từ thư viện...</p>}
      {error && <div className="cla-topic-message cla-topic-error" role="alert">
        <span>Không tải được khóa chủ đề: {error}</span>
        <button type="button" onClick={() => void refresh()}>Thử lại</button>
      </div>}
      {!loading && !error && courses.length === 0 && <div className="cla-topic-message">
        Chưa tìm thấy khóa chủ đề trong database. Hãy kiểm tra việc nhập sáu khóa và kích hoạt khóa trên trang Teacher.
        <button type="button" onClick={() => navigate("/library")}>Mở thư viện →</button>
      </div>}
      {!loading && !error && courses.length > 0 && <div className="cla-topic-grid cla-topic-real-grid">
        {courses.map((course, idx) => {
          const isOpen = expanded === course.code;
          const openCount = course.published_lessons;
          const planned = course.planned_lessons || course.lessons.length;
          const available = course.is_active && openCount > 0;
          const coverImg = art[course.code] || OrderedTopicPhotos[idx % OrderedTopicPhotos.length];
          return <article key={course.code} className={`cla-topic-real-card ${isOpen ? "cla-topic-real-expanded" : ""}`}>
            <div className="cla-topic-real-cover">
              <div className="cla-topic-real-copy">
                <span className="cla-topic-real-icon">{icons[course.code] || course.icon || "📚"} CHỦ ĐỀ THỰC HÀNH</span>
                <h3>{course.title}</h3>
                <p>{course.description || "Giao tiếp tiếng Trung theo tình huống thực tế."}</p>
              </div>
              <div className="cla-topic-real-thumb">
                <img src={coverImg} alt={course.title} loading="lazy" />
              </div>
            </div>
            <div className="cla-topic-real-footer">
              <div className="cla-topic-real-stats">
                <span>📖 {planned} bài</span>
                <span className={available ? "cla-topic-stat-ready" : "cla-topic-stat-locked"}>
                  {available ? `✓ ${openCount} bài đã mở` : course.is_active ? "🔒 Chờ xuất bản" : "🔒 Khóa chưa kích hoạt"}
                </span>
              </div>
              <div className="cla-topic-real-progress" role="progressbar" aria-label={`Số bài đã mở của ${course.title}`} aria-valuemin={0} aria-valuemax={planned || 1} aria-valuenow={Math.min(openCount, planned || 1)}>
                <span style={{ width: `${planned ? Math.min(100, openCount / planned * 100) : 0}%` }} />
              </div>
              <button className="cla-topic-real-expand" type="button" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : course.code)}>
                {isOpen ? "Thu gọn bài học" : "Xem các bài học"} <span aria-hidden="true">{isOpen ? "↑" : "→"}</span>
              </button>
            </div>
            {isOpen && <div className="cla-topic-real-lessons cla-topic-hsk-list">
              <div className="cla-topic-real-list-title">Bài học — {course.title}<span>{openCount}/{planned} đã mở</span></div>
              {course.lessons.length === 0 && <p className="cla-topic-real-empty">Khóa này chưa có danh sách bài học.</p>}
              {course.lessons.map(lesson => <div className="cla-lesson-row cla-topic-hsk-lesson" key={lesson.lesson_number}>
                <span className="cla-lesson-number">{String(lesson.lesson_number).padStart(2,"0")}</span>
                <div className="cla-lesson-info">
                  <strong>Bài {lesson.lesson_number}: {lesson.title}</strong>
                  <span>{lesson.available ? "Bài học đã được Teacher xuất bản" : "Nội dung chưa được Teacher duyệt hoặc khóa chưa được kích hoạt"}</span>
                  {lesson.available && lesson.estimated_minutes !== null && <small>{lesson.estimated_minutes} phút dự kiến</small>}
                </div>
                <div className="cla-lesson-side">
                  <span className={`cla-status ${lesson.available ? "cla-ready" : "cla-locked"}`}>{lesson.available ? "✓ Đã mở" : "🔒 Chưa mở"}</span>
                  <button disabled={!lesson.available || lesson.id === null} type="button"
                    onClick={() => lesson.id !== null && navigate(`/learn/${lesson.id}`, { state: { returnTo: "/dashboard#cla-topics" } })}
                    aria-label={lesson.available ? `Bắt đầu ${lesson.title}` : `Bài ${lesson.lesson_number} chưa mở`}>
                    {lesson.available ? "Vào học →" : "Khóa"}
                  </button>
                </div>
              </div>)}
            </div>}
          </article>;
        })}
      </div>}
    </section>
  );
}
