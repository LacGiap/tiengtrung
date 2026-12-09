import { useState } from "react";
import TypingArena from "./TypingArena";
import MythicSpearArena from "./MythicSpearArena";
import MilkTeaShopArena from "./MilkTeaShopArena";
import DuckShootingArena from "./DuckShootingArena";
import VocabHunterArena from "./VocabHunterArena";

import { useSearchParams } from "react-router-dom";
import StudentAppLayout from "../components/StudentAppLayout";
import GameVolumeControl from "../components/GameVolumeControl";
import { games, makeRounds, plainPinyin, shuffle, words, type Game, type Round } from "./gameDeck";
import { rewardUserActivity } from "../utils/koalaSkins";
import "./GamesPage.css";

type Finish = (summary: string) => void;

function Question({ game, round, last, onNext }: {
  game: Game; round: Round; last: boolean; onNext: (correct: boolean) => void;
}) {
  const [input, setInput] = useState("");
  const [pieces, setPieces] = useState<string[]>([]);
  const [correct, setCorrect] = useState<boolean | null>(null);
  const locked = correct !== null;
  const check = (answer: string) => {
    setCorrect(game.id === "typing" ? plainPinyin(answer) === plainPinyin(round.answer) : answer === round.answer);
  };
  return <>
    <h2 className="arc-question">{round.prompt}</h2>
    {game.id === "typing" ? <form onSubmit={e => { e.preventDefault(); if (input.trim() && !locked) check(input); }}>
      <label htmlFor="arc-pinyin">Gõ Pinyin của từ này</label>
      <input id="arc-pinyin" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} value={input} disabled={locked}
        placeholder="Nhập cách đọc…" onChange={e => setInput(e.target.value)} />
      {!locked && <button className="arc-primary" disabled={!input.trim()}>Kiểm tra</button>}
    </form> : game.id === "order" ? <>
      <p>Chọn các từ theo thứ tự. Chạm lại vào từ đã xếp để lấy ra.</p>
      <div className="arc-answer" aria-label="Câu đã xếp">{pieces.map(piece =>
        <button key={piece} disabled={locked} onClick={() => setPieces(pieces.filter(p => p !== piece))}>{piece}</button>)}</div>
      <div className="arc-pieces">{round.options.map(piece => <button key={piece} disabled={locked || pieces.includes(piece)}
        onClick={() => setPieces([...pieces, piece])}>{piece}</button>)}</div>
      {!locked && <button className="arc-primary" disabled={pieces.length !== round.options.length} onClick={() => check(pieces.join(""))}>Kiểm tra</button>}
    </> : <>
      <p>{game.id === "tones" ? "Chọn thanh điệu của chữ này." : "Chọn nghĩa tiếng Việt."}</p>
      <div className="arc-options">{round.options.map(option => <button key={option} disabled={locked}
        aria-pressed={input === option} onClick={() => { setInput(option); check(option); }}>{option}</button>)}</div>
    </>}
    {locked && <div className="arc-feedback" role="status">
      <strong>{correct ? "✓ Chính xác!" : "Đáp án đúng"}</strong><span>{round.note}</span>
      <button className="arc-primary" autoFocus onClick={() => onNext(correct)}>{last ? "Xem kết quả" : "Câu tiếp theo"} →</button>
    </div>}
  </>;
}
function Quiz({ game, finish }: { game: Game; finish: Finish }) {
  const [rounds] = useState(() => makeRounds(game.id));
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const last = index === rounds.length - 1;
  function next(correct: boolean) {
    const total = score + Number(correct);
    if (last) finish(`Bạn trả lời đúng ${total}/${rounds.length} câu.`);
    else { setScore(total); setIndex(index + 1); }
  }
  return <><div className="arc-meter"><span>Câu {index + 1} / {rounds.length}</span><progress value={index + 1} max={rounds.length} /></div>
    <Question key={index} game={game} round={rounds[index]} last={last} onNext={next} /></>;
}
function Pairs({ finish }: { finish: Finish }) {
  const [left] = useState(() => shuffle(words).slice(0, 4));
  const [right] = useState(() => shuffle(left));
  const [selected, setSelected] = useState("");
  const [matched, setMatched] = useState<string[]>([]);
  const [tries, setTries] = useState(0);
  const [feedback, setFeedback] = useState("");
  function pair(han: string) {
    const attempts = tries + 1;
    setTries(attempts);
    if (han !== selected) { setFeedback("Chưa khớp. Thử một nghĩa khác nhé."); return; }
    setMatched([...matched, han]);
    setSelected("");
    setFeedback("✓ Ghép đúng! Chọn chữ tiếp theo.");
    if (matched.length + 1 === left.length) finish(`Bạn ghép đủ 4 cặp sau ${attempts} lượt thử.`);
  }
  return <><div className="arc-meter"><span>{matched.length} / 4 cặp</span><progress value={matched.length} max={4} /></div>
    <h2>Chữ nào, nghĩa ấy?</h2><p>Chọn chữ Hán bên trái rồi chọn nghĩa bên phải.</p>
    <div className="arc-pairs"><div>{left.map(w => <button key={w.han} disabled={matched.includes(w.han)} aria-pressed={w.han === selected}
      onClick={() => { setSelected(w.han); setFeedback(""); }}>{w.han}</button>)}</div>
      <div>{right.map(w => <button key={w.han} disabled={!selected || matched.includes(w.han)} onClick={() => pair(w.han)}>{w.vi}</button>)}</div></div>
    <p role="status">{feedback}</p></>;
}
export default function GamesPage() {
  const [params, setParams] = useSearchParams();
  const playing = games.find(g => g.id === params.get("play"));
  const exit = () => setParams({});
  return <StudentAppLayout><main className="arc-room">
    {playing?.id === "typing" ? <TypingArena key={params.get("deck")} initialDeck={params.get("deck")} exit={exit} /> :
      playing?.id === "duck" ? <DuckShootingArena key={params.get("deck")} initialDeck={params.get("deck")} exit={exit} /> :
      playing?.id === "hunter" ? <VocabHunterArena key={params.get("deck")} initialDeck={params.get("deck")} exit={exit} /> :
      playing?.id === "spear" ? <MythicSpearArena exit={exit} /> :
      playing?.id === "milktea" ? <MilkTeaShopArena exit={exit} /> :
      playing ? <GameSession key={playing.id} game={playing} onExit={exit} /> :
      <section className="flight-lobby">
        <header style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
            <span aria-hidden="true" style={{ border: "1px solid #c26671", padding: "12px 20px", borderRadius: "16px", color: "#ff969c", fontSize: "34px" }}>✦</span>
            <div><h1>Trò chơi</h1><p>Chọn một trò để luyện từ vựng cùng 小语.</p></div>
          </div>
          <GameVolumeControl theme="dark" />
        </header>
        <h2>Trò chơi từ vựng</h2>
        <div className="flight-catalog">{games.map(g => <article key={g.id}>
          <div className={'flight-cover cover-' + g.id}>{g.id !== "typing" && g.id !== "milktea" && g.id !== "duck" && g.id !== "hunter" && <b aria-hidden="true">{g.glyph}</b>}<img src={g.image} alt="" /></div>
          <section><h3>{g.title}</h3><p>{g.id === "typing" ? "Gõ Pinyin để bắn hạ chữ Hán trước khi chữ chạm đất." : g.hint}</p>
          <button aria-label={'Chơi ' + g.title} onClick={() => setParams({ play: g.id })}>Chơi ngay →</button></section>
        </article>)}</div>
      </section>}
  </main></StudentAppLayout>;
}

function GameSession({ game, onExit }: { game: Game; onExit: () => void }) {
  const [result, setResult] = useState("");
  const finish = (summary: string) => {
    setResult(summary);
    void rewardUserActivity("game", 35, `Hoàn thành trò chơi ${game.title}`);
  };
  return <section className={`arc-session arc-${game.id}`}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
      <button className="arc-back" onClick={onExit}>← Phòng trò chơi</button>
      <GameVolumeControl />
    </div>
    <div className="arc-table"><header><img src={game.image} alt="" /><div><small>{game.skill}</small><h1>{game.title}</h1></div></header>
      {result ? <div className="arc-result" role="status"><h2>Hoàn thành!</h2><p>{result}</p>
        <button className="arc-primary" autoFocus onClick={() => setResult("")}>Chơi lại</button>
        <button className="arc-link" onClick={onExit}>Chọn trò khác →</button></div> :
        game.id === "pairs" ? <Pairs finish={finish} /> : <Quiz game={game} finish={finish} />}
    </div>
  </section>;
}
