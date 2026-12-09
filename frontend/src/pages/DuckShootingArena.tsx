import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import { speakChineseAudio } from "../utils/chineseTts";
import { plainPinyin, shuffle, words as fallbackWords } from "./gameDeck";
import GameVolumeControl, { getEffectiveGameVolume } from "../components/GameVolumeControl";
import { rewardUserActivity } from "../utils/koalaSkins";
import "./DuckShootingArena.css";

type VocabWord = {
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
};

type DeckInfo = {
  id: number;
  name: string;
  card_count: number;
};

type DeckSource = {
  name: string;
  cards: VocabWord[];
};

type DuckSkin = "yellow" | "white" | "brown";

type SwimmingDuck = VocabWord & {
  uid: number;
  lane: 0 | 1; // 0 = upper water row, 1 = lower water row
  direction: 1 | -1; // 1 = left->right, -1 = right->left
  xPercent: number;
  speed: number;
  skin: DuckSkin;
};

type HitDuckFX = {
  id: number;
  xPercent: number;
  lane: 0 | 1;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  skin: DuckSkin;
};

type SpeechRecInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecInstance) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as
    | (new () => SpeechRecInstance)
    | null;
}

const cleanLetters = (text: string) =>
  plainPinyin(text)
    .normalize("NFC")
    .replace(/ü/g, "v")
    .replace(/[^a-z]/g, "");

function dedupeByHanzi(cards: VocabWord[]): VocabWord[] {
  const seen = new Set<string>();
  const out: VocabWord[] = [];
  for (const c of cards) {
    const key = (c.hanzi || "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      hanzi: key,
      pinyin: (c.pinyin || "").trim(),
      meaning_vi: (c.meaning_vi || "").trim(),
    });
  }
  return out;
}

/**
 * Homophone character table so when Chrome zh-CN SpeechRecognition transcribes a homophone
 * (e.g. "叔" instead of "书" for "shu"), we still recognize the exact syllable and shoot the duck!
 */
const HOMOPHONE_SYLLABLES: Record<string, string> = {
  书: "shu", 叔: "shu", 输: "shu", 树: "shu", 数: "shu", 熟: "shu", 鼠: "shu",
  猫: "mao", 毛: "mao", 帽: "mao", 贸: "mao",
  茶: "cha", 查: "cha", 察: "cha", 插: "cha", 叉: "cha",
  鱼: "yu", 雨: "yu", 语: "yu", 玉: "yu", 遇: "yu", 育: "yu",
  水: "shui", 谁: "shui", 睡: "shui", 税: "shui",
  好: "hao", 号: "hao", 喝: "he", 和: "he", 河: "he", 合: "he",
  饭: "fan", 范: "fan", 犯: "fan", 反: "fan",
  你: "ni", 泥: "ni", 拟: "ni",
  老: "lao", 师: "shi", 是: "shi", 十: "shi", 时: "shi", 事: "shi", 识: "shi",
  朋: "peng", 友: "you", 有: "you", 右: "you", 又: "you",
  学: "xue", 雪: "xue", 习: "xi", 洗: "xi", 喜: "xi", 西: "xi",
  我: "wo", 握: "wo", 卧: "wo",
  他: "ta", 她: "ta", 它: "ta", 塔: "ta",
  们: "men", 门: "men",
  中: "zhong", 钟: "zhong", 国: "guo", 果: "guo", 过: "guo",
  人: "ren", 认: "ren",
  大: "da", 打: "da", 答: "da",
  小: "xiao", 笑: "xiao", 校: "xiao",
  多: "duo", 少: "shao",
  钱: "qian", 前: "qian", 千: "qian",
  买: "mai", 卖: "mai",
  吃: "chi", 迟: "chi",
  看: "kan", 见: "jian", 件: "jian",
  听: "ting", 停: "ting",
  说: "shuo", 话: "hua", 花: "hua", 画: "hua",
  读: "du", 写: "xie", 谢: "xie", 些: "xie",
  请: "qing", 情: "qing", 晴: "qing",
  问: "wen", 文: "wen",
  名: "ming", 明: "ming", 字: "zi", 子: "zi", 自: "zi",
  什: "shen", 么: "me",
  这: "zhe", 那: "na", 哪: "na",
  里: "li", 理: "li", 李: "li",
  家: "jia", 加: "jia",
  店: "dian", 点: "dian", 电: "dian",
  天: "tian", 年: "nian", 月: "yue", 日: "ri",
  今: "jin", 昨: "zuo", 坐: "zuo", 做: "zuo", 作: "zuo",
  上: "shang", 下: "xia",
  午: "wu", 五: "wu", 无: "wu",
  一: "yi", 二: "er", 三: "san", 四: "si", 六: "liu", 七: "qi", 八: "ba", 九: "jiu",
  爸: "ba", 妈: "ma", 吗: "ma", 马: "ma",
  哥: "ge", 个: "ge", 姐: "jie", 弟: "di", 妹: "mei", 没: "mei", 美: "mei",
  爱: "ai", 欢: "huan",
  冷: "leng", 热: "re",
  高: "gao", 兴: "xing", 星: "xing", 行: "xing",
  漂: "piao", 亮: "liang",
  回: "hui", 会: "hui",
  来: "lai", 去: "qu",
  住: "zhu", 祝: "zhu",
  工: "gong",
  医: "yi", 院: "yuan", 生: "sheng",
  车: "che", 飞: "fei", 机: "ji", 鸡: "ji", 几: "ji",
  狗: "gou", 苹: "ping", 菜: "cai", 米: "mi",
  杯: "bei", 北: "bei", 京: "jing",
  块: "kuai", 快: "kuai",
  再: "zai", 在: "zai",
  对: "dui", 不: "bu", 起: "qi", 气: "qi",
  客: "ke", 可: "ke", 课: "ke",
};

