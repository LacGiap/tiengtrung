import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { apiRequest } from "../services/api";
import "./LessonDialogues.css";
import "./LessonRoleplayAI.css";

type LessonSectionLine = {
  id: number;
  section_id: number;
  speaker: string | null;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  order_index: number;
  source_pdf_page: number | null;
};

type LessonSection = {
  id: number;
  lesson_id: number;
  section_key: string;
  section_type: string;
  title: string | null;
  order_index: number;
  source_type: string;
  source_pdf_page: number | null;
  lines: LessonSectionLine[];
};

type Props = { lessonId: number };

type PracticeState = {
  sectionId: number;
  userSpeaker: string;
  lineIndex: number;
  transcript: string;
};

type Feedback = {
  kind: "good" | "retry";
  text: string;
};

type AIFeedback = {
  feedback_source: "comparison" | "ai";
  is_text_match: boolean;
  recognized_text: string;
  expected_hanzi: string;
  expected_pinyin: string;
  expected_meaning_vi: string;
  feedback_vi: string;
  issues: string[];
  practice_tip_vi: string;
  disclaimer_vi: string;
};

type SpeechRecognitionEventLike = {
  results: ArrayLike<{ [index: number]: { transcript: string } }>;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

function sourceLabel(sourceType: string): string {
  if (sourceType === "textbook") return "Nội dung giáo trình";
  if (sourceType === "ai_generated") return "AI bổ trợ";
  return "Nguồn chưa xác định";
}

function normalizeChinese(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s，。！？、；：,.!?;:“”‘’"'（）()…—-]/g, "");
}

// Chỉ so sánh chữ được nhận diện với câu gốc; không đánh giá âm vị/thanh điệu.
function checkTranscript(spoken: string, expected: string): Feedback {
  const actual = Array.from(normalizeChinese(spoken));
  const target = Array.from(normalizeChinese(expected));
  if (actual.length === 0) {
    return { kind: "retry", text: "Chưa nhận được nội dung. Hãy đọc lại hoặc nhập câu để đối chiếu." };
  }
  if (target.length === 0) {
    return { kind: "retry", text: "Câu mẫu hiện chưa có nội dung để đối chiếu." };
  }

  let previous = Array.from({ length: target.length + 1 }, (_, i) => i);
  for (let i = 1; i <= actual.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= target.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (actual[i - 1] === target[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }

  const distance = previous[target.length];
  const similarity = 1 - distance / Math.max(actual.length, target.length);
  if (similarity >= 0.9) {
    return {
      kind: "good",
      text: "Nội dung được nhận diện khá khớp với câu mẫu. Hãy tiếp tục chú ý thanh điệu nhé!",
    };
  }
  return {
    kind: "retry",
    text: "Nội dung nhận diện còn khác câu mẫu. Hãy nghe mẫu, nhìn Pinyin rồi thử lại.",
  };
}

function getSpeakers(section: LessonSection): string[] {
  return Array.from(new Set(section.lines.map((line) => line.speaker).filter((s): s is string => Boolean(s))));
}

export default function LessonDialogues({ lessonId }: Props) {
  const [sections, setSections] = useState<LessonSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [speechError, setSpeechError] = useState("");
  const [speakingLineId, setSpeakingLineId] = useState<number | null>(null);
  const [roleChoices, setRoleChoices] = useState<Record<number, string>>({});
  const [practice, setPractice] = useState<PracticeState | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [micError, setMicError] = useState("");
  const [aiFeedback, setAIFeedback] = useState<AIFeedback | null>(null);
  const [aiLoading, setAILoading] = useState(false);
  const [aiError, setAIError] = useState("");
  const aiRequestRef = useRef<AbortController | null>(null);
  const [isListening, setIsListening] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const audioSupported = typeof window !== "undefined" && "speechSynthesis" in window;
  const speechWindow = typeof window !== "undefined" ? (window as SpeechWindow) : null;
  const Recognition = speechWindow?.SpeechRecognition ?? speechWindow?.webkitSpeechRecognition;
  const micSupported = Boolean(Recognition);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setSections([]);
    setPractice(null);
    setFeedback(null);
    setSpeechError("");
    setMicError("");
    setIsListening(false);
    aiRequestRef.current?.abort();
    aiRequestRef.current = null;
    setAIFeedback(null);
    setAILoading(false);
    setAIError("");
    utteranceRef.current = null;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    if (audioSupported) window.speechSynthesis.cancel();

    if (!Number.isInteger(lessonId) || lessonId <= 0) {
      setError("Mã bài học không hợp lệ.");
      setLoading(false);
      return () => { active = false; };
    }

    apiRequest(`/learning/lessons/${lessonId}/sections`)
      .then((data: unknown) => {
        if (!active) return;
        if (!Array.isArray(data)) throw new Error("API trả về dữ liệu bài khóa không hợp lệ.");
        const normalized = (data as LessonSection[])
          .map((section) => ({
            ...section,
            lines: [...(section.lines ?? [])].sort((a, b) => a.order_index - b.order_index),
          }))
          .sort((a, b) => a.order_index - b.order_index);
        setSections(normalized);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Không tải được bài khóa. Vui lòng thử lại.");
      })
      .finally(() => { if (active) setLoading(false); });

    return () => {
      active = false;
      aiRequestRef.current?.abort();
      aiRequestRef.current = null;
      utteranceRef.current = null;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      if (audioSupported) window.speechSynthesis.cancel();
    };
  }, [lessonId, audioSupported]);

  function clearAI() {
    aiRequestRef.current?.abort();
    aiRequestRef.current = null;
    setAIFeedback(null);
    setAILoading(false);
    setAIError("");
  }

  async function askAITutor(line: LessonSectionLine) {
    if (!practice || practice.transcript.trim().length === 0) {
      setAIError("Cậu hãy nói hoặc nhập câu tiếng Trung trước khi nhờ 小语 nhận xét.");
      return;
    }
    if (isListening) stopRecognition();
    clearAI();
    const controller = new AbortController();
    aiRequestRef.current = controller;
    setAILoading(true);

    try {
      const raw: unknown = await apiRequest(
        `/ai-tutor/lessons/${lessonId}/roleplay-feedback`,
        {
          method: "POST",
          body: JSON.stringify({ line_id: line.id, transcript: practice.transcript.trim() }),
          signal: controller.signal,
        }
      );
      if (controller.signal.aborted || aiRequestRef.current !== controller) return;
      if (typeof raw !== "object" || raw === null || !("feedback_vi" in raw)) {
        throw new Error("Phản hồi AI không đúng định dạng.");
      }
      setAIFeedback(raw as AIFeedback);
    } catch (cause: unknown) {
      if (controller.signal.aborted || aiRequestRef.current !== controller) return;
      setAIError(cause instanceof Error ? cause.message : "Không gọi được 小语. Cậu hãy thử lại.");
    } finally {
      if (aiRequestRef.current === controller) {
        aiRequestRef.current = null;
        setAILoading(false);
      }
    }
  }

  function stopSpeaking() {
    utteranceRef.current = null;
    if (audioSupported) window.speechSynthesis.cancel();
    setSpeakingLineId(null);
  }

  function speak(line: LessonSectionLine, slow = false) {
    setSpeechError("");
    if (!audioSupported) {
      setSpeechError("Trình duyệt chưa hỗ trợ đọc văn bản bằng giọng nói.");
      return;
    }

    // Bỏ qua onerror của câu vừa chủ động dừng (canceled/interrupted).
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(line.hanzi);
    utterance.lang = "zh-CN";
    utterance.rate = slow ? 0.75 : 0.95;
    utterance.pitch = 1;
    const chineseVoice = window.speechSynthesis.getVoices().find((voice) =>
      voice.lang.toLowerCase().startsWith("zh")
    );
    if (chineseVoice) utterance.voice = chineseVoice;
    utterance.onend = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setSpeakingLineId(null);
    };
    utterance.onerror = (event) => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setSpeakingLineId(null);
      if (event.error !== "canceled" && event.error !== "interrupted") {
        setSpeechError("Không phát được âm thanh. Hãy kiểm tra giọng tiếng Trung trên trình duyệt.");
      }
    };
    utteranceRef.current = utterance;
    setSpeakingLineId(line.id);
    window.speechSynthesis.speak(utterance);
  }

  function stopRecognition() {
    const current = recognitionRef.current;
    recognitionRef.current = null;
    if (current) current.abort();
    setIsListening(false);
  }

  function beginPractice(section: LessonSection) {
    clearAI();
    const speakers = getSpeakers(section);
    const selected = roleChoices[section.id] || speakers[1] || speakers[0];
    if (!selected || section.lines.length === 0) return;
    stopRecognition();
    stopSpeaking();
    setFeedback(null);
    setMicError("");
    setPractice({ sectionId: section.id, userSpeaker: selected, lineIndex: 0, transcript: "" });
    const firstLine = section.lines[0];
    if (firstLine.speaker !== selected) speak(firstLine);
  }

  function closePractice() {
    clearAI();
    stopRecognition();
    stopSpeaking();
    setPractice(null);
    setFeedback(null);
    setMicError("");
  }

  function nextTurn(section: LessonSection) {
    if (!practice || practice.sectionId !== section.id) return;
    clearAI();
    stopRecognition();
    stopSpeaking();
    setFeedback(null);
    setMicError("");
    const nextIndex = practice.lineIndex + 1;
    if (nextIndex >= section.lines.length) {
      setPractice({ ...practice, lineIndex: section.lines.length, transcript: "" });
      return;
    }
    setPractice({ ...practice, lineIndex: nextIndex, transcript: "" });
    if (section.lines[nextIndex].speaker !== practice.userSpeaker) {
      speak(section.lines[nextIndex]);
    }
  }

  function startListening(line: LessonSectionLine) {
    clearAI();
    if (!Recognition || !practice) {
      setMicError("Trình duyệt chưa hỗ trợ nhận diện lời nói. Cậu có thể nhập câu để đối chiếu.");
      return;
    }
    stopRecognition();
    stopSpeaking();
    setMicError("");
    setFeedback(null);
    setPractice((prev) => prev ? { ...prev, transcript: "" } : prev);

    const recognition = new Recognition();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      const result = event.results[event.results.length - 1];
      const text = result?.[0]?.transcript?.trim() ?? "";
      setPractice((prev) => prev ? { ...prev, transcript: text } : prev);
      setFeedback(checkTranscript(text, line.hanzi));
      clearAI();
    };
    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      const messages: Record<string, string> = {
        "not-allowed": "Micro chưa được cấp quyền. Hãy cho phép micro trong trình duyệt.",
        "service-not-allowed": "Dịch vụ nhận diện giọng nói đang bị chặn.",
        "no-speech": "Chưa nghe thấy tiếng nói. Cậu thử đọc lại nhé.",
        network: "Kết nối nhận diện giọng nói gặp lỗi. Cậu có thể nhập câu để luyện.",
        "audio-capture": "Không tìm thấy micro đang hoạt động.",
      };
      setMicError(messages[event.error] || "Không nhận diện được giọng nói. Hãy thử lại.");
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        setIsListening(false);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setMicError("Không khởi động được micro. Hãy kiểm tra quyền và thử lại.");
    }
  }

  if (loading) return <div className="hsk-dialogues-status" role="status">Đang tải bài khóa...</div>;
  if (error) return <div className="hsk-dialogues-error" role="alert">{error}</div>;
  if (sections.length === 0) return <div className="hsk-dialogues-status">Bài học chưa có bài khóa trong cơ sở dữ liệu.</div>;

  return (
    <section className="hsk-dialogues" aria-label="Bài khóa và hội thoại">
      <header className="hsk-dialogues-heading">
        <div>
          <span className="hsk-dialogues-overline">NEW HSK1 · HỘI THOẠI THEO GIÁO TRÌNH</span>
          <h2>Bài khóa và hội thoại</h2>
          <p>Đọc chữ Hán, xem Pinyin, nghe mẫu và luyện hội thoại phân vai.</p>
        </div>
        <span className="hsk-dialogues-count">{sections.length} bài khóa</span>
      </header>

      {speechError && <p className="hsk-dialogues-speech-error" role="alert">{speechError}</p>}

      {sections.map((section, sectionIndex) => {
        const speakers = getSpeakers(section);
        const selectedRole = roleChoices[section.id] || speakers[1] || speakers[0] || "";
        const active = practice?.sectionId === section.id;
        const current = active && practice && practice.lineIndex < section.lines.length
          ? section.lines[practice.lineIndex]
          : null;
        const completed = active && practice?.lineIndex === section.lines.length;
        const userTurn = current != null && current.speaker === practice?.userSpeaker;

        return (
          <article className="hsk-dialogues-section" key={section.id}>
            <div className="hsk-dialogues-section-header">
              <div>
                <span className="hsk-dialogues-section-number">BÀI KHÓA {sectionIndex + 1}</span>
                <h3>{section.title || `Bài khóa ${sectionIndex + 1}`}</h3>
              </div>
              <div className="hsk-dialogues-metadata">
                <span>{sourceLabel(section.source_type)}</span>
                {section.source_pdf_page != null && <span>PDF trang {section.source_pdf_page}</span>}
              </div>
            </div>

            <ol className="hsk-dialogues-lines">
              {section.lines.map((line) => (
                <li className={`hsk-dialogues-line${active && current?.id === line.id ? " hsk-dialogues-line-current" : ""}`} key={line.id}>
                  {line.speaker && <div className="hsk-dialogues-speaker">{line.speaker}</div>}
                  <p className="hsk-dialogues-hanzi" lang="zh-CN">{line.hanzi}</p>
                  <p className="hsk-dialogues-pinyin">{line.pinyin}</p>
                  <p className="hsk-dialogues-vietnamese">{line.meaning_vi}</p>
                  <div className="hsk-dialogues-actions">
                    <button type="button" disabled={!audioSupported} onClick={() => speak(line)}>🔊 Nghe mẫu</button>
                    <button type="button" disabled={!audioSupported} onClick={() => speak(line, true)}>Nghe chậm</button>
                    {speakingLineId === line.id && <button type="button" onClick={stopSpeaking}>Dừng</button>}
                  </div>
                </li>
              ))}
            </ol>

            {speakers.length >= 2 && (
              <div className="hsk-roleplay">
                <div className="hsk-roleplay-header">
                  <div>
                    <h4>🎭 Luyện hội thoại phân vai</h4>
                    <p>Chọn nhân vật cậu muốn đóng. Hệ thống sẽ đọc các vai còn lại.</p>
                  </div>
                </div>

                {!active ? (
                  <div className="hsk-roleplay-setup">
                    <label htmlFor={`hsk-role-${section.id}`}>Cậu đóng vai</label>
                    <select
                      id={`hsk-role-${section.id}`}
                      value={selectedRole}
                      onChange={(event: ChangeEvent<HTMLSelectElement>) => setRoleChoices((prev) => ({ ...prev, [section.id]: event.target.value }))}
                    >
                      {speakers.map((speaker) => <option key={speaker} value={speaker}>{speaker}</option>)}
                    </select>
                    <button type="button" className="hsk-roleplay-primary" onClick={() => beginPractice(section)}>Bắt đầu phân vai</button>
                  </div>
                ) : (
                  <div className="hsk-roleplay-session">
                    <div className="hsk-roleplay-progress">
                      <span>Vai của cậu: <strong>{practice.userSpeaker}</strong></span>
                      <span>{completed ? "Hoàn tất" : `Lượt ${practice.lineIndex + 1}/${section.lines.length}`}</span>
                    </div>

                    {completed ? (
                      <div className="hsk-roleplay-completed" role="status">
                        <strong>🎉 Đã luyện xong bài khóa!</strong>
                        <p>Đây là lượt luyện thử, chưa lưu điểm hay đánh giá thanh điệu.</p>
                        <div className="hsk-roleplay-buttons">
                          <button type="button" onClick={() => beginPractice(section)}>Luyện lại</button>
                          <button type="button" onClick={closePractice}>Kết thúc</button>
                        </div>
                      </div>
                    ) : current && (
                      <div className="hsk-roleplay-turn">
                        <div className="hsk-roleplay-turn-heading">
                          <span className={userTurn ? "hsk-roleplay-chip hsk-roleplay-chip-user" : "hsk-roleplay-chip"}>
                            {userTurn ? "🎤 ĐẾN LƯỢT CẬU" : "🔊 ĐẾN LƯỢT HỆ THỐNG"}
                          </span>
                          <strong>{current.speaker || "Nhân vật khác"}</strong>
                        </div>
                        <p className="hsk-roleplay-target" lang="zh-CN">{current.hanzi}</p>
                        <p className="hsk-roleplay-translation">{current.pinyin} · {current.meaning_vi}</p>

                        {userTurn ? (
                          <>
                            <div className="hsk-roleplay-buttons">
                              <button type="button" disabled={!micSupported || isListening} onClick={() => startListening(current)}>
                                {isListening ? "🎤 Đang nghe..." : "🎤 Nói câu này"}
                              </button>
                              {isListening && <button type="button" onClick={stopRecognition}>Dừng micro</button>}
                              <button type="button" disabled={!audioSupported} onClick={() => speak(current, true)}>Nghe lại mẫu</button>
                            </div>
                            {!micSupported && (
                              <p className="hsk-roleplay-hint">Trình duyệt không hỗ trợ nhận diện giọng nói. Cậu vẫn có thể nhập câu để tự kiểm tra.</p>
                            )}
                            {micError && <p className="hsk-roleplay-error" role="alert">{micError}</p>}
                            <label className="hsk-roleplay-input-label" htmlFor={`hsk-transcript-${section.id}`}>Câu được nhận diện / câu cậu tự nhập</label>
                            <input
                              id={`hsk-transcript-${section.id}`}
                              value={practice.transcript}
                              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                                const transcript = event.target.value;
                                setPractice((prev) => prev ? { ...prev, transcript } : prev);
                                setFeedback(null);
                                clearAI();
                              }}
                              placeholder="Ví dụ: AI小语，你好！"
                              lang="zh-CN"
                            />
                            <button type="button" className="hsk-roleplay-check" onClick={() => setFeedback(checkTranscript(practice.transcript, current.hanzi))}>
                              Đối chiếu câu nói
                            </button>
                            {feedback && <p className={`hsk-roleplay-feedback hsk-roleplay-feedback-${feedback.kind}`} role="status">{feedback.text}</p>}
                            <div className="hsk-roleplay-ai-actions">
                              <button
                                type="button"
                                className="hsk-roleplay-ai-button"
                                disabled={!practice.transcript.trim() || aiLoading}
                                onClick={() => void askAITutor(current)}
                              >
                                {aiLoading ? "小语 đang phân tích..." : "✨ Nhờ 小语 nhận xét câu này"}
                              </button>
                              <small>Phân tích dựa trên văn bản nhận diện, không đánh giá thanh điệu.</small>
                            </div>
                            {aiError && <p className="hsk-roleplay-ai-error" role="alert">{aiError}</p>}
                            {aiFeedback && (
                              <div className="hsk-roleplay-ai-feedback" role="status" aria-live="polite">
                                <strong>
                                  {aiFeedback.feedback_source === "ai"
                                    ? "✨ 小语 phân tích lỗi câu nói"
                                    : "✅ Câu nói khớp văn bản giáo trình"}
                                </strong>
                                <p>{aiFeedback.feedback_vi}</p>
                                {aiFeedback.issues.length > 0 && (
                                  <ul>{aiFeedback.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
                                )}
                                <p><b>Gợi ý luyện lại:</b> {aiFeedback.practice_tip_vi}</p>
                                <p className="hsk-roleplay-ai-note">{aiFeedback.disclaimer_vi}</p>
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="hsk-roleplay-buttons">
                            <button type="button" disabled={!audioSupported} onClick={() => speak(current)}>🔊 Nghe lại vai này</button>
                            <button type="button" disabled={!audioSupported} onClick={() => speak(current, true)}>Nghe chậm</button>
                          </div>
                        )}
                        <div className="hsk-roleplay-footer">
                          <button type="button" className="hsk-roleplay-primary" onClick={() => nextTurn(section)}>Tiếp lượt →</button>
                          <button type="button" onClick={closePractice}>Thoát luyện tập</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </article>
        );
      })}
      <p className="hsk-dialogues-note">
        Giọng đọc do trình duyệt tạo, không phải audio gốc của sách. Nhận diện giọng nói có thể sử dụng dịch vụ của trình duyệt và cần quyền micro.
        Đối chiếu lời nói chỉ đánh giá độ khớp văn bản, <strong>không phải chấm chính xác thanh điệu</strong>. Phiên bản này chưa lưu kết quả luyện hội thoại lên máy chủ. Phần nhận xét bổ sung có thể sử dụng Gemini; các lượt thoại gốc vẫn lấy từ giáo trình.
      </p>
    </section>
  );
}
