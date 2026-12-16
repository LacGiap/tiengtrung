import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import { useAppLanguage, type AppLanguage } from "../services/i18n";
import HomeCarousel from "../components/HomeCarousel";
import TopicSpotlight from "../components/TopicSpotlight";
import StudentAppLayout from "../components/StudentAppLayout";
import { resolveCourseCover } from "../utils/courseCovers";
import welcomeBanner from "../assets/home-banners/welcome.webp";
import koalaFace from "../assets/koala/face.webp";
import loadingDance from "../assets/koala/loading-dance.png";
import koalaCelebrate from "../assets/koala/celebrate.webp";
import skillHskArt from "../assets/skills/skill-hsk-art.png";
import skillWriteArt from "../assets/skills/skill-write-art.png";
import skillListenArt from "../assets/skills/skill-listen-art.png";
import skillTypingArt from "../assets/skills/skill-typing-art.png";
import "./DashboardRedesign.css";
import "./DashboardKoala.css";

const COURSE_CODE = "HSK1_ED_2026";

type User = { id: number; email: string; full_name: string; role: string };
type Profile = {
  current_level: string | null;
  learning_goal: string | null;
  daily_minutes: number | null;
};
type Course = { id: number; code: string; title: string; total_lessons: number; is_active: boolean };
type Lesson = {
  id: number; course_id: number; lesson_number: number; title: string;
  objective: string | null; estimated_minutes: number; is_published: boolean;
};
type LessonProgress = { lesson_id: number; status: string; progress_percent: number; stage_key?: string | null };
type LessonPersonalization = { lesson_id: number; priority_score: number; weakest_skill?: string | null };
type Personalization = { lesson_profiles?: LessonPersonalization[] };

const cx = (...v: Array<string | false | null | undefined>) => v.filter(Boolean).join(" ");
const errorText = (err: unknown) => err instanceof Error ? err.message : "Không thể tải dữ liệu, vui lòng thử lại.";
const cap = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

const SKILL_CARDS_I18N: Record<AppLanguage, Array<{
  title: string;
  subtitle: string;
  image: string;
  bgTone: "hsk" | "write" | "listen" | "typing";
  mode: "read" | "write" | "listen" | "typing";
}>> = {
  vi: [
    { title: "Giáo trình HSK", subtitle: "Học theo giáo trình chuẩn, chinh phục từng cấp độ.", image: skillHskArt, bgTone: "hsk", mode: "read" },
    { title: "Luyện viết", subtitle: "Tập viết Hán tự đúng nét, nhớ lâu hơn.", image: skillWriteArt, bgTone: "write", mode: "write" },
    { title: "Luyện nghe", subtitle: "Nghe hội thoại thực tế, làm quen phát âm chuẩn.", image: skillListenArt, bgTone: "listen", mode: "listen" },
    { title: "Luyện gõ", subtitle: "Gõ pinyin nhanh và chính xác theo ngữ cảnh.", image: skillTypingArt, bgTone: "typing", mode: "typing" },
  ],
  en: [
    { title: "HSK Curriculum", subtitle: "Follow standard textbooks and master each level.", image: skillHskArt, bgTone: "hsk", mode: "read" },
    { title: "Writing Practice", subtitle: "Write Hanzi stroke-by-stroke for lasting memory.", image: skillWriteArt, bgTone: "write", mode: "write" },
    { title: "Listening Practice", subtitle: "Listen to real dialogues and master native tones.", image: skillListenArt, bgTone: "listen", mode: "listen" },
    { title: "Pinyin Typing", subtitle: "Type Pinyin quickly and accurately in context.", image: skillTypingArt, bgTone: "typing", mode: "typing" },
  ],
  zh: [
    { title: "HSK 标准教程", subtitle: "循序渐进学习标准教材，攻克各个等级。", image: skillHskArt, bgTone: "hsk", mode: "read" },
    { title: "汉字书写", subtitle: "按标准笔顺练习汉字书写，记忆更深刻。", image: skillWriteArt, bgTone: "write", mode: "write" },
    { title: "听力训练", subtitle: "聆听真实情景对话，熟悉标准普通话发音。", image: skillListenArt, bgTone: "listen", mode: "listen" },
    { title: "拼音打字", subtitle: "结合语境快速准确输入汉语拼音。", image: skillTypingArt, bgTone: "typing", mode: "typing" },
  ],
};

