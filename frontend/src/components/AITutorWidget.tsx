import { useResultTip } from "./KoalaResultReview";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import koalaHero from "../assets/koala/hero.webp";
import koalaIdea from "../assets/koala/idea.webp";
import koalaCelebrate from "../assets/koala/celebrate.webp";
import koalaBook from "../assets/koala/book.webp";
import koalaConfused from "../assets/koala/confused.webp";
import Koala3DCanvas from "./Koala3DCanvas";
import { hasMistakes, MistakePractice, scoreLine, useStudyMemory } from "./KoalaStudyMemory";
import { useKoalaDock } from "./useKoalaDock";
import { koalaStudyTips, lessonStageEvent, practiceReactionEvent, type PracticeReaction, type KoalaLessonStage } from "./koalaLesson";
import { getSnowPreference, SNOW_TOGGLE_EVENT, toggleSnowPreference } from "./SnowfallControl";
import { getKoalaSkinById, getSavedEquippedSkinId } from "../utils/koalaSkins";
import { speakChineseAudio, stopChineseAudio } from "../utils/chineseTts";
import "./AITutorWidget.css";

type ChatMessage = { role: "user" | "assistant"; content: string };
type TutorResponse = { answer: string; model?: string; lesson_id?: number | null };
type Mood =
  | "idle"
  | "greeting"
  | "thinking"
  | "helping"
  | "celebrating"
  | "sleeping"
  | "angry"
  | "love"
  | "ear_twitch"
  | "ticklish"
  | "dizzy"
  | "sad";
type Prompt = { text: string; cn: string; primary: string; action: "roadmap" | "chat" | "review" | "resume" | "listen"; key?: string; draft?: string; walk?: boolean; lessonId?: number; angry?: boolean };
type PokeReaction = { id: number; symbol: string; cn: string; vi: string; zone: "head" | "ear" | "belly" | "overpoke" };

