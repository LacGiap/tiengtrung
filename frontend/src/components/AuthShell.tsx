import { useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import koalaWave from "../assets/koala/hero.webp";
import koalaCheer from "../assets/koala/celebrate.webp";
import koalaFace from "../assets/koala/face.webp";
import AppDownloadQrModal from "./AppDownloadQrModal";
import "./AuthShell.css";

/**
 * Presentation-only shell shared by Login and Register.
 * Contains no business logic: it just lays out the brand panel and the form slot.
 */
type Props = {
  variant: "login" | "register";
  children: ReactNode;
};

const FEATURES = [
  { icon: "💬", title: "Trợ giảng AI 24/7", text: "Hỏi đáp từ vựng, ngữ pháp và luyện hội thoại cùng Koala." },
  { icon: "📘", title: "Giáo trình NEW HSK 1", text: "Nội dung được giáo viên kiểm duyệt, học theo lộ trình." },
  { icon: "🔁", title: "Ôn tập thông minh", text: "Nhắc đúng lúc để nhớ từ lâu hơn, mỗi ngày một chút." },
];

export default function AuthShell({ variant, children }: Props) {
  const isLogin = variant === "login";
  const [showQrModal, setShowQrModal] = useState(false);
  const showDownloadBtn =
    typeof window !== "undefined" &&
    !Capacitor.isNativePlatform() &&
    !window.matchMedia?.("(display-mode: standalone)")?.matches;

  return (
    <div className="cla-auth">
      {showDownloadBtn && (
        <button
          type="button"
          className="cla-auth-qr-btn"
          onClick={() => setShowQrModal(true)}
          title="Quét mã QR cài ứng dụng lên điện thoại"
        >
          <span aria-hidden="true">📲</span>
          <span>Tải App (QR)</span>
        </button>
      )}
      <aside className="cla-auth-side" aria-hidden="false">
        <div className="cla-auth-blob cla-auth-blob-1" aria-hidden="true" />
        <div className="cla-auth-blob cla-auth-blob-2" aria-hidden="true" />
        <div className="cla-auth-brand">
          <img src={koalaFace} alt="" />
          <strong>ChineseLearning<span>AI</span></strong>
        </div>

        <div className="cla-auth-hero">
          <span className="cla-auth-pill">✧ HỌC TIẾNG TRUNG CÙNG 小语</span>
          <h2>
            {isLogin ? <>Học tiếng Trung<br /><em>dễ hơn mỗi ngày</em></> : <>Bắt đầu hành trình<br /><em>của riêng bạn</em></>}
          </h2>
          <p>
            {isLogin
              ? "Đăng nhập để tiếp tục lộ trình, ôn lại từ vựng và trò chuyện cùng Koala."
              : "Tạo tài khoản miễn phí để nhận lộ trình học được cá nhân hóa ngay hôm nay."}
          </p>
          <div className="cla-auth-koala">
            <img src={isLogin ? koalaWave : koalaCheer} alt="Koala 小语 chào bạn" />
            <span className="cla-auth-bubble">{isLogin ? "你好！" : "加油！"}</span>
          </div>
        </div>

        <ul className="cla-auth-features">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span aria-hidden="true">{f.icon}</span>
              <div><strong>{f.title}</strong><small>{f.text}</small></div>
            </li>
          ))}
        </ul>
      </aside>

      <main className="cla-auth-main">
        <div className="cla-auth-card">
          <div className="cla-auth-mobile-brand">
            <img src={koalaFace} alt="" />
            <strong>ChineseLearning<span>AI</span></strong>
          </div>
          {children}
        </div>
        <p className="cla-auth-foot">© ChineseLearningAI · Học tiếng Trung cùng 小语</p>
      </main>
      <AppDownloadQrModal open={showQrModal} onClose={() => setShowQrModal(false)} />
    </div>
  );
}
