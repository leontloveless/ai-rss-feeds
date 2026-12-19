import type { Snapshot } from "./types.js";

const DAY = 86_400_000;

// Bound history by UTC day. A successful parse does not establish freshness.
export function observe(previous: Snapshot | null, now: Date, success: boolean) {
  const lastAttempt = now.toISOString();
  const day = lastAttempt.slice(0, 10);
  const cutoff = new Date(now.getTime() - 29 * DAY).toISOString().slice(0, 10);
  const checks = (previous?.checks ?? []).filter(check => check.day >= cutoff && check.day <= day);
  const today = checks.at(-1);
  if (today?.day === day) checks.pop();
  const count = today?.day === day ? today : { passed: 0, failed: 0 };
  checks.push({ day, passed: count.passed + Number(success), failed: count.failed + Number(!success) });
  return { lastAttempt, checks };
}

export function publicationPattern(entries: { date?: string }[], checked: number) {
  const times = [...new Set(entries.map(entry => Date.parse(entry.date ?? "")).filter(Number.isFinite))]
    .sort((a, b) => b - a);
  const gaps = times.slice(1).map((time, index) => times[index] - time).sort((a, b) => a - b);
  const middle = Math.floor(gaps.length / 2);
  const median = gaps.length >= 3 ? (gaps[middle] + gaps[Math.floor((gaps.length - 1) / 2)]) / 2 : undefined;
  const latest = times[0] === undefined ? undefined : new Date(times[0]).toISOString();
  const quiet = !!latest && checked - times[0] > Math.max(30 * DAY, median ? 5 * median : 180 * DAY);
  return { latest, quiet, median };
}

export function health(snapshot: Snapshot | null | undefined, entries: { date?: string }[]) {
  const checked = Date.parse(snapshot?.lastAttempt ?? snapshot?.lastSuccess ?? "");
  const checks = snapshot?.checks ?? [];
  const passed = checks.reduce((sum, check) => sum + check.passed, 0);
  const total = passed + checks.reduce((sum, check) => sum + check.failed, 0);
  const delayed = (snapshot?.consecutiveErrors ?? 0) > 0;
  return { ...publicationPattern(entries, checked), delayed, passed, total, since: checks[0]?.day };
}
