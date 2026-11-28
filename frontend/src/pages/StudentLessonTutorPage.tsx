import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../services/api";
import "./StudentLessonTutorPage.css";
import type { PracticeFeedback, PracticeSkill } from "./lessonPracticeFeedback";

const skillNames: Record<PracticeSkill, string> = {
  reading: "Đọc thành tiếng",
  writing: "Viết chữ Hán",
  listening: "Nghe hiểu",
  speaking: "Nói theo hội thoại",
};

type Mistake = {
  id: number;
  question: string;
  selected_answer: string | null;
  correct_answer: string;
  explanation: string | null;
  misses_in_recent_attempts: number;
};

type LearningSnapshot = {
  lesson: { title: string; lesson_number: number };
  progress_percent: number;
  sections: { key: string; completed: boolean; score: number | null }[];
  listening_score: number | null;
  listening_attempts: number;
  listening_best_score: number | null;
  quiz_score: number | null;
  quiz_attempts: { score: number; correct: number; total: number }[];
  recently_corrected: string[];
  mistakes: Mistake[];
  activity: {
    quiz_retries: number;
    listening_items: {
      id: number;
      question: string;
      plays: number;
      hints: number;
      wrong_submissions: number;
      latest_correct: boolean | null;
    }[];
  };
};

export default function LessonTutor({ lessonId, revision, practiceFeedback, playExample }: {
  lessonId: string;
  revision: number;
  practiceFeedback: PracticeFeedback | null;
  playExample: (text: string) => void;
}) {
  const endpoint = `/ai-tutor/lessons/${lessonId}`;
  const [snapshot, setSnapshot] = useState<LearningSnapshot | null>(null);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<{ question: string; answer: string }[]>([]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const panel = useRef<HTMLElement>(null);
  const [practiceReply, setPracticeReply] = useState<{
    feedback: PracticeFeedback;
    answer: string;
  } | null>(null);

  useEffect(() => {
    if (!practiceFeedback) return;
    if (panel.current) panel.current.scrollTop = 0;
    const controller = new AbortController();
    const item = practiceFeedback.corrections[0];
    if (!item) return;
    const message = [
      `Hướng dẫn sửa lỗi ${skillNames[practiceFeedback.skill]} trong bài này và cho một ví dụ ngắn.`,
      `Bài tập: ${item.prompt.slice(0, 180)}`,
      `Kết quả: ${item.actual.slice(0, 120)}`,
      `Mẫu/đáp án: ${item.expected.slice(0, 120)}`,
      item.example?.slice(0, 160),
    ].filter(Boolean).join("\n");
    apiRequest(`${endpoint}/chat`, {
      method: "POST",
      signal: controller.signal,
      body: JSON.stringify({ message, practice_skill: practiceFeedback.skill }),
    }).then((response: { answer: string }) => {
      if (!controller.signal.aborted) setPracticeReply({ feedback: practiceFeedback, answer: response.answer });
    }).catch(() => {
      if (!controller.signal.aborted) setPracticeReply({ feedback: practiceFeedback, answer: "" });
    });
    return () => controller.abort();
  }, [endpoint, practiceFeedback]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`${endpoint}/learning-snapshot`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setSnapshot(data);
        setLoadError("");
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setLoadError(err.message);
      });
    return () => controller.abort();
  }, [endpoint, revision]);

  async function ask(question: string, focus?: { mistake_id: number } | { listening_id: number }) {
    if (!question.trim() || asking) return;
    setAsking(true);
    setError("");
    try {
      const result: { answer: string } = await apiRequest(`${endpoint}/chat`, {
        method: "POST",
        body: JSON.stringify({
          message: question.trim(),
          ...focus,
          recent_exchanges: messages.slice(-4).map((entry) => ({
            question: entry.question.trim(),
            answer: entry.answer.slice(0, 2000),
          })),
        }),
      });
      setMessages((previous) => [...previous, { question, answer: result.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gia sư AI chưa thể trả lời.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <aside ref={panel} id="lesson-tutor" className="student-tutor" aria-labelledby="lesson-tutor-heading">
      <h2 id="lesson-tutor-heading">Gia sư AI 小语</h2>
      <div aria-live="polite">
        {practiceFeedback && <section className="student-tutor-correction">
          <h3>Sửa lỗi tự động · {skillNames[practiceFeedback.skill]}</h3>
          {practiceFeedback.corrections.map((item, index) => (
            <div key={index}>
              <strong>{item.prompt}</strong>
              <p>{practiceFeedback.skill === "reading" || practiceFeedback.skill === "speaking"
                ? "Trình duyệt nhận diện" : "Bạn trả lời"}: {item.actual}</p>
              <p>Mẫu đúng: <strong>{item.expected}</strong></p>
              {(practiceFeedback.skill === "reading" || practiceFeedback.skill === "speaking") &&
                <button type="button" onClick={() => playExample(item.audioSample ?? item.expected)}>Nghe mẫu</button>}
              {item.detail && <p>{item.detail}</p>}
              {item.example && <p>{item.example}</p>}
            </div>
          ))}
          {(practiceFeedback.skill === "reading" || practiceFeedback.skill === "speaking") &&
            <small>Kết quả dựa trên bản chép lời từ trình duyệt.</small>}
          {practiceReply?.feedback !== practiceFeedback ? <p>Gia sư đang soạn thêm ví dụ…</p>
            : practiceReply.answer ? <p className="student-tutor-answer">{practiceReply.answer}</p>
            : <p>Gia sư chưa tạo được ví dụ bổ sung.</p>}
        </section>}
      </div>
      {loadError && <p role="alert">{loadError}</p>}
      {!snapshot && !loadError && <p role="status">Đang tải tiến độ…</p>}
      {snapshot && <>
        <div className="student-tutor-grid">
          <details className="student-tutor-progress">
            <summary>Kết quả luyện tập & lỗi cần lưu ý</summary>
            <p>Điểm nghe gần nhất: {snapshot.listening_score === null ? "Chưa làm" : `${snapshot.listening_score}%`}</p>
            {snapshot.listening_best_score !== null && (
              <p>Điểm nghe cao nhất: {snapshot.listening_best_score}% · {snapshot.listening_attempts} lần luyện</p>
            )}
            <p>Điểm bài kiểm tra gần nhất: {snapshot.quiz_score === null ? "Chưa làm" : `${snapshot.quiz_score}%`}</p>
            {snapshot.quiz_attempts.length > 1 && (
              <p>Điểm kiểm tra từ cũ đến mới: {[...snapshot.quiz_attempts].reverse().map((attempt) => `${attempt.score}%`).join(" → ")}</p>
            )}
            {(snapshot.activity.listening_items.length > 0 || snapshot.activity.quiz_retries > 0) && <>
              <h2>Hoạt động gần đây</h2>
              {snapshot.activity.quiz_retries > 0 && <p>Đã bấm làm lại bài kiểm tra {snapshot.activity.quiz_retries} lần.</p>}
              {snapshot.activity.listening_items.map((item) => (
                <article key={item.id}>
                  <h3>{item.question}</h3>
                  <p>{item.plays} lượt bấm nghe · {item.hints} lượt mở gợi ý</p>
                  {item.latest_correct !== null && <p>Lần nộp gần nhất: {item.latest_correct ? "đúng" : "sai"} · {item.wrong_submissions} lần trả lời sai</p>}
                  <button type="button" disabled={asking} onClick={() => void ask(
                    `Hướng dẫn mình luyện câu nghe này: ${item.question}`.slice(0, 1000),
                    { listening_id: item.id },
                  )}>Hỏi về câu nghe</button>
                </article>
              ))}
            </>}
            {snapshot.recently_corrected.length > 0 && <>
              <h2>Câu đã sửa đúng</h2>
              <ul>{snapshot.recently_corrected.map((question, index) => <li key={index}>{question}</li>)}</ul>
            </>}
            <h2>Lỗi trong bài kiểm tra gần nhất</h2>
            {snapshot.quiz_score === null && <p>Hãy nộp bài kiểm tra để xem lỗi sai ở đây.</p>}
            {snapshot.quiz_score !== null && !snapshot.mistakes.length && <p>Bạn không có câu sai trong lần làm gần nhất.</p>}
            {snapshot.mistakes.map((mistake) => (
              <article key={mistake.id}>
                <h3>{mistake.question}</h3>
                <p>Bạn trả lời: {mistake.selected_answer || "Chưa trả lời"}</p>
                <p>Đáp án: {mistake.correct_answer}</p>
                {mistake.misses_in_recent_attempts > 1 && <p>Sai {mistake.misses_in_recent_attempts} lần trong các lần kiểm tra gần đây.</p>}
                {mistake.explanation && <p>{mistake.explanation}</p>}
                <button type="button" disabled={asking} onClick={() => void ask(
                  "Giải thích câu mình làm sai và cho một ví dụ tương tự.",
                  { mistake_id: mistake.id },
                )}>Giải thích lỗi này</button>
              </article>
            ))}
          </details>
          <section>
            <h2>Hỏi gia sư</h2>
            <button type="button" disabled={asking} onClick={() => void ask(
              "Dựa vào tiến độ đã lưu, mình nên ôn phần nào và có thể luyện bằng ví dụ nào?",
            )}>Gợi ý phần cần ôn</button>
            <div aria-live="polite">
              {messages.map((entry, index) => (
                <article key={index}>
                  <h3>{entry.question}</h3>
                  <p className="student-tutor-answer">{entry.answer}</p>
                </article>
              ))}
              {asking && <p role="status">Gia sư đang trả lời…</p>}
            </div>
            {error && <p role="alert">{error}</p>}
            <form onSubmit={(event) => {
              event.preventDefault();
              void ask(message);
            }}>
              <label htmlFor="student-tutor-question">Câu hỏi về bài học</label>
              <textarea id="student-tutor-question" value={message} maxLength={1000}
                onChange={(event) => setMessage(event.target.value)} />
              <button disabled={asking || !message.trim()}>Gửi câu hỏi</button>
            </form>
          </section>
        </div>
      </>}
    </aside>
  );
}

