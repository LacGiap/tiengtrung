import { useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import "./TeacherDraftVisualEditor.css";

/** The same vetted draft shape accepted by the existing V2 PUT API.
 * Only the UI changes in V3; no lesson tables or publication state are written.
 */
type VocabularyCategory = "vocabulary" | "proper_noun" | "supplement";
type Vocabulary = { category?: VocabularyCategory; hanzi: string | null; pinyin: string | null; meaning_vi: string | null };
type DialogueLine = { speaker: string | null; hanzi: string | null; pinyin: string | null; meaning_vi: string | null };
type Dialogue = { title: string | null; lines: DialogueLine[] };
type Grammar = { title: string | null; structure: string | null; explanation_vi: string | null };
type Exercise = { question: string | null; answer: string | null };
type Page = {
  pdf_page: number;
  vocabularies: Vocabulary[];
  dialogues: Dialogue[];
  grammar_points: Grammar[];
  exercises: Exercise[];
  other_text: string[];
  warnings: string[];
};
type Content = { pages: Page[] };

type Props = {
  json: string;
  onChange: (json: string) => void;
  selectedPdfPage: number;
  onSelectPdfPage: (page: number) => void;
  previewUrl: string | null;
  disabled: boolean;
};

type TextFieldProps = {
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
  multi?: boolean;
  warning?: string;
};

function TextField({ label, value, onChange, maxLength, placeholder, multi, warning }: TextFieldProps) {
  const common = { value: value ?? "", maxLength, placeholder, onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value) };
  return (
    <label className="teacher-draft-field">
      <span>{label}</span>
      {multi ? <textarea {...common} rows={2} /> : <input {...common} type="text" />}
      {warning && <small className="teacher-draft-field-warning">{warning}</small>}
    </label>
  );
}

function needsHanziCheck(value: string | null): boolean {
  return Boolean(value?.trim() && !/[\u3400-\u9FFF\uF900-\uFAFF]/u.test(value));
}

function needsPinyinCheck(value: string | null): boolean {
  return Boolean(value?.trim() && /[\u3400-\u9FFF\uF900-\uFAFF]/u.test(value));
}

function isContent(value: unknown): value is Content {
  if (!value || typeof value !== "object" || Array.isArray(value) || !("pages" in value)) return false;
  const pages = (value as { pages: unknown }).pages;
  return Array.isArray(pages) && pages.every((p) =>
    p && typeof p === "object" &&
    typeof p.pdf_page === "number" &&
    Array.isArray(p.vocabularies) && Array.isArray(p.dialogues) &&
    Array.isArray(p.grammar_points) && Array.isArray(p.exercises) &&
    Array.isArray(p.other_text) && Array.isArray(p.warnings),
  );
}

