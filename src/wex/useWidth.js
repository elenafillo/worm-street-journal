import { useEffect, useState } from "react";

/**
 * The rendered width of an element, kept current with a ResizeObserver.
 *
 * Returns a callback ref rather than taking a ref object, so an element that
 * mounts later (a panel opened after first render) is still measured.
 *
 *   const [ref, width] = useWidth();
 *   <div ref={ref}>…</div>
 */
export function useWidth() {
  const [el, setEl] = useState(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, width];
}
