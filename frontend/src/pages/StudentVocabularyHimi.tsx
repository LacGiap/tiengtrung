import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../services/api";
import { assessReading, normalizePracticeText } from "./lessonPracticeFeedback";

export type VocabWord = {
  id: number;
  lesson_id: number;
  order_index: number;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  word_type: string | null;
  example_hanzi: string | null;
  example_pinyin: string | null;
  example_meaning_vi: string | null;
};

type LessonInfo = {
  id: number;
  lesson_number: number;
  title: string;
  objective: string | null;
};

type Props = {
  word: VocabWord;
  allWords: VocabWord[];
  wordIndex: number;
  lesson: LessonInfo;
  currentLevel: string;
  playingWordId: number | null;
  recognizedText?: string;
  speechError: string;
  onListen: (hanzi: string) => void;
  onPractice: (word: VocabWord) => void;
  onOpenDetail: (word: VocabWord) => void;
  onJumpToWord: (index: number) => void;
};

type ExampleAnswer = { answer: string };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Không tạo được ví dụ. Hãy thử lại sau.";
}

/**
 * Uses the existing authenticated /ai/context-explain route.
 * Generated examples are displayed in student state only, never written
 * into teacher-reviewed Vocabulary / VocabularyExample tables.
 */
export default function StudentVocabularyHimi({
  word, allWords, wordIndex, lesson, currentLevel, playingWordId,
  recognizedText, speechError,
  onListen, onPractice, onOpenDetail, onJumpToWord,
}: Props) {
  const [generatedText, setGeneratedText] = useState("");
  const [busy, setBusy] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const reading = recognizedText ? assessReading(word.hanzi, word.pinyin, recognizedText) : null;
  const characters = Array.from(word.hanzi).filter(normalizePracticeText);

  useEffect(() => () => { pending.current?.abort(); }, []);

  async function generateExamples() {
    if (busy) return;
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setBusy(true);
    setGenerationError("");
    try {
      const request = {
        question: [
          `Bạn là gia sư AI 小语. Hãy tạo đúng 3 câu ví dụ tiếng Trung MỚI, phù hợp trình độ NEW HSK 1 (3.0), sử dụng từ “${word.hanzi}” (${word.pinyin}, nghĩa: ${word.meaning_vi}).`,
          `Đúng ngữ cảnh Bài ${lesson.lesson_number}: ${lesson.title}.`,
          "Không chép nguyên câu ví dụ đã có trong sách. Dùng từ ngữ dễ hiểu đối với người mới bắt đầu.",
          "CHỈ viết 3 dòng đánh số 1., 2., 3.; mỗi dòng theo mẫu: Chữ Hán | Pinyin có dấu thanh | Nghĩa tiếng Việt.",
          "Không tạo kiến thức không chắc chắn. Không tự nhận ví dụ là nguyên văn giáo trình.",
        ].join("\n"),
        current_level: currentLevel,
        lesson: {
          lesson_id: lesson.id,
          lesson_number: lesson.lesson_number,
          lesson_title: lesson.title,
          lesson_objective: lesson.objective,
        },
        vocabulary: {
          hanzi: word.hanzi,
          pinyin: word.pinyin,
          meaning_vi: word.meaning_vi,
          word_type: word.word_type,
          example_hanzi: word.example_hanzi,
          example_pinyin: word.example_pinyin,
          example_meaning_vi: word.example_meaning_vi,
        },
      };
      const result = await apiRequest("/ai/context-explain", {
        method: "POST",
        body: JSON.stringify(request),
        signal: controller.signal,
      }) as ExampleAnswer;
      if (!result?.answer?.trim()) throw new Error("小语 chưa trả về ví dụ. Hãy thử lại.");
      setGeneratedText(result.answer.trim());
    } catch (error) {
      if (!controller.signal.aborted) setGenerationError(errorMessage(error));
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <section className="si-himi-word" aria-labelledby="si-word-title">
      <div className="si-himi-intro">
        <span className="si-himi-pill">TỪ MỚI · {String(wordIndex + 1).padStart(2, "0")} / {allWords.length}</span>
        <h1 id="si-word-title">Học từ vựng cùng 小语</h1>
        <p>Mỗi từ có sẵn phần nghe, nói và ví dụ. Bấm vào từ khác để chuyển nhanh.</p>
      </div>

      <div className="si-himi-tabs" role="group" aria-label="Chọn từ vựng trong bài">
        {allWords.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={index === wordIndex ? "selected" : ""}
            onClick={() => onJumpToWord(index)}
            aria-pressed={index === wordIndex}
            title={`${item.hanzi} · ${item.meaning_vi}`}
          >{item.hanzi}</button>
        ))}
      </div>

      <div className="si-himi-main-grid">
        <article className="si-himi-hanzi-card" aria-label={`Từ ${word.hanzi}`}>
          <span className="si-himi-overline">CHỮ HÁN · HANZI</span>
          <div className="si-himi-big-hanzi" lang="zh">{Array.from(word.hanzi).map((character, index) => {
            const position = Array.from(word.hanzi).slice(0, index).filter(normalizePracticeText).length;
            const mismatch = normalizePracticeText(character) && reading?.pairs.some((pair) => pair.index === position && pair.wrong);
            return mismatch ? <button key={index} type="button" className="si-reading-mismatch"
              aria-label={`Nghe lại chữ ${character}`} onClick={() => onListen(character)}>{character}</button>
              : <span key={index}>{character}</span>;
          })}</div>
          <div className="si-himi-pinyin">{word.pinyin}</div>
          <div className="si-himi-audio-buttons">
            <button type="button" className="si-himi-circle-audio" aria-label={`Nghe phát âm ${word.hanzi}`} onClick={() => onListen(word.hanzi)}>🔊</button>
            <button
              type="button"
              className="si-himi-mic-button"
              disabled={playingWordId !== null}
              onClick={() => onPractice(word)}
            >{playingWordId === word.id ? "🎙 Đang nghe..." : "🎙 Đọc từ này"}</button>
          </div>
          {recognizedText && reading && (
            <div className="si-himi-recognition" aria-live="polite">
              <small>Trình duyệt nhận diện</small>
              <strong aria-label={recognizedText}>{reading.pairs.map((pair, index) => {
                const sample = pair.index === null ? word.hanzi : characters[pair.index];
                return pair.wrong ? <button key={index} type="button" className="si-reading-mismatch"
                  aria-label={`${pair.actual || "Bỏ sót"} · Nghe mẫu ${sample}`}
                  onClick={() => onListen(sample)}>{pair.actual || "—"}</button>
                  : <span key={index}>{pair.actual}</span>;
              })}</strong>
              <span>Mức khớp theo thứ tự: {reading.score}%</span>
            </div>
          )}
          {speechError && <p role="alert" className="si-himi-error">{speechError}</p>}
          <small className="si-himi-note">Nhận diện văn bản không phải chấm thanh điệu hoặc chất lượng âm thanh.</small>
        </article>

        <article className="si-himi-meaning-card">
          <div className="si-himi-meaning-heading">
            <strong>📖 Nghĩa của từ</strong>
            {word.word_type && <span>{word.word_type}</span>}
          </div>
          <div className="si-himi-meaning-box">{word.meaning_vi}</div>
          <div className="si-himi-card-actions">
            <button type="button" onClick={() => onOpenDetail(word)}>📚 Xem chi tiết và hỏi AI</button>
            <button type="button" onClick={() => onListen(word.hanzi)}>🔊 Nghe lại</button>
          </div>
          <div className="si-himi-tip">💡 <strong>Gợi ý:</strong> Nghe mẫu một lần, đọc theo Pinyin, rồi bấm micro để thử nói.</div>
        </article>
      </div>

      <article className="si-himi-example-card">
        <div className="si-himi-section-header">
          <div>
            <span className="si-himi-icon">💬</span>
            <strong>Ví dụ đã lưu trong bài học</strong>
          </div>
          {word.example_hanzi && <button type="button" aria-label="Nghe ví dụ" onClick={() => onListen(word.example_hanzi || "")}>🔊</button>}
        </div>
        {word.example_hanzi ? (
          <div className="si-himi-existing-example">
            <strong>{word.example_hanzi}</strong>
            {word.example_pinyin && <span>{word.example_pinyin}</span>}
            {word.example_meaning_vi && <p>{word.example_meaning_vi}</p>}
            <div className="si-himi-existing-actions">
              <button type="button" onClick={() => onListen(word.example_hanzi || "")}>🔊 Nghe câu ví dụ</button>
            </div>
          </div>
        ) : (
          <p className="si-himi-no-example">Từ này chưa có ví dụ được lưu trong bài. Cậu có thể nhờ 小语 tạo thêm ví dụ tham khảo.</p>
        )}
        <div className="si-himi-ai-panel">
          <div className="si-himi-ai-panel-heading">
            <div>
              <strong>Mở rộng câu ví dụ cùng 小语</strong>
              <small>Gợi ý thêm mẫu câu giao tiếp thực tế với từ “{word.hanzi}”</small>
            </div>
            <button type="button" disabled={busy} className="si-himi-generate" onClick={() => void generateExamples()}>
              {busy ? "小语 đang tạo..." : generatedText ? "↻ Tạo ví dụ khác" : "Tạo thêm ví dụ"}
            </button>
          </div>
          {generationError && <p role="alert" className="si-himi-error">{generationError}</p>}
          {generatedText && (
            <div className="si-himi-generated" aria-live="polite">
              <span className="si-himi-ai-tag">VÍ DỤ MỞ RỘNG · 小语 AI</span>
              <div>{generatedText}</div>
            </div>
          )}
        </div>
      </article>
    </section>
  );
}
