import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, apiRequest } from "../services/api";
import brandFace from "../assets/koala/brand-face.png";
import "./AdminDashboardPage.css";

type AdminInfo = {
  id: number;
  email: string;
  full_name: string | null;
  role: string;
};

type AdminStats = {
  total_users: number;
  total_students: number;
  total_teachers: number;
  total_lessons: number;
  total_admins?: number;
  active_users?: number;
  published_lessons?: number;
  draft_lessons?: number;
  total_courses?: number;
};

type AdminUserRow = {
  id: number;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string | null;
};

type AdminCourseRow = {
  id: number;
  code: string;
  title: string;
  level: string;
  is_active: boolean;
  lesson_count: number;
  published_count: number;
};

type AiKeyGroupUsage = {
  id: string;
  label: string;
  configured: boolean;
  key_preview: string;
  requests_today: number;
  requests_total: number;
  prompt_tokens_today: number;
  output_tokens_today: number;
  total_tokens_today: number;
  total_tokens_all_time: number;
  errors_429_today: number;
  errors_other_today: number;
  usage_percent: number;
  daily_limit_estimate: number;
  last_model: string;
  last_error: string;
  last_used_at: string | null;
  status: "healthy" | "warning" | "quota_exceeded" | "not_configured" | "idle";
};

type AiUsageSnapshot = {
  date: string;
  overall_status: "healthy" | "warning" | "quota_exceeded" | "not_configured";
  configured_groups: number;
  requests_today: number;
  requests_total: number;
  tokens_today: number;
  tokens_all_time: number;
  errors_429_today: number;
  daily_limit_per_key: number;
  groups: AiKeyGroupUsage[];
};

type AdminDashboardData = {
  message: string;
  admin: AdminInfo;
  stats: AdminStats;
  users?: AdminUserRow[];
  courses?: AdminCourseRow[];
  ai_usage?: AiUsageSnapshot;
};

const AI_STATUS_META: Record<string, { label: string; cls: string }> = {
  healthy: { label: "✓ Còn hạn mức", cls: "adm-ai-ok" },
  idle: { label: "• Chưa gọi hôm nay", cls: "adm-ai-idle" },
  warning: { label: "⚠ Sắp chạm ngưỡng", cls: "adm-ai-warn" },
  quota_exceeded: { label: "✕ Hết quota (429)", cls: "adm-ai-err" },
  not_configured: { label: "— Chưa cấu hình", cls: "adm-ai-idle" },
};

