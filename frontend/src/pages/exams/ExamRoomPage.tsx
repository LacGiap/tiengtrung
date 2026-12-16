import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../../services/api";
import { stopChineseAudio } from "../../utils/chineseTts";
import koalaFace from "../../assets/koala/face.webp";
import ExamQuestionView, { SharedBankPanel } from "./ExamQuestionView";
import { SECTION_LABEL, formatClock, groupByPart, mediaUrl, type ExamPaper, type GradedAttempt } from "./examShared";
import "./Exams.css";

type Draft = { answers: Record<string, string>; flagged: number[]; startedAt: number };

const draftKey = (id: string | number) => `clai_exam_draft_${id}`;

function readDraft(id: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(id));
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    return d && typeof d.startedAt === "number" ? d : null;
  } catch {
    return null;
  }
}

export default function ExamRoomPage() {
  const { examId = "" } = useParams();
  const navigate = useNavigate();
  const [paper, setPaper] = useState<ExamPaper | null>(null);
  const [error, setError] = useState("");
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<number[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [section, setSection] = useState<string>("listening");
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const autoSubmitted = useRef(false);
  const existingDraft = useMemo(() => (examId ? readDraft(examId) : null), [examId]);

  useEffect(() => {
    let live = true;
    apiRequest(`/exams/${examId}`)
      .then(res => {
        if (!live) return;
        const p = res as ExamPaper;
        setPaper(p);
        setSection(p.questions.some(q => q.section === "listening") ? "listening" : "reading");
      })
      .catch(e => live && setError(e instanceof Error ? e.message : "Không mở được đề thi."));
    return () => { live = false; stopChineseAudio(); };
  }, [examId]);

  // Ticking clock
  useEffect(() => {
    if (!started) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [started]);

  // Persist draft so learners can recover after a reload / phone call
  useEffect(() => {
    if (!started || !examId) return;
    localStorage.setItem(draftKey(examId), JSON.stringify({ answers, flagged, startedAt } satisfies Draft));
  }, [answers, flagged, startedAt, started, examId]);

  // Warn before leaving mid-exam
  useEffect(() => {
    if (!started) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [started]);

  const totalSeconds = (paper?.duration_minutes || 40) * 60;
  const elapsed = started ? Math.floor((now - startedAt) / 1000) : 0;
  const remaining = Math.max(0, totalSeconds - elapsed);

  const sections = useMemo(() => {
    const list: string[] = [];
    paper?.questions.forEach(q => { if (!list.includes(q.section)) list.push(q.section); });
    return list;
  }, [paper]);

  const parts = useMemo(() => groupByPart((paper?.questions || []).filter(q => q.section === section)), [paper, section]);
  const answeredCount = Object.values(answers).filter(Boolean).length;
  const unanswered = (paper?.question_count || 0) - answeredCount;

  const begin = (resume: boolean) => {
    if (resume && existingDraft) {
      setAnswers(existingDraft.answers || {});
      setFlagged(existingDraft.flagged || []);
      setStartedAt(existingDraft.startedAt);
    } else {
      localStorage.removeItem(draftKey(examId));
      setAnswers({});
      setFlagged([]);
      setStartedAt(Date.now());
    }
    setNow(Date.now());
    setStarted(true);
    window.scrollTo({ top: 0 });
  };

  const submit = useCallback(async () => {
    if (!paper || submitting) return;
    setSubmitting(true);
    setConfirmOpen(false);
    stopChineseAudio();
    try {
      const res = (await apiRequest(`/exams/${paper.id}/submit`, {
        method: "POST",
        body: JSON.stringify({ answers, flagged, duration_seconds: Math.min(elapsed, 36000) }),
      })) as GradedAttempt;
      localStorage.removeItem(draftKey(paper.id));
      setStarted(false);
      navigate(`/exams/result/${res.attempt_id}`, { replace: true, state: { graded: res } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nộp bài thất bại, vui lòng thử lại.");
      setSubmitting(false);
    }
  }, [paper, submitting, answers, flagged, elapsed, navigate]);

  // Auto-submit when time runs out
  useEffect(() => {
    if (started && remaining <= 0 && !autoSubmitted.current) {
      autoSubmitted.current = true;
      void submit();
    }
  }, [started, remaining, submit]);

  const jumpTo = (num: number) => {
    const q = paper?.questions.find(x => x.number === num);
    if (!q) return;
    setPaletteOpen(false);
    if (q.section !== section) setSection(q.section);
    window.setTimeout(() => document.getElementById(`q-${num}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };

  const toggleFlag = (num: number) =>
    setFlagged(f => (f.includes(num) ? f.filter(x => x !== num) : [...f, num]));

  if (error && !paper) {
    return <div className="hx-room-shell"><div className="hx-alert" role="alert">{error} <button onClick={() => navigate("/exams")}>← Về phòng thi</button></div></div>;
  }
  if (!paper) return <div className="hx-room-shell"><div className="hx-empty">Đang chuẩn bị đề thi…</div></div>;

  // ---------- Pre-exam briefing ----------
  if (!started) {
    const listenCount = paper.questions.filter(q => q.section === "listening").length;
    const readCount = paper.question_count - listenCount;
    return (
      <div className="hx-room-shell">
        <section className="hx-brief">
          <button className="hx-back" onClick={() => navigate("/exams")}>← Phòng thi</button>
          <img src={koalaFace} alt="" className="hx-brief-koala" />
          <span className="hx-eyebrow">{paper.level} · {paper.standard_version}</span>
          <h1>{paper.title}</h1>
          <p className="hx-brief-desc">{paper.description}</p>
          <div className="hx-brief-grid">
            <div><strong>{paper.question_count}</strong><span>câu hỏi</span></div>
            <div><strong>{paper.duration_minutes}</strong><span>phút</span></div>
            <div><strong>{paper.passing_score}/{paper.total_score}</strong><span>điểm đạt</span></div>
          </div>
          <ul className="hx-brief-rules">
            {listenCount > 0 && <li>🎧 <b>Nghe hiểu ({listenCount} câu):</b> {paper.audio_url ? "phát file nghe phòng thi gốc ở thanh trên cùng." : "bấm “Nghe” ở mỗi câu, mỗi câu được nghe tối đa 2 lần."}</li>}
            {readCount > 0 && <li>📖 <b>Đọc hiểu ({readCount} câu):</b> đọc câu và chọn đáp án phù hợp.</li>}
            <li>⚑ Bấm vào <b>số thứ tự câu</b> để đánh dấu câu cần xem lại.</li>
            <li>💾 Bài làm tự lưu trên máy, lỡ tải lại trang vẫn khôi phục được. Hết giờ hệ thống tự nộp bài.</li>
          </ul>
          <div className="hx-brief-actions">
            {existingDraft && (
              <button className="hx-btn-ghost" onClick={() => begin(true)}>
                ↺ Tiếp tục bài đang làm ({Object.keys(existingDraft.answers || {}).length} câu)
              </button>
            )}
            <button className="hx-btn-primary is-lg" onClick={() => begin(false)}>
              {existingDraft ? "Làm lại từ đầu" : "Bắt đầu làm bài"} →
            </button>
          </div>
        </section>
      </div>
    );
  }

  // ---------- Exam room ----------
  const lowTime = remaining <= 300;
  const palette = (
    <>
      {sections.map(sec => (
        <div key={sec} className="hx-palette-group">
          <h4>{SECTION_LABEL[sec] || sec}</h4>
          <div className="hx-palette-grid">
            {paper.questions.filter(q => q.section === sec).map(q => {
              const ans = answers[String(q.number)];
              const fl = flagged.includes(q.number);
              return (
                <button key={q.number} type="button"
                  className={`${ans ? "is-done" : ""} ${fl ? "is-flagged" : ""}`}
                  onClick={() => jumpTo(q.number)}
                  aria-label={`Câu ${q.number}${ans ? ", đã trả lời" : ""}${fl ? ", đã đánh dấu" : ""}`}>
                  {q.number}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="hx-palette-legend">
        <span><i className="is-done" /> Đã làm</span>
        <span><i className="is-flagged" /> Xem lại</span>
        <span><i /> Chưa làm</span>
      </div>
    </>
  );

  return (
    <div className="hx-room">
      <header className="hx-room-bar">
        <button className="hx-back" onClick={() => { if (window.confirm("Thoát phòng thi? Bài làm vẫn được lưu nháp trên máy.")) navigate("/exams"); }}>✕</button>
        <div className="hx-room-title">
          <strong>{paper.title}</strong>
          <small>{answeredCount}/{paper.question_count} câu đã trả lời</small>
        </div>
        <div className={`hx-timer ${lowTime ? "is-low" : ""}`} aria-live="polite">⏱ {formatClock(remaining)}</div>
        <button className="hx-btn-primary hx-bar-submit" onClick={() => setConfirmOpen(true)} disabled={submitting}>Nộp bài</button>
      </header>
      <div className="hx-progress"><span style={{ width: `${(answeredCount / Math.max(1, paper.question_count)) * 100}%` }} /></div>

      <div className="hx-room-body">
        <div className="hx-room-main">
          <div className="hx-section-tabs" role="tablist">
            {sections.map(sec => (
              <button key={sec} role="tab" aria-selected={section === sec} className={section === sec ? "is-active" : ""} onClick={() => { setSection(sec); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                {sec === "listening" ? "🎧 " : "📖 "}{SECTION_LABEL[sec] || sec}
                <span>{paper.questions.filter(q => q.section === sec && answers[String(q.number)]).length}/{paper.questions.filter(q => q.section === sec).length}</span>
              </button>
            ))}
          </div>

          {section === "listening" && paper.audio_url && (
            <div className="hx-audio-dock">
              <span>🎧 File nghe phòng thi</span>
              <audio controls preload="auto" src={mediaUrl(paper.audio_url)} />
            </div>
          )}

          {error && <div className="hx-alert" role="alert">{error}</div>}

          {parts.map(part => (
            <section key={part.key} className="hx-part">
              <h2 className="hx-part-title">{part.title}</h2>
              {part.bankKey && paper.shared_banks[part.bankKey] && (
                <SharedBankPanel bank={paper.shared_banks[part.bankKey]} />
              )}
              {part.questions.map(q => (
                <ExamQuestionView
                  key={q.number}
                  question={q}
                  banks={paper.shared_banks}
                  selected={answers[String(q.number)]}
                  onSelect={label => setAnswers(a => ({ ...a, [String(q.number)]: label }))}
                  flagged={flagged.includes(q.number)}
                  onToggleFlag={() => toggleFlag(q.number)}
                  ttsEnabled={!paper.audio_url}
                />
              ))}
            </section>
          ))}

          {sections.length > 1 && section !== sections[sections.length - 1] && (
            <button className="hx-btn-primary hx-next-section" onClick={() => { setSection(sections[sections.indexOf(section) + 1]); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              Sang phần {SECTION_LABEL[sections[sections.indexOf(section) + 1]]} →
            </button>
          )}
        </div>

        <aside className="hx-room-side">
          <div className="hx-side-card">
            <small>Thời gian còn lại</small>
            <div className={`hx-side-timer ${lowTime ? "is-low" : ""}`}>{formatClock(remaining)}</div>
            <button className="hx-btn-primary is-block" onClick={() => setConfirmOpen(true)} disabled={submitting}>
              {submitting ? "Đang chấm…" : "Nộp bài"}
            </button>
            <p className="hx-side-tip">Bấm số thứ tự câu trong bài để đánh dấu ⚑ xem lại.</p>
          </div>
          <div className="hx-side-card">{palette}</div>
        </aside>
      </div>

      <button className="hx-palette-fab" onClick={() => setPaletteOpen(true)}>
        ☰ {answeredCount}/{paper.question_count}
      </button>
      {paletteOpen && (
        <div className="hx-sheet-bg" onClick={() => setPaletteOpen(false)}>
          <div className="hx-sheet" onClick={e => e.stopPropagation()}>
            <div className="hx-sheet-handle" />
            {palette}
            <button className="hx-btn-primary is-block" onClick={() => { setPaletteOpen(false); setConfirmOpen(true); }}>Nộp bài</button>
          </div>
        </div>
      )}

      {confirmOpen && (
        <div className="hx-modal-bg" role="dialog" aria-modal="true">
          <div className="hx-modal">
            <img src={koalaFace} alt="" />
            <h3>Nộp bài ngay?</h3>
            {unanswered > 0 ? (
              <p>Bạn còn <b>{unanswered} câu chưa trả lời</b>{flagged.length ? ` và ${flagged.length} câu đánh dấu xem lại` : ""}. Câu bỏ trống sẽ không được tính điểm.</p>
            ) : (
              <p>Bạn đã trả lời đủ {paper.question_count} câu. Còn {formatClock(remaining)} — kiểm tra lại lần cuối nhé!</p>
            )}
            <div className="hx-modal-actions">
              <button className="hx-btn-ghost" onClick={() => setConfirmOpen(false)}>Làm tiếp</button>
              <button className="hx-btn-primary" onClick={() => void submit()} disabled={submitting}>Nộp & chấm điểm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
