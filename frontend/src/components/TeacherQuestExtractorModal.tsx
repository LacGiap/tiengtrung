import { useEffect, useState } from "react";
import { API_URL, apiRequest } from "../services/api";
import InteractiveExerciseCard, { EXERCISE_TYPE_META } from "./InteractiveExerciseCard";
import "./TeacherQuestExtractorModal.css";

type MaterialSummary = {
  id: number;
  original_filename: string;
  page_count: number;
};

type ExtractedQuest = {
  exercise_type: string;
  question: string;
  options: string[];
  correct_answer: string;
  explanation_vi: string | null;
  source_label?: string | null;
  selected: boolean;
};

type Props = {
  lessonId: number;
  lessonTitle: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

export default function TeacherQuestExtractorModal({ lessonId, lessonTitle, onClose, onSaved }: Props) {
  const [sourceTab, setSourceTab] = useState<"upload" | "pdf">("upload");
  const [files, setFiles] = useState<File[]>([]);
  const [materials, setMaterials] = useState<MaterialSummary[]>([]);
  const [materialId, setMaterialId] = useState<number>(0);
  const [pages, setPages] = useState<string>("22-24");
  const [hint, setHint] = useState<string>("");

  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [usedModel, setUsedModel] = useState("");
  const [drafts, setDrafts] = useState<ExtractedQuest[]>([]);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewAnswers, setPreviewAnswers] = useState<Record<number, string>>({});
  const [saveMode, setSaveMode] = useState<"append" | "replace">("append");

  useEffect(() => {
    void apiRequest("/teacher/materials")
      .then((res) => {
        const list = (res as MaterialSummary[]) || [];
        setMaterials(list);
        if (list.length > 0) setMaterialId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const handleExtract = async () => {
    setError("");
    setWarnings([]);
    if (sourceTab === "upload" && files.length === 0) {
      setError("Vui lòng chọn ít nhất 1 ảnh chụp trang bài tập (tối đa 5 ảnh).");
      return;
    }
    if (sourceTab === "pdf" && (!materialId || !pages.trim())) {
      setError("Vui lòng chọn tệp PDF và nhập số trang bài tập (VD: 22-24).");
      return;
    }

    setExtracting(true);
    try {
      let data: { model: string; exercises: Omit<ExtractedQuest, "selected">[]; warnings?: string[] };

      if (sourceTab === "upload") {
        const form = new FormData();
        files.slice(0, 5).forEach((f) => form.append("files", f));
        if (hint.trim()) form.append("hint", hint.trim());
        const token = localStorage.getItem("access_token");
        const resp = await fetch(`${API_URL}/teacher/lessons/${lessonId}/extract-quests/upload`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
        });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json?.detail || "Không thể trích xuất bài tập từ ảnh.");
        data = json;
      } else {
        data = (await apiRequest(`/teacher/lessons/${lessonId}/extract-quests/from-pdf`, {
          method: "POST",
          body: JSON.stringify({
            material_id: materialId,
            pages: pages.trim(),
            hint: hint.trim() || null,
          }),
        })) as typeof data;
      }

      setUsedModel(data.model || "");
      setWarnings(data.warnings || []);
      setDrafts((data.exercises || []).map((ex) => ({ ...ex, selected: true })));
      setPreviewAnswers({});
      if (!data.exercises?.length) {
        setError("AI không tìm thấy bài tập chấm tự động phù hợp trên các trang này. Thử chọn trang bài tập khác hoặc thêm ghi chú hướng dẫn.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Trích xuất bài tập thất bại.");
    } finally {
      setExtracting(false);
    }
  };

  const updateDraft = (idx: number, patch: Partial<ExtractedQuest>) => {
    setDrafts((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const selectedDrafts = drafts.filter((d) => d.selected);

  const handleSaveSelected = async () => {
    if (!selectedDrafts.length) {
      setError("Hãy tick chọn ít nhất 1 câu hỏi để lưu.");
      return;
    }
    if (
      saveMode === "replace" &&
      !window.confirm(`Thay thế TOÀN BỘ bài tập cũ của bài này bằng ${selectedDrafts.length} câu mới trích xuất?`)
    ) {
      return;
    }

    setSaving(true);
    setError("");
    try {
      await apiRequest(`/teacher/lessons/${lessonId}/exercises/bulk`, {
        method: "POST",
        body: JSON.stringify({
          mode: saveMode,
          exercises: selectedDrafts.map((d) => ({
            exercise_type: d.exercise_type,
            question: d.question,
            options: d.options,
            correct_answer: d.correct_answer,
            explanation_vi: d.explanation_vi || null,
          })),
        }),
      });
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu danh sách bài tập.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="qem-overlay" role="dialog" aria-modal="true" onMouseDown={onClose}>
      <div className="qem-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header className="qem-head">
          <div>
            <p className="qem-eyebrow">AI TEXTBOOK QUEST EXTRACTOR</p>
            <h2>✨ Trích xuất bài tập từ sách giáo trình</h2>
            <small>Đang áp dụng cho: <b>{lessonTitle}</b> · Hỗ trợ đủ 5 dạng (Trắc nghiệm, Đúng/Sai, Điền từ, Sắp xếp câu, Ghép cặp)</small>
          </div>
          <button type="button" className="qem-close" onClick={onClose} aria-label="Đóng">
            ×
          </button>
        </header>

        <div className="qem-body">
          {/* Source Selector */}
          <div className="qem-source-box">
            <div className="qem-tabs">
              <button
                type="button"
                className={sourceTab === "upload" ? "active" : ""}
                onClick={() => setSourceTab("upload")}
              >
                📷 Tải ảnh chụp trang bài tập (1–5 ảnh)
              </button>
              <button
                type="button"
                className={sourceTab === "pdf" ? "active" : ""}
                onClick={() => setSourceTab("pdf")}
              >
                📄 Chọn trang từ giáo trình PDF đã tải lên
              </button>
            </div>

            {sourceTab === "upload" ? (
              <div className="qem-upload-zone">
                <label className="qem-file-drop">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))}
                  />
                  <strong>
                    {files.length > 0
                      ? `✓ Đã chọn ${files.length} ảnh: ${files.map((f) => f.name).join(", ")}`
                      : "Chọn hoặc kéo thả 1–5 ảnh chụp trang bài tập sách giáo trình (PNG, JPG, WEBP)"}
                  </strong>
                  <span>Mẹo: Chụp rõ các phần 判断正误 (Đúng/Sai), 选词填空 (Điền từ), 连词成句 (Sắp xếp), 连线 (Ghép cặp), 回答问题</span>
                </label>
              </div>
            ) : (
              <div className="qem-pdf-grid">
                <div>
                  <label>Chọn giáo trình PDF</label>
                  <select value={materialId} onChange={(e) => setMaterialId(Number(e.target.value))}>
                    {materials.length === 0 && <option value={0}>Chưa có tệp PDF nào được tải lên</option>}
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        #{m.id} · {m.original_filename} ({m.page_count} trang)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Trang bài tập (tối đa 5 trang)</label>
                  <input
                    value={pages}
                    onChange={(e) => setPages(e.target.value)}
                    placeholder="VD: 22-24 hoặc 22,24"
                  />
                </div>
              </div>
            )}

            <div className="qem-hint-row">
              <input
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="Ghi chú thêm cho AI (tùy chọn) — VD: Giữ nguyên các câu 判断正误 và tạo thêm bài điền từ 选词填空..."
              />
              <button
                type="button"
                className="qem-extract-btn"
                disabled={extracting}
                onClick={() => void handleExtract()}
              >
                {extracting ? "⏳ AI đang đọc sách..." : "✨ AI Trích xuất bài tập"}
              </button>
            </div>
          </div>

          {error && <div className="qem-error" role="alert">{error}</div>}
          {warnings.length > 0 && (
            <div className="qem-warning">
              <strong>Lưu ý từ AI:</strong>
              <ul>
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Extracted Draft List */}
          {drafts.length > 0 && (
            <div className="qem-results">
              <div className="qem-results-bar">
                <div>
                  <strong>
                    Đã trích xuất {drafts.length} bài tập ({selectedDrafts.length} đang chọn)
                  </strong>
                  {usedModel && <span className="qem-model-pill">Model: {usedModel}</span>}
                </div>
                <div className="qem-results-actions">
                  <button
                    type="button"
                    className={previewMode ? "active" : ""}
                    onClick={() => setPreviewMode((p) => !p)}
                  >
                    {previewMode ? "✏️ Quay lại chỉnh sửa" : "👁 Xem thử giao diện học viên"}
                  </button>
                </div>
              </div>

              {previewMode ? (
                <div className="qem-preview-list">
                  {selectedDrafts.map((ex, idx) => (
                    <InteractiveExerciseCard
                      key={idx}
                      exercise={{ id: idx + 1, ...ex }}
                      index={idx}
                      value={previewAnswers[idx] || ""}
                      onChange={(ans) => setPreviewAnswers((prev) => ({ ...prev, [idx]: ans }))}
                    />
                  ))}
                </div>
              ) : (
                <div className="qem-draft-list">
                  {drafts.map((item, idx) => (
                    <article key={idx} className={`qem-draft-card ${item.selected ? "" : "muted"}`}>
                      <div className="qem-draft-top">
                        <label className="qem-check">
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={(e) => updateDraft(idx, { selected: e.target.checked })}
                          />
                          <b>Câu #{idx + 1}</b>
                          {item.source_label && <span className="qem-source-tag">{item.source_label}</span>}
                        </label>
                        <select
                          value={item.exercise_type}
                          onChange={(e) => updateDraft(idx, { exercise_type: e.target.value })}
                        >
                          {Object.entries(EXERCISE_TYPE_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.badge}
                            </option>
                          ))}
                        </select>
                      </div>

                      <textarea
                        rows={2}
                        value={item.question}
                        onChange={(e) => updateDraft(idx, { question: e.target.value })}
                        placeholder="Nội dung câu hỏi"
                      />

                      <div className="qem-draft-grid">
                        <div>
                          <small>
                            {item.exercise_type === "matching"
                              ? "Các cặp nối (mỗi dòng 1 cặp: Trái ||| Phải)"
                              : item.exercise_type === "reorder"
                              ? "Các thẻ từ rời (mỗi dòng 1 thẻ)"
                              : "Các lựa chọn (mỗi dòng 1 mục)"}
                          </small>
                          <textarea
                            rows={Math.min(5, Math.max(2, item.options.length))}
                            value={item.options.join("\n")}
                            onChange={(e) =>
                              updateDraft(idx, {
                                options: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                              })
                            }
                          />
                        </div>
                        <div>
                          <small>Đáp án đúng</small>
                          <input
                            value={item.correct_answer}
                            onChange={(e) => updateDraft(idx, { correct_answer: e.target.value })}
                          />
                          <small style={{ marginTop: 6, display: "block" }}>Giải thích tiếng Việt</small>
                          <input
                            value={item.explanation_vi || ""}
                            onChange={(e) => updateDraft(idx, { explanation_vi: e.target.value })}
                          />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="qem-foot">
          <div className="qem-save-mode">
            <label>
              <input
                type="radio"
                name="qem-save-mode"
                checked={saveMode === "append"}
                onChange={() => setSaveMode("append")}
              />
              ➕ Thêm nối tiếp vào bài tập hiện có
            </label>
            <label>
              <input
                type="radio"
                name="qem-save-mode"
                checked={saveMode === "replace"}
                onChange={() => setSaveMode("replace")}
              />
              🔄 Thay thế toàn bộ bài tập cũ
            </label>
          </div>

          <div className="qem-foot-btns">
            <button type="button" onClick={onClose}>
              Hủy
            </button>
            <button
              type="button"
              className="qem-save-btn"
              disabled={saving || selectedDrafts.length === 0}
              onClick={() => void handleSaveSelected()}
            >
              {saving ? "Đang lưu..." : `✓ Lưu ${selectedDrafts.length} bài tập vào bài học`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