function transcriptToPinyinStream(text: string): string {
  let out = cleanLetters(text);
  for (const ch of text) {
    if (HOMOPHONE_SYLLABLES[ch]) {
      out += HOMOPHONE_SYLLABLES[ch];
    }
  }
  return out;
}

const DUCK_SKINS: DuckSkin[] = ["yellow", "white", "brown"];

const DUCK_SPRITES: Record<DuckSkin, string> = {
  yellow: "/assets/shooting-gallery/duck_outline_target_yellow.png",
  white: "/assets/shooting-gallery/duck_outline_target_white.png",
  brown: "/assets/shooting-gallery/duck_outline_target_brown.png",
};

// Cheerful carnival calliope melody notes (Hz)
const CARNIVAL_MELODY = [
  523.25, 659.25, 783.99, 659.25,
  587.33, 698.46, 880.0, 698.46,
  523.25, 659.25, 783.99, 1046.5,
  987.77, 783.99, 659.25, 523.25,
];

function useShootingSound(activeInGame: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem("duck-shoot-muted") !== "true"
  );
  const bgmStepRef = useRef(0);

  const unlock = useCallback(() => {
    try {
      const ctx = ctxRef.current ?? new AudioContext();
      ctxRef.current = ctx;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  const play = useCallback(
    (type: "shot" | "quack_spawn" | "quack_escape" | "victory") => {
      const vol = getEffectiveGameVolume();
      if (!enabled || vol <= 0) return;
      let ctx = ctxRef.current;
      try {
        if (!ctx) {
          ctx = new AudioContext();
          ctxRef.current = ctx;
        }
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      } catch {
        return;
      }
      if (!ctx) return;
      const now = ctx.currentTime;

      if (type === "shot") {
        // 1. Air-rifle gunshot pop + wooden target clack
        const dur = 0.22;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.3);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(950, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.45, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        noise.connect(filter).connect(nGain).connect(ctx.destination);
        noise.start(now);
        noise.stop(now + dur);

        // 2. Funny startled duck "QUACK!" on hit (+0.05s)
        const quackOsc = ctx.createOscillator();
        const quackFilter = ctx.createBiquadFilter();
        const quackGain = ctx.createGain();
        quackOsc.type = "sawtooth";
        quackOsc.frequency.setValueAtTime(520, now + 0.04);
        quackOsc.frequency.exponentialRampToValueAtTime(280, now + 0.19);
        quackFilter.type = "bandpass";
        quackFilter.frequency.setValueAtTime(1100, now + 0.04);
        quackFilter.Q.setValueAtTime(3.2, now + 0.04);
        quackGain.gain.setValueAtTime(0.24, now + 0.04);
        quackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        quackOsc.connect(quackFilter).connect(quackGain).connect(ctx.destination);
        quackOsc.start(now + 0.04);
        quackOsc.stop(now + 0.2);

        // 3. Carnival bell ding (+0.11s)
        const ding = ctx.createOscillator();
        const dingG = ctx.createGain();
        ding.type = "triangle";
        ding.frequency.setValueAtTime(1180, now + 0.1);
        ding.frequency.setValueAtTime(1568, now + 0.17);
        dingG.gain.setValueAtTime(0.24, now + 0.1);
        dingG.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        ding.connect(dingG).connect(ctx.destination);
        ding.start(now + 0.1);
        ding.stop(now + 0.38);
        return;
      }

      if (type === "quack_spawn") {
        // Playful double quack when ducks swim in
        [0, 0.14].forEach((offset, idx) => {
          const osc = ctx!.createOscillator();
          const flt = ctx!.createBiquadFilter();
          const g = ctx!.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(idx === 0 ? 410 : 440, now + offset);
          osc.frequency.exponentialRampToValueAtTime(260, now + offset + 0.11);
          flt.type = "bandpass";
          flt.frequency.setValueAtTime(980, now + offset);
          flt.Q.setValueAtTime(3, now + offset);
          g.gain.setValueAtTime(0.14, now + offset);
          g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
          osc.connect(flt).connect(g).connect(ctx!.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.12);
        });
        return;
      }

      if (type === "quack_escape") {
        // Mocking quack + low buzzer when duck escapes
        [0, 0.16].forEach((offset) => {
          const osc = ctx!.createOscillator();
          const g = ctx!.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(340, now + offset);
          osc.frequency.exponentialRampToValueAtTime(185, now + offset + 0.13);
          g.gain.setValueAtTime(0.22, now + offset);
          g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
          osc.connect(g).connect(ctx!.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.14);
        });
        return;
      }

      if (type === "victory") {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const osc = ctx!.createOscillator();
          const g = ctx!.createGain();
          osc.type = "triangle";
          const t0 = now + idx * 0.08;
          osc.frequency.setValueAtTime(freq, t0);
          g.gain.setValueAtTime(0.2, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.48);
          osc.connect(g).connect(ctx!.destination);
          osc.start(t0);
          osc.stop(t0 + 0.48);
        });
      }
    },
    [enabled]
  );

  // Lively Carnival BGM + periodic duck quacks while playing
  useEffect(() => {
    if (!enabled || !activeInGame) return;

    const interval = window.setInterval(() => {
      let ctx = ctxRef.current;
      try {
        if (!ctx) {
          ctx = new AudioContext();
          ctxRef.current = ctx;
        }
        if (ctx.state === "suspended") return;
      } catch {
        return;
      }
      if (!ctx) return;

      const step = bgmStepRef.current++;
      const freq = CARNIVAL_MELODY[step % CARNIVAL_MELODY.length];
      const now = ctx.currentTime;

      // Soft cheerful carnival music-box note
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.29);

      // Gentle bass bounce on even beats
      if (step % 2 === 0) {
        const bass = ctx.createOscillator();
        const bGain = ctx.createGain();
        bass.type = "sine";
        bass.frequency.setValueAtTime(freq / 2, now);
        bGain.gain.setValueAtTime(0.03, now);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        bass.connect(bGain).connect(ctx.destination);
        bass.start(now);
        bass.stop(now + 0.23);
      }
    }, 360);

    return () => window.clearInterval(interval);
  }, [enabled, activeInGame]);

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      if (next) unlock();
      localStorage.setItem("duck-shoot-muted", String(!next));
      return next;
    });
  }, [unlock]);

  return { enabled, toggle, play, unlock };
}

