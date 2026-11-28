/** V16.1 - opt-in controlled decoration; on/off preference persists locally.
 * The falling flakes never intercept pointer, keyboard or touch events.
 */
import { useEffect, useState } from "react";
import "./SnowfallControl.css";
export const SNOW_STORAGE_KEY = "clai-snowfall-enabled-v161";
export const SNOW_TOGGLE_EVENT = "clai:snowfall:toggle";
const flakes = Array.from({ length: 36 }, (_, i) => {
  // Stable distribution: no render-time Math.random, hydration and testing friendly.
  const seed = (i * 1973 + 6271) % 10007;
  return {
    id: i,
    left: `${(seed * 23) % 100}%`,
    delay: `${-((seed * 17) % 190) / 10}s`,
    duration: `${11 + (seed % 13)}s`,
    size: `${7 + (seed % 9)}px`,
    opacity: 0.27 + (seed % 6) * 0.095,
    drift: `${((seed % 23) - 11) * 8}px`,
  };
});
export function getSnowPreference(): boolean {
  try { const saved = window.localStorage.getItem(SNOW_STORAGE_KEY); return saved === null ? false : saved === "1"; }
  catch { return false; }
}
export function toggleSnowPreference(): boolean {
  const next = !getSnowPreference();
  try { window.localStorage.setItem(SNOW_STORAGE_KEY, next ? "1" : "0"); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent<boolean>(SNOW_TOGGLE_EVENT, { detail: next }));
  return next;
}
export default function SnowfallControl() {
  const [enabled, setEnabled] = useState(getSnowPreference);
  useEffect(() => {
    const onToggle = (e: Event) => setEnabled((e as CustomEvent<boolean>).detail);
    window.addEventListener(SNOW_TOGGLE_EVENT, onToggle);
    return () => window.removeEventListener(SNOW_TOGGLE_EVENT, onToggle);
  }, []);
  if (!enabled) return null;
  return (
    <div className="clai-snow-layer" aria-hidden="true">
      {flakes.map(f => <span key={f.id} className="clai-snowflake" style={{ left:f.left, animationDelay:f.delay, animationDuration:f.duration, fontSize:f.size, opacity:f.opacity, ['--snow-drift' as string]:f.drift }}>❄</span>)}
    </div>
  );
}
