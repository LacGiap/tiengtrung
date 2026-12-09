import { useState } from "react";
import { EXERCISE_TYPE_META } from "./InteractiveExerciseCard";

export type ExerciseDraftPayload = {
  exercise_type: string;
  question: string;
  options: string[];
  correct_answer: string;
  explanation_vi: string | null;
};

type Props = {
  initial?: Partial<ExerciseDraftPayload>;
  saving?: boolean;
  submitLabel: string;
  onSubmit: (payload: ExerciseDraftPayload) => Promise<void> | void;
  onCancel?: () => void;
};

const TF_OPTIONS = ["Đúng (✓)", "Sai (✗)"];

function parsePairs(options: string[]): Array<{ left: string; right: string }> {
  const rows = options
    .map((raw) => {
      const sep = raw.includes("|||") ? "|||" : raw.includes("=>") ? "=>" : "::";
      const idx = raw.indexOf(sep);
      if (idx === -1) return { left: raw.trim(), right: "" };
      return { left: raw.slice(0, idx).trim(), right: raw.slice(idx + sep.length).trim() };
    })
    .filter((r) => r.left || r.right);
  while (rows.length < 3) rows.push({ left: "", right: "" });
  return rows;
}

export default function TeacherExerciseEditorForm({
  initial,
  saving = false,
  submitLabel,
  onSubmit,
  onCancel,
}: Props) {
  const [etype, setEtype] = useState<string>(initial?.exercise_type || "multiple_choice");
  const [question, setQuestion] = useState<string>(initial?.question || "");
  const [options, setOptions] = useState<string[]>(() => {
    const src = initial?.options?.length ? [...initial.options] : ["", "", "", ""];
    while (src.length < 4 && (initial?.exercise_type || "multiple_choice") === "multiple_choice") {
      src.push("");
    }
    return src;
  });
  const [reorderText, setReorderText] = useState<string>(() =>
    initial?.exercise_type === "reorder" && initial.options?.length ? initial.options.join(" / ") : ""
  );
  const [pairs, setPairs] = useState<Array<{ left: string; right: string }>>(() =>
    initial?.exercise_type === "matching" ? parsePairs(initial.options || []) : [
      { left: "", right: "" },
      { left: "", right: "" },
      { left: "", right: "" },
    ]
  );
  const [correctAnswer, setCorrectAnswer] = useState<string>(initial?.correct_answer || "");
  const [explanation, setExplanation] = useState<string>(initial?.explanation_vi || "");
  const [localError, setLocalError] = useState<string>("");

  const handleTypeChange = (nextType: string) => {
    setEtype(nextType);
    setLocalError("");
    if (nextType === "true_false") {
      setOptions([...TF_OPTIONS]);
      if (!TF_OPTIONS.includes(correctAnswer)) setCorrectAnswer(TF_OPTIONS[0]);
    } else if (nextType === "multiple_choice" || nextType === "fill_blank") {
      if (options.length < 2 || options.join("|") === TF_OPTIONS.join("|")) {
        setOptions(["", "", "", ""]);
        setCorrectAnswer("");
      }
    } else if (nextType === "reorder") {
      if (!reorderText && options.some(Boolean) && options.join("|") !== TF_OPTIONS.join("|")) {
        setReorderText(options.filter(Boolean).join(" / "));
      }
    }
  };

  const handleSubmit = async () => {
    setLocalError("");
    if (!question.trim()) {
      setLocalError("Vui lòng nhập nội dung câu hỏi / yêu cầu.");
      return;
    }

    let finalOptions: string[] = [];
    let finalAnswer = correctAnswer.trim();

    if (etype === "true_false") {
      finalOptions = [...TF_OPTIONS];
      finalAnswer = TF_OPTIONS.includes(finalAnswer) ? finalAnswer : TF_OPTIONS[0];
    } else if (etype === "reorder") {
      finalOptions = reorderText
        .split(/[/\n,，]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (finalOptions.length < 2) {
        setLocalError("Bài sắp xếp câu cần ít nhất 2 thẻ từ (ngăn cách bằng dấu /).");
        return;
      }
      if (!finalAnswer) {
        setLocalError("Vui lòng nhập câu hoàn chỉnh đúng thứ tự.");
        return;
      }
    } else if (etype === "matching") {
      const validPairs = pairs
        .map((p) => ({ left: p.left.trim(), right: p.right.trim() }))
        .filter((p) => p.left && p.right);
      if (validPairs.length < 2) {
        setLocalError("Bài ghép cặp cần ít nhất 2 cặp đầy đủ vế trái và vế phải.");
        return;
      }
      finalOptions = validPairs.map((p) => `${p.left} ||| ${p.right}`);
      finalAnswer = validPairs.map((p) => `${p.left}=>${p.right}`).join(" | ");
    } else {
      finalOptions = options.map((o) => o.trim()).filter(Boolean);
      if (finalOptions.length < 2) {
        setLocalError("Cần ít nhất 2 lựa chọn.");
        return;
      }
      if (!finalAnswer || !finalOptions.includes(finalAnswer)) {
        setLocalError("Vui lòng chọn đáp án đúng trong danh sách lựa chọn.");
        return;
      }
    }

    await onSubmit({
      exercise_type: etype,
      question: question.trim(),
      options: finalOptions,
      correct_answer: finalAnswer,
      explanation_vi: explanation.trim() || null,
    });
  };

  return (
    <div className="teacher-quiz-form">
      {localError && (
        <div style={{ padding: "8px 12px", borderRadius: 8, background: "#fef2f2", color: "#b91c1c", fontSize: 13, fontWeight: 600 }}>
          {localError}
        </div>
      )}

      <label>Dạng bài tập (theo sách giáo trình)</label>
      <select value={etype} onChange={(e) => handleTypeChange(e.target.value)}>
        {Object.entries(EXERCISE_TYPE_META).map(([key, meta]) => (
          <option key={key} value={key}>
            {meta.label}
          </option>
        ))}
      </select>

      <label>
        {etype === "fill_blank"
          ? "Câu hỏi có chỗ trống (dùng ____ để đánh dấu chỗ cần điền)"
          : etype === "true_false"
          ? "Câu phát biểu cần phán đoán Đúng / Sai"
          : etype === "reorder"
          ? "Yêu cầu / Gợi ý câu cần sắp xếp"
          : etype === "matching"
          ? "Tiêu đề bài ghép cặp"
          : "Nội dung câu hỏi"}
      </label>
      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        rows={2}
        placeholder={
          etype === "fill_blank"
            ? "VD: 我们____打车去吧。"
            : etype === "true_false"
            ? "VD: 刘明今天没去医院上班。"
            : etype === "reorder"
            ? "VD: Sắp xếp các từ sau thành câu hoàn chỉnh"
            : etype === "matching"
            ? "VD: Ghép câu hỏi bên trái với câu trả lời phù hợp bên phải"
            : "Nhập nội dung câu hỏi"
        }
      />

      {etype === "true_false" && (
        <>
          <label>Đáp án đúng</label>
          <div style={{ display: "flex", gap: 10 }}>
            {TF_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                className={correctAnswer === opt ? "primary" : ""}
                style={{ flex: 1, padding: "10px 14px", borderRadius: 10 }}
                onClick={() => setCorrectAnswer(opt)}
              >
                {opt}
              </button>
            ))}
          </div>
        </>
      )}

      {(etype === "multiple_choice" || etype === "fill_blank") && (
        <>
          <label>{etype === "fill_blank" ? "Khung từ cho sẵn (选词填空)" : "Các lựa chọn"}</label>
          <div className="teacher-quiz-options-edit">
            {options.map((option, idx) => (
              <div className="teacher-option-edit-row" key={idx}>
                <span>{String.fromCharCode(65 + idx)}</span>
                <input
                  value={option}
                  onChange={(e) =>
                    setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={etype === "fill_blank" ? `Từ #${idx + 1}` : `Đáp án ${idx + 1}`}
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    className="danger"
                    style={{ padding: "6px 10px" }}
                    onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
          {options.length < 8 && (
            <button
              type="button"
              style={{ alignSelf: "flex-start", fontSize: 12.5, padding: "6px 12px" }}
              onClick={() => setOptions((prev) => [...prev, ""])}
            >
              + Thêm lựa chọn
            </button>
          )}

          <label>Đáp án đúng</label>
          <select value={correctAnswer} onChange={(e) => setCorrectAnswer(e.target.value)}>
            <option value="">-- Chọn đáp án đúng --</option>
            {options
              .map((o) => o.trim())
              .filter(Boolean)
              .map((option, idx) => (
                <option key={`${option}-${idx}`} value={option}>
                  {option}
                </option>
              ))}
          </select>
        </>
      )}

      {etype === "reorder" && (
        <>
          <label>Các thẻ từ rời (ngăn cách bằng dấu / — giữ nguyên thứ tự xáo trộn trong sách)</label>
          <input
            value={reorderText}
            onChange={(e) => setReorderText(e.target.value)}
            placeholder="VD: 打车 / 我们 / 去吧 / 还是"
          />
          <label>Câu đáp án đúng sau khi sắp xếp</label>
          <input
            value={correctAnswer}
            onChange={(e) => setCorrectAnswer(e.target.value)}
            placeholder="VD: 我们还是打车去吧。"
          />
        </>
      )}

      {etype === "matching" && (
        <>
          <label>Danh sách cặp đúng (hệ thống tự xáo trộn cột B cho học viên nối)</label>
          <div style={{ display: "grid", gap: 8 }}>
            {pairs.map((pair, idx) => (
              <div
                key={idx}
                style={{ display: "grid", gridTemplateColumns: "1fr 24px 1fr auto", gap: 8, alignItems: "center" }}
              >
                <input
                  value={pair.left}
                  onChange={(e) =>
                    setPairs((prev) => prev.map((p, i) => (i === idx ? { ...p, left: e.target.value } : p)))
                  }
                  placeholder={`Cột A #${idx + 1} (VD: 这儿好打车吗？)`}
                />
                <span style={{ textAlign: "center", fontWeight: 700, color: "#78716c" }}>↔</span>
                <input
                  value={pair.right}
                  onChange={(e) =>
                    setPairs((prev) => prev.map((p, i) => (i === idx ? { ...p, right: e.target.value } : p)))
                  }
                  placeholder={`Cột B #${idx + 1} (VD: 好打车。)`}
                />
                {pairs.length > 2 && (
                  <button
                    type="button"
                    className="danger"
                    style={{ padding: "6px 10px" }}
                    onClick={() => setPairs((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
          {pairs.length < 8 && (
            <button
              type="button"
              style={{ alignSelf: "flex-start", fontSize: 12.5, padding: "6px 12px" }}
              onClick={() => setPairs((prev) => [...prev, { left: "", right: "" }])}
            >
              + Thêm cặp nối
            </button>
          )}
        </>
      )}

      <label>Giải thích tiếng Việt</label>
      <textarea
        value={explanation}
        onChange={(e) => setExplanation(e.target.value)}
        rows={2}
        placeholder="Giải thích ngắn gọn tại sao đáp án này đúng (có thể để trống)"
      />

      <div className="teacher-row-actions">
        <button type="button" className="primary" disabled={saving} onClick={() => void handleSubmit()}>
          {saving ? "Đang lưu..." : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Hủy
          </button>
        )}
      </div>
    </div>
  );
}
