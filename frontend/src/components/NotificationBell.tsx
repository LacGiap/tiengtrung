import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import { useAppLanguage, type AppLanguage } from "../services/i18n";
import "./NotificationBell.css";

export type NotificationCategory = "progress" | "srs" | "gamification" | "ai_tutor" | "teacher";

export type NotificationItem = {
  key: string;
  category: NotificationCategory;
  badge_label: string;
  title: string;
  message: string;
  action_url: string;
  action_label: string;
  created_at: string;
  is_read: boolean;
  priority: number;
};

type NotificationsResponse = {
  unread_count: number;
  total_count: number;
  items: NotificationItem[];
};

type FilterTab = "all" | "unread" | "study" | "ai_gam" | "teacher";

const BELL_TEXT: Record<
  AppLanguage,
  {
    title: string;
    markAllRead: string;
    tabAll: string;
    tabUnread: string;
    tabStudy: string;
    tabAiGam: string;
    tabTeacher: string;
    emptyUnread: string;
    emptyAll: string;
    justNow: string;
    minsAgo: (m: number) => string;
    hoursAgo: (h: number) => string;
    daysAgo: (d: number) => string;
  }
> = {
  vi: {
    title: "Thông báo học tập",
    markAllRead: "✓ Đánh dấu đã đọc",
    tabAll: "Tất cả",
    tabUnread: "Chưa đọc",
    tabStudy: "Học tập",
    tabAiGam: "AI & Xu",
    tabTeacher: "Giảng viên",
    emptyUnread: "Bạn đã xem hết mọi thông báo mới!",
    emptyAll: "Chưa có thông báo nào trong mục này.",
    justNow: "Vừa xong",
    minsAgo: (m) => `${m} phút trước`,
    hoursAgo: (h) => `${h} giờ trước`,
    daysAgo: (d) => `${d} ngày trước`,
  },
  en: {
    title: "Notifications",
    markAllRead: "✓ Mark all read",
    tabAll: "All",
    tabUnread: "Unread",
    tabStudy: "Study",
    tabAiGam: "AI & Coins",
    tabTeacher: "Teacher",
    emptyUnread: "You're all caught up!",
    emptyAll: "No notifications in this category yet.",
    justNow: "Just now",
    minsAgo: (m) => `${m}m ago`,
    hoursAgo: (h) => `${h}h ago`,
    daysAgo: (d) => `${d}d ago`,
  },
  zh: {
    title: "学习通知",
    markAllRead: "✓ 全部已读",
    tabAll: "全部",
    tabUnread: "未读",
    tabStudy: "学习",
    tabAiGam: "AI与金币",
    tabTeacher: "教师公告",
    emptyUnread: "所有新通知都已读完啦！",
    emptyAll: "该分类暂无通知。",
    justNow: "刚刚",
    minsAgo: (m) => `${m}分钟前`,
    hoursAgo: (h) => `${h}小时前`,
    daysAgo: (d) => `${d}天前`,
  },
};

const CATEGORY_ICON: Record<NotificationCategory, string> = {
  progress: "📖",
  srs: "🧠",
  gamification: "🔥",
  ai_tutor: "💡",
  teacher: "📢",
};

