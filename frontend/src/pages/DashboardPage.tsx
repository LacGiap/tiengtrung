import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { apiRequest } from "../services/api";


type User = {
  id: number;
  email: string;
  full_name: string;
  role: string;
};


type Profile = {
  current_level: string;
  target_level: string;
  learning_goal: string;
  daily_minutes: number;
  main_focus: string;
};


export default function DashboardPage() {
  const navigate = useNavigate();

  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);


  useEffect(() => {
    async function loadDashboard() {
      try {
        const userData = await apiRequest(
          "/auth/me"
        );

        const profileData = await apiRequest(
          "/profile/me"
        );

        setUser(userData);
        setProfile(profileData);
      } catch {
        localStorage.removeItem(
          "access_token"
        );

        navigate("/login");
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, [navigate]);


  function handleLogout() {
    localStorage.removeItem(
      "access_token"
    );

    navigate("/login");
  }


  if (loading) {
    return (
      <div className="dashboard-loading">
        Đang tải dữ liệu...
      </div>
    );
  }


  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <div>
          <div className="brand">
            小语 AI
          </div>

          <p>
            Trợ lý học tiếng Trung cá nhân của bạn
          </p>
        </div>

        <button
          className="logout-button"
          onClick={handleLogout}
        >
          Đăng xuất
        </button>
      </header>


      <main className="dashboard-container">
        <section className="welcome-card">
          <div>
            <span className="welcome-label">
              你好 👋
            </span>

            <h1>
              Chào {user?.full_name}
            </h1>

            <p>
              Hôm nay là một ngày tuyệt vời
              để tiến thêm một bước với tiếng Trung.
            </p>
          </div>

          <div className="level-badge">
            {profile?.current_level}
          </div>
        </section>


        <section className="dashboard-grid">
          <div className="info-card">
            <span>🎯</span>

            <h3>Mục tiêu</h3>

            <p>
              {profile?.learning_goal}
            </p>
          </div>


          <div className="info-card">
            <span>📈</span>

            <h3>Lộ trình</h3>

            <p>
              {profile?.current_level}
              {" → "}
              {profile?.target_level}
            </p>
          </div>


          <div className="info-card">
            <span>⏱️</span>

            <h3>Thời gian học</h3>

            <p>
              {profile?.daily_minutes} phút/ngày
            </p>
          </div>


          <div className="info-card">
            <span>⭐</span>

            <h3>Kỹ năng ưu tiên</h3>

            <p>
              {profile?.main_focus}
            </p>
          </div>
        </section>


        <section className="learning-card">
          <div>
            <span className="section-label">
              LỘ TRÌNH CỦA BẠN
            </span>

            <h2>
              Sẵn sàng bắt đầu học?
            </h2>

            <p>
              Sau bước này, AI sẽ xây dựng
              lộ trình học phù hợp với hồ sơ của bạn.
            </p>
          </div>

          <button>
            Bắt đầu học →
          </button>
        </section>
      </main>
    </div>
  );
}