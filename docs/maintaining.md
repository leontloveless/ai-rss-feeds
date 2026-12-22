# Maintain AI RSS Feeds

## Local website preview

```bash
bun install --frozen-lockfile
bun run site:build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/site
```

Open [the local directory](http://127.0.0.1:4173/). The build reads checked-in configs, RSS files, and health snapshots. It writes the static site and copies hosted feeds into `dist/site/`. The build makes no live fetches or model calls.

## Directory behavior

The Latest timeline groups dated entries by UTC day. Its initial group headings are built into the HTML. Switching the scope, resizing or expanding the list updates the day headings along with the visible stories. It takes one new item from each available source, removes duplicate article links and lists up to twelve in reverse chronological order. The home page highlights technology collections, limiting releases to one per UTC day in that view. Switch to Releases for the project list or All sources for the full range of publishers. A topic page limits the panel to its own sources. Filtering stories does not change directory exports.

The site self-hosts Newsreader 5.3.1 and Inter 5.3.2 variable WOFF2 subsets from Fontsource. The font licenses ship next to the files. See [Source icons](source-icons.md) for publisher marks. An unknown source gets its initial until a local icon is added. Only the compact wordmark, page headings and editorial titles use Newsreader.

Press `/` to focus search. In the search field, press Escape to clear the query. The content tabs filter immediately. Open **Filters** to narrow by topic, provider or language. Each active filter can be removed independently. Returning to **Latest** clears the search query and keeps the filters.

**Select feeds** starts a custom OPML list. **Select all** and **Deselect all** affect only matching, available feeds on the current page. Open the selected count to review all choices, remove a feed or use **Clear selection**. **Export selected** includes the whole list. **Done** exits selection mode and keeps the list for this tab.

The first matching collection in `src/topics.ts` supplies the short display name. The source title remains searchable and supplies the OPML title. Topic counts include only available subscriptions and match each collection’s OPML.

`src/directory-metadata.ts` separates content type, distribution method and language. Add aliases for product names or migrated URLs there. Related feeds favor companion products, then distribute exposure across curated topics. Add only links with an editorial connection.

`site/search.js` searches locally, including subscription addresses. Only a public-looking HTTP(S) address can prefill the GitHub request link. Do not send raw search text to analytics. Selection stores only the mode and chosen slugs in the current tab. Both browser exports and the static generator use `site/export.js` and the current catalog of available subscriptions.

For a production-style local preview run `SITE_URL=https://rss.funsites.app bun run site:build`. Copied addresses and OPML use that public origin while RSS links open local files. Without `SITE_URL`, exports and copied addresses use the repository’s raw feed URLs. Serve the build over HTTP so browser modules can load.

## Production deployment

The production directory is [rss.funsites.app](https://rss.funsites.app/). The [Deploy feed directory workflow](../.github/workflows/deploy_site.yml) serves `dist/site/` through Cloudflare Workers Static Assets. It runs on pushes to `main` and after the Feed update, repair, and intake workflows complete. Each deployment reads the current `main` branch so successfully published snapshots reach the directory even when an upstream feed fails. The public `/revision.txt` identifies the serving commit, and the workflow checks it before redeploying. After deployment the verifier waits for the revision and served artifacts to match the build, then confirms the revision again. Persistent byte differences fail verification with the affected path and both digests.

Set the repository variable `SITE_URL` to `https://rss.funsites.app`. Set the `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets for the production Worker. The Cloudflare API token needs Editor access to the `ai-rss-feeds` Worker. The initial domain binding is declared in `cloudflare.config.ts`. Routine deployments upload a version and direct traffic to it. The build uses `SITE_URL` for generated feed URLs in the OPML export. Local builds without this variable use the existing GitHub RSS URLs.

With `SITE_URL` set, the build also writes canonical links, an XML sitemap, and `robots.txt`. The sitemap lists the directory, subscription guide, nonempty curated topics and primary source pages with a usable feed. Each collection in `src/topics.ts` has a static page and a scoped OPML export. Old query filters still use the directory canonical. A hosted copy points its RSS self link to the website. The checked-in XML keeps its GitHub address. The Cloudflare redirect rule for `rss.funsites.app` upgrades HTTP requests to HTTPS and preserves their paths and query strings.

## Discovery and measurement

Edit source-specific headings and summaries in [source-copy.ts](../src/source-copy.ts). Keep publisher titles and feed addresses intact for search and OPML export. The detail page uses the configured provider, media type and release policy to explain who supplies the feed. The publication interval is a median over observed dates. The hourly schedule describes our checks.

The deployment workflow downloads the previously published sitemap before building. [sitemap.ts](../src/sitemap.ts) compares the title, description, main text and link destinations for each canonical URL. XML comments carry only the content fingerprints. An unchanged page keeps its previous UTC `lastmod` date. New pages and the first deployment with fingerprints start on the build date. Check counters, timestamps, warning text and styles are excluded. A 404 starts a new baseline. Other download errors fail the deployment before traffic changes. Local builds reuse `dist/site/sitemap.xml` when available. To test against a specific previous release, set `PREVIOUS_SITEMAP` to a saved copy outside the output directory.

After a significant expansion, compare the live sitemap with the last read in the `sc-domain:rss.funsites.app` Search Console property and the `https://rss.funsites.app/` Bing property. Record submission, download, index status and citations separately. The priority sample is the homepage, the five topic pages, the subscription guide, OpenAI News, Claude Code Releases and Monzo Blog. Review discovery after 14 days and search performance after 28 complete days. Avoid repeated submissions for unchanged pages.

The dedicated AI RSS Feeds GA4 property receives page views only from the production origin. The tag honors Do Not Track and Global Privacy Control. It removes URL queries and fragments, clears the referrer and assigns known search engines, AI services and GitHub a fixed source and medium. Unknown or missing referrals cannot be attributed. The tag sends no search text or clipboard content.

Compare equivalent 28-day windows after deployment. Check the submitted sitemap and inspect the homepage, topics and individual feeds separately in Search Console. Count indexed pages using URL Inspection. Compare impressions and clicks by landing page. Record any missing data separately from zero counts.

In GA4, compare sessions with `feed_copy`, `feed_open` or `opml_download` against sessions on this hostname. A user can take several actions per visit. These events indicate intent only. Use `topic_view`, `feed_request` and `search_no_results` for navigation and gaps. For AI visibility, track actual citations separately from referrals. Repeat the same questions about OpenAI News, Anthropic News, Cursor Blog, Claude Code releases and the AI research OPML. Record the date, engine, exact question, cited URL and whether the answer gave the correct subscription and publisher.

## Update health

The updater targets minute 17 each hour. The `update` job must finish the batch before publishing any results. The separate `source-health` job reports failures after publication. When DeepLearning.AI's known Cloudflare 403 is the sole source failure, another source succeeds, and its last good RSS is available, the job reports a warning. The batch health and per-feed snapshot still record that failure. Other source failures and publication failures mark the run failed. If GitHub still expects `feed/verify` after it has been recorded for the exact candidate in this run, the publisher allows up to two additional attempts with the same candidate while the base stays current. The [heartbeat](../.github/workflows/feed_heartbeat.yml) checks scheduled starts at minute 49 and compares the public `/health.json` with UTC. A gap of more than two hours between the latest start and the check or three hours since publication warrants investigation. Both workflows depend on GitHub scheduling. An external monitor can read the same endpoint during a platform outage.

Only full updates write `cache/_batch.json`. The site reports a null batch timestamp until the first full run. For each feed the snapshot preserves the last good content on failure, records the last attempt and counts checks for up to 30 UTC days. The latest five native entries are previewed without mirroring the feed. A gap over five median publication intervals and 30 days triggers a review notice. With fewer than four distinct dates the fallback is 180 days. Check the publisher before deciding whether a quiet source is stale or has moved. A block or challenge should wait for a later run or a publisher-supported alternative.

The old Windsurf RSS address mirrors Devin’s publisher feed. Monzo now uses the UK blog index. Its previous external subscription stopped in 2019. The old directory path links to the replacement, but existing subscribers to the external feed need to switch in their own readers.

## Feed processing

Publisher feeds link to the upstream feed. Intake prefers an explicit feed matching the requested page and limits guesses to that path. A stale or ambiguous candidate needs review. Different input URLs that resolve to the same upstream reuse its registration. Native intake records RSS or Atom in `rssExtraction.mediaType` so readers can discover the subscription from the source page. GitHub releases come from the Releases API. Hosted website feeds use checked-in parser configs. The optional agentic fallback helps draft a config for review, and routine updates run the parser with the saved config. The healer can propose a repair for a broken parser.

### Parser modes

| Mode | Use Case | Data Source |
|------|----------|-------------|
| `css` (default) | Blog index pages | Cheerio CSS selectors on HTML |
| `json` | Next.js / SPA sites | JSON extraction from `<script>` tags |
| `changelog` | Keep a Changelog files | Markdown `## version` headings |
| `rss` | Mirror an upstream RSS feed | `rssExtraction.feedUrl` parsed via rss-parser |
| `external` | Track a site's native RSS/Atom feed | Upstream feed URL directly |
| `github-releases` | GitHub projects | GitHub Releases API (structured data) |

Use `selectors.requiredLinks` to independently identify the anchors that must appear in the extracted list. An empty match or missing article stops publication. For example, Cursor checks dated blog links across both card layouts.

### Validation layers

1. **Structure**: articles ≥ 1, titles non-empty & < 500 chars, valid absolute URLs
2. **Deduplication**: no duplicate links
3. **Dates**: reject invalid dates and warn on range or order issues. For generated website feeds, reuse the published date for the same link before requesting the detail page. Keep that date and report a warning if the listing disagrees. When most listing entries lack dates, check up to 20 of those still missing dates after reuse. Use explicitly published metadata for the current article or a publication time marked in its article element. Show month-only labels on the website and omit unknown RSS dates. Capture first observation separately for undated entries.
4. **Link reachability**: sample the first three published items. Require at least one reachable item and at most one failure. Confirm unsupported HEAD requests with GET.
5. **XML validity**: parse the published XML and compare its item count, links, GUIDs and dates with the selected window
6. **Regression**: warn on a count change over 50% or more than 30% missing links. Block a loss of over half the entries combined with over half the known links missing.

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
