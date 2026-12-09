import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import HanziWriter from "hanzi-writer";
import { apiRequest } from "../services/api";
import StudentAppLayout from "../components/StudentAppLayout";
import { speakChineseAudio } from "../utils/chineseTts";
import "./ReviewPage.css";

type ReviewItem = {
  review_id: number;
  vocabulary_id: number;
  lesson_id: number;
  lesson_number: number;
  lesson_title: string;
  course_title: string;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  example_hanzi: string | null;
  example_pinyin: string | null;
  example_meaning_vi: string | null;
  status: string;
  review_count: number;
  correct_streak: number;
  interval_days: number;
  next_review_at: string;
  is_due: boolean;
};

type ReviewLessonSummary = {
  lesson_id: number;
  lesson_number: number;
  lesson_title: string;
  course_title: string;
  progress_percent: number;
  total_words: number;
  due_words: number;
  mastered_words: number;
};

type ReviewStats = {
  total_learning: number;
  due_now: number;
  mastered: number;
};

type ReviewLibraryResponse = {
  stats: ReviewStats;
  lessons: ReviewLessonSummary[];
  items: ReviewItem[];
};

type PracticeMode = "flashcard" | "listen" | "write" | "speak";
type ScopeFilter = "due" | "all" | "weak" | `lesson:${number}`;

function previewIntervalLabel(item: ReviewItem, quality: number): string {
  if (quality === 0) return "Ôn lại sau 1 ngày";
  if (quality === 1) return "1 ngày";
  if (quality === 2) {
    if (item.review_count === 0) return "2 ngày";
    if (item.interval_days <= 1) return "3 ngày";
    return `${Math.max(3, Math.round(item.interval_days * 2))} ngày`;
  }
  if (item.review_count === 0 || item.interval_days <= 1) return "4 ngày";
  return `${Math.max(4, Math.round(item.interval_days * 2.5))} ngày`;
}

function extractHanziChars(text: string): string[] {
  return Array.from(text).filter((ch) => /[\u3400-\u9fff]/.test(ch));
}

function speakChinese(text: string, rate = 0.82) {
  speakChineseAudio(text, { rate });
}

/**
 * Interactive Hanzi stroke-order writer using hanzi-writer
 */
function ReviewHanziWriter({ hanzi }: { hanzi: string }) {
  const chars = useMemo(() => extractHanziChars(hanzi), [hanzi]);
  const [charIdx, setCharIdx] = useState(0);
  const [quizMsg, setQuizMsg] = useState("Vẽ theo thứ tự nét bút chuẩn vào ô lưới phía dưới.");
  const boxRef = useRef<HTMLDivElement | null>(null);
  const writerRef = useRef<ReturnType<typeof HanziWriter.create> | null>(null);

  useEffect(() => {
    setCharIdx(0);
  }, [hanzi]);

  const activeChar = chars[charIdx] || chars[0] || "";

  const initWriter = useCallback(
    (startQuiz: boolean) => {
      if (!boxRef.current || !activeChar) return;
      boxRef.current.innerHTML = "";
      try {
        const writer = HanziWriter.create(boxRef.current, activeChar, {
          width: 220,
          height: 220,
          padding: 14,
          showOutline: true,
          showCharacter: !startQuiz,
          strokeColor: "#1c1917",
          outlineColor: "#e5dcd2",
          radicalColor: "#c83e31",
          highlightColor: "#c83e31",
          drawingColor: "#c83e31",
          drawingWidth: 16,
        });
        writerRef.current = writer;
        if (startQuiz) {
          setQuizMsg(`Hãy viết chữ “${activeChar}” theo đúng thứ tự nét!`);
          writer.quiz({
            onCorrectStroke: () => {
              setQuizMsg(`✓ Nét chuẩn! Tiếp tục hoàn thành chữ “${activeChar}”.`);
            },
            onMistake: () => {
              setQuizMsg("Chưa đúng nét, nhìn gợi ý mờ rồi viết lại nhé!");
            },
            onComplete: () => {
              setQuizMsg(`🎉 Tuyệt vời! Bạn đã viết hoàn chỉnh chữ “${activeChar}”!`);
            },
          });
        } else {
          setQuizMsg(`Đang hiển thị mẫu chữ “${activeChar}”. Bấm “Tập viết” để tự vẽ nét.`);
        }
      } catch {
        setQuizMsg("Không tải được dữ liệu nét viết cho ký tự này.");
      }
    },
    [activeChar]
  );

  useEffect(() => {
    initWriter(true);
  }, [initWriter]);

  if (!chars.length) {
    return <p className="rv-muted">Từ này không có ký tự Hán để luyện viết nét.</p>;
  }

  return (
    <div className="rv-writer-wrap">
      {chars.length > 1 && (
        <div className="rv-char-tabs" role="tablist" aria-label="Chọn chữ Hán để tập viết">
          {chars.map((ch, idx) => (
            <button
              key={`${ch}-${idx}`}
              type="button"
              className={idx === charIdx ? "is-active" : ""}
              onClick={() => setCharIdx(idx)}
            >
              {ch}
            </button>
          ))}
        </div>
      )}

      <div className="rv-writer-stage">
        <div className="rv-writer-grid-bg" aria-hidden="true" />
        <div ref={boxRef} className="rv-writer-canvas" />
      </div>

      <div className="rv-writer-controls">
        <button
          type="button"
          onClick={() => {
            writerRef.current?.showCharacter();
            writerRef.current?.animateCharacter();
            setQuizMsg(`Đang chạy mẫu thứ tự nét chữ “${activeChar}”...`);
          }}
        >
          ▶ Xem nét mẫu
        </button>
        <button type="button" className="is-primary" onClick={() => initWriter(true)}>
          ✍️ Tập viết lại
        </button>
      </div>
      <p className="rv-writer-status">{quizMsg}</p>
    </div>
  );
}