const KEYS = {
  reminders: "clai-koala-reminders-v163",
  reducedMotion: "clai-koala-reduced-motion-v163",
  focus: "clai-koala-focus-v163",
};
const REMINDER_INITIAL_DELAY_MS = 15_000;
const REMINDER_COOLDOWN_MS = 5 * 60 * 1000;
const STUDY_TIP_INTERVAL_MS = 60_000;
const STUDY_TIP_VISIBLE_MS = 4_500;
const EMPTY_GREETING: ChatMessage = {
  role: "assistant",
  content: "你好！Nǐ hǎo! 🐨 Tớ là Koala 小语 nè. Cậu muốn học từ vựng, ngữ pháp hay luyện tiếng Trung cùng tớ?",
};
const QUICK_PROMPTS = [
  "Mình đang học dở bài nào?",
  "Thống kê lỗi sai ở lần nộp gần nhất",
  "Cho tớ 3 câu luyện nói",
  "Sửa câu tiếng Trung của tớ",
];
function getStoredBoolean(key: string, fallback: boolean) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value === "1";
  } catch { return fallback; }
}
function storeBoolean(key: string, value: boolean) {
  try { window.localStorage.setItem(key, value ? "1" : "0"); }
  catch { /* Storage may be disabled; the current session still works. */ }
}
function hasAuthToken() {
  try { return Boolean(window.localStorage.getItem("access_token")); }
  catch { return false; }
}
function reduceMotionDefault() {
  return typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function AITutorWidget() {
  const location = useLocation();
  if (!hasAuthToken()) return null;
  if (
    location.pathname.startsWith("/admin") ||
    location.pathname.startsWith("/speaking") ||
    /^\/exams\/\d+(?:\/|$)/.test(location.pathname)
  ) {
    return null;
  }
  return <StudentCompanion key={window.localStorage.getItem("access_token")} />;
}

function StudentCompanion() {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [practice, setPractice] = useState<PracticeReaction | null>(null);
  const [reactionId, setReactionId] = useState(0);
  const [bubble, setBubble] = useState<Prompt | null>(null);
  const [studyTip, setStudyTip] = useState("");
  const tipIndex = useRef(0);
  const [greetingId, setGreetingId] = useState(0);
  const [mood, setMood] = useState<Mood>("idle");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([EMPTY_GREETING]);
  const [reminders, setReminders] = useState(() => getStoredBoolean(KEYS.reminders, true));
  const [reducedMotion, setReducedMotion] = useState(() => getStoredBoolean(KEYS.reducedMotion, reduceMotionDefault()));
  const [focus, setFocus] = useState(() => getStoredBoolean(KEYS.focus, false));
  const [equippedSkinId, setEquippedSkinId] = useState<string>(() => getSavedEquippedSkinId());
  const [pokeReaction, setPokeReaction] = useState<PokeReaction | null>(null);
  const pokeTimestampsRef = useRef<number[]>([]);
  const pokeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevSkinRef = useRef<string>(equippedSkinId);

  useEffect(() => {
    const syncSkin = () => {
      const nextSkin = getSavedEquippedSkinId();
      setEquippedSkinId(nextSkin);
      if (prevSkinRef.current !== nextSkin) {
        prevSkinRef.current = nextSkin;
        setMood("love");
        const rxId = Date.now();
        setPokeReaction({
          id: rxId,
          symbol: "💗✨",
          cn: "😍 新衣服真好看，谢谢你！",
          vi: "Oa, bộ đồ mới đẹp quá đi! Cảm ơn cậu nhiều nha!",
          zone: "head",
        });
        if (pokeTimeoutRef.current) clearTimeout(pokeTimeoutRef.current);
        pokeTimeoutRef.current = setTimeout(() => {
          setPokeReaction(null);
          setMood((m) => (m === "love" ? "idle" : m));
        }, 3800);
      }
    };
    syncSkin();
    window.addEventListener("koala-gamification-updated", syncSkin);
    return () => {
      window.removeEventListener("koala-gamification-updated", syncSkin);
    };
  }, []);

  const equippedSkin = getKoalaSkinById(equippedSkinId);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const inFlight = useRef(false);
  const conversationLesson = useRef<number | null>(null);
  const [lessonStage, setLessonStage] = useState<KoalaLessonStage | null>(null);
  const lastNod = useRef(0);
  const reactionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const path = location.pathname;
  const lessonId = useMemo(() => {
    const match = path.match(/^\/learn(?:-classic)?\/(\d+)(?:\/|$)/);
    return match ? Number(match[1]) : null;
  }, [path]);
  const inLesson = /^\/learn\/\d+(?:\/|$)/.test(path);
  const suppressed = !hasAuthToken() ||
    ["/login", "/register", "/teacher", "/admin"].some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`)
    );
  const {
    dockRef,
    hasCustomPosition,
    isDragging,
    isOnLeft,
    isOnTop,
    onDragPointerDown,
    wasJustDragged,
    resetPosition,
  } = useKoalaDock(path, !suppressed);
  const { memory, failed: memoryFailed } = useStudyMemory(lessonId, !suppressed, open);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const reviewLesson = lessonId ? memory?.current : memory?.review;
  const resultTip = useResultTip();
  const [deferredResult, setDeferredResult] = useState<object | null>(null);
  const [pending, setPending] = useState<Prompt | null>(null);
  const [angryCount, setAngryCount] = useState(0);
  const isMainMenuPage = !inLesson && !suppressed;
  const candidate = useMemo<Prompt | null>(() => {
    if (!isMainMenuPage) return null;
    const resume = memory?.resume;
    const review = memory?.review;
    const latestMistake = Math.max(...[review?.quiz, review?.listening].map(r => r?.wrong ? Date.parse(r.at) || 0 : 0));
    if (resume && !(review?.completed && latestMistake > Date.parse(resume.last_seen))) return { key: `resume/${resume.id}/${resume.stage_key || resume.stage_label}/${resume.last_seen}`, action: "resume",
      lessonId: resume.id, cn: "Học tiếp cùng 小语", text: `Lần trước cậu dừng ở Bài ${resume.number} · ${resume.title}${resume.stage_label ? ", phần “" + resume.stage_label + "”" : ""}. Mình học tiếp nhé?`, primary: "Học tiếp" };
    if (review && (review.quiz?.wrong || review.listening?.wrong)) {
      const hear = review.listening;
      const listen = Boolean(hear?.wrong && (!review.quiz?.wrong || hear.at >= review.quiz.at));
      return { key: `review/${review.id}/${review.quiz?.at}/${hear?.at}`, lessonId: review.id,
        action: listen ? "listen" : "review", cn: `Ôn Bài ${review.number} · ${review.title}`,
        text: listen ? `Ở lần nghe gần nhất, cậu đúng ${hear!.total! - hear!.wrong!}/${hear!.total} câu. Cùng nghe lại nhé?` :
          `Lần kiểm tra gần nhất cậu sai ${review.quiz?.wrong}/${review.quiz?.total} câu. Mình cùng xem lại nhé?`,
        primary: listen ? "Ôn phần nghe" : "Xem lại lỗi" };
    }
    const current = memory?.current;
    if (current && !current.completed) {
      return {
        key: `current/${current.id}/${current.percent}`,
        action: "resume",
        lessonId: current.id,
        cn: `Đừng bỏ dở Bài ${current.number} nha!`,
        text: `Bài ${current.number} · ${current.title} mới hoàn thành ${current.percent}%. Vào học nốt cùng tớ nhé!`,
        primary: "Học ngay",
      };
    }
    return {
      key: `fallback-study/${path}`,
      action: "roadmap",
      cn: "快去学习！Đi học bài thôi!",
      text: "Cậu đang dạo chơi ở ngoài hơi lâu rồi đó! Vào làm tiếp bài học đang dở hoặc sửa các câu làm sai nha!",
      primary: "Vào học ngay",
    };
  }, [isMainMenuPage, memory, path]);
  const seen = useRef(new Set<string>());
  const handled = useRef(new Set<string>());
  const reminderKey = candidate?.key;
  const savedAccount = useMemo(() => {
    try { return JSON.parse(atob(localStorage.getItem("access_token")!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; }
    catch { return null; }
  }, []);
  const storageKey = savedAccount ? "koala-last-reminder/" + savedAccount : "";
  const cooldownKey = savedAccount ? "koala-reminder-cooldown/" + savedAccount : "koala-reminder-cooldown";
  const lastHover = useRef(0);

  const [talking, setTalking] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const readTokenRef = useRef(0);
  const canRead = typeof window !== "undefined";

  function stopReading() {
    readTokenRef.current += 1;
    const owned = utterance.current;
    utterance.current = null;
    if (owned && "speechSynthesis" in window) window.speechSynthesis.cancel();
    stopChineseAudio();
    setTalking(false);
    setReading(null);
  }

  useEffect(() => {
    stopReading();
    return () => {
      readTokenRef.current += 1;
      if (utterance.current) {
        utterance.current = null;
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      }
      stopChineseAudio();
    };
  }, [open, path]);

  function readReply(text: string, index: number) {
    stopReading();
    if (index === reading || !canRead) return;
    const parts = text.match(/[\p{Script=Han}，。！？、]+|[^\p{Script=Han}，。！？、\n.!?]{1,160}[.!?]?/gu) || [];
    const segments = parts.filter(part => /[\p{L}\p{N}]/u.test(part));
    if (!segments.length) return;
    setError("");
    setReading(index);
    const token = readTokenRef.current;
    function play(i: number) {
      if (readTokenRef.current !== token) return;
      if (i >= segments.length) {
        utterance.current = null;
        setTalking(false);
        setReading(null);
        return;
      }
      const seg = segments[i];
      const isHanzi = /\p{Script=Han}/u.test(seg);
      if (isHanzi) {
        utterance.current = null;
        setTalking(true);
        speakChineseAudio(seg, {
          rate: 0.9,
          onStart: () => {
            if (readTokenRef.current === token) setTalking(true);
          },
          onEnd: () => {
            if (readTokenRef.current !== token) return;
            setTalking(false);
            play(i + 1);
          },
          onError: () => {
            if (readTokenRef.current !== token) return;
            setTalking(false);
            play(i + 1);
          },
        });
        return;
      }
      if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
        play(i + 1);
        return;
      }
      const voice = new SpeechSynthesisUtterance(seg);
      voice.lang = "vi-VN";
      utterance.current = voice;
      voice.onstart = voice.onresume = () => {
        if (utterance.current === voice) setTalking(true);
      };
      voice.onpause = () => { if (utterance.current === voice) setTalking(false); };
      voice.onend = () => {
        if (utterance.current !== voice || readTokenRef.current !== token) return;
        setTalking(false);
        play(i + 1);
      };
      voice.onerror = () => {
        if (utterance.current !== voice || readTokenRef.current !== token) return;
        utterance.current = null;
        setTalking(false);
        play(i + 1);
      };
      window.speechSynthesis.speak(voice);
    }
    play(0);
  }

  const image = mood === "angry" ? koalaConfused : mood === "thinking" ? koalaIdea :
    mood === "helping" ? koalaBook : mood === "celebrating" ? koalaCelebrate : koalaHero;

  // Avoid stealing focus during a reminder; focus the composer only when opened by the learner.
  useEffect(() => {
    if (open && !reviewId) {
      inputRef.current?.focus();
      bottomRef.current?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "end" });
    }
  }, [open, reducedMotion, reviewId]);
  useEffect(() => {
    if (open && !reviewId) bottomRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
  }, [messages, open, sending, reviewId]);

  const reactToStage = useEffectEvent((stage: KoalaLessonStage) => {
    const changed = lessonStage?.lessonId === stage.lessonId &&
      (lessonStage.kind !== stage.kind || lessonStage.label !== stage.label);
    setLessonStage(stage);
    if (changed) setPractice(null);
    if (bubble?.draft) {
      setBubble(null);
      setMood(previous => previous === "greeting" ? "idle" : previous);
    }
    if (!changed || !reminders || focus || reducedMotion || open || settingsOpen || bubble ||
        mood !== "idle" || document.hidden || Date.now() - lastNod.current < 10000) return;
    lastNod.current = Date.now();
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
    setMood("helping");
    reactionTimer.current = setTimeout(() => setMood(previous => previous === "helping" ? "idle" : previous), 1400);
  });

  useEffect(() => {
    setBubble(null);
    setMood("idle");
    setError("");
    setLessonStage(null);
    setPractice(null);
    setReviewId(null);
    conversationLesson.current = null;
    const onStage = (event: Event) => {
      reactToStage((event as CustomEvent<KoalaLessonStage>).detail);
    };
    window.addEventListener(lessonStageEvent, onStage);
    return () => window.removeEventListener(lessonStageEvent, onStage);
  }, [path]);

  useEffect(() => {
    if (!inLesson || suppressed || !reminders || focus || open || settingsOpen) {
      setPractice(null);
      return;
    }
    const respond = (event: Event) => {
      const outcome = (event as CustomEvent<PracticeReaction>).detail;
      setBubble(null);
      setPractice(outcome);
      setReactionId(id => id + 1);
      setMood(outcome.success ? "celebrating" : "helping");
    };
    window.addEventListener(practiceReactionEvent, respond);
    return () => window.removeEventListener(practiceReactionEvent, respond);
  }, [path, inLesson, suppressed, reminders, focus, open, settingsOpen]);
  useEffect(() => {
    if (!practice) return;
    const timer = setTimeout(() => { setPractice(null); setMood("idle"); }, practice.success ? 4500 : 10000);
    return () => clearTimeout(timer);
  }, [practice]);

  function triggerAngryReaction(sourcePrompt: Prompt, reason: "later" | "ignored") {
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
    setAngryCount((c) => c + 1);
    setGreetingId((id) => id + 1);
    setMood("angry");
    const angryLines = [
      "生气了！Shēngqì le! 💢 Cậu dám bấm 'Để sau' với tớ hả?! Bài học còn đang dở và câu sai chưa sửa kìa, vào học ngay đi!",
      "哼！Hēng! 😤 Tớ nhắc mà cậu phớt lờ tớ luôn đó hả?! Không học xong bài này tớ giận không thèm cười nữa đâu!",
      "别偷懒！Bié tōulǎn! 🔥 Lại trì hoãn nữa rồi! Mau quay lại hoàn thành bài đang học dở đi mà!",
    ];
    const angryText = reason === "later"
      ? angryLines[(angryCount * 2) % angryLines.length]
      : angryLines[(angryCount * 2 + 1) % angryLines.length];

    setBubble({
      ...sourcePrompt,
      angry: true,
      cn: reason === "later" ? "💢 生气了！Koala nổi giận rồi!" : "😤 别装作没看见！Đừng phớt lờ tớ!",
      text: angryText,
      primary: sourcePrompt.primary || "Xin lỗi, học ngay!",
    });

    reactionTimer.current = setTimeout(() => {
      setBubble((current) => (current?.angry ? null : current));
      setMood((current) => (current === "angry" ? "idle" : current));
    }, 6500);
  }

  useEffect(() => {
    if (!bubble) return;
    if (bubble.angry) return;
    function collapse() {
      if (dockRef.current?.querySelector(".koala-bubble:is(:hover, :focus-within)")) {
        timer = setTimeout(collapse, 1000); return;
      }
      if (bubble?.key) {
        setPending(bubble);
        // Learner ignored the study reminder for the whole timeout -> Koala gets angry!
        triggerAngryReaction(bubble, "ignored");
        return;
      }
      setBubble(null); setMood("idle");
    }
    let timer = setTimeout(collapse, 8000);
    return () => clearTimeout(timer);
  }, [bubble, dockRef]);

  useEffect(() => {
    if (!reminders || focus || !isMainMenuPage || suppressed || pending?.key !== reminderKey) setPending(null);
    if (bubble?.key && !bubble.angry && (!reminders || focus || bubble.key !== reminderKey)) setBubble(null);
  }, [reminders, focus, isMainMenuPage, suppressed, reminderKey, pending, bubble]);

  useEffect(() => {
    if (!candidate || !reminderKey || !reminders || focus || open || settingsOpen || bubble || suppressed || mood === "angry") return;
    let timer: ReturnType<typeof setTimeout>;
    const key = reminderKey;
    const prompt = candidate;
    function readCooldownRemaining(): number {
      try {
        const lastAt = Number(sessionStorage.getItem(cooldownKey) || 0);
        if (!Number.isFinite(lastAt) || lastAt <= 0) return 0;
        return Math.max(0, REMINDER_COOLDOWN_MS - (Date.now() - lastAt));
      } catch {
        return 0;
      }
    }
    function markReminderShown() {
      try {
        sessionStorage.setItem(cooldownKey, String(Date.now()));
      } catch {
        /* Session storage may be unavailable; continue with in-memory state. */
      }
    }
    function show() {
      if (document.hidden || document.activeElement?.matches("input, textarea, [contenteditable=true], [role=textbox]") ||
          Array.from(document.querySelectorAll<HTMLMediaElement>("audio, video")).some(el => !el.paused) || window.speechSynthesis?.speaking) {
        timer = setTimeout(show, 5000); return;
      }
      if (handled.current.has(key)) return;
      const remaining = readCooldownRemaining();
      if (remaining > 0) {
        // Still inside 5-minute quiet window: keep a subtle red dot and recheck after cooldown.
        setPending(prompt);
        timer = setTimeout(show, remaining + 500);
        return;
      }
      seen.current.add(key);
      if (window.matchMedia("(max-width: 600px)").matches) {
        // Keep the learning screen clear on phones. The reminder stays on the
        // Koala button and opens when the learner taps it.
        setPending(prompt);
        return;
      }
      markReminderShown();
      setBubble(prompt); setGreetingId(id => id + 1); setMood("greeting");
    }
    const waitMs = Math.max(REMINDER_INITIAL_DELAY_MS, readCooldownRemaining());
    timer = setTimeout(show, waitMs);
    return () => clearTimeout(timer);
  }, [candidate, reminderKey, reminders, focus, open, settingsOpen, suppressed, bubble, pending, mood, path, cooldownKey]);

  useEffect(() => {
    const celebrate = () => { setMood("celebrating"); };
    window.addEventListener("clai:koala:celebrate", celebrate);
    return () => window.removeEventListener("clai:koala:celebrate", celebrate);
  }, []);
  useEffect(() => {
    if (mood !== "celebrating" && mood !== "greeting") return;
    const timer = setTimeout(() => setMood("idle"), 1800);
    return () => clearTimeout(timer);
  }, [mood, greetingId]);
  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [open]);

  function reactToHover() {
    if (reducedMotion || focus || open || sending || bubble || Date.now() - lastHover.current < 20000) return;
    lastHover.current = Date.now();
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
    setMood("greeting");
    reactionTimer.current = setTimeout(() => {
      setMood((previous) => previous === "greeting" ? "idle" : previous);
    }, 1800);
  }

  useEffect(() => () => {
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
  }, []);

  function dismissBubble() {
    setBubble(null);
    setMood("idle");

  }
  function openChat() {
    dismissBubble();
    setSettingsOpen(false);
    setOpen(true);
    if (reactionTimer.current) clearTimeout(reactionTimer.current);
    setGreetingId(id => id + 1);
    setMood("greeting");
    reactionTimer.current = setTimeout(() => setMood(old => old === "greeting" ? "idle" : old), 1600);
  }
  function closeChat() {
    setOpen(false);
    setReviewId(null);
    setMood("idle");
  }
  const openResults = useEffectEvent(() => {
    if (lessonId && !suppressed) { setReviewId(lessonId); openChat(); }
  });
  useEffect(() => {
    const show = () => openResults();
    window.addEventListener("clai:koala:open-results", show);
    return () => window.removeEventListener("clai:koala:open-results", show);
  }, []);
  function acceptPrompt(prompt: Prompt) {
    if (prompt.key) {
      handled.current.add(prompt.key);
      try { if (storageKey) sessionStorage.setItem(storageKey, "done/" + prompt.key); } catch { /* Already marked in memory. */ }
    }
    setPending(null);
    if (prompt.action === "listen" && prompt.lessonId) {
      dismissBubble(); navigate(`/learn/${prompt.lessonId}?practice=listening`);
    } else if (prompt.action === "resume" && prompt.lessonId) {
      dismissBubble(); navigate(`/learn/${prompt.lessonId}`);
    } else if (prompt.action === "roadmap") {
      dismissBubble();
      navigate("/roadmap");
    } else {
      const draft = prompt.draft;
      if (draft) setMessage(existing => existing.trim() ? existing : draft);
      if (prompt.action === "review") setReviewId(prompt.lessonId ?? null);
      openChat();
    }
  }

  async function sendMessage(text: string, contextId = conversationLesson.current ?? lessonId) {
    const content = text.trim();
    if (!content || inFlight.current) return;
    stopReading();
    inFlight.current = true;
    const history = messages.filter((item) => item.content.trim()).slice(-10);
    setMessages((items) => [...items, { role: "user", content }]);
    setMessage("");
    setSending(true);
    setError("");
    setMood("thinking");
    try {
      const response = await apiRequest("/ai-tutor/chat", {
        method: "POST",
        body: JSON.stringify({ message: content, lesson_id: contextId, history }),
      }) as TutorResponse;
      if (typeof response.answer !== "string" || !response.answer.trim()) {
        throw new Error("Koala chưa nhận được câu trả lời. Cậu thử lại nha!");
      }
      conversationLesson.current = response.lesson_id ?? contextId;
      setReviewId(null);
      setMessages((items) => [...items, { role: "assistant", content: response.answer }]);
      setMood("helping");
    } catch (err) {
      // Restore the unsent question, without leaving a duplicate in conversation history.
      setMessages((items) => items.slice(0, -1));
      setMessage(content);
      setError(err instanceof Error ? err.message : "Koala chưa kết nối được với AI. Cậu thử lại nha!");
      setMood("idle");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(message);
  }

  const resultEnabled = Boolean(resultTip && reminders && !focus && !open && inLesson);
  const visibleResult = resultEnabled && !settingsOpen && deferredResult !== resultTip?.attempt ? resultTip : null;
  const quiet = suppressed || !reminders || focus || open || settingsOpen || sending || Boolean(bubble || practice || visibleResult);
  useEffect(() => {
    setStudyTip("");
    if (quiet) return;
    let hide: ReturnType<typeof setTimeout>;
    let lastInput = 0;
    function clearTip() { clearTimeout(hide); setStudyTip(""); }
    function typing(event: Event) {
      if (!(event.target instanceof HTMLElement) || !event.target.matches("input, textarea, [contenteditable=true], [role=textbox]")) return;
      lastInput = Date.now(); clearTip();
    }
    const interval = setInterval(() => {
      if (document.hidden || Date.now() - lastInput < 3500 ||
          document.querySelector(".si-himi-mic-button:disabled") || window.speechSynthesis?.speaking ||
          Array.from(document.querySelectorAll<HTMLMediaElement>("audio, video")).some(el => !el.paused)) return;
      const lines = koalaStudyTips(lessonStage, path);
      setStudyTip(lines[tipIndex.current++ % lines.length]);
      hide = setTimeout(clearTip, STUDY_TIP_VISIBLE_MS);
    }, STUDY_TIP_INTERVAL_MS);
    document.addEventListener("visibilitychange", clearTip);
    document.addEventListener("focusin", clearTip);
    document.addEventListener("input", typing);
    document.addEventListener("keydown", typing);
    document.addEventListener("play", clearTip, true);
    return () => {
      clearInterval(interval); clearTimeout(hide);
      document.removeEventListener("visibilitychange", clearTip);
      document.removeEventListener("focusin", clearTip);
      document.removeEventListener("input", typing);
      document.removeEventListener("keydown", typing);
      document.removeEventListener("play", clearTip, true);
    };
  }, [quiet, lessonStage, path]);
  const showPractice = practice && inLesson && reminders && !open && !settingsOpen && !focus && !visibleResult;
  const hasDot = Boolean((resultEnabled && deferredResult === resultTip?.attempt) || (pending && isMainMenuPage && reminders && !focus && !bubble));

  // Auto-sleep (😴 Zzz...) after 50 seconds of user inactivity
  useEffect(() => {
    if (open || focus || reducedMotion || suppressed) return;
    let sleepTimer: ReturnType<typeof setTimeout>;
    const resetIdleSleep = () => {
      clearTimeout(sleepTimer);
      setMood((cur) => (cur === "sleeping" ? "idle" : cur));
      sleepTimer = setTimeout(() => {
        setMood((cur) => (cur === "idle" ? "sleeping" : cur));
      }, 50000);
    };
    resetIdleSleep();
    window.addEventListener("pointerdown", resetIdleSleep, { passive: true });
    window.addEventListener("keydown", resetIdleSleep, { passive: true });
    window.addEventListener("mousemove", resetIdleSleep, { passive: true });
    return () => {
      clearTimeout(sleepTimer);
      window.removeEventListener("pointerdown", resetIdleSleep);
      window.removeEventListener("keydown", resetIdleSleep);
      window.removeEventListener("mousemove", resetIdleSleep);
    };
  }, [open, focus, reducedMotion, suppressed]);

  function speakPokePhrase(zhText: string) {
    if (!canRead) return;
    readTokenRef.current += 1;
    const token = readTokenRef.current;
    setTalking(true);
    speakChineseAudio(zhText, {
      rate: 0.95,
      voice: "xiaoyi",
      onEnd: () => {
        if (readTokenRef.current === token) setTalking(false);
      },
      onError: () => {
        if (readTokenRef.current === token) setTalking(false);
      },
    });
  }

  function later() {
    if (bubble && !bubble.angry) {
      if (bubble.key) setPending(bubble);
      triggerAngryReaction(bubble, "later");
      return;
    }
    dismissBubble();
  }

  function handleKoalaBodyClick(e: React.MouseEvent<HTMLButtonElement>) {
    if (wasJustDragged()) return;
    if (open) {
      closeChat();
      return;
    }
    if (hasDot && resultEnabled && resultTip) {
      setSettingsOpen(false);
      setDeferredResult(null);
      return;
    }
    if (hasDot && pending) {
      setBubble(pending);
      setPending(null);
      return;
    }

    // Calculate relative touch coordinate on Koala's body (0..1)
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;

    const now = Date.now();
    const recent = pokeTimestampsRef.current.filter((t) => now - t < 3200);
    recent.push(now);
    pokeTimestampsRef.current = recent;

    if (reactionTimer.current) clearTimeout(reactionTimer.current);
    if (pokeTimeoutRef.current) clearTimeout(pokeTimeoutRef.current);
    setBubble(null);
    setStudyTip("");
    setGreetingId((id) => id + 1);

    let nextMood: Mood;
    let nextPoke: PokeReaction;
    let zhVoice: string;

    if (recent.length >= 5) {
      // Over-poked (> 4 times in 3.2s) -> Dizzy / Angry tantrum!
      nextMood = recent.length % 2 === 1 ? "dizzy" : "angry";
      zhVoice = "别戳啦！头都晕了，快去学习！";
      nextPoke = {
        id: now,
        symbol: "😵‍💫💢",
        cn: "😵‍💫 别戳啦，头都晕了！",
        vi: "Đừng chọc tớ nữa mà, chóng mặt quá rồi! Mau đi học bài thôi!",
        zone: "overpoke",
      };
    } else if (relY < 0.48 && (relX < 0.28 || relX > 0.72)) {
      // Touched Left or Right Ear -> Ear twitch + Wink!
      nextMood = "ear_twitch";
      zhVoice = "嘿嘿，别挠我耳朵啦！";
      nextPoke = {
        id: now,
        symbol: "😉✨",
        cn: "😉 嘿嘿，别挠我耳朵啦！",
        vi: "Hihi, đừng cù tai tớ mà, nhột lắm đó!",
        zone: "ear",
      };
    } else if (relY < 0.48) {
      // Petted Top of Head -> Love / Happy eyes + Floating hearts!
      nextMood = "love";
      zhVoice = "好舒服呀！今天也要加油哦！";
      nextPoke = {
        id: now,
        symbol: "💗😍",
        cn: "😍 好舒服呀！摸摸头~",
        vi: "Được xoa đầu thích quá đi! Hôm nay cũng cố gắng học tiếng Trung nha!",
        zone: "head",
      };
    } else {
      // Poked Belly / Body -> Ticklish giggling jump!
      nextMood = "ticklish";
      zhVoice = "哈哈，肚皮好痒呀！";
      nextPoke = {
        id: now,
        symbol: "😆🎵",
        cn: "😆 哈哈，肚皮好痒呀！",
        vi: "Haha, chọc bụng nhột quá đi!",
        zone: "belly",
      };
    }

    setMood(nextMood);
    setPokeReaction(nextPoke);
    speakPokePhrase(zhVoice);

    pokeTimeoutRef.current = setTimeout(() => {
      setPokeReaction(null);
      setMood((cur) => (cur === nextMood ? "idle" : cur));
    }, 3600);
  }
  if (suppressed) return null;

  return (
    <div
      ref={dockRef}
      className={`koala-companion ${inLesson ? "koala-in-lesson" : ""} ${reducedMotion ? "koala-reduced" : ""} ${focus ? "koala-focus" : ""} ${isDragging ? "koala-dragging" : ""} ${hasCustomPosition ? "koala-custom-pos" : ""} ${isOnLeft ? "koala-align-left" : ""} ${isOnTop ? "koala-align-top" : ""}`}
    >
      {visibleResult && <aside className="koala-bubble koala-result-bubble" aria-label="Lời nhắc kết quả của Koala">
        <div role="status"><strong>{visibleResult.title}</strong><p>{visibleResult.text}</p></div>
        <div className="koala-bubble-actions"><button onClick={visibleResult.review}>{visibleResult.primary}</button>
          <button onClick={() => setDeferredResult(visibleResult.attempt)}>Để sau</button></div></aside>}
      {!quiet && studyTip && <aside className="koala-bubble koala-study-tip" role="status">
        <strong>Koala 小语</strong><p>{studyTip}</p></aside>}
      {showPractice && <aside className="koala-bubble koala-result-bubble" role="status">
        <strong>Koala 小语</strong><p>{practice.text}</p>
        <button className="koala-bubble-close" aria-label="Đóng lời nhắn" onClick={() => { setPractice(null); setMood("idle"); }}>×</button>
      </aside>}
      {open && (
        <section className="koala-chat" role="dialog" aria-label="Trò chuyện cùng Koala 小语">
          <header className="koala-chat-header">
            <img src={equippedSkin.cutout || koalaHero} alt="" className="koala-chat-avatar" />
            <div className="koala-chat-heading">
              <strong>Koala 小语 <span>🐾 {equippedSkin.name}</span></strong>
              <small>Bạn thân AI · Học tiếng Trung cùng cậu</small>
            </div>
            <button
              type="button"
              className="koala-icon-button"
              onClick={() => {
                closeChat();
                navigate("/shop");
              }}
              aria-label="Đổi trang phục cho Koala"
              title="Đổi trang phục cho Koala"
              style={{ fontSize: "15px" }}
            >
              👕
            </button>
            <button type="button" className="koala-icon-button" onClick={() => setSettingsOpen((v) => !v)} aria-label="Cài đặt Koala" aria-expanded={settingsOpen} title="Cài đặt">⚙</button>
            <button type="button" className="koala-icon-button" onClick={closeChat} aria-label="Thu nhỏ trò chuyện" title="Thu nhỏ">−</button>
          </header>
          <div className="koala-chat-context" aria-live="polite">
            <span>📚 {memory?.current ? `Bài ${memory.current.number} · ${memory.current.title}` : "Tiếng Trung · HSK & chủ đề"}</span>
            <span>{focus || inLesson ? "Tập trung" : "Sẵn sàng giúp cậu"}</span>
          </div>
          {settingsOpen && (
            <Settings
              reminders={reminders}
              reducedMotion={reducedMotion}
              focus={focus}
              setReminders={setReminders}
              setReducedMotion={setReducedMotion}
              setFocus={setFocus}
              hasCustomPosition={hasCustomPosition}
              onResetPosition={resetPosition}
            />
          )}
          <div className="koala-chat-messages" aria-live="polite" aria-relevant="additions text">
            {memoryFailed && <small role="status">Chưa tải được tiến độ học tập.</small>}
            {!lessonId && memory?.resume && <div className="koala-study-note"><strong>Đang học dở · Bài {memory.resume.number}</strong>
              <span>{memory.resume.title} · {memory.resume.stage_label || `${memory.resume.percent}%`}</span>
              <button onClick={() => { closeChat(); navigate(`/learn/${memory.resume!.id}`); }}>Tiếp tục học →</button></div>}
            {reviewLesson && (reviewLesson.quiz || reviewLesson.listening) && <div className="koala-study-note">
              <strong>Bài {reviewLesson.number} · Kết quả lần gần nhất</strong>
              <span>{scoreLine(reviewLesson) || "Lần luyện nghe cũ chưa lưu số câu sai."}</span>
              {hasMistakes(reviewLesson) && <button aria-expanded={reviewId === reviewLesson.id} onClick={() => setReviewId(reviewId === reviewLesson.id ? null : reviewLesson.id)}>
                {reviewId === reviewLesson.id ? "Thu gọn phần ôn" : "Ôn lỗi cùng 小语"}</button>}
            </div>}
            {reviewLesson && reviewId === reviewLesson.id && hasMistakes(reviewLesson) &&
              <MistakePractice key={`${reviewId}/${reviewLesson.quiz?.at}/${reviewLesson.listening?.at}`} lesson={reviewLesson}
                onAsk={(question, id) => void sendMessage(question, id)}
                onListen={() => { closeChat(); navigate(`/learn/${reviewLesson.id}?practice=listening`); }} />}
            {messages.map((item, index) => (
              <div key={`${item.role}-${index}`} className={`koala-chat-message ${item.role}`}>
                <span className="koala-message-role">{item.role === "assistant" ? "🐨 Koala" : "Cậu"}</span>
                <div className="koala-message-text">{item.content}</div>
                {item.role === "assistant" && index > 0 && canRead &&
                  <button type="button" className="koala-read" onClick={() => readReply(item.content, index)}
                    aria-pressed={reading === index}>{reading === index ? "Dừng đọc" : "Nghe câu trả lời"}</button>}
              </div>
            ))}
            {sending && <div className="koala-chat-message assistant" aria-label="Koala đang suy nghĩ">
              <span className="koala-message-role">🐨 Koala đang suy nghĩ...</span>
              <div className="koala-chat-thinking"><i /><i /><i /></div>
            </div>}
            <div ref={bottomRef} />
          </div>
          {messages.length === 1 && (
            <div className="koala-quick-prompts" aria-label="Gợi ý câu hỏi">
              {QUICK_PROMPTS.map((prompt) => (
                <button key={prompt} type="button" disabled={sending} onClick={() => void sendMessage(prompt)}>{prompt}</button>
              ))}
            </div>
          )}
          {error && <div className="koala-chat-error" role="alert">{error}</div>}
          <form className="koala-chat-form" onSubmit={handleSubmit}>
            <textarea ref={inputRef} value={message} rows={2} maxLength={2500}
              aria-label="Nhắn tin cho Koala" placeholder="Có gì thắc mắc, hỏi Koala nha..."
              disabled={sending} onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (message.trim()) void sendMessage(message);
                }
              }} />
            <button type="submit" disabled={sending || !message.trim()} aria-label="Gửi tin nhắn cho Koala" title="Gửi">➤</button>
          </form>
          <p className="koala-chat-disclaimer">Koala có thể nhầm lẫn. Cậu hãy đối chiếu với bài học nhé.</p>
        </section>
      )}

      {!showPractice && !visibleResult && !open && bubble && !focus && (
        <div className={`koala-bubble ${bubble.angry ? "koala-bubble-angry" : ""}`} role="status">
          <button type="button" className="koala-bubble-close" onClick={later} aria-label="Đóng lời nhắc của Koala">×</button>
          <strong>{bubble.cn}</strong>
          <p>{bubble.text}</p>
          <div className="koala-bubble-actions">
            <button type="button" onClick={() => acceptPrompt(bubble)}>{bubble.angry ? "Xin lỗi, học ngay!" : bubble.primary}</button>
            {!bubble.angry && <button type="button" onClick={later}>Để sau</button>}
          </div>
        </div>
      )}

      {!showPractice && !visibleResult && !open && !bubble && pokeReaction && !focus && (
        <div
          key={pokeReaction.id}
          className={`koala-bubble koala-poke-bubble ${
            pokeReaction.zone === "overpoke" ? "koala-bubble-angry" : ""
          }`}
          role="status"
        >
          <button
            type="button"
            className="koala-bubble-close"
            onClick={() => {
              setPokeReaction(null);
              setMood("idle");
            }}
            aria-label="Đóng"
          >
            ×
          </button>
          <strong>{pokeReaction.cn}</strong>
          <p>{pokeReaction.vi}</p>
          <div className="koala-bubble-actions">
            <button type="button" onClick={openChat}>
              💬 Mở khung chat
            </button>
          </div>
        </div>
      )}

      {!open && settingsOpen && (
        <Settings
          reminders={reminders}
          reducedMotion={reducedMotion}
          focus={focus}
          setReminders={setReminders}
          setReducedMotion={setReducedMotion}
          setFocus={setFocus}
          hasCustomPosition={hasCustomPosition}
          onResetPosition={resetPosition}
        />
      )}
      <div className={`koala-character ${bubble && !open && !focus ? "koala-character-approach" : ""} koala-mood-${mood}`}>
        <button
          type="button"
          className="koala-character-button"
          onPointerDown={onDragPointerDown}
          onPointerEnter={reactToHover}
          onFocus={reactToHover}
          onClick={handleKoalaBodyClick}
          onDoubleClick={() => {
            if (!wasJustDragged()) openChat();
          }}
          aria-label={hasDot ? "Xem lời nhắc của Koala" : open ? "Thu nhỏ Koala" : "Kéo để di chuyển hoặc chạm vào Koala 小语 để tương tác"}
          title="Kéo để di chuyển Koala • Chạm Đầu / Tai / Bụng để tương tác • Nhấn 💬 để mở Chat"
          aria-expanded={open}
        >
          {hasDot && <span className="koala-reminder-dot" aria-hidden="true" />}
          {mood === "angry" && <span className="koala-anger-mark" aria-hidden="true">💢</span>}
          {mood === "sleeping" && <span className="koala-sleep-mark" aria-hidden="true">💤</span>}
          {pokeReaction && (
            <span key={pokeReaction.id} className="koala-poke-fx" aria-hidden="true">
              {pokeReaction.symbol}
            </span>
          )}
          {showPractice && practice.success && <span key={reactionId} aria-hidden="true" className="koala-praise-heart">♥</span>}
          <Koala3DCanvas
            talking={talking}
            chatOpen={open}
            greetingId={greetingId}
            approach={Boolean(bubble?.walk) && !open && !focus && !inLesson}
            mood={open && sending ? "thinking" : mood}
            reducedMotion={reducedMotion || focus}
            fallbackImage={image}
            skinId={equippedSkin.id}
          />
        </button>
        {!open && !focus && (
          <button
            type="button"
            className="koala-wave-button"
            onClick={openChat}
            aria-label="Mở khung trò chuyện với Koala 小语"
            title="Mở khung trò chuyện với Koala 小语"
          >
            💬
          </button>
        )}
        {!open && <span className="koala-name-tag">小语 · {equippedSkin.name}</span>}
        {!open && <button type="button" className="koala-settings-toggle" onClick={() => setSettingsOpen((v) => !v)}
          aria-label="Tùy chọn Koala" aria-expanded={settingsOpen} title="Tùy chọn Koala">⚙</button>}
      </div>
    </div>
  );
}

function Settings({
  reminders,
  reducedMotion,
  focus,
  setReminders,
  setReducedMotion,
  setFocus,
  hasCustomPosition,
  onResetPosition,
}: {
  reminders: boolean;
  reducedMotion: boolean;
  focus: boolean;
  setReminders: (value: boolean) => void;
  setReducedMotion: (value: boolean) => void;
  setFocus: (value: boolean) => void;
  hasCustomPosition: boolean;
  onResetPosition: () => void;
}) {
  const [snow, setSnow] = useState(getSnowPreference);
  useEffect(() => {
    const onSnow = (e: Event) => setSnow((e as CustomEvent<boolean>).detail);
    window.addEventListener(SNOW_TOGGLE_EVENT, onSnow);
    return () => window.removeEventListener(SNOW_TOGGLE_EVENT, onSnow);
  }, []);
  function update(key: string, value: boolean, setter: (value: boolean) => void) {
    setter(value); storeBoolean(key, value);
  }
  return <div className="koala-settings" aria-label="Tùy chỉnh Koala">
    <strong>Tùy chỉnh giao diện & 小语</strong>
    <label><input type="checkbox" checked={reminders} onChange={(event) => update(KEYS.reminders, event.target.checked, setReminders)} /> Tự chào và nhắc nhẹ</label>
    <label><input type="checkbox" checked={reducedMotion} onChange={(event) => update(KEYS.reducedMotion, event.target.checked, setReducedMotion)} /> Giảm chuyển động</label>
    <label><input type="checkbox" checked={focus} onChange={(event) => update(KEYS.focus, event.target.checked, setFocus)} /> Chế độ tập trung</label>
    <label><input type="checkbox" checked={snow} onChange={() => setSnow(toggleSnowPreference())} /> Hiệu ứng tuyết rơi</label>
    <button
      type="button"
      className="koala-reset-pos-btn"
      onClick={onResetPosition}
      disabled={!hasCustomPosition}
    >
      📍 Đưa Koala về góc mặc định
    </button>
    <small>Mẹo: Giữ chuột hoặc chạm kéo Koala đi bất kỳ đâu trên màn hình.</small>
  </div>;
}
