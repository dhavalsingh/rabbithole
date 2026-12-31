import { describe, expect, test } from "bun:test";
import { alternateUrls, domainOf, fetchReadable, isDegenerate } from "./fetch";

const jina = (title: string, body: string) => `Title: ${title}\n\nURL Source: x\n\nWarning: cached\n\nMarkdown Content:\n${body}`;

describe("fetch helpers", () => {
  test("arXiv html/abs links get the pdf and abstract as alternates", () => {
    expect(alternateUrls("https://arxiv.org/html/2602.06917v1")).toEqual(["https://arxiv.org/pdf/2602.06917v1", "https://arxiv.org/abs/2602.06917v1"]);
    expect(alternateUrls("https://arxiv.org/abs/1706.03762")).toEqual(["https://arxiv.org/pdf/1706.03762"]);
    expect(alternateUrls("https://en.wikipedia.org/wiki/CRISPR")).toEqual([]);
  });

  test("a figure caption or a stub is degenerate; an article is not", () => {
    expect(isDegenerate(jina("learner_distribution_001.svg", "An example of speedup."))).toBe(true);
    expect(isDegenerate(jina("Short", "Just a line."))).toBe(true);
    expect(isDegenerate(jina("Real paper", "x".repeat(500)))).toBe(false);
  });

  test("fetchReadable falls through to the first candidate with real text", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const u = String(input);
      calls.push(u + ((init?.headers as Record<string, string>)?.["X-No-Cache"] ? " (no-cache)" : ""));
      const body = u.includes("/pdf/") ? jina("Real paper", "y".repeat(600)) : jina("fig.svg", "caption");
      return new Response(body, { status: 200 });
    }) as typeof fetch;
    const r = await fetchReadable("https://arxiv.org/html/2602.06917v1", { fetchImpl });
    expect(r.sourceUrl).toBe("https://arxiv.org/pdf/2602.06917v1");
    expect(calls).toEqual(["https://r.jina.ai/https://arxiv.org/html/2602.06917v1", "https://r.jina.ai/https://arxiv.org/pdf/2602.06917v1"]);
  });

  test("fetchReadable throws when every candidate is junk", async () => {
    const fetchImpl = (async () => new Response(jina("fig.svg", "caption"), { status: 200 })) as unknown as typeof fetch;
    await expect(fetchReadable("https://example.com/x", { fetchImpl })).rejects.toThrow(/without readable text/);
  });
});

describe("public link imports", () => {
  test("the domain label excludes a query on a bare hostname", () => {
    expect(domainOf("https://example.org?edition=2#intro")).toBe("example.org");
  });

  test("an anonymous reader failure uses Defuddle once and keeps the source URL", async () => {
    const calls: string[] = [];
    const article = "An article about training. ".repeat(20);
    const fetchImpl = (async (input) => {
      calls.push(String(input));
      if (calls.length === 1) return new Response(null, { status: 401 });
      return new Response('---\ntitle: "Training: a primer"\nsite: "Lab"\n---\n\n' + article);
    }) as typeof fetch;
    const url = "https://example.org/post?edition=2";
    const result = await fetchReadable(url + "#section", { fetchImpl });
    expect(calls).toEqual(["https://r.jina.ai/" + url, "https://defuddle.md/" + url]);
    expect(result).toEqual({ sourceUrl: url + "#section", title: "Training: a primer", text: article.trim() });
  });

  test("a network error can recover, but a login page or metadata alone is not an article", async () => {
    for (const body of ["<html>" + "Login ".repeat(100), "---\ndescription: " + "x".repeat(600) + "\n---\nShort"]) {
      const fetchImpl = (async (input) => {
        if (String(input).startsWith("https://r.jina.ai/")) throw new TypeError("Failed to fetch");
        return new Response(body);
      }) as typeof fetch;
      await expect(fetchReadable("https://example.org/post", { fetchImpl })).rejects.toThrow(/without readable text/);
    }
  });

  test("local addresses and credentials stay out of both readers", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input) => { calls.push(String(input)); return new Response(null, { status: 403 }); }) as typeof fetch;
    for (const url of ["https://docs.local/page", "http://192.168.0.2/x", "https://user:pass@example.org/"]) {
      await expect(fetchReadable(url, { fetchImpl })).rejects.toThrow();
    }
    expect(calls).toEqual([]);
  });
});

test("a missing arXiv HTML page still tries the PDF", async () => {
  const fetchImpl = (async (input) => String(input).includes("/pdf/")
    ? new Response(jina("Research", "Real paper. ".repeat(60)))
    : new Response(null, { status: 404 })) as typeof fetch;
  const result = await fetchReadable("https://arxiv.org/html/2602.06917v1", { fetchImpl });
  expect(result.sourceUrl).toBe("https://arxiv.org/pdf/2602.06917v1");
});

test("leaving during import cancels the fallback", async () => {
  const controller = new AbortController();
  const calls: string[] = [];
  const fetchImpl = (async (input) => {
    calls.push(String(input));
    controller.abort();
    return new Response(null, { status: 401 });
  }) as typeof fetch;
  await expect(fetchReadable("https://example.org/post", { fetchImpl, signal: controller.signal })).rejects.toThrow();
  expect(calls).toEqual(["https://r.jina.ai/https://example.org/post"]);
});
