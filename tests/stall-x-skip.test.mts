// v4.100.8: the deliberate X skip must not be named as the cause of a stall.
import assert from "node:assert/strict";
import type { StallUnit } from "../src/lib/alerts/collection-stall-core";
import * as ns from "../src/lib/alerts/collection-stall-core";
const { judgeUnit } = ((ns as any).default ?? ns) as typeof import("../src/lib/alerts/collection-stall-core");

const now = Date.parse("2026-12-08T18:00:00Z");
const fresh = "2026-12-08T17:00:00.000Z";
const unit: StallUnit = {
  key: "org:1", client: "VALOS", workspace: "VALOS", workspaceId: "1", isPrimary: false,
  companies: [{
    id: "a", name: "VALOS", clientType: "INTERNAL", lastReadAt: "2026-12-04T14:09:00.000Z", mirrored: false,
    lastError: "Skipped — no working X / Twitter credentials in Settings",
  }],
  collector: { agents: [], heartbeatLastAt: fresh, stuckJob: null },
};
const v = judgeUnit(unit, { now, hours: 24, mirrorSyncAt: fresh, gershonLastReadAt: fresh });
assert.equal(v.stalled, true);
assert.match(v.reason, /sent nothing for 1 companies — check LinkedIn is signed in/);
assert.doesNotMatch(v.reason, /credentials/);
console.log("ok: a skipped X page is not named as the cause of a LinkedIn stall");
