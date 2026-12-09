import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import StudentAppLayout from "../components/StudentAppLayout";
import { apiRequest } from "../services/api";
import "./VocabularyPage.css";

type Deck = { id: number; name: string; card_count: number };
const empty = { hanzi: "", meaning_vi: "", pinyin: "", word_type: "", group_name: "", example: "" };
type DictionaryEntry = Omit<typeof empty, "group_name">;
export type PersonalCard = typeof empty & { id: number };
export type PersonalDeck = { id: number; name: string; cards: PersonalCard[] };
const labels = { hanzi: "Chữ Hán", meaning_vi: "Nghĩa tiếng Việt", pinyin: "Pinyin", word_type: "Loại từ", group_name: "Nhóm từ", example: "Câu ví dụ" };
const limits = { hanzi: 120, meaning_vi: 500, pinyin: 300, word_type: 100, group_name: 100, example: 1000 };
const keys = Object.keys(empty) as (keyof typeof empty)[];
const message = (error: unknown) => error instanceof Error ? error.message : "Chưa tải được dữ liệu.";

function Library() {
  const [decks, setDecks] = useState<Deck[]>();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [, navigate] = useSearchParams();
  useEffect(() => {
    let active = true;
    apiRequest("/vocabulary-decks").then(data => active && setDecks(data)).catch(e => active && setError(message(e)));
    return () => { active = false; };
  }, []);
  async function create(e: FormEvent) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true); setError("");
    try {
      const deck = await apiRequest("/vocabulary-decks", { method: "POST", body: JSON.stringify({ name }) });
      navigate({ deck: String(deck.id) });
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <><h1>Từ vựng của tôi</h1>
    <form className="voc-panel voc-create" onSubmit={create}><label>Tên bộ thẻ mới<input placeholder="Ví dụ: Chào hỏi" required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
      <button disabled={busy || !name.trim()}>Tạo bộ thẻ</button></form>
    {error && <p role="alert">{error}</p>}
    <h2>Bộ thẻ của tôi</h2>
    {decks?.length === 0 && <p>Bạn chưa có bộ thẻ. Đặt tên cho bộ đầu tiên ở trên để thêm từ.</p>}
    {!decks && !error && <p>Đang tải bộ thẻ…</p>}
    <div className="voc-grid">{decks?.map(deck => <Link className="voc-panel voc-tile" key={deck.id} to={'?deck=' + deck.id}>
      <strong>{deck.name}</strong><span>{deck.card_count} thẻ →</span></Link>)}</div></>;
}

function WordSearch({ onSelect, disabled }: { onSelect: (entry: DictionaryEntry) => void; disabled: boolean }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DictionaryEntry[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await apiRequest("/vocabulary-decks/dictionary?q=" + encodeURIComponent(query.trim()), { signal: controller.signal });
        if (!controller.signal.aborted) setResults(data);
      } catch (e) { if (!controller.signal.aborted) setError(message(e)); }
    }, 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  return <section className="voc-search">
    <label>Tìm từ vựng<input type="search" placeholder="Chữ Hán, Pinyin hoặc nghĩa tiếng Việt" maxLength={120}
      disabled={disabled} value={query} onChange={e => { setQuery(e.target.value); setResults(undefined); setError(""); }} /></label>
    {query.trim() && <>{error ? <p role="alert">{error}</p> : <p role="status">{results === undefined ? "Đang tìm…" :
      results.length ? "Chọn từ để tạo thẻ" : "Chưa tìm thấy trong kho từ HSK 1–2. Thử cách đọc hoặc nghĩa khác nhé."}</p>}
      <div className="voc-matches">{results?.map(entry => <button type="button" key={JSON.stringify(entry)} disabled={disabled}
        onClick={() => onSelect(entry)}><strong lang="zh">{entry.hanzi}</strong> <em>{entry.pinyin}</em>
        <span>{entry.meaning_vi}</span><small>{entry.word_type}</small></button>)}</div></>}
  </section>;
}

