import { expect, test } from "bun:test";
import { parsePublishedFeed } from "./feed-verification.js";

test("counts entries in a valid Atom feed", async () => {
  const feed = await parsePublishedFeed(`
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Example</title>
      <entry><title>One</title><link href="https://example.com/one"/></entry>
      <entry><title>Two</title><link href="https://example.com/two"/></entry>
    </feed>
  `);
  expect(feed.items).toHaveLength(2);
});

test("rejects a truncated RSS feed even when it contains an item tag", async () => {
  await expect(parsePublishedFeed("<rss version=\"2.0\"><channel><item>")).rejects.toThrow();
});

test("rejects a valid but empty RSS feed", async () => {
  await expect(parsePublishedFeed(
    '<rss version="2.0"><channel><title>Example</title></channel></rss>',
  )).rejects.toThrow("Feed has no items");
});