const ROLE_LABELS: Record<string, string> = {
  student: "Người học",
  teacher: "Giáo viên",
  admin: "Quản trị viên",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "student" | "teacher" | "admin">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [checkingGroup, setCheckingGroup] = useState<string | null>(null);
  const [aiCheckNotice, setAiCheckNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError("");
      setErrorStatus(null);

      const res = (await apiRequest("/admin/dashboard")) as AdminDashboardData;
      setData(res);
      setLastUpdated(new Date());
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorStatus(err.status);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Không thể tải bảng điều khiển quản trị.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const handleLogout = () => {
    localStorage.removeItem("access_token");
    navigate("/login", { replace: true });
  };

  const handleUpdateUser = async (
    userId: number,
    patch: { role?: string; is_active?: boolean }
  ) => {
    setUpdatingUserId(userId);
    setNotice("");
    try {
      await apiRequest(`/admin/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setNotice("Đã cập nhật thông tin tài khoản thành công.");
      await loadDashboard(true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Không thể cập nhật tài khoản.");
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleCheckAiQuota = async (group = "general") => {
    setCheckingGroup(group);
    setAiCheckNotice(null);
    try {
      const res = (await apiRequest("/admin/ai-usage/check", {
        method: "POST",
        body: JSON.stringify({ group }),
      })) as { ok: boolean; message: string; ai_usage?: AiUsageSnapshot };
      setAiCheckNotice({ ok: res.ok, text: res.message });
      if (res.ai_usage) {
        setData((prev) => (prev ? { ...prev, ai_usage: res.ai_usage } : prev));
      }
    } catch (err) {
      setAiCheckNotice({
        ok: false,
        text: err instanceof Error ? err.message : "Chưa kiểm tra được kết nối AI.",
      });
    } finally {
      setCheckingGroup(null);
    }
  };

  const handleResetAiToday = async () => {
    try {
      const res = (await apiRequest("/admin/ai-usage/reset-today", {
        method: "POST",
      })) as { message: string; ai_usage?: AiUsageSnapshot };
      setAiCheckNotice({ ok: true, text: res.message });
      if (res.ai_usage) {
        setData((prev) => (prev ? { ...prev, ai_usage: res.ai_usage } : prev));
      }
    } catch {
      // ignore
    }
  };

  const usersList = data?.users ?? [];
  const coursesList = data?.courses ?? [];

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return usersList.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.full_name || "").toLowerCase().includes(q)
      );
    });
  }, [usersList, roleFilter, searchQuery]);

  if (loading) {
    return (
      <div className="adm-shell">
        <div className="adm-state-card">
          <div className="adm-spinner" />
          <h2>Đang xác thực quyền Quản trị viên...</h2>
          <p>Hệ thống đang kiểm tra quyền truy cập và tổng hợp số liệu nền tảng.</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    const isForbidden = errorStatus === 403;
    const isUnauthorized = errorStatus === 401;
    return (
      <div className="adm-shell">
        <div className="adm-state-card adm-state-denied">
          <div className="adm-denied-badge">
            {isForbidden ? "403 · KIỂM TRA QUYỀN QUẢN TRỊ" : isUnauthorized ? "401 · CHƯA ĐĂNG NHẬP" : "LỖI TRUY CẬP"}
          </div>
          <h2>{isForbidden ? "Truy cập bị từ chối" : "Không thể mở trang quản trị"}</h2>
          <p>
            {error ||
              "Tài khoản hiện tại không có quyền Quản trị viên (admin) để xem số liệu tổng hợp của hệ thống."}
          </p>
          <div className="adm-state-actions">
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              onClick={() => navigate(isUnauthorized ? "/login" : "/dashboard")}
            >
              {isUnauthorized ? "Đăng nhập tài khoản Admin" : "Về bảng học tập"}
            </button>
            {!isUnauthorized && (
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                onClick={handleLogout}
              >
                Đăng xuất để đổi tài khoản
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const { stats, admin } = data;
  const totalUsers = Math.max(0, stats.total_users || 0);
  const totalStudents = Math.max(0, stats.total_students || 0);
  const totalTeachers = Math.max(0, stats.total_teachers || 0);
  const totalAdmins =
    stats.total_admins ?? Math.max(0, totalUsers - totalStudents - totalTeachers);
  const totalLessons = Math.max(0, stats.total_lessons || 0);

  const studentPct = totalUsers > 0 ? Math.round((totalStudents / totalUsers) * 100) : 0;
  const teacherPct = totalUsers > 0 ? Math.round((totalTeachers / totalUsers) * 100) : 0;
  const adminPct = totalUsers > 0 ? Math.max(0, 100 - studentPct - teacherPct) : 0;

  const aiUsage: AiUsageSnapshot = data.ai_usage ?? {
    date: new Date().toISOString().slice(0, 10),
    overall_status: "healthy",
    configured_groups: 6,
    requests_today: 0,
    requests_total: 0,
    tokens_today: 0,
    tokens_all_time: 0,
    errors_429_today: 0,
    daily_limit_per_key: 1500,
    groups: [
      { id: "general", label: "Trợ giảng AI chung (Tutor)", configured: true, key_preview: "Đang chờ tải lại backend", requests_today: 0, requests_total: 0, prompt_tokens_today: 0, output_tokens_today: 0, total_tokens_today: 0, total_tokens_all_time: 0, errors_429_today: 0, errors_other_today: 0, usage_percent: 0, daily_limit_estimate: 1500, last_model: "", last_error: "", last_used_at: null, status: "idle" },
      { id: "speaking", label: "Luyện nói AI (Speaking)", configured: true, key_preview: "Đang chờ tải lại backend", requests_today: 0, requests_total: 0, prompt_tokens_today: 0, output_tokens_today: 0, total_tokens_today: 0, total_tokens_all_time: 0, errors_429_today: 0, errors_other_today: 0, usage_percent: 0, daily_limit_estimate: 1500, last_model: "", last_error: "", last_used_at: null, status: "idle" },
      { id: "listening", label: "Nghe & Video AI (Listening)", configured: true, key_preview: "Đang chờ tải lại backend", requests_today: 0, requests_total: 0, prompt_tokens_today: 0, output_tokens_today: 0, total_tokens_today: 0, total_tokens_all_time: 0, errors_429_today: 0, errors_other_today: 0, usage_percent: 0, daily_limit_estimate: 1500, last_model: "", last_error: "", last_used_at: null, status: "idle" },
      { id: "reading", label: "Đọc hiểu AI (Reading)", configured: true, key_preview: "Đang chờ tải lại backend", requests_today: 0, requests_total: 0, prompt_tokens_today: 0, output_tokens_today: 0, total_tokens_today: 0, total_tokens_all_time: 0, errors_429_today: 0, errors_other_today: 0, usage_percent: 0, daily_limit_estimate: 1500, last_model: "", last_error: "", last_used_at: null, status: "idle" },
      { id: "writing", label: "Luyện viết AI (Writing)", configured: true, key_preview: "Đang chờ tải lại backend", requests_today: 0, requests_total: 0, prompt_tokens_today: 0, output_tokens_today: 0, total_tokens_today: 0, total_tokens_all_time: 0, errors_429_today: 0, errors_other_today: 0, usage_percent: 0, daily_limit_estimate: 1500, last_model: "", last_error: "", last_used_at: null, status: "idle" },
      { id: "pdf", label: "Trích xuất Giáo trình PDF", configured: true, key_preview: "Đang chờ tải lại backend", requests_today: 0, requests_total: 0, prompt_tokens_today: 0, output_tokens_today: 0, total_tokens_today: 0, total_tokens_all_time: 0, errors_429_today: 0, errors_other_today: 0, usage_percent: 0, daily_limit_estimate: 1500, last_model: "", last_error: "", last_used_at: null, status: "idle" },
    ],
  };
  const aiBackendNeedsRestart = !data.ai_usage;

  return (
    <div className="adm-page">
      {/* Top Navigation Bar */}
      <header className="adm-topbar">
        <div className="adm-brand">
          <img src={brandFace} alt="ChineseLearningAI" className="adm-brand-logo" />
          <div>
            <strong>ChineseLearningAI</strong>
            <span>CỔNG QUẢN TRỊ HỆ THỐNG · ADMIN</span>
          </div>
        </div>

        <div className="adm-topbar-right">
          <span className="adm-verified-pill" title="Đã vượt qua lớp xác thực require_admin tại backend">
            <span className="adm-dot" />
            Quyền Quản trị đã xác thực
          </span>
          <button
            type="button"
            className="adm-btn adm-btn-soft"
            onClick={() => navigate("/teacher")}
          >
            Cổng Giáo viên →
          </button>
          <div className="adm-admin-chip">
            <div className="adm-avatar">{(admin.full_name || admin.email).slice(0, 1).toUpperCase()}</div>
            <div>
              <strong>{admin.full_name || "Quản trị viên"}</strong>
              <small>{admin.email}</small>
            </div>
          </div>
          <button type="button" className="adm-btn adm-btn-outline" onClick={handleLogout}>
            Đăng xuất
          </button>
        </div>
      </header>

      <main className="adm-container">
        {/* Hero Header */}
        <section className="adm-hero">
          <div>
            <span className="adm-eyebrow">QUẢN TRỊ NỀN TẢNG · TỔNG QUAN QUY MÔ</span>
            <h1>Bảng điều khiển Quản trị viên</h1>
            <p>
              Theo dõi quy mô nền tảng ChineseLearningAI qua các chỉ số tổng hợp theo thời gian thực.
              Mọi truy vấn đều được kiểm tra quyền <code>admin</code> từ máy chủ trước khi trả về số liệu.
            </p>
          </div>
          <div className="adm-hero-actions">
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              disabled={refreshing}
              onClick={() => void loadDashboard(true)}
            >
              {refreshing ? "Đang cập nhật..." : "↻ Làm mới số liệu"}
            </button>
            {lastUpdated && (
              <span className="adm-updated-at">
                Cập nhật lúc {lastUpdated.toLocaleTimeString("vi-VN")}
              </span>
            )}
          </div>
        </section>

        {notice && (
          <div className="adm-notice" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")}>
              ×
            </button>
          </div>
        )}

        {/* 4 Core KPI Cards */}
        <section className="adm-kpi-grid" aria-label="Số liệu tổng hợp quy mô nền tảng">
          <article className="adm-kpi-card adm-kpi-total">
            <div className="adm-kpi-top">
              <span className="adm-kpi-label">Tổng số tài khoản</span>
              <span className="adm-kpi-icon" aria-hidden="true">👥</span>
            </div>
            <strong className="adm-kpi-value">{totalUsers.toLocaleString("vi-VN")}</strong>
            <span className="adm-kpi-sub">
              {stats.active_users !== undefined
                ? `${stats.active_users} tài khoản đang hoạt động`
                : "Bao gồm người học, giáo viên và quản trị viên"}
            </span>
          </article>

          <article className="adm-kpi-card adm-kpi-students">
            <div className="adm-kpi-top">
              <span className="adm-kpi-label">Số người học</span>
              <span className="adm-kpi-icon" aria-hidden="true">🎓</span>
            </div>
            <strong className="adm-kpi-value">{totalStudents.toLocaleString("vi-VN")}</strong>
            <span className="adm-kpi-sub">Chiếm {studentPct}% tổng số tài khoản</span>
          </article>

          <article className="adm-kpi-card adm-kpi-teachers">
            <div className="adm-kpi-top">
              <span className="adm-kpi-label">Số giáo viên</span>
              <span className="adm-kpi-icon" aria-hidden="true">👩‍🏫</span>
            </div>
            <strong className="adm-kpi-value">{totalTeachers.toLocaleString("vi-VN")}</strong>
            <span className="adm-kpi-sub">Chiếm {teacherPct}% tổng số tài khoản</span>
          </article>

          <article className="adm-kpi-card adm-kpi-lessons">
            <div className="adm-kpi-top">
              <span className="adm-kpi-label">Số bài học</span>
              <span className="adm-kpi-icon" aria-hidden="true">📚</span>
            </div>
            <strong className="adm-kpi-value">{totalLessons.toLocaleString("vi-VN")}</strong>
            <span className="adm-kpi-sub">
              {stats.published_lessons !== undefined
                ? `${stats.published_lessons} đã xuất bản · ${stats.draft_lessons ?? 0} bản nháp`
                : "Tổng số bài học hiện có trên nền tảng"}
            </span>
          </article>
        </section>

        {/* AI Quota & Token Usage Monitor Panel */}
        <section className="adm-panel adm-ai-panel" aria-label="Giám sát lưu lượng và hạn mức AI">
            <div className="adm-panel-head adm-panel-head-wrap">
              <div>
                <div className="adm-ai-title-row">
                  <h2>Giám sát lưu lượng & Hạn mức AI (Gemini API)</h2>
                  <span
                    className={`adm-ai-badge ${
                      AI_STATUS_META[aiUsage.overall_status]?.cls || "adm-ai-idle"
                    }`}
                  >
                    {AI_STATUS_META[aiUsage.overall_status]?.label || "Đang theo dõi"}
                  </span>
                </div>
                <p className="adm-panel-sub">
                  Theo dõi số lượt gọi, lượng token tiêu thụ trong ngày ({aiUsage.date}) và cảnh báo lỗi hết hạn mức <code>429 RESOURCE_EXHAUSTED</code> theo từng nhóm API key.
                </p>
              </div>
              <div className="adm-ai-actions">
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={checkingGroup !== null}
                  onClick={() => void handleCheckAiQuota("general")}
                >
                  {checkingGroup === "general" ? "Đang kiểm tra..." : "⚡ Kiểm tra Quota ngay"}
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-outline"
                  onClick={() => void handleResetAiToday()}
                >
                  ↺ Đặt lại đếm hôm nay
                </button>
                <a
                  href="https://aistudio.google.com/usage"
                  target="_blank"
                  rel="noreferrer"
                  className="adm-btn adm-btn-soft"
                  style={{ textDecoration: "none" }}
                >
                  ↗ Mở Google AI Studio
                </a>
              </div>
            </div>

            {aiBackendNeedsRestart && (
              <div className="adm-ai-alert is-err" role="status">
                <span>
                  ⚠️ Terminal backend <code>uvicorn</code> đang chạy bản cũ nên chưa trả về số liệu AI trực tiếp. Hãy bấm <strong>Ctrl+C</strong> và chạy lại <code>uvicorn app.main:app --host 127.0.0.1 --port 8000</code> rồi bấm <strong>Làm mới số liệu</strong>!
                </span>
              </div>
            )}

            {aiCheckNotice && (
              <div
                className={`adm-ai-alert ${aiCheckNotice.ok ? "is-ok" : "is-err"}`}
                role="status"
              >
                <span>{aiCheckNotice.text}</span>
                <button type="button" onClick={() => setAiCheckNotice(null)}>
                  ×
                </button>
              </div>
            )}

            <div className="adm-ai-summary-grid">
              <div className="adm-ai-stat">
                <span>Lượt gọi AI hôm nay</span>
                <strong>{aiUsage.requests_today.toLocaleString("vi-VN")}</strong>
                <small>Tổng tích lũy: {aiUsage.requests_total.toLocaleString("vi-VN")} lượt</small>
              </div>
              <div className="adm-ai-stat">
                <span>Token tiêu thụ hôm nay</span>
                <strong>{aiUsage.tokens_today.toLocaleString("vi-VN")}</strong>
                <small>Tích lũy: {aiUsage.tokens_all_time.toLocaleString("vi-VN")} token</small>
              </div>
              <div className="adm-ai-stat">
                <span>Cảnh báo hết hạn mức (429)</span>
                <strong className={aiUsage.errors_429_today > 0 ? "adm-text-danger" : ""}>
                  {aiUsage.errors_429_today}
                </strong>
                <small>
                  {aiUsage.errors_429_today > 0
                    ? "Có key chạm giới hạn! Hãy kiểm tra bảng dưới"
                    : "Chưa ghi nhận lỗi hết quota hôm nay"}
                </small>
              </div>
              <div className="adm-ai-stat">
                <span>Nhóm Key đã cấu hình</span>
                <strong>{aiUsage.configured_groups} / {aiUsage.groups.length}</strong>
                <small>Ngưỡng tham chiếu ~{aiUsage.daily_limit_per_key.toLocaleString("vi-VN")} lượt/ngày</small>
              </div>
            </div>

            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Nhóm chức năng AI</th>
                    <th>API Key (.env)</th>
                    <th>Lượt hôm nay / Ước tính</th>
                    <th>Token hôm nay</th>
                    <th>Lỗi 429</th>
                    <th>Trạng thái</th>
                    <th>Kiểm tra</th>
                  </tr>
                </thead>
                <tbody>
                  {aiUsage.groups.map((g) => {
                    const meta = AI_STATUS_META[g.status] || AI_STATUS_META.idle;
                    return (
                      <tr key={g.id}>
                        <td>
                          <div className="adm-user-cell">
                            <strong>{g.label}</strong>
                            {g.last_model && <small>Model gần nhất: {g.last_model}</small>}
                          </div>
                        </td>
                        <td>
                          {g.configured ? (
                            <code className="adm-key-code">{g.key_preview}</code>
                          ) : (
                            <span className="adm-self-tag">Chưa có key</span>
                          )}
                        </td>
                        <td>
                          <div className="adm-usage-meter">
                            <div className="adm-usage-meter-top">
                              <strong>{g.requests_today}</strong>
                              <small>/ {g.daily_limit_estimate} ({g.usage_percent}%)</small>
                            </div>
                            <div className="adm-usage-track">
                              <span
                                className={
                                  g.status === "quota_exceeded"
                                    ? "is-err"
                                    : g.usage_percent >= 80
                                      ? "is-warn"
                                      : ""
                                }
                                style={{ width: `${Math.min(100, g.usage_percent)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          <strong>{g.total_tokens_today.toLocaleString("vi-VN")}</strong>
                          <small style={{ display: "block", color: "#78716c", fontSize: "11px" }}>
                            Vào {g.prompt_tokens_today.toLocaleString("vi-VN")} · Ra {g.output_tokens_today.toLocaleString("vi-VN")}
                          </small>
                        </td>
                        <td>
                          <span className={g.errors_429_today > 0 ? "adm-text-danger" : ""}>
                            {g.errors_429_today}
                          </span>
                        </td>
                        <td>
                          <span className={`adm-ai-badge ${meta.cls}`}>{meta.label}</span>
                          {g.last_error && (
                            <small className="adm-err-hint" title={g.last_error}>
                              {g.last_error}
                            </small>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="adm-mini-btn"
                            disabled={!g.configured || checkingGroup !== null}
                            onClick={() => void handleCheckAiQuota(g.id)}
                          >
                            {checkingGroup === g.id ? "Đang thử..." : "⚡ Test"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

        {/* Distribution & Security Verification Panel */}
        <section className="adm-two-col">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>Cơ cấu tài khoản theo vai trò</h2>
              <span>{totalUsers} tài khoản</span>
            </div>

            <div className="adm-stacked-bar" aria-label="Biểu đồ tỷ lệ vai trò tài khoản">
              <div
                className="adm-bar-seg adm-seg-student"
                style={{ width: `${studentPct}%` }}
                title={`Người học: ${totalStudents} (${studentPct}%)`}
              />
              <div
                className="adm-bar-seg adm-seg-teacher"
                style={{ width: `${teacherPct}%` }}
                title={`Giáo viên: ${totalTeachers} (${teacherPct}%)`}
              />
              <div
                className="adm-bar-seg adm-seg-admin"
                style={{ width: `${adminPct}%` }}
                title={`Quản trị viên: ${totalAdmins} (${adminPct}%)`}
              />
            </div>

            <div className="adm-legend-grid">
              <div className="adm-legend-item">
                <span className="adm-swatch adm-seg-student" />
                <div>
                  <strong>Người học (student)</strong>
                  <small>{totalStudents} tài khoản · {studentPct}%</small>
                </div>
              </div>
              <div className="adm-legend-item">
                <span className="adm-swatch adm-seg-teacher" />
                <div>
                  <strong>Giáo viên (teacher)</strong>
                  <small>{totalTeachers} tài khoản · {teacherPct}%</small>
                </div>
              </div>
              <div className="adm-legend-item">
                <span className="adm-swatch adm-seg-admin" />
                <div>
                  <strong>Quản trị viên (admin)</strong>
                  <small>{totalAdmins} tài khoản · {adminPct}%</small>
                </div>
              </div>
            </div>
          </div>

          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>Kiểm soát truy cập & Bảo mật</h2>
              <span className="adm-ok-tag">✓ Đang bật</span>
            </div>
            <ul className="adm-security-list">
              <li>
                <strong>Xác thực JWT Bearer Token:</strong> Yêu cầu đăng nhập hợp lệ trước khi truy vấn API <code>/admin/dashboard</code>.
              </li>
              <li>
                <strong>Phân quyền vai trò (RBAC):</strong> Middleware <code>require_admin</code> từ chối toàn bộ tài khoản <code>student</code> và <code>teacher</code> bằng mã lỗi <code>HTTP 403 Forbidden</code>.
              </li>
              <li>
                <strong>Phiên quản trị hiện tại:</strong> {admin.email} (ID #{admin.id} · Vai trò: <code>{admin.role}</code>).
              </li>
            </ul>
          </div>
        </section>

        {/* Courses Breakdown (shown when backend returns courses summary) */}
        {coursesList.length > 0 && (
          <section className="adm-panel">
            <div className="adm-panel-head">
              <h2>Tổng quan khóa học & bài học</h2>
              <span>{coursesList.length} khóa học · {totalLessons} bài học</span>
            </div>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Mã khóa</th>
                    <th>Tên khóa học</th>
                    <th>Trình độ</th>
                    <th>Số bài học</th>
                    <th>Đã xuất bản</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {coursesList.map((c) => (
                    <tr key={c.id}>
                      <td><code>{c.code}</code></td>
                      <td><strong>{c.title}</strong></td>
                      <td>{c.level}</td>
                      <td>{c.lesson_count}</td>
                      <td>{c.published_count} / {c.lesson_count}</td>
                      <td>
                        <span className={`adm-status-pill ${c.is_active ? "is-active" : "is-off"}`}>
                          {c.is_active ? "Đang hoạt động" : "Tạm ẩn"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* User Accounts Management Table (shown when backend returns users list) */}
        {usersList.length > 0 && (
          <section className="adm-panel">
            <div className="adm-panel-head adm-panel-head-wrap">
              <div>
                <h2>Danh sách tài khoản hệ thống</h2>
                <p className="adm-panel-sub">
                  Quản trị viên có thể lọc theo vai trò, phân quyền Giáo viên/Học viên hoặc khóa tài khoản.
                </p>
              </div>
              <div className="adm-filter-bar">
                <input
                  type="search"
                  className="adm-search-input"
                  placeholder="Tìm theo email hoặc họ tên..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <div className="adm-role-tabs">
                  {(["all", "student", "teacher", "admin"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`adm-role-tab ${roleFilter === r ? "active" : ""}`}
                      onClick={() => setRoleFilter(r)}
                    >
                      {r === "all" ? "Tất cả" : ROLE_LABELS[r]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Họ tên & Email</th>
                    <th>Vai trò</th>
                    <th>Trạng thái</th>
                    <th>Ngày tạo</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === admin.id;
                    return (
                      <tr key={u.id}>
                        <td>#{u.id}</td>
                        <td>
                          <div className="adm-user-cell">
                            <strong>{u.full_name || "Chưa đặt tên"}</strong>
                            <small>{u.email}</small>
                          </div>
                        </td>
                        <td>
                          <span className={`adm-role-pill adm-role-${u.role}`}>
                            {ROLE_LABELS[u.role] || u.role}
                          </span>
                        </td>
                        <td>
                          <span className={`adm-status-pill ${u.is_active ? "is-active" : "is-off"}`}>
                            {u.is_active ? "Hoạt động" : "Đã khóa"}
                          </span>
                        </td>
                        <td>{formatDate(u.created_at)}</td>
                        <td>
                          {isSelf ? (
                            <span className="adm-self-tag">Tài khoản của bạn</span>
                          ) : (
                            <div className="adm-row-actions">
                              <select
                                value={u.role}
                                disabled={updatingUserId === u.id}
                                aria-label={`Đổi vai trò cho ${u.email}`}
                                className="adm-role-select"
                                onChange={(e) =>
                                  void handleUpdateUser(u.id, { role: e.target.value })
                                }
                              >
                                <option value="student">Người học</option>
                                <option value="teacher">Giáo viên</option>
                                <option value="admin">Quản trị viên</option>
                              </select>
                              <button
                                type="button"
                                disabled={updatingUserId === u.id}
                                className="adm-mini-btn"
                                onClick={() =>
                                  void handleUpdateUser(u.id, { is_active: !u.is_active })
                                }
                              >
                                {u.is_active ? "Khóa" : "Mở khóa"}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="adm-empty-cell">
                        Không tìm thấy tài khoản phù hợp.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
