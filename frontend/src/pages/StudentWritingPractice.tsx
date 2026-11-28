import { useEffect, useRef, useState } from "react";
import HanziWriter from "hanzi-writer";
import { reactToPractice } from "../components/koalaLesson";
import type { VocabWord } from "./StudentVocabularyHimi";
import type { PracticeFeedback } from "./lessonPracticeFeedback";
import "./StudentWritingPractice.css";

const modes = [
  { id: "watch", label: "Xem nét" },
  { id: "trace", label: "Tô theo" },
  { id: "free", label: "Tự viết" },
] as const;

type Mode = (typeof modes)[number]["id"];

type Props = {
  words: VocabWord[];
  onPlay: (text: string) => void;
  onFeedback: (feedback: PracticeFeedback | null) => void;
};

function StrokeBoard({ character, word, mode, onFeedback }: {
  character: string;
  word: VocabWord;
  mode: Mode;
  onFeedback: Props["onFeedback"];
}) {
  const host = useRef<HTMLDivElement>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const [currentStroke, setCurrentStroke] = useState(0);
  const [status, setStatus] = useState("Đang tải dữ liệu nét viết…");
  const [run, setRun] = useState(0);

  useEffect(() => {
    const target = host.current;
    if (!target) return;
    let active = true;
    let writer: HanziWriter | undefined;
    let resize: ResizeObserver | undefined;
    let lastReportedStroke = -1;
    void HanziWriter.loadCharacterData(character).then((data) => {
      if (!active || !data) return;
      setStrokeCount(data.strokes.length);
      const size = target.clientWidth || 300;
      writer = HanziWriter.create(target, character, {
        width: size,
        height: size,
        padding: size * 0.08,
        showCharacter: false,
        showOutline: mode !== "free",
        strokeColor: "#202b32",
        outlineColor: "#e5d7cb",
        highlightColor: "#ed5148",
        showHintAfterMisses: mode === "trace" ? 1 : 3,
        charDataLoader: () => data,
      });
      resize = new ResizeObserver(() => {
        const width = target.clientWidth;
        if (width) writer?.updateDimensions({ width, height: width, padding: width * 0.08 });
      });
      resize.observe(target);
      if (mode === "watch") {
        setStatus("Quan sát hướng và thứ tự từng nét.");
        void writer.animateCharacter({ onComplete: () => {
          if (active) setStatus("Chọn Tô theo hoặc Tự viết để luyện.");
        } });
      } else {
        setStatus("Vẽ từng nét bằng chuột hoặc ngón tay.");
        writer.quiz({
          onMistake: ({ strokeNum }) => {
            if (!active) return;
            setStatus(`Nét ${strokeNum + 1} chưa khớp mẫu. Hãy thử lại.`);
            if (lastReportedStroke === strokeNum) return;
            lastReportedStroke = strokeNum;
            reactToPractice(false, `Nét thứ ${strokeNum + 1} của chữ ${character} chưa khớp mẫu. Cậu thử lại nét này nhé! Nếu cần, mình xem lại thứ tự ở mục Xem nét.`);
            onFeedback({ skill: "writing", corrections: [{
              prompt: `Viết chữ ${character} · nét ${strokeNum + 1}`,
              actual: `Nét ${strokeNum + 1} chưa khớp mẫu`,
              expected: character,
              detail: "Dùng chế độ Xem nét để kiểm tra hình dạng, hướng và thứ tự của nét này.",
              example: `${word.hanzi} · ${word.pinyin} · ${word.meaning_vi}`,
            }] });
          },
          onCorrectStroke: ({ strokeNum }) => {
            if (active) setCurrentStroke(strokeNum + 1);
          },
          onComplete: () => {
            if (!active) return;
            setStatus("Bạn đã viết xong chữ này.");
            onFeedback(null);
            reactToPractice(true, `Tuyệt vời! Cậu đã viết đúng các nét của chữ ${character} rồi. 小语 tặng cậu một trái tim!`);
          },
        });
      }
    }).catch(() => {
      if (active) setStatus("Chưa tải được nét của chữ này. Hãy thử lại hoặc chọn chữ khác.");
    });
    return () => {
      active = false;
      resize?.disconnect();
      writer?.cancelQuiz();
      target.replaceChildren();
    };
  }, [character, mode, onFeedback, run, word]);

  return <>
    <div className="si-stroke-grid" ref={host} aria-label={`Bảng luyện viết chữ ${character}`} />
    {strokeCount > 0 && <p>{mode === "watch" ? `${strokeCount} nét` : `${currentStroke} / ${strokeCount} nét đúng`}</p>}
    <p role="status">{status}</p>
    <button type="button" onClick={() => {
      setCurrentStroke(0);
      setRun((previous) => previous + 1);
    }}>{mode === "watch" ? "Phát lại" : "Viết lại"}</button>
  </>;
}

export default function StudentWritingPractice({ words, onPlay, onFeedback }: Props) {
  const entries = new Map<string, VocabWord>();
  for (const word of words) {
    for (const character of word.hanzi) {
      if (/\p{Script=Han}/u.test(character) && !entries.has(character)) entries.set(character, word);
    }
  }
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState<Mode>("watch");
  const character = entries.has(selected) ? selected : entries.keys().next().value;
  const word = character ? entries.get(character) : undefined;
  if (!character || !word) return null;

  return <section className="si-writing" aria-labelledby="si-writing-title">
    <h1 id="si-writing-title">Luyện viết chữ Hán</h1>
    <div className="si-writing-tabs" role="group" aria-label="Chọn chữ để luyện">
      {[...entries.keys()].map((entry) => <button key={entry} type="button" lang="zh"
        aria-pressed={entry === character} onClick={() => setSelected(entry)}>{entry}</button>)}
    </div>
    <div className="si-writing-layout">
      <div className="si-writing-card">
        <div className="si-writing-modes" role="group" aria-label="Chế độ luyện viết">
          {modes.map((item) => <button key={item.id} type="button" aria-pressed={mode === item.id}
            onClick={() => setMode(item.id)}>{item.label}</button>)}
        </div>
        <StrokeBoard key={`${character}-${mode}`} character={character} word={word} mode={mode} onFeedback={onFeedback} />
      </div>
      <div className="si-writing-card si-writing-reference">
        <strong lang="zh">{character}</strong>
        <button type="button" onClick={() => onPlay(character)}>🔊 Nghe chữ</button>
        <p>{word.hanzi} · {word.pinyin}</p>
        <p>{word.meaning_vi}</p>
      </div>
    </div>
  </section>;
}
