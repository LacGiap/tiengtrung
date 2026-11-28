import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { API_URL, apiRequest } from "../services/api";
import "./TeacherTextbookExtractPage.css";
import TeacherDraftVisualEditor from "../components/TeacherDraftVisualEditor";
import TeacherDraftImportPanel from "../components/TeacherDraftImportPanel";
import TeacherHsk1BookExtractPage from "./TeacherHsk1BookExtractPage";

type Material = { id: number; course_id: number; original_filename: string; page_count: number };
type TeacherLesson = { id: number; course_id: number; lesson_number: number; title: string };
type DraftMeta = {
  id: number; material_id: number; lesson_id: number; page_start: number;
  page_end: number; status: string; model_name: string; edited: boolean;
  created_at: string | null; updated_at: string | null;
};
type Vocabulary = { category?: "vocabulary" | "proper_noun" | "supplement"; hanzi: string | null; pinyin: string | null; meaning_vi: string | null };
type DialogueLine = { speaker: string | null; hanzi: string | null; pinyin: string | null; meaning_vi: string | null };
type ExtractPage = {
  pdf_page: number; vocabularies: Vocabulary[];
  dialogues: { title: string | null; lines: DialogueLine[] }[];
  grammar_points: { title: string | null; structure: string | null; explanation_vi: string | null }[];
  exercises: { question: string | null; answer: string | null }[];
  other_text: string[]; warnings: string[];
};
type Draft = DraftMeta & { content: { pages: ExtractPage[] } };

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Có lỗi xảy ra. Vui lòng thử lại.";
}

