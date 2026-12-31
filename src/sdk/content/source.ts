/**
 * Turning source text into verbatim blocks.
 *
 * The reader wants the original text, not a rewrite. Pasted text is split into
 * paragraphs; fetched pages arrive as markdown (Jina Reader) and are parsed with
 * `marked`, then flattened into blocks: headings, paragraphs, code, quotes, lists,
 * tables and remote images. Link text is kept and its url dropped, Wikipedia-style
 * citation links (`[1]`) are removed, emphasis marks go.
 */
import { marked, type Token, type Tokens } from "marked";
import type { Block, TableRow } from "../types";

export interface ParsedSource {
  title?: string;
  blocks: Block[];
}

/** Jina Reader prefixes its markdown with `Key: value` lines (Title, URL Source, Warning, …). */
const JINA_HEADER = /^Title:\s*(.+?)\n(?:[A-Z][\w ]*:[^\n]*\n|\n)*?Markdown Content:\n/;

export function parseSource(raw: string): ParsedSource {
  let text = raw.replace(/\r\n?/g, "\n").trim();
  let title: string | undefined;
  const jina = text.match(JINA_HEADER);
  if (jina) {
    title = jina[1]?.trim();
    text = text.slice(jina[0].length).trim();
  }
  return { title, blocks: markdownToBlocks(text, !!jina) };
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m);
const CITATION = /^\[?\d+\]?$|^\[?[a-z]\]?$|^note \d+$/i;

/** Inline tokens → plain text. */
function inlineText(tokens: Token[] | undefined, fromReader = false): string {
  if (!tokens) return "";
  let out = "";
  for (const [index, t] of tokens.entries()) {
    // Jina can join emphasized words to the following word, e.g. "**does**work".
    const previous = tokens[index - 1];
    if (fromReader && (previous?.type === "strong" || previous?.type === "codespan") && /^(?!s\b)[a-zA-Z]/.test(t.raw)) out += " ";
    // A multiplication such as 2*x + 3*y can look like Markdown emphasis.
    if (fromReader && t.type === "em" && t.raw.startsWith("*") && /\d$/.test(out)) {
      out += t.raw;
      continue;
    }
    switch (t.type) {
      case "text":
      case "escape":
      case "codespan":
        out += decode((t as Tokens.Text).text);
        break;
      case "strong":
      case "em":
      case "del":
        out += inlineText((t as Tokens.Strong).tokens);
        break;
      case "link": {
        const inner = inlineText((t as Tokens.Link).tokens).trim();
        if (!CITATION.test(inner)) out += inner; // keep the words, drop the url; drop [1] citations
        break;
      }
      case "image":
      case "html":
        break;
      case "br":
        out += "\n";
        break;
      default:
        out += decode((t as { raw?: string }).raw ?? "");
    }
  }
  return out;
}

// stray "****" is Jina's rendering of two adjacent bold spans ("**mRNA****vaccine**"); a space is what was there
const tidy = (s: string) => s.replace(/\*{2,}/g, " ").replace(/\s+/g, " ").replace(/\s+([,.;:!?)])/g, "$1").trim();

/** Inline markdown → plain text, e.g. for a title. */
export function inlineToText(s: string): string {
  return tidy(inlineText(marked.lexer(s).flatMap((t) => (t as Tokens.Paragraph).tokens ?? [])));
}

