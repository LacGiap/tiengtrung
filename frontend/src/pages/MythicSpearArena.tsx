import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../services/api";
import { speakChineseAudio } from "../utils/chineseTts";
import { plainPinyin, shuffle, words as fallbackWords } from "./gameDeck";
import GameVolumeControl, { getEffectiveGameVolume } from "../components/GameVolumeControl";
import koalaFace from "../assets/koala/face.webp";
import "./MythicSpearArena.css";

type VocabWord = { hanzi: string; pinyin: string; meaning_vi: string };

type FallingWord = VocabWord & {
  uid: number;
  xPercent: number;
  yPercent: number;
  speed: number;
};

type FlyingSpear = {
  id: number;
  toXPercent: number;
  toYPercent: number;
  angleDeg: number;
};

type ShatterFX = {
  id: number;
  xPercent: number;
  yPercent: number;
  hanzi: string;
  pinyin: string;
  kind: "shatter" | "miss";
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
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as (new () => SpeechRecInstance) | null;
}

const cleanLetters = (text: string) =>
  plainPinyin(text).normalize("NFC").replace(/ü/g, "v").replace(/[^a-z]/g, "");

/**
 * Web Audio synthesizer for Mythic Spear Game:
 * - "spear": Thunder spear throw whoosh + lightning explosion shatter
 * - "victory": Triumphant mythic fanfare when stage completed
 * - "damage": Word hits the ground -> lose-life alarm & impact thud
 */
function useMythicSound() {
  const ctxRef = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(() => localStorage.getItem("mythic-muted") !== "true");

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
    (type: "spear" | "victory" | "damage") => {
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

      if (type === "spear") {
        // 1. Spear throw whoosh (0..0.14s)
        const whooshOsc = ctx.createOscillator();
        const whooshGain = ctx.createGain();
        whooshOsc.type = "sine";
        whooshOsc.frequency.setValueAtTime(320, now);
        whooshOsc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
        whooshGain.gain.setValueAtTime(0.01, now);
        whooshGain.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
        whooshGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        whooshOsc.connect(whooshGain).connect(ctx.destination);
        whooshOsc.start(now);
        whooshOsc.stop(now + 0.15);

        // 2. Thunder explosion shatter when spear pierces the word (at +0.12s)
        const hitTime = now + 0.12;
        const dur = 0.42;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.75);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1350, hitTime);
        filter.frequency.exponentialRampToValueAtTime(110, hitTime + dur);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.36, hitTime);
        nGain.gain.exponentialRampToValueAtTime(0.001, hitTime + dur);
        noise.connect(filter).connect(nGain).connect(ctx.destination);
        noise.start(hitTime);
        noise.stop(hitTime + dur);

        // Sub-bass thunder punch
        const sub = ctx.createOscillator();
        const subG = ctx.createGain();
        sub.type = "sine";
        sub.frequency.setValueAtTime(175, hitTime);
        sub.frequency.exponentialRampToValueAtTime(38, hitTime + 0.34);
        subG.gain.setValueAtTime(0.34, hitTime);
        subG.gain.exponentialRampToValueAtTime(0.001, hitTime + 0.34);
        sub.connect(subG).connect(ctx.destination);
        sub.start(hitTime);
        sub.stop(hitTime + 0.34);
        return;
      }

      if (type === "victory") {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const osc = ctx!.createOscillator();
          const g = ctx!.createGain();
          osc.type = "triangle";
          const t0 = now + idx * 0.08;
          osc.frequency.setValueAtTime(freq, t0);
          g.gain.setValueAtTime(0.14, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
          osc.connect(g).connect(ctx!.destination);
          osc.start(t0);
          osc.stop(t0 + 0.55);
        });
        return;
      }

      if (type === "damage") {
        // Word hits ground -> heavy impact + lose heart alarm
        const dur = 0.52;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const g = ctx.createGain();
        osc1.type = "sawtooth";
        osc2.type = "square";
        osc1.frequency.setValueAtTime(220, now);
        osc1.frequency.setValueAtTime(140, now + 0.18);
        osc1.frequency.exponentialRampToValueAtTime(55, now + dur);
        osc2.frequency.setValueAtTime(212, now);
        osc2.frequency.exponentialRampToValueAtTime(52, now + dur);
        g.gain.setValueAtTime(0.22, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc1.connect(g);
        osc2.connect(g);
        g.connect(ctx.destination);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + dur);
        osc2.stop(now + dur);
      }
    },
    [enabled]
  );

  const toggle = () => {
    if (!enabled) unlock();
    localStorage.setItem("mythic-muted", String(enabled));
    setEnabled(!enabled);
  };

  return { enabled, toggle, play, unlock };
}

