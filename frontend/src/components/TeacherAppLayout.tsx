import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import { LANGUAGE_OPTIONS, useAppLanguage } from "../services/i18n";
import koalaFace from "../assets/koala/face.webp";
import NotificationBell from "./NotificationBell";
import "./TeacherAppLayout.css";

export type TeacherLessonSummary = {
  id: number;
  course_id: number;
  course_code?: string;
  course_title?: string;
  lesson_number: number;
  title: string;
  objective: string | null;
  is_published?: boolean;
};

type Props = {
  children: ReactNode;
  teacherName?: string | null;
  lessons?: TeacherLessonSummary[];
};

type IconName = "dashboard" | "lessons" | "materials" | "exams" | "analytics" | "student" | "search" | "chevron" | "menu";

function TeacherIcon({ name }: { name: IconName }) {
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
    case "dashboard":
      return <svg {...common}><rect width="7" height="9" x="3" y="3" rx="1.5" /><rect width="7" height="5" x="14" y="3" rx="1.5" /><rect width="7" height="9" x="14" y="12" rx="1.5" /><rect width="7" height="5" x="3" y="16" rx="1.5" /></svg>;
    case "lessons":
      return <svg {...common}><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" /><path d="M8 7h6" /><path d="M8 11h4" /></svg>;
    case "materials":
      return <svg {...common}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M9 13h6" /><path d="M9 17h4" /></svg>;
    case "exams":
      return <svg {...common}><rect width="14" height="18" x="5" y="3" rx="2" /><path d="M9 7h6" /><path d="M9 11h6" /><path d="m9 15 2 2 4-4" /></svg>;
    case "analytics":
      return <svg {...common}><path d="M3 3v18h18" /><path d="M7 16v-5" /><path d="M12 16V8" /><path d="M17 16v-9" /></svg>;
    case "student":
      return <svg {...common}><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>;
    case "search":
      return <svg {...common}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
    case "chevron":
      return <svg {...common} width={14} height={14}><path d="m6 9 6 6 6-6" /></svg>;
    case "menu":
      return <svg {...common}><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></svg>;
  }
}

/**
 * Reusable Searchable Lesson Dropdown (Combobox) so teachers can type to search
 * any lesson by title, lesson number, or course name instead of scrolling a long <select>.
 */
