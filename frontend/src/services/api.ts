export const API_URL = (
  import.meta.env.VITE_API_URL?.trim() ||
  (import.meta.env.DEV ? "http://127.0.0.1:8000" : "/api")
).replace(/\/+$/, "");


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
