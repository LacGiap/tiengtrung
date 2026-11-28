import { useEffect, useState } from "react";
import {
  useNavigate,
  useParams,
} from "react-router-dom";

import { apiRequest } from "../services/api";
import "./VocabularyDetailModal.css";
import "./LessonCompletion.css";
import "./LessonListening.css";
import "./LessonPronunciation.css";
import "./VocabularyAI.css";
import "./LessonAITutor.css";


type Profile = {
  current_level: string | null;
};


type Lesson = {
  id: number;
  course_id: number;
  lesson_number: number;
  title: string;
  objective: string | null;
  estimated_minutes: number;
  is_published: boolean;
};


type Vocabulary = {
  id: number;
  lesson_id: number;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  word_type: string | null;
  example_hanzi: string | null;
  example_pinyin: string | null;
  example_meaning_vi: string | null;
  order_index: number;
};


type GrammarPoint = {
  id: number;
  lesson_id: number;
  title: string;
  structure: string | null;
  explanation_vi: string;
  example_hanzi: string | null;
  example_pinyin: string | null;
  example_meaning_vi: string | null;
  order_index: number;
};


type Exercise = {
  id: number;
  lesson_id: number;
  exercise_type: string;
  question: string;
  options: string[];
  order_index: number;
};


type ListeningExercise = {
  id: number;
  lesson_id: number;
  audio_text: string;
  audio_pinyin: string | null;
  audio_meaning: string | null;
  question: string;
  options: string[];
  order_index: number;
};


type ListeningResultItem = {
  listening_id: number;
  correct: boolean;
  correct_answer: string;
  audio_text: string;
  audio_pinyin: string | null;
  audio_meaning: string | null;
  explanation_vi: string | null;
};


type ListeningSubmitResult = {
  lesson_id: number;
  total_questions: number;
  correct_answers: number;
  score: number;
  latest_score: number;
  best_score: number;
  attempts: number;
  results: ListeningResultItem[];
};


type ListeningSavedResult = {
  lesson_id: number;
  latest_score: number | null;
  best_score: number | null;
  attempts: number;
};


type LessonProgress = {
  id: number;
  user_id: number;
  lesson_id: number;
  status: string;
  progress_percent: number;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
};


type QuizResultItem = {
  exercise_id: number;
  correct: boolean;
  correct_answer: string;
  explanation_vi: string | null;
};


type QuizResult = {
  total_questions: number;
  correct_answers: number;
  score: number;
  passed: boolean;
  results: QuizResultItem[];
};


type AIContextResponse = {
  answer: string;
};


type AITutorScopeStatus =
  | "in_lesson"
  | "related_basic"
  | "out_of_lesson";


type AITutorResponse = {
  lesson: {
    id: number;
    lesson_number: number;
    title: string;
  };
  scope: {
    mode: string;
    scope_status: AITutorScopeStatus;
  };
  answer: string;
  used_knowledge_tags: string[];
  suggested_follow_up: string | null;
};


type AITutorMessage = {
  role: "user" | "assistant";
  content: string;
  scope_status?: AITutorScopeStatus;
  knowledge_tags?: string[];
  suggested_follow_up?: string | null;
};


