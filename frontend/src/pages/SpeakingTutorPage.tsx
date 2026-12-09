import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Capacitor } from "@capacitor/core";
import StudentAppLayout from "../components/StudentAppLayout";
import Koala3DCanvas, { type KoalaMood } from "../components/Koala3DCanvas";
import { API_URL, apiRequest } from "../services/api";
import { readLocalGamificationState, rewardUserActivity } from "../utils/koalaSkins";
import koalaHero from "../assets/koala/hero.webp";
import "./SpeakingTutorPage.css";

type TopicId = "free_talk" | "career" | "study" | "daily_life" | "custom";
type SpeakingLevel = "hsk1" | "natural";
type CallState = "idle" | "ringing" | "active";
type VoiceId = "xiaoxiao" | "yunxi" | "xiaoyi";

type SuggestionItem = {
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
};

type SpeakingFeedback = {
  is_natural?: boolean;
  praise_vi?: string;
  better_hanzi?: string;
  better_pinyin?: string;
  better_vi?: string;
  tip_vi?: string;
};

type DialogueTurn = {
  id: string;
  role: "assistant" | "user";
  hanzi: string;
  pinyin?: string;
  meaning_vi?: string;
  feedback?: SpeakingFeedback;
};

type TurnApiResponse = {
  reply_hanzi: string;
  reply_pinyin?: string;
  reply_vi?: string;
  feedback?: SpeakingFeedback;
  suggestions?: SuggestionItem[];
  mood?: KoalaMood;
};

type SessionSummary = {
  overall_score: number;
  fluency_score: number;
  grammar_score: number;
  vocab_score: number;
  summary_vi: string;
  strengths_vi: string[];
  improvements_vi: string[];
  key_phrases: SuggestionItem[];
  coins_earned: number;
  turns_spoken: number;
};

type TopicPreset = {
  id: TopicId;
  icon: string;
  label: string;
  opening_hanzi: string;
  opening_pinyin: string;
  opening_vi: string;
  starter_suggestions: SuggestionItem[];
};

const VOICE_OPTIONS: Array<{ id: VoiceId; label: string; sample: string }> = [
  { id: "xiaoxiao", label: "👩 Tiểu Hiểu (Nữ ấm)", sample: "你好呀，我是小语，很高兴和你聊天！" },
  { id: "yunxi", label: "👨 Vân Hy (Nam trầm)", sample: "你好，我是小语，今天我们聊点什么呢？" },
  { id: "xiaoyi", label: "👧 Tiểu Nghệ (Nữ tươi)", sample: "嗨！我是小语，准备好一起说中文了吗？" },
];

const TOPIC_PRESETS: TopicPreset[] = [
  {
    id: "free_talk",
    icon: "💬",
    label: "Tám chuyện",
    opening_hanzi: "喂，你好呀！今天过得怎么样？有什么好玩的事吗？",
    opening_pinyin: "Wéi, nǐ hǎo ya! Jīntiān guò de zěnmeyàng? Yǒu shénme hǎowán de shì ma?",
    opening_vi: "Alo, chào cậu! Hôm nay thế nào? Có chuyện gì vui không?",
    starter_suggestions: [
      {
        hanzi: "今天我挺开心的，刚喝了一杯奶茶！",
        pinyin: "Jīntiān wǒ tǐng kāixīn de, gāng hē le yì bēi nǎichá!",
        meaning_vi: "Hôm nay mình khá vui, vừa uống một ly trà sữa!",
      },
      {
        hanzi: "今天有点累，不过我想和你聊聊天。",
        pinyin: "Jīntiān yǒudiǎn lèi, búguò wǒ xiǎng hé nǐ liáoliao tiān.",
        meaning_vi: "Hôm nay hơi mệt, nhưng mình muốn tám chuyện với cậu.",
      },
      {
        hanzi: "我周末喜欢看电影和听音乐，你呢？",
        pinyin: "Wǒ zhōumò xǐhuan kàn diànyǐng hé tīng yīnyuè, nǐ ne?",
        meaning_vi: "Cuối tuần mình thích xem phim và nghe nhạc, cậu thì sao?",
      },
    ],
  },
  {
    id: "career",
    icon: "💼",
    label: "Công việc",
    opening_hanzi: "你好！我们聊聊未来吧，你以后想做什么工作呢？",
    opening_pinyin: "Nǐ hǎo! Wǒmen liáoliao wèilái ba, nǐ yǐhòu xiǎng zuò shénme gōngzuò ne?",
    opening_vi: "Chào cậu! Mình bàn về tương lai nhé, sau này cậu muốn làm nghề gì?",
    starter_suggestions: [
      {
        hanzi: "我以后想在一家国际公司工作。",
        pinyin: "Wǒ yǐhòu xiǎng zài yì jiā guójì gōngsī gōngzuò.",
        meaning_vi: "Sau này mình muốn làm ở công ty quốc tế.",
      },
      {
        hanzi: "我对科技和人工智能很感兴趣。",
        pinyin: "Wǒ duì kējì hé réngōng zhìnéng hěn gǎn xìngqù.",
        meaning_vi: "Mình rất thích công nghệ và trí tuệ nhân tạo.",
      },
      {
        hanzi: "学好汉语对我的未来工作很有帮助。",
        pinyin: "Xuéhǎo Hànyǔ duì wǒ de wèilái gōngzuò hěn yǒu bāngzhù.",
        meaning_vi: "Giỏi tiếng Trung rất có ích cho công việc tương lai.",
      },
    ],
  },
  {
    id: "study",
    icon: "🎓",
    label: "Học tập",
    opening_hanzi: "最近学习忙不忙？你觉得学汉语哪里最难？",
    opening_pinyin: "Zuìjìn xuéxí máng bu máng? Nǐ juéde xué Hànyǔ nǎlǐ zuì nán?",
    opening_vi: "Dạo này học bận không? Cậu thấy học tiếng Trung phần nào khó nhất?",
    starter_suggestions: [
      {
        hanzi: "最近有点忙，我在准备考HSK。",
        pinyin: "Zuìjìn yǒudiǎn máng, wǒ zài zhǔnbèi kǎo HSK.",
        meaning_vi: "Dạo này hơi bận, mình đang ôn thi HSK.",
      },
      {
        hanzi: "我觉得口语最难，所以想多练习。",
        pinyin: "Wǒ juéde kǒuyǔ zuì nán, suǒyǐ xiǎng duō liànxí.",
        meaning_vi: "Mình thấy kỹ năng nói khó nhất, nên muốn luyện nhiều hơn.",
      },
      {
        hanzi: "我每天学习三十分钟汉语。",
        pinyin: "Wǒ měitiān xuéxí sānshí fēnzhōng Hànyǔ.",
        meaning_vi: "Mỗi ngày mình học tiếng Trung 30 phút.",
      },
    ],
  },
  {
    id: "daily_life",
    icon: "☕",
    label: "Đời sống",
    opening_hanzi: "如果明天放假，你最想去哪里玩或者吃什么？",
    opening_pinyin: "Rúguǒ míngtiān fàngjià, nǐ zuì xiǎng qù nǎlǐ wán huòzhě chī shénme?",
    opening_vi: "Nếu mai được nghỉ, cậu muốn đi đâu chơi hoặc ăn món gì nhất?",
    starter_suggestions: [
      {
        hanzi: "我想去北京和上海旅游。",
        pinyin: "Wǒ xiǎng qù Běijīng hé Shànghǎi lǚyóu.",
        meaning_vi: "Mình muốn đi du lịch Bắc Kinh và Thượng Hải.",
      },
      {
        hanzi: "我想和朋友一起去吃火锅！",
        pinyin: "Wǒ xiǎng hé péngyou yìqǐ qù chī huǒguō!",
        meaning_vi: "Mình muốn cùng bạn bè đi ăn lẩu!",
      },
      {
        hanzi: "我想在家休息，顺便看一部电影。",
        pinyin: "Wǒ xiǎng zài jiā xiūxi, shùnbiàn kàn yí bù diànyǐng.",
        meaning_vi: "Mình muốn nghỉ ở nhà, tiện thể xem một bộ phim.",
      },
    ],
  },
  {
    id: "custom",
    icon: "✨",
    label: "Tự chọn",
    opening_hanzi: "我接通啦！今天你想聊什么话题都可以，你先说吧！",
    opening_pinyin: "Wǒ jiētōng la! Jīntiān nǐ xiǎng liáo shénme huàtí dōu kěyǐ, nǐ xiān shuō ba!",
    opening_vi: "Tớ nghe máy rồi! Hôm nay cậu muốn bàn chủ đề gì cũng được, nói trước đi!",
    starter_suggestions: [
      {
        hanzi: "今天我想聊聊我的梦想。",
        pinyin: "Jīntiān wǒ xiǎng liáoliao wǒ de mèngxiǎng.",
        meaning_vi: "Hôm nay mình muốn tâm sự về ước mơ.",
      },
      {
        hanzi: "你可以帮我练习工作面试吗？",
        pinyin: "Nǐ kěyǐ bāng wǒ liànxí gōngzuò miànshì ma?",
        meaning_vi: "Cậu giúp mình luyện phỏng vấn xin việc nhé?",
      },
      {
        hanzi: "我最近在看一部很好看的电视剧。",
        pinyin: "Wǒ zuìjìn zài kàn yí bù hěn hǎokàn de diànshìjù.",
        meaning_vi: "Gần đây mình đang xem một bộ phim rất hay.",
      },
    ],
  },
];

