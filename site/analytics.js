(() => {
  if (location.origin !== "https://rss.funsites.app" ||
      navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === "1") return;

  const measurementId = "G-841J930MES";
  const pageLocation = location.origin + location.pathname;
  const dataLayer = window.dataLayer ??= [];
  function gtag() {
    dataLayer.push(arguments);
  }

  gtag("js", new Date());
  gtag("config", measurementId, {
    send_page_view: false,
    page_location: pageLocation,
    page_referrer: "",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  gtag("event", "page_view", {
    page_location: pageLocation,
    page_referrer: "",
    page_title: document.title,
  });

  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "no-referrer";
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.append(script);
})();
