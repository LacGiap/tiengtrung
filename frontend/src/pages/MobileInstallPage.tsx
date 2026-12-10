import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import QRCode from "qrcode";
import { API_URL } from "../services/api";
import brandFace from "../assets/koala/brand-face.png";
import koalaCelebrate from "../assets/koala/celebrate.webp";
import "./MobileInstallPage.css";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DEFAULT_CLOUD_ORIGIN = "https://koala.chat4all.vn";

function detectPlatform() {
  if (typeof navigator === "undefined") {
    return { isIos: false, isAndroid: false, isInAppWebView: false, inAppName: "" };
  }
  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  let inAppName = "";
  if (/Zalo/i.test(ua)) inAppName = "Zalo";
  else if (/FBAN|FBAV|Messenger/i.test(ua)) inAppName = "Messenger / Facebook";
  else if (/Bytedance|TikTok/i.test(ua)) inAppName = "TikTok";
  else if (/Instagram/i.test(ua)) inAppName = "Instagram";
  return {
    isIos,
    isAndroid,
    isInAppWebView: Boolean(inAppName),
    inAppName,
  };
}

function isStandaloneInstalled(): boolean {
  if (typeof window === "undefined") return false;
  if (Capacitor.isNativePlatform()) return true;
  const mq = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mq || iosStandalone);
}

