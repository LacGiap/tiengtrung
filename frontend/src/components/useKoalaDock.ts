import { useEffect, useRef } from "react";

// Keep the Koala dock anchored in the bottom-right corner with only tiny micro-adjustments.
export function useKoalaDock(path: string, visible: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dock = ref.current;
    if (!dock || !visible) return;
    dock.style.removeProperty("margin-right");
    dock.style.removeProperty("margin-bottom");
  }, [path, visible]);
  return ref;
}
