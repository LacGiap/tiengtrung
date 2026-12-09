import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import { speakChineseAudio } from "../utils/chineseTts";
import { plainPinyin, shuffle, words as fallbackWords } from "./gameDeck";
import GameVolumeControl, { getEffectiveGameVolume } from "../components/GameVolumeControl";
import { rewardUserActivity } from "../utils/koalaSkins";
import "./VocabHunterArena.css";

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

type FlyingDuck = VocabWord & {
  uid: number;
  xPercent: number;
  yPercent: number;
  vx: number;
  vy: number;
  isTarget: boolean;
};

type FallingDuckFX = {
  id: number;
  xPercent: number;
  yPercent: number;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
};

type ShotBlastFX = {
  id: number;
  x: number;
  y: number;
  correct: boolean;
};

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

// Classic 8-bit Duck Hunt melody notes
const DUCK_HUNT_BGM_NOTES = [
  392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 587.33, 523.25,
  493.88, 440.0, 392.0, 493.88, 587.33, 523.25, 440.0, 392.0,
];

/**
 * Hybrid Audio Engine for Thợ Săn Từ Vựng (Duck Hunt):
 * - Web Audio API instant synthesizer for loud shotgun blast, duck quack, wing flap, wrong-shot alarm, dog jingle, and 8-bit BGM
 * - Preloaded HTMLAudioElement pool for the original duck-shot.mp3, duck-quack.mp3, duck-flap.mp3, dog-score.mp3
 */
