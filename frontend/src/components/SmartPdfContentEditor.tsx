import { useCallback, useEffect, useMemo, useState } from "react";
import { API_URL, apiRequest } from "../services/api";
import "./SmartPdfContentEditor.css";

type Group = { first_page: number; pages: number[]; is_frontmatter: boolean; linked_lesson_id: number | null };
type Word = { category: string; hanzi: string | null; pinyin: string | null; meaning_vi: string | null };
type Line = { speaker?: string | null; hanzi: string | null; pinyin: string | null; meaning_vi: string | null };
type Passage = { title: string | null; lines: Line[] };
type Grammar = { title: string | null; structure: string | null; explanation_vi: string | null };
type Exercise = { question: string | null; answer: string | null };
type Quiz = { question: string; options: string[]; correct_answer: string; explanation_vi: string; source_pdf_page: number };
type Content = {
  pdf_page: number; lesson: unknown; page_kind: string;
  vocabularies: Word[]; dialogues: Passage[]; readings: Passage[]; grammar_points: Grammar[];
  exercises: Exercise[]; other_text: string[]; warnings: string[];
};
type PagePayload = { page: number; revision: string; reviewed: boolean; data: Content; teacher_quiz: Quiz[]; group_pages: number[]; linked_lesson_id: number | null };
type Tab = "vocabularies" | "dialogues" | "grammar_points" | "exercises" | "other_text"; // V14_LESSON_TEXT_UNIFIED
type Props = { materialId: number; jobId: number; groups: Group[]; onJobRefresh: () => Promise<void> };
const TABS: { key: Tab; label: string; help: string }[] = [
  { key: "vocabularies", label: "Từ vựng", help: "Chữ Hán · Pinyin · nghĩa Việt · phân loại" },
  { key: "dialogues", label: "Bài khóa (hội thoại)", help: "Các đoạn của bài: người nói, chữ Hán, Pinyin và nghĩa Việt. Không tách hội thoại thành mục riêng." },
  { key: "grammar_points", label: "Ngữ pháp", help: "Cấu trúc và giải thích tiếng Việt" },
  { key: "exercises", label: "Bài tập", help: "Giữ câu gốc; biên tập trắc nghiệm thủ công" },
  { key: "other_text", label: "Ghi chú", help: "Văn bản khác và cảnh báo nguồn" },
];

const errorText = (e: unknown) => e instanceof Error ? e.message : "Không thể xử lý yêu cầu.";
const unique = (strings: string[]) => new Set(strings.filter(Boolean)).size === strings.filter(Boolean).length;
const newLine = (): Line => ({ speaker: "", hanzi: "", pinyin: "", meaning_vi: "" });
// Merge BOTH legacy fields in the editable view, without changing the source
// record until Teacher explicitly clicks Save. Textually identical passages
// are shown once. Different passages are always kept.
function compactHanzi(s: string | null | undefined): string {
  return (s ?? "").replace(/[\s，。！？!?,.:;：；、“”‘’（）()]+/g, "");
}
function joinLessonTexts(data: Content): Content {
  const items = [...(data.dialogues ?? []), ...(data.readings ?? [])];
  const results: Passage[] = [];
  const seen = new Map<string, number>();
  const quality = (p: Passage) => {
    const lines = p.lines ?? [];
    if (!lines.length) return 0;
    const complete = lines.filter(ln => ln.hanzi && ln.pinyin && ln.meaning_vi).length;
    return Math.round(1000 * complete / lines.length) + lines.filter(ln => ln.speaker).length * 2 + lines.length;
  };
  for (const item of items) {
    const key = (item.lines ?? []).map(ln => compactHanzi(ln.hanzi)).join("");
    // Short generic greetings may recur in different scenes. Don't merge them.
    if (!key || key.length < 8 || !seen.has(key)) {
      if (key.length >= 8) seen.set(key, results.length);
      results.push(item);
    } else {
      const index = seen.get(key)!;
      if (quality(item) > quality(results[index])) results[index] = item;
    }
  }
  return { ...data, dialogues: results, readings: [] };
}

