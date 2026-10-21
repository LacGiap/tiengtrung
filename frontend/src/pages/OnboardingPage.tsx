import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { apiRequest } from "../services/api";

const goals = [
  {
    value: "Giao tiếp",
    icon: "💬",
    title: "Giao tiếp",
    description: "Tự tin nói chuyện hàng ngày",
  },
  {
    value: "Công việc",
    icon: "💼",
    title: "Công việc",
    description: "Sử dụng trong môi trường làm việc",
  },
  {
    value: "Thi HSK",
    icon: "🎓",
    title: "Thi HSK",
    description: "Ôn luyện theo mục tiêu chứng chỉ",
  },
  {
    value: "Du lịch",
    icon: "✈️",
    title: "Du lịch",
    description: "Giao tiếp khi đi Trung Quốc",
  },
];

const focuses = [
  { value: "speaking", icon: "🗣️", label: "Nói" },
  { value: "listening", icon: "🎧", label: "Nghe" },
  { value: "reading", icon: "📖", label: "Đọc" },
  { value: "writing", icon: "✍️", label: "Viết" },
  { value: "balanced", icon: "⚖️", label: "Cân bằng" },
];

const studyTimes = [15, 30, 45, 60];

export default function OnboardingPage() {
  const navigate = useNavigate();

  const [currentLevel, setCurrentLevel] = useState("HSK1");
  const [targetLevel, setTargetLevel] = useState("HSK3");
  const [learningGoal, setLearningGoal] = useState("Giao tiếp");
  const [dailyMinutes, setDailyMinutes] = useState(30);
  const [mainFocus, setMainFocus] = useState("speaking");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      await apiRequest("/profile/onboarding", {
        method: "POST",
        body: JSON.stringify({
          current_level: currentLevel,
          target_level: targetLevel,
          learning_goal: learningGoal,
          daily_minutes: dailyMinutes,
          main_focus: mainFocus,
        }),
      });

      navigate("/dashboard");
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="onboarding-page-new">
      <div className="onboarding-shell">
        <aside className="onboarding-hero">
          <div className="hero-brand">
          <div className="hero-logo">
  <img height={50}
   width={50}
   style={{ borderRadius: "20%" }}
           src="/culi.png"
        alt="小语 AI"
  />
</div>

            <div>
              <strong>小语 AI</strong>
              <span>Học tiếng Trung thông minh</span>
            </div>
          </div>

          <div className="hero-content">
            <div className="hero-pill">
              AI PERSONALIZED LEARNING
            </div>

            <h1>
              你好,
              <br />
              bắt đầu hành trình
              <br />
              của riêng bạn.
            </h1>

            <p>
              小语 sẽ dựa trên trình độ, mục tiêu và
              thời gian học để xây dựng lộ trình phù
              hợp với bạn.
            </p>

            <div className="chinese-decoration">
              <span>学</span>
              <span>说</span>
              <span>听</span>
              <span>写</span>
            </div>
          </div>

          <div className="hero-footer">
            <span>✨</span>
            Mỗi người học — một lộ trình riêng
          </div>
        </aside>

        <main className="onboarding-form-panel">
          <div className="form-top">
            <div>
              <span className="step-label">
                THIẾT LẬP HỒ SƠ
              </span>

              <h2>Cá nhân hóa lộ trình</h2>

              <p>
                Chỉ mất khoảng 1 phút để 小语 hiểu
                bạn hơn.
              </p>
            </div>

            <div className="step-number">
              1 / 1
            </div>
          </div>

          <div className="progress-track">
            <div className="progress-value" />
          </div>

          <form
            className="personalization-form"
            onSubmit={handleSubmit}
          >
            <div className="form-section">
              <div className="section-heading">
                <span className="section-number">
                  01
                </span>

                <div>
                  <h3>Trình độ của bạn</h3>
                  <p>
                    Chọn trình độ hiện tại và mục tiêu.
                  </p>
                </div>
              </div>

              <div className="level-grid">
                <div>
                  <label>Hiện tại</label>

                  <select
                    value={currentLevel}
                    onChange={(e) =>
                      setCurrentLevel(e.target.value)
                    }
                  >
                    <option value="HSK1">
                      HSK 1 - Mới bắt đầu
                    </option>
                    <option value="HSK2">
                      HSK 2 - Cơ bản
                    </option>
                    <option value="HSK3">
                      HSK 3 - Trung cấp
                    </option>
                    <option value="HSK4">
                      HSK 4
                    </option>
                    <option value="HSK5">
                      HSK 5
                    </option>
                    <option value="HSK6">
                      HSK 6
                    </option>
                  </select>
                </div>

                <div>
                  <label>Mục tiêu</label>

                  <select
                    value={targetLevel}
                    onChange={(e) =>
                      setTargetLevel(e.target.value)
                    }
                  >
                    <option value="HSK2">
                      HSK 2
                    </option>
                    <option value="HSK3">
                      HSK 3
                    </option>
                    <option value="HSK4">
                      HSK 4
                    </option>
                    <option value="HSK5">
                      HSK 5
                    </option>
                    <option value="HSK6">
                      HSK 6
                    </option>
                  </select>
                </div>
              </div>
            </div>

            <div className="form-section">
              <div className="section-heading">
                <span className="section-number">
                  02
                </span>

                <div>
                  <h3>Bạn học để làm gì?</h3>
                  <p>
                    AI sẽ ưu tiên nội dung phù hợp mục tiêu.
                  </p>
                </div>
              </div>

              <div className="goal-grid">
                {goals.map((goal) => (
                  <button
                    key={goal.value}
                    type="button"
                    className={
                      learningGoal === goal.value
                        ? "choice-card active"
                        : "choice-card"
                    }
                    onClick={() =>
                      setLearningGoal(goal.value)
                    }
                  >
                    <span className="choice-icon">
                      {goal.icon}
                    </span>

                    <span>
                      <strong>{goal.title}</strong>
                      <small>
                        {goal.description}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-section">
              <div className="section-heading">
                <span className="section-number">
                  03
                </span>

                <div>
                  <h3>Thời gian học mỗi ngày</h3>
                  <p>
                    Chọn thời lượng bạn có thể duy trì.
                  </p>
                </div>
              </div>

              <div className="time-options">
                {studyTimes.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    className={
                      dailyMinutes === minutes
                        ? "time-button active"
                        : "time-button"
                    }
                    onClick={() =>
                      setDailyMinutes(minutes)
                    }
                  >
                    <strong>{minutes}</strong>
                    <span>phút</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-section">
              <div className="section-heading">
                <span className="section-number">
                  04
                </span>

                <div>
                  <h3>Kỹ năng ưu tiên</h3>
                  <p>
                    Chọn kỹ năng bạn muốn cải thiện nhất.
                  </p>
                </div>
              </div>

              <div className="focus-options">
                {focuses.map((focus) => (
                  <button
                    key={focus.value}
                    type="button"
                    className={
                      mainFocus === focus.value
                        ? "focus-button active"
                        : "focus-button"
                    }
                    onClick={() =>
                      setMainFocus(focus.value)
                    }
                  >
                    <span>{focus.icon}</span>
                    {focus.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="error-message">
                {error}
              </div>
            )}

            <div className="onboarding-actions">
              <div>
                <span>✨</span>
                AI sẽ dùng thông tin này để tạo
                lộ trình phù hợp với bạn.
              </div>

              <button
                className="primary-onboarding-button"
                type="submit"
                disabled={loading}
              >
                {loading
                  ? "Đang tạo hồ sơ..."
                  : "Tạo lộ trình của tôi"}
                {!loading && <span>→</span>}
              </button>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}