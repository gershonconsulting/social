/** /api/weekly for the weekly board: the signature check and the figures. */
import assert from "node:assert/strict";
import * as authModule from "../src/lib/dash-auth";
import * as weeklyModule from "../src/lib/dash/weekly";
// @ts-expect-error plain JS helper
import { pass, refused, KEYS_URL, keysResponse } from "./dash-pass.mjs";
/* The .ts files load as CommonJS here, so their exports may sit under `default`. */
const { dashAuthorized, weekFrom } = ((authModule as { default?: unknown }).default ?? authModule) as typeof authModule;
const { postingWeekly } = ((weeklyModule as { default?: unknown }).default ?? weeklyModule) as typeof weeklyModule;
async function main() {
  globalThis.fetch = (async (u: unknown) => { assert.equal(String(u), KEYS_URL); return keysResponse(); }) as typeof fetch;
  for (const a of await refused("social")) assert.equal(await dashAuthorized(a, "social"), false, a);
  assert.equal(await dashAuthorized(await pass("social"), "social"), true);
  assert.equal(weekFrom("https://x/api/weekly?start=2026-12-21&end=2026-12-28"), null);
  assert.deepEqual(weekFrom("https://x/api/weekly?start=2026-12-28&end=2027-01-03"), { start: "2026-12-28", end: "2027-01-03", after: "2027-01-04", prevStart: "2026-12-21", prevEnd: "2026-12-27" });
  const rows = [{ name: "B", posts: 0, prev: 2, broken: 1 }, { name: "A", posts: 3, prev: 1, broken: 0 }];
  const over = postingWeekly(rows, true), running = postingWeekly(rows, false);
  assert.deepEqual(over.metrics.map((m) => m.value), [3, 2, 1, 1]);
  assert.equal(over.metrics[2].tone, "red"); assert.equal(running.metrics[2].tone, "amber");
  console.log("dash-weekly: ok");
}
main();
