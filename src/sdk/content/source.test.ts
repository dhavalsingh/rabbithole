import { describe, expect, test } from "bun:test";
import { markTerms } from "./markers";
import { inlineToText, parseSource } from "./source";

describe("source parsing", () => {
  test("jina header, headings, paragraphs, code, quotes, links, images", () => {
    const raw = `Title: Attention Is All You Need\n\nURL Source: https://arxiv.org/abs/1706.03762\n\nMarkdown Content:\n# Abstract\n\nThe dominant [sequence transduction](https://x) models…\n![fig](img.png)\n\n> a quote\n\n\`\`\`\nconst x = 1;\n\`\`\`\n\n- first\n- second`;
    const p = parseSource(raw);
    expect(p.title).toBe("Attention Is All You Need");
    expect(p.blocks).toEqual([
      { type: "heading", level: 1, text: "Abstract" },
      { type: "paragraph", text: "The dominant sequence transduction models…" },
      { type: "note", text: "a quote" },
      { type: "code", lines: ["const x = 1;"] },
      { type: "paragraph", text: "• first" },
      { type: "paragraph", text: "• second" },
    ]);
  });

  test("plain pasted text splits on blank lines", () => {
    expect(parseSource("one\ntwo\n\nthree").blocks).toEqual([
      { type: "paragraph", text: "one two" },
      { type: "paragraph", text: "three" },
    ]);
  });

  test("wikipedia via jina: citations dropped, link titles ignored, adjacent bold spans, image links", () => {
    const raw = `[![Image 1](https://i.png)](https://l)\n\nAn **mRNA****vaccine** is a type of [vaccine](https://en.wikipedia.org/wiki/Vaccine "Vaccine") response.[[1]](https://x#cite_note-1) It works.[[2]](https://x#cite_note-2)[[3]](https://x#cite_note-3)\n\n| Test | Result |\n|---|---|\n| A1c | 5.9 |`;
    const p = parseSource(raw);
    expect(p.blocks).toEqual([
      { type: "image", src: "https://i.png/", alt: "Image 1" },
      { type: "paragraph", text: "An mRNA vaccine is a type of vaccine response. It works." },
      { type: "table", columns: ["Test", "Result"], rows: [[{ text: "A1c" }, { text: "5.9" }]] },
    ]);
  });

  test("keeps remote figures in order, including prose on the next line", () => {
    const raw = "A plot\n![Curve](https://example.org/plot.png)\nThe slope.\n\n![ignore](data:image/png,test)\n![bad](javascript:alert(1))";
    expect(parseSource(raw).blocks).toEqual([
      { type: "paragraph", text: "A plot" },
      { type: "image", src: "https://example.org/plot.png", alt: "Curve" },
      { type: "paragraph", text: "The slope." },
    ]);
  });

  test("fetched examples retain line breaks, indentation and words after emphasis", () => {
    const raw = "Title: Code\n\nMarkdown Content:\nfor item in data:\n  show(item)\nThis **does**work.";
    expect(parseSource(raw).blocks).toEqual([
      { type: "paragraph", example: true, text: "for item in data:\n  show(item)" },
      { type: "paragraph", text: "This does work." },
    ]);
    expect(parseSource("**pre**fix").blocks).toEqual([{ type: "paragraph", text: "prefix" }]);
  });

  test("keeps multiplication signs in examples and plurals after bold text", () => {
    const raw = "Title: Math\nMarkdown Content:\ny = 2*x + 3*x*x\n\nTwo **GPU**s";
    expect(parseSource(raw).blocks).toEqual([
      { type: "paragraph", example: true, text: "y = 2*x + 3*x*x" },
      { type: "paragraph", text: "Two GPUs" },
    ]);
  });

  test("groups prompt turns without swallowing the paragraph after them", () => {
    const raw = "Title: Prompt\nMarkdown Content:\n&lt;|role|&gt;user&lt;|end|&gt;\nHello\n\n&lt;|role|&gt;bot&lt;|end|&gt;\nHi\nNext paragraph.";
    expect(parseSource(raw).blocks).toEqual([
      { type: "paragraph", example: true, text: "<|role|>user<|end|>\nHello\n\n<|role|>bot<|end|>\nHi" },
      { type: "paragraph", text: "Next paragraph." },
    ]);
  });

  test("inline markdown is flattened", () => {
    expect(inlineToText("**bold** and `code` and [link](u) and *em*")).toBe("bold and code and link and em");
  });
});

describe("markTerms", () => {
  test("first occurrence, word boundaries, longest first, no nesting", () => {
    const { text, placed } = markTerms("Multi-head attention uses attention. Attentional is different.", ["attention", "multi-head attention"]);
    expect(text).toBe("[[multi-head attention|Multi-head attention]] uses [[attention]]. Attentional is different.");
    expect(placed).toEqual(["multi-head attention", "attention"]);
  });
  test("skips terms that are absent or already inside a marker", () => {
    const { text, placed } = markTerms("A [[softmax]] layer", ["softmax", "nothing"]);
    expect(text).toBe("A [[softmax]] layer");
    expect(placed).toEqual([]);
  });
});
