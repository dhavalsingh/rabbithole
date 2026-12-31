import { useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { diagramSize, type Visual } from "@/sdk";
import { FigureViewer } from "./blocks";

/** Decode the agent's SVG as an image. Never insert its markup into the page. */
export function Diagram({ visual }: { visual: Visual }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => {
    setFailed(false);
    const image = new Image();
    const url = URL.createObjectURL(new Blob([visual.svg], { type: "image/svg+xml" }));
    image.onload = () => {
      const el = canvas.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx || !image.naturalWidth || !image.naturalHeight) return setFailed(true);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.drawImage(image, 0, 0, el.width, el.height);
    };
    image.onerror = () => setFailed(true);
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [visual.svg]);

  if (failed) return <p className="mt-3 text-sm text-slate">{visual.alt}</p>;
  return (
    <>
      <button
        type="button"
        title="Enlarge diagram"
        aria-label={`Enlarge diagram. ${visual.alt}`}
        className="group relative mt-3 block w-full cursor-zoom-in rounded-xl border border-line bg-paper p-3 hover:border-accent-line"
        onClick={() => setExpanded(canvas.current!.toDataURL())}
      >
        <canvas ref={canvas} {...diagramSize(visual.svg)} role="img" aria-label={visual.alt} className="mx-auto block h-auto max-h-64 max-w-full" />
        <Maximize2 size={14} aria-hidden className="absolute top-2 right-2 text-muted group-hover:text-accent" />
      </button>
      {expanded && (
        <FigureViewer images={[{ type: "image", src: expanded, alt: visual.alt }]} index={0} select={() => setExpanded(null)} />
      )}
    </>
  );
}
