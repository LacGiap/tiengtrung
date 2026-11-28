import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../services/api";
import "./SmartPdfApplyPanel.css";

type GroupLink = {
  first_page: number;
  pages: number[];
  reviewed: boolean;
  is_frontmatter: boolean;
  linked_lesson_id: number | null;
};
type ReviewSection = {
  key: string;
  label: string;
  old_count: number;
  new_count: number;
  can_select: boolean;
  errors: string[];
  old_preview: string[];
  new_preview: string[];
};
type ApplyPreview = {
  lesson_id: number;
  lesson_title: string;
  course_code: string;
  is_published: boolean;
  pages: number[];
  preview_token: string;
  blockers: string[];
  student_usage: Record<string, number>;
  requires_student_reset: boolean; // V13_PROGRESS_RESET
  reset_confirmation_text: string;
  sections: ReviewSection[];
  warnings: string[];
  exercise_count: number;
};
type Props = { materialId: number; jobId: number; groups: GroupLink[] };
const describe = (error: unknown) => error instanceof Error ? error.message : String(error);

export default function SmartPdfApplyPanel({ materialId, jobId, groups }: Props) {
  const linked = useMemo(() => groups.filter(g => !g.is_frontmatter && g.reviewed && !!g.linked_lesson_id), [groups]);
  const [chosenPage, setChosenPage] = useState(0);
  const [preview, setPreview] = useState<ApplyPreview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmedSource, setConfirmedSource] = useState(false);
  const [confirmedReplace, setConfirmedReplace] = useState(false);
  const [confirmedRepublish, setConfirmedRepublish] = useState(false);
  const [resetProgress, setResetProgress] = useState(false);
  const [resetPhrase, setResetPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    setPreview(null); setChosenPage(0); setSelected([]);
    setConfirmedSource(false); setConfirmedReplace(false); setConfirmedRepublish(false);
    setResetProgress(false); setResetPhrase("");
    setDone(""); setError("");
  }, [jobId, materialId]);

  const loadPreview = async () => {
    if (!chosenPage || busy) return;
    setBusy(true); setError(""); setDone(""); setPreview(null); setSelected([]);
    setConfirmedSource(false); setConfirmedReplace(false); setConfirmedRepublish(false);
    setResetProgress(false); setResetPhrase("");
    try {
      const value = await apiRequest(`/teacher/materials/${materialId}/smart-jobs/${jobId}/apply-preview/${chosenPage}`) as ApplyPreview;
      setPreview(value);
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };
  const apply = async () => {
    if (!preview || !selected.length || busy || !confirmedSource || !confirmedReplace || !confirmedRepublish || preview.blockers.length) return;
    if (preview.requires_student_reset && (!resetProgress || resetPhrase.trim() !== preview.reset_confirmation_text)) return;
    if (!window.confirm(`Xác nhận THAY ${selected.length} phần học liệu trong bài ID ${preview.lesson_id}?\n${preview.requires_student_reset ? "Toàn bộ tiến độ học viên của BÀI NÀY sẽ được đặt lại và sao lưu vào nhật ký.\n" : ""}Bài sẽ chuyển về NHÁP, không tự xuất bản.`)) return;
    setBusy(true); setError(""); setDone("");
    try {
      const result = await apiRequest(`/teacher/materials/${materialId}/smart-jobs/${jobId}/apply-group`, {
        method: "POST", body: JSON.stringify({
          first_page: chosenPage, lesson_id: preview.lesson_id,
          preview_token: preview.preview_token, selected_sections: selected,
          confirmed_source_pages: confirmedSource, confirmed_replace: confirmedReplace,
          confirmed_republish: confirmedRepublish,
          reset_student_progress: preview.requires_student_reset && resetProgress,
          reset_confirmation: preview.requires_student_reset ? resetPhrase.trim() : null,
        }),
      }) as { message: string; audit_id: number };
      setDone(`${result.message} Nhật ký #${result.audit_id}.`);
      setPreview(null); setSelected([]);
      setConfirmedSource(false); setConfirmedReplace(false); setConfirmedRepublish(false);
    } catch (e) { setError(describe(e)); }
    finally { setBusy(false); }
  };

  return <section className="sp-apply" aria-label="Áp dụng học liệu đã duyệt">
    <h2>6. Xem trước và áp dụng học liệu vào bài học (V13)</h2>
    <p>Chỉ áp dụng phần đã chọn sau khi Teacher đối chiếu PDF. Nội dung cũ được sao lưu trong PostgreSQL; bài đã áp dụng chuyển về <b>nháp</b> để kiểm duyệt, xuất bản lại.</p>
    {linked.length === 0 ? <p>Hãy duyệt các trang và bấm <b>Lưu liên kết nháp</b> ở bước 5 trước.</p> : <div className="sp-apply-controls">
      <label htmlFor="sp-apply-group">Nhóm trang đã được duyệt và liên kết</label>
      <select id="sp-apply-group" value={chosenPage || ""} disabled={busy} onChange={e => {
        setChosenPage(Number(e.target.value)); setPreview(null); setSelected([]); setError(""); setDone("");
        setResetProgress(false); setResetPhrase("");
      }}>
        <option value="">Chọn nhóm để xem trước</option>
        {linked.map(g => <option key={g.first_page} value={g.first_page}>Trang {g.pages.join(", ")} · Bài ID {g.linked_lesson_id}</option>)}
      </select>
      <button type="button" disabled={!chosenPage || busy} onClick={() => void loadPreview()}>{busy ? "Đang xử lý..." : "Xem trước nội dung cũ / mới"}</button>
    </div>}
    {error && <p className="sp-apply-error" role="alert">{error}</p>}
    {done && <p className="sp-apply-success" role="status">{done}</p>}
    {preview && <div>
      <p><b>{preview.course_code} · {preview.lesson_title}</b> — trang nguồn {preview.pages.join(", ")}</p>
      {preview.is_published && <p className="sp-apply-warning">Bài này đã xuất bản. Nếu được phép áp dụng, nó sẽ chuyển về nháp. Học viên không thấy bài này cho tới khi Teacher kiểm tra và xuất bản lại.</p>}
      {preview.requires_student_reset && <div className="sp-apply-reset" role="note">
        <strong>⚠ Bài này đã có tiến độ học viên</strong>
        <p>V13 cho phép cập nhật nhưng phải chủ động đặt lại tiến độ của <b>riêng bài {preview.lesson_id}</b>. Bản ghi cũ được lưu trong nhật ký áp dụng. Điểm kiểm tra, nghe và ôn từ thuộc bài này sẽ không còn hiển thị trong tài khoản học viên.</p>
        <label><input type="checkbox" checked={resetProgress} disabled={busy} onChange={e => setResetProgress(e.target.checked)} /> Tôi đồng ý đặt lại toàn bộ lịch sử học của riêng bài này.</label>
        {resetProgress && <label className="sp-apply-reset-code">Gõ <code>{preview.reset_confirmation_text}</code> để xác nhận
          <input type="text" value={resetPhrase} disabled={busy} onChange={e => setResetPhrase(e.target.value)} placeholder={preview.reset_confirmation_text} autoComplete="off" />
        </label>}
      </div>}
      {!!preview.blockers.length && <div className="sp-apply-error" role="alert"><b>Không thể áp dụng lúc này:</b><ul>{preview.blockers.map((b, i) => <li key={i}>{b}</li>)}</ul></div>}
      <p><b>Dữ liệu học viên:</b> {Object.entries(preview.student_usage).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
      <div className="sp-apply-comparison">
        {preview.sections.map(section => <article key={section.key} className="sp-apply-section">
          <label className="sp-apply-check"><input type="checkbox" disabled={busy || !!preview.blockers.length || !section.can_select}
            checked={selected.includes(section.key)} onChange={e => setSelected(items => e.target.checked ? [...items, section.key] : items.filter(k => k !== section.key))} />
            <b>{section.label}</b> <span>({section.old_count} cũ → {section.new_count} mới)</span></label>
          {section.errors.length > 0 && <ul className="sp-apply-errors">{section.errors.slice(0, 6).map((m, i) => <li key={i}>{m}</li>)}</ul>}
          <div className="sp-apply-cols">
            <div><b>Đang có</b>{section.old_preview.length ? <ul>{section.old_preview.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p>Chưa có</p>}</div>
            <div><b>Từ PDF đã duyệt</b>{section.new_preview.length ? <ul>{section.new_preview.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p>Không có mục hợp lệ</p>}</div>
          </div>
        </article>)}
      </div>
      <p className="sp-apply-warning">{preview.exercise_count} câu bài tập gốc đọc từ PDF: không tự biến thành trắc nghiệm. Chỉ câu hỏi được Teacher nhập đủ 4 lựa chọn và đáp án đúng trong V12 mới có thể chọn để áp dụng.</p>
      {preview.warnings.length > 0 && <details><summary>Cảnh báo nguồn ({preview.warnings.length})</summary><ul>{preview.warnings.slice(0, 30).map((s, i) => <li key={i}>{s}</li>)}</ul></details>}
      <div className="sp-apply-confirms">
        <label><input type="checkbox" checked={confirmedSource} onChange={e => setConfirmedSource(e.target.checked)} /> Tôi đã đối chiếu từng mục cần áp dụng với PDF.</label>
        <label><input type="checkbox" checked={confirmedReplace} onChange={e => setConfirmedReplace(e.target.checked)} /> Tôi đồng ý thay thế các mục được chọn; bản cũ được sao lưu.</label>
        <label><input type="checkbox" checked={confirmedRepublish} onChange={e => setConfirmedRepublish(e.target.checked)} /> Tôi hiểu bài sẽ chuyển về nháp và phải xuất bản lại.</label>
      </div>
      <button className="sp-apply-submit" type="button"
        disabled={busy || !!preview.blockers.length || !selected.length || !confirmedSource || !confirmedReplace || !confirmedRepublish || (preview.requires_student_reset && (!resetProgress || resetPhrase.trim() !== preview.reset_confirmation_text))}
        onClick={() => void apply()}>Áp dụng {selected.length} phần vào Bài {preview.lesson_id} (chuyển về nháp)</button>
    </div>}
  </section>;
}
