import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import koala from "../assets/koala/book.webp";
import topicOffice from "../assets/topics/topic-office.jpg";
import topicFactory from "../assets/topics/topic-factory.jpg";
import topicLogistics from "../assets/topics/topic-logistics.jpg";
import topicBusiness from "../assets/topics/topic-business.jpg";
import topicRestaurant from "../assets/topics/topic-restaurant.jpg";
import topicTravel from "../assets/topics/topic-travel.jpg";
import StudentAppLayout from "../components/StudentAppLayout";
import "./CourseLibraryPage.css";

const TOPIC_COVER_MAP: Record<string, string> = {
  CD_VANPHONG_26: topicOffice,
  CD_NHAMAY_26: topicFactory,
  CD_KHOVAN_26: topicLogistics,
  CD_KINHDOANH_26: topicBusiness,
  CD_NHAHANG_26: topicRestaurant,
  CD_DULICH_26: topicTravel,
};

type LessonInfo = { lesson_number: number; id: number | null; title: string; estimated_minutes: number | null; available: boolean };
type CourseInfo = {
  id: number | null; code: string; title: string; description: string;
  category: "hsk" | "topic"; icon: string; planned_lessons: number;
  published_lessons: number; total_created: number; is_active: boolean;
  status: "available" | "preparing"; lessons: LessonInfo[];
};
type Catalog = { courses: CourseInfo[]; total_courses: number; note: string };
const desc = (e: unknown) => e instanceof Error ? e.message : "Không tải được danh mục khóa học.";

export default function CourseLibraryPage() {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<CourseInfo[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState<"all" | "hsk" | "topic">("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    apiRequest("/catalog/courses").then(data => {
      if (active) setCourses((data as Catalog).courses);
    }).catch(e => { if (active) setError(desc(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const visible = useMemo(() => courses.filter(c =>
    (category === "all" || c.category === category) &&
    `${c.title} ${c.description}`.toLocaleLowerCase("vi").includes(keyword.toLocaleLowerCase("vi").trim())
  ), [courses, category, keyword]);
  const topicCount = courses.filter(c => c.category === "topic").length;
  return <StudentAppLayout>
    <main className="cl-v15-main cl-v15-embedded">
      <div className="cl-v15-eyebrow">CHINESELEARNINGAI / THƯ VIỆN</div>
      <header className="cl-v15-hero"><div><span className="cl-v15-pill">✦ Khám phá hành trình của bạn</span><h1>Chọn điều bạn muốn <em>chinh phục.</em></h1><p>Giáo trình HSK và những tình huống giao tiếp thực tế. Các bài học được Teacher duyệt mới có thể bắt đầu.</p><div className="cl-v15-hero-stats"><span><b>{topicCount}</b> khóa chủ đề</span><span><b>10</b> bài / chủ đề</span><span><b>8–10</b> từ mới / bài (mục tiêu)</span></div></div><img src={koala} alt="Koala đồng hành học tiếng Trung" /></header>
      <section className="cl-v15-filter" aria-label="Tìm và lọc khóa học"><label className="cl-v15-search">⌕ <input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="Tìm khóa hoặc kỹ năng bạn muốn học..." aria-label="Tìm khóa học" /></label><div className="cl-v15-filters">{([['all','Tất cả'], ['hsk','Giáo trình HSK'],['topic','Theo chủ đề']] as const).map(([value,label]) => <button key={value} type="button" className={category===value?'active':''} onClick={() => setCategory(value)}>{label}</button>)}</div></section>
      {loading && <div className="cl-v15-message">Đang tải khóa học từ database...</div>}
      {error && <div role="alert" className="cl-v15-error">{error} — Hãy kiểm tra API backend đã khởi động.</div>}
      {!loading && !error && <><div className="cl-v15-section"><div><span>CHƯƠNG TRÌNH HỌC TẬP</span><h2>Khóa học dành cho bạn</h2></div><small>{visible.length} khóa đang hiển thị</small></div><div className="cl-v15-grid">{visible.map((course, index) => {
          const coverPhoto = TOPIC_COVER_MAP[course.code];
          return <article key={course.code} className="cl-v15-card">
          <div className={`cl-v15-card-visual color-${index%6}`}>{coverPhoto ? <img src={coverPhoto} alt={course.title} className="cl-v15-card-photo" loading="lazy" /> : <span className="cl-v15-card-emoji" aria-hidden>{course.icon}</span>}<span className="cl-v15-type">{course.category==='hsk'?'GIÁO TRÌNH':'CHỦ ĐỀ THỰC HÀNH'}</span></div>
          <div className="cl-v15-card-content"><h3>{course.title}</h3><p>{course.description || 'Học tiếng Trung theo từng tình huống thực tế.'}</p><div className="cl-v15-metrics"><span>▣ {course.planned_lessons} bài dự kiến</span><span>✓ {course.published_lessons} bài có thể học</span></div><div className="cl-v15-progress"><span style={{width:`${course.planned_lessons?course.published_lessons/course.planned_lessons*100:0}%`}} /></div><div className="cl-v15-actions"><span className={course.published_lessons?'cl-v15-ready':'cl-v15-pending'}>{course.published_lessons?'Có bài đã mở':'Đang hoàn thiện'}</span>{course.id ? <button onClick={() => setExpanded(expanded===course.code?null:course.code)} aria-expanded={expanded===course.code}>{expanded===course.code?'Thu gọn':'Xem các bài'} →</button> : <span className="cl-v15-muted">Sắp ra mắt</span>}</div></div>
          {expanded===course.code && <div className="cl-v15-lessons"><div className="cl-v15-lessons-title">Danh sách bài học</div>{course.lessons.map(l => <div key={l.lesson_number} className="cl-v15-lesson"><span className="cl-v15-lesson-number">{String(l.lesson_number).padStart(2,'0')}</span><span className="cl-v15-lesson-text">{l.title}{l.estimated_minutes!==null && <small>{l.estimated_minutes} phút</small>}</span><button disabled={!l.available||l.id===null} onClick={() => l.id&&navigate(`/learn/${l.id}`, { state: { returnTo: "/library" } })}>{l.available?'Bắt đầu →':'🔒'}</button></div>)}</div>}
        </article>;
        })}</div>{visible.length===0&&<div className="cl-v15-message">Không tìm thấy khóa học phù hợp.</div>}</>}
      <footer className="cl-v15-footer">Khóa học và bài học chưa được duyệt chỉ hiển thị trạng thái. ChineseLearningAI không tự công bố học liệu nháp.</footer>
    </main>
  </StudentAppLayout>;
}
