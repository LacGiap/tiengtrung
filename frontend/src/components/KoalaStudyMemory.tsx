import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";

type Result = { wrong: number | null; total: number | null; at: string };
export type StudyLesson = {
  id: number; number: number; title: string; course: string; stage_label: string | null;
  completed: boolean; percent: number; stage_key: string | null; last_seen: string; quiz: Result | null; listening: Result | null;
};
export type StudyMemory = { current: StudyLesson | null; resume: StudyLesson | null; review: StudyLesson | null };
export function hasMistakes(lesson?: StudyLesson | null) {
  return Boolean(lesson?.quiz?.wrong || lesson?.listening?.wrong);
}
export function scoreLine(lesson: StudyLesson) {
  const parts: string[] = [];
  for (const [label, result] of [["Quiz", lesson.quiz], ["Nghe", lesson.listening]] as const) {
    if (result && result.wrong !== null) parts.push(`${label} sai ${result.wrong}/${result.total} câu`);
  }
  return parts.join(" · ");
}

export function useStudyMemory(lessonId: number | null, enabled: boolean, open: boolean) {
  const [memory, setMemory] = useState<StudyMemory | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setMemory(null);
    setFailed(false);
    if (!enabled) return;
    let pending: AbortController;
    function refresh() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      apiRequest(`/ai-tutor/companion${lessonId ? `?lesson_id=${lessonId}` : ""}`, { signal: controller.signal })
        .then((data: StudyMemory) => {
          if (!controller.signal.aborted) { setMemory(data); setFailed(false); }
        }).catch(() => { if (!controller.signal.aborted) { setMemory(null); setFailed(true); } });
    }
    refresh();
    window.addEventListener("clai:koala:result-saved", refresh);
    // When leaving immediately after a click the bookmark can commit after navigation.
    if (!lessonId || open) window.addEventListener("clai:koala:position-saved", refresh);
    return () => {
      pending?.abort();
      window.removeEventListener("clai:koala:result-saved", refresh);
      window.removeEventListener("clai:koala:position-saved", refresh);
    };
  }, [lessonId, enabled, open]);
  return { memory, failed };
}

type Mistake = { id: number; question: string; selected_answer: string | null; correct_answer: string; explanation: string | null; misses_in_recent_attempts: number };
type Snapshot = { mistakes: Mistake[]; activity: { listening_items: { id: number; question: string; latest_correct: boolean | null }[] } };
export function MistakePractice({ lesson, onAsk, onListen }: { lesson: StudyLesson; onAsk: (question: string, id: number) => void; onListen: () => void }) {
  const [items, setItems] = useState<Mistake[]>([]);
  const [listening, setListening] = useState<string[]>([]);
  const [status, setStatus] = useState("Đang lấy câu cần ôn…");
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/ai-tutor/lessons/${lesson.id}/learning-snapshot`, { signal: controller.signal })
      .then((result: Snapshot) => {
        if (controller.signal.aborted) return;
        setItems([...result.mistakes].sort((a, b) => b.misses_in_recent_attempts - a.misses_in_recent_attempts));
        setListening(result.activity.listening_items.filter(i => i.latest_correct === false).map(i => i.question));
        setStatus("");
      }).catch(() => { if (!controller.signal.aborted) setStatus("Chưa tải được câu cần ôn. Cậu có thể đóng rồi mở lại."); });
    return () => controller.abort();
  }, [lesson.id]);
  const item = items[index];
  return <section className="koala-practice" aria-label="Ôn lỗi đã lưu">
    <strong>Ôn Bài {lesson.number} · {lesson.title}</strong>
    <p>{scoreLine(lesson)} (lần nộp gần nhất)</p>
    {status ? <p role="status">{status}</p> : <>
      {item && <><small>Câu ôn {index + 1}/{items.length}</small><p>{item.question}</p>
        {item.misses_in_recent_attempts > 1 && <small>Cậu đã vướng câu này {item.misses_in_recent_attempts} lần trong các lượt quiz gần đây.</small>}
        {revealed ? <><p>Lần trước cậu chọn <b>{item.selected_answer || "bỏ trống"}</b>. Đáp án là <b>{item.correct_answer}</b>.</p>
          {item.explanation && <p>{item.explanation}</p>}
          <button onClick={() => onAsk(`Cho tớ một câu luyện tương tự câu “${item.question}” trong Bài ${lesson.number}.`, lesson.id)}>Luyện thêm với 小语</button>
          {index + 1 < items.length && <button onClick={() => { setIndex(index + 1); setRevealed(false); }}>Ôn câu tiếp →</button>}
        </> : <button onClick={() => setRevealed(true)}>Tự trả lời rồi xem đáp án</button>}
      </>}
      {Boolean(lesson.listening?.wrong) && <>{listening.length > 0 && <p>Câu nghe cần luyện · {listening[0]}</p>}
        <button onClick={onListen}>Mở phần luyện nghe →</button></>}
      {!item && !lesson.listening?.wrong && <p>Chưa có chi tiết câu sai để ôn.</p>}
    </>}
  </section>;
}
