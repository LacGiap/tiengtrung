import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../services/api";
import { speakChineseAudio, stopChineseAudio } from "../utils/chineseTts";
import "./LessonSkillTestPanel.css";

type VocabQuestion = {
  id: string;
  source: string;
  question: string;
  prompt_hanzi: string | null;
  prompt_pinyin: string | null;
  options: string[];
};

type ListeningQuestion = {
  id: string;
  question: string;
  audio_text: string;
  options: string[];
};

type SpeakingQuestion = {
  id: string;
  prompt_type: "word" | "sentence";
  label: string;
  target_hanzi: string;
  target_pinyin: string;
  meaning_vi: string;
};

type AttemptSummary = {
  id: number;
  vocab_score: number;
  vocab_correct: number;
  vocab_total: number;
  listening_score: number;
  listening_correct: number;
  listening_total: number;
  speaking_score: number;
  speaking_correct: number;
  speaking_total: number;
  overall_score: number;
  passed: boolean;
  created_at: string | null;
};

type SkillTestPayload = {
  lesson_id: number;
  lesson_number: number;
  lesson_title: string;
  course_code: string;
  pass_overall_min: number;
  pass_skill_min: number;
  vocab_questions: VocabQuestion[];
  listening_questions: ListeningQuestion[];
  speaking_questions: SpeakingQuestion[];
  latest_attempt: AttemptSummary | null;
  best_attempt: AttemptSummary | null;
  attempts_count: number;
};

type VocabResultItem = {
  id: string;
  question: string;
  prompt_hanzi: string | null;
  user_answer: string;
  correct_answer: string;
  correct: boolean;
  explanation_vi: string;
};

type ListeningResultItem = {
  id: string;
  question: string;
  audio_text: string;
  audio_pinyin: string;
  audio_meaning: string;
  user_answer: string;
  correct_answer: string;
  correct: boolean;
  explanation_vi: string;
};

type SpeakingResultItem = {
  id: string;
  label: string;
  target_hanzi: string;
  target_pinyin: string;
  meaning_vi: string;
  spoken_text: string;
  score: number;
  correct: boolean;
};

type SingleSkillCheckResponse<T> = {
  skill: ActiveSkillTab;
  label: string;
  score: number;
  correct: number;
  wrong: number;
  total: number;
  passed: boolean;
  pass_skill_min: number;
  results: T[];
};

