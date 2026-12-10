import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { useAppLanguage, type AppLanguage } from "../services/i18n";
import brandFace from "../assets/koala/brand-face.png";
import "./MobilePwaBar.css";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "clai_pwa_install_dismissed_v1";

const TAB_LABELS: Record<AppLanguage, { home: string; roadmap: string; speaking: string; videos: string; games: string }> = {
  vi: { home: "Trang chủ", roadmap: "Lộ trình", speaking: "Luyện nói", videos: "Video", games: "Trò chơi" },
  en: { home: "Home", roadmap: "Roadmap", speaking: "Speaking", videos: "Videos", games: "Games" },
  zh: { home: "首页", roadmap: "路线", speaking: "口语", videos: "视频", games: "游戏" },
};

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const mq = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mq || iosStandalone);
}

function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
}

function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export default function MobilePwaBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { lang } = useAppLanguage();
  const labels = TAB_LABELS[lang];

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandaloneMode());
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("install") === "1") return false;
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIosSafari()) {
      setShowIosGuide(true);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const canShowInstallBanner =
    !Capacitor.isNativePlatform() &&
    isMobileDevice() &&
    !installed &&
    !dismissed &&
    (Boolean(deferredPrompt) || isIosSafari());
  const path = location.pathname;

  const tabs = [
    {
      key: "home",
      label: labels.home,
      to: "/dashboard",
      active: path === "/dashboard" || path === "/",
      icon: (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        </svg>
      ),
    },
    {
      key: "roadmap",
      label: labels.roadmap,
      to: "/roadmap",
      active: path.startsWith("/roadmap") || path.startsWith("/library") || path.startsWith("/learn"),
      icon: (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="6" r="3" />
          <circle cx="18" cy="18" r="3" />
          <path d="M8.5 7.5 15.5 16.5" />
          <path d="M18 6h-5a3 3 0 0 0-3 3v1" />
        </svg>
      ),
    },
    {
      key: "speaking",
      label: labels.speaking,
      to: "/speaking",
      active: path.startsWith("/speaking"),
      center: true,
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0" />
          <path d="M12 17v5" />
          <path d="M8 22h8" />
        </svg>
      ),
    },
    {
      key: "videos",
      label: labels.videos,
      to: "/videos",
      active: path.startsWith("/videos"),
      icon: (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="14" x="3" y="5" rx="2.5" />
          <path d="m10 9 5 3-5 3V9Z" />
        </svg>
      ),
    },
    {
      key: "games",
      label: labels.games,
      to: "/games",
      active: path.startsWith("/games") || path.startsWith("/vocabulary"),
      icon: (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="20" height="12" x="2" y="6" rx="3" />
          <path d="M6 12h4" />
          <path d="M8 10v4" />
          <circle cx="15" cy="11" r="1" />
          <circle cx="17" cy="13" r="1" />
        </svg>
      ),
    },
  ];

  return (
    <>
      {canShowInstallBanner && (
        <aside className="pwa-install-banner" role="region" aria-label="Cài ứng dụng lên điện thoại">
          <img src={brandFace} alt="" className="pwa-install-icon" />
          <div className="pwa-install-copy">
            <strong>Cài ứng dụng 小语 AI</strong>
            <span>Mở toàn màn hình trên điện thoại, đồng bộ tự động mọi bài học.</span>
          </div>
          <button type="button" className="pwa-install-cta" onClick={() => void handleInstallClick()}>
            {deferredPrompt ? "Cài ngay" : "Hướng dẫn"}
          </button>
          <button type="button" className="pwa-install-close" onClick={handleDismiss} aria-label="Ẩn thông báo">
            ×
          </button>
        </aside>
      )}

      {showIosGuide && (
        <div className="pwa-ios-overlay" role="dialog" aria-modal="true" onClick={() => setShowIosGuide(false)}>
          <div className="pwa-ios-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="pwa-ios-head">
              <strong>📲 Cài 小语 AI lên iPhone / iPad</strong>
              <button type="button" onClick={() => setShowIosGuide(false)} aria-label="Đóng">
                ×
              </button>
            </div>
            <ol className="pwa-ios-steps">
              <li>
                Bấm nút <b>Chia sẻ (⬆️)</b> ở thanh dưới cùng của trình duyệt <b>Safari</b>.
              </li>
              <li>
                Kéo xuống và chọn <b>“Thêm vào MH chính” (Add to Home Screen)</b>.
              </li>
              <li>
                Bấm <b>Thêm</b> — ứng dụng <b>小语 AI</b> sẽ xuất hiện ngay ngoài màn hình chính!
              </li>
            </ol>
            <button type="button" className="pwa-ios-done" onClick={() => setShowIosGuide(false)}>
              Đã hiểu
            </button>
          </div>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="Điều hướng nhanh trên điện thoại">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`mobile-nav-item ${tab.active ? "is-active" : ""} ${tab.center ? "is-center" : ""}`}
            aria-current={tab.active ? "page" : undefined}
            onClick={() => navigate(tab.to)}
          >
            <span className="mobile-nav-icon" aria-hidden="true">
              {tab.icon}
            </span>
            <span className="mobile-nav-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