const DASH_I18N: Record<AppLanguage, {
  bannerLine1: string;
  bannerLine2: string;
  bannerContinue: string;
  bannerStart: string;
  bannerViewRoadmap: string;
  bannerSpeech: string;
  inProgressBadge: string;
  nextLessonBadge: string;
  estMinutes: (m: number) => string;
  greeting: (name: string) => string;
  lessonTitle: (num: number, title: string) => string;
  noLesson: string;
  defaultObj: string;
  progressLabel: string;
  continueBtn: string;
  startBtn: string;
  allRoadmapBtn: string;
  goalLabel: string;
  completedLessons: (done: number, total: number) => string;
  goalDetail: (mins: number, pub: number, started: number) => string;
  skillsEyebrow: string;
  skillsHeading: string;
  skillsSub: string;
  pinyinBtn: string;
  roadmapEyebrow: string;
  roadmapSub: string;
  roadmapPill: (pct: number) => string;
  courseStage: string;
  courseStageTitle: string;
  courseStageMeta: (plan: number, pub: number) => string;
  doneBadge: string;
  progressBadge: (pct: number) => string;
  lockedBadge: string;
  reviewAction: string;
  learnAction: string;
  lockedAction: string;
  gameEyebrow: string;
  gameTitle1: string;
  gameTitle2: string;
  gameDesc: string;
  gameBtn: string;
}> = {
  vi: {
    bannerLine1: "Mỗi ngày một chút,",
    bannerLine2: "tiếng Trung thêm vui",
    bannerContinue: "Vào học tiếp",
    bannerStart: "Vào lộ trình",
    bannerViewRoadmap: "Xem lộ trình",
    bannerSpeech: "Học là vui!",
    inProgressBadge: "ĐANG HỌC DỞ · HSK 1 (3.0)",
    nextLessonBadge: "BÀI HỌC TIẾP THEO · HSK 1 (3.0)",
    estMinutes: (m) => `${m} phút dự kiến`,
    greeting: (name) => `Chào ${name}, hôm nay mình học tiếp nhé`,
    lessonTitle: (num, title) => `Bài ${num}: ${title}`,
    noLesson: "Chưa có bài học nào được mở",
    defaultObj: "Hoàn thành từ vựng, hội thoại, ngữ pháp và bài kiểm tra để mở khóa bài tiếp theo.",
    progressLabel: "Tiến độ bài học",
    continueBtn: "Tiếp tục bài đang học",
    startBtn: "Bắt đầu bài học",
    allRoadmapBtn: "Xem toàn bộ lộ trình",
    goalLabel: "MỤC TIÊU & LỘ TRÌNH",
    completedLessons: (done, total) => `${done} / ${total} bài hoàn thành`,
    goalDetail: (mins, pub, started) => `Mục tiêu mỗi ngày: ${mins} phút · Đã mở ${pub} bài chính thức (${started} bài đã học).`,
    skillsEyebrow: "TỨ KỸ NĂNG HÁN NGỮ · 听说读写",
    skillsHeading: "Rèn luyện theo kỹ năng",
    skillsSub: "Bốn trụ cột Nghe · Nói · Đọc · Viết bám sát bài học đang mở của bạn.",
    pinyinBtn: "Luyện gõ Pinyin",
    roadmapEyebrow: "LỘ TRÌNH CHÍNH THỨC",
    roadmapSub: "Danh sách các bài học chính thức đã được phê duyệt.",
    roadmapPill: (pct) => `${pct}% hoàn thành lộ trình`,
    courseStage: "CHƯƠNG TRÌNH SƠ CẤP",
    courseStageTitle: "Nền tảng & làm quen",
    courseStageMeta: (plan, pub) => `${plan} bài theo kế hoạch · ${pub} bài đang mở`,
    doneBadge: "✓ Hoàn thành",
    progressBadge: (pct) => `${pct}% tiến độ`,
    lockedBadge: "Chưa mở",
    reviewAction: "Xem lại",
    learnAction: "Vào học",
    lockedAction: "Khóa",
    gameEyebrow: "LUYỆN PHẢN XẠ PINYIN",
    gameTitle1: "Vừa học vừa chơi,",
    gameTitle2: "nhớ mặt chữ lâu hơn",
    gameDesc: "Chọn trò luyện gõ Pinyin, ghép cặp từ vựng hoặc xếp câu tiếng Trung.",
    gameBtn: "Mở phòng trò chơi",
  },
  en: {
    bannerLine1: "A little every day,",
    bannerLine2: "Chinese becomes fun",
    bannerContinue: "Continue learning",
    bannerStart: "Start roadmap",
    bannerViewRoadmap: "View roadmap",
    bannerSpeech: "Learning is fun!",
    inProgressBadge: "IN PROGRESS · HSK 1 (3.0)",
    nextLessonBadge: "NEXT LESSON · HSK 1 (3.0)",
    estMinutes: (m) => `${m} mins estimated`,
    greeting: (name) => `Hi ${name}, let's continue learning today`,
    lessonTitle: (num, title) => `Lesson ${num}: ${title}`,
    noLesson: "No lessons unlocked yet",
    defaultObj: "Complete vocabulary, dialogue, grammar, and quiz to unlock the next lesson.",
    progressLabel: "Lesson progress",
    continueBtn: "Resume current lesson",
    startBtn: "Start lesson",
    allRoadmapBtn: "View full roadmap",
    goalLabel: "GOALS & ROADMAP",
    completedLessons: (done, total) => `${done} / ${total} lessons completed`,
    goalDetail: (mins, pub, started) => `Daily goal: ${mins} mins · ${pub} published lessons (${started} started).`,
    skillsEyebrow: "FOUR CORE SKILLS · 听说读写",
    skillsHeading: "Practice by skill",
    skillsSub: "Listen · Speak · Read · Write tailored to your active lesson.",
    pinyinBtn: "Pinyin Typing",
    roadmapEyebrow: "OFFICIAL CURRICULUM",
    roadmapSub: "Instructor-approved lessons in your HSK 1 roadmap.",
    roadmapPill: (pct) => `${pct}% roadmap completed`,
    courseStage: "BEGINNER LEVEL",
    courseStageTitle: "Foundation & Basics",
    courseStageMeta: (plan, pub) => `${plan} planned lessons · ${pub} unlocked`,
    doneBadge: "✓ Completed",
    progressBadge: (pct) => `${pct}% progress`,
    lockedBadge: "Locked",
    reviewAction: "Review",
    learnAction: "Start",
    lockedAction: "Locked",
    gameEyebrow: "PINYIN REFLEX TRAINING",
    gameTitle1: "Learn while playing,",
    gameTitle2: "remember characters longer",
    gameDesc: "Practice Pinyin typing, word matching, or Chinese sentence building.",
    gameBtn: "Open Game Room",
  },
  zh: {
    bannerLine1: "每天学一点，",
    bannerLine2: "中文更有趣",
    bannerContinue: "继续学习",
    bannerStart: "进入路线",
    bannerViewRoadmap: "查看路线",
    bannerSpeech: "快乐学中文！",
    inProgressBadge: "正在学习 · HSK 1 (3.0)",
    nextLessonBadge: "下一课 · HSK 1 (3.0)",
    estMinutes: (m) => `预计 ${m} 分钟`,
    greeting: (name) => `你好 ${name}，今天继续加油吧`,
    lessonTitle: (num, title) => `第 ${num} 课：${title}`,
    noLesson: "暂无开放课程",
    defaultObj: "完成词汇、课文对话、语法与课后测验即可解锁下一课。",
    progressLabel: "本课进度",
    continueBtn: "继续当前课程",
    startBtn: "开始学习",
    allRoadmapBtn: "查看完整路线",
    goalLabel: "每日目标与路线",
    completedLessons: (done, total) => `已完成 ${done} / ${total} 课`,
    goalDetail: (mins, pub, started) => `每日目标：${mins} 分钟 · 已开放 ${pub} 课（已学 ${started} 课）。`,
    skillsEyebrow: "汉语四项技能 · 听说读写",
    skillsHeading: "按技能专项练习",
    skillsSub: "围绕当前开放课程进行听、说、读、写全方位训练。",
    pinyinBtn: "拼音打字练习",
    roadmapEyebrow: "官方标准路线",
    roadmapSub: "经教师审核发布的标准 HSK 1 课程列表。",
    roadmapPill: (pct) => `已完成路线 ${pct}%`,
    courseStage: "初级阶段",
    courseStageTitle: "基础入门与日常交际",
    courseStageMeta: (plan, pub) => `计划 ${plan} 课 · 已开放 ${pub} 课`,
    doneBadge: "✓ 已完成",
    progressBadge: (pct) => `进度 ${pct}%`,
    lockedBadge: "未解锁",
    reviewAction: "复习",
    learnAction: "进入",
    lockedAction: "锁定",
    gameEyebrow: "拼音反应力训练",
    gameTitle1: "边玩边学，",
    gameTitle2: "汉字记忆更牢靠",
    gameDesc: "选择拼音打字、词汇配对或连词成句小游戏。",
    gameBtn: "进入游戏室",
  },
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { lang } = useAppLanguage();
  const t = DASH_I18N[lang];
  const skillCards = SKILL_CARDS_I18N[lang];
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hskCourses, setHskCourses] = useState<Course[]>([]);
  const [selectedCourseCode, setSelectedCourseCode] = useState<string>(COURSE_CODE);
  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [allProgress, setAllProgress] = useState<LessonProgress[]>([]);
  const [progress, setProgress] = useState<LessonProgress[]>([]);
  const [personalization, setPersonalization] = useState<Personalization | null>(null);
  const [loading, setLoading] = useState(true);
  const [warning, setWarning] = useState("");
  const [notice, setNotice] = useState("");

  const loadCourseLessons = useCallback(async (target: Course, progList: LessonProgress[]) => {
    setCourse(target);
    const result = await apiRequest(`/learning/courses/${target.id}/lessons`);
    const published = (Array.isArray(result) ? result as Lesson[] : [])
      .filter(l => l.course_id === target.id && l.is_published)
      .sort((a, b) => a.lesson_number - b.lesson_number);
    setLessons(published);
    const ids = new Set(published.map(l => l.id));
    setProgress(progList.filter(item => ids.has(item.lesson_id)));
    try {
      const source = await apiRequest("/personalization/profile") as Personalization;
      setPersonalization({ lesson_profiles: (source.lesson_profiles || []).filter(l => ids.has(l.lesson_id)) });
    } catch { setPersonalization(null); }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setWarning("");
    try {
      const [userRes, profileRes, courseRes, progressRes] = await Promise.allSettled([
        apiRequest("/auth/me"),
        apiRequest("/profile/me"),
        apiRequest("/learning/courses"),
        apiRequest("/learning/progress"),
      ]);
      if (userRes.status === "fulfilled") setUser(userRes.value as User);
      if (profileRes.status === "fulfilled") setProfile(profileRes.value as Profile);
      if (courseRes.status !== "fulfilled") throw courseRes.reason;

      const available = Array.isArray(courseRes.value) ? courseRes.value as Course[] : [];
      const activeHsk = available.filter(
        c => c.is_active && c.code.toUpperCase().startsWith("HSK") && !["HSK1", "HSK1_NEW_3_0"].includes(c.code.toUpperCase())
      );
      setHskCourses(activeHsk);
      const progList = progressRes.status === "fulfilled" && Array.isArray(progressRes.value)
        ? (progressRes.value as LessonProgress[]) : [];
      setAllProgress(progList);

      const target = activeHsk.find(c => c.code === selectedCourseCode)
        || activeHsk.find(c => c.code === COURSE_CODE)
        || activeHsk[0];
      if (!target) {
        setCourse(null); setLessons([]); setProgress([]); setPersonalization(null);
        setWarning("Khóa HSK chưa được kích hoạt hoặc tài khoản chưa có quyền truy cập.");
        return;
      }
      if (target.code !== selectedCourseCode) setSelectedCourseCode(target.code);
      await loadCourseLessons(target, progList);
    } catch (err) {
      setCourse(null); setLessons([]); setProgress([]); setPersonalization(null);
      setWarning(errorText(err));
    } finally { setLoading(false); }
  }, [selectedCourseCode, loadCourseLessons]);

  const handleSelectCourse = async (nextCourse: Course) => {
    if (nextCourse.code === course?.code) return;
    setSelectedCourseCode(nextCourse.code);
    try {
      await loadCourseLessons(nextCourse, allProgress);
    } catch (err) {
      setWarning(errorText(err));
    }
  };

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!notice) return; const onDismiss = () => setNotice(""); window.addEventListener("click", onDismiss, { once: true }); return () => window.removeEventListener("click", onDismiss); }, [notice]);

  const completed = useMemo(() => new Set(progress.filter(p => p.status === "completed" || p.progress_percent >= 100).map(p => p.lesson_id)), [progress]);
  const completedCount = lessons.filter(l => completed.has(l.id)).length;
  const publishedCount = lessons.length;
  const plannedCount = Math.max(course?.total_lessons || 15, publishedCount);
  const completion = plannedCount ? Math.round(completedCount / plannedCount * 100) : 0;
  const current = lessons.find((l, i) => !completed.has(l.id) && lessons.slice(0, i).every(x => completed.has(x.id))) || lessons[lessons.length - 1] || null;
  const weakCurrent = (personalization?.lesson_profiles || []).find(l => l.priority_score >= 2 && lessons.some(x => x.id === l.lesson_id));
  const activeLesson = weakCurrent ? lessons.find(l => l.id === weakCurrent.lesson_id) || current : current;
  const activeProgress = activeLesson ? cap(progress.find(p => p.lesson_id === activeLesson.id)?.progress_percent || 0) : 0;
  const canLearn = Boolean(activeLesson);
  const dailyGoalMinutes = profile?.daily_minutes || 15;
  const startedLessonsCount = progress.filter(p => p.progress_percent > 0).length;

  const go = (path: string) => navigate(path);
  const scroll = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const openTyping = () => navigate("/games?play=typing");
  useEffect(() => {
    if (location.pathname !== "/dashboard") return;
    const params = new URLSearchParams(location.search);
    if (params.get("game") === "typing") {
      navigate("/games?play=typing", { replace: true });
    } else if (params.get("jump") === "vocab" && !loading) {
      if (activeLesson) navigate(`/learn/${activeLesson.id}`, { replace: true });
      else { setNotice("Bộ từ vựng chưa có bài đã xuất bản để học."); navigate("/dashboard", { replace: true }); }
    }
  }, [location.pathname, location.search, loading, activeLesson, navigate]);
  const unavailable = (feature: string) => setNotice(`${feature} đang được cập nhật. Các bài bổ trợ sẽ mở sau khi Giảng viên phê duyệt.`);

  const handleSkillClick = (mode: "listen" | "typing" | "read" | "write") => {
    if (mode === "typing") {
      openTyping();
      return;
    }
    if (mode === "read") {
      go("/roadmap");
      return;
    }
    if (!activeLesson) {
      unavailable("Bài luyện tập");
      return;
    }
    if (mode === "listen") {
      go(`/learn/${activeLesson.id}?practice=listening`);
    } else {
      go(`/learn/${activeLesson.id}`);
    }
  };

  if (loading) return <div className="cla-loading" role="status"><img src={loadingDance} alt="" /><strong>Đang chuẩn bị lộ trình HSK 1 (3.0) cho bạn...</strong></div>;

  return (
    <StudentAppLayout
      name={user?.full_name}
      publishedCount={publishedCount}
      plannedCount={plannedCount}
      completedCount={completedCount}
      searchLessons={lessons}
      activeLessonId={activeLesson?.id}
    >
        <main className="cla-container">
          {warning && <div className="cla-warning" role="alert"><span>{warning}</span><button type="button" onClick={() => void load()}>Thử lại</button></div>}

          <section className="cla-welcome-banner" aria-label={t.bannerLine1}>
            <img src={welcomeBanner} width={1792} height={592} alt="Học tiếng Trung ngay nào. Mỗi ngày một chút, tiếng Trung thêm vui." />
            <button type="button" className="cla-welcome-learn" aria-label={activeProgress > 0 ? t.bannerContinue : t.bannerStart}
              onClick={() => go(activeLesson ? `/learn/${activeLesson.id}` : "/roadmap")} />
            <button type="button" className="cla-welcome-roadmap" aria-label={t.bannerViewRoadmap} onClick={() => go("/roadmap")} />
          </section>

          <section className="cla-dashboard-top" aria-labelledby="cla-resume-title">
            <article className="cla-resume-card">
              <div className="cla-resume-header">
                <span className="cla-resume-badge">
                  {activeProgress > 0 ? t.inProgressBadge : t.nextLessonBadge}
                </span>
                <span className="cla-resume-time">{t.estMinutes(activeLesson?.estimated_minutes || 15)}</span>
              </div>
              <div className="cla-resume-main">
                <div className="cla-resume-copy">
                  <small className="cla-resume-greeting">{t.greeting(user?.full_name || (lang === "en" ? "friend" : lang === "zh" ? "同学" : "bạn"))}</small>
                  <h1 id="cla-resume-title">
                    {activeLesson ? t.lessonTitle(activeLesson.lesson_number, activeLesson.title) : t.noLesson}
                  </h1>
                  <p>{activeLesson?.objective || t.defaultObj}</p>
                </div>
                <div className="cla-resume-stamp" aria-hidden="true">
                  <span>第{activeLesson?.lesson_number || 1}课</span>
                </div>
              </div>
              <div className="cla-resume-footer">
                <div className="cla-resume-progress-wrap">
                  <div className="cla-resume-progress-meta">
                    <span>{t.progressLabel}</span>
                    <strong>{activeProgress}%</strong>
                  </div>
                  <div className="cla-resume-progress-bar" aria-label={`${t.progressLabel} ${activeProgress}%`}>
                    <span style={{ width: `${activeProgress}%` }} />
                  </div>
                </div>
                <div className="cla-resume-actions">
                  <button
                    className="cla-resume-cta"
                    type="button"
                    disabled={!canLearn}
                    onClick={() => activeLesson && go(`/learn/${activeLesson.id}`)}
                  >
                    {activeProgress > 0 ? t.continueBtn : t.startBtn} <span>→</span>
                  </button>
                  <button className="cla-resume-secondary" type="button" onClick={() => go("/roadmap")}>
                    {t.allRoadmapBtn}
                  </button>
                </div>
              </div>
            </article>

            <div className="cla-stat-column">
              <article className="cla-stat-card">
                <div className="cla-ring" style={{ ["--ring-pct" as string]: `${completion}%` }} aria-hidden="true">
                  <div className="cla-ring-inner">
                    <strong>{completion}%</strong>
                    <small>{course?.code?.startsWith("HSK2") ? "HSK 2" : course?.code?.startsWith("HSK3") ? "HSK 3" : "HSK 1"}</small>
                  </div>
                </div>
                <div className="cla-stat-info">
                  <span className="cla-stat-label">{t.goalLabel}</span>
                  <h3>{t.completedLessons(completedCount, plannedCount)}</h3>
                  <p>{t.goalDetail(dailyGoalMinutes, publishedCount, startedLessonsCount)}</p>
                </div>
              </article>

              <HomeCarousel lang={lang} lessonId={activeLesson?.id} />
            </div>
          </section>

          <section className="cla-section" id="cla-skills">
            <div className="cla-section-heading">
              <div>
                <span className="cla-eyebrow">{t.skillsEyebrow}</span>
                <h2>{t.skillsHeading}</h2>
                <p>{t.skillsSub}</p>
              </div>
              <button type="button" className="cla-link-btn" onClick={openTyping}>{t.pinyinBtn} <span>→</span></button>
            </div>
            <div className="cla-hanzi-skill-grid">
              {skillCards.map((skill) => (
                <button
                  key={skill.mode}
                  className={`cla-koala-skill-card tone-${skill.bgTone}`}
                  type="button"
                  onClick={() => handleSkillClick(skill.mode)}
                >
                  <div className="cla-koala-skill-art">
                    <img src={skill.image} alt={skill.title} loading="lazy" />
                  </div>
                  <div className="cla-koala-skill-bottom">
                    <div className="cla-koala-skill-copy">
                      <h3>{skill.title}</h3>
                      <p>{skill.subtitle}</p>
                    </div>
                    <span className="cla-koala-skill-arrow" aria-hidden="true">→</span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <TopicSpotlight />

          <section className="cla-section" id="cla-roadmap">
            <div className="cla-section-heading">
              <div>
                <span className="cla-eyebrow">{t.roadmapEyebrow}</span>
                <h2>{course?.title || "HSK 1 (3.0)"}</h2>
                <p>{t.roadmapSub}</p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {hskCourses.length > 1 && hskCourses.map((c) => {
                  const active = c.code === course?.code;
                  const shortLabel = c.code.toUpperCase().startsWith("HSK2")
                    ? "HSK 2"
                    : c.code.toUpperCase().startsWith("HSK3")
                    ? "HSK 3"
                    : c.code.toUpperCase().startsWith("HSK1")
                    ? "HSK 1"
                    : c.title;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => void handleSelectCourse(c)}
                      style={{
                        padding: "7px 14px",
                        borderRadius: 999,
                        border: active ? "1.5px solid #e65d33" : "1px solid #dfd5cb",
                        background: active ? "#e65d33" : "#fff",
                        color: active ? "#fff" : "#44403c",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      {shortLabel} ({c.total_lessons} bài)
                    </button>
                  );
                })}
                <div className="cla-pill">{t.roadmapPill(completion)}</div>
              </div>
            </div>
            <div className="cla-course-board"><div className="cla-course-board-top"><div>{resolveCourseCover(course) ? <img className="cla-course-cover-thumb" src={resolveCourseCover(course)} alt={course?.title || "Giáo trình HSK"} loading="lazy" /> : <span className="cla-course-marker">{course?.code?.startsWith("HSK2") ? "贰" : course?.code?.startsWith("HSK3") ? "叁" : "壹"}</span>}<div><span>{t.courseStage}</span><h3>{course?.title || t.courseStageTitle}</h3><p>{t.courseStageMeta(plannedCount, publishedCount)}</p></div></div><div className="cla-course-progress" aria-label={`${completion}%`}><span style={{ width: `${completion}%` }} /></div></div>
              <div className="cla-course-lessons">{lessons.length ? lessons.map((lesson, index) => { const done = completed.has(lesson.id); const unlocked = index === 0 || lessons.slice(0, index).every(l => completed.has(l.id)); const percent = cap(progress.find(p => p.lesson_id === lesson.id)?.progress_percent || 0); return <div className="cla-lesson-row" key={lesson.id}><span className="cla-lesson-number">{String(lesson.lesson_number).padStart(2,"0")}</span><div className="cla-lesson-info"><strong>{t.lessonTitle(lesson.lesson_number, lesson.title)}</strong><span>{lesson.objective || t.roadmapSub}</span><small>{t.estMinutes(lesson.estimated_minutes || 15)}</small></div><div className="cla-lesson-side"><span className={cx("cla-status", done ? "cla-done" : unlocked ? "cla-ready" : "cla-locked")}>{done ? t.doneBadge : unlocked ? t.progressBadge(percent) : t.lockedBadge}</span><button type="button" disabled={!unlocked} onClick={() => go(`/learn/${lesson.id}`)}>{done ? t.reviewAction : unlocked ? t.learnAction : t.lockedAction} →</button></div></div>; }) : <p className="cla-empty">{t.noLesson}</p>}
              {Math.max(0,plannedCount-publishedCount) > 0 && <div className="cla-upcoming"><span><strong>{plannedCount-publishedCount}</strong> {lang === "en" ? "upcoming lessons are being reviewed by instructors." : lang === "zh" ? "节后续课程正在由教师审核发布。" : "bài tiếp theo đang được Giảng viên biên soạn và kiểm duyệt."}</span></div>}</div>
            </div>
          </section>

          <section className="cla-typing-banner" id="cla-game"><div><span>{t.gameEyebrow}</span><h2>{t.gameTitle1}<br/><em>{t.gameTitle2}</em></h2><p>{t.gameDesc}</p><button type="button" onClick={() => go("/games")}>{t.gameBtn} <span>→</span></button></div><img className="cla-game-koala" src={koalaCelebrate} alt="Koala vui chơi" loading="lazy"/><span className="cla-game-float" aria-hidden="true">汉</span></section>
        </main>
        <footer className="cla-footer"><div className="cla-footer-grid"><div className="cla-footer-brand"><div><img src={koalaFace} alt="Logo koala"/><strong>Koala Chinese <span>AI</span></strong></div><p>Học tiếng Trung cùng trợ giảng AI 小语. Nội dung giáo trình được Giảng viên kiểm duyệt.</p><small>Đồ án chuyên ngành · HSK 1 (3.0)</small></div><div><h4>KHÁM PHÁ</h4><button type="button" onClick={() => go("/roadmap")}>Lộ trình HSK 1 (3.0)</button><button type="button" onClick={() => go("/onboarding")}>Mục tiêu cá nhân</button><button type="button" onClick={() => scroll("cla-topics")}>Chủ đề mở rộng</button></div><div><h4>LUYỆN TẬP</h4><button type="button" onClick={() => go("/review")}>Ôn tập từ vựng</button><button type="button" onClick={() => go("/adaptive-review")}>Ôn tập thích ứng</button><button type="button" onClick={openTyping}>Mini game gõ Pinyin</button></div><div><h4>THÔNG TIN</h4><p>Ứng dụng phục vụ học tập tiếng Trung theo lộ trình chuẩn HSK.</p></div></div><div className="cla-footer-bottom"><span>© {new Date().getFullYear()} Koala Chinese AI · Học tiếng Trung cùng 小语.</span><button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Lên đầu trang ↑</button></div></footer>
      {notice && <div className="cla-toast" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Đóng">×</button></div>}
    </StudentAppLayout>
  );
}
