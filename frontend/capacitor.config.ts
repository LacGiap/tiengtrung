import type { CapacitorConfig } from "@capacitor/cli";

const rawApiUrl = (process.env.VITE_API_URL || "https://koala.chat4all.vn").trim();
const isHttpsCloud = rawApiUrl.startsWith("https://");

const config: CapacitorConfig = {
  appId: "com.chineselearningai.mobile",
  appName: "Chinese Learning AI",
  webDir: "dist",
  backgroundColor: "#fff8f2",
  server: {
    // Match WebView scheme to backend (HTTPS for Cloud deploy, HTTP for local Wi-Fi LAN)
    // so video & audio streams never trigger Android mixed-content blocks.
    androidScheme: isHttpsCloud ? "https" : "http",
    cleartext: true,
  },
  android: {
    // Images, uploaded lesson videos, and generated audio are streamed from the
    // local HTTP backend into the HTTPS Capacitor WebView origin.
    allowMixedContent: true,
  },
  plugins: {
    // Route API fetches through Android's native HTTP client, avoiding WebView
    // mixed-content and CORS failures for the LAN backend.
    CapacitorHttp: { enabled: true },
  },
};

export default config;
