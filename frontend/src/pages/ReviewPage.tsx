import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  useNavigate,
} from "react-router-dom";

import {
  apiRequest,
} from "../services/api";

import "./ReviewPage.css";


type ReviewItem = {
  review_id: number;
  vocabulary_id: number;
  lesson_id: number;
  lesson_number: number;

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
};


type ReviewStats = {
  total_learning: number;
  due_now: number;
  mastered: number;
};


type ReviewMode =
  | "speak"
  | "handwrite";


const REVIEW_LEVELS = [
  {
    quality: 0,
    icon: "😵",
    label: "Quên",
    hint: "Chưa nhớ",
  },
  {
    quality: 1,
    icon: "😕",
    label: "Khó",
    hint: "Nhớ nhưng chậm",
  },
  {
    quality: 2,
    icon: "🙂",
    label: "Nhớ",
    hint: "Trả lời được",
  },
  {
    quality: 3,
    icon: "😎",
    label: "Rất dễ",
    hint: "Phản xạ nhanh",
  },
];


export default function ReviewPage() {
  const navigate = useNavigate();

  const [items, setItems] =
    useState<ReviewItem[]>([]);

  const [stats, setStats] =
    useState<ReviewStats | null>(
      null,
    );

  const [currentIndex, setCurrentIndex] =
    useState(0);

  const [loading, setLoading] =
    useState(true);

  const [submitting, setSubmitting] =
    useState(false);

  const [error, setError] =
    useState("");

  const [reviewedCount, setReviewedCount] =
    useState(0);

  const [spokenText, setSpokenText] =
    useState("");

  const [attempted, setAttempted] =
    useState(false);

  const [isCorrect, setIsCorrect] =
    useState<boolean | null>(
      null,
    );

  const [isListening, setIsListening] =
    useState(false);

  const recognitionRef =
    useRef<any>(null);


  const currentItem =
    items[currentIndex];


  const reviewMode =
    useMemo<ReviewMode>(() => {
      if (!currentItem) {
        return "handwrite";
      }

      return (
        (
          currentItem.vocabulary_id
          + currentItem.review_count
        ) % 2 === 0
          ? "speak"
          : "handwrite"
      );
    }, [currentItem]);


  useEffect(() => {
    async function loadReview() {
      try {
        setLoading(true);
        setError("");

        const [
          dueData,
          statsData,
        ] = await Promise.all([
          apiRequest(
            "/review/due?limit=20",
          ),
          apiRequest(
            "/review/stats",
          ),
        ]);

        const typedItems =
          dueData as ReviewItem[];

        const typedStats =
          statsData as ReviewStats;

        setItems(
          typedItems,
        );

        setStats(
          typedStats,
        );

      } catch (err) {
        if (err instanceof Error) {
          setError(
            err.message,
          );
        } else {
          setError(
            "Không thể tải dữ liệu ôn tập.",
          );
        }
      } finally {
        setLoading(false);
      }
    }

    loadReview();

    return () => {
      recognitionRef.current?.stop?.();
    };
  }, []);


  useEffect(() => {
    setSpokenText("");
    setAttempted(false);
    setIsCorrect(null);
    setIsListening(false);

    recognitionRef.current?.stop?.();
    recognitionRef.current = null;
  }, [currentIndex]);


  function speak(
    text: string,
  ) {
    if (
      !("speechSynthesis" in window)
    ) {
      return;
    }

    window.speechSynthesis.cancel();

    const utterance =
      new SpeechSynthesisUtterance(
        text,
      );

    utterance.lang = "zh-CN";
    utterance.rate = 0.78;

    const chineseVoice =
      window.speechSynthesis
        .getVoices()
        .find(
          (voice) =>
            voice.lang
              .toLowerCase()
              .startsWith("zh"),
        );

    if (chineseVoice) {
      utterance.voice =
        chineseVoice;
    }

    window.speechSynthesis.speak(
      utterance,
    );
  }


  function normalizeText(
    value: string,
  ) {
    return value
      .trim()
      .replace(
        /[\s，。！？、,.!?;；:："'“”‘’（）()]/g,
        "",
      );
  }


  function checkSpokenAnswer(
    answer: string,
  ) {
    if (!currentItem) {
      return false;
    }

    const expected =
      normalizeText(
        currentItem.hanzi,
      );

    const actual =
      normalizeText(
        answer,
      );

    return (
      actual === expected
      || actual.includes(expected)
    );
  }


  function startSpeaking() {
    if (
      !currentItem
      || attempted
      || isListening
    ) {
      return;
    }

    const browserWindow =
      window as any;

    const RecognitionClass =
      browserWindow.SpeechRecognition
      || browserWindow
        .webkitSpeechRecognition;

    if (!RecognitionClass) {
      setError(
        "Trình duyệt chưa hỗ trợ nhận diện giọng nói. Hãy dùng Chrome hoặc Edge.",
      );
      return;
    }

    setError("");
    setSpokenText("");

    const recognition =
      new RecognitionClass();

    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    recognitionRef.current =
      recognition;

    recognition.onstart = () => {
      setIsListening(
        true,
      );
    };

    recognition.onresult = (
      event: any,
    ) => {
      let finalText = "";
      let interimText = "";

      for (
        let index = event.resultIndex;
        index < event.results.length;
        index++
      ) {
        const result =
          event.results[index];

        const transcript =
          result[0]?.transcript
          ?? "";

        if (result.isFinal) {
          finalText += transcript;
        } else {
          interimText += transcript;
        }
      }

      const detected =
        finalText
        || interimText;

      setSpokenText(
        detected,
      );

      if (finalText) {
        setIsCorrect(
          checkSpokenAnswer(
            finalText,
          ),
        );

        setAttempted(
          true,
        );
      }
    };

    recognition.onerror = () => {
      setIsListening(
        false,
      );

      setError(
        "Chưa nhận rõ giọng nói. Hãy thử nói lại chậm và rõ hơn.",
      );
    };

    recognition.onend = () => {
      setIsListening(
        false,
      );

      setSpokenText(
        (currentText) => {
          if (
            currentText
            && !attempted
          ) {
            setIsCorrect(
              checkSpokenAnswer(
                currentText,
              ),
            );

            setAttempted(
              true,
            );
          }

          return currentText;
        },
      );
    };

    recognition.start();
  }


  function stopSpeaking() {
    recognitionRef.current?.stop?.();

    setIsListening(
      false,
    );
  }


  function markAsForgotten() {
    if (attempted) {
      return;
    }

    setAttempted(
      true,
    );

    setIsCorrect(
      false,
    );
  }


  function finishHandwriting() {
    if (attempted) {
      return;
    }

    // Viết tay hiện tại dùng Active Recall + tự đối chiếu,
    // không giả vờ nhận dạng chữ viết khi chưa có mô hình OCR/handwriting.
    setAttempted(
      true,
    );

    setIsCorrect(
      null,
    );
  }


  async function handleAnswer(
    quality: number,
  ) {
    if (
      !currentItem
      || submitting
      || !attempted
    ) {
      return;
    }

    try {
      setSubmitting(true);
      setError("");

      await apiRequest(
        `/review/vocabularies/${currentItem.vocabulary_id}/answer`,
        {
          method: "POST",
          body: JSON.stringify({
            quality,
          }),
        },
      );

      setReviewedCount(
        (previous) =>
          previous + 1,
      );

      if (
        currentIndex
        < items.length - 1
      ) {
        setCurrentIndex(
          (previous) =>
            previous + 1,
        );
      } else {
        setCurrentIndex(
          items.length,
        );

        try {
          const nextStats =
            await apiRequest(
              "/review/stats",
            );

          const typedNextStats =
            nextStats as ReviewStats;

          setStats(
            typedNextStats,
          );
        } catch {
          // Không chặn trang hoàn thành.
        }
      }

    } catch (err) {
      if (err instanceof Error) {
        setError(
          err.message,
        );
      } else {
        setError(
          "Không thể lưu kết quả ôn tập.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  }


  if (loading) {
    return (
      <div className="active-review-state">
        Đang chuẩn bị bài ôn...
      </div>
    );
  }


  if (items.length === 0) {
    return (
      <div className="active-review-page">

        <header className="active-review-header">
          <button
            type="button"
            onClick={() =>
              navigate(
                "/dashboard",
              )
            }
          >
            ← Dashboard
          </button>

          <div>
            <span>
              ÔN TẬP CHỦ ĐỘNG
            </span>

            <h1>
              Hôm nay chưa có từ cần ôn 🎉
            </h1>

            <p>
              Học thêm từ mới hoặc quay lại khi đến lịch ôn tiếp theo.
            </p>
          </div>
        </header>

      </div>
    );
  }


  if (
    currentIndex
    >= items.length
  ) {
    return (
      <div className="active-review-page">

        <header className="active-review-header">
          <button
            type="button"
            onClick={() =>
              navigate(
                "/dashboard",
              )
            }
          >
            ← Dashboard
          </button>

          <div>
            <span>
              HOÀN THÀNH
            </span>

            <h1>
              Xong phiên ôn tập 🎉
            </h1>

            <p>
              Đã ôn chủ động {reviewedCount} từ.
            </p>
          </div>
        </header>


        <main className="active-review-finished">

          <div>
            ✓
          </div>

          <h2>
            Phiên ôn đã hoàn thành
          </h2>

          {stats && (
            <p>
              Còn {stats.due_now} từ đến hạn •{" "}
              {stats.mastered} từ đã nhớ tốt
            </p>
          )}

          <button
            type="button"
            onClick={() =>
              navigate(
                "/dashboard",
              )
            }
          >
            Về Dashboard
          </button>

        </main>

      </div>
    );
  }


  const progress =
    Math.round(
      (
        currentIndex
        / items.length
      )
      * 100,
    );


  return (
    <div className="active-review-page">

      <header className="active-review-header">

        <button
          type="button"
          onClick={() =>
            navigate(
              "/dashboard",
            )
          }
        >
          ← Dashboard
        </button>


        <div>
          <span>
            ÔN TẬP CHỦ ĐỘNG
          </span>

          <h1>
            Active Recall
          </h1>

          <p>
            Nói hoặc viết từ trí nhớ trước khi xem đáp án.
          </p>
        </div>


        <strong>
          {currentIndex + 1}
          /
          {items.length}
        </strong>

      </header>


      <main className="active-review-container">

        <div className="active-review-progress">
          <div
            style={{
              width:
                `${progress}%`,
            }}
          />
        </div>


        {error && (
          <div className="active-review-error">
            {error}
          </div>
        )}


        <section className="active-review-card">

          <div className="active-review-meta">

            <span>
              HSK 1 • Bài{" "}
              {currentItem.lesson_number}
            </span>

            <span>
              {reviewMode === "speak"
                ? "🎙️ Nhìn chữ → Nói"
                : "✍️ Nghĩa Việt → Viết tay"}
            </span>

          </div>


          {reviewMode === "speak" ? (
            <SpeakTask
              item={currentItem}
              attempted={attempted}
              isCorrect={isCorrect}
              isListening={isListening}
              spokenText={spokenText}
              onStart={startSpeaking}
              onStop={stopSpeaking}
              onForgot={markAsForgotten}
              onSpeak={speak}
            />
          ) : (
            <HandwritingTask
              item={currentItem}
              attempted={attempted}
              onFinish={finishHandwriting}
              onForgot={markAsForgotten}
              onSpeak={speak}
            />
          )}


          {attempted && (
            <div className="active-review-rating">

              <p>
                Tự đối chiếu đáp án rồi chọn đúng mức độ nhớ của bạn:
              </p>


              <div className="active-review-rating-grid">

                {REVIEW_LEVELS.map(
                  (level) => (
                    <button
                      type="button"
                      key={
                        level.quality
                      }
                      disabled={
                        submitting
                      }
                      className={
                        (
                          isCorrect === true
                          && level.quality === 2
                        )
                          ? "recommended"
                          : (
                            isCorrect === false
                            && level.quality === 0
                          )
                          ? "recommended"
                          : ""
                      }
                      onClick={() =>
                        handleAnswer(
                          level.quality,
                        )
                      }
                    >
                      <span>
                        {level.icon}
                      </span>

                      <strong>
                        {level.label}
                      </strong>

                      <small>
                        {level.hint}
                      </small>
                    </button>
                  ),
                )}

              </div>

            </div>
          )}

        </section>

      </main>

    </div>
  );
}


function SpeakTask({
  item,
  attempted,
  isCorrect,
  isListening,
  spokenText,
  onStart,
  onStop,
  onForgot,
  onSpeak,
}: {
  item: ReviewItem;
  attempted: boolean;
  isCorrect: boolean | null;
  isListening: boolean;
  spokenText: string;
  onStart: () => void;
  onStop: () => void;
  onForgot: () => void;
  onSpeak: (text: string) => void;
}) {
  return (
    <div className="active-review-task">

      <div className="active-review-task-label">
        Nhìn chữ Hán và đọc thành tiếng
      </div>

      <div className="active-review-hanzi">
        {item.hanzi}
      </div>


      {!attempted ? (
        <>
          <p className="active-review-instruction">
            Không xem Pinyin. Hãy tự nhớ cách đọc rồi nói.
          </p>

          <button
            type="button"
            className={
              isListening
                ? "active-review-mic listening"
                : "active-review-mic"
            }
            onClick={
              isListening
                ? onStop
                : onStart
            }
          >
            {isListening
              ? "⏹ Dừng ghi âm"
              : "🎙️ Bắt đầu nói"}
          </button>

          {spokenText && (
            <div className="active-review-detected">
              Máy nghe được:{" "}
              <strong>
                {spokenText}
              </strong>
            </div>
          )}

          <button
            type="button"
            className="active-review-forgot"
            onClick={onForgot}
          >
            Tôi không nhớ
          </button>
        </>
      ) : (
        <ResultArea
          item={item}
          isCorrect={isCorrect}
          spokenText={spokenText}
          onSpeak={onSpeak}
        />
      )}

    </div>
  );
}


function HandwritingTask({
  item,
  attempted,
  onFinish,
  onForgot,
  onSpeak,
}: {
  item: ReviewItem;
  attempted: boolean;
  onFinish: () => void;
  onForgot: () => void;
  onSpeak: (text: string) => void;
}) {
  return (
    <div className="active-review-task">

      <div className="active-review-task-label">
        Viết chữ Hán từ trí nhớ
      </div>

      <div className="active-review-meaning">
        {item.meaning_vi}
      </div>


      {!attempted ? (
        <>
          <p className="active-review-instruction">
            Dựa vào nghĩa tiếng Việt, hãy tự viết chữ Hán vào bảng bên dưới.
            Chỉ xem đáp án sau khi đã viết xong.
          </p>

          <HandwritingCanvas
            resetKey={
              item.vocabulary_id
            }
          />

          <div className="active-review-handwrite-actions">
            <button
              type="button"
              className="active-review-check"
              onClick={onFinish}
            >
              Tôi đã viết xong →
            </button>

            <button
              type="button"
              className="active-review-forgot"
              onClick={onForgot}
            >
              Tôi không nhớ
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="active-review-compare-note">
            So sánh chữ bạn vừa viết với đáp án:
          </p>

          <ResultArea
            item={item}
            isCorrect={null}
            spokenText=""
            onSpeak={onSpeak}
          />
        </>
      )}

    </div>
  );
}


function HandwritingCanvas({
  resetKey,
}: {
  resetKey: number;
}) {
  const canvasRef =
    useRef<HTMLCanvasElement | null>(
      null,
    );

  const drawingRef =
    useRef(false);


  function prepareCanvas() {
    const canvas =
      canvasRef.current;

    if (!canvas) {
      return;
    }

    const rect =
      canvas.getBoundingClientRect();

    const dpr =
      window.devicePixelRatio
      || 1;

    canvas.width =
      Math.max(
        1,
        Math.round(
          rect.width * dpr,
        ),
      );

    canvas.height =
      Math.max(
        1,
        Math.round(
          rect.height * dpr,
        ),
      );

    const context =
      canvas.getContext("2d");

    if (!context) {
      return;
    }

    context.setTransform(
      dpr,
      0,
      0,
      dpr,
      0,
      0,
    );

    context.lineCap =
      "round";

    context.lineJoin =
      "round";

    context.lineWidth =
      5;

    context.strokeStyle =
      "#172033";
  }


  useEffect(() => {
    prepareCanvas();

    const handleResize = () => {
      prepareCanvas();
    };

    window.addEventListener(
      "resize",
      handleResize,
    );

    return () => {
      window.removeEventListener(
        "resize",
        handleResize,
      );
    };
  }, [resetKey]);


  function getPoint(
    event:
      React.PointerEvent<HTMLCanvasElement>,
  ) {
    const canvas =
      canvasRef.current;

    if (!canvas) {
      return {
        x: 0,
        y: 0,
      };
    }

    const rect =
      canvas.getBoundingClientRect();

    return {
      x:
        event.clientX
        - rect.left,
      y:
        event.clientY
        - rect.top,
    };
  }


  function startDrawing(
    event:
      React.PointerEvent<HTMLCanvasElement>,
  ) {
    const canvas =
      canvasRef.current;

    const context =
      canvas?.getContext("2d");

    if (
      !canvas
      || !context
    ) {
      return;
    }

    drawingRef.current =
      true;

    canvas.setPointerCapture(
      event.pointerId,
    );

    const point =
      getPoint(event);

    context.beginPath();
    context.moveTo(
      point.x,
      point.y,
    );
  }


  function draw(
    event:
      React.PointerEvent<HTMLCanvasElement>,
  ) {
    if (
      !drawingRef.current
    ) {
      return;
    }

    const context =
      canvasRef.current
        ?.getContext("2d");

    if (!context) {
      return;
    }

    const point =
      getPoint(event);

    context.lineTo(
      point.x,
      point.y,
    );

    context.stroke();
  }


  function stopDrawing() {
    drawingRef.current =
      false;
  }


  function clearCanvas() {
    const canvas =
      canvasRef.current;

    const context =
      canvas?.getContext("2d");

    if (
      !canvas
      || !context
    ) {
      return;
    }

    context.clearRect(
      0,
      0,
      canvas.width,
      canvas.height,
    );

    prepareCanvas();
  }


  return (
    <div className="handwriting-wrap">

      <div className="handwriting-toolbar">
        <span>
          ✍️ Bảng viết tay
        </span>

        <button
          type="button"
          onClick={clearCanvas}
        >
          Xóa bảng
        </button>
      </div>


      <div className="handwriting-board">
        <div className="handwriting-guide vertical" />
        <div className="handwriting-guide horizontal" />
        <div className="handwriting-guide diagonal-one" />
        <div className="handwriting-guide diagonal-two" />

        <canvas
          ref={canvasRef}
          onPointerDown={
            startDrawing
          }
          onPointerMove={
            draw
          }
          onPointerUp={
            stopDrawing
          }
          onPointerCancel={
            stopDrawing
          }
          onPointerLeave={
            stopDrawing
          }
        />
      </div>


      <small>
        Có thể dùng chuột, touchpad hoặc bút cảm ứng.
      </small>

    </div>
  );
}


function ResultArea({
  item,
  isCorrect,
  spokenText,
  onSpeak,
}: {
  item: ReviewItem;
  isCorrect: boolean | null;
  spokenText: string;
  onSpeak: (
    text: string,
  ) => void;
}) {
  return (
    <div className="active-review-result">

      {isCorrect !== null && (
        <div
          className={
            isCorrect
              ? "active-review-result-status correct"
              : "active-review-result-status wrong"
          }
        >
          {isCorrect
            ? "✓ Phát âm đúng"
            : "✕ Phát âm chưa đúng"}
        </div>
      )}


      {spokenText && (
        <div className="active-review-user-answer">
          Máy nhận được:{" "}
          <strong>
            {spokenText}
          </strong>
        </div>
      )}


      <div className="active-review-answer">

        <button
          type="button"
          onClick={() =>
            onSpeak(
              item.hanzi,
            )
          }
        >
          🔊
        </button>

        <div>
          <strong>
            {item.hanzi}
          </strong>

          <span>
            {item.pinyin}
          </span>

          <small>
            {item.meaning_vi}
          </small>
        </div>

      </div>


      {item.example_hanzi && (
        <div className="active-review-example">

          <button
            type="button"
            onClick={() =>
              onSpeak(
                item.example_hanzi
                ?? "",
              )
            }
          >
            🔊
          </button>

          <div>
            <strong>
              {item.example_hanzi}
            </strong>

            {item.example_pinyin && (
              <span>
                {item.example_pinyin}
              </span>
            )}

            {item.example_meaning_vi && (
              <small>
                {item.example_meaning_vi}
              </small>
            )}
          </div>

        </div>
      )}

    </div>
  );
}