// Some fetched pages lose their code fences. Only separate a leading example
// with recognizable syntax, never the paragraph that can follow on the next line.
function exampleLength(lines: string[]): number {
  const tag = /^"?<(?:\|[\w-]+\||[\w-]+)>/;
  let i = 0;
  if (tag.test(lines[0]!)) {
    while (i < lines.length && tag.test(lines[i]!)) {
      const header = lines[i++]!;
      // Token-delimited role headers can have their message on the next line.
      if (header.endsWith("|>") && i < lines.length && !tag.test(lines[i]!)) i++;
    }
    return i;
  }
  const statement = /^(?:# |for [\w, ]+ in |with [\w.]+\(|[\w.]+\(.*\)\s*(?:#.*)?$)/;
  const assignment = /^[\w.]+(?:\[\w+\])?(?:, *\w+)*\s*[-+*/]?=(?!=)/;
  for (const line of lines) {
    const continuation = i > 0 && (/^\s/.test(line) || /[+*(]\s*$/.test(lines[i - 1]!));
    if (!continuation && !statement.test(line) && !assignment.test(line)) break;
    i++;
  }
  return i;
}

export function markdownToBlocks(text: string, fromReader = false): Block[] {
  const blocks: Block[] = [];
  const push = (b: Block | null) => b && blocks.push(b);

  // A figure can share a markdown paragraph with its introduction or caption.
  function paragraph(tokens: Token[]) {
    const flush = (part: Token[]) => {
      const value = inlineText(part, fromReader).trim();
      const lines = value.split("\n");
      const count = fromReader ? exampleLength(lines) : 0;
      if (count > 0) {
        const snippet = lines.splice(0, count).join("\n");
        const last = blocks.at(-1);
        if (last?.type === "paragraph" && last.example) last.text += "\n\n" + snippet;
        else push({ type: "paragraph", text: snippet, example: true });
      }
      const text = tidy(lines.join(" "));
      if (text) push({ type: "paragraph", text });
    };
    let start = 0;
    for (const [i, token] of tokens.entries()) {
      const image = token.type === "link" && token.tokens?.length === 1 ? token.tokens[0] : token;
      if (image?.type !== "image") continue;
      const url = URL.parse(image.href);
      if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) continue;
      flush(tokens.slice(start, i));
      push({ type: "image", src: url.href, alt: decode(image.text) });
      start = i + 1;
    }
    flush(tokens.slice(start));
  }

  const walk = (tokens: Token[]) => {
    for (const t of tokens) {
      switch (t.type) {
        case "heading": {
          const h = t as Tokens.Heading;
          const s = tidy(inlineText(h.tokens));
          if (s) push({ type: "heading", level: Math.min(3, h.depth) as 1 | 2 | 3, text: s });
          break;
        }
        case "paragraph":
          paragraph((t as Tokens.Paragraph).tokens);
          break;
        case "text": {
          // loose list items and blockquote bodies arrive as bare text tokens
          const s = tidy(inlineText((t as Tokens.Text).tokens ?? [t]));
          if (s) push({ type: "paragraph", text: s });
          break;
        }
        case "code": {
          const lines = (t as Tokens.Code).text.split("\n");
          if (lines.some((l) => l.trim())) push({ type: "code", lines });
          break;
        }
        case "blockquote": {
          const s = tidy(inlineText(flattenInline((t as Tokens.Blockquote).tokens)));
          if (s) push({ type: "note", text: s });
          break;
        }
        case "list": {
          const list = t as Tokens.List;
          list.items.forEach((item, i) => {
            const s = tidy(inlineText(flattenInline(item.tokens), fromReader));
            if (s) push({ type: "paragraph", text: `${list.ordered ? `${(Number(list.start) || 1) + i}.` : "•"} ${s}` });
          });
          break;
        }
        case "table": {
          const tb = t as Tokens.Table;
          const columns = tb.header.map((c) => tidy(inlineText(c.tokens)));
          const rows: TableRow[] = tb.rows.map((r) => r.map((c) => ({ text: tidy(inlineText(c.tokens)) })));
          if (columns.some(Boolean)) push({ type: "table", columns, rows });
          break;
        }
        default:
          break; // space, hr, html, def
      }
    }
  };
  walk(marked.lexer(text));
  return blocks;
}

/** block tokens inside a quote or list item → their inline tokens, joined by spaces */
function flattenInline(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (const t of tokens) {
    const inner = (t as { tokens?: Token[] }).tokens;
    if (t.type === "list") {
      for (const item of (t as Tokens.List).items) out.push(...flattenInline(item.tokens), { type: "text", raw: " ", text: " " } as Tokens.Text);
    } else if (inner && t.type !== "link" && t.type !== "strong" && t.type !== "em") out.push(...inner, { type: "text", raw: " ", text: " " } as Tokens.Text);
    else out.push(t);
  }
  return out;
}

/** Plain text of the blocks, for the agent (capped). */
export function sourceText(blocks: Block[], max = 12_000): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === "paragraph" || b.type === "heading" || b.type === "note") parts.push(b.text);
    else if (b.type === "image") parts.push(b.alt);
    else if (b.type === "code") parts.push(b.lines.join("\n"));
    else if (b.type === "table") parts.push([b.columns.join(" | "), ...b.rows.map((r) => r.map((c) => c.text).join(" | "))].join("\n"));
  }
  return parts.join("\n\n").slice(0, max);
}
