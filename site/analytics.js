(() => {
  if (location.origin !== "https://rss.funsites.app" ||
      navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === "1") return;

  const measurementId = "G-HEX804YSS3";
  const pageLocation = location.origin + location.pathname;
  const dataLayer = window.dataLayer ??= [];
  function gtag() {
    dataLayer.push(arguments);
  }

  // Only send one of these fixed source names. Never forward referrer paths or search terms.
  const referrals = {
    "google.com": ["google", "organic"], "bing.com": ["bing", "organic"],
    "duckduckgo.com": ["duckduckgo", "organic"], "github.com": ["github", "referral"],
    "chatgpt.com": ["chatgpt", "referral"], "claude.ai": ["claude", "referral"],
    "perplexity.ai": ["perplexity", "referral"], "gemini.google.com": ["gemini", "referral"],
    "copilot.microsoft.com": ["copilot", "referral"],
  };
  const host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
  const referral = Object.hasOwn(referrals, host) ? referrals[host] : null;
  gtag("js", new Date());
  gtag("config", measurementId, {
    page_location: pageLocation,
    ...(referral && { campaign_source: referral[0], campaign_medium: referral[1] }),
    page_referrer: "",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const events = new Set(["feed_copy", "feed_open", "opml_download", "topic_view", "feed_request", "search_no_results"]);
  window.trackFeedEvent = name => {
    if (events.has(name)) gtag("event", name);
  };
  document.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link) return;
    if (link.matches(".rss-link")) window.trackFeedEvent("feed_open");
    else if (link.hasAttribute("download")) window.trackFeedEvent("opml_download");
    else if (link.dataset.event) window.trackFeedEvent(link.dataset.event);
  });
  if (document.querySelector("[data-collection]")) window.trackFeedEvent("topic_view");

  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "no-referrer";
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.append(script);
})();
