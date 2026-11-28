import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { reactToPractice } from "./koalaLesson";

type Question = { id: number; question: string; options: string[]; answer: string; audio?: string };
type ResultTip = { attempt: object; title: string; text: string; primary: string; review: () => void };
let tip: ResultTip | null = null;
const listeners = new Set<() => void>();
function publish(value: ResultTip | null) { tip = value; listeners.forEach(fn => fn()); }
function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function useResultTip() { return useSyncExternalStore(subscribe, () => tip); }

export default function KoalaResultReview({ attempt, number, skill, total, correct, questions, play }: {
  attempt: object;
  number: number; skill: string; total: number; correct: number; questions: Question[]; play: (text: string) => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const [choice, setChoice] = useState("");
  useEffect(() => {
    if (index !== null || !questions.length) return;
    const wrong = total - correct;
    const encouragement = correct === 0 ? "Mình làm lại câu đầu tiên cùng nhau nhé!" :
      wrong === 1 ? "Chỉ còn một câu thôi, mình xem lại cùng nhau nhé!" : `Cậu đã làm đúng ${correct} câu rồi. Tự tin lên nhé, mình cùng gỡ từng câu còn lại!`;
    publish({ attempt, title: `小语 · Bài ${number}`, text: `Bạn ơi, phần ${skill} vừa rồi cậu sai ${wrong}/${total} câu. ${encouragement}`,
      primary: `Ôn ${questions.length} câu sai`, review: () => setIndex(0) });
    return () => publish(null);
  }, [attempt, number, skill, total, correct, questions.length, index]);
  const item = index === null ? undefined : questions[index];
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { if (index !== null) panel.current?.focus(); }, [index]);
  return <>{index !== null && <section ref={panel} tabIndex={-1} className="koala-result-note">
    {item ? <><strong>Ôn cùng 小语 · Câu {index + 1}/{questions.length}</strong>
      <p>{item.question}</p>{item.audio && <button onClick={() => play(item.audio!)}>Nghe lại</button>}
      {item.options.map(option => <button key={option} disabled={choice === item.answer} onClick={() => {
        setChoice(option);
        if (option === item.answer) reactToPractice(true, "Đúng rồi! Cậu đã sửa được câu vừa vướng. Giỏi lắm!");
      }}>{option}</button>)}
      {choice && <p role="status">{choice === item.answer ? "Đúng rồi!" : "Chưa đúng. Cậu thử lại nhé."}</p>}
      {choice === item.answer && <button onClick={() => { setChoice(""); setIndex(index + 1); }}>{index + 1 === questions.length ? "Hoàn tất" : "Câu tiếp theo →"}</button>}</> :
      <strong>Cậu đã ôn xong {questions.length} câu vừa sai.</strong>}
  </section>}</>;
}