type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onresult: ((ev: {
    resultIndex: number;
    results: ArrayLike<{
      isFinal: boolean;
      0: { transcript: string };
    }>;
  }) => void) | null;
};

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function tryExtractJson(raw: string): Record<string, unknown> | null {
  try {
    const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first >= 0 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1)) as Record<string, unknown>;
    }
  } catch {
    // ignore parse failure
  }
  return null;
}

function formatCallTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function playPhoneCue(kind: "ring" | "turn" | "hangup", volume01: number) {
  if (volume01 <= 0) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    if (kind === "ring") {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.frequency.value = 440;
      osc2.frequency.value = 480;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.07 * volume01, now + 0.04);
      gain.gain.setValueAtTime(0.07 * volume01, now + 0.36);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc1.connect(gain);
      osc2.connect(gain);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.44);
      osc2.stop(now + 0.44);
      window.setTimeout(() => void ctx.close(), 550);
    } else if (kind === "turn") {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(820, now + 0.1);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.08 * volume01, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.13);
      window.setTimeout(() => void ctx.close(), 220);
    } else {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(500, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.2);
      gain.gain.setValueAtTime(0.08 * volume01, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.23);
      window.setTimeout(() => void ctx.close(), 300);
    }
  } catch {
    // ignore Web Audio failure
  }
}

function pickBestChineseVoice(voicePref: VoiceId): SpeechSynthesisVoice | null {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const zhVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("zh"));
  if (!zhVoices.length) return null;

  const preferredKeywords =
    voicePref === "yunxi"
      ? ["yunxi", "yunjian", "male", "kangkang"]
      : voicePref === "xiaoyi"
        ? ["xiaoyi", "huihui", "natural"]
        : ["xiaoxiao", "natural", "online", "google", "yaoyao"];

  for (const kw of preferredKeywords) {
    const found = zhVoices.find((v) => v.name.toLowerCase().includes(kw));
    if (found) return found;
  }
  return zhVoices.find((v) => v.lang.toLowerCase().includes("cn")) || zhVoices[0];
}

function MicSvg({ muted }: { muted?: boolean }) {
  if (muted) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="2" y1="2" x2="22" y2="22" />
        <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
        <path d="M5 10v2a7 7 0 0 0 12 5" />
        <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
        <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
        <line x1="12" y1="19" x2="12" y2="22" />
      </svg>
    );
  }
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <line x1="12" y1="17" x2="12" y2="22" />
      <line x1="8" y1="22" x2="16" y2="22" />
    </svg>
  );
}

function HangupSvg() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
      <line x1="22" y1="2" x2="2" y2="22" />
    </svg>
  );
}