export default function DuckShootingArena({
  initialDeck,
  exit,
}: {
  initialDeck?: string | null;
  exit: () => void;
}) {
  // Deck selection state (HSK 1 vs User Flashcard Decks)
  const [personal, setPersonal] = useState(Boolean(initialDeck));
  const [choice, setChoice] = useState(initialDeck || "hsk1");
  const [decks, setDecks] = useState<DeckInfo[]>();
  const [source, setSource] = useState<DeckSource>();
  const [playing, setPlaying] = useState(false);
  const [deckError, setDeckError] = useState("");
  const [retry, setRetry] = useState(0);

  const [ducks, setDucks] = useState<SwimmingDuck[]>([]);
  const [hitEffects, setHitEffects] = useState<HitDuckFX[]>([]);
  const [crosshairPos, setCrosshairPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 48,
    active: false,
  });
  const [rifleAngle, setRifleAngle] = useState(0);
  const [rifleRecoil, setRifleRecoil] = useState(false);

  const [score, setScore] = useState(0);
  const [shotCount, setShotCount] = useState(0);
  const [totalGoal, setTotalGoal] = useState(12);
  const [lives, setLives] = useState(3);
  const [paused, setPaused] = useState(false);

  // Separate Pinyin & Meaning toggles
  const [showPinyin, setShowPinyin] = useState(true);
  const [showMeaning, setShowMeaning] = useState(false);

  // Voice Recognition state + Mobile manual typing fallback
  const [listening, setListening] = useState(false);
  const [heardText, setHeardText] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [statusMsg, setStatusMsg] = useState(
    "🎙️ Bật Mic đọc to (hoặc gõ Pinyin/chữ Hán bên dưới) để khóa mục tiêu & bắn vịt!"
  );

  const isVictory = playing && shotCount >= totalGoal && totalGoal > 0;
  const isGameOver = playing && lives <= 0;
  const isFinished = isVictory || isGameOver;

  const {
    play: playSound,
    unlock: unlockSound,
  } = useShootingSound(playing && !paused && !isFinished);

  const recRef = useRef<SpeechRecInstance | null>(null);
  const keepListeningRef = useRef(false);
  const nextUidRef = useRef(1);
  const ducksRef = useRef<SwimmingDuck[]>([]);
  ducksRef.current = ducks;
  const queueRef = useRef<VocabWord[]>([]);
  const usedHanziRef = useRef<Set<string>>(new Set());
  const handledDuckUidRef = useRef<Set<number>>(new Set());

  // Pull next unique word from queueRef that has never been spawned in this round
  const popNextUniqueWord = useCallback((): VocabWord | null => {
    while (queueRef.current.length > 0) {
      const candidate = queueRef.current.shift()!;
      const key = candidate.hanzi.trim();
      if (!usedHanziRef.current.has(key)) {
        usedHanziRef.current.add(key);
        return candidate;
      }
    }
    return null;
  }, []);

  // Load HSK 1 or Personal Flashcard Decks (same pattern as TypingArena)
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    async function loadDecks() {
      if (personal) {
        const list: DeckInfo[] = await apiRequest("/vocabulary-decks", options);
        if (controller.signal.aborted) return;
        setDecks(list);
      }
      if (!choice) return;
      const builtinDecks = [
        { id: "hsk1", name: "Toàn bộ HSK 1", endpoint: "/vocabulary-decks/hsk1" },
        { id: "hsk2", name: "Toàn bộ HSK 2", endpoint: "/vocabulary-decks/hsk2" },
        { id: "hsk_all", name: "Tổng hợp HSK 1 + 2", endpoint: "/vocabulary-decks/hsk?level=ALL" },
      ];
      const builtin = builtinDecks.find((d) => d.id === choice);
      const data = builtin
        ? {
            name: builtin.name,
            cards: await apiRequest(builtin.endpoint, options).catch(() =>
              fallbackWords.map((w) => ({
                hanzi: w.han,
                pinyin: w.pin,
                meaning_vi: w.vi,
              }))
            ),
          }
        : await apiRequest("/vocabulary-decks/" + encodeURIComponent(choice), options);

      if (!controller.signal.aborted) {
        const validCards = dedupeByHanzi(
          (Array.isArray(data.cards) ? data.cards : []).filter(
            (w: VocabWord) => cleanLetters(w.pinyin || "") && w.hanzi?.trim()
          )
        );
        setSource({
          name: data.name,
          cards:
            validCards.length > 0
              ? validCards
              : builtin
              ? dedupeByHanzi(
                  fallbackWords.map((w) => ({
                    hanzi: w.han,
                    pinyin: w.pin,
                    meaning_vi: w.vi,
                  }))
                )
              : [],
        });
      }
    }

    loadDecks().catch((e: Error) => {
      if (!controller.signal.aborted) setDeckError(e.message || "Không tải được bộ thẻ");
    });

    return () => controller.abort();
  }, [choice, personal, retry]);

  function chooseDeck(id: string, own: boolean) {
    if (choice === id && personal === own) return;
    setDeckError("");
    setSource(undefined);
    setChoice(id);
    setPersonal(own);
  }

  // Speak Chinese word aloud via mobile-safe Edge Neural TTS
  const speakWord = useCallback(
    (hanzi: string) => {
      const vol = getEffectiveGameVolume();
      if (vol <= 0) return;
      speakChineseAudio(hanzi, { rate: 0.9, volume: vol });
    },
    []
  );

  const makeDuck = useCallback((word: VocabWord, indexHint: number): SwimmingDuck => {
    const uid = nextUidRef.current++;
    const lane: 0 | 1 = (uid % 2) as 0 | 1;
    const direction: 1 | -1 = lane === 0 ? 1 : -1;
    const skin = DUCK_SKINS[uid % DUCK_SKINS.length];
    const stagger = (indexHint % 3) * 24;
    const startX = direction === 1 ? 10 + stagger : 90 - stagger;
    return {
      ...word,
      uid,
      lane,
      direction,
      xPercent: startX,
      speed: lane === 0 ? 4.2 : 4.8,
      skin,
    };
  }, []);

  const startRound = useCallback(
    (cardsToUse?: VocabWord[]) => {
      unlockSound();
      const rawBase =
        cardsToUse && cardsToUse.length
          ? cardsToUse
          : source?.cards.length
          ? source.cards
          : fallbackWords.map((w) => ({
              hanzi: w.han,
              pinyin: w.pin,
              meaning_vi: w.vi,
            }));

      const uniqueBase = dedupeByHanzi(rawBase);
      const picked = shuffle(uniqueBase).slice(0, Math.min(12, uniqueBase.length));

      usedHanziRef.current = new Set(picked.slice(0, 3).map((w) => w.hanzi.trim()));
      handledDuckUidRef.current = new Set();
      queueRef.current = picked.slice(3);

      const initialDucks = picked.slice(0, 3).map((w, i) => makeDuck(w, i));
      ducksRef.current = initialDucks;
      setDucks(initialDucks);
      setTotalGoal(picked.length);
      setShotCount(0);
      setScore(0);
      setLives(3);
      setPaused(false);
      setHitEffects([]);
      setHeardText("");
      setStatusMsg(
        "🎙️ Đọc to chữ Hán trên đầu con vịt nào, súng sẽ tự xoay ngắm và bắn hạ con vịt đó!"
      );
      setPlaying(true);

      // Play duck spawn quack
      window.setTimeout(() => {
        playSound("quack_spawn");
      }, 150);
    },
    [makeDuck, playSound, source, unlockSound]
  );

  // Shoot a specific swimming duck!
  const shootDuck = useCallback(
    (target: SwimmingDuck) => {
      // Guard against duplicate triggers from continuous SpeechRecognition interim events
      if (handledDuckUidRef.current.has(target.uid)) return;
      handledDuckUidRef.current.add(target.uid);

      playSound("shot");
      speakWord(target.hanzi);

      const targetY = target.lane === 0 ? 44 : 62;
      setCrosshairPos({ x: target.xPercent, y: targetY, active: true });
      const dx = target.xPercent - 50;
      setRifleAngle(Math.max(-34, Math.min(34, dx * 0.72)));
      setRifleRecoil(true);

      window.setTimeout(() => {
        setRifleRecoil(false);
        setCrosshairPos((prev) => ({ ...prev, active: false }));
      }, 420);

      // Add broken-stick flip FX
      const fxId = Date.now() + Math.random();
      setHitEffects((prev) => [
        ...prev,
        {
          id: fxId,
          xPercent: target.xPercent,
          lane: target.lane,
          hanzi: target.hanzi,
          pinyin: target.pinyin,
          meaning_vi: target.meaning_vi,
          skin: target.skin,
        },
      ]);
      window.setTimeout(() => {
        setHitEffects((prev) => prev.filter((f) => f.id !== fxId));
      }, 850);

      // Pop next unique word ONCE outside setDucks so StrictMode never double-pops or duplicates
      const nextWord = popNextUniqueWord();
      const spawned = nextWord ? makeDuck(nextWord, 0) : null;
      if (spawned) {
        spawned.xPercent = spawned.direction === 1 ? 6 : 94;
      }

      setDucks((current) => {
        const remaining = current.filter((d) => d.uid !== target.uid);
        if (spawned && !remaining.some((d) => d.hanzi === spawned.hanzi)) {
          remaining.push(spawned);
        }
        ducksRef.current = remaining;
        return remaining;
      });

      setScore((s) => s + 100);
      setShotCount((c) => {
        const next = c + 1;
        if (next >= totalGoal) {
          playSound("victory");
          void rewardUserActivity("game", 50, "Thắng trò chơi Xạ Thủ Bắn Vịt");
        }
        return next;
      });
      setStatusMsg(
        `🎯 Bắn trúng vịt “${target.hanzi} (${target.pinyin})” — ${target.meaning_vi} (+100đ)!`
      );
    },
    [makeDuck, playSound, popNextUniqueWord, speakWord, totalGoal]
  );

  // Duck swimming animation loop
  useEffect(() => {
    if (!playing || paused || isFinished) return;

    const timer = window.setInterval(() => {
      const current = ducksRef.current;
      if (current.length === 0) return;

      let escapedDuck: SwimmingDuck | null = null;
      const nextList: SwimmingDuck[] = [];

      for (const d of current) {
        const nextX = d.xPercent + d.direction * d.speed * 0.05;
        if ((d.direction === 1 && nextX > 95) || (d.direction === -1 && nextX < 5)) {
          if (!handledDuckUidRef.current.has(d.uid)) {
            handledDuckUidRef.current.add(d.uid);
            escapedDuck = d;
          }
        } else {
          nextList.push({ ...d, xPercent: nextX });
        }
      }

      if (escapedDuck) {
        const esc = escapedDuck;
        playSound("quack_escape");
        setLives((l) => Math.max(0, l - 1));
        setStatusMsg(`🦆 Vịt “${esc.hanzi} (${esc.pinyin})” đã bơi thoát mất! (-1 ♥)`);

        const nextWord = popNextUniqueWord();
        if (nextWord) {
          const spawned = makeDuck(nextWord, 0);
          spawned.xPercent = spawned.direction === 1 ? 6 : 94;
          if (!nextList.some((d) => d.hanzi === spawned.hanzi)) {
            nextList.push(spawned);
          }
        } else {
          setTotalGoal((g) => Math.max(1, g - 1));
        }
      }

      ducksRef.current = nextList;
      setDucks(nextList);
    }, 50);

    return () => window.clearInterval(timer);
  }, [playing, paused, isFinished, makeDuck, playSound, popNextUniqueWord]);

  // Evaluate voice input against all ducks currently swimming
  const evaluateSpokenInput = useCallback(
    (rawTranscript: string) => {
      const text = rawTranscript.trim();
      if (!text || isFinished || paused) return false;
      setHeardText(text);

      const spokenStream = transcriptToPinyinStream(text);

      for (const duck of ducksRef.current) {
        const targetPin = cleanLetters(duck.pinyin);
        if (
          text.includes(duck.hanzi) ||
          duck.hanzi.includes(text) ||
          (targetPin && spokenStream.includes(targetPin))
        ) {
          shootDuck(duck);
          return true;
        }
      }
      return false;
    },
    [isFinished, paused, shootDuck]
  );

  const stopListening = useCallback(() => {
    keepListeningRef.current = false;
    setListening(false);
    try {
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
  }, []);

  const startListening = useCallback(() => {
    unlockSound();
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatusMsg("⚠️ Thiết bị chưa hỗ trợ nhận diện giọng nói. Hãy thử dùng ứng dụng Android hoặc nhập đáp án nhé!");
      return;
    }

    try {
      if (recRef.current) {
        try {
          recRef.current.abort();
        } catch {
          /* ignore */
        }
      }

      const rec = new Ctor();
      rec.lang = "zh-CN";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;

      rec.onresult = (event: unknown) => {
        const ev = event as { results: ArrayLike<ArrayLike<{ transcript: string }>> };
        const transcripts: string[] = [];
        for (let i = ev.results.length - 1; i >= 0; i--) {
          const res = ev.results[i];
          for (let j = 0; j < res.length; j++) {
            if (res[j]?.transcript) transcripts.push(res[j].transcript);
          }
        }
        const combined = transcripts.join(" ").trim();
        if (combined) {
          evaluateSpokenInput(combined);
        }
      };

      rec.onerror = () => {
        setListening(false);
      };

      rec.onend = () => {
        if (keepListeningRef.current) {
          try {
            rec.start();
            setListening(true);
          } catch {
            setListening(false);
          }
        } else {
          setListening(false);
        }
      };

      recRef.current = rec;
      keepListeningRef.current = true;
      rec.start();
      setListening(true);
      setStatusMsg("🎙️ Mic đang nghe (zh-CN)! Hãy đọc to chữ Hán trên đầu con vịt bạn muốn bắn...");
    } catch {
      setListening(false);
    }
  }, [evaluateSpokenInput, unlockSound]);

  useEffect(() => {
    return () => {
      keepListeningRef.current = false;
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
    };
  }, []);

  // Deck setup screen (same structure as TypingArena: HSK 1 vs Bộ thẻ của tôi)
  if (!playing) {
    return (
      <section className="flight-setup">
        <button className="flight-back" onClick={exit}>
          ← Trò chơi
        </button>
        <h1>Xạ Thủ Bắn Vịt (Luyện nói)</h1>
        <p>Chọn bộ từ vựng HSK 1 hoặc Bộ thẻ của bạn để luyện phát âm bắn mục tiêu.</p>

        <div className="flight-tabs">
          <button
            aria-pressed={!personal}
            onClick={() => chooseDeck(["hsk1", "hsk2", "hsk_all"].includes(choice) ? choice : "hsk1", false)}
          >
            Bộ thẻ có sẵn
          </button>
          <button
            aria-pressed={personal}
            onClick={() => {
              if (!personal) chooseDeck("", true);
            }}
          >
            Bộ thẻ của tôi
          </button>
        </div>

        <div className="flight-sources">
          {!personal ? (
            [
              { id: "hsk1", name: "Toàn bộ HSK 1", hint: "Kho từ vựng HSK 1 chuẩn (15 bài)" },
              { id: "hsk2", name: "Toàn bộ HSK 2", hint: "Kho từ vựng HSK 2 chuẩn (15 bài)" },
              { id: "hsk_all", name: "Tổng hợp HSK 1 + 2", hint: "Tất cả từ vựng HSK 1 & HSK 2" },
            ].map((b) => (
              <button key={b.id} aria-pressed={choice === b.id} onClick={() => chooseDeck(b.id, false)}>
                <strong>{b.name}</strong>
                <small>
                  {choice === b.id && source ? `${source.cards.length} mục từ` : b.hint}
                </small>
              </button>
            ))
          ) : (
            decks?.map((d) => (
              <button
                key={d.id}
                aria-pressed={choice === String(d.id)}
                onClick={() => chooseDeck(String(d.id), true)}
              >
                <strong>{d.name}</strong>
                <small>{d.card_count} thẻ</small>
              </button>
            ))
          )}
        </div>

        <div role="status">
          {deckError ? (
            <>
              {deckError}{" "}
              <button
                onClick={() => {
                  setDeckError("");
                  setRetry(retry + 1);
                }}
              >
                Thử lại
              </button>
            </>
          ) : personal && !decks ? (
            "Đang tải bộ thẻ…"
          ) : personal && !decks?.length ? (
            <Link to="/vocabulary">Tạo bộ thẻ đầu tiên →</Link>
          ) : choice && !source ? (
            "Đang tải từ vựng…"
          ) : source && !source.cards.length ? (
            <Link to={"/vocabulary?deck=" + choice}>Thêm thẻ có Pinyin để chơi →</Link>
          ) : source ? (
            `Đã sẵn sàng ${source.cards.length} từ vựng từ "${source.name}" · Bật Mic đọc đúng từ nào bắn hạ vịt từ đó!`
          ) : (
            "Chọn một bộ thẻ để bắt đầu."
          )}
        </div>

        <button
          className="flight-start"
          disabled={!source?.cards.length || Boolean(deckError)}
          onClick={() => startRound(source?.cards)}
        >
          Vào trường bắn vịt 🦆 →
        </button>
      </section>
    );
  }

  return (
    <section className="duck-arena">
      {/* Top HUD Bar */}
      <header className="duck-hud">
        <div className="duck-hud-left">
          <button
            type="button"
            className="duck-btn"
            onClick={() => {
              stopListening();
              setPlaying(false);
            }}
          >
            📚 Đổi bộ thẻ
          </button>
          <button type="button" className="duck-btn" onClick={exit}>
            ← Phòng trò chơi
          </button>
          <div className="duck-title-badge">
            <img src="/assets/shooting-gallery/icon_duck.png" alt="" />
            <div>
              <strong>Xạ Thủ Bắn Vịt · {source?.name || "HSK 1"}</strong>
              <span>Đọc đúng chữ Hán vào Mic · Khóa tâm ngắm & bắn hạ</span>
            </div>
          </div>
        </div>

        <div className="duck-hud-right">
          <div className="duck-stat-pill">
            <img src="/assets/shooting-gallery/icon_target.png" alt="" />
            <span>Hạ gục</span>
            <strong>
              {shotCount}/{totalGoal}
            </strong>
          </div>

          <div className="duck-stat-pill is-score">
            <img src="/assets/shooting-gallery/icon_bullet_gold_long.png" alt="" />
            <span>Điểm</span>
            <strong>{score}</strong>
          </div>

          <div className="duck-stat-pill is-hearts" aria-label={`Còn ${lives} mạng`}>
            {[1, 2, 3].map((i) => (
              <span key={i} className={i <= lives ? "heart-on" : "heart-off"}>
                ♥
              </span>
            ))}
          </div>

          <button
            type="button"
            className={`duck-btn ${!showPinyin ? "is-off" : ""}`}
            onClick={() => setShowPinyin((v) => !v)}
          >
            {showPinyin ? "👁 Ẩn Pinyin" : "👁 Hiện Pinyin"}
          </button>

          <button
            type="button"
            className={`duck-btn ${!showMeaning ? "is-off" : ""}`}
            onClick={() => setShowMeaning((v) => !v)}
          >
            {showMeaning ? "👁 Ẩn nghĩa Việt" : "👁 Hiện nghĩa Việt"}
          </button>

          <button
            type="button"
            className="duck-btn"
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? "▶ Tiếp tục" : "⏸ Tạm dừng"}
          </button>

          <GameVolumeControl onUnlock={unlockSound} />
        </div>
      </header>

      {/* Main Carnival Shooting Gallery Stage */}
      <div className="duck-stage">
        {/* Clouds in sky */}
        <img
          src="/assets/shooting-gallery/cloud1.png"
          alt=""
          className="duck-cloud cloud-a"
          aria-hidden="true"
        />
        <img
          src="/assets/shooting-gallery/cloud2.png"
          alt=""
          className="duck-cloud cloud-b"
          aria-hidden="true"
        />

        {/* Side Trees & Grass */}
        <img
          src="/assets/shooting-gallery/tree_oak.png"
          alt=""
          className="duck-tree tree-left"
          aria-hidden="true"
        />
        <img
          src="/assets/shooting-gallery/tree_pine.png"
          alt=""
          className="duck-tree tree-right"
          aria-hidden="true"
        />
        <div className="duck-grass-strip" aria-hidden="true" />

        {/* Back Water Wave Lane (Lane 0) */}
        <div className="duck-lane lane-0">
          {ducks
            .filter((d) => d.lane === 0)
            .map((duck) => (
              <div
                key={duck.uid}
                className={`duck-actor dir-${duck.direction === 1 ? "right" : "left"}`}
                style={{ left: `${duck.xPercent}%` }}
              >
                <div className="duck-word-board">
                  <button
                    type="button"
                    className="duck-speak-mini"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakWord(duck.hanzi);
                    }}
                    title="Nghe phát âm mẫu"
                  >
                    🔊
                  </button>
                  <strong className="duck-hanzi">{duck.hanzi}</strong>
                  {showPinyin && <span className="duck-pinyin">{duck.pinyin}</span>}
                  {showMeaning && <small className="duck-vi">{duck.meaning_vi}</small>}
                </div>

                <button
                  type="button"
                  className="duck-sprite-btn"
                  onClick={() => speakWord(duck.hanzi)}
                  title={`Bấm để nghe phát âm mẫu "${duck.hanzi} (${duck.pinyin})"`}
                >
                  <img
                    src={DUCK_SPRITES[duck.skin]}
                    alt={duck.hanzi}
                    className="duck-body-img"
                  />
                  <img
                    src="/assets/shooting-gallery/stick_woodFixed_outline.png"
                    alt=""
                    className="duck-stick-img"
                  />
                </button>
              </div>
            ))}

          {/* Hit effects on Lane 0 */}
          {hitEffects
            .filter((f) => f.lane === 0)
            .map((fx) => (
              <div
                key={fx.id}
                className="duck-hit-fx"
                style={{ left: `${fx.xPercent}%` }}
              >
                <span className="duck-hit-score">
                  +100 · {fx.hanzi} ({fx.meaning_vi})
                </span>
                <img
                  src="/assets/shooting-gallery/shot_yellow_large.png"
                  alt=""
                  className="duck-shot-splat"
                />
                <img
                  src="/assets/shooting-gallery/duck_outline_back.png"
                  alt=""
                  className="duck-flip-img"
                />
                <img
                  src="/assets/shooting-gallery/stick_wood_outline_broken.png"
                  alt=""
                  className="duck-stick-img"
                />
              </div>
            ))}
        </div>

        <div className="duck-water-wave wave-back" aria-hidden="true" />

        {/* Front Water Wave Lane (Lane 1) */}
        <div className="duck-lane lane-1">
          {ducks
            .filter((d) => d.lane === 1)
            .map((duck) => (
              <div
                key={duck.uid}
                className={`duck-actor dir-${duck.direction === 1 ? "right" : "left"}`}
                style={{ left: `${duck.xPercent}%` }}
              >
                <div className="duck-word-board">
                  <button
                    type="button"
                    className="duck-speak-mini"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakWord(duck.hanzi);
                    }}
                    title="Nghe phát âm mẫu"
                  >
                    🔊
                  </button>
                  <strong className="duck-hanzi">{duck.hanzi}</strong>
                  {showPinyin && <span className="duck-pinyin">{duck.pinyin}</span>}
                  {showMeaning && <small className="duck-vi">{duck.meaning_vi}</small>}
                </div>

                <button
                  type="button"
                  className="duck-sprite-btn"
                  onClick={() => speakWord(duck.hanzi)}
                  title={`Bấm để nghe phát âm mẫu "${duck.hanzi} (${duck.pinyin})"`}
                >
                  <img
                    src={DUCK_SPRITES[duck.skin]}
                    alt={duck.hanzi}
                    className="duck-body-img"
                  />
                  <img
                    src="/assets/shooting-gallery/stick_woodFixed_outline.png"
                    alt=""
                    className="duck-stick-img"
                  />
                </button>
              </div>
            ))}

          {/* Hit effects on Lane 1 */}
          {hitEffects
            .filter((f) => f.lane === 1)
            .map((fx) => (
              <div
                key={fx.id}
                className="duck-hit-fx"
                style={{ left: `${fx.xPercent}%` }}
              >
                <span className="duck-hit-score">
                  +100 · {fx.hanzi} ({fx.meaning_vi})
                </span>
                <img
                  src="/assets/shooting-gallery/shot_yellow_large.png"
                  alt=""
                  className="duck-shot-splat"
                />
                <img
                  src="/assets/shooting-gallery/duck_outline_back.png"
                  alt=""
                  className="duck-flip-img"
                />
                <img
                  src="/assets/shooting-gallery/stick_wood_outline_broken.png"
                  alt=""
                  className="duck-stick-img"
                />
              </div>
            ))}
        </div>

        <div className="duck-water-wave wave-front" aria-hidden="true" />

        {/* Red Lock-on Crosshair */}
        <img
          src="/assets/shooting-gallery/crosshair_red_large.png"
          alt=""
          className={`duck-crosshair ${crosshairPos.active ? "is-locked" : ""}`}
          style={{ left: `${crosshairPos.x}%`, top: `${crosshairPos.y}%` }}
          aria-hidden="true"
        />

        {/* Carnival Stage Frame: Top & Side Curtains */}
        <div className="duck-curtain-top" aria-hidden="true" />
        <img
          src="/assets/shooting-gallery/curtain.png"
          alt=""
          className="duck-curtain-side side-left"
          aria-hidden="true"
        />
        <img
          src="/assets/shooting-gallery/curtain.png"
          alt=""
          className="duck-curtain-side side-right"
          aria-hidden="true"
        />

        {/* Bottom Wooden Booth Counter + Aiming Rifle + Voice-Only Controls */}
        <div className="duck-booth-counter">
          <div
            className={`duck-rifle-turret ${rifleRecoil ? "is-firing" : ""}`}
            style={{ transform: `translateX(-50%) rotate(${rifleAngle}deg)` }}
            aria-hidden="true"
          >
            <img src="/assets/shooting-gallery/rifle.png" alt="" />
          </div>

          <div className="duck-voice-dock">
            <button
              type="button"
              className={`duck-mic-btn ${listening ? "is-listening" : ""}`}
              onClick={listening ? stopListening : startListening}
            >
              <span className="mic-dot" />
              {listening ? "🎙️ Đang nghe..." : "🎙️ Bật Mic"}
            </button>

            <form
              className="duck-manual-form"
              onSubmit={(e) => {
                e.preventDefault();
                unlockSound();
                const val = manualInput.trim();
                if (!val) return;
                const matched = evaluateSpokenInput(val);
                if (!matched) {
                  setStatusMsg(`❌ Không có con vịt nào khớp “${val}”. Thử đọc hoặc gõ Pinyin khác!`);
                }
                setManualInput("");
              }}
            >
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Gõ Pinyin / chữ Hán để bắn..."
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
              />
              <button type="submit">🎯 Bắn</button>
            </form>

            <div className="duck-status-box">
              <strong>{statusMsg}</strong>
              <small>
                {heardText ? (
                  <>
                    Vừa nhận: <em>“{heardText}”</em> ·{" "}
                  </>
                ) : null}
                💡 Chạm con vịt / nút 🔊 để nghe giọng mẫu tiếng Trung.
              </small>
            </div>
          </div>
        </div>

        {/* End of Round Modal Overlay */}
        {isFinished && (
          <div className="duck-overlay" role="dialog" aria-modal="true">
            <div className="duck-modal-card">
              <img
                src={
                  isVictory
                    ? "/assets/shooting-gallery/text_score.png"
                    : "/assets/shooting-gallery/text_gameover.png"
                }
                alt=""
                className="duck-modal-banner"
              />
              <h2>{isVictory ? "🏆 Xạ Thủ Thiện Xạ!" : "🦆 Hết lượt mất rồi!"}</h2>
              <p>
                Bạn đã bắn hạ <strong>{shotCount}</strong> chú vịt và ghi được{" "}
                <strong>{score} điểm</strong> luyện phát âm tiếng Trung.
              </p>
              <div className="duck-modal-actions">
                <button
                  type="button"
                  className="duck-primary-btn"
                  onClick={() => startRound(source?.cards)}
                >
                  🔄 Chơi ván mới
                </button>
                <button
                  type="button"
                  className="duck-btn"
                  onClick={() => {
                    stopListening();
                    setPlaying(false);
                  }}
                >
                  📚 Đổi bộ thẻ
                </button>
                <button type="button" className="duck-btn" onClick={exit}>
                  ← Về phòng trò chơi
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