function Field({ label, value, onChange, multi = false, placeholder = "", important = false }: {
  label: string; value: string | null | undefined; onChange: (value: string) => void;
  multi?: boolean; placeholder?: string; important?: boolean;
}) {
  // UI only: derived from props to show an inline hint under empty required fields.
  const invalid = Boolean(important && !(value ?? "").trim());
  return <label className={invalid ? "sp12-field is-invalid" : "sp12-field"}><span>{label}{important && <em> *</em>}</span>
    {multi ? <textarea value={value ?? ""} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={3} aria-invalid={invalid} />
      : <input value={value ?? ""} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-invalid={invalid} />}
    {invalid && <small className="sp12-field-error">Vui lòng nhập “{label}”.</small>}</label>;
}

export default function SmartPdfContentEditor({ materialId, jobId, groups, onJobRefresh }: Props) {
  const eligible = useMemo(() => groups.filter(g => !g.is_frontmatter), [groups]);
  const [firstPage, setFirstPage] = useState<number>(0);
  const [page, setPage] = useState<number>(0);
  const [payload, setPayload] = useState<PagePayload | null>(null);
  const [draft, setDraft] = useState<Content | null>(null);
  const [quiz, setQuiz] = useState<Quiz[]>([]);
  const [tab, setTab] = useState<Tab>("vocabularies");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pdf, setPdf] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const selectedGroup = eligible.find(g => g.first_page === firstPage);
  const dirty = Boolean(payload && draft && (JSON.stringify(payload.data) !== JSON.stringify(draft) || JSON.stringify(payload.teacher_quiz) !== JSON.stringify(quiz)));

  const loadPage = useCallback(async (nextPage: number) => {
    if (!nextPage) return;
    setBusy(true); setError(""); setNotice(""); setPayload(null); setDraft(null);
    try {
      const value = await apiRequest(`/teacher/materials/${materialId}/smart-jobs/${jobId}/editor/pages/${nextPage}`) as PagePayload;
      setPayload(value);
      setDraft(joinLessonTexts(structuredClone(value.data))); // V14: one editable list
      if (value.data.readings?.length) setNotice("Bài khóa và hội thoại cũ đã được gom vào một mục trên màn hình. Nhấn Lưu nháp, đối chiếu PDF rồi duyệt lại nếu muốn lưu cấu trúc mới.");
      setQuiz(structuredClone(value.teacher_quiz ?? []));
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }, [materialId, jobId]);

  useEffect(() => {
    setFirstPage(0); setPage(0); setPayload(null); setDraft(null); setQuiz([]); setNotice(""); setError(""); setOpen(false);
  }, [materialId, jobId]);

  useEffect(() => {
    if (!open || !page) { setPdf(null); return; }
    const controller = new AbortController();
    let objectURL: string | null = null;
    setPdf(null); setPdfLoading(true);
    const token = localStorage.getItem("access_token");
    void fetch(`${API_URL}/teacher/materials/${materialId}/pages/${page}/preview`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: controller.signal, cache: "no-store",
    }).then(response => { if (!response.ok) throw new Error("Không tải được trang PDF gốc."); return response.blob(); })
      .then(blob => { if (!controller.signal.aborted) { objectURL = URL.createObjectURL(blob); setPdf(objectURL); } })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); })
      .finally(() => { if (!controller.signal.aborted) setPdfLoading(false); });
    return () => { controller.abort(); if (objectURL) URL.revokeObjectURL(objectURL); };
  }, [open, page, materialId]);

  const chooseGroup = (value: number) => {
    if (dirty && !window.confirm("Trang hiện tại có chỉnh sửa chưa lưu. Bỏ chỉnh sửa và chuyển nhóm?")) return;
    const group = eligible.find(g => g.first_page === value);
    setFirstPage(value); setPage(group?.pages[0] || 0); setTab("vocabularies"); setOpen(Boolean(group));
    if (group) void loadPage(group.pages[0]); else { setDraft(null); setPayload(null); }
  };
  const choosePage = (value: number) => {
    if (value === page) return;
    if (dirty && !window.confirm("Có chỉnh sửa chưa lưu. Bỏ chỉnh sửa trang này?")) return;
    setPage(value); setTab("vocabularies"); void loadPage(value);
  };
  const changeArray = <K extends "vocabularies" | "dialogues" | "grammar_points" | "exercises">(key: K, index: number, changes: Record<string, unknown>) => {
    setDraft(prev => {
      if (!prev) return prev;
      const rows = [...prev[key]] as Record<string, unknown>[];
      rows[index] = { ...rows[index], ...changes };
      return { ...prev, [key]: rows };
    });
    setNotice("");
  };
  const removeArray = (key: Exclude<Tab, "other_text">, index: number) => {
    if (!window.confirm("Xóa mục này khỏi bản nháp đang biên tập? (Chỉ lưu vào database khi nhấn Lưu nháp.)")) return;
    if (key === "exercises") {
      setDraft(prev => prev ? { ...prev, exercises: prev.exercises.filter((_, i) => i !== index) } : prev);
    } else {
      setDraft(prev => prev ? { ...prev, [key]: prev[key].filter((_, i) => i !== index) } : prev);
    }
  };
  const addArray = (key: Exclude<Tab, "other_text">) => {
    const item = key === "vocabularies" ? { category: "vocabulary", hanzi: "", pinyin: "", meaning_vi: "" }
      : key === "grammar_points" ? { title: "", structure: "", explanation_vi: "" }
      : key === "exercises" ? { question: "", answer: "" } : { title: "", lines: [newLine()] };
    setDraft(prev => prev ? { ...prev, [key]: [...prev[key], item] } as Content : prev);
  };
  const changeLine = (key: "dialogues", i: number, j: number, patch: Partial<Line>) => {
    setDraft(prev => {
      if (!prev) return prev;
      const passages = [...prev[key]];
      const lines = [...passages[i].lines]; lines[j] = { ...lines[j], ...patch };
      passages[i] = { ...passages[i], lines };
      return { ...prev, [key]: passages };
    });
  };
  const addLine = (key: "dialogues", index: number) => {
    setDraft(prev => {
      if (!prev) return prev;
      const items = [...prev[key]]; items[index] = { ...items[index], lines: [...items[index].lines, newLine()] };
      return { ...prev, [key]: items };
    });
  };
  const removeLine = (key: "dialogues", i: number, j: number) => {
    setDraft(prev => {
      if (!prev) return prev;
      const items = [...prev[key]]; items[i] = { ...items[i], lines: items[i].lines.filter((_, x) => x !== j) };
      return { ...prev, [key]: items };
    });
  };

  const issues = useMemo(() => {
    if (!draft) return [] as string[];
    const list: string[] = [];
    draft.vocabularies.forEach((w, i) => {
      if (!w.hanzi?.trim() || !w.pinyin?.trim() || !w.meaning_vi?.trim()) list.push(`Từ ${i + 1}: thiếu chữ Hán, Pinyin hoặc nghĩa Việt.`);
    });
    draft.dialogues.forEach((item, i) => {
      if (!item.lines?.length) list.push(`Bài khóa ${i + 1}: chưa có dòng.`);
      item.lines?.forEach((ln, j) => { if (!ln.hanzi?.trim() || !ln.pinyin?.trim() || !ln.meaning_vi?.trim()) list.push(`Bài khóa ${i + 1}, dòng ${j + 1}: thiếu chữ Hán/Pinyin/nghĩa.`); });
    });
    draft.grammar_points.forEach((g, i) => { if (!g.title?.trim() || !g.explanation_vi?.trim()) list.push(`Ngữ pháp ${i + 1}: thiếu tên hoặc giải thích.`); });
    quiz.forEach((q, i) => { if (!q.question.trim() || !q.options.every(v => v.trim()) || !unique(q.options) || !q.options.includes(q.correct_answer)) list.push(`Trắc nghiệm ${i + 1}: cần đề, 4 lựa chọn khác nhau và đáp án đúng.`); });
    return list;
  }, [draft, quiz]);

  const persist = async (action: "save" | "approve") => {
    if (!payload || !draft || busy) return;
    const brokenQuiz = quiz.some(q => !q.question.trim() || !q.options.every(v => v.trim()) || !unique(q.options) || !q.options.includes(q.correct_answer));
    if (action === "approve" && brokenQuiz) { setError("Có câu trắc nghiệm chưa đủ 4 lựa chọn khác nhau và đáp án đúng. Cậu hãy hoàn thiện hoặc xóa câu chưa dùng trước khi duyệt."); return; }
    if (action === "approve" && issues.length && !window.confirm(`Còn ${issues.length} mục cần hoàn thiện. Cậu có thể duyệt trang PDF, nhưng các phần còn thiếu dữ liệu sẽ KHÔNG được áp dụng. Tiếp tục?`)) return;
    if (action === "approve" && !window.confirm(`Cậu đã đối chiếu nội dung trang ${page} với PDF gốc? Duyệt trang không xuất bản bài học.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest(`/teacher/materials/${materialId}/smart-jobs/${jobId}/editor/pages/${page}`, {
        method: "PUT", body: JSON.stringify({ expected_revision: payload.revision, data: draft,
          teacher_quiz: quiz, action, confirmed_pdf: action === "approve" }),
      }) as { message: string; revision: string; reviewed: boolean; links_preserved: boolean };
      await loadPage(page);
      await onJobRefresh();
      setNotice(result.message + (result.links_preserved ? " Liên kết bài học đã được giữ nguyên." : " Cần liên kết lại bài do nhóm trang thay đổi."));
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  const updateQuiz = (i: number, key: keyof Quiz, value: unknown) => {
    setQuiz(items => items.map((it, idx) => idx === i ? { ...it, [key]: value } : it));
  };
  const activeTitle = TABS.find(t => t.key === tab)?.label;
  const counts = draft ? [draft.vocabularies.length, draft.dialogues.length,
    draft.grammar_points.length, draft.exercises.length + quiz.length, draft.other_text.length] : [];

  return <section className={busy ? "sp12 is-busy" : "sp12"} aria-busy={busy} aria-label="Trình biên tập học liệu Smart PDF">
    <div className="sp12-heading"><div><div className="sp12-eyebrow">V12 · TEACHER EDITOR <span>HỌC LIỆU CÓ NGUỒN PDF</span></div>
      <h2>4B. Biên tập Bài khóa (hội thoại) & kiểm duyệt</h2><p>Sửa trực tiếp từng mục, đối chiếu ảnh gốc và duyệt lại. Không sửa bài học chính thức cho đến khi Teacher chọn Áp dụng ở bước 6.</p></div>
      <div className="sp12-heading-icon" aria-hidden="true">✎</div></div>
    {!eligible.length ? <div className="sp12-empty">Hãy trích xuất ít nhất một nhóm trang có nội dung bài học để bắt đầu biên tập.</div>
      : <div className="sp12-chooser"><label htmlFor="sp12-group">Chọn nhóm trang muốn biên tập</label>
        <select id="sp12-group" value={firstPage || ""} disabled={busy} onChange={e => chooseGroup(Number(e.target.value))}>
          <option value="">Chọn nhóm trang</option>
          {eligible.map(g => <option value={g.first_page} key={g.first_page}>Trang {g.pages.join(", ")} · {g.linked_lesson_id ? `Liên kết Bài ID ${g.linked_lesson_id}` : "Chưa liên kết bài"}</option>)}
        </select></div>}
    {open && selectedGroup && <>
      <div className="sp12-toolbar"><div className="sp12-pages">{selectedGroup.pages.map(p => <button type="button" className={p === page ? "is-current" : ""} key={p}
        onClick={() => choosePage(p)} disabled={busy}>Trang {p} {p === page && payload?.reviewed ? "✓" : ""}</button>)}</div>
        <span className={payload?.reviewed ? "sp12-status reviewed" : "sp12-status"}>{payload?.reviewed ? "✓ Đã duyệt" : "● Cần đối chiếu"}</span></div>
      {error && <div className="sp12-alert bad" role="alert">{error}</div>}
      {notice && <div className="sp12-alert good" role="status">{notice}</div>}
      {busy && !draft && <p className="sp12-loading" role="status"><span className="sp12-spinner" aria-hidden="true" />Đang tải bản nháp trang {page}...</p>}
      {draft && <div className="sp12-workspace"><div className="sp12-source"><div className="sp12-pane-title"><strong>PDF GỐC · TRANG {page}</strong><span>Đối chiếu trực tiếp</span></div>
        <div className="sp12-pdf-frame">{pdf ? <img src={pdf} alt={`Trang gốc ${page}`} /> : <div className="sp12-loading">{pdfLoading && <span className="sp12-spinner" aria-hidden="true" />}{pdfLoading ? "Đang tải ảnh PDF…" : "Không xem được ảnh PDF"}</div>}</div>
        <div className="sp12-source-foot">Nguồn trang {page} được giữ nguyên khi lưu · Không thể đổi số bài tự nhận diện trong màn này.</div></div>
        <div className="sp12-edit-area"><div className="sp12-pane-title"><strong>NỘI DUNG CÓ THỂ BIÊN TẬP</strong><span>{dirty ? "● Chưa lưu" : "Đồng bộ"}</span></div>
          <nav className="sp12-tabs" aria-label="Loại học liệu">{TABS.map((t, i) => <button type="button" key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
            {t.label} <span>{counts[i]}</span></button>)}</nav>
          <div className="sp12-tabhead"><div><h3>{activeTitle}</h3><p>{TABS.find(t => t.key === tab)?.help}</p></div>
            {tab !== "other_text" && <button className="sp12-add" type="button" onClick={() => addArray(tab)}>+ Thêm mục</button>}</div>
          <div className="sp12-records">
            {tab === "vocabularies" && draft.vocabularies.map((item, i) => <article className="sp12-record" key={i}>
              <div className="sp12-record-top"><strong>Từ {i + 1}</strong><button type="button" onClick={() => removeArray("vocabularies", i)}>Xóa mục</button></div>
              <div className="sp12-field-grid"><Field label="Chữ Hán" important value={item.hanzi} onChange={v => changeArray("vocabularies", i, { hanzi: v })} placeholder="你好" />
                <Field label="Pinyin" important value={item.pinyin} onChange={v => changeArray("vocabularies", i, { pinyin: v })} placeholder="nǐ hǎo" /></div>
              <Field label="Nghĩa tiếng Việt" important value={item.meaning_vi} onChange={v => changeArray("vocabularies", i, { meaning_vi: v })} />
              <label className="sp12-field"><span>Phân loại</span><select value={item.category || "vocabulary"} onChange={e => changeArray("vocabularies", i, { category: e.target.value })}>
                <option value="vocabulary">Từ vựng</option><option value="proper_noun">Danh từ riêng</option><option value="supplement">Từ bổ sung (không tự đưa vào HSK)</option></select></label></article>)}
            {tab === "dialogues" && draft.dialogues.map((item, i) => <article className="sp12-record" key={i}>
              <div className="sp12-record-top"><strong>Bài khóa {i + 1}</strong><button onClick={() => removeArray(tab, i)} type="button">Xóa mục</button></div>
              <Field label="Tiêu đề" value={item.title} onChange={v => changeArray(tab, i, { title: v })} />
              {item.lines.map((line, j) => <div className="sp12-subrecord" key={j}><div className="sp12-subhead">Dòng {j + 1}<button onClick={() => removeLine(tab, i, j)} type="button">Bỏ dòng</button></div>
                <Field label="Người nói (nếu có)" value={line.speaker} onChange={v => changeLine(tab, i, j, { speaker: v })} />
                <Field label="Chữ Hán" important multi value={line.hanzi} onChange={v => changeLine(tab, i, j, { hanzi: v })} />
                <Field label="Pinyin" important multi value={line.pinyin} onChange={v => changeLine(tab, i, j, { pinyin: v })} />
                <Field label="Nghĩa tiếng Việt" important multi value={line.meaning_vi} onChange={v => changeLine(tab, i, j, { meaning_vi: v })} />
              </div>)}<button className="sp12-inline-add" type="button" onClick={() => addLine(tab, i)}>+ Thêm dòng</button></article>)}
            {tab === "grammar_points" && draft.grammar_points.map((item, i) => <article className="sp12-record" key={i}>
              <div className="sp12-record-top"><strong>Ngữ pháp {i + 1}</strong><button onClick={() => removeArray("grammar_points", i)} type="button">Xóa mục</button></div>
              <Field label="Tên điểm ngữ pháp" important value={item.title} onChange={v => changeArray("grammar_points", i, { title: v })} />
              <Field label="Cấu trúc" value={item.structure} onChange={v => changeArray("grammar_points", i, { structure: v })} placeholder="Ví dụ: Chủ ngữ + 是 + danh từ" />
              <Field label="Giải thích tiếng Việt" important multi value={item.explanation_vi} onChange={v => changeArray("grammar_points", i, { explanation_vi: v })} /></article>)}
            {tab === "exercises" && <><p className="sp12-note">Câu gốc từ PDF được giữ để tham khảo. Phần trắc nghiệm bên dưới do Teacher tự biên tập; không có đáp án tự sinh.</p>
              {draft.exercises.map((item, i) => <article className="sp12-record" key={i}><div className="sp12-record-top"><strong>Câu gốc PDF {i + 1}</strong><button type="button" onClick={() => removeArray("exercises", i)}>Xóa mục</button></div>
                <Field label="Đề bài đọc từ PDF" multi value={item.question} onChange={v => changeArray("exercises", i, { question: v })} />
                <Field label="Đáp án trong sách (nếu có)" multi value={item.answer} onChange={v => changeArray("exercises", i, { answer: v })} /></article>)}
              <div className="sp12-quiz-title"><h4>Trắc nghiệm do Teacher biên tập ({quiz.length})</h4><button className="sp12-add" type="button" onClick={() => setQuiz(q => [...q, { question: "", options: ["", "", "", ""], correct_answer: "", explanation_vi: "", source_pdf_page: page }])}>+ Tạo trắc nghiệm</button></div>
              {quiz.map((item, i) => <article className="sp12-record quiz" key={i}><div className="sp12-record-top"><strong>Trắc nghiệm {i + 1}</strong><button type="button" onClick={() => setQuiz(q => q.filter((_, j) => i !== j))}>Xóa mục</button></div>
                <Field label="Câu hỏi" important multi value={item.question} onChange={v => updateQuiz(i, "question", v)} />
                <div className="sp12-option-list">{item.options.map((opt, j) => <label key={j} className={!opt.trim() || item.options.filter(o => o === opt).length > 1 ? "sp12-option is-invalid" : "sp12-option"}><span>{String.fromCharCode(65 + j)}</span><input aria-label={`Phương án ${String.fromCharCode(65 + j)}`} value={opt} onChange={e => {
                  const changed = [...item.options]; changed[j] = e.target.value;
                  setQuiz(q => q.map((x, k) => k === i ? { ...x, options: changed, correct_answer: x.correct_answer === opt ? e.target.value : x.correct_answer } : x));
                }} placeholder="Nhập nội dung lựa chọn" />
                  <input type="radio" name={`sp12-answer-${i}`} title="Chọn đáp án đúng" aria-label={`Đáp án đúng ${String.fromCharCode(65 + j)}`}
                    checked={Boolean(opt) && item.correct_answer === opt} onChange={() => updateQuiz(i, "correct_answer", opt)} /></label>)}</div>
                {(!item.options.every(v => v.trim()) || !unique(item.options) || !item.options.includes(item.correct_answer)) && <p className="sp12-field-error sp12-quiz-error">Cần đề, 4 lựa chọn khác nhau (không để trống) và chọn một đáp án đúng.</p>}
                <Field label="Giải thích đáp án" multi value={item.explanation_vi} onChange={v => updateQuiz(i, "explanation_vi", v)} />
                <small>Nguồn: PDF trang {page} · Chỉ nhập đáp án được Teacher kiểm tra</small></article>)}
              </>}
            {tab === "other_text" && <><Field label="Các đoạn văn bản chưa phân loại (mỗi dòng một mục)" multi value={draft.other_text.join("\n")}
              onChange={v => setDraft(d => d ? { ...d, other_text: v.split("\n").map(s => s.trim()).filter(Boolean) } : d)} />
              <Field label="Cảnh báo trích xuất (mỗi dòng một cảnh báo)" multi value={draft.warnings.join("\n")}
                onChange={v => setDraft(d => d ? { ...d, warnings: v.split("\n").map(s => s.trim()).filter(Boolean) } : d)} /></>}
            {counts[TABS.findIndex(t => t.key === tab)] === 0 && tab !== "exercises" && tab !== "other_text" && <div className="sp12-empty-small">Trang này chưa có {activeTitle?.toLowerCase()}. Cậu có thể thêm nếu nội dung có trong PDF.</div>}
          </div>
          <div className={issues.length ? "sp12-quality has-issues" : "sp12-quality"}><div><strong>Kiểm tra trước khi áp dụng</strong><span>{issues.length ? `${issues.length} mục cần hoàn thiện` : "Các mục đã nhập có đủ trường cơ bản"}</span></div>
            {issues.length ? <details><summary>Xem {issues.length} lưu ý</summary><ul>{issues.slice(0, 24).map((issue, i) => <li key={i}>{issue}</li>)}</ul></details> : <p>✓ Các trường cơ bản đã đầy đủ. Teacher vẫn phải kiểm tra chính xác so với PDF.</p>}</div>
          <div className="sp12-savebar"><span className={dirty ? "sp12-savestate is-dirty" : payload?.reviewed ? "sp12-savestate is-reviewed" : "sp12-savestate"}>{dirty ? "Có chỉnh sửa chưa lưu" : payload?.reviewed ? "Trang đã được duyệt" : "Trang chưa được duyệt"}</span>
            <div><button type="button" className="sp12-secondary" disabled={busy || !dirty} onClick={() => { if (payload) { setDraft(joinLessonTexts(structuredClone(payload.data))); setQuiz(structuredClone(payload.teacher_quiz)); } }}>Hoàn tác</button>
              <button type="button" className="sp12-secondary" disabled={busy || !dirty} onClick={() => void persist("save")}>{busy && <span className="sp12-spinner" aria-hidden="true" />}Lưu nháp</button>
              <button type="button" className="sp12-primary" disabled={busy || (!dirty && Boolean(payload?.reviewed))} onClick={() => void persist("approve")}>{busy ? <span className="sp12-spinner" aria-hidden="true" /> : "✓ "}Đối chiếu & duyệt trang</button></div></div>
        </div></div>}
      {error && !draft && <div className="sp12-alert bad" role="alert">{error}</div>}
    </>}
    <footer className="sp12-footer">Lưu nháp → Duyệt từng trang → Xem trước nội dung cũ / mới → Chọn phần → Áp dụng vào bài. Không xuất bản tự động.</footer>
  </section>;
}
