import hsk1Cover from "../assets/topics/hsk1-cover.jpg";
import hsk2Cover from "../assets/topics/hsk2-cover.jpg";
import hsk3Cover from "../assets/topics/hsk3-cover.jpg";
import topicOffice from "../assets/topics/topic-office.jpg";
import topicFactory from "../assets/topics/topic-factory.jpg";
import topicLogistics from "../assets/topics/topic-logistics.jpg";
import topicBusiness from "../assets/topics/topic-business.jpg";
import topicRestaurant from "../assets/topics/topic-restaurant.jpg";
import topicTravel from "../assets/topics/topic-travel.jpg";

export {
  hsk1Cover,
  hsk2Cover,
  hsk3Cover,
  topicOffice,
  topicFactory,
  topicLogistics,
  topicBusiness,
  topicRestaurant,
  topicTravel,
};

export const ORDERED_TOPIC_PHOTOS = [
  topicOffice,
  topicFactory,
  topicLogistics,
  topicBusiness,
  topicRestaurant,
  topicTravel,
];

export const COURSE_COVER_MAP: Record<string, string> = {
  HSK1_ED_2026: hsk1Cover,
  HSK1_2026: hsk1Cover,
  HSK1_NEW_3_0: hsk1Cover,
  HSK1: hsk1Cover,
  HSK1_PLANNED: hsk1Cover,
  HSK2_2026: hsk2Cover,
  HSK2: hsk2Cover,
  HSK2_PLANNED: hsk2Cover,
  HSK3_2026: hsk3Cover,
  HSK3: hsk3Cover,
  HSK3_PLANNED: hsk3Cover,
  CD_VANPHONG_26: topicOffice,
  CD_NHAMAY_26: topicFactory,
  CD_KHOVAN_26: topicLogistics,
  CD_KINHDOANH_26: topicBusiness,
  CD_NHAHANG_26: topicRestaurant,
  CD_DULICH_26: topicTravel,
};

export type CourseCoverLookup = {
  code?: string | null;
  title?: string | null;
  category?: string | null;
  level?: string | null;
};

export function isHskCourse(course?: CourseCoverLookup | null): boolean {
  if (!course) return false;
  if (course.category === "hsk") return true;
  const code = (course.code || "").trim().toUpperCase();
  const level = (course.level || "").trim().toUpperCase();
  const title = (course.title || "").trim().toUpperCase();
  return code.startsWith("HSK") || level.startsWith("HSK") || /\bHSK\s*[1-9]/.test(title);
}

export function resolveCourseCover(course?: CourseCoverLookup | null): string | undefined {
  if (!course) return undefined;
  const rawCode = (course.code || "").trim();
  const upperCode = rawCode.toUpperCase();
  if (rawCode && COURSE_COVER_MAP[rawCode]) {
    return COURSE_COVER_MAP[rawCode];
  }
  if (upperCode && COURSE_COVER_MAP[upperCode]) {
    return COURSE_COVER_MAP[upperCode];
  }

  const probe = `${upperCode} ${(course.level || "").toUpperCase()} ${(course.title || "").toUpperCase()}`;
  if (/\bHSK\s*[-_]?3\b|^HSK3/.test(probe)) return hsk3Cover;
  if (/\bHSK\s*[-_]?2\b|^HSK2/.test(probe)) return hsk2Cover;
  if (/\bHSK\s*[-_]?1\b|^HSK1/.test(probe)) return hsk1Cover;

  return undefined;
}