function useDuckHuntAudio(activeFlying: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const mp3PoolRef = useRef<Record<string, HTMLAudioElement>>({});
  const bgmStepRef = useRef(0);
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem("duck-hunt-muted") !== "true"
  );

  // Preload MP3 files once and retain references so GC never kills playback
  useEffect(() => {
    const files = ["duck-shot.mp3", "duck-quack.mp3", "duck-flap.mp3", "dog-score.mp3"];
    for (const f of files) {
      try {
        const a = new Audio(`/assets/duck-hunt/${f}`);
        a.preload = "auto";
        mp3PoolRef.current[f] = a;
      } catch {
        /* ignore */
      }
    }
  }, []);

  const unlock = useCallback(() => {
    try {
      const ctx = ctxRef.current ?? new AudioContext();
      ctxRef.current = ctx;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  const playMp3 = useCallback(
    (file: "duck-shot.mp3" | "duck-quack.mp3" | "duck-flap.mp3" | "dog-score.mp3", vol = 0.85) => {
      const masterVol = getEffectiveGameVolume();
      if (!enabled || masterVol <= 0) return;
      try {
        const cached = mp3PoolRef.current[file];
        if (cached) {
          cached.currentTime = 0;
          cached.volume = Math.min(1, vol * masterVol);
          void cached.play().catch(() => {});
        } else {
          const a = new Audio(`/assets/duck-hunt/${file}`);
          a.volume = Math.min(1, vol * masterVol);
          mp3PoolRef.current[file] = a;
          void a.play().catch(() => {});
        }
      } catch {
        /* ignore */
      }
    },
    [enabled]
  );

  const playSfx = useCallback(
    (type: "gunshot_hit" | "gunshot_wrong" | "gunshot_blank" | "spawn_wave" | "dog_catch") => {
      const masterVol = getEffectiveGameVolume();
      if (!enabled || masterVol <= 0) return;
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

      // Helper: Loud crisp 12-gauge shotgun explosion (white noise burst + low punch)
      const fireShotgunBlast = () => {
        const dur = 0.34;
        const buf = ctx!.createBuffer(1, Math.floor(ctx!.sampleRate * dur), ctx!.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.85);
        }
        const noise = ctx!.createBufferSource();
        noise.buffer = buf;

        const filter = ctx!.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2200, now);
        filter.frequency.exponentialRampToValueAtTime(160, now + dur);

        const nGain = ctx!.createGain();
        nGain.gain.setValueAtTime(0.65, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        noise.connect(filter).connect(nGain).connect(ctx!.destination);
        noise.start(now);
        noise.stop(now + dur);

        // Low cannon thump
        const kick = ctx!.createOscillator();
        const kickG = ctx!.createGain();
        kick.type = "sine";
        kick.frequency.setValueAtTime(190, now);
        kick.frequency.exponentialRampToValueAtTime(36, now + 0.24);
        kickG.gain.setValueAtTime(0.55, now);
        kickG.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        kick.connect(kickG).connect(ctx!.destination);
        kick.start(now);
        kick.stop(now + 0.25);
      };

      if (type === "gunshot_blank") {
        fireShotgunBlast();
        playMp3("duck-shot.mp3", 0.75);
        return;
      }

      if (type === "gunshot_hit") {
        fireShotgunBlast();
        playMp3("duck-shot.mp3", 0.9);

        // Startled duck quack + high-score ding
        const quack = ctx.createOscillator();
        const qGain = ctx.createGain();
        quack.type = "sawtooth";
        quack.frequency.setValueAtTime(560, now + 0.08);
        quack.frequency.exponentialRampToValueAtTime(250, now + 0.24);
        qGain.gain.setValueAtTime(0.28, now + 0.08);
        qGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        quack.connect(qGain).connect(ctx.destination);
        quack.start(now + 0.08);
        quack.stop(now + 0.25);

        [880, 1174.66, 1567.98].forEach((freq, i) => {
          const bell = ctx!.createOscillator();
          const bG = ctx!.createGain();
          bell.type = "triangle";
          const t0 = now + 0.14 + i * 0.06;
          bell.frequency.setValueAtTime(freq, t0);
          bG.gain.setValueAtTime(0.24, t0);
          bG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
          bell.connect(bG).connect(ctx!.destination);
          bell.start(t0);
          bell.stop(t0 + 0.25);
        });
        return;
      }

      if (type === "gunshot_wrong") {
        fireShotgunBlast();
        playMp3("duck-shot.mp3", 0.75);

        // Descending wrong-target lose-heart alarm ("BZZT - BWOOM")
        const b1 = ctx.createOscillator();
        const b2 = ctx.createOscillator();
        const bG = ctx.createGain();
        b1.type = "sawtooth";
        b2.type = "square";
        b1.frequency.setValueAtTime(240, now + 0.12);
        b1.frequency.setValueAtTime(150, now + 0.28);
        b2.frequency.setValueAtTime(232, now + 0.12);
        b2.frequency.setValueAtTime(144, now + 0.28);
        bG.gain.setValueAtTime(0.32, now + 0.12);
        bG.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        b1.connect(bG);
        b2.connect(bG);
        bG.connect(ctx.destination);
        b1.start(now + 0.12);
        b2.start(now + 0.12);
        b1.stop(now + 0.52);
        b2.stop(now + 0.52);
        return;
      }

      if (type === "spawn_wave") {
        playMp3("duck-flap.mp3", 0.7);
        playMp3("duck-quack.mp3", 0.85);
        // Synthesized double quack so it's always audible immediately
        [0, 0.15].forEach((offset, idx) => {
          const osc = ctx!.createOscillator();
          const flt = ctx!.createBiquadFilter();
          const g = ctx!.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(idx === 0 ? 420 : 460, now + offset);
          osc.frequency.exponentialRampToValueAtTime(260, now + offset + 0.12);
          flt.type = "bandpass";
          flt.frequency.setValueAtTime(1000, now + offset);
          flt.Q.setValueAtTime(3, now + offset);
          g.gain.setValueAtTime(0.22, now + offset);
          g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
          osc.connect(flt).connect(g).connect(ctx!.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.13);
        });
        return;
      }

      if (type === "dog_catch") {
        playMp3("dog-score.mp3", 0.9);
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          const osc = ctx!.createOscillator();
          const g = ctx!.createGain();
          osc.type = "square";
          const t0 = now + idx * 0.08;
          osc.frequency.setValueAtTime(freq, t0);
          g.gain.setValueAtTime(0.14, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
          osc.connect(g).connect(ctx!.destination);
          osc.start(t0);
          osc.stop(t0 + 0.36);
        });
      }
    },
    [enabled, playMp3]
  );

  // Continuous 8-bit Duck Hunt BGM + periodic duck quack/flap while ducks are flying
  useEffect(() => {
    if (!enabled || !activeFlying) return;

    const timer = window.setInterval(() => {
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
      if (!ctx || ctx.state === "suspended") return;

      const step = bgmStepRef.current++;
      const freq = DUCK_HUNT_BGM_NOTES[step % DUCK_HUNT_BGM_NOTES.length];
      const now = ctx.currentTime;

      // Retro 8-bit melody note
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.05, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);

      // Every 6 steps, subtle duck quack in the sky
      if (step % 6 === 0) {
        const q = ctx.createOscillator();
        const qG = ctx.createGain();
        q.type = "sawtooth";
        q.frequency.setValueAtTime(410, now);
        q.frequency.exponentialRampToValueAtTime(270, now + 0.1);
        qG.gain.setValueAtTime(0.07, now);
        qG.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        q.connect(qG).connect(ctx.destination);
        q.start(now);
        q.stop(now + 0.11);
      }
    }, 340);

    return () => window.clearInterval(timer);
  }, [enabled, activeFlying]);

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      if (next) unlock();
      localStorage.setItem("duck-hunt-muted", String(!next));
      return next;
    });
  }, [unlock]);

  return { enabled, toggle, playSfx, unlock };
}

