interface FeedMetadata {
  name: string;
  url: string;
  feed: {
    title: string;
    description: string;
    language: string;
    author?: string;
  };
  selectors?: unknown; // legacy configs may include unused selectors in other modes
  createdAt: string;
  lastHealed?: string;
  subscriptionPaused?: boolean;
}

interface CssSelectors {
  articleList: string;
  requiredLinks?: string; // Independent page selector for links that extraction must cover.
  articleItem?: string; // when articleList selects containers, relative to each container
  title: string;
  date?: string | null;
  description?: string | null;
  link: {
    selector?: string; // relative to the individual article
    source: string; // "attr:href" | "text"
    prefix?: string;
  };
}

interface CssMode {
  parserMode?: "css";
  selectors: CssSelectors;
  dateFormat?: string;
}

interface JsonMode {
  parserMode: "json";
  jsonExtraction: {
    scriptSelector: string; // e.g., 'script#__NEXT_DATA__'
    dataPath: string; // e.g., 'props.pageProps.posts'
    fields: {
      title: string; // e.g., 'title'
      link: string; // e.g., 'slug.current'
      date?: string; // e.g., 'publishedOn'
      description?: string; // e.g., 'summary'
    };
    linkTemplate?: string; // e.g., 'https://example.com/news/{slug.current}'
  };
}

interface GithubReleasesMode {
  parserMode: "github-releases";
  githubReleasesExtraction: {
    owner: string; // e.g., "openclaw"
    repo: string; // e.g., "openclaw"
    includePrerelease?: boolean; // default: false
    limit?: number; // default: 50
  };
}

export type FeedMediaType = "application/rss+xml" | "application/atom+xml";

interface RssMode<Mode extends "rss" | "external"> {
  parserMode: Mode;
  rssExtraction: {
    feedUrl: string; // upstream RSS/Atom feed URL
    mediaType?: FeedMediaType; // format of the native feed for autodiscovery
    linkRewrite?: {
      from: string;
      to: string;
    };
    categoryLinkPrefix?: string; // use category slugs when upstream item links are unusable
  };
}

interface ChangelogMode {
  parserMode: "changelog";
  changelogExtraction?: {
    versionPattern?: string; // regex for version headings, default: "^## \\[?(.+?)\\]?"
    datePattern?: string; // regex to extract date from heading, default: tries common formats
    linkTemplate?: string; // e.g., "https://github.com/org/repo/releases/tag/v{version}"
    sections?: string[]; // which ### sections to include, default: all
  };
}

export type FeedConfig = FeedMetadata & (
  CssMode | JsonMode | GithubReleasesMode | RssMode<"rss"> | RssMode<"external"> | ChangelogMode
);

export interface Snapshot {
  lastSuccess: string;
  articleCount: number;
  countVersion?: 2;
  knownLinks: string[];
  consecutiveErrors: number;
  lastError?: string;
  lastAttempt?: string;
  checks?: { day: string; passed: number; failed: number }[];
  preview?: { title: string; link: string; date?: string }[];
  firstSeenAt?: Record<string, string>;
  months?: Record<string, string>;
}

export interface Article {
  title: string;
  link: string;
  date?: Date;
  dateMonth?: string; // YYYY-MM if the publisher omits the day
  description?: string;
  content?: string; // full HTML content (for content:encoded)
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}