export default function NotificationBell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { lang } = useAppLanguage();
  const t = BELL_TEXT[lang];

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  const loadNotifications = useCallback(async (force = false) => {
    const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
    if (!token) return;
    const now = Date.now();
    if (!force && now - lastFetchedAtRef.current < 1_500) return;
    lastFetchedAtRef.current = now;
    setLoading(true);
    try {
      const res = (await apiRequest("/notifications")) as NotificationsResponse;
      if (res && Array.isArray(res.items)) {
        setItems(res.items);
      }
    } catch {
      /* keep existing cached notifications */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications(false);
  }, [location.pathname, loadNotifications]);

  useEffect(() => {
    const onRefresh = () => void loadNotifications(true);
    window.addEventListener("koala-gamification-updated", onRefresh);
    window.addEventListener("clai:koala:position-saved", onRefresh);
    window.addEventListener("clai:notifications-refresh", onRefresh);
    return () => {
      window.removeEventListener("koala-gamification-updated", onRefresh);
      window.removeEventListener("clai:koala:position-saved", onRefresh);
      window.removeEventListener("clai:notifications-refresh", onRefresh);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items]);

  const filteredItems = useMemo(() => {
    switch (filter) {
      case "unread":
        return items.filter((n) => !n.is_read);
      case "study":
        return items.filter((n) => n.category === "progress" || n.category === "srs");
      case "ai_gam":
        return items.filter((n) => n.category === "ai_tutor" || n.category === "gamification");
      case "teacher":
        return items.filter((n) => n.category === "teacher");
      default:
        return items;
    }
  }, [items, filter]);

  const formatRelativeTime = (iso: string) => {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return t.justNow;
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 90) return t.justNow;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return t.minsAgo(mins);
    const hours = Math.floor(mins / 60);
    if (hours < 24) return t.hoursAgo(hours);
    const days = Math.floor(hours / 24);
    return t.daysAgo(days);
  };

  const handleToggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadNotifications(true);
    }
  };

  const handleSelectNotification = async (item: NotificationItem) => {
    setOpen(false);
    if (!item.is_read) {
      setItems((prev) => prev.map((x) => (x.key === item.key ? { ...x, is_read: true } : x)));
      apiRequest("/notifications/read", {
        method: "POST",
        body: JSON.stringify({ key: item.key }),
      }).catch(() => undefined);
    }
    if (item.action_url) {
      navigate(item.action_url);
    }
  };

  const handleMarkAllRead = async () => {
    const unreadKeys = items.filter((x) => !x.is_read).map((x) => x.key);
    if (!unreadKeys.length) return;
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    try {
      await apiRequest("/notifications/read-all", {
        method: "POST",
        body: JSON.stringify({ keys: unreadKeys }),
      });
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="nb-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`nb-trigger ${open ? "is-open" : ""} ${unreadCount > 0 ? "has-unread" : ""}`}
        onClick={handleToggleOpen}
        aria-label={t.title}
        aria-expanded={open}
        title={t.title}
      >
        <svg
          className="nb-bell-svg"
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="nb-badge" aria-label={`${unreadCount} thông báo chưa đọc`}>
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="nb-mobile-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
          <section className="nb-popover" role="dialog" aria-label={t.title}>
            <header className="nb-head">
              <div className="nb-head-title">
                <strong>{t.title}</strong>
                {unreadCount > 0 && <span className="nb-head-count">{unreadCount}</span>}
              </div>
              <div className="nb-head-actions">
                {unreadCount > 0 && (
                  <button type="button" className="nb-mark-all" onClick={() => void handleMarkAllRead()}>
                    {t.markAllRead}
                  </button>
                )}
                <button
                  type="button"
                  className="nb-close-mobile"
                  onClick={() => setOpen(false)}
                  aria-label="Đóng"
                >
                  ×
                </button>
              </div>
            </header>

            <div className="nb-tabs" role="tablist">
              {(
                [
                  ["all", t.tabAll],
                  ["unread", t.tabUnread],
                  ["study", t.tabStudy],
                  ["ai_gam", t.tabAiGam],
                  ["teacher", t.tabTeacher],
                ] as Array<[FilterTab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`nb-tab ${filter === key ? "is-active" : ""}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="nb-list">
              {loading && items.length === 0 ? (
                <div className="nb-empty">⏳ Đang tải thông báo...</div>
              ) : filteredItems.length === 0 ? (
                <div className="nb-empty">
                  <span>✨</span>
                  <p>{filter === "unread" ? t.emptyUnread : t.emptyAll}</p>
                </div>
              ) : (
                filteredItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`nb-item cat-${item.category} ${item.is_read ? "is-read" : "is-unread"}`}
                    onClick={() => void handleSelectNotification(item)}
                  >
                    <div className={`nb-item-icon cat-${item.category}`} aria-hidden="true">
                      {CATEGORY_ICON[item.category]}
                    </div>
                    <div className="nb-item-body">
                      <div className="nb-item-meta">
                        <span className={`nb-cat-pill cat-${item.category}`}>{item.badge_label}</span>
                        <time className="nb-time">{formatRelativeTime(item.created_at)}</time>
                      </div>
                      <strong className="nb-item-title">{item.title}</strong>
                      <p className="nb-item-msg">{item.message}</p>
                      <span className="nb-item-cta">{item.action_label}</span>
                    </div>
                    {!item.is_read && <span className="nb-unread-dot" aria-hidden="true" />}
                  </button>
                ))
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
