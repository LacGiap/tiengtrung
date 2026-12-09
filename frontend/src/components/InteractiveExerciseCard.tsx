import { useEffect, useMemo, useState } from "react";
import "./InteractiveExerciseCard.css";

export type ExerciseItem = {
  id: number;
  exercise_type: string;
  question: string;
  options: string[];
};

export type ExerciseResult = {
  correct: boolean;
  correct_answer: string;
  explanation_vi: string | null;
};

type Props = {
  exercise: ExerciseItem;
  index: number;
  value: string;
  onChange: (answer: string) => void;
  result?: ExerciseResult;
  disabled?: boolean;
  onSpeak?: (text: string) => void;
};

export const EXERCISE_TYPE_META: Record<string, { label: string; badge: string; hint: string }> = {
  multiple_choice: {
    label: "Trắc nghiệm",
    badge: "Trắc nghiệm",
    hint: "Chọn 1 đáp án đúng nhất",
  },
  true_false: {
    label: "Phán đoán Đúng / Sai (判断正误)",
    badge: "✓/✗ Đúng / Sai",
    hint: "Đọc kỹ câu phát biểu và chọn Đúng hoặc Sai",
  },
  fill_blank: {
    label: "Chọn từ điền chỗ trống (选词填空)",
    badge: "✎ Điền chỗ trống",
    hint: "Bấm chọn từ trong khung để điền vào ô trống",
  },
  reorder: {
    label: "Sắp xếp từ thành câu (连词成句)",
    badge: "🧩 Sắp xếp câu",
    hint: "Bấm lần lượt các thẻ từ bên dưới để ghép thành câu đúng",
  },
  matching: {
    label: "Ghép cặp (连线题)",
    badge: "🔗 Ghép cặp",
    hint: "Chọn 1 mục bên trái rồi chọn mục tương ứng bên phải để nối cặp",
  },
};

const MATCH_COLORS = ["#e65d33", "#2563eb", "#16a34a", "#9333ea", "#d97706", "#0891b2"];
const CJK_RE = /[\u3400-\u9fff]/;

function extractChineseSnippet(text: string): string {
  const matches = text.match(/[\u3400-\u9fff0-9，。！？、；：（）“”\s]+/g);
  if (!matches) return "";
  return matches
    .map((s) => s.trim())
    .filter((s) => CJK_RE.test(s))
    .join(" ");
}

