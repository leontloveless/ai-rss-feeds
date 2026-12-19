import { expect, test } from "bun:test";
import { health, observe } from "./feed-health.js";

test("checks use a rolling 30 UTC days and retain failures after recovery", () => {
  const base = { lastSuccess: "", articleCount: 0, knownLinks: [], consecutiveErrors: 0 };
  const a = { ...base, ...observe(null, new Date("2026-11-01"), true) };
  const b = { ...a, ...observe(a, new Date("2026-11-02"), false) };
  const c = { ...b, ...observe(b, new Date("2026-11-02"), true) };
  const d = { ...c, ...observe(c, new Date("2026-12-01"), true) };
  expect(health(d, [])).toMatchObject({ since: "2026-11-02", passed: 2, total: 3, quiet: false });
  expect(health(c, [])).toMatchObject({ passed: 2, total: 3 });
});

test("a passing check can still show an unusual pause, allowing for slow publications", () => {
  const base = { lastSuccess: "2026-12-10", articleCount: 4, knownLinks: [], consecutiveErrors: 0 };
  const dated = (dates: string[]) => dates.map(date => ({ date }));
  expect(health(base, dated(["2026-11-01","2026-10-31","2026-10-30","2026-10-29"])).quiet).toBe(true);
  expect(health(base, dated(["2026-11-01","2026-09-01","2026-07-01","2026-05-01"])).quiet).toBe(false);
  expect(health(base, dated(["2019-06-25","2019-06-24"])).quiet).toBe(true);
});
