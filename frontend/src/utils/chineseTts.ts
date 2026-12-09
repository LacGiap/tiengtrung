/**
 * Mobile-safe Chinese TTS player backed by Edge Neural TTS.
 *
 * Strategy:
 * 1) Primary: Direct GET MP3 stream (/ai-speaking/tts-stream) played synchronously
 *    on a single reusable HTMLAudioElement inside the user's tap handler (works on
 *    strict iOS Safari, Android Chrome, PWA, Capacitor APK, and Desktop).
 * 2) Automatic fallback: POST /ai-speaking/tts (already live on older backend runs)
 *    played through the same unlocked HTMLAudioElement.
 * 3) Last-resort fallback: Browser window.speechSynthesis.
 */
import { Capacitor } from "@capacitor/core";
import { API_URL } from "../services/api";

export type ChineseTtsOptions = {
  rate?: number;
  volume?: number;
  voice?: "xiaoxiao" | "yunxi" | "xiaoyi";
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
};

let sharedAudio: HTMLAudioElement | null = null;
let activeBlobUrl: string | null = null;
let activeFetchController: AbortController | null = null;
let sequenceToken = 0;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = "auto";
    sharedAudio.setAttribute("playsinline", "true");
  }
  return sharedAudio;
}

function revokeBlobUrl() {
  if (activeBlobUrl) {
    URL.revokeObjectURL(activeBlobUrl);
    activeBlobUrl = null;
  }
}

function fallbackBrowserSpeech(
  text: string,
  rate: number,
  volume: number,
  options: ChineseTtsOptions = {}
) {
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      options.onError?.();
      options.onEnd?.();
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = rate;
    u.volume = volume;
    const zhVoice = window.speechSynthesis
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith("zh"));
    if (zhVoice) u.voice = zhVoice;
    u.onstart = () => options.onStart?.();
    u.onend = () => options.onEnd?.();
    u.onerror = () => {
      options.onError?.();
      options.onEnd?.();
    };
    window.speechSynthesis.speak(u);
  } catch {
    options.onError?.();
    options.onEnd?.();
  }
}

export function stopChineseAudio() {
  sequenceToken += 1;
  if (activeFetchController) {
    activeFetchController.abort();
    activeFetchController = null;
  }
  if (sharedAudio) {
    sharedAudio.onplay = null;
    sharedAudio.onended = null;
    sharedAudio.onerror = null;
    try {
      sharedAudio.pause();
    } catch {
      /* ignore */
    }
  }
  revokeBlobUrl();
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
}

function buildStreamUrl(text: string, voice: string, rate: number): string {
  const clampedRate = Math.max(0.55, Math.min(1.35, rate));
  const params = new URLSearchParams({
    text: text.slice(0, 600),
    voice,
    rate: clampedRate.toFixed(2),
  });
  return `${API_URL}/ai-speaking/tts-stream?${params.toString()}`;
}

async function fallbackPostTts(
  text: string,
  voice: string,
  rate: number,
  volume: number,
  myToken: number,
  options: ChineseTtsOptions
) {
  const audio = getAudio();
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  if (!audio || !token || Capacitor.isNativePlatform()) {
    if (myToken === sequenceToken) {
      fallbackBrowserSpeech(text, rate, volume, options);
    }
    return;
  }

  const controller = new AbortController();
  activeFetchController = controller;
  try {
    const res = await fetch(`${API_URL}/ai-speaking/tts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: text.slice(0, 600),
        voice,
        rate: Math.max(0.55, Math.min(1.35, rate)),
      }),
      signal: controller.signal,
    });
    if (myToken !== sequenceToken) return;
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    const blob = await res.blob();
    if (myToken !== sequenceToken) return;

    revokeBlobUrl();
    const blobUrl = URL.createObjectURL(blob);
    activeBlobUrl = blobUrl;

    audio.volume = Math.max(0, Math.min(1, volume));
    audio.onplay = () => {
      if (myToken === sequenceToken) options.onStart?.();
    };
    audio.onended = () => {
      revokeBlobUrl();
      if (myToken === sequenceToken) options.onEnd?.();
    };
    audio.onerror = () => {
      revokeBlobUrl();
      if (myToken === sequenceToken) {
        fallbackBrowserSpeech(text, rate, volume, options);
      }
    };
    audio.src = blobUrl;
    await audio.play();
  } catch {
    if (myToken === sequenceToken) {
      fallbackBrowserSpeech(text, rate, volume, options);
    }
  } finally {
    if (activeFetchController === controller) {
      activeFetchController = null;
    }
  }
}

export function speakChineseAudio(text: string, options: ChineseTtsOptions = {}) {
  const cleaned = (text || "").trim();
  if (!cleaned) return;

  const rate = options.rate ?? 0.88;
  const volume = options.volume ?? 1;
  const voice = options.voice ?? "xiaoxiao";
  if (volume <= 0) {
    options.onEnd?.();
    return;
  }

  stopChineseAudio();
  const myToken = sequenceToken;
  const audio = getAudio();
  if (!audio) {
    fallbackBrowserSpeech(cleaned, rate, volume, options);
    return;
  }

  let fellBack = false;
  const triggerFallback = () => {
    if (fellBack || myToken !== sequenceToken) return;
    fellBack = true;
    void fallbackPostTts(cleaned, voice, rate, volume, myToken, options);
  };

  const url = buildStreamUrl(cleaned, voice, rate);
  audio.volume = Math.max(0, Math.min(1, volume));
  audio.onplay = () => {
    if (myToken === sequenceToken) options.onStart?.();
  };
  audio.onended = () => {
    if (myToken === sequenceToken) options.onEnd?.();
  };
  audio.onerror = () => {
    triggerFallback();
  };
  audio.src = url;
  const playPromise = audio.play();
  if (playPromise && typeof playPromise.catch === "function") {
    playPromise.catch(() => {
      triggerFallback();
    });
  }
}

export function speakChineseSequence(
  lines: string[],
  options: {
    rate?: number;
    volume?: number;
    voice?: "xiaoxiao" | "yunxi" | "xiaoyi";
    onLineStart?: (index: number) => void;
    onDone?: () => void;
  } = {}
) {
  stopChineseAudio();
  const cleanedLines = lines.map((l) => (l || "").trim());
  const myToken = sequenceToken;
  const rate = options.rate ?? 0.88;
  const volume = options.volume ?? 1;
  const voice = options.voice ?? "xiaoxiao";

  const playIndex = (idx: number) => {
    if (myToken !== sequenceToken) return;
    if (idx >= cleanedLines.length) {
      options.onDone?.();
      return;
    }
    const text = cleanedLines[idx];
    if (!text) {
      playIndex(idx + 1);
      return;
    }
    options.onLineStart?.(idx);
    const audio = getAudio();
    if (!audio) {
      fallbackBrowserSpeech(text, rate, volume, {
        onEnd: () => {
          if (myToken === sequenceToken) playIndex(idx + 1);
        },
      });
      return;
    }

    let fellBack = false;
    const advance = () => {
      if (myToken === sequenceToken) playIndex(idx + 1);
    };
    const triggerFallback = () => {
      if (fellBack || myToken !== sequenceToken) return;
      fellBack = true;
      void fallbackPostTts(text, voice, rate, volume, myToken, { onEnd: advance });
    };

    audio.volume = Math.max(0, Math.min(1, volume));
    audio.onplay = null;
    audio.onended = advance;
    audio.onerror = triggerFallback;
    audio.src = buildStreamUrl(text, voice, rate);
    const p = audio.play();
    if (p && typeof p.catch === "function") {
      p.catch(triggerFallback);
    }
  };

  playIndex(0);
}
