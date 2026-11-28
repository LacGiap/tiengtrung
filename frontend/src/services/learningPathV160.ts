import { apiRequest } from "./api";

export type Goal = "work" | "hsk" | "travel" | "daily";
export type Level = "zero" | "pinyin" | "hsk12" | "hsk3plus";
export type Skill = "listening" | "speaking" | "vocabulary" | "writing" | "typing";
export type Topic = "office" | "factory" | "logistics" | "business" | "hospitality" | "tourism" | "hsk";
export type Deadline = "1m" | "3m" | "flexible";
export type Survey = {
  goal: Goal; level: Level; skills: Skill[]; daily_minutes: 5 | 10 | 20 | 30;
  deadline: Deadline; topic: Topic;
};
export type PlannedLesson = {
  id: number; lesson_number: number; title: string; objective: string | null;
  estimated_minutes: number; progress_percent: number; completed: boolean;
};
export type PlannedCourse = {
  id?: number; code: string; title: string; description?: string | null;
  available: boolean; total_lessons: number; published: number; completed: number;
  lessons: PlannedLesson[];
};
export type PathState = {
  account: { id: number; full_name: string; email: string; occupation: string | null };
  survey_completed: boolean; answers: Survey | null;
  legacy_profile: { current_level: string | null; learning_goal: string | null; daily_minutes: number | null } | null;
  courses: PlannedCourse[]; next_lesson: PlannedLesson | null;
  stats: { completed_lessons: number; saved_words: number; streak_days: number; study_minutes: number | null };
  recommendation: { days_per_week: number; minutes_per_day: number; minutes_per_week: number; skills: Skill[]; method: string };
  hsk2_available: boolean; notice: string;
};
export const pathData = () => apiRequest("/learning-path/me") as Promise<PathState>;
export const saveSurvey = (value: Survey) => apiRequest("/learning-path/me", { method: "PUT", body: JSON.stringify(value) }) as Promise<PathState>;
export const saveAccount = (value: {full_name: string; occupation: string}) => apiRequest("/learning-path/account", { method: "PATCH", body: JSON.stringify(value) }) as Promise<{ full_name: string; occupation: string }>;
export const goalName: Record<Goal, string> = {work:"Đi làm", hsk:"Thi chứng chỉ HSK", travel:"Du lịch Trung Quốc", daily:"Giao tiếp hằng ngày"};
export const skillName: Record<Skill, string> = {listening:"Nghe",speaking:"Nói",vocabulary:"Từ vựng",writing:"Viết chữ Hán",typing:"Gõ Pinyin"};
export const topicName: Record<Topic,string> = {office:"Văn phòng",factory:"Nhà máy",logistics:"Kho vận",business:"Kinh doanh",hospitality:"Nhà hàng & dịch vụ",tourism:"Du lịch",hsk:"Giáo trình HSK"};
export const prettyError = (e: unknown) => e instanceof Error ? e.message : "Có lỗi khi kết nối hệ thống.";