function parseMatchingPairs(options: string[]): Array<{ left: string; right: string }> {
  return options
    .map((raw) => {
      const sep = raw.includes("|||") ? "|||" : raw.includes("=>") ? "=>" : "::";
      const idx = raw.indexOf(sep);
      if (idx === -1) return null;
      const left = raw.slice(0, idx).trim();
      const right = raw.slice(idx + sep.length).trim();
      return left && right ? { left, right } : null;
    })
    .filter((item): item is { left: string; right: string } => Boolean(item));
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = Math.abs(seed * 9301 + 49297) % 233280 || 137;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // Avoid exact identical order if possible when length >= 2
  if (arr.length >= 2 && arr.every((v, idx) => v === items[idx])) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

function formatReadableAnswer(etype: string, raw: string): string {
  if (etype === "matching") {
    return raw
      .split("|")
      .map((chunk) => chunk.trim().replace("=>", " → "))
      .filter(Boolean)
      .join(" ; ");
  }
  return raw;
}

export default function InteractiveExerciseCard({
  exercise,
  index,
  value,
  onChange,
  result,
  disabled = false,
  onSpeak,
}: Props) {
  const etype = (exercise.exercise_type || "multiple_choice").toLowerCase();
  const meta = EXERCISE_TYPE_META[etype] || EXERCISE_TYPE_META.multiple_choice;
  const locked = disabled || Boolean(result);
  const chineseText = useMemo(() => extractChineseSnippet(exercise.question), [exercise.question]);

  // --- REORDER state (indices into exercise.options) ---
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  useEffect(() => {
    if (etype !== "reorder") return;
    if (!value) {
      setPickedIndices([]);
    }
  }, [etype, exercise.id, value]);

  const handleReorderPick = (optIdx: number) => {
    if (locked || pickedIndices.includes(optIdx)) return;
    const next = [...pickedIndices, optIdx];
    setPickedIndices(next);
    onChange(next.map((i) => exercise.options[i]).join(" "));
  };

  const handleReorderRemove = (pos: number) => {
    if (locked) return;
    const next = pickedIndices.filter((_, idx) => idx !== pos);
    setPickedIndices(next);
    onChange(next.map((i) => exercise.options[i]).join(" "));
  };

  const handleReorderClear = () => {
    if (locked) return;
    setPickedIndices([]);
    onChange("");
  };

  // --- MATCHING state ---
  const pairs = useMemo(() => (etype === "matching" ? parseMatchingPairs(exercise.options) : []), [etype, exercise.options]);
  const shuffledRights = useMemo(
    () => (etype === "matching" ? seededShuffle(pairs.map((p) => p.right), exercise.id + pairs.length * 17) : []),
    [etype, pairs, exercise.id]
  );
  const [selectedLeftIdx, setSelectedLeftIdx] = useState<number | null>(null);
  const [matchedMap, setMatchedMap] = useState<Record<number, string>>({});

  useEffect(() => {
    if (etype !== "matching") return;
    if (!value) {
      setMatchedMap({});
      setSelectedLeftIdx(null);
    }
  }, [etype, exercise.id, value]);

  const emitMatchingAnswer = (nextMap: Record<number, string>) => {
    if (pairs.length > 0 && Object.keys(nextMap).length === pairs.length) {
      const serialized = pairs.map((p, i) => `${p.left}=>${nextMap[i]}`).join(" | ");
      onChange(serialized);
    } else {
      onChange("");
    }
  };

  const handleLeftClick = (leftIdx: number) => {
    if (locked) return;
    setSelectedLeftIdx((prev) => (prev === leftIdx ? null : leftIdx));
  };

  const handleRightClick = (rightText: string) => {
    if (locked) return;
    if (selectedLeftIdx === null) return;
    const nextMap: Record<number, string> = { ...matchedMap };
    // Remove rightText from any previous left index
    for (const key of Object.keys(nextMap)) {
      if (nextMap[Number(key)] === rightText) {
        delete nextMap[Number(key)];
      }
    }
    nextMap[selectedLeftIdx] = rightText;
    setMatchedMap(nextMap);
    // Auto-select next unpaired left item for smooth UX
    const nextUnpaired = pairs.findIndex((_, i) => i !== selectedLeftIdx && !nextMap[i]);
    setSelectedLeftIdx(nextUnpaired >= 0 ? nextUnpaired : null);
    emitMatchingAnswer(nextMap);
  };

  const handleClearMatching = () => {
    if (locked) return;
    setMatchedMap({});
    setSelectedLeftIdx(null);
    onChange("");
  };

  // --- FILL BLANK helper ---
  const blankParts = useMemo(() => {
    if (etype !== "fill_blank") return null;
    const split = exercise.question.split(/_{2,}|（\s*）|\(\s*\)|【\s*】/);
    return split.length >= 2 ? split : null;
  }, [etype, exercise.question]);

  return (
    <article className={`quiz-question-card iec-card iec-${etype}`}>
      <div className="iec-top-row">
        <div className="iec-top-left">
          <span className="quiz-question-number">Câu {index + 1}</span>
          <span className={`iec-type-badge iec-badge-${etype}`}>{meta.badge}</span>
        </div>
        {onSpeak && chineseText && (
          <button
            type="button"
            className="iec-speak-btn"
            onClick={() => onSpeak(chineseText)}
            title="Nghe phát âm câu tiếng Trung"
          >
            🔊 Nghe câu
          </button>
        )}
      </div>

      {/* Question Prompt */}
      {etype === "fill_blank" && blankParts ? (
        <h3 className="iec-question iec-blank-sentence">
          {blankParts.map((part, idx) => (
            <span key={idx}>
              {part}
              {idx < blankParts.length - 1 && (
                <span
                  className={`iec-blank-slot ${value ? "filled" : ""} ${
                    result ? (result.correct ? "correct" : "wrong") : ""
                  }`}
                >
                  {value || "______"}
                </span>
              )}
            </span>
          ))}
        </h3>
      ) : (
        <h3 className="iec-question">{exercise.question}</h3>
      )}

      <p className="iec-hint">{meta.hint}</p>

      {/* 1. TRUE / FALSE */}
      {etype === "true_false" && (
        <div className="iec-tf-grid">
          {exercise.options.map((option) => {
            const isTrueBtn = /đúng|✓|true|对/i.test(option);
            const selected = value === option;
            const isCorrectOpt = result && option === result.correct_answer;
            const isWrongSelected = result && selected && !result.correct;
            return (
              <button
                key={option}
                type="button"
                disabled={locked}
                className={`iec-tf-btn ${isTrueBtn ? "tf-true" : "tf-false"} ${selected ? "selected" : ""} ${
                  isCorrectOpt ? "correct" : ""
                } ${isWrongSelected ? "wrong" : ""}`}
                onClick={() => !locked && onChange(option)}
              >
                <span className="iec-tf-icon">{isTrueBtn ? "✓" : "✕"}</span>
                <span>{option}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 2. FILL IN THE BLANK (Word Bank) */}
      {etype === "fill_blank" && (
        <div className="iec-wordbank">
          {exercise.options.map((word) => {
            const selected = value === word;
            const isCorrectOpt = result && word === result.correct_answer;
            const isWrongSelected = result && selected && !result.correct;
            return (
              <button
                key={word}
                type="button"
                disabled={locked}
                className={`iec-word-chip ${selected ? "selected" : ""} ${isCorrectOpt ? "correct" : ""} ${
                  isWrongSelected ? "wrong" : ""
                }`}
                onClick={() => !locked && onChange(selected ? "" : word)}
              >
                {word}
              </button>
            );
          })}
        </div>
      )}

      {/* 3. REORDER SENTENCE */}
      {etype === "reorder" && (
        <div className="iec-reorder-wrap">
          <div className={`iec-reorder-tray ${pickedIndices.length > 0 ? "has-items" : ""}`}>
            {pickedIndices.length === 0 ? (
              <span className="iec-tray-placeholder">Bấm các thẻ từ bên dưới để ghép câu theo đúng thứ tự...</span>
            ) : (
              pickedIndices.map((optIdx, pos) => (
                <button
                  key={`${optIdx}-${pos}`}
                  type="button"
                  disabled={locked}
                  className="iec-tile iec-tile-placed"
                  onClick={() => handleReorderRemove(pos)}
                  title="Bấm để bỏ thẻ từ này"
                >
                  {exercise.options[optIdx]}
                </button>
              ))
            )}
          </div>
          {!locked && pickedIndices.length > 0 && (
            <div className="iec-reorder-controls">
              <button type="button" className="iec-reset-link" onClick={handleReorderClear}>
                ↺ Xếp lại từ đầu
              </button>
            </div>
          )}
          <div className="iec-reorder-pool">
            {exercise.options.map((word, optIdx) => {
              const used = pickedIndices.includes(optIdx);
              return (
                <button
                  key={`${word}-${optIdx}`}
                  type="button"
                  disabled={locked || used}
                  className={`iec-tile ${used ? "used" : ""}`}
                  onClick={() => handleReorderPick(optIdx)}
                >
                  {word}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. MATCHING PAIRS */}
      {etype === "matching" && (
        <div className="iec-matching-wrap">
          <div className="iec-matching-grid">
            <div className="iec-matching-col">
              <div className="iec-col-label">Cột A (Chọn trước)</div>
              {pairs.map((p, leftIdx) => {
                const isSelected = selectedLeftIdx === leftIdx;
                const pairedRight = matchedMap[leftIdx];
                const color = MATCH_COLORS[leftIdx % MATCH_COLORS.length];
                return (
                  <button
                    key={leftIdx}
                    type="button"
                    disabled={locked}
                    className={`iec-match-item ${isSelected ? "active" : ""} ${pairedRight ? "paired" : ""}`}
                    style={pairedRight ? { borderColor: color, background: `${color}12` } : undefined}
                    onClick={() => handleLeftClick(leftIdx)}
                  >
                    <span
                      className="iec-match-num"
                      style={pairedRight || isSelected ? { background: color, color: "#fff" } : undefined}
                    >
                      {leftIdx + 1}
                    </span>
                    <span className="iec-match-text">{p.left}</span>
                  </button>
                );
              })}
            </div>

            <div className="iec-matching-col">
              <div className="iec-col-label">Cột B (Chọn để nối)</div>
              {shuffledRights.map((rightText, rIdx) => {
                const matchedLeftEntry = Object.entries(matchedMap).find(([, r]) => r === rightText);
                const pairedLeftIdx = matchedLeftEntry ? Number(matchedLeftEntry[0]) : null;
                const color = pairedLeftIdx !== null ? MATCH_COLORS[pairedLeftIdx % MATCH_COLORS.length] : undefined;
                return (
                  <button
                    key={`${rightText}-${rIdx}`}
                    type="button"
                    disabled={locked}
                    className={`iec-match-item ${pairedLeftIdx !== null ? "paired" : ""}`}
                    style={color ? { borderColor: color, background: `${color}12` } : undefined}
                    onClick={() => handleRightClick(rightText)}
                  >
                    <span
                      className="iec-match-num"
                      style={color ? { background: color, color: "#fff" } : undefined}
                    >
                      {pairedLeftIdx !== null ? `${pairedLeftIdx + 1}` : String.fromCharCode(65 + rIdx)}
                    </span>
                    <span className="iec-match-text">{rightText}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="iec-matching-footer">
            <span>
              Đã nối <b>{Object.keys(matchedMap).length}/{pairs.length}</b> cặp
            </span>
            {!locked && Object.keys(matchedMap).length > 0 && (
              <button type="button" className="iec-reset-link" onClick={handleClearMatching}>
                ↺ Ghép lại từ đầu
              </button>
            )}
          </div>
        </div>
      )}

      {/* 5. MULTIPLE CHOICE (default) */}
      {(etype === "multiple_choice" || !EXERCISE_TYPE_META[etype]) && (
        <div className="quiz-options">
          {exercise.options.map((option) => {
            const selected = value === option;
            const correct = result && option === result.correct_answer;
            const wrongSelected = result && selected && !result.correct;
            let className = "quiz-option";
            if (selected) className += " selected";
            if (correct) className += " correct";
            if (wrongSelected) className += " wrong";
            return (
              <button
                type="button"
                className={className}
                key={option}
                disabled={locked}
                onClick={() => !locked && onChange(option)}
              >
                <span className="option-circle">{selected ? "●" : "○"}</span>
                <span>{option}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Feedback Banner */}
      {result && (
        <div className={result.correct ? "question-feedback correct" : "question-feedback wrong"}>
          <strong>{result.correct ? "✓ Chính xác" : "✕ Chưa chính xác"}</strong>
          {!result.correct && (
            <p>
              Đáp án đúng: <b>{formatReadableAnswer(etype, result.correct_answer)}</b>
            </p>
          )}
          {result.explanation_vi && <p>{result.explanation_vi}</p>}
        </div>
      )}
    </article>
  );
}
