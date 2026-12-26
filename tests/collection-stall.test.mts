// v4.95.0 — per-client collection-stall alert rules. Run: tsx tests/collection-stall.test.mts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../src/lib/alerts/collection-stall-core.ts";
import * as G from "../src/lib/email/ga-subject.ts";
import type { StallUnit, StallCompany } from "../src/lib/alerts/collection-stall-core.ts";
const { weekdayHoursBetween, judgeUnit, effectiveRead, stallSubjectParts, alreadyAlerted } = ((C as any).default ?? C) as typeof C;
const { gaSubject } = ((G as any).default ?? G) as typeof G;

let n = 0;
function t(name: string, fn: () => void) {
  fn();
  n++;
  console.log("ok -", name);
}
const H = 3_600_000;
const iso = (s: string) => new Date(s).toISOString();

t("weekday hours: Fri 12:00 ET -> Mon 12:00 ET counts 24 h, not 72", () => {
  // Dec 4 2026 is a Friday. 12:00 ET = 17:00 UTC.
  const h = weekdayHoursBetween(Date.parse("2026-12-04T17:00:00Z"), Date.parse("2026-12-07T17:00:00Z"));
  assert.equal(Math.round(h), 24);
});

t("weekday hours: plain weekday gap", () => {
  assert.equal(Math.round(weekdayHoursBetween(Date.parse("2026-12-08T10:00:00Z"), Date.parse("2026-12-09T16:00:00Z"))), 30);
});

const co = (o: Partial<StallCompany>): StallCompany => ({ id: "x", name: "X", clientType: "COMPETITION", lastReadAt: null, mirrored: false, lastError: null, ...o });
const unit = (companies: StallCompany[], collector?: Partial<StallUnit["collector"]>): StallUnit => ({
  key: "org:1", client: "PhiTech", workspace: "PhiTech", workspaceId: "1", isPrimary: false, companies,
  collector: { agents: [], heartbeatLastAt: null, stuckJob: null, ...collector },
});
const now = Date.parse("2026-12-08T18:00:00Z"); // Tuesday

t("mirrored company is capped at the last mirror-sync run", () => {
  const c = co({ mirrored: true, lastReadAt: iso("2026-12-08T17:00:00Z") });
  assert.equal(effectiveRead(c, iso("2026-11-07T06:00:00Z")), iso("2026-11-07T06:00:00Z"));
  assert.equal(effectiveRead(c, null), null);
});

t("client workspace with mirrors and mirror-sync never run -> stalled, reason = mirror copy", () => {
  const v = judgeUnit(
    unit([co({ name: "PhiTech", clientType: "INTERNAL", mirrored: true, lastReadAt: iso("2026-12-08T17:00:00Z") }), co({ mirrored: true, lastReadAt: iso("2026-12-08T16:00:00Z") })]),
    { now, hours: 24, mirrorSyncAt: null, gershonLastReadAt: iso("2026-12-08T17:00:00Z") },
  );
  assert.equal(v.stalled, true);
  assert.match(v.reason, /mirror copy .* not run since never/);
});

t("mirrors fresh and Gershon collector reading -> healthy", () => {
  const v = judgeUnit(
    unit([co({ name: "PhiTech", clientType: "INTERNAL", mirrored: true, lastReadAt: iso("2026-12-08T10:00:00Z") })]),
    { now, hours: 24, mirrorSyncAt: iso("2026-12-08T12:00:00Z"), gershonLastReadAt: iso("2026-12-08T17:00:00Z") },
  );
  assert.equal(v.stalled, false);
});

t("Gershon collector off since Fri evening -> stalled Tue, reason names the collector", () => {
  const read = iso("2026-12-05T02:09:00Z"); // Dec 4 21:09 ET
  const v = judgeUnit(
    unit([co({ name: "Gershon Consulting", clientType: "INTERNAL", lastReadAt: read })], { heartbeatLastAt: read, agents: [{ label: "Browser 1", version: "0.29.0", lastSeenAt: read }] }),
    { now, hours: 24, mirrorSyncAt: null, gershonLastReadAt: read },
  );
  assert.equal(v.stalled, true);
  assert.match(v.reason, /Chrome collector offline since 2026-12-05 02:09 UTC \(extension 0\.29\.0\)/);
});

