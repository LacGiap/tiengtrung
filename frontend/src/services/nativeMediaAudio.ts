import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { SpeechRecognition } from "@capgo/capacitor-speech-recognition";
import { Capacitor } from "@capacitor/core";

type RecognitionResult = {
  0: { transcript: string; confidence: number };
  isFinal: boolean;
  length: number;
};

type RecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
};

type NativeRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionConstructor = new () => NativeRecognitionLike;

function makeResult(transcript: string, isFinal: boolean): RecognitionResult {
  return {
    0: { transcript, confidence: 0 },
    isFinal,
    length: 1,
  };
}

function recognitionErrorCode(code: string): string {
  const normalized = code.toLowerCase();
  if (normalized.includes("permission") || normalized.includes("denied")) return "not-allowed";
  if (normalized.includes("no_match") || normalized.includes("timeout") || normalized.includes("no-speech")) {
    return "no-speech";
  }
  if (normalized.includes("busy") || normalized.includes("aborted")) return "aborted";
  return "network";
}

class AndroidSpeechRecognition implements NativeRecognitionLike {
  lang = "zh-CN";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string; message?: string }) => void) | null = null;
  onresult: ((event: RecognitionEvent) => void) | null = null;

  private active = false;
  private started = false;
  private aborted = false;
  private failed = false;
  private latestText = "";
  private handles: Array<{ remove: () => Promise<void> }> = [];
  private stopFallbackTimer: number | null = null;

  start() {
    if (this.active) throw new DOMException("Recognition is already active", "InvalidStateError");
    this.active = true;
    this.started = false;
    this.aborted = false;
    this.failed = false;
    this.latestText = "";
    if (this.stopFallbackTimer !== null) {
      window.clearTimeout(this.stopFallbackTimer);
      this.stopFallbackTimer = null;
    }
    void this.startNativeRecognition();
  }

  stop() {
    if (!this.active) return;
    if (this.stopFallbackTimer !== null) window.clearTimeout(this.stopFallbackTimer);
    this.stopFallbackTimer = window.setTimeout(() => {
      this.stopFallbackTimer = null;
      this.finish();
    }, 450);
    void SpeechRecognition.stop()
      .then(() => {
        if (this.active) {
          window.setTimeout(() => this.finish(), 150);
        }
      })
      .catch(() => this.finish());
  }

  abort() {
    if (!this.active) return;
    this.aborted = true;
    if (this.stopFallbackTimer !== null) {
      window.clearTimeout(this.stopFallbackTimer);
      this.stopFallbackTimer = null;
    }
    void SpeechRecognition.forceStop()
      .then(() => this.finish())
      .catch(() => this.finish());
  }

  private async startNativeRecognition() {
    try {
      const permission = await SpeechRecognition.requestPermissions();
      if (!this.active) return;
      if (permission.speechRecognition !== "granted") {
        this.fail("not-allowed", "Android microphone permission was not granted.");
        return;
      }

      const available = await SpeechRecognition.available();
      if (!this.active) return;
      if (!available.available) {
        this.fail("service-not-allowed", "Speech recognition is unavailable on this device.");
        return;
      }

      this.handles = await Promise.all([
        SpeechRecognition.addListener("partialResults", (event) => {
          const text = event.matches?.[0]?.trim();
          if (!text || !this.active) return;
          this.latestText = text;
          if (this.interimResults) this.emitResult(text, false);
        }),
        SpeechRecognition.addListener("error", (event) => {
          if (!this.active) return;
          this.fail(recognitionErrorCode(event.code), event.message);
        }),
        SpeechRecognition.addListener("listeningState", (event) => {
          if (!this.active) return;
          if (event.state === "started" || event.status === "started") {
            if (!this.started) {
              this.started = true;
              this.onstart?.();
            }
          } else if (event.state === "stopped" || event.status === "stopped") {
            this.finish();
          }
        }),
      ]);

      const startResult = await SpeechRecognition.start({
        language: this.lang || "zh-CN",
        maxResults: Math.max(1, this.maxAlternatives || 1),
        partialResults: true,
        popup: false,
      });
      const resolvedMatch = startResult?.matches?.[0]?.trim();
      if (resolvedMatch && this.active) {
        this.latestText = resolvedMatch;
        if (this.interimResults) this.emitResult(resolvedMatch, false);
      }
      if (this.active && !this.started) {
        this.started = true;
        this.onstart?.();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Native speech recognition failed.";
      this.fail(recognitionErrorCode(message), message);
    }
  }

  private emitResult(text: string, isFinal: boolean) {
    this.onresult?.({ resultIndex: 0, results: [makeResult(text, isFinal)] });
  }

  private fail(error: string, message?: string) {
    if (!this.active) return;
    this.failed = true;
    this.onerror?.({ error, message });
    this.finish();
  }

  private finish() {
    if (!this.active) return;
    if (this.stopFallbackTimer !== null) {
      window.clearTimeout(this.stopFallbackTimer);
      this.stopFallbackTimer = null;
    }
    if (!this.aborted && !this.failed && this.latestText) this.emitResult(this.latestText, true);
    this.active = false;
    for (const handle of this.handles) void handle.remove();
    this.handles = [];
    this.onend?.();
  }
}

