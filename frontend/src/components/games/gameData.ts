/* Game data + question builders for the Games lobby.
 * Offline sample vocabulary (basic HSK 1 words) — it is NOT official lesson content,
 * and game scores are only kept in this browser (localStorage), not in the user's account.
 */
export type Word = { hanzi: string; pinyin: string; vi: string };

export const WORDS: Word[] = [
  { hanzi: "你好", pinyin: "nǐ hǎo", vi: "xin chào" },
  { hanzi: "谢谢", pinyin: "xièxie", vi: "cảm ơn" },
  { hanzi: "再见", pinyin: "zàijiàn", vi: "tạm biệt" },
  { hanzi: "对不起", pinyin: "duìbuqǐ", vi: "xin lỗi" },
  { hanzi: "没关系", pinyin: "méi guānxi", vi: "không sao đâu" },
  { hanzi: "老师", pinyin: "lǎoshī", vi: "giáo viên" },
  { hanzi: "学生", pinyin: "xuéshēng", vi: "học sinh" },
  { hanzi: "朋友", pinyin: "péngyou", vi: "bạn bè" },
  { hanzi: "爸爸", pinyin: "bàba", vi: "bố" },
  { hanzi: "妈妈", pinyin: "māma", vi: "mẹ" },
  { hanzi: "我", pinyin: "wǒ", vi: "tôi" },
  { hanzi: "你", pinyin: "nǐ", vi: "bạn" },
  { hanzi: "他", pinyin: "tā", vi: "anh ấy" },
  { hanzi: "学校", pinyin: "xuéxiào", vi: "trường học" },
  { hanzi: "家", pinyin: "jiā", vi: "nhà" },
  { hanzi: "书", pinyin: "shū", vi: "sách" },
  { hanzi: "水", pinyin: "shuǐ", vi: "nước" },
  { hanzi: "茶", pinyin: "chá", vi: "trà" },
  { hanzi: "米饭", pinyin: "mǐfàn", vi: "cơm" },
  { hanzi: "苹果", pinyin: "píngguǒ", vi: "quả táo" },
  { hanzi: "吃", pinyin: "chī", vi: "ăn" },
  { hanzi: "喝", pinyin: "hē", vi: "uống" },
  { hanzi: "喜欢", pinyin: "xǐhuan", vi: "thích" },
  { hanzi: "大", pinyin: "dà", vi: "to, lớn" },
  { hanzi: "小", pinyin: "xiǎo", vi: "nhỏ" },
  { hanzi: "中国", pinyin: "Zhōngguó", vi: "Trung Quốc" },
  { hanzi: "越南", pinyin: "Yuènán", vi: "Việt Nam" },
];

export type GameId = "typing" | "match" | "reflex" | "listen" | "flash" | "mix";

export type Question = {
  id: number;
  kind: "choice" | "type";
  prompt: string;
  hanzi?: string; // big text shown to the student
  subtitle?: string; // small helper line
  speak?: string; // text read aloud (listening game)
  options?: string[];
  answer: string;
  explain: string;
};

export const normPinyin = (value: string) =>
  value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");

export function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const sample = <T,>(items: T[], n: number): T[] => shuffle(items).slice(0, n);

const explain = (w: Word) => `${w.hanzi} (${w.pinyin}) = ${w.vi}`;

/** Three wrong options + the correct one, shuffled. */
function optionsFor(word: Word, pick: (w: Word) => string): string[] {
  const wrong = shuffle(WORDS.filter((w) => w.hanzi !== word.hanzi && pick(w) !== pick(word))).slice(0, 3);
  return shuffle([word, ...wrong]).map(pick);
}

export function buildTypingQs(n = 10): Question[] {
  return sample(WORDS, n).map((w, i) => ({
    id: i,
    kind: "type",
    prompt: "Gõ Pinyin của chữ Hán này",
    hanzi: w.hanzi,
    subtitle: `Nghĩa: ${w.vi}`,
    answer: w.pinyin,
    explain: explain(w),
  }));
}

export function buildReflexQs(n = 10): Question[] {
  return sample(WORDS, n).map((w, i) => ({
    id: i,
    kind: "choice",
    prompt: "Chọn nghĩa đúng — thật nhanh!",
    hanzi: w.hanzi,
    options: optionsFor(w, (x) => x.vi),
    answer: w.vi,
    explain: explain(w),
  }));
}

export function buildListenQs(n = 8): Question[] {
  return sample(WORDS, n).map((w, i) => ({
    id: i,
    kind: "choice",
    prompt: "Nghe và chọn chữ Hán bạn nghe được",
    speak: w.hanzi,
    options: optionsFor(w, (x) => x.hanzi),
    answer: w.hanzi,
    explain: explain(w),
  }));
}

export function buildMixQs(n = 10): Question[] {
  return sample(WORDS, n).map((w, i) => {
    const kind = i % 4;
    if (kind === 0) {
      return { id: i, kind: "choice", prompt: "Chữ này nghĩa là gì?", hanzi: w.hanzi, options: optionsFor(w, (x) => x.vi), answer: w.vi, explain: explain(w) } as Question;
    }
    if (kind === 1) {
      return { id: i, kind: "choice", prompt: "Chọn Pinyin đúng", hanzi: w.hanzi, options: optionsFor(w, (x) => x.pinyin), answer: w.pinyin, explain: explain(w) } as Question;
    }
    if (kind === 2) {
      return { id: i, kind: "choice", prompt: "Chọn chữ Hán cho nghĩa sau", hanzi: w.vi, subtitle: "Nghĩa tiếng Việt", options: optionsFor(w, (x) => x.hanzi), answer: w.hanzi, explain: explain(w) } as Question;
    }
    return { id: i, kind: "type", prompt: "Gõ Pinyin của chữ Hán này", hanzi: w.hanzi, subtitle: `Nghĩa: ${w.vi}`, answer: w.pinyin, explain: explain(w) } as Question;
  });
}

/** Browser text-to-speech (zh-CN). Returns false when the browser has no support. */
export function speak(text: string): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "zh-CN";
  utter.rate = 0.8;
  window.speechSynthesis.speak(utter);
  return true;
}

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;
