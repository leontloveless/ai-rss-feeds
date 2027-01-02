# Contributing

## Requesting a New Feed

Search the [feed directory](https://rss.funsites.app/#directory) first. If the source is missing, open a [feed request](https://github.com/leontloveless/ai-rss-feeds/issues/new?template=new_feed.yml) with its URL.

When a publisher feed is added automatically, the issue reply includes the original RSS or Atom URL. After the deployment verifies the directory page, the same reply adds a preview link.

### What We Accept

- Public websites with useful recurring updates, including news, independent writing, and technical blogs.
- Publisher-provided RSS or Atom feeds. The directory links to the original feed.
- GitHub repositories with active releases.
- Public pages with no feed when entries can be extracted from HTML or embedded structured data.

### What We Don't Accept

- Sources that have deliberately disabled syndication.
- Sources that expose entries only by running client-side JavaScript.
- Spam, gambling or adult content, and submissions primarily for backlinks.

### Technical Limitations

- **Static responses only** — Cheerio reads the HTML returned by the source. Pages can also expose structured data in the response. The updater does not run client-side JavaScript.
- **Parser review** — pages with no discoverable feed can be assessed with an opt-in agentic workflow. Complex layouts may need manual config tuning.

## Contributing Code

The project uses TypeScript and Bun. Run `bun install --frozen-lockfile` to install dependencies.

```bash
bun run check                    # Type check, validate configs, run tests, check README, and build the site
bun run validate --name <slug>   # Check a live feed without writing files
bun run update:one <slug>         # Regenerate a feed and write its health snapshot
bun run add <url>                 # Add a new feed
bun run heal <slug>               # Recheck and print a proposed extraction repair
bun run readme                    # Regenerate README tables
bun run site:build                # Build the static directory from checked-in feed data
```

`bun run validate` validates all configured feeds without writing files. Generated feeds run the same six checks as an update. Native feeds require parseable upstream RSS or Atom and a valid article URL among the first three items. Scheduled checks keep a small preview without creating a hosted copy. The command exits nonzero if a feed fails or the requested slug does not exist.

The pull request workflow runs `bun run check` on the PR head. The status reporter attaches `feed/verify` to that commit. For same-repository contributor PRs, Check changed feeds live validates changed configs and feeds separately. Inspect its summary for upstream access problems. Feed automation runs the same checks before publishing its candidate commit. Scheduled updates publish validated RSS and successful snapshots together. A failed source keeps its last RSS and successful baseline while the run records the failure. Date enrichment leaves undated articles in the candidate. A refresh that starts on an older `main` must be rerun.

The manual Heal Feed workflow produces a review artifact when extraction rules
need repair. Review the proposed config, regenerate the feed with
`bun run update:one <slug>`, and submit the result in a regular PR.

When a publisher’s native feed has a confirmed identity conflict, set
`subscriptionPaused` to `true` in its config and run `bun run readme`. The
directory, OPML and intake reply withhold the subscription until the config is
reviewed again.

Once both check workflows are on `main` and a PR receives `feed/verify`, require that status on `main` with GitHub Actions as the expected source. Use a required status check without a pull-request-only rule so the scheduled updater can publish checked commits. Keep the up-to-date-branch option off so a native-feed PR can use its verified head. Git rejects a scheduled push if `main` has moved and the update would require rewriting history.
