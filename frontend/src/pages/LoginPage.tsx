import {
  useState,
  type FormEvent,
} from "react";

import {
  Link,
  useNavigate,
} from "react-router-dom";

import {
  apiRequest,
  ApiError,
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
    </AuthShell>
  );
}