t("workspace with no collector at all", () => {
  const v = judgeUnit(unit([co({ name: "Valos", clientType: "INTERNAL" })]), { now, hours: 24, mirrorSyncAt: null, gershonLastReadAt: null });
  assert.equal(v.stalled, true);
  assert.equal(v.reason, "no Chrome collector has ever run in this workspace");
});

t("own page stale while competitors fresh -> stalled on own page, reason = read error", () => {
  const fresh = iso("2026-12-08T15:00:00Z");
  const v = judgeUnit(
    unit([co({ name: "Amphasys", clientType: "CAMPAIGN", lastReadAt: iso("2026-11-30T15:00:00Z"), lastError: "no tweet cards found" }), co({ lastReadAt: fresh })], { heartbeatLastAt: fresh }),
    { now, hours: 24, mirrorSyncAt: fresh, gershonLastReadAt: fresh },
  );
  assert.equal(v.stalled, true);
  assert.match(v.reason, /reads fail: no tweet cards found/);
});

t("X 429 from the server backup is not blamed: PuenteLatin -> collector skipped X", () => {
  const fresh = iso("2026-12-08T15:00:00Z");
  const err = "X / Twitter rate limit (429) for @PuenteLatin. Will retry on next sync. · Rate limit exceeded";
  const v = judgeUnit(
    unit([co({ name: "PuenteLatin", clientType: "INTERNAL", lastReadAt: iso("2026-12-04T18:28:00Z"), lastError: err })], { heartbeatLastAt: fresh }),
    { now, hours: 24, mirrorSyncAt: fresh, gershonLastReadAt: fresh },
  );
  assert.equal(v.stalled, true);
  assert.doesNotMatch(v.reason, /reads fail/);
  assert.match(v.reason, /collector skipped the X page: check X sign-in/);
});

t("X 429 + last background run said 'Not signed in to TWITTER' -> says so", () => {
  const fresh = iso("2026-12-08T15:00:00Z");
  const err = "X / Twitter rate limit (429) for @AmericanAbroadN. Will retry on next sync.";
  const v = judgeUnit(
    unit([co({ name: "AmericanAbroad", clientType: "INTERNAL", lastReadAt: iso("2026-12-04T18:28:00Z"), lastError: err })], { heartbeatLastAt: fresh, lastJobErrors: ["Not signed in to TWITTER"] }),
    { now, hours: 24, mirrorSyncAt: fresh, gershonLastReadAt: fresh },
  );
  assert.match(v.reason, /^collector browser not signed in to X/);
});

t("v4.98.1: an X skip is not named when a LinkedIn read failed (VALOS 2026-12-16)", () => {
  const fresh = iso("2026-12-08T15:00:00Z");
  const old = iso("2026-12-04T14:09:00Z");
  const v = judgeUnit(
    unit([
      co({ name: "VALOS", clientType: "INTERNAL", lastReadAt: old, lastError: "Skipped — no working X / Twitter credentials in Settings" }),
      co({ name: "IDDI", lastReadAt: old, lastError: "posts are on the page but none could be read (LinkedIn layout changed again) — no date line in: Feed post | IDDI | ·" }),
    ], { heartbeatLastAt: fresh }),
    { now, hours: 24, mirrorSyncAt: fresh, gershonLastReadAt: fresh },
  );
  assert.match(v.reason, /reads fail: posts are on the page but none could be read/);
});

t("stuck queued job is reported first", () => {
  const v = judgeUnit(unit([co({ name: "Altavia", clientType: "INTERNAL" })], { heartbeatLastAt: iso("2026-12-08T17:00:00Z"), stuckJob: { requestedAt: iso("2026-12-08T01:00:00Z"), status: "queued" } }), { now, hours: 24, mirrorSyncAt: null, gershonLastReadAt: null });
  assert.match(v.reason, /collection job stuck \(queued since 2026-12-08 01:00 UTC\)/);
});

