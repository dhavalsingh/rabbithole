import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStore } from "@/hooks";

export interface PaneGeometry {
  width: number;
  left?: number;
  right?: number;
  zIndex: number;
}

export function useSlidingPanes(paneCount: number) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [scrollL, setScrollL] = useState(0);
  const [viewW, setViewW] = useState(() => window.innerWidth);
  const reveal = useStore((s) => s.session.reveal);

  useLayoutEffect(() => {
    const el = scrollerRef.current!;
    const measure = () => setViewW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // On narrow screens each page gets the full width and swipes independently.
  // Wider screens keep the stacked title strips and fit a pair side by side.
  const single = viewW < 960;
  const spine = single ? 0 : 46;
  const pairWidth = viewW - (paneCount - 1) * spine;
  const width = single || !paneCount ? viewW : Math.min(740, Math.max(420, Math.floor(pairWidth / 2)));
  const goPane = useCallback((i: number) => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollerRef.current?.scrollTo({ left: i * (width - spine), behavior: reduced ? "instant" : "smooth" });
  }, [width, spine]);

  useEffect(() => {
    if (reveal) goPane(Math.min(reveal.index + 1, paneCount));
  }, [reveal, paneCount, goPane]);

  const geometry = (i: number): PaneGeometry => ({
    width,
    left: single ? undefined : i * spine,
    right: single ? undefined : (paneCount + 1 - i) * spine - width,
    zIndex: i + 1,
  });
  const covered = (i: number) => {
    if (single || !paneCount) return false;
    const x = i * width - scrollL;
    return (i < paneCount && x + width <= (i + 1) * spine + 6) || x >= viewW - (paneCount + 1 - i) * spine + 2;
  };

  return { scrollerRef, single, goPane, geometry, covered, onScroll: (e: React.UIEvent<HTMLDivElement>) => setScrollL(e.currentTarget.scrollLeft) };
}