export default function TeacherTextbookExtractPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const requestedLessonId = (location.state as { lessonId?: number } | null)?.lessonId;
  const { materialId } = useParams();
  const id = Number(materialId);
  const [material, setMaterial] = useState<Material | null>(null);
  const [lessons, setLessons] = useState<TeacherLesson[]>([]);
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [start, setStart] = useState(1);
  const [end, setEnd] = useState(1);
  const [page, setPage] = useState(1);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const [active, setActive] = useState<Draft | null>(null);
  const [editor, setEditor] = useState("");
  const [busy, setBusy] = useState<"extract" | "save" | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) { setError("Mã tài liệu không hợp lệ."); setLoading(false); return; }
    let alive = true;
    void Promise.all([
      apiRequest(`/teacher/materials/${id}/info`) as Promise<Material>,
      apiRequest("/teacher/lessons") as Promise<TeacherLesson[]>,
      apiRequest(`/teacher/materials/${id}/drafts`) as Promise<DraftMeta[]>,
    ]).then(([info, allLessons, allDrafts]) => {
      if (!alive) return;
      setMaterial(info);
      const filtered = allLessons.filter((lesson) => lesson.course_id === info.course_id);
      setLessons(filtered);
      setLessonId(filtered.find(lesson => lesson.id === requestedLessonId)?.id ?? filtered[0]?.id ?? null);
      setDrafts(allDrafts);
    }).catch((err: unknown) => { if (alive) setError(errorText(err)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id, requestedLessonId]);

  useEffect(() => {
    if (!material || page < 1 || page > material.page_count) { setPreviewUrl(null); return; }
    const controller = new AbortController();
    let url: string | null = null;
    setPreviewUrl(null);
    const token = localStorage.getItem("access_token");
    void fetch(`${API_URL}/teacher/materials/${id}/pages/${page}/preview`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store", signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error(`Không xem được trang ${page} (HTTP ${response.status}).`);
      return response.blob();
    }).then((blob) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setPreviewUrl(url);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(errorText(err));
    });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, material, page]);

  const validRange = Boolean(
    material && lessonId !== null && Number.isInteger(start) && Number.isInteger(end) &&
    start >= 1 && end >= start && end <= material.page_count && end - start <= 2,
  );
  const activeLesson = lessons.find((lesson) => lesson.id === lessonId);
  // JSON and visual controls share exactly one draft buffer, to prevent data loss
  // when switching between advanced JSON and the visual editor.
  const editedContent = useMemo(() => {
    try {
      const result: unknown = JSON.parse(editor);
      if (result && typeof result === "object" && !Array.isArray(result) && "pages" in result && Array.isArray(result.pages) && result.pages.every((p: unknown) => {
        if (!p || typeof p !== "object") return false;
        const item = p as Record<string, unknown>;
        return ["vocabularies", "dialogues", "grammar_points", "exercises", "other_text", "warnings"].every((k) => Array.isArray(item[k]));
      })) {
        return result as Draft["content"];
      }
    } catch { /* Show validation error when saving or using the visual editor. */ }
    return null;
  }, [editor]);
  const hasUnsavedChanges = Boolean(active && editor !== JSON.stringify(active.content, null, 2));
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);
  const confirmDiscard = () => !hasUnsavedChanges || window.confirm("Cậu đang có chỉnh sửa chưa lưu. Bỏ các thay đổi này?");
  const counts = useMemo(() => {
    const pages = editedContent?.pages ?? active?.content.pages ?? [];
    return {
      vocabulary: pages.reduce((sum, p) => sum + p.vocabularies.filter(w => !w.category || w.category === "vocabulary").length, 0),
      properNouns: pages.reduce((sum, p) => sum + p.vocabularies.filter(w => w.category === "proper_noun").length, 0),
      supplements: pages.reduce((sum, p) => sum + p.vocabularies.filter(w => w.category === "supplement").length, 0),
      dialogues: pages.reduce((sum, p) => sum + p.dialogues.length, 0),
      grammar: pages.reduce((sum, p) => sum + p.grammar_points.length, 0),
      exercises: pages.reduce((sum, p) => sum + p.exercises.length, 0),
    };
  }, [active, editedContent]);

  const openDraft = async (draftId: number) => {
    if (active?.id === draftId || !confirmDiscard()) return;
    setNotice(""); setError("");
    try {
      const detail = (await apiRequest(`/teacher/materials/${id}/drafts/${draftId}`)) as Draft;
      setActive(detail);
      setEditor(JSON.stringify(detail.content, null, 2));
      setStart(detail.page_start); setEnd(detail.page_end); setPage(detail.page_start);
      setLessonId(detail.lesson_id);
    } catch (err) { setError(errorText(err)); }
  };

  const extract = async () => {
    if (!validRange || busy || lessonId === null || !confirmDiscard()) return;
    setBusy("extract"); setError(""); setNotice("");
    try {
      const data = (await apiRequest(`/teacher/materials/${id}/extract`, {
        method: "POST", body: JSON.stringify({ lesson_id: lessonId, page_start: start, page_end: end }),
      })) as Draft;
      setActive(data);
      setEditor(JSON.stringify(data.content, null, 2));
      const items = (await apiRequest(`/teacher/materials/${id}/drafts`)) as DraftMeta[];
      setDrafts(items);
      setNotice(`Đã mở bản nháp #${data.id}. Chưa ghi nội dung vào bài học và chưa xuất bản.`);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(null); }
  };

  const saveEdits = async () => {
    if (!active || busy) return;
    let parsed: unknown;
    try { parsed = JSON.parse(editor); }
    catch { setError("JSON đang sửa không hợp lệ. Hãy kiểm tra lại dấu ngoặc và dấu phẩy."); return; }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      setError("Bản nháp phải là một đối tượng JSON có khóa pages."); return;
    }
    setBusy("save"); setError(""); setNotice("");
    try {
      const updated = (await apiRequest(`/teacher/materials/${id}/drafts/${active.id}`, {
        method: "PUT", body: JSON.stringify({ content: parsed }),
      })) as Draft;
      setActive(updated);
      setEditor(JSON.stringify(updated.content, null, 2));
      setDrafts((previous) => previous.map((d) => d.id === updated.id ? updated : d));
      setNotice("Đã lưu chỉnh sửa vào BẢN NHÁP riêng. Bài học chính thức vẫn không thay đổi.");
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(null); }
  };

  // Route scanned NEW HSK1 to the page-bounded, lesson-by-lesson Teacher workflow.
  // Hooks above remain unconditional to preserve React hook order.
  if (material?.page_count === 148 && /hsk1/i.test(material.original_filename.replace(/\s/g, ""))) {
    return <TeacherHsk1BookExtractPage materialId={id} />;
  }

  return (
    <main className="teacher-extract">
      <header className="teacher-extract-header">
        <div>
          <p className="teacher-extract-kicker">TEACHER CENTER / TRÍCH XUẤT BẢN NHÁP</p>
          <h1>Chọn trang và trích xuất giáo trình</h1>
          <p>{material?.original_filename ?? (loading ? "Đang tải dữ liệu..." : "Chưa có tài liệu")} · {material?.page_count ?? "—"} trang</p>
        </div>
        <button type="button" className="teacher-extract-secondary" onClick={() => { if (confirmDiscard()) navigate("/teacher/materials"); }}>← Quản lý giáo trình</button>
      </header>

      {error && <p className="teacher-extract-error" role="alert">{error}</p>}
      {notice && <p className="teacher-extract-ok" role="status">{notice}</p>}
      <p className="teacher-extract-warning"><strong>Quan trọng:</strong> Hệ thống gửi hình ảnh của những trang cậu chọn lên Gemini để nhận diện. Dữ liệu AI có thể đọc sai Hán tự/Pinyin và chỉ được lưu thành <strong>bản nháp chờ Teacher kiểm tra</strong>. Không sửa, không xuất bản bài học.</p>

      <section className="teacher-extract-grid">
        <div className="teacher-extract-panel">
          <h2>1. Chọn bài và trang PDF</h2>
          <label htmlFor="extract-lesson">Bài học thuộc khóa này</label>
          <select id="extract-lesson" value={lessonId ?? ""} onChange={(e) => setLessonId(Number(e.target.value))} disabled={busy !== null || lessons.length === 0}>
            {lessons.length === 0 && <option value="">Khóa học chưa có bài để liên kết</option>}
            {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>Bài {lesson.lesson_number}: {lesson.title} (ID {lesson.id})</option>)}
          </select>
          <div className="teacher-extract-pagerange">
            <div><label htmlFor="extract-start">Từ trang PDF</label><input id="extract-start" type="number" min="1" max={material?.page_count ?? 1} value={start} onChange={(e) => setStart(Number(e.target.value))}/></div>
            <div><label htmlFor="extract-end">Đến trang PDF</label><input id="extract-end" type="number" min="1" max={material?.page_count ?? 1} value={end} onChange={(e) => setEnd(Number(e.target.value))}/></div>
          </div>
          <small>Mỗi lượt chọn từ 1 đến 3 trang liên tiếp, tính theo số trang PDF trên trình duyệt. Bài 1 trong file hiện tại có các trang hội thoại khoảng 17–19.</small>
          <div className="teacher-extract-actions">
            <button type="button" onClick={() => { if (start >= 1 && start <= (material?.page_count ?? 0)) setPage(start); }} className="teacher-extract-secondary" disabled={!material}>Xem trang đầu</button>
            <button type="button" onClick={() => void extract()} disabled={!validRange || busy !== null} className="teacher-extract-primary">
              {busy === "extract" ? "Đang trích xuất từ ảnh PDF..." : "Tạo bản nháp bằng Gemini"}
            </button>
          </div>
          <p className="teacher-extract-muted">{activeLesson ? `Bản nháp sẽ gắn với: ${activeLesson.title}` : "Hãy chọn bài học."} Mỗi cặp bài + khoảng trang đã trích xuất sẽ được dùng lại để tránh gọi Gemini trùng.</p>
        </div>

        <div className="teacher-extract-panel">
          <h2>2. Xem trang nguồn</h2>
          <div className="teacher-extract-pagecontrols">
            <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>←</button>
            <span>Trang PDF {page} / {material?.page_count ?? "—"}</span>
            <button type="button" onClick={() => setPage((p) => Math.min(material?.page_count ?? p, p + 1))} disabled={!material || page >= material.page_count}>→</button>
          </div>
          <div className="teacher-extract-preview">
            {previewUrl ? <img src={previewUrl} alt={`Trang PDF ${page}`} /> : <p>Đang tải ảnh trang PDF...</p>}
          </div>
        </div>
      </section>

      <section className="teacher-extract-panel">
        <h2>3. Các bản nháp đã tạo</h2>
        {drafts.length === 0 ? <p>Chưa có bản nháp nào. Hãy chọn trang và bấm tạo bản nháp.</p> : (
          <div className="teacher-extract-draftlist">
            {drafts.map((draft) => (
              <button type="button" key={draft.id} className={active?.id === draft.id ? "selected" : ""} onClick={() => void openDraft(draft.id)}>
                <strong>Nháp #{draft.id}</strong> — Bài ID {draft.lesson_id} · trang {draft.page_start}–{draft.page_end} {draft.edited ? "· Đã chỉnh sửa" : ""}
              </button>
            ))}
          </div>
        )}
      </section>

      {active && (
        <section className="teacher-extract-panel">
          <h2>4. Kiểm tra dữ liệu bản nháp #{active.id}</h2>
          <p className="teacher-extract-muted">Nhận diện bởi {active.model_name} · trạng thái: {active.status}. Cần so với ảnh PDF bên trên trước khi sử dụng.</p>
          <div className="teacher-extract-counts">
            <span>{counts.vocabulary} từ mới</span><span>{counts.properNouns} danh từ riêng</span><span>{counts.supplements} mục bổ trợ</span><span>{counts.dialogues} đoạn hội thoại</span><span>{counts.grammar} mục ngữ pháp</span><span>{counts.exercises} bài tập</span>
          </div>
          <TeacherDraftVisualEditor
            json={editor}
            onChange={setEditor}
            selectedPdfPage={page}
            onSelectPdfPage={setPage}
            previewUrl={previewUrl}
            disabled={busy !== null || active.status !== "draft"}
          />
          {active.status === "draft" && <div className="teacher-draft-savebar">
            <span className={hasUnsavedChanges ? "teacher-draft-unsaved" : ""}>
              {hasUnsavedChanges ? "Có thay đổi chưa lưu. Nhấn Lưu bản nháp để ghi vào database." : "Đang hiển thị nội dung bản nháp đã lưu."}
            </span>
            <button type="button" className="teacher-extract-primary" disabled={busy !== null || (!hasUnsavedChanges && active.edited)}
              onClick={() => void saveEdits()}>{busy === "save" ? "Đang lưu..." : (active.edited ? "Lưu bản nháp" : "Xác nhận đã đối chiếu và lưu bản nháp")}</button>
          </div>}
          <TeacherDraftImportPanel
            materialId={id}
            draftId={active.id}
            draftStatus={active.status}
            unsaved={hasUnsavedChanges}
            onImported={async () => {
              const detail = (await apiRequest(`/teacher/materials/${id}/drafts/${active.id}`)) as Draft;
              const allDrafts = (await apiRequest(`/teacher/materials/${id}/drafts`)) as DraftMeta[];
              setActive(detail);
              setEditor(JSON.stringify(detail.content, null, 2));
              setDrafts(allDrafts);
              setNotice("Teacher đã nhập mục mới. Bài học vẫn chưa xuất bản.");
            }}
          />
          <details className="teacher-extract-editor">
            <summary>Tùy chọn nâng cao: xem / chỉnh sửa JSON (không bắt buộc)</summary>
            <p>Chỉ chỉnh các từ/câu sau khi đối chiếu trang PDF. Giữ cấu trúc <code>pages</code> và số <code>pdf_page</code> đúng nguồn.</p>
            <textarea aria-label="Sửa JSON bản nháp" rows={18} spellCheck={false} value={editor} disabled={busy !== null || active.status !== "draft"} onChange={(e) => setEditor(e.target.value)} />
          </details>
          <p className="teacher-extract-warning">V4.1 chỉ nhập mục mới vào bài CHƯA xuất bản sau khi Teacher xác nhận. Chưa có nút Xuất bản cho Student.</p>
        </section>
      )}
    </main>
  );
}
