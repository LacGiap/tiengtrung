/** Student navigation shared by Dashboard, Roadmap and Course Library.
 * One sidebar/topbar, with the active item determined by the current route.
 * Does not infer access to an unpublished lesson.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import { LANGUAGE_OPTIONS, useAppLanguage, type AppLanguage } from "../services/i18n";
import { AvatarContext, useAccountAvatar } from "./ProfileAvatar";
import {
  fetchGamificationState,
  getKoalaSkinById,
  readLocalGamificationState,
} from "../utils/koalaSkins";
import brandFace from "../assets/koala/brand-face.png";
import MobilePwaBar from "./MobilePwaBar";
import AppDownloadQrModal from "./AppDownloadQrModal";
import NotificationBell from "./NotificationBell";
import "../pages/DashboardRedesign.css";
import "../pages/DashboardKoala.css";

export type StudentSearchLesson = {
  id: number;
  lesson_number: number;
  title: string;
  objective?: string | null;
};

type Props = {
  children: ReactNode;
  name?: string | null;
  publishedCount?: number;
  plannedCount?: number;
  completedCount?: number;
  searchLessons?: StudentSearchLesson[];
  activeLessonId?: number | null;
};

type CatalogResult = {
  courses: Array<{ lessons: Array<{ id: number | null; lesson_number: number; title: string; available: boolean }> }>;
};

type IconName = "learn" | "roadmap" | "review" | "library" | "exams" | "profile" | "games" | "shop" | "goals" | "search" | "menu" | "video" | "speaking";

function NavIcon({ name }: { name: IconName }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "learn":
      return <svg {...common}><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h6"/><path d="M8 11h4"/></svg>;
    case "roadmap":
      return <svg {...common}><circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.5 7.5 15.5 16.5"/><path d="M18 6h-5a3 3 0 0 0-3 3v1"/></svg>;
    case "review":
      return <svg {...common}><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>;
    case "library":
      return <svg {...common}><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>;
    case "exams":
      return <svg {...common}><rect width="14" height="18" x="5" y="3" rx="2"/><path d="M9 7h6"/><path d="M9 11h6"/><path d="m9 15 2 2 4-4"/></svg>;
    case "profile":
      return <svg {...common}><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>;
    case "video":
      return <svg {...common}><rect width="18" height="14" x="3" y="5" rx="2.5"/><path d="m10 9 5 3-5 3V9Z"/></svg>;
    case "speaking":
      return <svg {...common}><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v5"/><path d="M8 22h8"/></svg>;
    case "games":
      return <svg {...common}><rect width="20" height="12" x="2" y="6" rx="3"/><path d="M6 12h4"/><path d="M8 10v4"/><circle cx="15" cy="11" r="1"/><circle cx="17" cy="13" r="1"/></svg>;
    case "shop":
      return <svg {...common}><path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/></svg>;
    case "goals":
      return <svg {...common}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>;
    case "search":
      return <svg {...common}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>;
    case "menu":
      return <svg {...common}><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></svg>;
  }
}

const LAYOUT_TEXT: Record<AppLanguage, {
  brandSub: string;
  groupCurriculum: string;
  groupPractice: string;
  groupPersonal: string;
  navDashboard: string;
  navRoadmap: string;
  navLibrary: string;
  navExams: string;
  navSpeaking: string;
  navVideos: string;
  navReview: string;
  navMyVocab: string;
  navGames: string;
  navGoals: string;
  navProfile: string;
  navShop: string;
  standardCourse: string;
  openRoadmap: string;
  credit: string;
  searchPlaceholder: string;
  noSearchMatch: string;
  lessonWord: string;
  defaultStudent: string;
  logout: string;
}> = {
  vi: {
    brandSub: "HỌC TIẾNG TRUNG CÙNG 小语",
    groupCurriculum: "CHƯƠNG TRÌNH HỌC",
    groupPractice: "LUYỆN TẬP & THỰC HÀNH",
    groupPersonal: "CÁ NHÂN",
    navDashboard: "Tổng quan",
    navRoadmap: "Lộ trình học tập",
    navLibrary: "Kho khóa học",
    navExams: "Thi thử HSK",
    navSpeaking: "Luyện giao tiếp AI",
    navVideos: "Học qua Video",
    navReview: "Ôn tập ngắt quãng",
    navMyVocab: "Sổ tay từ vựng",
    navGames: "Trò chơi từ vựng",
    navGoals: "Mục tiêu & Cá nhân hóa",
    navProfile: "Hồ sơ học tập",
    navShop: "Cửa hàng & Xếp hạng",
    standardCourse: "Giáo trình chuẩn",
    openRoadmap: "Mở lộ trình",
    credit: "Koala Chinese AI · Đồ án chuyên ngành",
    searchPlaceholder: "Tìm bài học, từ vựng, chủ đề...",
    noSearchMatch: "Chưa tìm thấy bài đã xuất bản phù hợp.",
    lessonWord: "Bài",
    defaultStudent: "Học viên",
    logout: "Đăng xuất",
  },
  en: {
    brandSub: "LEARN CHINESE WITH 小语",
    groupCurriculum: "CURRICULUM",
    groupPractice: "PRACTICE & SKILLS",
    groupPersonal: "PERSONAL",
    navDashboard: "Overview",
    navRoadmap: "Learning Roadmap",
    navLibrary: "Course Library",
    navExams: "HSK Mock Exams",
    navSpeaking: "AI Speaking Practice",
    navVideos: "Video Learning",
    navReview: "Spaced Review (SRS)",
    navMyVocab: "Vocabulary Notebook",
    navGames: "Vocabulary Games",
    navGoals: "Goals & Personalization",
    navProfile: "Learning Profile",
    navShop: "Shop & Leaderboard",
    standardCourse: "Official Curriculum",
    openRoadmap: "Open Roadmap",
    credit: "Koala Chinese AI · Capstone Project",
    searchPlaceholder: "Search lessons, vocabulary, topics...",
    noSearchMatch: "No published lessons found.",
    lessonWord: "Lesson",
    defaultStudent: "Learner",
    logout: "Log out",
  },
  zh: {
    brandSub: "与小语一起学中文",
    groupCurriculum: "核心课程",
    groupPractice: "技能训练",
    groupPersonal: "个人中心",
    navDashboard: "学习总览",
    navRoadmap: "学习路线",
    navLibrary: "课程资料库",
    navExams: "HSK 模拟考试",
    navSpeaking: "AI 口语对话",
    navVideos: "情景视频课",
    navReview: "间隔复习",
    navMyVocab: "我的生词本",
    navGames: "词汇小游戏",
    navGoals: "学习目标与定制",
    navProfile: "学习档案",
    navShop: "装扮与排行榜",
    standardCourse: "标准教材",
    openRoadmap: "查看路线",
    credit: "Koala Chinese AI · 毕业设计项目",
    searchPlaceholder: "搜索课程、词汇、主题...",
    noSearchMatch: "未找到匹配的已发布课程。",
    lessonWord: "第",
    defaultStudent: "学员",
    logout: "退出登录",
  },
};

export default function StudentAppLayout({
  children, name, publishedCount, completedCount,
  searchLessons,
}: Props) {
  const navigate = useNavigate();
  const avatar = useAccountAvatar();
  const location = useLocation();
  const { lang, setLang } = useAppLanguage();
  const t = LAYOUT_TEXT[lang];
  const [mobileNav, setMobileNav] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState("");
  const [catalogLessons, setCatalogLessons] = useState<StudentSearchLesson[]>([]);
  const [notice, setNotice] = useState("");
  const [gamState, setGamState] = useState(() => readLocalGamificationState());
  const streakDays = gamState.streak_days;
  const coins = gamState.coins;
  const equippedSkinId = gamState.equipped_skin;

  useEffect(() => {
    let live = true;
    void fetchGamificationState().then((res) => {
      if (!live) return;
      setGamState(res);
      if (Number(res.streak_bonus_claimed) > 0) {
        setNotice(
          `🔥 Điểm danh chuỗi ${res.streak_days} ngày liên tiếp! +${res.streak_bonus_claimed} Xu Koala`
        );
      }
    });
    const onUpdated = () => {
      if (live) setGamState(readLocalGamificationState());
    };
    window.addEventListener("koala-gamification-updated", onUpdated);
    return () => {
      live = false;
      window.removeEventListener("koala-gamification-updated", onUpdated);
    };
  }, []);

  const equippedSkin = getKoalaSkinById(equippedSkinId);

  useEffect(() => {
    if (!langOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [langOpen]);

  useEffect(() => {
    if (searchLessons !== undefined) return;
    let live = true;
    apiRequest("/catalog/courses")
      .then((result) => {
        if (!live) return;
        const catalog = result as CatalogResult;
        setCatalogLessons((catalog.courses || []).flatMap(c => c.lessons || [])
          .filter(l => l.available && l.id !== null)
          .map(l => ({ id: l.id!, lesson_number: l.lesson_number, title: l.title })));
      })
      .catch(() => { if (live) setCatalogLessons([]); });
    return () => { live = false; };
  }, [searchLessons]);

  const matchedLessons = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("vi");
    if (!query) return [];
    return (searchLessons ?? catalogLessons)
      .filter(l => `${l.lesson_number} ${l.title} ${l.objective || ""}`.toLocaleLowerCase("vi").includes(query))
      .slice(0, 12);
  }, [search, searchLessons, catalogLessons]);

  useEffect(() => { setMobileNav(false); setSearch(""); }, [location.pathname]);
  useEffect(() => {
    if (location.pathname !== "/dashboard" || !location.hash) return;
    const anchor = location.hash.slice(1);
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.pathname, location.hash]);

  const go = (path: string) => { setMobileNav(false); navigate(path); };
  const scroll = (id: string) => {
    setMobileNav(false);
    if (location.pathname === "/dashboard") {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      navigate(`/dashboard#${id}`);
    }
  };
  const home = location.pathname === "/dashboard";
  const isCurrent = (path: string) => location.pathname === path ? "cla-nav-active" : undefined;
  const isReview = location.pathname === "/review" || location.pathname === "/adaptive-review" ? "cla-nav-active" : undefined;
  const isExams = location.pathname === "/exams" || location.pathname.startsWith("/exams/") ? "cla-nav-active" : undefined;

  const currentLangOption = LANGUAGE_OPTIONS.find((item) => item.code === lang) || LANGUAGE_OPTIONS[0];
  const courseProgressLine =
    publishedCount !== undefined
      ? lang === "en"
        ? `${completedCount ?? 0}/${publishedCount} unlocked lessons completed`
        : lang === "zh"
          ? `已完成 ${completedCount ?? 0}/${publishedCount} 节已开放课程`
          : `${completedCount ?? 0}/${publishedCount} bài đã mở hoàn thành`
      : lang === "en"
        ? "Instructor-verified HSK 1 learning path"
        : lang === "zh"
          ? "教师审核发布的标准课程路线"
          : "Lộ trình bài học đã được Giảng viên phê duyệt";

  return (
    <div className="cla-app">
      <aside className={`cla-sidebar ${mobileNav ? "cla-sidebar-open" : ""}`} aria-label="Menu học tập">
        <button className="cla-brand" onClick={() => go("/dashboard")} type="button">
          <img className="cla-brand-face" src={brandFace} alt="" />
          <span><strong>Koala Chinese <span>AI</span></strong><small>{t.brandSub}</small></span>
        </button>

        <div className="cla-nav-group">
          <span className="cla-nav-caption">{t.groupCurriculum}</span>
          <nav className="cla-nav" aria-label="Chương trình học">
            <button className={isCurrent("/dashboard")} type="button" onClick={() => home ? scroll("cla-top") : go("/dashboard")}>
              <span className="cla-nav-icon"><NavIcon name="learn" /></span> {t.navDashboard}
            </button>
            <button className={isCurrent("/roadmap")} type="button" onClick={() => go("/roadmap")}>
              <span className="cla-nav-icon"><NavIcon name="roadmap" /></span> {t.navRoadmap}
            </button>
            <button className={isCurrent("/library")} type="button" onClick={() => go("/library")}>
              <span className="cla-nav-icon"><NavIcon name="library" /></span> {t.navLibrary}
            </button>
            <button className={isExams} type="button" onClick={() => go("/exams")}>
              <span className="cla-nav-icon"><NavIcon name="exams" /></span> {t.navExams}
            </button>
          </nav>
        </div>

        <div className="cla-nav-group">
          <span className="cla-nav-caption">{t.groupPractice}</span>
          <nav className="cla-nav cla-nav-secondary" aria-label="Luyện tập và thực hành">
            <button className={isCurrent("/speaking")} type="button" onClick={() => go("/speaking")}>
              <span className="cla-nav-icon"><NavIcon name="speaking" /></span> {t.navSpeaking}
            </button>
            <button className={isCurrent("/videos")} type="button" onClick={() => go("/videos")}>
              <span className="cla-nav-icon"><NavIcon name="video" /></span> {t.navVideos}
            </button>
            <button className={isReview} type="button" onClick={() => go("/review")}>
              <span className="cla-nav-icon"><NavIcon name="review" /></span> {t.navReview}
            </button>
            <button type="button" className={isCurrent("/vocabulary")} aria-current={location.pathname === "/vocabulary" ? "page" : undefined} onClick={() => go("/vocabulary")}>
              <span className="cla-nav-icon"><NavIcon name="library" /></span> {t.navMyVocab}
            </button>
            <button type="button" className={isCurrent("/games")} aria-current={location.pathname === "/games" ? "page" : undefined} onClick={() => go("/games")}>
              <span className="cla-nav-icon"><NavIcon name="games" /></span> {t.navGames}
            </button>
          </nav>
        </div>

        <div className="cla-nav-group">
          <span className="cla-nav-caption">{t.groupPersonal}</span>
          <nav className="cla-nav cla-nav-secondary" aria-label="Cá nhân">
            <button type="button" className={isCurrent("/onboarding")} onClick={() => go("/onboarding")}>
              <span className="cla-nav-icon"><NavIcon name="goals" /></span> {t.navGoals}
            </button>
            <button className={isCurrent("/profile")} type="button" onClick={() => go("/profile")}>
              <span className="cla-nav-icon"><NavIcon name="profile" /></span> {t.navProfile}
            </button>
            <button
              type="button"
              className={location.pathname === "/shop" || location.pathname === "/leaderboard" ? "cla-nav-active" : undefined}
              onClick={() => go("/shop")}
            >
              <span className="cla-nav-icon"><NavIcon name="shop" /></span> {t.navShop}
            </button>
          </nav>
        </div>

        <div className="cla-side-spacer" />
        <div className="cla-side-course">
          <div className="cla-side-course-head">
            <span className="cla-side-seal">壹</span>
            <div>
              <h3>HSK 1 <em>(3.0)</em></h3>
              <small>{t.standardCourse}</small>
            </div>
          </div>
          <p>{courseProgressLine}</p>
          <button type="button" onClick={() => go("/roadmap")}>{t.openRoadmap} <span>→</span></button>
        </div>
        <button
          type="button"
          className="cla-side-mobile-logout"
          onClick={() => {
            localStorage.removeItem("access_token");
            go("/login");
          }}
        >
          {t.logout}
        </button>
        <p className="cla-side-credit">{t.credit}</p>
      </aside>
      {mobileNav && <button className="cla-nav-overlay" type="button" aria-label="Đóng menu" onClick={() => setMobileNav(false)} />}
      <div className="cla-main" id="cla-top">
        <header className="cla-topbar">
          <div className="cla-topbar-left">
            <button className="cla-mobile-menu" type="button" onClick={() => setMobileNav(v => !v)} aria-label="Mở menu"><NavIcon name="menu" /></button>
            <div className="cla-header-search">
              <span className="cla-search-icon" aria-hidden="true"><NavIcon name="search" /></span>
              <input aria-label={t.searchPlaceholder} placeholder={t.searchPlaceholder} value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && matchedLessons[0]) { go(`/learn/${matchedLessons[0].id}`); setSearch(""); } }} />
              {search.trim() && <div className="cla-search-results" role="status">
                {matchedLessons.length ? matchedLessons.map(l => <button key={l.id} type="button" onClick={() => { go(`/learn/${l.id}`); setSearch(""); }}>{lang === "zh" ? `第${l.lesson_number}课` : `${t.lessonWord} ${l.lesson_number}`}: {l.title} <span>→</span></button>) : <p>{t.noSearchMatch}</p>}
              </div>}
            </div>
          </div>
          <div className="cla-topbar-right">
            <div className="cla-lang-switcher" ref={langMenuRef}>
              <button
                type="button"
                className={`cla-lang-trigger ${langOpen ? "is-open" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                onClick={() => setLangOpen((v) => !v)}
              >
                <svg className="cla-lang-globe" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
                  <path d="M2 12h20" />
                </svg>
                <span>{currentLangOption.short}</span>
                <svg className="cla-lang-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={langOpen ? "m18 15-6-6-6 6" : "m6 9 6 6 6-6"} />
                </svg>
              </button>
              {langOpen && (
                <div className="cla-lang-menu" role="listbox" aria-label="Chọn ngôn ngữ hiển thị">
                  {LANGUAGE_OPTIONS.map((option) => {
                    const selected = option.code === lang;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`cla-lang-option ${selected ? "is-selected" : ""}`}
                        onClick={() => {
                          setLang(option.code);
                          setLangOpen(false);
                        }}
                      >
                        <span>{option.label}</span>
                        {selected && <span className="cla-lang-check" aria-hidden="true">✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <NotificationBell />

            <button
              type="button"
              className="cla-streak-pill"
              onClick={() => go("/shop")}
              title="Chuỗi ngày đăng nhập học liên tiếp"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 12px",
                borderRadius: "999px",
                border: "1.5px solid #fed7aa",
                background: "#fff7ed",
                color: "#c2410c",
                fontSize: "12.5px",
                fontWeight: 900,
                cursor: "pointer",
              }}
            >
              <span>🔥</span>
              <span>{streakDays} ngày</span>
            </button>

            <button
              type="button"
              className="cla-coin-pill"
              onClick={() => go("/shop")}
              title="Xu Koala · Bấm để mở Tủ đồ Skin & Bảng xếp hạng"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "5px 12px",
                borderRadius: "999px",
                border: "1.5px solid #fde68a",
                background: "#fffbeb",
                color: "#b45309",
                fontSize: "12.5px",
                fontWeight: 900,
                cursor: "pointer",
              }}
            >
              <img
                src={equippedSkin.image}
                alt={equippedSkin.name}
                style={{
                  width: "22px",
                  height: "22px",
                  borderRadius: "50%",
                  objectFit: "cover",
                  border: "1.5px solid #f59e0b",
                }}
              />
              <span>🪙 {coins.toLocaleString("vi-VN")} Xu</span>
            </button>

            <button className="cla-profile-chip" type="button" onClick={() => go("/profile")} title={t.navProfile}>
              <img className="cla-avatar-img" src={avatar.src} alt="" />
              <span className="cla-profile-name">{name || t.defaultStudent}</span>
            </button>
            {!Capacitor.isNativePlatform() && <button
              type="button"
              className="cla-download-app-btn"
              onClick={() => setShowQrModal(true)}
              title="Quét mã QR để tải ứng dụng về điện thoại"
            >
              <span aria-hidden="true">📲</span>
              <span className="cla-download-app-text">
                {lang === "en" ? "Get App" : lang === "zh" ? "下载App" : "Tải App"}
              </span>
            </button>}
            <button type="button" className="cla-logout" onClick={() => { localStorage.removeItem("access_token"); go("/login"); }}>{t.logout}</button>
          </div>
        </header>
        <AvatarContext.Provider value={avatar}>{children}</AvatarContext.Provider>
      </div>
      <MobilePwaBar />
      <AppDownloadQrModal open={showQrModal} onClose={() => setShowQrModal(false)} />
      {notice && <div className="cla-toast" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Đóng">×</button></div>}
    </div>
  );
}