export function TeacherLessonSearchSelect({
  lessons,
  selectedId,
  onSelect,
  placeholder = "Gõ tên bài, số bài hoặc tên khóa để tìm nhanh...",
  disabled = false,
}: {
  lessons: TeacherLessonSummary[];
  selectedId: number | null;
  onSelect: (lesson: TeacherLessonSummary) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [courseCodeFilter, setCourseCodeFilter] = useState("all");
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(
    () => lessons.find((l) => l.id === selectedId) ?? lessons[0] ?? null,
    [lessons, selectedId]
  );

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of lessons) {
      const key = item.course_code || String(item.course_id);
      if (!map.has(key)) map.set(key, item.course_title || `Khóa #${item.course_id}`);
    }
    return Array.from(map.entries());
  }, [lessons]);

  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("vi");
    return lessons.filter((item) => {
      const code = item.course_code || String(item.course_id);
      if (courseCodeFilter !== "all" && code !== courseCodeFilter) return false;
      if (!q) return true;
      const haystack = `bài ${item.lesson_number} ${item.title} ${item.course_title || ""} ${item.objective || ""}`.toLocaleLowerCase("vi");
      return haystack.includes(q);
    });
  }, [lessons, query, courseCodeFilter]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  return (
    <div className="tla-combobox" ref={rootRef}>
      <button
        type="button"
        className={`tla-combobox-trigger ${open ? "is-open" : ""}`}
        disabled={disabled || !lessons.length}
        onClick={() => setOpen((v) => !v)}
      >
        {selected ? (
          <div className="tla-combobox-selected">
            <span className="tla-combobox-num">Bài {selected.lesson_number}</span>
            <strong>{selected.title}</strong>
            <span className="tla-combobox-course">{selected.course_title || `Khóa #${selected.course_id}`}</span>
            <span className={`tla-combobox-status ${selected.is_published ? "is-pub" : ""}`}>
              {selected.is_published ? "Đã xuất bản" : "Bản nháp"}
            </span>
          </div>
        ) : (
          <span className="tla-combobox-empty">Chưa có bài học nào</span>
        )}
        <TeacherIcon name="chevron" />
      </button>

      {open && (
        <div className="tla-combobox-popover" role="dialog" aria-label="Tìm và chọn bài học">
          <div className="tla-combobox-search-row">
            <div className="tla-combobox-input-wrap">
              <TeacherIcon name="search" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
              />
            </div>
            {courseOptions.length > 1 && (
              <select
                value={courseCodeFilter}
                onChange={(e) => setCourseCodeFilter(e.target.value)}
                aria-label="Lọc theo khóa học trong dropdown"
              >
                <option value="all">Tất cả khóa ({lessons.length})</option>
                {courseOptions.map(([code, title]) => (
                  <option key={code} value={code}>
                    {title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="tla-combobox-list" role="listbox">
            {matches.length === 0 ? (
              <p className="tla-combobox-no-match">Không tìm thấy bài học nào khớp với “{query}”.</p>
            ) : (
              matches.map((item) => {
                const active = item.id === selected?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`tla-combobox-option ${active ? "is-active" : ""}`}
                    onClick={() => {
                      onSelect(item);
                      setOpen(false);
                      setQuery("");
                    }}
                  >
                    <span className="tla-opt-badge">{String(item.lesson_number).padStart(2, "0")}</span>
                    <div className="tla-opt-body">
                      <strong>
                        Bài {item.lesson_number}: {item.title}
                      </strong>
                      <small>{item.course_title || `Khóa #${item.course_id}`}</small>
                    </div>
                    <span className={`tla-opt-pill ${item.is_published ? "is-pub" : ""}`}>
                      {item.is_published ? "✓ Xuất bản" : "Nháp"}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TeacherAppLayout({ children, teacherName, lessons: externalLessons }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const { lang, setLang } = useAppLanguage();
  const [mobileNav, setMobileNav] = useState(false);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [internalLessons, setInternalLessons] = useState<TeacherLessonSummary[]>([]);

  const searchRef = useRef<HTMLDivElement | null>(null);
  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  const allLessons = externalLessons ?? internalLessons;

  useEffect(() => {
    if (externalLessons !== undefined) return;
    let live = true;
    apiRequest("/teacher/lessons")
      .then((res) => {
        if (live && Array.isArray(res)) setInternalLessons(res as TeacherLessonSummary[]);
      })
      .catch(() => {
        if (live) setInternalLessons([]);
      });
    return () => {
      live = false;
    };
  }, [externalLessons]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (quickMenuRef.current && !quickMenuRef.current.contains(target)) setQuickMenuOpen(false);
      if (langMenuRef.current && !langMenuRef.current.contains(target)) setLangOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, []);

  const matchedLessons = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("vi");
    if (!q) return allLessons.slice(0, 8);
    return allLessons
      .filter((item) =>
        `bài ${item.lesson_number} ${item.title} ${item.course_title || ""} ${item.objective || ""}`
          .toLocaleLowerCase("vi")
          .includes(q)
      )
      .slice(0, 12);
  }, [allLessons, search]);

  const go = (path: string) => {
    setMobileNav(false);
    setSearchOpen(false);
    setQuickMenuOpen(false);
    navigate(path);
  };

  const path = location.pathname;
  const isCurrent = (target: string) =>
    path === target || (target !== "/teacher" && path.startsWith(`${target}/`)) ? "tla-nav-active" : "";
  const currentLangOption = LANGUAGE_OPTIONS.find((item) => item.code === lang) || LANGUAGE_OPTIONS[0];
  const publishedCount = allLessons.filter((l) => l.is_published).length;

  return (
    <div className="tla-app">
      <aside className={`tla-sidebar ${mobileNav ? "tla-sidebar-open" : ""}`} aria-label="Menu Giảng viên">
        <button className="tla-brand" type="button" onClick={() => go("/teacher")}>
          <span className="tla-brand-seal" aria-hidden="true">师</span>
          <div>
            <strong>
              Koala Chinese <span>AI</span>
            </strong>
            <small>TRUNG TÂM GIẢNG VIÊN</small>
          </div>
        </button>

        <div className="tla-nav-group">
          <span className="tla-nav-caption">QUẢN LÝ CHÍNH</span>
          <nav className="tla-nav" aria-label="Điều hướng Giảng viên">
            <button type="button" className={isCurrent("/teacher")} onClick={() => go("/teacher")}>
              <span className="tla-nav-icon"><TeacherIcon name="dashboard" /></span> Tổng quan hệ thống
            </button>
            <button type="button" className={isCurrent("/teacher/lessons")} onClick={() => go("/teacher/lessons")}>
              <span className="tla-nav-icon"><TeacherIcon name="lessons" /></span> Quản lý bài học
              {allLessons.length > 0 && <em className="tla-nav-count">{allLessons.length}</em>}
            </button>
            <button type="button" className={isCurrent("/teacher/materials")} onClick={() => go("/teacher/materials")}>
              <span className="tla-nav-icon"><TeacherIcon name="materials" /></span> Học liệu &amp; PDF
            </button>
            <button type="button" className={isCurrent("/teacher/exams")} onClick={() => go("/teacher/exams")}>
              <span className="tla-nav-icon"><TeacherIcon name="exams" /></span> Quản lý đề thi HSK
            </button>
            <button type="button" className={isCurrent("/teacher/analytics")} onClick={() => go("/teacher/analytics")}>
              <span className="tla-nav-icon"><TeacherIcon name="analytics" /></span> Thống kê học viên
            </button>
          </nav>
        </div>

        <div className="tla-side-spacer" />

        <div className="tla-side-card">
          <div className="tla-side-card-head">
            <span className="tla-side-seal">课</span>
            <div>
              <h3>Kho bài học</h3>
              <small>{publishedCount} xuất bản · {Math.max(0, allLessons.length - publishedCount)} bản nháp</small>
            </div>
          </div>
          <button type="button" className="tla-student-switch" onClick={() => go("/dashboard")}>
            <TeacherIcon name="student" /> Xem giao diện Học viên
          </button>
        </div>

        <p className="tla-side-credit">Koala Chinese AI · Teacher Studio</p>
      </aside>

      {mobileNav && (
        <button
          type="button"
          className="tla-nav-overlay"
          aria-label="Đóng menu"
          onClick={() => setMobileNav(false)}
        />
      )}

      <div className="tla-main">
        <header className="tla-topbar">
          <div className="tla-topbar-left">
            <button
              type="button"
              className="tla-mobile-menu"
              aria-label="Mở menu"
              onClick={() => setMobileNav((v) => !v)}
            >
              <TeacherIcon name="menu" />
            </button>

            {/* Instant Search & Jump to Any Lesson Dropdown */}
            <div className="tla-header-search" ref={searchRef}>
              <span className="tla-search-icon" aria-hidden="true">
                <TeacherIcon name="search" />
              </span>
              <input
                type="search"
                value={search}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matchedLessons[0]) {
                    go(`/teacher/lessons/${matchedLessons[0].id}`);
                    setSearch("");
                  }
                }}
                placeholder="Tìm nhanh bài học (gõ tên bài, số bài, khóa học) để mở hoặc kiểm duyệt..."
                aria-label="Tìm nhanh bài học"
              />
              {searchOpen && (
                <div className="tla-search-dropdown" role="listbox" aria-label="Kết quả tìm bài học">
                  <div className="tla-search-dropdown-head">
                    <span>
                      {search.trim()
                        ? `Kết quả cho “${search}” (${matchedLessons.length})`
                        : `Chọn nhanh bài học (${allLessons.length} bài)`}
                    </span>
                    <button type="button" onClick={() => go("/teacher/lessons")}>
                      Xem tất cả →
                    </button>
                  </div>
                  {matchedLessons.length === 0 ? (
                    <p className="tla-search-empty">Không tìm thấy bài học phù hợp.</p>
                  ) : (
                    matchedLessons.map((item) => (
                      <div key={item.id} className="tla-search-item">
                        <button
                          type="button"
                          className="tla-search-item-main"
                          onClick={() => {
                            go(`/teacher/lessons/${item.id}`);
                            setSearch("");
                          }}
                        >
                          <span className="tla-search-num">{String(item.lesson_number).padStart(2, "0")}</span>
                          <div>
                            <strong>
                              Bài {item.lesson_number}: {item.title}
                            </strong>
                            <small>{item.course_title || `Khóa #${item.course_id}`}</small>
                          </div>
                        </button>
                        <div className="tla-search-item-actions">
                          <span className={`tla-badge ${item.is_published ? "is-pub" : ""}`}>
                            {item.is_published ? "Xuất bản" : "Nháp"}
                          </span>
                          <button
                            type="button"
                            className="tla-search-publish-btn"
                            onClick={() => {
                              go(`/teacher/lessons/${item.id}`);
                              setSearch("");
                            }}
                          >
                            Mở bài
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="tla-topbar-right">
            {/* Quick Action Dropdown */}
            <div className="tla-dropdown" ref={quickMenuRef}>
              <button
                type="button"
                className={`tla-dropdown-trigger ${quickMenuOpen ? "is-open" : ""}`}
                onClick={() => setQuickMenuOpen((v) => !v)}
              >
                <span>Thao tác nhanh</span>
                <TeacherIcon name="chevron" />
              </button>
              {quickMenuOpen && (
                <div className="tla-dropdown-menu">
                  <button type="button" onClick={() => go("/teacher/lessons")}>
                    📚 Danh sách &amp; Tìm bài học
                  </button>
                  <button type="button" onClick={() => go("/teacher/materials")}>
                    📄 Tải &amp; Trích xuất giáo trình PDF
                  </button>
                  <button type="button" onClick={() => go("/teacher/analytics")}>
                    📊 Thống kê quá trình học của người dùng
                  </button>
                  <hr />
                  <button type="button" onClick={() => go("/dashboard")}>
                    🎓 Chuyển sang góc nhìn Học viên
                  </button>
                </div>
              )}
            </div>

            {/* Language Switcher Dropdown */}
            <div className="tla-dropdown" ref={langMenuRef}>
              <button
                type="button"
                className={`tla-lang-trigger ${langOpen ? "is-open" : ""}`}
                onClick={() => setLangOpen((v) => !v)}
              >
                <span>🌐 {currentLangOption.short}</span>
                <TeacherIcon name="chevron" />
              </button>
              {langOpen && (
                <div className="tla-dropdown-menu tla-lang-menu">
                  {LANGUAGE_OPTIONS.map((option) => (
                    <button
                      key={option.code}
                      type="button"
                      className={option.code === lang ? "is-selected" : ""}
                      onClick={() => {
                        setLang(option.code);
                        setLangOpen(false);
                      }}
                    >
                      <span>{option.label}</span>
                      {option.code === lang && <b>✓</b>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <NotificationBell />

            <div className="tla-profile-chip">
              <img src={koalaFace} alt="" className="tla-avatar-img" />
              <span>{teacherName || "Giảng viên"}</span>
            </div>

            <button
              type="button"
              className="tla-logout"
              onClick={() => {
                localStorage.removeItem("access_token");
                navigate("/login");
              }}
            >
              Đăng xuất
            </button>
          </div>
        </header>

        <div className="tla-content">{children}</div>
      </div>
    </div>
  );
}
