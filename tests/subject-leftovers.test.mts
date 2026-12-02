// v4.92.1 — Gershon.AI subject standard leftovers: month in monthly What, Friday week as element,
// Radar import "[SOC-RADAR]" prefix moved to the footer. Pure unit test, no DB.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as SM from "../src/lib/email/subject.ts";
const S = ((SM as any).monthlySubject ? SM : (SM as any).default) as typeof SM;
const win = { name: "November", y: 2026 };
assert.equal(S.monthlySubject("WALLIX", win, "Company report"), "Social by Gershon.AI - WALLIX - November 2026 company report");
assert.equal(S.monthlySubject("Valos", win, "Competitive report"), "Social by Gershon.AI - Valos - November 2026 competitive report");
assert.equal(S.monthlySubject("", win, S.categoryReportType("CLIENT")), "Social by Gershon.AI - Gershon Consulting - November 2026 client report");
const radar = readFileSync(new URL("../src/lib/workspaces/import-radar-competitors.ts", import.meta.url), "utf8");
assert.ok(!/subject: `\[SOC-RADAR\]/.test(radar), "no [SOC-RADAR] subject prefix");
assert.ok(radar.includes('gaSubject("Social", "All clients", "Radar competitors import"'), "radar import subject is standard");
assert.ok(radar.includes("Code SOC-RADAR</p>"), "code moved to footer");
const send = readFileSync(new URL("../src/lib/reports/monthly/send.ts", import.meta.url), "utf8");
assert.equal((send.match(/subject: monthlySubject\(/g) || []).length, 3, "monthly send uses month subjects");
console.log("ok: subject-leftovers 6/6");
