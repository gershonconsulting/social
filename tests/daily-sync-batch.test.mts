// v4.95.1 — daily-sync batches. Run: tsx tests/daily-sync-batch.test.mts
import assert from "node:assert/strict";
import * as B from "../src/lib/jobs/daily-sync-batch.ts";
const { parseDailySyncParams, runBatch, sanitizeError, classifyFailure, MAX_LIMIT, DEFAULT_LIMIT } = ((B as any).default ?? B) as typeof B;

let n = 0;
async function t(name: string, fn: () => Promise<void> | void) {
  await fn();
  n++;
  console.log("ok -", name);
}
const P = (q: string) => parseDailySyncParams(new URLSearchParams(q));

await t("no params = prep stage, default limit", () => {
  assert.deepEqual(P(""), { stage: "prep", cursor: null, limit: DEFAULT_LIMIT });
});
await t("compliance with cursor and clamped limit", () => {
  assert.deepEqual(P("stage=compliance&cursor=abc_1&limit=9999"), { stage: "compliance", cursor: "abc_1", limit: MAX_LIMIT });
  assert.equal(P("stage=compliance&limit=0").limit, 1);
  assert.equal(P("stage=compliance&limit=x").limit, DEFAULT_LIMIT);
});
await t("legacy stage parsed", () => {
  assert.equal(P("stage=legacy&limit=10").stage, "legacy");
});
await t("unknown stage and unsafe cursor are ignored", () => {
  assert.equal(P("stage=evil").stage, "prep");
  assert.equal(P("stage=compliance&cursor=a'%20OR%201").cursor, null);
});
await t("finishes page: next null when no more rows", async () => {
  const seen: string[] = [];
  const r = await runBatch(["a", "b", "c"], false, async (id) => { seen.push(id); });
  assert.deepEqual(r, { processed: 3, failed: 0, next: null });
  assert.deepEqual(seen, ["a", "b", "c"]);
});
await t("more rows in DB: next = last id processed", async () => {
  const r = await runBatch(["a", "b"], true, async () => {});
  assert.equal(r.next, "b");
});
await t("a failing item is counted, not fatal", async () => {
  const r = await runBatch(["a", "b", "c"], false, async (id) => { if (id === "b") throw new Error("x"); });
  assert.deepEqual(r, { processed: 3, failed: 1, next: null });
});
await t("time budget stops early and resumes after the last done id", async () => {
  let clock = 0;
  const r = await runBatch(["a", "b", "c", "d"], false, async () => { clock += 40_000; }, { budgetMs: 60_000, now: () => clock });
  assert.deepEqual(r, { processed: 2, failed: 0, next: "b" });
});
await t("always makes progress even if budget is 0", async () => {
  const r = await runBatch(["a", "b"], false, async () => {}, { budgetMs: 0, now: () => 0 });
  assert.ok(r.processed >= 1 && r.next === "a");
});

await t("sanitizeError masks tokens and caps length", () => {
  const e = sanitizeError(new Error("401 Bearer abc.def-123 failed access_token=SECRETVALUE x\nline2 " + "z".repeat(300)));
  assert.ok(!e.includes("abc.def-123") && !e.includes("SECRETVALUE") && !e.includes("\n"));
  assert.ok(e.length <= 200);
  assert.equal(sanitizeError("No adapter for FACEBOOK"), "No adapter for FACEBOOK");
  assert.equal(sanitizeError(null), "unknown error");
});
await t("classifyFailure: skipped X, rate limit, real failures", () => {
  assert.equal(classifyFailure("TWITTER", "Skipped — no working X / Twitter credentials in Settings"), "skipped");
  assert.equal(classifyFailure("TWITTER", "X / Twitter rate limit (429) for @a. Will retry on next sync."), "rate_limited");
  assert.equal(classifyFailure("TWITTER", "Twitter returned no tweets for @a in this window. · Rate limit exceeded"), "rate_limited");
  assert.equal(classifyFailure("TWITTER", "Could not resolve user_id for @a. Token may be invalid"), "failed");
  assert.equal(classifyFailure("FACEBOOK", "No adapter for FACEBOOK"), "failed");
});
console.log(`${n} passed`);
