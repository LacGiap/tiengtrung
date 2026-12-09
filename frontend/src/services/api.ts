import { Capacitor } from "@capacitor/core";

declare const __DEV_LAN_IP__: string;

export const CUSTOM_SERVER_URL_KEY = "clai_server_url_override";

export function getCustomServerUrl(): string {
  if (typeof window === "undefined") return "";
  try {
    return (localStorage.getItem(CUSTOM_SERVER_URL_KEY) || "").trim().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function setCustomServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  let normalized = trimmed;
  if (normalized && !/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }
  try {
    if (normalized) {
      localStorage.setItem(CUSTOM_SERVER_URL_KEY, normalized);
    } else {
      localStorage.removeItem(CUSTOM_SERVER_URL_KEY);
    }
  } catch {
    /* ignore storage errors */
  }
  return normalized;
}

function resolveDefaultApiUrl(): string {
  const custom = getCustomServerUrl();
  if (custom) return custom;

  const envUrl = import.meta.env.VITE_API_URL?.trim();
  if (envUrl) return envUrl;
  if (Capacitor.isNativePlatform()) {
    const lanIp = typeof __DEV_LAN_IP__ === "string" ? __DEV_LAN_IP__.trim() : "";
    if (lanIp && lanIp !== "127.0.0.1") return `http://${lanIp}:8000`;
  }
  if (!import.meta.env.DEV) return "/api";
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return "http://127.0.0.1:8000";
    }
  }
  return "/api";
}

export const API_URL = resolveDefaultApiUrl().replace(/\/+$/, "");


export class ApiError extends Error {
  status: number;

  constructor(
    message: string,
    status: number
  ) {
    super(message);

    this.name = "ApiError";
    this.status = status;
  }
}


export async function apiRequest(
  endpoint: string,
  options: RequestInit = {}
) {
  const token = localStorage.getItem(
    "access_token"
  );

  const headers = new Headers(
    options.headers
  );

  if (!(options.body instanceof FormData)) headers.set(
    "Content-Type",
    "application/json"
  );

  if (token) {
    headers.set(
      "Authorization",
      `Bearer ${token}`
    );
  }

  const response = await fetch(
    `${API_URL}${endpoint}`,
    {
      ...options,
      headers,
    }
  );

  let data;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    let message =
      "Đã xảy ra lỗi, vui lòng thử lại.";

    if (
      data &&
      typeof data.detail === "string"
    ) {
      message = data.detail;
    }

    if (
      response.status === 422 &&
      Array.isArray(data?.detail)
    ) {
      message =
        "Thông tin nhập vào chưa hợp lệ.";
    }

    throw new ApiError(
      message,
      response.status
    );
  }

  return data;
}