export default function SpeakingTutorPage() {
  const [topicId, setTopicId] = useState<TopicId>("free_talk");
  const [customTopic, setCustomTopic] = useState("");
  const [level, setLevel] = useState<SpeakingLevel>("hsk1");
  const [voiceId, setVoiceId] = useState<VoiceId>("xiaoxiao");
  const [micLang, setMicLang] = useState<"zh-CN" | "vi-VN">("zh-CN");
  const [callState, setCallState] = useState<CallState>("idle");
  const [callSeconds, setCallSeconds] = useState(0);
  const [micMuted, setMicMuted] = useState(false);

  const [showPinyin, setShowPinyin] = useState(true);
  const [showVi, setShowVi] = useState(true);
  const [showHints, setShowHints] = useState(false);
  const [speechRate, setSpeechRate] = useState(0.92);
  const [volume, setVolume] = useState<number>(() => {
    const saved = Number(localStorage.getItem("sp-tutor-volume"));
    return Number.isFinite(saved) && saved >= 0 && saved <= 100 ? saved : 92;
  });
  const [speakerMuted, setSpeakerMuted] = useState(false);

  const activePreset = useMemo(
    () => TOPIC_PRESETS.find((t) => t.id === topicId) || TOPIC_PRESETS[0],
    [topicId]
  );

  const [turns, setTurns] = useState<DialogueTurn[]>(() => [
    {
      id: "init-0",
      role: "assistant",
      hanzi: TOPIC_PRESETS[0].opening_hanzi,
      pinyin: TOPIC_PRESETS[0].opening_pinyin,
      meaning_vi: TOPIC_PRESETS[0].opening_vi,
    },
  ]);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>(
    TOPIC_PRESETS[0].starter_suggestions
  );

  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [textInput, setTextInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [koalaMood, setKoalaMood] = useState<KoalaMood>("greeting");
  const [greetingId, setGreetingId] = useState(1);
  const [micError, setMicError] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [skinId, setSkinId] = useState(() => readLocalGamificationState().equipped_skin);

  // Summary Modal
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [rewardNotice, setRewardNotice] = useState("");

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const transcriptBoxRef = useRef<HTMLDivElement | null>(null);
  const callStateRef = useRef<CallState>(callState);
  const micMutedRef = useRef<boolean>(micMuted);
  const voiceIdRef = useRef<VoiceId>(voiceId);
  const finalCapturedRef = useRef("");
  const restartTimerRef = useRef<number | null>(null);
  const ringTimerRef = useRef<number | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micMeterRafRef = useRef<number>(0);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    voiceIdRef.current = voiceId;
  }, [voiceId]);

  useEffect(() => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
  }, []);

  useEffect(() => {
    if (callState !== "active") {
      setCallSeconds(0);
      return;
    }
    const id = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  useEffect(() => {
    const onUpdated = () => setSkinId(readLocalGamificationState().equipped_skin);
    window.addEventListener("koala-gamification-updated", onUpdated);
    return () => window.removeEventListener("koala-gamification-updated", onUpdated);
  }, []);

  useEffect(() => {
    const el = transcriptBoxRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [turns, thinking, interimText]);

  const stopMicMeter = useCallback(() => {
    cancelAnimationFrame(micMeterRafRef.current);
    setMicLevel(0);
    if (micAudioCtxRef.current) {
      void micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
  }, []);

  const startMicMeter = useCallback(async () => {
    // On Capacitor Android, avoid holding a separate WebView getUserMedia stream
    // so Android's native SpeechRecognizer & MediaPlayer never conflict over audio focus.
    if (Capacitor.isNativePlatform()) return;
    if (micStreamRef.current || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      micAudioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const dataArr = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!micAudioCtxRef.current) return;
        analyser.getByteFrequencyData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
        setMicLevel(Math.min(1, sum / dataArr.length / 65));
        micMeterRafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Optional visual meter
    }
  }, []);

  const stopAiAudio = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (audioPlayerRef.current) {
      audioPlayerRef.current.onended = null;
      audioPlayerRef.current.onerror = null;
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      if (ringTimerRef.current) window.clearTimeout(ringTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      stopAiAudio();
      stopMicMeter();
    };
  }, [stopAiAudio, stopMicMeter]);

  const effectiveVolume = speakerMuted ? 0 : volume / 100;

  const updateVolume = useCallback((nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)));
    setVolume(clamped);
    if (clamped > 0) setSpeakerMuted(false);
    localStorage.setItem("sp-tutor-volume", String(clamped));
    if (audioPlayerRef.current) {
      audioPlayerRef.current.volume = clamped / 100;
      audioPlayerRef.current.muted = clamped === 0;
    }
  }, []);

  useEffect(() => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.volume = effectiveVolume;
      audioPlayerRef.current.muted = speakerMuted || volume === 0;
    }
  }, [effectiveVolume, speakerMuted, volume]);

  // Always uses fresh voiceIdRef (or explicit overrideVoice) via Edge Neural TTS (/ai-speaking/tts)
  const speakChinese = useCallback(
    (
      text: string,
      customRate?: number,
      onFinished?: () => void,
      overrideVoice?: VoiceId
    ) => {
      const cleanText = text.trim();
      if (!cleanText) {
        onFinished?.();
        return;
      }

      stopAiAudio();
      if (effectiveVolume <= 0) {
        onFinished?.();
        return;
      }

      const activeVoice = overrideVoice ?? voiceIdRef.current;
      const rateToUse = customRate ?? speechRate;

      const speakWithBrowserFallback = () => {
        if (!("speechSynthesis" in window)) {
          onFinished?.();
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cleanText);
        utter.lang = "zh-CN";
        const bestVoice = pickBestChineseVoice(activeVoice);
        if (bestVoice) utter.voice = bestVoice;
        utter.pitch = activeVoice === "yunxi" ? 0.78 : activeVoice === "xiaoyi" ? 1.18 : 1.0;
        utter.rate = rateToUse;
        utter.volume = effectiveVolume;
        utter.onstart = () => setSpeaking(true);
        utter.onend = () => {
          setSpeaking(false);
          onFinished?.();
        };
        utter.onerror = () => {
          setSpeaking(false);
          onFinished?.();
        };
        window.speechSynthesis.speak(utter);
      };

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      const clampedRate = Math.max(0.55, Math.min(1.35, rateToUse));
      const streamParams = new URLSearchParams({
        text: cleanText.slice(0, 600),
        voice: activeVoice,
        rate: clampedRate.toFixed(2),
      });
      const streamUrl = `${API_URL}/ai-speaking/tts-stream?${streamParams.toString()}`;

      let finishedOnce = false;
      const finishOnce = () => {
        if (finishedOnce) return;
        finishedOnce = true;
        setSpeaking(false);
        onFinished?.();
      };

      const fallbackPostOrBrowser = () => {
        if (controller.signal.aborted) {
          setSpeaking(false);
          return;
        }
        // CapacitorHttp corrupts binary res.blob(), so on native Android go straight to browser/native fallback
        if (Capacitor.isNativePlatform()) {
          speakWithBrowserFallback();
          return;
        }
        const token = localStorage.getItem("access_token");
        fetch(`${API_URL}/ai-speaking/tts`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            text: cleanText,
            voice: activeVoice,
            rate: clampedRate,
          }),
          signal: controller.signal,
        })
          .then(async (res) => {
            if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
            const blob = await res.blob();
            if (controller.signal.aborted) return;
            const url = URL.createObjectURL(blob);
            audioObjectUrlRef.current = url;
            const postAudio = new Audio(url);
            postAudio.setAttribute("playsinline", "true");
            postAudio.volume = effectiveVolume;
            audioPlayerRef.current = postAudio;

            postAudio.onended = () => {
              if (audioObjectUrlRef.current === url) {
                URL.revokeObjectURL(url);
                audioObjectUrlRef.current = null;
              }
              audioPlayerRef.current = null;
              finishOnce();
            };
            postAudio.onerror = () => {
              setSpeaking(false);
              speakWithBrowserFallback();
            };
            await postAudio.play();
          })
          .catch((err) => {
            if (controller.signal.aborted || err?.name === "AbortError") {
              setSpeaking(false);
              return;
            }
            setSpeaking(false);
            speakWithBrowserFallback();
          });
      };

      // Primary path: direct GET MP3 stream played natively by HTMLAudioElement / Android MediaPlayer
      setSpeaking(true);
      const audio = new Audio();
      audio.preload = "auto";
      audio.setAttribute("playsinline", "true");
      audio.volume = effectiveVolume;
      audioPlayerRef.current = audio;

      let fellBack = false;
      const triggerFallback = () => {
        if (fellBack || controller.signal.aborted) return;
        fellBack = true;
        if (audioPlayerRef.current === audio) {
          audioPlayerRef.current = null;
        }
        fallbackPostOrBrowser();
      };

      audio.onended = () => {
        if (audioPlayerRef.current === audio) {
          audioPlayerRef.current = null;
        }
        finishOnce();
      };
      audio.onerror = triggerFallback;
      audio.src = streamUrl;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(triggerFallback);
      }
    },
    [effectiveVolume, speechRate, stopAiAudio]
  );

  const startListeningRef = useRef<() => void>(() => {});

  const scheduleAutoListenIfInCall = useCallback(() => {
    if (callStateRef.current !== "active" || micMutedRef.current) return;
    if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
    restartTimerRef.current = window.setTimeout(() => {
      if (callStateRef.current === "active" && !micMutedRef.current) {
        playPhoneCue("turn", effectiveVolume);
        startListeningRef.current();
      }
    }, 300);
  }, [effectiveVolume]);

  const sendSpokenMessage = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned || thinking) return;

      setMicError("");
      setTextInput("");
      setInterimText("");
      stopAiAudio();

      const userTurnId = `user-${Date.now()}`;
      const newUserTurn: DialogueTurn = {
        id: userTurnId,
        role: "user",
        hanzi: cleaned,
      };

      const nextHistory = [...turns, newUserTurn];
      setTurns(nextHistory);
      setThinking(true);
      setKoalaMood("thinking");

      const historyPayload = nextHistory.slice(-10).map((t) => ({
        role: t.role,
        hanzi: t.hanzi,
        meaning_vi: t.meaning_vi || "",
      }));

      let result: TurnApiResponse | null = null;

      try {
        result = (await apiRequest("/ai-speaking/turn", {
          method: "POST",
          body: JSON.stringify({
            topic: topicId,
            custom_topic: customTopic.trim(),
            level,
            user_text: cleaned,
            history: historyPayload,
          }),
        })) as TurnApiResponse;
      } catch {
        try {
          const fallbackPrompt = `Bạn là 小语 AI đang gọi điện thoại trò chuyện tiếng Trung. Chủ đề: "${
            customTopic.trim() || activePreset.label
          }". Cấp độ: ${level === "hsk1" ? "HSK 1 dễ hiểu" : "Giao tiếp tự nhiên"}.
Học viên vừa nói: "${cleaned}".
Trả về DUY NHẤT JSON:
{"reply_hanzi":"câu đáp tự nhiên có hỏi tiếp","reply_pinyin":"pinyin","reply_vi":"nghĩa Việt","feedback":{"is_natural":true,"praise_vi":"khen ngắn","better_hanzi":"câu hay hơn","better_pinyin":"pinyin","better_vi":"nghĩa","tip_vi":"mẹo ngắn"},"suggestions":[{"hanzi":"gợi ý 1","pinyin":"p1","meaning_vi":"n1"},{"hanzi":"gợi ý 2","pinyin":"p2","meaning_vi":"n2"},{"hanzi":"gợi ý 3","pinyin":"p3","meaning_vi":"n3"}],"mood":"celebrating"}`;
          const tutorRes = (await apiRequest("/ai-tutor/ask", {
            method: "POST",
            body: JSON.stringify({
              message: fallbackPrompt,
              history: nextHistory.slice(-6).map((h) => ({
                role: h.role,
                content: h.hanzi,
              })),
            }),
          })) as { answer?: string };
          const parsed = tutorRes?.answer ? tryExtractJson(tutorRes.answer) : null;
          if (parsed && typeof parsed.reply_hanzi === "string") {
            result = parsed as unknown as TurnApiResponse;
          }
        } catch {
          // fallback below
        }
      }

      if (!result || !result.reply_hanzi) {
        result = {
          reply_hanzi: "哈哈，听起来真有意思！你可以再多跟我说说吗？",
          reply_pinyin: "Hāhā, tīng qǐlái zhēn yǒu yìsi! Nǐ kěyǐ zài duō gēn wǒ shuōshuo ma?",
          reply_vi: "Haha, nghe thú vị thật đấy! Cậu kể thêm cho tớ nghe đi!",
          feedback: {
            is_natural: true,
            praise_vi: "Phản xạ rất tự tin! Tiếp tục giữ mạch nói nhé.",
            tip_vi: "Thêm 嗯 (ừm) hoặc 其实 (thật ra) ở đầu câu sẽ nghe rất tự nhiên.",
          },
          suggestions: activePreset.starter_suggestions,
          mood: "helping",
        };
      }

      const aiMood: KoalaMood = result.mood || "celebrating";
      setKoalaMood(aiMood);
      if (aiMood === "greeting" || aiMood === "celebrating") {
        setGreetingId((g) => g + 1);
      }

      setTurns((prev) => [
        ...prev.map((item) =>
          item.id === userTurnId && result?.feedback
            ? { ...item, feedback: result.feedback }
            : item
        ),
        {
          id: `ai-${Date.now()}`,
          role: "assistant",
          hanzi: result.reply_hanzi,
          pinyin: result.reply_pinyin,
          meaning_vi: result.reply_vi,
        },
      ]);

      if (Array.isArray(result.suggestions) && result.suggestions.length > 0) {
        setSuggestions(result.suggestions.slice(0, 3));
      }

      setThinking(false);

      speakChinese(result.reply_hanzi, undefined, () => {
        scheduleAutoListenIfInCall();
      });
    },
    [
      thinking,
      turns,
      topicId,
      customTopic,
      level,
      activePreset,
      stopAiAudio,
      speakChinese,
      scheduleAutoListenIfInCall,
    ]
  );

  const stopListening = useCallback(() => {
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError("Hãy dùng Chrome hoặc Edge để bật Micro trò chuyện cùng 小语 nhé!");
      return;
    }

    stopAiAudio();
    setMicError("");
    setInterimText("");
    finalCapturedRef.current = "";

    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const rec = new Ctor();
    rec.lang = micLang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setListening(true);
      setKoalaMood("helping");
    };

    rec.onresult = (event) => {
      let interim = "";
      let finalStr = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalStr += chunk;
        } else {
          interim += chunk;
        }
      }
      if (finalStr.trim()) {
        finalCapturedRef.current = (finalCapturedRef.current + " " + finalStr).trim();
      } else if (interim.trim() && Capacitor.isNativePlatform()) {
        // Android SpeechRecognizer sometimes ends right after partialResults without a separate final callback
        finalCapturedRef.current = interim.trim();
      }
      setInterimText((finalCapturedRef.current || interim).trim());
    };

    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error === "not-allowed") {
        setMicError("Hãy cho phép ứng dụng sử dụng micro trong hộp thoại quyền của Android rồi thử lại nhé!");
        setCallState("idle");
        stopMicMeter();
      } else if (ev.error === "no-speech") {
        if (callStateRef.current === "active" && !micMutedRef.current) {
          restartTimerRef.current = window.setTimeout(() => {
            if (callStateRef.current === "active" && !micMutedRef.current) {
              startListeningRef.current();
            }
          }, 500);
        }
      } else if (ev.error !== "aborted") {
        setMicError("Tín hiệu Micro bị gián đoạn, bấm Micro nói lại nhé.");
      }
    };

    rec.onend = () => {
      setListening(false);
      const captured = finalCapturedRef.current.trim();
      finalCapturedRef.current = "";
      if (captured) {
        void sendSpokenMessage(captured);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }, [micLang, sendSpokenMessage, stopAiAudio, stopMicMeter]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Voice switch with immediate live preview so user hears the new voice right away
  const handleVoiceChange = (nextVoice: VoiceId) => {
    setVoiceId(nextVoice);
    voiceIdRef.current = nextVoice;
    const opt = VOICE_OPTIONS.find((v) => v.id === nextVoice);
    if (opt && !listening && !thinking) {
      speakChinese(opt.sample, undefined, undefined, nextVoice);
    }
  };

  const handleStartCall = () => {
    if (callState !== "idle") return;
    setMicError("");
    setMicMuted(false);
    setSummary(null);
    setRewardNotice("");
    setCallState("ringing");
    setKoalaMood("greeting");
    setGreetingId((g) => g + 1);

    playPhoneCue("ring", effectiveVolume);
    void startMicMeter();

    const openingText =
      turns[turns.length - 1]?.role === "assistant"
        ? turns[turns.length - 1].hanzi
        : activePreset.opening_hanzi;

    ringTimerRef.current = window.setTimeout(() => {
      setCallState("active");
      callStateRef.current = "active";
      speakChinese(openingText, undefined, () => {
        scheduleAutoListenIfInCall();
      });
    }, 650);
  };

  const userTurnsCount = useMemo(
    () => turns.filter((t) => t.role === "user").length,
    [turns]
  );

  const handleFinishSession = useCallback(async () => {
    if (userTurnsCount === 0 || summaryLoading) return;
    setSummaryLoading(true);
    setKoalaMood("celebrating");

    const historyPayload = turns.map((t) => ({
      role: t.role,
      hanzi: t.hanzi,
      meaning_vi: t.meaning_vi || "",
    }));

    let evalResult: SessionSummary | null = null;
    try {
      evalResult = (await apiRequest("/ai-speaking/summary", {
        method: "POST",
        body: JSON.stringify({
          topic: topicId,
          custom_topic: customTopic.trim(),
          level,
          history: historyPayload,
        }),
      })) as SessionSummary;
    } catch {
      const coins = Math.min(60, Math.max(15, userTurnsCount * 10));
      const base = Math.min(94, 74 + userTurnsCount * 4);
      evalResult = {
        overall_score: base,
        fluency_score: base,
        grammar_score: Math.max(70, base - 2),
        vocab_score: Math.min(96, base + 2),
        summary_vi: `Xuất sắc! Cậu đã hoàn thành ${userTurnsCount} lượt trò chuyện tự nhiên cùng 小语.`,
        strengths_vi: [
          "Phản xạ giao tiếp tự tin, nói chuyện tự nhiên.",
          "Duy trì mạch nói bám sát chủ đề.",
        ],
        improvements_vi: [
          "Mở rộng câu bằng từ nối 因为…所以… hoặc 但是.",
          "Nghe nhại lại ngữ điệu giọng Neural của 小语.",
        ],
        key_phrases: suggestions,
        coins_earned: coins,
        turns_spoken: userTurnsCount,
      };
    }

    setSummary(evalResult);
    setSummaryLoading(false);

    if (evalResult.coins_earned > 0) {
      const reward = await rewardUserActivity(
        "lesson",
        evalResult.coins_earned,
        `Hoàn thành buổi luyện nói AI (${userTurnsCount} lượt)`
      );
      setRewardNotice(`+${reward.awarded} Xu Koala đã được cộng!`);
    }
  }, [userTurnsCount, summaryLoading, turns, topicId, customTopic, level, suggestions]);

  const handleEndCall = () => {
    if (ringTimerRef.current) {
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    callStateRef.current = "idle";
    setCallState("idle");
    setMicMuted(false);
    stopListening();
    stopAiAudio();
    stopMicMeter();
    playPhoneCue("hangup", effectiveVolume);

    if (userTurnsCount > 0) {
      void handleFinishSession();
    }
  };

  // Single center Mic button behavior during active call:
  // - If AI is speaking -> interrupt AI & listen immediately
  // - If listening -> toggle mute
  // - If muted -> unmute & listen immediately
  const handleCenterMicTap = () => {
    if (callState === "idle") {
      handleStartCall();
      return;
    }
    if (speaking) {
      stopAiAudio();
      setMicMuted(false);
      micMutedRef.current = false;
      startListening();
      return;
    }
    if (micMuted) {
      setMicMuted(false);
      micMutedRef.current = false;
      if (!thinking) startListening();
    } else if (listening) {
      setMicMuted(true);
      micMutedRef.current = true;
      stopListening();
    } else if (!thinking) {
      startListening();
    }
  };

  const handleSelectTopic = (nextId: TopicId) => {
    const wasInCall = callState === "active";
    stopListening();
    stopAiAudio();
    setTopicId(nextId);
    setSummary(null);
    setRewardNotice("");
    const preset = TOPIC_PRESETS.find((t) => t.id === nextId) || TOPIC_PRESETS[0];
    setTurns([
      {
        id: `init-${Date.now()}`,
        role: "assistant",
        hanzi: preset.opening_hanzi,
        pinyin: preset.opening_pinyin,
        meaning_vi: preset.opening_vi,
      },
    ]);
    setSuggestions(preset.starter_suggestions);
    setKoalaMood("greeting");
    setGreetingId((g) => g + 1);
    if (wasInCall) {
      speakChinese(preset.opening_hanzi, undefined, () => {
        scheduleAutoListenIfInCall();
      });
    }
  };

  const handleTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    void sendSpokenMessage(textInput);
  };

  const latestAssistantTurn = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].role === "assistant") return turns[i];
    }
    return turns[0] || null;
  }, [turns]);

  const statusBadgeText =
    callState === "ringing"
      ? "Đang kết nối..."
      : listening
        ? `Đang nghe (${micLang === "zh-CN" ? "Trung" : "Việt"})`
        : thinking
          ? "小语 đang nghĩ..."
          : speaking
            ? "小语 đang nói..."
            : callState === "active" && micMuted
              ? "Đang tắt Mic"
              : callState === "active"
                ? "Đang gọi"
                : "Sẵn sàng";

  const micHintCaption =
    callState === "idle"
      ? "Chạm Micro để gọi chuyện với 小语"
      : speaking
        ? "Chạm Micro để ngắt lời & nói ngay"
        : listening
          ? "Bạn cứ nói tự nhiên · Chạm để tắt Mic"
          : micMuted
            ? "Mic đang tắt · Chạm để bật lại"
            : thinking
              ? "Chờ 小语 phản hồi..."
              : "Chạm Micro để nói tiếp";

  return (
    <StudentAppLayout>
      <main className="sp-page">
        {/* Compact Single-Row Topic & Level Strip */}
        <section className="sp-compact-bar">
          <div className="sp-topic-bar" role="tablist" aria-label="Chủ đề trò chuyện">
            {TOPIC_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                role="tab"
                aria-selected={topicId === preset.id}
                className={`sp-topic-pill ${topicId === preset.id ? "active" : ""}`}
                onClick={() => handleSelectTopic(preset.id)}
              >
                <span>{preset.icon}</span>
                <span>{preset.label}</span>
              </button>
            ))}
          </div>

          <div className="sp-compact-right">
            <div className="sp-level-switch" role="group" aria-label="Cấp độ">
              <button
                type="button"
                className={level === "hsk1" ? "active" : ""}
                onClick={() => setLevel("hsk1")}
              >
                HSK 1
              </button>
              <button
                type="button"
                className={level === "natural" ? "active" : ""}
                onClick={() => setLevel("natural")}
              >
                Tự nhiên
              </button>
            </div>
            {userTurnsCount > 0 && (
              <button
                type="button"
                className="sp-finish-btn"
                disabled={summaryLoading}
                onClick={() => void handleFinishSession()}
              >
                {summaryLoading ? "Đang chấm..." : `🏁 Chấm điểm (${userTurnsCount})`}
              </button>
            )}
          </div>
        </section>

        {topicId === "custom" && (
          <div className="sp-custom-topic-row">
            <input
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder="Nhập chủ đề muốn nói với 小语 (VD: Phỏng vấn IT, kế hoạch 5 năm tới, phim yêu thích...)"
            />
          </div>
        )}

        {/* Clean 2-Column Voice Studio */}
        <section className="sp-workspace">
          {/* LEFT: Minimalist 3D Koala Voice Call Stage */}
          <div className={`sp-stage-card ${callState !== "idle" ? "sp-in-call-card" : ""}`}>
            <div className="sp-stage-topbar">
              <div className="sp-stage-left-meta">
                <span
                  className={`sp-status-pill ${
                    callState === "ringing"
                      ? "is-ringing"
                      : listening
                        ? "is-listening"
                        : speaking
                          ? "is-speaking"
                          : thinking
                            ? "is-thinking"
                            : ""
                  }`}
                >
                  <span className="sp-status-dot" />
                  {statusBadgeText}
                </span>
                {callState === "active" && (
                  <span className="sp-call-timer">{formatCallTime(callSeconds)}</span>
                )}
              </div>

              <div className="sp-stage-topbar-right">
                <select
                  className="sp-voice-select"
                  value={voiceId}
                  onChange={(e) => handleVoiceChange(e.target.value as VoiceId)}
                  aria-label="Chọn giọng nói AI"
                  title="Đổi giọng nói gia sư AI (nghe thử ngay)"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>

                <div className="sp-vol-control" aria-label="Âm lượng loa">
                  <button
                    type="button"
                    className="sp-vol-btn"
                    onClick={() => setSpeakerMuted((m) => !m)}
                    title={speakerMuted || volume === 0 ? "Bật loa" : `Âm lượng ${volume}%`}
                  >
                    {speakerMuted || volume === 0 ? "🔇" : volume < 50 ? "🔉" : "🔊"}
                  </button>
                  <div className="sp-vol-drawer">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={speakerMuted ? 0 : volume}
                      onChange={(e) => updateVolume(Number(e.target.value))}
                      aria-label="Thanh trượt âm lượng"
                    />
                    <span>{speakerMuted ? 0 : volume}%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3D Koala Centerpiece */}
            <div
              className={`sp-koala-stage ${
                callState === "ringing"
                  ? "is-ringing"
                  : listening
                    ? "is-listening"
                    : speaking
                      ? "is-speaking"
                      : ""
              }`}
            >
              <div className="sp-koala-canvas-box">
                <Koala3DCanvas
                  talking={speaking || listening}
                  chatOpen={true}
                  mood={koalaMood}
                  reducedMotion={false}
                  fallbackImage={koalaHero}
                  approach={false}
                  greetingId={greetingId}
                  skinId={skinId}
                />
              </div>

              <div
                className={`sp-wave ${listening || speaking || callState === "ringing" ? "is-active" : ""}`}
                aria-hidden="true"
              >
                {[0.55, 0.85, 1, 0.9, 1, 0.78, 0.5].map((weight, idx) => (
                  <span
                    key={idx}
                    style={
                      listening && micLevel > 0.04
                        ? {
                            height: `${Math.round(6 + micLevel * 22 * weight)}px`,
                            animation: "none",
                          }
                        : undefined
                    }
                  />
                ))}
              </div>

              {interimText ? (
                <div className="sp-live-caption sp-caption-user" role="status">
                  <strong>“{interimText}”</strong>
                </div>
              ) : (
                callState === "active" &&
                latestAssistantTurn && (
                  <div className="sp-live-caption" role="status">
                    <strong lang="zh">{latestAssistantTurn.hanzi}</strong>
                    {showPinyin && latestAssistantTurn.pinyin && (
                      <small className="sp-cap-py">{latestAssistantTurn.pinyin}</small>
                    )}
                    {showVi && latestAssistantTurn.meaning_vi && (
                      <small>{latestAssistantTurn.meaning_vi}</small>
                    )}
                  </div>
                )
              )}
            </div>

            {/* Minimal Circular Microphone Action Area */}
            <div className="sp-mic-orb-area">
              <div className="sp-orb-row">
                {callState !== "idle" && (
                  <button
                    type="button"
                    className={`sp-orb-side ${micLang === "vi-VN" ? "is-vi" : ""}`}
                    onClick={() => {
                      const next = micLang === "zh-CN" ? "vi-VN" : "zh-CN";
                      setMicLang(next);
                      if (listening) {
                        stopListening();
                        window.setTimeout(() => startListeningRef.current(), 200);
                      }
                    }}
                    title={
                      micLang === "zh-CN"
                        ? "Đang nghe tiếng Trung · Bấm để nói tiếng Việt khi bí từ"
                        : "Đang nghe tiếng Việt (gỡ bí) · Bấm để quay lại tiếng Trung"
                    }
                  >
                    {micLang === "zh-CN" ? "🇨🇳" : "🇻🇳"}
                  </button>
                )}

                <button
                  type="button"
                  className={`sp-mic-orb ${
                    callState === "idle"
                      ? "is-idle"
                      : micMuted
                        ? "is-muted"
                        : listening
                          ? "is-listening"
                          : speaking
                            ? "is-speaking"
                            : "is-active"
                  }`}
                  disabled={thinking}
                  onClick={handleCenterMicTap}
                  aria-label={micHintCaption}
                  title={micHintCaption}
                >
                  <MicSvg muted={callState !== "idle" && micMuted} />
                </button>

                {callState !== "idle" && (
                  <button
                    type="button"
                    className="sp-orb-side sp-orb-hangup"
                    onClick={handleEndCall}
                    aria-label="Kết thúc cuộc gọi"
                    title="Cúp máy & Xem điểm"
                  >
                    <HangupSvg />
                  </button>
                )}
              </div>

              <span className="sp-orb-caption">{micHintCaption}</span>
              {micError && <p className="sp-mic-error">{micError}</p>}

              <div className="sp-speed-row">
                <span>Tốc độ:</span>
                {[
                  { label: "0.75x", val: 0.75 },
                  { label: "0.92x", val: 0.92 },
                  { label: "1.05x", val: 1.05 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    className={`sp-speed-btn ${speechRate === opt.val ? "active" : ""}`}
                    onClick={() => setSpeechRate(opt.val)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: Clean Dialogue Transcript + Inline Corrections */}
          <div className="sp-chat-card">
            <div className="sp-chat-head">
              <strong>📜 Hội thoại · {activePreset.label}</strong>
              <div className="sp-chat-toggles">
                <button
                  type="button"
                  className={showPinyin ? "active" : ""}
                  onClick={() => setShowPinyin((v) => !v)}
                >
                  Pinyin
                </button>
                <button
                  type="button"
                  className={showVi ? "active" : ""}
                  onClick={() => setShowVi((v) => !v)}
                >
                  Dịch Việt
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTopic(topicId)}
                  title="Bắt đầu cuộc trò chuyện mới"
                >
                  ↻
                </button>
              </div>
            </div>

            <div className="sp-messages" ref={transcriptBoxRef}>
              {turns.map((turn) => (
                <div key={turn.id} className={`sp-msg sp-msg-${turn.role}`}>
                  <div className="sp-msg-bubble">
                    <div className="sp-msg-meta">
                      <span>{turn.role === "assistant" ? "🐨 小语" : "🧑 Bạn"}</span>
                      <div className="sp-msg-audio-btns">
                        <button
                          type="button"
                          onClick={() => speakChinese(turn.hanzi)}
                          title="Nghe lại"
                        >
                          🔊
                        </button>
                        {turn.role === "assistant" && (
                          <button
                            type="button"
                            onClick={() => speakChinese(turn.hanzi, 0.72)}
                            title="Nghe chậm"
                          >
                            🐢
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="sp-msg-hanzi" lang="zh">
                      {turn.hanzi}
                    </div>
                    {showPinyin && turn.pinyin && (
                      <div className="sp-msg-pinyin">{turn.pinyin}</div>
                    )}
                    {showVi && turn.meaning_vi && (
                      <div className="sp-msg-vi">{turn.meaning_vi}</div>
                    )}
                  </div>

                  {turn.role === "user" && turn.feedback && (
                    <div
                      className={`sp-feedback-box ${
                        turn.feedback.is_natural ? "is-good" : "is-tip"
                      }`}
                    >
                      <div className="sp-fb-head">
                        <span>
                          {turn.feedback.is_natural
                            ? "✅ Nói rất tự nhiên"
                            : "✨ Cách nói mượt hơn"}
                        </span>
                      </div>
                      {turn.feedback.praise_vi && (
                        <p className="sp-fb-praise">{turn.feedback.praise_vi}</p>
                      )}
                      {turn.feedback.better_hanzi && (
                        <div className="sp-fb-better">
                          <div className="sp-fb-better-row">
                            <strong lang="zh">{turn.feedback.better_hanzi}</strong>
                            <button
                              type="button"
                              onClick={() => speakChinese(turn.feedback?.better_hanzi || "")}
                            >
                              🔊
                            </button>
                          </div>
                          {turn.feedback.better_pinyin && (
                            <small className="sp-fb-pinyin">{turn.feedback.better_pinyin}</small>
                          )}
                          {turn.feedback.better_vi && (
                            <small className="sp-fb-vi">{turn.feedback.better_vi}</small>
                          )}
                        </div>
                      )}
                      {turn.feedback.tip_vi && (
                        <p className="sp-fb-tip">💡 {turn.feedback.tip_vi}</p>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {thinking && (
                <div className="sp-msg sp-msg-assistant">
                  <div className="sp-msg-bubble sp-typing-bubble">
                    <span>小语 đang suy nghĩ...</span>
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Quick Reply Hints */}
            <div className="sp-hints-panel">
              <div className="sp-hints-head">
                <button
                  type="button"
                  className="sp-hints-toggle"
                  onClick={() => setShowHints((v) => !v)}
                >
                  💡 Gợi ý câu đáp (Gỡ bí) {showHints ? "▾" : "▸"}
                </button>
              </div>
              {showHints && (
                <div className="sp-hints-list">
                  {suggestions.map((sug, idx) => (
                    <div key={`${sug.hanzi}-${idx}`} className="sp-hint-chip">
                      <button
                        type="button"
                        className="sp-hint-audio"
                        title="Nghe mẫu"
                        onClick={() => speakChinese(sug.hanzi)}
                      >
                        🔊
                      </button>
                      <button
                        type="button"
                        className="sp-hint-body"
                        disabled={thinking}
                        onClick={() => void sendSpokenMessage(sug.hanzi)}
                      >
                        <strong lang="zh">{sug.hanzi}</strong>
                        {showPinyin && <small className="sp-hint-py">{sug.pinyin}</small>}
                        <small className="sp-hint-vi">{sug.meaning_vi}</small>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Slim Text Input */}
            <form className="sp-text-form" onSubmit={handleTextSubmit}>
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Gõ tiếng Trung / Pinyin nếu đang ở nơi ồn..."
                disabled={thinking}
              />
              <button type="submit" disabled={thinking || !textInput.trim()}>
                Gửi
              </button>
            </form>
          </div>
        </section>

        {/* Session Evaluation Summary Modal */}
        {summary && (
          <div
            className="sp-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Tổng kết buổi luyện nói"
          >
            <div className="sp-summary-modal">
              <div className="sp-summary-head">
                <div>
                  <span className="sp-eyebrow">TỔNG KẾT CUỘC GỌI</span>
                  <h2>Đánh giá phản xạ nói cùng 小语</h2>
                </div>
                <button type="button" className="sp-close-x" onClick={() => setSummary(null)}>
                  ✕
                </button>
              </div>

              {rewardNotice && <div className="sp-reward-banner">🪙 {rewardNotice}</div>}

              <div className="sp-score-grid">
                <div className="sp-score-card sp-score-main">
                  <span>Tổng điểm</span>
                  <strong>{summary.overall_score}</strong>
                  <small>/ 100</small>
                </div>
                <div className="sp-score-card">
                  <span>Trôi chảy</span>
                  <strong>{summary.fluency_score}</strong>
                </div>
                <div className="sp-score-card">
                  <span>Ngữ pháp</span>
                  <strong>{summary.grammar_score}</strong>
                </div>
                <div className="sp-score-card">
                  <span>Từ vựng</span>
                  <strong>{summary.vocab_score}</strong>
                </div>
              </div>

              <p className="sp-summary-text">{summary.summary_vi}</p>

              <div className="sp-summary-cols">
                <div className="sp-summary-box">
                  <h3>🌟 Điểm tốt</h3>
                  <ul>
                    {summary.strengths_vi.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="sp-summary-box">
                  <h3>🎯 Gợi ý cải thiện</h3>
                  <ul>
                    {summary.improvements_vi.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {summary.key_phrases.length > 0 && (
                <div className="sp-key-phrases">
                  <h3>📌 Mẫu câu hay</h3>
                  <div className="sp-phrases-list">
                    {summary.key_phrases.map((kp, i) => (
                      <div key={i} className="sp-phrase-item">
                        <div>
                          <strong lang="zh">{kp.hanzi}</strong>
                          <small>
                            {kp.pinyin} · {kp.meaning_vi}
                          </small>
                        </div>
                        <button type="button" onClick={() => speakChinese(kp.hanzi)}>
                          🔊
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="sp-summary-footer">
                <button type="button" className="sp-btn-secondary" onClick={() => setSummary(null)}>
                  Đóng
                </button>
                <button
                  type="button"
                  className="sp-btn-primary"
                  onClick={() => {
                    setSummary(null);
                    handleSelectTopic(topicId);
                    handleStartCall();
                  }}
                >
                  Bắt đầu cuộc gọi mới →
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </StudentAppLayout>
  );
}