function installNativeSpeechRecognition() {
  const target = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  const NativeConstructor = AndroidSpeechRecognition as RecognitionConstructor;
  target.SpeechRecognition = NativeConstructor;
  target.webkitSpeechRecognition = NativeConstructor;
}

function installNativeTextToSpeech() {
  const nativeSynthesis = window.speechSynthesis ?? ({} as SpeechSynthesis);
  const voices: SpeechSynthesisVoice[] = [];
  const queue: SpeechSynthesisUtterance[] = [];
  let active: SpeechSynthesisUtterance | null = null;
  let canceled = false;

  void TextToSpeech.getSupportedVoices()
    .then(({ voices: nativeVoices }) => {
      voices.splice(
        0,
        voices.length,
        ...nativeVoices.map((voice) => ({ ...voice, default: voice.default })),
      );
      window.dispatchEvent(new Event("voiceschanged"));
    })
    .catch(() => undefined);

  const playNext = () => {
    if (active || queue.length === 0) return;
    const utterance = queue.shift()!;
    active = utterance;
    canceled = false;
    utterance.onstart?.(new Event("start") as SpeechSynthesisEvent);

    const voiceIndex = utterance.voice
      ? voices.findIndex((voice) => voice.voiceURI === utterance.voice?.voiceURI)
      : undefined;
    void TextToSpeech.speak({
      text: utterance.text,
      lang: utterance.voice?.lang || utterance.lang || "zh-CN",
      rate: utterance.rate,
      pitch: utterance.pitch,
      volume: utterance.volume,
      voice: voiceIndex !== undefined && voiceIndex >= 0 ? voiceIndex : undefined,
    })
      .then(() => {
        if (active !== utterance) return;
        active = null;
        utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
        playNext();
      })
      .catch((error: unknown) => {
        if (active !== utterance) return;
        active = null;
        if (!canceled) {
          utterance.onerror?.(
            Object.assign(new Event("error"), {
              error: "synthesis-failed",
              message: error instanceof Error ? error.message : "Text to speech failed.",
            }) as unknown as SpeechSynthesisErrorEvent,
          );
        }
        playNext();
      });
  };

  const nativeAdapter = new Proxy(nativeSynthesis, {
    get(target, property) {
      if (property === "speak") {
        return (utterance: SpeechSynthesisUtterance) => {
          queue.push(utterance);
          playNext();
        };
      }
      if (property === "cancel") {
        return () => {
          canceled = true;
          queue.length = 0;
          const interrupted = active;
          active = null;
          void TextToSpeech.stop().catch(() => undefined);
          if (interrupted) {
            interrupted.onerror?.(
              Object.assign(new Event("error"), { error: "canceled" }) as unknown as SpeechSynthesisErrorEvent,
            );
          }
        };
      }
      if (property === "resume") return () => undefined;
      if (property === "getVoices") return () => voices;
      if (property === "speaking") return active !== null;
      if (property === "pending") return queue.length > 0;
      if (property === "paused") return false;
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: nativeAdapter,
  });
}

export function installNativeMediaAudio() {
  if (!Capacitor.isNativePlatform()) return;
  installNativeSpeechRecognition();
  installNativeTextToSpeech();
}