export default function LessonPage() {
  const { lessonId } = useParams();

  const navigate = useNavigate();


  const [lesson, setLesson] =
    useState<Lesson | null>(null);

  const [vocabularies, setVocabularies] =
    useState<Vocabulary[]>([]);

  const [grammarPoints, setGrammarPoints] =
    useState<GrammarPoint[]>([]);

  const [exercises, setExercises] =
    useState<Exercise[]>([]);

  const [listeningExercises, setListeningExercises] =
    useState<ListeningExercise[]>([]);

  const [listeningAnswers, setListeningAnswers] =
    useState<Record<number, string>>({});

  const [listeningResult, setListeningResult] =
    useState<ListeningSubmitResult | null>(null);

  const [savedListeningResult, setSavedListeningResult] =
    useState<ListeningSavedResult | null>(null);

  const [submittingListening, setSubmittingListening] =
    useState(false);

  const [listeningError, setListeningError] =
    useState("");

  const [answers, setAnswers] =
    useState<Record<number, string>>({});

  const [quizResult, setQuizResult] =
    useState<QuizResult | null>(null);

  const [progress, setProgress] =
    useState(0);

  const [loading, setLoading] =
    useState(true);

  const [submitting, setSubmitting] =
    useState(false);

  const [error, setError] =
    useState("");

  const [selectedWord, setSelectedWord] =
    useState<Vocabulary | null>(null);

  const [profile, setProfile] =
    useState<Profile | null>(null);

  const [aiQuestion, setAiQuestion] =
    useState("");

  const [aiAnswer, setAiAnswer] =
    useState("");

  const [askingAI, setAskingAI] =
    useState(false);

  const [aiError, setAiError] =
    useState("");

  const [tutorMessage, setTutorMessage] =
    useState("");

  const [tutorMessages, setTutorMessages] =
    useState<AITutorMessage[]>([]);

  const [askingTutor, setAskingTutor] =
    useState(false);

  const [tutorError, setTutorError] =
    useState("");

  const [speakingIndex, setSpeakingIndex] =
    useState<number | null>(null);

  const [spokenResults, setSpokenResults] =
    useState<Record<number, string>>({});

  const [speechScores, setSpeechScores] =
    useState<Record<number, number>>({});

  const [speechError, setSpeechError] =
    useState("");

  const [lessonCompleted, setLessonCompleted] =
    useState(false);

  const [showQuiz, setShowQuiz] =
    useState(true);


  // =========================================
  // LOAD BÀI HỌC
  // =========================================

  useEffect(() => {
    async function loadLesson() {
      if (!lessonId) {
        return;
      }

      try {
        setLoading(true);
        setError("");

        const [
          lessonData,
          vocabularyData,
          listeningData,
          listeningResultData,
          grammarData,
          exerciseData,
          progressData,
          profileData,
        ] = await Promise.all([
          apiRequest(
            `/learning/lessons/${lessonId}`
          ),

          apiRequest(
            `/learning/lessons/${lessonId}/vocabularies`
          ),

          apiRequest(
            `/learning/lessons/${lessonId}/listening`
          ),

          apiRequest(
            `/learning/lessons/${lessonId}/listening/result`
          ),

          apiRequest(
            `/learning/lessons/${lessonId}/grammar`
          ),

          apiRequest(
            `/learning/lessons/${lessonId}/exercises`
          ),

          apiRequest(
            "/learning/progress"
          ),

          apiRequest(
            "/profile/me"
          ),
        ]);


        setLesson(
          lessonData as Lesson
        );

        setVocabularies(
          vocabularyData as Vocabulary[]
        );

        setListeningExercises(
          listeningData as ListeningExercise[]
        );

        setSavedListeningResult(
          listeningResultData as ListeningSavedResult
        );

        setGrammarPoints(
          grammarData as GrammarPoint[]
        );

        setExercises(
          exerciseData as Exercise[]
        );

        setProfile(
          profileData as Profile
        );


        const currentProgress = (
          progressData as LessonProgress[]
        ).find(
          (item) =>
            item.lesson_id ===
            Number(lessonId)
        );


        // Nếu đã có tiến độ
        if (currentProgress) {
          const completed =
            currentProgress.status === "completed"
            || currentProgress.progress_percent >= 100;

          setProgress(
            completed
              ? 100
              : currentProgress.progress_percent
          );

          setLessonCompleted(
            completed
          );

          // Bài đã hoàn thành:
          // không ép người học làm Quiz lại mỗi lần mở bài.
          setShowQuiz(
            !completed
          );

          return;
        }


        // Lần đầu mở bài → 20%
        const startedProgress =
          await apiRequest(
            `/learning/lessons/${lessonId}/progress`,
            {
              method: "PUT",

              body: JSON.stringify({
                progress_percent: 20,
              }),
            }
          ) as LessonProgress;


        setProgress(
          startedProgress.progress_percent
        );

        setLessonCompleted(false);
        setShowQuiz(true);

      } catch (err) {
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError(
            "Không thể tải bài học."
          );
        }
      } finally {
        setLoading(false);
      }
    }


    loadLesson();

  }, [lessonId]);


  useEffect(() => {
    setTutorMessage("");
    setTutorMessages([]);
    setTutorError("");
    setAskingTutor(false);
  }, [lessonId]);


  // =========================================
  // LUYỆN NGHE
  // =========================================

  function handleSelectListeningAnswer(
    listeningId: number,
    answer: string
  ) {
    if (listeningResult) {
      return;
    }

    setListeningAnswers((previous) => ({
      ...previous,
      [listeningId]: answer,
    }));

    setListeningError("");
  }


  async function handleSubmitListening() {
    if (!lessonId) {
      return;
    }

    if (
      listeningExercises.length === 0
    ) {
      return;
    }

    if (
      Object.keys(listeningAnswers).length
      !== listeningExercises.length
    ) {
      setListeningError(
        "Bạn cần trả lời tất cả câu nghe trước khi kiểm tra."
      );
      return;
    }

    try {
      setSubmittingListening(true);
      setListeningError("");

      const result =
        await apiRequest(
          `/learning/lessons/${lessonId}/listening/submit`,
          {
            method: "POST",
            body: JSON.stringify({
              answers:
                listeningExercises.map(
                  (item) => ({
                    listening_id: item.id,
                    answer:
                      listeningAnswers[item.id],
                  })
                ),
            }),
          }
        ) as ListeningSubmitResult;

      setListeningResult(
        result
      );

      setSavedListeningResult({
        lesson_id:
          result.lesson_id,
        latest_score:
          result.latest_score,
        best_score:
          result.best_score,
        attempts:
          result.attempts,
      });

    } catch (err) {
      setListeningError(
        err instanceof Error
          ? err.message
          : "Không thể chấm phần luyện nghe."
      );
    } finally {
      setSubmittingListening(false);
    }
  }


  function handleRetryListening() {
    setListeningAnswers({});
    setListeningResult(null);
    setListeningError("");
  }


  function getListeningQuestionResult(
    listeningId: number
  ) {
    return listeningResult
      ?.results
      .find(
        (item) =>
          item.listening_id
          === listeningId
      );
  }


  // =========================================
  // CHỌN ĐÁP ÁN
  // =========================================

  function handleSelectAnswer(
    exerciseId: number,
    answer: string
  ) {
    // Đã chấm rồi thì không cho đổi
    if (quizResult) {
      return;
    }

    setAnswers((previous) => ({
      ...previous,
      [exerciseId]: answer,
    }));
  }


  // =========================================
  // NỘP BÀI
  // =========================================

  async function handleSubmitQuiz() {
    if (!lessonId) {
      return;
    }


    if (
      Object.keys(answers).length !==
      exercises.length
    ) {
      setError(
        "Bạn cần trả lời tất cả câu hỏi trước khi nộp bài."
      );

      return;
    }


    try {
      setSubmitting(true);
      setError("");


      const payload = {
        answers: exercises.map(
          (exercise) => ({
            exercise_id: exercise.id,
            answer:
              answers[exercise.id],
          })
        ),
      };


      const result =
        await apiRequest(
          `/learning/lessons/${lessonId}/quiz`,
          {
            method: "POST",

            body: JSON.stringify(
              payload
            ),
          }
        ) as QuizResult;


      setQuizResult(result);


      // Backend đã tự lưu completed = 100%.
      // Frontend cũng chốt trạng thái ngay.
      if (result.passed) {
        setProgress(100);
        setLessonCompleted(true);

        // Sau khi đạt, thu gọn Quiz.
        // Người học vẫn có thể bấm "Làm lại trắc nghiệm".
        setShowQuiz(false);
      }

    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(
          "Không thể chấm bài kiểm tra."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }


  // =========================================
  // LÀM LẠI
  // =========================================

  function handleRetryQuiz() {
    setAnswers({});
    setQuizResult(null);
    setError("");
    setShowQuiz(true);
  }


  // =========================================
  // TÌM KẾT QUẢ CỦA CÂU
  // =========================================

  function getQuestionResult(
    exerciseId: number
  ) {
    return quizResult?.results.find(
      (item) =>
        item.exercise_id === exerciseId
    );
  }


  function normalizeChineseText(
    value: string
  ) {
    return value
      .replace(
        /[\s，。！？、,.!?;；:："'“”‘’（）()]/g,
        ""
      )
      .trim();
  }


  function calculateTextMatch(
    expected: string,
    actual: string
  ) {
    const target =
      normalizeChineseText(expected);

    const spoken =
      normalizeChineseText(actual);

    if (!target || !spoken) {
      return 0;
    }

    if (target === spoken) {
      return 100;
    }

    const targetChars =
      Array.from(target);

    const spokenChars =
      Array.from(spoken);

    let matches = 0;
    const used =
      new Set<number>();

    targetChars.forEach(
      (character) => {
        const index =
          spokenChars.findIndex(
            (spokenCharacter, spokenIndex) =>
              spokenCharacter === character
              && !used.has(spokenIndex)
          );

        if (index >= 0) {
          matches += 1;
          used.add(index);
        }
      }
    );

    return Math.round(
      (
        matches
        / Math.max(
            targetChars.length,
            spokenChars.length
          )
      )
      * 100
    );
  }


  function startPronunciationPractice(
    index: number,
    expectedText: string
  ) {
    setSpeechError("");

    const SpeechRecognitionClass =
      (window as any)
        .SpeechRecognition
      || (window as any)
        .webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setSpeechError(
        "Trình duyệt hiện tại chưa hỗ trợ nhận diện giọng nói. Hãy thử Chrome hoặc Edge."
      );
      return;
    }

    const recognition =
      new SpeechRecognitionClass();

    recognition.lang = "zh-CN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setSpeakingIndex(index);

    recognition.onresult = (
      event: any
    ) => {
      const transcript =
        event.results?.[0]?.[0]
          ?.transcript
        || "";

      const score =
        calculateTextMatch(
          expectedText,
          transcript
        );

      setSpokenResults(
        (previous) => ({
          ...previous,
          [index]: transcript,
        })
      );

      setSpeechScores(
        (previous) => ({
          ...previous,
          [index]: score,
        })
      );
    };

    recognition.onerror = () => {
      setSpeechError(
        "Không nhận diện được giọng nói. Hãy nói lại rõ hơn và kiểm tra quyền micro."
      );
    };

    recognition.onend = () => {
      setSpeakingIndex(null);
    };

    recognition.start();
  }


  function openVocabularyAI(
    word: Vocabulary
  ) {
    setSelectedWord(word);
    setAiAnswer("");
    setAiError("");

    setAiQuestion(
      `Giải thích từ ${word.hanzi} (${word.pinyin}) cho mình: nghĩa, cách dùng và cho 3 ví dụ dễ nhớ.`
    );
  }


  async function askVocabularyAI() {
    if (
      !selectedWord
      || !lesson
      || !aiQuestion.trim()
    ) {
      return;
    }

    try {
      setAskingAI(true);
      setAiError("");
      setAiAnswer("");

      const result =
        await apiRequest(
          "/ai/context-explain",
          {
            method: "POST",
            body: JSON.stringify({
              question:
                aiQuestion.trim(),

              current_level:
                profile?.current_level
                || "HSK 1",

              lesson: {
                lesson_id:
                  lesson.id,

                lesson_number:
                  lesson.lesson_number,

                lesson_title:
                  lesson.title,

                lesson_objective:
                  lesson.objective,
              },

              vocabulary: {
                hanzi:
                  selectedWord.hanzi,

                pinyin:
                  selectedWord.pinyin,

                meaning_vi:
                  selectedWord.meaning_vi,

                word_type:
                  selectedWord.word_type,

                example_hanzi:
                  selectedWord.example_hanzi,

                example_pinyin:
                  selectedWord.example_pinyin,

                example_meaning_vi:
                  selectedWord.example_meaning_vi,
              },
            }),
          }
        ) as AIContextResponse;

      setAiAnswer(
        result.answer
      );

    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : "小语 AI chưa thể trả lời lúc này."
      );
    } finally {
      setAskingAI(false);
    }
  }


  function getTutorScopeLabel(
    scopeStatus: AITutorScopeStatus
  ) {
    if (scopeStatus === "in_lesson") {
      return "Trong bài";
    }

    if (scopeStatus === "related_basic") {
      return "Kiến thức nền liên quan";
    }

    return "Ngoài phạm vi bài";
  }


  async function askLessonTutor() {
    if (
      !lesson
      || !tutorMessage.trim()
      || askingTutor
    ) {
      return;
    }

    const userMessage =
      tutorMessage.trim();

    setTutorMessages(
      (previous) => [
        ...previous,
        {
          role: "user",
          content: userMessage,
        },
      ]
    );

    setTutorMessage("");
    setTutorError("");
    setAskingTutor(true);

    try {
      const result =
        await apiRequest(
          `/ai-tutor/lessons/${lesson.id}/chat`,
          {
            method: "POST",
            body: JSON.stringify({
              message: userMessage,
              current_level:
                profile?.current_level
                || "HSK1",
            }),
          }
        ) as AITutorResponse;

      setTutorMessages(
        (previous) => [
          ...previous,
          {
            role: "assistant",
            content: result.answer,
            scope_status:
              result.scope.scope_status,
            knowledge_tags:
              result.used_knowledge_tags,
            suggested_follow_up:
              result.suggested_follow_up,
          },
        ]
      );

    } catch (err) {
      setTutorError(
        err instanceof Error
          ? err.message
          : "小语 AI chưa thể trả lời lúc này."
      );
    } finally {
      setAskingTutor(false);
    }
  }


  function handleTutorKeyDown(
    event:
      React.KeyboardEvent<HTMLTextAreaElement>
  ) {
    if (
      event.key === "Enter"
      && !event.shiftKey
    ) {
      event.preventDefault();

      if (
        tutorMessage.trim()
        && !askingTutor
      ) {
        void askLessonTutor();
      }
    }
  }


  function speakChinese(
    text: string
  ) {
    if (!("speechSynthesis" in window)) {
      return;
    }

    window.speechSynthesis.cancel();

    const utterance =
      new SpeechSynthesisUtterance(text);

    utterance.lang = "zh-CN";
    utterance.rate = 0.82;

    window.speechSynthesis.speak(
      utterance
    );
  }


  useEffect(() => {
    if (!selectedWord) {
      return;
    }

    function handleKeyDown(
      event: KeyboardEvent
    ) {
      if (event.key === "Escape") {
        setSelectedWord(null);
      }
    }

    window.addEventListener(
      "keydown",
      handleKeyDown
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [selectedWord]);


  if (loading) {
    return (
      <div className="lesson-loading">
        Đang tải bài học...
      </div>
    );
  }


  if (error && !lesson) {
    return (
      <div className="lesson-loading">
        {error}
      </div>
    );
  }


  if (!lesson) {
    return null;
  }


  return (
    <div className="lesson-page">

      {/* ================= HEADER ================= */}

      <header className="lesson-header">

        <button
          onClick={() =>
            navigate("/dashboard")
          }
        >
          ← Quay lại
        </button>


        <div>

          <span>
            HSK 1 • Bài{" "}
            {lesson.lesson_number}
          </span>


          <h1>
            {lesson.title}
          </h1>


          <p>
            {lesson.objective}
          </p>


          <div className="lesson-progress-area">

            <div className="lesson-progress-info">

              <span>
                Tiến độ bài học
              </span>

              <strong>
                {progress}%
              </strong>

            </div>


            <div className="lesson-progress-track">

              <div
                className="lesson-progress-value"
                style={{
                  width: `${progress}%`,
                }}
              />

            </div>

          </div>

        </div>


        <div className="lesson-time">
          ⏱ {lesson.estimated_minutes} phút
        </div>

      </header>


      <main className="lesson-container">

        {/* ================= TỪ VỰNG ================= */}

        <section className="lesson-section">

          <div className="lesson-section-title">

            <span>01</span>

            <div>
              <h2>Từ vựng</h2>

              <p>
                Học từ mới, Pinyin, nghĩa và ví dụ.
              </p>
            </div>

          </div>


          <div className="vocabulary-grid">

            {vocabularies.map(
              (word) => (

                <article
                  className="vocabulary-card vocabulary-card-clickable"
                  key={word.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedWord(word);
                    setAiQuestion("");
                    setAiAnswer("");
                    setAiError("");
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter"
                      || event.key === " "
                    ) {
                      event.preventDefault();
                      setSelectedWord(word);
                      setAiQuestion("");
                      setAiAnswer("");
                      setAiError("");
                    }
                  }}
                >

                  <div className="vocabulary-top">

                    <strong>
                      {word.hanzi}
                    </strong>

                    {word.word_type && (
                      <span>
                        {word.word_type}
                      </span>
                    )}

                  </div>


                  <div className="pinyin">
                    {word.pinyin}
                  </div>


                  <div className="meaning">
                    {word.meaning_vi}
                  </div>

                  <div className="vocabulary-open-hint">
                    Xem chi tiết →
                  </div>


                  {word.example_hanzi && (

                    <div className="word-example">

                      <b>
                        {word.example_hanzi}
                      </b>

                      {word.example_pinyin && (
                        <span>
                          {word.example_pinyin}
                        </span>
                      )}

                      {word.example_meaning_vi && (
                        <small>
                          {
                            word.example_meaning_vi
                          }
                        </small>
                      )}

                    </div>

                  )}

                </article>

              )
            )}

          </div>

        </section>


        {/* ================= PHÁT ÂM ================= */}

        <section className="lesson-section pronunciation-section">

          <div className="lesson-section-title">

            <span>02</span>

            <div>
              <h2>
                🗣 Phát âm
              </h2>

              <p>
                Nghe mẫu từng câu chính rồi nói lại.
                Hệ thống sẽ hiển thị câu máy nghe được
                và mức khớp với câu mẫu.
              </p>
            </div>

          </div>


          {speechError && (
            <div className="pronunciation-error">
              {speechError}
            </div>
          )}


          <div className="pronunciation-list">

            {vocabularies
              .filter(
                (word) =>
                  Boolean(
                    word.example_hanzi
                  )
              )
              .slice(0, 3)
              .map(
                (word, index) => {

                  const expectedText =
                    word.example_hanzi
                    || word.hanzi;

                  const spokenText =
                    spokenResults[index];

                  const score =
                    speechScores[index];

                  return (

                    <article
                      className="pronunciation-card"
                      key={`speech-${word.id}`}
                    >

                      <div className="pronunciation-card-top">

                        <div>
                          <span>
                            CÂU {index + 1}
                          </span>

                          <h3>
                            {expectedText}
                          </h3>

                          {word.example_pinyin && (
                            <p className="pronunciation-pinyin">
                              {word.example_pinyin}
                            </p>
                          )}

                          {word.example_meaning_vi && (
                            <p className="pronunciation-meaning">
                              {word.example_meaning_vi}
                            </p>
                          )}
                        </div>


                        <button
                          type="button"
                          className="pronunciation-listen"
                          onClick={() =>
                            speakChinese(
                              expectedText
                            )
                          }
                        >
                          🔊 Nghe mẫu
                        </button>

                      </div>


                      <div className="pronunciation-actions">

                        <button
                          type="button"
                          className={
                            speakingIndex === index
                              ? "pronunciation-speak active"
                              : "pronunciation-speak"
                          }
                          disabled={
                            speakingIndex !== null
                            && speakingIndex !== index
                          }
                          onClick={() =>
                            startPronunciationPractice(
                              index,
                              expectedText
                            )
                          }
                        >
                          {speakingIndex === index
                            ? "🎙️ Đang nghe..."
                            : spokenText
                              ? "🎙️ Nói lại"
                              : "🎙️ Bắt đầu nói"}
                        </button>

                        <span>
                          Hãy đọc cả câu, không cần đọc Pinyin.
                        </span>

                      </div>


                      {spokenText && (

                        <div className="pronunciation-result">

                          <div className="pronunciation-detected">
                            <small>
                              Máy nghe được
                            </small>

                            <strong>
                              {spokenText}
                            </strong>
                          </div>


                          <div className="pronunciation-score">

                            <small>
                              Mức khớp câu
                            </small>

                            <strong>
                              {score}%
                            </strong>

                          </div>


                          <div className="pronunciation-note">

                            {score >= 90
                              ? "✓ Câu nhận diện rất sát mẫu."
                              : score >= 70
                                ? "Khá tốt. Thử nói chậm và rõ hơn để tăng độ khớp."
                                : "Hãy nghe mẫu lại, chia câu thành cụm ngắn rồi nói lại."}

                          </div>

                        </div>

                      )}

                    </article>

                  );
                }
              )}

          </div>


          <div className="pronunciation-disclaimer">
            💡 “Mức khớp câu” dựa trên văn bản mà trình duyệt nhận diện được,
            không phải điểm thanh điệu chuyên sâu.
          </div>

        </section>


        {/* ================= LUYỆN NGHE ================= */}

        {listeningExercises.length > 0 && (

          <section className="lesson-section listening-section">

            <div className="lesson-section-title">

              <span>03</span>

              <div>
                <h2>
                  🎧 Luyện nghe
                </h2>

                <p>
                  Nghe câu tiếng Trung, chọn đáp án phù hợp
                  rồi kiểm tra kết quả.
                </p>
              </div>

            </div>


            <div className="listening-summary">

              <div>
                <small>
                  Điểm tốt nhất
                </small>

                <strong>
                  {savedListeningResult
                    ?.best_score
                    ?? "—"}
                  {savedListeningResult
                    ?.best_score
                    !== null
                    && savedListeningResult
                      ?.best_score
                      !== undefined
                    ? "%"
                    : ""}
                </strong>
              </div>


              <div>
                <small>
                  Số lần luyện
                </small>

                <strong>
                  {savedListeningResult
                    ?.attempts
                    ?? 0}
                </strong>
              </div>


              <p>
                Phần nghe dùng để theo dõi kỹ năng của bạn.
                Điểm nghe không làm mất trạng thái
                hoàn thành bài học.
              </p>

            </div>


            <div className="listening-list">

              {listeningExercises.map(
                (exercise, index) => {

                  const result =
                    getListeningQuestionResult(
                      exercise.id
                    );

                  const selected =
                    listeningAnswers[
                      exercise.id
                    ];

                  return (

                    <article
                      className="listening-card"
                      key={exercise.id}
                    >

                      <div className="listening-card-top">

                        <div>
                          <span>
                            CÂU NGHE {index + 1}
                          </span>

                          <h3>
                            {exercise.question}
                          </h3>
                        </div>


                        <button
                          type="button"
                          className="listening-play-button"
                          onClick={() =>
                            speakChinese(
                              exercise.audio_text
                            )
                          }
                        >
                          🔊 Nghe câu
                        </button>

                      </div>


                      <div className="listening-hint">
                        Nghe kỹ trước khi chọn đáp án.
                        Nội dung câu sẽ chỉ hiện sau khi chấm.
                      </div>


                      <div className="listening-options">

                        {exercise.options.map(
                          (option, optionIndex) => {

                            let className =
                              "listening-option";

                            if (
                              selected === option
                            ) {
                              className +=
                                " selected";
                            }

                            if (
                              result
                              && option
                              === result.correct_answer
                            ) {
                              className +=
                                " correct";
                            }

                            if (
                              result
                              && selected === option
                              && !result.correct
                            ) {
                              className +=
                                " wrong";
                            }

                            return (
                              <button
                                type="button"
                                key={`${exercise.id}-${optionIndex}`}
                                className={
                                  className
                                }
                                onClick={() =>
                                  handleSelectListeningAnswer(
                                    exercise.id,
                                    option
                                  )
                                }
                              >
                                <span>
                                  {String.fromCharCode(
                                    65 + optionIndex
                                  )}
                                </span>

                                <strong>
                                  {option}
                                </strong>
                              </button>
                            );
                          }
                        )}

                      </div>


                      {result && (

                        <div
                          className={
                            result.correct
                              ? "listening-feedback correct"
                              : "listening-feedback wrong"
                          }
                        >

                          <strong>
                            {result.correct
                              ? "✓ Chính xác"
                              : "✕ Chưa chính xác"}
                          </strong>


                          {!result.correct && (
                            <p>
                              Đáp án đúng:
                              {" "}
                              <b>
                                {result.correct_answer}
                              </b>
                            </p>
                          )}


                          <div className="listening-transcript">

                            <small>
                              Nội dung vừa nghe
                            </small>

                            <div className="listening-transcript-top">

                              <div>
                                <h4>
                                  {result.audio_text}
                                </h4>

                                {result.audio_pinyin && (
                                  <p className="listening-pinyin">
                                    {result.audio_pinyin}
                                  </p>
                                )}

                                {result.audio_meaning && (
                                  <p className="listening-meaning">
                                    {result.audio_meaning}
                                  </p>
                                )}
                              </div>


                              <button
                                type="button"
                                onClick={() =>
                                  speakChinese(
                                    result.audio_text
                                  )
                                }
                              >
                                🔊
                              </button>

                            </div>

                          </div>


                          {result.explanation_vi && (
                            <p className="listening-explanation">
                              💡
                              {" "}
                              {result.explanation_vi}
                            </p>
                          )}

                        </div>

                      )}

                    </article>

                  );
                }
              )}

            </div>


            {listeningError && (
              <div className="listening-error">
                {listeningError}
              </div>
            )}


            {!listeningResult ? (

              <button
                type="button"
                className="listening-submit"
                onClick={
                  handleSubmitListening
                }
                disabled={
                  submittingListening
                  || Object.keys(
                    listeningAnswers
                  ).length
                  !== listeningExercises.length
                }
              >
                {submittingListening
                  ? "Đang chấm phần nghe..."
                  : `Kiểm tra bài nghe (${Object.keys(listeningAnswers).length}/${listeningExercises.length})`}
              </button>

            ) : (

              <div className="listening-result-box">

                <div>
                  <small>
                    KẾT QUẢ PHẦN NGHE
                  </small>

                  <strong>
                    {listeningResult.score}%
                  </strong>

                  <span>
                    {listeningResult.correct_answers}
                    /
                    {listeningResult.total_questions}
                    {" "}
                    câu đúng
                  </span>
                </div>


                <div>
                  <p>
                    Điểm tốt nhất:
                    {" "}
                    <strong>
                      {listeningResult.best_score}%
                    </strong>
                  </p>

                  <button
                    type="button"
                    onClick={
                      handleRetryListening
                    }
                  >
                    ↻ Luyện lại phần nghe
                  </button>
                </div>

              </div>

            )}

          </section>

        )}


        {/* ================= NGỮ PHÁP ================= */}

        <section className="lesson-section">

          <div className="lesson-section-title">

            <span>04</span>

            <div>
              <h2>Ngữ pháp</h2>

              <p>
                Các cấu trúc quan trọng
                trong bài.
              </p>
            </div>

          </div>


          <div className="grammar-list">

            {grammarPoints.map(
              (grammar) => (

                <article
                  className="grammar-card"
                  key={grammar.id}
                >

                  <h3>
                    {grammar.title}
                  </h3>


                  {grammar.structure && (

                    <div className="grammar-structure">
                      {grammar.structure}
                    </div>

                  )}


                  <p>
                    {grammar.explanation_vi}
                  </p>


                  {grammar.example_hanzi && (

                    <div className="grammar-example">

                      <strong>
                        {grammar.example_hanzi}
                      </strong>

                      {grammar.example_pinyin && (
                        <span>
                          {grammar.example_pinyin}
                        </span>
                      )}

                      {grammar.example_meaning_vi && (
                        <small>
                          {
                            grammar.example_meaning_vi
                          }
                        </small>
                      )}

                    </div>

                  )}

                </article>

              )
            )}

          </div>

        </section>


        {/* ================= AI TUTOR THEO BÀI ================= */}

        <section className="lesson-section lesson-ai-tutor-section">

          <div className="lesson-section-title">

            <span>05</span>

            <div>
              <h2>
                🤖 小语 AI Tutor
              </h2>

              <p>
                Hỏi về nội dung Bài {lesson.lesson_number}.
                AI sẽ ưu tiên kiến thức của bài đang học
                và báo rõ khi câu hỏi nằm ngoài phạm vi.
              </p>
            </div>

          </div>


          <div className="lesson-ai-tutor-card">

            <div className="lesson-ai-tutor-top">

              <div>
                <small>
                  ĐANG THEO NGỮ CẢNH
                </small>

                <strong>
                  Bài {lesson.lesson_number}: {lesson.title}
                </strong>
              </div>

              <span className="lesson-ai-tutor-scope">
                Lesson scoped
              </span>

            </div>


            <div className="lesson-ai-tutor-messages">

              {tutorMessages.length === 0 && (
                <div className="lesson-ai-tutor-welcome">
                  <strong>
                    你好！Mình là 小语 👋
                  </strong>

                  <p>
                    Cậu có thể hỏi về từ vựng,
                    ngữ pháp hoặc cách dùng câu trong
                    Bài {lesson.lesson_number}.
                  </p>

                  <button
                    type="button"
                    onClick={() =>
                      setTutorMessage(
                        `Tóm tắt những kiến thức quan trọng của Bài ${lesson.lesson_number} cho mình.`
                      )
                    }
                  >
                    ✨ Gợi ý câu hỏi
                  </button>
                </div>
              )}


              {tutorMessages.map(
                (message, index) => (
                  <div
                    className={
                      message.role === "user"
                        ? "lesson-ai-message user"
                        : "lesson-ai-message assistant"
                    }
                    key={`tutor-message-${index}`}
                  >

                    <div className="lesson-ai-message-head">
                      <strong>
                        {message.role === "user"
                          ? "Bạn"
                          : "小语"}
                      </strong>

                      {message.scope_status && (
                        <span
                          className={
                            `lesson-ai-scope-badge ${message.scope_status}`
                          }
                        >
                          {getTutorScopeLabel(
                            message.scope_status
                          )}
                        </span>
                      )}
                    </div>


                    <p className="lesson-ai-message-content">
                      {message.content}
                    </p>


                    {message.knowledge_tags
                      && message.knowledge_tags.length > 0
                      && (
                        <div className="lesson-ai-tags">
                          {message.knowledge_tags.map(
                            (tag) => (
                              <span key={tag}>
                                {tag}
                              </span>
                            )
                          )}
                        </div>
                      )}


                    {message.suggested_follow_up && (
                      <button
                        type="button"
                        className="lesson-ai-follow-up"
                        onClick={() =>
                          setTutorMessage(
                            message.suggested_follow_up
                            || ""
                          )
                        }
                      >
                        💡 {message.suggested_follow_up}
                      </button>
                    )}

                  </div>
                )
              )}


              {askingTutor && (
                <div className="lesson-ai-message assistant thinking">
                  <div className="lesson-ai-message-head">
                    <strong>
                      小语
                    </strong>
                  </div>

                  <p>
                    Đang xem lại nội dung
                    Bài {lesson.lesson_number}...
                  </p>
                </div>
              )}

            </div>


            {tutorError && (
              <div className="lesson-ai-tutor-error">
                {tutorError}
              </div>
            )}


            <div className="lesson-ai-tutor-input">

              <textarea
                rows={3}
                value={tutorMessage}
                onChange={(event) =>
                  setTutorMessage(
                    event.target.value
                  )
                }
                onKeyDown={
                  handleTutorKeyDown
                }
                placeholder={
                  `Hỏi 小语 về Bài ${lesson.lesson_number}...`
                }
              />

              <div className="lesson-ai-tutor-input-bottom">
                <small>
                  Enter để gửi • Shift + Enter để xuống dòng
                </small>

                <button
                  type="button"
                  onClick={() =>
                    void askLessonTutor()
                  }
                  disabled={
                    askingTutor
                    || !tutorMessage.trim()
                  }
                >
                  {askingTutor
                    ? "Đang trả lời..."
                    : "Gửi →"}
                </button>
              </div>

            </div>

          </div>

        </section>


        {/* ================= KIỂM TRA ================= */}

        {lessonCompleted && !showQuiz ? (

          <section className="lesson-completed-card">

            <div className="lesson-completed-icon">
              ✓
            </div>

            <div className="lesson-completed-copy">

              <span>
                BÀI HỌC ĐÃ HOÀN THÀNH
              </span>

              <h2>
                Bạn đã vượt qua trắc nghiệm cuối bài
              </h2>

              <p>
                Trạng thái hoàn thành đã được lưu.
                Bạn có thể xem lại nội dung bất cứ lúc nào
                mà không cần làm lại trắc nghiệm.
              </p>

              {quizResult?.passed && (
                <div className="lesson-completed-score">
                  Điểm lần vừa rồi:
                  {" "}
                  <strong>
                    {quizResult.score}%
                  </strong>
                </div>
              )}

            </div>


            <div className="lesson-completed-actions">

              <button
                type="button"
                className="lesson-completed-retry"
                onClick={handleRetryQuiz}
              >
                ↻ Làm lại trắc nghiệm
              </button>

              <button
                type="button"
                className="lesson-completed-dashboard"
                onClick={() =>
                  navigate(
                    "/dashboard"
                  )
                }
              >
                Về lộ trình →
              </button>

            </div>

          </section>

        ) : (

        <section className="lesson-section quiz-section">

          <div className="lesson-section-title">

            <span>06</span>

            <div>

              <h2>
                Kiểm tra cuối bài
              </h2>

              <p>
                Đạt từ 80% để hoàn thành
                bài học và mở khóa bài tiếp theo.
              </p>

            </div>

          </div>


          <div className="quiz-list">

            {exercises.map(
              (exercise, index) => {

                const result =
                  getQuestionResult(
                    exercise.id
                  );


                return (

                  <article
                    className="quiz-question-card"
                    key={exercise.id}
                  >

                    <div className="quiz-question-number">
                      Câu {index + 1}
                    </div>


                    <h3>
                      {exercise.question}
                    </h3>


                    <div className="quiz-options">

                      {exercise.options.map(
                        (option) => {

                          const selected =
                            answers[
                              exercise.id
                            ] === option;


                          const correct =
                            result &&
                            option ===
                              result.correct_answer;


                          const wrongSelected =
                            result &&
                            selected &&
                            !result.correct;


                          let className =
                            "quiz-option";


                          if (selected) {
                            className +=
                              " selected";
                          }


                          if (correct) {
                            className +=
                              " correct";
                          }


                          if (wrongSelected) {
                            className +=
                              " wrong";
                          }


                          return (

                            <button
                              type="button"
                              className={
                                className
                              }
                              key={option}
                              onClick={() =>
                                handleSelectAnswer(
                                  exercise.id,
                                  option
                                )
                              }
                            >

                              <span className="option-circle">
                                {selected
                                  ? "●"
                                  : "○"}
                              </span>

                              <span>
                                {option}
                              </span>

                            </button>

                          );
                        }
                      )}

                    </div>


                    {result && (

                      <div
                        className={
                          result.correct
                            ? "question-feedback correct"
                            : "question-feedback wrong"
                        }
                      >

                        <strong>
                          {result.correct
                            ? "✓ Chính xác"
                            : "✕ Chưa chính xác"}
                        </strong>


                        {!result.correct && (
                          <p>
                            Đáp án đúng:{" "}
                            <b>
                              {
                                result.correct_answer
                              }
                            </b>
                          </p>
                        )}


                        {result.explanation_vi && (
                          <p>
                            {
                              result.explanation_vi
                            }
                          </p>
                        )}

                      </div>

                    )}

                  </article>

                );
              }
            )}

          </div>


          {/* ERROR */}

          {error && (

            <div className="quiz-error">
              {error}
            </div>

          )}


          {/* RESULT */}

          {quizResult && (

            <div
              className={
                quizResult.passed
                  ? "quiz-result passed"
                  : "quiz-result failed"
              }
            >

              <div className="quiz-score">

                <strong>
                  {quizResult.score}%
                </strong>

                <span>
                  {
                    quizResult.correct_answers
                  }
                  /
                  {
                    quizResult.total_questions
                  }
                  {" "}câu đúng
                </span>

              </div>


              <div>

                <h2>
                  {quizResult.passed
                    ? "🎉 Bạn đã hoàn thành bài học!"
                    : lessonCompleted
                      ? "Lần làm lại này chưa đạt 80%"
                      : "Chưa đạt yêu cầu"}
                </h2>


                <p>
                  {quizResult.passed
                    ? "Bạn đã đạt từ 80%. Trạng thái hoàn thành đã được lưu."
                    : lessonCompleted
                      ? "Không sao, bài học vẫn được giữ trạng thái Đã hoàn thành. Bạn có thể thử lại nếu muốn."
                      : "Bạn cần đạt ít nhất 80%. Hãy xem lại những câu sai và thử lại."}
                </p>

              </div>

            </div>

          )}


          {/* BUTTONS */}

          <div className="quiz-actions">

            {!quizResult && (

              <button
                className="quiz-submit-button"
                onClick={
                  handleSubmitQuiz
                }
                disabled={submitting}
              >

                {submitting
                  ? "Đang chấm bài..."
                  : `Nộp bài (${Object.keys(answers).length}/${exercises.length})`}

              </button>

            )}


            {quizResult &&
              !quizResult.passed && (

                <button
                  className="quiz-retry-button"
                  onClick={
                    handleRetryQuiz
                  }
                >
                  ↻ Làm lại
                </button>

              )}


            {quizResult?.passed && (

              <button
                className="quiz-submit-button"
                onClick={() =>
                  navigate(
                    "/dashboard"
                  )
                }
              >
                Về lộ trình →
              </button>

            )}

          </div>

        </section>

        )}


      </main>


      {selectedWord && (

        <div
          className="vocab-modal-overlay"
          role="presentation"
          onMouseDown={() =>
            setSelectedWord(null)
          }
        >

          <section
            className="vocab-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết từ ${selectedWord.hanzi}`}
            onMouseDown={(event) =>
              event.stopPropagation()
            }
          >

            <button
              type="button"
              className="vocab-modal-close"
              aria-label="Đóng"
              onClick={() =>
                setSelectedWord(null)
              }
            >
              ×
            </button>


            <div className="vocab-modal-header">

              <div className="vocab-modal-hanzi">
                {selectedWord.hanzi}
              </div>

              <button
                type="button"
                className="vocab-modal-speak"
                onClick={() =>
                  speakChinese(
                    selectedWord.hanzi
                  )
                }
              >
                🔊 Nghe phát âm
              </button>

            </div>


            <div className="vocab-modal-pinyin">
              {selectedWord.pinyin}
            </div>


            <div className="vocab-modal-meaning">
              {selectedWord.meaning_vi}
            </div>


            {selectedWord.word_type && (
              <div className="vocab-modal-word-type">
                {selectedWord.word_type}
              </div>
            )}


            {selectedWord.example_hanzi && (

              <div className="vocab-modal-example">

                <span>
                  Ví dụ
                </span>

                <strong>
                  {selectedWord.example_hanzi}
                </strong>

                {selectedWord.example_pinyin && (
                  <p className="vocab-modal-example-pinyin">
                    {selectedWord.example_pinyin}
                  </p>
                )}

                {selectedWord.example_meaning_vi && (
                  <p className="vocab-modal-example-meaning">
                    {selectedWord.example_meaning_vi}
                  </p>
                )}


                <button
                  type="button"
                  className="vocab-modal-example-speak"
                  onClick={() =>
                    speakChinese(
                      selectedWord.example_hanzi
                      || selectedWord.hanzi
                    )
                  }
                >
                  🔊 Nghe câu ví dụ
                </button>

              </div>

            )}


            <div className="vocab-ai-area">

              <div className="vocab-ai-heading">

                <div>
                  <span>
                    小语 AI
                  </span>

                  <strong>
                    Hỏi AI về từ này
                  </strong>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    openVocabularyAI(
                      selectedWord
                    )
                  }
                >
                  ✨ Gợi ý câu hỏi
                </button>

              </div>


              <textarea
                value={aiQuestion}
                onChange={(event) =>
                  setAiQuestion(
                    event.target.value
                  )
                }
                placeholder={
                  `Ví dụ: Từ ${selectedWord.hanzi} dùng thế nào?`
                }
                rows={3}
              />


              <button
                type="button"
                className="vocab-ai-ask"
                disabled={
                  askingAI
                  || !aiQuestion.trim()
                }
                onClick={
                  askVocabularyAI
                }
              >
                {askingAI
                  ? "小语 đang suy nghĩ..."
                  : "🤖 Hỏi 小语 AI"}
              </button>


              {aiError && (
                <div className="vocab-ai-error">
                  {aiError}
                </div>
              )}


              {aiAnswer && (
                <div className="vocab-ai-answer">

                  <div className="vocab-ai-answer-title">
                    <span>
                      小语
                    </span>

                    <strong>
                      Giải thích theo Bài {lesson?.lesson_number}
                    </strong>
                  </div>

                  <p>
                    {aiAnswer}
                  </p>

                </div>
              )}

            </div>


            <div className="vocab-modal-footer">
              💡 AI đã nhận ngữ cảnh bài học và từ đang xem,
              nên bạn không cần nhập lại Pinyin hay nghĩa.
            </div>

          </section>

        </div>

      )}

    </div>
  );
}