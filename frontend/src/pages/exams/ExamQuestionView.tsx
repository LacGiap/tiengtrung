import { useState } from "react";
import { speakChineseAudio } from "../../utils/chineseTts";
import { isBankKind, isTrueFalse, mediaUrl, optionText, type ExamOption, type ExamQuestion, type SharedBanks } from "./examShared";

type Props = {
  question: ExamQuestion;
  banks: SharedBanks;
  selected?: string | null;
  onSelect?: (label: string) => void;
  flagged?: boolean;
  onToggleFlag?: () => void;
  review?: boolean;
  /** Listening questions without an official MP3 use neural TTS (max 2 plays like the real exam). */
  ttsEnabled?: boolean;
};

const MAX_TTS_PLAYS = 2;

export function SharedBankPanel({ bank, compact }: { bank: ExamOption[]; compact?: boolean }) {
  if (!bank?.length) return null;
  const hasImages = bank.some(b => b.image_url);
  return (
    <div className={`hx-bank ${hasImages ? "is-images" : "is-words"} ${compact ? "is-compact" : ""}`}>
      {bank.map(item => (
        <div key={item.label} className="hx-bank-item">
          <span className="hx-bank-label">{item.label}</span>
          {item.image_url ? (
            <img src={mediaUrl(item.image_url)} alt={item.caption || `Tranh ${item.label}`} loading="lazy" />
          ) : (
            <div className="hx-bank-word">
              {item.pinyin && <small>{item.pinyin}</small>}
              <strong lang="zh">{item.hanzi}</strong>
              {item.meaning_vi && <em>{item.meaning_vi}</em>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function ExamQuestionView({ question: q, banks, selected, onSelect, flagged, onToggleFlag, review, ttsEnabled }: Props) {
  const [plays, setPlays] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const tf = isTrueFalse(q.kind);
  const bankKind = isBankKind(q.kind);
  const bank = (q.bank_key && banks[q.bank_key]) || [];
  const imageOptions = q.kind === "choice_image_3" || q.options.some(o => o.image_url);

  const ttsText = q.tts_listening_text || (review ? q.transcript_hanzi : "") || "";
  const canPlay = Boolean(ttsText) && (review || (ttsEnabled && plays < MAX_TTS_PLAYS));

  const play = () => {
    if (!ttsText || !canPlay) return;
    if (!review) setPlays(p => p + 1);
    speakChineseAudio(ttsText, {
      rate: 0.92,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const optClass = (label: string) => {
    const cls = ["hx-opt"];
    if (selected === label) cls.push("is-selected");
    if (review) {
      if (label === q.correct_answer) cls.push("is-correct");
      else if (label === q.user_answer) cls.push("is-wrong");
    }
    return cls.join(" ");
  };

  const status = review ? (q.user_answer ? (q.is_correct ? "correct" : "wrong") : "skipped") : null;

  return (
    <article id={`q-${q.number}`} className={`hx-question ${status ? `is-${status}` : ""}`}>
      <header className="hx-q-head">
        <button
          type="button"
          className={`hx-q-num ${flagged ? "is-flagged" : ""}`}
          onClick={onToggleFlag}
          disabled={!onToggleFlag}
          title={onToggleFlag ? "Bấm để đánh dấu xem lại" : undefined}
        >
          {q.number}
          {flagged && <span aria-label="Đã đánh dấu">⚑</span>}
        </button>
        <div className="hx-q-head-main">
          {(q.prompt_pinyin || q.prompt_hanzi) && (
            <div className="hx-q-prompt">
              {q.prompt_pinyin && <small>{q.prompt_pinyin}</small>}
              <p lang="zh">{q.prompt_hanzi}</p>
            </div>
          )}
          {!q.prompt_hanzi && tf && q.section === "listening" && <p className="hx-q-hint">Nghe và cho biết bức tranh Đúng hay Sai</p>}
        </div>
        {ttsText && (ttsEnabled || review) && (
          <button type="button" className={`hx-q-listen ${speaking ? "is-playing" : ""}`} onClick={play} disabled={!canPlay}>
            {speaking ? "🔊 Đang đọc…" : review ? "🔊 Nghe lại" : `🔊 Nghe (${MAX_TTS_PLAYS - plays})`}
          </button>
        )}
        {status && (
          <span className={`hx-q-status is-${status}`}>
            {status === "correct" ? "✓ Đúng" : status === "wrong" ? "✗ Sai" : "— Bỏ trống"}
          </span>
        )}
      </header>

      {q.image_url && (
        <div className="hx-q-image">
          <img src={mediaUrl(q.image_url)} alt={`Tranh câu ${q.number}`} loading="lazy" />
        </div>
      )}

      {tf && (
        <div className="hx-opts is-tf" role="radiogroup" aria-label={`Câu ${q.number}`}>
          {q.options.map(o => (
            <button key={o.label} type="button" role="radio" aria-checked={selected === o.label}
              className={optClass(o.label)} disabled={review} onClick={() => onSelect?.(o.label)}>
              <span className="hx-opt-mark">{o.label}</span>
              <span>{optionText(o)}</span>
            </button>
          ))}
        </div>
      )}

      {!tf && imageOptions && (
        <div className="hx-opts is-images" role="radiogroup" aria-label={`Câu ${q.number}`}>
          {q.options.map(o => (
            <button key={o.label} type="button" role="radio" aria-checked={selected === o.label}
              className={optClass(o.label)} disabled={review} onClick={() => onSelect?.(o.label)}>
              {o.image_url && <img src={mediaUrl(o.image_url)} alt={`Phương án ${o.label}`} loading="lazy" />}
              <span className="hx-opt-mark">{o.label}</span>
            </button>
          ))}
        </div>
      )}

      {!tf && !imageOptions && bankKind && (
        <div className="hx-opts is-letters" role="radiogroup" aria-label={`Câu ${q.number}`}>
          {q.options.map(o => {
            const entry = bank.find(b => b.label === o.label);
            return (
              <button key={o.label} type="button" role="radio" aria-checked={selected === o.label}
                className={optClass(o.label)} disabled={review} onClick={() => onSelect?.(o.label)}
                title={entry ? optionText(entry) : undefined}>
                <span className="hx-opt-mark">{o.label}</span>
                {entry && !entry.image_url && <span className="hx-opt-mini" lang="zh">{entry.hanzi}</span>}
              </button>
            );
          })}
        </div>
      )}

      {!tf && !imageOptions && !bankKind && (
        <div className="hx-opts is-text" role="radiogroup" aria-label={`Câu ${q.number}`}>
          {q.options.map(o => (
            <button key={o.label} type="button" role="radio" aria-checked={selected === o.label}
              className={optClass(o.label)} disabled={review} onClick={() => onSelect?.(o.label)}>
              <span className="hx-opt-mark">{o.label}</span>
              <span className="hx-opt-text">
                {o.pinyin && <small>{o.pinyin}</small>}
                <strong lang="zh">{o.hanzi}</strong>
              </span>
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
