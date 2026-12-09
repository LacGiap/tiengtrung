import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { API_URL } from "../services/api";
import brandFace from "../assets/koala/brand-face.png";
import "./AppDownloadQrModal.css";

declare const __DEV_LAN_IP__: string;

const CUSTOM_URL_KEY = "clai_android_apk_custom_url_v2";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function AppDownloadQrModal({ open, onClose }: Props) {
  const [lanUrl, setLanUrl] = useState<string>(() => {
    const injectedIp = typeof __DEV_LAN_IP__ === "string" ? __DEV_LAN_IP__.trim() : "";
    if (injectedIp && injectedIp !== "127.0.0.1") {
      return `http://${injectedIp}:8000/mobile-app/download.apk`;
    }
    return "";
  });
  const [apkAvailable, setApkAvailable] = useState(false);
  const [apkInfoLoaded, setApkInfoLoaded] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [customUrl, setCustomUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(CUSTOM_URL_KEY) || "";
    } catch {
      return "";
    }
  });
  const [editingLink, setEditingLink] = useState(false);
  const [draftLink, setDraftLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [osTab, setOsTab] = useState<"android" | "ios">("android");
  const [installNote, setInstallNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setInstallNote("");
    setApkInfoLoaded(false);
    let active = true;
    const port = window.location.port ? Number(window.location.port) : 5173;
    const candidates = Array.from(
      new Set([
        `${API_URL}/mobile-app/info?frontend_port=${port}`,
        `http://127.0.0.1:8000/mobile-app/info?frontend_port=${port}`,
      ])
    );
    (async () => {
      for (const endpoint of candidates) {
        try {
          const resp = await fetch(endpoint);
          if (!active) return;
          if (!resp.ok) continue;
          const data = (await resp.json()) as { download_url?: string; apk_available?: boolean };
          if (!active) return;
          setApkAvailable(Boolean(data?.apk_available));
          setApkInfoLoaded(true);
          const host = window.location.hostname;
          const isLocalhost = host === "localhost" || host === "127.0.0.1";
          if (isLocalhost && !lanUrl && data?.download_url) {
            setLanUrl(data.download_url);
          } else if (!lanUrl && data?.download_url) {
            setLanUrl(data.download_url);
          }
          if (data?.download_url) {
            return;
          }
        } catch {
          /* try next candidate */
        }
      }
      if (active) setApkInfoLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [open, lanUrl]);

  const effectiveUrl = useMemo(() => {
    if (customUrl.trim()) return customUrl.trim();
    const host = window.location.hostname;
    const isLocalhost = host === "localhost" || host === "127.0.0.1";
    if (isLocalhost) return lanUrl || `${API_URL}/mobile-app/download.apk`;
    const apiBase = API_URL.startsWith("http") ? API_URL : `${window.location.origin}${API_URL}`;
    return `${apiBase}/mobile-app/download.apk`;
  }, [customUrl, lanUrl]);

  useEffect(() => {
    if (!open || !effectiveUrl || (!customUrl.trim() && !apkAvailable)) {
      setQrDataUrl("");
      return;
    }
    let alive = true;
    void QRCode.toDataURL(effectiveUrl, {
      width: 420,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#1c1917", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (alive) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (alive) setQrDataUrl("");
      });
    return () => {
      alive = false;
    };
  }, [open, effectiveUrl, customUrl, apkAvailable]);

  if (!open) return null;

  const isLocalHostFallback =
    effectiveUrl.includes("://localhost") || effectiveUrl.includes("://127.0.0.1");
  let isLanHttpUrl = false;
  try {
    const parsedUrl = new URL(effectiveUrl);
    isLanHttpUrl =
      parsedUrl.protocol === "http:" &&
      (/^(10|192\.168)\./.test(parsedUrl.hostname) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(parsedUrl.hostname));
  } catch {
    // The link editor reports invalid input when the user saves it.
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const saveCustomLink = () => {
    const val = draftLink.trim();
    if (val) {
      try {
        const parsedUrl = new URL(val);
        if (
          (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") ||
          !parsedUrl.hostname ||
          !parsedUrl.pathname.toLowerCase().endsWith(".apk")
        ) {
          throw new Error("Invalid URL");
        }
      } catch {
        setInstallNote("Link phải trỏ trực tiếp tới file .apk và bắt đầu bằng http:// hoặc https://");
        return;
      }
    }
    setCustomUrl(val);
    try {
      if (val) localStorage.setItem(CUSTOM_URL_KEY, val);
      else localStorage.removeItem(CUSTOM_URL_KEY);
    } catch {
      /* ignore */
    }
    setEditingLink(false);
    setInstallNote("");
  };

  return (
    <div className="qr-modal-overlay" role="dialog" aria-modal="true" aria-label="Quét mã QR tải ứng dụng" onMouseDown={onClose}>
      <div className="qr-modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <header className="qr-modal-head">
          <div className="qr-modal-brand">
            <img src={brandFace} alt="" />
            <div>
              <span className="qr-modal-eyebrow">ỨNG DỤNG ANDROID · APK</span>
              <h2>Tải ứng dụng 小语 AI về điện thoại</h2>
            </div>
          </div>
          <button type="button" className="qr-modal-close" onClick={onClose} aria-label="Đóng">
            ×
          </button>
        </header>

        <div className="qr-modal-body">
          <div className="qr-box-wrap">
            <div className="qr-frame">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Mã QR tải file cài đặt ứng dụng Android" className="qr-svg-img" />
              ) : (
                <span style={{ fontSize: 13, color: "#78716c", textAlign: "center", padding: 12 }}>
                  {customUrl.trim() || apkAvailable
                    ? "Đang tạo mã QR..."
                    : apkInfoLoaded
                      ? "Chưa có APK trên máy chủ. Hãy chạy build_android_app.bat để tạo gói cài đặt."
                      : "Đang kiểm tra gói APK..."}
                </span>
              )}
              {qrDataUrl && <div className="qr-center-badge" aria-hidden="true"><img src={brandFace} alt="" /></div>}
            </div>
            <p className="qr-scan-caption">
              Quét mã QR để tải file <b>APK</b>, mở file vừa tải và cài ứng dụng vào điện thoại.
            </p>

            <div className="qr-url-bar">
              <code title={effectiveUrl}>{effectiveUrl}</code>
              <button type="button" onClick={() => void handleCopy()}>
                {copied ? "✓ Đã chép" : "📋 Chép"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftLink(customUrl || effectiveUrl);
                  setEditingLink((v) => !v);
                }}
              >
                {editingLink ? "Đóng" : "✎ Đổi link"}
              </button>
            </div>

            {editingLink && (
              <div className="qr-edit-link">
                <input
                  type="url"
                  value={draftLink}
                  onChange={(e) => setDraftLink(e.target.value)}
                  placeholder="Dán link tải file .apk hoặc để trống dùng APK trên máy chủ"
                />
                <button type="button" className="primary" onClick={saveCustomLink}>
                  Cập nhật QR
                </button>
                {customUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftLink("");
                      setCustomUrl("");
                      localStorage.removeItem(CUSTOM_URL_KEY);
                      setEditingLink(false);
                    }}
                  >
                    Mặc định
                  </button>
                )}
              </div>
            )}

            {isLocalHostFallback && (
              <p className="qr-warn">
                ⚠️ Đang là link <code>localhost</code>. Bấm <b>✎ Đổi link</b> để nhập IP Wi-Fi hoặc link HTTPS để điện thoại quét được.
              </p>
            )}
            {isLanHttpUrl && (
              <p className="qr-warn">
                Điện thoại cần dùng cùng Wi-Fi với máy chạy backend. Nếu tải bị hết thời gian chờ, hãy cho phép Python/Uvicorn qua Windows Firewall trên mạng Riêng.
              </p>
            )}
          </div>

          <div className="qr-guide-col">
            {installNote && <div className="qr-note">{installNote}</div>}

            <div className="qr-os-tabs">
              <button type="button" className={osTab === "android" ? "active" : ""} onClick={() => setOsTab("android")}>
                🤖 Android (Chrome)
              </button>
              <button type="button" className={osTab === "ios" ? "active" : ""} onClick={() => setOsTab("ios")}>
                🍎 iPhone / iPad
              </button>
            </div>

            {osTab === "android" ? (
              <ol className="qr-steps">
                <li>Quét QR để tải file <b>ChineseLearningAI.apk</b>.</li>
                <li>Mở file đã tải, cho phép cài ứng dụng khi Android hỏi quyền.</li>
                <li>Mở app sau khi cài. Điện thoại phải cùng Wi-Fi với máy chạy backend để đăng nhập và đồng bộ.</li>
              </ol>
            ) : (
              <ol className="qr-steps">
                <li>Gói tải hiện tại là APK dành cho Android, iPhone không cài được file này.</li>
                <li>Bản iPhone cần được đóng gói và ký riêng bằng công cụ của Apple.</li>
              </ol>
            )}

            <div className="qr-sync-pill">
              <strong>✓ App Android cài riêng:</strong> Giao diện được đóng gói trong APK; dữ liệu tài khoản và tiến độ vẫn đồng bộ qua backend trong cùng mạng Wi-Fi.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
