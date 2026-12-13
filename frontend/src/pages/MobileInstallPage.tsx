import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import brandFace from "../assets/koala/brand-face.png";
import "./MobileInstallPage.css";

function detectMobileEnv() {
  if (typeof navigator === "undefined") {
    return { isIos: false, inAppName: "" };
  }
  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  let inAppName = "";
  if (/Zalo/i.test(ua)) inAppName = "Zalo";
  else if (/FBAN|FBAV|Messenger/i.test(ua)) inAppName = "Messenger / Facebook";
  else if (/Bytedance|TikTok/i.test(ua)) inAppName = "TikTok";
  return { isIos, inAppName };
}

export default function MobileInstallPage() {
  const navigate = useNavigate();
  const { isIos, inAppName } = useMemo(() => detectMobileEnv(), []);
  const [downloading, setDownloading] = useState(false);

  // Same-origin /api route works identically on https://koala.chat4all.vn AND local Vite (:5173)
  const apkDownloadHref = "/api/mobile-app/download.apk";

  const handleSkipToWeb = () => {
    const hasToken = typeof window !== "undefined" && Boolean(localStorage.getItem("access_token"));
    navigate(hasToken ? "/dashboard" : "/login");
  };

  return (
    <div className="mi-overlay">
      <div className="mi-dialog" role="dialog" aria-modal="true" aria-labelledby="mi-dialog-title">
        <div className="mi-icon-badge">
          <img src={brandFace} alt="Koala Chinese AI" />
        </div>

        <h1 id="mi-dialog-title">
          {isIos ? "Cài đặt ứng dụng Koala Chinese AI?" : "Tải ứng dụng Koala Chinese AI?"}
        </h1>

        {isIos ? (
          <>
            <p className="mi-desc">
              Để cài ứng dụng <b>Koala Chinese AI</b> ra màn hình chính iPhone/iPad: bấm nút{" "}
              <b>Chia sẻ (⬆️)</b> ở thanh dưới trình duyệt <b>Safari</b> → chọn{" "}
              <b>“Thêm vào MH chính”</b>.
            </p>
            <div className="mi-actions">
              <button type="button" className="mi-btn-primary" onClick={handleSkipToWeb}>
                Mở ứng dụng ngay
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mi-desc">
              Bạn có muốn tải xuống và cài đặt ứng dụng học tiếng Trung{" "}
              <b>Koala Chinese AI (KoalaChineseAI.apk)</b> về điện thoại không?
            </p>

            {inAppName && (
              <div className="mi-zalo-hint">
                ⚠️ Bạn đang mở bằng <b>{inAppName}</b>. Nếu máy chặn tải file, hãy bấm{" "}
                <b>⋯</b> góc trên phải → <b>Mở bằng trình duyệt (Chrome)</b> rồi nhấn Tải xuống.
              </div>
            )}

            {downloading && (
              <div className="mi-downloading-note" role="status">
                ⏳ Đang tải <b>KoalaChineseAI.apk</b>... Tải xong bạn bấm <b>Mở</b> trên thanh thông báo để cài đặt nhé!
              </div>
            )}

            <div className="mi-actions">
              <a
                href={apkDownloadHref}
                download="KoalaChineseAI.apk"
                className="mi-btn-primary"
                onClick={() => setDownloading(true)}
              >
                ⬇️ Tải xuống ngay
              </a>
              <button type="button" className="mi-btn-secondary" onClick={handleSkipToWeb}>
                Để sau (Dùng bản Web)
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
