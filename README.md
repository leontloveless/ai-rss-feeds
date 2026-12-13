# 📡 AI RSS Feeds

> Deterministic RSS automation with an agentic fallback for complex pages.

GitHub release feeds and native RSS/Atom feeds are added without a model call. Sites that need DOM analysis can use the opt-in GitHub Agentic Workflow fallback. Generated feeds are updated hourly via GitHub Actions.

## Feed Directory Website

The static site lets readers browse curated topics, search the full catalog, preview recent entries from hosted feeds, copy individual RSS links, and download an OPML subscription list. Native feeds link directly to their publishers.

```bash
bun run site:build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/site
```

Open [the local directory](http://127.0.0.1:4173/). The build reads the checked-in configs, RSS files, and health snapshots. It writes the site and copies the generated RSS files into `dist/site/`. The build requires no live fetches or model calls.

The production directory is [rss.funsites.app](https://rss.funsites.app/). The [Deploy feed directory workflow](.github/workflows/deploy_site.yml) serves `dist/site/` through Cloudflare Workers Static Assets. It runs on pushes to `main` and after the Feed update, repair, and intake workflows complete. Each deployment reads the current `main` branch so successfully published snapshots reach the directory even when an upstream feed fails. The public `/revision.txt` identifies the serving commit, and the workflow checks it before redeploying.

Set the repository variable `SITE_URL` to `https://rss.funsites.app`. Set the `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets for the production Worker. The GitHub Actions token needs Editor access to the `ai-rss-feeds` Worker. The initial domain binding is declared in `cloudflare.config.ts`. Routine deployments upload a version and direct traffic to it. The build uses `SITE_URL` for generated feed URLs in the OPML export. Local builds without this variable use the existing GitHub RSS URLs.

With `SITE_URL` set, the build also writes canonical links, an XML sitemap, and `robots.txt`. The sitemap lists the directory and source pages with a usable feed. Topic filters share the directory's canonical URL. The Cloudflare redirect rule for `rss.funsites.app` upgrades HTTP requests to HTTPS and preserves their paths and query strings.

The production directory at [rss.funsites.app](https://rss.funsites.app/) records page views in the existing FunSites GA4 property. The tag loads only on that origin and honors Do Not Track and Global Privacy Control. Page URLs exclude their query and fragment, and the tag sends no referrer, search terms, or feed-copy events. Project Hub reads this host separately.

## 📖 Available Feeds

<!-- FEEDS_TABLE_START -->

### Blogs (22)

| Blog | Feed | Status |
|------|------|--------|
| [www.aihero.dev](https://www.aihero.dev/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/aihero-dev.xml) | ✅ 50 articles |
| [Aleph Alpha Blog](https://aleph-alpha.com/en/blog/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/aleph-alpha.xml) | ✅ 10 articles |
| [Anthropic News](https://www.anthropic.com/news) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/anthropic.xml) | ✅ 24 articles |
| [Claude Blog](https://claude.com/resources/articles) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/claude.xml) | ✅ 11 articles |
| [blog.cloudflare.com](https://blog.cloudflare.com/tag/ai/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/cloudflare-com.xml) | ✅ 20 articles |
| [Composio Blog](https://composio.dev/blog) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/composio.xml) | ✅ 20 articles |
| [Cursor Blog](https://cursor.com/blog) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/cursor-blog.xml) | ✅ 19 articles |
| [The Batch \| DeepLearning.AI](https://www.deeplearning.ai/the-batch) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/deeplearning-ai.xml) | ✅ 16 articles |
| [Google DeepMind Blog](https://deepmind.google/discover/blog/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/deepmind-blog.xml) | ✅ 25 articles |
| [El Fintualist](https://fintualist.com/chile/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/fintualist.xml) | ✅ 20 articles |
| [Groq News](https://groq.com/news/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/groq-news.xml) | ✅ 41 articles |
| [HumanLayer Blog](https://www.humanlayer.dev/blog) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/humanlayer.xml) | ✅ 13 articles |
| [LevelUp](https://levelup.com) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/levelup.xml) | ✅ 2 articles |
| [Mekong ASEAN](https://mekongasean.vn/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/mekongasean.xml) | ✅ 2 articles |
| [AI at Meta Blog](https://ai.meta.com/blog/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/meta-ai.xml) | ✅ 4 articles |
| [Paul Graham Essays](https://www.paulgraham.com/articles.html) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/paul-graham.xml) | ✅ 20 articles |
| [Essays](https://www.paulgraham.com/articles.html) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/paulgraham.xml) | ✅ 20 articles |
| [Podcast AI要約｜投資・金融番組のポイント整理 — BigGo ファイナンス](https://finance.biggo.jp/podcast/episodes) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/podcast.xml) | ✅ 20 articles |
| [Stability AI News](https://stability.ai/news) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/stability-ai.xml) | ✅ 20 articles |
| [文匯報](https://www.wenweipo.com/) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/wenweipo.xml) | ✅ 12 articles |
| [文匯香港](https://www.wenweipo.com/hongkong) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/wenweipo-hongkong.xml) | ✅ 15 articles |
| [Windsurf Blog](https://windsurf.com/blog) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/windsurf.xml) | ✅ 50 articles |

### External RSS (8)

| Blog | Feed | Status |
|------|------|--------|
| [Abnormal Returns](https://abnormalreturns.com/) | [Subscribe](https://abnormalreturns.com/feed/) | ✅ native RSS |
| [booking.ai](https://booking.ai/) | [Subscribe](https://booking.ai/feed) | ✅ native RSS |
| [The latest developer news & insights - The GitHub Blog](https://github.blog/news-insights/) | [Subscribe](https://github.blog/news-insights/feed/) | ✅ native RSS |
| [Hugging Face - Blog](https://huggingface.co/blog) | [Subscribe](https://huggingface.co/blog/feed.xml) | ✅ native RSS |
| [OpenAI News](https://openai.com/news/) | [Subscribe](https://openai.com/news/rss.xml) | ✅ native RSS |
| [Engineering Blog](https://engineering.roku.com/) | [Subscribe](https://engineering.roku.com/feed) | ✅ native RSS |
| [Monzo – It's time for a new kind of bank](https://share.google/DVO0e53D9NBLGntfT) | [Subscribe](https://monzo.com/feed.xml) | ✅ native RSS |
| [Table tennis teaching channel](https://www.youtube.com/@kakaluser) | [Subscribe](https://www.youtube.com/feeds/videos.xml?channel_id=UC9HfQ0MtTxlmPBE0MVEV-yg) | ✅ native RSS |

### GitHub Releases (10)

| Project | Feed | Status |
|---------|------|--------|
| [anthropics/claude-code](https://github.com/anthropics/claude-code) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/claude-code-releases.xml) | ✅ 50 releases |
| [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/deepseek-harness-releases.xml) | ✅ 47 releases |
| [grafana/grafana](https://github.com/grafana/grafana) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/grafana-releases.xml) | ✅ 50 releases |
| [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/hermes-agent-releases.xml) | ✅ 37 releases |
| [kubernetes/kubernetes](https://github.com/kubernetes/kubernetes) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/kubernetes-releases.xml) | ✅ 35 releases |
| [grafana/mcp-grafana](https://github.com/grafana/mcp-grafana) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/mcp-grafana-releases.xml) | ✅ 50 releases |
| [omacom/omarchy](https://github.com/omacom/omarchy) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/omarchy-releases.xml) | ✅ 45 releases |
| [openclaw/openclaw](https://github.com/openclaw/openclaw) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/openclaw-releases.xml) | ✅ 50 releases |
| [prometheus/prometheus](https://github.com/prometheus/prometheus) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/prometheus-releases.xml) | ✅ 33 releases |
| [thanos-io/thanos](https://github.com/thanos-io/thanos) | [Subscribe](https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/thanos-releases.xml) | ✅ 31 releases |
<!-- FEEDS_TABLE_END -->

## 🚀 Quick Start

Add any feed URL to your RSS reader:

```
https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/{name}.xml
```

## ➕ Add a Feed

1. [Open a new issue](https://github.com/leontloveless/ai-rss-feeds/issues/new?template=new_feed.yml)
2. Paste the blog URL
3. The deterministic workflow discovers and validates the source
4. Native RSS/Atom entries are added through an automatically merged PR, and the issue closes automatically. Generated feeds open a draft PR for review. After merge, the workflow verifies the public RSS and replies to the original issue with the subscription link.

GitHub repository URLs use the Releases API. Pages with native RSS/Atom use that
upstream feed directly, without a manual publishing step. Normal branch protection
still applies: a blocked merge fails visibly and leaves the request for follow-up.
If neither path applies, the issue stays open and the
workflow explains how to invoke the Agentic fallback.

## 🔧 How It Works

### Parser Modes

| Mode | Use Case | Data Source |
|------|----------|-------------|
| `css` (default) | Blog index pages | Cheerio CSS selectors on HTML |
| `json` | Next.js / SPA sites | JSON extraction from `<script>` tags |
| `changelog` | Keep a Changelog files | Markdown `## version` headings |
| `rss` | Mirror an upstream RSS feed | `rssExtraction.feedUrl` parsed via rss-parser |
| `external` | Track a site's native RSS/Atom feed | Upstream feed URL directly |
| `github-releases` | GitHub projects | GitHub Releases API (structured data) |

### Architecture

The defining choice: **LLM is a compiler, not an interpreter** — pay the model cost once to emit deterministic selectors, then run cheap parsers on a cron. Validation catches drift; `heal-feed` recompiles when a site redesigns.

```
                  RSS for sites that don't publish one
                              │
        ┌─────────────────────┴──────────────────────┐
        ▼                                            ▼
  call LLM every fetch                  call LLM once, cache config
  ─ slow, $$, nondet                    ─ fast, free, deterministic
  ─ breaks silently                     ─ breaks loudly → self-heal
        ✗                                            ✓  (this repo)
                                                     │
                                                     ▼
  ┌─ one-time (per blog) ─────────┐     ┌─ hourly (GitHub Actions) ──────────┐
  │                                │     │                                    │
  │  blog HTML ──▶ LLM ──▶ config  │────▶│  config + cheerio ──▶ Article[]   │
  │  (GPT analyzes DOM,            │     │           │                        │
  │   emits CSS selectors)         │     │           ▼                        │
  │                                │     │   validator (6 layers)             │
  │   configs/<name>.json          │     │   1 structure   2 dedup            │
  │   ────────────────────         │     │   3 dates       4 reachability     │
  │   { selectors, parserMode,     │     │   5 XML valid   6 regression       │
  │     feed: {title, ...} }       │     │           │                        │
  │                                │     │           ▼                        │
  └────────────▲───────────────────┘     │   generator ──▶ feeds/<name>.xml  │
               │                         │           │                        │
               │ fails validation        │           ▼                        │
               └──── heal-feed ──────────┤      git commit                    │
                     (re-run LLM)        └────────────────────────────────────┘
```

> **Note**: For `github-releases` mode, the one-time LLM step is skipped — the GitHub API provides structured data directly.

### Validation Layers

1. **Structure**: articles ≥ 1, titles non-empty & < 500 chars, valid absolute URLs
2. **Deduplication**: no duplicate links
3. **Dates**: parseable, within range (2000–tomorrow), newest-first order
4. **Link reachability**: spot-check first 3 articles (allow 1 failure)
5. **XML validity**: generated RSS parseable by rss-parser
6. **Regression**: article count ±50% warns, >30% known articles missing warns

## 🛠️ For Developers

```bash
# Install
bun install

# Update all feeds
bun run update

# Update one feed
bun run update:one cursor-blog

# Validate one live feed without writing
bun run validate --name cursor-blog

# Run repository checks without live sources
bun run check

# Add a GitHub release feed or discover native RSS/Atom (no model call)
bun run add https://github.com/owner/repo

# Legacy LLM-based parser generation for complex pages
# (defaults to GitHub Models; optional custom provider below)
GITHUB_TOKEN=xxx bun run add:legacy https://example.com/blog

# Heal a broken feed
GITHUB_TOKEN=xxx bun run heal cursor-blog

# Regenerate the feed table in this README
bun run readme
```

For CSS configs, set `selectors.articleList` to match each article. If it matches a wrapper, set `selectors.articleItem` to the selector for the articles inside it.

### AI provider configuration

`generateConfig()` handles prompts, retries, JSON parsing, and feed-config
validation. It accepts an optional `LlmProvider` from `src/llm-provider.ts`,
whose `complete(messages)` method returns model text. New providers can implement
that interface without changing the feed-generation logic.

By default, the shared OpenAI-compatible client uses GitHub Models
(`openai/gpt-4o-mini`) with `GITHUB_TOKEN`. The `Heal Feed` workflow supplies
its built-in token with `models: read` permission, so no separate provider key
or GitHub Environment is required. GitHub Models must be available to the
repository/account. For local commands, supply a GitHub token with Models read
access.

To select a custom OpenAI-compatible provider, set **all three** values:

| Name | GitHub Actions repository setting | Example |
|------|------|---------|
| `AI_API_KEY` | Actions secret | your provider API key |
| `AI_BASE_URL` | Actions variable | `https://openrouter.ai/api/v1` |
| `AI_MODEL` | Actions variable | your provider's model ID |

Set these under **Settings → Secrets and variables → Actions**. The workflow
no longer selects an Environment through `AI_ENVIRONMENT`; migrate any previous
Environment-scoped `AI_*` values to these repository settings.

For local `add:legacy` and `heal` commands, set the same three environment
variables. `AI_BASE_URL` accepts either a base URL or the full
`/chat/completions` endpoint. The selected model must support JSON-object output
and the client's `temperature` and `max_tokens` parameters.

Empty or whitespace-only `AI_*` values count as unset. When all are unset,
GitHub Models is selected. When only some are set, configuration fails before
any model request, even if `GITHUB_TOKEN` exists. A custom provider failure does
not switch to GitHub Models automatically.

### Agentic fallback

The opt-in `Add Feed (Agentic Trial)` workflow uses GitHub Agentic Workflows
with the Copilot engine. It validates the URL from an issue, keeps the agent
behind a per-source network allowlist, and opens a draft pull request instead of
pushing directly to `main`.

Maintainer setup:

1. Install the official compiler with `gh extension install github/gh-aw`.
2. Create a fine-grained personal access token whose resource owner is your
   user account and whose **Copilot Requests** account permission is **Read**.
   Store it as the repository secret `COPILOT_GITHUB_TOKEN`. The token owner
   must have an active GitHub Copilot plan.
3. In **Settings → Actions → General → Workflow permissions**, enable GitHub
   Actions to create pull requests so the safe output can open a draft PR.
4. Recompile after editing the Markdown source with
   `gh aw compile add-feed-agentic` and commit both the source and generated
   `.lock.yml` file.
5. Create the `agentic-feed` label, then apply it to an existing feed-request
   issue. You can also run `Add Feed (Agentic Trial)` manually with an issue
   number.

The `new-feed` workflow is the primary path. It does not request GitHub Models
or Copilot. Use this Agentic workflow only when deterministic discovery reports
that the page has no native RSS/Atom feed. Agentic runs consume GitHub Actions
minutes and the token owner's Copilot request allowance.

The `Copilot Token Rotation Reminder` workflow checks the
`COPILOT_TOKEN_EXPIRES_AT` repository variable every Monday. It creates a
rotation issue 14 days before expiration and keeps the old token active until a
manual Agentic Workflow verification succeeds with the replacement token.

### Adding a GitHub Releases Feed

Create a config file in `configs/`:

```json
{
  "name": "my-project-releases",
  "url": "https://github.com/owner/repo/releases",
  "feed": {
    "title": "My Project Releases",
    "description": "Release notes for My Project",
    "language": "en",
    "author": "Owner"
  },
  "selectors": { "articleList": "", "title": "", "link": { "source": "" } },
  "parserMode": "github-releases",
  "githubReleasesExtraction": {
    "owner": "owner",
    "repo": "repo",
    "includePrerelease": false,
    "limit": 50
  },
  "createdAt": "2026-03-15T00:00:00Z"
}
```

## 📁 Project Structure

```
configs/     → Feed configs (JSON, one per blog/project)
feeds/       → Generated RSS 2.0 XML files
cache/       → Snapshots for regression tracking
src/
├── types.ts          → FeedConfig, Article, Snapshot types
├── fetcher.ts        → HTML/API fetching with retry
├── parser.ts         → Multi-mode parser (CSS/JSON/Changelog/GitHub)
├── date-enricher.ts  → Fill missing dates via <meta>/JSON-LD on detail pages
├── validator.ts      → 6-layer validation
├── generator.ts      → Article[] → RSS 2.0 XML
├── llm.ts            → GitHub Models API integration
├── snapshot.ts       → Regression tracking
├── run-all.ts        → Batch update CLI
├── add-smart.ts      → Deterministic GitHub release/native RSS intake CLI
├── add-feed.ts       → Legacy LLM-only add for complex pages
├── heal-feed.ts      → Self-healing CLI
└── update-readme.ts  → Regenerates the feed table in README.md
```

## 🙏 Credits

Inspired by [Olshansk/rss-feeds](https://github.com/Olshansk/rss-feeds) — a similar project that generates RSS feeds for sites without them.

## License

MIT
