import { expect, test } from "bun:test";
import { load } from "cheerio";
import { marked } from "marked";
import batchConfig from "../configs/deeplearning-ai.json";
import { generateTable } from "./update-readme.js";

test("keeps a pipe in a feed title inside the source link", () => {
  const subscribe = "https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/deeplearning-ai.xml";
  const $ = load(marked.parse(generateTable([
    { name: batchConfig.name, config: batchConfig, itemCount: 16 },
  ]), { async: false, gfm: true }));
  const cells = $("tbody tr").children("td");

  expect(cells.map((_, cell) => $(cell).text()).get()).toEqual([
    "The Batch | DeepLearning.AI", "Subscribe", "✅ 16 articles",
  ]);
  expect(cells.eq(0).find("a").attr("href")).toBe(batchConfig.url);
  expect(cells.eq(1).find("a").attr("href")).toBe(subscribe);
});
