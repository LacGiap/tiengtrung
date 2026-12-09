import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  silent?: boolean;
};

type State = {
  hasError: boolean;
  message: string;
};

export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Đã xảy ra lỗi hiển thị.",
    };
  }

  componentDidMount() {
    window.addEventListener("popstate", this.resetError);
  }

  componentWillUnmount() {
    window.removeEventListener("popstate", this.resetError);
  }

  resetError = () => {
    if (this.state.hasError) {
      this.setState({ hasError: false, message: "" });
    }
  };

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn("[AppErrorBoundary caught error]:", error, info);
    const msg = error?.message || "";
    const isHmrHookMismatch =
      msg.includes("Should have a queue") ||
      msg.includes("Rendered more hooks") ||
      msg.includes("Rendered fewer hooks") ||
      msg.includes("Invalid hook call");

    if (isHmrHookMismatch) {
      try {
        const key = "clai_hmr_reload_ts";
        const last = Number(window.sessionStorage.getItem(key) || "0");
        const now = Date.now();
        if (now - last > 4000) {
          window.sessionStorage.setItem(key, String(now));
          window.location.reload();
        }
      } catch {
        // ignore sessionStorage failure
      }
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.silent) {
        return null;
      }
      return (
        <div
          style={{
            minHeight: "100dvh",
            display: "grid",
            placeItems: "center",
            background: "#faf5ee",
            color: "#1c1917",
            padding: "24px",
            fontFamily: "Segoe UI, sans-serif",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              border: "2px solid #f1e3d6",
              borderRadius: "24px",
              padding: "28px 32px",
              maxWidth: "460px",
              textAlign: "center",
              boxShadow: "0 14px 36px rgba(28,25,23,0.08)",
            }}
          >
            <h2 style={{ margin: "0 0 8px", color: "#c83e31" }}>
              🐨 Đang làm mới giao diện...
            </h2>
            <p style={{ margin: "0 0 18px", fontSize: "14px", color: "#57534e" }}>
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: "" });
                window.location.reload();
              }}
              style={{
                border: 0,
                borderRadius: "12px",
                background: "#c83e31",
                color: "#ffffff",
                padding: "10px 22px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Tải lại trang ngay
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
