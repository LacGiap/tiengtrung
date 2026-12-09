import os from "node:os";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function excludeMobileInstallerFromWebAssets(): Plugin {
  let outputDirectory = "";

  return {
    name: "exclude-mobile-installer-from-web-assets",
    apply: "build",
    configResolved(config) {
      outputDirectory = resolve(config.root, config.build.outDir || "dist");
    },
    closeBundle() {
      // The APK is served by the backend download route. Bundling it into the
      // WebView assets makes each APK contain the previous APK recursively.
      return rm(resolve(outputDirectory, "downloads", "chinese-learning-ai.apk"), { force: true });
    },
  };
}

function detectLanIp(): string {
  const nets = os.networkInterfaces();
  const wifiIps: string[] = [];
  const ethIps: string[] = [];
  const otherIps: string[] = [];
  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    const lower = name.toLowerCase();
    const isVirtual = /vethernet|vmware|virtualbox|wsl|loopback|tailscale|docker|hyper-v|radmin|zerotier|hamachi|nord|wireguard/.test(lower);
    if (isVirtual) continue;
    for (const addr of addrs) {
      if (
        addr.family !== "IPv4" ||
        addr.internal ||
        addr.address.startsWith("127.") ||
        addr.address.startsWith("169.254.")
      ) continue;
      if (/(wi-fi|wifi|wlan|wireless)/.test(lower)) {
        wifiIps.push(addr.address);
      } else if (/^ethernet(\s|$)/.test(lower)) {
        ethIps.push(addr.address);
      } else {
        otherIps.push(addr.address);
      }
    }
  }
  return wifiIps[0] || ethIps[0] || otherIps[0] || "";
}

export default defineConfig({
  plugins: [react(), excludeMobileInstallerFromWebAssets()],

  define: {
    __DEV_LAN_IP__: JSON.stringify(detectLanIp()),
  },

  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
