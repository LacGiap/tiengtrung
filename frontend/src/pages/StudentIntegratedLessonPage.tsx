import { useEffect, useRef, useState } from "react";
import { lessonStageEvent, reactToPractice, type KoalaLessonStage, type LessonStageKind } from "../components/koalaLesson";
import { getHsk1VideoByLessonNumber, getYouTubeEmbedUrl } from "../utils/hsk1VideoLessons";
import { isHskCourse } from "../utils/courseCovers";
import koalaBook from "../assets/koala/book.webp";
import koalaWin from "../assets/koala/celebrate.webp";
import StudentLessonDialogue from "./StudentLessonDialogue";
import InteractiveExerciseCard from "../components/InteractiveExerciseCard";
import { speakChineseAudio, stopChineseAudio } from "../utils/chineseTts";
import StudentVocabularyHimi from "./StudentVocabularyHimi";
import LessonTutor from "./StudentLessonTutorPage";
import KoalaResultReview from "../components/KoalaResultReview";
import { assessReading, normalizePracticeText, type PracticeFeedback } from "./lessonPracticeFeedback";
import StudentWritingPractice from "./StudentWritingPractice";
import LessonSkillTestPanel from "../components/LessonSkillTestPanel";
import "./StudentJourney.css";
import "./StudentIntegratedLesson.css";
import "./StudentVocabularyHimi.css";
import {
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";

import { apiRequest, ApiError } from "../services/api";
import "./VocabularyDetailModal.css";
import "./LessonCompletion.css";
import "./LessonListening.css";
import "./LessonPronunciation.css";
import "./VocabularyAI.css";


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

type CourseSummary = { id: number; code: string; title: string; is_active: boolean };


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
  stage_key?: string | null;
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


type TextbookLine = { id:number; speaker:string|null; hanzi:string; pinyin:string|null; meaning_vi:string|null };
type TextbookSection = { id:number; title:string|null; section_type:string; image_url?:string|null; lines:TextbookLine[] };
type HSK1BookContent = {
  active:boolean;
  version_id?:number;
  source?:string;
  pdf_page_range?:number[];
  incomplete_parts?:Array<{title?:string;source_pdf_page?:number}>;
  vocabulary_count?:number;
  proper_noun_count?:number;
  grammar_examples_need_review?:string[];
  lesson?:Lesson;
  vocabularies?:Vocabulary[];
  grammar?:GrammarPoint[];
  sections?:TextbookSection[];
  legacy_practice_warning?:string;
};
type GuidedStage = {kind: LessonStageKind; label: string; index: number};

export default function StudentIntegratedLessonPage() {
  const { lessonId } = useParams();

  const navigate = useNavigate();
  const location = useLocation();


  const [lesson, setLesson] =
    useState<Lesson | null>(null);

  const [lessonCourse, setLessonCourse] = useState<CourseSummary | null>(null);
  const isHsk1 = lessonCourse?.code === "HSK1_ED_2026";
  const isHsk = isHskCourse(lessonCourse);
  const returnState = location.state as { returnTo?: unknown } | null;
  const safeReturnTo = returnState?.returnTo === "/dashboard#cla-topics" || returnState?.returnTo === "/library"
    ? returnState.returnTo : null;
  const backTo = safeReturnTo ?? (isHsk ? "/roadmap" : "/library");
  const backLabel = backTo.startsWith("/dashboard") ? "Về chủ đề" : isHsk ? "Về lộ trình" : "Về thư viện";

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

  const [speakingIndex, setSpeakingIndex] =
    useState<number | null>(null);

  const [spokenResults, setSpokenResults] =
    useState<Record<number, string>>({});


  const [speechError, setSpeechError] =
    useState("");

  const [lessonCompleted, setLessonCompleted] =
    useState(false);

  const [showQuiz, setShowQuiz] =
    useState(true);


  const [guidedKey, setGuidedKey] = useState("intro");
  const cancelRecording = useRef<(() => void) | null>(null);
  useEffect(() => {
    setSpeakingIndex(null);
    return () => { cancelRecording.current?.(); cancelRecording.current = null; };
  }, [guidedKey, lessonId]);
  const [positionError, setPositionError] = useState("");
  const positionWrites = useRef(Promise.resolve());
  const [tutorRevision, setTutorRevision] = useState(0);
  const [practiceFeedback, setPracticeFeedback] = useState<PracticeFeedback | null>(null);
  const [savingProgress, setSavingProgress] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [textbookSections, setTextbookSections] = useState<TextbookSection[]>([]);
  const [sectionError, setSectionError] = useState("");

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
        setLessonCourse(null);

        // Quyền truy cập do backend kiểm tra theo lesson.course_id:
        // Student chỉ mở được bài xuất bản thuộc khóa đã kích hoạt.
        // Không giới hạn cứng vào HSK 1 vì thư viện có 6 khóa chuyên đề.
        let lessonData: Lesson;
        try {
          lessonData = await apiRequest(`/learning/lessons/${lessonId}`) as Lesson;
        } catch (lessonError) {
          if (lessonError instanceof ApiError && lessonError.status === 404) {
            throw new Error("Bài chưa được xuất bản hoặc khóa học chưa được kích hoạt. Hãy kiểm tra trạng thái trong Thư viện khóa học.");
          }
          throw lessonError;
        }

        const [
          coursesData,
          vocabularyData,
          listeningData,
          listeningResultData,
          grammarData,
          exerciseData,
          progressData,
          profileData,
          bookContentData,
        ] = await Promise.all([
          apiRequest("/learning/courses"),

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
          apiRequest(`/learning/lessons/${lessonId}/book-content`),
        ]);


        const activeBook = bookContentData as HSK1BookContent;
        setLesson(activeBook.active && activeBook.lesson ? activeBook.lesson : lessonData);
        setLessonCourse((coursesData as CourseSummary[]).find(course => course.id === lessonData.course_id) || null);

        setVocabularies(
          activeBook.active && activeBook.vocabularies ? activeBook.vocabularies : vocabularyData as Vocabulary[]
        );

        setListeningExercises(
          listeningData as ListeningExercise[]
        );

        setSavedListeningResult(
          listeningResultData as ListeningSavedResult
        );

        setGrammarPoints(
          activeBook.active && activeBook.grammar ? activeBook.grammar : grammarData as GrammarPoint[]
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
          setGuidedKey(currentProgress.stage_key || "intro");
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


        // Chỉ hiển thị 0% nếu chưa có bản ghi; không tự PUT lúc mở trang.
        // Tránh UniqueViolation khi hai request cùng vào bài lần đầu.
        // Kết quả Quiz vẫn ghi 100% thông qua API backend đã có.
        setProgress(0);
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
    let live = true;
    setPracticeFeedback(null);
    setProgressError("");
    setTextbookSections([]);
    setSectionError("");
    if (!lessonId) return;
    apiRequest(`/learning/lessons/${lessonId}/book-content`)
      .then(async data => {
        const book = data as HSK1BookContent;
        if (book.active && book.sections) return book.sections;
        return await apiRequest(`/learning/lessons/${lessonId}/sections`) as TextbookSection[];
      })
      .then(data => {if (live) setTextbookSections(data.filter(s => s.lines?.length));})
      .catch(() => {if (live) setSectionError("Bài khóa tạm thời không tải được. Những phần học khác vẫn hoạt động.");});
    return () => {live = false;};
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

      setTutorRevision((revision) => revision + 1);
      setListeningResult(
        result
      );
      window.dispatchEvent(new Event("clai:koala:result-saved"));
      const corrections = result.results.filter((item) => !item.correct).map((item) => ({
        prompt: listeningExercises.find((exercise) => exercise.id === item.listening_id)?.question || "Câu nghe",
        actual: listeningAnswers[item.listening_id],
        expected: item.correct_answer,
        detail: item.explanation_vi,
        example: [item.audio_text, item.audio_pinyin, item.audio_meaning].filter(Boolean).join(" · "),
      }));
      setPracticeFeedback(corrections.length ? { skill: "listening", corrections } : null);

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

    setAnswers((previous) => {
      if (!answer) {
        const next = { ...previous };
        delete next[exerciseId];
        return next;
      }
      return {
        ...previous,
        [exerciseId]: answer,
      };
    });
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
      if (result.total_questions > 0 && result.correct_answers === result.total_questions) {
        reactToPractice(true, `太棒了! Cậu trả lời đúng cả ${result.total_questions} câu kiểm tra của Bài ${lesson?.lesson_number}. Tuyệt vời quá!`);
      }
      window.dispatchEvent(new Event("clai:koala:result-saved"));
      setTutorRevision((revision) => revision + 1);


      // Backend đã tự lưu completed = 100%.
      // Frontend cũng chốt trạng thái ngay.
      if (result.passed) {
        setProgress(100);
        setLessonCompleted(true);
        // V16.3: Celebrate only when the lesson API confirmed a pass.
        window.dispatchEvent(new CustomEvent("clai:koala:celebrate", { detail: {
          number: lesson?.lesson_number, wrong: result.total_questions - result.correct_answers, total: result.total_questions,
        } }));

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
    recordActivity("quiz_retry");
    setAnswers({});
    setQuizResult(null);
    setError("");
    setShowQuiz(true);
  }

  function recordActivity(kind: "listen_play" | "listen_hint" | "quiz_retry", listeningId?: number) {
    if (!lessonId || !globalThis.crypto?.randomUUID) return;
    void apiRequest(`/learning/lessons/${lessonId}/activity`, {
      method: "POST",
      keepalive: true,
      body: JSON.stringify({ event_id: crypto.randomUUID(), kind, listening_id: listeningId }),
    }).then(() => setTutorRevision((revision) => revision + 1)).catch(() => {
      // Optional activity should not interrupt the lesson.
    });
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


  function startPronunciationPractice(
    word: Vocabulary
  ) {
    const index = word.id;
    const expectedText = word.hanzi;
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

      const reading = assessReading(expectedText, word.pinyin, transcript);
      if (normalizePracticeText(transcript) && reading.score < 100) {
        const characters = Array.from(expectedText).filter(normalizePracticeText);
        const syllables = word.pinyin.trim().split(/[\s'’]+/);
        const differences = reading.pairs.filter(pair => pair.wrong).map(pair => {
          if (pair.index === null) return `bản ghi có thêm “${pair.actual}”`;
          const target = syllables.length === characters.length ? `${characters[pair.index]} (${syllables[pair.index]})` : characters[pair.index];
          return pair.actual ? `ở ${target}, máy nghe thành “${pair.actual}”` : `máy chưa nghe rõ ${target}`;
        });
        const detail = /\p{Script=Latin}/u.test(transcript) && syllables.length !== characters.length
          ? `máy nghe thành “${transcript}”` : differences.join(", ");
        reactToPractice(false, `Với từ ${word.hanzi} (${word.pinyin}), ${detail}. Nghe mẫu rồi đọc chậm lại nhé, cậu làm được mà!`);
        setPracticeFeedback({ skill: "reading", corrections: reading.pairs.filter((pair) => pair.wrong).map((pair) => ({
          prompt: `Đọc thành tiếng: ${word.hanzi} (${word.pinyin})`,
          actual: pair.actual || "Bỏ sót",
          expected: pair.index === null ? "Âm thừa" : characters[pair.index],
          audioSample: pair.index === null ? word.hanzi : characters[pair.index],
          detail: `Hãy nghe mẫu và đọc lại theo pinyin: ${word.pinyin}.`,
          example: [word.example_hanzi, word.example_pinyin, word.example_meaning_vi].filter(Boolean).join(" · "),
        })) });
      } else if (normalizePracticeText(transcript)) {
        setPracticeFeedback(null);
        reactToPractice(true, `Tuyệt vời! 小语 nghe ra đúng từ ${word.hanzi} (${word.pinyin}) rồi!`);
      }

      setSpokenResults(
        (previous) => ({
          ...previous,
          [index]: transcript,
        })
      );

    };

    recognition.onerror = () => {
      setSpeechError(
        "Không nhận diện được giọng nói. Hãy nói lại rõ hơn và kiểm tra quyền micro."
      );
    };

    recognition.onend = () => {
      cancelRecording.current = null;
      setSpeakingIndex(null);
    };

    cancelRecording.current = () => {
      recognition.onresult = recognition.onerror = recognition.onend = null;
      recognition.abort();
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


  function speakChinese(
    text: string
  ) {
    speakChineseAudio(text, { rate: 0.85 });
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


  const [showLegacyQuiz, setShowLegacyQuiz] = useState(false);

  const hasSkillTest = vocabularies.length > 0 || exercises.length > 0 || textbookSections.length > 0;
  const stages: GuidedStage[] = [
    {kind:"intro",label:"Bắt đầu",index:0},
    ...vocabularies.map((word,index) => ({kind:"vocab" as const,label:word.hanzi,index})),
    ...(listeningExercises.length ? [{kind:"listening" as const,label:"Luyện nghe",index:0}] : []),
    ...textbookSections.map((section,index) => ({kind:"dialogue" as const,label:section.title||`Bài khóa ${index+1}`,index})),
    ...grammarPoints.map((point,index) => ({kind:"grammar" as const,label:point.title,index})),
    ...(vocabularies.some((word) => /\p{Script=Han}/u.test(word.hanzi)) ? [{kind:"writing" as const,label:"Luyện viết",index:0}] : []),
    ...(hasSkillTest ? [{kind:"quiz" as const,label:"Kiểm tra 3 kỹ năng",index:0}] : []),
    {kind:"finish",label:"Kết thúc",index:0},
  ];
  function stageKey(s: GuidedStage) {
    if (s.kind === "vocab") return `vocab:${vocabularies[s.index].id}`;
    if (s.kind === "dialogue") return `dialogue:${textbookSections[s.index].id}`;
    if (s.kind === "grammar") return `grammar:${grammarPoints[s.index].id}`;
    return s.kind;
  }
  const currentIndex = Math.max(0, stages.findIndex(s => stageKey(s) === guidedKey));
  const stage = stages[currentIndex];
  useEffect(() => {
    if (loading || !lesson || new URLSearchParams(location.search).get("practice") !== "listening") return;
    if (listeningExercises.length) setGuidedKey("listening");
    else setProgressError("Phần nghe của bài này hiện chưa có câu luyện.");
    const params = new URLSearchParams(location.search);
    params.delete("practice");
    navigate({ pathname: location.pathname, search: params.toString() }, { replace: true, state: location.state });
  }, [lesson, loading, listeningExercises.length, location, navigate]);
  const key = stageKey(stage);
  useEffect(() => {
    if (loading || !lesson || lesson.id !== Number(lessonId) || key !== guidedKey) return;
    let live = true;
    positionWrites.current = positionWrites.current.then(async () => {
      if (!live) return;
      try {
        await apiRequest(`/learning/lessons/${lesson.id}/position`, {
          method: "PUT", body: JSON.stringify({ stage_key: key, stage_label: stage.label.slice(0, 200) }),
        });
        if (live) setPositionError("");
        window.dispatchEvent(new Event("clai:koala:position-saved"));
      } catch {
        if (live) setPositionError("Chưa lưu được vị trí để học tiếp lần sau.");
      }
    });
    return () => { live = false; };
  }, [guidedKey, key, stage.label, lesson, lessonId, loading]);
  useEffect(() => {
    if (loading || !lesson || lesson.id !== Number(lessonId)) return;
    window.dispatchEvent(new CustomEvent<KoalaLessonStage>(lessonStageEvent, {
      detail: { lessonId: lesson.id, kind: stage.kind, label: stage.label },
    }));
  }, [loading, lesson, lessonId, stage.kind, stage.label]);
  const gotoStep = (next:number) => {
    setSpeechError("");
    setGuidedKey(stageKey(stages[Math.min(stages.length-1,Math.max(0,next))]));
    if (typeof window !== "undefined") {window.scrollTo({top:0,behavior:"smooth"});stopChineseAudio();}
  };

  async function continueLesson() {
    if (!lesson || savingProgress) return;
    const nextIndex = currentIndex + 1;
    const maxBeforeQuizPass = hasSkillTest ? 99 : 100;
    const nextProgress = Math.min(maxBeforeQuizPass, Math.round(nextIndex / (stages.length - 1) * 100));
    if (nextProgress <= progress) {
      gotoStep(nextIndex);
      return;
    }

    setSavingProgress(true);
    setProgressError("");
    try {
      const result: LessonProgress = await apiRequest(`/learning/lessons/${lesson.id}/progress`, {
        method: "PUT",
        body: JSON.stringify({ progress_percent: nextProgress }),
      });
      setProgress((previous) => Math.max(previous, result.progress_percent));
      setTutorRevision((revision) => revision + 1);
      if (result.status === "completed") {
        if (!lessonCompleted) window.dispatchEvent(new CustomEvent("clai:koala:celebrate"));
        setLessonCompleted(true);
      }
      gotoStep(nextIndex);
    } catch {
      setProgressError("Chưa lưu được tiến độ. Hãy bấm Tiếp tục để thử lại.");
    } finally {
      setSavingProgress(false);
    }
  }
  const tabList = [
    {kind:"vocab",label:"Từ vựng + phát âm"},
    {kind:"listening",label:"Luyện nghe"}, {kind:"dialogue",label:"Bài khóa"},
    {kind:"grammar",label:"Ngữ pháp"},
    {kind:"writing",label:"Luyện viết"},
    {kind:"quiz",label:"🎯 Kiểm tra 3 kỹ năng"},
  ];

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
    <div className="lesson-page si-screen">

      {/* ================= HEADER ================= */}

      <header className="si-bar" aria-label="Điều hướng bài học">
        <button type="button" className="si-close" onClick={() => navigate(backTo)} aria-label={backLabel}>✕</button>
        <div className="si-track-group">
          <div className="si-track-caption">
            <span>{lessonCourse?.title || "Bài học tiếng Trung"} · Bài {lesson.lesson_number}: {lesson.title}</span>
            <span>Bước {currentIndex + 1}/{stages.length} · {stage.label} ({progress}% hoàn thành)</span>
          </div>
          <div className="si-track"><span style={{width:`${Math.round((currentIndex+1)/stages.length*100)}%`}}/></div>
        </div>
      </header>
      <nav className="si-stage-nav" aria-label="Các nội dung trong bài">
        {tabList.map(tab=>{
          const position = stages.findIndex(item=>item.kind===tab.kind);
          if (position < 0) return null;
          return <button type="button" key={tab.kind}
            className={stage.kind===tab.kind ? "active" : ""}
            title={`Mở ${tab.label}`}
            onClick={() => gotoStep(position)}>
            {tab.label}
          </button>;
        })}
        {isHsk1 && lesson.lesson_number >= 1 && lesson.lesson_number <= 15 && (
          <button
            type="button"
            onClick={() => navigate(`/videos?lesson=${lesson.lesson_number}`)}
            title={`Mở video bài giảng cố định Bài ${lesson.lesson_number}`}
          >
            📺 Video bài giảng
          </button>
        )}
        <a className="student-tutor-link" href="#lesson-tutor">Trợ giảng AI</a>
      </nav>


      <div className="si-workspace">
      <main className="lesson-container si-content">

        {stage.kind === "intro" && (() => {
          const fixedVideo = isHsk1 ? getHsk1VideoByLessonNumber(lesson.lesson_number) : null;
          const ytEmbed = getYouTubeEmbedUrl(fixedVideo?.youtube_url);
          return (
          <>
          <section className="si-intro">
            <div>
              <span className="sj-chip">
                {isHsk
                  ? `GIÁO TRÌNH ${(lessonCourse?.title || "HSK").toUpperCase()}`
                  : "HỌC TIẾNG TRUNG THEO CHỦ ĐỀ"}{" "}
                · CÙNG 小语
              </span>
              <h1>Bài {lesson.lesson_number}:<br/>{lesson.title}</h1>
              <p>{lesson.objective || "Học tiếng Trung từng bước cùng 小语 nhé!"}</p>
              <div className="si-intro-stats">
                {vocabularies.length > 0 && <span>{vocabularies.length} từ vựng · nghe và nói ngay trong thẻ</span>}
                {listeningExercises.length > 0 && <span>{listeningExercises.length} câu nghe</span>}
                {textbookSections.length > 0 && <span>{textbookSections.length} bài khóa</span>}
                {grammarPoints.length > 0 && <span>{grammarPoints.length} điểm ngữ pháp</span>}
                {exercises.length > 0 && <span>{exercises.length} câu hỏi kiểm tra</span>}
              </div>
              {sectionError&&<p className="si-warning">{sectionError}</p>}
            </div>
            <img src={koalaBook} alt="Koala đồng hành học tiếng Trung"/>
          </section>
          {fixedVideo && ytEmbed && (
            <section
              style={{
                marginTop: "18px",
                background: "#ffffff",
                border: "1.5px solid #eadfd4",
                borderRadius: "20px",
                padding: "18px 20px",
                boxShadow: "0 8px 24px rgba(28, 25, 23, 0.05)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  flexWrap: "wrap",
                  marginBottom: "12px",
                }}
              >
                <div>
                  <strong style={{ fontSize: "16px", color: "#1c1917" }}>
                    📺 Video bài giảng cố định · {fixedVideo.title_vi}
                  </strong>
                  <p style={{ margin: "3px 0 0", fontSize: "13px", color: "#57534e" }}>
                    {fixedVideo.summary_vi}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/videos?lesson=${lesson.lesson_number}`)}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "10px",
                    border: "1.5px solid #e8553e",
                    background: "#fff5f0",
                    color: "#c83e31",
                    fontSize: "12.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Mở kèm Phụ đề & Đổi link YouTube →
                </button>
              </div>
              <div
                style={{
                  width: "100%",
                  aspectRatio: "16 / 9",
                  borderRadius: "14px",
                  overflow: "hidden",
                  background: "#0c0a09",
                }}
              >
                <iframe
                  src={ytEmbed}
                  title={fixedVideo.title_vi}
                  style={{ width: "100%", height: "100%", border: 0, display: "block" }}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            </section>
          )}
          </>
          );
        })()}
        {stage.kind === "vocab" && vocabularies[stage.index] && (
          <>
          <StudentVocabularyHimi
            key={vocabularies[stage.index].id}
            word={vocabularies[stage.index]}
            allWords={vocabularies}
            wordIndex={stage.index}
            lesson={lesson}
            currentLevel={profile?.current_level || "HSK 1"}
            playingWordId={speakingIndex}
            recognizedText={spokenResults[vocabularies[stage.index].id]}
            speechError={speechError}
            onListen={speakChinese}
            onPractice={startPronunciationPractice}
            onOpenDetail={(word) => {
              setSelectedWord(word);
              setAiQuestion(`Giải thích từ ${word.hanzi} (${word.pinyin}) cho mình, kèm cách dùng.`);
              setAiAnswer("");
              setAiError("");
            }}
            onJumpToWord={(index) => gotoStep(1 + index)}
          />
          </>
        )}

        {stage.kind === "writing" && (
          <StudentWritingPractice words={vocabularies} onPlay={speakChinese} onFeedback={setPracticeFeedback} />
        )}

        {stage.kind === "dialogue" && (
          <StudentLessonDialogue
            lessonId={lesson.id}
            section={textbookSections[stage.index]}
            play={speakChinese}
            onPracticeFeedback={setPracticeFeedback}
          />
        )}

        {stage.kind === "listening" && (
          <div className="si-feature si-feature-listening">
            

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
                          onClick={() => {
                            if ("speechSynthesis" in window) recordActivity("listen_play", exercise.id);
                            speakChinese(exercise.audio_text);
                          }}
                        >
                          🔊 Nghe câu
                        </button>

                      </div>


                      <details className="listening-hint" onToggle={(event) => {
                        if (event.currentTarget.open) recordActivity("listen_hint", exercise.id);
                      }}>
                        <summary>Gợi ý cách nghe</summary>
                        <p>Đọc câu hỏi trước. Khi nghe lại, tập trung vào từ khóa giúp phân biệt các đáp án.</p>
                      </details>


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



          </div>
        )}

        {stage.kind === "grammar" && (
          <div className="si-feature si-feature-grammar">
            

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

            {grammarPoints.filter((_, index) => index === stage.index).map(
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



          </div>
        )}

        {stage.kind === "quiz" && (
          <div className="si-feature si-feature-quiz">
            <LessonSkillTestPanel
              lessonId={lesson.id}
              onPassed={() => {
                if (!lessonCompleted) {
                  window.dispatchEvent(new CustomEvent("clai:koala:celebrate"));
                }
                setLessonCompleted(true);
                setProgress(100);
                setTutorRevision((revision) => revision + 1);
              }}
              onOpenNextLesson={(nextId) => navigate(`/learn/${nextId}`)}
              onBackRoadmap={() => navigate(backTo)}
            />

            {exercises.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <button
                  type="button"
                  onClick={() => setShowLegacyQuiz((v) => !v)}
                  style={{
                    padding: "9px 14px",
                    borderRadius: 12,
                    border: "1px solid #e5dad2",
                    background: "#fff",
                    color: "#57534e",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {showLegacyQuiz
                    ? "Ẩn bộ bài tập trắc nghiệm bổ sung ▲"
                    : `Làm thêm bộ ${exercises.length} bài tập trắc nghiệm giáo trình ▼`}
                </button>
              </div>
            )}

        {showLegacyQuiz && exercises.length > 0 && (
        <>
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
            {exercises.map((exercise, index) => (
              <InteractiveExerciseCard
                key={exercise.id}
                exercise={exercise}
                index={index}
                value={answers[exercise.id] || ""}
                onChange={(ans) => handleSelectAnswer(exercise.id, ans)}
                result={getQuestionResult(exercise.id)}
                disabled={submitting}
                onSpeak={speakChinese}
              />
            ))}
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
        </>
        )}



          </div>
        )}
        {stage.kind === "finish" && (
          <section className="si-finish">
            <img src={koalaWin} alt="Koala chúc mừng học viên"/>
            <h1>Thật tuyệt, bạn đã đi hết các bước!</h1>
            <p>{lessonCompleted || quizResult?.passed ? "Bài học đã đạt và kết quả được lưu." : "Bạn đã xem hết nội dung. Hãy hoàn thành bài kiểm tra để được ghi nhận tiến độ."}</p>
            <div className="si-finish-buttons"><button onClick={()=>gotoStep(stages.findIndex(s=>s.kind==="quiz")>=0?stages.findIndex(s=>s.kind==="quiz"):0)}>Ôn bài / làm Quiz</button><button onClick={()=>navigate(backTo)}>{backLabel} →</button></div>
          </section>
        )}

      {stage.kind === "listening" && listeningResult && <KoalaResultReview attempt={listeningResult} key={'listen-' + listeningResult.attempts} number={lesson.lesson_number} skill="nghe"
        total={listeningResult.total_questions} correct={listeningResult.correct_answers} play={speakChinese}
        questions={listeningResult.results.flatMap(r => {
          const item = listeningExercises.find(x => x.id === r.listening_id);
          return !r.correct && item ? [{ ...item, answer: r.correct_answer, audio: item.audio_text }] : [];
        })} />}
      {stage.kind === "quiz" && quizResult && <KoalaResultReview attempt={quizResult} number={lesson.lesson_number} skill="kiểm tra"
        total={quizResult.total_questions} correct={quizResult.correct_answers} play={speakChinese}
        questions={quizResult.results.flatMap(r => {
          const item = exercises.find(x => x.id === r.exercise_id);
          return !r.correct && item ? [{ ...item, answer: r.correct_answer }] : [];
        })} />}
      {((stage.kind === "quiz" && (quizResult || lessonCompleted)) || stage.kind === "finish" ||
        (stage.kind === "listening" && listeningResult)) &&
        <button className="si-tutor-recap" onClick={() => window.dispatchEvent(new Event("clai:koala:open-results"))}>
          Xem kết quả và ôn cùng 小语 →
        </button>}
      </main>
      <LessonTutor key={lesson.id} lessonId={String(lesson.id)} revision={tutorRevision}
        practiceFeedback={practiceFeedback} playExample={speakChinese} />
      </div>
      <footer className="si-bottom">
        <button type="button" disabled={currentIndex===0} onClick={()=>gotoStep(currentIndex-1)}>← Phần trước</button>
        <div>
          {progressError && <small role="alert">{progressError}</small>}
          {positionError && <small role="status">{positionError}</small>}
        </div>
        <button type="button" className="si-next" disabled={savingProgress || currentIndex===stages.length-1 || (stage.kind==="quiz" && !lessonCompleted && !quizResult?.passed)} onClick={() => void continueLesson()}>{savingProgress ? "Đang lưu…" : "Tiếp tục →"}</button>
      </footer>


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
