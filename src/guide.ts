import { icon } from "./icons.js";
import { requestUrl } from "./directory.js";

export function guide() {
  return `<main class="shell guide" id="main">
    <a class="back-link" href="../#directory">${icon("back")} All feeds</a>
    <header class="source-header">
      <h1>How to subscribe</h1>
      <p class="source-description">A feed is a stream of updates from a website. Your reader collects them in one place. Copy a single address or import a list of feeds.</p>
    </header>
    <section>
      <h2>Follow one source</h2>
      <ol>
        <li>Find a source in the <a href="../#directory">directory</a>. Open its name to preview recent posts.</li>
        <li>Choose <strong>Copy RSS</strong> or <strong>Copy Atom</strong> to get its RSS or Atom address. If copying is unavailable, select the address on the source page and copy it manually.</li>
        <li>In <a href="https://help.feedly.com/article/768-follow-sources-in-feedly">Feedly</a>, open <strong>Follow Sources</strong>. In <a href="https://www.inoreader.com/help/basic/feeds-sources/how-do-i-add-a-feed">Inoreader</a>, choose <strong>Add feed</strong>. Paste the address, check the preview and select <strong>Follow</strong>.</li>
      </ol>
    </section>
    <section id="import">
      <h2>Import several feeds with OPML</h2>
      <p>An OPML file is a list of subscription addresses. The file contains the feeds you chose at download time. Your reader then checks each one for new posts.</p>
      <p>For example, download the <a href="../topics/ai-research/feeds.opml" download="ai-research.opml">AI research OPML file</a> to follow the collection in one import.</p>
      <ol>
        <li>Start with a <a href="../#topics">topic collection</a>, like <a href="../topics/ai-research/">AI research</a>, or filter the directory. The OPML export button shows how many feeds the file includes.</li>
        <li>Choose <strong>Select feeds</strong> to build a custom list. Check individual feeds or use <strong>Select all</strong> for the current results. Your list stays in this tab across searches and collections.</li>
        <li>Open the selected count to review the whole list, including feeds outside the current results. Choose <strong>Export selected</strong> to download it.</li>
        <li>Use <a href="https://help.feedly.com/article/51-how-to-import-opml-into-feedly">Feedly’s OPML importer</a> or choose <strong>Add feed</strong> then <strong>Import feeds</strong> in <a href="https://www.inoreader.com/features/find-feeds">Inoreader</a>. Upload the file and confirm the subscriptions.</li>
      </ol>
    </section>
    <section>
      <h2>Where the feeds come from</h2>
      <dl>
        <dt>Publisher</dt><dd>The publisher distributes RSS or Atom directly. We preview up to five entries from the last successful check.</dd>
        <dt>Generated</dt><dd>We build the feed from links and dates on the publisher’s website. The feed follows the articles available on that page.</dd>
        <dt>Mirror</dt><dd>We republish an existing upstream feed at a stable subscription address.</dd>
        <dt>GitHub</dt><dd>We turn published GitHub releases into RSS. Each project page indicates whether prereleases are included.</dd>
      </dl>
    </section>
    <section>
      <h2>When updates stop</h2>
      <p><strong>Update delayed</strong> means the latest check failed. We keep the last available entries. <strong>No recent entries</strong> means the dated posts have slowed down. Check the original website for newer articles.</p>
      <p>Hosted feeds include up to 50 entries. Some publishers give only a month or omit dates entirely. We show the available information and keep the check time separate.</p>
      <p>Missing a site? <a href="${requestUrl}" data-event="feed_request">Request a feed ${icon("external")}</a>. You’ll need a GitHub account. Use only public URLs because the request is visible to everyone.</p>
    </section>
  </main>`;
}
