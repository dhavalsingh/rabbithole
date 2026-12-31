/**
 * Renders marked text ("… a [[softmax]] …") as prose with clickable terms.
 * Clicking a term opens its pane to the right of `fromIndex` (-1 = the article).
 */
import { useReader, useStore } from "@/hooks";
import { scopedId, segments, strip } from "@/sdk";

export function Marked({ text, fromIndex = -1, context }: { text: string; fromIndex?: number; context?: string }) {
  const reader = useReader();
  const docId = useStore((s) => s.session.docId);
  const demo = useStore((s) => s.session.docId && s.library.documents[s.session.docId]?.source === "demo");
  const concepts = useStore((s) => s.library.concepts);

  const segs = segments(text, {
    // A global demo name like "softmax" must not override this article's answer.
    labelFor: (id) => demo ? concepts[id]?.label : undefined,
    idFor: (term) => (docId ? scopedId(docId, term) : term),
  });
  const ctx = context ?? strip(text, demo ? (id) => concepts[id]?.label : undefined);

  return (
    <>
      {segs.map((sg, i) =>
        sg.kind === "text" ? (
          <span key={i}>{sg.text}</span>
        ) : (
          <span
            key={i}
            className="rh-term scroll-my-6"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
            onClick={(e) => {
              const term = e.currentTarget;
              reader.openConcept({ conceptId: sg.conceptId, label: sg.label, fromIndex, context: ctx });
              requestAnimationFrame(() => {
                const options = { block: "nearest", inline: "nearest", container: "nearest" } as const;
                term.scrollIntoView(options);
              });
            }}
          >
            {sg.text}
          </span>
        ),
      )}
    </>
  );
}
