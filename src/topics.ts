// Keep the first two sources in each group as its front-page examples.
export const topics: { id: string; title: string; intro: string; feeds: Record<string, string> }[] = [
  {
    id: "ai-research",
    title: "AI research",
    intro: "Follow model releases, research papers and safety updates from AI labs. Choose individual labs for their announcements or The Batch for a weekly digest.",
    feeds: {
      anthropic: "Anthropic News", "deepmind-blog": "Google DeepMind Blog", "openai-com": "OpenAI News",
      "huggingface-co": "Hugging Face", "meta-ai": "AI at Meta", "stability-ai": "Stability AI",
      "aleph-alpha": "Aleph Alpha", "groq-news": "Groq News", "deeplearning-ai": "The Batch",
    },
  },
  {
    id: "coding-tools",
    title: "Coding tools",
    intro: "Track changes to coding assistants and agent tools. Choose a blog for product announcements and guides, or a GitHub feed for per-version release notes.",
    feeds: {
      "cursor-blog": "Cursor Blog", "claude-code-releases": "Claude Code", claude: "Claude Blog",
      windsurf: "Devin", composio: "Composio", humanlayer: "HumanLayer", "aihero-dev": "AI Hero",
      "hermes-agent-releases": "Hermes Agent", "openclaw-releases": "OpenClaw",
      "deepseek-harness-releases": "DeepSeek Harness",
    },
  },
  {
    id: "open-source",
    title: "Open source",
    intro: "Get release notes from GitHub for infrastructure, monitoring and developer tools. Each listing tells you whether the feed includes prereleases.",
    feeds: {
      "kubernetes-releases": "Kubernetes", "prometheus-releases": "Prometheus", "thanos-releases": "Thanos",
      "grafana-releases": "Grafana", "mcp-grafana-releases": "Grafana MCP", "omarchy-releases": "Omarchy",
      "openclaw-releases": "OpenClaw", "hermes-agent-releases": "Hermes Agent",
      "deepseek-harness-releases": "DeepSeek Harness",
    },
  },
  {
    id: "engineering",
    title: "Engineering blogs",
    intro: "Read engineering teams’ accounts of operating software in production, from infrastructure at Cloudflare to machine learning at Booking.com.",
    feeds: {
      "cloudflare-com": "Cloudflare AI", "github-blog": "GitHub", "booking-ai": "Booking.com",
      "roku-com": "Roku", "huggingface-co": "Hugging Face", "monzo-blog": "Monzo",
    },
  },
  {
    id: "finance",
    title: "Finance and markets",
    intro: "Compare independent market commentary with bank updates and podcast summaries. The selection includes English, Spanish and Japanese sources.",
    feeds: {
      "abnormalreturns-com": "Abnormal Returns", "monzo-blog": "Monzo", fintualist: "El Fintualist", podcast: "BigGo Finance",
    },
  },
];

export function topicPath(id: string) {
  return `topics/${id}/`;
}
