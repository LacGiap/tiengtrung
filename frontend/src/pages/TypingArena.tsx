import { useEffect, useReducer, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import { plainPinyin, shuffle } from "./gameDeck";
import { useFlightSound } from "./flightSound";
import GameVolumeControl from "../components/GameVolumeControl";
import { rewardUserActivity } from "../utils/koalaSkins";
import { speakChineseAudio } from "../utils/chineseTts";
import koalaFace from "../assets/koala/face.webp";
import "./TypingArena.css";

type Word = { hanzi: string; pinyin: string; meaning_vi: string };
type Deck = { id: number; name: string; card_count: number };
type Source = { name: string; cards: Word[] };
const letters = (text: string) => plainPinyin(text).normalize("NFC").replace(/ü/g, "v").replace(/[^a-z]/g, "");

type BlastFX = {
  id: number;
  xPercent: number;
  yPercent: number;
  hanzi: string;
  pinyin: string;
  kind: "explosion" | "crash";
};

function StarFighterShip({ firing, tilting }: { firing: boolean; tilting: number }) {
  return (
    <div
      className={`flight-ship ${firing ? "is-firing" : ""}`}
      style={{ transform: `translateX(-50%) rotate(${tilting}deg)` }}
      aria-hidden="true"
    >
      {/* Twin thruster flames */}
      <div className="ship-thrusters">
        <span className="ship-flame left" />
        <span className="ship-flame center" />
        <span className="ship-flame right" />
      </div>

      {/* Sci-Fi Starfighter SVG with Koala pilot inside glowing cockpit */}
      <svg className="ship-svg" viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="hullMain" x1="90" y1="6" x2="90" y2="136" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="55%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id="wingMetal" x1="0" y1="45" x2="180" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="50%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id="neonCyan" x1="90" y1="10" x2="90" y2="130" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#67E8F9" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
          <radialGradient id="turbineGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#A5F3FC" />
            <stop offset="55%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#0F172A" />
          </radialGradient>
        </defs>

        {/* Left & Right Swept Delta Wings */}
        <path
          d="M90 26 L14 102 L26 118 L68 102 L90 116 L112 102 L154 118 L166 102 Z"
          fill="url(#wingMetal)"
          stroke="#38BDF8"
          strokeWidth="2.2"
        />

        {/* Wing Neon Energy Strips */}
        <path d="M74 56 L30 98 L42 103 L78 72 Z" fill="url(#neonCyan)" opacity="0.9" />
        <path d="M106 56 L150 98 L138 103 L102 72 Z" fill="url(#neonCyan)" opacity="0.9" />

        {/* Twin Plasma Cannon Tips on Wings */}
        <rect x="21" y="76" width="6" height="24" rx="3" fill="#38BDF8" />
        <rect x="153" y="76" width="6" height="24" rx="3" fill="#38BDF8" />

        {/* Left & Right Turbo-Plasma Nacelles */}
        <circle cx="38" cy="106" r="16" fill="#1E293B" stroke="#38BDF8" strokeWidth="3" />
        <circle cx="38" cy="106" r="10" fill="url(#turbineGlow)" />
        <circle cx="142" cy="106" r="16" fill="#1E293B" stroke="#38BDF8" strokeWidth="3" />
        <circle cx="142" cy="106" r="10" fill="url(#turbineGlow)" />

        {/* Center Fuselage Spear Hull */}
        <path
          d="M90 6 L116 64 L108 124 L90 134 L72 124 L64 64 Z"
          fill="url(#hullMain)"
          stroke="#E0F2FE"
          strokeWidth="2"
        />

        {/* Nose Laser Aperture */}
        <polygon points="90,2 96,18 84,18" fill="#38BDF8" />

        {/* Glowing Glass Cockpit Canopy */}
        <ellipse cx="90" cy="74" rx="20" ry="25" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.8" />
        <ellipse cx="90" cy="72" rx="16" ry="20" fill="#0284C7" opacity="0.35" />
      </svg>

      {/* Koala Pilot Helmet inside the cockpit */}
      <img src={koalaFace} alt="" className="ship-koala-pilot" />
    </div>
  );
}

const BUILTIN_DECKS = [
  { id: "hsk1", name: "Toàn bộ HSK 1", endpoint: "/vocabulary-decks/hsk1", hint: "Kho từ vựng HSK 1 mới (15 bài)" },
  { id: "hsk2", name: "Toàn bộ HSK 2", endpoint: "/vocabulary-decks/hsk2", hint: "Kho từ vựng HSK 2 mới (15 bài)" },
  { id: "hsk_all", name: "Tổng hợp HSK 1 + 2", endpoint: "/vocabulary-decks/hsk?level=ALL", hint: "Tất cả từ vựng HSK 1 & HSK 2" },
] as const;

export default function TypingArena({ initialDeck, exit }: { initialDeck: string | null; exit: () => void }) {
  const [personal, setPersonal] = useState(Boolean(initialDeck));
  const [choice, setChoice] = useState(initialDeck || "hsk1");
  const [decks, setDecks] = useState<Deck[]>();
  const [source, setSource] = useState<Source>();
  const [playing, setPlaying] = useState(false);
  const sound = useFlightSound();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    async function load() {
      if (personal) {
        const list: Deck[] = await apiRequest("/vocabulary-decks", options);
        if (controller.signal.aborted) return;
        setDecks(list);
      }
      if (!choice) return;
      const builtin = BUILTIN_DECKS.find(d => d.id === choice);
      const data = builtin
        ? { name: builtin.name, cards: await apiRequest(builtin.endpoint, options) }
        : await apiRequest("/vocabulary-decks/" + encodeURIComponent(choice), options);
      if (!controller.signal.aborted) setSource({ name: data.name, cards: data.cards.filter((w: Word) => letters(w.pinyin || "") && w.hanzi?.trim()) });
    }
    load().catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [choice, personal, retry]);
  function choose(id: string, own: boolean) {
    if (choice === id && personal === own) return;
    setError(""); setSource(undefined); setChoice(id); setPersonal(own);
  }
  if (playing && source) return <Flight source={source} sound={sound} back={() => setPlaying(false)} />;
  return <section className="flight-setup"><button className="flight-back" onClick={exit}>← Trò chơi</button>
    <h1>Phi thuyền không gian</h1><p>Chọn bộ từ HSK 1, HSK 2 hoặc bộ thẻ của bạn để bắt đầu chuyến bay bắn hạ thiên thạch chữ Hán.</p>
    <div className="flight-tabs"><button aria-pressed={!personal} onClick={() => choose(BUILTIN_DECKS.some(d => d.id === choice) ? choice : "hsk1", false)}>Bộ thẻ có sẵn</button>
      <button aria-pressed={personal} onClick={() => { if (!personal) choose("", true); }}>Bộ thẻ của tôi</button></div>
    <div className="flight-sources">{!personal ? BUILTIN_DECKS.map(d => (
      <button key={d.id} aria-pressed={choice === d.id} onClick={() => choose(d.id, false)}>
        <strong>{d.name}</strong>
        <small>{choice === d.id && source ? source.cards.length + " mục từ" : d.hint}</small>
      </button>
    )) :
      decks?.map(d => <button key={d.id} aria-pressed={choice === String(d.id)} onClick={() => choose(String(d.id), true)}>
        <strong>{d.name}</strong><small>{d.card_count} thẻ</small></button>)}</div>
    <div role="status">{error ? <>{error} <button onClick={() => { setError(""); setRetry(retry + 1); }}>Thử lại</button></> :
      personal && !decks ? "Đang tải bộ thẻ…" : personal && !decks?.length ? <Link to="/vocabulary">Tạo bộ thẻ đầu tiên →</Link> :
      choice && !source ? "Đang tải từ…" : source && !source.cards.length ? <Link to={'/vocabulary?deck=' + choice}>Thêm thẻ có Pinyin để chơi →</Link> :
      source ? source.cards.length + " thiên thạch từ vựng · 3 mạng khiên năng lượng" : "Chọn một bộ thẻ để chơi."}</div>
    <button className="flight-start" disabled={!source?.cards.length || Boolean(error)} onClick={() => { if (sound.enabled) sound.unlock(); setPlaying(true); }}>Bắt đầu chuyến bay →</button>
  </section>;
}

