import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import TeacherAppLayout from "../components/TeacherAppLayout";
import { apiRequest } from "../services/api";
import {
  formatDuration,
  mediaUrl,
  type ExamOption,
  type ExamQuestion,
  type SharedBanks,
} from "./exams/examShared";
import "./TeacherExamsPage.css";

type TeacherExamSummary = {
  id: number;
  code: string;
  title: string;
  level: string;
  standard_version: string;
  description: string;
  duration_minutes: number;
  total_score: number;
  passing_score: number;
  question_count: number;
  audio_url: string | null;
  is_published: boolean;
  attempt_count: number;
  pass_count: number;
  avg_score: number | null;
  warnings: string[];
  updated_at: string;
};

type StudentAttemptRow = {
  id: number;
  student_name: string;
  student_email: string;
  listening_score: number;
  reading_score: number;
  total_score: number;
  passed: boolean;
  correct_count: number;
  total_questions: number;
  duration_seconds: number;
  submitted_at: string;
};

type TeacherExamDetail = {
  id: number;
  code: string;
  title: string;
  level: string;
  standard_version: string;
  description: string;
  duration_minutes: number;
  total_score: number;
  passing_score: number;
  question_count: number;
  audio_filename: string | null;
  audio_url: string | null;
  is_published: boolean;
  shared_banks: SharedBanks;
  questions: ExamQuestion[];
  warnings: string[];
  recent_attempts: StudentAttemptRow[];
};

type ActiveTab = "list" | "import" | "editor";

const LEVELS = ["HSK 1", "HSK 2", "HSK 3"] as const;
const VERSIONS = ["HSK 2.0", "HSK 3.0"] as const;
const QUESTION_KINDS = [
  { value: "choice_text", label: "Trắc nghiệm chữ (A / B / C)" },
  { value: "tf_image", label: "Nghe + Tranh Đúng/Sai (√ / ×)" },
  { value: "choice_image_3", label: "Nghe + 3 Tranh (A / B / C)" },
  { value: "match_bank_image", label: "Ghép tranh kho chung (A – F)" },
  { value: "tf_image_word", label: "Đọc + Tranh & Từ Đúng/Sai (√ / ×)" },
  { value: "match_bank_sentence", label: "Ghép câu hỏi – trả lời (A – F)" },
  { value: "fill_bank_word", label: "Điền từ vào chỗ trống (A – F)" },
];

