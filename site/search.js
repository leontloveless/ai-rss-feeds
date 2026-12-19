const directory = "rss.funsites.app";
const generic = /^(?:rss|feeds?|subscribe|subscription|opml)$/i;

function words(value) {
  return value.normalize("NFKD").toLowerCase()
    .replace(/([a-z])\p{M}+/gu, "$1").normalize("NFC")
    .replace(/([a-z])(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, "$1 ")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
}

function address(input) {
  if (!input || /\s/.test(input)) return null;
  const local = /^(?:\.{0,2}\/)*(?:feeds|sources)\//.test(input);
  if (!local && !/^(?:https?:\/\/|[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/|$))/i.test(input)) return null;
  try {
    const url = local ? new URL(input, `https://${directory}/`)
      : new URL(/^https?:\/\//i.test(input) ? input : "https://" + input);
    let host = url.hostname.replace(/^www\./, "");
    let path = url.pathname.replace(/\/+$/, "");
    if (["localhost", "127.0.0.1", "[::1]"].includes(host)) {
      host = directory;
      path = path.replace(/^.*\/(feeds|sources)\//, "/$1/");
    }
    if (host === "github.com") {
      path = path.toLowerCase().replace(/(?:\.git|\/releases(?:\.atom)?)$/, "");
    }
    if (host === "raw.githubusercontent.com") path = path.replace("/refs/heads/", "/");
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return { host, resource: path + url.search };
  } catch {
    return null;
  }
}

function addressScore(query, row, aliases) {
  const urls = [row.feed, row.source, row.upstream, row.raw, row.local, `sources/${row.slug}/`, ...aliases];
  let score = -1;
  for (const value of urls) {
    const target = address(value);
    if (!target) continue;
    if (query.host === target.host && query.resource === target.resource) return 100;
    if (!query.resource && (query.host === target.host || target.host.endsWith("." + query.host))) score = 80;
  }
  return score;
}

// Search the row's published metadata only. Shared hosting URLs contain "AI RSS
// Feeds" for almost every record and would distort ordinary keyword searches.
export function searchScore(query, row) {
  const input = (query ?? "").trim().replace(/^subscribe to |^(?:rss )?feeds? for /i, "")
    .split(/\s+/).filter(word => !generic.test(word)).join(" ");
  if (!input) return 0;
  const aliases = (row.aliases || "").split("|").map(alias => alias.trim()).filter(Boolean);
  const url = address(input);
  if (url) return addressScore(url, row, aliases);

  const key = words(input);
  if (!key) return -1;
  const names = [row.title, row.slug].filter(Boolean).map(words);
  const compact = key.replaceAll(" ", "");
  const exact = name => name.replaceAll(" ", "") === compact;
  if (names.some(exact)) return 98;
  const otherNames = aliases.filter(alias => !/^(?:https?:|feeds\/|sources\/)/i.test(alias)).map(words);
  if (otherNames.some(exact)) return 95;
  names.push(...otherNames);
  const terms = key.split(" ");
  const match = (text) => {
    const tokens = text.split(" ");
    return terms.every(term => {
      if (/^[a-z0-9]{1,2}$/.test(term)) return tokens.includes(term);
      return text.includes(term);
    });
  };
  if (names.some(name => match(name))) return 75;
  if (compact.length > 2 && names.some(name => name.replaceAll(" ", "").includes(compact))) return 70;
  const details = words([row.search, row.topics, row.type, row.kind, row.provider, row.language, row.source].join(" "));
  return match(names.join(" ") + " " + details) ? 40 : -1;
}

// Sort only by relevance. For equal matches keep the directory’s display order.
export function filterDirectory(rows, query, { type, topic, language, provider } = {}) {
  return rows
    .filter(({ dataset: row }) =>
      (!type || row.type === type) &&
      (!topic || (row.topics ?? "").split(" ").includes(topic)) &&
      (!language || (row.language ?? "").split(" & ").includes(language)) &&
      (!provider || row.provider === provider))
    .map(row => ({ row, score: searchScore(query, row.dataset) }))
    .filter(result => result.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(result => result.row);
}

function publicAddress(input) {
  if (!/^https?:\/\/[^/]/i.test(input) || /[\s\\#\u0000-\u001f\u007f]/.test(input)) return false;
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/\.$/, "");
    // No DNS lookup. Accept only ordinary public-looking hostnames, never IPs,
    // credentials, local suffixes, unusual ports or opaque query parameters.
    if (url.username || url.password || url.port || input.split("/")[2].includes("@")) return false;
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(host)) return false;
    if (/\.(?:localhost|local|localdomain|lan|internal|intranet|home|corp|arpa|test|invalid|example|onion)$/.test(host)) return false;
    if (/[?#\\\s\u0000-\u001f\u007f]|\/(?:token|password|secret|auth|api[_-]?key)(?:[=/]|$)/i.test(decodeURIComponent(url.pathname))) return false;
    if (!url.search) return true;
    return /^(?:www\.)?youtube\.com$/.test(host) && url.pathname === "/feeds/videos.xml"
      && /^\?(?:channel_id=UC[\w-]{22}|playlist_id=[\w-]{10,50})$/.test(url.search);
  } catch {
    return false;
  }
}

export function requestUrlFor(query, base) {
  const request = new URL(base);
  const input = (query ?? "").trim();
  request.searchParams.delete("url");
  if (publicAddress(input)) request.searchParams.set("url", input);
  return request.href;
}
