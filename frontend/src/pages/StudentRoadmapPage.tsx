import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import koala from "../assets/koala/book.webp";
import face from "../assets/koala/face.webp";
import "./StudentJourney.css";

type Course = { id: number; code: string; title: string; total_lessons: number; is_active: boolean };
type Lesson = { id: number; course_id: number; lesson_number: number; title: string; objective: string | null; estimated_minutes: number; is_published: boolean };
type Progress = { lesson_id: number; status: string; progress_percent: number };
const courseCode = "HSK1_ED_2026";
const errText = (e: unknown) => e instanceof Error ? e.message : "Không thể tải lộ trình.";

export default function StudentRoadmapPage() {
  const navigate = useNavigate();
  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<number[]>([0]);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const list = await apiRequest("/learning/courses") as Course[];
        const target = list.find(c => c.code === courseCode && c.is_active);
        if (!target) throw Error("NEW HSK1 (3.0) hiện chưa được kích hoạt.");
        const [ls, ps] = await Promise.all([
          apiRequest(`/learning/courses/${target.id}/lessons`) as Promise<Lesson[]>,
          apiRequest("/learning/progress") as Promise<Progress[]>,
        ]);
        if (!active) return;
        setCourse(target);
        setLessons(ls.filter(x => x.course_id === target.id && x.is_published));
        setProgress(ps);
      } catch (e) { if (active) setError(errText(e)); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []);
  const byNumber = useMemo(() => new Map(lessons.map(x => [x.lesson_number, x])), [lessons]);
  const byProgress = useMemo(() => new Map(progress.map(x => [x.lesson_id, x])), [progress]);
  const total = Math.max(15, course?.total_lessons || 0);
  const completed = lessons.filter(x => { const p = byProgress.get(x.id); return p?.status === "completed" || (p?.progress_percent || 0) >= 100; }).length;
  const groups = Array.from({ length: Math.ceil(total / 5) }, (_, i) => Array.from({ length: Math.min(5, total - i * 5) }, (_, j) => i * 5 + j + 1));
  const toggle = (i: number) => setOpen(old => old.includes(i) ? old.filter(v => v !== i) : [...old, i]);
  return <div className="sj-shell">
    <aside className="sj-rail"><button className="sj-brand" onClick={() => navigate("/dashboard")}><img src={face} alt=""/><strong>ChineseLearning<span>AI</span></strong></button><nav><button onClick={() => navigate("/dashboard")}>⌂ <span>Trang chủ</span></button><button className="active" onClick={() => navigate("/roadmap")}>▤ <span>Lộ trình</span></button><button onClick={() => navigate("/library")}>▣ <span>Thư viện khóa học</span></button><button onClick={() => navigate("/review")}>♧ <span>Ôn tập</span></button></nav><div className="sj-rail-character"><img src={koala} alt="Gấu koala đang đọc sách"/><p>Mỗi bài một bước nhỏ, mỗi ngày tiến bộ một chút!</p></div></aside>
    <main className="sj-main">
      <header className="sj-page-header"><button className="sj-plain" onClick={() => navigate("/dashboard")}>← Về trang chủ</button><span>NEW HSK1 (3.0) · Giáo trình Teacher kiểm duyệt</span></header>
      <section className="sj-roadmap-intro"><div><span className="sj-chip">LỘ TRÌNH HỌC TIẾNG TRUNG</span><h1>Hành trình NEW HSK1<br/><em>của riêng bạn</em></h1><p>Học từ nền tảng đến giao tiếp, với những bài đã được Teacher kiểm duyệt và xuất bản.</p><div className="sj-progress-rail"><span style={{ width:`${total ? completed/total*100 : 0}%` }} /></div><small>{completed}/{total} bài đã hoàn thành · {lessons.length}/{total} bài đã được xuất bản</small></div><img src={koala} alt="Gấu koala học tiếng Trung"/></section>
      <div className="sj-level-pills"><span className="selected">HSK 1</span>{[2,3,4,5,6].map(v => <span key={v} className="unavailable">HSK {v} · Chưa triển khai</span>)}</div>
      {loading && <p className="sj-info">Đang lấy dữ liệu NEW HSK1...</p>}
      {error && <div className="sj-error" role="alert">{error}</div>}
      {!loading && !error && groups.map((items, i) => <section className="sj-group" key={i}>
        <button className="sj-group-head" type="button" onClick={() => toggle(i)} aria-expanded={open.includes(i)}><div className="sj-group-icon">{i===0?"✦":"✧"}</div><div><small>CHẶNG {i+1}</small><h2>Bài {items[0]}–{items[items.length-1]}</h2><p>Tiến trình học theo thứ tự giáo trình NEW HSK1</p></div><b>{items.filter(n => {const l=byNumber.get(n);const p=l?byProgress.get(l.id):null;return p?.status==="completed"||(p?.progress_percent||0)>=100;}).length}/{items.length}</b><span>{open.includes(i)?"⌃":"⌄"}</span></button>
        {open.includes(i) && <div className="sj-group-body">{items.map(n => {
          const l = byNumber.get(n); const p = l ? byProgress.get(l.id) : null; const done = p?.status==="completed" || (p?.progress_percent||0)>=100;
          // A draft or missing lesson is always locked. Never leak unapproved content.
          const status = !l ? "Chờ Teacher duyệt" : done ? "✓ Hoàn thành" : (p?.progress_percent||0)>0 ? "Tiếp tục học" : "Bắt đầu";
          return <article className={`sj-roadmap-item ${!l?"is-locked":""}`} key={n}><div className="sj-lesson-number">{l ? "▶" : "🔒"}</div><div className="sj-item-info"><strong>Bài {n}: {l?.title || "Đang chuẩn bị nội dung"}</strong><p>{l?.objective || "Chưa xuất bản · Chỉ mở sau khi Teacher kiểm duyệt"}</p>{l && <small>{l.estimated_minutes || 15} phút dự kiến · {Math.max(0,Math.min(100,p?.progress_percent||0))}% đã học</small>}</div><button disabled={!l} onClick={() => l && navigate(`/learn/${l.id}`)}>{status} <span>{l ? "→" : ""}</span></button></article>;
        })}</div>}</section>)}
      <div className="sj-footnote">Lộ trình hiển thị 15 vị trí bài học theo giáo trình. Những bài chưa xuất bản chỉ hiển thị dưới dạng vị trí khóa, không chứa nội dung AI tự tạo.</div>
    </main>
  </div>;
}
