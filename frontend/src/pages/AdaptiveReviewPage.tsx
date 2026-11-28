import {
    useEffect,
    useMemo,
    useState,
  } from "react";
  
  import {
    useNavigate,
  } from "react-router-dom";
  
  import {
    apiRequest,
  } from "../services/api";
  
  import "./AdaptiveReviewPage.css";
  
  
  type AdaptiveQuestion = {
    question_id: string;
    question_type: string;
    skill_type: string;
    knowledge_tag: string | null;
    hanzi?: string;
    pinyin?: string;
    meaning_vi?: string;
    question: string;
    options: string[];
  };
  
  
  type AdaptiveWeakness = {
    topic_key: string;
    topic: string;
    accuracy: number;
    wrong_answers: number;
    priority: string;
    priority_score: number;
    knowledge_tags: string[];
  };
  
  
  type AdaptiveSession = {
    available: boolean;
    reason?: string;
    session_key?: string;
    weakness: AdaptiveWeakness | null;
    estimated_minutes?: number;
    question_count?: number;
    questions: AdaptiveQuestion[];
  };
  
  
  type AdaptiveResultItem = {
    question_id: string;
    correct: boolean;
    selected_answer: string | null;
    correct_answer: string;
    explanation_vi: string | null;
    knowledge_tag: string | null;
  };
  
  
  type AdaptiveSubmitResult = {
    session_key: string | null;
    weakness: AdaptiveWeakness | null;
    total_questions: number;
    correct_answers: number;
    score: number;
    status:
      | "improved"
      | "improving"
      | "still_weak";
    next_action: string;
    results: AdaptiveResultItem[];
    note?: string;
  };
  
  
  export default function AdaptiveReviewPage() {
    const navigate =
      useNavigate();
  
    const [session, setSession] =
      useState<AdaptiveSession | null>(
        null,
      );
  
    const [answers, setAnswers] =
      useState<Record<string, string>>(
        {},
      );
  
    const [result, setResult] =
      useState<AdaptiveSubmitResult | null>(
        null,
      );
  
    const [loading, setLoading] =
      useState(true);
  
    const [submitting, setSubmitting] =
      useState(false);
  
    const [error, setError] =
      useState("");
  
  
    useEffect(() => {
      loadSession();
    }, []);
  
  
    async function loadSession() {
      try {
        setLoading(true);
        setError("");
        setAnswers({});
        setResult(null);
  
        const data =
          await apiRequest(
            "/personalization/adaptive-review",
          );
  
        setSession(
          data as AdaptiveSession,
        );
  
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải phiên ôn cá nhân hóa.",
        );
  
      } finally {
        setLoading(false);
      }
    }
  
  
    function handleSelect(
      questionId: string,
      answer: string,
    ) {
      if (result) {
        return;
      }
  
      setAnswers(
        (previous) => ({
          ...previous,
          [questionId]: answer,
        }),
      );
    }
  
  
    async function handleSubmit() {
      if (
        !session
        || session.questions.length === 0
      ) {
        return;
      }
  
      if (
        Object.keys(
          answers,
        ).length
        !== session.questions.length
      ) {
        setError(
          "Hãy trả lời tất cả câu hỏi trước khi nộp.",
        );
        return;
      }
  
      try {
        setSubmitting(true);
        setError("");
  
        const payload = {
          answers:
            session.questions.map(
              (question) => ({
                question_id:
                  question.question_id,
                answer:
                  answers[
                    question.question_id
                  ],
              }),
            ),
        };
  
        const data =
          await apiRequest(
            "/personalization/adaptive-review/submit",
            {
              method: "POST",
              body: JSON.stringify(
                payload,
              ),
            },
          );
  
        setResult(
          data as AdaptiveSubmitResult,
        );
  
        window.scrollTo({
          top: 0,
          behavior: "smooth",
        });
  
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Không thể chấm phiên ôn.",
        );
  
      } finally {
        setSubmitting(false);
      }
    }
  
  
    function handleRetry() {
      setAnswers({});
      setResult(null);
      setError("");
  
      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    }
  
  
    function getQuestionResult(
      questionId: string,
    ) {
      return (
        result
          ?.results
          .find(
            (item) =>
              item.question_id
              === questionId,
          )
        ?? null
      );
    }
  
  
    const answeredCount =
      Object.keys(
        answers,
      ).length;
  
  
    const resultLabel =
      useMemo(() => {
        if (!result) {
          return null;
        }
  
        if (
          result.status === "improved"
        ) {
          return {
            icon: "✅",
            title:
              "Điểm yếu đã cải thiện tốt",
            className:
              "adaptive-result improved",
          };
        }
  
        if (
          result.status === "improving"
        ) {
          return {
            icon: "📈",
            title:
              "Bạn đang tiến bộ",
            className:
              "adaptive-result improving",
          };
        }
  
        return {
          icon: "🎯",
          title:
            "Chủ đề này vẫn cần ưu tiên",
          className:
            "adaptive-result weak",
        };
      }, [result]);
  
  
    if (loading) {
      return (
        <div className="adaptive-state">
          <div className="adaptive-state-icon">
            🎯
          </div>
  
          <h2>
            Đang chuẩn bị phiên ôn riêng...
          </h2>
  
          <p>
            Hệ thống đang dựa trên các lỗi sai gần đây
            để chọn nội dung phù hợp.
          </p>
        </div>
      );
    }
  
  
    if (
      !session
      || !session.available
    ) {
      return (
        <div className="adaptive-state">
          <div className="adaptive-state-icon">
            🌱
          </div>
  
          <h2>
            Chưa cần phiên ôn riêng
          </h2>
  
          <p>
            {session?.reason
              || "Hiện chưa có đủ dữ liệu điểm yếu để tạo phiên ôn."}
          </p>
  
          <button
            type="button"
            onClick={() =>
              navigate(
                "/dashboard",
              )
            }
          >
            ← Về Dashboard
          </button>
        </div>
      );
    }
  
  
    return (
      <div className="adaptive-page">
  
        <header className="adaptive-topbar">
  
          <button
            type="button"
            className="adaptive-back"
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
              ÔN TẬP THÍCH NGHI
            </span>
  
            <strong>
              ChineseLearningAI
            </strong>
          </div>
  
        </header>
  
  
        <main className="adaptive-container">
  
          <section className="adaptive-hero">
  
            <div className="adaptive-hero-copy">
  
              <span className="adaptive-kicker">
                PHIÊN ÔN DÀNH RIÊNG CHO BẠN
              </span>
  
              <h1>
                {session.weakness
                  ?.topic
                  || "Điểm yếu cần củng cố"}
              </h1>
  
              <p>
                Hệ thống tạo phiên này từ kết quả Quiz
                và các lỗi sai gần đây của bạn.
                Nội dung ưu tiên đúng nhóm kiến thức
                đang chưa vững.
              </p>
  
  
              <div className="adaptive-hero-tags">
  
                <span>
                  🎯 Độ chính xác cũ:
                  {" "}
                  <b>
                    {session.weakness
                      ?.accuracy
                      ?? 0}%
                  </b>
                </span>
  
                <span>
                  ✕ Sai:
                  {" "}
                  <b>
                    {session.weakness
                      ?.wrong_answers
                      ?? 0}
                  </b>
                  {" "}
                  câu
                </span>
  
                <span>
                  ⏱ ~
                  {session.estimated_minutes
                    ?? 5}
                  {" "}
                  phút
                </span>
  
              </div>
  
            </div>
  
  
            <div className="adaptive-hero-score">
  
              <small>
                MỨC ƯU TIÊN
              </small>
  
              <strong>
                {session.weakness
                  ?.priority
                  ?.toUpperCase()
                  || "NORMAL"}
              </strong>
  
              <span>
                {session.question_count
                  ?? session.questions.length}
                {" "}
                câu luyện
              </span>
  
            </div>
  
          </section>
  
  
          {result
            && resultLabel
            && (
              <section
                className={
                  resultLabel.className
                }
              >
  
                <div className="adaptive-result-score">
                  <span>
                    {resultLabel.icon}
                  </span>
  
                  <strong>
                    {result.score}%
                  </strong>
  
                  <small>
                    {result.correct_answers}
                    /
                    {result.total_questions}
                    {" "}
                    câu đúng
                  </small>
                </div>
  
  
                <div>
                  <h2>
                    {resultLabel.title}
                  </h2>
  
                  <p>
                    {result.next_action}
                  </p>
  
                  <div className="adaptive-result-actions">
  
                    <button
                      type="button"
                      onClick={
                        handleRetry
                      }
                    >
                      ↻ Làm lại phiên ôn
                    </button>
  
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        navigate(
                          "/dashboard",
                        )
                      }
                    >
                      Về Dashboard
                    </button>
  
                  </div>
                </div>
  
              </section>
            )}
  
  
          {error && (
            <div className="adaptive-error">
              {error}
            </div>
          )}
  
  
          <section className="adaptive-question-list">
  
            {session.questions.map(
              (
                question,
                index,
              ) => {
                const selected =
                  answers[
                    question.question_id
                  ];
  
                const questionResult =
                  getQuestionResult(
                    question.question_id,
                  );
  
                return (
                  <article
                    className="adaptive-question"
                    key={
                      question.question_id
                    }
                  >
  
                    <div className="adaptive-question-top">
  
                      <span>
                        CÂU {index + 1}
                      </span>
  
                      <small>
                        {question.question_type
                          === "meaning"
                          ? "Nhận diện nghĩa"
                          : question.question_type
                            === "hanzi"
                            ? "Nhớ chữ Hán"
                            : question.question_type
                              === "pinyin"
                              ? "Nhớ Pinyin"
                              : "Ôn lại lỗi sai"}
                      </small>
  
                    </div>
  
  
                    <h3>
                      {question.question}
                    </h3>
  
  
                    <div className="adaptive-options">
  
                      {question.options.map(
                        (
                          option,
                          optionIndex,
                        ) => {
                          let className =
                            "adaptive-option";
  
                          if (
                            selected
                            === option
                          ) {
                            className +=
                              " selected";
                          }
  
                          if (
                            questionResult
                            && option
                            === questionResult
                              .correct_answer
                          ) {
                            className +=
                              " correct";
                          }
  
                          if (
                            questionResult
                            && selected
                            === option
                            && !questionResult
                              .correct
                          ) {
                            className +=
                              " wrong";
                          }
  
                          return (
                            <button
                              type="button"
                              className={
                                className
                              }
                              key={
                                `${question.question_id}-${optionIndex}`
                              }
                              disabled={
                                Boolean(
                                  result,
                                )
                              }
                              onClick={() =>
                                handleSelect(
                                  question.question_id,
                                  option,
                                )
                              }
                            >
  
                              <span>
                                {String.fromCharCode(
                                  65
                                  + optionIndex,
                                )}
                              </span>
  
                              <strong>
                                {option}
                              </strong>
  
                            </button>
                          );
                        },
                      )}
  
                    </div>
  
  
                    {questionResult && (
                      <div
                        className={
                          questionResult.correct
                            ? "adaptive-feedback correct"
                            : "adaptive-feedback wrong"
                        }
                      >
  
                        <strong>
                          {questionResult.correct
                            ? "✓ Chính xác"
                            : "✕ Chưa chính xác"}
                        </strong>
  
                        {!questionResult.correct && (
                          <p>
                            Đáp án đúng:
                            {" "}
                            <b>
                              {
                                questionResult
                                  .correct_answer
                              }
                            </b>
                          </p>
                        )}
  
                        {questionResult
                          .explanation_vi
                          && (
                            <p>
                              💡
                              {" "}
                              {
                                questionResult
                                  .explanation_vi
                              }
                            </p>
                          )}
  
                      </div>
                    )}
  
                  </article>
                );
              },
            )}
  
          </section>
  
  
          {!result && (
            <section className="adaptive-submit-bar">
  
              <div>
                <small>
                  TIẾN ĐỘ PHIÊN ÔN
                </small>
  
                <strong>
                  {answeredCount}
                  /
                  {session.questions.length}
                  {" "}
                  câu đã trả lời
                </strong>
              </div>
  
              <button
                type="button"
                disabled={
                  submitting
                  || answeredCount
                  !== session.questions.length
                }
                onClick={
                  handleSubmit
                }
              >
                {submitting
                  ? "Đang chấm..."
                  : "Nộp phiên ôn"}
              </button>
  
            </section>
          )}
  
        </main>
  
      </div>
    );
  }
  