/**
 * Armored Mythic Koala Warrior standing at the bottom, aiming and throwing Golden Thunder Spears upwards
 */
function MythicKoalaWarrior({
  throwing,
  aimAngleDeg,
}: {
  throwing: boolean;
  aimAngleDeg: number;
}) {
  return (
    <div className={`mythic-koala-warrior ${throwing ? "is-throwing" : ""}`}>
      <div className="warrior-divine-halo" aria-hidden="true" />

      <svg className="warrior-svg" viewBox="0 0 240 220" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="goldArmor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="45%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
          <linearGradient id="crimsonCape" x1="120" y1="70" x2="120" y2="205" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EF4444" />
            <stop offset="100%" stopColor="#7F1D1D" />
          </linearGradient>
          <linearGradient id="spearBlade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="#67E8F9" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
        </defs>

        {/* Flowing Mythic Red Cape */}
        <path
          d="M78 106 C50 135, 42 178, 54 202 L186 202 C198 178, 190 135, 162 106 Z"
          fill="url(#crimsonCape)"
          stroke="#FCA5A5"
          strokeWidth="1.5"
        />

        {/* Koala Head Base */}
        <circle cx="120" cy="84" r="36" fill="#1E293B" stroke="url(#goldArmor)" strokeWidth="4" />

        {/* Golden Olympus Winged Helmet Crest */}
        <path d="M74 68 L52 38 L78 52 Z" fill="url(#goldArmor)" />
        <path d="M166 68 L188 38 L162 52 Z" fill="url(#goldArmor)" />
        <path d="M84 62 Q120 34 156 62 L148 50 Q120 24 92 50 Z" fill="url(#goldArmor)" />
        <polygon points="120,18 128,48 112,48" fill="#38BDF8" />

        {/* Armored Pauldrons (Shoulders) */}
        <ellipse cx="76" cy="126" rx="22" ry="15" fill="url(#goldArmor)" stroke="#FEF08A" strokeWidth="2" />
        <ellipse cx="164" cy="126" rx="22" ry="15" fill="url(#goldArmor)" stroke="#FEF08A" strokeWidth="2" />

        {/* Golden Breastplate Armor */}
        <path
          d="M86 116 L154 116 L146 184 L120 198 L94 184 Z"
          fill="#1E293B"
          stroke="url(#goldArmor)"
          strokeWidth="4"
        />
        <polygon points="120,128 132,148 120,168 108,148" fill="#38BDF8" />

        {/* Left Shield Arm holding Aegis Buckler */}
        <circle cx="68" cy="154" r="22" fill="url(#goldArmor)" stroke="#FEF08A" strokeWidth="2.5" />
        <circle cx="68" cy="154" r="12" fill="#991B1B" />
        <polygon points="68,144 75,154 68,164 61,154" fill="#FEF08A" />

        {/* Right Arm & Mythic Thunder Spear aiming toward the locked word */}
        <g
          className="warrior-spear-group"
          style={{
            transform: throwing
              ? `rotate(${aimAngleDeg}deg) translateY(-28px) scale(0.9)`
              : `rotate(${aimAngleDeg}deg)`,
          }}
        >
          <line x1="176" y1="205" x2="176" y2="32" stroke="url(#goldArmor)" strokeWidth="6" strokeLinecap="round" />
          <path d="M154 48 L176 34 L198 48 L188 56 L176 46 L164 56 Z" fill="url(#goldArmor)" />
          <polygon points="176,0 192,38 176,46 160,38" fill="url(#spearBlade)" stroke="#E0F2FE" strokeWidth="2" />
          <circle cx="174" cy="144" r="11" fill="url(#goldArmor)" />
        </g>
      </svg>

      <img src={koalaFace} alt="Chiến thần Koala" className="warrior-koala-face" />
    </div>
  );
}

