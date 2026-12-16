import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import StudentAppLayout from "../../components/StudentAppLayout";
import { apiRequest } from "../../services/api";
import { speakChineseAudio } from "../../utils/chineseTts";
import koalaCelebrate from "../../assets/koala/celebrate.webp";
import koalaConfused from "../../assets/koala/confused.webp";
import ExamQuestionView, { SharedBankPanel } from "./ExamQuestionView";
import { SECTION_LABEL, formatDuration, groupByPart, mediaUrl, type GradedAttempt, type VocabNote } from "./examShared";
import "./Exams.css";

type Deck = { id: number; name: string; card_count: number };
type Filter = "all" | "wrong" | "flagged";

const NEW_DECK = "__new__";
const DEFAULT_DECK_NAME = "Từ cần ôn từ đề thi HSK";

export default function ExamResultPage() {
  const { attemptId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const initial = (location.state as { graded?: GradedAttempt } | null)?.graded;
  const [data, setData] = useState<GradedAttempt | null>(initial && String(initial.attempt_id) === attemptId ? initial : null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [deckId, setDeckId] = useState<string>(NEW_DECK);
  const [saved, setSaved] = useState<Record<string, "saving" | "done" | "error">>({});
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (data) return;
    let live = true;
    apiRequest(`/exams/attempts/${attemptId}`)
      .then(res => live && setData(res as GradedAttempt))
      .catch(e => live && setError(e instanceof Error ? e.message : "Không tải được kết quả."));
    return () => { live = false; };
  }, [attemptId, data]);

  useEffect(() => {
    apiRequest("/vocabulary-decks")
      .then(res => {
        const list = (res as Deck[]) || [];
        setDecks(list);
        const preset = list.find(d => d.name === DEFAULT_DECK_NAME) || list[0];
        if (preset) setDeckId(String(preset.id));
      })
      .catch(() => setDecks([]));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const visibleQuestions = useMemo(() => {
    const qs = data?.questions || [];
    if (filter === "wrong") return qs.filter(q => !q.is_correct);
    if (filter === "flagged") return qs.filter(q => q.is_flagged);
    return qs;
  }, [data, filter]);

  const parts = useMemo(() => groupByPart(visibleQuestions), [visibleQuestions]);

  const saveWord = async (note: VocabNote) => {
    const key = note.hanzi;
    if (saved[key] === "saving" || saved[key] === "done") return;
    setSaved(s => ({ ...s, [key]: "saving" }));
    try {
      let targetId = deckId;
      if (targetId === NEW_DECK) {
        const deck = (await apiRequest("/vocabulary-decks", { method: "POST", body: JSON.stringify({ name: DEFAULT_DECK_NAME }) })) as Deck;
        targetId = String(deck.id);
        setDecks(d => [...(d || []), { ...deck, card_count: 0 }]);
        setDeckId(targetId);
      }
      await apiRequest(`/vocabulary-decks/${targetId}/cards`, {
        method: "POST",
        body: JSON.stringify({
          hanzi: note.hanzi,
          pinyin: note.pinyin || "",
          meaning_vi: note.meaning_vi || note.hanzi,
          word_type: "",
          group_name: data?.exam.level || "Đề thi HSK",
          example: "",
        }),
      });
      setSaved(s => ({ ...s, [key]: "done" }));
      setToast(`⭐ Đã lưu “${note.hanzi}” vào bộ thẻ`);
    } catch (e) {
      setSaved(s => ({ ...s, [key]: "error" }));
      setToast(e instanceof Error ? e.message : "Chưa lưu được từ này.");
    }
  };

  if (error) return <StudentAppLayout><main className="hx-page"><div className="hx-alert" role="alert">{error}</div></main></StudentAppLayout>;
  if (!data) return <StudentAppLayout><main className="hx-page"><div className="hx-empty">Đang chấm điểm…</div></main></StudentAppLayout>;

  const { exam, result } = data;
  const pct = Math.round((result.total_score / Math.max(1, exam.total_score)) * 100);
  const passPct = Math.round((exam.passing_score / Math.max(1, exam.total_score)) * 100);
  const wrongCount = data.questions.filter(q => !q.is_correct).length;
  const flaggedCount = data.questions.filter(q => q.is_flagged).length;
  const hasListening = data.questions.some(q => q.section === "listening");
  const hasReading = data.questions.some(q => q.section === "reading");
  const half = exam.total_score / 2;

  return (
    <StudentAppLayout>
      <main className="hx-page">
        <button className="hx-back" onClick={() => navigate("/exams")}>← Phòng thi</button>

        <section className={`hx-score-hero ${result.passed ? "is-pass" : "is-fail"}`}>
          <div className="hx-ring" style={{ ["--pct" as string]: `${pct}%`, ["--pass" as string]: `${passPct}%` }}>
            <div className="hx-ring-inner">
              <strong>{result.total_score}</strong>
              <span>/ {exam.total_score} điểm</span>
            </div>
          </div>
          <div className="hx-score-copy">
            <span className="hx-eyebrow">{exam.level} · {exam.code}</span>
            <h1>{result.passed ? "Chúc mừng, bạn đã ĐẠT!" : "Chưa đạt — cố thêm chút nữa nhé!"}</h1>
            <p>{exam.title}</p>
            <div className="hx-score-bars">
              {hasListening && (
                <div><span>🎧 Nghe hiểu</span><div className="hx-bar"><i style={{ width: `${(result.listening_score / (hasReading ? half : exam.total_score)) * 100}%` }} /></div><b>{result.listening_score}</b></div>
              )}
              {hasReading && (
                <div><span>📖 Đọc hiểu</span><div className="hx-bar"><i style={{ width: `${(result.reading_score / (hasListening ? half : exam.total_score)) * 100}%` }} /></div><b>{result.reading_score}</b></div>
              )}
            </div>
            <div className="hx-score-chips">
              <span>✓ {result.correct_count}/{result.total_questions} câu đúng</span>
              <span>⏱ {formatDuration(result.duration_seconds)}</span>
              <span>🎯 Đạt từ {exam.passing_score} điểm</span>
              {result.coins_awarded > 0 && <span className="is-coin">🪙 +{result.coins_awarded} Xu</span>}
            </div>
            <div className="hx-score-actions">
              <button className="hx-btn-primary" onClick={() => navigate(`/exams/${exam.id}`)}>↺ Làm lại đề này</button>
              {wrongCount > 0 && <button className="hx-btn-ghost" onClick={() => { setFilter("wrong"); document.getElementById("hx-review")?.scrollIntoView({ behavior: "smooth" }); }}>Xem {wrongCount} câu sai</button>}
            </div>
          </div>
          <img className="hx-score-koala" src={result.passed ? koalaCelebrate : koalaConfused} alt="" />
        </section>

        <section className="hx-breakdown">
          <h2>Phân tích theo từng phần</h2>
          <div className="hx-breakdown-grid">
            {result.part_breakdown.map(p => {
              const rate = Math.round((p.correct / Math.max(1, p.total)) * 100);
              return (
                <div key={`${p.section}_${p.part}`} className={`hx-breakdown-item ${rate >= 80 ? "is-good" : rate >= 50 ? "is-mid" : "is-weak"}`}>
                  <small>{SECTION_LABEL[p.section] || p.section} · Phần {p.part}</small>
                  <strong>{p.correct}/{p.total}</strong>
                  <div className="hx-bar"><i style={{ width: `${rate}%` }} /></div>
                  <p>{p.part_title.replace(/^Phần \d+ · /, "")}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section id="hx-review" className="hx-review">
          <div className="hx-review-head">
            <h2>Chữa đề chi tiết</h2>
            <div className="hx-filter">
              <button className={filter === "all" ? "is-active" : ""} onClick={() => setFilter("all")}>Tất cả ({data.questions.length})</button>
              <button className={filter === "wrong" ? "is-active" : ""} onClick={() => setFilter("wrong")}>Sai / bỏ trống ({wrongCount})</button>
              <button className={filter === "flagged" ? "is-active" : ""} onClick={() => setFilter("flagged")}>Đã đánh dấu ({flaggedCount})</button>
            </div>
            {decks !== null && (
              <label className="hx-deck-pick">
                ⭐ Lưu từ vào
                <select value={deckId} onChange={e => setDeckId(e.target.value)}>
                  {decks.map(d => <option key={d.id} value={d.id}>{d.name} ({d.card_count})</option>)}
                  <option value={NEW_DECK}>+ Bộ mới “{DEFAULT_DECK_NAME}”</option>
                </select>
              </label>
            )}
          </div>

          {exam.audio_url && hasListening && filter !== "flagged" && (
            <div className="hx-audio-dock"><span>🎧 Nghe lại file phòng thi</span><audio controls preload="none" src={mediaUrl(exam.audio_url)} /></div>
          )}

          {visibleQuestions.length === 0 && <div className="hx-empty">{filter === "wrong" ? "Tuyệt vời! Không có câu sai nào 🎉" : "Không có câu nào được đánh dấu."}</div>}

          {parts.map(part => (
            <section key={part.key} className="hx-part">
              <h3 className="hx-part-title">{part.title}</h3>
              {part.bankKey && data.shared_banks[part.bankKey] && <SharedBankPanel bank={data.shared_banks[part.bankKey]} compact />}
              {part.questions.map(q => (
                <div key={q.number} className="hx-review-item">
                  <ExamQuestionView question={q} banks={data.shared_banks} selected={q.user_answer} flagged={q.is_flagged} review />
                  <div className="hx-explain">
                    <div className="hx-explain-answer">
                      Đáp án đúng: <b>{q.correct_answer}</b>
                      {q.user_answer ? <> · Bạn chọn: <b className={q.is_correct ? "ok" : "bad"}>{q.user_answer}</b></> : <> · <i>Bạn bỏ trống</i></>}
                    </div>
                    {q.transcript_hanzi && (
                      <div className="hx-transcript">
                        <button type="button" onClick={() => speakChineseAudio(q.transcript_hanzi || "", { rate: 0.9 })} aria-label="Nghe lời thoại">🔊</button>
                        <div>
                          <small>Lời nghe / Nội dung gốc</small>
                          <p lang="zh">{q.transcript_hanzi}</p>
                          {q.transcript_pinyin && <em>{q.transcript_pinyin}</em>}
                        </div>
                      </div>
                    )}
                    {q.explanation_vi && <p className="hx-explain-text">💡 {q.explanation_vi}</p>}
                    {!!q.vocab_notes?.length && (
                      <div className="hx-vocab">
                        {q.vocab_notes.map(v => (
                          <div key={v.hanzi} className="hx-vocab-chip">
                            <button type="button" className="hx-vocab-say" onClick={() => speakChineseAudio(v.hanzi)} aria-label={`Nghe ${v.hanzi}`}>🔊</button>
                            <span lang="zh"><b>{v.hanzi}</b> {v.pinyin}</span>
                            <span className="hx-vocab-vi">{v.meaning_vi}</span>
                            <button type="button" className={`hx-vocab-save ${saved[v.hanzi] || ""}`} onClick={() => void saveWord(v)} disabled={saved[v.hanzi] === "saving" || saved[v.hanzi] === "done"}>
                              {saved[v.hanzi] === "done" ? "✓ Đã lưu" : saved[v.hanzi] === "saving" ? "…" : "⭐ Lưu"}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </section>
        {toast && <div className="hx-toast" role="status">{toast}</div>}
      </main>
    </StudentAppLayout>
  );
}
