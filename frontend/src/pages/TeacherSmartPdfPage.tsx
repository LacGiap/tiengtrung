import SmartPdfApplyPanel from "../components/SmartPdfApplyPanel";
import SmartPdfContentEditor from "../components/SmartPdfContentEditor";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { API_URL, apiRequest } from "../services/api";
import "./TeacherSmartPdfPage.css";

type PdfInfo = { id: number; course_id?: number; original_filename: string; page_count: number };
type CourseOption = { id: number; code: string; title: string; is_active?: boolean };
type LessonOption = { id: number; course_id?: number; course_code: string; course_title: string; lesson_number: number; lesson_title: string };
type NewLessonDraft = { courseId: number; title: string; lessonNumber: string; objective: string };
type ContentPage = {
  pdf_page: number; page_kind: string;
  lesson: { number: number | null; title: string | null; confidence: number; evidence: string | null };
  vocabularies: Record<string, unknown>[];
  dialogues: Record<string, unknown>[];
  readings: Record<string, unknown>[];
  grammar_points: Record<string, unknown>[];
  exercises: Record<string, unknown>[];
  other_text: string[]; warnings: string[];
};
type PageRecord = { data: ContentPage; reviewed: boolean; model: string };
type Group = {
  first_page: number; pages: number[]; page_roles: string[];
  lesson_title: string | null; lesson_number: number | null; confidence: number;
  evidence: string | null; reviewed: boolean; is_frontmatter: boolean;
  linked_lesson_id: number | null;
  counts: { vocabularies: number; dialogues: number; readings: number; grammar_points: number; exercises: number };
};
type Job = {
  id: number; page_spec: string; selected_pages: number[]; completed: number; total: number;
  next_page: number | null; groups: Group[]; page_results: Record<string, PageRecord>;
  last_error: string | null;
};
type JobSummary = Pick<Job, "id" | "page_spec" | "completed" | "total">;
const describe = (e: unknown) => e instanceof Error ? e.message : String(e);
const endpoint = (id: number) => `/teacher/materials/${id}`;

