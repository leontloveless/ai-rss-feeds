# Maintain AI RSS Feeds

## Local website preview

```bash
bun install --frozen-lockfile
bun run site:build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/site
```

Open [the local directory](http://127.0.0.1:4173/). The build reads checked-in configs, RSS files, and health snapshots. It writes the static site and copies hosted feeds into `dist/site/`. The build makes no live fetches or model calls.

## Production deployment

The production directory is [rss.funsites.app](https://rss.funsites.app/). The [Deploy feed directory workflow](../.github/workflows/deploy_site.yml) serves `dist/site/` through Cloudflare Workers Static Assets. It runs on pushes to `main` and after the Feed update, repair, and intake workflows complete. Each deployment reads the current `main` branch so successfully published snapshots reach the directory even when an upstream feed fails. The public `/revision.txt` identifies the serving commit, and the workflow checks it before redeploying.

Set the repository variable `SITE_URL` to `https://rss.funsites.app`. Set the `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets for the production Worker. The Cloudflare API token needs Editor access to the `ai-rss-feeds` Worker. The initial domain binding is declared in `cloudflare.config.ts`. Routine deployments upload a version and direct traffic to it. The build uses `SITE_URL` for generated feed URLs in the OPML export. Local builds without this variable use the existing GitHub RSS URLs.

With `SITE_URL` set, the build also writes canonical links, an XML sitemap, and `robots.txt`. The sitemap lists the directory and source pages with a usable feed. Topic filters share the directory's canonical URL. The Cloudflare redirect rule for `rss.funsites.app` upgrades HTTP requests to HTTPS and preserves their paths and query strings.

The production directory at [rss.funsites.app](https://rss.funsites.app/) records page views in the existing FunSites GA4 property. The tag loads only on that origin and honors Do Not Track and Global Privacy Control. Page URLs exclude their query and fragment, and the tag sends no referrer, search terms, or feed-copy events. Project Hub reads this host separately.

## Feed processing

Publisher feeds link to the upstream feed. Native intake records RSS or Atom in `rssExtraction.mediaType` so readers can discover the subscription from the source page. GitHub releases come from the Releases API. Hosted website feeds use checked-in parser configs. The optional agentic fallback helps draft a config for review, and routine updates run the parser with the saved config. The healer can propose a repair for a broken parser.

### Parser modes

| Mode | Use Case | Data Source |
|------|----------|-------------|
| `css` (default) | Blog index pages | Cheerio CSS selectors on HTML |
| `json` | Next.js / SPA sites | JSON extraction from `<script>` tags |
| `changelog` | Keep a Changelog files | Markdown `## version` headings |
| `rss` | Mirror an upstream RSS feed | `rssExtraction.feedUrl` parsed via rss-parser |
| `external` | Track a site's native RSS/Atom feed | Upstream feed URL directly |
| `github-releases` | GitHub projects | GitHub Releases API (structured data) |

### Validation layers

1. **Structure**: articles ≥ 1, titles non-empty & < 500 chars, valid absolute URLs
2. **Deduplication**: no duplicate links
3. **Dates**: parseable, within range (2000–tomorrow), newest-first order
4. **Link reachability**: spot-check first 3 articles (allow 1 failure)
5. **XML validity**: generated RSS parseable by rss-parser
6. **Regression**: article count ±50% warns, >30% known articles missing warns

## Developer commands and configuration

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

## Catalog aliases

The README table, website directory, sitemap, and OPML export list the primary feed for each alias in [feed-catalog.ts](../src/feed-catalog.ts). The legacy Paul Graham RSS URL and source page stay available for existing links and subscriptions.
