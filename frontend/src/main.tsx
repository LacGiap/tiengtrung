import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Capacitor } from "@capacitor/core";

import App from "./App";
import "./index.css";
import "./styles/mobile-pwa.css";
import { installNativeMediaAudio } from "./services/nativeMediaAudio";

installNativeMediaAudio();

if (!Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => {
        // Proactively check for web updates whenever the user returns to the app
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            void reg.update().catch(() => undefined);
          }
        });
      })
      .catch(() => undefined);
  });
}

createRoot(
  document.getElementById("root")!
).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
