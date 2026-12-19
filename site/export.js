function xml(value) {
  // XML 1.0 excludes most controls and unpaired surrogates.
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, "�")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;")
    .replaceAll("\t", "&#9;").replaceAll("\n", "&#10;").replaceAll("\r", "&#13;");
}

function webUrl(raw) {
  if (typeof raw !== "string" || !/^https?:\/\/[^/]/i.test(raw) || /[\s\\\u0000-\u001f\u007f]/u.test(raw)) {
    throw new TypeError("OPML requires absolute HTTP or HTTPS URLs.");
  }
  const url = new URL(raw);
  if (url.username || url.password) throw new TypeError("OPML cannot contain credentials.");
  return url;
}

export function makeOpml(items, title = "AI RSS Feeds") {
  if (!items.length) throw new RangeError("Select at least one feed to export.");
  const outlines = [];
  const seen = new Set();
  for (const item of items) {
    const url = webUrl(item.feed);
    // Fragments are local navigation. Query parameters may identify a channel.
    url.hash = "";
    const source = item.source === undefined ? "" : webUrl(item.source).href;
    if (seen.has(url.href)) continue;
    seen.add(url.href);

    if (!item.title.trim()) throw new TypeError("Each OPML feed needs a title.");
    const label = xml(item.title);
    const website = source ? ` htmlUrl="${xml(source)}"` : "";
    outlines.push(`    <outline text="${label}" title="${label}" type="rss" xmlUrl="${xml(url.href)}"${website}/>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>${xml(title)}</title></head>
  <body>
${outlines.join("\n")}
  </body>
</opml>\n`;
}