t("subject follows the Gershon.AI standard", () => {
  const v = judgeUnit(unit([co({ name: "Meteor Biotech", clientType: "INTERNAL", mirrored: true, lastReadAt: iso("2026-12-01T10:00:00Z") })]), { now, hours: 24, mirrorSyncAt: null, gershonLastReadAt: iso("2026-12-08T17:00:00Z") });
  const p = stallSubjectParts({ ...v, client: "Meteor Biotech" });
  const s = gaSubject("Social", p.client, p.what, p.elements);
  assert.equal(s, "Social by Gershon.AI - Meteor Biotech - Data collection stopped - ⚠ last read never · mirror copy from the Gershon workspace not run since never");
});

t("once per client per day", () => {
  assert.equal(alreadyAlerted({ "org:1": "2026-12-08" }, "org:1", "2026-12-08"), true);
  assert.equal(alreadyAlerted({ "org:1": "2026-12-07" }, "org:1", "2026-12-08"), false);
});

console.log(`${n} collection-stall tests passed`);

// v4.96.2 — a collector run that loaded the page but saw 0 posts is NOT a read.
// Amphasys 12-08: 12 of 12 companies "no posts found on the page", yet each run
// counted as a successful read, so the 14-day silence never looked like a stall.
t("empty read (0 posts seen) does not count as a read", () => {
  const { isRealRead } = ((C as any).default ?? C) as typeof C;
  assert.equal(isRealRead({ status: "COMPLETED", itemsProcessed: 0 }), false);
  assert.equal(isRealRead({ status: "PARTIAL", itemsProcessed: 0 }), false);
  assert.equal(isRealRead({ status: "COMPLETED", itemsProcessed: 7 }), true);
  assert.equal(isRealRead({ status: "PARTIAL", itemsProcessed: 3 }), true);
  assert.equal(isRealRead({ status: "FAILED", itemsProcessed: 5 }), false);
});

t("stall loader only counts runs that saw posts", () => {
  const src = readFileSync(new URL("../src/lib/alerts/collection-stall.ts", import.meta.url), "utf8");
  const reads = src.match(/status: \{ not: SyncStatus\.FAILED \}[^}]*\}/g) || [];
  assert.equal(reads.length, 2, "both read queries found");
  for (const q of reads) assert.match(q + "}", /itemsProcessed: \{ gt: 0 \}/);
});

// v4.97.2 — ended clients get no stall alert (Enzymicals AG, stopped 2026-12-01).
t("ended client: Enzymicals AG workspace is muted, others are not", () => {
  const { isMutedUnit, mutedNames } = ((C as any).default ?? C) as typeof C;
  const m = mutedNames("");
  assert.equal(isMutedUnit({ client: "Enzymicals AG", workspace: "Enzymicals" }, m), true);
  assert.equal(isMutedUnit({ client: "ENZYMICALS", workspace: "Gershon Consulting" }, m), true);
  assert.equal(isMutedUnit({ client: "PhiTech", workspace: "PhiTech" }, m), true);
  assert.equal(isMutedUnit({ client: "Flying Secoya | LinkedIn", workspace: "Flying Secoya" }, m), true);
  assert.equal(isMutedUnit({ client: "Valos", workspace: "VALOS" }, m), false);
  assert.equal(isMutedUnit({ client: "Amphasys Bioprocessing", workspace: "Gershon Consulting" }, m), false);
  // A name that only contains the word elsewhere is not muted.
  assert.equal(isMutedUnit({ client: "Not Enzymicals", workspace: "Gershon Consulting" }, m), false);
});

t("ended client: env COLLECTION_STALL_MUTE adds names", () => {
  const { isMutedUnit, mutedNames } = ((C as any).default ?? C) as typeof C;
  const m = mutedNames("PhiTech, Flying Secoya");
  assert.equal(isMutedUnit({ client: "PhiTech Bioinformatics", workspace: "PhiTech" }, m), true);
  assert.equal(isMutedUnit({ client: "Flying Secoya", workspace: "Gershon Consulting" }, m), true);
  assert.equal(isMutedUnit({ client: "Valos", workspace: "VALOS" }, m), false);
});

t("ended client: the send loop skips muted units before sending", () => {
  const src = readFileSync(new URL("../src/lib/alerts/collection-stall.ts", import.meta.url), "utf8");
  const loop = src.slice(src.indexOf("for (const v of ev.verdicts)"));
  assert.ok(loop.indexOf("isMutedUnit(v, muted)") > -1 && loop.indexOf("isMutedUnit(v, muted)") < loop.indexOf("sendResend("));
});
