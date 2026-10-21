import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  apiRequest,
  ApiError,
} from "../services/api";


export default function LoginPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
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

      localStorage.setItem(
        "access_token",
        data.access_token
      );

      localStorage.setItem(
        "access_token",
        data.access_token
      );
      
      try {
        await apiRequest("/profile/me");
      
        // Đã có hồ sơ
        navigate("/dashboard");
      } catch (profileError) {
        if (
          profileError instanceof ApiError &&
          profileError.status === 404
        ) {
          // Chưa làm onboarding
          navigate("/onboarding");
        } else {
          throw profileError;
        }
      }
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand">小语 AI</div>

        <h1>Chào mừng trở lại</h1>

        <p className="subtitle">
          Đăng nhập để tiếp tục học tiếng Trung.
        </p>

        <form onSubmit={handleSubmit}>
          <label>Email</label>

          <input
            type="email"
            value={email}
            onChange={(e) =>
              setEmail(e.target.value)
            }
            placeholder="email@example.com"
            required
          />

          <label>Mật khẩu</label>

          <input
            type="password"
            value={password}
            onChange={(e) =>
              setPassword(e.target.value)
            }
            placeholder="Nhập mật khẩu"
            required
          />

          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
          >
            {loading
              ? "Đang đăng nhập..."
              : "Đăng nhập"}
          </button>
        </form>

        <p className="switch-auth">
          Chưa có tài khoản?{" "}
          <Link to="/register">
            Đăng ký
          </Link>
        </p>
      </div>
    </div>
  );
}