import { API_URL } from "../../services/api";

export type ExamOption = {
  label: string;
  hanzi?: string;
  pinyin?: string;
  meaning_vi?: string;
  image_url?: string | null;
  caption?: string;
};

export type VocabNote = { hanzi: string; pinyin?: string; meaning_vi?: string };

export type ExamQuestion = {
  number: number;
  section: "listening" | "reading" | string;
  part: number;
  part_title: string;
  kind: string;
  bank_key?: string | null;
  image_url?: string | null;
  prompt_hanzi?: string;
  prompt_pinyin?: string;
  options: ExamOption[];
  tts_listening_text?: string;
  // Only present after grading / in teacher editor
  correct_answer?: string;
  user_answer?: string | null;
  is_correct?: boolean;
  is_flagged?: boolean;
  transcript_hanzi?: string;
  transcript_pinyin?: string;
  explanation_vi?: string;
  vocab_notes?: VocabNote[];
};

export type SharedBanks = Record<string, ExamOption[]>;

export type ExamPaper = {
  id: number;
  code: string;
  title: string;
  level: string;
  standard_version: string;
  description: string;
  duration_minutes: number;
  total_score: number;
  passing_score: number;
  question_count: number;
  audio_url: string | null;
  is_published: boolean;
  shared_banks: SharedBanks;
  questions: ExamQuestion[];
};

export type PartBreakdown = { section: string; part: number; part_title: string; correct: number; total: number };

export type GradedAttempt = {
  attempt_id: number;
  exam: {
    id: number; code: string; title: string; level: string; standard_version: string;
    duration_minutes: number; total_score: number; passing_score: number; audio_url: string | null;
  };
  result: {
    listening_score: number; reading_score: number; total_score: number; passed: boolean;
    correct_count: number; total_questions: number; duration_seconds: number; coins_awarded: number;
    submitted_at: string; part_breakdown: PartBreakdown[];
  };
  shared_banks: SharedBanks;
  questions: ExamQuestion[];
};

export const SECTION_LABEL: Record<string, string> = { listening: "Nghe hiểu", reading: "Đọc hiểu" };

export function mediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return `${API_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return m > 0 ? `${m} phút ${s} giây` : `${s} giây`;
}

/** Group questions into ordered parts (section + part number). */
export function groupByPart(questions: ExamQuestion[]) {
  const groups: Array<{ key: string; section: string; part: number; title: string; bankKey?: string | null; questions: ExamQuestion[] }> = [];
  for (const q of questions) {
    const key = `${q.section}_${q.part}`;
    let g = groups.find(x => x.key === key);
    if (!g) {
      g = { key, section: q.section, part: q.part, title: q.part_title, bankKey: q.bank_key, questions: [] };
      groups.push(g);
    }
    if (!g.bankKey && q.bank_key) g.bankKey = q.bank_key;
    g.questions.push(q);
  }
  return groups;
}

export function isTrueFalse(kind: string) {
  return kind === "tf_image" || kind === "tf_image_word";
}

export function isBankKind(kind: string) {
  return kind === "match_bank_image" || kind === "match_bank_sentence" || kind === "fill_bank_word";
}

export function optionText(opt?: ExamOption | null): string {
  if (!opt) return "";
  if (opt.label === "√") return "Đúng";
  if (opt.label === "×") return "Sai";
  return opt.hanzi || opt.caption || "";
}
