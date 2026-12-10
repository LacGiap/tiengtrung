import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { API_URL } from "../services/api";
import brandFace from "../assets/koala/brand-face.png";
import "./AppDownloadQrModal.css";

declare const __DEV_LAN_IP__: string;

const CUSTOM_URL_KEY = "clai_mobile_qr_custom_url_v3";
const DEFAULT_CLOUD_ORIGIN = "https://koala.chat4all.vn";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function AppDownloadQrModal({ open, onClose }: Props) {
  const [pwaUrl, setPwaUrl] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const host = window.location.hostname;
      if (host && host !== "localhost" && host !== "127.0.0.1") {
        return `${window.location.origin}/install`;
      }
    }
    const injectedIp = typeof __DEV_LAN_IP__ === "string" ? __DEV_LAN_IP__.trim() : "";
    if (injectedIp && injectedIp !== "127.0.0.1") {
      return `http://${injectedIp}:5173/install`;
    }
    return `${DEFAULT_CLOUD_ORIGIN}/install`;
  });
  const [apkUrl, setApkUrl] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const host = window.location.hostname;
      if (host && host !== "localhost" && host !== "127.0.0.1") {
        return `${window.location.origin}/mobile-app/download.apk`;
      }
    }
    return `${DEFAULT_CLOUD_ORIGIN}/mobile-app/download.apk`;
  });
  const [apkAvailable, setApkAvailable] = useState(false);
  const [installMode, setInstallMode] = useState<"pwa" | "apk">("pwa");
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
    let active = true;
    const port = window.location.port ? Number(window.location.port) : 5173;
    const candidates = Array.from(
      new Set([
        `${API_URL}/mobile-app/info?frontend_port=${port}`,
        `/api/mobile-app/info?frontend_port=${port}`,
      ])
    );
    (async () => {
      for (const endpoint of candidates) {
        try {
          const resp = await fetch(endpoint);
          if (!active) return;
          if (!resp.ok) continue;
          const data = (await resp.json()) as {
            install_url?: string;
            pwa_url?: string;
            lan_url?: string;
            download_url?: string;
            apk_available?: boolean;
          };
          if (!active) return;
          const hasApk = Boolean(data?.apk_available);
          setApkAvailable(hasApk);
          if (data?.install_url || data?.pwa_url || data?.lan_url) {
            setPwaUrl((data.install_url || data.pwa_url || data.lan_url)!);
          }
          if (data?.download_url) {
            setApkUrl(data.download_url);
          }
          return;
        } catch {
          /* try next candidate */
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [open]);

  const effectiveUrl = useMemo(() => {
    if (customUrl.trim()) return customUrl.trim();
    if (installMode === "apk" && apkAvailable) return apkUrl;
    return pwaUrl;
  }, [customUrl, installMode, apkAvailable, apkUrl, pwaUrl]);

  useEffect(() => {
    if (!open || !effectiveUrl) {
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
  }, [open, effectiveUrl]);

  if (!open) return null;

  const isHttpsPublic = effectiveUrl.startsWith("https://");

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
        if ((parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") || !parsedUrl.hostname) {
          throw new Error("Invalid URL");
        }
      } catch {
        setInstallNote("Link phải bắt đầu bằng https:// hoặc http:// hợp lệ.");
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
    <div className="qr-modal-overlay" role="dialog" aria-modal="true" aria-label="Quét mã QR mở ứng dụng" onMouseDown={onClose}>
      <div className="qr-modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <header className="qr-modal-head">
          <div className="qr-modal-brand">
            <img src={brandFace} alt="" />
            <div>
              <span className="qr-modal-eyebrow">ỨNG DỤNG DI ĐỘNG · 4G/5G & MỌI WI-FI</span>
              <h2>Cài ứng dụng 小语 AI lên điện thoại</h2>
            </div>
          </div>
          <button type="button" className="qr-modal-close" onClick={onClose} aria-label="Đóng">
            ×
          </button>
        </header>

        <div className="qr-modal-body">
          <div className="qr-box-wrap">
            {apkAvailable && !customUrl && (
              <div className="qr-os-tabs" style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  className={installMode === "pwa" ? "active" : ""}
                  onClick={() => setInstallMode("pwa")}
                >
                  📱 Cài nhanh (Mọi máy)
                </button>
                <button
                  type="button"
                  className={installMode === "apk" ? "active" : ""}
                  onClick={() => setInstallMode("apk")}
                >
                  📦 Tải file .APK
                </button>
              </div>
            )}

            <div className="qr-frame">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Mã QR mở ứng dụng trên điện thoại" className="qr-svg-img" />
              ) : (
                <span style={{ fontSize: 13, color: "#78716c", textAlign: "center", padding: 12 }}>
                  Đang tạo mã QR...
                </span>
              )}
              {qrDataUrl && (
                <div className="qr-center-badge" aria-hidden="true">
                  <img src={brandFace} alt="" />
                </div>
              )}
            </div>
            <p className="qr-scan-caption">
              {installMode === "apk" && apkAvailable
                ? "Quét mã QR để tải trực tiếp gói cài đặt ChineseLearningAI.apk về máy Android."
                : "Mở Camera hoặc Zalo quét mã QR để mở & cài ứng dụng trực tiếp từ bất kỳ mạng 4G/5G hay Wi-Fi nào."}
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
                  placeholder="https://koala.chat4all.vn/login?install=1"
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
          </div>

          <div className="qr-guide-col">
            {installNote && <div className="qr-note">{installNote}</div>}

            <a href="/install" className="qr-direct-install" style={{ textAlign: "center", textDecoration: "none", display: "block", boxSizing: "border-box" }}>
              📲 Mở trang cài đặt ứng dụng trực tiếp trên thiết bị này
            </a>

            <div className="qr-os-tabs">
              <button type="button" className={osTab === "android" ? "active" : ""} onClick={() => setOsTab("android")}>
                🤖 Android (Chrome)
              </button>
              <button type="button" className={osTab === "ios" ? "active" : ""} onClick={() => setOsTab("ios")}>
                🍎 iPhone / iPad (Safari)
              </button>
            </div>

            {osTab === "android" ? (
              <ol className="qr-steps">
                <li>Quét mã QR bằng Camera hoặc Zalo rồi mở bằng <b>Chrome</b>.</li>
                <li>
                  Bấm nút <b>“Cài ngay”</b> ở thanh phía dưới (hoặc bấm menu <b>⋮ → Cài đặt ứng dụng / Thêm vào màn hình chính</b>).
                  {apkAvailable ? " Hoặc chuyển sang tab Tải file .APK để cài trực tiếp gói APK." : ""}
                </li>
                <li>Mở biểu tượng <b>小语 AI</b> ngoài màn hình chính để học toàn màn hình mọi lúc bằng 4G/5G/Wi-Fi bất kỳ!</li>
              </ol>
            ) : (
              <ol className="qr-steps">
                <li>Quét mã QR bằng Camera iPhone để mở trên trình duyệt <b>Safari</b>.</li>
                <li>Bấm nút <b>Chia sẻ (⬆️)</b> ở thanh dưới cùng → chọn <b>“Thêm vào MH chính”</b>.</li>
                <li>Bấm <b>Thêm</b> — ứng dụng <b>小语 AI</b> sẽ xuất hiện ngoài màn hình chính như app thật!</li>
              </ol>
            )}

            <div className="qr-sync-pill">
              <strong>✓ {isHttpsPublic ? "Kết nối Cloud 24/7 (không cần cùng Wi-Fi):" : "Đồng bộ tự động 2 chiều:"}</strong>{" "}
              Tài khoản, tiến độ HSK 1–2, Xu, trang phục Koala, từ vựng & mọi bản cập nhật web luôn đồng bộ tức thì trên mọi thiết bị.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