export default function MobileInstallPage() {
  const navigate = useNavigate();
  const { isIos, isAndroid, isInAppWebView, inAppName } = useMemo(() => detectPlatform(), []);
  const isMobile = isIos || isAndroid;

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandaloneInstalled());
  const [apkAvailable, setApkAvailable] = useState(false);
  const [apkUrl, setApkUrl] = useState<string>(() => {
    if (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return `${window.location.origin}/mobile-app/download.apk`;
    }
    return `${DEFAULT_CLOUD_ORIGIN}/mobile-app/download.apk`;
  });
  const [showChromeSteps, setShowChromeSteps] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [desktopQrUrl, setDesktopQrUrl] = useState("");

  const currentInstallUrl = useMemo(() => {
    if (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return `${window.location.origin}/install`;
    }
    return `${DEFAULT_CLOUD_ORIGIN}/install`;
  }, []);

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

  useEffect(() => {
    let active = true;
    const port = typeof window !== "undefined" && window.location.port ? Number(window.location.port) : 5173;
    const endpoints = Array.from(
      new Set([
        `${API_URL}/mobile-app/info?frontend_port=${port}`,
        `/api/mobile-app/info?frontend_port=${port}`,
      ])
    );
    (async () => {
      for (const ep of endpoints) {
        try {
          const res = await fetch(ep);
          if (!active || !res.ok) continue;
          const data = (await res.json()) as { apk_available?: boolean; download_url?: string };
          if (!active) return;
          setApkAvailable(Boolean(data?.apk_available));
          if (data?.download_url) setApkUrl(data.download_url);
          return;
        } catch {
          /* try next */
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (isMobile) return;
    let alive = true;
    void QRCode.toDataURL(currentInstallUrl, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#1c1917", light: "#ffffff" },
    }).then((url) => {
      if (alive) setDesktopQrUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [isMobile, currentInstallUrl]);

  const handleInstallPwa = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowChromeSteps(true);
  };

  const handleOpenAppNow = () => {
    const hasToken = typeof window !== "undefined" && Boolean(localStorage.getItem("access_token"));
    navigate(hasToken ? "/dashboard" : "/login");
  };

  const handleCopyInstallUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="mi-page">
      <div className="mi-card">
        {isInAppWebView && (
          <div className="mi-inapp-alert" role="alert">
            <strong>💡 Bạn đang mở trong {inAppName}!</strong>
            <p>
              Hãy bấm nút <b>⋯</b> (hoặc <b>⋮</b>) ở góc trên bên phải → chọn{" "}
              <b>“Mở bằng trình duyệt” ({isIos ? "Safari" : "Chrome"})</b> để tải & cài đặt ứng dụng chuẩn nhất!
            </p>
            <button type="button" className="mi-copy-btn" onClick={() => void handleCopyInstallUrl()}>
              {copiedLink ? "✓ Đã sao chép đường dẫn" : "📋 Sao chép link để dán vào trình duyệt"}
            </button>
          </div>
        )}

        <header className="mi-header">
          <div className="mi-app-icon-wrap">
            <img src={brandFace} alt="小语 AI" className="mi-app-icon" />
            <span className="mi-verified-badge" title="Kết nối HTTPS bảo mật">✓</span>
          </div>
          <div className="mi-app-meta">
            <span className="mi-pill">ỨNG DỤNG CHÍNH THỨC · 4G/5G & MỌI WI-FI</span>
            <h1>小语 AI · Học Tiếng Trung</h1>
            <p>Luyện nói AI 24/7, giáo trình HSK 1–2, video tình huống & trò chơi từ vựng</p>
          </div>
        </header>

        <div className="mi-stats-strip">
          <div>
            <strong>HSK 1–2</strong>
            <span>Đầy đủ bài khóa</span>
          </div>
          <div>
            <strong>AI 24/7</strong>
            <span>Luyện nghe & nói</span>
          </div>
          <div>
            <strong>Đồng bộ</strong>
            <span>Web & Điện thoại</span>
          </div>
        </div>

        {installed ? (
          <div className="mi-installed-box">
            <img src={koalaCelebrate} alt="" className="mi-koala-mini" />
            <div>
              <strong>🎉 Ứng dụng đã sẵn sàng trên máy của bạn!</strong>
              <p>Mọi tiến độ học, từ vựng và Xu luôn tự động đồng bộ với tài khoản của bạn.</p>
            </div>
            <button type="button" className="mi-primary-btn" onClick={handleOpenAppNow}>
              🚀 Mở ứng dụng & Học ngay
            </button>
          </div>
        ) : isIos ? (
          <section className="mi-os-section">
            <h2>🍎 Cài đặt lên iPhone / iPad (3 giây)</h2>
            <ol className="mi-steps">
              <li>
                Đảm bảo bạn đang mở trang này bằng trình duyệt <b>Safari</b>.
              </li>
              <li>
                Bấm biểu tượng <b>Chia sẻ (⬆️)</b> ở thanh công cụ dưới cùng màn hình.
              </li>
              <li>
                Kéo xuống chọn <b>“Thêm vào MH chính” (Add to Home Screen)</b> → bấm <b>Thêm</b>.
              </li>
            </ol>
            <button type="button" className="mi-secondary-btn" onClick={handleOpenAppNow}>
              🚀 Hoặc đăng nhập học ngay trên trình duyệt
            </button>
          </section>
        ) : isAndroid ? (
          <section className="mi-os-section">
            <button type="button" className="mi-primary-btn" onClick={() => void handleInstallPwa()}>
              📲 {deferredPrompt ? "Cài ứng dụng ra màn hình chính (1 chạm)" : "Cài ứng dụng nhanh ra màn hình chính"}
            </button>

            {showChromeSteps && !deferredPrompt && (
              <div className="mi-chrome-tip">
                <strong>Hướng dẫn cài nhanh trên Chrome Android:</strong>
                <ol className="mi-steps compact">
                  <li>Bấm dấu <b>⋮</b> ở góc trên cùng bên phải trình duyệt <b>Chrome</b>.</li>
                  <li>Chọn <b>“Cài đặt ứng dụng”</b> (hoặc <b>“Thêm vào màn hình chính”</b>) → bấm <b>Cài đặt</b>.</li>
                </ol>
              </div>
            )}

            {apkAvailable && (
              <a href={apkUrl} className="mi-apk-btn" download="ChineseLearningAI.apk">
                📦 Tải gói cài đặt riêng Android (.APK)
              </a>
            )}

            <button type="button" className="mi-secondary-btn" onClick={handleOpenAppNow}>
              🚀 Mở học trực tiếp ngay trên Web
            </button>
          </section>
        ) : (
          <section className="mi-desktop-section">
            <div className="mi-desktop-qr">
              {desktopQrUrl && <img src={desktopQrUrl} alt="Mã QR cài ứng dụng" />}
            </div>
            <div className="mi-desktop-info">
              <h2>📱 Quét mã QR bằng điện thoại</h2>
              <p>
                Dùng Camera hoặc Zalo trên <b>Android / iPhone</b> quét mã QR bên cạnh để mở trang cài đặt ứng dụng (dùng được trên mọi mạng 4G/5G và Wi-Fi).
              </p>
              {apkAvailable && (
                <a href={apkUrl} className="mi-apk-btn" download="ChineseLearningAI.apk">
                  📦 Tải file cài đặt Android (.APK) về máy
                </a>
              )}
              <button type="button" className="mi-primary-btn" onClick={handleOpenAppNow}>
                🚀 Vào trang Đăng nhập trên máy tính
              </button>
            </div>
          </section>
        )}

        <footer className="mi-footer">
          <span>✓ Không cần cùng mạng Wi-Fi · Tự động cập nhật phiên bản mới · Bảo mật HTTPS</span>
        </footer>
      </div>
    </div>
  );
}
