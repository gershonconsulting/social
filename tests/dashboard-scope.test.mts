import assert from "node:assert/strict";
import * as m from "../src/lib/dashboard/scope";
const pick: typeof import("../src/lib/dashboard/scope").pickDashboardScope =
  (m as any).pickDashboardScope ?? (m as any).default?.pickDashboardScope;

// Gershon workspace: campaign companies only, unchanged.
const camp = [{ name: "Valos", clientType: "CAMPAIGN" }];
const r1 = pick(camp, [{ name: "Gershon", clientType: "INTERNAL" }]);
assert.equal(r1.scope, "campaign");
assert.deepEqual(r1.clients.map((c) => c.name), ["Valos"]);

// Client workspace (no campaign company): own brand first, then partners, then competitors.
const ws = [
  { name: "Cytel", clientType: "COMPETITION" },
  { name: "Bio4Dreams", clientType: "PARTNER" },
  { name: "VALOS", clientType: "INTERNAL" },
  { name: "Assay", clientType: "COMPETITION" },
  { name: "Lead", clientType: "PROSPECT" },
];
const r2 = pick([], ws);
assert.equal(r2.scope, "workspace");
assert.deepEqual(r2.clients.map((c) => c.name), ["VALOS", "Bio4Dreams", "Assay", "Cytel"]);

// Empty workspace stays empty.
assert.equal(pick([], []).clients.length, 0);
console.log("dashboard-scope: 3 checks ok");
