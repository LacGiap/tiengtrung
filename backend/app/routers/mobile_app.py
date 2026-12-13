"""Mobile PWA download info (auto-detected LAN IP) and local SVG QR code generator."""
from __future__ import annotations

import io
import socket
from pathlib import Path

import segno
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse, RedirectResponse, Response

from app.core.config import settings

router = APIRouter(prefix="/mobile-app", tags=["Ứng dụng Android"])
STORAGE_KOALA_APK_PATH = Path(__file__).resolve().parents[2] / "storage" / "apk" / "koala-chinese-ai.apk"
BUNDLED_KOALA_APK_PATH = Path(__file__).resolve().parents[2] / "apk" / "KoalaChineseAI.apk"
STORAGE_APK_PATH = Path(__file__).resolve().parents[2] / "storage" / "apk" / "chinese-learning-ai.apk"
BUNDLED_APK_PATH = Path(__file__).resolve().parents[2] / "apk" / "ChineseLearningAI.apk"
PUBLIC_APK_PATH = Path(__file__).resolve().parents[3] / "frontend" / "public" / "downloads" / "chinese-learning-ai.apk"


def _resolve_local_apk() -> Path | None:
    for candidate in (
        STORAGE_KOALA_APK_PATH,
        BUNDLED_KOALA_APK_PATH,
        STORAGE_APK_PATH,
        BUNDLED_APK_PATH,
        PUBLIC_APK_PATH,
    ):
        if candidate.is_file():
            return candidate
    return None


def _detect_lan_ip() -> str:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except Exception:
        try:
            return socket.gethostbyname(socket.gethostname())
        except Exception:
            return "127.0.0.1"
    finally:
        sock.close()


def _resolve_public_origin(request: Request) -> str:
    configured = (settings.PUBLIC_BASE_URL or "").strip().rstrip("/")
    if configured:
        return configured
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "http").split(",")[0].strip()
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    if host and not host.startswith(("localhost", "127.0.0.1")):
        return f"{proto}://{host}"
    return ""


@router.get("/info")
def get_mobile_app_info(request: Request, frontend_port: int = Query(default=5173, ge=80, le=65535)):
    public_origin = _resolve_public_origin(request)
    external_apk = (settings.ANDROID_APK_URL or "").strip()
    local_apk = _resolve_local_apk()

    if public_origin:
        download_url = external_apk or f"{public_origin}/api/mobile-app/download.apk"
        return {
            "lan_ip": "",
            "lan_url": f"{public_origin}/install",
            "pwa_url": f"{public_origin}/install",
            "install_url": f"{public_origin}/install",
            "download_url": download_url,
            "apk_available": bool(external_apk or local_apk),
            "cloud_mode": True,
        }

    lan_ip = _detect_lan_ip()
    return {
        "lan_ip": lan_ip,
        "lan_url": f"http://{lan_ip}:{frontend_port}/install",
        "pwa_url": f"http://{lan_ip}:{frontend_port}/install",
        "install_url": f"http://{lan_ip}:{frontend_port}/install",
        "download_url": external_apk or f"http://{lan_ip}:{frontend_port}/api/mobile-app/download.apk",
        "apk_available": bool(external_apk or local_apk),
        "cloud_mode": False,
    }


@router.api_route("/download.apk", methods=["GET", "HEAD"], summary="Tải ứng dụng Android APK")
def download_mobile_app():
    external_apk = (settings.ANDROID_APK_URL or "").strip()
    if external_apk:
        return RedirectResponse(url=external_apk, status_code=302)
    local_apk = _resolve_local_apk()
    if local_apk is None:
        raise HTTPException(
            status_code=404,
            detail="Chưa có APK trên máy chủ. Hãy dùng chế độ Cài nhanh Web App (PWA) hoặc tải APK lên backend/storage/apk/.",
        )
    return FileResponse(
        local_apk,
        media_type="application/vnd.android.package-archive",
        filename="KoalaChineseAI.apk",
        headers={"Cache-Control": "no-store"},
    )


@router.get("/qr.svg")
def get_mobile_app_qr_svg(url: str = Query(min_length=4, max_length=1200)):
    cleaned = url.strip()
    if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
        raise HTTPException(status_code=400, detail="URL mã QR phải bắt đầu bằng http:// hoặc https://")
    qr = segno.make(cleaned, error="M")
    buf = io.BytesIO()
    qr.save(buf, kind="svg", scale=7, border=2, dark="#1c1917", light="#ffffff", xmldecl=False)
    return Response(
        content=buf.getvalue(),
        media_type="image/svg+xml; charset=utf-8",
        headers={"Cache-Control": "no-store"},
    )
