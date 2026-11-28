import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { apiRequest } from "../services/api";

import AuthShell from "../components/AuthShell";
import { EyeIcon, LockIcon, MailIcon, UserIcon } from "../components/AuthIcons";

// UI only: rough strength indicator (0-4) for the password meter.
function passwordScore(value: string): number {
  if (value.length < 8) return 0;
  let score = 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value) || value.length >= 12) score++;
  return score;
}


export default function RegisterPage() {
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // UI only: toggles password visibility
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
        }),
      });

      navigate("/login");
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell variant="register">
      <span className="cla-auth-eyebrow">TẠO TÀI KHOẢN</span>
      <h1>Bắt đầu học thôi! 🐨</h1>
      <p className="cla-auth-sub">
        Bắt đầu hành trình học tiếng Trung được cá nhân hóa dành cho bạn.
      </p>

      <form className="cla-auth-form" onSubmit={handleSubmit}>
        <div className="cla-auth-field">
          <label htmlFor="register-name">Họ và tên</label>
          <div className="cla-auth-input">
            <UserIcon />
            <input
              id="register-name"
              name="full_name"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn An"
              required
            />
          </div>
        </div>

        <div className="cla-auth-field">
          <label htmlFor="register-email">Email</label>
          <div className="cla-auth-input">
            <MailIcon />
            <input
              id="register-email"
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
          <label htmlFor="register-password">Mật khẩu</label>
          <div className="cla-auth-input">
            <LockIcon />
            <input
              id="register-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 8 ký tự"
              minLength={8}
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
          <div className={`cla-auth-meter s${passwordScore(password)}`} aria-hidden="true">
            <i /><i /><i /><i />
          </div>
          <p className="cla-auth-hint">
            {password
              ? ["Quá ngắn", "Yếu", "Khá ổn", "Tốt", "Rất mạnh"][passwordScore(password)]
              : "Dùng ít nhất 8 ký tự, kết hợp chữ hoa, số hoặc ký hiệu."}
          </p>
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
          {loading ? "Đang đăng ký..." : "Đăng ký"}
        </button>
      </form>

      <p className="cla-auth-switch">
        Đã có tài khoản?
        <Link to="/login">Đăng nhập</Link>
      </p>
    </AuthShell>
  );
}