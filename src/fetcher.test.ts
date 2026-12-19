import { afterEach, describe, expect, test } from "bun:test";
import { fetchHTML, isReachable } from "./fetcher.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("fetchHTML access blocks", () => {
  test("classifies DataDome 403 responses as unhealable static-fetch blocks", async () => {
    globalThis.fetch = (async () =>
      new Response("blocked", {
        status: 403,
        headers: { "x-datadome": "protected" },
      })) as unknown as typeof fetch;

    await expect(fetchHTML("https://example.com", 100, 0)).rejects.toThrow(
      "DataDome bot detection. This site cannot be scraped with static HTTP requests."
    );
  });

  test("classifies generic 403 responses as unhealable static-fetch blocks", async () => {
    globalThis.fetch = (async () =>
      new Response("forbidden", { status: 403 })) as unknown as typeof fetch;

    await expect(fetchHTML("https://example.com", 100, 0)).rejects.toThrow(
      "HTTP 403 Forbidden — access is blocked. This site cannot be scraped with static HTTP requests."
    );
  });
});

test("a source certificate failure aborts an HTML fetch without retrying", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    throw new Error("unable to verify the first certificate");
  }) as unknown as typeof fetch;

  await expect(fetchHTML("https://example.com", 100)).rejects.toThrow(
    "TLS certificate verification failed for https://example.com"
  );
  expect(calls).toBe(1);
});

test("an article with a failed certificate check is unreachable", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    throw new Error("CERT_HAS_EXPIRED");
  }) as unknown as typeof fetch;

  await expect(isReachable("https://example.com/article", 100)).resolves.toBe(false);
  expect(calls).toBe(1);
});

test("HEAD restrictions get one GET confirmation and the body is cancelled", async () => {
  const methods: string[] = [];
  let cancelled = false;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    methods.push(init.method!);
    if (init.method === "HEAD") return new Response(null, { status: 405 });
    return new Response(new ReadableStream({ cancel() { cancelled = true; } }));
  }) as unknown as typeof fetch;
  expect(await isReachable("https://example.com/article")).toBe(true);
  expect(methods).toEqual(["HEAD", "GET"]);
  expect(cancelled).toBe(true);
});

test("missing pages are not retried and a failed GET confirmation is unreachable", async () => {
  const methods: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    methods.push(init.method!);
    return new Response(null, { status: url.endsWith("/missing") ? 404 : 403 });
  }) as unknown as typeof fetch;
  expect(await isReachable("https://example.com/missing")).toBe(false);
  expect(await isReachable("https://example.com/forbidden")).toBe(false);
  expect(methods).toEqual(["HEAD", "HEAD", "GET"]);
});

test("static access denials wait for the next scheduled check instead of retrying", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return new Response(null, { status: 403, headers: { "cf-mitigated": "challenge" } });
  }) as unknown as typeof fetch;
  await expect(fetchHTML("https://example.com/blocked")).rejects.toThrow("HTTP 403");
  expect(calls).toBe(1);
});
