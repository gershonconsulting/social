// v4.88.0 Collected vs Posted: a company we did not read is never "silent".
import assert from "node:assert/strict";
import * as G0 from "../src/lib/tracking/grid.ts";
const G = ((G0 as any).default ?? G0) as typeof G0;
const { buildGrid, lastDayKeys, etKeyOf } = G;

const now = new Date("2026-11-30T20:00:00Z"); // 15:00 ET
const keys = lastDayKeys(14, now);
assert.equal(keys.length, 14);
assert.equal(keys[13], "2026-11-30");
assert.equal(etKeyOf(new Date("2026-12-01T03:00:00Z")), "2026-11-30"); // 22:00 ET still the 30th

const at = (key: string) => new Date(key + "T16:00:00Z");
const clients = [
  { id: "a", name: "Reads and posts", clientType: "CAMPAIGN" },
  { id: "b", name: "Reads, quiet", clientType: "CAMPAIGN" },
  { id: "c", name: "Gap", clientType: "CAMPAIGN" },
  { id: "d", name: "Never read", clientType: "PARTNER" },
];
const sync = [
  ...keys.map((k) => ({ clientId: "a", startedAt: at(k), status: "COMPLETED", errorLogJson: null })),
  ...keys.map((k) => ({ clientId: "b", startedAt: at(k), status: "COMPLETED", errorLogJson: null })),
  ...keys.slice(0, 10).map((k) => ({ clientId: "c", startedAt: at(k), status: "COMPLETED", errorLogJson: null })),
  ...keys.slice(10).map((k) => ({ clientId: "c", startedAt: at(k), status: "FAILED", errorLogJson: JSON.stringify(["LINKEDIN: signed out"]) })),
];
const posts = [{ clientId: "a", dayKey: keys[12], count: 2 }];
const last = { a: keys[12], b: "2026-09-01", c: "2026-09-01", d: null };
const rows = buildGrid(clients, sync, posts, last, keys);
const by = Object.fromEntries(rows.map((r) => [r.id, r]));

assert.equal(by.a.collected, "ok");
assert.equal(by.a.posted, "posting");
assert.equal(by.a.postsInWindow, 2);
assert.equal(by.b.collected, "ok");
assert.equal(by.b.posted, "silent"); // read every day, no post since September → really silent
assert.equal(by.c.collected, "gap");
assert.equal(by.c.currentGap, 4);
assert.equal(by.c.posted, "unknown"); // same last post as b, but we could not read it
assert.equal(by.c.lastError, "LINKEDIN: signed out");
assert.equal(by.d.collected, "never");
assert.equal(by.d.posted, "unknown");

// Today's run not done yet is not a gap.
const early = buildGrid([clients[0]], sync.filter((s) => s.clientId === "a" && etKeyOf(s.startedAt) !== keys[13]), [], { a: keys[12] }, keys);
assert.equal(early[0].collected, "ok");

console.log("ok: tracking grid — gaps are unknown, never silent");