export default function MythicSpearArena({ exit }: { exit: () => void }) {
  const [stage, setStage] = useState<"lobby" | "battle">("lobby");
  const [pool, setPool] = useState<VocabWord[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalSealedCount, setTotalSealedCount] = useState<number>(() => {
    const saved = Number(localStorage.getItem("mythic-total-sealed") || "128");
    return Number.isFinite(saved) ? saved : 128;
  });

  // Falling words battle state (just like reference image 2: 2 words visible in sky, lowest is red target, upper is white/blue upcoming)
  const [, setDeckQueue] = useState<VocabWord[]>([]);
  const [fallingWords, setFallingWords] = useState<FallingWord[]>([]);
  const [destroyedCount, setDestroyedCount] = useState(0);
  const [totalGoal, setTotalGoal] = useState(15);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [paused, setPaused] = useState(false);

  // Voice & Spear throwing FX
  const [micMode, setMicMode] = useState<"continuous" | "hold">("continuous");
  const [listening, setListening] = useState(false);
  const [heardText, setHeardText] = useState("");
  const [statusMsg, setStatusMsg] = useState("Đọc to chữ Hán màu đỏ gần Chiến Thần Koala nhất để phóng Thần Giáo phá hủy!");
  const [throwing, setThrowing] = useState(false);
  const [flyingSpears, setFlyingSpears] = useState<FlyingSpear[]>([]);
  const [shatters, setShatters] = useState<ShatterFX[]>([]);
  const [damageShake, setDamageShake] = useState(false);
  const [manualInput, setManualInput] = useState("");

  const sound = useMythicSound();
  const recRef = useRef<SpeechRecInstance | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const nextUidRef = useRef(1);
  const fallingWordsRef = useRef<FallingWord[]>([]);
  fallingWordsRef.current = fallingWords;

  const [deckLevel, setDeckLevel] = useState<"hsk1" | "hsk2" | "all">("hsk1");

  // Load HSK1 / HSK2 / All vocabulary pool
  useEffect(() => {
    let live = true;
    setLoading(true);
    const endpoint =
      deckLevel === "hsk2"
        ? "/vocabulary-decks/hsk2"
        : deckLevel === "all"
        ? "/vocabulary-decks/hsk?level=ALL"
        : "/vocabulary-decks/hsk1";
    apiRequest(endpoint)
      .then((res) => {
        if (!live) return;
        const arr = Array.isArray(res) ? (res as VocabWord[]) : [];
        const valid = arr.filter((w) => w.hanzi?.trim() && cleanLetters(w.pinyin || ""));
        if (valid.length >= 6) {
          setPool(valid);
        } else {
          setPool(fallbackWords.map((w) => ({ hanzi: w.han, pinyin: w.pin, meaning_vi: w.vi })));
        }
      })
      .catch(() => {
        if (live) {
          setPool(fallbackWords.map((w) => ({ hanzi: w.han, pinyin: w.pin, meaning_vi: w.vi })));
        }
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [deckLevel]);

  const speakSample = useCallback((hanzi: string) => {
    speakChineseAudio(hanzi, { rate: 0.9 });
  }, []);

  // Start a 15-word falling sky session
  const startBattle = useCallback(() => {
    sound.unlock();
    const basePool = pool.length
      ? pool
      : fallbackWords.map((w) => ({ hanzi: w.han, pinyin: w.pin, meaning_vi: w.vi }));
    const picked = shuffle(basePool).slice(0, 15);
    const firstTwo: FallingWord[] = picked.slice(0, 2).map((w, idx) => ({
      ...w,
      uid: nextUidRef.current++,
      xPercent: idx === 0 ? 48 : 42,
      yPercent: idx === 0 ? 34 : 10,
      speed: 3.6, // % per second
    }));

    setFallingWords(firstTwo);
    setDeckQueue(picked.slice(2));
    setTotalGoal(picked.length);
    setDestroyedCount(0);
    setLives(3);
    setScore(0);
    setPaused(false);
    setFlyingSpears([]);
    setShatters([]);
    setHeardText("");
    setManualInput("");
    setStatusMsg("🎙️ Chữ Hán đang rơi từ bầu trời xuống! Hãy đọc to chữ màu đỏ để Chiến Thần Koala phóng giáo!");
    setStage("battle");
  }, [pool, sound]);

  const isVictory = stage === "battle" && destroyedCount >= totalGoal && totalGoal > 0;
  const isGameOver = stage === "battle" && lives <= 0;
  const isFinished = isVictory || isGameOver;

  // Descending sky loop: words fall smoothly from top (6%) toward Koala Warrior (68%)
  useEffect(() => {
    if (stage !== "battle" || paused || isFinished) return;

    const interval = window.setInterval(() => {
      setFallingWords((current) => {
        if (current.length === 0) return current;

        let missedWord: FallingWord | null = null;
        const updated: FallingWord[] = [];

        for (const w of current) {
          const nextY = w.yPercent + w.speed * 0.05;
          if (nextY >= 66) {
            missedWord = w;
          } else {
            updated.push({ ...w, yPercent: nextY });
          }
        }

        if (missedWord) {
          const mw = missedWord;
          sound.play("damage");
          setDamageShake(true);
          window.setTimeout(() => setDamageShake(false), 480);
          setLives((l) => Math.max(0, l - 1));
          setStatusMsg(`⚠️ Chữ “${mw.hanzi} (${mw.pinyin})” rơi trúng Chiến Thần: -1 ♥!`);

          const fxId = Date.now() + Math.random();
          setShatters((prev) => [
            ...prev,
            {
              id: fxId,
              xPercent: mw.xPercent,
              yPercent: 64,
              hanzi: mw.hanzi,
              pinyin: mw.pinyin,
              kind: "miss",
            },
          ]);
          window.setTimeout(() => {
            setShatters((prev) => prev.filter((item) => item.id !== fxId));
          }, 850);

          // Spawn next word from queue if available
          setDeckQueue((q) => {
            if (q.length === 0) {
              // If nothing left in queue and no words left falling, reduce totalGoal so game can finish
              if (updated.length === 0) {
                setTotalGoal((g) => Math.max(1, g - 1));
              }
              return q;
            }
            const [nextCard, ...rest] = q;
            const randX = 32 + ((nextUidRef.current * 19) % 36);
            updated.push({
              ...nextCard,
              uid: nextUidRef.current++,
              xPercent: randX,
              yPercent: 8,
              speed: 3.6,
            });
            return rest;
          });
        }

        return updated;
      });
    }, 50);

    return () => window.clearInterval(interval);
  }, [stage, paused, isFinished, sound]);

  // Throw a Golden Thunder Spear from Koala Warrior (bottom center 50%, 70%) up to the target falling word!
  const throwSpearAtWord = useCallback(
    (targetWord: FallingWord) => {
      sound.play("spear");
      setThrowing(true);

      const dx = targetWord.xPercent - 50;
      const dy = targetWord.yPercent - 70;
      const angleDeg = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
      const spearId = Date.now() + Math.random();

      setFlyingSpears((prev) => [
        ...prev,
        {
          id: spearId,
          toXPercent: targetWord.xPercent,
          toYPercent: targetWord.yPercent,
          angleDeg,
        },
      ]);

      // When spear reaches the falling word (160ms), shatter the word in mid-air!
      window.setTimeout(() => {
        setThrowing(false);
        setFlyingSpears((prev) => prev.filter((s) => s.id !== spearId));

        const fxId = Date.now() + Math.random();
        setShatters((prev) => [
          ...prev,
          {
            id: fxId,
            xPercent: targetWord.xPercent,
            yPercent: targetWord.yPercent,
            hanzi: targetWord.hanzi,
            pinyin: targetWord.pinyin,
            kind: "shatter",
          },
        ]);
        window.setTimeout(() => {
          setShatters((prev) => prev.filter((item) => item.id !== fxId));
        }, 850);
      }, 160);

      // Remove destroyed word & spawn next word from sky
      setFallingWords((current) => {
        const remaining = current.filter((w) => w.uid !== targetWord.uid);
        setDeckQueue((q) => {
          if (q.length > 0) {
            const [nextCard, ...rest] = q;
            const randX = 32 + ((nextUidRef.current * 23) % 36);
            // Keep spacing above existing word
            const highestY = remaining.length ? Math.min(...remaining.map((r) => r.yPercent)) : 35;
            const spawnY = Math.min(12, highestY - 22);
            remaining.push({
              ...nextCard,
              uid: nextUidRef.current++,
              xPercent: randX,
              yPercent: Math.max(6, spawnY),
              speed: 3.6,
            });
            return rest;
          }
          return q;
        });
        return remaining;
      });

      setScore((s) => s + 100);
      setDestroyedCount((c) => {
        const nextC = c + 1;
        if (nextC >= totalGoal) {
          sound.play("victory");
        }
        return nextC;
      });
      setTotalSealedCount((tot) => {
        const updated = tot + 1;
        localStorage.setItem("mythic-total-sealed", String(updated));
        return updated;
      });
      setStatusMsg(`🔱 Phóng Thần Giáo xuyên thủng chữ “${targetWord.hanzi} (${targetWord.pinyin})” (+100 điểm)!`);
    },
    [sound, totalGoal]
  );

  // Match spoken Chinese / Pinyin against any currently falling word (prioritizing the lowest red target word)
  const evaluateSpokenInput = useCallback(
    (rawTranscript: string) => {
      const text = rawTranscript.trim();
      if (!text || isFinished || paused) return false;
      setHeardText(text);

      const spokenPin = cleanLetters(text);
      // Sort falling words from lowest (closest to Koala) to highest
      const sorted = [...fallingWordsRef.current].sort((a, b) => b.yPercent - a.yPercent);

      for (const word of sorted) {
        const targetPin = cleanLetters(word.pinyin);
        if (
          text.includes(word.hanzi) ||
          word.hanzi.includes(text) ||
          (spokenPin && (spokenPin.includes(targetPin) || targetPin.includes(spokenPin)))
        ) {
          throwSpearAtWord(word);
          return true;
        }
      }
      return false;
    },
    [isFinished, paused, throwSpearAtWord]
  );

  // Speech Recognition Controls
  const stopListening = useCallback(() => {
    shouldKeepListeningRef.current = false;
    setListening(false);
    try {
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
  }, []);

  const startListening = useCallback(() => {
    sound.unlock();
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatusMsg("⚠️ Trình duyệt chưa bật Mic nhận diện giọng nói. Bạn có thể gõ Pinyin vào ô dưới hoặc bấm trực tiếp vào chữ đang rơi để phóng giáo!");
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
      rec.continuous = micMode === "continuous";
      rec.interimResults = true;
      rec.maxAlternatives = 4;

      rec.onresult = (event: unknown) => {
        const ev = event as { results: ArrayLike<ArrayLike<{ transcript: string }>> };
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          const res = ev.results[i];
          for (let j = 0; j < res.length; j++) {
            if (res[j]?.transcript) parts.push(res[j].transcript);
          }
        }
        const combined = parts.join(" ").trim();
        if (combined) {
          evaluateSpokenInput(combined);
        }
      };

      rec.onerror = () => {
        setListening(false);
      };

      rec.onend = () => {
        if (shouldKeepListeningRef.current && micMode === "continuous" && stage === "battle") {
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
      shouldKeepListeningRef.current = micMode === "continuous";
      rec.start();
      setListening(true);
      setStatusMsg("🎙️ Mic đang bật! Hãy đọc to chữ Hán màu đỏ đang rơi xuống...");
    } catch {
      setListening(false);
    }
  }, [evaluateSpokenInput, micMode, sound, stage]);

  useEffect(() => {
    return () => {
      shouldKeepListeningRef.current = false;
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
    };
  }, []);

  // LOBBY SCREEN
  if (stage === "lobby") {
    return (
      <section className="mythic-arena mythic-lobby">
        <div className="mythic-top-bar">
          <div className="mythic-title-block">
            <button type="button" className="mythic-exit-btn" onClick={exit}>
              ← Phòng trò chơi
            </button>
            <h1>THẦN GIÁO PHÁ ẤN</h1>
            <span>CHIẾN THẦN KOALA · NÉM GIÁO PHÁ CHỮ RƠI</span>
          </div>

          <div className="mythic-top-badges">
            <span className="mythic-online-pill">
              <i /> Kho từ vựng: {pool.length || 12} chữ
            </span>
            <span className="mythic-rank-pill">🔱 Đã phóng giáo hạ: {totalSealedCount} chữ</span>
          </div>
        </div>

        <div className="mythic-lobby-stage">
          <div className="mythic-blood-moon" aria-hidden="true" />

          <div className="mythic-seal-monument">
            <div className="seal-magic-circle" aria-hidden="true" />
            <div className="seal-chains chain-1" aria-hidden="true" />
            <div className="seal-chains chain-2" aria-hidden="true" />
            <div className="seal-core-emblem">
              <span>封</span>
              <small>VẠN TỰ TRẬN</small>
            </div>
            <div className="floating-rune r1">雷</div>
            <div className="floating-rune r2">神</div>
            <div className="floating-rune r3">枪</div>
            <div className="floating-rune r4">破</div>
          </div>

          <div className="mythic-lobby-hero">
            <MythicKoalaWarrior throwing={false} aimAngleDeg={0} />
          </div>

          <div className="mythic-lobby-panel">
            <div className="mythic-progress-head">
              <span>ĐÃ THU PHỤC BẰNG THẦN GIÁO</span>
              <strong>{totalSealedCount} / 300 chữ</strong>
            </div>
            <div className="mythic-progress-bar">
              <span style={{ width: `${Math.min(100, (totalSealedCount / 300) * 100)}%` }} />
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginBottom: 10 }}>
              {([
                { id: "hsk1", label: "HSK 1" },
                { id: "hsk2", label: "HSK 2" },
                { id: "all", label: "HSK 1 + 2" },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDeckLevel(opt.id)}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 999,
                    border: deckLevel === opt.id ? "1.5px solid #f59e0b" : "1px solid rgba(255,255,255,0.22)",
                    background: deckLevel === opt.id ? "rgba(245,158,11,0.22)" : "rgba(15,23,42,0.5)",
                    color: deckLevel === opt.id ? "#fde68a" : "#cbd5e1",
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: "pointer",
                  }}
                >
                  📚 Bộ thẻ {opt.label}
                </button>
              ))}
            </div>

            <div className="mythic-lobby-meta">
              <div>☄️ Chữ rơi từ bầu trời đêm xuống</div>
              <div>🎙️ Đọc to chữ Hán để ném Mũi Giáo phá chữ</div>
            </div>

            <button
              type="button"
              className="mythic-launch-btn"
              disabled={loading}
              onClick={startBattle}
            >
              🔱 BẮT ĐẦU PHÓNG GIÁO THU PHỤC NGAY
            </button>
          </div>
        </div>
      </section>
    );
  }

  // Sort falling words so the lowest one is the locked red target (like "最好" in image 2) and higher ones are white/cyan (like "半年")
  const sortedFalling = [...fallingWords].sort((a, b) => b.yPercent - a.yPercent);
  const lockedWord = sortedFalling[0] || null;
  const aimAngle = lockedWord ? Math.max(-25, Math.min(25, (lockedWord.xPercent - 50) * 0.7)) : 0;

  return (
    <section className={`mythic-arena mythic-battle ${damageShake ? "is-damaged" : ""}`}>
      {/* Top HUD matching Image 2 */}
      <header className="mythic-battle-hud">
        <div className="mythic-hud-left">
          <button
            type="button"
            className="mythic-back-pill"
            onClick={() => {
              stopListening();
              setStage("lobby");
            }}
          >
            ← Sảnh
          </button>
          <span className="mythic-hud-chip">
            字 <b>{destroyedCount}</b>
          </span>
          <span className="mythic-hud-chip">
            ⚑ <b>{Math.min(destroyedCount + 1, totalGoal)} / {totalGoal}</b>
          </span>
        </div>

        <div className="mythic-hud-right">
          <div className="mythic-hearts" aria-label={`${lives} mạng`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={`mythic-heart ${i < lives ? "alive" : "lost"}`}>
                ♥
              </span>
            ))}
          </div>
          <GameVolumeControl theme="dark" onUnlock={sound.unlock} />
          <button
            type="button"
            className="mythic-icon-btn"
            onClick={() => setPaused((p) => !p)}
            title={paused ? "Tiếp tục" : "Tạm dừng"}
          >
            {paused ? "▶" : "❚❚"}
          </button>
        </div>
      </header>

      {/* Sky Battlefield where Chinese words fall down toward Armored Koala Warrior */}
      <div className="mythic-sky-field">
        <div className="mythic-blood-moon" aria-hidden="true" />

        {/* Falling Words from the Sky (Red glow for lowest locked target, White/Cyan glow for upper upcoming words) */}
        {fallingWords.map((word) => {
          const isLockedTarget = lockedWord?.uid === word.uid;
          return (
            <div
              key={word.uid}
              className={`falling-sky-word ${isLockedTarget ? "is-locked-red" : "is-upcoming-white"}`}
              style={{
                left: `${word.xPercent}%`,
                top: `${word.yPercent}%`,
              }}
              onClick={() => speakSample(word.hanzi)}
              title="Bấm để nghe phát âm mẫu"
            >
              <span className="sky-word-pinyin">{word.pinyin}</span>
              <strong className="sky-word-hanzi" lang="zh">{word.hanzi}</strong>
              <small className="sky-word-meaning">{word.meaning_vi}</small>
            </div>
          );
        })}

        {/* Flying Golden Thunder Spears thrown from Koala up to the falling word */}
        {flyingSpears.map((sp) => (
          <div
            key={sp.id}
            className="flying-thunder-spear"
            style={{
              ["--to-x" as string]: `${sp.toXPercent}%`,
              ["--to-y" as string]: `${sp.toYPercent}%`,
              ["--spear-angle" as string]: `${sp.angleDeg}deg`,
            }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 36 130" className="thrown-spear-svg">
              <defs>
                <linearGradient id="thrownTip" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="50%" stopColor="#67E8F9" />
                  <stop offset="100%" stopColor="#0284C7" />
                </linearGradient>
              </defs>
              {/* Spear golden shaft */}
              <line x1="18" y1="126" x2="18" y2="28" stroke="#F59E0B" strokeWidth="5" strokeLinecap="round" />
              {/* Crossguard */}
              <polygon points="4,36 18,24 32,36 25,42 18,34 11,42" fill="#FEF08A" />
              {/* Diamond spearhead */}
              <polygon points="18,0 30,28 18,36 6,28" fill="url(#thrownTip)" />
            </svg>
          </div>
        ))}

        {/* Mid-air Shatter Explosion when Spear hits a word */}
        {shatters.map((fx) => (
          <div
            key={fx.id}
            className={`sky-shatter-fx ${fx.kind === "miss" ? "is-miss" : "is-hit"}`}
            style={{ left: `${fx.xPercent}%`, top: `${fx.yPercent}%` }}
            aria-hidden="true"
          >
            <div className="shatter-core" />
            <div className="shatter-ring" />
            <span className="shatter-tag">
              {fx.kind === "shatter" ? `🔱 +100 · ${fx.hanzi}` : `💥 -1 ♥ · ${fx.hanzi}`}
            </span>
          </div>
        ))}

        {/* Armored Mythic Koala Spear Warrior standing on the ground below */}
        <div className="mythic-ground-warrior">
          <MythicKoalaWarrior throwing={throwing} aimAngleDeg={aimAngle} />
        </div>
      </div>

      {/* Victory / Game Over Modal */}
      {isFinished && (
        <div className="mythic-result-overlay" role="dialog" aria-label="Kết quả trận đấu">
          <div className="mythic-result-card">
            <h2>{isVictory ? "🏆 CHIẾN THẦN TOÀN THẮNG!" : "💥 CHIẾN THẦN HẾT KHIÊN NĂNG LƯỢNG"}</h2>
            <p>
              {isVictory
                ? `Tuyệt vời! Bạn đã đọc chuẩn và phóng Thần Giáo phá hủy ${destroyedCount} chữ Hán rơi từ bầu trời, đạt ${score} điểm!`
                : `Bạn đã phóng giáo phá được ${destroyedCount} chữ Hán (${score} điểm). Hãy thử lại để chinh phục trọn vẹn nhé!`}
            </p>
            <div className="mythic-result-actions">
              <button type="button" className="primary" onClick={startBattle}>
                🔱 Chơi lại màn mới
              </button>
              <button
                type="button"
                onClick={() => {
                  stopListening();
                  setStage("lobby");
                }}
              >
                Về Sảnh Vạn Tự Trận
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Voice Control Dock matching Image 2 (< 最好 > + Red Mic Pause/Play button + Liên tục / Giữ để nói) */}
      {!isFinished && (
        <footer className="mythic-voice-dock">
          <div className="voice-target-selector">
            <span className="target-bracket">‹</span>
            <strong className="target-current-word" lang="zh">
              {lockedWord ? lockedWord.hanzi : "..."}
            </strong>
            <span className="target-bracket">›</span>
            {lockedWord && (
              <button
                type="button"
                className="voice-sample-btn"
                onClick={() => speakSample(lockedWord.hanzi)}
                title="Nghe phát âm mẫu"
              >
                🔊 {lockedWord.pinyin}
              </button>
            )}
          </div>

          <div className="voice-mic-center">
            <button
              type="button"
              className={`voice-mic-orb ${listening ? "is-listening" : ""}`}
              onClick={() => {
                if (listening) stopListening();
                else startListening();
              }}
              onMouseDown={() => {
                if (micMode === "hold" && !listening) startListening();
              }}
              onMouseUp={() => {
                if (micMode === "hold" && listening) stopListening();
              }}
              aria-label={listening ? "Tạm dừng thu âm" : "Bấm để nói"}
            >
              <span className="mic-orb-inner">{listening ? "❚❚" : "🎙️"}</span>
            </button>
            <div className="voice-latency-line">
              <i className={listening ? "dot-live" : "dot-idle"} />
              <span>
                {listening
                  ? `92ms — đang nghe${heardText ? ` (“${heardText}”)` : ""} · chạm để tắt`
                  : "Chạm nút đỏ để đọc chữ Hán và phóng Thần Giáo"}
              </span>
            </div>
          </div>

          <div className="voice-dock-bottom-row">
            <form
              className="voice-manual-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualInput.trim()) return;
                const ok = evaluateSpokenInput(manualInput);
                if (!ok && lockedWord) {
                  setStatusMsg(`❌ “${manualInput}” chưa khớp với chữ đang rơi “${lockedWord.hanzi} (${lockedWord.pinyin})”!`);
                }
                setManualInput("");
              }}
            >
              <input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder={
                  lockedWord
                    ? `Hoặc gõ Pinyin "${plainPinyin(lockedWord.pinyin)}" / "${lockedWord.hanzi}" để ném giáo...`
                    : "Gõ Pinyin để ném giáo..."
                }
              />
              <button type="submit">🔱 Phóng giáo</button>
            </form>

            <div className="voice-mode-pills">
              <button
                type="button"
                className={micMode === "continuous" ? "is-active" : ""}
                onClick={() => setMicMode("continuous")}
              >
                🎙️ Liên tục
              </button>
              <button
                type="button"
                className={micMode === "hold" ? "is-active" : ""}
                onClick={() => setMicMode("hold")}
              >
                🔘 Giữ để nói
              </button>
            </div>
          </div>

          <p className="voice-status-banner" role="status">{statusMsg}</p>
        </footer>
      )}
    </section>
  );
}