type SkillTestSubmitResponse = {
  attempt_id: number;
  passed: boolean;
  overall_score: number;
  pass_overall_min: number;
  pass_skill_min: number;
  skills: {
    vocab: {
      label: string;
      score: number;
      correct: number;
      total: number;
      passed: boolean;
      results: VocabResultItem[];
    };
    listening: {
      label: string;
      score: number;
      correct: number;
      total: number;
      passed: boolean;
      results: ListeningResultItem[];
    };
    speaking: {
      label: string;
      score: number;
      correct: number;
      total: number;
      passed: boolean;
      results: SpeakingResultItem[];
    };
  };
  recommendations: string[];
  next_lesson: { id: number; lesson_number: number; title: string } | null;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<{ [index: number]: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

type ActiveSkillTab = "vocab" | "listening" | "speaking";

export default function LessonSkillTestPanel({
  lessonId,
  onPassed,
  onOpenNextLesson,
  onBackRoadmap,
}: {
  lessonId: number;
  onPassed?: (nextLessonId: number | null) => void;
  onOpenNextLesson?: (nextLessonId: number) => void;
  onBackRoadmap?: () => void;
}) {
  const [data, setData] = useState<SkillTestPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeTab, setActiveTab] = useState<ActiveSkillTab>("vocab");

  const [vocabAnswers, setVocabAnswers] = useState<Record<string, string>>({});
  const [listeningAnswers, setListeningAnswers] = useState<Record<string, string>>({});
  const [speakingAnswers, setSpeakingAnswers] = useState<Record<string, string>>({});

  // Per-skill instant grading results so learner can check any skill immediately
  const [vocabCheck, setVocabCheck] = useState<SingleSkillCheckResponse<VocabResultItem> | null>(null);
  const [listeningCheck, setListeningCheck] = useState<SingleSkillCheckResponse<ListeningResultItem> | null>(null);
  const [speakingCheck, setSpeakingCheck] = useState<SingleSkillCheckResponse<SpeakingResultItem> | null>(null);
  const [checkingSkill, setCheckingSkill] = useState<ActiveSkillTab | null>(null);

  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [micNote, setMicNote] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<SkillTestSubmitResponse | null>(null);
  const [showReview, setShowReview] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setLoadError("");
    setResult(null);
    setVocabAnswers({});
    setListeningAnswers({});
    setSpeakingAnswers({});
    setVocabCheck(null);
    setListeningCheck(null);
    setSpeakingCheck(null);
    setActiveTab("vocab");

    void apiRequest(`/learning/lessons/${lessonId}/skill-test`)
      .then((res) => {
        if (!live) return;
        const payload = res as SkillTestPayload;
        setData(payload);
        if (payload.vocab_questions.length > 0) setActiveTab("vocab");
        else if (payload.listening_questions.length > 0) setActiveTab("listening");
        else setActiveTab("speaking");
      })
      .catch((err) => {
        if (!live) return;
        setLoadError(err instanceof Error ? err.message : "Chưa tải được bài kiểm tra 3 kỹ năng.");
      })
      .finally(() => {
        if (live) setLoading(false);
      });

    return () => {
      live = false;
      stopChineseAudio();
      recognitionRef.current?.abort();
    };
  }, [lessonId]);

  function playText(id: string, text: string, rate = 0.9) {
    stopChineseAudio();
    setPlayingAudioId(id);
    speakChineseAudio(text, {
      rate,
      onEnd: () => setPlayingAudioId((cur) => (cur === id ? null : cur)),
      onError: () => setPlayingAudioId((cur) => (cur === id ? null : cur)),
    });
  }

  function startSpeakingMic(itemId: string) {
    setMicNote("");
    const sw = window as unknown as SpeechWindow;
    const Ctor = sw.SpeechRecognition || sw.webkitSpeechRecognition;
    if (!Ctor) {
      setMicNote("Trình duyệt không hỗ trợ nhận diện micro. Bạn hãy gõ chữ Hán hoặc Pinyin vào ô bên dưới để chấm điểm.");
      return;
    }

    if (recordingId === itemId) {
      recognitionRef.current?.abort();
      setRecordingId(null);
      return;
    }

    recognitionRef.current?.abort();
    stopChineseAudio();

    try {
      const rec = new Ctor();
      rec.lang = "zh-CN";
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const spoken = String(event.results?.[0]?.[0]?.transcript || "").trim();
        if (spoken) {
          setSpeakingAnswers((prev) => ({ ...prev, [itemId]: spoken }));
          setSpeakingCheck(null);
        }
      };
      rec.onerror = (ev) => {
        if (ev.error === "not-allowed") {
          setMicNote("Chưa có quyền truy cập micro. Hãy cấp quyền micro hoặc nhập chữ Hán/Pinyin trực tiếp.");
        } else if (ev.error !== "aborted") {
          setMicNote("Chưa nghe rõ giọng nói. Bạn thử nói lại gần micro hơn hoặc nhập tay ở ô bên dưới.");
        }
        setRecordingId(null);
      };
      rec.onend = () => {
        setRecordingId((cur) => (cur === itemId ? null : cur));
      };
      recognitionRef.current = rec;
      setRecordingId(itemId);
      rec.start();
    } catch {
      setRecordingId(null);
      setMicNote("Không mở được micro trên thiết bị này. Bạn có thể gõ chữ Hán hoặc Pinyin trực tiếp.");
    }
  }

  async function handleCheckSkill(skill: ActiveSkillTab) {
    if (!data || checkingSkill) return;
    setSubmitError("");
    setCheckingSkill(skill);
    stopChineseAudio();
    recognitionRef.current?.abort();
    setRecordingId(null);

    const answers =
      skill === "vocab" ? vocabAnswers : skill === "listening" ? listeningAnswers : speakingAnswers;
    try {
      const res = await apiRequest(`/learning/lessons/${lessonId}/skill-test/check-skill`, {
        method: "POST",
        body: JSON.stringify({ skill, answers }),
      });
      if (skill === "vocab") {
        setVocabCheck(res as SingleSkillCheckResponse<VocabResultItem>);
      } else if (skill === "listening") {
        setListeningCheck(res as SingleSkillCheckResponse<ListeningResultItem>);
      } else {
        setSpeakingCheck(res as SingleSkillCheckResponse<SpeakingResultItem>);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Chưa chấm được phần này. Vui lòng thử lại.");
    } finally {
      setCheckingSkill(null);
    }
  }

  async function handleSubmitTest() {
    if (!data || submitting) return;
    setSubmitError("");
    setSubmitting(true);
    stopChineseAudio();
    recognitionRef.current?.abort();
    setRecordingId(null);

    try {
      const res = (await apiRequest(`/learning/lessons/${lessonId}/skill-test/submit`, {
        method: "POST",
        body: JSON.stringify({
          vocab_answers: vocabAnswers,
          listening_answers: listeningAnswers,
          speaking_answers: speakingAnswers,
        }),
      })) as SkillTestSubmitResponse;
      setResult(res);
      setShowReview(true);
      if (res.passed) {
        onPassed?.(res.next_lesson?.id ?? null);
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              attempts_count: prev.attempts_count + 1,
              latest_attempt: {
                id: res.attempt_id,
                vocab_score: res.skills.vocab.score,
                vocab_correct: res.skills.vocab.correct,
                vocab_total: res.skills.vocab.total,
                listening_score: res.skills.listening.score,
                listening_correct: res.skills.listening.correct,
                listening_total: res.skills.listening.total,
                speaking_score: res.skills.speaking.score,
                speaking_correct: res.skills.speaking.correct,
                speaking_total: res.skills.speaking.total,
                overall_score: res.overall_score,
                passed: res.passed,
                created_at: new Date().toISOString(),
              },
            }
          : prev
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Chưa nộp được bài kiểm tra. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleRetry() {
    setResult(null);
    setVocabAnswers({});
    setListeningAnswers({});
    setSpeakingAnswers({});
    setVocabCheck(null);
    setListeningCheck(null);
    setSpeakingCheck(null);
    setSubmitError("");
    setMicNote("");
    setActiveTab("vocab");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (loading) {
    return (
      <section className="lst-shell">
        <div className="lst-loading">Đang chuẩn bị bài kiểm tra 3 kỹ năng (Từ mới · Nghe · Nói)...</div>
      </section>
    );
  }

  if (loadError || !data) {
    return (
      <section className="lst-shell">
        <div className="lst-error" role="alert">
          {loadError || "Không tải được bài kiểm tra."}
        </div>
      </section>
    );
  }

  const vocabDone = data.vocab_questions.filter((q) => Boolean(vocabAnswers[q.id])).length;
  const listeningDone = data.listening_questions.filter((q) => Boolean(listeningAnswers[q.id])).length;
  const speakingDone = data.speaking_questions.filter((q) => Boolean((speakingAnswers[q.id] || "").trim())).length;

  const totalItems =
    data.vocab_questions.length + data.listening_questions.length + data.speaking_questions.length;
  const doneItems = vocabDone + listeningDone + speakingDone;

  const vocabResultMap = new Map((vocabCheck?.results || []).map((r) => [r.id, r]));
  const listeningResultMap = new Map((listeningCheck?.results || []).map((r) => [r.id, r]));
  const speakingResultMap = new Map((speakingCheck?.results || []).map((r) => [r.id, r]));

  const totalCorrectOverall = result
    ? result.skills.vocab.correct + result.skills.listening.correct + result.skills.speaking.correct
    : 0;
  const totalQuestionsOverall = result
    ? result.skills.vocab.total + result.skills.listening.total + result.skills.speaking.total
    : 0;
  const totalWrongOverall = Math.max(0, totalQuestionsOverall - totalCorrectOverall);

  return (
    <section className="lst-shell" aria-label="Kiểm tra tổng hợp 3 kỹ năng cuối bài">
      <header className="lst-hero">
        <div className="lst-hero-copy">
          <span className="lst-chip">🎯 KIỂM TRA TỔNG HỢP CUỐI BÀI · 3 KỸ NĂNG</span>
          <h2>
            Bài {data.lesson_number}: {data.lesson_title}
          </h2>
          <p>
            Bạn có thể <strong>chấm ngay từng kỹ năng</strong> (biết đúng/sai bao nhiêu câu ngay lập tức), sau đó bấm{" "}
            <strong>Nộp bài tổng hợp</strong>. Đạt tổng <strong>≥ {data.pass_overall_min}%</strong> và mỗi kỹ năng{" "}
            <strong>≥ {data.pass_skill_min}%</strong> để hoàn thành bài học & mở khóa bài kế tiếp.
          </p>
        </div>

        {data.best_attempt && !result && (
          <div className={`lst-best-box ${data.best_attempt.passed ? "is-pass" : ""}`}>
            <small>{data.best_attempt.passed ? "✓ ĐÃ ĐẠT CHUẨN" : "LẦN THI GẦN NHẤT"}</small>
            <strong>{data.best_attempt.overall_score}%</strong>
            <div className="lst-best-pills">
              <span>Từ mới {data.best_attempt.vocab_score}%</span>
              <span>Nghe {data.best_attempt.listening_score}%</span>
              <span>Nói {data.best_attempt.speaking_score}%</span>
            </div>
          </div>
        )}
      </header>

      {/* RESULT VIEW */}
      {result ? (
        <div className="lst-result-wrap">
          <div className={`lst-result-banner ${result.passed ? "is-passed" : "is-failed"}`}>
            <div className="lst-score-ring">
              <strong>{result.overall_score}%</strong>
              <span>{result.passed ? "ĐẠT CHUẨN" : "CHƯA ĐẠT"}</span>
            </div>
            <div className="lst-result-copy">
              <h3>
                {result.passed
                  ? "🎉 Chúc mừng! Bạn đã hoàn thành bài kiểm tra 3 kỹ năng"
                  : "Chưa đạt chuẩn hoàn thành — hãy ôn lại các câu sai nhé!"}
              </h3>
              <div className="lst-total-tally">
                <span className="tally-ok">✓ Đúng {totalCorrectOverall} câu</span>
                <span className="tally-bad">✕ Sai {totalWrongOverall} câu</span>
                <span className="tally-all">Tổng {totalQuestionsOverall} câu</span>
              </div>
              <ul className="lst-recs">
                {result.recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
              <div className="lst-result-actions">
                {result.passed && result.next_lesson && onOpenNextLesson && (
                  <button
                    type="button"
                    className="lst-btn-primary"
                    onClick={() => onOpenNextLesson(result.next_lesson!.id)}
                  >
                    🚀 Mở khóa & Học Bài {result.next_lesson.lesson_number}: {result.next_lesson.title} →
                  </button>
                )}
                <button type="button" className="lst-btn-secondary" onClick={handleRetry}>
                  ↻ Làm lại bài kiểm tra
                </button>
                {onBackRoadmap && (
                  <button type="button" className="lst-btn-ghost" onClick={onBackRoadmap}>
                    Về lộ trình →
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lst-skill-cards">
            {(["vocab", "listening", "speaking"] as const).map((key) => {
              const sk = result.skills[key];
              const wrongCount = Math.max(0, sk.total - sk.correct);
              const icon = key === "vocab" ? "📖" : key === "listening" ? "🎧" : "🎙";
              return (
                <article key={key} className={`lst-skill-card ${sk.passed ? "is-pass" : "is-fail"}`}>
                  <div className="lst-skill-card-top">
                    <span>
                      {icon} {sk.label}
                    </span>
                    <em className={sk.passed ? "badge-pass" : "badge-fail"}>
                      {sk.passed ? "✓ Đạt" : `Chưa đạt (<${result.pass_skill_min}%)`}
                    </em>
                  </div>
                  <div className="lst-skill-card-score">
                    <strong>{sk.score}%</strong>
                    <small>
                      Đúng {sk.correct} · Sai {wrongCount} / {sk.total} câu
                    </small>
                  </div>
                  <div className="lst-bar">
                    <i style={{ width: `${sk.score}%` }} />
                  </div>
                </article>
              );
            })}
          </div>

          <div className="lst-review-toggle">
            <button type="button" onClick={() => setShowReview((v) => !v)}>
              {showReview ? "Ẩn chi tiết đúng/sai từng câu ▲" : "Xem chi tiết đúng/sai từng câu ▼"}
            </button>
          </div>

          {showReview && (
            <div className="lst-review-sections">
              {result.skills.vocab.results.length > 0 && (
                <div className="lst-review-group">
                  <h4>
                    📖 Chi tiết Từ mới & Trắc nghiệm (Đúng {result.skills.vocab.correct}/{result.skills.vocab.total} ·
                    Sai {Math.max(0, result.skills.vocab.total - result.skills.vocab.correct)})
                  </h4>
                  {result.skills.vocab.results.map((item, idx) => (
                    <div key={item.id} className={`lst-rev-row ${item.correct ? "ok" : "bad"}`}>
                      <div className="lst-rev-head">
                        <span>
                          Câu {idx + 1}: {item.question}
                        </span>
                        <strong>{item.correct ? "✓ Đúng" : "✕ Sai"}</strong>
                      </div>
                      <p>
                        Bạn chọn: <b>{item.user_answer || "(Chưa chọn)"}</b> · Đáp án đúng:{" "}
                        <b className="zh-songti">{item.correct_answer}</b>
                      </p>
                      {item.explanation_vi && <small>💡 {item.explanation_vi}</small>}
                    </div>
                  ))}
                </div>
              )}

              {result.skills.listening.results.length > 0 && (
                <div className="lst-review-group">
                  <h4>
                    🎧 Chi tiết Kiểm tra Nghe (Đúng {result.skills.listening.correct}/{result.skills.listening.total} ·
                    Sai {Math.max(0, result.skills.listening.total - result.skills.listening.correct)})
                  </h4>
                  {result.skills.listening.results.map((item, idx) => (
                    <div key={item.id} className={`lst-rev-row ${item.correct ? "ok" : "bad"}`}>
                      <div className="lst-rev-head">
                        <span>
                          Câu {idx + 1}: <b className="zh-songti">{item.audio_text}</b>{" "}
                          {item.audio_pinyin ? `(${item.audio_pinyin})` : ""}
                        </span>
                        <div className="lst-rev-right">
                          <button
                            type="button"
                            className="lst-mini-play"
                            onClick={() => playText(`rev_${item.id}`, item.audio_text, 0.88)}
                          >
                            🔊 Nghe lại
                          </button>
                          <strong>{item.correct ? "✓ Đúng" : "✕ Sai"}</strong>
                        </div>
                      </div>
                      <p>
                        Bạn chọn: <b>{item.user_answer || "(Chưa chọn)"}</b> · Đáp án đúng:{" "}
                        <b>{item.correct_answer}</b>
                      </p>
                      {item.explanation_vi && <small>💡 {item.explanation_vi}</small>}
                    </div>
                  ))}
                </div>
              )}

              {result.skills.speaking.results.length > 0 && (
                <div className="lst-review-group">
                  <h4>
                    🎙 Chi tiết Kiểm tra Nói (Đạt {result.skills.speaking.correct}/{result.skills.speaking.total} · Chưa
                    đạt {Math.max(0, result.skills.speaking.total - result.skills.speaking.correct)})
                  </h4>
                  {result.skills.speaking.results.map((item, idx) => (
                    <div key={item.id} className={`lst-rev-row ${item.correct ? "ok" : "bad"}`}>
                      <div className="lst-rev-head">
                        <span>
                          Câu {idx + 1}: <b className="zh-songti">{item.target_hanzi}</b> ({item.target_pinyin}) —{" "}
                          {item.meaning_vi}
                        </span>
                        <strong>
                          {item.score}% · {item.correct ? "✓ Đạt" : "✕ Chưa khớp"}
                        </strong>
                      </div>
                      <p>
                        Hệ thống nhận diện: <b className="zh-songti">{item.spoken_text || "(Chưa ghi âm)"}</b>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ACTIVE TEST VIEW */
        <>
          <div className="lst-stepper" role="tablist" aria-label="Chọn kỹ năng kiểm tra">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "vocab"}
              className={`lst-step-btn ${activeTab === "vocab" ? "is-active" : ""} ${
                vocabCheck?.passed || (vocabDone === data.vocab_questions.length && data.vocab_questions.length > 0)
                  ? "is-done"
                  : ""
              }`}
              onClick={() => setActiveTab("vocab")}
            >
              <span>📖 1. Từ mới & Trắc nghiệm</span>
              <small>
                {vocabCheck
                  ? `Đúng ${vocabCheck.correct}/${vocabCheck.total} (${vocabCheck.score}%)`
                  : `${vocabDone}/${data.vocab_questions.length} câu`}
              </small>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "listening"}
              className={`lst-step-btn ${activeTab === "listening" ? "is-active" : ""} ${
                listeningCheck?.passed ||
                (listeningDone === data.listening_questions.length && data.listening_questions.length > 0)
                  ? "is-done"
                  : ""
              }`}
              onClick={() => setActiveTab("listening")}
            >
              <span>🎧 2. Kiểm tra Nghe</span>
              <small>
                {listeningCheck
                  ? `Đúng ${listeningCheck.correct}/${listeningCheck.total} (${listeningCheck.score}%)`
                  : `${listeningDone}/${data.listening_questions.length} câu`}
              </small>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "speaking"}
              className={`lst-step-btn ${activeTab === "speaking" ? "is-active" : ""} ${
                speakingCheck?.passed ||
                (speakingDone === data.speaking_questions.length && data.speaking_questions.length > 0)
                  ? "is-done"
                  : ""
              }`}
              onClick={() => setActiveTab("speaking")}
            >
              <span>🎙 3. Kiểm tra Nói</span>
              <small>
                {speakingCheck
                  ? `Đạt ${speakingCheck.correct}/${speakingCheck.total} (${speakingCheck.score}%)`
                  : `${speakingDone}/${data.speaking_questions.length} câu`}
              </small>
            </button>
          </div>

          {/* SKILL 1: VOCABULARY & MCQ */}
          {activeTab === "vocab" && (
            <div className="lst-panel">
              {vocabCheck && (
                <div className={`lst-inline-summary ${vocabCheck.passed ? "is-pass" : "is-fail"}`} role="status">
                  <div>
                    <strong>
                      📖 Kết quả phần Từ mới & Trắc nghiệm: {vocabCheck.score}%{" "}
                      {vocabCheck.passed ? "— ✓ Đạt" : `— ✕ Chưa đạt (cần ≥ ${vocabCheck.pass_skill_min}%)`}
                    </strong>
                    <span>
                      Đúng <b>{vocabCheck.correct}</b> câu · Sai <b>{vocabCheck.wrong}</b> câu / Tổng {vocabCheck.total}{" "}
                      câu
                    </span>
                  </div>
                  <button
                    type="button"
                    className="lst-btn-ghost"
                    onClick={() => {
                      setVocabCheck(null);
                      setVocabAnswers({});
                    }}
                  >
                    ↻ Làm lại phần này
                  </button>
                </div>
              )}

              {data.vocab_questions.map((q, idx) => {
                const graded = vocabResultMap.get(q.id);
                return (
                  <article
                    key={q.id}
                    className={`lst-q-card ${graded ? (graded.correct ? "is-graded-ok" : "is-graded-bad") : ""}`}
                  >
                    <div className="lst-q-head">
                      <span className="lst-q-num">Câu {idx + 1}</span>
                      <span className="lst-q-tag">
                        {graded
                          ? graded.correct
                            ? "✓ Chính xác"
                            : "✕ Chưa đúng"
                          : q.source === "vocabulary"
                            ? "Từ mới trong bài"
                            : "Trắc nghiệm bài học"}
                      </span>
                    </div>
                    <h3>{q.question}</h3>
                    {q.prompt_hanzi && (
                      <div className="lst-q-hanzi-box">
                        <span className="zh-songti">{q.prompt_hanzi}</span>
                        {q.prompt_pinyin && <small>{q.prompt_pinyin}</small>}
                      </div>
                    )}
                    <div className="lst-options">
                      {q.options.map((opt, oi) => {
                        const selected = vocabAnswers[q.id] === opt;
                        const isCorrectOpt = graded && opt === graded.correct_answer;
                        const isWrongSelected = graded && selected && !graded.correct;
                        return (
                          <button
                            key={`${q.id}-${oi}`}
                            type="button"
                            className={`lst-opt ${selected ? "is-selected" : ""} ${
                              isCorrectOpt ? "is-opt-correct" : ""
                            } ${isWrongSelected ? "is-opt-wrong" : ""}`}
                            onClick={() => {
                              setVocabAnswers((prev) => ({ ...prev, [q.id]: opt }));
                              if (vocabCheck) setVocabCheck(null);
                            }}
                          >
                            <span className="lst-opt-letter">{String.fromCharCode(65 + oi)}</span>
                            <span className="lst-opt-label">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                    {graded && (
                      <div className={`lst-inline-fb ${graded.correct ? "ok" : "bad"}`}>
                        {!graded.correct && (
                          <p>
                            Đáp án đúng: <b className="zh-songti">{graded.correct_answer}</b>
                          </p>
                        )}
                        {graded.explanation_vi && <small>💡 {graded.explanation_vi}</small>}
                      </div>
                    )}
                  </article>
                );
              })}

              <div className="lst-nav-row">
                <button
                  type="button"
                  className="lst-btn-check"
                  disabled={checkingSkill !== null || vocabDone === 0}
                  onClick={() => void handleCheckSkill("vocab")}
                >
                  {checkingSkill === "vocab"
                    ? "Đang chấm phần Từ mới..."
                    : `✓ Nộp & Chấm phần Từ mới (${vocabDone}/${data.vocab_questions.length})`}
                </button>
                <button
                  type="button"
                  className="lst-btn-secondary"
                  onClick={() => {
                    setActiveTab("listening");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Sang phần 2: Kiểm tra Nghe →
                </button>
              </div>
            </div>
          )}

          {/* SKILL 2: LISTENING */}
          {activeTab === "listening" && (
            <div className="lst-panel">
              <div className="lst-tip-banner">
                🎧 Bấm <strong>Nghe câu hỏi</strong> (hoặc <strong>Nghe chậm</strong>) rồi chọn đáp án đúng. Bấm{" "}
                <strong>Nộp & Chấm phần Nghe</strong> để xem ngay số câu đúng/sai và bản chép chữ Hán.
              </div>

              {listeningCheck && (
                <div className={`lst-inline-summary ${listeningCheck.passed ? "is-pass" : "is-fail"}`} role="status">
                  <div>
                    <strong>
                      🎧 Kết quả phần Nghe: {listeningCheck.score}%{" "}
                      {listeningCheck.passed ? "— ✓ Đạt" : `— ✕ Chưa đạt (cần ≥ ${listeningCheck.pass_skill_min}%)`}
                    </strong>
                    <span>
                      Đúng <b>{listeningCheck.correct}</b> câu · Sai <b>{listeningCheck.wrong}</b> câu / Tổng{" "}
                      {listeningCheck.total} câu
                    </span>
                  </div>
                  <button
                    type="button"
                    className="lst-btn-ghost"
                    onClick={() => {
                      setListeningCheck(null);
                      setListeningAnswers({});
                    }}
                  >
                    ↻ Làm lại phần này
                  </button>
                </div>
              )}

              {data.listening_questions.map((q, idx) => {
                const graded = listeningResultMap.get(q.id);
                return (
                  <article
                    key={q.id}
                    className={`lst-q-card ${graded ? (graded.correct ? "is-graded-ok" : "is-graded-bad") : ""}`}
                  >
                    <div className="lst-q-head">
                      <span className="lst-q-num">Nghe {idx + 1}</span>
                      <div className="lst-audio-btns">
                        <button
                          type="button"
                          className={`lst-play-btn ${playingAudioId === q.id ? "is-playing" : ""}`}
                          onClick={() => playText(q.id, q.audio_text, 0.92)}
                        >
                          {playingAudioId === q.id ? "🔊 Đang phát..." : "🔊 Nghe câu hỏi"}
                        </button>
                        <button
                          type="button"
                          className="lst-slow-btn"
                          onClick={() => playText(`${q.id}_slow`, q.audio_text, 0.7)}
                        >
                          🐢 Nghe chậm
                        </button>
                      </div>
                    </div>
                    <h3>{q.question}</h3>
                    <div className="lst-options">
                      {q.options.map((opt, oi) => {
                        const selected = listeningAnswers[q.id] === opt;
                        const isCorrectOpt = graded && opt === graded.correct_answer;
                        const isWrongSelected = graded && selected && !graded.correct;
                        return (
                          <button
                            key={`${q.id}-${oi}`}
                            type="button"
                            className={`lst-opt ${selected ? "is-selected" : ""} ${
                              isCorrectOpt ? "is-opt-correct" : ""
                            } ${isWrongSelected ? "is-opt-wrong" : ""}`}
                            onClick={() => {
                              setListeningAnswers((prev) => ({ ...prev, [q.id]: opt }));
                              if (listeningCheck) setListeningCheck(null);
                            }}
                          >
                            <span className="lst-opt-letter">{String.fromCharCode(65 + oi)}</span>
                            <span className="lst-opt-label">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                    {graded && (
                      <div className={`lst-inline-fb ${graded.correct ? "ok" : "bad"}`}>
                        <p>
                          <strong>{graded.correct ? "✓ Chính xác" : "✕ Chưa đúng"}</strong> · Nội dung vừa nghe:{" "}
                          <b className="zh-songti">{graded.audio_text}</b>{" "}
                          {graded.audio_pinyin ? `(${graded.audio_pinyin})` : ""}
                        </p>
                        {!graded.correct && (
                          <p>
                            Đáp án đúng: <b>{graded.correct_answer}</b>
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}

              <div className="lst-nav-row">
                <button type="button" className="lst-btn-ghost" onClick={() => setActiveTab("vocab")}>
                  ← Quay lại Từ mới
                </button>
                <div className="lst-submit-right">
                  <button
                    type="button"
                    className="lst-btn-check"
                    disabled={checkingSkill !== null || listeningDone === 0}
                    onClick={() => void handleCheckSkill("listening")}
                  >
                    {checkingSkill === "listening"
                      ? "Đang chấm phần Nghe..."
                      : `✓ Nộp & Chấm phần Nghe (${listeningDone}/${data.listening_questions.length})`}
                  </button>
                  <button
                    type="button"
                    className="lst-btn-secondary"
                    onClick={() => {
                      setActiveTab("speaking");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    Sang phần 3: Kiểm tra Nói →
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SKILL 3: SPEAKING */}
          {activeTab === "speaking" && (
            <div className="lst-panel">
              <div className="lst-tip-banner">
                🎙 Bấm nút <strong>Bấm để đọc câu này</strong> và phát âm rõ tiếng Trung vào micro. Nếu máy không có
                micro, bạn có thể nhập chữ Hán hoặc Pinyin vào ô đối chiếu rồi bấm <strong>Nộp & Chấm phần Nói</strong>.
              </div>
              {micNote && (
                <div className="lst-mic-warn" role="status">
                  ⚠ {micNote}
                </div>
              )}

              {speakingCheck && (
                <div className={`lst-inline-summary ${speakingCheck.passed ? "is-pass" : "is-fail"}`} role="status">
                  <div>
                    <strong>
                      🎙 Kết quả phần Nói: {speakingCheck.score}%{" "}
                      {speakingCheck.passed ? "— ✓ Đạt" : `— ✕ Chưa đạt (cần ≥ ${speakingCheck.pass_skill_min}%)`}
                    </strong>
                    <span>
                      Đạt <b>{speakingCheck.correct}</b> câu · Chưa khớp <b>{speakingCheck.wrong}</b> câu / Tổng{" "}
                      {speakingCheck.total} câu
                    </span>
                  </div>
                  <button
                    type="button"
                    className="lst-btn-ghost"
                    onClick={() => {
                      setSpeakingCheck(null);
                      setSpeakingAnswers({});
                    }}
                  >
                    ↻ Làm lại phần này
                  </button>
                </div>
              )}

              {data.speaking_questions.map((q, idx) => {
                const isRec = recordingId === q.id;
                const spokenVal = speakingAnswers[q.id] || "";
                const graded = speakingResultMap.get(q.id);
                return (
                  <article
                    key={q.id}
                    className={`lst-q-card lst-speak-card ${
                      graded ? (graded.correct ? "is-graded-ok" : "is-graded-bad") : ""
                    }`}
                  >
                    <div className="lst-q-head">
                      <span className="lst-q-num">Nói {idx + 1}</span>
                      <span className="lst-q-tag">
                        {graded ? `${graded.score}% · ${graded.correct ? "✓ Đạt" : "✕ Chưa khớp"}` : q.label}
                      </span>
                    </div>
                    <div className="lst-speak-target">
                      <strong className="zh-songti">{q.target_hanzi}</strong>
                      {q.target_pinyin && <span className="lst-speak-pinyin">{q.target_pinyin}</span>}
                      <small>{q.meaning_vi}</small>
                    </div>
                    <div className="lst-speak-actions">
                      <button
                        type="button"
                        className="lst-slow-btn"
                        onClick={() => playText(`spk_${q.id}`, q.target_hanzi, 0.88)}
                      >
                        🔊 Nghe mẫu
                      </button>
                      <button
                        type="button"
                        className={`lst-mic-btn ${isRec ? "is-recording" : ""}`}
                        onClick={() => startSpeakingMic(q.id)}
                      >
                        {isRec ? "⏹ Đang lắng nghe... (Bấm dừng)" : "🎙 Bấm để đọc câu này"}
                      </button>
                    </div>
                    <label className="lst-speak-input-wrap">
                      <span>Câu nhận diện được (hoặc gõ chữ Hán / Pinyin nếu không có micro):</span>
                      <input
                        type="text"
                        value={spokenVal}
                        onChange={(e) => {
                          setSpeakingAnswers((prev) => ({ ...prev, [q.id]: e.target.value }));
                          if (speakingCheck) setSpeakingCheck(null);
                        }}
                        placeholder="Ví dụ: 你好 hoặc ni hao..."
                      />
                    </label>
                  </article>
                );
              })}

              <div className="lst-nav-row">
                <button type="button" className="lst-btn-ghost" onClick={() => setActiveTab("listening")}>
                  ← Quay lại Nghe
                </button>
                <button
                  type="button"
                  className="lst-btn-check"
                  disabled={checkingSkill !== null || speakingDone === 0}
                  onClick={() => void handleCheckSkill("speaking")}
                >
                  {checkingSkill === "speaking"
                    ? "Đang chấm phần Nói..."
                    : `✓ Nộp & Chấm phần Nói (${speakingDone}/${data.speaking_questions.length})`}
                </button>
              </div>
            </div>
          )}

          {submitError && (
            <div className="lst-error" role="alert">
              {submitError}
            </div>
          )}

          {/* ALWAYS-VISIBLE OVERALL SUBMIT BAR ACROSS ALL 3 TABS */}
          <div className="lst-global-submit">
            <div className="lst-global-submit-info">
              <strong>Nộp bài kiểm tra tổng hợp 3 kỹ năng</strong>
              <span>
                Tiến độ: <b>{doneItems}/{totalItems}</b> câu (Từ mới {vocabDone}/{data.vocab_questions.length} · Nghe{" "}
                {listeningDone}/{data.listening_questions.length} · Nói {speakingDone}/{data.speaking_questions.length})
              </span>
            </div>
            <button
              type="button"
              className="lst-btn-submit"
              disabled={submitting || doneItems === 0}
              onClick={() => void handleSubmitTest()}
            >
              {submitting
                ? "Đang chấm điểm..."
                : `🏁 Nộp bài & Xem tổng điểm (${doneItems}/${totalItems})`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