function Editor({ id }: { id: string }) {
  const [deck, setDeck] = useState<PersonalDeck>();
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const path = "/vocabulary-decks/" + encodeURIComponent(id);
  useEffect(() => {
    let active = true;
    apiRequest(path).then(data => active && setDeck(data)).catch(e => active && setError(message(e)));
    return () => { active = false; };
  }, [path]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !deck) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const saved: PersonalCard = await apiRequest(path + "/cards" + (editing ? "/" + editing : ""), {
        method: editing ? "PUT" : "POST", body: JSON.stringify(draft),
      });
      setDeck({ ...deck, cards: editing ? deck.cards.map(c => c.id === editing ? saved : c) : [...deck.cards, saved] });
      setDraft(empty); setEditing(undefined); setStatus("Đã lưu thẻ " + saved.hanzi + ".");
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <><Link to="/vocabulary">← Bộ thẻ của tôi</Link>
    {error && <p role="alert">{error}</p>}
    {!deck && !error && <p>Đang tải thẻ…</p>}
    {deck && <><h1>{deck.name}</h1>
      <section className="voc-panel"><h2>{editing ? "Sửa thẻ" : "Thêm thẻ"}</h2>
        {!editing && !draft.hanzi && <WordSearch disabled={busy} onSelect={entry => { setDraft({ ...empty, ...entry }); setStatus(""); setError(""); }} />}
        {(editing || draft.hanzi) && <form onSubmit={save}>
        {editing ? <>
        <div className="voc-grid">{keys.map(key => <label key={key}>{labels[key]}{["hanzi","meaning_vi"].includes(key) ? " *" : ""}
          <input id={'card-' + key} required={key === "hanzi" || key === "meaning_vi"} list={key === "group_name" ? "voc-groups" : undefined}
            maxLength={limits[key]} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></label>)}</div>
        <datalist id="voc-groups">{[...new Set(deck.cards.map(c => c.group_name).filter(Boolean))].map(g => <option key={g}>{g}</option>)}</datalist>
        </> : <article className="voc-preview"><strong lang="zh">{draft.hanzi}</strong> <em>{draft.pinyin}</em>
          <small>{draft.word_type}</small><p>{draft.meaning_vi}</p><p>{draft.example}</p></article>}
        <button disabled={busy || !draft.hanzi.trim() || !draft.meaning_vi.trim()}>Lưu thẻ</button>
        <button type="button" disabled={busy} onClick={() => { setEditing(undefined); setDraft(empty); }}>{editing ? "Hủy" : "Chọn từ khác"}</button>
        </form>}<p role="status">{status}</p></section>
      <h2>{deck.cards.length} thẻ</h2>
      {deck.cards.some(c => c.pinyin) ? <Link to={'/games?play=typing&deck=' + deck.id}>▶ Luyện gõ Pinyin với bộ này</Link>
        : <p>Thêm thẻ có Pinyin để chơi luyện gõ.</p>}
      <div className="voc-grid">{deck.cards.map(card => <article className="voc-panel" key={card.id}>
        {card.group_name && <small>{card.group_name}</small>}<h2 lang="zh">{card.hanzi}</h2>
        <em>{card.pinyin}</em> <small>{card.word_type}</small><p>{card.meaning_vi}</p>{card.example && <p>{card.example}</p>}
        <button disabled={busy} onClick={() => { setEditing(card.id); setDraft(card); setStatus(""); document.getElementById("card-hanzi")?.focus(); }}>Sửa thẻ</button>
      </article>)}</div></>}
  </>;
}

export default function VocabularyPage() {
  const [params] = useSearchParams();
  const id = params.get("deck");
  return <StudentAppLayout><main className="voc-page">{id ? <Editor key={id} id={id} /> : <Library />}</main></StudentAppLayout>;
}
