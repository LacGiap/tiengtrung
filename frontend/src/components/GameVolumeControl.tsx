import { useCallback, useEffect, useState } from "react";
import "./GameVolumeControl.css";

const STORAGE_VOL_KEY = "clai-game-master-volume";
const STORAGE_MUTE_KEY = "clai-game-master-muted";
const EVENT_NAME = "clai-game-volume-change";

export function getGameVolumeNumber(): number {
  try {
    const raw = localStorage.getItem(STORAGE_VOL_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) return Math.max(0, Math.min(100, Math.round(n)));
    }
  } catch {
    /* ignore */
  }
  return 80;
}

export function getGameMutedBoolean(): boolean {
  try {
    return localStorage.getItem(STORAGE_MUTE_KEY) === "true";
  } catch {
    return false;
  }
}

export function getEffectiveGameVolume(): number {
  if (getGameMutedBoolean()) return 0;
  return getGameVolumeNumber() / 100;
}

export function setGameVolumeState(nextVol: number, nextMuted: boolean) {
  const clamped = Math.max(0, Math.min(100, Math.round(nextVol)));
  try {
    localStorage.setItem(STORAGE_VOL_KEY, String(clamped));
    localStorage.setItem(STORAGE_MUTE_KEY, String(nextMuted));
    const isMutedStr = String(nextMuted || clamped === 0);
    localStorage.setItem("flight-muted", isMutedStr);
    localStorage.setItem("duck-shoot-muted", isMutedStr);
    localStorage.setItem("duck-hunt-muted", isMutedStr);
    localStorage.setItem("mythic-muted", isMutedStr);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(
    new CustomEvent(EVENT_NAME, {
      detail: { volume: clamped, muted: nextMuted, effective: nextMuted ? 0 : clamped / 100 },
    })
  );
}

export function useGameVolume() {
  const [volume, setVolume] = useState<number>(() => getGameVolumeNumber());
  const [muted, setMuted] = useState<boolean>(() => getGameMutedBoolean());

  useEffect(() => {
    const onSync = () => {
      setVolume(getGameVolumeNumber());
      setMuted(getGameMutedBoolean());
    };
    window.addEventListener(EVENT_NAME, onSync);
    return () => window.removeEventListener(EVENT_NAME, onSync);
  }, []);

  const changeVolume = useCallback((nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)));
    setGameVolumeState(clamped, clamped === 0);
  }, []);

  const toggleMute = useCallback(() => {
    const curMuted = getGameMutedBoolean();
    const curVol = getGameVolumeNumber();
    if (curMuted || curVol === 0) {
      setGameVolumeState(curVol === 0 ? 80 : curVol, false);
    } else {
      setGameVolumeState(curVol, true);
    }
  }, []);

  const effective = muted ? 0 : volume / 100;
  return {
    volume,
    muted,
    enabled: effective > 0,
    effective,
    changeVolume,
    toggleMute,
  };
}

export default function GameVolumeControl({
  theme = "light",
  onUnlock,
}: {
  theme?: "light" | "dark";
  onUnlock?: () => void;
}) {
  const { volume, muted, changeVolume, toggleMute } = useGameVolume();
  const displayVol = muted ? 0 : volume;
  const isDark = theme === "dark";

  return (
    <div
      className={`clai-game-vol-pill ${isDark ? "is-dark" : ""}`}
      aria-label="Âm lượng trò chơi"
    >
      <button
        type="button"
        className="clai-vol-trigger"
        onClick={() => {
          onUnlock?.();
          toggleMute();
        }}
        title={displayVol === 0 ? "Bật âm thanh" : `Âm lượng ${displayVol}% (Bấm để tắt tiếng)`}
      >
        {displayVol === 0 ? "🔇" : displayVol < 50 ? "🔉" : "🔊"}
      </button>

      <div className="clai-vol-drawer">
        <input
          type="range"
          className="clai-vol-range"
          min={0}
          max={100}
          step={5}
          value={displayVol}
          onChange={(e) => {
            onUnlock?.();
            changeVolume(Number(e.target.value));
          }}
          aria-label="Thanh trượt âm lượng trò chơi"
        />
        <span className="clai-vol-pct">{displayVol}%</span>
      </div>
    </div>
  );
}
