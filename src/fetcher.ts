/**
 * HTML fetcher with timeout and retry.
 */

const DEFAULT_TIMEOUT = 30_000;
const DEFAULT_RETRIES = 2;

// Browser-like headers to avoid Cloudflare/bot detection
const HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
  "Accept-Encoding": "gzip, deflate, br",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

const API_HEADERS: Record<string, string> = {
  "User-Agent": "ai-rss-feeds/1.0",
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};

const CERTIFICATE_ERRORS = [
  /UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT|SELF_SIGNED_CERT/i,
  /CERT_HAS_EXPIRED|CERT_NOT_YET_VALID|ERR_TLS_CERT_ALTNAME_INVALID/i,
  /unable to verify the first certificate|unable to get (local )?issuer certificate/i,
  /self[- ]signed certificate|certificate has expired/i,
];

function isCertificateError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return [error, error.cause].some((detail) => {
    if (!(detail instanceof Error)) return false;
    const code = "code" in detail ? String(detail.code) : "";
    return CERTIFICATE_ERRORS.some((pattern) => pattern.test(`${code} ${detail.message}`));
  });
}

export class SourceCertificateError extends Error {
  constructor(url: string, cause: unknown) {
    super(`TLS certificate verification failed for ${url}`, { cause });
  }
}

export async function fetchSource(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, tls: { rejectUnauthorized: true } });
  } catch (error) {
    if (isCertificateError(error)) throw new SourceCertificateError(url, error);
    throw error;
  }
}

/**
 * Fetch JSON from GitHub API (for github-releases mode).
 */
export async function fetchGitHubAPI(
  owner: string,
  repo: string,
  limit = 50,
  timeoutMs = DEFAULT_TIMEOUT
): Promise<string> {
  const url = `https://api.github.com/repos/${owner}/${repo}/releases?per_page=${Math.min(limit, 100)}`;
  const headers: Record<string, string> = { ...API_HEADERS };

  // Use GITHUB_TOKEN if available for higher rate limits
  const token = process.env.GITHUB_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const res = await fetchSource(url, {
    headers,
    signal: controller.signal,
  }).finally(() => clearTimeout(timer));

  if (!res.ok) {
    throw new Error(`GitHub API error ${res.status}: ${res.statusText}`);
  }

  return await res.text();
}

class SourceAccessDenied extends Error {}

export async function fetchHTML(
  url: string,
  timeoutMs = DEFAULT_TIMEOUT,
  retries = DEFAULT_RETRIES
): Promise<string> {
  let lastError: Error | null = null;

  for (let i = 0; i <= retries; i++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const res = await fetchSource(url, {
        headers: HEADERS,
        signal: controller.signal,
        redirect: "follow",
      }).finally(() => clearTimeout(timer));

      if (!res.ok) {
        const cfMitigated = res.headers.get("cf-mitigated");
        const dataDomeProtected = res.headers.has("x-datadome");
        if (res.status === 403 && cfMitigated) {
          throw new SourceAccessDenied(
            `HTTP 403 — site is protected by Cloudflare bot detection (cf-mitigated: ${cfMitigated}). This site cannot be scraped with static HTTP requests.`
          );
        }
        if (res.status === 403 && dataDomeProtected) {
          throw new SourceAccessDenied(
            "HTTP 403 — site is protected by DataDome bot detection. This site cannot be scraped with static HTTP requests."
          );
        }
        if (res.status === 403) {
          throw new SourceAccessDenied(
            "HTTP 403 Forbidden — access is blocked. This site cannot be scraped with static HTTP requests."
          );
        }
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      return await res.text();
    } catch (err) {
      if (err instanceof SourceCertificateError) throw err;
      lastError = err as Error;
      if (err instanceof SourceAccessDenied) break;
      if (i < retries) {
        const wait = Math.min(2 ** i * 1000, 5000);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  throw new Error(`Failed to fetch ${url}: ${lastError?.message}`);
}

/**
 * Check reachability without downloading the article. Some servers reject HEAD.
 */
export async function isReachable(
  url: string,
  timeoutMs = 10_000
): Promise<boolean> {
  try {
    const init = { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) };
    const head = await fetchSource(url, { ...init, method: "HEAD" });
    if (![403, 405, 501].includes(head.status)) return head.ok;
    const response = await fetchSource(url, { ...init, method: "GET" });
    await response.body?.cancel();
    return response.ok;
  } catch (error) {
    if (error instanceof SourceCertificateError) console.warn(`  ⚠️  ${error.message}`);
    return false;
  }
}
