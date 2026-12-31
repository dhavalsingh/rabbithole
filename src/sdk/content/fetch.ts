/** Fetch public articles as Markdown with Jina Reader, then Defuddle. */
const MAX_CHARS = 60_000;
/** fewer characters of body than this is a caption or an error page, not an article */
const MIN_BODY_CHARS = 400;

export function looksLikeUrl(input: string): boolean {
  const v = input.trim();
  return /^(https?:\/\/|www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(v) && !/\s/.test(v);
}

export function normalizeUrl(input: string): string {
  const v = input.trim();
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

export function domainOf(url: string): string {
  return new URL(normalizeUrl(url)).hostname;
}

/** display form: no protocol */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "");
}

export interface FetchOptions {
  /** ask the reader to skip its cache (slower, but a stale snapshot can be junk) */
  noCache?: boolean;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

async function request(endpoint: string, opts: FetchOptions) {
  const timeout = AbortSignal.timeout(15_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  signal.throwIfAborted();
  const res = await (opts.fetchImpl ?? fetch)(endpoint, {
    signal,
    headers: opts.noCache ? { "X-No-Cache": "true" } : {},
  });
  if (!res.ok) throw new Error(`Could not fetch that page (${res.status})`, { cause: res.status });
  return res.text();
}

export async function fetchUrlMarkdown(url: string, opts: FetchOptions = {}): Promise<string> {
  const raw = await request(`https://r.jina.ai/https://${displayUrl(url)}`, opts);
  return raw.slice(0, MAX_CHARS);
}

const ARXIV = /^https?:\/\/(?:www\.)?arxiv\.org\/(?:html|abs|pdf)\/([\w.\-/]+?)(?:\.pdf)?\/?$/i;

/**
 * Where else the same document lives, in the order worth trying. arXiv's PDF reads
 * far better through the reader than its HTML render or its abstract page.
 */
export function alternateUrls(url: string): string[] {
  const m = url.match(ARXIV);
  if (m) {
    const id = m[1]!;
    return [`https://arxiv.org/pdf/${id}`, `https://arxiv.org/abs/${id}`].filter((u) => u !== url);
  }
  return [];
}

/** Jina's header block, up to and including the "Markdown Content:" line. */
const READER_HEADER = /^(?:[A-Z][\w ]*:[^\n]*\n\n?)*?Markdown Content:\n/;

/** True when the reader returned a caption, a stub or an error page rather than an article. */
export function isDegenerate(raw: string): boolean {
  const title = raw.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? "";
  if (/\.(svg|png|jpe?g|gif|webp|pdf)$/i.test(title)) return true;
  const body = raw.replace(READER_HEADER, "").trim();
  return body.length < MIN_BODY_CHARS || /^<(?:!doctype|html)\b/i.test(body);
}

export interface Readable {
  title?: string;
  text: string;
  /** the url that actually produced the text (may differ from what was asked) */
  sourceUrl: string;
}

/** A URL pasted into a reader goes to a third party. Reject local hosts and embedded credentials. */
function publicLink(url: string): string {
  const target = new URL(normalizeUrl(url));
  const host = target.hostname.replace(/\.$/, "");
  const local = !host.includes(".") || /\.(local|localhost|internal|home|lan)$/.test(host);
  const privateIp = /^(?:127|10|0|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(host);
  if (target.username || target.password || local || privateIp) {
    throw new Error("Use a public article link.");
  }
  target.hash = "";
  return target.href;
}

function parseDefuddle(raw: string) {
  // Defuddle puts metadata before the article in YAML front matter.
  const header = raw.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  const title = header?.[1]?.match(/^title:[ \t]*(.+)$/m)?.[1]?.trim().replace(/^"(.*)"$/, "$1").replace(/\\"/g, '"');
  const text = raw.slice(header?.[0].length ?? 0).trim().slice(0, MAX_CHARS);
  if (isDegenerate(text)) throw new Error("the page came back without readable text");
  return { text, title: title || undefined };
}

/** Retry incomplete snapshots at Jina, but switch readers immediately if the service is unavailable. */
export async function fetchReadable(url: string, opts: FetchOptions = {}): Promise<Readable> {
  const target = publicLink(url);
  const alternates = alternateUrls(target);
  const attempts = [target, ...alternates, target];
  for (const [index, candidate] of attempts.entries()) {
    try {
      const text = await fetchUrlMarkdown(candidate, { ...opts, noCache: index === attempts.length - 1 });
      if (!isDegenerate(text)) return { text, sourceUrl: candidate === target ? url : candidate };
    } catch (error) {
      // An arXiv HTML page can be missing even when the PDF exists.
      if (error instanceof Error && error.cause === 404 && index < alternates.length) continue;
      break;
    }
  }
  const raw = await request(`https://defuddle.md/${target}`, { ...opts, noCache: false });
  return { ...parseDefuddle(raw.replace(/\r\n/g, "\n")), sourceUrl: url };
}
