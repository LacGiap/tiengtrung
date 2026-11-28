import spaceship from "../assets/koala/spaceship.jpg";
import celebrate from "../assets/koala/celebrate.webp";
import book from "../assets/koala/book.webp";
import listen from "../assets/koala/listen.webp";
import write from "../assets/koala/write.webp";
import trophy from "../assets/koala/trophy.webp";

export const games = [
  { id: "typing", title: "Phi thuyền không gian", skill: "Phản xạ", unit: "5 từ", image: spaceship, glyph: "拼", props: ["N", "Ǐ"], hint: "Nhìn chữ Hán và gõ cách đọc. Bạn có thể nhập Pinyin có dấu thanh hoặc không dấu." },
  { id: "spear", title: "Thần Giáo Phá Ấn", skill: "Luyện nói", unit: "Boss chiến", image: celebrate, glyph: "封", props: ["说", "⚡"], hint: "Đọc to khẩu quyết tiếng Trung vào Mic để Chiến Thần Koala phóng Thần Giáo phá vỡ xiềng xích phong ấn." },
  { id: "pairs", title: "Ghép cặp từ", skill: "Trí nhớ", unit: "4 cặp", image: book, glyph: "合", props: ["人", "人"], hint: "Chọn một chữ Hán rồi tìm nghĩa tiếng Việt tương ứng. Ghép đủ bốn cặp để hoàn thành." },
  { id: "tones", title: "Bắt đúng thanh", skill: "Thanh điệu", unit: "5 câu", image: listen, glyph: "声", props: ["ǎ", "à"], hint: "Nhìn chữ Hán và nghĩa gợi ý. Bạn có nhớ từ đó mang thanh điệu nào không?" },
  { id: "order", title: "Xếp câu", skill: "Ngữ pháp", unit: "5 câu", image: write, glyph: "句", props: ["我", "你"], hint: "Đọc nghĩa tiếng Việt rồi chạm vào các mảnh từ để ghép thành câu tiếng Trung." },
  { id: "meaning", title: "Đoán nghĩa", skill: "Từ vựng", unit: "5 câu", image: trophy, glyph: "词", props: ["字", "✦"], hint: "Chọn nghĩa tiếng Việt phù hợp nhất với chữ Hán trên thẻ." },
] as const;
export type Game = typeof games[number];

export const words = [
  { han: "书", pin: "shū", vi: "sách", tone: 1 },
  { han: "猫", pin: "māo", vi: "mèo", tone: 1 },
  { han: "茶", pin: "chá", vi: "trà", tone: 2 },
  { han: "鱼", pin: "yú", vi: "cá", tone: 2 },
  { han: "水", pin: "shuǐ", vi: "nước", tone: 3 },
  { han: "好", pin: "hǎo", vi: "tốt", tone: 3 },
  { han: "饭", pin: "fàn", vi: "cơm", tone: 4 },
  { han: "树", pin: "shù", vi: "cây", tone: 4 },
  { han: "你好", pin: "nǐ hǎo", vi: "xin chào" },
  { han: "老师", pin: "lǎo shī", vi: "giáo viên" },
  { han: "朋友", pin: "péng you", vi: "bạn bè" },
  { han: "学习", pin: "xué xí", vi: "học tập" },
];
const sentences = [
  { vi: "Tôi uống trà.", parts: ["我", "喝", "茶"] },
  { vi: "Bạn tên là gì?", parts: ["你", "叫", "什么", "名字"] },
  { vi: "Cô ấy là giáo viên.", parts: ["她", "是", "老师"] },
  { vi: "Tôi thích mèo.", parts: ["我", "喜欢", "猫"] },
  { vi: "Đây là sách của tôi.", parts: ["这", "是", "我的", "书"] },
  { vi: "Chúng tôi học tiếng Trung.", parts: ["我们", "学习", "中文"] },
];
export function shuffle<T>(items: readonly T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export type Round = { prompt: string; answer: string; options: string[]; note: string };
export function makeRounds(id: Game["id"]): Round[] {
  if (id === "order") return shuffle(sentences).slice(0, 5).map(({ vi, parts }) => ({
    prompt: vi, answer: parts.join(""), options: shuffle(parts), note: parts.join(" "),
  }));
  return shuffle(words.filter(w => id !== "tones" || w.tone)).slice(0, 5).map(w => {
    const note = `${w.han} · ${w.pin} · ${w.vi}`;
    if (id === "tones") return { prompt: `${w.han} · ${w.vi}`, answer: `Thanh ${w.tone}`, options: ["Thanh 1", "Thanh 2", "Thanh 3", "Thanh 4"], note };
    if (id === "meaning") return { prompt: w.han, answer: w.vi, options: shuffle([w.vi, ...shuffle(words.filter(other => other !== w)).slice(0, 3).map(other => other.vi)]), note };
    return { prompt: w.han, answer: w.pin, options: [], note };
  });
}
export function plainPinyin(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300\u0301\u0304\u030c\s']/g, "");
}