export default function TeacherExamsPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<ActiveTab>("list");
  const [exams, setExams] = useState<TeacherExamSummary[]>([]);
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // PDF+MP3 Importer state
  const [impTitle, setImpTitle] = useState("");
  const [impCode, setImpCode] = useState("");
  const [impLevel, setImpLevel] = useState("HSK 1");
  const [impVersion, setImpVersion] = useState("HSK 2.0");
  const [impDuration, setImpDuration] = useState(40);
  const [impPassing, setImpPassing] = useState(120);
  const [impDesc, setImpDesc] = useState("");
  const [examPdf, setExamPdf] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [answerPdf, setAnswerPdf] = useState<File | null>(null);
  const [transcriptPdf, setTranscriptPdf] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);

  // Editor state
  const [detail, setDetail] = useState<TeacherExamDetail | null>(null);
  const [editorSubTab, setEditorSubTab] = useState<"questions" | "attempts">("questions");
  const [sectionFilter, setSectionFilter] = useState<"all" | "listening" | "reading">("all");
  const [saving, setSaving] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = (await apiRequest("/teacher/exams")) as { exams: TeacherExamSummary[] };
      setExams(res.exams || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách đề thi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const openEditor = async (examId: number, subTab: "questions" | "attempts" = "questions") => {
    setError("");
    try {
      const res = (await apiRequest(`/teacher/exams/${examId}`)) as TeacherExamDetail;
      setDetail(res);
      setEditorSubTab(subTab);
      setTab("editor");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở được chi tiết đề thi.");
    }
  };

  const handleImportPdf = async (e: FormEvent) => {
    e.preventDefault();
    if (!examPdf) {
      setError("Vui lòng chọn tệp Đề thi (.pdf).");
      return;
    }
    setImporting(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("title", impTitle.trim() || `Đề thi ${impLevel} (${examPdf.name.replace(/\.pdf$/i, "")})`);
      fd.append("level", impLevel);
      fd.append("standard_version", impVersion);
      fd.append("code", impCode.trim());
      fd.append("description", impDesc.trim());
      fd.append("duration_minutes", String(impDuration));
      fd.append("passing_score", String(impPassing));
      fd.append("exam_pdf", examPdf);
      if (audioFile) fd.append("audio_file", audioFile);
      if (answerPdf) fd.append("answer_pdf", answerPdf);
      if (transcriptPdf) fd.append("transcript_pdf", transcriptPdf);

      const res = (await apiRequest("/teacher/exams/import-pdf", {
        method: "POST",
        body: fd,
      })) as { id: number; message: string };

      setNotice(res.message);
      setImpTitle("");
      setImpCode("");
      setImpDesc("");
      setExamPdf(null);
      setAudioFile(null);
      setAnswerPdf(null);
      setTranscriptPdf(null);
      await loadList();
      await openEditor(res.id, "questions");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bóc tách PDF thất bại.");
    } finally {
      setImporting(false);
    }
  };

  const handleCreateBlank = async () => {
    setError("");
    try {
      const res = (await apiRequest("/teacher/exams", {
        method: "POST",
        body: JSON.stringify({
          title: "Đề kiểm tra HSK 1 mới",
          level: "HSK 1",
          standard_version: "HSK 3.0",
          description: "Đề luyện tập do Giảng viên tự biên soạn.",
          duration_minutes: 20,
          total_score: 200,
          passing_score: 120,
        }),
      })) as { id: number; message: string };
      setNotice(res.message);
      await loadList();
      await openEditor(res.id, "questions");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được đề mới.");
    }
  };

  const handleTogglePublish = async (examId: number) => {
    setError("");
    try {
      const res = (await apiRequest(`/teacher/exams/${examId}/toggle-publish`, {
        method: "POST",
      })) as { is_published: boolean; message: string };
      setNotice(res.message);
      await loadList();
      if (detail && detail.id === examId) {
        setDetail({ ...detail, is_published: res.is_published });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đổi được trạng thái xuất bản.");
    }
  };

  const handleDeleteExam = async (exam: TeacherExamSummary) => {
    if (!window.confirm(`Xóa đề thi "${exam.title}" cùng toàn bộ lượt làm bài?`)) return;
    setError("");
    try {
      const res = (await apiRequest(`/teacher/exams/${exam.id}`, { method: "DELETE" })) as { message: string };
      setNotice(res.message);
      if (detail?.id === exam.id) {
        setDetail(null);
        setTab("list");
      }
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xóa được đề thi.");
    }
  };

  const updateQuestion = (idx: number, patch: Partial<ExamQuestion>) => {
    if (!detail) return;
    const next = detail.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q));
    setDetail({ ...detail, questions: next });
  };

  const updateOption = (qIdx: number, optIdx: number, patch: Partial<ExamOption>) => {
    if (!detail) return;
    const next = detail.questions.map((q, i) => {
      if (i !== qIdx) return q;
      const opts = q.options.map((o, j) => (j === optIdx ? { ...o, ...patch } : o));
      return { ...q, options: opts };
    });
    setDetail({ ...detail, questions: next });
  };

  const addQuestion = (section: "listening" | "reading") => {
    if (!detail) return;
    const num = detail.questions.length + 1;
    const q: ExamQuestion = {
      number: num,
      section,
      part: 1,
      part_title: section === "listening" ? "Phần 1 · Nghe hiểu" : "Phần 2 · Đọc hiểu",
      kind: "choice_text",
      prompt_hanzi: "",
      prompt_pinyin: "",
      options: [
        { label: "A", hanzi: "", pinyin: "" },
        { label: "B", hanzi: "", pinyin: "" },
        { label: "C", hanzi: "", pinyin: "" },
      ],
      correct_answer: "A",
      transcript_hanzi: "",
      transcript_pinyin: "",
      explanation_vi: "",
      vocab_notes: [],
    };
    setDetail({ ...detail, questions: [...detail.questions, q] });
  };

  const removeQuestion = (idx: number) => {
    if (!detail) return;
    const next = detail.questions
      .filter((_, i) => i !== idx)
      .map((q, i) => ({ ...q, number: i + 1 }));
    setDetail({ ...detail, questions: next });
  };

  const handleUploadAudio = async (file: File) => {
    if (!detail) return;
    setUploadingAudio(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("audio_file", file);
      const res = (await apiRequest(`/teacher/exams/${detail.id}/upload-audio`, {
        method: "POST",
        body: fd,
      })) as { audio_url: string; message: string };
      setDetail({ ...detail, audio_url: res.audio_url });
      setNotice(res.message);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải tệp nghe thất bại.");
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUploadQuestionImage = async (qIdx: number, file: File, optIdx?: number) => {
    if (!detail) return;
    setError("");
    try {
      const fd = new FormData();
      fd.append("image_file", file);
      const res = (await apiRequest(`/teacher/exams/${detail.id}/upload-image`, {
        method: "POST",
        body: fd,
      })) as { image_url: string };
      if (optIdx !== undefined) {
        updateOption(qIdx, optIdx, { image_url: res.image_url });
      } else {
        updateQuestion(qIdx, { image_url: res.image_url });
      }
      setNotice("Đã tải ảnh minh họa lên câu hỏi.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải ảnh thất bại.");
    }
  };

  const handleSaveDetail = async () => {
    if (!detail) return;
    setSaving(true);
    setError("");
    try {
      const res = (await apiRequest(`/teacher/exams/${detail.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: detail.title,
          code: detail.code,
          level: detail.level,
          standard_version: detail.standard_version,
          description: detail.description,
          duration_minutes: detail.duration_minutes,
          total_score: detail.total_score,
          passing_score: detail.passing_score,
          shared_banks: detail.shared_banks,
          questions: detail.questions,
        }),
      })) as { message: string };
      setNotice(res.message);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lưu đề thi thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const filteredExams = useMemo(
    () => exams.filter((x) => levelFilter === "all" || x.level === levelFilter),
    [exams, levelFilter]
  );

  const visibleEditorQuestions = useMemo(() => {
    if (!detail) return [];
    return detail.questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => sectionFilter === "all" || q.section === sectionFilter);
  }, [detail, sectionFilter]);

  const totalAttempts = exams.reduce((s, e) => s + e.attempt_count, 0);
  const publishedExams = exams.filter((e) => e.is_published).length;

  return (
    <TeacherAppLayout>
      <main className="tex-page">
        <header className="tex-header">
          <div>
            <span className="tex-eyebrow">📝 TRUNG TÂM KHẢO THÍ HSK</span>
            <h1>Quản lý &amp; Đẩy đề thi HSK</h1>
            <p>
              Nhập bộ đề chuẩn Hanban (PDF + MP3 + Đáp án + Lời nghe), rà soát từng câu hỏi, xuất bản và theo dõi điểm thi của học viên.
            </p>
          </div>
          <div className="tex-header-actions">
            <button type="button" className="tex-btn-ghost" onClick={handleCreateBlank}>
              + Tạo đề thủ công
            </button>
            <button type="button" className="tex-btn-primary" onClick={() => setTab("import")}>
              ⬆ Đẩy bộ đề PDF + MP3
            </button>
          </div>
        </header>

        <section className="tex-kpis">
          <div className="tex-kpi">
            <strong>{exams.length}</strong>
            <span>Tổng số đề trong kho</span>
          </div>
          <div className="tex-kpi">
            <strong>{publishedExams}</strong>
            <span>Đề đang mở cho học viên</span>
          </div>
          <div className="tex-kpi">
            <strong>{totalAttempts}</strong>
            <span>Lượt học viên đã thi</span>
          </div>
        </section>

        <nav className="tex-tabs" role="tablist">
          <button type="button" className={tab === "list" ? "is-active" : ""} onClick={() => setTab("list")}>
            📚 Kho đề thi ({exams.length})
          </button>
          <button type="button" className={tab === "import" ? "is-active" : ""} onClick={() => setTab("import")}>
            ⬆ Đẩy bộ đề PDF + MP3
          </button>
          {detail && (
            <button type="button" className={tab === "editor" ? "is-active" : ""} onClick={() => setTab("editor")}>
              ✏️ Đang sửa: {detail.code}
            </button>
          )}
        </nav>

        {error && <div className="tex-alert is-err" role="alert">{error}</div>}
        {notice && <div className="tex-alert is-ok" role="status">{notice}</div>}

        {/* TAB 1: EXAM LIST */}
        {tab === "list" && (
          <section className="tex-panel">
            <div className="tex-toolbar">
              <div className="tex-pills">
                {["all", ...LEVELS].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    className={levelFilter === lv ? "is-active" : ""}
                    onClick={() => setLevelFilter(lv)}
                  >
                    {lv === "all" ? "Tất cả cấp độ" : lv}
                  </button>
                ))}
              </div>
              <small>{filteredExams.length} đề đang hiển thị</small>
            </div>

            {loading && <div className="tex-empty">Đang tải danh sách đề thi...</div>}
            {!loading && filteredExams.length === 0 && (
              <div className="tex-empty">Chưa có đề thi nào. Bấm “⬆ Đẩy bộ đề PDF + MP3” để bắt đầu!</div>
            )}

            <div className="tex-grid">
              {filteredExams.map((ex) => {
                const passRate = ex.attempt_count ? Math.round((ex.pass_count / ex.attempt_count) * 100) : null;
                return (
                  <article key={ex.id} className="tex-card">
                    <div className="tex-card-head">
                      <span className="tex-level-tag">{ex.level}</span>
                      <span className="tex-ver-tag">{ex.standard_version}</span>
                      <span className={`tex-pub-tag ${ex.is_published ? "is-pub" : "is-draft"}`}>
                        {ex.is_published ? "✓ Đang mở" : "Bản nháp"}
                      </span>
                    </div>
                    <h3>{ex.title}</h3>
                    <p className="tex-card-desc">{ex.description || `Mã đề: ${ex.code}`}</p>
                    <div className="tex-card-specs">
                      <span>📋 {ex.question_count} câu</span>
                      <span>⏱ {ex.duration_minutes} phút</span>
                      <span>{ex.audio_url ? "🎧 Có MP3 gốc" : "🔊 Đọc Neural TTS"}</span>
                    </div>
                    <div className="tex-card-stats">
                      <span>👥 {ex.attempt_count} lượt thi</span>
                      <span>📊 TB: {ex.avg_score !== null ? `${ex.avg_score}/200` : "—"}</span>
                      <span>🏆 Đạt: {passRate !== null ? `${passRate}%` : "—"}</span>
                    </div>
                    <div className="tex-card-actions">
                      <button type="button" className="tex-btn-ghost" onClick={() => void openEditor(ex.id, "questions")}>
                        ✏️ Sửa đề
                      </button>
                      <button type="button" className="tex-btn-ghost" onClick={() => void openEditor(ex.id, "attempts")}>
                        📊 Điểm ({ex.attempt_count})
                      </button>
                      <button type="button" className="tex-btn-ghost" onClick={() => navigate(`/exams/${ex.id}`)}>
                        👁️ Thi thử
                      </button>
                      <button
                        type="button"
                        className={ex.is_published ? "tex-btn-warn" : "tex-btn-primary"}
                        onClick={() => void handleTogglePublish(ex.id)}
                      >
                        {ex.is_published ? "Ẩn về nháp" : "🚀 Xuất bản"}
                      </button>
                      <button type="button" className="tex-btn-danger" onClick={() => void handleDeleteExam(ex)} title="Xóa đề">
                        🗑
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 2: PDF + MP3 AUTO IMPORTER */}
        {tab === "import" && (
          <section className="tex-panel">
            <h2>Đẩy bộ đề chuẩn Hanban (Tự động tách ảnh, đáp án &amp; câu hỏi)</h2>
            <p className="tex-sub">
              Hỗ trợ trực tiếp cấu trúc bộ đề chuẩn như <b>H10000</b> (<code>H10000.pdf</code> + <code>H10000.mp3</code> + <code>答案.pdf</code> + <code>听力材料.pdf</code>). Đề mới luôn được tạo ở chế độ <b>Bản nháp</b> để Giảng viên kiểm tra trước khi xuất bản.
            </p>

            <form className="tex-import-form" onSubmit={handleImportPdf}>
              <div className="tex-form-row">
                <label>
                  Tên đề thi *
                  <input
                    required
                    value={impTitle}
                    onChange={(e) => setImpTitle(e.target.value)}
                    placeholder="Ví dụ: Đề thi thử HSK 1 — Mã đề H10001"
                  />
                </label>
                <label>
                  Mã đề (tùy chọn)
                  <input
                    value={impCode}
                    onChange={(e) => setImpCode(e.target.value)}
                    placeholder="Ví dụ: H10001"
                  />
                </label>
              </div>

              <div className="tex-form-row is-4">
                <label>
                  Cấp độ
                  <select value={impLevel} onChange={(e) => setImpLevel(e.target.value)}>
                    {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </label>
                <label>
                  Hệ đề
                  <select value={impVersion} onChange={(e) => setImpVersion(e.target.value)}>
                    {VERSIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <label>
                  Thời gian (phút)
                  <input type="number" min={5} max={180} value={impDuration} onChange={(e) => setImpDuration(Number(e.target.value))} />
                </label>
                <label>
                  Điểm đạt (thang 200)
                  <input type="number" min={20} max={200} value={impPassing} onChange={(e) => setImpPassing(Number(e.target.value))} />
                </label>
              </div>

              <label>
                Mô tả ngắn
                <input
                  value={impDesc}
                  onChange={(e) => setImpDesc(e.target.value)}
                  placeholder="Mô tả cấu trúc đề, số câu Nghe/Đọc..."
                />
              </label>

              <div className="tex-upload-grid">
                <label className={`tex-drop ${examPdf ? "has-file" : ""}`}>
                  <span>📄 1. Tệp Đề thi gốc (.pdf) *</span>
                  <small>{examPdf ? `✓ ${examPdf.name}` : "Bắt buộc — hệ thống tự tách ảnh minh họa từng câu"}</small>
                  <input type="file" accept=".pdf" onChange={(e) => setExamPdf(e.target.files?.[0] || null)} />
                </label>

                <label className={`tex-drop ${audioFile ? "has-file" : ""}`}>
                  <span>🎧 2. File nghe phòng thi (.mp3 / .wav)</span>
                  <small>{audioFile ? `✓ ${audioFile.name}` : "Khuyến nghị — phát trực tiếp trong phòng thi"}</small>
                  <input type="file" accept=".mp3,.wav,.m4a,.ogg" onChange={(e) => setAudioFile(e.target.files?.[0] || null)} />
                </label>

                <label className={`tex-drop ${answerPdf ? "has-file" : ""}`}>
                  <span>✅ 3. File Đáp án (.pdf)</span>
                  <small>{answerPdf ? `✓ ${answerPdf.name}` : "Tự động đọc đáp án 1–40 (√, ×, A–F)"}</small>
                  <input type="file" accept=".pdf" onChange={(e) => setAnswerPdf(e.target.files?.[0] || null)} />
                </label>

                <label className={`tex-drop ${transcriptPdf ? "has-file" : ""}`}>
                  <span>📝 4. File Kịch bản lời nghe (.pdf)</span>
                  <small>{transcriptPdf ? `✓ ${transcriptPdf.name}` : "Tùy chọn — dùng hiển thị lời thoại khi chữa đề"}</small>
                  <input type="file" accept=".pdf" onChange={(e) => setTranscriptPdf(e.target.files?.[0] || null)} />
                </label>
              </div>

              <div className="tex-form-actions">
                <button type="button" className="tex-btn-ghost" onClick={() => setTab("list")}>Hủy</button>
                <button type="submit" className="tex-btn-primary" disabled={importing || !examPdf}>
                  {importing ? "⏳ Đang tách ảnh & bóc tách đề..." : "⚡ Bóc tách đề thi tự động"}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* TAB 3: VISUAL EXAM EDITOR & STUDENT SCORES */}
        {tab === "editor" && detail && (
          <section className="tex-panel">
            <div className="tex-editor-top">
              <div>
                <button type="button" className="tex-link-back" onClick={() => setTab("list")}>← Quay lại kho đề</button>
                <h2>{detail.title}</h2>
                <span className={`tex-pub-tag ${detail.is_published ? "is-pub" : "is-draft"}`}>
                  {detail.is_published ? "✓ Đang mở cho học viên" : "Bản nháp (chỉ Giảng viên thấy)"}
                </span>
              </div>
              <div className="tex-editor-actions">
                <button type="button" className="tex-btn-ghost" onClick={() => navigate(`/exams/${detail.id}`)}>
                  👁️ Xem phòng thi
                </button>
                <button type="button" className="tex-btn-primary" onClick={() => void handleSaveDetail()} disabled={saving}>
                  {saving ? "Đang lưu..." : "💾 Lưu thay đổi"}
                </button>
                <button
                  type="button"
                  className={detail.is_published ? "tex-btn-warn" : "tex-btn-success"}
                  onClick={() => void handleTogglePublish(detail.id)}
                >
                  {detail.is_published ? "Ẩn về nháp" : "🚀 Xuất bản & Báo học viên"}
                </button>
              </div>
            </div>

            {detail.warnings.length > 0 && (
              <div className="tex-alert is-warn">
                {detail.warnings.map((w, i) => <div key={i}>⚠️ {w}</div>)}
              </div>
            )}

            <div className="tex-subtabs">
              <button
                type="button"
                className={editorSubTab === "questions" ? "is-active" : ""}
                onClick={() => setEditorSubTab("questions")}
              >
                ✏️ Nội dung &amp; Câu hỏi ({detail.questions.length})
              </button>
              <button
                type="button"
                className={editorSubTab === "attempts" ? "is-active" : ""}
                onClick={() => setEditorSubTab("attempts")}
              >
                📊 Bảng điểm học viên ({detail.recent_attempts.length})
              </button>
            </div>

            {editorSubTab === "attempts" ? (
              <div className="tex-attempts-wrap">
                {detail.recent_attempts.length === 0 ? (
                  <div className="tex-empty">Chưa có học viên nào nộp bài cho đề thi này.</div>
                ) : (
                  <table className="tex-table">
                    <thead>
                      <tr>
                        <th>Học viên</th>
                        <th>Nghe</th>
                        <th>Đọc</th>
                        <th>Tổng điểm</th>
                        <th>Kết quả</th>
                        <th>Đúng</th>
                        <th>Thời gian</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.recent_attempts.map((a) => (
                        <tr key={a.id}>
                          <td>
                            <strong>{a.student_name}</strong>
                            <small>{a.student_email}</small>
                          </td>
                          <td>{a.listening_score}</td>
                          <td>{a.reading_score}</td>
                          <td><b>{a.total_score}/{detail.total_score}</b></td>
                          <td>
                            <span className={`tex-pub-tag ${a.passed ? "is-pub" : "is-fail"}`}>
                              {a.passed ? "✓ Đạt" : "Chưa đạt"}
                            </span>
                          </td>
                          <td>{a.correct_count}/{a.total_questions}</td>
                          <td>{formatDuration(a.duration_seconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <>
                <div className="tex-meta-box">
                  <div className="tex-form-row">
                    <label>
                      Tên đề thi
                      <input value={detail.title} onChange={(e) => setDetail({ ...detail, title: e.target.value })} />
                    </label>
                    <label>
                      Mô tả
                      <input value={detail.description} onChange={(e) => setDetail({ ...detail, description: e.target.value })} />
                    </label>
                  </div>
                  <div className="tex-form-row is-4">
                    <label>
                      Cấp độ
                      <select value={detail.level} onChange={(e) => setDetail({ ...detail, level: e.target.value })}>
                        {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </label>
                    <label>
                      Hệ đề
                      <select value={detail.standard_version} onChange={(e) => setDetail({ ...detail, standard_version: e.target.value })}>
                        {VERSIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </label>
                    <label>
                      Thời gian (phút)
                      <input type="number" min={5} max={180} value={detail.duration_minutes} onChange={(e) => setDetail({ ...detail, duration_minutes: Number(e.target.value) })} />
                    </label>
                    <label>
                      Điểm đạt / 200
                      <input type="number" min={10} max={200} value={detail.passing_score} onChange={(e) => setDetail({ ...detail, passing_score: Number(e.target.value) })} />
                    </label>
                  </div>

                  <div className="tex-audio-row">
                    <div>
                      <strong>🎧 File âm thanh phòng thi</strong>
                      {detail.audio_url ? (
                        <audio controls preload="none" src={mediaUrl(detail.audio_url)} />
                      ) : (
                        <small>Chưa có file MP3 chung (hệ thống tự đọc câu Nghe bằng giọng Neural TTS).</small>
                      )}
                    </div>
                    <label className="tex-btn-ghost tex-upload-btn">
                      {uploadingAudio ? "Đang tải..." : "⬆ Tải / Đổi file MP3"}
                      <input
                        type="file"
                        accept=".mp3,.wav,.m4a,.ogg"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadAudio(f);
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="tex-q-toolbar">
                  <div className="tex-pills">
                    <button type="button" className={sectionFilter === "all" ? "is-active" : ""} onClick={() => setSectionFilter("all")}>
                      Tất cả ({detail.questions.length})
                    </button>
                    <button type="button" className={sectionFilter === "listening" ? "is-active" : ""} onClick={() => setSectionFilter("listening")}>
                      🎧 Nghe ({detail.questions.filter((q) => q.section === "listening").length})
                    </button>
                    <button type="button" className={sectionFilter === "reading" ? "is-active" : ""} onClick={() => setSectionFilter("reading")}>
                      📖 Đọc ({detail.questions.filter((q) => q.section === "reading").length})
                    </button>
                  </div>
                  <div className="tex-q-adds">
                    <button type="button" className="tex-btn-ghost" onClick={() => addQuestion("listening")}>+ Câu Nghe</button>
                    <button type="button" className="tex-btn-ghost" onClick={() => addQuestion("reading")}>+ Câu Đọc</button>
                  </div>
                </div>

                <div className="tex-q-list">
                  {visibleEditorQuestions.map(({ q, idx }) => (
                    <article key={`${idx}_${q.number}`} className="tex-q-card">
                      <header className="tex-q-card-head">
                        <span className="tex-q-badge">Câu {q.number}</span>
                        <select
                          value={q.section}
                          onChange={(e) => updateQuestion(idx, { section: e.target.value })}
                        >
                          <option value="listening">🎧 Nghe hiểu</option>
                          <option value="reading">📖 Đọc hiểu</option>
                        </select>
                        <select
                          value={q.kind}
                          onChange={(e) => updateQuestion(idx, { kind: e.target.value })}
                        >
                          {QUESTION_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                        </select>
                        <label className="tex-ans-inline">
                          Đáp án đúng:
                          <input
                            value={q.correct_answer || ""}
                            onChange={(e) => updateQuestion(idx, { correct_answer: e.target.value })}
                            placeholder="A / √ / ×"
                          />
                        </label>
                        <button type="button" className="tex-btn-danger" onClick={() => removeQuestion(idx)}>Xóa</button>
                      </header>

                      <div className="tex-q-body">
                        <div className="tex-form-row">
                          <label>
                            Nội dung câu hỏi (Chữ Hán)
                            <input
                              value={q.prompt_hanzi || ""}
                              onChange={(e) => updateQuestion(idx, { prompt_hanzi: e.target.value })}
                              placeholder="Ví dụ: 他在睡觉呢。"
                            />
                          </label>
                          <label>
                            Pinyin câu hỏi
                            <input
                              value={q.prompt_pinyin || ""}
                              onChange={(e) => updateQuestion(idx, { prompt_pinyin: e.target.value })}
                              placeholder="Tā zài shuìjiào ne."
                            />
                          </label>
                        </div>

                        <div className="tex-q-img-row">
                          {q.image_url && <img src={mediaUrl(q.image_url)} alt={`Câu ${q.number}`} />}
                          <label className="tex-btn-ghost tex-upload-btn">
                            🖼 {q.image_url ? "Đổi ảnh câu hỏi" : "Thêm ảnh minh họa"}
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp"
                              hidden
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleUploadQuestionImage(idx, f);
                              }}
                            />
                          </label>
                        </div>

                        {q.options && q.options.length > 0 && (
                          <div className="tex-opt-grid">
                            {q.options.map((opt, optIdx) => (
                              <div key={opt.label + optIdx} className="tex-opt-edit">
                                <b>{opt.label}</b>
                                {opt.image_url && <img src={mediaUrl(opt.image_url)} alt={opt.label} />}
                                <input
                                  value={opt.hanzi || ""}
                                  onChange={(e) => updateOption(idx, optIdx, { hanzi: e.target.value })}
                                  placeholder={`Chữ Hán (${opt.label})`}
                                />
                                <input
                                  value={opt.pinyin || ""}
                                  onChange={(e) => updateOption(idx, optIdx, { pinyin: e.target.value })}
                                  placeholder="Pinyin"
                                />
                                {q.kind === "choice_image_3" && (
                                  <label className="tex-mini-upload">
                                    🖼 Ảnh
                                    <input
                                      type="file"
                                      accept=".jpg,.jpeg,.png,.webp"
                                      hidden
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) void handleUploadQuestionImage(idx, f, optIdx);
                                      }}
                                    />
                                  </label>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="tex-form-row">
                          <label>
                            Lời thoại phần Nghe (Transcript chữ Hán)
                            <input
                              value={q.transcript_hanzi || ""}
                              onChange={(e) => updateQuestion(idx, { transcript_hanzi: e.target.value })}
                              placeholder="Dùng để hiển thị chữa đề & phát giọng đọc AI"
                            />
                          </label>
                          <label>
                            Giải thích tiếng Việt khi chữa đề
                            <input
                              value={q.explanation_vi || ""}
                              onChange={(e) => updateQuestion(idx, { explanation_vi: e.target.value })}
                              placeholder="Giải thích ngắn gọn vì sao chọn đáp án này..."
                            />
                          </label>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </main>
    </TeacherAppLayout>
  );
}