export default function TeacherSmartPdfPage() {
  const { materialId } = useParams();
  const id = Number(materialId);
  const navigate = useNavigate();
  const [info, setInfo] = useState<PdfInfo | null>(null);
  const [pageSpec, setPageSpec] = useState("17-20");
  const [jobList, setJobList] = useState<JobSummary[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [lessons, setLessons] = useState<LessonOption[]>([]);
  const [selectedPage, setSelectedPage] = useState(1);
  const [preview, setPreview] = useState<string | null>(null);
  const [editor, setEditor] = useState("");
  const [linkedChoices, setLinkedChoices] = useState<Record<number, number>>({});
  const [newLessonDrafts, setNewLessonDrafts] = useState<Record<number, NewLessonDraft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) return;
    let alive = true;
    void Promise.all([
      apiRequest(`${endpoint(id)}/info`) as Promise<PdfInfo>,
      apiRequest(`${endpoint(id)}/smart-jobs`) as Promise<JobSummary[]>,
      apiRequest(`${endpoint(id)}/smart-candidate-lessons`) as Promise<LessonOption[]>,
      apiRequest("/teacher/courses").catch(() => []) as Promise<CourseOption[]>,
    ]).then(([pdf, jobs, options, courseList]) => {
      if (!alive) return;
      setInfo(pdf); setJobList(jobs); setLessons(options); setCourses(courseList);
      setPageSpec(pdf.page_count < 20 ? "1-2" : "17-20");
      if (jobs.length) void apiRequest(`${endpoint(id)}/smart-jobs/${jobs[0].id}`)
        .then(value => {
          if (!alive) return;
          const loaded = value as Job;
          setJob(loaded);
          if (loaded.selected_pages?.length) setSelectedPage(loaded.selected_pages[0]);
        });
    }).catch(e => { if (alive) setError(describe(e)); });
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    const rec = job?.page_results?.[String(selectedPage)];
    setEditor(rec ? JSON.stringify(rec.data, null, 2) : "");
  }, [job?.id, selectedPage, job?.page_results]);

  useEffect(() => {
    if (!info || selectedPage < 1 || selectedPage > info.page_count) { setPreview(null); return; }
    const controller = new AbortController();
    let url: string | null = null;
    setPreview(null);
    const token = localStorage.getItem("access_token");
    void fetch(`${API_URL}${endpoint(id)}/pages/${selectedPage}/preview`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store", signal: controller.signal,
    }).then(async r => { if (!r.ok) throw Error(`Không thể mở ảnh trang ${selectedPage}`); return r.blob(); })
      .then(blob => { if (!controller.signal.aborted) { url = URL.createObjectURL(blob); setPreview(url); } })
      .catch(e => { if (!controller.signal.aborted) setError(describe(e)); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, info, selectedPage]);

  const rec = job?.page_results[String(selectedPage)] ?? null;
  const isDirty = Boolean(rec && editor !== JSON.stringify(rec.data, null, 2));
  const switchPage = (next: number) => {
    if (isDirty && !window.confirm("Có thay đổi chưa lưu trên trang hiện tại. Bỏ những thay đổi này?")) return;
    setSelectedPage(next);
    setError("");
  };
  const reloadJobs = async () => setJobList((await apiRequest(`${endpoint(id)}/smart-jobs`)) as JobSummary[]);
  const loadJob = async (jobId: number) => {
    if (busy || (isDirty && !window.confirm("Bỏ các thay đổi chưa lưu?"))) return;
    setBusy(true); setError("");
    try {
      const value = await apiRequest(`${endpoint(id)}/smart-jobs/${jobId}`) as Job;
      setJob(value); setSelectedPage(value.selected_pages[0]);
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };
  const createJob = async () => {
    if (busy || running) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const value = await apiRequest(`${endpoint(id)}/smart-jobs`, {
        method: "POST", body: JSON.stringify({ pages: pageSpec }),
      }) as Job;
      setJob(value); setSelectedPage(value.selected_pages[0]);
      await reloadJobs();
      setMessage(`Đã tạo bản nháp #${value.id}. Chưa gửi trang nào lên Gemini.`);
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };
  const extractPages = async (all: boolean) => {
    if (!job || busy || running || isDirty || job.next_page === null) return;
    setRunning(true); setError(""); setMessage("");
    let active = job;
    try {
      do {
        setMessage(`Đang xử lý trang ${active.next_page} (${active.completed}/${active.total} trang đã xong).`);
        active = await apiRequest(`${endpoint(id)}/smart-jobs/${active.id}/extract-next`, { method: "POST" }) as Job;
        setJob(active);
        if (active.next_page !== null) setSelectedPage(active.next_page);
      } while (all && active.next_page !== null);
      setMessage(active.next_page === null
        ? `Đã đọc đủ ${active.total} trang. Hãy đối chiếu từng trang với PDF trước khi liên kết bài học.`
        : `Đã lưu ${active.completed}/${active.total} trang vào bản nháp.`);
      await reloadJobs();
    } catch (e) { setError(`${describe(e)} Các trang đã xong vẫn được giữ. Có thể trích xuất tiếp sau.`); }
    finally { setRunning(false); }
  };
  const extractSinglePage = async (page: number) => {
    if (!job || busy || running || isDirty) return;
    setRunning(true); setError(""); setMessage(`Đang trích xuất riêng trang ${page}...`);
    try {
      const updated = await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}/pages/${page}/extract`, { method: "POST" }) as Job;
      setJob(updated);
      setSelectedPage(page);
      setMessage(`Đã trích xuất xong trang ${page}. Hãy đối chiếu với PDF rồi bấm duyệt trang.`);
      await reloadJobs();
    } catch (e) { setError(describe(e)); }
    finally { setRunning(false); }
  };
  const removePage = async (page: number) => {
    if (!job || busy || running) return;
    if (job.selected_pages.length <= 1) {
      setError("Bản nháp cần giữ lại ít nhất 1 trang.");
      return;
    }
    if (page === selectedPage && isDirty && !window.confirm("Trang này có thay đổi chưa lưu. Vẫn xóa khỏi bản nháp?")) return;
    if (!window.confirm(`Xóa trang ${page} khỏi bản nháp #${job.id}? (Không ảnh hưởng file PDF gốc)`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}/pages/${page}`, {
        method: "DELETE",
      }) as { message: string; job: Job };
      setJob(res.job);
      if (page === selectedPage || !res.job.selected_pages.includes(selectedPage)) {
        setSelectedPage(res.job.selected_pages[0]);
      }
      setMessage(res.message);
      await reloadJobs();
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };
  const pruneUnreviewedPages = async () => {
    if (!job || busy || running) return;
    const kept = job.selected_pages.filter(p => Boolean(job.page_results[String(p)]?.reviewed));
    const removed = job.selected_pages.filter(p => !job.page_results[String(p)]?.reviewed);
    if (!kept.length) {
      setError("Chưa có trang nào được kiểm duyệt để giữ lại. Hãy duyệt ít nhất 1 trang trước.");
      return;
    }
    if (!removed.length) {
      setMessage("Tất cả các trang trong bản nháp đều đã được kiểm duyệt.");
      return;
    }
    if (isDirty && !window.confirm("Bạn đang có thay đổi JSON chưa lưu. Bỏ thay đổi chưa lưu và tiếp tục xóa các trang chưa duyệt?")) return;
    if (!window.confirm(
      `Xóa ${removed.length} trang chưa kiểm duyệt (${removed.join(", ")}) khỏi bản nháp?\n\n` +
      `Chỉ giữ lại ${kept.length} trang đã duyệt (${kept.join(", ")}) để liên kết và đẩy lên bài học.`
    )) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}/prune-unreviewed`, {
        method: "POST",
      }) as { message: string; kept_pages: number[]; removed_pages: number[]; job: Job };
      setJob(res.job);
      if (!res.job.selected_pages.includes(selectedPage) && res.job.selected_pages.length > 0) {
        setSelectedPage(res.job.selected_pages[0]);
      }
      setMessage(res.message);
      await reloadJobs();
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };
  const saveReview = async (reviewed: boolean) => {
    if (!job || !rec || busy || running) return;
    let content: unknown;
    try { content = JSON.parse(editor); } catch { setError("JSON chưa đúng cú pháp."); return; }
    if (!content || typeof content !== "object" || Array.isArray(content)) { setError("Nội dung phải là JSON object."); return; }
    if (reviewed && !window.confirm(`Xác nhận đã đối chiếu toàn bộ nội dung trang ${selectedPage} với PDF gốc?`)) return;
    setBusy(true); setError("");
    try {
      const updated = await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}/pages/${selectedPage}`, {
        method: "PUT", body: JSON.stringify({ content, confirm_review: reviewed }),
      }) as Job;
      setJob(updated); setMessage(reviewed ? `Đã duyệt bản nháp trang ${selectedPage}.` : `Đã lưu chỉnh sửa trang ${selectedPage}, chờ kiểm duyệt.`);
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };
  const availableCourses = useMemo(() => {
    const map = new Map<number, { id: number; code: string; title: string }>();
    for (const c of courses) {
      if (c.id && !map.has(c.id)) {
        map.set(c.id, { id: c.id, code: c.code, title: c.title });
      }
    }
    for (const l of lessons) {
      if (l.course_id && !map.has(l.course_id)) {
        map.set(l.course_id, { id: l.course_id, code: l.course_code, title: l.course_title });
      }
    }
    return Array.from(map.values());
  }, [courses, lessons]);

  const reviewedPages = useMemo(
    () => (job ? job.selected_pages.filter(p => Boolean(job.page_results[String(p)]?.reviewed)) : []),
    [job],
  );
  const unreviewedPages = useMemo(
    () => (job ? job.selected_pages.filter(p => !job.page_results[String(p)]?.reviewed) : []),
    [job],
  );

  const getNewDraft = (group: Group): NewLessonDraft => {
    const existing = newLessonDrafts[group.first_page];
    if (existing) return existing;
    const defaultCourseId = availableCourses.find(c => c.code === "HSK1_ED_2026")?.id ?? availableCourses[0]?.id ?? 1;
    return {
      courseId: defaultCourseId,
      title: group.lesson_title?.trim() || `Bài học mới (PDF trang ${group.pages.join("-")})`,
      lessonNumber: "",
      objective: `Nội dung trích xuất từ PDF trang ${group.pages.join(", ")}`,
    };
  };

  const updateNewDraft = (firstPage: number, patch: Partial<NewLessonDraft>, group: Group) => {
    setNewLessonDrafts(prev => ({
      ...prev,
      [firstPage]: { ...getNewDraft(group), ...patch },
    }));
  };

  const createNewLessonAndLink = async (group: Group) => {
    if (!job || busy || running) return;
    const draft = getNewDraft(group);
    if (!draft.title.trim()) {
      setError("Vui lòng nhập tên cho bài học mới.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const payload: Record<string, unknown> = {
        first_page: group.first_page,
        course_id: draft.courseId || undefined,
        title: draft.title.trim(),
        objective: draft.objective.trim() || null,
      };
      if (draft.lessonNumber.trim()) {
        payload.lesson_number = Number(draft.lessonNumber);
      }
      const res = await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}/create-and-link-group`, {
        method: "POST",
        body: JSON.stringify(payload),
      }) as { message: string; lesson: LessonOption; lesson_id: number };

      setLessons(prev => [...prev, res.lesson]);
      setLinkedChoices(prev => ({ ...prev, [group.first_page]: res.lesson_id }));
      setMessage(res.message);
      setJob(await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}`) as Job);
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const linkGroup = async (group: Group) => {
    if (!job || busy || running) return;
    const lessonId = linkedChoices[group.first_page];
    if (lessonId === -1) {
      await createNewLessonAndLink(group);
      return;
    }
    if (!lessonId) { setError("Chọn bài học đích hoặc chọn Tạo bài học mới (ID mới) trước khi liên kết."); return; }
    if (!window.confirm(`Liên kết NHÁP trang ${group.pages.join(", ")} vào bài ID ${lessonId}? Không ghi đè bài học, không xuất bản.`)) return;
    setBusy(true); setError("");
    try {
      const result = await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}/link-group`, {
        method: "POST", body: JSON.stringify({ first_page: group.first_page, lesson_id: lessonId }),
      }) as { message: string };
      setMessage(result.message);
      setJob(await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}`) as Job);
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };
  const exportJson = async () => {
    if (!job) return;
    setError("");
    try {
      const token = localStorage.getItem("access_token");
      const response = await fetch(`${API_URL}${endpoint(id)}/smart-jobs/${job.id}/export`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!response.ok) throw new Error(`Không tải được JSON (${response.status}).`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `smart_pdf_draft_${job.id}.json`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(describe(e)); }
  };

  const counts = useMemo(() => {
    if (!rec) return null;
    const p = rec.data;
    return [p.vocabularies.length, p.dialogues.length, p.readings?.length ?? 0, p.grammar_points.length, p.exercises.length];
  }, [rec]);
  return <main className="smartpdf">
    <header className="smartpdf-head">
      <div><p>TEACHER CENTER / SMART PDF EXTRACTION</p><h1>Trích xuất PDF thông minh</h1>
        <span>{info?.original_filename ?? "Đang tải..."} · {info?.page_count ?? "—"} trang</span></div>
      <button type="button" onClick={() => navigate("/teacher/materials")}>← Quản lý giáo trình</button>
    </header>
    <p className="smartpdf-note">Không phụ thuộc giáo trình cố định. AI chỉ nhận diện những gì nhìn thấy trên các trang được chọn. Kết quả luôn là <b>bản nháp</b>, không tự sửa bài học, không tự xuất bản. Chữ Hán và Pinyin cần Teacher đối chiếu.</p>
    {error && <p className="smartpdf-error" role="alert">{error}</p>}
    {message && <p className="smartpdf-ok" role="status">{message}</p>}
    <section className="smartpdf-panel">
      <h2>1. Chọn trang bất kỳ</h2>
      <label htmlFor="sp-pages">Trang hoặc nhiều khoảng trang (tối đa 30 trang / bản nháp)</label>
      <div className="smartpdf-row"><input id="sp-pages" value={pageSpec} onChange={e => setPageSpec(e.target.value)} placeholder="1-2,17-20,35" disabled={busy || running} />
        <button className="smartpdf-primary" type="button" disabled={!info || busy || running} onClick={() => void createJob()}>Tạo bản nháp mới</button></div>
      <small>Ví dụ: <b>1-2</b> chỉ lấy 2 trang đầu; <b>17-20</b> lấy 4 trang; <b>17-20,35-36</b> lấy các trang không liền nhau. Không cần chọn Bài 1 trước.</small>
      {jobList.length > 0 && <div className="smartpdf-history"><label htmlFor="sp-jobs">Bản nháp đã lưu</label><select id="sp-jobs" value={job?.id ?? ""} disabled={busy || running} onChange={e => void loadJob(Number(e.target.value))}>
        {jobList.map(j => <option key={j.id} value={j.id}>#{j.id} · Trang {j.page_spec} · {j.completed}/{j.total} đã đọc</option>)}
      </select></div>}
    </section>
    {job && <>
      <section className="smartpdf-panel">
        <div className="smartpdf-between">
          <div>
            <h2>2. Trích xuất và lưu từng trang</h2>
            <p>
              Đã đọc <b>{job.completed}/{job.total}</b> trang · Đã duyệt <b>{reviewedPages.length}</b> · Chưa duyệt <b>{unreviewedPages.length}</b>.
              {" "}Bạn có thể chỉ trích xuất &amp; duyệt các trang từ mới / bài khóa rồi xóa các trang chưa duyệt để đẩy lên bài học.
            </p>
          </div>
          <div className="smartpdf-actions">
            {reviewedPages.length > 0 && unreviewedPages.length > 0 && (
              <button
                type="button"
                className="smartpdf-prune-btn"
                disabled={busy || running}
                onClick={() => void pruneUnreviewedPages()}
                title="Xóa tất cả trang chưa trích xuất hoặc chưa duyệt, chỉ giữ lại các trang đã kiểm duyệt để đẩy lên bài học"
              >
                🧹 Xóa {unreviewedPages.length} trang chưa duyệt (giữ {reviewedPages.length} đã duyệt)
              </button>
            )}
            <button disabled={busy || running || job.next_page === null || isDirty} onClick={() => void extractPages(false)}>Đọc trang tiếp theo</button>
            <button className="smartpdf-primary" disabled={busy || running || job.next_page === null || isDirty} onClick={() => void extractPages(true)}>{running ? "Đang đọc..." : "Trích xuất toàn bộ trang đã chọn"}</button>
          </div>
        </div>
        <div className="smartpdf-chips">
          {job.selected_pages.map(n => {
            const pageRec = job.page_results[String(n)];
            const statusClass = pageRec ? (pageRec.reviewed ? "is-reviewed" : "is-extracted") : "is-pending";
            const statusMark = pageRec ? (pageRec.reviewed ? "✓" : "•") : "○";
            return (
              <div key={n} className={`smartpdf-chip-wrap ${selectedPage === n ? "active" : ""} ${statusClass}`}>
                <button
                  type="button"
                  className="smartpdf-chip-main"
                  disabled={busy || running}
                  onClick={() => switchPage(n)}
                >
                  Trang {n} <span className="smartpdf-chip-mark">{statusMark}</span>
                </button>
                {job.selected_pages.length > 1 && (
                  <button
                    type="button"
                    className="smartpdf-chip-remove"
                    disabled={busy || running}
                    title={`Xóa trang ${n} khỏi bản nháp`}
                    aria-label={`Xóa trang ${n} khỏi bản nháp`}
                    onClick={() => void removePage(n)}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <div className="smartpdf-columns">
        <section className="smartpdf-panel"><h2>3. Đối chiếu trang {selectedPage} của PDF gốc</h2>
          <div className="smartpdf-image">{preview ? <img src={preview} alt={`Trang PDF gốc ${selectedPage}`} /> : "Đang tải ảnh trang..."}</div>
        </section>
        <section className="smartpdf-panel"><h2>4. Kiểm duyệt bản nháp</h2>
          {!rec ? <div className="smartpdf-empty-page">
            <p>Trang <b>{selectedPage}</b> chưa được trích xuất. Bạn có thể trích xuất riêng trang này nếu đây là trang từ mới / bài khóa, hoặc bấm dấu <b>×</b> trên chip để bỏ qua nếu đây là trang bài tập.</p>
            <div className="smartpdf-actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="smartpdf-primary"
                disabled={busy || running || isDirty}
                onClick={() => void extractSinglePage(selectedPage)}
              >
                {running ? "Đang trích xuất..." : `✨ Trích xuất riêng trang ${selectedPage}`}
              </button>
              {job.selected_pages.length > 1 && (
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => void removePage(selectedPage)}
                >
                  🗑 Bỏ trang {selectedPage} khỏi bản nháp
                </button>
              )}
            </div>
          </div> : <>
            <p><b>Loại trang:</b> {rec.data.page_kind} · <b>AI:</b> {rec.model}</p>
            <p><b>Bài AI nhận diện:</b> {rec.data.lesson.number ? `Bài ${rec.data.lesson.number}` : "Chưa rõ"}{rec.data.lesson.title ? ` — ${rec.data.lesson.title}` : ""}</p>
            <p><b>Độ tin cậy ước lượng:</b> {Math.round(100 * (rec.data.lesson.confidence || 0))}% · <b>Bằng chứng:</b> {rec.data.lesson.evidence || "Không có"}</p>
            {counts && <p>{counts[0]} từ mới · {counts[1] + counts[2]} mục bài khóa (hội thoại, trước lọc trùng) · {counts[3]} ngữ pháp · {counts[4]} bài tập</p>}
            {rec.data.warnings?.length > 0 && <div className="smartpdf-warning"><b>Cần kiểm tra:</b><ul>{rec.data.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul></div>}
            <label htmlFor="sp-json">Bản nháp JSON (có thể sửa thiếu Pinyin/chữ Hán theo ảnh)</label>
            <textarea id="sp-json" spellCheck={false} rows={17} value={editor} onChange={e => setEditor(e.target.value)} disabled={busy || running} />
            <div className="smartpdf-actions"><button disabled={busy || running} onClick={() => void saveReview(false)}>Lưu chỉnh sửa</button>
              <button className="smartpdf-primary" disabled={busy || running} onClick={() => void saveReview(true)}>{rec.reviewed && !isDirty ? "✓ Đã kiểm duyệt" : "Đã đối chiếu PDF — Duyệt trang"}</button></div>
          </>}
        </section>
      </div>
      <SmartPdfContentEditor materialId={id} jobId={job.id} groups={job.groups} onJobRefresh={async () => setJob(await apiRequest(`${endpoint(id)}/smart-jobs/${job.id}`) as Job)} />
      <section className="smartpdf-panel"><div className="smartpdf-between"><div><h2>5. Nhận diện và nhóm bài học</h2><p>Nhóm theo tiêu đề AI nhìn thấy, không dựa vào số trang cố định. Các nhóm chưa rõ bài sẽ chờ Teacher chọn.</p></div>
        <button type="button" disabled={busy || running} onClick={() => void exportJson()}>Xuất bản nháp JSON</button></div>
        {job.groups.length === 0 ? <p>Chưa có trang được trích xuất.</p> : job.groups.map(group => {
          const suggested = lessons.filter(l => l.lesson_number === group.lesson_number && (l.course_code === "HSK1_ED_2026" || l.lesson_title.includes(group.lesson_title || "__undefined__")));
          return <article key={group.first_page} className="smartpdf-group">
            <div><b>Trang {group.pages.join(", ")}</b> · {group.is_frontmatter ? "Bìa / mục lục / phần đầu tài liệu" : group.lesson_number ? `Đề xuất: Bài ${group.lesson_number}` : "Chưa xác định bài"}
              {group.lesson_title && <span> — {group.lesson_title}</span>}
              <p>{group.counts.vocabularies} từ · {group.counts.dialogues + group.counts.readings} mục bài khóa (hội thoại, trước lọc trùng) · {group.counts.grammar_points} ngữ pháp · {group.counts.exercises} bài tập</p>
              <small>{group.reviewed ? "✓ Đã đối chiếu toàn bộ trang" : "Cần duyệt các trang trong nhóm (hoặc xóa các trang chưa duyệt)"}{group.linked_lesson_id ? ` · Đã liên kết nháp với bài ID ${group.linked_lesson_id}` : ""}</small>
              {!group.reviewed && reviewedPages.length > 0 && unreviewedPages.length > 0 && (
                <button
                  type="button"
                  className="smartpdf-prune-btn"
                  style={{ marginTop: 10 }}
                  disabled={busy || running}
                  onClick={() => void pruneUnreviewedPages()}
                >
                  🧹 Xóa {unreviewedPages.length} trang chưa duyệt để giữ riêng {reviewedPages.length} trang đã duyệt
                </button>
              )}
            </div>
            {!group.is_frontmatter && <div className="smartpdf-link"><label htmlFor={`sp-link-${group.first_page}`}>Liên kết bài sau kiểm duyệt</label>
              <select
                id={`sp-link-${group.first_page}`}
                disabled={busy || running || !group.reviewed}
                value={linkedChoices[group.first_page] ?? group.linked_lesson_id ?? -1}
                onChange={e => setLinkedChoices(s => ({ ...s, [group.first_page]: Number(e.target.value) }))}
              >
                <option value={-1}>➕ Tạo thành bài học mới (ID mới — Không ghi đè bài cũ)</option>
                {suggested.length > 0 && <optgroup label="Gợi ý dựa trên số bài (ghi vào bài có sẵn)">{suggested.map(l => <option key={`s-${l.id}`} value={l.id}>[ID #{l.id}] {l.course_code} · Bài {l.lesson_number} — {l.lesson_title}</option>)}</optgroup>}
                <optgroup label="Chọn bài học đã có sẵn">{lessons.map(l => <option key={l.id} value={l.id}>[ID #{l.id}] {l.course_code} · Bài {l.lesson_number} — {l.lesson_title}</option>)}</optgroup>
              </select>

              {(linkedChoices[group.first_page] ?? group.linked_lesson_id ?? -1) === -1 ? (
                <div style={{ display: "grid", gap: 8, marginTop: 10, padding: 12, background: "#fff8f4", border: "1px solid #f2cfc2", borderRadius: 12 }}>
                  <strong style={{ fontSize: 13, color: "#c83e31" }}>✨ Tạo bài học mới (ID mới độc lập) từ Trang {group.pages.join(", ")}</strong>
                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 0.7fr", gap: 8 }}>
                    <select
                      aria-label="Khóa học nhận bài mới"
                      disabled={busy || running || !group.reviewed}
                      value={getNewDraft(group).courseId}
                      onChange={e => updateNewDraft(group.first_page, { courseId: Number(e.target.value) }, group)}
                    >
                      {availableCourses.map(c => (
                        <option key={c.id} value={c.id}>{c.title} ({c.code})</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      placeholder="Số bài (Trống = tự +1)"
                      disabled={busy || running || !group.reviewed}
                      value={getNewDraft(group).lessonNumber}
                      onChange={e => updateNewDraft(group.first_page, { lessonNumber: e.target.value }, group)}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Tên bài học mới *"
                    disabled={busy || running || !group.reviewed}
                    value={getNewDraft(group).title}
                    onChange={e => updateNewDraft(group.first_page, { title: e.target.value }, group)}
                  />
                  <button
                    type="button"
                    className="smartpdf-primary"
                    disabled={busy || running || !group.reviewed || !getNewDraft(group).title.trim()}
                    onClick={() => void createNewLessonAndLink(group)}
                  >
                    + Tạo ID bài học mới &amp; Lưu liên kết nháp
                  </button>
                </div>
              ) : (
                <button
                  disabled={busy || running || !group.reviewed || !(linkedChoices[group.first_page] ?? group.linked_lesson_id)}
                  onClick={() => void linkGroup(group)}
                >
                  Lưu liên kết nháp vào ID #{linkedChoices[group.first_page] ?? group.linked_lesson_id}
                </button>
              )}
            </div>}
          </article>;
        })}
        <SmartPdfApplyPanel materialId={id} jobId={job.id} groups={job.groups} />
        <p className="smartpdf-note">Liên kết bản nháp không thay đổi nội dung bài học chính thức. Teacher cần sử dụng quy trình kiểm duyệt và xuất bản riêng trước khi học viên nhìn thấy.</p>
      </section>
    </>}
  </main>;
}
