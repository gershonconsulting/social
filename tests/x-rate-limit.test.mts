// v4.96.3 — X backup stops calling X after a 429 until the reset. Run: tsx tests/x-rate-limit.test.mts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/lib/adapters/twitter.ts", import.meta.url), "utf8");
let n = 0;
function t(name: string, fn: () => void) { fn(); n++; console.log("ok -", name); }

// Pure copy-check of noteXRateLimit's rule, evaluated from the source (the adapter imports prisma).
const body = src.match(/export function noteXRateLimit[\s\S]*?\n\}/)![0]
  .replace("export function noteXRateLimit(resetHeader: string | null, now = Date.now()): number", "function f(resetHeader, now)");
const make = new Function(`let xBlockedUntil = 0; ${body}; return { f, get: () => xBlockedUntil };`);

t("uses x-rate-limit-reset when sane", () => {
  const m = make();
  const now = 1_800_000_000_000;
  assert.equal(m.f(String(now / 1000 + 600), now), now + 600_000);
});
t("falls back to 15 min without a header, or with a silly one", () => {
  const now = 1_800_000_000_000;
  assert.equal(make().f(null, now), now + 15 * 60_000);
  assert.equal(make().f(String(now / 1000 + 86_400), now), now + 15 * 60_000);
  assert.equal(make().f(String(now / 1000 - 5), now), now + 15 * 60_000);
});
t("never shortens an existing block", () => {
  const m = make();
  const now = 1_800_000_000_000;
  m.f(String(now / 1000 + 900), now);
  m.f(String(now / 1000 + 60), now);
  assert.equal(m.get(), now + 900_000);
});
t("no 2-s retry on 429 any more, and fetchPosts short-circuits while blocked", () => {
  assert.doesNotMatch(src, /rateRetried/);
  assert.match(src, /if \(xBlockedUntil > Date\.now\(\)\)/);
  assert.match(src, /X \/ Twitter rate limit \(429\) for @\$\{handle\}\. Will retry on next sync\. · not called/);
});
console.log(`${n} tests passed`);