export default function TeacherDraftVisualEditor({ json, onChange, selectedPdfPage, onSelectPdfPage, previewUrl, disabled }: Props) {
  const parsed = useMemo(() => {
    try {
      const value: unknown = JSON.parse(json);
      return isContent(value) ? value : null;
    } catch { return null; }
  }, [json]);
  const [zoom, setZoom] = useState(100);

  if (!parsed) {
    return <p role="alert" className="teacher-draft-invalid">Dữ liệu JSON đang không hợp lệ hoặc thiếu các phần bắt buộc. Hãy khôi phục cấu trúc trong mục JSON nâng cao trước khi sửa bằng biểu mẫu.</p>;
  }

  const foundPageIndex = parsed.pages.findIndex((item) => item.pdf_page === selectedPdfPage);
  const pageIndex = Math.max(0, foundPageIndex);
  const page = parsed.pages[pageIndex];
  if (!page) return <p className="teacher-draft-invalid">Bản nháp không có trang nguồn để chỉnh sửa.</p>;

  const update = (mutate: (next: Content) => void) => {
    if (disabled) return;
    // Clone before mutation: never mutate saved draft or source JSON in-place.
    const next: Content = JSON.parse(JSON.stringify(parsed)) as Content;
    mutate(next);
    onChange(JSON.stringify(next, null, 2));
  };
  const setText = (text: string) => text === "" ? null : text;
  const remove = (what: string, mutate: (next: Content) => void) => {
    if (!window.confirm(`Xóa ${what} khỏi bản nháp? Thao tác chỉ có hiệu lực sau khi cậu bấm Lưu.`)) return;
    update(mutate);
  };
  const move = (list: "vocabularies" | "dialogues" | "grammar_points" | "exercises", from: number, to: number) => {
    update((next) => {
      const arr = next.pages[pageIndex][list] as Array<Vocabulary | Dialogue | Grammar | Exercise>;
      if (to < 0 || to >= arr.length) return;
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
    });
  };

  return (
    <div className="teacher-draft-root">
      <div className="teacher-draft-banner">
        <strong>Chỉnh sửa bản nháp bằng biểu mẫu</strong>
        <span>Đối chiếu với ảnh trang PDF bên phải. Mọi thay đổi chỉ được lưu khi nhấn <b>Lưu bản nháp</b>, không tự xuất bản.</span>
      </div>
      <div className="teacher-draft-page-tabs" role="group" aria-label="Chọn trang trong bản nháp">
        {parsed.pages.map((p) => (
          <button type="button" key={p.pdf_page} className={page.pdf_page === p.pdf_page ? "active" : ""} onClick={() => onSelectPdfPage(p.pdf_page)}>
            Trang PDF {p.pdf_page}
          </button>
        ))}
      </div>
      <div className="teacher-draft-workspace">
        <div className="teacher-draft-form">
          <h3>Trang PDF {page.pdf_page} – Dữ liệu cần kiểm tra</h3>
          {page.warnings.length > 0 && (
            <div className="teacher-draft-notes" role="note">
              <strong>Gemini lưu ý:</strong>
              <ul>{page.warnings.map((note, i) => <li key={i}>{note}</li>)}</ul>
            </div>
          )}

          <section className="teacher-draft-section" aria-label="Chỉnh sửa từ vựng">
            <div className="teacher-draft-section-head"><h4>Từ vựng ({page.vocabularies.length})</h4><button type="button" disabled={disabled || page.vocabularies.length >= 100} onClick={() => update((next) => next.pages[pageIndex].vocabularies.push({category:"vocabulary",hanzi:null,pinyin:null,meaning_vi:null}))}>+ Thêm từ</button></div>
            {page.vocabularies.length === 0 && <p className="teacher-draft-empty">Không có mục từ vựng. Có thể thêm thủ công nếu trang sách có.</p>}
            {page.vocabularies.map((word, i) => (
              <div className="teacher-draft-item" key={`v-${page.pdf_page}-${i}`}>
                <div className="teacher-draft-item-head"><b>Từ {i + 1}</b><div className="teacher-draft-item-tools"><button type="button" disabled={disabled || i === 0} onClick={() => move("vocabularies", i, i - 1)} title="Lên">↑</button><button type="button" disabled={disabled || i === page.vocabularies.length - 1} onClick={() => move("vocabularies", i, i + 1)} title="Xuống">↓</button><button type="button" className="remove" disabled={disabled} onClick={() => remove(`từ ${i + 1}`, next => next.pages[pageIndex].vocabularies.splice(i, 1))}>Xóa</button></div></div>
                <label className="teacher-draft-category-label">
                  <span>Loại mục theo giáo trình (Teacher chọn sau khi xem PDF)</span>
                  <select
                    value={word.category ?? "vocabulary"}
                    disabled={disabled}
                    onChange={(e) => update(next => { next.pages[pageIndex].vocabularies[i].category = e.target.value as VocabularyCategory; })}
                  >
                    <option value="vocabulary">Từ mới chính thức – 生词</option>
                    <option value="proper_noun">Danh từ riêng – 专有名词</option>
                    <option value="supplement">Nội dung bổ trợ – không nhập vào bài chính thức</option>
                  </select>
                </label>
                {word.category === "proper_noun" && <p className="teacher-draft-category-hint">Sẽ lưu ở danh mục danh từ riêng, không tăng số từ mới HSK của bài.</p>}
                {word.category === "supplement" && <p className="teacher-draft-category-hint">Sẽ chỉ giữ trong bản nháp, không được nhập chính thức qua V4.1.</p>}
                <div className="teacher-draft-fields">
                  <TextField label="Chữ Hán" value={word.hanzi} maxLength={300} onChange={s => update(next => {next.pages[pageIndex].vocabularies[i].hanzi = setText(s);})} warning={needsHanziCheck(word.hanzi) ? "Chưa thấy chữ Hán; có thể AI đã đưa Pinyin vào nhầm ô." : undefined}/>
                  <TextField label="Pinyin" value={word.pinyin} maxLength={500} onChange={s => update(next => {next.pages[pageIndex].vocabularies[i].pinyin = setText(s);})} warning={needsPinyinCheck(word.pinyin) ? "Có chữ Hán trong ô Pinyin, hãy kiểm tra." : undefined}/>
                  <TextField label="Nghĩa tiếng Việt (theo sách)" value={word.meaning_vi} maxLength={1000} onChange={s => update(next => {next.pages[pageIndex].vocabularies[i].meaning_vi = setText(s);})}/>
                </div>
              </div>
            ))}
          </section>

          <section className="teacher-draft-section" aria-label="Chỉnh sửa hội thoại">
            <div className="teacher-draft-section-head"><h4>Hội thoại ({page.dialogues.length})</h4><button type="button" disabled={disabled || page.dialogues.length >= 30} onClick={() => update(next => next.pages[pageIndex].dialogues.push({title:null,lines:[]}))}>+ Thêm đoạn</button></div>
            {page.dialogues.length === 0 && <p className="teacher-draft-empty">Không có đoạn hội thoại được nhận diện.</p>}
            {page.dialogues.map((dialogue, di) => (
              <div className="teacher-draft-item teacher-draft-dialogue" key={`d-${page.pdf_page}-${di}`}>
                <div className="teacher-draft-item-head"><b>Đoạn hội thoại {di + 1}</b><div className="teacher-draft-item-tools"><button type="button" disabled={disabled || di === 0} onClick={() => move("dialogues", di, di - 1)}>↑</button><button type="button" disabled={disabled || di === page.dialogues.length - 1} onClick={() => move("dialogues", di, di + 1)}>↓</button><button type="button" className="remove" disabled={disabled} onClick={() => remove(`đoạn hội thoại ${di + 1}`, next => next.pages[pageIndex].dialogues.splice(di,1))}>Xóa đoạn</button></div></div>
                <TextField label="Tên đoạn / bài khóa" value={dialogue.title} maxLength={400} onChange={s => update(next => {next.pages[pageIndex].dialogues[di].title = setText(s);})}/>
                <div className="teacher-draft-lines">
                  {dialogue.lines.map((line, li) => (
                    <div className="teacher-draft-line" key={`l-${page.pdf_page}-${di}-${li}`}>
                      <div className="teacher-draft-item-head"><b>Câu {li + 1}</b><div className="teacher-draft-item-tools"><button type="button" disabled={disabled || li===0} onClick={() => update(next => {const arr=next.pages[pageIndex].dialogues[di].lines; const [item]=arr.splice(li,1);arr.splice(li-1,0,item);})}>↑</button><button type="button" disabled={disabled || li===dialogue.lines.length-1} onClick={() => update(next => {const arr=next.pages[pageIndex].dialogues[di].lines; const [item]=arr.splice(li,1);arr.splice(li+1,0,item);})}>↓</button><button type="button" className="remove" disabled={disabled} onClick={() => remove(`câu ${li+1}`, next => next.pages[pageIndex].dialogues[di].lines.splice(li,1))}>Xóa câu</button></div></div>
                      <div className="teacher-draft-fields">
                        <TextField label="Người nói" value={line.speaker} maxLength={200} placeholder="Ví dụ: 王一飞" onChange={s=>update(next=>{next.pages[pageIndex].dialogues[di].lines[li].speaker=setText(s);})}/>
                        <TextField label="Chữ Hán" value={line.hanzi} maxLength={1500} multi onChange={s=>update(next=>{next.pages[pageIndex].dialogues[di].lines[li].hanzi=setText(s);})} warning={needsHanziCheck(line.hanzi) ? "Câu chưa có chữ Hán; AI có thể đã chép nhầm Pinyin vào đây." : undefined}/>
                        <TextField label="Pinyin" value={line.pinyin} maxLength={2000} multi onChange={s=>update(next=>{next.pages[pageIndex].dialogues[di].lines[li].pinyin=setText(s);})} warning={needsPinyinCheck(line.pinyin) ? "Có chữ Hán trong ô Pinyin, hãy kiểm tra." : undefined}/>
                        <TextField label="Nghĩa tiếng Việt (theo sách)" value={line.meaning_vi} maxLength={2500} multi onChange={s=>update(next=>{next.pages[pageIndex].dialogues[di].lines[li].meaning_vi=setText(s);})}/>
                      </div>
                    </div>
                  ))}
                </div>
                <button type="button" className="teacher-draft-add-line" disabled={disabled || dialogue.lines.length>=60} onClick={() => update(next=>next.pages[pageIndex].dialogues[di].lines.push({speaker:null,hanzi:null,pinyin:null,meaning_vi:null}))}>+ Thêm câu hội thoại</button>
              </div>
            ))}
          </section>

          <section className="teacher-draft-section" aria-label="Chỉnh sửa ngữ pháp">
            <div className="teacher-draft-section-head"><h4>Ngữ pháp ({page.grammar_points.length})</h4><button type="button" disabled={disabled || page.grammar_points.length>=50} onClick={() => update(next=>next.pages[pageIndex].grammar_points.push({title:null,structure:null,explanation_vi:null}))}>+ Thêm mục</button></div>
            {page.grammar_points.length===0 && <p className="teacher-draft-empty">Trang này chưa có mục ngữ pháp được nhận diện.</p>}
            {page.grammar_points.map((item, i) => (
              <div className="teacher-draft-item" key={`g-${page.pdf_page}-${i}`}>
                <div className="teacher-draft-item-head"><b>Ngữ pháp {i+1}</b><button type="button" className="remove" disabled={disabled} onClick={()=>remove(`mục ngữ pháp ${i+1}`,next=>next.pages[pageIndex].grammar_points.splice(i,1))}>Xóa</button></div>
                <TextField label="Tiêu đề" value={item.title} maxLength={400} onChange={s=>update(next=>{next.pages[pageIndex].grammar_points[i].title=setText(s);})}/>
                <TextField label="Cấu trúc" value={item.structure} maxLength={1000} onChange={s=>update(next=>{next.pages[pageIndex].grammar_points[i].structure=setText(s);})}/>
                <TextField label="Giải thích tiếng Việt (chỉ khi sách có)" value={item.explanation_vi} maxLength={2500} multi onChange={s=>update(next=>{next.pages[pageIndex].grammar_points[i].explanation_vi=setText(s);})}/>
              </div>
            ))}
          </section>

          <section className="teacher-draft-section" aria-label="Chỉnh sửa bài tập">
            <div className="teacher-draft-section-head"><h4>Bài tập ({page.exercises.length})</h4><button type="button" disabled={disabled || page.exercises.length>=80} onClick={()=>update(next=>next.pages[pageIndex].exercises.push({question:null,answer:null}))}>+ Thêm bài tập</button></div>
            {page.exercises.length===0 && <p className="teacher-draft-empty">Trang này chưa có bài tập được nhận diện.</p>}
            {page.exercises.map((item,i)=>(
              <div className="teacher-draft-item" key={`e-${page.pdf_page}-${i}`}>
                <div className="teacher-draft-item-head"><b>Bài tập {i+1}</b><button type="button" className="remove" disabled={disabled} onClick={()=>remove(`bài tập ${i+1}`,next=>next.pages[pageIndex].exercises.splice(i,1))}>Xóa</button></div>
                <TextField label="Câu hỏi / yêu cầu" value={item.question} maxLength={2500} multi onChange={s=>update(next=>{next.pages[pageIndex].exercises[i].question=setText(s);})}/>
                <TextField label="Đáp án (chỉ nhập nếu có trong sách)" value={item.answer} maxLength={1500} multi onChange={s=>update(next=>{next.pages[pageIndex].exercises[i].answer=setText(s);})}/>
              </div>
            ))}
          </section>

          {page.other_text.length>0 && (
            <details className="teacher-draft-other">
              <summary>Văn bản khác AI nhận diện ({page.other_text.length} dòng) – để đối chiếu, không tự động đưa vào bài học</summary>
              <ul>{page.other_text.map((t,i)=><li key={i}>{t}</li>)}</ul>
            </details>
          )}
        </div>

        <aside className="teacher-draft-source" aria-label="Ảnh PDF gốc để đối chiếu">
          <div className="teacher-draft-source-top">
            <div><strong>Ảnh trang PDF {page.pdf_page}</strong><small>Đối chiếu Hán tự, dấu Pinyin và bản dịch</small></div>
            <label>Phóng to
              <select value={zoom} onChange={(e: ChangeEvent<HTMLSelectElement>)=>setZoom(Number(e.target.value))}>
                <option value={100}>100%</option><option value={135}>135%</option><option value={175}>175%</option><option value={225}>225%</option>
              </select>
            </label>
          </div>
          <div className="teacher-draft-source-scroll">
            {foundPageIndex >= 0 && previewUrl ? <img src={previewUrl} style={{width:`${zoom}%`}} alt={`Trang PDF gốc số ${page.pdf_page}`} /> : <span>{foundPageIndex < 0 ? "Chọn một trang của bản nháp ở trên để xem đúng ảnh nguồn." : "Đang tải ảnh trang PDF..."}</span>}
          </div>
          {foundPageIndex >= 0 && previewUrl && <a href={previewUrl} target="_blank" rel="noreferrer">Mở ảnh trang này ở tab riêng</a>}
          <p>Chỉ có Teacher chỉnh sửa <b>bản nháp</b>. Hán tự/Pinyin/tiếng Việt do AI nhận diện cần kiểm tra kỹ trước khi xuất bản ở giai đoạn sau.</p>
        </aside>
      </div>
    </div>
  );
}