export default function VocabHunterArena({
  initialDeck,
  exit,
}: {
  initialDeck?: string | null;
  exit: () => void;
}) {
  // Deck selection state (HSK 1 vs Personal Flashcard Decks)
  const [personal, setPersonal] = useState(Boolean(initialDeck));
  const [choice, setChoice] = useState(initialDeck || "hsk1");
  const [decks, setDecks] = useState<DeckInfo[]>();
  const [source, setSource] = useState<DeckSource>();
  const [playing, setPlaying] = useState(false);
  const [deckError, setDeckError] = useState("");
  const [retry, setRetry] = useState(0);

  // Duck Hunt gameplay state
  const [waveDucks, setWaveDucks] = useState<FlyingDuck[]>([]);
  const [targetWord, setTargetWord] = useState<VocabWord | null>(null);
  const [fallingFX, setFallingFX] = useState<FallingDuckFX[]>([]);
  const [shotBlasts, setShotBlasts] = useState<ShotBlastFX[]>([]);
  const [dogCelebration, setDogCelebration] = useState<{
    active: boolean;
    sprite: "dog-duck1.png" | "dog-duck2.png";
    word: VocabWord | null;
  }>({ active: false, sprite: "dog-duck1.png", word: null });
  const [wrongFlash, setWrongFlash] = useState(false);

  const [waveIndex, setWaveIndex] = useState(0);
  const [totalWaves, setTotalWaves] = useState(10);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [paused, setPaused] = useState(false);

  // Separate Pinyin & Meaning toggles on ducks
  const [showPinyin, setShowPinyin] = useState(true);
  const [showMeaningOnDuck, setShowMeaningOnDuck] = useState(false);
  const [statusMsg, setStatusMsg] = useState(
    "🎯 Ngắm tâm súng vào con vịt mang từ vựng khớp với nghĩa tiếng Việt được yêu cầu!"
  );

  const isVictory = playing && waveIndex >= totalWaves && totalWaves > 0;
  const isGameOver = playing && lives <= 0;
  const isFinished = isVictory || isGameOver;

  const {
    playSfx,
    unlock: unlockAudio,
  } = useDuckHuntAudio(playing && !paused && !isFinished && !dogCelebration.active);

  const nextUidRef = useRef(1);
  const waveTargetsRef = useRef<VocabWord[]>([]);
  const allPoolRef = useRef<VocabWord[]>([]);
  const waveLockedRef = useRef(false);
  const dogTimeoutRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Load HSK 1 or Personal Flashcard Decks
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

  const speakChinese = useCallback(
    (hanzi: string) => {
      const vol = getEffectiveGameVolume();
      if (vol <= 0) return;
      speakChineseAudio(hanzi, { rate: 0.88, volume: vol });
    },
    []
  );

  // Spawn a wave of 3-4 flying ducks (1 target word + 2-3 distractor words)
  const spawnWave = useCallback(
    (idx: number) => {
      const targets = waveTargetsRef.current;
      const pool = allPoolRef.current;
      if (idx >= targets.length) return;

      const currentTarget = targets[idx];
      const distractors = shuffle(
        pool.filter((w) => w.hanzi !== currentTarget.hanzi)
      ).slice(0, Math.min(3, Math.max(1, pool.length - 1)));

      const combined = shuffle([
        { word: currentTarget, isTarget: true },
        ...distractors.map((w) => ({ word: w, isTarget: false })),
      ]);

      const spawned: FlyingDuck[] = combined.map((item, i) => {
        const dirX = i % 2 === 0 ? 1 : -1;
        const dirY = i % 3 === 0 ? -1 : 1;
        return {
          ...item.word,
          uid: nextUidRef.current++,
          xPercent: 16 + ((i * 23) % 68),
          yPercent: 20 + ((i * 15) % 36),
          vx: dirX * (0.38 + (i % 3) * 0.07),
          vy: dirY * (0.24 + (i % 2) * 0.06),
          isTarget: item.isTarget,
        };
      });

      waveLockedRef.current = false;
      setDogCelebration({ active: false, sprite: "dog-duck1.png", word: null });
      setTargetWord(currentTarget);
      setWaveDucks(spawned);
      setStatusMsg(
        `🦆 Đợt ${idx + 1}/${targets.length}: Hãy bắn con vịt có nghĩa là “${currentTarget.meaning_vi}”!`
      );

      playSfx("spawn_wave");
    },
    [playSfx]
  );

  const startHunt = useCallback(
    (cardsToUse?: VocabWord[]) => {
      unlockAudio();
      if (dogTimeoutRef.current) {
        window.clearTimeout(dogTimeoutRef.current);
        dogTimeoutRef.current = null;
      }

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

      const uniquePool = dedupeByHanzi(rawBase);
      const pickedTargets = shuffle(uniquePool).slice(0, Math.min(10, uniquePool.length));

      allPoolRef.current = uniquePool;
      waveTargetsRef.current = pickedTargets;

      setTotalWaves(pickedTargets.length);
      setWaveIndex(0);
      setScore(0);
      setLives(3);
      setPaused(false);
      setFallingFX([]);
      setShotBlasts([]);
      setPlaying(true);

      spawnWave(0);
    },
    [source, spawnWave, unlockAudio]
  );

  // 2D bouncing flight loop
  useEffect(() => {
    if (!playing || paused || isFinished || dogCelebration.active) return;

    const interval = window.setInterval(() => {
      setWaveDucks((current) =>
        current.map((duck) => {
          let nextX = duck.xPercent + duck.vx;
          let nextY = duck.yPercent + duck.vy;
          let nextVx = duck.vx;
          let nextVy = duck.vy;

          if (nextX < 8 || nextX > 92) {
            nextVx = -nextVx;
            nextX = Math.max(8, Math.min(92, nextX));
          }
          if (nextY < 14 || nextY > 56) {
            nextVy = -nextVy;
            nextY = Math.max(14, Math.min(56, nextY));
          }

          return {
            ...duck,
            xPercent: nextX,
            yPercent: nextY,
            vx: nextVx,
            vy: nextVy,
          };
        })
      );
    }, 1000 / 45);

    return () => window.clearInterval(interval);
  }, [playing, paused, isFinished, dogCelebration.active]);

  const spawnMuzzleFlash = useCallback((clientX: number, clientY: number, correct: boolean) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const id = Date.now() + Math.random();
    setShotBlasts((prev) => [...prev, { id, x, y, correct }]);
    window.setTimeout(() => {
      setShotBlasts((prev) => prev.filter((b) => b.id !== id));
    }, 360);
  }, []);

  // Handle shooting a duck
  const onShootDuck = useCallback(
    (duck: FlyingDuck, e: React.MouseEvent) => {
      e.stopPropagation();
      unlockAudio();
      if (waveLockedRef.current || paused || isFinished) return;

      spawnMuzzleFlash(e.clientX, e.clientY, duck.isTarget);

      if (duck.isTarget) {
        // 1. Loud shotgun blast + hit bell
        waveLockedRef.current = true;
        playSfx("gunshot_hit");
        window.setTimeout(() => speakChinese(duck.hanzi), 180);

        const fxId = Date.now() + Math.random();
        setFallingFX((prev) => [
          ...prev,
          {
            id: fxId,
            xPercent: duck.xPercent,
            yPercent: duck.yPercent,
            hanzi: duck.hanzi,
            pinyin: duck.pinyin,
            meaning_vi: duck.meaning_vi,
          },
        ]);

        // Clear sky and trigger classic Hunting Dog popup!
        setWaveDucks([]);
        setScore((s) => s + 100);
        setStatusMsg(
          `🎯 Bắn trúng! “${duck.hanzi} (${duck.pinyin})” = ${duck.meaning_vi} (+100đ)!`
        );

        window.setTimeout(() => {
          setFallingFX((prev) => prev.filter((f) => f.id !== fxId));
          playSfx("dog_catch");
          setDogCelebration({
            active: true,
            sprite: "dog-duck2.png",
            word: duck,
          });
        }, 420);

        dogTimeoutRef.current = window.setTimeout(() => {
          const nextIdx = waveIndex + 1;
          setWaveIndex(nextIdx);
          if (nextIdx < totalWaves) {
            spawnWave(nextIdx);
          } else {
            setDogCelebration({ active: false, sprite: "dog-duck1.png", word: null });
            void rewardUserActivity("game", 50, "Thắng trò chơi Thợ Săn Từ Vựng");
          }
        }, 2300);
      } else {
        // Shot a wrong duck -> Immediately play gunshot + alarm AND subtract 1 heart (-1 ♥)!
        playSfx("gunshot_wrong");
        window.setTimeout(() => speakChinese(duck.hanzi), 220);

        setWrongFlash(true);
        window.setTimeout(() => setWrongFlash(false), 380);

        setLives((l) => Math.max(0, l - 1));
        setWaveDucks((prev) => prev.filter((d) => d.uid !== duck.uid));
        setStatusMsg(
          `❌ Bắn sai! “${duck.hanzi} (${duck.pinyin})” là “${duck.meaning_vi}” (-1 ♥). Hãy tìm vịt có nghĩa “${targetWord?.meaning_vi}”!`
        );
      }
    },
    [
      isFinished,
      paused,
      playSfx,
      spawnMuzzleFlash,
      spawnWave,
      speakChinese,
      targetWord,
      totalWaves,
      unlockAudio,
      waveIndex,
    ]
  );

  // Clicking on empty sky also fires gunshot sound + visual blast
  const onStageBackgroundShoot = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      unlockAudio();
      if (waveLockedRef.current || paused || isFinished || dogCelebration.active) return;
      spawnMuzzleFlash(e.clientX, e.clientY, false);
      playSfx("gunshot_blank");
    },
    [dogCelebration.active, isFinished, paused, playSfx, spawnMuzzleFlash, unlockAudio]
  );

  useEffect(() => {
    return () => {
      if (dogTimeoutRef.current) {
        window.clearTimeout(dogTimeoutRef.current);
      }
    };
  }, []);

  // Deck selector screen (HSK 1 vs Bộ thẻ của tôi)
  if (!playing) {
    return (
      <section className="flight-setup">
        <button className="flight-back" onClick={exit}>
          ← Trò chơi
        </button>
        <h1>Thợ Săn Từ Vựng (Duck Hunt)</h1>
        <p>Chọn bộ từ vựng HSK 1, HSK 2 hoặc Bộ thẻ của bạn để đi săn vịt trời cùng chú chó săn kinh điển.</p>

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
            `Đã sẵn sàng ${source.cards.length} từ vựng từ "${source.name}" · Mỗi con vịt mang 1 từ vựng, ngắm bắn đúng con vịt được yêu cầu!`
          ) : (
            "Chọn một bộ thẻ để bắt đầu."
          )}
        </div>

        <button
          className="flight-start"
          disabled={!source?.cards.length || Boolean(deckError)}
          onClick={() => startHunt(source?.cards)}
        >
          Bắt đầu đi săn 🐕🦆 →
        </button>
      </section>
    );
  }

  return (
    <section className="hunter-arena">
      {/* Top HUD */}
      <header className="hunter-hud">
        <div className="hunter-hud-left">
          <button
            type="button"
            className="hunter-btn"
            onClick={() => setPlaying(false)}
          >
            📚 Đổi bộ thẻ
          </button>
          <button type="button" className="hunter-btn" onClick={exit}>
            ← Phòng trò chơi
          </button>
          <div className="hunter-title-badge">
            <strong>🐕 Thợ Săn Từ Vựng · {source?.name || "HSK 1"}</strong>
            <span>Mỗi con vịt là 1 từ vựng · Bắn sai mất 1 ♥</span>
          </div>
        </div>

        <div className="hunter-hud-right">
          <div className="hunter-pill">
            <span>Đợt săn</span>
            <strong>
              {Math.min(waveIndex + 1, totalWaves)}/{totalWaves}
            </strong>
          </div>

          <div className="hunter-pill is-score">
            <span>Điểm</span>
            <strong>{score}</strong>
          </div>

          <div className="hunter-pill is-hearts" aria-label={`Còn ${lives} tim`}>
            {[1, 2, 3].map((i) => (
              <span key={i} className={i <= lives ? "heart-on" : "heart-off"}>
                ♥
              </span>
            ))}
          </div>

          <button
            type="button"
            className={`hunter-btn ${!showPinyin ? "is-off" : ""}`}
            onClick={() => setShowPinyin((v) => !v)}
          >
            {showPinyin ? "👁 Ẩn Pinyin" : "👁 Hiện Pinyin"}
          </button>

          <button
            type="button"
            className={`hunter-btn ${!showMeaningOnDuck ? "is-off" : ""}`}
            onClick={() => setShowMeaningOnDuck((v) => !v)}
          >
            {showMeaningOnDuck ? "👁 Ẩn nghĩa trên vịt" : "👁 Hiện nghĩa trên vịt"}
          </button>

          <button
            type="button"
            className="hunter-btn"
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? "▶ Tiếp tục" : "⏸ Tạm dừng"}
          </button>

          <GameVolumeControl onUnlock={unlockAudio} />
        </div>
      </header>

      {/* Classic Duck Hunt 4K Stage */}
      <div
        ref={stageRef}
        className={`hunter-stage ${wrongFlash ? "is-wrong-flash" : ""}`}
        onClick={onStageBackgroundShoot}
      >
        {/* Target Mission Prompt Banner at Top of Sky */}
        {targetWord && !isFinished && (
          <div
            className="hunter-mission-banner"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="mission-label">🎯 MỤC TIÊU CẦN SĂN:</span>
            <strong className="mission-meaning">“{targetWord.meaning_vi}”</strong>
            <button
              type="button"
              className="mission-audio-btn"
              onClick={() => speakChinese(targetWord.hanzi)}
              title="Nghe gợi ý phát âm tiếng Trung của từ cần săn"
            >
              🔊 Nghe gợi ý
            </button>
          </div>
        )}

        {/* Flying Ducks in the Sky */}
        {waveDucks.map((duck) => {
          const sprite =
            duck.vx < 0
              ? "/assets/duck-hunt/duck-left.gif"
              : "/assets/duck-hunt/duck-right.gif";

          return (
            <button
              key={duck.uid}
              type="button"
              className="hunter-duck-btn"
              style={{
                left: `${duck.xPercent}%`,
                top: `${duck.yPercent}%`,
              }}
              onClick={(e) => onShootDuck(duck, e)}
            >
              <div className="hunter-duck-card">
                <strong className="hunter-duck-hanzi">{duck.hanzi}</strong>
                {showPinyin && <span className="hunter-duck-pinyin">{duck.pinyin}</span>}
                {showMeaningOnDuck && (
                  <small className="hunter-duck-vi">{duck.meaning_vi}</small>
                )}
              </div>
              <img src={sprite} alt={duck.hanzi} className="hunter-duck-gif" draggable={false} />
            </button>
          );
        })}

        {/* Gunshot Muzzle Flash / Blast rings at click position */}
        {shotBlasts.map((b) => (
          <div
            key={b.id}
            className={`hunter-shot-blast ${b.correct ? "is-hit" : "is-miss"}`}
            style={{ left: `${b.x}px`, top: `${b.y}px` }}
            aria-hidden="true"
          />
        ))}

        {/* Shot Duck Falling FX */}
        {fallingFX.map((fx) => (
          <div
            key={fx.id}
            className="hunter-falling-fx"
            style={{ left: `${fx.xPercent}%`, top: `${fx.yPercent}%` }}
          >
            <span className="hunter-hit-badge">
              💥 +100 · {fx.hanzi} ({fx.pinyin})
            </span>
            <img
              src="/assets/duck-hunt/duck-left.gif"
              alt=""
              className="hunter-duck-falling-img"
            />
          </div>
        ))}

        {/* Classic Hunting Dog Popup holding the caught duck! */}
        {dogCelebration.active && (
          <div className="hunter-dog-popup">
            {dogCelebration.word && (
              <div className="hunter-dog-speech">
                <strong>
                  🏆 Đã săn được: {dogCelebration.word.hanzi} ({dogCelebration.word.pinyin})
                </strong>
                <span>Nghĩa: {dogCelebration.word.meaning_vi}</span>
              </div>
            )}
            <img
              src={`/assets/duck-hunt/${dogCelebration.sprite}`}
              alt="Chó săn nhặt vịt"
              className="hunter-dog-img"
              draggable={false}
            />
          </div>
        )}

        {/* Bottom Status Bar */}
        <div className="hunter-bottom-bar">
          <span>{statusMsg}</span>
        </div>

        {/* End of Hunt Modal */}
        {isFinished && (
          <div
            className="hunter-overlay"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hunter-modal-card">
              <img
                src="/assets/duck-hunt/dog-duck2.png"
                alt=""
                className="hunter-modal-dog"
              />
              <h2>
                {isVictory ? "🏆 Thợ Săn Từ Vựng Xuất Sắc!" : "🐕 Kết thúc chuyến đi săn!"}
              </h2>
              <p>
                Bạn đã hoàn thành <strong>{waveIndex}</strong> đợt săn vịt và đạt{" "}
                <strong>{score} điểm</strong>.
              </p>
              <div className="hunter-modal-actions">
                <button
                  type="button"
                  className="hunter-primary-btn"
                  onClick={() => startHunt(source?.cards)}
                >
                  🔄 Săn ván mới
                </button>
                <button
                  type="button"
                  className="hunter-btn"
                  onClick={() => setPlaying(false)}
                >
                  📚 Đổi bộ thẻ
                </button>
                <button type="button" className="hunter-btn" onClick={exit}>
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
