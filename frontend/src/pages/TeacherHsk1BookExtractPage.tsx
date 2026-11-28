import { useCallback, useEffect, useMemo, useState } from "react";
import { API_URL, apiRequest } from "../services/api";
import TeacherDraftVisualEditor from "../components/TeacherDraftVisualEditor";
import "./TeacherHsk1BookExtractPage.css";

type Chunk = { chunk_index: number; page_start: number; page_end: number; draft_id: number | null; draft_status: string | null; teacher_reviewed: boolean };
type Lesson = { lesson_number: number; title_hanzi: string; title_vi: string; pdf_page_start: number; pdf_page_end: number; lesson_id: number; lesson_title_in_database: string; is_published: boolean; chunks: Chunk[] };
type Plan = { material_filename: string; pdf_page_count: number; target_course_code: string; source_course_id: number; lessons: Lesson[]; notice: string };
type Draft = { id: number; status: string; content: Record<string, unknown>; page_start: number; page_end: number; edited: boolean };
type Preview = { review_token: string; can_replace: boolean; published: boolean; counts: Record<string, number>; existing_counts: Record<string, number>; usage: Record<string, number>; issues: string[]; textbook_title: string; pages: number[] };
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export default function TeacherHsk1BookExtractPage({ materialId }: { materialId: number }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [number, setNumber] = useState(1);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftJson, setDraftJson] = useState("");
  const [page, setPage] = useState(17);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [replacePreview, setReplacePreview] = useState<Preview | null>(null);
  const [confirmBook, setConfirmBook] = useState(false);
  const [confirmQuiz, setConfirmQuiz] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const refresh = useCallback(async () => {
    const data = await apiRequest(`/teacher/materials/${materialId}/hsk1-book-plan`) as Plan;
    setPlan(data);
    return data;
  }, [materialId]);
  useEffect(() => { void refresh().catch((e: unknown) => setError(message(e))); }, [refresh]);
  const selected = useMemo(() => plan?.lessons.find(item => item.lesson_number === number), [plan, number]);
  const hasUnsaved = Boolean(draft && draftJson !== JSON.stringify(draft.content, null, 2));
  useEffect(() => { if (selected) setPage(selected.pdf_page_start); }, [selected?.lesson_number, selected?.pdf_page_start]);
  useEffect(() => {
    if (!selected || page < selected.pdf_page_start || page > selected.pdf_page_end) { setPreviewUrl(null); return; }
    const controller = new AbortController();
    let local: string | null = null;
    const token = localStorage.getItem("access_token");
    setPreviewUrl(null);
    void fetch(`${API_URL}/teacher/materials/${materialId}/pages/${page}/preview`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store", signal: controller.signal,
    }).then(r => { if (!r.ok) throw new Error(`Không tải được trang PDF ${page}: ${r.status}`); return r.blob(); })
      .then(blob => { if (!controller.signal.aborted) { local = URL.createObjectURL(blob); setPreviewUrl(local); } })
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(message(e)); });
    return () => { controller.abort(); if (local) URL.revokeObjectURL(local); };
  }, [page, materialId, selected?.lesson_number, selected?.pdf_page_start, selected?.pdf_page_end]);
  useEffect(() => { if (hasUnsaved) {
    const callback = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", callback); return () => window.removeEventListener("beforeunload", callback);
  } }, [hasUnsaved]);
  const clearEditor = () => { setDraft(null); setDraftJson(""); setReplacePreview(null); };
  const changeLesson = (n: number) => {
    if (hasUnsaved && !window.confirm("Bản nháp đang có thay đổi chưa lưu. Bỏ các thay đổi?")) return;
    setNumber(n); clearEditor(); setError(""); setNotice(""); setProgress("");
    setConfirmBook(false); setConfirmQuiz(false); setConfirmReset(false); setConfirmText("");
  };
  const extract = async () => {
    if (!selected || busy || hasUnsaved) return;
    setBusy(true); setError(""); setReplacePreview(null);
    try {
      const total = selected.chunks.length;
      for (const chunk of selected.chunks) {
        setProgress(`Đang xử lý Bài ${number}: nhóm ${chunk.chunk_index + 1}/${total} — trang ${chunk.page_start}–${chunk.page_end}`);
        await apiRequest(`/teacher/materials/${materialId}/hsk1-extract-chunk`, {
          method: "POST", body: JSON.stringify({ lesson_number: number, chunk_index: chunk.chunk_index }),
        });
      }
      await refresh();
      setNotice(`Bài ${number} đã có bản nháp nhận diện cho đủ ${total} nhóm trang. Cần kiểm tra từng nhóm và lưu trước khi thay bài cũ.`);
      setProgress("");
    } catch (e) {
      setError(`Trích xuất dừng tại ${progress || "nhóm hiện tại"}: ${message(e)}. Những phần đã xong vẫn được giữ; bấm lại để tiếp tục.`);
      await refresh().catch(() => {});
    } finally { setBusy(false); }
  };
  const openDraft = async (draftId: number) => {
    if (busy || (hasUnsaved && !window.confirm("Bỏ thay đổi chưa lưu để mở bản nháp khác?"))) return;
    setBusy(true); setError(""); setReplacePreview(null);
    try {
      const item = await apiRequest(`/teacher/materials/${materialId}/drafts/${draftId}`) as Draft;
      setDraft(item); setDraftJson(JSON.stringify(item.content, null, 2)); setPage(item.page_start);
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const saveReviewed = async () => {
    if (!draft || busy || draft.status !== "draft") return;
    let parsed: unknown;
    try { parsed = JSON.parse(draftJson); } catch { setError("JSON đang chỉnh sửa không hợp lệ."); return; }
    if (!window.confirm(`Tớ xác nhận đã đối chiếu trang ${draft.page_start}–${draft.page_end} với ảnh PDF gốc, kiểm tra chữ Hán, Pinyin và nghĩa Việt?`)) return;
    setBusy(true); setError("");
    try {
      const newDraft = await apiRequest(`/teacher/materials/${materialId}/drafts/${draft.id}`, {
        method: "PUT", body: JSON.stringify({ content: parsed }),
      }) as Draft;
      setDraft(newDraft); setDraftJson(JSON.stringify(newDraft.content, null, 2));
      setNotice(`Đã lưu bản nháp #${draft.id} sau khi Teacher xác nhận. Chưa thay đổi dữ liệu học viên.`);
      await refresh();
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const previewReplacement = async () => {
    if (busy || hasUnsaved || !selected) return;
    setBusy(true); setError("");
    try { setReplacePreview(await apiRequest(`/teacher/materials/${materialId}/hsk1-book-lesson/${number}/replace-preview`) as Preview); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const replace = async () => {
    if (!replacePreview?.can_replace || busy || !confirmBook || !confirmQuiz || !confirmReset) return;
    if (confirmText !== `SUA BAI ${number}`) return;
    if (!window.confirm(`THAY TOÀN BỘ nội dung Bài ${number} theo PDF? Bài sẽ chuyển về CHƯA XUẤT BẢN. Hệ thống có sao lưu nội dung cũ trên backend. Không thể tự khôi phục bằng nút bấm.`)) return;
    setBusy(true); setError("");
    try {
      const result = await apiRequest(`/teacher/materials/${materialId}/hsk1-book-lesson/${number}/replace`, {
        method: "POST", body: JSON.stringify({
          review_token: replacePreview.review_token, confirmed_book_pages: true,
          confirmed_supplementary_questions: true, confirmed_reset_publication: true,
          confirmation_text: confirmText,
        }),
      }) as { message: string };
      setNotice(result.message); setReplacePreview(null); setConfirmBook(false); setConfirmQuiz(false); setConfirmReset(false); setConfirmText("");
      await refresh();
    } catch (e) { setError(message(e)); setReplacePreview(null); } finally { setBusy(false); }
  };

  return <main className="hskbook">
    <header className="hskbook-header">
      <p>TEACHER CENTER / GIÁO TRÌNH NEW HSK1 (3.0)</p>
      <h1>Trích xuất đúng từng bài từ giáo trình</h1>
      <p>{plan?.material_filename ?? "Đang đọc tài liệu..."} · 148 trang PDF scan · 15 bài</p>
      <small>Học liệu giáo trình và học liệu CHỦ ĐỀ được quản lý riêng. Trang này không thay đổi khóa CD_ chuyên ngành.</small>
    </header>
    {error && <div className="hskbook-error" role="alert">{error}</div>}
    {notice && <div className="hskbook-ok" role="status">{notice}</div>}
    <div className="hskbook-warning">Chữ Hán/Pinyin từ ảnh scan có thể bị nhận diện sai. Trích xuất chỉ tạo <b>bản nháp theo trang của MỘT bài</b>. Teacher kiểm tra rồi mới thay thế nội dung cũ và xuất bản lại.</div>
    <div className="hskbook-grid">
      <section className="hskbook-card">
        <h2>1. Chọn bài từ mục lục</h2>
        <label htmlFor="hskbook-lesson">Chỉ một bài mỗi lần</label>
        <select id="hskbook-lesson" value={number} disabled={busy} onChange={e => changeLesson(Number(e.target.value))}>
          {plan?.lessons.map(item => <option key={item.lesson_number} value={item.lesson_number}>Bài {item.lesson_number}: {item.title_hanzi} — {item.title_vi}</option>)}
        </select>
        {selected && <>
          <p><b>Trang PDF cần lấy:</b> {selected.pdf_page_start}–{selected.pdf_page_end}, tổng {selected.pdf_page_end - selected.pdf_page_start + 1} trang</p>
          <p><b>Liên kết bài học mới:</b> ID {selected.lesson_id} · {selected.lesson_title_in_database}</p>
          <p><b>Trạng thái:</b> {selected.is_published ? "Đã xuất bản từ trước — sẽ chuyển về nháp nếu thay nội dung" : "Bản nháp, chưa xuất bản"}</p>
          <div className="hskbook-chunks">{selected.chunks.map(chunk => <div key={chunk.chunk_index}>
            <span>Trang {chunk.page_start}–{chunk.page_end}</span>
            <span>{chunk.draft_id ? chunk.teacher_reviewed ? "✓ Đã Teacher kiểm tra" : "Đã nhận diện · Chưa kiểm tra" : "Chưa trích xuất"}</span>
            {chunk.draft_id && <button type="button" disabled={busy} onClick={() => void openDraft(chunk.draft_id!)}>Xem / sửa bản nháp</button>}
          </div>)}</div>
          <button className="hskbook-primary" type="button" disabled={busy || hasUnsaved} onClick={() => void extract()}>{busy ? "Đang xử lý..." : "Trích xuất toàn bộ Bài " + number}</button>
          {progress && <p role="status" className="hskbook-progress">{progress}</p>}
        </>}
      </section>
      <section className="hskbook-card">
        <h2>2. Đối chiếu trang PDF gốc</h2>
        {selected && <div className="hskbook-pager">
          <button disabled={page <= selected.pdf_page_start} onClick={() => setPage(p => p - 1)}>← Trước</button>
          <b>Trang {page} / {plan?.pdf_page_count}</b>
          <button disabled={page >= selected.pdf_page_end} onClick={() => setPage(p => p + 1)}>Tiếp →</button>
        </div>}
        <div className="hskbook-image">{previewUrl ? <img src={previewUrl} alt={`Trang gốc PDF ${page}`} /> : <p>Đang tải ảnh trang giáo trình...</p>}</div>
      </section>
    </div>
    {draft && <section className="hskbook-card hskbook-editor">
      <h2>3. Kiểm duyệt bản nháp #{draft.id} — Trang {draft.page_start}–{draft.page_end}</h2>
      <p>Thay chữ Hán, Pinyin, nghĩa Việt theo ảnh trang sách. Giữ giá trị trống nếu không thấy rõ, đừng đoán. Có thể chọn trang ở bảng bên cạnh để đối chiếu.</p>
      <TeacherDraftVisualEditor json={draftJson} onChange={setDraftJson} selectedPdfPage={page} onSelectPdfPage={setPage} previewUrl={previewUrl} disabled={busy || draft.status !== "draft"} />
      <div className="hskbook-actions"><button type="button" disabled={busy || draft.status !== "draft"} onClick={() => void saveReviewed()} className="hskbook-primary">Đã đối chiếu PDF — Lưu bản nháp</button><button type="button" onClick={() => { if (!hasUnsaved || window.confirm("Bỏ thay đổi chưa lưu?")) clearEditor(); }}>Đóng bản nháp</button></div>
      {hasUnsaved && <p className="hskbook-error">Có chỉnh sửa chưa lưu, vui lòng lưu trước khi thay bài.</p>}
    </section>}
    <section className="hskbook-card">
      <h2>4. Xem trước trước khi thay nội dung của một bài</h2>
      <p>Chỉ thao tác sau khi tất cả trang của bài có bản nháp và được Teacher đối chiếu. Đây là **thay thế nội dung chính thức**, khác với trích xuất nháp.</p>
      <button type="button" disabled={busy || hasUnsaved || !selected} onClick={() => void previewReplacement()}>Kiểm tra điều kiện thay Bài {number}</button>
      {replacePreview && <div className="hskbook-preview">
        <p><b>Nguồn:</b> {replacePreview.textbook_title} — trang {replacePreview.pages.join("–")}</p>
        <p><b>Bản mới:</b> {replacePreview.counts.vocab} từ, {replacePreview.counts.grammar} ngữ pháp, {replacePreview.counts.dialogue_lines} câu bài khóa, {replacePreview.counts.supplementary_questions} câu hỏi bổ trợ mới.</p>
        <p><b>Bản cũ:</b> {replacePreview.existing_counts.vocab} từ, {replacePreview.existing_counts.grammar} ngữ pháp, {replacePreview.existing_counts.exercises} câu hỏi.</p>
        <p><b>Dữ liệu người học:</b> {Object.entries(replacePreview.usage).map(([key,value]) => `${key}: ${value}`).join(" · ")}</p>
        {replacePreview.issues.length > 0 && <><b>Chưa đủ điều kiện:</b><ul>{replacePreview.issues.map((item,i) => <li key={i}>{item}</li>)}</ul></>}
        {replacePreview.can_replace && <div className="hskbook-confirm">
          <label><input type="checkbox" checked={confirmBook} onChange={e => setConfirmBook(e.target.checked)}/> Tôi đã đọc, sửa và đối chiếu Hán tự, Pinyin, nghĩa Việt, ngữ pháp của TẤT CẢ các trang trong bài.</label>
          <label><input type="checkbox" checked={confirmQuiz} onChange={e => setConfirmQuiz(e.target.checked)}/> Tôi đã kiểm tra 4 câu trắc nghiệm bổ trợ trong gói V9 (không phải câu gốc in trong sách).</label>
          <label><input type="checkbox" checked={confirmReset} onChange={e => setConfirmReset(e.target.checked)}/> Tôi hiểu bài sẽ được sao lưu và chuyển về CHƯA XUẤT BẢN để Teacher duyệt lại.</label>
          <label>Nhập <b>SUA BAI {number}</b> để xác nhận <input value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder={`SUA BAI ${number}`} /></label>
          <button type="button" className="hskbook-danger" disabled={busy || !confirmBook || !confirmQuiz || !confirmReset || confirmText !== `SUA BAI ${number}`} onClick={() => void replace()}>Sao lưu và thay nội dung Bài {number}</button>
        </div>}
      </div>}
    </section>
  </main>;
}
