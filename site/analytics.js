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

  gtag("js", new Date());
  gtag("config", measurementId, {
    page_location: pageLocation,
    page_referrer: "",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "no-referrer";
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.append(script);
})();
