/**
 * LLM integration: HTML → FeedConfig via any OpenAI-compatible API.
 */

import type { FeedConfig } from "./types.js";
import { createLlmProvider, type LlmProvider } from "./llm-provider.js";
import { parseFeedConfig } from "./feed-config.js";

const MAX_RETRIES = 3;
const MAX_HTML_CHARS = 12_000; // Keep prompts small enough for inexpensive/free models

const SYSTEM_PROMPT = `You are an expert at analyzing HTML structure to extract blog article listings.

Given an HTML page of a blog index, output a JSON object matching this exact TypeScript interface:

\`\`\`typescript
interface FeedConfig {
  name: string;              // lowercase slug, e.g. "ollama"
  url: string;               // the blog URL provided
  feed: {
    title: string;           // e.g. "Ollama Blog"
    description: string;     // brief description
    language: string;        // ISO 639-1, e.g. "en"
    author?: string;         // optional
  };
  selectors?: {              // required for parserMode "css" or omitted parserMode
    articleList: string;     // CSS selector matching EACH article entry
    articleItem?: string;    // only when articleList selects containers, selector relative to each container
    title: string;           // CSS selector for title RELATIVE to articleList
    date?: string;           // CSS selector for date RELATIVE to articleList
    description?: string;    // CSS selector for description RELATIVE to articleList
    link: {
      selector?: string;     // optional CSS selector for link RELATIVE to articleList
      source: string;        // "attr:href" to get href from the selected <a> tag
      prefix?: string;       // base URL to prepend to relative links, e.g. "https://ollama.com"
    };
  };
  parserMode?: "css" | "json" | "changelog"; // default: "css"
  jsonExtraction?: {         // required for parserMode "json"
    scriptSelector: string;  // e.g. script#__NEXT_DATA__
    dataPath: string;        // dot-separated path to array of articles
    fields: { title: string; link: string; date?: string; description?: string };
    linkTemplate?: string;
  };
  changelogExtraction?: {
    linkTemplate?: string;     // e.g., "https://github.com/org/repo/releases/tag/v{version}"
    sections?: string[];       // which ### sections to include, default: all
  };
  dateFormat?: string;        // date-fns format string if dates are in unusual format
  createdAt: string;          // ISO date string
}
\`\`\`

Rules:
1. The \`articleList\` selector should match EACH individual article/post entry.
2. \`title\` selector is RELATIVE to the articleList element.
3. For \`link.source\`, use "attr:href". If the link is not inside the title selector, set \`link.selector\` to the <a> tag selector relative to articleList.
4. If URLs are relative (e.g. "/blog/post-1"), set \`link.prefix\` to the site origin.
5. Only output valid JSON. No markdown, no explanation, no code fences.
6. Set \`createdAt\` to today's date in ISO format.
7. If the page is a CHANGELOG or release notes in "Keep a Changelog" format (## headings for versions, ### for categories), set \`parserMode\` to "changelog" and provide \`changelogExtraction\` with \`linkTemplate\` if the source is a GitHub repo.
8. Selectors must be valid Cheerio/css-select syntax. If a class name contains ":" (for example Tailwind "hover:underline"), escape the colon as "\\\\:" in JSON, or prefer a stable structural selector such as article, a[href], h1-h3, time, or data-* attributes.
9. Avoid Tailwind utility classes and generated/hash-like classes when stable tags or attributes are available.`;

/**
 * Generate a FeedConfig from a blog URL's HTML using the configured provider.
 *
 * Provider selection and HTTP transport live in llm-provider.ts. Alternate
 * implementations can be injected without changing feed generation logic.
 *
 * @param feedback Optional message describing why the previous config failed
 *                 at the parse step (e.g. selectors matched 0 articles). When
 *                 provided, it's surfaced to the LLM so it can correct itself
 *                 instead of producing the same bad selectors again.
 */
export async function generateConfig(
  url: string,
  html: string,
  feedback?: string,
  provider: LlmProvider = createLlmProvider()
): Promise<FeedConfig> {
  // Strip scripts, styles, comments, and other noise to reduce token count
  let cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Truncate to keep prompt size predictable across providers/models
  const truncated =
    cleaned.length > MAX_HTML_CHARS
      ? cleaned.slice(0, MAX_HTML_CHARS) + "\n<!-- truncated -->"
      : cleaned;

  let lastError = "";

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const preamble =
      attempt === 0
        ? feedback
          ? `${feedback}\n\nAnalyze this blog page and output a corrected FeedConfig JSON.`
          : `Analyze this blog page and output a FeedConfig JSON.`
        : `Previous attempt failed: ${lastError}\n\nPlease fix and try again.`;
    const userPrompt = `${preamble}\n\nURL: ${url}\n\nHTML:\n${truncated}`;

    try {
      const content = await provider.complete([
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ]);

      const config = parseFeedConfig(JSON.parse(content), "model response");
      if (config.parserMode === "rss" || config.parserMode === "external" || config.parserMode === "github-releases") {
        throw new Error(`Invalid config (model response): unsupported mode for HTML input: ${config.parserMode}`);
      }
      return config;
    } catch (err) {
      lastError = (err as Error).message;
      console.error(
        `  ⚠️ LLM attempt ${attempt + 1}/${MAX_RETRIES} failed: ${lastError}`
      );
      if (attempt < MAX_RETRIES - 1) {
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }

  throw new Error(
    `Failed to generate config after ${MAX_RETRIES} attempts: ${lastError}`
  );
}
