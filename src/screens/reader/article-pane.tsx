import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useReader, useStore } from "@/hooks";
import { annotationPending, blockText, type Document } from "@/sdk";
import { Blocks } from "./blocks";
import type { PaneGeometry } from "./use-sliding-panes";

/** The section list yields its space to the concept trail. */
export function ArticlePane({
  doc,
  geometry,
  showOutline,
  stripVisible,
  onStrip,
}: {
  doc: Document;
  geometry: PaneGeometry;
  showOutline: boolean;
  stripVisible: boolean;
  onStrip: () => void;
}) {
  const concepts = useStore((s) => s.library.concepts);
  const sections = useMemo(() => doc.blocks.flatMap((b) =>
    b.type === "heading" ? [{ label: blockText(b, (id) => concepts[id]?.label), level: b.level }] : []
  ), [doc.blocks, concepts]);
  const pane = useRef<HTMLDivElement>(null);
  const currentLink = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(0);
  const outline = showOutline && sections.length > 0;
  const menu = !outline && sections.length > 0;

  useLayoutEffect(() => {
    const el = pane.current!;
    const headings = Array.from(el.querySelectorAll("h2"));
    const update = () => {
      if (el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return setActive(headings.length);
      const top = el.getBoundingClientRect().top + 48;
      const next = headings.findIndex((h) => h.getBoundingClientRect().top > top);
      setActive(next < 0 ? headings.length : next);
    };
    update();
    el.addEventListener("scroll", update);
    return () => el.removeEventListener("scroll", update);
  }, [sections, menu]);

  // Save the paragraph and its offset rather than a page percentage. Image heights
  // and line breaks change when reopening an article or making room for a pane.
  useLayoutEffect(() => {
    const el = pane.current!;
    const key = `rabbithole:place:${doc.id}`;
    const blocks = el.querySelector(".rh-blocks")!.children;
    const save = () => {
      const top = el.getBoundingClientRect().top;
      const i = Array.from(blocks).findIndex((b) => b.getBoundingClientRect().bottom > top);
      if (i < 0) return;
      const offset = blocks[i]!.getBoundingClientRect().top - top;
      try { localStorage.setItem(key, JSON.stringify([i, offset])); } catch { /* storage disabled */ }
    };
    try {
      const [i, offset] = JSON.parse(localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? "[]");
      const target = blocks[i];
      if (target) el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - offset;
    } catch { /* storage disabled */ }
    el.addEventListener("scrollend", save);
    window.addEventListener("pagehide", save);
    return () => {
      save();
      el.removeEventListener("scrollend", save);
      window.removeEventListener("pagehide", save);
    };
  }, [doc.id, geometry.width]);

  useEffect(() => {
    currentLink.current?.scrollIntoView({ block: "nearest" });
  }, [active, outline]);

  function jump(index: number) {
    const el = pane.current!;
    if (index === 0) el.scrollTop = 0;
    else el.querySelectorAll("h2")[index - 1]?.scrollIntoView({ block: "start", inline: "nearest" });
  }

  return (
    <div className="sticky flex flex-none snap-start justify-center bg-paper" style={geometry}>
      <Spine label={doc.title} visible={stripVisible} onClick={onStrip} tone="muted" />
      <div className="flex min-w-0 max-w-[750px] flex-1 flex-col">
        {menu && (
          <label className="flex items-center gap-3 border-b border-line px-[clamp(20px,5%,40px)] text-sm text-slate">
            <span className="font-semibold text-accent">Sections</span>
            <select
              aria-label="Jump to section"
              className="min-w-0 flex-1 truncate bg-paper py-3 text-base"
              value={active}
              onChange={(e) => jump(Number(e.target.value))}
            >
              <option value={0}>Introduction</option>
              {sections.map((s, i) => <option key={i} value={i + 1}>{s.label}</option>)}
            </select>
          </label>
        )}
        <div ref={pane} data-pane={-1} className="relative flex-1 overflow-auto px-[clamp(20px,5%,40px)] pt-10 pb-16">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] text-slate">
            {doc.source === "url" ? (
              <a href={`https://${doc.url}`} target="_blank" rel="noreferrer" className="font-semibold wrap-anywhere underline decoration-dotted underline-offset-4 hover:text-accent">
                {doc.meta} ↗
              </a>
            ) : <span className="font-semibold wrap-anywhere">{doc.meta}</span>}
            <AgentHint doc={doc} />
          </div>
          <h1 className="mt-3 mb-7 font-serif text-[36px] leading-[1.12] font-semibold tracking-tight text-balance wrap-anywhere text-ink">{doc.title}</h1>
          <Blocks blocks={doc.blocks} />
        </div>
      </div>
      {outline && (
        <nav aria-label="In this article" className="my-10 flex w-[268px] flex-col pr-5 pl-3">
          <h2 className="mb-4 text-[15px] font-bold">In this article</h2>
          <div className="overflow-y-auto overscroll-contain">
            {[{ label: "Introduction", level: 1 }, ...sections].map((s, i) => (
              <button
                key={i}
                ref={i === active ? currentLink : undefined}
                aria-current={i === active ? "location" : undefined}
                onClick={() => jump(i)}
                className={`block w-full border-l-2 border-line py-2 pr-3 text-left leading-snug wrap-anywhere text-slate hover:bg-bg hover:text-ink focus-visible:-outline-offset-2 aria-[current=location]:border-accent aria-[current=location]:text-accent ${s.level > 2 ? "pl-7 text-[13px]" : "pl-4 text-sm font-medium"}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

function AgentHint({ doc }: { doc: Document }) {
  const reader = useReader();
  const pending = useStore((s) => annotationPending(s, doc.id));
  const connected = useStore((s) => s.agent.mock || s.agent.link === "polling");
  if (!pending || doc.annotated) return null;
  if (connected) return <span>Finding terms…</span>;
  return (
    <button className="text-accent hover:underline" onClick={() => reader.setDrawerOpen(true)}>
      Connect an agent for highlights
    </button>
  );
}

/** The vertical title strip a pane collapses to. */
export function Spine({ label, visible, onClick, tone }: { label: string; visible: boolean; onClick: () => void; tone: "muted" | "accent" }) {
  return (
    <div
      onClick={onClick}
      title={label}
      className={`absolute top-0 bottom-0 left-0 z-[5] box-border flex w-spine cursor-pointer items-start justify-center border-r border-line py-[18px] transition-opacity duration-250 ${
        tone === "muted" ? "bg-paper" : "bg-paper-2"
      } ${visible ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <span
        className={`overflow-hidden whitespace-nowrap text-[12px] font-semibold tracking-[0.04em] [writing-mode:vertical-rl] ${
          tone === "muted" ? "text-muted" : "text-accent"
        }`}
      >
        {label}
      </span>
    </div>
  );
}
