import { feedFormat, hasFeed, type Source } from "./directory.js";
import { catalogSlug } from "./feed-catalog.js";

// Keep publisher titles for subscriptions and search. A source page can name
// the specific section and explain what a reader will get from it.
const editorial = new Map<string, { heading?: string; description?: string }>([
  ["abnormalreturns-com", {
    description: "Abnormal Returns collects links to articles about investing, markets and personal finance.",
  }],
  ["aihero-dev", {
    heading: "AI Hero",
    description: "AI Hero publishes coding tutorials and interviews with developers who build software with AI agents.",
  }],
  ["aleph-alpha", {
    description: "Aleph Alpha researchers explain their language models, from attention mechanisms to inference efficiency.",
  }],
  ["anthropic", {
    description: "Anthropic announces new Claude models, shares AI safety research and reports on how people use its systems.",
  }],
  ["booking-ai", { heading: "Booking.com Machine Learning & Data Science" }],
  ["claude", {
    description: "The Claude Blog shares product updates and examples of how teams use Claude for software development, research and analysis.",
  }],
  ["cloudflare-com", {
    heading: "Cloudflare AI Blog",
    description: "Follow posts tagged AI on the Cloudflare blog, including research on web crawlers and updates to Cloudflare’s developer tools.",
  }],
  ["composio", {
    description: "Composio explains how to connect AI agents to apps, evaluate their actions and deploy integrations.",
  }],
  ["cursor-blog", {
    description: "The Cursor team writes about AI coding tools, engineering decisions and security updates for the editor.",
  }],
  ["deeplearning-ai", {
    heading: "The Batch by DeepLearning.AI",
    description: "The Batch is DeepLearning.AI’s weekly newsletter on AI research, model releases and industry news.",
  }],
  ["deepmind-blog", {
    description: "Google DeepMind publishes research findings, introduces Gemini models and explains their capabilities.",
  }],
  ["fintualist", {
    description: "El Fintualist publishes Spanish-language stories about investing, economics, science and technology in Chile and beyond.",
  }],
  ["github-blog", {
    heading: "GitHub Blog News & Insights",
    description: "Follow the News & Insights section of the GitHub Blog for developer news, GitHub Copilot tips and code security guides.",
  }],
  ["groq-news", {
    description: "Groq announces model availability, hardware updates and changes to its GroqCloud inference platform.",
  }],
  ["huggingface-co", {
    heading: "Hugging Face Blog",
    description: "Hugging Face and its community share datasets, model releases and practical guides to training and running AI models.",
  }],
  ["humanlayer", {
    description: "The HumanLayer team shares tools and techniques for working with coding agents and reviewing their actions.",
  }],
  ["levelup", {
    description: "LevelUp covers video game releases, reviews and industry news in Spanish for readers in Mexico and Latin America.",
  }],
  ["mekongasean", {
    description: "Mekong ASEAN publishes Vietnamese-language reporting on business, culture and regional affairs in Southeast Asia.",
  }],
  ["meta-ai", {
    description: "Meta’s AI team publishes research, introduces open models and shows how its partners use them.",
  }],
  ["monzo-blog", {
    description: "Monzo’s UK blog covers banking features, engineering projects and research on how customers manage their money.",
  }],
  ["openai-com", {
    description: "OpenAI publishes research findings, model announcements and news about ChatGPT and Codex.",
  }],
  ["paul-graham", {
    heading: "Paul Graham Essays",
    description: "Read Paul Graham’s essays on startups, programming and technology as they appear on his website.",
  }],
  ["podcast", {
    heading: "BigGo Finance Podcast Summaries",
    description: "BigGo Finance publishes AI-generated summaries in Japanese of podcast episodes about investing, finance and markets.",
  }],
  ["stability-ai", {
    description: "Stability AI announces new image and audio models, product updates and partnerships.",
  }],
  ["wenweipo", {
    heading: "Wen Wei Po (文匯報)",
    description: "Read Chinese-language headlines from Wen Wei Po on Hong Kong, mainland China and international affairs.",
  }],
  ["wenweipo-hongkong", {
    heading: "Wen Wei Po Hong Kong (文匯香港)",
    description: "Follow local news in Chinese from Wen Wei Po’s Hong Kong section, including public services, weather and community events.",
  }],
  ["windsurf", {
    heading: "Devin Blog (formerly Windsurf)",
    description: "Cognition shares Devin releases, coding agent research and examples of how engineering teams use Devin.",
  }],
  ["youtube-com", {
    heading: "Table Tennis Lessons by @kakaluser",
    description: "Follow @kakaluser’s YouTube lessons on table tennis serves, spin, footwork and returning shots.",
  }],
]);

export function sourceCopy(source: Source) {
  const copy = editorial.get(catalogSlug(source.slug));
  const releases = source.provider === "GitHub";
  const heading = releases ? `${source.label} Releases` : copy?.heading ?? source.title;
  if (!hasFeed(source)) {
    const status = source.paused ? "Subscriptions are paused" : "The feed is currently unavailable";
    return { heading, title: `${heading} — AI RSS Feeds`, summary: `${heading}. ${status}.`, description: "" };
  }

  const format = feedFormat(source);
  const title = `${heading} ${format} Feed — AI RSS Feeds`;
  const description = releases ? `Release notes from ${source.title} on GitHub.` : copy?.description ?? source.description;
  const summary = releases
    ? `Follow ${source.label} on GitHub via ${format}. Get release notes from ${source.title} for ${source.prereleases ? "stable versions and prereleases" : "stable versions only"}.`
    : description || `Copy the ${format} feed address for ${heading} and preview recent entries.`;
  return { heading, title, summary, description };
}
