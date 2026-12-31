/**
 * One renderer per document block type. To support a new kind of input (PDF, PR…),
 * add a Block variant in sdk/types.ts, produce it in the sdk, and render it here.
 */
import { Fragment, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Marked } from "@/components/marked";
import { blockText, type Block, type DiffLine } from "@/sdk";

export function Blocks({ blocks }: { blocks: Block[] }) {
  const images = blocks.filter((b) => b.type === "image");
  const [active, setActive] = useState<number | null>(null);
  return (
    <div className="rh-blocks flex flex-col gap-4 wrap-anywhere">
      {blocks.map((b, i) => b.type === "image" ? (
        <Figure key={i + b.src} image={b} open={() => setActive(images.indexOf(b))} />
      ) : (
        <BlockView key={i} block={b} />
      ))}
      {active !== null && images[active] && (
        <FigureViewer images={images} index={active} select={setActive} />
      )}
    </div>
  );
}

type ImageBlock = Extract<Block, { type: "image" }>;

function Figure({ image, open }: { image: ImageBlock; open: () => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="text-sm text-slate">{image.alt || "Image"} (unavailable)</div>;
  return (
    <button onClick={open} className="self-center max-w-full cursor-zoom-in" title="Enlarge image">
      <img src={image.src} alt={image.alt || "Article image"} referrerPolicy="no-referrer" loading="lazy" onError={() => setFailed(true)} />
    </button>
  );
}

export function FigureViewer({ images, index, select }: { images: ImageBlock[]; index: number; select: (i: number | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  const current = images[index]!;
  const move = (step: number) => {
    setZoom(false);
    select((index + step + images.length) % images.length);
  };
  return (
    <dialog
      ref={ref}
      aria-label={images.length === 1 ? current.alt || "Image" : "Article images"}
      className="m-auto max-h-[95dvh] max-w-[95vw] rounded-lg bg-paper text-ink backdrop:bg-black/60"
      onClose={() => select(null)}
      onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}
      onKeyDown={(e) => {
        if (images.length < 2) return;
        if (e.key === "ArrowLeft") move(-1);
        if (e.key === "ArrowRight") move(1);
      }}
    >
      <div className="flex items-center gap-1 p-2 text-sm [&_button]:max-sm:px-2">
        {images.length > 1 && (
          <>
            <Button size="nav" variant="nav" onClick={() => move(-1)}>Previous</Button>
            <span aria-live="polite">{index + 1} / {images.length}</span>
            <Button size="nav" variant="nav" onClick={() => move(1)}>Next</Button>
          </>
        )}
        <Button className="ml-auto" size="nav" variant="nav" onClick={() => setZoom(!zoom)}>{zoom ? "Fit" : "Zoom"}</Button>
        <Button size="nav" variant="nav" onClick={() => ref.current?.close()}>Close</Button>
      </div>
      <div className="max-h-[80dvh] overflow-auto" key={index}>
        <button
          title={zoom ? "Fit image" : "Show full size"}
          className={zoom ? "block cursor-zoom-out" : "mx-auto block cursor-zoom-in"}
          onClick={() => setZoom(!zoom)}
        >
          <img
            className={zoom ? "max-w-none" : "max-h-[80dvh] max-w-[95vw] object-contain"}
            src={current.src} alt={current.alt || "Article image"} referrerPolicy="no-referrer"
          />
        </button>
      </div>
    </dialog>
  );
}

function BlockView({ block }: { block: Block }) {
  const context = blockText(block).slice(0, 800);
  switch (block.type) {
    case "paragraph": {
      if (block.example) {
        return (
          <pre className="m-0 rounded-lg border border-line bg-paper-2 p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-ink-3">
            <Marked text={block.text} context={context} />
          </pre>
        );
      }
      const indent = /^(?:•|\d+\.) /.test(block.text) ? "pl-[1.25em] -indent-[1.25em]" : "";
      return (
        <p className={`m-0 font-serif text-[18.5px] leading-[1.65] text-ink-2 [text-wrap:pretty] ${indent}`}>
          <Marked text={block.text} context={context} />
        </p>
      );
    }
    case "heading": {
      const size = block.level === 3 ? "text-[23px]" : "text-[28px]";
      return (
        <h2 className={`mt-[1.1em] mb-0 scroll-mt-6 font-serif ${size} leading-[1.2] font-semibold tracking-tight text-ink text-pretty`}>
          <Marked text={block.text} context={context} />
        </h2>
      );
    }
    case "note":
      return (
        <p className="m-0 font-serif text-[17px] leading-[1.7] text-slate [text-wrap:pretty]">
          <Marked text={block.text} context={context} />
        </p>
      );
    case "hint":
      return <p className="m-0 text-[12.5px] leading-[1.6] text-faint">{block.text}</p>;
    case "code":
      return (
        <div className="overflow-x-auto rounded-[10px] border border-line bg-paper-2 px-[22px] py-5 font-mono text-[12.5px] leading-[2] text-ink-3">
          {block.lines.map((line, i) => (
            <div key={i} className="whitespace-pre">
              {line === "" ? " " : <CodeLine line={line} context={context} />}
            </div>
          ))}
        </div>
      );
    case "diff":
      return (
        <div className="overflow-hidden rounded-[10px] border border-line font-mono text-[12.5px] leading-[1.9]">
          <div className="bg-panel px-4 py-2 text-[11px] text-slate">{block.file}</div>
          <div className="px-4 py-2.5 text-ink-3">
            {block.lines.map((l, i) => (
              <DiffRow key={i} line={l} context={context} />
            ))}
          </div>
        </div>
      );
    case "summary":
      return (
        <div className="flex max-sm:flex-col gap-[18px] rounded-[10px] border border-line bg-paper-2 px-[18px] py-3.5 text-[12.5px] leading-[1.6] text-ink-3">
          {block.items.map((it) => (
            <div key={it.k} className="flex-1">
              <span className={`rh-kicker ${it.tone === "warn" ? "text-rust" : "text-accent"}`}>
                {it.k}
              </span>
              <br />
              <Marked text={it.text} context={context} />
            </div>
          ))}
        </div>
      );
    case "table":
      return (
        <div className="overflow-x-auto rounded-[10px] border border-line text-[13.5px] leading-relaxed text-ink-3">
          <table className="w-full text-left">
            <thead className="bg-panel text-slate">
              <tr>
                {block.columns.map((c, i) => <th key={i} className="min-w-28 px-3 py-2 align-top">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-line">
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      className={["px-3 py-2.5 align-top", cell.mono ? "font-mono" : "", cell.muted ? "text-slate" : "", cell.flag ? "font-semibold text-rust" : ""].join(" ")}
                    >
                      <Marked text={cell.text} context={context} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

/**
 * Tiny tokenizer, enough for the demo listing: `//` comments dimmed (markers allowed
 * inside), a few keywords in accent, `: Type` annotations muted.
 */
function CodeLine({ line, context }: { line: string; context: string }) {
  const at = line.indexOf("//");
  const code = at === -1 ? line : line.slice(0, at);
  const comment = at === -1 ? null : line.slice(at);
  return (
    <>
      {tokenize(code).map((t, i) => (
        <span key={i} className={TOKEN_CLASS[t.kind]}>
          {t.text}
        </span>
      ))}
      {comment !== null && (
        <span className="text-faint">
          <Marked text={comment} context={context} />
        </span>
      )}
    </>
  );
}

const TOKEN_CLASS = { plain: "", kw: "text-accent", type: "text-muted" } as const;
const KEYWORDS = /\b(const|let|function|return|if|else|import|export|new|for|while)\b/g;
const TYPES = /(:\s*)([A-Z]\w*|number|string|boolean)\b/g;

function tokenize(code: string): { kind: "plain" | "kw" | "type"; text: string }[] {
  const out: { kind: "plain" | "kw" | "type"; text: string }[] = [];
  const marks: { start: number; end: number; kind: "kw" | "type" }[] = [];
  for (const m of code.matchAll(KEYWORDS)) marks.push({ start: m.index!, end: m.index! + m[0].length, kind: "kw" });
  for (const m of code.matchAll(TYPES)) {
    const start = m.index! + m[1]!.length;
    marks.push({ start, end: start + m[2]!.length, kind: "type" });
  }
  marks.sort((a, b) => a.start - b.start);
  let last = 0;
  for (const mk of marks) {
    if (mk.start < last) continue;
    if (mk.start > last) out.push({ kind: "plain", text: code.slice(last, mk.start) });
    out.push({ kind: mk.kind, text: code.slice(mk.start, mk.end) });
    last = mk.end;
  }
  if (last < code.length) out.push({ kind: "plain", text: code.slice(last) });
  return out;
}

function DiffRow({ line, context }: { line: DiffLine; context: string }) {
  const style: Record<DiffLine["kind"], string> = {
    add: "-mx-4 bg-diff-add-bg px-4 text-diff-add",
    del: "-mx-4 bg-danger-bg px-4 text-danger",
    ctx: "text-ink-3",
    skip: "text-faint",
  };
  const prefix = line.kind === "add" ? "+ " : line.kind === "del" ? "- " : "  ";
  return (
    <div className={`whitespace-pre-wrap ${style[line.kind]}`}>
      {prefix}
      {line.kind === "skip" ? (
        line.text
      ) : (
        <Fragment>
          <Marked text={line.text} context={context} />
        </Fragment>
      )}
    </div>
  );
}