export default function ReviewPage() {
  const navigate = useNavigate();

  const [library, setLibrary] = useState<ReviewLibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [scope, setScope] = useState<ScopeFilter>("all");
  const [mode, setMode] = useState<PracticeMode>("flashcard");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sessionDoneCount, setSessionDoneCount] = useState(0);

  // Listening mode states
  const [listenChoice, setListenChoice] = useState<number | null>(null);

  // Speaking mode states
  const [isListeningMic, setIsListeningMic] = useState(false);
  const [spokenText, setSpokenText] = useState("");
  const [speakCorrect, setSpeakCorrect] = useState<boolean | null>(null);
  const recRef = useRef<any>(null);

  const loadLibrary = useCallback(async (initial = false) => {
    try {
      setLoading(true);
      setError("");
      let data: ReviewLibraryResponse;
      try {
        data = (await apiRequest("/review/library")) as ReviewLibraryResponse;
      } catch (libErr) {
        // Fallback for backend instances that haven't reloaded /review/library yet
        const [dueData, statsData] = await Promise.all([
          apiRequest("/review/due?limit=100") as Promise<ReviewItem[]>,
          apiRequest("/review/stats") as Promise<ReviewStats>,
        ]);
        const normalizedItems = (Array.isArray(dueData) ? dueData : []).map((it) => ({
          ...it,
          lesson_title: it.lesson_title || `Bài ${it.lesson_number}`,
          course_title: it.course_title || "HSK 1",
          is_due: true,
        }));
        const lessonMap = new Map<number, ReviewLessonSummary>();
        for (const it of normalizedItems) {
          const cur = lessonMap.get(it.lesson_id) || {
            lesson_id: it.lesson_id,
            lesson_number: it.lesson_number,
            lesson_title: it.lesson_title,
            course_title: it.course_title,
            progress_percent: 0,
            total_words: 0,
            due_words: 0,
            mastered_words: 0,
          };
          cur.total_words += 1;
          cur.due_words += 1;
          if (it.status === "mastered") cur.mastered_words += 1;
          lessonMap.set(it.lesson_id, cur);
        }
        data = {
          stats: statsData,
          lessons: Array.from(lessonMap.values()),
          items: normalizedItems,
        };
        if (!normalizedItems.length && libErr instanceof Error) {
          setNotice("Backend chưa tải lại route mới (/review/library). Hãy khởi động lại cửa sổ backend để đồng bộ toàn bộ bài đã học.");
        }
      }
      setLibrary(data);
      if (initial) {
        if (data.stats.due_now > 0) {
          setScope("due");
        } else {
          setScope("all");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải dữ liệu ôn tập từ vựng.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary(true);
    return () => {
      recRef.current?.stop?.();
    };
  }, [loadLibrary]);

  // Filtered vocabulary list based on selected scope (Due / All / Weak / Specific Lesson)
  const filteredItems = useMemo(() => {
    if (!library) return [];
    if (scope === "due") return library.items.filter((i) => i.is_due);
    if (scope === "weak") return library.items.filter((i) => i.correct_streak === 0 || i.status === "learning");
    if (scope.startsWith("lesson:")) {
      const lid = Number(scope.split(":")[1]);
      return library.items.filter((i) => i.lesson_id === lid);
    }
    return library.items;
  }, [library, scope]);

  const safeIndex = filteredItems.length ? Math.min(currentIndex, filteredItems.length - 1) : 0;
  const currentItem = filteredItems[safeIndex] ?? null;

  // Reset per-card states when switching card, mode, or scope
  useEffect(() => {
    setFlipped(false);
    setListenChoice(null);
    setSpokenText("");
    setSpeakCorrect(null);
    setIsListeningMic(false);
    recRef.current?.stop?.();
  }, [safeIndex, mode, scope]);

  // Auto-play audio when entering Listening mode on a new card
  useEffect(() => {
    if (mode === "listen" && currentItem) {
      const timer = window.setTimeout(() => {
        speakChinese(currentItem.hanzi, 0.8);
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [mode, currentItem?.vocabulary_id]);

  // Generate 4 listening multiple-choice options from the user's vocabulary pool
  const listenOptions = useMemo(() => {
    if (!currentItem || !library) return [];
    const others = library.items
      .filter((w) => w.vocabulary_id !== currentItem.vocabulary_id && w.meaning_vi !== currentItem.meaning_vi);
    // Deterministic pseudo-shuffle based on vocabulary_id so options stay stable while rendering
    const seeded = [...others].sort((a, b) => {
      const ha = ((a.vocabulary_id * 37 + currentItem.vocabulary_id * 17) % 97);
      const hb = ((b.vocabulary_id * 37 + currentItem.vocabulary_id * 17) % 97);
      return ha - hb;
    });
    const picked = [currentItem, ...seeded.slice(0, 3)];
    return picked.sort((a, b) => {
      const ha = ((a.vocabulary_id * 53 + currentItem.vocabulary_id * 11) % 89);
      const hb = ((b.vocabulary_id * 53 + currentItem.vocabulary_id * 11) % 89);
      return ha - hb;
    });
  }, [currentItem, library]);

  // Submit SRS rating to backend
  const handleRate = async (quality: number) => {
    if (!currentItem || submitting) return;
    try {
      setSubmitting(true);
      setNotice("");
      await apiRequest(`/review/vocabularies/${currentItem.vocabulary_id}/answer`, {
        method: "POST",
        body: JSON.stringify({ quality }),
      });

      setSessionDoneCount((c) => c + 1);

      // Update local state immediately so UI feels snappy
      setLibrary((prev) => {
        if (!prev) return prev;
        const updatedItems = prev.items.map((item) => {
          if (item.vocabulary_id !== currentItem.vocabulary_id) return item;
          const nextStreak = quality >= 2 ? item.correct_streak + 1 : 0;
          const nextStatus = quality >= 2 && nextStreak >= 3 ? "mastered" : quality >= 2 ? "reviewing" : "learning";
          return {
            ...item,
            is_due: false,
            review_count: item.review_count + 1,
            correct_streak: nextStreak,
            status: nextStatus,
          };
        });
        const dueCount = updatedItems.filter((i) => i.is_due).length;
        const masteredCount = updatedItems.filter((i) => i.status === "mastered").length;
        return {
          ...prev,
          stats: {
            total_learning: updatedItems.length,
            due_now: dueCount,
            mastered: masteredCount,
          },
          items: updatedItems,
        };
      });

      if (scope !== "due") {
        setCurrentIndex((idx) => (idx + 1 < filteredItems.length ? idx + 1 : 0));
      } else {
        setCurrentIndex(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu kết quả ôn tập.");
    } finally {
      setSubmitting(false);
    }
  };

  // Start Web Speech Recognition for Speaking mode
  const startSpeaking = () => {
    if (!currentItem || isListeningMic) return;
    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setNotice("Trình duyệt chưa hỗ trợ nhận diện giọng nói. Hãy dùng Chrome hoặc Edge.");
      return;
    }
    setNotice("");
    setSpokenText("");
    setSpeakCorrect(null);

    const rec = new Ctor();
    rec.lang = "zh-CN";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    recRef.current = rec;

    const clean = (s: string) => s.trim().replace(/[\s，。！？、,.!?;；:："'“”‘’（）()]/g, "");

    rec.onstart = () => setIsListeningMic(true);
    rec.onresult = (event: any) => {
      let transcript = "";
      let isFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) isFinal = true;
      }
      setSpokenText(transcript);
      if (isFinal && transcript) {
        const expected = clean(currentItem.hanzi);
        const actual = clean(transcript);
        setSpeakCorrect(actual === expected || actual.includes(expected));
      }
    };
    rec.onerror = () => {
      setIsListeningMic(false);
      setNotice("Chưa nhận rõ giọng đọc. Hãy bấm nút Mic và đọc rõ lại nhé.");
    };
    rec.onend = () => setIsListeningMic(false);
    rec.start();
  };

  return (
    <StudentAppLayout>
      <main className="rv-page">
        {/* Top Header */}
        <header className="rv-header">
          <div>
            <span className="rv-eyebrow">ÔN TẬP THÔNG MINH · SPACED REPETITION (SRS)</span>
            <h1>Ôn tập từ vựng của bạn</h1>
            <p>
              Tự động tổng hợp toàn bộ từ vựng từ các bài học bạn đã học để luyện tập qua 4 kỹ năng:
              Lật thẻ, Luyện nghe, Luyện viết nét và Luyện nói.
            </p>
          </div>
          <div className="rv-kpi-row">
            <div className="rv-kpi">
              <span>Tổng từ đã học</span>
              <strong>{library?.stats.total_learning ?? 0}</strong>
            </div>
            <div className="rv-kpi is-accent">
              <span>Cần ôn hôm nay</span>
              <strong>{library?.stats.due_now ?? 0}</strong>
            </div>
            <div className="rv-kpi is-green">
              <span>Đã thuộc vững</span>
              <strong>{library?.stats.mastered ?? 0}</strong>
            </div>
          </div>
        </header>

        {loading && <div className="rv-state-card">Đang tổng hợp từ vựng từ các bài bạn đã học...</div>}

        {error && (
          <div className="rv-error-card" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => void loadLibrary(false)}>Thử lại</button>
          </div>
        )}

        {!loading && !error && library && library.items.length === 0 && (
          <section className="rv-empty-hero">
            <div className="rv-empty-seal">词</div>
            <h2>Bạn chưa có từ vựng nào trong sổ ôn tập</h2>
            <p>
              Hãy vào học bài đầu tiên trong lộ trình HSK 1 hoặc các khóa chủ đề. Toàn bộ từ vựng của những bài bạn đã học sẽ tự động xuất hiện tại đây để bạn ôn tập mỗi ngày!
            </p>
            <div className="rv-empty-actions">
              <button type="button" className="rv-primary-btn" onClick={() => navigate("/roadmap")}>
                Mở lộ trình HSK 1 →
              </button>
              <button type="button" className="rv-secondary-btn" onClick={() => navigate("/dashboard")}>
                Về Bảng học tập
              </button>
            </div>
          </section>
        )}

        {!loading && !error && library && library.items.length > 0 && (
          <>
            {/* Learned Lessons & Scope Filter Strip */}
            <section className="rv-scope-bar" aria-label="Chọn phạm vi bài học cần ôn tập">
              <div className="rv-scope-chips">
                <button
                  type="button"
                  className={scope === "due" ? "is-active" : ""}
                  onClick={() => { setScope("due"); setCurrentIndex(0); }}
                >
                  🔥 Cần ôn hôm nay ({library.stats.due_now})
                </button>
                <button
                  type="button"
                  className={scope === "all" ? "is-active" : ""}
                  onClick={() => { setScope("all"); setCurrentIndex(0); }}
                >
                  📚 Tất cả bài đã học ({library.items.length})
                </button>
                <button
                  type="button"
                  className={scope === "weak" ? "is-active" : ""}
                  onClick={() => { setScope("weak"); setCurrentIndex(0); }}
                >
                  😵 Từ hay quên ({library.items.filter((i) => i.correct_streak === 0 || i.status === "learning").length})
                </button>

                {library.lessons.map((ls) => {
                  const key: ScopeFilter = `lesson:${ls.lesson_id}`;
                  return (
                    <button
                      key={ls.lesson_id}
                      type="button"
                      className={scope === key ? "is-active" : ""}
                      onClick={() => { setScope(key); setCurrentIndex(0); }}
                    >
                      Bài {ls.lesson_number}: {ls.lesson_title} ({ls.total_words})
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Main Practice Card */}
            {filteredItems.length === 0 ? (
              <section className="rv-done-card">
                <div className="rv-done-badge">✓ HOÀN THÀNH</div>
                <h2>
                  {scope === "due"
                    ? "Tuyệt vời! Bạn đã ôn hết toàn bộ từ đến hạn hôm nay!"
                    : "Không có từ nào trong bộ lọc này."}
                </h2>
                <p>
                  {sessionDoneCount > 0
                    ? `Trong phiên này bạn vừa ôn tập thành công ${sessionDoneCount} lượt từ vựng. Bạn có thể chuyển sang ôn tự do tất cả các bài đã học nếu muốn luyện thêm.`
                    : "Bạn có thể chọn “Tất cả bài đã học” hoặc chọn một bài cụ thể ở thanh trên để luyện tập tự do."}
                </p>
                <button
                  type="button"
                  className="rv-primary-btn"
                  onClick={() => { setScope("all"); setCurrentIndex(0); }}
                >
                  📚 Ôn tự do tất cả {library.items.length} từ đã học →
                </button>
              </section>
            ) : currentItem && (
              <section className="rv-practice-shell">
                {/* Mode Tabs + Card Progress */}
                <div className="rv-practice-topbar">
                  <div className="rv-mode-tabs" role="tablist" aria-label="Chọn chế độ ôn tập">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "flashcard"}
                      className={mode === "flashcard" ? "is-active" : ""}
                      onClick={() => setMode("flashcard")}
                    >
                      🃏 Lật thẻ
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "listen"}
                      className={mode === "listen" ? "is-active" : ""}
                      onClick={() => setMode("listen")}
                    >
                      🎧 Luyện nghe
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "write"}
                      className={mode === "write" ? "is-active" : ""}
                      onClick={() => setMode("write")}
                    >
                      ✍️ Luyện viết
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "speak"}
                      className={mode === "speak" ? "is-active" : ""}
                      onClick={() => setMode("speak")}
                    >
                      🎙️ Luyện nói
                    </button>
                  </div>

                  <div className="rv-card-nav">
                    <span className="rv-lesson-tag">
                      Bài {currentItem.lesson_number}: {currentItem.lesson_title}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentIndex((i) => (i - 1 + filteredItems.length) % filteredItems.length)}
                      aria-label="Từ trước"
                    >
                      ‹
                    </button>
                    <b>{safeIndex + 1} / {filteredItems.length}</b>
                    <button
                      type="button"
                      onClick={() => setCurrentIndex((i) => (i + 1) % filteredItems.length)}
                      aria-label="Từ tiếp theo"
                    >
                      ›
                    </button>
                  </div>
                </div>

                {notice && <p className="rv-notice">{notice}</p>}

                {/* MODE 1: 3D FLASHCARD */}
                {mode === "flashcard" && (
                  <div className="rv-flashcard-area">
                    <div
                      className={`rv-flashcard ${flipped ? "is-flipped" : ""}`}
                      onClick={() => setFlipped((f) => !f)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === " " || e.key === "Enter") {
                          e.preventDefault();
                          setFlipped((f) => !f);
                        }
                      }}
                    >
                      <div className="rv-card-face rv-card-front">
                        <span className="rv-face-hint">Chạm vào thẻ để lật xem nghĩa &amp; Pinyin</span>
                        <strong className="rv-hanzi-huge" lang="zh">{currentItem.hanzi}</strong>
                        <div className="rv-audio-row" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => speakChinese(currentItem.hanzi, 0.85)}>
                            🔊 Nghe phát âm
                          </button>
                          <button type="button" onClick={() => speakChinese(currentItem.hanzi, 0.6)}>
                            🐢 Nghe chậm
                          </button>
                        </div>
                      </div>

                      <div className="rv-card-face rv-card-back">
                        <div className="rv-back-head">
                          <strong className="rv-hanzi-med" lang="zh">{currentItem.hanzi}</strong>
                          <span className="rv-pinyin-big">{currentItem.pinyin}</span>
                        </div>
                        <p className="rv-meaning-big">{currentItem.meaning_vi}</p>
                        {currentItem.example_hanzi && (
                          <div className="rv-example-box" onClick={(e) => e.stopPropagation()}>
                            <div>
                              <strong lang="zh">{currentItem.example_hanzi}</strong>
                              {currentItem.example_pinyin && <small>{currentItem.example_pinyin}</small>}
                              {currentItem.example_meaning_vi && <p>{currentItem.example_meaning_vi}</p>}
                            </div>
                            <button
                              type="button"
                              onClick={() => speakChinese(currentItem.example_hanzi || "", 0.82)}
                              title="Nghe câu ví dụ"
                            >
                              🔊
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* MODE 2: LISTENING QUIZ */}
                {mode === "listen" && (
                  <div className="rv-listen-area">
                    <div className="rv-listen-prompt">
                      <button
                        type="button"
                        className="rv-listen-orb"
                        onClick={() => speakChinese(currentItem.hanzi, 0.82)}
                      >
                        🔊
                      </button>
                      <div>
                        <h3>Nghe phát âm và chọn từ đúng</h3>
                        <p>Bấm loa để nghe lại hoặc nghe tốc độ chậm nếu chưa bắt kịp thanh điệu.</p>
                        <button
                          type="button"
                          className="rv-slow-btn"
                          onClick={() => speakChinese(currentItem.hanzi, 0.58)}
                        >
                          🐢 Nghe chậm (0.6x)
                        </button>
                      </div>
                    </div>

                    <div className="rv-listen-options">
                      {listenOptions.map((opt) => {
                        const picked = listenChoice === opt.vocabulary_id;
                        const isRight = opt.vocabulary_id === currentItem.vocabulary_id;
                        const showState = listenChoice !== null;
                        return (
                          <button
                            key={opt.vocabulary_id}
                            type="button"
                            className={`rv-listen-opt ${
                              showState && isRight
                                ? "is-correct"
                                : showState && picked && !isRight
                                  ? "is-wrong"
                                  : ""
                            }`}
                            onClick={() => {
                              if (listenChoice === null) setListenChoice(opt.vocabulary_id);
                            }}
                          >
                            <strong lang="zh">{opt.hanzi}</strong>
                            <span>{opt.meaning_vi}</span>
                            {showState && <small>{opt.pinyin}</small>}
                          </button>
                        );
                      })}
                    </div>

                    {listenChoice !== null && (
                      <div className={`rv-feedback-banner ${listenChoice === currentItem.vocabulary_id ? "is-good" : "is-bad"}`}>
                        {listenChoice === currentItem.vocabulary_id
                          ? `✓ Chính xác! ${currentItem.hanzi} (${currentItem.pinyin}) — ${currentItem.meaning_vi}`
                          : `Đáp án đúng là: ${currentItem.hanzi} (${currentItem.pinyin}) — ${currentItem.meaning_vi}`}
                      </div>
                    )}
                  </div>
                )}

                {/* MODE 3: WRITING STROKE ORDER */}
                {mode === "write" && (
                  <div className="rv-write-area">
                    <div className="rv-write-header">
                      <div>
                        <span className="rv-pinyin-big">{currentItem.pinyin}</span>
                        <h3>{currentItem.meaning_vi}</h3>
                      </div>
                      <button
                        type="button"
                        className="rv-slow-btn"
                        onClick={() => speakChinese(currentItem.hanzi, 0.8)}
                      >
                        🔊 Nghe phát âm
                      </button>
                    </div>
                    <ReviewHanziWriter hanzi={currentItem.hanzi} />
                  </div>
                )}

                {/* MODE 4: SPEAKING PRACTICE */}
                {mode === "speak" && (
                  <div className="rv-speak-area">
                    <div className="rv-speak-word">
                      <strong className="rv-hanzi-huge" lang="zh">{currentItem.hanzi}</strong>
                      <span className="rv-pinyin-big">{currentItem.pinyin}</span>
                      <p className="rv-meaning-big">{currentItem.meaning_vi}</p>
                    </div>

                    <div className="rv-speak-controls">
                      <button
                        type="button"
                        className="rv-secondary-btn"
                        onClick={() => speakChinese(currentItem.hanzi, 0.8)}
                      >
                        🔊 Nghe mẫu trước
                      </button>
                      <button
                        type="button"
                        className={`rv-mic-btn ${isListeningMic ? "is-live" : ""}`}
                        onClick={() => {
                          if (isListeningMic) {
                            recRef.current?.stop?.();
                            setIsListeningMic(false);
                          } else {
                            startSpeaking();
                          }
                        }}
                      >
                        {isListeningMic ? "⏹ Đang nghe..." : "🎙️ Bấm để đọc to"}
                      </button>
                    </div>

                    {spokenText && (
                      <div className={`rv-feedback-banner ${speakCorrect ? "is-good" : speakCorrect === false ? "is-bad" : ""}`}>
                        Bạn vừa đọc: <strong>“{spokenText}”</strong>{" "}
                        {speakCorrect === true && "— ✓ Phát âm chuẩn xác!"}
                        {speakCorrect === false && `— Chưa khớp với “${currentItem.hanzi}”, hãy nghe mẫu và thử lại nhé.`}
                      </div>
                    )}
                  </div>
                )}

                {/* SRS Self-Rating Footer */}
                <div className="rv-srs-footer">
                  <span className="rv-srs-caption">Đánh giá mức độ ghi nhớ của bạn (tự động lên lịch SRS):</span>
                  <div className="rv-srs-buttons">
                    {[
                      { q: 0, icon: "😵", label: "Quên", cls: "q0" },
                      { q: 1, icon: "😕", label: "Khó", cls: "q1" },
                      { q: 2, icon: "🙂", label: "Nhớ", cls: "q2" },
                      { q: 3, icon: "😎", label: "Rất dễ", cls: "q3" },
                    ].map((btn) => (
                      <button
                        key={btn.q}
                        type="button"
                        className={`rv-rate-btn ${btn.cls}`}
                        disabled={submitting}
                        onClick={() => void handleRate(btn.q)}
                      >
                        <strong>{btn.icon} {btn.label}</strong>
                        <small>{previewIntervalLabel(currentItem, btn.q)}</small>
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Vocabulary List of Current Scope */}
            <section className="rv-word-list-card">
              <div className="rv-word-list-head">
                <div>
                  <h2>Danh sách từ vựng trong mục đang chọn ({filteredItems.length} từ)</h2>
                  <p>Bấm vào bất kỳ từ nào để nhảy ngay tới thẻ ôn tập của từ đó.</p>
                </div>
              </div>
              <div className="rv-word-grid">
                {filteredItems.map((item, idx) => (
                  <div
                    key={item.vocabulary_id}
                    className={`rv-word-chip ${idx === safeIndex ? "is-current" : ""}`}
                    onClick={() => {
                      setCurrentIndex(idx);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <div className="rv-word-chip-main">
                      <strong lang="zh">{item.hanzi}</strong>
                      <span>{item.pinyin}</span>
                      <small>{item.meaning_vi}</small>
                    </div>
                    <div className="rv-word-chip-side">
                      <span className={`rv-status-dot ${item.status === "mastered" ? "is-mastered" : item.is_due ? "is-due" : ""}`}>
                        {item.status === "mastered" ? "Đã thuộc" : item.is_due ? "Cần ôn" : "Đang nhớ"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakChinese(item.hanzi, 0.82);
                        }}
                        aria-label={`Nghe ${item.hanzi}`}
                      >
                        🔊
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </StudentAppLayout>
  );
}
