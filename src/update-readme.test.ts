import { expect, test } from "bun:test";
import { load } from "cheerio";
import { marked } from "marked";
import batchConfig from "../configs/deeplearning-ai.json";
import paulGraham from "../configs/paul-graham.json";
import legacyPaulGraham from "../configs/paulgraham.json";
import { generateTable } from "./update-readme.js";

test("keeps a pipe in a feed title inside the source link", () => {
  const subscribe = "https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/deeplearning-ai.xml";
  const $ = load(marked.parse(generateTable([
    { name: batchConfig.name, config: batchConfig, itemCount: 16 },
  ]), { async: false, gfm: true }));
  const cells = $("tbody tr").children("td");

  expect(cells.map((_, cell) => $(cell).text()).get()).toEqual([
    "The Batch | DeepLearning.AI", "Subscribe", "16 articles",
  ]);
  expect(cells.eq(0).find("a").attr("href")).toBe(batchConfig.url);
  expect(cells.eq(1).find("a").attr("href")).toBe(subscribe);
});

test("lists the primary feed once and omits its legacy subscription URL", () => {
  const table = generateTable([legacyPaulGraham, paulGraham].map((config) => ({
    name: config.name,
    config,
    itemCount: 20,
  })));

  expect(table).toContain("### Websites (1)");
  expect(table).toContain("/feeds/paul-graham.xml");
  expect(table).not.toContain("/feeds/paulgraham.xml");
});
