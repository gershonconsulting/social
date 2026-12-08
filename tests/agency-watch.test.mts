import assert from "node:assert/strict";
import * as m from "../src/lib/matrix/agency-watch";
const agencyWatchedIds: typeof import("../src/lib/matrix/agency-watch").agencyWatchedIds = (m as any).agencyWatchedIds ?? (m as any).default?.agencyWatchedIds;

const companies = [
  { id: "gc", clientType: "INTERNAL" },        // Gershon Consulting (the row's own company)
  { id: "gai", clientType: "INTERNAL" },       // another Gershon brand
  { id: "valos", clientType: "CAMPAIGN" },     // a client
  { id: "c1", clientType: "COMPETITION" },     // Valos competitor
  { id: "c2", clientType: "COMPETITION" },     // Gershon's own competitor (unlinked)
  { id: "c3", clientType: "COMPETITION" },     // Gershon competitor, linked to gai
  { id: "c4", clientType: "COMPETITION", archived: true },
  { id: "p1", clientType: "PROSPECT" },
];
const links = new Map([["valos", ["c1"]], ["gai", ["c3", "ghost"]]]);
const got = agencyWatchedIds(companies, links, ["gc"]).sort();
assert.deepEqual(got, ["c2", "c3", "gai"]);
// The client's competitors never count for Gershon; archived ones never count.
assert.ok(!got.includes("c1") && !got.includes("c4"));
// No own company given: the INTERNAL brands themselves are counted.
assert.deepEqual(agencyWatchedIds(companies, links).sort(), ["c2", "c3", "gai", "gc"]);
console.log("agency-watch: all passed");
