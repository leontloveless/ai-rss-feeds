import { topics } from "./topics.js";
import { rawFeedUrl } from "./subscription.js";
import type { FeedConfig } from "./types.js";

interface DirectoryMetadata {
  type: "Blog" | "News" | "Release" | "Video" | "Podcast" | "Changelog";
  provider: "Publisher" | "Generated" | "Mirror" | "GitHub";
  language: string;
  aliases: string[];
}

const languageNames = new Intl.DisplayNames("en", { type: "language", fallback: "none" });

const newsSources = new Set([
  "deeplearning-ai", "fintualist", "levelup", "mekongasean", "offmedian-com",
  "wenweipo", "wenweipo-hongkong",
]);

function contentType(config: FeedConfig): DirectoryMetadata["type"] {
  if (config.parserMode === "github-releases") return "Release";
  if (config.parserMode === "changelog") return "Changelog";
  const urls = [new URL(config.url)];
  if (config.parserMode === "external" || config.parserMode === "rss") urls.push(new URL(config.rssExtraction.feedUrl));
  if (urls.some(url => /(^|\.)youtube\.com$/.test(url.hostname))) return "Video";
  if (urls.some(url => url.hostname === "github.com" && /\/releases(?:\.atom)?\/?$/.test(url.pathname))) return "Release";
  const subject = config.feed.title + " " + urls[0].pathname;
  if (/\bchangelogs?\b/i.test(subject)) return "Changelog";
  if (/\bpodcasts?\b/i.test(subject)) return "Podcast";
  if (newsSources.has(config.name) || /\bnews\b/i.test(subject)) return "News";
  return "Blog";
}

const searchNames: Record<string, string[]> = {
  anthropic: ["Anthropic"],
  claude: ["Claude", "Anthropic Claude"],
  "claude-code-releases": ["Anthropic Claude Code", "Claude Code", "ClaudeCode"],
  "cursor-blog": ["Cursor AI", "Anysphere"],
  "deepmind-blog": ["DeepMind", "Google DeepMind", "Gemini"],
  "deeplearning-ai": ["Deep Learning AI", "The Batch"],
  "huggingface-co": ["HuggingFace", "HF"],
  "kubernetes-releases": ["K8s"],
  "mcp-grafana-releases": ["Grafana MCP", "Model Context Protocol"],
  "meta-ai": ["Meta AI", "Llama"],
  "monzo-blog": ["Monzo", "https://monzo.com/feed.xml", "https://share.google/DVO0e53D9NBLGntfT"],
  "openai-com": ["Open AI", "ChatGPT", "GPT"],
  "paul-graham": ["PaulGraham", "PG", "feeds/paulgraham.xml", rawFeedUrl("paulgraham"), "sources/paulgraham/"],
  wenweipo: ["Wen Wei Po", "文汇报"],
  "wenweipo-hongkong": ["Wen Wei Po", "Hong Kong", "文汇香港"],
  windsurf: ["Windsurf", "Devin", "Cognition", "https://windsurf.com/blog", "https://windsurf.com/feed.xml"],
};

export function directoryMetadata(config: FeedConfig): DirectoryMetadata {
  const { name, parserMode, feed } = config;
  const provider = parserMode === "github-releases" ? "GitHub"
    : parserMode === "external" ? "Publisher"
    : parserMode === "rss" ? "Mirror" : "Generated";
  const aliases = new Set(Object.hasOwn(searchNames, name) ? searchNames[name] : []);
  // Group regional variants but accept the original tag and local language name in search.
  const tags = name === "offmedian-com" ? ["en", "zh"] : [feed.language];
  const languages = tags.map(tag => {
    aliases.add(tag);
    const code = tag.split(/[-_]/)[0].toLowerCase();
    if (!/^[a-z]{2,3}$/.test(code)) return tag;
    const localName = new Intl.DisplayNames(code, { type: "language", fallback: "none" }).of(code);
    if (localName) aliases.add(localName);
    return languageNames.of(code) ?? tag;
  });
  for (const topic of topics) {
    if (Object.hasOwn(topic.feeds, name)) aliases.add(topic.feeds[name]);
  }
  if (parserMode === "github-releases") {
    const { repo, owner } = config.githubReleasesExtraction;
    aliases.add(`${owner}/${repo}`);
    aliases.add(repo.replace(/[-_]/g, " "));
  }
  return {
    type: contentType(config), provider,
    language: languages.join(" & "),
    aliases: [...aliases],
  };
}

// First connect companion feeds and close alternatives across topic boundaries.
const companions = [
  ["claude-code-releases", "claude", "anthropic"],
  ["grafana-releases", "mcp-grafana-releases"],
  ["wenweipo", "wenweipo-hongkong"],
  ["cursor-blog", "windsurf", "claude-code-releases", "claude"],
  ["prometheus-releases", "thanos-releases", "grafana-releases", "kubernetes-releases"],
  ["deepmind-blog", "openai-com", "anthropic"],
  ["offmedian-com", "deeplearning-ai"],
  ["hermes-agent-releases", "openclaw-releases", "deepseek-harness-releases"],
];
const maxRelated = 4;

export function relatedFeeds<T extends { slug: string; type: string; provider: string }>(catalog: T[]): Map<string, T[]> {
  const available = new Map(catalog.map(source => [source.slug, source]));
  const related = new Map<string, T[]>(catalog.map(({ slug }) => [slug, []]));
  const incoming = new Map<string, number>();

  function connect(slug: string, candidate: string) {
    const source = available.get(candidate);
    const list = related.get(slug);
    if (!source || !list || list.length >= maxRelated || candidate === slug || list.includes(source)) return;
    list.push(source);
    incoming.set(candidate, (incoming.get(candidate) ?? 0) + 1);
  }

  for (const group of companions) {
    for (const from of group) for (const to of group) connect(from, to);
  }
  // Offer one neighbor per shared topic per round. Favor less exposed sources,
  // breaking ties in editorial rotation so catalog sorting can't skew the links.
  const groups = topics.map(topic => Object.keys(topic.feeds).filter(slug => available.has(slug)));
  for (let round = 0; round < maxRelated; round++) {
    for (const group of groups) {
      group.forEach((slug, i) => {
        const list = related.get(slug)!;
        if (list.length === maxRelated) return;
        const peers = [...group.slice(i + 1), ...group.slice(0, i)]
          .filter(peer => !list.includes(available.get(peer)!));
        peers.sort((a, b) => (incoming.get(a) ?? 0) - (incoming.get(b) ?? 0));
        if (peers.length) connect(slug, peers[0]);
      });
    }
  }
  return related;
}
