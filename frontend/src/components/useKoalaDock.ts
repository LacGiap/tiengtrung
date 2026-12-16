import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

export type KoalaPosition = { x: number; y: number };

const STORAGE_KEY = "clai-koala-pos-v1";
const EDGE_MARGIN = 8;
const DRAG_THRESHOLD_PX = 6;

function loadStoredPosition(): KoalaPosition | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KoalaPosition>;
    if (typeof parsed.x === "number" && Number.isFinite(parsed.x) && typeof parsed.y === "number" && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredPosition(pos: KoalaPosition | null) {
  try {
    if (pos === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }));
    }
  } catch {
    /* Storage may be disabled; keep working in-memory. */
  }
}

function clampToViewport(x: number, y: number, width: number, height: number): KoalaPosition {
  const safeW = Math.max(48, width);
  const safeH = Math.max(48, height);
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - safeW - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - safeH - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
    y: Math.min(Math.max(EDGE_MARGIN, y), maxY),
  };
}

export function useKoalaDock(path: string, visible: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<KoalaPosition | null>(() =>
    typeof window !== "undefined" ? loadStoredPosition() : null
  );
  const [isDragging, setIsDragging] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 720,
  }));

  const suppressClickUntilRef = useRef(0);
  const positionRef = useRef<KoalaPosition | null>(position);
  positionRef.current = position;

  const applyDockStyle = useCallback((pos: KoalaPosition | null) => {
    const dock = ref.current;
    if (!dock) return;
    dock.style.removeProperty("margin-right");
    dock.style.removeProperty("margin-bottom");
    if (pos) {
      dock.style.left = `${Math.round(pos.x)}px`;
      dock.style.top = `${Math.round(pos.y)}px`;
      dock.style.right = "auto";
      dock.style.bottom = "auto";
    } else {
      dock.style.removeProperty("left");
      dock.style.removeProperty("top");
      dock.style.removeProperty("right");
      dock.style.removeProperty("bottom");
    }
  }, []);

  // Re-apply and clamp whenever visibility, route, or saved position changes.
  useEffect(() => {
    const dock = ref.current;
    if (!dock || !visible) return;
    if (!position) {
      applyDockStyle(null);
      return;
    }
    const rect = dock.getBoundingClientRect();
    const clamped = clampToViewport(position.x, position.y, rect.width || 132, rect.height || 154);
    applyDockStyle(clamped);
    if (Math.abs(clamped.x - position.x) > 1 || Math.abs(clamped.y - position.y) > 1) {
      setPosition(clamped);
      saveStoredPosition(clamped);
    }
  }, [path, visible, position, applyDockStyle]);

  // Keep Koala inside viewport when browser window resizes or phone rotates.
  useEffect(() => {
    if (!visible) return;
    const handleResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      const cur = positionRef.current;
      const dock = ref.current;
      if (!cur || !dock) return;
      const rect = dock.getBoundingClientRect();
      const clamped = clampToViewport(cur.x, cur.y, rect.width || 132, rect.height || 154);
      applyDockStyle(clamped);
      if (Math.abs(clamped.x - cur.x) > 1 || Math.abs(clamped.y - cur.y) > 1) {
        setPosition(clamped);
        saveStoredPosition(clamped);
      }
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
    };
  }, [visible, applyDockStyle]);

  const onDragPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const dock = ref.current;
    if (!dock) return;

    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const rect = dock.getBoundingClientRect();
    const startLeft = rect.left;
    const startTop = rect.top;
    const dockWidth = rect.width || 132;
    const dockHeight = rect.height || 154;
    const pointerId = event.pointerId;

    let moved = false;
    let latestPos: KoalaPosition | null = null;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const dx = moveEvent.clientX - startClientX;
      const dy = moveEvent.clientY - startClientY;

      if (!moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        moved = true;
        setIsDragging(true);
      }

      if (moved) {
        moveEvent.preventDefault();
        latestPos = clampToViewport(startLeft + dx, startTop + dy, dockWidth, dockHeight);
        applyDockStyle(latestPos);
      }
    };

    const finishDrag = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
      setIsDragging(false);

      if (moved && latestPos) {
        suppressClickUntilRef.current = Date.now() + 280;
        setPosition(latestPos);
        saveStoredPosition(latestPos);
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
  }, [applyDockStyle]);

  const wasJustDragged = useCallback(() => Date.now() < suppressClickUntilRef.current, []);

  const resetPosition = useCallback(() => {
    setPosition(null);
    saveStoredPosition(null);
    applyDockStyle(null);
  }, [applyDockStyle]);

  const dockWidth = ref.current?.offsetWidth || (viewport.width <= 600 ? 68 : 132);
  const dockHeight = ref.current?.offsetHeight || (viewport.width <= 600 ? 74 : 154);
  const isOnLeft = position !== null && position.x + dockWidth / 2 < viewport.width / 2;
  const isOnTop = position !== null && position.y + dockHeight / 2 < viewport.height * 0.44;

  return {
    dockRef: ref,
    hasCustomPosition: position !== null,
    isDragging,
    isOnLeft,
    isOnTop,
    onDragPointerDown,
    wasJustDragged,
    resetPosition,
  };
}
