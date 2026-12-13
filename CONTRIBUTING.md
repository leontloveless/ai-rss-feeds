# Contributing

## Requesting a New Feed

Open a [new feed issue](https://github.com/leontloveless/ai-rss-feeds/issues/new?template=new_feed.yml) with the URL and we'll handle the rest.

### What We Accept

- ✅ Well-known tech blogs, AI companies, developer tools
- ✅ GitHub repos with active releases
- ✅ Content that has genuine RSS subscription value
- ✅ Sites that don't already have RSS feeds

### What We Don't Accept

- ❌ Sites that already have RSS (we'll point you to the existing feed)
- ❌ Sites that intentionally disabled RSS — we respect the site owner's choice
- ❌ Personal blogs with no audience or obscure promotional sites
- ❌ SPA-only sites (Vue/React client-rendered without SSR) — technically unsupported
- ❌ Gambling, adult, or spam content
- ❌ Submissions primarily for SEO backlinks

### Technical Limitations

- **Static responses only** — Cheerio reads the HTML returned by the source. Pages can also expose structured data in the response. The updater does not run client-side JavaScript.
- **GitHub Models token limit** — very large pages may need manual config tuning.

## Contributing Code

The project uses TypeScript and Bun. Run `bun install --frozen-lockfile` to install dependencies.

```bash
bun run check                    # Type check, validate configs, run tests, check README, and build the site
bun run validate --name <slug>   # Check a live feed without writing files
bun run update:one <slug>         # Regenerate a feed and write its health snapshot
bun run add <url>                 # Add a new feed
bun run readme                    # Regenerate README tables
bun run site:build                # Build the static directory from checked-in feed data
```

`bun run validate` validates all configured feeds without writing files. Generated feeds run the same six checks as an update. Native feeds check upstream RSS or Atom and article links. The command exits nonzero if a feed fails or the requested slug does not exist.

The pull request workflow runs `bun run check` on the PR head. The status reporter attaches `feed/verify` to that commit. Feed automation runs the same checks before publishing its candidate commit. Scheduled updates publish successful feeds and health snapshots, list failures in the run summary, and report failure if a feed could not be updated.

Once both check workflows are on `main` and a PR receives `feed/verify`, require that status on `main` with GitHub Actions as the expected source. Use a required status check without a pull-request-only rule so the scheduled updater and healer can publish checked commits. Keep the up-to-date-branch option off so a native-feed PR can use its verified head. Git rejects a scheduled push if `main` has moved and the update would require rewriting history.
