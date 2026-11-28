import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import "./TeacherBatchPublishPage.css";

type Check = { key: string; label: string; ok: boolean; detail: string };
type TopicCourse = { id: number; code: string; title: string; lessons: number; published: number; is_active: boolean };
type TopicLesson = {
  id: number; course_id: number; course_code: string; lesson_number: number;
  title: string; is_published: boolean; can_publish: boolean; review_token: string;
  checks: Check[]; grammar_required: boolean; source_mode: string;
  counts: { vocabulary: number; dialogue_lines: number; exercises: number; grammar_points: number };
};
type ReviewData = { courses: TopicCourse[]; lessons: TopicLesson[]; notice: string };
type PublishResult = { published: number; blocked: number; results: { lesson_id: number; status: string; message: string }[]; notice: string };
const message = (err: unknown) => err instanceof Error ? err.message : "Không thể hoàn tất thao tác.";

export default function TeacherBatchPublishPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<ReviewData | null>(null);
  const [activeCode, setActiveCode] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [expanded, setExpanded] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [results, setResults] = useState<PublishResult | null>(null);
  const [mode, setMode] = useState<"publish" | "activate" | null>(null);
  const [agree, setAgree] = useState([false, false, false, false]);
  const [confirmation, setConfirmation] = useState("");
  const [filter, setFilter] = useState<"all" | "ready" | "blocked" | "published">("all");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await apiRequest("/teacher/topic-batch/review") as ReviewData;
      setData(response);
      setActiveCode(code => response.courses.some(c => c.code === code) ? code : response.courses[0]?.code || "");
      // Previously selected tokens must never survive a server-side content change.
      setSelected([]);
      setExpanded([]);
    } catch (err) { setError(message(err)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const course = data?.courses.find(c => c.code === activeCode);
  const courseLessons = useMemo(() => (data?.lessons || []).filter(l => l.course_code === activeCode), [data, activeCode]);
  const ready = useMemo(() => courseLessons.filter(l => l.can_publish && !l.is_published), [courseLessons]);
  const blocked = courseLessons.filter(l => !l.can_publish && !l.is_published);
  const shown = courseLessons.filter(l => filter === "all" ||
    (filter === "ready" && l.can_publish && !l.is_published) ||
    (filter === "blocked" && !l.can_publish && !l.is_published) ||
    (filter === "published" && l.is_published));
  const selectedLessons = ready.filter(l => selected.includes(l.id));
  const phrase = mode === "publish" ? `XUAT BAN ${selectedLessons.length} BAI` : `KICH HOAT ${activeCode}`;

  function chooseCourse(code: string) {
    setActiveCode(code); setSelected([]); setExpanded([]); setResults(null);
    setError(""); setNotice(""); setFilter("all"); setMode(null);
  }
  function toggleLesson(id: number) {
    setSelected(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id]);
    setResults(null);
  }
  function openModal(next: "publish" | "activate") {
    setMode(next); setAgree([false, false, false, false]); setConfirmation(""); setError("");
  }
  async function publish() {
    if (!course || selectedLessons.length === 0 || busy) return;
    const items = selectedLessons.map(l => ({ lesson_id: l.id, review_token: l.review_token }));
    setBusy(true); setError(""); setNotice(""); setResults(null);
    try {
      const result = await apiRequest("/teacher/topic-batch/publish", {
        method: "POST", body: JSON.stringify({
          course_code: course.code, items,
          confirmed_source: agree[0], confirmed_hanzi_pinyin_vi: agree[1],
          confirmed_activities: agree[2], confirmed_publish: agree[3], confirmation,
        }),
      }) as PublishResult;
      setMode(null); setResults(result);
      setNotice(`Đã xuất bản ${result.published} bài; ${result.blocked} bài chưa đạt hoặc đã thay đổi. Chưa tự kích hoạt khóa học.`);
      await refresh();
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  async function activate() {
    if (!course || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest(`/teacher/topic-batch/courses/${course.code}/activate`, {
        method: "POST", body: JSON.stringify({ confirmation }),
      }) as { message: string };
      setMode(null); setNotice(result.message);
      await refresh();
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }

  return <div className="tbp-page">
    <header className="tbp-topbar">
      <button onClick={() => navigate("/teacher/lessons")}>← Danh sách bài học</button>
      <span>TEACHER CENTER / V15.2</span>
      <button onClick={() => void refresh()} disabled={busy || loading}>↻ Làm mới kiểm tra</button>
    </header>
    <main className="tbp-main">
      <div className="tbp-hero">
        <div><span className="tbp-eyebrow">✦ KIỂM DUYỆT HỌC LIỆU</span>
          <h1>Xuất bản nhiều bài, <em>kiểm soát từng nội dung.</em></h1>
          <p>Kiểm tra từng bài bằng đúng quy tắc Teacher hiện tại. Chỉ bài đạt mới được chọn; mọi lần xuất bản đều có nhật ký.</p>
          <div className="tbp-hero-links"><button onClick={() => navigate("/teacher/topic-v15")}>Quản lý 60 bài →</button><button onClick={() => navigate("/library")}>Xem thư viện học viên →</button></div>
        </div><div className="tbp-hero-illustration" aria-hidden="true">🐨<small>Teacher Studio</small></div>
      </div>
      {error && <div role="alert" className="tbp-alert error">{error}</div>}
      {notice && <div role="status" className="tbp-alert success">{notice}</div>}
      {results && results.blocked > 0 && <div className="tbp-alert warning">
        <strong>Bài không được xuất bản:</strong>
        <ul>{results.results.filter(r => r.status === "blocked").map(r => <li key={r.lesson_id}>ID {r.lesson_id}: {r.message}</li>)}</ul>
      </div>}
      {loading ? <p className="tbp-loading">Đang đọc điều kiện kiểm duyệt từ database...</p> : !data || !data.courses.length ?
        <p className="tbp-alert warning">Chưa tìm thấy sáu khóa chủ đề. Hãy kiểm tra trang Quản lý khóa học.</p> : <>
        <div className="tbp-course-pills" aria-label="Chọn khóa chủ đề">
          {data.courses.map(c => <button key={c.code} className={c.code === activeCode ? "selected" : ""} onClick={() => chooseCourse(c.code)}>
            {c.title}<span>{c.published}/{c.lessons}</span>
          </button>)}
        </div>
        <div className="tbp-summary">
          <div><span>Bài học trong khóa</span><strong>{courseLessons.length}</strong></div>
          <div><span>Đã xuất bản</span><strong>{course?.published || 0}</strong></div>
          <div><span>Đạt kiểm tra</span><strong>{ready.length}</strong></div>
          <div><span>Cần sửa nội dung</span><strong>{blocked.length}</strong></div>
        </div>
        <section className="tbp-panel">
          <div className="tbp-section-title"><div><h2>Danh sách kiểm duyệt</h2>
            <p>Ngữ pháp là mục tùy chọn cho sáu khóa giao tiếp. Từ vựng cần 8–10 mục, Pinyin, nghĩa, bài khóa và bài tập hợp lệ.</p></div>
            <select aria-label="Lọc trạng thái bài" value={filter} onChange={(e: ChangeEvent<HTMLSelectElement>) => setFilter(e.target.value as typeof filter)}>
              <option value="all">Tất cả bài</option><option value="ready">Đạt kiểm tra</option>
              <option value="blocked">Cần bổ sung</option><option value="published">Đã xuất bản</option>
            </select>
          </div>
          <div className="tbp-select-bar"><label>
            <input type="checkbox" checked={ready.length > 0 && ready.every(l => selected.includes(l.id))}
              disabled={!ready.length || busy} onChange={(e: ChangeEvent<HTMLInputElement>) => setSelected(e.target.checked ? ready.map(l => l.id) : [])}/>
            Chọn tất cả {ready.length} bài đạt điều kiện
          </label><span>Đã chọn <b>{selectedLessons.length}</b> bài (tối đa 10 mỗi khóa)</span></div>
          <div className="tbp-lesson-list">{shown.map(l => {
            const fail = l.checks.filter(c => !c.ok);
            const open = expanded.includes(l.id);
            return <article key={l.id} className={`tbp-lesson ${l.can_publish && !l.is_published ? "ready" : ""}`}>
              <div className="tbp-lesson-main">
                <input type="checkbox" aria-label={`Chọn Bài ${l.lesson_number}`} checked={selected.includes(l.id)}
                  disabled={l.is_published || !l.can_publish || busy} onChange={() => toggleLesson(l.id)}/>
                <div className="tbp-lesson-no">{String(l.lesson_number).padStart(2, "0")}</div>
                <div className="tbp-lesson-body"><strong>{l.title}</strong><small>
                  {l.counts.vocabulary} từ · {l.counts.dialogue_lines} câu bài khóa · {l.counts.exercises} bài tập · Ngữ pháp {l.grammar_required ? "bắt buộc" : "tùy chọn"}
                </small></div>
                <span className={`tbp-status ${l.is_published ? "published" : l.can_publish ? "ready" : "blocked"}`}>
                  {l.is_published ? "Đã xuất bản" : l.can_publish ? "Đạt kiểm tra" : `Thiếu ${fail.length} điều kiện`}
                </span>
                <button className="tbp-details" onClick={() => setExpanded(old => open ? old.filter(x => x !== l.id) : [...old, l.id])}>{open ? "Thu gọn" : "Chi tiết"} ⌄</button>
              </div>
              {open && <div className="tbp-checks">
                {l.checks.map(c => <div key={c.key} className={c.ok ? "ok" : "needs"}><span>{c.ok ? "✓" : "!"}</span><div><b>{c.label}</b><small>{c.detail}</small></div></div>)}
                <button onClick={() => navigate(`/teacher/lessons/${l.id}`)}>Mở chỉnh sửa bài {l.lesson_number} ↗</button>
              </div>}
            </article>;
          })}{!shown.length && <p className="tbp-empty">Không có bài phù hợp với bộ lọc.</p>}</div>
          <div className="tbp-actions"><span>Teacher cần xem chi tiết các bài đã chọn trước khi duyệt.</span>
            <button disabled={selectedLessons.length === 0 || busy} onClick={() => openModal("publish")}>Kiểm duyệt &amp; xuất bản {selectedLessons.length} bài →</button></div>
        </section>
        <section className="tbp-activation">
          <div><span className="tbp-eyebrow">BƯỚC RIÊNG SAU KHI XUẤT BẢN</span>
            <h2>Kích hoạt khóa chủ đề</h2>
            <p>{course?.is_active ? "Khóa đang hoạt động. Học viên chỉ truy cập được những bài đã xuất bản." :
              "Khóa chưa kích hoạt. Dù có bài đã xuất bản, học viên vẫn chưa mở được; Teacher phải kích hoạt riêng."}</p>
          </div><button disabled={busy || !!course?.is_active || !course?.published} onClick={() => openModal("activate")}>
            {course?.is_active ? "✓ Đang hoạt động" : "Kích hoạt khóa học →"}
          </button>
        </section>
      </>}
    </main>
    {mode && <div className="tbp-modal-backdrop" onMouseDown={(e: MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget && !busy) setMode(null); }}>
      <section className="tbp-modal" role="dialog" aria-modal="true" aria-labelledby="tbp-modal-title">
        <button className="tbp-close" aria-label="Đóng" disabled={busy} onClick={() => setMode(null)}>×</button>
        <span className="tbp-eyebrow">TEACHER XÁC NHẬN</span>
        <h2 id="tbp-modal-title">{mode === "publish" ? `Xuất bản ${selectedLessons.length} bài đã chọn` : `Kích hoạt ${course?.title}`}</h2>
        <p>{mode === "publish" ? "Các bài đã chọn đều đạt bảng kiểm tra tại thời điểm xem trước. Hệ thống sẽ kiểm tra lại trên máy chủ trước khi xuất bản từng bài." :
          `Khóa hiện có ${course?.published || 0} bài đã xuất bản. Sau khi kích hoạt, những bài đó sẽ mở cho học viên; bài nháp vẫn bị khóa.`}</p>
        {mode === "publish" && <div className="tbp-modal-checks">
          {["Tôi đã tự đối chiếu nguồn và nội dung từng bài được chọn.",
            "Tôi đã kiểm tra chữ Hán, Pinyin và nghĩa tiếng Việt.",
            "Tôi đã kiểm tra bài khóa (hội thoại), bài luyện và đáp án.",
            "Tôi chịu trách nhiệm xuất bản các bài đã chọn; đây là học liệu Teacher kiểm duyệt."].map((txt, i) => <label key={i}>
              <input type="checkbox" checked={agree[i]} onChange={(e: ChangeEvent<HTMLInputElement>) => setAgree(old => old.map((x, j) => i === j ? e.target.checked : x))}/>{txt}
            </label>)}
        </div>}
        <label className="tbp-phrase">Nhập chính xác <strong>{phrase}</strong>
          <input autoFocus value={confirmation} onChange={(e: ChangeEvent<HTMLInputElement>) => setConfirmation(e.target.value)} placeholder="Nhập mã xác nhận"/>
        </label>
        <div className="tbp-modal-actions"><button disabled={busy} onClick={() => setMode(null)}>Hủy</button>
          <button disabled={busy || confirmation !== phrase || (mode === "publish" && !agree.every(Boolean))}
            onClick={() => void (mode === "publish" ? publish() : activate())}>{busy ? "Đang thực hiện..." : mode === "publish" ? "Xác nhận xuất bản" : "Xác nhận kích hoạt"}</button>
        </div>
      </section>
    </div>}
  </div>;
}
