import {
  useState,
  type FormEvent,
} from "react";

import {
  Link,
  useNavigate,
} from "react-router-dom";

import { Capacitor } from "@capacitor/core";
import {
  API_URL,
  apiRequest,
  ApiError,
  getCustomServerUrl,
  setCustomServerUrl,
} from "../services/api";

import AuthShell from "../components/AuthShell";
import { EyeIcon, LockIcon, MailIcon } from "../components/AuthIcons";


type CurrentUser = {
  id: number;
  email: string;
  full_name: string | null;
  role: string;
};


export default function LoginPage() {
  const navigate = useNavigate();

  const [email, setEmail] =
    useState("");

  const [password, setPassword] =
    useState("");

  const [error, setError] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  // UI only: toggles password visibility
  const [showPassword, setShowPassword] =
    useState(false);

  const [rememberMe, setRememberMe] =
    useState(true);

  const isNativeApp = Capacitor.isNativePlatform();
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverDraft, setServerDraft] = useState(() => getCustomServerUrl() || API_URL);
  const [serverNote, setServerNote] = useState("");


  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      // 1. Đăng nhập
      const data = await apiRequest(
        "/auth/login",
        {
          method: "POST",
          body: JSON.stringify({
            email,
            password,
            remember_me: rememberMe,
          }),
        }
      );

      // 2. Lưu token
      localStorage.setItem(
        "access_token",
        data.access_token
      );

      // 3. Lấy thông tin tài khoản
      const currentUser =
        (await apiRequest(
          "/auth/me"
        )) as CurrentUser;

      // 4. Giáo viên
      if (
        currentUser.role === "teacher"
      ) {
        navigate(
          "/teacher",
          {
            replace: true,
          }
        );

        return;
      }

      // 5. Admin
      if (
        currentUser.role === "admin"
      ) {
        navigate(
          "/admin",
          {
            replace: true,
          }
        );

        return;
      }

      // 6. Từ đây trở xuống
      // chỉ dành cho student
      try {
        await apiRequest(
          "/profile/me"
        );

        // Student đã onboarding
        navigate(
          "/dashboard",
          {
            replace: true,
          }
        );
      } catch (profileError) {
        if (
          profileError instanceof ApiError &&
          profileError.status === 404
        ) {
          // Student chưa onboarding
          navigate(
            "/onboarding",
            {
              replace: true,
            }
          );
        } else {
          throw profileError;
        }
      }
    } catch (err) {
      if (err instanceof Error) {
        setError(
          err.message
        );
      } else {
        setError(
          "Đăng nhập thất bại."
        );
      }
    } finally {
      setLoading(false);
    }
  }


  return (
    <AuthShell variant="login">
      <span className="cla-auth-eyebrow">ĐĂNG NHẬP</span>
      <h1>Chào mừng trở lại 👋</h1>
      <p className="cla-auth-sub">
        Đăng nhập để tiếp tục học tiếng Trung cùng Koala 小语.
      </p>

      <form className="cla-auth-form" onSubmit={handleSubmit}>
        <div className="cla-auth-field">
          <label htmlFor="login-email">Email</label>
          <div className="cla-auth-input">
            <MailIcon />
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@example.com"
              required
            />
          </div>
        </div>

        <div className="cla-auth-field">
          <label htmlFor="login-password">Mật khẩu</label>
          <div className="cla-auth-input">
            <LockIcon />
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
              required
            />
            <button
              type="button"
              className="cla-auth-eye"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              aria-pressed={showPassword}
            >
              <EyeIcon off={showPassword} />
            </button>
          </div>
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            color: "#57534e",
            cursor: "pointer",
            marginTop: -2,
            marginBottom: 4,
            userSelect: "none",
          }}
        >
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            style={{ width: 16, height: 16, accentColor: "#ff584f", cursor: "pointer" }}
          />
          <span>Ghi nhớ đăng nhập (30 ngày)</span>
        </label>

        {error && (
          <div className="cla-auth-error" role="alert">
            {error}
          </div>
        )}

        <button
          type="submit"
          className="cla-auth-submit"
          disabled={loading}
          aria-busy={loading}
        >
          {loading && <span className="cla-auth-spinner" aria-hidden="true" />}
          {loading ? "Đang đăng nhập..." : "Đăng nhập"}
        </button>
      </form>

      <p className="cla-auth-switch">
        Chưa có tài khoản?
        <Link to="/register">Đăng ký</Link>
      </p>

      {isNativeApp && (
        <div style={{ marginTop: 14, textAlign: "center" }}>
          <button
            type="button"
            onClick={() => setShowServerConfig((v) => !v)}
            style={{
              border: 0,
              background: "transparent",
              color: "#78716c",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              textDecoration: "underline",
            }}
          >
            ⚙️ {showServerConfig ? "Ẩn cài đặt máy chủ" : `Đổi địa chỉ máy chủ (${API_URL})`}
          </button>

          {showServerConfig && (
            <div
              style={{
                marginTop: 10,
                padding: 12,
                borderRadius: 12,
                background: "#faf6f0",
                border: "1px solid #eadfd2",
                textAlign: "left",
              }}
            >
              <label
                htmlFor="custom-server-url"
                style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#44403c", marginBottom: 6 }}
              >
                Địa chỉ Server Cloud (HTTPS) hoặc Wi-Fi LAN:
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  id="custom-server-url"
                  type="url"
                  value={serverDraft}
                  onChange={(e) => setServerDraft(e.target.value)}
                  placeholder="https://chinese-learning-ai.onrender.com"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: "8px 10px",
                    borderRadius: 9,
                    border: "1px solid #d6ccc2",
                    fontSize: 14,
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const saved = setCustomServerUrl(serverDraft);
                    setServerNote(saved ? `Đã lưu: ${saved}. Đang kết nối lại...` : "Đã khôi phục mặc định...");
                    window.setTimeout(() => window.location.reload(), 350);
                  }}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 9,
                    border: 0,
                    background: "#c83e31",
                    color: "#fff",
                    fontWeight: 800,
                    fontSize: 12.5,
                    cursor: "pointer",
                  }}
                >
                  Lưu
                </button>
              </div>
              {serverNote && (
                <p style={{ margin: "6px 0 0", fontSize: 11.5, color: "#15803d", fontWeight: 700 }}>
                  {serverNote}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </AuthShell>
  );
}