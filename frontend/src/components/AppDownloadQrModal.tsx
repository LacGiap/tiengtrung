import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { API_URL } from "../services/api";
import brandFace from "../assets/koala/brand-face.png";
import "./AppDownloadQrModal.css";

declare const __DEV_LAN_IP__: string;

const CUSTOM_URL_KEY = "clai_mobile_qr_custom_url_v4";
const DEFAULT_CLOUD_ORIGIN = "https://koala.chat4all.vn";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function AppDownloadQrModal({ open, onClose }: Props) {
  const [installUrl, setInstallUrl] = useState<string>(() => {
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

    // If running on a real domain (e.g. https://koala.chat4all.vn), always trust window.location.origin
    if (typeof window !== "undefined") {
      const host = window.location.hostname;
      if (host && host !== "localhost" && host !== "127.0.0.1") {
        setInstallUrl(`${window.location.origin}/install`);
        return;
      }
    }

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
          if (!active || !resp.ok) continue;
          const data = (await resp.json()) as { install_url?: string; pwa_url?: string; lan_url?: string };
          if (!active) return;
          const resolved = data?.install_url || data?.pwa_url || data?.lan_url;
          if (resolved) setInstallUrl(resolved);
          return;
        } catch {
          /* try next */
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [open]);

  const effectiveUrl = useMemo(() => {
    if (customUrl.trim()) return customUrl.trim();
    return installUrl;
  }, [customUrl, installUrl]);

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
    <div className="qr-modal-overlay" role="dialog" aria-modal="true" aria-label="Quét mã QR tải ứng dụng" onMouseDown={onClose}>
      <div className="qr-modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <header className="qr-modal-head">
          <div className="qr-modal-brand">
            <img src={brandFace} alt="" />
            <div>
              <span className="qr-modal-eyebrow">ỨNG DỤNG DI ĐỘNG · QUÉT QR TẢI TRỰC TIẾP</span>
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
                <img src={qrDataUrl} alt="Mã QR tải ứng dụng trên điện thoại" className="qr-svg-img" />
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
              Quét mã QR bằng Camera hoặc Zalo — điện thoại sẽ hiện thông báo xác nhận để nhấn <b>Tải xuống</b> ngay.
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
                  placeholder="https://koala.chat4all.vn/install"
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

            <div className="qr-os-tabs">
              <button type="button" className={osTab === "android" ? "active" : ""} onClick={() => setOsTab("android")}>
                🤖 Điện thoại Android
              </button>
              <button type="button" className={osTab === "ios" ? "active" : ""} onClick={() => setOsTab("ios")}>
                🍎 iPhone / iPad
              </button>
            </div>

            {osTab === "android" ? (
              <ol className="qr-steps">
                <li>Dùng Camera hoặc Zalo quét mã QR bên cạnh.</li>
                <li>Trên thông báo hiện ra, nhấn <b>“⬇️ Tải xuống ngay”</b> để tải file <b>KoalaChineseAI.apk</b>.</li>
                <li>Mở file vừa tải để cài đặt và đăng nhập học mọi lúc trên 4G/5G/Wi-Fi.</li>
              </ol>
            ) : (
              <ol className="qr-steps">
                <li>Dùng Camera iPhone quét mã QR để mở bằng trình duyệt <b>Safari</b>.</li>
                <li>Bấm nút <b>Chia sẻ (⬆️)</b> ở dưới màn hình → chọn <b>“Thêm vào MH chính”</b>.</li>
                <li>Mở biểu tượng <b>Koala Chinese AI</b> ngoài màn hình chính để học toàn màn hình như app thật.</li>
              </ol>
            )}

            <a
              href="/api/mobile-app/download.apk"
              download="KoalaChineseAI.apk"
              className="qr-direct-install"
              style={{ textAlign: "center", textDecoration: "none", display: "block", boxSizing: "border-box" }}
            >
              ⬇️ Hoặc tải trực tiếp file KoalaChineseAI.apk tại đây
            </a>

            <div className="qr-sync-pill">
              <strong>✓ Đồng bộ trực tuyến 24/7:</strong> Không cần cùng mạng Wi-Fi — tài khoản, tiến độ HSK 1–2, Xu & từ vựng luôn tự động đồng bộ với <b>koala.chat4all.vn</b>.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
