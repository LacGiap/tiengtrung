import { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../services/api";
import { speakChineseSequence, stopChineseAudio } from "../utils/chineseTts";
import "./LessonAiDialoguePanel.css";

type LessonVocabChip = {
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
};

type AiDialogueLine = {
  speaker: string;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
};

type SavedAiDialogue = {
  id: number;
  lesson_id: number;
  scenario: string;
  title: string;
  lines: AiDialogueLine[];
  matched_vocabularies: string[];
  grammar_used: string[];
  total_lesson_vocab: number;
  vocab_coverage_percent: number;
  model_used: string;
  created_at: string | null;
};

type ListAiDialoguesResponse = {
  lesson_id: number;
  lesson_number: number;
  lesson_title: string;
  preset_scenarios: string[];
  lesson_vocabularies: LessonVocabChip[];
  lesson_grammar_titles: string[];
  dialogues: SavedAiDialogue[];
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<{ [index: number]: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

function normalizeZh(str: string): string {
  return str.replace(/[\s，。！？、,.!?;；:："'“”‘’（）()·\-—]/g, "").toLowerCase();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedHanzi(
  text: string,
  vocabMap: Map<string, LessonVocabChip>,
  sortedWords: string[],
  onPlay: (hanzi: string) => void
) {
  if (!sortedWords.length || !text) return text;
  const pattern = new RegExp(`(${sortedWords.map(escapeRegExp).join("|")})`, "g");
  const parts = text.split(pattern);
  return parts.map((part, idx) => {
    const meta = vocabMap.get(part);
    if (!meta) return <span key={idx}>{part}</span>;
    return (
      <mark
        key={idx}
        className="lad-vocab-hit"
        title={`${meta.hanzi} (${meta.pinyin}): ${meta.meaning_vi} — Bấm để nghe từ này`}
        onClick={(e) => {
          e.stopPropagation();
          onPlay(meta.hanzi);
        }}
      >
        {part}
      </mark>
    );
  });
}

export default function LessonAiDialoguePanel({
  lessonId,
  play,
}: {
  lessonId: number;
  play: (hanzi: string) => void;
}) {
  const [presets, setPresets] = useState<string[]>([
    "Tự động theo chủ đề bài học",
    "Ở lớp học cùng bạn bè",
    "Gặp gỡ bạn mới",
    "Đời sống hàng ngày",
    "Đi ăn / Mua sắm",
  ]);
  const [lessonVocabs, setLessonVocabs] = useState<LessonVocabChip[]>([]);
  const [dialogues, setDialogues] = useState<SavedAiDialogue[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [scenario, setScenario] = useState("Tự động theo chủ đề bài học");
  const [customScenario, setCustomScenario] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  // Roleplay state for active AI dialogue
  const [roleplayOpen, setRoleplayOpen] = useState(false);
  const [myRole, setMyRole] = useState("");
  const [turn, setTurn] = useState(0);
  const [spokenText, setSpokenText] = useState("");
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    let live = true;
    setError("");
    setRoleplayOpen(false);
    setTurn(0);
    setSpokenText("");
    void apiRequest(`/ai-tutor/lessons/${lessonId}/ai-dialogues`)
      .then((res) => {
        if (!live) return;
        const data = res as ListAiDialoguesResponse;
        if (data.preset_scenarios?.length) setPresets(data.preset_scenarios);
        setLessonVocabs(data.lesson_vocabularies || []);
        setDialogues(data.dialogues || []);
        setSelectedId(data.dialogues?.[0]?.id ?? null);
      })
      .catch(() => {
        /* Keep panel usable even if history fetch fails */
      });
    return () => {
      live = false;
      recRef.current?.abort();
    };
  }, [lessonId]);

  const activeDialogue = useMemo(
    () => dialogues.find((d) => d.id === selectedId) ?? dialogues[0] ?? null,
    [dialogues, selectedId]
  );

  const speakers = useMemo(
    () => (activeDialogue ? Array.from(new Set(activeDialogue.lines.map((l) => l.speaker).filter(Boolean))) : []),
    [activeDialogue]
  );

  const effectiveRole = myRole && speakers.includes(myRole) ? myRole : speakers[0] || "";

  const vocabMap = useMemo(() => {
    const map = new Map<string, LessonVocabChip>();
    for (const v of lessonVocabs) {
      if (v.hanzi) map.set(v.hanzi, v);
    }
    return map;
  }, [lessonVocabs]);

  const sortedVocabWords = useMemo(
    () => Array.from(vocabMap.keys()).sort((a, b) => b.length - a.length),
    [vocabMap]
  );

  async function handleGenerate() {
    if (generating) return;
    setGenerating(true);
    setError("");
    stopChineseAudio();
    const chosenScenario = customScenario.trim() || scenario;
    try {
      const created = (await apiRequest(`/ai-tutor/lessons/${lessonId}/ai-dialogues`, {
        method: "POST",
        body: JSON.stringify({ scenario: chosenScenario, turn_count: 6 }),
      })) as SavedAiDialogue;
      setDialogues((prev) => [created, ...prev.filter((d) => d.id !== created.id)].slice(0, 10));
      setSelectedId(created.id);
      setRoleplayOpen(false);
      setTurn(0);
      setSpokenText("");
      setMicError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa tạo được hội thoại AI. Bạn hãy thử lại nhé.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/ai-tutor/lessons/${lessonId}/ai-dialogues/${id}`, { method: "DELETE" });
      setDialogues((prev) => {
        const next = prev.filter((d) => d.id !== id);
        if (selectedId === id) setSelectedId(next[0]?.id ?? null);
        return next;
      });
    } catch {
      /* Ignore delete error silently */
    }
  }

  function startMic() {
    setMicError("");
    const sw = window as unknown as SpeechWindow;
    const Ctor = sw.SpeechRecognition || sw.webkitSpeechRecognition;
    if (!Ctor) {
      setMicError("Trình duyệt không hỗ trợ nhận diện micro. Bạn có thể gõ câu chữ Hán vào ô bên dưới.");
      return;
    }
    if (recording) {
      recRef.current?.abort();
      setRecording(false);
      return;
    }
    recRef.current?.abort();
    stopChineseAudio();
    try {
      const rec = new Ctor();
      rec.lang = "zh-CN";
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const heard = String(ev.results?.[0]?.[0]?.transcript || "").trim();
        if (heard) setSpokenText(heard);
      };
      rec.onerror = (ev) => {
        if (ev.error !== "aborted") {
          setMicError("Chưa nghe rõ giọng nói. Hãy kiểm tra quyền micro hoặc nhập tay câu chữ Hán.");
        }
        setRecording(false);
      };
      rec.onend = () => setRecording(false);
      recRef.current = rec;
      setRecording(true);
      rec.start();
    } catch {
      setRecording(false);
      setMicError("Không mở được micro trên thiết bị này.");
    }
  }

  const currentLine = activeDialogue?.lines[turn] ?? null;
  const isMyTurn = Boolean(currentLine && currentLine.speaker === effectiveRole);
  const isMatchedLine =
    Boolean(currentLine && spokenText.trim()) &&
    normalizeZh(spokenText) === normalizeZh(currentLine!.hanzi);

  return (
    <section className="lad-shell" aria-label="AI tạo thêm hội thoại theo nội dung bài học">
      <div className="lad-head">
        <div>
          <span className="lad-badge">✨ HỘI THOẠI MỞ RỘNG DO AI TẠO · RÀNG BUỘC THEO BÀI</span>
          <h3>Tạo thêm hội thoại mới bám sát từ vựng & ngữ pháp bài này</h3>
          <p>
            AI được ràng buộc chỉ sử dụng từ mới ({lessonVocabs.length} từ) và mẫu câu của bài học hiện tại, sau đó
            hệ thống tự kiểm định tỷ lệ phủ từ mới và tô sáng trực tiếp trên từng câu thoại.
          </p>
        </div>
      </div>

      <div className="lad-controls">
        <div className="lad-presets" role="group" aria-label="Chọn bối cảnh nhanh">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`lad-preset-pill ${!customScenario.trim() && scenario === preset ? "is-active" : ""}`}
              onClick={() => {
                setScenario(preset);
                setCustomScenario("");
              }}
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="lad-gen-row">
          <input
            type="text"
            className="lad-custom-input"
            value={customScenario}
            maxLength={120}
            onChange={(e) => setCustomScenario(e.target.value)}
            placeholder="Hoặc tự nhập tình huống ngắn (VD: Gặp thầy Vương ở thư viện)..."
          />
          <button
            type="button"
            className="lad-gen-btn"
            disabled={generating}
            onClick={() => void handleGenerate()}
          >
            {generating ? "⏳ Đang tạo & kiểm định từ mới..." : "✨ AI tạo thêm hội thoại mới"}
          </button>
        </div>

        {error && (
          <p className="lad-error" role="alert">
            {error}
          </p>
        )}
      </div>

      {dialogues.length > 1 && (
        <div className="lad-saved-tabs">
          <small>Hội thoại AI đã tạo cho bài này:</small>
          <div className="lad-saved-list">
            {dialogues.map((item, idx) => (
              <div key={item.id} className={`lad-saved-pill ${activeDialogue?.id === item.id ? "is-active" : ""}`}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(item.id);
                    setRoleplayOpen(false);
                    setTurn(0);
                    setSpokenText("");
                  }}
                >
                  #{dialogues.length - idx} · {item.scenario} ({item.vocab_coverage_percent}%)
                </button>
                <button
                  type="button"
                  className="lad-del-btn"
                  aria-label="Xóa hội thoại này"
                  title="Xóa hội thoại AI này"
                  onClick={() => void handleDelete(item.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeDialogue && (
        <div className="lad-card">
          <div className="lad-card-top">
            <div>
              <h4>{activeDialogue.title}</h4>
              <small>Bối cảnh: {activeDialogue.scenario}</small>
            </div>
            <div className="lad-verify-pill">
              ✓ Đã lồng ghép <strong>{activeDialogue.matched_vocabularies.length}/{activeDialogue.total_lesson_vocab}</strong>{" "}
              từ mới của bài ({activeDialogue.vocab_coverage_percent}%)
            </div>
          </div>

          {activeDialogue.matched_vocabularies.length > 0 && (
            <div className="lad-vocab-strip">
              <span>Từ mới của bài xuất hiện trong hội thoại:</span>
              {activeDialogue.matched_vocabularies.map((word) => {
                const info = vocabMap.get(word);
                return (
                  <button
                    key={word}
                    type="button"
                    className="lad-vocab-chip zh-songti"
                    title={info ? `${info.pinyin} — ${info.meaning_vi}` : "Bấm để nghe"}
                    onClick={() => play(word)}
                  >
                    {word}
                    {info?.pinyin ? <small> {info.pinyin}</small> : null}
                  </button>
                );
              })}
            </div>
          )}

          <div className="lad-lines">
            {activeDialogue.lines.map((line, idx) => (
              <article key={idx} className="lad-line-row">
                <span className="lad-speaker">{line.speaker}</span>
                <div className="lad-line-body">
                  <strong className="zh-songti">
                    {renderHighlightedHanzi(line.hanzi, vocabMap, sortedVocabWords, play)}
                  </strong>
                  {line.pinyin && <p className="lad-pinyin">{line.pinyin}</p>}
                  {line.meaning_vi && <small className="lad-meaning">{line.meaning_vi}</small>}
                </div>
                <button
                  type="button"
                  className="lad-speak-btn"
                  aria-label="Nghe câu thoại"
                  onClick={() => play(line.hanzi)}
                >
                  🔊
                </button>
              </article>
            ))}
          </div>

          <div className="lad-actions">
            <button
              type="button"
              className="lad-btn-outline"
              onClick={() => speakChineseSequence(activeDialogue.lines.map((l) => l.hanzi), { rate: 0.88 })}
            >
              ▶ Nghe cả đoạn hội thoại AI
            </button>
            <button
              type="button"
              className="lad-btn-coral"
              onClick={() => {
                setRoleplayOpen((v) => !v);
                setTurn(0);
                setSpokenText("");
                setMicError("");
              }}
            >
              🎭 {roleplayOpen ? "Đóng luyện phân vai" : "Luyện phân vai bằng micro"}
            </button>
          </div>

          {roleplayOpen && currentLine && (
            <div className="lad-roleplay">
              <div className="lad-role-top">
                <span>Bạn đóng vai:</span>
                {speakers.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    className={effectiveRole === sp ? "is-selected" : ""}
                    onClick={() => {
                      setMyRole(sp);
                      setTurn(0);
                      setSpokenText("");
                    }}
                  >
                    {sp}
                  </button>
                ))}
              </div>

              <div className="lad-role-box">
                <small>
                  Lượt {turn + 1}/{activeDialogue.lines.length} · Vai <b>{currentLine.speaker}</b>
                </small>
                <div className="lad-role-hanzi zh-songti">{currentLine.hanzi}</div>
                <p className="lad-role-meta">
                  {currentLine.pinyin} · {currentLine.meaning_vi}
                </p>

                {isMyTurn ? (
                  <>
                    <div className="lad-role-btns">
                      <button type="button" className="lad-btn-outline" onClick={() => play(currentLine.hanzi)}>
                        🔊 Nghe mẫu
                      </button>
                      <button
                        type="button"
                        className={`lad-btn-coral ${recording ? "is-recording" : ""}`}
                        onClick={startMic}
                      >
                        {recording ? "⏹ Đang lắng nghe..." : "🎙 Bấm nói câu của bạn"}
                      </button>
                    </div>
                    <input
                      type="text"
                      className="lad-role-input"
                      value={spokenText}
                      onChange={(e) => setSpokenText(e.target.value)}
                      placeholder="Câu micro nhận diện được (hoặc gõ chữ Hán đối chiếu)..."
                    />
                    {spokenText.trim() && (
                      <p className={`lad-role-match ${isMatchedLine ? "ok" : "retry"}`}>
                        {isMatchedLine
                          ? "✓ Tuyệt vời! Câu bạn đọc khớp chính xác với câu mẫu."
                          : "Chưa khớp hoàn toàn — hãy nghe mẫu rồi thử đọc lại nhé!"}
                      </p>
                    )}
                    {micError && <p className="lad-error">{micError}</p>}
                  </>
                ) : (
                  <button type="button" className="lad-btn-outline" onClick={() => play(currentLine.hanzi)}>
                    🔊 Nghe {currentLine.speaker} nói lượt này
                  </button>
                )}

                <button
                  type="button"
                  className="lad-next-turn"
                  onClick={() => {
                    if (turn < activeDialogue.lines.length - 1) {
                      setTurn((t) => t + 1);
                      setSpokenText("");
                    } else {
                      setTurn(0);
                      setSpokenText("");
                    }
                  }}
                >
                  {turn < activeDialogue.lines.length - 1 ? "Lượt tiếp theo →" : "↻ Luyện lại từ đầu"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
