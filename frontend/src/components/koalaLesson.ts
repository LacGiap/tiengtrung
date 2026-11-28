export const lessonStageEvent = "clai:koala:lesson-stage";
export const practiceReactionEvent = "clai:koala:practice-reaction";
export type PracticeReaction = { success: boolean; text: string };

export function reactToPractice(success: boolean, text: string) {
  window.dispatchEvent(new CustomEvent<PracticeReaction>(practiceReactionEvent, { detail: { success, text } }));
}
export type LessonStageKind = "intro" | "vocab" | "writing" | "listening" | "dialogue" | "grammar" | "quiz" | "finish";
export type KoalaLessonStage = { lessonId: number; kind: LessonStageKind; label: string };

const studyTips: Record<LessonStageKind, string[]> = {
  intro: ["Cậu thử đọc tên bài bằng tiếng Trung nhé.", "Hôm nay cậu muốn nhớ nhất điều gì trong bài này?"],
  vocab: ["Thử che Pinyin rồi đọc từ này nhé.", "Cậu có thể dùng từ này để nói về mình thế nào?", "Đọc chậm một lần rồi thử đọc liền cả từ nhé."],
  writing: ["Nhìn điểm bắt đầu của nét trước khi viết nhé.", "Cậu thử nhớ thứ tự nét rồi tự viết một lần nhé."],
  grammar: ["Thử thay chủ ngữ trong câu mẫu bằng 我 nhé.", "Cậu thử đặt một câu về hôm nay theo mẫu này nhé."],
  listening: ["Trước khi nghe, cậu thử đọc câu hỏi nhé.", "Khi nghe lại, thử chú ý từ khóa trong câu nhé."],
  dialogue: ["Cậu muốn thử đọc lời của nhân vật nào?", "Thử nhắc lại một câu rồi đổi vai nhé."],
  quiz: ["Đọc trọn câu hỏi trước khi chọn nhé.", "Cứ bình tĩnh, mình làm từng câu một nhé."],
  finish: ["Cậu còn nhớ từ nào nhất trong bài vừa học?", "Thử nói một câu dùng từ mới trước khi nghỉ nhé."],
};
const pageTips: Record<string, string[]> = {
  "/dashboard": ["你好！Cậu muốn học tiếp hay ôn một chút cùng 小语?", "Trước khi vào bài, cậu nhớ được từ nào của buổi trước?", "Hôm nay mình thử dùng một từ mới để đặt câu nhé."],
  "/vocabulary": ["Cậu muốn lưu từ nào vào bộ thẻ hôm nay?", "Thử nhìn chữ Hán rồi tự đọc Pinyin trước khi xem nghĩa nhé."],
  "/games": ["加油！Cùng luyện lại từ vựng qua một ván nhé.", "Thử nhớ cả nghĩa của chữ Hán khi chơi nhé."],
  "/roadmap": ["Cậu muốn quay lại bài đang học hay xem bài tiếp theo?", "Chọn một bài rồi cùng 小语 luyện từng phần nhé."],
};
export function koalaStudyTips(stage: KoalaLessonStage | null, path: string) {
  return stage ? studyTips[stage.kind] : pageTips[path] ?? ["你好！Hôm nay mình luyện tiếng Trung cùng nhau nhé.", "Cậu còn nhớ từ tiếng Trung nào ở buổi trước?", "Thử nói một câu tiếng Trung về ngày hôm nay nhé."];
}

export function lessonSuggestion({ kind, label }: KoalaLessonStage) {
  switch (kind) {
    case "intro": return "Mình nên bắt đầu bài này từ đâu?";
    case "vocab": return `Chỉ mình cách đặt câu với “${label}” nhé.`;
    case "grammar": return `Cho mình một ví dụ dễ nhớ về “${label}” nhé.`;
    case "dialogue": return `Cùng mình luyện phân vai đoạn “${label}” nhé.`;
    case "writing": return "Chỉ mình cách nhớ mặt chữ của các từ trong bài nhé.";
    case "listening": return "Mình nên chú ý nghe những từ nào trong bài này?";
    default: return null;
  }
}