const fallTime = 12000;
type Run = { index: number; lives: number; hits: number; elapsed: number; typed: number; paused: boolean; note: string };
type Action = { type: "tick"; delta: number } | { type: "letter"; letter: string; index: number } | { type: "pause"; paused: boolean };
const initial: Run = { index: 0, lives: 3, hits: 0, elapsed: 0, typed: 0, paused: false, note: "" };
type FlightProps = { source: Source; back: () => void; sound: ReturnType<typeof useFlightSound> };

function Flight(props: FlightProps) {
  const [attempt, setAttempt] = useState(0);
  return <FlightRun key={attempt} {...props} replay={() => setAttempt(attempt + 1)} />;
}

function FlightRun({ source, back, replay, sound }: FlightProps & { replay: () => void }) {
  const [words] = useState(() => shuffle(source.cards));
  const [state, dispatch] = useReducer((s: Run, a: Action): Run => {
    if (!s.lives || s.index >= words.length) return s;
    if (a.type === "pause") return { ...s, paused: a.paused };
    if (s.paused) return s;
    if (a.type === "letter") {
      if (a.index !== s.index) return s;
      const target = letters(words[s.index].pinyin);
      if (a.letter !== target[s.typed]) return { ...s, note: "Sai chữ Pinyin, ngắm bắn lại nhé!" };
      if (s.typed + 1 < target.length) return { ...s, typed: s.typed + 1, note: "" };
      return { ...s, hits: s.hits + 1, index: s.index + 1, elapsed: 0, typed: 0, note: "💥 Bắn nổ thiên thạch " + words[s.index].hanzi + " (+100 điểm)!" };
    }
    const elapsed = s.elapsed + a.delta;
    if (elapsed < fallTime) return { ...s, elapsed };
    return { ...s, index: s.index + 1, lives: s.lives - 1, elapsed: 0, typed: 0, note: "⚠️ Thiên thạch " + words[s.index].hanzi + " (" + words[s.index].pinyin + ") chạm trạm: -1 máu!" };
  }, initial);

  const done = !state.lives || state.index >= words.length;
  const [hint, setHint] = useState(true);
  const [firing, setFiring] = useState(false);
  const [blasts, setBlasts] = useState<BlastFX[]>([]);
  const [damageFlash, setDamageFlash] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const lastScore = useRef({ hits: 0, lives: 3, index: 0, lastX: 50, lastY: 30 });
  const playSound = sound.play;

  const currentXPercent = 20 + ((state.index * 31) % 60);
  const currentYPercent = Math.min(88, (state.elapsed / fallTime) * 88);

  useEffect(() => {
    lastScore.current.lastX = currentXPercent;
    lastScore.current.lastY = currentYPercent;
  }, [currentXPercent, currentYPercent]);

  useEffect(() => {
    const prev = lastScore.current;
    if (state.hits > prev.hits) {
      playSound("hit");
      void rewardUserActivity("game", 10, "Bắn nổ thiên thạch từ vựng");
      const destroyedWord = words[prev.index] || words[0];
      const fxId = Date.now() + Math.random();
      setBlasts(list => [
        ...list,
        {
          id: fxId,
          xPercent: prev.lastX,
          yPercent: Math.max(14, prev.lastY),
          hanzi: destroyedWord?.hanzi || "",
          pinyin: destroyedWord?.pinyin || "",
          kind: "explosion",
        },
      ]);
      window.setTimeout(() => {
        setBlasts(list => list.filter(item => item.id !== fxId));
      }, 850);
    }

    if (state.lives < prev.lives) {
      playSound("miss");
      setDamageFlash(true);
      const missedWord = words[prev.index] || words[0];
      const fxId = Date.now() + Math.random();
      setBlasts(list => [
        ...list,
        {
          id: fxId,
          xPercent: prev.lastX,
          yPercent: 86,
          hanzi: missedWord?.hanzi || "",
          pinyin: missedWord?.pinyin || "",
          kind: "crash",
        },
      ]);
      window.setTimeout(() => setDamageFlash(false), 520);
      window.setTimeout(() => {
        setBlasts(list => list.filter(item => item.id !== fxId));
      }, 950);
    }

    lastScore.current = {
      hits: state.hits,
      lives: state.lives,
      index: state.index,
      lastX: currentXPercent,
      lastY: currentYPercent,
    };
  }, [state.hits, state.lives, state.index, playSound, words, currentXPercent, currentYPercent]);

  function fire(text: string) {
    if (done || state.paused || !sky.current) return;
    sound.unlock();
    const ship = sky.current.querySelector(".flight-ship")?.getBoundingClientRect();
    const target = sky.current.querySelector(".flight-meteor")?.getBoundingClientRect();
    if (!ship || !target) return;
    const area = sky.current.getBoundingClientRect();
    const x = ship.left + ship.width / 2;
    const y = ship.top + 14;
    setFiring(true);
    window.setTimeout(() => setFiring(false), 160);

    for (const letter of letters(text)) {
      dispatch({ type: "letter", letter, index: state.index });
      playSound("shot");

      // Single laser bolt from center nose cannon
      const bolt = document.createElement("i");
      bolt.className = "flight-bolt center-bolt";
      bolt.setAttribute("aria-hidden", "true");
      bolt.style.left = (x - area.left) + "px";
      bolt.style.top = (y - area.top) + "px";
      sky.current.appendChild(bolt);
      const dx = target.left + target.width / 2 - x;
      const dy = target.top + target.height / 2 - y;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
      const flight = bolt.animate(
        [
          { transform: `translate(-50%, -50%) rotate(${angle}deg) scale(1)`, opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${angle}deg) scale(1.25)`, opacity: 0.35 },
        ],
        { duration: 175, easing: "cubic-bezier(0.2, 0.8, 0.4, 1)" }
      );
      flight.onfinish = () => bolt.remove();
    }
  }

  useEffect(() => {
    if (done || state.paused) return;
    input.current?.focus({ preventScroll: true });
    let last = performance.now();
    const clock = window.setInterval(() => {
      const now = performance.now();
      dispatch({ type: "tick", delta: now - last });
      last = now;
    }, 50);
    const visibility = () => { if (document.hidden) dispatch({ type: "pause", paused: true }); };
    document.addEventListener("visibilitychange", visibility);
    return () => { clearInterval(clock); document.removeEventListener("visibilitychange", visibility); };
  }, [done, state.paused, state.index]);

  const word = words[state.index];
  const shipTilt = word ? Math.max(-18, Math.min(18, (currentXPercent - 50) * 0.45)) : 0;
  const totalLetters = word ? letters(word.pinyin).length : 1;
  const damageRatio = word ? state.typed / Math.max(1, totalLetters) : 0;

  return (
    <section className="flight-play">
      <button className="flight-back" onClick={back}>← Chọn bộ thẻ</button>
      <h1>Phi thuyền không gian</h1>
      <div
        className={`flight-sky ${damageFlash ? "is-damaged" : ""}`}
        ref={sky}
        onClick={e => { if (!(e.target as Element).closest("button")) input.current?.focus(); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !letters(e.key)) return;
          e.preventDefault();
          if (!e.repeat) fire(e.key);
        }}
      >
        {/* Top Space HUD */}
        <div className="flight-hud">
          <div className="hud-score">
            <span className="hud-label">ĐIỂM SỐ</span>
            <strong>{state.hits * 100}</strong>
          </div>
          <div className="hud-stage">
            <span>🚀 {source.name}</span>
            <b>{Math.min(state.index + 1, words.length)} / {words.length}</b>
          </div>
          <div className="hud-lives" aria-label={state.lives + " mạng"}>
            {[0, 1, 2].map(i => (
              <span key={i} className={`hud-heart ${i < state.lives ? "is-alive" : "is-lost"}`}>
                ♥
              </span>
            ))}
          </div>
        </div>

        {/* explosion & crash effects layer */}
        {blasts.map(fx => (
          <div
            key={fx.id}
            className={`flight-blast ${fx.kind === "crash" ? "is-crash" : "is-explosion"}`}
            style={{ left: `${fx.xPercent}%`, top: `${fx.yPercent}%` }}
            aria-hidden="true"
          >
            <div className="blast-core" />
            <div className="blast-ring" />
            <div className="blast-sparks">
              <i /><i /><i /><i /><i /><i /><i /><i />
            </div>
            <span className="blast-score">
              {fx.kind === "explosion" ? `+100 · ${fx.hanzi}` : `-1 ♥ · ${fx.hanzi}`}
            </span>
          </div>
        ))}

        {done ? (
          <div className="flight-overlay">
            <h2>{state.lives ? "🏆 Hoàn thành nhiệm vụ vũ trụ!" : "💥 Phi thuyền đã hết khiên năng lượng!"}</h2>
            <p>Bắn hạ {state.hits}/{state.index} thiên thạch · Tổng điểm: <strong>{state.hits * 100}</strong></p>
            <p>{state.note}</p>
            <div className="flight-overlay-actions">
              <button onClick={replay}>Chơi lại ngay</button>
              <button onClick={back}>Đổi bộ thẻ</button>
            </div>
          </div>
        ) : (
          <>
            <div className="flight-tools">
              {word && (
                <button
                  type="button"
                  onClick={() => speakChineseAudio(word.hanzi, { rate: 0.88 })}
                  title="Nghe phát âm tiếng Trung"
                >
                  🔊 Nghe
                </button>
              )}
              <button onClick={() => dispatch({ type: "pause", paused: !state.paused })}>
                {state.paused ? "▶ Tiếp tục" : "⏸ Tạm dừng"}
              </button>
              <button aria-pressed={hint} onClick={() => setHint(!hint)}>
                {hint ? "👁 Ẩn Pinyin" : "👁 Hiện Pinyin"}
              </button>
              <GameVolumeControl theme="dark" onUnlock={sound.unlock} />
            </div>

            {state.paused ? (
              <div className="flight-overlay">
                <h2>⏸ Đã tạm dừng chuyến bay</h2>
                <button onClick={() => dispatch({ type: "pause", paused: false })}>Tiếp tục chiến đấu</button>
              </div>
            ) : (
              <div className="flight-path">
                {/* Falling Fiery Meteor Word */}
                <div
                  className={`flight-word flight-meteor ${state.typed > 0 ? "is-hit-partial" : ""}`}
                  style={{
                    top: `${currentYPercent}%`,
                    left: `${currentXPercent}%`,
                    ["--meteor-damage" as string]: damageRatio,
                  }}
                >
                  {/* Fiery Comet Tail streaming behind the meteor */}
                  <div className="meteor-tail" aria-hidden="true">
                    <span className="tail-flame outer" />
                    <span className="tail-flame inner" />
                    <span className="tail-ember e1" />
                    <span className="tail-ember e2" />
                    <span className="tail-ember e3" />
                  </div>

                  {/* Glowing Asteroid Crater Body */}
                  <div className="meteor-rock">
                    <span className="meteor-crater c1" aria-hidden="true" />
                    <span className="meteor-crater c2" aria-hidden="true" />
                    <span className="meteor-target-reticle" aria-hidden="true" />

                    <strong lang="zh">{word.hanzi}</strong>
                    {hint && <span className="meteor-pinyin">{word.pinyin}</span>}
                    <div className="flight-letters">
                      <b>{letters(word.pinyin).slice(0, state.typed)}</b>
                      {hint
                        ? letters(word.pinyin).slice(state.typed)
                        : "•".repeat(letters(word.pinyin).length - state.typed)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Futuristic Koala Space Fighter */}
            <StarFighterShip firing={firing} tilting={shipTilt} />
          </>
        )}
      </div>

      {!done && (
        <div className="flight-mobile-dock">
          <input
            ref={input}
            className="flight-keyboard"
            type="text"
            inputMode="text"
            enterKeyHint="send"
            placeholder="⌨️ Chạm gõ chữ Pinyin để bắn thiên thạch..."
            aria-label="Gõ Pinyin trực tiếp để bắn"
            disabled={state.paused}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !letters(e.key)) return;
              e.preventDefault();
              if (!e.repeat) fire(e.key);
            }}
            onCompositionEnd={e => { fire(e.currentTarget.value); e.currentTarget.value = ""; }}
            onInput={e => { if (!(e.nativeEvent as InputEvent).isComposing) { fire(e.currentTarget.value); e.currentTarget.value = ""; } }}
          />
          {word && (
            <button
              type="button"
              className="flight-dock-speak"
              onClick={() => speakChineseAudio(word.hanzi, { rate: 0.88 })}
              aria-label="Nghe phát âm"
            >
              🔊
            </button>
          )}
        </div>
      )}

      {!done && <p className="flight-help-tip">Gõ từng chữ cái Pinyin để phi thuyền khóa mục tiêu và bắn nổ thiên thạch chữ Hán trước khi chạm đáy.</p>}
      <p role="status" className="flight-status-note">{state.note}</p>
    </section>
  );
}
