/**
 * Highlight-to-ask. Selecting text inside any pane floats a composer under it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { BareInput } from "@/components/ui/input";
import { useReader, useStore } from "@/hooks";

const HIGHLIGHT = "rh-sel";
const hasHighlightApi = () => typeof Highlight !== "undefined" && typeof CSS !== "undefined" && !!CSS.highlights;
const touchSelection = () => matchMedia("(pointer: coarse)").matches;

export function clearHighlight() {
  if (hasHighlightApi()) CSS.highlights.delete(HIGHLIGHT);
}

export function useSelectionCapture() {
  const reader = useReader();
  const selection = useStore((s) => s.session.selection);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const capture = useCallback((commit: boolean) => {
    const sel = window.getSelection();
    const pane = sel?.anchorNode?.parentElement?.closest<HTMLElement>("[data-pane]");
    if (!sel || !pane || sel.isCollapsed || !sel.rangeCount) {
      clearHighlight();
      if (commit) reader.select(null);
      return;
    }

    const range = sel.getRangeAt(0);
    if (hasHighlightApi()) CSS.highlights.set(HIGHLIGHT, new Highlight(range.cloneRange()));
    if (!commit) return;
    const text = sel.toString().trim();
    if (text.length < 3 || text.length > 600) return reader.select(null);
    const r = range.getBoundingClientRect();
    // Keep the native handles on touch so the reader can extend the selection.
    const touch = touchSelection();
    if (!touch && hasHighlightApi()) sel.removeAllRanges();
    const gap = touch ? 28 : 10;
    const below = r.bottom + gap;
    const height = 48;
    reader.select({
      text,
      fromIndex: Number(pane.dataset.pane),
      x: r.left + r.width / 2,
      y: below + height + 8 <= window.innerHeight ? below : r.top - gap - height,
    });
  }, [reader]);

  // A long press and moving the selection handles can both happen without mouseup.
  useEffect(() => {
    const onChange = () => {
      if (document.activeElement?.closest("[data-rh-pop]")) return;
      const touch = touchSelection();
      if (touch || !selection) capture(touch);
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, [capture, selection]);

  useEffect(() => {
    if (!selection) clearHighlight();
  }, [selection]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    clearHighlight();
  }, []);

  const onMouseUp = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => capture(true), 10);
  };

  return { onMouseUp };
}

export function SelectionPopover() {
  const reader = useReader();
  const selection = useStore((s) => s.session.selection);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // The keyboard can resize or pan the visual viewport without resizing the page.
  useLayoutEffect(() => {
    const popover = popoverRef.current;
    if (!selection || !popover) return;
    const view = window.visualViewport;
    const place = () => {
      const left = view?.offsetLeft ?? 0;
      const top = view?.offsetTop ?? 0;
      const right = left + (view?.width ?? window.innerWidth);
      const bottom = top + (view?.height ?? window.innerHeight);
      popover.style.maxWidth = right - left - 16 + "px";
      const x = selection.x - popover.offsetWidth / 2;
      popover.style.left = Math.max(left + 8, Math.min(x, right - popover.offsetWidth - 8)) + "px";
      popover.style.top = Math.max(top + 8, Math.min(selection.y, bottom - popover.offsetHeight - 8)) + "px";
    };
    place();
    if (!touchSelection()) inputRef.current?.focus({ preventScroll: true });
    view?.addEventListener("resize", place);
    view?.addEventListener("scroll", place);
    return () => {
      view?.removeEventListener("resize", place);
      view?.removeEventListener("scroll", place);
    };
  }, [selection]);

  if (!selection) return null;
  const ask = () => reader.ask(inputRef.current?.value.trim() || undefined);
  return (
    <div ref={popoverRef} data-rh-pop="1" className="fixed z-40 w-72 animate-pop-fade">
      <div className="flex items-center rounded-full border border-line bg-paper py-[3px] pr-1.5 pl-3.5 shadow-[0_6px_24px_rgba(23,26,38,.10)]">
        <BareInput
          ref={inputRef}
          placeholder="explain…"
          className="py-[7px] text-base md:text-[12.5px]"
          onKeyDown={(e) => {
            if (e.key === "Enter") ask();
            if (e.key === "Escape") reader.select(null);
          }}
        />
        <Button variant="ghost" size="xs" title="Ask" className="py-2 font-semibold text-accent" onClick={ask}>
          Ask
        </Button>
      </div>
    </div>
  );
}
